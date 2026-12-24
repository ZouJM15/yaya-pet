use tauri::{menu::{Menu, MenuItem}, tray::{TrayIconBuilder, TrayIconEvent}, AppHandle, Emitter, Manager};

#[cfg(any(windows, target_os = "macos"))]
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
#[cfg(windows)]
use windows::Win32::Foundation::{POINT, RECT};

#[cfg(any(windows, target_os = "macos"))]
static EDGE_DOCK_SIDE: AtomicU8 = AtomicU8::new(0);

#[cfg(target_os = "macos")]
static MACOS_TOPMOST: AtomicBool = AtomicBool::new(true);
#[cfg(target_os = "macos")]
static MACOS_YIELD_FULLSCREEN: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "macos")]
static MACOS_VISIBILITY_ITEM: std::sync::OnceLock<MenuItem<tauri::Wry>> = std::sync::OnceLock::new();
#[cfg(target_os = "macos")]
static MACOS_LAST_SHOW: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

static TREE_BOUNDS: std::sync::Mutex<Option<[f64; 4]>> = std::sync::Mutex::new(None);

#[tauri::command]
pub fn set_tree_bounds(bounds: Option<[f64; 4]>) {
    if let Ok(mut current) = TREE_BOUNDS.lock() {
        *current = bounds;
    }
}

pub fn set_edge_dock(side: &str) {
    #[cfg(any(windows, target_os = "macos"))]
    {
        let code = match side {
            "left" => 1,
            "right" => 2,
            _ => 0,
        };
        EDGE_DOCK_SIDE.store(code, Ordering::Relaxed);
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        let _ = side;
    }
}

#[cfg(any(windows, target_os = "macos"))]
fn is_interactive_hit(side: u8, rx: f64, ry: f64) -> bool {
    match side {
        1 => (0.0..=0.42).contains(&rx) && (0.14..=0.88).contains(&ry),
        2 => (0.58..=1.0).contains(&rx) && (0.14..=0.88).contains(&ry),
        _ => {
            let dx = (rx - 0.50) / 0.24;
            let dy = (ry - 0.50) / 0.28;
            let over_bird = dx * dx + dy * dy <= 1.0;
            let over_desk = (0.04..=0.96).contains(&rx) && (0.72..=0.96).contains(&ry);
            let over_tree = TREE_BOUNDS.lock().ok().and_then(|bounds| *bounds)
                .is_some_and(|[left, top, right, bottom]| {
                    (left..=right).contains(&rx) && (top..=bottom).contains(&ry)
                });
            over_bird || over_desk || over_tree
        }
    }
}

/// Set by the watcher when the user clicks outside the password field, cleared when they click
/// back inside it (or when the field is no longer the focus). Shared with the global-input worker,
/// which re-checks the detector on every keystroke and would otherwise re-arm the mask the moment
/// the user typed anywhere after clicking away.
#[cfg(windows)]
pub static PASSWORD_RELEASED_BY_CLICK: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
pub struct PasswordDetector {
    automation: Option<windows::Win32::UI::Accessibility::IUIAutomation>,
}

#[cfg(windows)]
impl PasswordDetector {
    pub fn new() -> Self {
        use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
        use windows::Win32::UI::Accessibility::CUIAutomation;
        let automation = unsafe {
            if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() { None }
            else { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok() }
        };
        Self { automation }
    }

    /// Returns the screen rect of the password field that currently holds the caret, if any.
    ///
    /// Detection is layered (mirroring KuroCat's `privacy.rs` strategy) because a
    /// single signal is unreliable across apps:
    ///
    /// 1. Win32 `ES_PASSWORD` style bit — zero-IPC, catches native password
    ///    dialogs including the Windows sign-in PIN box.
    /// 2. UIA `IsPassword` — standard UIA password flag.
    /// 3. `STATE_SYSTEM_PROTECTED` (MSAA LegacyIAccessible) — Chrome/Edge expose
    ///    this on their custom password inputs even when `IsPassword` is false.
    /// 4. Semantic field-name matching ("密码"/"password"/"pin"/…) — catches
    ///    JS-masked `<input type="text">` login boxes.
    ///
    /// The rect is returned, not just a bool, because the watcher also uses it to answer the
    /// question the user actually asks: "I clicked somewhere else, why is the bird still hiding?"
    /// A click outside this rect releases the mask even when the browser keeps reporting the old
    /// input as focused (Chromium does not always move the UIA focus when you click page whitespace).
    ///
    /// We only inspect flags/labels — never the control's text or value.
    pub fn focused(&self) -> Option<RECT> {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetWindowThreadProcessId,
        };

        // The pet and its settings contain no desktop password fields. Skip their
        // WebView2 accessibility tree, which can report stale focus during a toggle.
        let foreground = unsafe { GetForegroundWindow() };
        if foreground.0.is_null() {
            return None;
        }
        let mut foreground_pid = 0;
        unsafe { GetWindowThreadProcessId(foreground, Some(&mut foreground_pid)); }
        if foreground_pid == std::process::id() {
            return None;
        }

        // Fast, zero-IPC Win32 ES_PASSWORD check first.
        if let Some(rect) = self.win32_es_password_focused() {
            return Some(rect);
        }

        let Some(automation) = &self.automation else { return None; };
        let element = match unsafe { automation.GetFocusedElement() } {
            Ok(el) => el,
            Err(_) => return None,
        };

        // UIA can take time to answer. Discard results from a window that lost focus.
        if unsafe { GetForegroundWindow() } != foreground {
            return None;
        }

        // Inspect the focused element directly.
        if self.element_is_password(automation, &element) {
            return Some(Self::element_rect(&element));
        }

        // If the focused node is an outer container (browser render area), the
        // real input sits below it — descend to find a password field.
        let is_container = matches!(
            unsafe { element.CurrentControlType().ok() },
            Some(ct) if ct == windows::Win32::UI::Accessibility::UIA_DocumentControlTypeId
                || ct == windows::Win32::UI::Accessibility::UIA_PaneControlTypeId
                || ct == windows::Win32::UI::Accessibility::UIA_CustomControlTypeId
                || ct == windows::Win32::UI::Accessibility::UIA_GroupControlTypeId
                || ct == windows::Win32::UI::Accessibility::UIA_WindowControlTypeId
        );
        if !is_container {
            return None;
        }

        // Descend the subtree looking for the password field that owns the caret.
        self.descendant_password_rect(automation, &element)
    }

    /// Zero-IPC Win32 `ES_PASSWORD` style-bit check on the focused control.
    /// This is what reliably catches the native Windows sign-in PIN box and
    /// classic Win32 password dialogs without any UIA cross-process call.
    fn win32_es_password_focused(&self) -> Option<RECT> {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetGUIThreadInfo, GetWindowRect, GetWindowThreadProcessId,
            GetClassNameW, GetWindowLongPtrW, GUITHREADINFO, GWL_STYLE,
        };

        const ES_MULTILINE: isize = 0x0004;
        const ES_PASSWORD: isize = 0x0020;

        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                return None;
            }
            let mut pid: u32 = 0;
            let tid = GetWindowThreadProcessId(fg, Some(&mut pid));
            if tid == 0 {
                return None;
            }
            let mut info: GUITHREADINFO = std::mem::zeroed();
            info.cbSize = std::mem::size_of::<GUITHREADINFO>() as u32;
            if GetGUIThreadInfo(tid, &mut info).is_err() {
                return None;
            }
            let hwnd_focus = info.hwndFocus;
            if hwnd_focus.0.is_null() {
                return None;
            }

            // Only trust ES_PASSWORD on classic Edit/RichEdit classes; on other
            // Win32 controls bit 0x0020 can have an unrelated meaning.
            let mut cls_buf = [0u16; 64];
            let cls_len = GetClassNameW(hwnd_focus, &mut cls_buf);
            if cls_len <= 0 {
                return None;
            }
            let cls = String::from_utf16_lossy(&cls_buf[..cls_len as usize]).to_ascii_lowercase();
            let is_edit_class = cls == "edit" || cls.starts_with("richedit");
            if !is_edit_class {
                return None;
            }

            let style = GetWindowLongPtrW(hwnd_focus, GWL_STYLE);
            if (style & ES_MULTILINE) != 0 || (style & ES_PASSWORD) == 0 {
                return None;
            }
            let mut rect = RECT::default();
            if GetWindowRect(hwnd_focus, &mut rect).is_err() {
                return Some(RECT::default());
            }
            Some(rect)
        }
    }

    /// Screen rect of a UIA element. A zeroed rect means the provider did not report one.
    fn element_rect(element: &windows::Win32::UI::Accessibility::IUIAutomationElement) -> RECT {
        unsafe { element.CurrentBoundingRectangle().unwrap_or_default() }
    }

    /// Was the left mouse button pressed since the previous call? Returns the click position.
    ///
    /// Polled rather than hooked: the watcher already wakes every 20ms for this, and a low-level
    /// mouse hook would need a message loop on this thread (and can be blocked by games/secure
    /// desktops, which is exactly when a stuck mask would be worst).
    pub fn poll_left_click(sticky: &mut bool) -> Option<POINT> {
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
        use windows::Win32::UI::WindowsAndMessaging::GetPhysicalCursorPos;
        unsafe {
            let down = (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0;
            let rising = down && !*sticky;
            *sticky = down;
            if !rising {
                return None;
            }
            let mut pt = POINT::default();
            if GetPhysicalCursorPos(&mut pt).is_err() {
                return None;
            }
            Some(pt)
        }
    }

    /// Inspect a single UIA element: `IsPassword`, then `STATE_SYSTEM_PROTECTED`
    /// (MSAA), then semantic field-name matching.
    fn element_is_password(
        &self,
        _automation: &windows::Win32::UI::Accessibility::IUIAutomation,
        element: &windows::Win32::UI::Accessibility::IUIAutomationElement,
    ) -> bool {
        use windows::Win32::UI::Accessibility::{
            IUIAutomationLegacyIAccessiblePattern, UIA_LegacyIAccessiblePatternId,
        };

        // Only consider leaf input controls: Edit / Custom / Text. Guard against
        // buggy providers that falsely report IsPassword on Document/Pane surfaces.
        let is_input = matches!(
            unsafe { element.CurrentControlType().ok() },
            Some(ct) if ct == windows::Win32::UI::Accessibility::UIA_EditControlTypeId
                || ct == windows::Win32::UI::Accessibility::UIA_CustomControlTypeId
                || ct == windows::Win32::UI::Accessibility::UIA_TextControlTypeId
        );

        unsafe {
            // 1. Native UIA IsPassword flag.
            if element.CurrentIsPassword().map(|b| b.as_bool()).unwrap_or(false) {
                return true;
            }

            // 2. MSAA LegacyIAccessible STATE_SYSTEM_PROTECTED (0x10). Chrome/Edge
            //    password inputs expose this even when IsPassword is unreliable.
            const STATE_SYSTEM_PROTECTED: u32 = 0x0000_0010;
            if let Ok(pat) =
                element.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(UIA_LegacyIAccessiblePatternId)
            {
                if let Ok(state) = pat.CurrentState() {
                    if (state & STATE_SYSTEM_PROTECTED) != 0 {
                        return true;
                    }
                }
            }

            // 3. Semantic fallback: single-line editable inputs whose own label /
            //    name marks them as a password field (JS-masked text inputs).
            //
            //    This is name matching, so it must never fire on a *container* that merely
            //    mentions "password" in its label — a login panel or a Custom wrapper around the
            //    form would otherwise hold the mask up no matter where the user clicks next. Only
            //    something that can actually receive keyboard focus is allowed through.
            let focusable = element
                .CurrentIsKeyboardFocusable()
                .map(|b| b.as_bool())
                .unwrap_or(false);
            if is_input && focusable {
                let mut candidates: Vec<String> = Vec::with_capacity(5);
                if let Ok(s) = element.CurrentName() {
                    candidates.push(s.to_string());
                }
                if let Ok(s) = element.CurrentAutomationId() {
                    candidates.push(s.to_string());
                }
                if let Ok(s) = element.CurrentHelpText() {
                    candidates.push(s.to_string());
                }
                if let Ok(label_el) = element.CurrentLabeledBy() {
                    if let Ok(s) = label_el.CurrentName() {
                        candidates.push(s.to_string());
                    }
                }
                if let Ok(pat) =
                    element.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(UIA_LegacyIAccessiblePatternId)
                {
                    if let Ok(s) = pat.CurrentName() {
                        candidates.push(s.to_string());
                    }
                }
                if candidates.iter().any(|l| looks_like_password_field_label(l)) {
                    return true;
                }
            }
        }
        false
    }

    /// Search the focused container for the password field that actually owns the caret.
    ///
    /// Chromium reports the whole `Document` as the focused element, so the real input has to be
    /// found below it. Scanning for *any* password field was the old behaviour and it left the bird
    /// covering its eyes forever: once a page contained a password field, the scan kept returning
    /// true even after the user clicked somewhere else (the input is still in the DOM).
    ///
    /// A later attempt used `FindFirst(Descendants, HasKeyboardFocus == true)` and then asked
    /// whether the result was a password field. That still failed in browsers: Chromium does not
    /// answer bulk property *conditions* for `HasKeyboardFocus` reliably, so the `FindFirst` came
    /// back empty and the code fell through to the broad "a password field exists somewhere" scan —
    /// the exact bug it was meant to fix.
    ///
    /// So: collect the password fields below the container (a page has zero or a handful) and ask
    /// each one *directly* whether it holds keyboard focus. Reading the live property off a known
    /// element works where evaluating it inside a condition does not.
    fn descendant_password_rect(
        &self,
        automation: &windows::Win32::UI::Accessibility::IUIAutomation,
        element: &windows::Win32::UI::Accessibility::IUIAutomationElement,
    ) -> Option<RECT> {
        use windows::Win32::UI::Accessibility::{
            TreeScope_Descendants, UIA_IsPasswordPropertyId,
        };

        let condition = bool_property_condition(automation, UIA_IsPasswordPropertyId)?;
        let found = (unsafe { element.FindAll(TreeScope_Descendants, &condition) }).ok()?;
        let len = unsafe { found.Length() }.ok()?;
        if len == 0 {
            return None;
        }

        for i in 0..len.min(8) {
            let Ok(field) = (unsafe { found.GetElement(i) }) else { continue };
            let has_caret = unsafe { field.CurrentHasKeyboardFocus() }
                .map(|focused| focused.as_bool())
                .unwrap_or(false);
            if has_caret {
                return Some(Self::element_rect(&field));
            }
        }

        // No field holds the caret -> not a password context. Deliberately the *negative* answer
        // even when the property could not be read at all: a missed mask is cosmetic, a mask that
        // never lifts is a trap. Native Win32 dialogs are already covered by `ES_PASSWORD`.
        None
    }
}


#[cfg(windows)]
fn bool_property_condition(
    automation: &windows::Win32::UI::Accessibility::IUIAutomation,
    property: windows::Win32::UI::Accessibility::UIA_PROPERTY_ID,
) -> Option<windows::Win32::UI::Accessibility::IUIAutomationCondition> {
    use windows::Win32::System::Variant::{VARIANT, VT_BOOL};
    unsafe {
        let mut value = VARIANT::default();
        let inner: &mut windows::Win32::System::Variant::VARIANT_0_0 = &mut value.Anonymous.Anonymous;
        inner.vt = VT_BOOL;
        std::ptr::write(
            &mut inner.Anonymous.boolVal,
            windows::Win32::Foundation::VARIANT_TRUE,
        );
        automation.CreatePropertyCondition(property, &value).ok()
    }
}

/// Strict semantic password-field label matcher (mirrors KuroCat's
/// `looks_like_password_field_label`): recognizes "密码"/"password"/"pin"/… in a
/// control's accessible name/automation-id/help-text, while rejecting search
/// bars, captcha, and other non-password inputs.
#[cfg(windows)]
fn looks_like_password_field_label(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 64 {
        return false;
    }
    let lower = trimmed.to_lowercase();

    const DENY_SUBSTRINGS: &[&str] = &[
        "搜索", "查找", "地址", "网址", "验证码", "动态码", "短信", "图形码", "备注", "标题",
        "正文", "评论", "聊天", "消息", "search", "find", "address", "url", "captcha", "otp",
        "sms", "filter", "query", "chat", "message", "comment", "editor", "console", "terminal",
    ];
    if DENY_SUBSTRINGS.iter().any(|bad| lower.contains(bad)) {
        return false;
    }

    if trimmed.contains("密码")
        || trimmed.contains("口令")
        || trimmed.contains("パスワード")
        || trimmed.contains("비밀번호")
        || lower.contains("пароль")
        || lower.contains("contraseña")
        || lower.contains("contrasena")
        || lower.contains("mot de passe")
    {
        return true;
    }

    // Split ASCII identifiers on non-alphanumeric boundaries and camelCase so
    // `loginPassword`, `trade_pwd`, `user-passcode` match.
    let mut tokens: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut prev_lower = false;
    for ch in trimmed.chars() {
        if ch.is_ascii_alphanumeric() {
            if ch.is_ascii_uppercase() && prev_lower && !cur.is_empty() {
                tokens.push(std::mem::take(&mut cur));
            }
            prev_lower = ch.is_ascii_lowercase();
            cur.push(ch.to_ascii_lowercase());
        } else {
            if !cur.is_empty() {
                tokens.push(std::mem::take(&mut cur));
            }
            prev_lower = false;
        }
    }
    if !cur.is_empty() {
        tokens.push(cur);
    }

    tokens.iter().any(|tok| {
        matches!(
            tok.as_str(),
            "password" | "passcode" | "passwd" | "passphrase" | "pwd" | "pin" | "senha"
                | "passwort" | "kennwort" | "clave"
        )
    })
}

#[cfg(not(windows))]
pub struct PasswordDetector;

#[cfg(not(windows))]
impl PasswordDetector {
    pub fn new() -> Self { Self }
}

#[cfg(not(windows))]
pub fn password_mask_active(_: &PasswordDetector) -> bool {
    false
}

pub fn show(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    {
        if let Ok(mut last) = MACOS_LAST_SHOW.lock() {
            if last.is_some_and(|at| at.elapsed() < std::time::Duration::from_millis(300)) {
                return;
            }
            *last = Some(std::time::Instant::now());
        }
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_ignore_cursor_events(false);
            let _ = window.unminimize();
            let _ = window.show();
            let w = window.clone();
            let topmost = MACOS_TOPMOST.load(Ordering::Relaxed);
            let yield_fs = MACOS_YIELD_FULLSCREEN.load(Ordering::Relaxed);
            let _ = window.run_on_main_thread(move || {
                configure_macos_pet_window(&w, topmost, yield_fs);
                macos_order_front_regardless(&w);
            });
            if let Some(item) = MACOS_VISIBILITY_ITEM.get() {
                let _ = item.set_text("隐藏鸦鸦");
            }
            let _ = app.emit("desktop-visibility", true);
        }
        return;
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_skip_taskbar(true);
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.unminimize();
        let _ = window.show();
        let _ = app.emit("desktop-visibility", true);
    }
}

#[cfg(target_os = "macos")]
fn macos_order_front_regardless(window: &tauri::WebviewWindow) {
    use objc::{msg_send, sel, sel_impl};
    let Ok(raw) = window.ns_window() else { return };
    let native = raw.cast::<objc::runtime::Object>();
    unsafe {
        let _: () = msg_send![native, orderFrontRegardless];
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn disable_macos_app_nap() {
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::CString;

    // NSActivityUserInitiatedAllowingIdleSystemSleep: keeps real-time animation & input responsive when unfocused.
    const NS_ACTIVITY_USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP: u64 = 0x00FF_FFFF;
    unsafe {
        let process_info: *mut objc::runtime::Object = msg_send![class!(NSProcessInfo), processInfo];
        if process_info.is_null() {
            return;
        }
        let reason_c = CString::new("Keep Yaya Pet responsive to global input").unwrap();
        let reason: *mut objc::runtime::Object = msg_send![class!(NSString), stringWithUTF8String: reason_c.as_ptr()];
        if reason.is_null() {
            return;
        }
        let activity: *mut objc::runtime::Object = msg_send![
            process_info,
            beginActivityWithOptions: NS_ACTIVITY_USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP
            reason: reason
        ];
        if !activity.is_null() {
            let _: *mut objc::runtime::Object = msg_send![activity, retain];
            crate::logger::log("INFO", "macOS App Nap disabled for real-time input");
        }
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn configure_macos_pet_window(window: &tauri::WebviewWindow, topmost: bool, yield_fullscreen: bool) {
    use objc::{msg_send, sel, sel_impl};
    MACOS_TOPMOST.store(topmost, Ordering::Relaxed);
    MACOS_YIELD_FULLSCREEN.store(yield_fullscreen, Ordering::Relaxed);

    const JOIN_ALL_SPACES: usize = 1 << 0;
    const MOVE_TO_ACTIVE_SPACE: usize = 1 << 1;
    const MANAGED: usize = 1 << 2;
    const TRANSIENT: usize = 1 << 3;
    const STATIONARY: usize = 1 << 4;
    const FULLSCREEN_PRIMARY: usize = 1 << 7;
    const FULLSCREEN_AUXILIARY: usize = 1 << 8;
    const FULLSCREEN_NONE: usize = 1 << 9;
    const PRIMARY: usize = 1 << 16;
    const AUXILIARY: usize = 1 << 17;
    const JOIN_ALL_APPLICATIONS: usize = 1 << 18;
    const STATUS_WINDOW_LEVEL: isize = 25;
    const NORMAL_WINDOW_LEVEL: isize = 0;

    let Ok(raw) = window.ns_window() else { return };
    let native = raw.cast::<objc::runtime::Object>();
    // Call on the AppKit thread, including when settings change.
    unsafe {
        let mut behavior: usize = msg_send![native, collectionBehavior];
        behavior &= !(MOVE_TO_ACTIVE_SPACE | MANAGED | TRANSIENT | FULLSCREEN_PRIMARY |
            FULLSCREEN_AUXILIARY | FULLSCREEN_NONE | PRIMARY | AUXILIARY | JOIN_ALL_APPLICATIONS);
        behavior |= JOIN_ALL_SPACES | STATIONARY;
        behavior |= if yield_fullscreen {
            FULLSCREEN_NONE
        } else if objc2::available!(macos = 13.0) {
            JOIN_ALL_APPLICATIONS
        } else {
            FULLSCREEN_AUXILIARY
        };
        let _: () = msg_send![native, setCollectionBehavior: behavior];
        let level = if topmost { STATUS_WINDOW_LEVEL } else { NORMAL_WINDOW_LEVEL };
        let _: () = msg_send![native, setLevel: level];
    }
}

pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let is_visible = app.get_webview_window("main").and_then(|w| w.is_visible().ok()).unwrap_or(false);
    let visibility_item = MenuItem::with_id(app, "toggle_visibility", if is_visible { "隐藏鸦鸦" } else { "显示鸦鸦" }, true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    let _ = MACOS_VISIBILITY_ITEM.set(visibility_item.clone());
    let settings = MenuItem::with_id(app, "settings", "打开设置", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "找回屏幕中央", true, None::<&str>)?;
    let logs = MenuItem::with_id(app, "logs", "打开诊断日志", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&visibility_item, &settings, &reset, &logs, &quit])?;

    for label in ["main", "settings"] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.set_skip_taskbar(true);
        }
    }
    let icon = tauri::include_image!("./icons/tray-icon.png");
    let visibility_for_menu = visibility_item.clone();
    let visibility_for_tray = visibility_item.clone();
    TrayIconBuilder::with_id("yaya")
        .icon(icon)
        .tooltip("鸦鸦桌宠")
        .menu(&menu)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle_visibility" => {
                if let Some(w) = app.get_webview_window("main") {
                    if w.is_visible().unwrap_or(false) {
                        let _ = app.emit("desktop-visibility", false);
                        let _ = w.hide();
                        let _ = visibility_for_menu.set_text("显示鸦鸦");
                    } else {
                        show(app);
                        let _ = visibility_for_menu.set_text("隐藏鸦鸦");
                    }
                }
            },
            "settings" => {
                show(app);
                let _ = visibility_for_menu.set_text("隐藏鸦鸦");
                let _ = app.emit("desktop-action", "settings");
            },
            "reset" => {
                show(app);
                let _ = visibility_for_menu.set_text("隐藏鸦鸦");
                let _ = app.emit("desktop-action", "reset");
                if let Some(w) = app.get_webview_window("main") { let _ = w.center(); }
            },
            "logs" => {
                let _ = crate::logger::open_log_folder();
            },
            "quit" => app.exit(0),
            _ => {},
        })
        .on_tray_icon_event(move |tray, event| {
            if matches!(event, TrayIconEvent::Enter { .. } | TrayIconEvent::Click { .. }) {
                let visible = tray.app_handle().get_webview_window("main")
                    .and_then(|w| w.is_visible().ok()).unwrap_or(false);
                let _ = visibility_for_tray.set_text(if visible { "隐藏鸦鸦" } else { "显示鸦鸦" });
            }
        })
        .build(app)?;

    if let Some(window) = app.get_webview_window("main") {
        #[cfg(target_os = "macos")]
        {
            configure_macos_pet_window(&window, true, false);
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = window.set_focusable(false);
        }
        let visibility_for_window = visibility_item.clone();
        // There is no taskbar button any more, so a close request (Alt+F4) must not kill the
        // process with no way back: hide to the tray and let "退出" be the only exit.
        let window_for_close = window.clone();
        window.on_window_event(move |event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window_for_close
                    .app_handle()
                    .emit("desktop-visibility", false);
                let _ = window_for_close.hide();
                let _ = visibility_for_window.set_text("显示鸦鸦");
            },
            tauri::WindowEvent::Focused(true) => { let _ = visibility_for_window.set_text("隐藏鸦鸦"); },
            _ => {},
        });
        if let (Ok(pos), Ok(size), Ok(monitors)) = (window.outer_position(), window.outer_size(), window.available_monitors()) {
            let cx = pos.x + size.width as i32 / 2;
            let cy = pos.y + size.height as i32 / 2;
            let visible = monitors.iter().any(|m| {
                let p = m.position(); let s = m.size();
                cx >= p.x + 40 && cx <= p.x + s.width as i32 - 40
                    && cy >= p.y + 40 && cy <= p.y + s.height as i32 - 40
            });
            if !visible { let _ = window.center(); }
        }
    }
    start_password_watcher(app.handle().clone());
    start_hit_test_loop(app.handle().clone());
    Ok(())
}

#[cfg(windows)]
static PASSWORD_MASK_CACHED: AtomicBool = AtomicBool::new(false);

/// Should the bird be hiding its eyes right now? Reads the cached state updated by
/// `start_password_watcher` so the keystroke thread never blocks on cross-process UIA IPC.
#[cfg(windows)]
pub fn password_mask_active(_: &PasswordDetector) -> bool {
    PASSWORD_MASK_CACHED.load(Ordering::Relaxed)
}

/// Is `pt` inside `rect`? An empty/absent rect is treated as "yes", so a provider that cannot
/// report geometry never releases a mask the user is legitimately typing into.
#[cfg(windows)]
fn rect_contains(rect: RECT, pt: POINT) -> bool {
    if rect.right - rect.left < 4 || rect.bottom - rect.top < 4 {
        return true;
    }
    pt.x >= rect.left && pt.x <= rect.right && pt.y >= rect.top && pt.y <= rect.bottom
}

#[cfg(windows)]
fn start_password_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let detector = PasswordDetector::new();
        let mut previous = false;
        // The mask stays down from the moment the user clicks outside the field until they click
        // back into it, even if the browser keeps reporting the old input as focused — Chromium
        // does not always move the UIA focus when you click page whitespace. The flag is global
        // because the keystroke path re-checks the detector and must see the same decision.
        PASSWORD_RELEASED_BY_CLICK.store(false, Ordering::Relaxed);
        let mut left_down = false;
        loop {
            // Sample the mouse a few times per UIA poll so an ordinary click is never missed
            // (a real click lasts ~80-150ms, a single 100ms poll can step right over it).
            let mut clicked: Option<POINT> = None;
            for _ in 0..5 {
                if let Some(pt) = PasswordDetector::poll_left_click(&mut left_down) {
                    clicked = Some(pt);
                }
                std::thread::sleep(std::time::Duration::from_millis(20));
            }

            // Only inspect the password flag. Never request the control's text or value.
            let hit = detector.focused();
            let mut password = hit.is_some();

            if let Some(rect) = hit {
                if let Some(pt) = clicked {
                    PASSWORD_RELEASED_BY_CLICK.store(
                        !rect_contains(rect, pt),
                        Ordering::Relaxed,
                    );
                }
                if PASSWORD_RELEASED_BY_CLICK.load(Ordering::Relaxed) {
                    password = false;
                }
            } else {
                PASSWORD_RELEASED_BY_CLICK.store(false, Ordering::Relaxed);
            }

            PASSWORD_MASK_CACHED.store(password, Ordering::Relaxed);
            if password != previous {
                previous = password;
                #[cfg(debug_assertions)]
                eprintln!("[privacy] password focus -> {password}");
                let _ = app.emit("privacy-mode", password);
            }
        }
    });
}

#[cfg(target_os = "macos")]
mod macos_password {
    use std::{ffi::c_void, ptr::null, thread, time::Duration};
    use std::sync::atomic::{AtomicBool, Ordering};
    use tauri::{AppHandle, Emitter};

    type CfRef = *const c_void;
    static PASSWORD_FOCUSED: AtomicBool = AtomicBool::new(false);

    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn IsSecureEventInputEnabled() -> u8;
    }

    pub(super) fn active() -> bool {
        PASSWORD_FOCUSED.load(Ordering::Relaxed) || unsafe { IsSecureEventInputEnabled() != 0 }
    }

    pub(super) fn ensure_input_permissions() {
        #[link(name = "CoreGraphics", kind = "framework")]
        extern "C" {
            fn CGPreflightListenEventAccess() -> bool;
            fn CGRequestListenEventAccess() -> bool;
        }

        let accessibility = if unsafe { AXIsProcessTrusted() } { "granted" } else { "denied" };
        let input_monitoring = if objc2::available!(macos = 10.15) {
            if unsafe { CGPreflightListenEventAccess() } {
                "granted"
            } else {
                let _ = unsafe { CGRequestListenEventAccess() };
                "requested"
            }
        } else {
            "unavailable"
        };
        crate::logger::log("INFO", &format!(
            "macOS input permissions: Accessibility={accessibility}, Input Monitoring={input_monitoring}"
        ));
    }

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn AXUIElementCreateSystemWide() -> CfRef;
        fn AXUIElementSetMessagingTimeout(element: CfRef, timeout: f32) -> i32;
        fn AXUIElementCopyAttributeValue(element: CfRef, attribute: CfRef, value: *mut CfRef) -> i32;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(value: CfRef);
        fn CFStringCreateWithCString(allocator: CfRef, value: *const std::ffi::c_char, encoding: u32) -> CfRef;
        fn CFEqual(left: CfRef, right: CfRef) -> u8;
    }

    struct OwnedCf(CfRef);

    impl OwnedCf {
        fn from_owned(value: CfRef) -> Option<Self> {
            if value.is_null() { None } else { Some(Self(value)) }
        }

        fn string(value: &std::ffi::CStr) -> Option<Self> {
            const UTF8: u32 = 0x0800_0100;
            Self::from_owned(unsafe { CFStringCreateWithCString(null(), value.as_ptr(), UTF8) })
        }

        fn attribute(&self, name: &Self) -> Option<Self> {
            let mut value = null();
            let status = unsafe { AXUIElementCopyAttributeValue(self.0, name.0, &mut value) };
            if status == 0 { Self::from_owned(value) } else { None }
        }
    }

    impl Drop for OwnedCf {
        fn drop(&mut self) { unsafe { CFRelease(self.0) }; }
    }

    struct FocusProbe {
        system: OwnedCf,
        focused: OwnedCf,
        subrole: OwnedCf,
        secure_text: OwnedCf,
    }

    impl FocusProbe {
        fn new() -> Option<Self> {
            let system = OwnedCf::from_owned(unsafe { AXUIElementCreateSystemWide() })?;
            if unsafe { AXUIElementSetMessagingTimeout(system.0, 0.08) } != 0 {
                return None;
            }
            Some(Self {
                system,
                focused: OwnedCf::string(c"AXFocusedUIElement")?,
                subrole: OwnedCf::string(c"AXSubrole")?,
                secure_text: OwnedCf::string(c"AXSecureTextField")?,
            })
        }

        fn detects_password(&self) -> bool {
            self.system.attribute(&self.focused)
                .and_then(|focused| focused.attribute(&self.subrole))
                .is_some_and(|role| unsafe { CFEqual(role.0, self.secure_text.0) != 0 })
        }
    }

    pub(super) fn start(app: AppHandle) {
        thread::spawn(move || {
            let mut probe = None;
            let mut previous = false;
            loop {
                thread::sleep(Duration::from_millis(150));
                let secure_input = unsafe { IsSecureEventInputEnabled() != 0 };
                let active = secure_input || (unsafe { AXIsProcessTrusted() } && {
                    if probe.is_none() {
                        probe = FocusProbe::new();
                    }
                    probe.as_ref().is_some_and(FocusProbe::detects_password)
                });
                PASSWORD_FOCUSED.store(active, Ordering::Relaxed);
                if active != previous && app.emit("privacy-mode", active).is_ok() {
                    crate::logger::log("INFO", if active {
                        "macOS password guard enabled"
                    } else {
                        "macOS password guard cleared"
                    });
                    previous = active;
                }
            }
        });
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn macos_password_active() -> bool {
    macos_password::active()
}

#[cfg(target_os = "macos")]
pub(crate) fn ensure_macos_input_permissions() {
    macos_password::ensure_input_permissions();
}

#[cfg(target_os = "macos")]
fn start_password_watcher(app: AppHandle) {
    macos_password::start(app);
}

#[cfg(all(not(windows), not(target_os = "macos")))]
fn start_password_watcher(_: AppHandle) {}

#[cfg(windows)]
fn start_hit_test_loop(app: AppHandle) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetPhysicalCursorPos, GetWindowRect, IsWindowVisible,
    };

    std::thread::spawn(move || {
        let mut last_ignore: Option<bool> = None;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(25));
            let Some(window) = app.get_webview_window("main") else {
                continue;
            };
            let Ok(raw_hwnd) = window.hwnd() else {
                continue;
            };
            let hwnd = HWND(raw_hwnd.0);
            if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
                last_ignore = None;
                continue;
            }
            let mut rc = RECT::default();
            if unsafe { GetWindowRect(hwnd, &mut rc) }.is_err() {
                continue;
            }
            let w = (rc.right - rc.left).max(1) as f64;
            let h = (rc.bottom - rc.top).max(1) as f64;
            let mut pt = POINT::default();
            if unsafe { GetPhysicalCursorPos(&mut pt) }.is_err() {
                continue;
            }

            let lbtn_down = (unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) } as u16 & 0x8000) != 0;
            let rx = (pt.x - rc.left) as f64 / w;
            let ry = (pt.y - rc.top) as f64 / h;

            let over_interactive =
                is_interactive_hit(EDGE_DOCK_SIDE.load(Ordering::Relaxed), rx, ry);
            let ignore = !over_interactive && !(lbtn_down && last_ignore == Some(false));

            if last_ignore != Some(ignore) {
                if window.set_ignore_cursor_events(ignore).is_ok() {
                    last_ignore = Some(ignore);
                }
            }
        }
    });
}

#[cfg(target_os = "macos")]
fn start_hit_test_loop(app: AppHandle) {
    use std::ffi::c_void;

    #[repr(C)]
    struct Point { x: f64, y: f64 }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const c_void) -> *const c_void;
        fn CGEventGetLocation(event: *const c_void) -> Point;
        fn CGEventSourceButtonState(state_id: i32, button: u32) -> bool;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(value: *const c_void);
    }

    const K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE: i32 = 0;
    const K_CG_MOUSE_BUTTON_LEFT: u32 = 0;

    std::thread::spawn(move || {
        let mut last_ignore: Option<bool> = None;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(25));
            let Some(window) = app.get_webview_window("main") else {
                continue;
            };
            if !window.is_visible().unwrap_or(false) {
                last_ignore = None;
                continue;
            }
            let (Ok(pos), Ok(size), Ok(scale)) = (window.outer_position(), window.outer_size(), window.scale_factor()) else {
                continue;
            };
            let pt = unsafe {
                let event = CGEventCreate(std::ptr::null());
                if event.is_null() { continue; }
                let loc = CGEventGetLocation(event);
                CFRelease(event);
                loc
            };
            let wx = pos.x as f64 / scale;
            let wy = pos.y as f64 / scale;
            let ww = (size.width as f64 / scale).max(1.0);
            let wh = (size.height as f64 / scale).max(1.0);
            let rx = (pt.x - wx) / ww;
            let ry = (pt.y - wy) / wh;
            let lbtn_down = unsafe {
                CGEventSourceButtonState(K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE, K_CG_MOUSE_BUTTON_LEFT)
            };
            let over_interactive = is_interactive_hit(EDGE_DOCK_SIDE.load(Ordering::Relaxed), rx, ry);
            let ignore = !over_interactive && !(lbtn_down && last_ignore == Some(false));
            if last_ignore != Some(ignore) {
                if window.set_ignore_cursor_events(ignore).is_ok() {
                    last_ignore = Some(ignore);
                }
            }
        }
    });
}

#[cfg(all(not(windows), not(target_os = "macos")))]
fn start_hit_test_loop(_: AppHandle) {}

#[cfg(all(test, windows))]
mod hit_test_tests {
    use super::is_interactive_hit;

    #[test]
    fn transparent_space_and_hidden_gear_pass_through() {
        assert!(is_interactive_hit(0, 0.50, 0.50));
        assert!(is_interactive_hit(0, 0.50, 0.90));
        assert!(!is_interactive_hit(0, 0.85, 0.25));
        assert!(!is_interactive_hit(0, 0.02, 0.10));
    }

    #[test]
    fn tree_can_receive_clicks_above_the_keyboard() {
        super::set_tree_bounds(Some([0.78, 0.51, 0.93, 0.8]));
        assert!(is_interactive_hit(0, 0.82, 0.55));
        assert!(!is_interactive_hit(1, 0.82, 0.55));
        super::set_tree_bounds(None);
        assert!(!is_interactive_hit(0, 0.82, 0.55));
    }

    #[test]
    fn docked_bird_only_captures_its_screen_edge() {
        assert!(is_interactive_hit(1, 0.20, 0.50));
        assert!(!is_interactive_hit(1, 0.80, 0.50));
        assert!(is_interactive_hit(2, 0.80, 0.50));
        assert!(!is_interactive_hit(2, 0.20, 0.50));
    }
}

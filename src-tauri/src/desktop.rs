use tauri::{menu::{Menu, MenuItem}, tray::{TrayIconBuilder, TrayIconEvent}, AppHandle, Emitter, Manager};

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

    /// Returns true when the currently focused control is a password field.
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
    /// We only inspect flags/labels — never the control's text or value.
    pub fn focused(&self) -> bool {
        // Fast, zero-IPC Win32 ES_PASSWORD check first.
        if self.win32_es_password_focused() {
            return true;
        }

        let Some(automation) = &self.automation else { return false; };
        let element = match unsafe { automation.GetFocusedElement() } {
            Ok(el) => el,
            Err(_) => return false,
        };

        // Inspect the focused element directly.
        if self.element_is_password(automation, &element) {
            return true;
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
            return false;
        }

        // Descend the subtree looking for any password descendant.
        self.descendant_is_password(automation, &element)
    }

    /// Zero-IPC Win32 `ES_PASSWORD` style-bit check on the focused control.
    /// This is what reliably catches the native Windows sign-in PIN box and
    /// classic Win32 password dialogs without any UIA cross-process call.
    fn win32_es_password_focused(&self) -> bool {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetGUIThreadInfo, GetWindowThreadProcessId, GetClassNameW,
            GetWindowLongPtrW, GUITHREADINFO, GWL_STYLE,
        };

        const ES_MULTILINE: isize = 0x0004;
        const ES_PASSWORD: isize = 0x0020;

        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                return false;
            }
            let mut pid: u32 = 0;
            let tid = GetWindowThreadProcessId(fg, Some(&mut pid));
            if tid == 0 {
                return false;
            }
            let mut info: GUITHREADINFO = std::mem::zeroed();
            info.cbSize = std::mem::size_of::<GUITHREADINFO>() as u32;
            if GetGUIThreadInfo(tid, &mut info).is_err() {
                return false;
            }
            let hwnd_focus = info.hwndFocus;
            if hwnd_focus.0.is_null() {
                return false;
            }

            // Only trust ES_PASSWORD on classic Edit/RichEdit classes; on other
            // Win32 controls bit 0x0020 can have an unrelated meaning.
            let mut cls_buf = [0u16; 64];
            let cls_len = GetClassNameW(hwnd_focus, &mut cls_buf);
            if cls_len <= 0 {
                return false;
            }
            let cls = String::from_utf16_lossy(&cls_buf[..cls_len as usize]).to_ascii_lowercase();
            let is_edit_class = cls == "edit" || cls.starts_with("richedit");
            if !is_edit_class {
                return false;
            }

            let style = GetWindowLongPtrW(hwnd_focus, GWL_STYLE);
            (style & ES_MULTILINE) == 0 && (style & ES_PASSWORD) != 0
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
            if is_input {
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

    /// Search the focused container's descendants for any password field.
    fn descendant_is_password(
        &self,
        automation: &windows::Win32::UI::Accessibility::IUIAutomation,
        element: &windows::Win32::UI::Accessibility::IUIAutomationElement,
    ) -> bool {
        use windows::Win32::UI::Accessibility::{
            TreeScope_Descendants, UIA_IsPasswordPropertyId,
        };

        // Build a condition: IsPassword == true.
        let Ok(condition) = (unsafe {
            use windows::Win32::System::Variant::{VARIANT, VT_BOOL};
            let mut v = VARIANT::default();
            let v00: &mut windows::Win32::System::Variant::VARIANT_0_0 =
                &mut *v.Anonymous.Anonymous;
            v00.vt = VT_BOOL;
            std::ptr::write(&mut v00.Anonymous.boolVal, windows::Win32::Foundation::VARIANT_TRUE);
            automation.CreatePropertyCondition(UIA_IsPasswordPropertyId, &v)
        }) else {
            return false;
        };

        let Ok(found) = (unsafe { element.FindAll(TreeScope_Descendants, &condition) }) else {
            return false;
        };
        let Ok(len) = (unsafe { found.Length() }) else { return false; };
        len > 0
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
    pub fn focused(&self) -> bool { false }
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit("desktop-visibility", true);
    }
}

pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let is_visible = app.get_webview_window("main").and_then(|w| w.is_visible().ok()).unwrap_or(false);
    let visibility_item = MenuItem::with_id(app, "toggle_visibility", if is_visible { "隐藏鸦鸦" } else { "显示鸦鸦" }, true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "打开设置", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "找回屏幕中央", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&visibility_item, &settings, &reset, &quit])?;

    let icon = tauri::include_image!("./icons/32x32.png");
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
    Ok(())
}

#[cfg(windows)]
fn start_password_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let detector = PasswordDetector::new();
        let mut previous = false;
        loop {
            // Only inspect the password flag. Never request the control's text or value.
            let password = detector.focused();
            if password != previous {
                previous = password;
                let _ = app.emit("privacy-mode", password);
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    });
}

#[cfg(not(windows))]
fn start_password_watcher(_: AppHandle) {}

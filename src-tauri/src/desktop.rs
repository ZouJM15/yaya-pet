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
    /// Browsers (Chrome/Edge) render password inputs as custom widgets, so the
    /// focused element is often a Document/Pane container whose `IsPassword`
    /// reads false while the real password input sits a level or two below.
    /// We therefore (1) trust the direct `IsPassword` flag, and (2) when the
    /// focused element is a container, search its descendants for any password
    /// field. We only inspect the password *flag* — never text or values.
    pub fn focused(&self) -> bool {
        use windows::Win32::UI::Accessibility::{
            IUIAutomationElement, UIA_DocumentControlTypeId, UIA_GroupControlTypeId,
            UIA_CustomControlTypeId, UIA_PaneControlTypeId, UIA_IsPasswordPropertyId,
            TreeScope_Descendants,
        };

        let Some(automation) = &self.automation else { return false; };

        let element: IUIAutomationElement = match unsafe { automation.GetFocusedElement() } {
            Ok(el) => el,
            Err(_) => return false,
        };

        // Direct flag (covers native password controls).
        if unsafe { element.CurrentIsPassword() }
            .map(|flag| flag.as_bool())
            .unwrap_or(false)
        {
            return true;
        }

        // Container detection: if the focused node is a document/pane/custom/
        // group wrapper (typical for browser render areas), descend to find a
        // password field among its children.
        let control_type = match unsafe { element.CurrentControlType() } {
            Ok(ct) => ct,
            Err(_) => return false,
        };
        let is_container = control_type == UIA_DocumentControlTypeId
            || control_type == UIA_PaneControlTypeId
            || control_type == UIA_CustomControlTypeId
            || control_type == UIA_GroupControlTypeId;
        if !is_container {
            return false;
        }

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
        window.on_window_event(move |event| match event {
            tauri::WindowEvent::CloseRequested { .. } => { let _ = visibility_for_window.set_text("显示鸦鸦"); },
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

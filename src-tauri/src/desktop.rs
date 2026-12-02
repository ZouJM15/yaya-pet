use tauri::{menu::{Menu, MenuItem}, tray::TrayIconBuilder, AppHandle, Emitter, Manager};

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

    pub fn focused(&self) -> bool {
        let Some(automation) = &self.automation else { return false; };
        unsafe { automation.GetFocusedElement().and_then(|element| element.CurrentIsPassword()).map(|flag| flag.as_bool()).unwrap_or(false) }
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
    let show_item = MenuItem::with_id(app, "show", "显示小梅", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(app, "hide", "隐藏小梅", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "打开设置", true, None::<&str>)?;
    let privacy = MenuItem::with_id(app, "privacy", "切换手动隐私", true, None::<&str>)?;
    let auto = MenuItem::with_id(app, "auto", "恢复自动行为", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "找回屏幕中央", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &hide_item, &settings, &privacy, &auto, &reset, &quit])?;

    let mut rgba = vec![0u8; 32 * 32 * 4];
    for y in 0i32..32 {
        for x in 0i32..32 {
            let body = (x - 16).pow(2) + (y - 17).pow(2) < 196;
            let eye = ((x - 10).pow(2) + (y - 14).pow(2) < 8) || ((x - 22).pow(2) + (y - 14).pow(2) < 8);
            let i = ((y * 32 + x) * 4) as usize;
            if body { rgba[i..i + 4].copy_from_slice(if eye { &[226, 58, 78, 255] } else { &[36, 37, 44, 255] }); }
        }
    }
    let icon = tauri::image::Image::new_owned(rgba, 32, 32);
    TrayIconBuilder::with_id("mephisto")
        .icon(icon)
        .tooltip("梅菲斯特桌宠")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show(app),
            "hide" => {
                let _ = app.emit("desktop-visibility", false);
                if let Some(w) = app.get_webview_window("main") { let _ = w.hide(); }
            },
            "reset" => { show(app); if let Some(w) = app.get_webview_window("main") { let _ = w.center(); } },
            "quit" => app.exit(0),
            action => { show(app); let _ = app.emit("desktop-action", action); },
        })
        .build(app)?;

    if let Some(window) = app.get_webview_window("main") {
        if let (Ok(pos), Ok(size), Ok(monitors)) = (window.outer_position(), window.outer_size(), window.available_monitors()) {
            let visible = monitors.iter().any(|m| {
                let p = m.position(); let s = m.size();
                pos.x + size.width as i32 > p.x + 80 && pos.y + size.height as i32 > p.y + 80
                    && pos.x < p.x + s.width as i32 - 80 && pos.y < p.y + s.height as i32 - 80
            });
            if !visible { let _ = window.center(); }
        }
    }
    start_password_watcher(app.handle().clone());
    Ok(())
}

#[cfg(windows)]
fn start_password_watcher(app: AppHandle) {
    std::thread::spawn(move || unsafe {
        use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
        use windows::Win32::UI::Accessibility::{CUIAutomation, IUIAutomation};
        if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() { return; }
        let Ok(automation): Result<IUIAutomation, _> = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) else { return; };
        let mut previous = false;
        loop {
            // Only inspect the password flag. Never request the control's text or value.
            if let Ok(focused) = automation.GetFocusedElement() {
                if let Ok(flag) = focused.CurrentIsPassword() {
                    let password = flag.as_bool();
                    if password != previous {
                        previous = password;
                        let _ = app.emit("privacy-mode", password);
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    });
}

#[cfg(not(windows))]
fn start_password_watcher(_: AppHandle) {}

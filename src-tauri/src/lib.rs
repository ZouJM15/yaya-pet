use rdev::{listen, Button, Event, EventType, Key};
use serde::Serialize;
use std::thread;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

mod desktop;
mod desktop_settings;
mod logger;
#[cfg(target_os = "macos")]
mod macos_hid;
#[cfg(target_os = "macos")]
mod macos_updater;
#[cfg(windows)]
mod updater;
#[cfg(windows)]
mod win_guard;
static INPUT_READY: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn desktop_ready() -> bool {
    INPUT_READY.load(Ordering::Relaxed)
}

#[tauri::command]
fn foreground_fullscreen(window: tauri::WebviewWindow) -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::{HWND, RECT};
        use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect, IsIconic, IsWindowVisible};

        let foreground = unsafe { GetForegroundWindow() };
        let own = match window.hwnd() { Ok(handle) => HWND(handle.0), Err(_) => return false };
        if foreground.0.is_null() || foreground == own ||
            !unsafe { IsWindowVisible(foreground) }.as_bool() || unsafe { IsIconic(foreground) }.as_bool() {
            return false;
        }
        let Some(monitor) = window.current_monitor().ok().flatten() else { return false; };
        let mut rect = RECT::default();
        if unsafe { GetWindowRect(foreground, &mut rect) }.is_err() { return false; }
        let position = monitor.position();
        let size = monitor.size();
        let tolerance = 3;
        (rect.left - position.x).abs() <= tolerance &&
            (rect.top - position.y).abs() <= tolerance &&
            (rect.right - position.x - size.width as i32).abs() <= tolerance &&
            (rect.bottom - position.y - size.height as i32).abs() <= tolerance
    }
    #[cfg(not(windows))]
    { let _ = window; false }
}

#[cfg(windows)]
const AUTOSTART_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const AUTOSTART_VALUE: &str = "YayaPet";

#[cfg(target_os = "macos")]
fn macos_launch_agent_path() -> Result<std::path::PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or("无法获取用户主目录")?;
    Ok(std::path::PathBuf::from(home)
        .join("Library")
        .join("LaunchAgents")
        .join("com.yaya.yayapet.plist"))
}

#[tauri::command]
fn autostart_enabled() -> Result<bool, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let output = std::process::Command::new("reg.exe")
            .args(["query", AUTOSTART_KEY, "/v", AUTOSTART_VALUE])
            .creation_flags(0x0800_0000)
            .output()
            .map_err(|e| e.to_string())?;
        Ok(output.status.success())
    }
    #[cfg(target_os = "macos")]
    {
        Ok(macos_launch_agent_path()?.is_file())
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    { Ok(false) }
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        if !enabled && !autostart_enabled()? { return Ok(false); }
        let mut command = std::process::Command::new("reg.exe");
        if enabled {
            let path = std::env::current_exe().map_err(|e| e.to_string())?;
            let launch = format!("\"{}\"", path.display());
            command.args(["add", AUTOSTART_KEY, "/v", AUTOSTART_VALUE, "/t", "REG_SZ", "/d", &launch, "/f"]);
        } else {
            command.args(["delete", AUTOSTART_KEY, "/v", AUTOSTART_VALUE, "/f"]);
        }
        let result = command.creation_flags(0x0800_0000).output().map_err(|e| e.to_string())?;
        if !result.status.success() { return Err("无法更新开机自启设置".into()); }
        Ok(enabled)
    }
    #[cfg(target_os = "macos")]
    {
        let plist_path = macos_launch_agent_path()?;
        if enabled {
            if let Some(parent) = plist_path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let plist = format!(
                r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.yaya.yayapet</string>
  <key>ProgramArguments</key>
  <array>
    <string>{}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
"#,
                exe.display()
            );
            std::fs::write(&plist_path, plist).map_err(|e| e.to_string())?;
        } else if plist_path.exists() {
            std::fs::remove_file(&plist_path).map_err(|e| e.to_string())?;
        }
        Ok(enabled)
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    { let _ = enabled; Err("此平台暂不支持开机自启".into()) }
}

#[tauri::command]
fn get_desktop_update_status() -> Result<serde_json::Value, String> {
    #[cfg(windows)]
    return serde_json::to_value(updater::get_update_status().map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string());
    #[cfg(target_os = "macos")]
    return macos_updater::status();
    #[cfg(not(any(windows, target_os = "macos")))]
    Ok(serde_json::json!({
        "currentVersion": env!("CARGO_PKG_VERSION"),
        "state": "unsupported",
        "latestVersion": null,
        "checking": false,
    }))
}

#[tauri::command]
async fn check_desktop_update(app: AppHandle, force: Option<bool>) -> Result<Option<String>, String> {
    #[cfg(windows)]
    { let _ = app; return updater::check_windows_update(force.unwrap_or(false)).await; }
    #[cfg(target_os = "macos")]
    return macos_updater::check(&app, force.unwrap_or(false)).await;
    #[cfg(not(any(windows, target_os = "macos")))]
    { let _ = (app, force); Err("当前系统暂不支持应用内更新".into()) }
}

#[tauri::command]
async fn install_desktop_update(app: AppHandle, version: String) -> Result<(), String> {
    #[cfg(windows)]
    return updater::install_windows_update(app, version).await;
    #[cfg(target_os = "macos")]
    return macos_updater::install(app, version).await;
    #[cfg(not(any(windows, target_os = "macos")))]
    { let _ = (app, version); Err("当前系统暂不支持应用内更新".into()) }
}

#[tauri::command]
fn set_window_bounds(window: tauri::WebviewWindow, x: i32, y: i32, width: u32, height: u32) -> Result<(), String> {
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let px = (x as f64 * scale).round() as i32;
    let py = (y as f64 * scale).round() as i32;
    window
        .set_size(tauri::LogicalSize::new(f64::from(width), f64::from(height)))
        .map_err(|e| e.to_string())?;
    window
        .set_position(tauri::PhysicalPosition::new(px, py))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn move_window_fast(window: tauri::WebviewWindow, x: i32, y: i32) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return window.set_position(tauri::LogicalPosition::new(x as f64, y as f64))
        .map_err(|e| e.to_string());

    #[cfg(not(target_os = "macos"))]
    {
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let px = (x as f64 * scale).round() as i32;
        let py = (y as f64 * scale).round() as i32;

        #[cfg(windows)]
        {
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER};
        let hwnd = windows::Win32::Foundation::HWND(window.hwnd().map_err(|e| e.to_string())?.0);
        unsafe { SetWindowPos(hwnd, None, px, py, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER) }
            .map_err(|e| e.to_string())
        }
        #[cfg(not(windows))]
        window.set_position(tauri::PhysicalPosition::new(px, py)).map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn configure_macos_pet_window(window: tauri::WebviewWindow, topmost: bool, yield_fullscreen: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let main_window = window.clone();
        window.run_on_main_thread(move || desktop::configure_macos_pet_window(&main_window, topmost, yield_fullscreen))
            .map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, topmost, yield_fullscreen);
        Ok(())
    }
}

#[tauri::command]
fn reset_window_center(app: AppHandle) {
    desktop::show(&app);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.center();
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    logger::log("INFO", "App exiting via quit_app");
    app.exit(0);
}

#[tauri::command]
fn open_log_folder() -> Result<String, String> {
    logger::open_log_folder()
}

#[tauri::command]
fn write_frontend_log(level: String, message: String) {
    logger::log(&level, &message);
}

#[tauri::command]
fn set_edge_dock_side(side: String) {
    desktop::set_edge_dock(&side);
}

#[derive(Clone, Serialize)]
struct KeyEventPayload {
    key: String,
    zone: &'static str,
    pressed: bool,
}

#[derive(Clone, Serialize)]
struct MouseEventPayload {
    nx: f64,
    ny: f64,
    #[serde(rename = "clientX")]
    client_x: f64,
    #[serde(rename = "clientY")]
    client_y: f64,
    #[serde(rename = "screenX")]
    screen_x: f64,
    #[serde(rename = "screenY")]
    screen_y: f64,
}

#[derive(Clone, Serialize)]
struct MouseClickPayload {
    button: &'static str,
    pressed: bool,
}

#[derive(Clone, Serialize)]
struct MouseWheelPayload {
    #[serde(rename = "deltaY")]
    delta_y: i64,
}

fn classify_key(key: &Key) -> &'static str {
    match key {
        Key::Space => "space",
        Key::BackQuote
        | Key::Num1
        | Key::Num2
        | Key::Num3
        | Key::Num4
        | Key::Num5
        | Key::Tab
        | Key::KeyQ
        | Key::KeyW
        | Key::KeyE
        | Key::KeyR
        | Key::KeyT
        | Key::CapsLock
        | Key::KeyA
        | Key::KeyS
        | Key::KeyD
        | Key::KeyF
        | Key::KeyG
        | Key::ShiftLeft
        | Key::KeyZ
        | Key::KeyX
        | Key::KeyC
        | Key::KeyV
        | Key::KeyB
        | Key::ControlLeft
        | Key::Alt
        | Key::Escape
        | Key::F1
        | Key::F2
        | Key::F3
        | Key::F4
        | Key::F5 => "left",
        _ => "right",
    }
}

#[cfg(target_os = "macos")]
fn macos_cursor_position() -> Option<(f64, f64)> {
    use std::ffi::c_void;

    #[repr(C)]
    struct Point { x: f64, y: f64 }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const c_void) -> *const c_void;
        fn CGEventGetLocation(event: *const c_void) -> Point;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(value: *const c_void);
    }

    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if event.is_null() { return None; }
        let point = CGEventGetLocation(event);
        CFRelease(event);
        Some((point.x, point.y))
    }
}

fn start_global_input_listener(app: AppHandle) {
    thread::spawn(move || {
        let (sender, receiver) = std::sync::mpsc::sync_channel::<(EventType, bool)>(64);
        #[cfg(target_os = "macos")]
        {
            desktop::ensure_macos_input_permissions();
            macos_hid::start(sender.clone());
        }
        #[cfg(target_os = "macos")]
        {
            let cursor_sender = sender.clone();
            thread::spawn(move || {
                let mut previous = None;
                loop {
                    thread::sleep(Duration::from_millis(25));
                    let Some((x, y)) = macos_cursor_position() else { continue };
                    if previous != Some((x, y)) {
                        previous = Some((x, y));
                        if matches!(cursor_sender.try_send((EventType::MouseMove { x, y }, false)), Err(std::sync::mpsc::TrySendError::Disconnected(_))) {
                            break;
                        }
                    }
                }
            });
        }
        let status_app = app.clone();
        thread::spawn(move || {
            #[cfg(not(target_os = "macos"))]
            {
                INPUT_READY.store(true, Ordering::Relaxed);
                let mut last_motion = Instant::now() - Duration::from_secs(1);
                let result = listen(move |event: Event| {
                    if matches!(event.event_type, EventType::MouseMove { .. }) {
                        if last_motion.elapsed() < Duration::from_millis(25) { return; }
                        last_motion = Instant::now();
                    }
                    // The OS input hook must return immediately. Window queries and
                    // JavaScript delivery belong on this worker's receiver thread.
                    let _ = sender.try_send((event.event_type, true));
                });
                INPUT_READY.store(false, Ordering::Relaxed);
                let _ = status_app.emit("input-status", false);
                match result {
                    Err(err) => logger::log("WARN", &format!("Global input listener failed: {err:?}")),
                    Ok(()) => logger::log("WARN", "Global input listener stopped"),
                }
            }
            #[cfg(target_os = "macos")]
            {
                let mut logged_failure = false;
                loop {
                    let tap_sender = sender.clone();
                    let mut last_motion = Instant::now() - Duration::from_secs(1);
                    let result = listen(move |event: Event| {
                        if matches!(event.event_type, EventType::MouseMove { .. }) {
                            if last_motion.elapsed() < Duration::from_millis(25) { return; }
                            last_motion = Instant::now();
                        }
                        let _ = tap_sender.try_send((event.event_type, true));
                    });
                    if !logged_failure {
                        logged_failure = true;
                        match result {
                            Err(err) => logger::log("WARN", &format!("macOS CGEventTap failed (will retry automatically): {err:?}")),
                            Ok(()) => logger::log("WARN", "macOS CGEventTap stopped (will retry automatically)"),
                        }
                    }
                    thread::sleep(Duration::from_secs(3));
                }
            }
        });
        let mut last_mouse = Instant::now() - Duration::from_secs(1);
        let mut last_unknown_log = Instant::now() - Duration::from_secs(30);
        let password_detector = desktop::PasswordDetector::new();
        let mut password_focused = false;
        let mut pressed_keys = std::collections::HashSet::<Key>::new();
        #[cfg(target_os = "macos")]
        let mut last_tap_motion = None::<Instant>;
        #[cfg(target_os = "macos")]
        let mut logged_key_sources = [false; 2];
        #[cfg(target_os = "macos")]
        let mut recent_keys = std::collections::HashMap::<Key, (bool, bool, Instant)>::new();
        for (event_type, from_tap) in receiver {
        #[cfg(not(target_os = "macos"))]
        let _ = from_tap;
        #[cfg(target_os = "macos")]
        {
            if (from_tap || matches!(event_type, EventType::KeyPress(_) | EventType::KeyRelease(_)))
                && !INPUT_READY.swap(true, Ordering::Relaxed)
            {
                logger::log("INFO", "macOS global input listener received its first event");
                let _ = app.emit("input-status", true);
            }
            if matches!(event_type, EventType::MouseMove { .. }) {
                if from_tap {
                    last_tap_motion = Some(Instant::now());
                } else if last_tap_motion.is_some_and(|at| at.elapsed() < Duration::from_millis(80)) {
                    continue;
                }
            }
            let key_event = match &event_type {
                EventType::KeyPress(key) => Some((*key, true)),
                EventType::KeyRelease(key) => Some((*key, false)),
                _ => None,
            };
            if let Some((key, pressed)) = key_event {
                let source = usize::from(from_tap);
                if !logged_key_sources[source] && !matches!(key, Key::Unknown(_)) {
                    logged_key_sources[source] = true;
                    let channel = if from_tap { "CGEventTap" } else { "IOHIDManager" };
                    logger::log("INFO", &format!("macOS {channel} delivered its first keyboard event"));
                }
                if desktop::macos_password_active() {
                    recent_keys.clear();
                    continue;
                }
                let duplicate = recent_keys.get(&key).is_some_and(|&(previous_pressed, previous_source, at)| {
                    previous_pressed == pressed && previous_source != from_tap &&
                        at.elapsed() < Duration::from_millis(60)
                });
                if duplicate { continue; }
                recent_keys.insert(key, (pressed, from_tap, Instant::now()));
            }
        }
        match event_type {
            EventType::KeyPress(key) => {
                if matches!(key, Key::Unknown(_)) {
                    if last_unknown_log.elapsed() >= Duration::from_secs(10) {
                        last_unknown_log = Instant::now();
                        logger::log("WARN", &format!("Ignored non-keyboard HID key press: {:?}", key));
                    }
                    continue;
                }
                if !pressed_keys.insert(key) { continue; }
                let focused = desktop::password_mask_active(&password_detector);
                if focused != password_focused {
                    password_focused = focused;
                    let _ = app.emit("privacy-mode", focused);
                }
                if focused {
                    pressed_keys.clear();
                    continue;
                }
                let payload = KeyEventPayload {
                    key: format!("{:?}", key),
                    zone: classify_key(&key),
                    pressed: true,
                };
                let _ = app.emit("global-key", payload);
            }
            EventType::KeyRelease(key) => {
                if matches!(key, Key::Unknown(_)) {
                    continue;
                }
                pressed_keys.remove(&key);
                let focused = desktop::password_mask_active(&password_detector);
                if focused != password_focused {
                    password_focused = focused;
                    let _ = app.emit("privacy-mode", focused);
                }
                if focused { continue; }
                let payload = KeyEventPayload {
                    key: format!("{:?}", key),
                    zone: classify_key(&key),
                    pressed: false,
                };
                let _ = app.emit("global-key", payload);
            }
            EventType::MouseMove { x, y } => {
                if last_mouse.elapsed() < Duration::from_millis(10) { continue; }
                last_mouse = Instant::now();
                if let Some(window) = app.get_webview_window("main") {
                    if let (Ok(pos), Ok(scale)) = (window.inner_position(), window.scale_factor()) {
                        #[cfg(target_os = "macos")]
                        let (px, py) = (x * scale, y * scale);
                        #[cfg(not(target_os = "macos"))]
                        let (px, py) = (x, y);
                        let monitor = window.available_monitors().ok().and_then(|monitors| {
                            monitors.into_iter().find(|m| {
                                let p = m.position(); let s = m.size();
                                px >= p.x as f64 && py >= p.y as f64 && px < p.x as f64 + s.width as f64 && py < p.y as f64 + s.height as f64
                            })
                        });
                        if let Some(monitor) = monitor {
                            let nx = ((px - monitor.position().x as f64) / monitor.size().width as f64 * 2.0 - 1.0).clamp(-1.0, 1.0);
                            let ny = ((py - monitor.position().y as f64) / monitor.size().height as f64 * 2.0 - 1.0).clamp(-1.0, 1.0);
                            let _ = app.emit("global-mouse", MouseEventPayload {
                                nx,
                                ny,
                                client_x: (px - pos.x as f64) / scale,
                                client_y: (py - pos.y as f64) / scale,
                                screen_x: px / scale,
                                screen_y: py / scale,
                            });
                        }
                    }
                }
            }
            EventType::ButtonPress(btn) => {
                let button = match btn {
                    Button::Left => "left",
                    Button::Right => "right",
                    Button::Middle => "middle",
                    _ => continue,
                };
                let _ = app.emit(
                    "global-mouse-click",
                    MouseClickPayload {
                        button,
                        pressed: true,
                    },
                );
            }
            EventType::ButtonRelease(btn) => {
                let button = match btn {
                    Button::Left => "left",
                    Button::Right => "right",
                    Button::Middle => "middle",
                    _ => continue,
                };
                let _ = app.emit(
                    "global-mouse-click",
                    MouseClickPayload {
                        button,
                        pressed: false,
                    },
                );
            }
            EventType::Wheel { delta_y, .. } => {
                let _ = app.emit("global-mouse-wheel", MouseWheelPayload { delta_y });
            }
        }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    logger::init();
    #[cfg(windows)]
    {
        win_guard::init_kill_on_close_job();
        win_guard::configure_webview2_user_data_dir();
    }

    let build_result = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            logger::log("INFO", "Second instance detected; waking existing window");
            desktop::show(app);
        }))
        .plugin(tauri_plugin_window_state::Builder::default()
            .with_state_flags(tauri_plugin_window_state::StateFlags::POSITION)
            .build())
        .invoke_handler(tauri::generate_handler![desktop_ready, foreground_fullscreen, autostart_enabled, set_autostart_enabled, configure_macos_pet_window, get_desktop_update_status, check_desktop_update, install_desktop_update, set_window_bounds, move_window_fast, reset_window_center, quit_app, open_log_folder, write_frontend_log, set_edge_dock_side, desktop::set_tree_bounds, desktop_settings::get_settings, desktop_settings::update_settings, desktop_settings::create_settings_window, desktop_settings::hide_settings_window, desktop_settings::open_holiday_card_window, desktop_settings::close_holiday_card_window])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                desktop::disable_macos_app_nap();
            }
            #[cfg(target_os = "macos")]
            if macos_updater::enabled() {
                match app.handle().plugin(tauri_plugin_updater::Builder::new()
                    .pubkey(macos_updater::public_key()).build()) {
                    Ok(()) => {
                        macos_updater::set_initialized();
                        logger::log("INFO", "Mac updater initialized");
                        let handle = app.handle().clone();
                        tauri::async_runtime::spawn(async move {
                            if let Err(error) = macos_updater::check(&handle, false).await {
                                logger::log("WARN", &format!("Mac update check failed: {error}"));
                            }
                        });
                    }
                    Err(error) => logger::log("WARN", &format!("Mac updater initialization failed: {error}")),
                }
            }
            #[cfg(target_os = "macos")]
            if !macos_updater::enabled() {
                logger::log("INFO", "Mac updater disabled: public key not configured");
            }
            desktop::setup(app)?;
            start_global_input_listener(app.handle().clone());
            #[cfg(windows)]
            tauri::async_runtime::spawn(async {
                if let Err(error) = updater::check_windows_update(false).await {
                    logger::log("WARN", &format!("Windows update check failed: {error}"));
                }
            });
            logger::log("INFO", "App setup completed");
            Ok(())
        })
        .build(tauri::generate_context!());

    match build_result {
        Ok(app) => {
            app.run(|app_handle, event| {
                #[cfg(target_os = "macos")]
                if let tauri::RunEvent::Reopen { .. } = event {
                    desktop::show(app_handle);
                }
                #[cfg(not(target_os = "macos"))]
                let _ = (app_handle, event);
            });
        }
        Err(err) => {
            let msg = format!("鸦鸦桌宠启动失败：\n{err}\n\n诊断日志目录：{}", logger::log_dir().display());
            logger::log("ERROR", &format!("Tauri build failed: {err}"));
            #[cfg(windows)]
            win_guard::show_startup_error_box("鸦鸦桌宠启动失败", &msg);
            #[cfg(not(windows))]
            panic!("{msg}");
        }
    }
}

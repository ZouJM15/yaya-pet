use rdev::{listen, Button, Event, EventType, Key};
use serde::Serialize;
use serde_json::{json, Value};
use std::thread;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

mod desktop;
static INPUT_READY: AtomicBool = AtomicBool::new(false);
static KEY_EVENTS: AtomicU64 = AtomicU64::new(0);
static MOUSE_EVENTS: AtomicU64 = AtomicU64::new(0);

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
    #[cfg(not(windows))]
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
    #[cfg(not(windows))]
    { let _ = enabled; Err("此平台暂不支持开机自启".into()) }
}

#[tauri::command]
fn set_window_bounds(window: tauri::WebviewWindow, x: i32, y: i32, width: u32, height: u32) -> Result<(), String> {
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let px = (x as f64 * scale).round() as i32;
    let py = (y as f64 * scale).round() as i32;
    let pw = (width as f64 * scale).round() as i32;
    let ph = (height as f64 * scale).round() as i32;

    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER};
        let hwnd = windows::Win32::Foundation::HWND(window.hwnd().map_err(|e| e.to_string())?.0);
        unsafe { SetWindowPos(hwnd, None, px, py, pw, ph, SWP_NOACTIVATE | SWP_NOZORDER) }
            .map_err(|e| e.to_string())
    }

    #[cfg(not(windows))]
    {
        window.set_position(tauri::PhysicalPosition::new(px, py)).map_err(|e| e.to_string())?;
        window.set_size(tauri::PhysicalSize::new(pw as u32, ph as u32)).map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn move_window_fast(window: tauri::WebviewWindow, x: i32, y: i32) -> Result<(), String> {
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
    {
        window.set_position(tauri::PhysicalPosition::new(px, py)).map_err(|e| e.to_string())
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
    app.exit(0);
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

#[derive(Clone, Serialize)]
struct McpCommandPayload {
    action: String,
    mood: Option<String>,
    text: Option<String>,
    #[serde(rename = "durationMs")]
    duration_ms: Option<u64>,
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

fn start_global_input_listener(app: AppHandle) {
    thread::spawn(move || {
        let (sender, receiver) = std::sync::mpsc::channel();
        let status_app = app.clone();
        thread::spawn(move || {
            INPUT_READY.store(true, Ordering::Relaxed);
            let mut last_motion = Instant::now() - Duration::from_secs(1);
            let result = listen(move |event: Event| {
                if matches!(event.event_type, EventType::MouseMove { .. }) {
                    if last_motion.elapsed() < Duration::from_millis(25) { return; }
                    last_motion = Instant::now();
                }
                // The OS input hook must return immediately. Window queries and
                // JavaScript delivery belong on this worker's receiver thread.
                let _ = sender.send(event.event_type);
            });
            INPUT_READY.store(false, Ordering::Relaxed);
            let _ = status_app.emit("input-status", false);
            if let Err(err) = result { eprintln!("Global input listener error: {:?}", err); }
        });
        let mut last_mouse = Instant::now() - Duration::from_secs(1);
        let password_detector = desktop::PasswordDetector::new();
        let mut password_focused = false;
        for event_type in receiver {
        match event_type {
            EventType::KeyPress(key) => {
                let focused = password_detector.focused();
                if focused != password_focused {
                    password_focused = focused;
                    let _ = app.emit("privacy-mode", focused);
                }
                if focused { continue; }
                KEY_EVENTS.fetch_add(1, Ordering::Relaxed);
                let payload = KeyEventPayload {
                    key: format!("{:?}", key),
                    zone: classify_key(&key),
                    pressed: true,
                };
                let _ = app.emit("global-key", payload);
            }
            EventType::KeyRelease(key) => {
                let focused = password_detector.focused();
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
                MOUSE_EVENTS.fetch_add(1, Ordering::Relaxed);
                if last_mouse.elapsed() < Duration::from_millis(10) { continue; }
                last_mouse = Instant::now();
                if let Some(window) = app.get_webview_window("main") {
                    let monitor = window.available_monitors().ok().and_then(|monitors| {
                        monitors.into_iter().find(|m| {
                            let p = m.position(); let s = m.size();
                            x >= p.x as f64 && y >= p.y as f64 && x < p.x as f64 + s.width as f64 && y < p.y as f64 + s.height as f64
                        })
                    });
                    if let (Some(monitor), Ok(pos), Ok(scale)) = (monitor, window.inner_position(), window.scale_factor()) {
                        let nx = ((x - monitor.position().x as f64) / monitor.size().width as f64 * 2.0 - 1.0).clamp(-1.0, 1.0);
                        let ny = ((y - monitor.position().y as f64) / monitor.size().height as f64 * 2.0 - 1.0).clamp(-1.0, 1.0);
                        let _ = app.emit("global-mouse", MouseEventPayload {
                            nx,
                            ny,
                            client_x: (x - pos.x as f64) / scale,
                            client_y: (y - pos.y as f64) / scale,
                            screen_x: x / scale,
                            screen_y: y / scale,
                        });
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

fn start_mcp_server(app: AppHandle) {
    thread::spawn(move || {
        let server = match tiny_http::Server::http("127.0.0.1:17420") {
            Ok(s) => s,
            Err(e) => {
                eprintln!("MCP HTTP server failed to bind 127.0.0.1:17420: {}", e);
                return;
            }
        };

        for mut request in server.incoming_requests() {
            let mut body = String::new();
            if request.as_reader().read_to_string(&mut body).is_err() {
                continue;
            }

            let req_json: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let id = req_json.get("id").cloned().unwrap_or(Value::Null);
            let method = req_json
                .get("method")
                .and_then(|m| m.as_str())
                .unwrap_or("");

            let result = match method {
                "initialize" => json!({
                    "protocolVersion": "2024-11-05",
                    "serverInfo": { "name": "yaya-pet", "version": "0.1.0" },
                    "capabilities": { "tools": {} }
                }),
                "tools/list" => json!({
                    "tools": [
                        {
                            "name": "set_mood",
                            "description": "Switch Yaya's expression/mood (normal, privacy, angry, bored, sleep, thinking, proud, elegant, alert, reject, dizzy)",
                            "inputSchema": {
                                "type": "object",
                                "properties": {
                                    "mood": { "type": "string" }
                                },
                                "required": ["mood"]
                            }
                        },
                        {
                            "name": "speak",
                            "description": "Show a speech bubble above Yaya",
                            "inputSchema": {
                                "type": "object",
                                "properties": {
                                    "text": { "type": "string" },
                                    "durationMs": { "type": "number" }
                                },
                                "required": ["text"]
                            }
                        },
                        {
                            "name": "get_runtime_status",
                            "description": "Read whether global input is listening and cumulative event counts, without key values",
                            "inputSchema": { "type": "object", "properties": {} }
                        }
                    ]
                }),
                "tools/call" => {
                    let params = req_json.get("params").cloned().unwrap_or(Value::Null);
                    let name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    let args = params.get("arguments").cloned().unwrap_or(Value::Null);

                    match name {
                        "get_runtime_status" => json!({ "content": [{ "type": "text", "text": json!({
                            "inputReady": INPUT_READY.load(Ordering::Relaxed),
                            "keyEvents": KEY_EVENTS.load(Ordering::Relaxed),
                            "mouseEvents": MOUSE_EVENTS.load(Ordering::Relaxed)
                        }).to_string() }] }),
                        "set_mood" => {
                            let mood = args
                                .get("mood")
                                .and_then(|v| v.as_str())
                                .unwrap_or("normal")
                                .to_string();
                            let _ = app.emit(
                                "mcp-command",
                                McpCommandPayload {
                                    action: "set_mood".into(),
                                    mood: Some(mood.clone()),
                                    text: None,
                                    duration_ms: None,
                                },
                            );
                            json!({ "content": [{ "type": "text", "text": format!("Yaya mood set to {}", mood) }] })
                        }
                        "speak" => {
                            let text = args
                                .get("text")
                                .and_then(|v| v.as_str())
                                .unwrap_or("嘎！")
                                .to_string();
                            let duration_ms = args.get("durationMs").and_then(|v| v.as_u64());
                            let _ = app.emit(
                                "mcp-command",
                                McpCommandPayload {
                                    action: "speak".into(),
                                    mood: None,
                                    text: Some(text.clone()),
                                    duration_ms,
                                },
                            );
                            json!({ "content": [{ "type": "text", "text": format!("Yaya said: {}", text) }] })
                        }
                        _ => json!({ "content": [{ "type": "text", "text": "Unknown tool" }], "isError": true }),
                    }
                }
                _ => json!({}),
            };

            let response_json = json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": result
            });

            let header = tiny_http::Header::from_bytes(
                &b"Content-Type"[..],
                &b"application/json"[..],
            )
            .unwrap();
            let resp = tiny_http::Response::from_string(response_json.to_string()).with_header(header);
            let _ = request.respond(resp);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| desktop::show(app)))
        .plugin(tauri_plugin_window_state::Builder::default()
            .with_state_flags(tauri_plugin_window_state::StateFlags::POSITION)
            .build())
        .invoke_handler(tauri::generate_handler![desktop_ready, foreground_fullscreen, autostart_enabled, set_autostart_enabled, set_window_bounds, move_window_fast, reset_window_center, quit_app])
        .setup(|app| {
            desktop::setup(app)?;
            let handle = app.handle().clone();
            start_global_input_listener(handle.clone());
            start_mcp_server(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Yaya Pet");
}

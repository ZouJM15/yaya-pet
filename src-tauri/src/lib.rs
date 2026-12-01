use rdev::{listen, Button, Event, EventType, Key};
use serde::Serialize;
use serde_json::{json, Value};
use std::thread;
use tauri::{AppHandle, Emitter};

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
        let callback = move |event: Event| match event.event_type {
            EventType::KeyPress(key) => {
                let payload = KeyEventPayload {
                    key: format!("{:?}", key),
                    zone: classify_key(&key),
                    pressed: true,
                };
                let _ = app.emit("global-key", payload);
            }
            EventType::KeyRelease(key) => {
                let payload = KeyEventPayload {
                    key: format!("{:?}", key),
                    zone: classify_key(&key),
                    pressed: false,
                };
                let _ = app.emit("global-key", payload);
            }
            EventType::MouseMove { x, y } => {
                // Normalize assuming common 1920x1080 primary screen center
                let nx = ((x / 1920.0) * 2.0 - 1.0).clamp(-1.0, 1.0);
                let ny = ((y / 1080.0) * 2.0 - 1.0).clamp(-1.0, 1.0);
                let _ = app.emit("global-mouse", MouseEventPayload { nx, ny });
            }
            EventType::ButtonPress(btn) => {
                let button = match btn {
                    Button::Left => "left",
                    Button::Right => "right",
                    Button::Middle => "middle",
                    _ => return,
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
                    _ => return,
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
            _ => {}
        };

        if let Err(err) = listen(callback) {
            eprintln!("Global input listener error: {:?}", err);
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
                    "serverInfo": { "name": "mephisto-pet", "version": "0.1.0" },
                    "capabilities": { "tools": {} }
                }),
                "tools/list" => json!({
                    "tools": [
                        {
                            "name": "set_mood",
                            "description": "Switch Mephisto's expression/mood (normal, privacy, angry, bored, sleep, thinking, proud, elegant, alert, reject, dizzy)",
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
                            "description": "Show a speech bubble above Mephisto",
                            "inputSchema": {
                                "type": "object",
                                "properties": {
                                    "text": { "type": "string" },
                                    "durationMs": { "type": "number" }
                                },
                                "required": ["text"]
                            }
                        }
                    ]
                }),
                "tools/call" => {
                    let params = req_json.get("params").cloned().unwrap_or(Value::Null);
                    let name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    let args = params.get("arguments").cloned().unwrap_or(Value::Null);

                    match name {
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
                            json!({ "content": [{ "type": "text", "text": format!("Mephisto mood set to {}", mood) }] })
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
                            json!({ "content": [{ "type": "text", "text": format!("Mephisto said: {}", text) }] })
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
        .setup(|app| {
            let handle = app.handle().clone();
            start_global_input_listener(handle.clone());
            start_mcp_server(handle);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Mephisto Pet");
}

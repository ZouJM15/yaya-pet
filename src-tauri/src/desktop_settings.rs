use std::fs;
use std::collections::BTreeMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const BROWSER_ARGS: &str =
    "--autoplay-policy=no-user-gesture-required --disable-features=AudioServiceOutOfProcess";
const IDLE_DESTROY: Duration = Duration::from_secs(25);
const MAX_SETTINGS_BYTES: usize = 1024 * 1024;
static WINDOW_GENERATION: AtomicU64 = AtomicU64::new(0);
static NEXT_WRITE: AtomicU64 = AtomicU64::new(0);
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());

type Settings = BTreeMap<String, String>;

#[cfg(windows)]
fn apply_rounded_window_region(window: &tauri::WebviewWindow) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, DeleteObject, HGDIOBJ, SetWindowRgn};

    let handle = window.hwnd().map_err(|error| error.to_string())?;
    let size = window.outer_size().map_err(|error| error.to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let diameter = (28.0 * scale).round().max(2.0) as i32;
    let region = unsafe {
        CreateRoundRectRgn(0, 0, size.width as i32, size.height as i32, diameter, diameter)
    };
    if region.0.is_null() {
        return Err("无法创建设置窗口圆角区域".into());
    }
    if unsafe { SetWindowRgn(HWND(handle.0), Some(region), true) } == 0 {
        let _ = unsafe { DeleteObject(HGDIOBJ(region.0)) };
        return Err("无法裁切设置窗口圆角".into());
    }
    // SetWindowRgn owns the region after a successful call.
    Ok(())
}

fn allowed_key(key: &str) -> bool {
    matches!(key,
        "mephisto.preferences.v2" |
        "mephisto.audio.master.v1" |
        "mephisto.audio.volume.v1" |
        "mephisto.audio.channels.v1" |
        "mephisto.audio.enabled.v1" |
        "mephisto.audio.fixed.v1")
}

fn allowed_preference_field(field: &str) -> bool {
    matches!(field,
        "layoutId" | "orientation" | "peckMode" | "gazeMode" |
        "keyboardColorMode" | "keycapTheme" | "keyboardVariant" |
        "micColorMode" | "bubbleTheme" | "lightweightMode" |
        "alwaysOnTop" | "yieldFullscreen" | "showKeyBubbles" |
        "autoPasswordPrivacy" | "petScale" | "petOpacity" |
        "pupilRoundness" | "appearance.tuftStyle" |
        "appearance.tailStyle" | "appearance.scleraColor" |
        "appearance.pupilColor")
}

fn allowed_audio_field(field: &str) -> bool {
    matches!(field,
        "master" | "volume" | "fixed.keyboard" | "fixed.mouse" |
        "fixed.pet" | "fixed.state" | "enabled.song" | "enabled.caw")
}

fn settings_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join("settings.json"))
        .map_err(|error| error.to_string())
}

fn read_settings(app: &AppHandle) -> Result<Settings, String> {
    let path = settings_path(&app)?;
    match fs::read_to_string(path) {
        Ok(value) => {
            if value.len() > MAX_SETTINGS_BYTES { return Err("桌面设置文件过大".into()); }
            serde_json::from_str::<Settings>(&value).map_err(|error| error.to_string())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Settings::new()),
        Err(error) => Err(error.to_string()),
    }
}

fn merge_patch(settings: &mut Settings, patch: &Settings) -> Result<(), String> {
    for (key, value) in patch {
        if let Some(field) = key.strip_prefix("preferences.") {
            let mut preferences = settings.get("mephisto.preferences.v2")
                .and_then(|value| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(value).ok())
                .unwrap_or_default();
            let parsed = serde_json::from_str::<serde_json::Value>(value)
                .map_err(|error| error.to_string())?;
            if let Some(nested) = field.strip_prefix("appearance.") {
                let appearance = preferences.entry("appearance".to_string())
                    .or_insert_with(|| serde_json::json!({}));
                let object = appearance.as_object_mut().ok_or("外观设置格式无效")?;
                object.insert(nested.to_string(), parsed);
            } else {
                preferences.insert(field.to_string(), parsed);
            }
            settings.insert("mephisto.preferences.v2".into(),
                serde_json::to_string(&preferences).map_err(|error| error.to_string())?);
        } else if let Some(field) = key.strip_prefix("audio.") {
            let parsed = serde_json::from_str::<serde_json::Value>(value)
                .map_err(|error| error.to_string())?;
            let (storage_key, nested) = match field.split_once('.') {
                Some(("fixed", nested)) => ("mephisto.audio.fixed.v1", Some(nested)),
                Some(("enabled", nested)) => ("mephisto.audio.enabled.v1", Some(nested)),
                _ if field == "master" => ("mephisto.audio.master.v1", None),
                _ => ("mephisto.audio.volume.v1", None),
            };
            if let Some(nested) = nested {
                let mut groups = settings.get(storage_key)
                    .and_then(|value| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(value).ok())
                    .unwrap_or_default();
                groups.insert(nested.to_string(), parsed);
                settings.insert(storage_key.into(), serde_json::to_string(&groups).map_err(|error| error.to_string())?);
            } else {
                settings.insert(storage_key.into(), parsed.to_string());
            }
        } else {
            settings.insert(key.clone(), value.clone());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<Settings, String> {
    let _guard = SETTINGS_LOCK.lock().map_err(|error| error.to_string())?;
    read_settings(&app)
}

#[tauri::command]
pub fn update_settings(app: AppHandle, patch: Settings, source: Option<String>) -> Result<Settings, String> {
    if patch.is_empty() || patch.iter().any(|(key, value)| {
        !(allowed_key(key) || key.strip_prefix("preferences.").is_some_and(allowed_preference_field)
            || key.strip_prefix("audio.").is_some_and(allowed_audio_field))
            || value.len() > MAX_SETTINGS_BYTES
    }) {
        return Err("桌面设置更新无效".into());
    }
    let _guard = SETTINGS_LOCK.lock().map_err(|error| error.to_string())?;
    let mut settings = read_settings(&app)?;
    merge_patch(&mut settings, &patch)?;
    let value = serde_json::to_string(&settings).map_err(|error| error.to_string())?;
    if value.len() > MAX_SETTINGS_BYTES { return Err("桌面设置文件过大".into()); }
    let path = settings_path(&app)?;
    let parent = path.parent().ok_or("桌面设置路径无效")?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let temporary = path.with_extension(format!("json.{}.{}.tmp", std::process::id(),
        NEXT_WRITE.fetch_add(1, Ordering::Relaxed)));
    let write_result = fs::write(&temporary, value).and_then(|()| fs::rename(&temporary, &path));
    if write_result.is_err() { let _ = fs::remove_file(temporary); }
    write_result.map_err(|error| error.to_string())?;
    let _ = app.emit("desktop-settings-changed", serde_json::json!({
        "source": source.unwrap_or_default(), "settings": settings, "patch": patch,
    }));
    Ok(settings)
}

#[tauri::command]
pub async fn create_settings_window(app: AppHandle) -> Result<(), String> {
    WINDOW_GENERATION.fetch_add(1, Ordering::SeqCst);
    if app.get_webview_window("settings").is_some() {
        return Ok(());
    }
    let (sender, receiver) = std::sync::mpsc::sync_channel(1);
    let on_main = app.clone();
    app.run_on_main_thread(move || {
        let result = if on_main.get_webview_window("settings").is_some() {
            Ok(())
        } else {
            tauri::WebviewWindowBuilder::new(
                &on_main,
                "settings",
                tauri::WebviewUrl::App("menu.html".into()),
            )
            .title("鸦鸦桌宠设置")
            .inner_size(306.0, 440.0)
            .decorations(false)
            .resizable(false)
            .transparent(true)
            .shadow(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .visible(false)
            .additional_browser_args(BROWSER_ARGS)
            .build()
            .map(|window| {
                #[cfg(windows)]
                {
                    let resized_window = window.clone();
                    window.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::Resized(_)) {
                            if let Err(error) = apply_rounded_window_region(&resized_window) {
                                eprintln!("设置窗口圆角更新失败: {error}");
                            }
                        }
                    });
                    if let Err(error) = apply_rounded_window_region(&window) {
                        eprintln!("设置窗口圆角创建失败: {error}");
                    }
                }
            })
            .map_err(|error| error.to_string())
        };
        let _ = sender.send(result);
    })
    .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || receiver.recv().map_err(|error| error.to_string())?)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn hide_settings_window(app: AppHandle) -> Result<(), String> {
    let generation = WINDOW_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if let Some(window) = app.get_webview_window("settings") {
        window.hide().map_err(|error| error.to_string())?;
    }
    std::thread::spawn(move || {
        std::thread::sleep(IDLE_DESTROY);
        if WINDOW_GENERATION.load(Ordering::SeqCst) != generation {
            return;
        }
        let on_main = app.clone();
        let _ = app.run_on_main_thread(move || {
            if WINDOW_GENERATION.load(Ordering::SeqCst) == generation {
                if let Some(window) = on_main.get_webview_window("settings") {
                    if !window.is_visible().unwrap_or(true) {
                        let _ = window.destroy();
                    }
                }
            }
        });
    });
    Ok(())
}

fn holiday_card_monitor(app: &AppHandle) -> Option<tauri::Monitor> {
    app.get_webview_window("main")
        .and_then(|pet| pet.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
}

#[cfg(target_os = "macos")]
fn configure_macos_holiday_card_window(window: &tauri::WebviewWindow) {
    use objc::{msg_send, sel, sel_impl};
    const JOIN_ALL_SPACES: usize = 1 << 0;
    const FULLSCREEN_AUXILIARY: usize = 1 << 8;
    const CARD_OVERLAY_LEVEL: isize = 26;
    let Ok(raw) = window.ns_window() else { return };
    let native = raw.cast::<objc::runtime::Object>();
    unsafe {
        let _: () = msg_send![native, setCollectionBehavior: JOIN_ALL_SPACES | FULLSCREEN_AUXILIARY];
        let _: () = msg_send![native, setLevel: CARD_OVERLAY_LEVEL];
    }
}

fn position_holiday_card_window(app: &AppHandle, window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let monitor = holiday_card_monitor(app);
    #[cfg(target_os = "macos")]
    {
        // Raise window level before sizing so AppKit does not clamp the frame below the menu bar.
        configure_macos_holiday_card_window(window);
        if let Some(monitor) = monitor {
            let scale = monitor.scale_factor();
            let pos = monitor.position().to_logical::<f64>(scale);
            let size = monitor.size().to_logical::<f64>(scale);
            window.set_position(pos)?;
            window.set_size(size)?;
        } else {
            window.set_size(tauri::LogicalSize::new(1280.0, 800.0))?;
            let _ = window.center();
        }
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        if let Some(monitor) = monitor {
            window.set_position(*monitor.position())?;
        }
        window.set_fullscreen(true)
    }
}

#[tauri::command]
pub async fn open_holiday_card_window(app: AppHandle, card: String, replay: bool, season: u32) -> Result<(), String> {
    if !matches!(card.as_str(), "choose" | "midnight" | "emerald" | "ivory") {
        return Err("Invalid holiday card".into());
    }
    let url = format!("card.html?card={}&season={}&replay={}", card, season, if replay { 1 } else { 0 });
    let (sender, receiver) = std::sync::mpsc::sync_channel(1);
    let on_main = app.clone();
    app.run_on_main_thread(move || {
        if let Some(existing) = on_main.get_webview_window("holiday-card") {
            let restored = existing.unminimize()
                .and_then(|_| position_holiday_card_window(&on_main, &existing))
                .and_then(|_| existing.show())
                .and_then(|_| existing.set_focus());
            let _ = sender.send(restored.map_err(|error| error.to_string()));
            return;
        }
        let mut builder = tauri::WebviewWindowBuilder::new(
            &on_main,
            "holiday-card",
            tauri::WebviewUrl::App(url.into()),
        )
        .title("冬日来信")
        .decorations(false)
        .resizable(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible(false)
        .additional_browser_args(BROWSER_ARGS);
        #[cfg(target_os = "macos")]
        {
            if let Some(monitor) = holiday_card_monitor(&on_main) {
                let scale = monitor.scale_factor();
                let pos = monitor.position().to_logical::<f64>(scale);
                let size = monitor.size().to_logical::<f64>(scale);
                builder = builder
                    .position(pos.x, pos.y)
                    .inner_size(size.width, size.height);
            } else {
                builder = builder.inner_size(1280.0, 800.0).center();
            }
        }
        let result = builder
            .build()
            .and_then(|window| {
                // Enter borderless fullscreen on the pet's monitor, including the taskbar/menu bar area.
                position_holiday_card_window(&on_main, &window)?;
                window.show()?;
                window.set_focus()
            })
            .map_err(|error| error.to_string());
        let _ = sender.send(result);
    })
    .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || receiver.recv().map_err(|error| error.to_string())?)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn close_holiday_card_window(app: AppHandle) -> Result<(), String> {
    let on_main = app.clone();
    app.run_on_main_thread(move || {
        if let Some(window) = on_main.get_webview_window("holiday-card") {
            let _ = window.destroy();
        }
    })
    .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn patches_preserve_other_preferences_and_audio_groups() {
        let mut settings = Settings::from([
            ("mephisto.preferences.v2".into(), r#"{"layoutId":"98","petOpacity":1,"appearance":{"tailStyle":"fan3"}}"#.into()),
            ("mephisto.audio.fixed.v1".into(), r#"{"keyboard":true,"mouse":true}"#.into()),
        ]);
        let patch = Settings::from([
            ("preferences.layoutId".into(), r#""65""#.into()),
            ("preferences.appearance.tailStyle".into(), r#""none""#.into()),
            ("audio.fixed.keyboard".into(), "false".into()),
        ]);
        merge_patch(&mut settings, &patch).unwrap();
        let prefs: serde_json::Value = serde_json::from_str(&settings["mephisto.preferences.v2"]).unwrap();
        let audio: serde_json::Value = serde_json::from_str(&settings["mephisto.audio.fixed.v1"]).unwrap();
        assert_eq!(prefs["layoutId"], "65");
        assert_eq!(prefs["petOpacity"], 1);
        assert_eq!(prefs["appearance"]["tailStyle"], "none");
        assert_eq!(audio["keyboard"], false);
        assert_eq!(audio["mouse"], true);
    }
}

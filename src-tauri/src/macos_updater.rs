use std::{sync::{atomic::{AtomicBool, Ordering}, Mutex}, time::{Duration, Instant}};
use tauri::{async_runtime::Mutex as AsyncMutex, AppHandle};
use tauri_plugin_updater::{Update, UpdaterExt};

const PUBLIC_KEY: &str = match option_env!("YAYA_MACOS_UPDATER_PUBLIC_KEY") {
    Some(value) => value,
    None => "",
};
#[cfg(feature = "testyaya")]
const ENDPOINT: &str = "https://testyaya.jamiezou.cn/downloads/macos.json";
#[cfg(not(feature = "testyaya"))]
const ENDPOINT: &str = "https://yaya.jamiezou.cn/downloads/macos.json";
const CACHE_TTL: Duration = Duration::from_secs(30 * 60);

struct State {
    result: Option<(Instant, Result<Option<String>, String>)>,
}

static STATE: Mutex<State> = Mutex::new(State { result: None });
static INITIALIZED: AtomicBool = AtomicBool::new(false);

static CHECK_LOCK: AsyncMutex<()> = AsyncMutex::const_new(());
static INSTALL_LOCK: AsyncMutex<()> = AsyncMutex::const_new(());

pub fn enabled() -> bool {
    !PUBLIC_KEY.trim().is_empty()
}

pub fn public_key() -> &'static str {
    PUBLIC_KEY.trim()
}

pub fn set_initialized() {
    INITIALIZED.store(true, Ordering::Release);
}

pub fn status() -> Result<serde_json::Value, String> {
    let state = STATE.lock().map_err(|error| error.to_string())?;
    let (label, version) = match &state.result {
        _ if !enabled() => ("unsupported", None),
        _ if !INITIALIZED.load(Ordering::Acquire) => ("error", None),
        Some((_, Ok(Some(version)))) => ("available", Some(version)),
        Some((_, Ok(None))) => ("current", None),
        Some((_, Err(_))) => ("error", None),
        None => ("unknown", None),
    };
    Ok(serde_json::json!({
        "currentVersion": env!("CARGO_PKG_VERSION"),
        "state": label,
        "latestVersion": version,
        "checking": CHECK_LOCK.try_lock().is_err(),
    }))
}

async fn fetch_update(app: &AppHandle) -> Result<Option<Update>, String> {
    if !enabled() {
        return Err("此构建未配置 Mac 更新签名".into());
    }
    if !INITIALIZED.load(Ordering::Acquire) {
        return Err("Mac 更新插件初始化失败".into());
    }
    let endpoint = ENDPOINT.parse().map_err(|_| "更新地址无效".to_string())?;
    let updater = app.updater_builder()
        .pubkey(PUBLIC_KEY.trim())
        .endpoints(vec![endpoint]).map_err(|error| error.to_string())?
        .timeout(Duration::from_secs(20))
        .build().map_err(|error| error.to_string())?;
    updater.check().await.map_err(|error| error.to_string())
}

pub async fn check(app: &AppHandle, force: bool) -> Result<Option<String>, String> {
    let requested_at = Instant::now();
    let _check = CHECK_LOCK.lock().await;
    {
        let state = STATE.lock().map_err(|error| error.to_string())?;
        if let Some((at, result)) = &state.result {
            if *at >= requested_at || (!force && at.elapsed() < CACHE_TTL) {
                return result.clone();
            }
        }
    }
    let result = fetch_update(app).await.map(|update| update.map(|update| update.version));
    let mut state = STATE.lock().map_err(|error| error.to_string())?;
    state.result = Some((Instant::now(), result.clone()));
    result
}

pub async fn install(app: AppHandle, version: String) -> Result<(), String> {
    let _install = INSTALL_LOCK.try_lock().map_err(|_| "更新已在进行中".to_string())?;
    let result = async {
        let update = fetch_update(&app).await?.ok_or("当前已是最新版本")?;
        if update.version != version {
            return Err("更新版本已改变，请重新检查".to_string());
        }
        update.download_and_install(|_, _| {}, || {}).await.map_err(|error| error.to_string())
    }.await;
    if result.is_ok() {
        app.restart();
    }
    result
}

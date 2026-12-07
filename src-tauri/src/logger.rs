use std::fs::{self, File, OpenOptions};
use std::io::{BufWriter, Write};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_LOG_BYTES: u64 = 512 * 1024;

struct LoggerState {
    dir: PathBuf,
    current_path: PathBuf,
    backup_path: PathBuf,
    file: Option<BufWriter<File>>,
    size: u64,
}

static LOGGER: OnceLock<Mutex<LoggerState>> = OnceLock::new();

fn default_log_dir() -> PathBuf {
    #[cfg(windows)]
    {
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            return PathBuf::from(local).join("com.yaya.yayapet").join("logs");
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home)
                .join("Library")
                .join("Logs")
                .join("com.yaya.yayapet");
        }
    }
    std::env::temp_dir().join("yaya-pet-logs")
}

fn timestamp_str() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_millis())
        .unwrap_or(0);
    format!("{secs}.{ms:03}")
}

fn open_log_file(path: &PathBuf) -> Option<(BufWriter<File>, u64)> {
    let file = OpenOptions::new().create(true).append(true).open(path).ok()?;
    let size = file.metadata().map(|m| m.len()).unwrap_or(0);
    Some((BufWriter::new(file), size))
}

pub fn init() {
    let dir = default_log_dir();
    let _ = fs::create_dir_all(&dir);
    let current_path = dir.join("yaya.log");
    let backup_path = dir.join("yaya.log.1");
    let (file, size) = open_log_file(&current_path)
        .map(|(f, s)| (Some(f), s))
        .unwrap_or((None, 0));

    let _ = LOGGER.set(Mutex::new(LoggerState {
        dir,
        current_path,
        backup_path,
        file,
        size,
    }));

    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log("PANIC", &format!("{info}"));
        prev_hook(info);
    }));

    log(
        "INFO",
        &format!(
            "Yaya Pet v{} starting (os={}, arch={}, pid={})",
            env!("CARGO_PKG_VERSION"),
            std::env::consts::OS,
            std::env::consts::ARCH,
            std::process::id()
        ),
    );
}

pub fn log(level: &str, message: &str) {
    let Some(lock) = LOGGER.get() else {
        return;
    };
    let Ok(mut state) = lock.lock() else {
        return;
    };

    if state.size >= MAX_LOG_BYTES {
        state.file = None;
        let _ = fs::remove_file(&state.backup_path);
        let _ = fs::rename(&state.current_path, &state.backup_path);
        if let Some((f, s)) = open_log_file(&state.current_path) {
            state.file = Some(f);
            state.size = s;
        }
    }

    let line = format!("[{}] [{}] {}\n", timestamp_str(), level, message);
    if let Some(writer) = state.file.as_mut() {
        if writer.write_all(line.as_bytes()).is_ok() {
            let _ = writer.flush();
            state.size += line.len() as u64;
        }
    }
}

pub fn log_dir() -> PathBuf {
    LOGGER
        .get()
        .and_then(|l| l.lock().ok().map(|s| s.dir.clone()))
        .unwrap_or_else(default_log_dir)
}

pub fn open_log_folder() -> Result<String, String> {
    let dir = log_dir();
    let _ = fs::create_dir_all(&dir);
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(dir.to_string_lossy().to_string())
}

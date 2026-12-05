use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::ffi::c_void;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Manager;
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Networking::WinHttp::*;

const CURRENT: &str = env!("CARGO_PKG_VERSION");
const MAX_INSTALLER_BYTES: usize = 25 * 1024 * 1024;
static INSTALLING: AtomicBool = AtomicBool::new(false);

#[derive(Deserialize)]
struct Release {
    version: String,
    sha256: String,
}

struct HttpHandle(*mut c_void);

impl HttpHandle {
    fn new(handle: *mut c_void) -> Result<Self, String> {
        if handle.is_null() { Err(std::io::Error::last_os_error().to_string()) }
        else { Ok(Self(handle)) }
    }
}

impl Drop for HttpHandle {
    fn drop(&mut self) {
        let _ = unsafe { WinHttpCloseHandle(self.0) };
    }
}

fn download(path: &str, limit: usize) -> Result<Vec<u8>, String> {
    let http = |error: windows::core::Error| error.to_string();
    unsafe {
        let session = HttpHandle::new(WinHttpOpen(
            w!("Yaya-Pet-Updater"), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(), PCWSTR::null(), 0,
        ))?;
        WinHttpSetTimeouts(session.0, 5000, 10000, 10000, 20000).map_err(http)?;
        let connection = HttpHandle::new(WinHttpConnect(
            session.0, w!("yaya.jamiezou.cn"), 443, 0,
        ))?;
        let path = HSTRING::from(path);
        let request = HttpHandle::new(WinHttpOpenRequest(
            connection.0, w!("GET"), &path, PCWSTR::null(), PCWSTR::null(),
            std::ptr::null(), WINHTTP_FLAG_SECURE,
        ))?;
        // Updates are fetched only from our HTTPS origin. Refuse redirects.
        let policy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER.to_ne_bytes();
        WinHttpSetOption(Some(request.0), WINHTTP_OPTION_REDIRECT_POLICY, Some(&policy)).map_err(http)?;
        WinHttpSendRequest(request.0, None, None, 0, 0, 0).map_err(http)?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut()).map_err(http)?;
        let mut status = 0u32;
        let mut length = 4u32;
        let mut index = 0u32;
        WinHttpQueryHeaders(
            request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(), Some((&mut status as *mut u32).cast()), &mut length, &mut index,
        ).map_err(http)?;
        if status != 200 { return Err(format!("官网返回 HTTP {status}")); }

        let mut bytes = Vec::new();
        let mut buffer = [0u8; 16384];
        let start = std::time::Instant::now();
        loop {
            let mut count = 0;
            WinHttpReadData(request.0, buffer.as_mut_ptr().cast(), buffer.len() as u32, &mut count)
                .map_err(http)?;
            if count == 0 { return Ok(bytes); }
            if start.elapsed().as_secs() > 180 { return Err("下载超时".into()); }
            if bytes.len() + count as usize > limit { return Err("下载文件超出大小限制".into()); }
            bytes.extend_from_slice(&buffer[..count as usize]);
        }
    }
}

fn version_parts(value: &str) -> Option<[u32; 3]> {
    let mut parts = value.split('.');
    let mut numbers = [0; 3];
    for number in &mut numbers {
        let part = parts.next()?;
        if part.is_empty() || !part.bytes().all(|byte| byte.is_ascii_digit()) { return None; }
        *number = part.parse().ok()?;
    }
    if parts.next().is_some() { return None; }
    Some(numbers)
}

fn verified_installer(bytes: &[u8], expected: &str) -> bool {
    let hash: String = Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect();
    bytes.starts_with(b"MZ") && hash.eq_ignore_ascii_case(expected)
}

fn latest_release() -> Result<Option<Release>, String> {
    let metadata = download("/downloads/windows-x64.json", 4096)?;
    let release: Release = serde_json::from_slice(&metadata).map_err(|e| e.to_string())?;
    let Some(version) = version_parts(&release.version) else { return Err("更新版本无效".into()); };
    if release.sha256.len() != 64 || !release.sha256.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("更新校验信息无效".into());
    }
    Ok((version > version_parts(CURRENT).expect("package version")).then_some(release))
}

pub async fn check_windows_update() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| latest_release().map(|release| release.map(|r| r.version)))
        .await.map_err(|e| e.to_string())?
}

pub async fn install_windows_update(app: tauri::AppHandle, version: String) -> Result<(), String> {
    if INSTALLING.swap(true, Ordering::AcqRel) { return Err("更新已经在下载".into()); }
    let working_app = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let release = latest_release()?.ok_or("当前已是最新版本")?;
        if release.version != version { return Err("更新版本已改变，请重新检查".into()); }
        let bytes = download(
            &format!("/downloads/yaya-pet-windows-x64-setup.exe?v={}", release.version),
            MAX_INSTALLER_BYTES,
        )?;
        if !verified_installer(&bytes, &release.sha256) {
            return Err("安装包校验失败，请重新检查更新".into());
        }

        let directory = working_app.path().app_local_data_dir()
            .map_err(|e| e.to_string())?.join("updates");
        std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        // A fresh file prevents running an older partial download.
        let tick = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map_err(|e| e.to_string())?.as_nanos();
        let installer = directory.join(format!("yaya-{}-{tick}-setup.exe", release.version));
        let launch = (|| -> std::io::Result<()> {
            let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&installer)?;
            file.write_all(&bytes)?;
            drop(file);
            // Tauri NSIS passive update mode preserves the installation path and restarts Yaya.
            let args = ["/P", "/R", "/UPDATE"];
            let detached = Command::new(&installer).args(args).creation_flags(0x0100_0000).spawn();
            match detached {
                Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => {
                    Command::new(&installer).args(args).spawn()?;
                }
                result => { result?; }
            }
            Ok(())
        })();
        if let Err(error) = launch {
            let _ = std::fs::remove_file(installer);
            return Err(format!("无法启动安装程序：{error}"));
        }
        Ok(())
    }).await.map_err(|e| e.to_string()).and_then(|result| result);
    match result {
        Ok(()) => app.exit(0),
        Err(_) => INSTALLING.store(false, Ordering::Release),
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_compare_numerically_and_reject_path_fragments() {
        assert!(version_parts("1.0.10") > version_parts("1.0.9"));
        for invalid in ["1.0", "1.0.0.1", "1.0.1-beta", "1.0.1/other", "1.0.+1"] {
            assert_eq!(version_parts(invalid), None, "{invalid}");
        }
    }

    #[test]
    fn installer_requires_matching_checksum_and_windows_header() {
        let bytes = b"MZ test installer";
        let expected: String = Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect();
        assert!(verified_installer(bytes, &expected));
        assert!(!verified_installer(b"MZ changed installer", &expected));
        assert!(!verified_installer(bytes, &"0".repeat(64)));
        let html = b"<html>download unavailable</html>";
        let html_hash: String = Sha256::digest(html).iter().map(|byte| format!("{byte:02x}")).collect();
        assert!(!verified_installer(html, &html_hash));
    }
}

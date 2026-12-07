#[cfg(windows)]
use std::sync::atomic::{AtomicUsize, Ordering};

#[cfg(windows)]
static WINDOWS_JOB_HANDLE: AtomicUsize = AtomicUsize::new(0);

#[cfg(windows)]
pub fn is_elevated() -> bool {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut ret_len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some((&mut elevation as *mut TOKEN_ELEVATION).cast()),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

/// Assigns the process to a Windows Job Object with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`
/// so all `msedgewebview2.exe` helper processes are terminated by the kernel if the app
/// exits abnormally, while allowing updater child processes to break away.
#[cfg(windows)]
pub fn init_kill_on_close_job() {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_BREAKAWAY_OK, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows::Win32::System::Threading::GetCurrentProcess;

    unsafe {
        let Ok(job) = CreateJobObjectW(None, None) else {
            return;
        };
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags =
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_BREAKAWAY_OK;
        let configured = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        )
        .is_ok();
        if !configured || AssignProcessToJobObject(job, GetCurrentProcess()).is_err() {
            let _ = CloseHandle(job);
            return;
        }
        WINDOWS_JOB_HANDLE.store(job.0 as usize, Ordering::Relaxed);
    }
}

/// Isolates WebView2's `EBWebView` user data folder when running elevated so an
/// Administrator launch never locks out subsequent standard-user launches with E_ACCESSDENIED.
#[cfg(windows)]
pub fn configure_webview2_user_data_dir() {
    if !is_elevated() || std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_some() {
        return;
    }
    let udf = std::env::var_os("LOCALAPPDATA")
        .map(std::path::PathBuf::from)
        .map(|base| base.join("com.yaya.yayapet").join("EBWebView-Admin"))
        .unwrap_or_else(|| std::env::temp_dir().join("yaya-pet-ebwebview-admin"));
    let _ = std::fs::create_dir_all(&udf);
    std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &udf);
    crate::logger::log(
        "INFO",
        &format!("Elevated launch: isolated WebView2 data dir -> {}", udf.display()),
    );
}

#[cfg(windows)]
pub fn show_startup_error_box(title: &str, body: &str) {
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};

    let t = HSTRING::from(title);
    let b = HSTRING::from(body);
    unsafe {
        let _ = MessageBoxW(None, &b, &t, MB_OK | MB_ICONERROR);
    }
}

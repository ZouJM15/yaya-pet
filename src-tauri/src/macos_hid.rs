use rdev::{EventType, Key};
use std::{ffi::c_void, ptr::null, sync::mpsc::SyncSender, thread};

type CfRef = *const c_void;
type Callback = extern "C" fn(*mut c_void, i32, CfRef, CfRef);

#[link(name = "IOKit", kind = "framework")]
extern "C" {
    fn IOHIDManagerCreate(allocator: CfRef, options: u32) -> CfRef;
    fn IOHIDManagerSetDeviceMatching(manager: CfRef, matching: CfRef);
    fn IOHIDManagerRegisterInputValueCallback(
        manager: CfRef,
        callback: Option<Callback>,
        context: *mut c_void,
    );
    fn IOHIDManagerScheduleWithRunLoop(manager: CfRef, run_loop: CfRef, mode: CfRef);
    fn IOHIDManagerUnscheduleFromRunLoop(manager: CfRef, run_loop: CfRef, mode: CfRef);
    fn IOHIDManagerOpen(manager: CfRef, options: u32) -> i32;
    fn IOHIDManagerClose(manager: CfRef, options: u32) -> i32;
    fn IOHIDValueGetElement(value: CfRef) -> CfRef;
    fn IOHIDValueGetIntegerValue(value: CfRef) -> isize;
    fn IOHIDElementGetUsagePage(element: CfRef) -> u32;
    fn IOHIDElementGetUsage(element: CfRef) -> u32;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFDataCreate(allocator: CfRef, bytes: *const u8, length: isize) -> CfRef;
    fn CFPropertyListCreateWithData(
        allocator: CfRef,
        data: CfRef,
        options: u64,
        format: *mut isize,
        error: *mut CfRef,
    ) -> CfRef;
    fn CFRelease(object: CfRef);
    fn CFRunLoopGetCurrent() -> CfRef;
    fn CFRunLoopRun();
    static kCFRunLoopDefaultMode: CfRef;
}

fn key_for_usage(usage: u32) -> Option<Key> {
    use Key::*;
    const LETTERS: [Key; 26] = [
        KeyA, KeyB, KeyC, KeyD, KeyE, KeyF, KeyG, KeyH, KeyI, KeyJ, KeyK, KeyL, KeyM, KeyN, KeyO,
        KeyP, KeyQ, KeyR, KeyS, KeyT, KeyU, KeyV, KeyW, KeyX, KeyY, KeyZ,
    ];
    const DIGITS: [Key; 10] = [Num1, Num2, Num3, Num4, Num5, Num6, Num7, Num8, Num9, Num0];
    const FUNCTION_KEYS: [Key; 12] = [F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11, F12];
    const KEYPAD: [Key; 10] = [Kp1, Kp2, Kp3, Kp4, Kp5, Kp6, Kp7, Kp8, Kp9, Kp0];
    const MODIFIERS: [Key; 8] = [
        ControlLeft,
        ShiftLeft,
        Alt,
        MetaLeft,
        ControlRight,
        ShiftRight,
        AltGr,
        MetaRight,
    ];
    Some(match usage {
        0x04..=0x1d => LETTERS[(usage - 0x04) as usize],
        0x1e..=0x27 => DIGITS[(usage - 0x1e) as usize],
        0x28 => Return,
        0x29 => Escape,
        0x2a => Backspace,
        0x2b => Tab,
        0x2c => Space,
        0x2d => Minus,
        0x2e => Equal,
        0x2f => LeftBracket,
        0x30 => RightBracket,
        0x31 => BackSlash,
        0x33 => SemiColon,
        0x34 => Quote,
        0x35 => BackQuote,
        0x36 => Comma,
        0x37 => Dot,
        0x38 => Slash,
        0x39 => CapsLock,
        0x3a..=0x45 => FUNCTION_KEYS[(usage - 0x3a) as usize],
        0x46 => PrintScreen,
        0x47 => ScrollLock,
        0x48 => Pause,
        0x49 => Insert,
        0x4a => Home,
        0x4b => PageUp,
        0x4c => Delete,
        0x4d => End,
        0x4e => PageDown,
        0x4f => RightArrow,
        0x50 => LeftArrow,
        0x51 => DownArrow,
        0x52 => UpArrow,
        0x53 => NumLock,
        0x54 => KpDivide,
        0x55 => KpMultiply,
        0x56 => KpMinus,
        0x57 => KpPlus,
        0x58 => KpReturn,
        0x59..=0x62 => KEYPAD[(usage - 0x59) as usize],
        0x63 => KpDelete,
        0x64 => IntlBackslash,
        0xe0..=0xe7 => MODIFIERS[(usage - 0xe0) as usize],
        _ => return None,
    })
}

extern "C" fn on_value(context: *mut c_void, result: i32, _: CfRef, value: CfRef) {
    if result != 0 || value.is_null() || context.is_null() {
        return;
    }
    unsafe {
        let element = IOHIDValueGetElement(value);
        if element.is_null()
            || IOHIDElementGetUsagePage(element) != 0x07
            || super::desktop::macos_password_active()
        {
            return;
        }
        if let Some(key) = key_for_usage(IOHIDElementGetUsage(element)) {
            let event = if IOHIDValueGetIntegerValue(value) != 0 {
                EventType::KeyPress(key)
            } else {
                EventType::KeyRelease(key)
            };
            let _ = (*context.cast::<SyncSender<(EventType, bool)>>()).try_send((event, false));
        }
    }
}

pub fn start(mut sender: SyncSender<(EventType, bool)>) {
    thread::spawn(move || unsafe {
        // Match keyboard devices only. Open read-only without seizing any device.
        let xml = br#"<plist version="1.0"><dict><key>DeviceUsagePage</key><integer>1</integer><key>DeviceUsage</key><integer>6</integer></dict></plist>"#;
        let mut logged_failure = false;
        loop {
            let data = CFDataCreate(null(), xml.as_ptr(), xml.len() as isize);
            if data.is_null() {
                return;
            }
            let matching = CFPropertyListCreateWithData(
                null(),
                data,
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
            CFRelease(data);
            if matching.is_null() {
                super::logger::log("WARN", "macOS HID keyboard matching could not be created");
                return;
            }
            let manager = IOHIDManagerCreate(null(), 0);
            if manager.is_null() {
                CFRelease(matching);
                super::logger::log("WARN", "macOS HID keyboard manager could not be created");
                return;
            }
            IOHIDManagerSetDeviceMatching(manager, matching);
            CFRelease(matching);
            let context = (&mut sender as *mut SyncSender<(EventType, bool)>).cast();
            let run_loop = CFRunLoopGetCurrent();
            let mode = kCFRunLoopDefaultMode;
            IOHIDManagerRegisterInputValueCallback(manager, Some(on_value), context);
            IOHIDManagerScheduleWithRunLoop(manager, run_loop, mode);
            let status = IOHIDManagerOpen(manager, 0);
            if status == 0 {
                logged_failure = false;
                super::logger::log("INFO", "macOS HID keyboard fallback opened");
                CFRunLoopRun();
            } else if !logged_failure {
                logged_failure = true;
                const NOT_PERMITTED: i32 = 0xe000_02e2_u32 as i32;
                let detail = if status == NOT_PERMITTED {
                    " (kIOReturnNotPermitted: macOS denied access; will retry automatically once granted)"
                } else {
                    ""
                };
                super::logger::log(
                    "WARN",
                    &format!("macOS HID keyboard fallback failed to open: {status:#x}{detail}"),
                );
            }
            IOHIDManagerRegisterInputValueCallback(manager, None, std::ptr::null_mut());
            IOHIDManagerUnscheduleFromRunLoop(manager, run_loop, mode);
            IOHIDManagerClose(manager, 0);
            CFRelease(manager);
            thread::sleep(std::time::Duration::from_secs(3));
        }
    });
}

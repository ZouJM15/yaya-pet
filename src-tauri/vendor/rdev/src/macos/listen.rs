#![allow(improper_ctypes_definitions)]
use crate::macos::common::*;
use crate::rdev::{Event, ListenError};
use cocoa::base::nil;
use cocoa::foundation::NSAutoreleasePool;
use core_graphics::event::{CGEventTapLocation, CGEventType};
use std::os::raw::c_void;

static mut GLOBAL_CALLBACK: Option<Box<dyn FnMut(Event)>> = None;
const TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFF_FFFE;
const TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFF_FFFF;

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
}

unsafe extern "C" fn raw_callback(
    _proxy: CGEventTapProxy,
    _type: CGEventType,
    cg_event: CGEventRef,
    user_info: *mut c_void,
) -> CGEventRef {
    if matches!(_type as u32, TAP_DISABLED_BY_TIMEOUT | TAP_DISABLED_BY_USER_INPUT) {
        let tap = *user_info.cast::<CFMachPortRef>();
        if !tap.is_null() {
            CGEventTapEnable(tap, true);
        }
        return cg_event;
    }
    // println!("Event ref {:?}", cg_event_ptr);
    // let cg_event: CGEvent = transmute_copy::<*mut c_void, CGEvent>(&cg_event_ptr);
    let opt = KEYBOARD_STATE.lock();
    if let Ok(mut keyboard) = opt {
        if let Some(event) = convert(_type, &cg_event, &mut keyboard) {
            if let Some(callback) = &mut GLOBAL_CALLBACK {
                callback(event);
            }
        }
    }
    // println!("Event ref END {:?}", cg_event_ptr);
    // cg_event_ptr
    cg_event
}

pub fn listen<T>(callback: T) -> Result<(), ListenError>
where
    T: FnMut(Event) + 'static,
{
    unsafe {
        GLOBAL_CALLBACK = Some(Box::new(callback));
        let _pool = NSAutoreleasePool::new(nil);
        let mut tap: CFMachPortRef = std::ptr::null();
        let context = (&mut tap as *mut CFMachPortRef).cast();
        let trusted = AXIsProcessTrusted();
        // An AX-authorized pass-through tap can receive keyboard events even when a
        // listen-only tap opens successfully but only delivers mouse events.
        let attempts = [
            (CGEventTapLocation::HID, CGEventTapOption::Default),
            (CGEventTapLocation::Session, CGEventTapOption::Default),
            (CGEventTapLocation::Session, CGEventTapOption::ListenOnly),
            (CGEventTapLocation::HID, CGEventTapOption::ListenOnly),
        ];
        for (location, option) in IntoIterator::into_iter(attempts).skip(if trusted { 0 } else { 2 }) {
            tap = CGEventTapCreate(
                location,
                kCGHeadInsertEventTap,
                option,
                kCGEventMaskForAllEvents,
                raw_callback,
                context,
            );
            if !tap.is_null() { break; }
        }
        if tap.is_null() {
            return Err(ListenError::EventTapError);
        }
        let _loop = CFMachPortCreateRunLoopSource(nil, tap, 0);
        if _loop.is_null() {
            return Err(ListenError::LoopSourceError);
        }

        let current_loop = CFRunLoopGetCurrent();
        CFRunLoopAddSource(current_loop, _loop, kCFRunLoopCommonModes);

        CGEventTapEnable(tap, true);
        CFRunLoopRun();
    }
    Ok(())
}

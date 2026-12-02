#[cfg(windows)]
#[test]
fn receives_simulated_global_keyboard_event() {
    use rdev::{listen, simulate, EventType, Key};
    use std::sync::mpsc;
    use std::thread;
    use std::time::Duration;

    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        listen(move |event| {
            if matches!(event.event_type, EventType::KeyPress(_)) {
                let _ = sender.send(());
            }
        }).expect("install Windows input hook");
    });
    thread::sleep(Duration::from_millis(250));
    simulate(&EventType::KeyPress(Key::ShiftLeft)).expect("send shift down");
    simulate(&EventType::KeyRelease(Key::ShiftLeft)).expect("send shift up");
    receiver.recv_timeout(Duration::from_secs(2)).expect("keyboard hook should receive key");
}

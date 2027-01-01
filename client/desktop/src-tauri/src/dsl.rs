use serde_json::{json, Value};
use std::{
    io::{ErrorKind, Read},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    thread, time::{Duration, Instant},
};
use tauri::ipc::Channel;

#[derive(Default)]
struct Frames(Vec<u8>);

impl Frames {
    // DSL 13.8: 7E, payload length, ASCII, folded checksum, 7F.
    fn feed(&mut self, input: &[u8], mut emit: impl FnMut(&str)) {
        self.0.extend_from_slice(input);
        let mut i = 0;
        while i + 1 < self.0.len() {
            let n = self.0[i + 1] as usize;
            if self.0[i] != 0x7e || !(1..=60).contains(&n) {
                i += 1;
                continue;
            }
            if i + n + 4 > self.0.len() { break; }
            let data = &self.0[i+2..i+2+n];
            let mut sum: u16 = data.iter().map(|&v| v as u16).sum();
            while sum > 255 { sum = (sum & 255) + (sum >> 8); }
            if self.0[i+n+3] != 0x7f || self.0[i+n+2] != sum as u8 {
                i += 1;
                continue;
            }
            if let Ok(s) = std::str::from_utf8(data) {
                if s == "OPEN" || s.bytes().all(|b| b.is_ascii_digit() || b".,+-".contains(&b)) {
                    emit(s);
                }
            }
            i += n + 4;
        }
        self.0.drain(..i);
    }
}

struct Worker(Arc<AtomicBool>, Option<thread::JoinHandle<()>>);
impl Drop for Worker {
    fn drop(&mut self) {
        self.0.store(true, Ordering::Release);
        if let Some(handle) = self.1.take() { let _ = handle.join(); }
    }
}
#[derive(Default)]
pub struct Dsl(Mutex<Option<Worker>>);

#[tauri::command]
pub fn dsl_ports() -> Result<Vec<String>, String> {
    let mut names: Vec<_> = serialport::available_ports().map_err(|e| e.to_string())?
        .into_iter().map(|p| p.port_name)
        .filter(|n| !n.contains("Bluetooth-Incoming") && !n.contains("debug-console"))
        .collect();
    names.sort();
    names.dedup();
    Ok(names)
}

#[tauri::command]
pub fn dsl_stop(state: tauri::State<'_, Dsl>) -> Result<(), String> {
    *state.0.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

#[tauri::command]
pub fn dsl_start(state: tauri::State<'_, Dsl>, port: String, stream: Channel<Value>) -> Result<(), String> {
    if !dsl_ports()?.contains(&port) { return Err("DSL 串口已不可用，请刷新".into()); }
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = None;
    let mut device = serialport::new(port, 921600).timeout(Duration::from_millis(80))
        .open().map_err(|e| format!("请关闭占用 DSL 串口的上位机并检查设备连接。{}",e))?;
    device.clear(serialport::ClearBuffer::Input).map_err(|e|e.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    let quit = stop.clone();
    let handle = thread::spawn(move || {
        let start = Instant::now();
        let mut last = start;
        let mut decoder = Frames::default();
        let mut buf = [0; 1024];
        while !quit.load(Ordering::Acquire) {
            match device.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    let now = Instant::now();
                    decoder.feed(&buf[..n], |s| {
                        last = now;
                        if stream.send(json!({"ms":now.duration_since(start).as_millis(),"raw":s})).is_err() {
                            quit.store(true, Ordering::Release);
                        }
                    });
                }
                Err(e) if matches!(e.kind(),ErrorKind::TimedOut | ErrorKind::Interrupted | ErrorKind::WouldBlock) => (),
                Err(_) => break,
            }
            if last.elapsed() > Duration::from_millis(1800) { break; }
        }
        if !quit.load(Ordering::Acquire) {
            let _ = stream.send(json!({"error":"DSL 无有效数据或已断开，测量已停止。请检查第二串口。"}));
        }
    });
    *slot = Some(Worker(stop, Some(handle)));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn split_and_corrupt() {
        let mut frames = Frames::default();
        let mut out = Vec::new();
        for b in b"\0\x7e\x04OPEN\x00\x7f\x7e\x04OPEN\x33\x7f\x7e\x061.84859\x7f" {
            frames.feed(&[*b], |s|out.push(s.to_owned()));
        }
        assert_eq!(out, ["OPEN","1.8485"]);
    }
    #[test]
    #[ignore = "requires local AQM captures"]
    fn recordings() {
        for count in [133,134] {
            let bytes = std::fs::read(format!("../../../hileu-aqm-swift/test-data/DSL_921600_{count}frames.bin")).unwrap();
            let mut decoder = Frames::default();
            let mut out = vec![];
            for part in bytes.chunks(7) { decoder.feed(part, |s|out.push(s.to_owned())); }
            assert_eq!(out.len(), count);
        }
    }
}

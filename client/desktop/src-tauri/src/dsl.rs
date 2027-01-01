use serde_json::{json, Value};
use std::{
    io::ErrorKind,
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    thread, time::{Duration, Instant},
};
use tauri::ipc::Channel;

#[derive(Default)]
struct Frames(Vec<u8>);

impl Frames {
    // DSL 13.8: 7E, payload length, ASCII, folded checksum, 7F.
    fn feed(&mut self, input: &[u8], mut emit: impl FnMut(&str)) {
        self.payloads(input, |s| {
            if s == "OPEN" || s.bytes().all(|b| b.is_ascii_digit() || b".,+-".contains(&b)) {
                emit(s);
            }
        });
    }

    fn payloads(&mut self, input: &[u8], mut emit: impl FnMut(&str)) {
        self.0.extend_from_slice(input);
        let mut i = 0;
        while i + 1 < self.0.len() {
            let n = self.0[i + 1] as usize;
            if self.0[i] != 0x7e || !(1..=64).contains(&n) {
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
            if let Ok(s) = std::str::from_utf8(data) { emit(s); }
            i += n + 4;
        }
        self.0.drain(..i);
    }
}

mod scn { include!("scn.rs"); }
mod mini { include!("dsl_mini.rs"); }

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
pub fn dsl_start(state: tauri::State<'_, Dsl>, port: String, mode: Option<String>, stream: Channel<Value>) -> Result<(), String> {
    let is_scn=mode.as_deref()==Some("scn");
    let standalone=match mode.as_deref(){
        None|Some("aqm")|Some("scn")=>false,
        Some("mini")=>true,
        _=>return Err("未知 DSL 设备类型".into()),
    };
    if !dsl_ports()?.contains(&port) { return Err("测量串口已不可用，请刷新".into()); }
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = None;
    let settings = if is_scn {
        serialport::new(port,115200).parity(serialport::Parity::None).timeout(Duration::from_millis(15))
    } else if standalone {
        serialport::new(port,115200).data_bits(serialport::DataBits::Eight)
            .parity(serialport::Parity::Even).stop_bits(serialport::StopBits::One)
            .flow_control(serialport::FlowControl::None).timeout(Duration::from_millis(10))
    } else {
        serialport::new(port,921600).timeout(Duration::from_millis(80))
    };
    let mut device=settings
        .open().map_err(|e| format!("请关闭占用 测量串口的上位机并检查设备连接。{}",e))?;
    #[cfg(windows)]
    if standalone || is_scn {
        device.write_data_terminal_ready(true).map_err(|e|e.to_string())?;
        device.write_request_to_send(is_scn).map_err(|e|e.to_string())?;
    }
    device.clear(serialport::ClearBuffer::Input).map_err(|e|e.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    let quit = stop.clone();
    let handle = thread::spawn(move || {
        let send=|frame| stream.send(frame).is_ok();
        let result = if is_scn {
            scn::run(&mut *device, &quit, send)
        } else if standalone {
            mini::run(&mut *device, &quit, send)
        } else {
            listen(&mut *device, &quit, send)
        };
        if let Err(e) = result {
            if !quit.load(Ordering::Acquire) {
                let _ = stream.send(json!({"error":format!("设备通信失败：{}",e)}));
            }
        }
    });
    *slot = Some(Worker(stop, Some(handle)));
    Ok(())
}

// DSL may stay silent indefinitely between contacts. A read timeout is not a disconnect.
fn listen(device: &mut dyn serialport::SerialPort, quit: &AtomicBool,
          mut send: impl FnMut(Value)->bool) -> Result<(), String> {
    let start = Instant::now();
    let mut last = start;
    let mut notice = start;
    let mut last_byte = start;
    let mut received = false;
    let mut decoder = Frames::default();
    let mut buf = [0;1024];
    while !quit.load(Ordering::Acquire) {
        match device.read(&mut buf) {
            Ok(0) => thread::sleep(Duration::from_millis(10)),
            Ok(n) => {
                let now=Instant::now();
                last_byte=now;
                received=true;
                let mut live=true;
                decoder.feed(&buf[..n], |s| {
                    last=now;
                    if live { live=send(json!({"ms":now.duration_since(start).as_millis(),"raw":s})); }
                });
                if !live { break; }
            }
            Err(e) if matches!(e.kind(),ErrorKind::TimedOut|ErrorKind::Interrupted|ErrorKind::WouldBlock) => (),
            Err(e) => return Err(e.to_string()),
        }
        if last.elapsed()>=Duration::from_millis(500) && notice.elapsed()>=Duration::from_millis(250) {
            // Check the driver even when the device is quiet. No writes to either AQM port.
            device.bytes_to_read().map_err(|e| e.to_string())?;
            notice=Instant::now();
            let quiet=last_byte.elapsed()>=Duration::from_millis(500);
            if quiet {decoder.0.clear();}
            if !send(json!({"ms":start.elapsed().as_millis(),"idle":true,
                            "invalidStream":received && !quiet})) { break; }
        }
    }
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

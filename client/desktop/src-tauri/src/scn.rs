use super::{json, Value, Instant, Duration, ErrorKind, AtomicBool, Ordering};
use std::io::{Read, Write};

fn verify(line: &str) -> Result<(), String> {
    let mut parts = line.split_whitespace();
    if parts.next()!=Some("SCN") {return Err("未识别到 SCN，请检查端口".into())}
    let version = parts.next().and_then(|s|s.parse::<f64>().ok()).unwrap_or_default();
    if !version.is_finite() || version<6.3 {return Err("SCN 需固件 6.3 或更高版本".into())}
    if parts.next().map(str::len)!=Some(24) {return Err("SCN 身份响应不完整".into())}
    Ok(())
}

fn diode(line: &str) -> Option<&str> {
    if !line.starts_with('D') {return None}
    let raw = line.get(2..)?;
    let v = raw.split_once(',').map_or(raw,|(_, v)|v).trim();
    if v=="OPEN"{return Some(v)}
    let number = v.parse::<f64>().ok()?;
    (number.is_finite() && (number*10000.0-(number*10000.0).round()).abs()<1e-8
     && v.bytes().all(|b|b.is_ascii_digit() || b".+-".contains(&b))).then_some(v)
}

// Byte reads during negotiation leave any following line in the driver queue.
fn response(port: &mut impl Read, quit: &AtomicBool) -> Result<String, String> {
    let start = Instant::now();
    let mut buf = Vec::new();
    while start.elapsed()<Duration::from_millis(800) && !quit.load(Ordering::Acquire) {
        let mut b = [0];
        match port.read(&mut b) {
            Ok(0) => continue,
            Ok(_) if b[0]==b'\n' => return Ok(String::from_utf8_lossy(&buf).trim().to_owned()),
            Ok(_) if buf.len()<256 => buf.push(b[0]),
            Ok(_) => break,
            Err(e) if matches!(e.kind(), ErrorKind::TimedOut|ErrorKind::Interrupted|ErrorKind::WouldBlock) => continue,
            Err(e) => return Err(e.to_string())
        }
    }
    Err("SCN 握手未收到有效回复，请检查端口".into())
}

fn handshake<P: Read+Write+?Sized>(mut port: &mut P, quit: &AtomicBool, mut reset: impl FnMut(&mut P) -> Result<(), String>) -> Result<(), String> {
    for command in [b"PING\n".as_slice(), b"GETMODE\n"]{
        port.write_all(b"BYE\n").map_err(|e|e.to_string())?;
        std::thread::sleep(Duration::from_millis(100));
        if quit.load(Ordering::Acquire) {return Err("已停止".into())}
        reset(port)?;
        port.write_all(command).map_err(|e|e.to_string())?;
        let reply = response(&mut port, quit)?;
        if command==b"PING\n"{verify(&reply)?;continue}
        if !matches!(reply.as_str(), "D"|"R"|"S"|"B") {return Err("无法确认 SCN 当前档位".into())}
        reset(port)?;
        port.write_all(b"PING\n").map_err(|e|e.to_string())?;
        verify(&response(&mut port, quit)?)?;
        std::thread::sleep(Duration::from_millis(100));
        if quit.load(Ordering::Acquire) {return Err("已停止".into())}
        reset(port)?;
        port.write_all(b"OK\n").map_err(|e|e.to_string())?;
        if reply!="D"{port.write_all(b"SETMODE, D\n").map_err(|e|e.to_string())?;}
    }
    Ok(())
}

#[derive(Default)]
struct Lines(Vec<u8>);
impl Lines{
    fn feed(&mut self, data: &[u8], mut emit: impl FnMut(&str)) {
        for &b in data{
            if b==b'\n'{
                if self.0.len()<=256{
                    if let Some(v) = std::str::from_utf8(&self.0).ok().and_then(diode) {emit(v)}
                }
                self.0.clear();
            } else if self.0.len()<=256{self.0.push(b)}
        }
    }
}

pub(super) fn run(port: &mut dyn serialport::SerialPort, quit: &AtomicBool, mut send: impl FnMut(Value) -> bool) -> Result<(), String> {
    let result = (||{
        handshake(port, quit,|p|p.clear(serialport::ClearBuffer::Input).map_err(|e|e.to_string()))?;
        let start = Instant::now();
        let mut last = start;
        let mut last_byte = start;
        let mut lines = Lines::default();
        let mut buf = [0;512];
        let mut live = send(json!({"stage":"ready"}));
        while live && !quit.load(Ordering::Acquire) {
            match port.read(&mut buf) {
                Ok(n) => {
                    if n>0{last_byte = Instant::now()}
                    lines.feed(&buf[..n],|raw|{
                        last = Instant::now();
                        live = live && send(json!({"ms": start.elapsed().as_millis(), "raw": raw}));
                    });
                },
                Err(e) if matches!(e.kind(), ErrorKind::TimedOut|ErrorKind::Interrupted|ErrorKind::WouldBlock) => (),
                Err(e) => return Err(e.to_string())
            }
            if last.elapsed()>=Duration::from_millis(500) {
                port.bytes_to_read().map_err(|e|e.to_string())?;
                let quiet = last_byte.elapsed()>=Duration::from_millis(500);
                if quiet{lines.0.clear();}
                last = Instant::now();
                live = live && send(json!({"ms": start.elapsed().as_millis(), "idle": true, "invalidStream":!quiet}));
            }
        }
        Ok(())
    })();
    let _ = port.write_all(b"BYE\n");
    result
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn frames() {
        let mut lines = Lines::default();let mut out = Vec::new();
        for chunk in b"D,0.4567\r\nD,12,0.5230\nD, Hileu\nD, OPEN\nD, NaN\nD,0.12345\nR,12\n".chunks(3) {
            lines.feed(chunk,|s|out.push(s.to_owned()));
        }
        assert_eq!(out,["0.4567", "0.5230", "OPEN"]);
    }
    #[test]
    fn negotiation() {
        struct Mock(std::io::Cursor<Vec<u8>>, Vec<u8>);
        impl Read for Mock{fn read(&mut self, b: &mut[u8]) -> std::io::Result<usize> {self.0.read(b)}}
        impl Write for Mock{fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {self.1.write(b)}fn flush(&mut self) -> std::io::Result<()> {Ok(())}}
        let id = "SCN 6.3 123456789012345678901234\n";
        for mode in ["D", "S"]{
            let mut port = Mock(std::io::Cursor::new(format!("{id}{mode}\n{id}").into_bytes()), vec![]);
            handshake(&mut port, &AtomicBool::new(false),|_|Ok(())).unwrap();
            assert_eq!(String::from_utf8(port.1).unwrap(), format!("BYE\nPING\nBYE\nGETMODE\nPING\nOK\n{}", if mode=="D"{""} else{"SETMODE, D\n"}));
        }
        assert!(verify("SCN 6.2 123456789012345678901234").is_err());
        assert!(verify("BSL 6.3 123456789012345678901234").is_err());
    }
}

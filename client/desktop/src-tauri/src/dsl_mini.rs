// Hileu DSL_MINI 1.0.16. All times are monotonic milliseconds since opening.
use super::{Frames, AtomicBool, Ordering, Instant, Duration, ErrorKind, Value, json};

const POLL: &[u8] = &[1];
const PING: &[u8] = b"\x7e\x04PING\x2f\x7f";
const OK: &[u8] = b"\x7e\x02OK\x9a\x7f";
const EP: &[u8] = b"\x7e\x02EP\x95\x7f";
const DP: &[u8] = b"\x7e\x02DP\x94\x7f";

#[derive(Default)]
struct Session {
    attempts: u8,
    due: u64,
    identified: bool,
    running: bool,
}

fn decimal(text: &str) -> bool {
    let s = text.strip_prefix(['+', '-']).unwrap_or(text);
    let digits = |v: &str| !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit());
    match s.split_once('.') {
        Some((a,b)) => digits(a) && digits(b),
        None => digits(s),
    }
}

fn reading(s: &str) -> bool {
    if s.len() > 16 {return false}
    match s.split_once(',') {
        Some((v,r)) => decimal(v) && decimal(r) && !r.starts_with('-'),
        None => s == "OPEN" || decimal(s),
    }
}

impl Session {
    fn tick(&mut self, ms: u64) -> Result<Option<&'static [u8]>, String> {
        if ms < self.due {return Ok(None)}
        if self.running {
            self.due=ms+100;
            return Ok(Some(POLL))
        }
        if self.identified {
            self.running=true;
            self.due=ms+50;
            return Ok(Some(EP))
        }
        if self.attempts>=15 {
            return Err("独立 DSL 模块没有响应，请确认串口及设备类型后重新连接".into())
        }
        self.attempts+=1;
        let probing=self.attempts<=10;
        self.due=ms+if probing {100} else {150};
        Ok(Some(if probing {POLL} else {PING}))
    }

    // Only acknowledge an identity once. Never consume the first valid sample.
    fn accept(&mut self, ms:u64, s:&str) -> Option<&'static [u8]> {
        if self.running || self.identified {return None}
        if reading(s) {
            self.running=true;
            self.due=ms+100;
        } else if s.starts_with("DSL ") && s.len()>6 && s.split(' ').count()==3
            && s.split(' ').all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_graphic())) {
            self.identified=true;
            self.due=ms+150;
            return Some(OK)
        }
        None
    }
}

pub(super) fn run(device:&mut dyn serialport::SerialPort, quit:&AtomicBool,
                  send:impl FnMut(Value)->bool) -> Result<(),String> {
    let start=Instant::now();
    exchange(device,quit,send,||start.elapsed().as_millis() as u64,
        |port| port.bytes_to_read().map(|_|()).map_err(|e|e.to_string()))
}

fn exchange<T:std::io::Read+std::io::Write+?Sized>(
    device:&mut T, quit:&AtomicBool, mut send:impl FnMut(Value)->bool,
    now:impl Fn()->u64, check:impl Fn(&T)->Result<(),String>
)->Result<(),String>{
    let mut state=Session::default();
    let mut frames=Frames::default();
    let mut buf=[0;1024];
    let (mut last,mut notice,mut byte_at)=(0,0,0);
    let outcome=(|| -> Result<(),String> {
        while !quit.load(Ordering::Acquire) {
            if let Some(command)=state.tick(now())? {
                device.write_all(command).map_err(|e|e.to_string())?;
                if command==EP {
                    last=now();
                    if !send(json!({"stage":"ready"})) {break}
                }
            }
            let count=match device.read(&mut buf) {
                Ok(n)=>n,
                Err(e) if matches!(e.kind(),ErrorKind::TimedOut|ErrorKind::Interrupted|ErrorKind::WouldBlock)=>0,
                Err(e)=>return Err(e.to_string()),
            };
            let ms=now();
            if count>0 {
                byte_at=ms;
                let mut ack=false;
                let mut connected=true;
                frames.payloads(&buf[..count],|s|{
                    ack |= state.accept(ms,s)==Some(OK);
                    if reading(s)&&connected {
                        last=ms;
                        connected=send(json!({"ms":ms,"raw":s}));
                    }
                });
                if !connected {break}
                if ack {
                    device.write_all(OK).map_err(|e|e.to_string())?;
                    state.due=now()+150;
                }
            }
            if state.running && ms-last>=500 && ms-notice>=250 {
                check(device)?;
                notice=ms;
                let quiet=ms-byte_at>=500;
                if quiet {frames.0.clear()}
                if !send(json!({"ms":ms,"idle":true,"invalidStream":!quiet})) {break}
            }
        }
        Ok(())
    })();
    if state.running||state.identified {
        let _=device.write_all(DP);
        std::thread::sleep(Duration::from_millis(20));
    }
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cold_start_and_polling(){
        let mut s=Session::default();
        for i in 0..10 {assert_eq!(s.tick(i*100).unwrap(),Some(POLL))}
        assert_eq!(s.tick(1000).unwrap(),Some(PING));
        assert_eq!(s.accept(1010,"DSL 13.8 TEST"),Some(OK));
        assert_eq!(s.accept(1020,"DSL 13.8 TEST"),None);
        assert_eq!(s.tick(1159).unwrap(),None);
        assert_eq!(s.tick(1160).unwrap(),Some(EP));
        assert_eq!(s.tick(1209).unwrap(),None);
        for i in 0..50 {assert_eq!(s.tick(1210+i*100).unwrap(),Some(POLL))}
    }
    #[test]
    fn existing_and_bad_frames(){
        for data in ["OPEN","0.0048","0.2523,312.4"] {
            let mut s=Session::default();
            assert_eq!(s.tick(0).unwrap(),Some(POLL));
            assert!(reading(data));
            assert_eq!(s.accept(5,data),None);
            assert!(s.running);
            assert_eq!(s.tick(105).unwrap(),Some(POLL));
        }
        let mut s=Session::default();
        let mut frames=Frames::default();
        frames.payloads(b"\x7e\x0dDSL 13.8 TEST\x00\x7f",|_|panic!("bad checksum"));
        for bad in ["DSL 13","OTHER 1 SN","1.2.3","0.1,-1","ACT","OPEN,5"] {
            s.accept(0,bad);
            assert!(!s.running&&!s.identified);
        }
        for i in 0..10 {s.tick(i*100).unwrap();}
        for i in 0..5 {assert_eq!(s.tick(1000+i*150).unwrap(),Some(PING))}
        assert!(s.tick(1750).is_err());
    }

    #[test]
    fn wire_round_trip() {
        use std::{cell::Cell,collections::VecDeque,io};
        struct Port<'a> {
            clock:&'a Cell<u64>,
            writes:Vec<(u64,Vec<u8>)>,
            bytes:VecDeque<u8>,
            cold:bool,
            enabled:bool,
        }
        impl Port<'_> {
            fn respond(&mut self, text:&[u8]) {
                self.bytes.extend([126,text.len() as u8]);
                self.bytes.extend(text);
                let mut sum=text.iter().map(|b|*b as u32).sum::<u32>();
                while sum>255 {sum=(sum&255)+(sum>>8)}
                self.bytes.extend([sum as u8,127]);
            }
        }
        impl io::Read for Port<'_>{
            fn read(&mut self, buf:&mut [u8])->io::Result<usize>{
                self.clock.set(self.clock.get()+5);
                assert!(self.clock.get()<3000);
                let n=self.bytes.len().min(3);
                for b in &mut buf[..n] {*b=self.bytes.pop_front().unwrap()}
                Ok(n)
            }
        }
        impl io::Write for Port<'_>{
            fn flush(&mut self)->io::Result<()>{Ok(())}
            fn write(&mut self, b:&[u8])->io::Result<usize>{
                self.writes.push((self.clock.get(),b.to_vec()));
                if b==PING && self.cold {self.respond(b"DSL 13.8 TEST")}
                if b==EP {self.enabled=true}
                if b==POLL && (self.enabled||!self.cold) {
                    self.respond(b"0.4503,610.88");
                    self.respond(b"OPEN");
                }
                Ok(b.len())
            }
        }
        for cold in [true,false]{
            let clock=Cell::new(0);
            let mut port=Port{clock:&clock,writes:vec![],bytes:VecDeque::new(),cold,enabled:false};
            let mut data=vec![];
            exchange(&mut port,&AtomicBool::new(false),|frame|{
                if let Some(raw)=frame["raw"].as_str(){data.push(raw.to_owned())}
                data.len()<2
            },||clock.get(),|_|Ok(())).unwrap();
            assert_eq!(data,["0.4503,610.88","OPEN"]);
            assert_eq!(port.writes.last().unwrap().1,DP);
            if cold{
                assert_eq!(port.writes[10].1,PING);
                assert_eq!(port.writes[11].1,OK);
                assert_eq!(port.writes[12].1,EP);
                assert_eq!(port.writes[12].0-port.writes[11].0,150);
                assert_eq!(port.writes[13].0-port.writes[12].0,50);
            }else{assert_eq!(port.writes.len(),2)}
        }
    }
}

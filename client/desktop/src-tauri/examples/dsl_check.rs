// Read-only diagnostic. Use a recording or the named DSL port; never sends commands.
#[allow(dead_code)] mod check { include!("../src/dsl.rs");
pub fn run() {
    let input=std::env::args().nth(1).expect("provide DSL port or raw capture path");
    if std::path::Path::new(&input).is_file(){
        let mut decoder=Frames::default();
        let bytes=std::fs::read(input).unwrap();
        for part in bytes.chunks(7) { decoder.feed(part, |s|println!("{}",s)); }
    } else {
        let mut port=serialport::new(input,921600).timeout(Duration::from_millis(80)).open().unwrap();
        let start=Instant::now();
        let seconds=std::env::args().nth(2).map(|s|s.parse::<u64>().unwrap()).unwrap_or(10);
        listen(&mut *port,&AtomicBool::new(false),|frame|{
            println!("{}",frame);
            start.elapsed()<Duration::from_secs(seconds)
        }).unwrap();
    }
}
}
fn main(){check::run()}

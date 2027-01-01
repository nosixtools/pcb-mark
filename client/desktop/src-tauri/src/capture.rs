use std::process::Command;
#[cfg(not(target_os="windows"))]
use std::time::{SystemTime,UNIX_EPOCH,Duration};
use tauri::Manager;

#[cfg(target_os="windows")]
mod windows {
 use super::Command;
 use std::{io::{Read,Write},os::windows::process::CommandExt,process::{Child,Stdio},sync::Mutex};
 static WORKER:Mutex<Option<Child>>=Mutex::new(None);

 fn spawn()->Result<Child,String>{
  let path=std::env::current_exe().map_err(|e|e.to_string())?.with_file_name("PCB-Capture.exe");
  if !path.is_file(){return Err("缺少 PCB-Capture.exe，请完整解压".into())}
  Command::new(path).creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::piped())
   .stderr(Stdio::piped()).spawn().map_err(|e|e.to_string())
 }
 pub fn warm(){
  if let Ok(mut worker)=WORKER.lock(){
   if worker.is_none(){*worker=spawn().ok()}
  }
 }
 fn read_frame(child:&mut Child)->std::io::Result<Option<Vec<u8>>>{
  child.stdin.as_mut().unwrap().write_all(&[1])?;
  let pipe=child.stdout.as_mut().unwrap();
  let mut header=[0;4];pipe.read_exact(&mut header)?;
  let len=u32::from_le_bytes(header) as usize;
  if len==0{return Ok(None)}
  if len>24*1024*1024{return Err(std::io::Error::other("截图过大"))}
  let mut png=vec![0;len];pipe.read_exact(&mut png)?;
  Ok(Some(png))
 }
 pub fn capture()->Result<Option<Vec<u8>>,String>{
  let mut slot=WORKER.lock().map_err(|e|e.to_string())?;
  if let Some(c)=slot.as_mut(){
   if c.try_wait().map_err(|e|e.to_string())?.is_some(){*slot=None}
  }
  if slot.is_none(){*slot=Some(spawn()?)}
  match read_frame(slot.as_mut().unwrap()){
   Ok(frame)=>Ok(frame),
   Err(e)=>{
    let mut child=slot.take().unwrap();let _=child.kill();
    let detail=child.wait_with_output().ok().map(|o|String::from_utf8_lossy(&o.stderr).into_owned()).unwrap_or_default();
    Err(format!("截屏失败：{} {}",detail,e))
   }
  }
 }
}
#[cfg(target_os="windows")]
pub use windows::warm;
#[cfg(target_os="windows")]
use windows::capture as region_capture;

#[cfg(not(target_os="windows"))]
fn region_capture()->Result<Option<Vec<u8>>,String>{
 let nonce=SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
 let path=std::env::temp_dir().join(format!("pcb-capture-{}-{}.png",std::process::id(),nonce));
 std::thread::sleep(Duration::from_millis(180));
 #[cfg(target_os="macos")]
 let output=Command::new("/usr/sbin/screencapture").args(["-i","-x","-t","png"]).arg(&path).output();
 #[cfg(not(any(target_os="macos",target_os="windows")))]
 return Err("当前平台请使用系统截图后粘贴".into());
 #[cfg(any(target_os="macos",target_os="windows"))]
 {
  let result=(||{
   let output=output.map_err(|e|format!("截图工具启动失败：{}",e))?;
   if !path.exists(){
    if !output.status.success()&&!output.stderr.is_empty(){return Err(format!("截图失败，请检查系统屏幕录制权限：{}",String::from_utf8_lossy(&output.stderr)));}
    return Ok(None);
   }
   if std::fs::metadata(&path).map_err(|e|e.to_string())?.len()>24*1024*1024{return Err("截图超过 24 MB，请缩小选区".into());}
   Ok(Some(std::fs::read(&path).map_err(|e|e.to_string())?))
  })();
  let _=std::fs::remove_file(path);result
 }
}

#[tauri::command]
pub async fn capture_screen(app:tauri::AppHandle)->Result<tauri::ipc::Response,String>{
 #[cfg(target_os="macos")]
 {
  #[link(name="CoreGraphics",kind="framework")]
  extern "C" {fn CGPreflightScreenCaptureAccess()->bool;fn CGRequestScreenCaptureAccess()->bool;}
  // Both system functions take no pointers and are available on macOS 15.
  if !unsafe{CGPreflightScreenCaptureAccess()||CGRequestScreenCaptureAccess()} {
   return Err("请在系统设置 → 隐私与安全性 → 屏幕与系统音频录制中允许 HileuPCBMarker，重新打开应用。也可按 ⇧⌃⌘4 截图后粘贴".into());
  }
 }
 let window=app.get_webview_window("main").ok_or("找不到主窗口")?;
 window.hide().map_err(|e|e.to_string())?;
 let result=tauri::async_runtime::spawn_blocking(region_capture).await;
 let _=window.show();let _=window.set_focus();
 Ok(tauri::ipc::Response::new(result.map_err(|e|e.to_string())??.unwrap_or_default()))
}

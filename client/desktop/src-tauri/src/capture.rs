use std::{process::Command,time::{SystemTime,UNIX_EPOCH,Duration}};
use tauri::Manager;

fn region_capture()->Result<Option<Vec<u8>>,String>{
 let nonce=SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
 let path=std::env::temp_dir().join(format!("pcb-capture-{}-{}.png",std::process::id(),nonce));
 std::thread::sleep(Duration::from_millis(180));
 #[cfg(target_os="macos")]
 let output=Command::new("/usr/sbin/screencapture").args(["-i","-x","-t","png"]).arg(&path).output();
 #[cfg(target_os="windows")]
 let output=Command::new("powershell.exe").args(["-NoProfile","-NonInteractive","-STA","-Command",include_str!("capture_windows.ps1")]).env("PCB_CAPTURE_PATH",&path).output();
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
   return Err("请在系统设置 → 隐私与安全性 → 屏幕与系统音频录制中允许 PCB Pad Marker，重新打开应用。也可按 ⇧⌃⌘4 截图后粘贴".into());
  }
 }
 let window=app.get_webview_window("main").ok_or("找不到主窗口")?;
 window.hide().map_err(|e|e.to_string())?;
 let result=tauri::async_runtime::spawn_blocking(region_capture).await;
 let _=window.show();let _=window.set_focus();
 Ok(tauri::ipc::Response::new(result.map_err(|e|e.to_string())??.unwrap_or_default()))
}

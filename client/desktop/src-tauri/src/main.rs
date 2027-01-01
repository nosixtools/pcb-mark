#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod capture;
mod dsl;
mod detector;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use std::sync::Mutex;
use tauri::Manager;
type Cache=Mutex<Option<(String,image::RgbImage)>>;
#[tauri::command]
async fn detect_pads(app:tauri::AppHandle,image:String,options:serde_json::Value)->Result<serde_json::Value,String>{
 tauri::async_runtime::spawn_blocking(move||{
 let cache=app.state::<Cache>();
 let mut slot=cache.lock().map_err(|e|e.to_string())?;
 if slot.as_ref().map(|v|&v.0)!=Some(&image){
 let decoded=detector::decode(&image)?;
 *slot=Some((image,decoded));
 }
 detector::detect(&slot.as_ref().ok_or("图片缺失")?.1,&options)
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn save_file(app:tauri::AppHandle,name:String,contents:String,binary:Option<Vec<u8>>) -> Result<bool,String> {
    let bytes=binary.unwrap_or_else(|| contents.into_bytes());
    if bytes.len()>48*1024*1024 { return Err("项目文件过大".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let selected=app.dialog().file().set_file_name(name).blocking_save_file();
        if let Some(file)=selected {
            let path=file.into_path().map_err(|e|e.to_string())?;
            // Atomic replacement: failed writes leave the existing project intact.
            let parent=path.parent().ok_or("保存路径无效")?;
            let tmp=parent.join(format!(".pcb-pad-{}.tmp",std::process::id()));
            std::fs::write(&tmp,bytes).map_err(|e|e.to_string())?;
            if let Err(e)=std::fs::rename(&tmp,&path){let _=std::fs::remove_file(&tmp);return Err(e.to_string());}
            Ok(true)
        } else { Ok(false) }
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
async fn ask_discard(app:tauri::AppHandle,message:String) -> Result<bool,String> {
    tauri::async_runtime::spawn_blocking(move || app.dialog().message(message).title("PCB 焊盘标记").buttons(MessageDialogButtons::OkCancel).blocking_show()).await.map_err(|e|e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Cache::default())
        .manage(dsl::Dsl::default())
        .invoke_handler(tauri::generate_handler![dsl::dsl_ports, dsl::dsl_start, dsl::dsl_stop, detect_pads, save_file, ask_discard, capture::capture_screen])
        .run(tauri::generate_context!())
        .expect("无法启动 PCB 焊盘标记");
}

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod capture;
mod files;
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
fn asset_dialog(app:&tauri::AppHandle,kind:&str)->Result<tauri_plugin_dialog::FileDialogBuilder<tauri::Wry>,String>{
    let dir=files::folder(app,kind)?;
    let mut dialog=app.dialog().file().set_directory(dir);
    if let Some(window)=app.get_webview_window("main"){dialog=dialog.set_parent(&window);}
    Ok(dialog)
}

#[tauri::command]
async fn open_project(app:tauri::AppHandle,report:Option<bool>)->Result<tauri::ipc::Response,String>{
    tauri::async_runtime::spawn_blocking(move||{
        let report=report.unwrap_or(false);
        let selected=if report {
            asset_dialog(&app,"records")?.set_title("打开测量记录")
                .add_filter("HileuPCBMarker 测量记录",&["xlsx"]).blocking_pick_file()
        } else {
            asset_dialog(&app,"library")?.set_title("打开图纸")
            .add_filter("HileuPCBMarker 图纸",&["pcbpoints","json"]).blocking_pick_file()
        };
        let Some(file)=selected else{return Ok(tauri::ipc::Response::new(Vec::<u8>::new()))};
        let path=file.into_path().map_err(|e|e.to_string())?;
        let extension=path.extension().and_then(|s|s.to_str()).unwrap_or("").to_ascii_lowercase();
        if report {
            if extension!="xlsx"{return Err("请选择 .xlsx 测量记录".into())}
        }else if !matches!(extension.as_str(),"pcbpoints"|"json"){return Err("请选择 .pcbpoints 或 .json 图纸".to_string())}
        let meta=std::fs::metadata(&path).map_err(|e|e.to_string())?;
        if !meta.is_file()||meta.len()==0||meta.len()>40*1024*1024{return Err("文件为空或超过 40 MB".to_string())}
        Ok(tauri::ipc::Response::new(std::fs::read(path).map_err(|e|e.to_string())?))
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
async fn save_file(app:tauri::AppHandle,name:String,contents:String,binary:Option<Vec<u8>>) -> Result<bool,String> {
    let bytes=binary.unwrap_or_else(|| contents.into_bytes());
    if bytes.len()>48*1024*1024 { return Err("项目文件过大".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let ext=if name.ends_with(".json"){"json"}else{"pcbpoints"};
        let selected=asset_dialog(&app,"library")?.set_title("保存图纸").add_filter("图纸文件",&[ext])
            .set_file_name(name).blocking_save_file();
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
    tauri::async_runtime::spawn_blocking(move || app.dialog().message(message).title("HileuPCBMarker").buttons(MessageDialogButtons::OkCancel).blocking_show()).await.map_err(|e|e.to_string())
}

fn main() {
    #[cfg(target_os="windows")]
    std::thread::spawn(capture::warm);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            for kind in ["library","pictures"] {
                if let Err(err)=files::folder(app.handle(),kind){eprintln!("{}",err)}
            }
            Ok(())
        })
        .manage(Cache::default())
        .manage(dsl::Dsl::default())
        .invoke_handler(tauri::generate_handler![files::list_pcb_assets, files::read_pcb_asset, files::write_pcb_asset, files::open_pcb_folder, dsl::dsl_ports, dsl::dsl_start, dsl::dsl_stop, detect_pads, open_project, save_file, ask_discard, capture::capture_screen, capture::set_capture_key])
        .run(tauri::generate_context!())
        .expect("无法启动 HileuPCBMarker");
}

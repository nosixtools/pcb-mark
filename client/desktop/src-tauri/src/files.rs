use base64::{engine::general_purpose::STANDARD, Engine};
use std::{fs, io::Write, path::{Path,PathBuf}, process::Command};
#[cfg(not(windows))]
use tauri::Manager;

pub(crate) fn folder(_app:&tauri::AppHandle, kind:&str)->Result<PathBuf,String>{
    let sub=match kind {"library"=>"图纸目录","pictures"=>"图片目录","records"=>"测量记录",_=>return Err("目录无效".into())};
    #[cfg(windows)]
    let root={
        let exe=std::env::current_exe().map_err(|e|e.to_string())?;
        exe.parent().ok_or("无法定位应用目录")?.to_path_buf()
    };
    // Bundled macOS executables live inside the signed app bundle.
    #[cfg(not(windows))]
    let root=_app.path().document_dir().map_err(|e|e.to_string())?.join("PCB Mark");
    let dir=root.join(sub);
    fs::create_dir_all(&dir).map_err(|e|format!("无法创建 {}，请检查目录写入权限。{}",dir.display(),e))?;
    Ok(dir)
}

#[tauri::command]
pub fn open_pcb_folder(app:tauri::AppHandle,kind:String)->Result<(),String>{
    let dir=folder(&app,&kind)?;
    let program=if cfg!(windows){"explorer.exe"}else if cfg!(target_os="macos"){"open"}else{"xdg-open"};
    Command::new(program).arg(dir).spawn().map_err(|e|e.to_string())?;
    Ok(())
}

fn store(dir:&Path,stem:&str,id:Option<String>,bytes:&[u8],report:bool)->Result<PathBuf,String>{
    if stem.is_empty()||stem.len()>224||stem.contains(['/', '\\', ':', '*','?','"','<','>','|'])||stem.chars().any(char::is_control){
        return Err("文件名无效".into());
    }
    if let Some(id)=id{
        let key=uuid::Uuid::parse_str(&id).map_err(|_|"图纸编号无效")?.simple().to_string();
        let suffix=format!("-{}.pcbpoints",&key[..16]);
        if !bytes.starts_with(b"PK\x03\x04"){return Err("工程格式无效".into())}
        let path=dir.join(format!("{stem}{suffix}"));
        let tmp=dir.join(format!(".{}.tmp",uuid::Uuid::new_v4()));
        let write=||->std::io::Result<()>{
            let mut f=fs::OpenOptions::new().create_new(true).write(true).open(&tmp)?;
            f.write_all(bytes)?;
            f.sync_all()?;
            drop(f);
            fs::rename(&tmp,&path)
        };
        if let Err(e)=write(){let _=fs::remove_file(tmp);return Err(e.to_string())}
        return Ok(path);
    }
    let ext=if report {
        if !bytes.starts_with(b"PK\x03\x04"){return Err("Excel 文件格式无效".into())}
        "xlsx"
    } else {
        if !bytes.starts_with(b"\x89PNG\r\n\x1a\n"){return Err("图片格式无效".into())}
        "png"
    };
    for n in 0..1000{
        let name=if n==0{format!("{stem}.{ext}")}else{format!("{stem}-{n}.{ext}")};
        let path=dir.join(name);
        match fs::OpenOptions::new().create_new(true).write(true).open(&path){
            Ok(mut f)=>{
                if let Err(e)=f.write_all(bytes).and_then(|_|f.sync_all()){
                    drop(f);let _=fs::remove_file(path);return Err(e.to_string())
                }
                return Ok(path)
            }
            Err(e) if e.kind()==std::io::ErrorKind::AlreadyExists=>continue,
            Err(e)=>return Err(e.to_string())
        }
    }
    Err("同名文件过多".into())
}

#[tauri::command]
pub async fn write_pcb_asset(app:tauri::AppHandle,stem:String,id:Option<String>,data:String,report:Option<bool>)->Result<String,String>{
    let report=report.unwrap_or(false);
    if report && id.is_some(){return Err("记录不能写入图库".into())}
    let kind=if report{"records"}else if id.is_some(){"library"}else{"pictures"};
    tauri::async_runtime::spawn_blocking(move||{
        if data.len()>96*1024*1024{return Err("文件过大".into())}
        let bytes=STANDARD.decode(data).map_err(|e|e.to_string())?;
        let path=store(&folder(&app,kind)?,&stem,id,&bytes,report)?;
        Ok(path.to_string_lossy().into_owned())
    }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn filenames_and_replacement(){
        let dir=std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let png=b"\x89PNG\r\n\x1a\n";
        let a=store(&dir,"品牌-型号-主板-位置-20270101-112233",None,png,false).unwrap();
        let b=store(&dir,"品牌-型号-主板-位置-20270101-112233",None,png,false).unwrap();
        assert_ne!(a,b);
        assert!(store(&dir,"../x",None,png,false).is_err());
        let id=Some(uuid::Uuid::new_v4().to_string());
        let path=store(&dir,"工作图",id.clone(),b"PK\x03\x04a",false).unwrap();
        assert_eq!(store(&dir,"工作图",id,b"PK\x03\x04b",false).unwrap(),path);
        assert_eq!(fs::read(&path).unwrap(),b"PK\x03\x04b");
        let first=store(&dir,"记录",None,b"PK\x03\x04a",true).unwrap();
        let second=store(&dir,"记录",None,b"PK\x03\x04b",true).unwrap();
        assert!(first.ends_with("记录.xlsx") && second.ends_with("记录-1.xlsx"));
        assert!(store(&dir,"错误",None,png,true).is_err());
        for file in [a,b,path,first,second]{fs::remove_file(file).unwrap()}
        fs::remove_dir(dir).unwrap();
    }
}

fn asset_type(path: &Path) -> Option<&'static str> {
    let name = path.file_name()?.to_str()?;
    if name.starts_with('.') || name.starts_with("~$") { return None; }
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "pcbpoints" | "json" => Some("drawing"),
        "png" | "jpg" | "jpeg" | "webp" | "bmp" | "gif" => Some("image"),
        "xlsx" => Some("report"),
        _ => None,
    }
}

fn linked(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        return meta.file_attributes() & 0x400 != 0;
    }
    #[cfg(not(windows))]
    meta.is_symlink()
}

fn scan_assets(root: &Path, kind: &str, rows: &mut Vec<serde_json::Value>) -> std::io::Result<()> {
    let mut dirs = vec![root.to_owned()];
    while let Some(dir) = dirs.pop() {
        if linked(&fs::symlink_metadata(&dir)?) { continue; }
        for item in fs::read_dir(dir)? {
            let item = item?;
            let path = item.path();
            let Ok(meta) = item.metadata() else { continue };
            if linked(&meta) { continue; }
            if meta.is_dir() { dirs.push(path); continue; }
            if !meta.is_file() { continue; }
            let Some(format) = asset_type(&path) else { continue };
            let Some(relative) = path.strip_prefix(root).unwrap().to_str() else { continue };
            let time = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |t| t.as_millis() as u64);
            rows.push(serde_json::json!({"kind":kind,"path":relative,"format":format,"time":time}));
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn list_pcb_assets(app: tauri::AppHandle) -> Result<serde_json::Value,String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut rows = Vec::new();
        let mut errors = Vec::new();
        for kind in ["library","pictures","records"] {
            if let Err(e) = folder(&app,kind).and_then(|root| scan_assets(&root,kind,&mut rows).map_err(|e|e.to_string())) {
                errors.push(format!("{kind}: {e}"));
            }
        }
        serde_json::json!({"rows":rows,"errors":errors})
    }).await.map_err(|e|e.to_string())
}

fn asset_bytes(root: &Path, relative: &str) -> Result<Vec<u8>,String> {
    use std::io::Read;
    let path = Path::new(relative);
    let format = asset_type(path).ok_or("不支持的文件类型")?;
    if relative.contains(':') || path.components().any(|c| !matches!(c,std::path::Component::Normal(_))) {
        return Err("文件路径无效".into());
    }
    let missing = |_| "文件已移动或无法访问，请重新搜索".to_string();
    let mut file = root.to_owned();
    if linked(&file.symlink_metadata().map_err(missing)?) { return Err("目录无效".into()); }
    for component in path.components() {
        file.push(component);
        if linked(&file.symlink_metadata().map_err(missing)?) { return Err("不能打开链接".into()); }
    }
    let file = file.canonicalize().map_err(missing)?;
    if !file.starts_with(root.canonicalize().map_err(missing)?) || !file.is_file() {
        return Err("文件路径无效".into());
    }
    let limit = if format=="image" { 96 } else { 40 } * 1024 * 1024;
    let mut bytes = Vec::new();
    fs::File::open(file).map_err(missing)?.take(limit+1).read_to_end(&mut bytes).map_err(missing)?;
    if bytes.len() as u64 > limit { return Err("文件过大".into()); }
    Ok(bytes)
}

#[tauri::command]
pub async fn read_pcb_asset(app: tauri::AppHandle, kind: String, path: String) -> Result<tauri::ipc::Response,String> {
    let root = folder(&app,&kind)?;
    tauri::async_runtime::spawn_blocking(move || asset_bytes(&root,&path))
        .await.map_err(|e|e.to_string())?.map(tauri::ipc::Response::new)
}

#[test]
fn search_only_local_assets() {
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    fs::create_dir_all(root.join("手机")).unwrap();
    for file in ["手机/A.PNG","记录.xlsx","图.pcbpoints","~$记录.xlsx","ignore.txt"] {
        fs::write(root.join(file),b"test").unwrap();
    }
    let mut rows = Vec::new();
    scan_assets(&root,"library",&mut rows).unwrap();
    assert_eq!(rows.len(),3);
    for row in rows { assert_eq!(asset_bytes(&root,row["path"].as_str().unwrap()).unwrap(),b"test"); }
    for file in ["../other.png","ignore.txt","C:/abc.xlsx","test:abc.png"] {
        assert!(asset_bytes(&root,file).is_err());
    }
    fs::remove_dir_all(root).unwrap();
}

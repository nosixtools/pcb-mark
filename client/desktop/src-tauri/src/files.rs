use base64::{engine::general_purpose::STANDARD, Engine};
use std::{fs, io::Write, path::{Path,PathBuf}, process::Command};
#[cfg(not(windows))]
use tauri::Manager;

pub(crate) fn folder(_app:&tauri::AppHandle, kind:&str)->Result<PathBuf,String>{
    let sub=match kind {"library"=>"图纸目录","pictures"=>"图片目录",_=>return Err("目录无效".into())};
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

fn store(dir:&Path,stem:&str,id:Option<String>,bytes:&[u8])->Result<PathBuf,String>{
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
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n"){return Err("图片格式无效".into())}
    for n in 0..1000{
        let name=if n==0{format!("{stem}.png")}else{format!("{stem}-{n}.png")};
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
    Err("同名图片过多".into())
}

#[tauri::command]
pub async fn write_pcb_asset(app:tauri::AppHandle,stem:String,id:Option<String>,data:String)->Result<String,String>{
    let kind=if id.is_some(){"library"}else{"pictures"};
    tauri::async_runtime::spawn_blocking(move||{
        if data.len()>96*1024*1024{return Err("文件过大".into())}
        let bytes=STANDARD.decode(data).map_err(|e|e.to_string())?;
        let path=store(&folder(&app,kind)?,&stem,id,&bytes)?;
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
        let a=store(&dir,"品牌-型号-主板-位置-20270101-112233",None,png).unwrap();
        let b=store(&dir,"品牌-型号-主板-位置-20270101-112233",None,png).unwrap();
        assert_ne!(a,b);
        assert!(store(&dir,"../x",None,png).is_err());
        let id=Some(uuid::Uuid::new_v4().to_string());
        let path=store(&dir,"工作图",id.clone(),b"PK\x03\x04a").unwrap();
        assert_eq!(store(&dir,"工作图",id,b"PK\x03\x04b").unwrap(),path);
        assert_eq!(fs::read(&path).unwrap(),b"PK\x03\x04b");
        for file in [a,b,path]{fs::remove_file(file).unwrap()}
        fs::remove_dir(dir).unwrap();
    }
}

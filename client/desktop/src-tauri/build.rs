fn main() {
    #[cfg(windows)]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref()==Ok("windows") {
        use std::{env, path::PathBuf, process::Command};
        println!("cargo:rerun-if-changed=src/capture_windows.cs");
        let csc=PathBuf::from(env::var_os("WINDIR").unwrap()).join(r"Microsoft.NET\Framework64\v4.0.30319\csc.exe");
        let status=Command::new(csc)
            .args(["/nologo","/target:winexe","/optimize+","/codepage:65001",
                   "/reference:System.Windows.Forms.dll","/reference:System.Drawing.dll",
                   "/out:PCB-Capture.exe",r"src\capture_windows.cs"])
            .status().expect("Windows capture needs the .NET Framework 4 C# compiler");
        assert!(status.success(),"Could not compile PCB-Capture.exe");
    }
    tauri_build::build()
}

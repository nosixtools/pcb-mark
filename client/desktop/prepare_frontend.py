from pathlib import Path
import shutil
root=Path(__file__).resolve().parent
source=root.parent/'src/pcb_point_detector/web'
target=root/'web'
shutil.copytree(source,target,dirs_exist_ok=True)
p=target/'app.js'
s=p.read_text()
s=s.replace("const status=text=>$('status').textContent=text;", "const status=text=>$('status').textContent=text;\nconst native=window.__TAURI__;\nconst invoke=(command,args)=>native.core.invoke(command,args);\nconst ask=message=>native?invoke('ask_discard',{message}):Promise.resolve(confirm(message));")
start=s.index('async function download(');end=s.index('\nasync function loadData',start)
s=s[:start]+'''async function download(filename,contents,mime='application/json'){
 if(native)return invoke('save_file',{name:filename,contents:typeof contents==='string'?contents:'',binary:contents instanceof Uint8Array?Array.from(contents):null});
 const a=document.createElement('a');const url=URL.createObjectURL(new Blob([contents],{type:mime}));a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}'''+s[end:]
s=s.replace("dirty&&!confirm('替换图片会清空当前测点，继续吗？')", "dirty&&!await ask('替换图片会清空当前测点，继续吗？')")
s=s.replace("dirty&&!confirm('打开项目会替换当前内容，继续吗？')", "dirty&&!await ask('打开项目会替换当前内容，继续吗？')")
old="const response=await fetch('/detect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:imageData,options})});const result=await response.json();if(!response.ok)throw Error(result.error);"
new="let result;if(native){result=await invoke('detect_pads',{image:imageData,options});}else{const response=await fetch('/detect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:imageData,options})});result=await response.json();if(!response.ok)throw Error(result.error);}"
assert old in s;s=s.replace(old,new).replace("'识别失败：'+e.message","'识别失败：'+(e.message||e)")
s=s.replace("if(dirty&&!window.drawingLibrary?.saved()){e.preventDefault();e.returnValue='';}","if(dirty&&!native){e.preventDefault();e.returnValue='';}")
s+='''\nif(native){native.window.getCurrentWindow().onCloseRequested(async event=>{event.preventDefault();if(busy){status('正在识别，请完成后退出');return;}if(dirty&&!window.drawingLibrary?.saved()&&!await ask('图纸尚未完成本机保存，确定退出？'))return;await native.window.getCurrentWindow().destroy();});}\n'''
p.write_text(s)
p=target/'index.html';s=p.read_text().replace('本地保存','桌面试用版 · 本地保存');p.write_text(s)
print('Desktop frontend prepared')
for script in ('dsl-meter.js','dsl-ui.js'):
    shutil.copyfile(root/script,target/script)
p.write_text(p.read_text().replace('</html>','<script src="/dsl-meter.js"></script><script src="/dsl-ui.js"></script></html>'))
with (target/'style.css').open('a') as css:
    css.write("""
#meter{background:#172633;border-bottom:1px solid #35465a;padding:7px 10px}
.meterControls,#dslLive:not([hidden]){display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#meter select{min-width:90px;flex:1;width:auto;margin:0;padding:5px}
#meter label{margin:0;white-space:nowrap}
#meter button{padding:6px 8px;font-size:13px}
#meter input:not([type=checkbox]){width:62px;margin:0;padding:5px}
#dslLive{margin-top:7px;font-variant-numeric:tabular-nums}
#dslValue{color:#83edd0;font-size:18px;font-weight:600}
#dslProgress{margin-left:auto;width:100px;accent-color:#52c8ac}
""")

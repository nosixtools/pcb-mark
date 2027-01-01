const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.PCB_BROWSER,headless:true});
try{
const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
page.on('pageerror',e=>{console.log('ERR',e);errors.push(e)});
await page.route('http://localhost:4825/**',r=>{
const f=path.join(process.cwd(),'desktop/web',new URL(r.request().url()).pathname.slice(1)||'index.html');
return fs.existsSync(f)?r.fulfill({path:f}):r.abort()});
await page.addInitScript(data=>{
 window.__TAURI__={window:{getCurrentWindow:()=>({onCloseRequested(){}})},core:{Channel:class{},invoke:async(cmd,args)=>{
 if(cmd==='write_pcb_asset'){(window.assets??=[]).push(args);return 'PCB Mark/'+args.stem}
 if(cmd==='open_pcb_folder'){window.opened=args.kind;return}
 if(cmd==='open_project')return window.fileBytes||new ArrayBuffer(0);
 if(cmd==='save_file'){window.savedFile=args;return true}
 if(cmd==='dsl_ports')return ['COM1','COM3'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start')window.stream=args.stream;if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);

page.setDefaultTimeout(4000);
assert.equal(await page.title(),'HileuPCBMarker');
await page.waitForFunction(()=>document.querySelector('.hileuBrand img').naturalWidth===256);
await page.click('#openProject');
assert.equal(await page.evaluate(()=>image),null);
await page.evaluate(data=>{window.fileBytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer},fs.readFileSync(process.argv[2]).toString('base64'));
await page.click('#openProject');
await page.waitForFunction(()=>image&&!busy&&points.length===238&&drawingLibrary.saved());
await page.click('#save');
await page.waitForFunction(()=>window.savedFile&&!busy);
assert.equal(await page.evaluate(async()=> (await ProjectFormat.decode(Uint8Array.from(savedFile.binary))).legacy.points.length),238);
for(const width of [1400,980]){
 await page.setViewportSize({width,height:width===980?650:900});await page.waitForTimeout(250);
 assert.ok(await page.evaluate(()=>document.querySelector('header nav').getBoundingClientRect().right<=innerWidth));
 await page.screenshot({path:'../dist/HileuPCBMarker-'+width+'.png'});
}
await page.click('#compareDrawing');await page.click('#openProject');
await page.waitForFunction(()=>!busy&&comparison.ready());
assert.equal(await page.innerText('#openProject'),'打开图纸');
assert.deepEqual(errors,[]);console.log('PASS branding, open/cancel, save, comparison and 980/1400 layout');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

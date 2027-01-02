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
 if(cmd==='dsl_ports')return ['COM1','COM3'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start')window.stream=args.stream;if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Pass the unmeasured PCB-Mark-Demo.pcbpoints fixture as the first argument.
await page.setInputFiles('#projectFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===238&&drawingLibrary.saved());

page.setDefaultTimeout(3500);

for(const [key,val] of Object.entries({brand:'品牌',model:'A/2',board:'主板',location:'正面'}))await page.fill('#project_'+key,val);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.keyboard.press('Space');
await page.waitForFunction(()=>points[0].measurement?.status==='open'&&drawingLibrary.saved()&&selected===points[1].id);
await page.click('#saveCanvas');
await page.waitForFunction(()=>window.assets?.some(a=>!a.id));
const png=await page.evaluate(()=>assets.find(a=>!a.id));
assert.match(png.stem,/^品牌-A_2-主板-正面-\d{8}-\d{6}$/);
const bytes=Buffer.from(png.data,'base64');
assert.equal(bytes.subarray(1,4).toString(),'PNG');
assert.equal(bytes.readUInt32BE(16),await page.evaluate(()=>canvas.width));
assert.equal(bytes.readUInt32BE(20),await page.evaluate(()=>canvas.height));
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.click('#pictureDir');await page.waitForFunction(()=>window.opened==='pictures');
await page.click('#drawingDir');await page.waitForFunction(()=>window.opened==='library');
assert.equal(await page.evaluate(async()=>{
 const file=assets.filter(a=>a.id).at(-1);
 const data=await ProjectFormat.decode(Uint8Array.from(atob(file.data),ch=>ch.charCodeAt(0)));
 return data.legacy.points[0].measurement.status;
}),'open');
for(const tab of ['makeDrawing','compareDrawing']){
 await page.click('#'+tab);
 for(const width of [980,1400]){
  await page.setViewportSize({width,height:760});
  for(const [id,kind] of Object.entries({recordDir:'records',pictureDir:'pictures',drawingDir:'library'})){
   const el=page.locator('#'+id);
   assert.ok(await el.isVisible());
   assert.ok(await el.evaluate(b=>b.getBoundingClientRect().right<=b.closest('footer').getBoundingClientRect().right));
   await el.click();await page.waitForFunction(k=>window.opened===k,kind);
  }
 }
}
assert.deepEqual(errors,[]);console.log('PASS make Space, PNG filename, visible dimensions, folder routing and mirror round trip');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

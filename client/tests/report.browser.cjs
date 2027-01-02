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
 if(cmd==='open_project'&&args?.report)return Uint8Array.from(atob(window.excel.data),c=>c.charCodeAt(0)).buffer;
 if(cmd==='open_pcb_folder'){window.folder=args.kind;return}if(cmd==='write_pcb_asset'&&args.report){window.excel=args;return 'saved.xlsx'}if(cmd==='write_pcb_asset'&&!args.id){window.png=args;return 'saved.png'}if(cmd==='dsl_ports')return ['COM1','COM3','COM68'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start'){window.stream=args.stream;window.opened=[args.port,args.mode]}if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Pass the unmeasured PCB-Mark-Demo.pcbpoints fixture as the first argument.
await page.setInputFiles('#projectFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===238&&drawingLibrary.saved());

page.setDefaultTimeout(3500);

await page.evaluate(async()=>{
 points=points.slice(0,5);
 for(const [i,p] of points.entries()){
  delete p.group;p.label='P00'+(i+1);
  p.measurement=i===4?{status:'open'}:{status:'measured',resistance_ohm:100,voltage_v:.5};
 }
 delete points[2].measurement;
 revision++;await drawingLibrary.commit();render();fit();
});
await page.evaluate(()=>localStorage.setItem('marker.measure',JSON.stringify({manual:true,record:{code:'F8',mods:''}})));
await page.reload();await page.waitForFunction(()=>image&&!busy);
await page.click('#markerSettings');
assert.equal(await page.locator('#recordMode,#saveReading,#bindRecord').count(),0);
await page.click('#bindOpen');await page.keyboard.press('F7');
await page.click('#bindClose');await page.keyboard.press('KeyQ');
await page.fill('#tolMv','25');await page.fill('#tolPercent','5');
await page.screenshot({path:'../dist/settings010.png'});
await page.click('#savePrefs');await page.reload();await page.waitForFunction(()=>image&&!busy);
await page.click('#compareDrawing');await page.waitForFunction(()=>comparison.ready());
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
const send=raw=>page.evaluate(raw=>{
 const start=window.tick||0;window.tick=start+1100;
 for(const [offset,text] of [[0,raw],[250,raw],[500,raw],[600,'OPEN'],[850,'OPEN']])stream.onmessage({ms:start+offset,raw:text});
},raw);
await page.evaluate(()=>stream.onmessage({ms:0,raw:'0.525,105'}));
await page.keyboard.press('F8');await page.keyboard.press('F7');
assert.equal(await page.evaluate(()=>comparison.result(points[0])),null);
for(const raw of ['0.525,105','0.400,130','0.500,100']){
 const id=await page.evaluate(()=>selected);
 await send(raw);
 await page.waitForFunction(id=>selected!==id,id);
}
await page.keyboard.press('Space');await page.waitForSelector('#measureStats[open]');
assert.deepEqual(await page.locator('#statsRows tbody tr').evaluateAll(rows=>rows.map(r=>r.dataset.state)),['ok','fail','unknown']);
assert.match(await page.innerText('#statsSummary'),/未测 1.*排除 1/);
assert.match(await page.innerText('#statsRows'),/阻值偏高.*压降偏低/);
await page.screenshot({path:'../dist/stats010.png'});
const original=await page.innerText('#statsRows');
await page.click('#statsSave');await page.waitForFunction(()=>window.excel?.data);
fs.writeFileSync('../dist/report-test.xlsx',Buffer.from(await page.evaluate(()=>excel.data),'base64'));
await page.click('#recordsFolder');assert.equal(await page.evaluate(()=>window.folder),'records');
await page.keyboard.press('q');await page.waitForSelector('#measureStats',{state:'hidden'});
await page.click('#reportButton');await page.dblclick('#statsSummary');
await page.waitForSelector('#measureStats',{state:'hidden'});
await page.click('#saveCanvas');await page.waitForFunction(()=>!!window.png?.data);
fs.writeFileSync('../dist/canvas010-export.png',Buffer.from(await page.evaluate(()=>png.data),'base64'));
await page.click('#makeDrawing');
await page.evaluate(()=>choosePoint(points[0]));await page.click('#single');
await send('0.6,200');
await page.waitForFunction(()=>!busy&&points[0].measurement.resistance_ohm===200);
await page.click('#markerSettings');
await page.fill('#tolMv','100');await page.fill('#tolPercent','30');await page.click('#savePrefs');
await page.click('#compareDrawing');await page.waitForFunction(()=>comparison.ready());
assert.equal(await page.evaluate(()=>measureReport.assess(points[1]).key),'ok');
await page.click('#openRecord');await page.waitForSelector('#measureStats[open]');
assert.equal(await page.innerText('#statsRows'),original);
assert.equal(await page.isVisible('#statsSave'),false);
assert.match(await page.innerText('#statsLimits'),/25 mV/);
await page.screenshot({path:'../dist/history0110.png'});
await page.dblclick('#statsSummary');
assert.equal(await page.evaluate(()=>measureReport.assess(points[1]).key),'ok');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.evaluate(()=>{for(const ms of [0,250,500])stream.onmessage({ms,raw:'0.5,100'})});
await page.waitForSelector('#measureStats[open]');
assert.match(await page.innerText('#statsSummary'),/已测 4/);
await page.keyboard.press('q');
await page.click('#makeDrawing');await page.evaluate(()=>choosePoint(points[0]));await page.click('#single');
await page.keyboard.press('F7');await page.waitForFunction(()=>!busy&&points[0].measurement.status==='open');
const blank=await browser.newPage();
await blank.route('http://localhost:4825/**',r=>r.fulfill({path:path.join(process.cwd(),'desktop/web',new URL(r.request().url()).pathname.slice(1)||'index.html')}));
await blank.addInitScript(data=>{
 window.__TAURI__={window:{getCurrentWindow:()=>({onCloseRequested(){}})},core:{Channel:class{},invoke:async(cmd,args)=>{
  if(cmd==='dsl_ports')return [];
  if(cmd==='open_project'&&args.report)return Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer;
 }}};
},await page.evaluate(()=>excel.data));
await blank.goto('http://localhost:4825/');
await blank.click('#compareDrawing',{timeout:3500});
await blank.click('#openRecord',{timeout:3500});
await blank.waitForSelector('#measureStats[open]',{timeout:3500});
assert.equal(await blank.innerText('#statsRows'),original);
assert.equal(await blank.evaluate(()=>!!image),false);
assert.equal(await blank.evaluate(()=>{try{MeasurementExcel.decode(new Uint8Array([1,2,3]));return false}catch{return true}}),true);
await blank.close();
assert.deepEqual(errors,[]);console.log('PASS automatic readings, OPEN-only pedal, tolerances, automatic statistics, Excel and canvas exports and both dismissal methods');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

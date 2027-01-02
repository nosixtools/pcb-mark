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
 if(cmd==='dsl_ports')return ['COM1','COM3','COM68'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start'){window.stream=args.stream;window.opened=[args.port,args.mode]}if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Pass the unmeasured PCB-Mark-Demo.pcbpoints fixture as the first argument.
await page.setInputFiles('#projectFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===238&&drawingLibrary.saved());

page.setDefaultTimeout(3500);

const device=page.locator('#dslDevice'),port=page.locator('#dslPort');
const send=async (start,raw,n)=>page.evaluate(([start,raw,n])=>{
 for(let i=0;i<n;i++)stream.onmessage({ms:start+100*i,raw});
},[start,raw,n]);
assert.equal(await page.locator('#dslQuantity').count(),0);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await send(0,'0.2000,245',6);
await page.waitForFunction(()=>points[0].measurement&&drawingLibrary.saved());
assert.equal(await page.evaluate(()=>measurementText(points[0])),'245.00 Ω · 0.2000 V');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await device.selectOption('scn');await port.selectOption('COM68');
await page.evaluate(()=>choosePoint(points[0]));
await page.click('#single');
assert.deepEqual(await page.evaluate(()=>opened),['COM68','scn']);
await page.evaluate(()=>stream.onmessage({stage:'ready'}));
await send(0,'OPEN',10);await send(1000,'0.5000',6);
await page.waitForFunction(()=>!busy&&drawingLibrary.saved());
const p=await page.evaluate(()=>points[0]);
assert.equal(p.measurement.device,'SCN');
assert.equal(p.measurement.voltage_v,.5);
assert.equal(p.measurement.resistance_ohm,null);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.evaluate(()=>stream.onmessage({stage:'ready'}));
await page.waitForFunction(()=>points[1].id===selected);
await page.keyboard.press('Space');
await page.waitForFunction(()=>points[1].measurement?.status==='open'&&drawingLibrary.saved());
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.reload();await page.waitForFunction(()=>image&&!busy);
await page.click('#compareDrawing');await page.waitForFunction(()=>comparison.ready());
assert.equal(await page.evaluate(()=>comparison.allowed(points[1])),false);
await page.evaluate(()=>choosePoint(points[0]));
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.evaluate(()=>stream.onmessage({stage:'ready'}));
await send(0,'OPEN',10);await send(1000,'0.5500',6);
await page.waitForFunction(()=>comparison.result(points[0])?.voltage_v===.55);
assert.match(await page.innerText('#points'),/\+50 mV/);
assert.equal(await page.evaluate(()=>measureReport.assess(points[0]).key),'ok');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await device.selectOption('aqm');
assert.equal(await page.evaluate(()=>comparison.result(points[0]).resistance_ohm),null);
await page.evaluate(()=>choosePoint(points[0]));
await page.click('#single');await send(0,'0.3000,333',6);
await page.waitForFunction(()=>!busy&&comparison.result(points[0])?.resistance_ohm===333);
await page.reload();await page.waitForFunction(()=>image&&!busy);
await page.click('#compareDrawing');await page.waitForFunction(()=>comparison.ready());
assert.equal(await page.evaluate(()=>readingText(comparison.result(points[0]))),'333.00 Ω · 0.3000 V');
await page.click('#newComparison');await page.waitForFunction(()=>!busy&&!comparison.result(points[0]));
assert.deepEqual(errors,[]);console.log('PASS unified readings, SCN retest clears ohms, OPEN, delta, restore, reset');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

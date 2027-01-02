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
assert.equal(await device.inputValue(),'aqm');assert.equal(await port.inputValue(),'COM3');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});assert.deepEqual(await page.evaluate(()=>opened),['COM3','aqm']);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await device.selectOption('mini');
assert.equal(await port.inputValue(),'');
await port.selectOption('COM68');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});assert.deepEqual(await page.evaluate(()=>opened),['COM68','mini']);
assert.ok(await device.isDisabled());assert.ok(await port.isDisabled());
const send=async (start,raw,n)=>page.evaluate(([start,raw,n])=>{
 for(let i=0;i<n;i++)stream.onmessage({ms:start+100*i,raw});
},[start,raw,n]);
await page.evaluate(()=>stream.onmessage({stage:'ready'}));
await send(0,'OPEN',25);
assert.equal(await page.evaluate(()=>points.filter(p=>p.measurement).length),0);
await send(2500,'0.4503',6);
await page.waitForFunction(()=>points[0].measurement&&drawingLibrary.saved());
const m=await page.evaluate(()=>points[0].measurement);
assert.equal(m.device,'DSL MINI');assert.equal(m.sample_count,6);
assert.equal(m.resistance_ohm.toFixed(2),'610.88');
await send(3100,'OPEN',15);
await page.waitForFunction(()=>points[1].id===selected);
await send(4600,'0.3,222',6);await page.waitForFunction(()=>points[1].measurement&&drawingLibrary.saved());
assert.equal(await page.evaluate(()=>points[1].measurement.resistance_ohm),222);
await send(5200,'OPEN',5);await page.keyboard.press('Space');
await page.waitForFunction(()=>points[2].measurement?.status==='open'&&drawingLibrary.saved());
assert.equal(await page.evaluate(()=>points[2].measurement.device),'DSL MINI');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.reload();await page.waitForFunction(()=>image&&!busy);
assert.equal(await device.inputValue(),'mini');assert.equal(await port.inputValue(),'COM68');
await device.selectOption('aqm');assert.equal(await port.inputValue(),'COM3');
await device.selectOption('mini');await page.click('#compareDrawing');await page.waitForFunction(()=>comparison.ready());
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await send(0,'OPEN',20);
assert.equal(await page.evaluate(()=>points.filter(p=>comparison.result(p)).length),0);
await send(2000,'0.2,130',6);
await page.waitForFunction(()=>points.some(p=>comparison.result(p)?.device==='DSL MINI'));
await send(2600,'OPEN',4);
await page.setViewportSize({width:980,height:650});await page.waitForTimeout(250);
await page.screenshot({path:'../dist/DSL-Mini-084.png'});
await page.evaluate(()=>stream.onmessage({error:'模块未响应'}));
await page.waitForFunction(()=>!busy);
assert.match(await page.innerText('#dslState'),/模块未响应/);
assert.deepEqual(errors,[]);console.log('PASS device profiles, separate ports, idle OPEN, conversion, direct ohms, skip, reload, comparison and disconnect');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

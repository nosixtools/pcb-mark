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
 if(cmd==='dsl_ports')return ['COM1','COM3'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start')window.stream=args.stream;if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Pass the unmeasured PCB-Mark-Demo.pcbpoints fixture as the first argument.
await page.setInputFiles('#projectFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===238&&drawingLibrary.saved());

page.setDefaultTimeout(3500);
const input=page.locator('#dslSeconds');
const records=()=>page.evaluate(()=>points.filter(p=>p.measurement).map(p=>p.measurement));
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
assert.equal(await input.inputValue(),'0.5');
assert.equal(await input.evaluate(el=>!!el.inert),false);
await input.fill('0.1');
await page.waitForTimeout(550);
assert.equal((await records()).length,0);
await page.evaluate(()=>stream.onmessage({ms:30000,idle:true}));
const skip=page.locator('#dslSkip');
await skip.click();
await page.waitForFunction(()=>points[0].measurement&&drawingLibrary.saved()&&selected===points[1].id);
const [first]=await records();
assert.equal(first.status,'open');assert.equal(first.resistance_source,'manual');
assert.equal(first.capture_mode,'manual');assert.equal(first.resistance_ohm,null);
await page.waitForTimeout(450);assert.equal((await records()).length,1);
await skip.click();
await page.waitForFunction(()=>points.filter(p=>p.measurement).length===2&&drawingLibrary.saved()&&selected===points[2].id);
await input.fill('1');
await page.evaluate(()=>{for(let ms=0;ms<=300;ms+=100)stream.onmessage({ms,raw:'0.1,123'})});
assert.equal((await records()).length,2);
await input.fill('0.3');
await page.waitForFunction(()=>points.filter(p=>p.measurement).length===3&&drawingLibrary.saved());
const third=(await records())[2];
assert.equal(third.resistance_ohm,123);assert.equal(third.required_ms,300);
assert.ok(await skip.isDisabled());await page.waitForTimeout(720);assert.equal((await records()).length,3);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.reload();
await page.waitForFunction(()=>image&&points.length===238);
assert.equal(await input.inputValue(),'0.3');assert.equal((await records())[0].resistance_source,'manual');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.evaluate(()=>stream.onmessage({ms:1,idle:true,invalidStream:true}));
await page.waitForTimeout(750);assert.equal((await records()).length,3);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
assert.deepEqual(errors,[]);console.log('PASS live duration, no timeout, manual OPEN, valid samples, reload and invalid stream');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

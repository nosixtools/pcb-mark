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
 window.events=[];window.__TAURI__={window:{getCurrentWindow:()=>({onCloseRequested(fn){window.closeTest=()=>fn({preventDefault(){}})},destroy(){events.push('destroy')}})},core:{Channel:class{},invoke:async(cmd,args)=>{
 if(cmd==='dsl_ports')return ['COM1','COM3'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start'){window.stream=args.stream;if(window.slowOpen)await new Promise(ok=>window.connected=ok)}
 if(cmd==='dsl_stop')events.push('stop');if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Pass the unmeasured PCB-Mark-Demo.pcbpoints fixture as the first argument.
await page.setInputFiles('#projectFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===238&&drawingLibrary.saved());


page.setDefaultTimeout(3000);
const reload=async()=>{await page.reload();await page.waitForFunction(()=>image&&!busy&&points.length===238)};
await page.click('#dslStart');
await page.evaluate(()=>Promise.all([closeTest(),closeTest()]));
assert.deepEqual(await page.evaluate(()=>events),['stop','destroy']);
assert.equal(await page.evaluate(()=>points.filter(p=>p.measurement).length),0);
await reload();
await page.evaluate(()=>{window.slowOpen=true});
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.evaluate(()=>{window.doneClosing=closeTest()});
assert.deepEqual(await page.evaluate(()=>events),[]);
await page.evaluate(async()=>{connected();await doneClosing});
assert.deepEqual(await page.evaluate(()=>events),['stop','destroy']);
await reload();
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.evaluate(()=>{
 const commit=drawingLibrary.commit;
 drawingLibrary.commit=async()=>{await new Promise(ok=>window.finishSave=ok);await commit();events.push('saved')};
});
await page.click('#dslSkip');
await page.evaluate(()=>{window.doneClosing=closeTest();stream.onmessage({ms:800,raw:'OPEN'})});
assert.deepEqual(await page.evaluate(()=>events),[]);
await page.evaluate(async()=>{finishSave();await doneClosing});
assert.deepEqual(await page.evaluate(()=>events),['saved','stop','destroy']);
await reload();
assert.equal(await page.evaluate(()=>points.filter(p=>p.measurement).length),1);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.evaluate(()=>{drawingLibrary.commit=()=>new Promise((ok,fail)=>window.failSave=fail)});
await page.click('#dslSkip');
await page.evaluate(async()=>{const done=closeTest();failSave(Error('disk'));await done});
assert.deepEqual(await page.evaluate(()=>events),['stop']);
assert.equal(await page.evaluate(()=>points.filter(p=>p.measurement).length),1);
assert.deepEqual(errors,[]);console.log('PASS exit while measuring, opening port, saving, duplicate close and failed write');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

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
 if(cmd==='dsl_stop'&&window.delayStop)await new Promise(ok=>window.finishStop=ok);
 if(cmd==='dsl_start')window.stream=args.stream;if(cmd==='ask_discard')return true;
 }}};
},null);
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Pass the unmeasured PCB-Mark-Demo.pcbpoints fixture as the first argument.
await page.setInputFiles('#projectFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===238&&drawingLibrary.saved());

page.setDefaultTimeout(3500);

const fields=['brand','model','board','location'].map(k=>page.locator('#project_'+k));
const popup=page.locator('#deviceSuggestions');
async function select(index,label){
 const input=fields[index];
 await input.click();assert.ok(!await input.evaluate(el=>el.closest(".identity").inert));
 await popup.getByText(label,{exact:true}).first().click();
 assert.equal(await input.inputValue(),label);
}
async function check(values){
 await page.waitForFunction(()=>drawingLibrary.saved());
 assert.deepEqual(await Promise.all(fields.map(f=>f.inputValue())),values);
}
for(const [i,v] of ['苹果','iPhone 15 Pro','原主板','原位置'].entries())await fields[i].fill(v);
await page.evaluate(()=>window.delayStop=true);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await select(3,'正面');
await page.click('#dslSkip');
await page.waitForFunction(()=>drawingLibrary.saved()&&selected===points[1].id);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
await page.waitForFunction(()=>!!window.finishStop);
await select(0,'联想');
await page.evaluate(()=>finishStop());
await page.waitForFunction(()=>!busy);
await select(1,'ThinkPad T480');
await select(2,'系统板');
await select(3,'CPU 供电区');
await check(['联想','ThinkPad T480','系统板','CPU 供电区']);
await page.reload();await page.waitForFunction(()=>image&&!busy&&viewing);
await check(['联想','ThinkPad T480','系统板','CPU 供电区']);
assert.equal(await page.evaluate(()=>points[0].measurement.status),'open');
await page.locator('#packages button').first().click();
await page.locator('#foot rect[data-id]').first().click();
await page.click('#single');await page.click('#dslSkip');
await page.waitForFunction(()=>!busy&&drawingLibrary.saved());
await select(0,'华为');await select(1,'Mate 60 Pro');await select(2,'逻辑板');await select(3,'射频区');
await check(['华为','Mate 60 Pro','逻辑板','射频区']);
assert.deepEqual(errors,[]);console.log('PASS metadata during stop, stopped, reload and single completion');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

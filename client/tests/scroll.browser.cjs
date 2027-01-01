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
assert.equal(await page.locator('#packages button').count(),5);

page.setDefaultTimeout(3500);
async function wheel(){
 const list=page.locator('#points');
 const pos=await list.boundingBox();
 assert.ok(await page.evaluate(()=>document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight&&document.getElementById('points').getBoundingClientRect().bottom<=innerHeight));
 const before=await list.evaluate(el=>[getComputedStyle(el.parentElement).display,el.clientHeight,el.scrollHeight,el.scrollTop]);
 await page.mouse.move(pos.x+42,pos.y+28);
 await page.mouse.wheel(0,490);
 await page.waitForTimeout(250);
 const top=await list.evaluate(el=>el.scrollTop);
 console.log('list layout, height, content, initial offset:',before,'after wheel:',top);
 assert.ok(top>before[3]&&before[1]>=96);
}
await wheel();
const fields={brand:'测试品牌',model:'M-01',board:'主板 V2',location:'正面 U1'};
for(const [key,v] of Object.entries(fields))await page.fill('#project_'+key,v);
await page.waitForFunction(()=>drawingLibrary.saved());
await page.reload();await page.waitForFunction(()=>image&&viewing&&!busy);
for(const [key,v] of Object.entries(fields))assert.equal(await page.inputValue('#project_'+key),v);
const meta=await page.evaluate(async()=>{const f=await ProjectFormat.encode(pack());return (await ProjectFormat.decode(f.bytes.buffer)).legacy.project});
for(const [key,v] of Object.entries(fields))assert.equal(meta[key],v);
await page.locator('#packages button').first().click();
await wheel();
await page.click('#dslStart');await page.locator('#points').evaluate(el=>el.scrollTop=0);await wheel();await page.click('#dslStart');
await page.setViewportSize({width:980,height:650});await page.waitForTimeout(200);
await page.locator('#points').evaluate(el=>el.scrollTop=0);await wheel();
await page.click('#toolsToggle');await page.locator('#points').evaluate(el=>el.scrollTop=0);await wheel();
assert.equal(errors.length,0);console.log('PASS metadata and wheel');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

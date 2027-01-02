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
page.setDefaultTimeout(4000);
const b=page.locator('#project_brand'),m=page.locator('#project_model'),list=page.locator('#deviceSuggestions'),first=list.locator('[role=option]').first();
await b.fill('pingguo');await first.click();assert.equal(await b.inputValue(),'Apple');
await m.fill('iphone 15 pro');await m.press('ArrowDown');await m.press('Enter');assert.equal(await m.inputValue(),'iPhone 15 Pro');
await b.fill('三星');await first.click();await m.fill('SM-S918B');
assert.match(await first.innerText(),/Galaxy S23 Ultra/);await first.click();
await b.fill('');await m.fill('T480');await first.click();assert.equal(await b.inputValue(),'联想');
await b.fill('乐鑫');await first.click();await m.fill('ESP32-S3');assert.match(await first.innerText(),/ESP32-S3/);
await b.fill('Sony');await m.fill('NW-A55');assert.match(await first.innerText(),/NW-A55/);
const board=page.locator('#project_board'),area=page.locator('#project_location');
await b.fill('联想');await m.fill('20L6');await first.click();assert.equal(await m.inputValue(),'ThinkPad T480');
await board.focus();assert.match(await first.innerText(),/系统板/);
await board.fill('nm-b901');await first.click();assert.equal(await board.inputValue(),'NM-B901');
await area.fill('vcore');await first.click();assert.equal(await area.inputValue(),'CPU 供电区');
await area.fill('dianyuan');await first.click();assert.equal(await area.inputValue(),'电源区');
await b.fill('海贝');await m.fill('RS8');await first.click();await board.fill('jiema');await first.click();assert.equal(await board.inputValue(),'解码板');
await b.fill('微雪');await m.fill('RP2040-Zero');await first.click();await area.fill('swd');await first.click();assert.equal(await area.inputValue(),'下载口');
await board.fill('定制板-X');await area.fill('定制位置-Z');
await b.fill('自定义品牌甲');await b.press('Enter');await m.fill('自由型号-77');await m.press('Tab');
await page.waitForFunction(()=>drawingLibrary.saved());await page.reload();await page.waitForFunction(()=>image&&viewing&&!busy);
assert.equal(await m.inputValue(),'自由型号-77');await board.fill('定制');await first.click();assert.equal(await board.inputValue(),'定制板-X');
await area.fill('定制');await first.click();assert.equal(await area.inputValue(),'定制位置-Z');
await b.fill('自定义品');await first.click();assert.equal(await b.inputValue(),'自定义品牌甲');
await m.fill('自由型');assert.match(await first.innerText(),/自由型号-77/);
await b.fill('hua');await page.waitForTimeout(180);
await page.screenshot({path:'../dist/PCB-Mark-0.11.0-preview.png'});
await b.press('Escape');assert.equal(await b.inputValue(),'hua');assert.equal(await list.isVisible(),false);
assert.deepEqual(errors,[]);console.log('PASS device suggestions');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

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

page.setDefaultTimeout(4000);
await page.setInputFiles('#drawingFile',process.argv[2]);
await page.waitForFunction(()=>image&&!busy&&drawingLibrary.saved());
await page.evaluate(()=>{name='局部识别示例.png';render()});
console.log(await page.evaluate(()=>[points.length,$('status').textContent,$('areaActions').hidden]));
const coords=(x,y)=>page.evaluate(([x,y])=>{
 const r=canvas.getBoundingClientRect();return [r.x+tx+x*scale,r.y+ty+y*scale];
},[x,y]);
const tap=async(x,y)=>page.mouse.click(...await coords(x,y));
for(const xy of [[160,460],[298,460],[200,160],[153,650]])await tap(...xy);
await page.screenshot({path:'../dist/areas0130.png'});
assert.equal(await page.innerText('#areaHint'),'已选 4 区');
await page.click('#areaRun');
const counts=()=>page.evaluate(()=>Object.values(points.reduce((m,p)=>{m[p.group]=(m[p.group]||0)+1;return m},{})));
console.log(await counts());
assert.deepEqual(await counts(),[32,26,44,110]);
await page.waitForTimeout(3150);
await page.screenshot({path:'../dist/groups0130.png'});
const sample='../dist/Board-4-regions.pcbpoints';
const bytes=await page.evaluate(async()=>Array.from((await ProjectFormat.encode(pack())).bytes));
fs.writeFileSync(sample,Buffer.from(bytes));
await page.click('#backOne');assert.deepEqual(await counts(),[]);
await page.click('#forwardOne');assert.deepEqual(await counts(),[32,26,44,110]);
await page.locator('#packages button').first().click();
await page.waitForTimeout(220);await page.screenshot({path:'../dist/area-J8000.png'});
await page.click('#allPads');await page.click('#multiArea');
await page.mouse.move(...await coords(624,360));await page.mouse.down();
await page.mouse.move(...await coords(715,451),{steps:8});await page.mouse.up();
await page.click('#areaRun');
assert.equal((await counts()).length,5);
await page.setInputFiles('#projectFile',sample);
await page.waitForFunction(()=>!busy&&points.length===212,null,{timeout:4000});
assert.deepEqual(await counts(),[32,26,44,110]);
assert.equal(await page.evaluate(()=>points.some(p=>referenceReading(p))),false);
await page.evaluate(()=>{points[0].measurement={status:'measured',resistance_ohm:123};render()});
await page.click('#multiArea');await tap(160,460);await tap(298,460);await page.click('#areaRun');
assert.equal(await page.evaluate(()=>points.find(p=>p.group==='J1').measurement.resistance_ohm),123);
assert.equal(await page.evaluate(()=>points.length),212);
assert.deepEqual(errors,[]);console.log('PASS multiple regions, drag, undo and redo');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

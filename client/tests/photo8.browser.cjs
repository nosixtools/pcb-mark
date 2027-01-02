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
// Optional integration fixture: W931M-V3.1 full board photo.
await page.setInputFiles('#drawingFile',process.argv[2]);
await page.waitForFunction(()=>image&&!busy&&drawingLibrary.saved(),null,{timeout:5000});
const counts=await page.evaluate(()=>Object.values(points.reduce((m,p)=>{m[p.group]=(m[p.group]||0)+1;return m},{})));
assert.deepEqual(counts.sort((a,b)=>a-b),[8,48,54,128]);
const coords=await page.evaluate(()=>points.filter(p=>p.y*image.height>1250).map(p=>[p.x*image.width,p.y*image.height]));
assert.equal(coords.length,8);
for(const [x,y] of coords){
 assert.ok(Math.min(Math.abs(x-650),Math.abs(x-774))<10);
 assert.ok([0,1,2,3].some(i=>Math.abs(y-(x<700?1284:1292)-27*i)<5));
}
const roi=await page.evaluate(()=>PhotoPins.fromImage(image,{mode:'photo',roi:[610,1250,210,160]}).candidates);
assert.equal(roi.length,8);
await page.locator('#packages button').filter({hasText:/SOP\s+8 点/}).click();
assert.equal(await page.locator('#foot rect[data-id]').count(),8);
assert.ok(await page.locator('#chipPackage option').count()>2);
assert.match(await page.innerText('#chipPackage'),/SOIC-8/);
await page.evaluate(()=>{name='W931M-V3.1.jpg';render();sequenceUI.flash()});
if(process.argv[3]){
 const data=await page.evaluate(async()=>Array.from((await ProjectFormat.encode(pack())).bytes));
 fs.writeFileSync(process.argv[3],Buffer.from(data));
 await page.screenshot({path:'../dist/W931M-8pin.png'});
 await page.setInputFiles('#projectFile',process.argv[3]);
 await page.waitForFunction(()=>!busy&&points.length===238&&name==='W931M-V3.1.jpg');
}
assert.deepEqual(errors,[]);console.log('PASS full photo, 8 lead positions, region, package and archive');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

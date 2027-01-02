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
},JSON.parse(fs.readFileSync(process.argv[3],"utf8")));
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
// Arguments: original J8200 PNG and native detector JSON from the fixture test.
page.setDefaultTimeout(4000);
await page.setInputFiles('#drawingFile',process.argv[2]);
await page.waitForFunction(()=>!busy&&points.length===44&&drawingLibrary.saved());
assert.equal(await page.locator('#packages button').count(),1);
await page.click('#packages button');
await page.click('#connectorPins');
await page.waitForFunction(()=>points.every(p=>p.connectorTemplate)&&drawingLibrary.saved());
const pos=await page.evaluate(()=>Object.fromEntries(points.map(p=>[p.pin_number,[p.x*image.width,p.y*image.height]])));
assert.equal(Object.keys(pos).length,44);
for(let i=1;i<=44;i++){
 const x=i<=34?347+41*Math.floor((i-1)/2):[254,254,1093,1093,119,119,1225,1225,26,1322][i-35];
 const y=i>=43?136:i>=39?(i%2?241:30):(i%2?230:40);
 assert.ok(Math.abs(pos[i][0]-x)<3&&Math.abs(pos[i][1]-y)<4,'pin '+i);
}
const checkRows=async()=>{
 const rows=await page.evaluate(()=>points.map(p=>[p.x,p.y,p.group_order,pointLabel(p)]));
 rows.forEach(([x,y,n,label],i)=>{
  assert.equal(n,i+1);assert.equal(label,'J1-'+String(n).padStart(2,'0'));
  if(i!==0&&i!==21&&i!==23)assert.ok(x>rows[i-1][0]);
  assert.ok(i<21?y<.3:i<23?y>.3&&y<.7:y>.7);
 });
};
await checkRows();
assert.deepEqual(await page.locator('#foot text').allTextContents(),Array.from({length:44},(_,i)=>String(i+1)));
await page.click('#fit');
await page.fill('#project_location','J8200');
await page.evaluate(()=>{name='J8200.png';render();sequenceUI.flash()});
const data=await page.evaluate(async()=>Array.from((await ProjectFormat.encode(pack())).bytes));
if(process.argv[4])fs.writeFileSync(process.argv[4],Buffer.from(data));
await page.screenshot({path:'../dist/J8200-row-44.png'});
await page.click('#reversePins');await page.click('#rowNumber');await checkRows();
await page.click('#backOne');await page.click('#backOne');
await page.click('#backOne');assert.equal(await page.evaluate(()=>points.some(p=>p.connectorTemplate)),false);
if(process.argv[4]){
 await page.setInputFiles('#projectFile',process.argv[4]);
 await page.waitForFunction(()=>!busy&&points.length===44&&points.every(p=>p.connectorTemplate==='J8200'&&!referenceReading(p)));
}
await page.click('#allPads');
await page.click('#dslStart');
await page.waitForFunction(()=>sequenceUI.previewing()&&$('dslProgress').value>.35);
await page.screenshot({path:'../dist/J8200-preview.png'});
assert.equal(await page.evaluate(()=>!!window.stream),false);
await page.waitForFunction(()=>!sequenceUI.previewing()&&!!window.stream,null,{timeout:5500});
assert.equal(await page.evaluate(()=>selected===points[0].id),true);
await page.click('#dslStart');
assert.deepEqual(errors,[]);console.log('PASS 44 numbered centres, group, template and undo');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

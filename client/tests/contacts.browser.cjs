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
 if(cmd==='set_capture_key'){window.registered=args;return true}
 if(cmd==='capture_screen'){window.captures=(window.captures||0)+1;return new ArrayBuffer(0)}if(cmd==='dsl_ports')return ['COM1','COM3','COM68'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start'){window.stream=args.stream;window.opened=[args.port,args.mode]}if(cmd==='ask_discard')return true;
 }}};
 if(location.search==='?global')window.__TAURI__.event={listen:async(_,fn)=>{window.hotkey=fn}};
},JSON.parse(fs.readFileSync(process.argv[6])));
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);

page.setDefaultTimeout(5000);
await page.click('#markerSettings');await page.click('#bindScreen');await page.keyboard.press('Control+Shift+K');await page.click('#savePrefs');
await page.reload();await page.waitForTimeout(250);
await page.keyboard.press('Control+Shift+X');await page.keyboard.press('Control+Shift+K');
await page.waitForFunction(()=>window.captures===1);await page.click('#captureScreen');await page.waitForFunction(()=>window.captures===2);
await page.goto('http://localhost:4825/?global');
await page.waitForFunction(()=>window.registered?.key===75&&registered.mods===6);
await page.evaluate(()=>{hotkey({payload:[88,6]});hotkey({payload:[75,6]})});
await page.waitForFunction(()=>window.captures===1);
for(const [index,label,count] of [[3,'socket',26],[4,'stagger',110],[5,'J8000',32],[2,'board',0]]){
 await page.setInputFiles('#drawingFile',process.argv[index]);
 await page.waitForFunction(()=>image&&!busy&&drawingLibrary.saved());
 const info=await page.evaluate(()=>[points.length,new Set(points.map(p=>p.group)).size,$('status').textContent,points[0]?.contactKind]);
 console.log(label,info);
 if(count){
  assert.equal(info[0],count);assert.equal(info[1],1);
  if(index!==5)assert.equal(info[3],label);
  else assert.equal(await page.evaluate(()=>points.every(p=>p.connector_pad)),true);
  await page.locator('#packages button').first().click();
  assert.equal(await page.locator('#foot [data-id]').count(),count);
 }else{
  const groups=await page.evaluate(()=>['socket','stagger','battery'].map((mode,i)=>{
   const roi=[[60,340,112,46],[15,405,182,215],[231,176,28,38]][i];
   const ps=PhotoPins.fromImage(image,{mode,roi}).candidates;
   return ps.map(p=>[Math.round(p.x*image.width),Math.round(p.y*image.height)]);
  }));
  console.log('ROI',groups.map(ps=>ps.length),groups[2]);
  assert.equal(groups[0].length,26);assert.equal(groups[1].length,110);
 }
 await page.evaluate(()=>sequenceUI.flash());
 await page.screenshot({path:'../dist/'+label+'0120.png'});
 if(index===2){
  const before=await page.evaluate(()=>{
   roi=[60,340,112,46];render();
   return points.filter(p=>p.x*image.width>200).map(p=>p.id);
  });
  await page.selectOption('#regionType','socket');
  await page.click('#scanRegion');await page.waitForFunction(()=>!busy);
  assert.deepEqual(await page.evaluate(()=>points.filter(p=>p.x*image.width>200).map(p=>p.id)),before);
  assert.equal(await page.evaluate(()=>points.filter(p=>p.x*image.width>=60&&p.x*image.width<172&&p.y*image.height>=340&&p.y*image.height<386).length),26);
  await page.evaluate(()=>hotkey({payload:[75,6]}));await page.waitForFunction(()=>!busy&&captures===2);
  assert.equal(await page.evaluate(()=>points.length),info[0]);
 }
 await page.click('#closeImage');await page.waitForFunction(()=>!image);
}
assert.deepEqual(errors,[]);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

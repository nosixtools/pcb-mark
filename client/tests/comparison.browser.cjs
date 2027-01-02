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

await page.evaluate(async()=>{
 points.forEach((p,i)=>{
  const skip=i===0||p.group==='U1'&&p.group_order===1;
  p.measurement={status:skip?'open':'measured',resistance_ohm:skip?null:100};
 });
 revision++;await drawingLibrary.commit();render();
});
if(process.argv[3]){
 const demo=await page.evaluate(async()=>{
  const example=pack();
  example.name='对比演示 · 模拟数据.png';
  example.project={...example.project,brand:'演示图纸',model:'模拟阻值',board:'仅供测试',location:'整板'};
  return Array.from((await ProjectFormat.encode(example)).bytes);
 });
 fs.writeFileSync(process.argv[3],Buffer.from(demo));
}
await page.click('#compareDrawing');
await page.waitForFunction(()=>comparison.ready());
await page.locator('#packages button').first().click();
await page.waitForFunction(()=>comparison.scope().length===28);
const snap=()=>page.evaluate(()=>JSON.stringify(points));
const before=await snap();
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
const send=async frames=>{await page.evaluate(frames=>{for(const [ms,raw] of frames)stream.onmessage({ms,raw})},frames);await page.waitForTimeout(180)};
assert.equal(await page.evaluate(()=>points.find(p=>p.id===selected).group_order),2);
await send([[0,'0.1,115'],[250,'0.1,115'],[500,'0.1,115']]);
await page.waitForFunction(()=>points.some(p=>comparison.result(p)));
await send([[600,'OPEN'],[850,'OPEN']]);
const waiting=await page.evaluate(()=>selected);
await send([[1500,'OPEN'],[1800,'OPEN'],[2100,'OPEN']]);
await page.evaluate(()=>stream.onmessage({ms:2700,idle:true}));
await send([[2800,'OPEN'],[3100,'OPEN'],[3400,'OPEN']]);
assert.equal(await page.evaluate(()=>selected),waiting);
assert.equal(await page.evaluate(()=>points.filter(p=>comparison.result(p)).length),1);
await page.locator('#project_brand').evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,code:'Space'})));
assert.equal(await page.evaluate(()=>selected),waiting);
await page.keyboard.down('Space');await page.keyboard.down('Space');await page.keyboard.up('Space');
assert.equal(await page.evaluate(()=>points.find(p=>p.id===selected).group_order),4);
assert.ok(await page.evaluate(id=>!comparison.result(points.find(p=>p.id===id)),waiting));
await page.click('#dslSkip');
assert.equal(await page.evaluate(()=>points.find(p=>p.id===selected).group_order),5);
assert.equal(await page.evaluate(()=>points.filter(p=>comparison.result(p)).length),1);
assert.match(await page.locator('#points').innerText(),/未测量/);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
assert.equal(await snap(),before);
await page.waitForFunction(()=>!busy&&!document.querySelector('#dslStart').disabled);
await page.screenshot({path:'../dist/PCB-Mark-compare.png'});
await page.click('#compareAll');
await page.click('#compareArea');
const coords=await page.evaluate(()=>{
 const p=points[1],r=canvas.getBoundingClientRect();
 return [r.x+tx+p.x*image.width*scale,r.y+ty+p.y*image.height*scale];
});
await page.mouse.move(coords[0]-9,coords[1]-9);await page.mouse.down();await page.mouse.move(coords[0]+100,coords[1]+100,{steps:8});await page.mouse.up();
const n=await page.evaluate(()=>comparison.scope().length);
assert.ok(n>0&&n<238);
assert.equal(await page.locator('#points button').count(),n);
const eligible=await page.evaluate(()=>comparison.scope().filter(p=>comparison.allowed(p)&&!comparison.result(p)).map(p=>p.id));
assert.ok(eligible.length>0);
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
assert.equal(await page.evaluate(()=>selected),eligible[0]);
await send([[0,'0.1,92'],[250,'0.1,92'],[500,'0.1,92'],[600,'OPEN'],[820,'OPEN']]);
if(eligible.length>1){
 assert.equal(await page.evaluate(()=>selected),eligible[1]);
 await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
}
assert.equal(await page.evaluate(()=>points.filter(p=>comparison.result(p)).length),2);
await page.click('#makeDrawing');assert.equal(await snap(),before);
assert.ok(await page.locator('#packages').isVisible());
await page.reload();await page.waitForFunction(()=>image&&!busy&&points.length===238);
await page.click('#compareDrawing');await page.waitForFunction(()=>comparison.ready());
assert.equal(await page.evaluate(()=>points.filter(p=>comparison.result(p)).length),2);
assert.equal(await snap(),before);
assert.ok(await page.evaluate(id=>!comparison.result(points.find(p=>p.id===id)),waiting));
await page.click('#newComparison');await page.waitForFunction(()=>!busy&&!points.some(p=>comparison.result(p)));
if(process.argv[3]){
 await page.setInputFiles('#projectFile',process.argv[3]);
 await page.waitForFunction(()=>!busy&&comparison.ready()&&projectMeta.brand==='演示图纸');
 assert.equal(await page.evaluate(()=>comparison.scope().filter(p=>p.measurement.status==='open').length),2);
 assert.equal(await page.evaluate(()=>points.filter(p=>comparison.result(p)).length),0);
}
assert.deepEqual(errors,[]);console.log('PASS chip, actual values, skip, rectangle',n,'separate restore and reset');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

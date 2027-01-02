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
await page.click('#toolsToggle');await page.click('#toolsToggle');
await page.waitForTimeout(100);
await page.locator('#packages button').first().click({timeout:2000});await page.waitForTimeout(350);

await page.locator('#foot rect[data-id]').nth(4).click();
const oldId=await page.evaluate(()=>selected);
await page.click('#origin');assert.equal(await page.innerText('#pinTitle'),'U1-01');
await page.click('#reversePins');assert.equal(await page.evaluate(()=>selected),oldId);
await page.click('#padStyle');await page.click('#unpack');assert.equal(await page.locator('#packages button').count(),4);
await page.click('#backOne');await page.click('#backOne');await page.click('#backOne');await page.click('#backOne');
await page.locator('#packages button').first().click();
const coords=await page.evaluate(()=>{const p=points.find(p=>p.label==='U1-04');const r=canvas.getBoundingClientRect();return [r.x+tx+p.x*image.width*scale,r.y+ty+p.y*image.height*scale]});
await page.click('[data-tool="delete"]');await page.mouse.click(...coords);assert.equal(await page.locator('#foot rect[data-id]').count(),27);
await page.click('[data-tool="add"]');await page.mouse.click(...coords);assert.equal(await page.locator('#foot rect[data-id]').count(),28);
await page.click('#backOne');await page.click('#backOne');await page.locator('#packages button').first().click();
console.log('PASS repair');
await page.fill('#dslSeconds','0.5');await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
const send=async frames=>{await page.evaluate(frames=>{for(const [ms,raw] of frames)window.stream.onmessage({ms:ms+31000,raw})},frames);await page.waitForTimeout(150)};
await page.evaluate(()=>window.stream.onmessage({ms:30000,idle:true}));
assert.match(await page.innerText('#dslState'),/等待表笔接触/);
await send([[0,'0.1,123'],[250,'0.1,123'],[500,'0.1,123']]);await send([[600,'OPEN'],[850,'OPEN']]);
const saved=()=>page.evaluate(()=>points.filter(p=>p.measurement).map(p=>[p.label,p.measurement.resistance_ohm]));
console.log(await saved());assert.equal((await saved()).length,1);
await page.locator('#foot rect[data-id]').first().click();
await send([[910,'0.1,99'],[1160,'0.1,99'],[1410,'0.1,99']]);assert.equal((await saved())[0][1],123);
await send([[1500,'OPEN'],[1710,'OPEN'],[1800,'0.1,99'],[2050,'0.1,99'],[2300,'0.1,99']]);
assert.equal((await saved())[0][1],99);await send([[2400,'OPEN'],[2650,'OPEN']]);
assert.equal(await page.innerText('#pinTitle'),'U1-02');
await page.click('#dslStart');await page.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await page.locator('#foot rect[data-id]').first().click();await page.click('#single');
await send([[0,'OPEN'],[210,'OPEN'],[300,'0.1,74'],[550,'0.1,74'],[800,'0.1,74']]);
assert.equal((await saved())[0][1],74);assert.equal((await saved()).length,1);
await page.reload();await page.waitForTimeout(700);assert.equal((await saved())[0][1],74);
await page.locator('#packages button').first().click();await page.locator('#foot rect[data-id]').first().click();
await page.click('#single');
await page.evaluate(()=>{window.drawingLibrary.commit=()=>Promise.reject(Error('test'))});
await send([[0,'OPEN'],[210,'OPEN'],[300,'0.1,40'],[550,'0.1,40'],[800,'0.1,40']]);
assert.equal((await saved())[0][1],74);
await page.click('#single');
await page.click('#dslSkip');
await page.waitForFunction(()=>!busy);
assert.equal((await saved())[0][1],74);
await page.reload();await page.waitForFunction(()=>image&&!busy&&points.length===238);
await page.locator('#packages button').first().click();await page.locator('#foot rect[data-id]').first().click();
await page.click('#single');await page.click('#dslSkip');
await page.waitForFunction(()=>!busy&&drawingLibrary.saved());
assert.equal(await page.evaluate(()=>points.find(p=>p.measurement).measurement.capture_mode),'manual');
assert.equal(await page.evaluate(()=>measurementText(points.find(p=>p.measurement))),'OPEN');
assert.equal((await saved()).length,1);
console.log('PASS manual OPEN single retest and failed save rollback');
await page.setViewportSize({width:980,height:650});await page.click('#toolsToggle');await page.waitForTimeout(300);

console.log('PASS stable, mid-run retest, single, reload',errors.length);assert.equal(errors.length,0);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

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
 if(cmd==='list_pcb_assets')return {rows:Object.keys(data).map((path,i)=>({path,kind:['pictures','records','library'][i],format:['image','report','drawing'][i],time:Date.now()})),errors:[]};
 if(cmd==='read_pcb_asset')return Uint8Array.from(atob(data[args.path]),c=>c.charCodeAt(0)).buffer;
 if(cmd==='dsl_ports')return ['COM1','COM3','COM68'];if(cmd==='detect_pads')return data;
 if(cmd==='dsl_start'){window.stream=args.stream;window.opened=[args.port,args.mode]}if(cmd==='ask_discard')return true;
 }}};
},{'手机/test-A.png':fs.readFileSync('desktop/web/hileu.png','base64'),'test-B.xlsx':fs.readFileSync('../dist/report-test.xlsx','base64'),'test-C.pcbpoints':fs.readFileSync('../dist/Board-4-regions.pcbpoints','base64')});
await page.goto('http://localhost:4825/');await page.waitForTimeout(400);
page.setDefaultTimeout(4000);
const field=page.locator('#findDrawing');
await field.click();await page.waitForTimeout(250);
assert.equal(await page.locator('#suggestions').isVisible(),false);
await field.fill('TEST');
await page.waitForFunction(()=>document.querySelectorAll('#suggestions button').length===3);
await page.screenshot({path:'../dist/search0160.png'});
async function open(term){
 await field.fill(term);
 await page.waitForFunction(()=>document.querySelectorAll('#suggestions button').length===1);
 await field.press('Enter');
}
await open('手机 a');
await page.waitForFunction(()=>$('assetPreview').open&&$('assetPreview').querySelector('img').naturalWidth>0);
await page.keyboard.press('Escape');
await open('xlsx');
await page.waitForFunction(()=>$('measureStats').open&&$('measureStats').querySelector('tbody tr'));
await page.click('#statsDismiss');
await page.click('#compareDrawing');
await open('pcbpoints');
await page.waitForFunction(()=>image&&!busy&&!viewing&&!comparison.active()&&points.length);
for(const width of [980,1400]){
 await page.setViewportSize({width,height:760});
 assert.ok(await page.locator('#credit').evaluate(el=>el.textContent==='本程序由Hileu联合Nosix506共同开发'&&el.getBoundingClientRect().bottom<=innerHeight&&el.scrollWidth<=el.clientWidth));
}
assert.deepEqual(errors,[]);console.log('PASS local file search, preview, Excel history, editing and credit');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

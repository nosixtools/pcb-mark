const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PCB_BROWSER,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
  p.on('pageerror',e=>{console.error(e);errors.push(e)});p.setDefaultTimeout(3500);
  await p.route('http://localhost:4825/**',r=>r.fulfill({path:path.join('desktop/web',new URL(r.request().url()).pathname.slice(1)||'index.html')}));
  await p.addInitScript(()=>{
   window.__TAURI__={window:{getCurrentWindow:()=>({onCloseRequested(){}})},core:{Channel:class{},invoke:async(cmd,args)=>{
    if(cmd==='dsl_ports')return [];
    if(cmd==='detect_pads'){
     const roi=args.options.roi;
     window.calls=(window.calls||0)+1;
     return {candidates:[100,200,300,400].filter(x=>!roi||x>=roi[0]&&x<=roi[0]+roi[2]).map(x=>({
       x:x/500,y:.5,source:'automatic',bbox_px:[x-5,90,10,20],review_status:'pending',candidate_id:crypto.randomUUID()
     }))};
    }
   }}};
  });
  await p.goto('http://localhost:4825/');
  await p.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=500;canvas.height=200;
   const data=new DataTransfer();data.items.add(new File([await new Promise(r=>canvas.toBlob(r))],'paste.png',{type:'image/png'}));
   window.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data}));
  });
  const count=n=>p.waitForFunction(n=>points.length===n&&!busy&&drawingLibrary.saved(),n);
  await count(4);await p.click('#backOne');await count(0);await p.click('#again');await count(4);
  assert.equal(await p.evaluate(()=>window.calls),2);
  await p.click('#backOne');await p.click('#forwardOne');await count(4);
  async function box(){
   await p.click('[data-tool="roi"]');
   const [x,y,w,h]=await p.evaluate(()=>{const b=document.getElementById('canvas').getBoundingClientRect();return [b.x+tx+65*scale,b.y+ty+60*scale,175*scale,80*scale]});
   await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+w,y+h,{steps:6});await p.mouse.up();
  }
  await box();assert.equal(await p.innerText('#regionCount'),'选中 2 点');
  await p.click('#makeGroup');assert.equal(await p.innerText('#dslStart'),'连续测此组');
  assert.equal(await p.locator('#points button').count(),2);
  await p.click('#backOne');await p.click('#cancelRegion');
  await p.click('#allPads');await p.click('#backOne');await count(4);
  await p.click('#backOne');await count(0);await box();await p.click('#scanRegion');await count(2);
  await p.click('#cancelRegion');await p.click('#closeImage');await p.waitForFunction(()=>!image&&!busy);
  await p.reload();await p.waitForTimeout(350);assert.equal(await p.evaluate(()=>!!image),false);
  await p.click('#manage');await p.waitForSelector('#drawings button');await p.locator('#drawings button').first().click();await count(2);
  assert.equal(errors.length,0);
  console.log('PASS paste → undo → detect → redo, region measurement, regional detection, clear and reopen');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PCB_BROWSER,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
  p.on('pageerror',e=>{console.error(e);errors.push(e)});p.setDefaultTimeout(3500);
  await p.route('http://localhost:4825/**',r=>r.fulfill({path:path.join('desktop/web',new URL(r.request().url()).pathname.slice(1)||'index.html')}));
  await p.addInitScript(()=>{
   window.__TAURI__={window:{getCurrentWindow:()=>({onCloseRequested(){}})},core:{Channel:class{},invoke:async(cmd,args)=>{
    if(cmd==='dsl_start'){window.started=(window.started||0)+1;if(window.started===1)args.stream.onmessage({ms:0,raw:'0.45,100'})}
    if(cmd==='dsl_ports')return ['COM1','COM3'];
    if(cmd==='detect_pads'){
     const roi=args.options.roi;
     window.calls=(window.calls||0)+1;
     return {candidates:[400,300,100,200].filter(x=>!roi||x>=roi[0]&&x<=roi[0]+roi[2]).map(x=>({
       x:x/500,y:x%200===0?.7:.3,source:'automatic',bbox_px:[x-5,90,10,20],review_status:'pending',candidate_id:crypto.randomUUID()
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
  await count(4);
  assert.deepEqual(await p.evaluate(()=>points.map(q=>q.x)),[.2,.6,.4,.8]);
  assert.ok(await p.evaluate(()=>sequenceUI.flashing()));
  await p.waitForFunction(()=>!sequenceUI.flashing(),null,{timeout:4500});
  await p.click('#markerSettings');await p.click('#bindOpen');await p.keyboard.press('Control+KeyJ');
  await p.click('#savePrefs');await p.reload();await p.waitForFunction(()=>image&&!busy);
  assert.equal(await p.evaluate(()=>sequenceUI.shortcut()),'Ctrl+J');
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.evaluate(()=>{
   window.steps=[];
   new MutationObserver(()=>{if(sequenceUI.previewing())steps.push($('dslValue').textContent)}).observe($('dslValue'),{childList:true});
  });
  await p.click('#dslStart');assert.ok(await p.evaluate(()=>sequenceUI.previewing()));
  assert.equal(await p.evaluate(()=>window.started||0),0);
  await p.waitForFunction(()=>!sequenceUI.previewing());
  assert.equal(await p.evaluate(()=>window.started),1);
  assert.deepEqual(await p.evaluate(()=>[...new Set(steps)]),await p.evaluate(()=>points.map(pointLabel)));
  assert.match(await p.innerText('#pointOrdinal'),/1 \/ 4/);
  await p.keyboard.press('Control+KeyJ');
  await p.waitForFunction(()=>points[0].measurement?.status==='open'&&selected===points[1].id);
  await p.click('#dslStart');await p.click('#markerSettings');await p.click('#bindOpen');
  await p.click('#bindOpen',{button:'right'});
  await p.screenshot({path:'../dist/marker-settings092.png'});
  await p.click('#savePrefs');await p.click('#dslStart');
  await p.click('#skipPreview');await p.click('#canvas',{button:'right'});
  await p.waitForFunction(()=>points[1].measurement?.status==='open'&&selected===points[2].id);
  await p.click('#dslStart');await p.click('#compareDrawing');await p.waitForFunction(()=>comparison.ready());
  await p.click('#dslStart');await p.click('#skipPreview');await p.click('#canvas',{button:'right'});
  assert.equal(await p.evaluate(()=>selected===points[2].id),true);
  await p.keyboard.press('Space');await p.waitForFunction(()=>selected===points[3].id);
  assert.equal(await p.evaluate(()=>comparison.result(points[2])),null);
  assert.deepEqual(errors,[]);console.log('PASS row order, label timeout, preview, keyboard/mouse binding and comparison skip');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

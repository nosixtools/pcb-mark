const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PCB_BROWSER});
 try{
 const p=await browser.newPage();p.setDefaultTimeout(4000);
 p.on('pageerror',e=>console.log(e.message));
 await p.route('http://localhost:8777/**',route=>{
  const file=new URL(route.request().url()).pathname.slice(1)||'index.html';
  return route.fulfill({path:'desktop/web/'+file});
 });
 await p.addInitScript(()=>{
  window.__TAURI__={window:{getCurrentWindow:()=>({onCloseRequested(){}})},core:{
   Channel:class{},invoke:async(cmd,args)=>{
    if(cmd==='dsl_ports')return ['usbmodem1','usbmodem3'];
    if(cmd==='dsl_start')window.channel=args.stream;
    if(cmd==='ask_discard')return true;
   }
  }};
  window.tones=0;const original=AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator=function(){window.tones++;return original.call(this)};
 });
 await p.goto('http://localhost:8777/');
 if(process.argv[2])await p.setInputFiles('#projectFile',process.argv[2]);
 else await p.setInputFiles('#drawingFile','examples/bvr3-pico/Pico-2-C.bvr');
 await p.waitForFunction(()=>image&&points.length>1&&window.drawingLibrary.saved());
 assert.equal(await p.inputValue('#dslSeconds'),'0.5');
 await p.click('#dslStart');await p.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await p.waitForFunction(()=>window.channel);
 await p.evaluate(()=>{for(let ms=0;ms<=2400;ms+=100)channel.onmessage({ms,raw:'0.4503'})});
 await p.waitForFunction(()=>tones===1);
 assert.equal(await p.evaluate(()=>points.filter(p=>p.measurement).length),1);
 await p.evaluate(()=>{for(let ms=2500;ms<=2700;ms+=100)channel.onmessage({ms,raw:'OPEN'})});
 assert.ok(await p.evaluate(()=>selected===points[1].id));
 await p.evaluate(()=>{
  for(let ms=2800;ms<=3600;ms+=100)channel.onmessage({ms,raw:'OPEN'});
  channel.onmessage({ms:4200,idle:true});
  channel.onmessage({ms:4400,raw:'OPEN'});
  channel.onmessage({ms:4900,idle:true});
 });
 await p.waitForFunction(()=>tones===2&&selected===points[2].id);
 assert.equal(await p.evaluate(()=>measurementText(points[1])),'OPEN');
 assert.equal(await p.evaluate(async()=>{const f=await ProjectFormat.encode(pack());return (await ProjectFormat.decode(f.bytes.buffer)).legacy.points[1].measurement.status}),'open');
 await p.click('#dslStart');await p.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
 await p.fill('#dslSeconds','0.2');
 await p.click('#dslStart');await p.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});await p.click('#dslStart');await p.evaluate(()=>{if(sequenceUI.previewing())$('skipPreview').click()});
 await p.reload();await p.waitForFunction(()=>points.length>1);
 assert.equal(await p.inputValue('#dslSeconds'),'0.2');
 assert.equal(await p.evaluate(()=>measurementText(points[1])),'OPEN');
 assert.equal(await p.evaluate(()=>points[0].measurement.resistance_ohm.toFixed(2)),'610.88');
 assert.equal(await p.evaluate(async()=>{const file=await ProjectFormat.encode(pack());const data=await ProjectFormat.decode(file.bytes.buffer);return data.legacy.points[0].measurement.resistance_source}),'estimated');
 if(process.argv[2]){console.log('PASS: OPEN release, recording, archive, reload, duration');return}
 const count=await p.evaluate(()=>points.length);
 await p.click('#toolsToggle');
 await p.click('#points button:first-child');
 await p.click('#remove');
 await p.waitForFunction(n=>points.length===n-1&&drawingLibrary.saved(),count);
 await p.click('#undo');
 assert.equal(await p.evaluate(()=>points[0].measurement.resistance_ohm.toFixed(2)),'610.88');
 await p.click('[data-mode="delete"]');
 await p.click('#points button:nth-child(2)');
 assert.equal(await p.evaluate(()=>points.length),count-1);
 await p.click('#undo');
 await p.click('#clearPoints');
 await p.waitForFunction(()=>points.length===0&&drawingLibrary.saved());
 await p.click('#undo');
 assert.equal(await p.evaluate(()=>points[0].measurement.resistance_ohm.toFixed(2)),'610.88');
 await p.click('#redo');
 await p.waitForFunction(()=>points.length===0&&drawingLibrary.saved());
 await p.reload();await p.waitForFunction(()=>image&&viewing);
 assert.equal(await p.evaluate(()=>points.length),0);
 await p.click('#toolsToggle');
 await p.uncheck('#autoRecognize');
 const picker=p.waitForEvent('filechooser');await p.click('#importFile');
 await (await picker).setFiles('examples/user-board.png');
 await p.waitForFunction(()=>!boardview&&image&&name==='user-board.png');
 await p.click('[data-mode="add"]');
 await p.click('#canvas');
 await p.waitForFunction(()=>points.length===1&&drawingLibrary.saved());
 await p.reload();await p.waitForFunction(()=>viewing&&points.length===1);
 await p.click('#toolsToggle');await p.click('#points button:first-child');
 await p.keyboard.press('Backspace');
 await p.waitForFunction(()=>points.length===0&&drawingLibrary.saved());
 console.log('PASS: shared importer, saved BVR and image deletion, clear, undo with resistance, redo and reload');
 console.log('PASS: paired port, one tone, one pad, lift, next pad, local reload and archive roundtrip');
 }finally{await browser.close()}
})();

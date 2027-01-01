const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.PCB_BROWSER});
try{
 const p=await browser.newPage({viewport:{width:980,height:650}});p.setDefaultTimeout(3200);
 p.on('pageerror',e=>console.log('error',e.message));p.on('dialog',d=>d.accept());
 await p.goto('http://127.0.0.1:8765');
 await p.click('#manage');await p.click('#makeTab');await p.click('#closeLibrary');
 for(const [k,v] of Object.entries({brand:'Apple',model:'15',board:'A',location:'U1'}))await p.fill('#project_'+k,v);
 await p.uncheck('#autoRecognize');
 await p.setInputFiles('#drawingFile','examples/user-board.png');
 await p.waitForFunction(()=>image&&name==='user-board.png');
 console.log(await p.textContent('#filenamePreview'),await p.evaluate(()=>document.body.scrollWidth));
 await p.fill('#project_location','U2');
 await p.setInputFiles('#drawingFile','examples/bvr3-pico/Pico-2-C.bvr');
 await p.waitForFunction(()=>!!boardview);await p.fill('#project_location','IC3');
 await p.reload();await p.waitForFunction(()=>viewing&&!!boardview);
 console.log('restored',await p.textContent('#filenamePreview'));
 await p.keyboard.press('Control+k');await p.waitForSelector('#choice-1');
 await p.keyboard.press('ArrowDown');assert.equal(await p.getAttribute('#choice-1','aria-selected'),'true');
 await p.fill('#findDrawing','app U');await p.waitForSelector('#choice-1');
 assert.match(await p.innerText('#suggestions'),/补全 · U2/);
 await p.fill('#findDrawing','apple U2');await p.waitForSelector('#choice-0');await p.keyboard.press('Enter');
 await p.waitForFunction(()=>viewing&&image&&!boardview);
 console.log('selected',await p.textContent('#filenamePreview'));
 await p.reload();await p.waitForFunction(()=>viewing&&image&&!boardview);
 assert.equal(await p.textContent('#filenamePreview'),'Apple-15-A-U2.pcbpoints');
}finally{await browser.close()}
})()

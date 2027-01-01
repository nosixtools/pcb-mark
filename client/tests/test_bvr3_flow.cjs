const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const els=new Map();
const ctx=new Proxy({},{get:()=>()=>{}});
function el(id){if(!els.has(id))els.set(id,{id,value:'',checked:false,style:{},tagName:'DIV',clientWidth:800,clientHeight:600,width:800,height:600,children:[],dataset:{},replaceChildren(){this.children=[];},append(v){this.children.push(v);},querySelector(){return {scrollIntoView(){}};},focus(){document.activeElement=this;},getContext:()=>ctx,classList:{toggle(){}},toDataURL:()=> 'data:image/png;base64,AA=='});return els.get(id);}
const document={getElementById:el,activeElement:el('canvas'),querySelectorAll:()=>[],createElement:()=>el('created'),hidden:false};
const context={document,console,window:{devicePixelRatio:1,addEventListener(){}},performance:{now:()=>0},ResizeObserver:class{observe(){}},indexedDB:{open:()=>({})},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true};
context.ProjectFormat=require('../src/pcb_point_detector/web/project-format.js');
vm.createContext(context);
for(const file of ['navigation','bvr3','app'])vm.runInContext(fs.readFileSync(`src/pcb_point_detector/web/${file}.js`,'utf8'),context);
const source='BVRAW_FORMAT_3\nPART_NAME R1\nPART_SIDE B\nPART_ORIGIN 100 200\nPIN_ID R1-1\nPIN_NUMBER 1\nPIN_ORIGIN 10 20\nPIN_RADIUS 5\nPIN_NET GND\nPIN_END\nPART_END';
context.fixture=source;
vm.runInContext("const expected=BVR3.layout(BVR3.parse(fixture));loadData=async()=>({width:expected.width,height:expected.height});",context);
const read=expr=>JSON.parse(vm.runInContext(`JSON.stringify(${expr})`,context));
(async()=>{
 await el('drawingFile').onchange({target:{files:[{name:'test.bvr',size:source.length,text:async()=>source}],value:'test.bvr'}});
 assert.equal(read('points.length'),1);assert.equal(read('points[0].net'),'GND');assert.equal(read('points[0].side'),'B');
 assert.deepEqual(read('points[0].board_position'),[110,220]);assert.equal(read('mode'),'select');
 vm.runInContext("selected=points[0].id",context);el('label').value='测量点';el('rename').onclick();
 const saved=read('pack()');assert.equal(saved.points[0].label,'测量点');assert.equal(saved.boardview.format,'BVRAW_FORMAT_3');
 context.saved=JSON.parse(JSON.stringify(saved));await vm.runInContext('restore(saved)',context);
 assert.equal(read('points[0].label'),'测量点');assert.equal(read('points[0].net'),'GND');assert.equal(read('boardview.pins[0].number'),'1');
 await el('detect').onclick();assert.equal(read('points.length'),1);
 const before=read('pack()');
 await el('drawingFile').onchange({target:{files:[{name:'invalid.bvr',size:3,text:async()=> 'bad'}],value:'bad'}});
 assert.deepEqual(read('pack()'),before);assert.match(el('status').textContent,/导入失败/);
 console.log('PASS: BVR3 import, rename, JSON save/reopen, detect guard, failed import preserves project');
})().catch(e=>{console.error(e);process.exitCode=1;});

const assert=require('node:assert/strict'),fs=require('node:fs');
const F=require('../src/pcb_point_detector/web/project-format.js'),zip=require('../src/pcb_point_detector/web/vendor/fflate.js'),B=require('../src/pcb_point_detector/web/bvr3.js');
const fixture={schema_version:1,name:'test.png',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=',width:1,height:1,points:[{id:'p1',label:'测点',x:.3,y:.4,source:'manual',review_status:'confirmed',future_annotation:{v:1}}],next_label:2,sample_colors:[],roi:null,boardview:null,project:{...F.fresh(),brand:'苹果',model:'13',board:'主板',location:'充电区'}};
function alter(bytes,fn){const entries=zip.unzipSync(bytes);fn(entries);return zip.zipSync(entries);}
function manifest(entries,fn){const m=JSON.parse(zip.strFromU8(entries['manifest.json']));fn(m);entries['manifest.json']=zip.strToU8(JSON.stringify(m));}
(async()=>{
 const a=await F.encode(fixture),entries=zip.unzipSync(a.bytes),d=JSON.parse(zip.strFromU8(entries['data.json']));
 assert.equal(Object.keys(entries).length,3);assert.ok(!('image' in d));assert.ok(entries['images/main.png']);
 const opened=await F.decode(a.bytes);assert.equal(opened.legacy.project.brand,'苹果');assert.equal(opened.legacy.image,fixture.image);assert.deepEqual(opened.legacy.points,fixture.points);assert.equal(opened.legacy.project.revision,1);
 const again=await F.encode(opened.legacy);assert.equal(again.project.revision,2);assert.equal(again.project.id,fixture.project.id);assert.equal(again.project.created_at,fixture.project.created_at);
 const old={...fixture};delete old.project;const migrated=await F.decode(zip.strToU8(JSON.stringify(old)));assert.ok(migrated.migrated);assert.equal(migrated.legacy.project.brand,'');assert.deepEqual(migrated.legacy.points,fixture.points);
 const future=alter(a.bytes,e=>manifest(e,m=>{m.protocol_version='2.1.0';m.optional_future={hello:1};m.project.extra='keep';}));
 const f=await F.decode(future);f.legacy._archive.data.extension={future:true};f.legacy._archive.extras={'extensions/note.txt':btoa('notes')};
 const f2=await F.decode((await F.encode(f.legacy)).bytes);assert.equal(f2.legacy._archive.manifest.protocol_version,'2.1.0');assert.equal(f2.legacy._archive.manifest.optional_future.hello,1);assert.equal(f2.legacy.project.extra,'keep');assert.equal(f2.legacy._archive.data.extension.future,true);assert.equal(f2.legacy._archive.extras['extensions/note.txt'],btoa('notes'));
 for(const change of [m=>m.protocol_version='3.0.0',m=>m.min_reader_version='2.2.0',m=>m.required_features.push('unknown.feature'),m=>m.required_features=[],m=>m.project.revision=-1])await assert.rejects(()=>F.decode(alter(a.bytes,e=>manifest(e,change))));
 await assert.rejects(()=>F.decode(alter(a.bytes,e=>e['images/main.png'][20]^=1)),/校验/);
 await assert.rejects(()=>F.decode(alter(a.bytes,e=>delete e['images/main.png'])));
 await assert.rejects(()=>F.decode(zip.zipSync({'../bad':new Uint8Array(2)})),/路径/);
 const broken=a.bytes.slice();broken[broken.length-1]^=1;await assert.rejects(()=>F.decode(broken));
 const giant=a.bytes.slice(),v=new DataView(giant.buffer);for(let i=0;i<giant.length-46;i++)if(v.getUint32(i,true)===0x02014b50){v.setUint32(i+24,100*1024*1024,true);break;}await assert.rejects(()=>F.decode(giant),/尺寸/);
 const sample='examples/bvr3-pico/Pico-2-C.bvr';if(fs.existsSync(sample)){
  const board=B.parse(fs.readFileSync(sample,'utf8')),l=B.layout(board),legacy={...fixture,name:'Pico.bvr',width:l.width,height:l.height,points:l.points,boardview:{...board,transform:l.transform}};
  const b=await F.encode(legacy),files=zip.unzipSync(b.bytes);assert.deepEqual(Object.keys(files).sort(),['data.json','manifest.json']);
  const result=await F.decode(b.bytes);assert.equal(result.legacy.image,null);assert.equal(result.legacy.points.length,261);assert.deepEqual(result.legacy.boardview.transform,l.transform);
  console.log('PASS: BVR3 structure-only archive',b.bytes.length,'bytes vs structured JSON',JSON.stringify(legacy).length,'characters');
 }
 console.log('PASS: image roundtrip, metadata/revisions, v1 migration, future optional fields, feature/version rejection, integrity and ZIP limits');
})().catch(e=>{console.error(e);process.exitCode=1;});

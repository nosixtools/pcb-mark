/* PCBPoints container protocol 2.0.0. See docs/pcbpoints-format.md. */
(function(root){
'use strict';
const zip=typeof module!=='undefined'?require('./vendor/fflate.js'):root.fflate;
const VERSION='2.0.0',LIMIT=64*1024*1024,FILE_LIMIT=32*1024*1024;
const FEATURES=new Set(['points.normalized.v1','image.asset.v1','boardview.bvr3.v1']);
const clone=v=>JSON.parse(JSON.stringify(v));
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const fail=message=>{throw Error(message);};
const version=s=>{if(typeof s!=='string'||!/^\d+\.\d+\.\d+$/.test(s))fail('协议版本无效');return s.split('.').map(Number);};
const compare=(a,b)=>{const x=version(a),y=version(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
const utf8=v=>zip.strToU8(JSON.stringify(v));
const json=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
const unbase64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function hash(bytes){return Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
function fresh(){const now=new Date().toISOString();return {id:root.crypto.randomUUID(),brand:'',model:'',board:'',location:'',description:'',revision:0,created_at:now,updated_at:now};}
function checkProject(p){
 if(!object(p)||typeof p.id!=='string'||!p.id||p.id.length>128||!Number.isSafeInteger(p.revision)||p.revision<0)fail('工程信息无效');
 for(const k of ['brand','model','board','location','description'])if(typeof p[k]!=='string'||p[k].length>(k==='description'?4000:200))fail('工程描述字段无效：'+k);
 for(const k of ['created_at','updated_at'])if(typeof p[k]!=='string'||!Number.isFinite(Date.parse(p[k])))fail('工程时间无效');
}
function checkBoard(b,width,height){
 if(!object(b)||b.format!=='BVRAW_FORMAT_3'||!Array.isArray(b.pins)||!Array.isArray(b.parts)||!Array.isArray(b.outlines)||!Array.isArray(b.segments)||b.pins.length>5000||b.parts.length>5000)fail('BVR3 数据无效');
 const pos=p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9);
 for(const p of b.pins)if(!object(p)||!pos(p.position)||!Number.isFinite(p.radius)||p.radius<0||p.radius>1e9||!['T','B','O'].includes(p.side)||typeof p.net!=='string')fail('BVR3 焊盘数据无效');
 let count=0;for(const line of [...b.outlines,...b.segments]){if(!Array.isArray(line)||!line.every(pos))fail('板框数据无效');count+=line.length;}if(count>20000)fail('板框数据过多');
 const t=b.transform;
 if(!object(t)||!['minX','maxY','scale','panel_width','padding_x','padding_y'].every(k=>Number.isFinite(t[k]))||t.scale<=0||t.scale>1e9||Math.abs(t.panel_width-width/2)>1||t.y_axis!=='up'||t.bottom_mirrored!==false)fail('不支持的板图坐标变换');
}
function checkData(d){
 if(!object(d)||!object(d.view)||d.view.coordinate_system!=='normalized-image-top-left'||!Number.isInteger(d.view.width)||!Number.isInteger(d.view.height)||d.view.width<1||d.view.height<1||d.view.width*d.view.height>24000000)fail('工程坐标系或底图尺寸无效');
 if(!Array.isArray(d.points)||d.points.length>10000)fail('点位数量无效');
 const ids=new Set();for(const p of d.points){if(!object(p)||typeof p.id!=='string'||!p.id||ids.has(p.id)||typeof p.label!=='string'||p.label.length>80||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1||!['pending','confirmed'].includes(p.review_status))fail('点位数据无效');ids.add(p.id);}
 if(!object(d.source)||!['image','bvr3'].includes(d.source.type))fail('不支持的工程来源');
 if(d.source.type==='bvr3')checkBoard(d.boardview,d.view.width,d.view.height);
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
function readZip(bytes){
 if(bytes.length>40*1024*1024)fail('工程压缩包超过 40 MB');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(v.getUint32(p,true)===0x06054b50&&p+22+v.getUint16(p+20,true)===bytes.length){end=p;break;}
 if(end<0)fail('ZIP 目录损坏');
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true);
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||v.getUint16(end+8,true)!==count||!count||count>32||offset+size!==end)fail('不支持的 ZIP 结构');
 let p=offset,total=0;const entries=new Map();
 for(let i=0;i<count;i++){
  if(p+46>end||v.getUint32(p,true)!==0x02014b50)fail('ZIP 目录无效');
  const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),packed=v.getUint32(p+20,true),raw=v.getUint32(p+24,true),n=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),local=v.getUint32(p+42,true);
  if(p+46+n+extra+comment>end)fail('ZIP 文件名无效');
  const name=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(p+46,p+46+n));
  if(!/^[a-zA-Z0-9_./-]+$/.test(name)||name.startsWith('/')||name.split('/').some(s=>!s||s==='.'||s==='..')||entries.has(name))fail('ZIP 路径重复或无效');
  if(flags&1||![0,8].includes(method)||raw>FILE_LIMIT||(total+=raw)>LIMIT)fail('压缩方式或解压尺寸不支持');
  if(local+30>offset||v.getUint32(local,true)!==0x04034b50)fail('ZIP 本地文件头无效');
  const ln=v.getUint16(local+26,true),le=v.getUint16(local+28,true),start=local+30+ln+le;
  if(start+packed>offset||v.getUint16(local+8,true)!==method||new TextDecoder().decode(bytes.subarray(local+30,local+30+ln))!==name)fail('ZIP 文件头不一致');
  entries.set(name,{raw,crc:v.getUint32(p+16,true)});p+=46+n+extra+comment;
 }
 if(p!==end)fail('ZIP 目录长度不一致');
 const files=zip.unzipSync(bytes);
 if(Object.keys(files).length!==entries.size)fail('ZIP 条目不一致');
 for(const [name,info] of entries){if(!files[name]||files[name].length!==info.raw||crc(files[name])!==info.crc)fail('工程文件损坏：'+name);}
 return files;
}
function validateVersion(m){
 if(!object(m)||m.format!=='pcbpoints')fail('不是 PCBPoints 工程');
 const current=version(m.protocol_version);if(current[0]!==2)fail('不支持协议 '+m.protocol_version+'，请升级软件');
 if(compare(m.min_reader_version,VERSION)>0)fail('该工程需要 '+m.min_reader_version+' 或更新的软件');
 if(!Array.isArray(m.required_features)||m.required_features.some(f=>!FEATURES.has(f)))fail('该工程使用当前软件不支持的功能，请升级软件');
 checkProject(m.project);
}
async function encode(legacy){
 const previous=legacy._archive||{},m=clone(previous.manifest||{}),d=clone(previous.data||{}),project=clone(legacy.project||fresh());
 project.revision++;project.updated_at=new Date().toISOString();checkProject(project);
 const board=!!legacy.boardview,oldAssets=m.assets||[];
 Object.assign(d,{source:{...(d.source||{}),type:board?'bvr3':'image',name:legacy.name},view:{...(d.view||{}),coordinate_system:'normalized-image-top-left',width:legacy.width,height:legacy.height},points:clone(legacy.points),editor:{...(d.editor||{}),next_label:legacy.next_label,roi:legacy.roi,sample_colors:legacy.sample_colors||[]}});
 if(board)d.boardview=clone(legacy.boardview);else delete d.boardview;
 const files={};for(const [name,b64] of Object.entries(previous.extras||{})){if(!/^extensions\/[a-zA-Z0-9_./-]+$/.test(name)||name.split('/').some(s=>!s||s==='.'||s==='..'))fail('扩展资源路径无效');files[name]=unbase64(b64);}
 Object.assign(m,{format:'pcbpoints',protocol_version:m.protocol_version||VERSION,min_reader_version:m.min_reader_version||VERSION,project,required_features:[...new Set([...(m.required_features||[]),'points.normalized.v1',board?'boardview.bvr3.v1':'image.asset.v1'])],data:{...(m.data||{}),path:'data.json'},assets:[]});
 if(!board){
  const match=legacy.image?.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/s);if(!match)fail('底图数据无效');
  const path='images/main.'+({jpeg:'jpg'}[match[1]]||match[1]),bytes=unbase64(match[2]);
  if(bytes.length>FILE_LIMIT)fail('底图过大');
  files[path]=bytes;d.view.image=path;m.assets=[{...(oldAssets.find(a=>a.path===path)||{}),path,mime:'image/'+match[1],bytes:bytes.length,sha256:await hash(bytes)}];
 }else delete d.view.image;
 checkData(d);validateVersion(m);
 files['data.json']=utf8(d);m.data.sha256=await hash(files['data.json']);m.data.bytes=files['data.json'].length;files['manifest.json']=utf8(m);
 const values=Object.values(files);if(values.some(b=>b.length>FILE_LIMIT)||values.reduce((n,b)=>n+b.length,0)>LIMIT||values.length>32)fail('工程超过保存大小限制');
 const archive=zip.zipSync(Object.fromEntries(Object.entries(files).map(([n,b])=>[n,[b,{level:n.startsWith('images/')?0:9}]])),{level:9});
 if(archive.length>40*1024*1024)fail('工程压缩包超过 40 MB');
 return {bytes:archive,project,archive:{manifest:m,data:d,extras:previous.extras||{}}};
}
async function decode(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
 if(bytes[0]!==0x50||bytes[1]!==0x4b){
  if(bytes.length>36*1024*1024)fail('旧工程文件过大');
  const old=json(bytes);if(old.schema_version!==1||typeof old.image!=='string')fail('不支持的旧工程格式');
  const migrated={...old,_archive:null,project:old.project||fresh()};checkProject(migrated.project);
  checkData({view:{width:old.width,height:old.height,coordinate_system:'normalized-image-top-left'},points:old.points,source:{type:old.boardview?'bvr3':'image'},boardview:old.boardview});
  return {legacy:migrated,migrated:true};
 }
 const files=readZip(bytes);if(!files['manifest.json'])fail('工程缺少 manifest.json');
 const m=json(files['manifest.json']);validateVersion(m);
 if(!object(m.data)||m.data.path!=='data.json'||!Array.isArray(m.assets)||m.assets.length>16)fail('工程文件索引无效');
 const used=new Set(['manifest.json']);
 async function read(entry){if(!object(entry)||typeof entry.path!=='string'||used.has(entry.path)||!files[entry.path]||files[entry.path].length!==entry.bytes||await hash(files[entry.path])!==entry.sha256)fail('工程资源校验失败');used.add(entry.path);return files[entry.path];}
 const d=json(await read(m.data));checkData(d);if(!m.required_features.includes('points.normalized.v1')||!m.required_features.includes(d.source.type==='image'?'image.asset.v1':'boardview.bvr3.v1')||m.assets.length!==(d.source.type==='image'?1:0))fail('工程能力声明与内容不一致');
 const assets={};for(const a of m.assets){if(!a.path.startsWith('images/')||!['image/png','image/jpeg','image/webp'].includes(a.mime))fail('图片资源类型无效');assets[a.path]={...a,bytesData:await read(a)};}
 let image=null;
 if(d.source.type==='image'){const a=assets[d.view.image];if(!a)fail('工程缺少底图');image='data:'+a.mime+';base64,'+base64(a.bytesData);}
 const extras={};for(const [name,b] of Object.entries(files))if(!used.has(name)){if(!name.startsWith('extensions/'))fail('未声明的工程文件：'+name);extras[name]=base64(b);}
 return {legacy:{schema_version:1,name:d.source.name||'未命名',image,width:d.view.width,height:d.view.height,points:d.points,boardview:d.source.type==='bvr3'?d.boardview:null,next_label:d.editor?.next_label,roi:d.editor?.roi,sample_colors:d.editor?.sample_colors||[],project:m.project,_archive:{manifest:m,data:d,extras}},migrated:false};
}
function filename(project){
 const fields=[['brand','未填品牌'],['model','未填型号'],['board','未填主板'],['location','未填位置']];
 return fields.map(([key,fallback])=>{
  const value=String(project?.[key]||'').normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_').trim().replace(/[. ]+$/g,'');
  let short='',bytes=0;for(const char of value){const length=new TextEncoder().encode(char).length;if(bytes+length>56)break;short+=char;bytes+=length;}
  return short.trim().replace(/[. ]+$/g,'')||fallback;
 }).join('-')+'.pcbpoints';
}
const api={VERSION,fresh,encode,decode,checkProject,checkBoard,filename};root.ProjectFormat=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);

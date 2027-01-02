'use strict';
// Offline OOXML export using the same ZIP implementation as .pcbpoints.
// Keep observed readings and the verdict at export time, independent of future settings.
const MeasurementExcel=(()=>{
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const escape=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').slice(0,32767)
  .replace(/_x[0-9a-f]{4}_/gi,x=>'_x005F_'+x.slice(1)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const headers=['测点','结果','异常原因 / 说明','标准阻值 (Ω)','实测阻值 (Ω)','阻值偏差 (%)','阻值差 (Ω)','标准压降 (mV)','实测压降 (mV)','压降差 (mV)','设备','测量时间','标准阻值来源','实测阻值来源','图纸阻值 (Ω)'];
 const widths=[21,15,45,19,19,19,18,21,21,19,17,25,18,18,18];
 const font=(color,bold,size=10)=>' <font><name val="Microsoft YaHei"/><sz val="'+size+'"/><color rgb="FF'+color+'"/>'+(bold?'<b/>':'')+'</font>';
 const fill=color=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+color+'"/><bgColor indexed="64"/></patternFill></fill>';
 const xf=(f=0,b=0,n=0)=>'<xf xfId="0" fontId="'+f+'" fillId="'+b+'" numFmtId="'+n+'" borderId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>';
 const formats=['yyyy-mm-dd hh:mm:ss','0.00','+0.000%;-0.000%;0.000%','0.0#','+0.00;-0.00;0.00'];
 const styles='<styleSheet xmlns="'+main+'"><numFmts count="5">'+formats.map((v,i)=>'<numFmt numFmtId="'+(164+i)+'" formatCode="'+v+'"/>').join('')+'</numFmts>'+
  '<fonts count="6">'+font('213951',false)+font('FFFFFF',true,14)+font('FFFFFF',true)+font('00664B',true)+font('B0202D',true)+font('975200',true)+'</fonts>'+
  '<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
  ['163552','236294','DDF6EB','FFE5E5','FFF0D4','EDF4FA'].map(fill).join('')+'</fills>'+
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
  '<cellXfs count="12">'+[xf(),xf(1,2),xf(2,3),xf(3,4),xf(4,5),xf(5,6),xf(0,7),...formats.map((_,i)=>xf(0,0,164+i))].join('')+
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 function cell(col,row,val,style=0){
  const start='<c r="'+String.fromCharCode(65+col)+row+'" s="'+style+'"';
  if(val==null||typeof val==='number'&&!Number.isFinite(val))return start+'/>';
  if(typeof val==='number')return start+'><v>'+val+'</v></c>';
  // Inline strings keep user-entered board labels literal, even when starting with "=".
  return start+' t="inlineStr"><is><t xml:space="preserve">'+escape(val)+'</t></is></c>';
 }
 function date(d){return (d.getTime()-d.getTimezoneOffset()*60000)/86400000+25569}
 const source=m=>Number.isFinite(m?.resistance_ohm)?({estimated:'估算',reported:'设备上报',image:'图纸识别'}[m.resistance_source]||'未注明'):null;
 const mv=v=>Number.isFinite(v)?Number((v*1000).toFixed(6)):null;
 function encode({time,board,limit,summary,rows}){
  const end=6+rows.length;
  const data=[];
  const row=(i,h,values,styles=[])=>data.push('<row r="'+i+'" ht="'+h+'" customHeight="1">'+values.map((v,j)=>cell(j,i,v,styles[j])).join('')+'</row>');
  row(2,32,['HileuPCBMarker   测量对比记录     '+time.toLocaleString('sv-SE',{hour12:false})],[1]);
  row(3,32,[board],[6]);row(4,24,[summary],[6]);row(5,24,[limit],[6]);
  row(6,30,headers,headers.map(()=>2));
  rows.forEach(({v,cells,drawing,standard:a,actual:b},i)=>{
   const r=a?.resistance_ohm,s=b.resistance_ohm;
   const dr=Number.isFinite(r)&&Number.isFinite(s)?s-r:null;
   const dv=Number.isFinite(a?.voltage_v)&&Number.isFinite(b.voltage_v)?mv(b.voltage_v-a.voltage_v):null;
   const color={ok:3,fail:4,unknown:5}[v.key];
   row(i+7,36,[cells[0],v.label,v.reason||'',r,s,dr!=null&&r!==0?dr/Math.abs(r):null,dr,
    mv(a?.voltage_v),mv(b.voltage_v),dv,b.device,b.captured_at?date(new Date(b.captured_at)):null,source(a),source(b),drawing?.status==='open'?'OPEN':drawing?.resistance_ohm??'未识别'],
    [0,color,color,8,8,9,11,10,10,11,0,7,0,0]);
  });
  const sheet='<worksheet xmlns="'+main+'"><dimension ref="A2:O'+end+'"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="6" topLeftCell="B7" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'+
   '<cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+data.join('')+'</sheetData>'+
   '<autoFilter ref="A6:O'+end+'"/><mergeCells count="4">'+[2,3,4,5].map(i=>'<mergeCell ref="A'+i+':O'+i+'"/>').join('')+'</mergeCells><pageSetup orientation="landscape"/></worksheet>';
  const files={};
  const put=(path,s)=>files[path]=fflate.strToU8(xml+s);
  const links=items=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.map(([type,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+path+'"/>').join('')+'</Relationships>';
  const content=[['workbook','sheet.main'],['styles','styles'],['worksheets/sheet1','worksheet']];
  put('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+content.map(([path,type])=>'<Override PartName="/xl/'+path+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>').join('')+'</Types>');
  put('_rels/.rels',links([['officeDocument','xl/workbook.xml']]));
  put('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="测量记录" sheetId="1" r:id="rId1"/></sheets></workbook>');
  put('xl/_rels/workbook.xml.rels',links([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']]));
  put('xl/styles.xml',styles);put('xl/worksheets/sheet1.xml',sheet);
  return fflate.zipSync(files,{level:6});
 }
 // Read the exported sheet only. Never evaluate formulas or follow workbook links.
 function decode(buffer){
  const invalid=()=>{throw Error('请选择 HileuPCBMarker 导出的完整测量记录（.xlsx）')};
  const sheet='xl/worksheets/sheet1.xml',strings='xl/sharedStrings.xml';
  let remaining=16*1024*1024;
  const files=fflate.unzipSync(new Uint8Array(buffer),{filter:entry=>{
   if(entry.name!==sheet&&entry.name!==strings)return false;
   remaining-=entry.originalSize;
   if(remaining<0)throw Error('记录内容过大');
   return true;
  }});
  function parse(path){
   if(!files[path])invalid();
   const text=fflate.strFromU8(files[path]);
   if(/<!DOCTYPE/i.test(text))invalid();
   const doc=new DOMParser().parseFromString(text,'application/xml');
   if(doc.querySelector('parsererror,f'))invalid();
   return doc;
  }
  const literal=node=>Array.from(node.querySelectorAll('t'),t=>t.textContent).join('').replace(/_x005F_(?=x[\da-f]{4}_)/gi,'_');
  const shared=files[strings]?Array.from(parse(strings).querySelectorAll('si'),literal):[];
  const rows=new Map();
  for(const row of parse(sheet).querySelectorAll('sheetData > row')){
   const i=Number(row.getAttribute('r')),values=[];
   for(const cell of row.querySelectorAll('c')){
    const col=cell.getAttribute('r')?.match(/^([A-O])\d+$/)?.[1];
    if(!col)continue;
    const raw=cell.querySelector('v')?.textContent,type=cell.getAttribute('t');
    const value=type==='inlineStr'?literal(cell):type==='s'?shared[Number(raw)]:raw;
    if(value!=null&&value!=='')values[col.charCodeAt(0)-65]=value;
   }
   if(values.length)rows.set(i,values);
  }
  const meta=i=>rows.get(i)?.[0];
  const stamp=meta(2)?.match(/^HileuPCBMarker\s+测量对比记录\s+(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)$/)?.[1];
  if(!stamp||!meta(3)||!meta(4)||!meta(5)||headers.some((h,i)=>!(i===14&&rows.get(6)?.length===14)&&rows.get(6)?.[i]!==h))invalid();
  const entries=[];
  for(const [i,row] of rows){
   if(i<7)continue;
   if(!row[0]||!['正常','异常','无可比值'].includes(row[1]))invalid();
   for(const j of [3,4,5,6,7,8,9,11]){
    if(row[j]==null)continue;
    if(!Number.isFinite(Number(row[j])))invalid();
    row[j]=Number(row[j]);
   }
   if(row[4]==null&&row[8]==null)invalid();
   entries.push(row);
  }
  if(!entries.length||Number(meta(4).match(/已测\s+(\d+)/)?.[1])!==entries.length)invalid();
  return {stamp,board:meta(3),summary:meta(4),limit:meta(5),entries};
 }
 return {encode,decode};
})();

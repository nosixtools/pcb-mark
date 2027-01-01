'use strict';
const DSLMeter=(()=>{
 const divider=v=>3024.73*v/(2.70022-v);
 const corrections=[[0,0],[.0048,5-divider(.0048)],[.0508,57.18-divider(.0508)],[.2523,0],[.4503,610.88-divider(.4503)],[1.8488,0]];
 function estimate(v){
  if(v<0||v>=2.7)return null;
  for(let i=1;i<corrections.length;i++){
   const [x,a]=corrections[i-1],[y,b]=corrections[i];
   if(v<=y)return divider(v)+a+(b-a)*(v-x)/(y-x);
  }
  return divider(v);
 }
 function parse(raw){
  if(!/^[+-]?\d+(?:\.\d+)?(?:,\+?\d+(?:\.\d+)?)?$/.test(raw))return null;
  const [v,r]=raw.split(',').map(Number),ohm=r??estimate(v);
  if(!Number.isFinite(v)||!Number.isFinite(ohm)||ohm<0)return null;
  return {v,ohm,estimated:r===undefined};
 }
 function median(values){
  const v=values.sort((a,b)=>a-b),i=Math.floor(v.length/2);
  return v.length%2?v[i]:(v[i-1]+v[i])/2;
 }
 // Use serial arrival time, never a UI timer. Only an explicit OPEN can release a lock.
 class Meter{
  constructor(seconds=2){
   if(!Number.isFinite(seconds)||seconds<.5||seconds>30)throw Error('稳定时间范围为 0.5 至 30 秒');
   this.duration=Math.round(seconds*1000);this.samples=[];this.locked=false;
  }
  feed({ms,raw}){
   if(!Number.isFinite(ms)||ms<this.last)return {};
   if(ms-this.last>350){this.samples=[];this.openAt=null;this.contact=null}
   this.last=ms;
   if(raw==='OPEN'){
    this.samples=[];this.contact=null;
    if(!this.locked)return {waiting:true};
    this.openAt??=ms;
    if(ms-this.openAt<200)return {};
    this.locked=false;this.openAt=null;return {next:true};
   }
   this.openAt=null;
   if(this.locked)return {};
   const value=parse(raw);
   if(!value){this.samples=[];this.contact=null;return {invalid:true}}
   this.contact??=ms;
   const first=this.samples[0];
   if(first&&(value.estimated!==first.estimated||Math.abs(value.ohm-first.ohm)>Math.max(2,first.ohm*.02)))this.samples=[];
   if(ms!==this.samples.at(-1)?.ms)this.samples.push({...value,ms});
   const elapsed=ms-this.samples[0].ms;
   if(elapsed<this.duration||this.samples.length<3)return {value,elapsed,warn:ms-this.contact>=5000};
   const ohm=median(this.samples.map(s=>s.ohm));
   if(this.samples.some(s=>Math.abs(s.ohm-ohm)>Math.max(2,ohm*.02))){
    this.samples=[{...value,ms}];return {value,elapsed:0,warn:true};
   }
   const record={device:'AQM DSL',status:'measured',resistance_ohm:ohm,
    resistance_source:value.estimated?'estimated':'reported',voltage_v:median(this.samples.map(s=>s.v)),
    sample_count:this.samples.length,stable_ms:elapsed,required_ms:this.duration,
    captured_at:new Date().toISOString(),capture_mode:'automatic'};
   if(value.estimated)record.conversion='hileu-dsl-divider-v1';
   this.locked=true;this.samples=[];return {record};
  }
 }
 return {Meter,parse};
})();
if(typeof module!=='undefined')module.exports=DSLMeter;

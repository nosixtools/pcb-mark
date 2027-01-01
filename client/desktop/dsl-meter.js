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
 function parse(raw,voltage=false){
  if(!/^[+-]?\d+(?:\.\d+)?(?:,\+?\d+(?:\.\d+)?)?$/.test(raw))return null;
  const [v,r]=raw.split(',').map(Number);
  if(voltage)return Number.isFinite(v)?{v}:null;
  const ohm=r??estimate(v);
  if(!Number.isFinite(v)||!Number.isFinite(ohm)||ohm<0)return null;
  return {v,ohm,estimated:r===undefined};
 }
 function median(values){
  const v=values.sort((a,b)=>a-b),i=Math.floor(v.length/2);
  return v.length%2?v[i]:(v[i-1]+v[i])/2;
 }
 // Use serial arrival time, never a UI timer. Only an explicit OPEN can release a lock.
 class Meter{
  constructor(seconds=.5,voltage=false){
   this.voltage=voltage;this.field=voltage?"v":"ohm";
   this.samples=[];this.locked=false;this.setDuration(seconds);
  }
  setDuration(seconds){
   if(!Number.isFinite(seconds)||seconds<.1||seconds>30)throw Error('稳定时间范围为 0.1 至 30 秒');
   this.duration=Math.round(seconds*1000);
  }
  reconsider(){
   if(this.locked)return {};
   if(this.openStart!=null)return this.openReading(this.last);
   const value=this.samples.at(-1);
   return value?this.evaluate(value,value.ms):{};
  }
  release(ms){
   this.locked=false;this.openAt=null;this.last=ms;
   this.ignoreOpen=true;
   return {next:true};
  }
  openReading(ms){
   const elapsed=ms-this.openStart;
   if(elapsed<this.duration)return {waiting:true,elapsed};
   const record={device:'AQM DSL',status:'open',resistance_ohm:null,resistance_source:'reported',
    sample_count:this.openCount,stable_ms:elapsed,required_ms:this.duration,
    captured_at:new Date().toISOString(),capture_mode:'automatic'};
   this.openStart=null;this.ignoreOpen=true;this.last=ms;
   return {record};
  }
  feed({ms,raw,idle,invalidStream}){
   // Some devices stop transmitting immediately after a single OPEN.
   // Do not use silence alone to unlock a recorded measurement.
   if(idle){
    if(!Number.isFinite(ms)||ms<this.last)return {};
    this.samples=[];this.contact=null;
    if(invalidStream)this.openStart=null;
    // A single explicit OPEN followed by quiet is a complete DSL event.
    if(this.openStart!=null){
     const result=this.openReading(ms);
     if(result.record)this.ignoreOpen=false;
     return result;
    }
    if(!invalidStream)this.ignoreOpen=false;
    if(!invalidStream&&this.locked&&this.openAt!=null&&ms-this.openAt>=200){
     this.release(ms);this.ignoreOpen=false;return {next:true};
    }
    if(invalidStream)this.openAt=null;
    return {idle:true};
   }
   if(!Number.isFinite(ms)||ms<this.last)return {};
   if(ms-this.last>350){this.samples=[];this.openAt=null;this.contact=null}
   this.last=ms;
   if(raw==='OPEN'){
    this.samples=[];this.contact=null;
    if(!this.locked){
     if(this.ignoreOpen)return {waiting:true};
     if(this.openStart==null){this.openStart=ms;this.openCount=0}
     this.openCount++;
     return this.openReading(ms);
    }
    this.openAt??=ms;
    if(ms-this.openAt<200)return {};
    return this.release(ms);
   }
   this.openAt=null;
   if(this.locked)return {};
   this.openStart=null;
   const value=parse(raw,this.voltage);
   if(!value){this.samples=[];this.contact=null;return {invalid:true}}
   this.ignoreOpen=false;this.contact??=ms;
   const first=this.samples[0];
   if(first&&(value.estimated!==first.estimated||this.outside(value,first[this.field],first.v)))this.samples=[];
   if(ms!==this.samples.at(-1)?.ms)this.samples.push({...value,ms});
   return this.evaluate(value,ms);
  }
  outside(sample,center,volts){
   return Math.abs(sample.v-volts)>Math.max(.002,Math.abs(volts)*.02)||
    (!this.voltage&&Math.abs(sample.ohm-center)>Math.max(2,Math.abs(center)*.02));
  }
  evaluate(value,ms){
   const elapsed=ms-this.samples[0].ms;
   if(elapsed<this.duration||this.samples.length<3)return {value,elapsed,warn:ms-this.contact>=5000};
   const volts=median(this.samples.map(s=>s.v));
   const center=this.voltage?null:median(this.samples.map(s=>s.ohm));
   if(this.samples.some(s=>this.outside(s,center,volts))){
    this.samples=[{...value,ms}];return {value,elapsed:0,warn:true};
   }
   const record={device:'AQM DSL',status:'measured',...(this.voltage?{resistance_ohm:null}:{resistance_ohm:center,
    resistance_source:value.estimated?'estimated':'reported'}),voltage_v:volts,
    sample_count:this.samples.length,stable_ms:elapsed,required_ms:this.duration,
    captured_at:new Date().toISOString(),capture_mode:'automatic'};
   if(value.estimated)record.conversion='hileu-dsl-divider-v1';
   this.locked=true;this.samples=[];return {record};
  }
 }
 return {Meter,parse};
})();
if(typeof module!=='undefined')module.exports=DSLMeter;

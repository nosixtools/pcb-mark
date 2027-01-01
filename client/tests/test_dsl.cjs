const assert=require('node:assert/strict');
const {Meter,parse}=require('../desktop/dsl-meter');
for(const [raw,r] of [['0.0048',5],['0.0508',57.18],['0.4503',610.88],['0.0000',0]]){
 assert.ok(Math.abs(parse(raw).ohm-r)<1e-6);
}
assert.equal(parse('2.7000'),null);
assert.equal(parse('0.4503,500').ohm,500);
assert.equal(parse('0.4503,500').estimated,false);
const m=new Meter();
const feed=(ms,raw='0.4503')=>m.feed({ms,raw});
for(let t=0;t<2000;t+=100)assert.ok(!feed(t).record);
assert.equal(feed(2000).record.sample_count,21);
assert.deepEqual(feed(2100),{});
assert.ok(!feed(2200,'OPEN').next);
assert.ok(!feed(2300).next);
assert.ok(!feed(2400,'OPEN').next);
assert.ok(!feed(3000,'OPEN').next);
assert.ok(feed(3200,'OPEN').next);
assert.ok(!feed(3400,'OPEN').next);
for(let t=3500;t<10000;t+=100)assert.ok(!feed(t,t%200?'0.4503':'0.2523').record);
assert.ok(!feed(12000).record);
const fast=new Meter(.5);
for(let ms=0;ms<=500;ms+=100){
 const r=fast.feed({ms,raw:'0.444,'+(ms%200?500:502)});
 if(ms<500)assert.ok(!r.record);
 else assert.equal(r.record.resistance_ohm,501);
}
console.log('PASS: AQM conversion, continuous timing, unstable readings, lift bounce, data gap, single lock, configurable median');

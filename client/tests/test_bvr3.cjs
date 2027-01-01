const assert=require('node:assert/strict'),fs=require('node:fs');
const {parse,layout}=require('../src/pcb_point_detector/web/bvr3.js');
const fixture=`BVRAW_FORMAT_3
PART_NAME U1
PART_SIDE T
PART_ORIGIN 100 -50
PART_MOUNT SMD
PIN_ID U1-A1
PIN_NUMBER A1
PIN_NAME power pin
PIN_ORIGIN 10 20
PIN_SIDE O
PIN_RADIUS 3
PIN_NET +3V3
PIN_COMMENT reference only
PIN_END
PART_END
OUTLINE_POINTS 0 0 200 0 200 100 0 100 0 0
OUTLINE_SEGMENTED 0 0 200 0 200 0 200 100
`;
const b=parse(fixture),l=layout(b);
assert.deepEqual(b.pins[0].position,[110,-30]);assert.equal(b.pins[0].comment,'reference only');
assert.equal(b.segments.length,2);assert.equal(l.points.length,2);
assert.deepEqual(l.points.map(p=>p.side),['T','B']);
assert.notEqual(l.points[0].id,l.points[1].id);
assert.equal(l.points[0].group,'U1@T');assert.equal(l.points[1].group,'U1@B');
assert.ok(l.points.every(p=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1));
assert.ok(Math.abs((l.points[1].x-l.points[0].x)*l.width-l.panelWidth)<1e-6);
assert.deepEqual(parse('\uFEFF'+fixture.replaceAll('\n','\r\n')).pins,b.pins);
for(const bad of ['OTHER',fixture.replace('10 20','NaN 20'),fixture.replace('PIN_SIDE O','PIN_SIDE X'),fixture.replace('PIN_END',''),fixture.replace('PART_END',''),fixture.replace('PIN_RADIUS 3','PIN_RADIUS -3'),fixture.replace('PIN_ORIGIN 10 20\n',''),fixture.replace('PART_ORIGIN 100 -50','PART_ORIGIN Infinity 0')])assert.throws(()=>parse(bad));
const path='examples/bvr3-pico/Pico-2-C.bvr';
if(fs.existsSync(path)){
 const sample=parse(fs.readFileSync(path,'utf8')),view=layout(sample);
 assert.equal(sample.parts.length,67);assert.equal(sample.pins.length,261);
 assert.equal(view.points.filter(p=>p.side==='T').length,247);
 assert.equal(view.points.filter(p=>p.side==='B').length,14);
 assert.equal(new Set(sample.pins.map(p=>p.net).filter(Boolean)).size,68);
 assert.equal(sample.outlines[0].length,33);
 assert.equal(new Set(view.points.map(p=>p.id)).size,261);
 assert.deepEqual(JSON.parse(JSON.stringify({board:sample,points:view.points})).points,view.points);
 console.log('PASS: public sample 67 parts / 261 pins / 68 nets / T247 B14 / 33 outline vertices');
}
console.log('PASS: relative origin, both sides, outlines, preserved metadata, invalid input');

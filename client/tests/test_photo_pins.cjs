'use strict';
const {detect}=require('../desktop/photo-pins.js');
const assert=require('node:assert/strict');
const w=640,h=500,a=new Uint8Array(w*h).fill(48);
function rect(x,y,width,height,value){
 for(let j=y;j<y+height;j++)a.fill(value,j*w+x,j*w+x+width);
}
rect(20,20,175,240,213);
rect(240,100,196,196,64);
assert.equal(detect(a,w,h).length,0);
for(let i=0;i<16;i++){
 rect(260+i*10,85,5,20,230);
 rect(260+i*10,290,5,20,217);
 rect(225,120+i*10,20,5,226);
 rect(430,120+i*10,20,5,226);
}
const groups=detect(a,w,h);
assert.deepEqual(groups.map(g=>g.pins.length),[64]);
assert.ok(groups[0].pins.every(p=>a[p.y*w+p.x]>200));
assert.deepEqual([...new Set(groups[0].pins.map(p=>p.side))].sort(),['bottom','left','right','top']);
console.log('PASS: reject bright housing and dark body, locate 64 four-sided leads on metal');

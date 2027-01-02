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

// Isolated SO-8 footprint, both orientations, and dark bare mask negative.
for(const rotated of [false,true]){
 a.fill(45);
 const pad=(x,y,b,d,v)=>rotated?rect(y,x,d,b,v):rect(x,y,b,d,v);
 for(let i=0;i<4;i++){
  pad(120,140+20*i,20,9,225);
  pad(216,143+20*i,20,9,208);
 }
 const rgb=new Uint8Array(w*h*4);
 const sop=detect(a,w,h,rgb);
 assert.deepEqual(sop.map(g=>g.pins.length),[8]);
 assert.ok(sop[0].pins.every(p=>a[p.y*w+p.x]>180));
 for(let i=0;i<w*h;i++)rgb[i*4+2]=70;
 assert.equal(detect(a,w,h,rgb).length,0);
 pad(160,139,36,64,200);
 assert.equal(detect(a,w,h).length,0);
}
console.log('PASS SO-8 orientation, coloured bare mask, bright body rejection');

for(let n=3;n<=9;n++){
 a.fill(48);
 for(let i=0;i<n;i++){rect(120,100+i*20,20,9,225);rect(216,103+i*20,20,9,208)}
 assert.deepEqual(detect(a,w,h).map(g=>g.pins.length),[n*2],n+' per side');
}

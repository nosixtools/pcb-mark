const assert=require('node:assert/strict');
const detect=require('../desktop/footprints.js');
const points=[];
function row(x,y,n,vertical){
 for(let i=0;i<n;i++){
  const a=x+(vertical?0:i*20),b=y+(vertical?i*20:0);
  points.push({x:a/1000,y:b/600,bbox_px:[0,0,vertical?30:12,vertical?12:30],source:'automatic'});
 }
}
row(120,100,7,false);row(120,260,7,false);row(100,120,7,true);row(260,120,7,true);
// Two closely spaced footprints sharing columns must not be paired across their gap.
row(700,100,4,false);row(700,210,4,false);
row(700,304,4,false);row(700,414,4,false);
for(const p of points)if(p.y<.4&&p.x>.6)p.bbox_px[3]=36;
row(675,329,4,true);row(785,329,4,true);
const groups=detect(points,1000,600);
assert.deepEqual(groups.map(g=>g.length).sort((a,b)=>a-b),[8,16,28]);
assert.equal(new Set(groups.flat()).size,52);
assert.equal(detect(points.map(p=>({...p,group:'saved'})),1000,600).length,0);
console.log('PASS: adjacent two- and four-sided patterns, unique membership, protected groups');

const pad=(x,y,w=12,h=12)=>({x:x/1000,y:y/600,bbox_px:[0,0,w,h],source:'automatic'});
const grid=Array.from({length:16},(_,i)=>pad(20*(i%4),20*Math.floor(i/4)));
grid.splice(6,1);
assert.equal(detect(grid,1000,600)[0].length,15);
assert.deepEqual(detect.ChipPackages.candidates(grid).grid,[4,4]);
points.length=0;
row(100,80,4,false);row(100,180,4,false);row(80,100,4,true);row(180,100,4,true);
points.push(pad(130,130,40,40));
const q=detect.ChipPackages.candidates(detect(points,1000,600)[0]);
assert.equal(q.n,16);assert.equal(q.ep,true);assert.ok(q.options.some(o=>o.includes('QFN-16')));
for(const n of [3,5]){
 const sot=[pad(10,10,20),pad(10,50,20),...(n===3?[pad(70,30,20)]:[pad(10,30,20),pad(70,10,20),pad(70,50,20)])];
 assert.equal(detect(sot,1000,600)[0].length,n);
 assert.equal(detect.ChipPackages.candidates(sot).family,'SOT');
 sot.at(-1).y+=.08;
 assert.equal(detect(sot,1000,600).length,0);
}
console.log('PASS missing ball grid, QFN-16 + EP, asymmetric SOT and negatives');

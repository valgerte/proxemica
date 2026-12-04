import assert from 'node:assert/strict';
import * as THREE from 'three';
import {World,PARTS} from '../src/scene.js';
import {paintReveal, SCAN_ONLY} from '../src/lidar.js';
const w=Object.create(World.prototype);w.scene=new THREE.Scene();w.base=new THREE.MeshPhysicalMaterial();w.parts=[];w.build();assert.equal(w.parts.length,9);assert.equal(new Set(w.parts.map(p=>p.solid.uuid)).size,9);
for(const [i,p] of w.parts.entries()){assert.equal(p.solid.userData.part,i);assert.equal(p.solid.name,PARTS[i]);assert.ok(p.points.geometry.attributes.position.count>0);assert.equal(p.solid.visible,false);p.solid.traverse(o=>{if(o.isMesh){for(const value of o.geometry.attributes.position.array)assert.ok(Number.isFinite(value))}})}
const ids=w.parts.map(p=>p.solid.uuid);
w.setParts([0,2]);
assert.ok(w.parts.every(part => part.target === 0), "Restored samples must stay hidden before entry");
w.enter();
w.setParts([0,2]);assert.equal(w.parts[0].target,1);assert.equal(w.parts[1].target,0);w.setStage(3);assert.equal(w.parts[2].target,0,'Ceiling must be absent in frame 03');assert.equal(w.parts[3].target,0,'Floor must be absent in frame 03');w.setStage(4);assert.equal(w.parts[2].target,.42,'Ceiling must be points in frame 04');w.setStage(6);assert.equal(w.parts[4].target,1);assert.deepEqual(w.parts.map(p=>p.solid.uuid),ids,'Transitions preserve geometry');w.setParts([0]);assert.equal(w.parts[2].target,0);assert.equal(w.parts[0].target,1);console.log('PASS: 9 independent groups, finite geometry, stages 03/04/06, stable identity and isolated removal');


w.setStage(2);
assert.deepEqual(w.parts.slice(0, 2).map(part => part.target), [SCAN_ONLY, SCAN_ONLY]);
const wall = w.parts[0];
let priorSweep = -1;
for (const [progress, dots, glass] of [[0, false, false], [0.2, true, false], [SCAN_ONLY, true, false], [0.65, true, true], [1, false, true]]) {
  wall.progress = progress;
  paintReveal(wall);
  assert.equal(wall.points.visible, dots);
  assert.equal(wall.solid.visible, glass);
  const sweep = wall.points.material.uniforms.sweep.value;
  assert.ok(sweep >= priorSweep);
  priorSweep = sweep;
}
assert.ok(priorSweep > 1, 'Beam must clear the top before the cloud is replaced');

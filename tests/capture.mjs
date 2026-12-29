import assert from "node:assert/strict";
import { createCapture } from "../src/capture.js";
let muted=false, releases=0, errors=0, blobs=0, requests=0;
let storedRecorder;
const stream=()=>({getTracks:()=>[{stop(){releases++;}}]});
class Recorder {
  constructor(input){this.state="inactive";this.mimeType="audio/webm";storedRecorder=this;}
  start(){this.state="recording";}
  stop(){this.state="inactive";this.ondataavailable?.({data:new Blob(["test"])});this.onstop?.();}
}
let resolvePermission;
const capture=createCapture({
  getStream:()=>{requests++;return new Promise(r=>resolvePermission=r);}, Recorder,
  getMuted:()=>muted,setMuted:v=>{muted=v;},onError:()=>errors++,
  onBlob:async b=>{assert.equal(b.size,4);blobs++;}
});
const flush=()=>new Promise(r=>setTimeout(r,0));
const start=capture.start();
assert.equal(capture.state,"permission");
assert.equal(muted,true);
assert.equal(await capture.start(),false);
assert.equal(requests,1);
resolvePermission(stream());
assert.equal(await start,true);
assert.equal(capture.state,"recording");
assert.equal(capture.stop(),true);
assert.equal(capture.stop(),false);
await flush();
assert.equal(capture.state,"idle");
assert.equal(muted,false);
assert.equal(blobs,1);
assert.equal(releases,1); // exactly once
const late=capture.start();
capture.cancel();
assert.equal(muted,false);
resolvePermission(stream());
assert.equal(await late,false);
assert.equal(capture.state,"idle");
assert.equal(releases,2);
const failed=capture.start();
resolvePermission(stream());
await failed;
storedRecorder.onerror({error:new Error("device lost")});
assert.equal(errors,1);
assert.equal(muted,false);
assert.equal(capture.state,"idle");
muted=true;
const previous=capture.start();
resolvePermission(stream());
await previous;
capture.cancel();
assert.equal(muted,true,"restore previous mute state");
assert.equal(capture.state,"idle");
console.log("PASS: recording single-flight, stop, denied/late lifecycle, recorder failure and mute restore");

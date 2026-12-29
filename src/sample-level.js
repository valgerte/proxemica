// Gain staging for user recordings. Estimate an active-window RMS (rather
// than amplifying a long recording's silence), cap boost and leave headroom.
import { clamp } from "./modulation.js";
export function analyzeSample(buffer) {
  const block=Math.max(1,Math.floor(buffer.sampleRate*.05));
  let peak=0; const energy=[];
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch);
    for(let i=0;i<data.length;i+=block){
      let sum=0,n=0;
      for(let j=i;j<Math.min(i+block,data.length);j++){
        const v=Number.isFinite(data[j])?data[j]:0;
        peak=Math.max(peak,Math.abs(v)); sum+=v*v;n++;
      }
      if(n)energy.push(Math.sqrt(sum/n));
    }
  }
  if(!energy.length||peak<.0005)return {gain:1,db:0,peak,rms:0};
  energy.sort((a,b)=>a-b);
  const rms=energy[Math.floor((energy.length-1)*.85)];
  const target=.19;
  // Do not turn inaudible noise into a foreground voice.
  const limit=rms<.003?0:8;
  const db=clamp(Math.min(20*Math.log10(target/Math.max(.0001,rms)),20*Math.log10(.80/peak)),-18,limit);
  return {gain:10**(db/20),db,peak,rms};
}

import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { architectureGradient, GRADIENT_GLSL } from './palette.js';

export const SCAN_ONLY = .43;
const MAX_POINTS_PER_PART = 16000;
export function createScanCloud(meshes, pixelRatio = 1, gradient = null, quality = 1) {
  const vertices = [], starts = [], variations = [];
  const point = new THREE.Vector3(), extent = new THREE.Vector3(), bounds = new THREE.Box3();
  let seed = 127363;
  const random = () => {seed = (Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const counts=meshes.map(mesh=>{
    bounds.setFromObject(mesh).getSize(extent);
    return THREE.MathUtils.clamp(Math.round((extent.x*extent.y+extent.x*extent.z+extent.y*extent.z)*24),66,2600);
  });
  const densityFactor=Math.min(1,MAX_POINTS_PER_PART/Math.max(1,counts.reduce((a,b)=>a+b,0)))*quality;
  for (const [index,mesh] of meshes.entries()) {
    const sampler=new MeshSurfaceSampler(mesh).setRandomGenerator(random).build();
    const count=Math.max(16,Math.floor(counts[index]*densityFactor));
    for(let i=0;i<count;i++){
      sampler.sample(point);
      point.applyMatrix4(mesh.matrixWorld);
      const field=0.65+0.35*Math.sin(point.x*.9+point.z*.54)*Math.cos(point.y*.84);
      if(random()>field)continue;
      vertices.push(point.x,point.y,point.z);
      const angle=random()*Math.PI*2, radius=18+random()*24;
      starts.push(point.x+Math.cos(angle)*radius,point.y+(random()-.34)*28,point.z+Math.sin(angle)*radius);
      variations.push(random(),random(),random(),random());
    }
  }
  // Shuffle correlated attributes together: lower detail keeps every surface represented.
  for(let i=vertices.length/3-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    for(const [array,stride] of [[vertices,3],[starts,3],[variations,4]])for(let k=0;k<stride;k++){
      const a=i*stride+k,b=j*stride+k;[array[a],array[b]]=[array[b],array[a]];
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('aStart',new THREE.Float32BufferAttribute(starts,3));
  geometry.setAttribute('aVariation',new THREE.Float32BufferAttribute(variations,4));
  geometry.computeBoundingBox();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{gradient:{value:gradient},progress:{value:0},pixelRatio:{value:pixelRatio},
      audio:{value:new THREE.Vector4()},highlight:{value:0},time:{value:0}},
    vertexShader:`
      attribute vec3 aStart;
      attribute vec4 aVariation;
      uniform float progress,pixelRatio,time,highlight;
      uniform vec4 audio;
      varying vec3 vTarget;
      varying vec4 vVariation;
      varying float vAlpha,vLock,vGlow;
      void main(){
        vTarget=position;vVariation=aVariation;
        float start=aVariation.x*.35;
        float travel=clamp((progress-start)/(.32+aVariation.y*.21),0.0,1.0);
        float eased=travel*travel*(3.0-2.0*travel);
        vec3 curve=vec3(sin(aVariation.z*6.283),.9,cos(aVariation.w*6.283))*sin(travel*3.14159)*(2.0+5.0*aVariation.y);
        vec3 p=mix(aStart,position,eased)+curve;
        p.y+=sin(time*.8+aVariation.x*16.0)*audio.x*.07*(1.0-eased*.7);
        p+=sin(vec3(1.0,2.1,3.8)*time*2.0+aVariation.z*20.0)*audio.z*.035;
        vLock=eased;
        float settle=smoothstep(.005,.055,travel);
        float reveal=smoothstep(.5,.96,progress+aVariation.z*.09);
        // Keep sparse imperfect scan fragments on the final geometry.
        float retained=step(.94,aVariation.w)*.48;
        vAlpha=settle*mix(1.0,retained,reveal)*(.7+.3*aVariation.y);
        vGlow=smoothstep(.95,.995,aVariation.z)*smoothstep(.58,.93,progress)*(.24+.45*audio.z);
        vec4 mv=modelViewMatrix*vec4(p,1.0);
        gl_Position=projectionMatrix*mv;
        float inFlight=1.0-smoothstep(.48,.85,progress);
        gl_PointSize=clamp((68.0/max(4.0,-mv.z))*(.8+aVariation.z*.9),1.6,4.0)*pixelRatio*(1.0+inFlight*.35+highlight*.4+audio.z*.12+vGlow*.8);
      }`,
    fragmentShader:`
      uniform sampler2D gradient;
      uniform float progress,highlight;
      uniform vec4 audio;
      varying vec3 vTarget;
      varying vec4 vVariation;
      varying float vAlpha,vLock,vGlow;
      ${GRADIENT_GLSL}
      void main(){
        vec2 q=abs(gl_PointCoord-.5);
        float circle=1.0-smoothstep(.33,.51,length(q));
        float square=1.0-smoothstep(.37,.5,max(q.x,q.y));
        float facet=step(.9,vVariation.w)*smoothstep(.20,.32,progress)*(1.0-smoothstep(.68,.85,progress));
        float halo=exp(-dot(q,q)*11.0)*vGlow*.23;
        float a=(mix(circle,square,facet)+halo)*vAlpha;
        if(a<.018)discard;
        vec3 color=texture2D(gradient,architectureUV(vTarget)).rgb;
        // Frequency affects luminance, never replaces the source hue.
        color*=1.0+audio.y*.07+highlight*.10;
        gl_FragColor=vec4(color,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;
  points.visible=false;
  return points;
}

export function paintReveal(part){
  const {progress,points,solid,meshes}=part;
  points.material.uniforms.progress.value=progress;
  points.visible=progress>0;
  solid.visible=progress>.40;
  for(const mesh of meshes){
    if(mesh.material.userData.reveal)mesh.material.userData.reveal.value=progress;
    mesh.material.visible=solid.visible;
  }
}

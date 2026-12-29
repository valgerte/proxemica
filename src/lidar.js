import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { GRADIENT_GLSL } from './palette.js';

const MAX_POINTS_PER_PART = 16000;
export function createScanCloud(meshes, pixelRatio = 1, gradient = null, quality = 1) {
  const vertices = [], starts = [], variations = [], normals = [];
  const normal = new THREE.Vector3(), normalMatrix = new THREE.Matrix3();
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
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    for(let i=0;i<count;i++){
      sampler.sample(point, normal);
      point.applyMatrix4(mesh.matrixWorld);
      const field=0.65+0.35*Math.sin(point.x*.9+point.z*.54)*Math.cos(point.y*.84);
      if(random()>field)continue;
      vertices.push(point.x,point.y,point.z);
      normal.applyMatrix3(normalMatrix).normalize(); normals.push(normal.x,normal.y,normal.z);
      const angle=random()*Math.PI*2, radius=18+random()*24;
      starts.push(point.x+Math.cos(angle)*radius,point.y+(random()-.34)*28,point.z+Math.sin(angle)*radius);
      variations.push(random(),random(),random(),random());
    }
  }
  // Shuffle correlated attributes together: lower detail keeps every surface represented.
  for(let i=vertices.length/3-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    for(const [array,stride] of [[vertices,3],[starts,3],[variations,4],[normals,3]])for(let k=0;k<stride;k++){
      const a=i*stride+k,b=j*stride+k;[array[a],array[b]]=[array[b],array[a]];
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('aStart',new THREE.Float32BufferAttribute(starts,3));
  geometry.setAttribute('aVariation',new THREE.Float32BufferAttribute(variations,4));
  geometry.setAttribute('aNormal',new THREE.Float32BufferAttribute(normals,3));
  geometry.computeBoundingBox();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{gradient:{value:gradient},progress:{value:0},pixelRatio:{value:pixelRatio},
      audio:{value:new THREE.Vector4()},highlight:{value:0},time:{value:0},activity:{value:1},pulse:{value:0}},
    vertexShader:`
      attribute vec3 aStart;
      attribute vec4 aVariation;
      attribute vec3 aNormal;
      uniform float progress,pixelRatio,time,highlight,activity,pulse;
      uniform vec4 audio;
      varying vec3 vTarget;
      varying vec4 vVariation;
      varying float vAlpha,vLock,vGlow,vShade;
      void main(){
        vTarget=position;vVariation=aVariation;
        float start=aVariation.x*.35;
        float travel=clamp((progress-start)/(.32+aVariation.y*.21),0.0,1.0);
        float eased=travel*travel*(3.0-2.0*travel);
        vec3 curve=vec3(sin(aVariation.z*6.283),.9,cos(aVariation.w*6.283))*sin(travel*3.14159)*(2.0+5.0*aVariation.y);
        vec3 p=mix(aStart,position,eased)+curve;
        // Inactive traces disperse locally but keep their architectural silhouette.
        vec3 drift=vec3(sin(aVariation.x*17.0),cos(aVariation.y*24.0),sin(aVariation.w*27.0));
        p+=drift*(1.0-activity)*(.22+.34*aVariation.y)*eased;
        float wave=sin(time*2.9+position.y*.7+position.z*.28);
        p+=aNormal*(.035*audio.x+.20*pulse)*wave*eased;
        vShade=.5+.5*dot(normalize(aNormal),normalize(vec3(-.6,.85,.55)));
        vLock=eased;
        float settle=smoothstep(.005,.055,travel);
        // The entire architecture remains a point cloud after arrival.
        float stateAlpha=mix(.22+.12*aVariation.w,.74+.26*aVariation.w,activity);
        vAlpha=settle*stateAlpha*(.78+.22*aVariation.y);
        vGlow=smoothstep(.87,.99,aVariation.z)*smoothstep(.58,.93,progress)*pulse;
        vec4 mv=modelViewMatrix*vec4(p,1.0);
        gl_Position=projectionMatrix*mv;
        float inFlight=1.0-smoothstep(.48,.85,progress);
        gl_PointSize=clamp((77.0/max(4.0,-mv.z))*(.8+aVariation.z*.9),1.65,3.7)*pixelRatio*(.75+.25*activity+inFlight*.35+highlight*.16+pulse*.26+vGlow*.5);
      }`,
    fragmentShader:`
      uniform sampler2D gradient;
      uniform float progress,highlight,activity,pulse;
      uniform vec4 audio;
      varying vec3 vTarget;
      varying vec4 vVariation;
      varying float vAlpha,vLock,vGlow,vShade;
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
        // The source pastel gradient remains recognizable, with directional
        // shading to make the cloud readable on the pale background.
        color*=.48+.34*vShade+.12*vVariation.y+.10*pulse;
        color=mix(color,vec3(.39,.24,.31),.10);
        color=mix(color,vec3(dot(color,vec3(.299,.587,.114))),.3*(1.0-activity));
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
  const {progress,points,solid}=part;
  points.material.uniforms.progress.value=progress;
  points.visible=progress>0;
  // Meshes are never drawn; only used to generate points and for hit testing.
  solid.visible=false;
}

export function updateScanActivity(part, active, pulse, dt, reducedMotion=false){
  const u=part.points.material.uniforms;
  const target=active?1:0, energy=active&&!reducedMotion?THREE.MathUtils.clamp(pulse,0,1):0;
  const blend=reducedMotion?1:1-Math.exp(-dt*5);
  const oldActivity=u.activity.value, oldPulse=u.pulse.value;
  const approach=(old,next)=>Math.abs(old-next)<.003?next:THREE.MathUtils.lerp(old,next,blend);
  u.activity.value=approach(oldActivity,target);
  u.pulse.value=approach(oldPulse,energy);
  return oldActivity!==u.activity.value||oldPulse!==u.pulse.value;
}

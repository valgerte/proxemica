import { Color, DoubleSide, TextureLoader, MirroredRepeatWrapping, Vector4 } from 'three';
import { GRADIENT_GLSL } from './palette.js';
let inclusionMap;
function getInclusionMap() {
  if(!inclusionMap){
    inclusionMap=new TextureLoader().load(new URL('./textures/quartz-inclusions.jpg',import.meta.url).href);
    inclusionMap.wrapS=inclusionMap.wrapT=MirroredRepeatWrapping;
  }
  return inclusionMap;
}
export function createQuartzMaterial(template,gradient=null){
  const material=template.clone();
  const reveal={value:0}, audio={value:new Vector4()}, highlight={value:0}, time={value:0};
  material.userData={reveal,audio,highlight,time};
  material.customProgramCacheKey=()=> 'proxemica-quartz-v2';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{architectureGradient:{value:gradient},mineralTexture:{value:getInclusionMap()},revealProgress:reveal,traceSignal:audio,traceHighlight:highlight,traceTime:time});
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vArchitecture;\nuniform vec4 traceSignal;\nuniform float traceTime;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvArchitecture=(modelMatrix*vec4(position,1.0)).xyz;\ntransformed+=normal*traceSignal.x*.045*sin(vArchitecture.y*.30+vArchitecture.z*.22+traceTime*.65);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      varying vec3 vArchitecture;
      uniform sampler2D architectureGradient,mineralTexture;
      uniform float revealProgress,traceHighlight;
      uniform vec4 traceSignal;
      ${GRADIENT_GLSL}
      `).replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 p=vArchitecture;
      float deposits=spatialNoise(p*2.1);
      float micro=spatialNoise(p*11.1);
      float fragments=spatialNoise(p*.64)*.48+deposits*.40+micro*.12;
      float growth=smoothstep(.40,.98,revealProgress);
      // Local crystalline fronts rather than an opacity tween for the whole mesh.
      if(fragments > growth*1.14 || (revealProgress>.98 && fragments>.775 && micro>.57))discard;
      vec3 sourceColor=texture2D(architectureGradient,architectureUV(p)).rgb;
      vec2 section=vec2(dot(p,vec3(.34,.08,.23)),dot(p,vec3(-.12,.39,.19)));
      float grain=texture2D(mineralTexture,section*.9).r;
      float internal=mix(deposits,grain,.48);
      float glint=smoothstep(.91,.995,micro)*smoothstep(.43,.76,internal);
      diffuseColor.rgb=sourceColor*(.79+.18*internal);
      `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+(internal-.48)*.24,.09,.43);
      `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Surface strata subtly bend the refracted and reflected light.
      normal=normalize(normal+vec3(dFdx(fragments)*.62,dFdy(fragments)*.62,0.0));
      `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=sourceColor*(.12+.10*internal+.16*glint+traceSignal.z*.09*glint+traceSignal.y*.055*(1.0+(1.0-growth)*.5)+traceSignal.w*.03+traceHighlight*.105);
      `);
  };
  return material;
}
// Neutral environment and the same color texture as the scanning particles.
export const quartzSurface={
  color:new Color('#ffffff'),roughness:.21,transmission:.47,thickness:1.85,
  attenuationColor:new Color('#fffaf7'),attenuationDistance:9,
  ior:1.45,clearcoat:.78,clearcoatRoughness:.13,iridescence:.025,
  metalness:0,specularIntensity:.55,envMapIntensity:.72,
  side:DoubleSide,transparent:false,opacity:1,
};

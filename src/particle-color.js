// Shared by the opening, floating dust and architectural points only.
export const PARTICLE_COLOR = `
vec3 pigment(vec3 p) {
  float t = .5 + .24*sin(.38*p.x + .21*p.z + sin(.41*p.y))
               + .26*cos(.53*p.y - .17*p.z + .7*sin(.23*p.x));
  vec3 c = mix(vec3(.015,.42,1.),vec3(.01,.85,.58),smoothstep(.08,.26,t));
  c = mix(c,vec3(1.,.72,.035),smoothstep(.27,.40,t));
  c = mix(c,vec3(1.,.13,.055),smoothstep(.43,.58,t));
  c = mix(c,vec3(1.,.05,.48),smoothstep(.59,.72,t));
  return mix(c,vec3(.34,.14,1.),smoothstep(.74,.93,t));
}
`;

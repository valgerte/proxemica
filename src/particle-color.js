// Shared by the opening, floating dust and architectural points only.
export const PARTICLE_COLOR = `

// Fixed ink per vertex, independent of world position and camera motion.
vec3 pigment() {
  uint h = uint(gl_VertexID) * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  h = (h >> 22u) ^ h;
  uint ink = h % 8u;
  vec3 c = vec3(.015,.42,1.);
  if(ink==1u) c=vec3(1.,.05,.48);
  if(ink==2u) c=vec3(.01,.85,.58);
  if(ink==3u) c=vec3(1.,.13,.055);
  if(ink==4u) c=vec3(.34,.14,1.);
  if(ink==5u) c=vec3(1.,.72,.035);
  if(ink==6u) c=vec3(.01,.57,.17);
  if(ink==7u) c=vec3(.72,.97,.008);
  float phase=float((h>>8u)&255u)*.02454;
  float light=.95+.09*sin(time*.8+phase);
  return c*light;
}
`;
export const MARK = `
float mark(vec2 uv,float id){
  vec2 q=abs(uv-.5);
  float d=length(q);
  if(id>.92)d=max(min(q.x,q.y)*2.65,max(q.x,q.y));
  else if(id>.84)d=(q.x+q.y)*.95;
  else if(id>.76)d=max(d,.67-d);
  return 1.-smoothstep(.36,.5,d);
}
`;

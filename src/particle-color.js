// Shared by the opening, floating dust and architectural points only.
export const PARTICLE_COLOR = `

float seed3(vec3 p){
  p=fract(p*.1031); p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float field(vec3 p){
  vec3 i=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  vec3 a=vec3(1.,0.,0.),b=a.yxz;
  return mix(mix(mix(seed3(i),seed3(i+a),u.x),mix(seed3(i+b),seed3(i+a+b),u.x),u.y),
             mix(mix(seed3(i+a.zyx),seed3(i+a.zyx+a),u.x),mix(seed3(i+a.zyx+b),seed3(i+1.),u.x),u.y),u.z);
}
vec3 pigment(vec3 p) {
  vec3 q=p*.102+vec3(.026*time,.09*sin(.12*time),.018*time);
  float patches=field(q+field(q*1.85+1.6)*.68);
  float light=field(q*1.77+4.3);
  vec3 cool=mix(vec3(.032,.19,.28),vec3(.16,.60,.46),light);
  vec3 warm=mix(vec3(.78,.16,.09),vec3(1.,.62,.21),light);
  vec3 base=mix(cool,warm,smoothstep(.35,.68,patches));
  return mix(base,vec3(1.,.88,.65),.45*smoothstep(.5,.85,light));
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

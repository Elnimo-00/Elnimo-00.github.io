const $=s=>document.querySelector(s), hero=$('#hero');
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const pointer={x:0,y:0,moved:false,seen:false,inside:false};
const night=()=>document.body.dataset.sky==='night';
let visible=true;
const TINT=[.22,.47,.95]; // smoke color
/* ---- soft smoke: a small fluid simulation with a single tint ---- */
let smoke=(()=>{
  const c=$('#smoke'),gl=c.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,failIfMajorPerformanceCaveat:true});
  if(!gl||!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float')))return null;
  // some browsers fall back to software drawing without admitting it
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  if(info&&/swiftshader|llvmpipe|softpipe|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))return null;
  const vs=`#version 300 es
  out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;
  const head=`#version 300 es
  precision highp float;in vec2 uv;out vec4 o;uniform sampler2D a,b;uniform vec2 px,p0,p1,vel;uniform vec3 tint;uniform float asp,dt,k,rad;
  #define S(t,x,y) texture(t,uv+vec2(x,y)*px)
  `;
  const prog=body=>{const p=gl.createProgram();
    for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,head+'void main(){'+body+'}']]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}
    gl.linkProgram(p);const u={};for(const n of['a','b','px','p0','p1','vel','asp','dt','k','rad','tint'])u[n]=gl.getUniformLocation(p,n);return{p,u}};
  const seg=`vec2 q=uv*vec2(asp,1.),s=p1-p0;float h=clamp(dot(q-p0,s)/max(dot(s,s),1e-8),0.,1.);float g=exp(-dot(q-p0-s*h,q-p0-s*h)/rad);`;
  const P={
    advect:prog(`o=texture(a,uv-dt*texture(b,uv).xy/vec2(asp,1.))*exp(-k*dt);`),
    push:prog(seg+`o=vec4(mix(texture(a,uv).xy,vel,g),0,1);`),
    dye:prog(seg+`o=vec4(max(texture(a,uv).x,g*k),0,0,1);`),
    curl:prog(`o=vec4(S(a,1,0).y-S(a,-1,0).y-S(a,0,1).x+S(a,0,-1).x,0,0,1)*.5;`),
    swirl:prog(`vec2 f=vec2(abs(S(b,0,1).x)-abs(S(b,0,-1).x),abs(S(b,-1,0).x)-abs(S(b,1,0).x));f/=length(f)+1e-4;o=vec4(texture(a,uv).xy+f*texture(b,uv).x*k*dt,0,1);`),
    div:prog(`o=vec4(.5*(S(a,1,0).x-S(a,-1,0).x+S(a,0,1).y-S(a,0,-1).y),0,0,1);`),
    press:prog(`o=vec4((S(a,1,0).x+S(a,-1,0).x+S(a,0,1).x+S(a,0,-1).x-texture(b,uv).x)*.25,0,0,1);`),
    grad:prog(`o=vec4(texture(a,uv).xy-.5*vec2(S(b,1,0).x-S(b,-1,0).x,S(b,0,1).x-S(b,0,-1).x),0,1);`),
    show:prog(`float d=texture(a,uv).x,m=k*(1.-exp(-1.8*d));o=vec4(tint*m,m);`)};
  gl.bindVertexArray(gl.createVertexArray());
  const tex=(w,h)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);
    for(const[k,v]of[['MIN_FILTER','LINEAR'],['MAG_FILTER','LINEAR'],['WRAP_S','CLAMP_TO_EDGE'],['WRAP_T','CLAMP_TO_EDGE']])gl.texParameteri(gl.TEXTURE_2D,gl['TEXTURE_'+k],gl[v]);
    const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return{t,f,w,h}};
  const pair=(w,h)=>({r:tex(w,h),w:tex(w,h),swap(){[this.r,this.w]=[this.w,this.r]}});
  let asp=1,V,D,Q,C,X,old=[],prev=null,intro=0;
  function run(p,out,a,b,set={}){
    gl.useProgram(p.p);gl.bindFramebuffer(gl.FRAMEBUFFER,out?out.f:null);gl.viewport(0,0,out?out.w:c.width,out?out.h:c.height);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,a.t);gl.uniform1i(p.u.a,0);
    if(b){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,b.t);gl.uniform1i(p.u.b,1)}
    gl.uniform2f(p.u.px,1/V.r.w,1/V.r.h);gl.uniform1f(p.u.asp,asp);
    for(const n in set)Array.isArray(set[n])?gl["uniform"+set[n].length+"f"](p.u[n],...set[n]):gl.uniform1f(p.u[n],set[n]);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  const free=o=>{for(const t of o){gl.deleteTexture(t.t);gl.deleteFramebuffer(t.f)}};
  function size(){
    const w=hero.clientWidth,h=hero.clientHeight;if(c.width===w&&c.height===h&&V)return;
    free(old);c.width=w;c.height=h;asp=w/h;const s=112,d=Math.min(400,h);
    V=pair(Math.round(s*asp),s);Q=pair(Math.round(s*asp),s);C=tex(Math.round(s*asp),s);X=tex(Math.round(s*asp),s);D=pair(Math.round(d*asp),d);
    old=[V.r,V.w,Q.r,Q.w,C,X,D.r,D.w];prev=null;
  }
  function splat(a,b,dt){
    let vx=(b[0]-a[0])/dt*.45,vy=(b[1]-a[1])/dt*.45;const s=Math.hypot(vx,vy),m=s>1.1?1.1/s:1;vx*=m;vy*=m;
    run(P.push,V.w,V.r,null,{p0:a,p1:b,vel:[vx,vy],rad:.0022});V.swap();
    run(P.dye,D.w,D.r,null,{p0:a,p1:b,k:Math.min(1,.25+s*1.2),rad:.0016});D.swap();
  }
  function frame(dt){
    dt=Math.max(.002,Math.min(dt,1/30));
    // one short swirl on arrival, so the hero isn't blank before you move
    if(intro<1.3&&!pointer.seen){const at=t=>[asp*(.98-.36*t/1.3),.5+.2*Math.sin(t*4.2)];splat(at(intro),at(intro+dt),dt);intro+=dt}
    if(pointer.moved){const b=hero.getBoundingClientRect(),n=[(pointer.x-b.left)/b.height,1-(pointer.y-b.top)/b.height];if(prev)splat(prev,n,dt);prev=n;pointer.moved=false}
    run(P.curl,C,V.r);run(P.swirl,V.w,V.r,C,{k:9,dt});V.swap();
    run(P.div,X,V.r);for(let i=0;i<16;i++){run(P.press,Q.w,Q.r,X);Q.swap()}
    run(P.grad,V.w,V.r,Q.r);V.swap();
    run(P.advect,V.w,V.r,V.r,{dt,k:1.6});V.swap();
    run(P.advect,D.w,D.r,V.r,{dt,k:2.1});D.swap();
    gl.clearColor(0,0,0,0);run(P.show,null,D.r,null,night()?{k:.6,tint:TINT}:{k:.36,tint:[.76,.38,.22]});
  }
  return{size,frame,stop(){c.style.opacity=0;setTimeout(()=>{c.remove();gl.getExtension('WEBGL_lose_context')?.loseContext()},700)},leave(){prev=null}};
})();

/* ---- stars: drift very slightly against the cursor ---- */
const stars=(()=>{
  const c=$('#stars'),g=c.getContext('2d');let W,H,px=0,py=0,s=7;
  const rnd=()=>(s=s*16807%2147483647)/2147483647;
  const all=Array.from({length:170},()=>({x:rnd(),y:rnd(),z:.25+rnd()*.75,p:rnd()*6.3,hot:rnd()>.88}));
  return{size(){const p=Math.min(devicePixelRatio||1,2);W=hero.clientWidth;H=hero.clientHeight;c.width=W*p;c.height=H*p;g.setTransform(p,0,0,p,0,0);this.draw(0,0)},
  draw(dt,t){const k=1-Math.exp(-3*dt),tx=pointer.inside?pointer.x/W-.5:0,ty=pointer.inside?pointer.y/H-.5:0;px+=(tx-px)*k;py+=(ty-py)*k;
    g.clearRect(0,0,W,H);const n=night();
    for(const a of all){g.globalAlpha=(n?.85:.42)*a.z*(.75+.25*Math.sin(t*.8+a.p));g.fillStyle=a.hot?(n?'#ee8d62':'#b4552d'):(n?'#f6f1e8':'#6b5f52');
      g.beginPath();g.arc(a.x*W-px*26*a.z,a.y*H-py*26*a.z,(n?1.45:1.3)*a.z,0,6.3);g.fill()}}};
})();
/* ---- name: letters arrive one by one ---- */
{let n=0;for(const l of document.querySelectorAll('h1 .line')){const t=l.textContent;l.textContent='';for(const ch of t){if(ch===' '){l.append(' ');continue}const i=document.createElement('i');i.textContent=ch;i.style.setProperty('--n',n++);l.append(i)}}}
/* ---- time the first second of smoke; under about 35 frames a second, drop it and keep the stars ---- */
let trial=[],spent=0;
function judge(ms){spent+=ms;if(spent<300)return;trial.push(ms);if(spent<1300)return;
  const mid=trial.sort((a,b)=>a-b)[trial.length>>1];trial=null;if(mid>28){smoke.stop();smoke=null}}
/* ---- the word keeps flowing; hovering holds it, and it rests off screen ---- */
if(!still){const w=[...$('#flow').children],box=$('.claim');let n=0,hold=false;box.onpointerenter=()=>hold=true;box.onpointerleave=()=>hold=false;
  setInterval(()=>{if(hold||!visible||document.hidden)return;const a=w[n],b=w[n=(n+1)%w.length];w.forEach(e=>{if(e!==a)e.className=''});b.offsetWidth;a.className='out';b.className='on'},2000)}
/* ---- headings settle from heavy to light as they arrive ---- */
if(!still){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.remove('pre');io.unobserve(e.target)}}),{rootMargin:'0px 0px -14% 0px'});
  document.querySelectorAll('h2').forEach(h=>{h.classList.add('pre');io.observe(h)})}
let raf=0,then=0,clock=0;
function loop(now){if(smoke&&trial)judge(now-then);const dt=Math.min((now-then)/1000,.05);then=now;clock+=dt;stars.draw(dt,clock);if(smoke)smoke.frame(dt);raf=requestAnimationFrame(loop)}
function wake(){cancelAnimationFrame(raf);if(visible&&!still){then=performance.now();raf=requestAnimationFrame(loop)}}
function resize(){if(smoke)smoke.size();stars.size()}
function set(m){document.body.dataset.sky=m;stars.draw(0,clock)}
hero.addEventListener('pointermove',e=>{pointer.x=e.clientX;pointer.y=e.clientY;pointer.moved=pointer.seen=pointer.inside=true});
hero.addEventListener('pointerleave',()=>{pointer.moved=pointer.inside=false;if(smoke)smoke.leave()});
addEventListener('resize',resize);
new IntersectionObserver(([e])=>{visible=e.isIntersecting;wake()}).observe(hero);
const onScroll=()=>{$('nav').classList.toggle('scrolled',scrollY>8);document.body.classList.toggle('past',scrollY>hero.offsetHeight-64)};
addEventListener('scroll',onScroll,{passive:true});
set('night');
resize();onScroll();

if(!still){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.remove('pre');io.unobserve(e.target)}}),{threshold:.3});
  document.querySelectorAll('.viz').forEach(v=>{v.classList.add('pre');io.observe(v)})}

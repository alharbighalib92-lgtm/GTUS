/* GTUS real-time scene. Exposes window.GTUS_SCENE = { create(canvas, opts) }.
   Layout in world units: Yanbu coast around x=-170, European hub at x=120, sea level y=0. */
(() => {
const T = window.THREE;
const { Vector3: V3, Color, MathUtils: M } = T;
const HUB = new V3(120, 0, 0), LETTERS = new V3(120, 0, 84), SUN = new V3(-0.60, 0.40, 0.72).normalize(), DUSK = new V3(-0.20, 0.075, -1).normalize();
const FLOOR = -34;
const C = { white: 0xf3f6f5, steel: 0x9fb0b5, dark: 0x24363d, navy: 0x0b3553, red: 0xc93a28, sand: 0xe3c99a, deck: 0xb9c3c3, green: 0x006c35, rail: 0xdfe7e6 };

/* ---------- helpers ---------- */
const sm = (a, b, x) => { const t = M.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * rnd();
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return M.lerp(M.lerp(hash(i, j), hash(i + 1, j), u), M.lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
const fbm = (x, y) => noise(x, y) * .5 + noise(x * 2.1, y * 2.1) * .27 + noise(x * 4.3, y * 4.3) * .14 + noise(x * 8.7, y * 8.7) * .09;
const shoreE = (x, z) => x + 12 * Math.sin(z * .021) + 6 * Math.sin(z * .053 + 1);
const smoothFloor = (x, z) => M.lerp(FLOOR + 3 * Math.sin(x * .018) * Math.cos(z * .02), 2.6, sm(-84, -162, shoreE(x, z)));
const ground = (x, z) => { const e = shoreE(x, z), land = sm(-150, -175, e);
  return smoothFloor(x, z) + (fbm(x * .05, z * .05) - .5) * M.lerp(7, 2.2, land) + sm(-215, -300, e) * 10 * fbm(x * .02, z * .02)
    + sm(-300, -470, e) * (20 + 105 * Math.pow(fbm(x * .011 + 4, z * .011), 1.6)); };

/* Collects coloured geometry and merges it into one mesh per material. */
class Kit {
  constructor() { this.b = {}; }
  add(mat, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    const c = new Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new T.BufferAttribute(a, 3));
    g.applyMatrix4(new T.Matrix4().compose(new V3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new V3(1, 1, 1)));
    (this.b[mat] ||= []).push(g); return this;
  }
  /* cylinder between two points */
  rod(mat, a, b, r, color, seg = 8) {
    const d = new V3().subVectors(b, a), g = new T.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize()));
    return this.add(mat, g, color, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  /* outward normals for lumpy, non-indexed blobs */
  smooth(g) { const p = g.attributes.position, m = new Map(), key = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const k = key(i), v = m.get(k) || [0, 0, 0]; v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); m.set(k, v); } for (let i = 0; i < p.count; i++) { const v = m.get(key(i)), l = Math.hypot(...v) || 1; n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); } }
  build(mats) { const g = new T.Group(); for (const k in this.b) { const m = new T.Mesh(T.mergeGeometries(this.b[k]), mats[k]); m.castShadow = m.receiveShadow = k !== 'glow'; g.add(m); } return g; }
}
const box = (x, y, z) => new T.BoxGeometry(x, y, z), cyl = (a, b, h, s = 24, open = false) => new T.CylinderGeometry(a, b, h, s, 1, open);
const ring = (r, t, s = 72) => new T.TorusGeometry(r, t, 6, s).rotateX(Math.PI / 2);

/* ---------- shared GLSL ---------- */
const NOISE = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}`;
const WAVES = /* glsl */`
uniform float uT; uniform vec4 uRip; uniform float uSwell;
vec3 wave(vec2 p){ // height, d/dx, d/dz
  vec3 o=vec3(0.);float k=.085,a=.42,w=.62;
  for(int i=0;i<6;i++){float th=float(i)*1.93+.6;vec2 d=vec2(cos(th),sin(th));float ph=dot(p,d)*k+uT*w;
    float s=sin(ph);float e=exp(s-1.);o.x+=a*(e*1.6-.7);o.yz+=a*1.6*e*cos(ph)*k*d;k*=1.72;a*=.55;w*=1.31;}
  o*=uSwell;
  if(uRip.w>0.){vec2 q=p-uRip.xy;float r=length(q),x=r-uRip.z*13.,g=uRip.w*exp(-abs(x)*.11)*exp(-uRip.z*.75);
    o.x+=g*sin(x*.55);o.yz+=g*cos(x*.55)*.55*q/max(r,.1);}
  return o;}`;
const CAUSTIC = /* glsl */`
float caustic(vec2 uv,float t){vec2 p=mod(uv*6.2832,6.2832)-250.,i=p;float c=1.;
  for(int n=0;n<4;n++){float q=t*(1.-3.5/float(n+1));i=p+vec2(cos(q-i.x)+sin(q+i.y),sin(q-i.y)+cos(q+i.x));c+=1./length(vec2(p.x/(sin(i.x+q)/.005),p.y/(cos(i.y+q)/.005)));}
  c/=4.;c=1.17-pow(c,1.4);return pow(abs(c),8.);}`;
const SKY = /* glsl */`
vec3 skyCol(vec3 d,vec3 L){float y=max(d.y,0.);float s=clamp(dot(normalize(d.xz+1e-5),normalize(L.xz))*.5+.5,0.,1.);float w=pow(s,2.2);
  vec3 lo=mix(vec3(.20,.17,.34),vec3(.74,.19,.055),w),mi=mix(vec3(.060,.090,.27),vec3(.27,.075,.14),w),hi=vec3(.008,.030,.115);
  vec3 c=mix(lo,mi,smoothstep(0.,.17,y));c=mix(c,hi,smoothstep(.10,.62,y));float g=max(dot(d,L),0.);return c+vec3(1.,.50,.18)*(pow(g,14.)*.20+pow(g,90.)*.45);}`;
const OUT = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;

/* ---------- main ---------- */
function create(canvas, opts = {}) {
  const small = Math.min(innerWidth, innerHeight) < 560;
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.08;
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.5);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(38, 1, .5, 2600);
  const time = { value: 0 }, rip = { value: new T.Vector4(0, 0, 0, 0) }, swell = { value: 1 };
  const under = { value: 0 };
  const FOG_AIR = new Color(.34, .19, .24), FOG_SEA = new Color(.004, .125, .165);
  scene.fog = new T.FogExp2(FOG_AIR.clone(), .0011);
  scene.background = FOG_AIR.clone();

  /* sky */
  const sky = new T.Mesh(new T.SphereGeometry(2000, 40, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { uT: time, L: { value: DUSK }, uB: under, sea: { value: FOG_SEA } },
    vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 d;uniform vec3 L,sea;uniform float uT,uB;${NOISE}${SKY}
      void main(){vec3 n=normalize(d);vec3 c=skyCol(n,L);float s=max(dot(n,L),0.);c+=vec3(1.,.50,.16)*smoothstep(.99935,.99965,s)*1.1;
      if(n.y>.01){vec2 p=n.xz/(n.y+.16)*1.5+vec2(uT*.004,0.);float f=fbm(p*1.3+fbm(p*2.)*.7);float k=smoothstep(.46,.84,f)*smoothstep(.02,.15,n.y);
        float lit=clamp(.6+(f-fbm(p*1.3+L.xz*.35+.2))*1.5,0.,1.2);float cw=pow(clamp(dot(normalize(n.xz),normalize(L.xz))*.5+.5,0.,1.),2.);c=mix(c,mix(vec3(.05,.05,.13),mix(vec3(.42,.24,.38),vec3(1.05,.30,.13),cw),lit),k*.82);}
      if(uB>.5)c=sea;gl_FragColor=vec4(c,1.);${OUT}}` }));
  scene.add(sky);
  const envScene = new T.Scene(); envScene.add(sky.clone());
  const sea0 = new T.Mesh(new T.CircleGeometry(1900, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x0c6d78 })); sea0.position.y = -30; envScene.add(sea0);
  const pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(envScene, 0, 1, 2500).texture; scene.environmentIntensity = .62; pm.dispose();

  const sun = new T.DirectionalLight(0xffc48f, 3.1); sun.position.copy(HUB).addScaledVector(SUN, 220); sun.target.position.copy(HUB); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -115, right: 115, top: 115, bottom: -115, near: 20, far: 480 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .25;

  scene.add(new T.HemisphereLight(0x7fa6e8, 0x24505e, 1.15));

  /* Every solid material gets depth tint and caustics below sea level. */
  const aqua = (m, extra = {}) => { m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uT: time, fogL: { value: scene.fog.color } }, extra.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uT;varying vec3 vW;varying float vUp;${extra.v0 || ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${extra.vb || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvec4 wq=vec4(transformed,1.);vec3 nq=objectNormal;\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;nq=mat3(instanceMatrix)*nq;\n#endif\nvW=(modelMatrix*wq).xyz;vUp=normalize(mat3(modelMatrix)*nq).y;${extra.v1 || ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;varying float vUp;uniform float uT;uniform vec3 fogL;${NOISE}${CAUSTIC}${extra.f0 || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${extra.fc || ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        if(vW.y<0.){float dp=clamp(-vW.y/30.,0.,1.);gl_FragColor.rgb*=mix(vec3(.92,1.,1.),vec3(.50,.86,.90),dp);
          gl_FragColor.rgb+=vec3(.42,.95,.86)*caustic(vW.xz*.045+vW.y*.02,uT*.55)*(.25+.75*max(vUp,0.))*mix(.60,.26,dp);}
        ${extra.f1 || ''}
gl_FragColor.rgb=mix(gl_FragColor.rgb,fogL,1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth));`).replace('#include <fog_fragment>', ''); };
    m.customProgramCacheKey = () => extra.key || 'aqua'; return m; };
  const mats = {
    paint: aqua(new T.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .08 })),
    metal: aqua(new T.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .85 })),
    glass: aqua(new T.MeshStandardMaterial({ vertexColors: true, roughness: .08, metalness: .9, envMapIntensity: 1.5, emissive: 0xffa24a, emissiveIntensity: .55 })),
    glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  };

  /* ---- terrain: Yanbu coast and sea floor ---- */
  { const nx = small ? 190 : 270, nz = small ? 130 : 190, g = new T.PlaneGeometry(1, 1, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new Color();
    const sand = new Color(0xe6cd9f), rock = new Color(0xa6845c), hill = new Color(0x8d7a72), wet = new Color(0xb99e74), floor = new Color(0xd8d2ae), reef = new Color(0x7d8f7a);
    for (let i = 0; i < p.count; i++) { const u = p.getX(i), w = p.getZ(i), x = -90 + u * 860 + (Math.abs(u) > .44 ? Math.sign(u) * 500 * (Math.abs(u) - .44) : 0), z = w * 640, y = ground(x, z);
      p.setXYZ(i, x, y, z); const n = fbm(x * .06, z * .06), n2 = noise(x * .3, z * .3);
      if (y > .8) c.copy(sand).lerp(rock, sm(.45, .75, n) * .7).lerp(hill, sm(14, 50, y)); else c.copy(wet).lerp(floor, sm(0, -6, y)).lerp(reef, sm(.48, .7, n) * .8);
      c.multiplyScalar(.86 + n2 * .22); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new T.Mesh(g, aqua(new T.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), { key: 'terrain', fc: `diffuseColor.rgb*=.80+.42*fbm(vW.xz*.9);` })); m.receiveShadow = true; scene.add(m); }

  /* ---- pipeline ---- */
  const pts = [new V3(-206, 5, 6), new V3(-186, 5, 8)];
  for (let x = -166; x <= 30; x += 14) { const z = 10 + 13 * Math.sin(x * .021); pts.push(new V3(x, Math.max(smoothFloor(x, z), FLOOR - 2) + 4.2, z)); }
  pts.push(new V3(48, -27, 14), new V3(62, -19, 12), new V3(71, -8, 10), new V3(76, 1, 9), new V3(80, 6.4, 8), new V3(88, 7.4, 7));
  const path = new T.CatmullRomCurve3(pts, false, 'centripetal'), plen = path.getLength();
  const flow = { value: 0 }, mode = { value: 0 }, stop = { value: 0 }, leakU = { value: .795 };
  const pipeMat = aqua(new T.MeshStandardMaterial({ color: 0xa9bcc2, roughness: .3, metalness: .75 }), { key: 'pipe', uniforms: { uFlow: flow, uMode: mode, uStop: stop, uLeak: leakU },
    v0: 'varying vec2 vP;', v1: 'vP=uv;', f0: 'varying vec2 vP;uniform float uFlow,uMode,uStop,uLeak;',
    fc: `diffuseColor.rgb*=.86+.14*smoothstep(.0,.06,abs(fract(vP.x*48.)-.5));`,
    f1: `{float L=${plen.toFixed(1)};float s=vP.x*L-uFlow;float cell=floor(s/17.);float w=uMode==1.?mix(.16,.42,h21(vec2(cell,3.))):.22;float q=fract(s/17.);
      float pulse=smoothstep(0.,.03,q)*smoothstep(w,w-.12,q);float side=smoothstep(.10,.0,abs(vP.y-.25))+smoothstep(.10,0.,abs(vP.y-.75));
      vec3 pc=mix(vec3(.0,.62,.58),vec3(1.6,.22,.12),uStop);gl_FragColor.rgb+=pc*pulse*(.05+1.5*side)*mix(1.,.35,uStop);
      if(uMode==3.){float t=.5+.5*sin(vP.x*46.-uT*.8);vec3 h=mix(vec3(.05,.55,.95),mix(vec3(.2,1.1,.7),vec3(1.6,.35,.10),smoothstep(.5,1.,t)),smoothstep(0.,.5,t));gl_FragColor.rgb=mix(gl_FragColor.rgb,h*(.35+.65*max(vUp,.15)),.72);}
      if(uMode==2.){float d=abs(vP.x-uLeak)*L;float r=smoothstep(1.,0.,abs(d-mod(uT*7.,16.))*.8);gl_FragColor.rgb+=vec3(1.9,.30,.14)*(r*.9+smoothstep(2.6,0.,d)*1.2);}}` });
  const pipe = new T.Mesh(new T.TubeGeometry(path, 520, 1.55, 22), pipeMat); pipe.castShadow = true; scene.add(pipe);
  { const k = new Kit(), t = new V3(), q = new T.Quaternion(), up = new V3(0, 1, 0);
    const n = Math.floor(plen / 9.5);
    for (let i = 1; i < n; i++) { const u = i / n, p = path.getPointAt(u); path.getTangentAt(u, t); q.setFromUnitVectors(up, t); const e = new T.Euler().setFromQuaternion(q);
      k.add('metal', cyl(1.86, 1.86, .7, 22), i % 3 ? 0x8ea3aa : 0x5d747c, p.x, p.y, p.z, e.x, e.y, e.z);
      const gy = ground(p.x, p.z);
      if (p.x < 40 && p.x > -160) { const s = new V3(-t.z, 0, t.x).normalize();
        for (const d of [-2.3, 2.3]) k.rod('paint', new V3(p.x + s.x * d, gy - 1.5, p.z + s.z * d), new V3(p.x + s.x * d, p.y + .5, p.z + s.z * d), .3, 0x54696f, 6);
        k.rod('paint', new V3(p.x - s.x * 2.6, p.y - 1.9, p.z - s.z * 2.6), new V3(p.x + s.x * 2.6, p.y - 1.9, p.z + s.z * 2.6), .34, 0x54696f, 6); }
      if (i % 9 === 0 || Math.abs(u - .755) < .5 / n) for (const o of [-1.1, 1.1]) k.add('paint', cyl(2.5, 2.5, .45, 22), C.red, p.x + t.x * o, p.y + t.y * o, p.z + t.z * o, e.x, e.y, e.z); }
    scene.add(k.build(mats)); }
  /* valve wheel used by the emergency stop control */
  const valve = new T.Group(), VU = .755; { const p = path.getPointAt(VU), t = path.getTangentAt(VU); valve.position.copy(p); valve.rotation.y = -Math.atan2(t.z, t.x);
    const k = new Kit(); k.add('paint', cyl(2.1, 2.1, 2.2, 22), C.red, 0, 0, 0, 0, 0, Math.PI / 2).add('metal', cyl(.42, .42, 3.6, 12), C.steel, 0, 2.6, 0).add('paint', cyl(1, 1.3, 1.1, 16), 0x3a5058, 0, 2.1, 0); valve.add(k.build(mats)); }
  const wheel = new Kit().add('paint', new T.TorusGeometry(1.7, .2, 10, 36).rotateX(Math.PI / 2), C.red).add('paint', box(3.3, .2, .24), C.red).add('paint', box(.24, .2, 3.3), C.red).build(mats); wheel.position.y = 4.4; valve.add(wheel); scene.add(valve);

  /* ---- hub ---- */
  const hub = new T.Group(); hub.position.copy(HUB); scene.add(hub);
  { const k = new Kit(), TAU = Math.PI * 2;
    k.add('paint', cyl(41, 41, 1.6, 96), C.deck, 0, 7.8, 0).add('paint', cyl(41.4, 41.4, .5, 96), C.white, 0, 8.3, 0).add('paint', cyl(37, 38, 1.2, 96), 0x7f9095, 0, 4.4, 0).add('paint', cyl(24, 24, .8, 72), 0xd6dedc, 0, 8.9, 0);
    for (const [r, y] of [[41.2, 9.5], [41.2, 10.1], [38, 5.8], [24, 10], [24, 10.5]]) k.add('paint', ring(r, .07, 120), C.rail, 0, y, 0);
    for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; k.add('paint', box(.1, 1.8, .1), C.rail, Math.cos(a) * 41.2, 9.3, Math.sin(a) * 41.2); }
    for (const [r, n, w] of [[39, 40, .75], [28, 22, .8], [15, 10, .9]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + r; k.add('paint', cyl(w, w, 22, 10), i % 2 ? 0x7f9296 : 0x6b8085, Math.cos(a) * r, -3.4, Math.sin(a) * r); k.add('paint', cyl(w * 1.25, w * 1.25, 2.4, 10), 0xd9b13b, Math.cos(a) * r, 1.3, Math.sin(a) * r); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + .2, b = (i + 1) / 8 * TAU + .2, P = (t, r, y) => new V3(Math.cos(t) * r, y, Math.sin(t) * r);
      k.rod('paint', P(a, 30, 6), P(a, 38, FLOOR - 4), 1.25, 0x627a80, 12);
      for (const [y0, y1] of [[-2, -17], [-17, -33]]) { const f = y => 30 + 8 * (6 - y) / 44; k.rod('paint', P(a, f(y0), y0), P(b, f(y1), y1), .5, 0x5a7278, 8).rod('paint', P(b, f(y0), y0), P(a, f(y1), y1), .5, 0x5a7278, 8).rod('paint', P(a, f(y1), y1), P(b, f(y1), y1), .5, 0x5a7278, 8); } }
    /* storage tanks */
    for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU, x = Math.cos(a) * 32.5, z = Math.sin(a) * 32.5, r = i % 3 === 1 ? 5.1 : 5.9, h = i % 3 === 1 ? 7 : 8.6, y = 8.4;
      k.add('paint', cyl(r, r, h, 48), C.white, x, y + h / 2, z).add('paint', cyl(.4, r + .05, 1.1, 48), 0xe4eae8, x, y + h + .55, z).add('paint', cyl(r + .04, r + .04, .9, 48, true), 0x0e6f86, x, y + h - 1.6, z);
      for (const yy of [.25, h * .5, h]) k.add('paint', ring(r + .08, .1, 48), 0xc3cecd, x, y + yy, z);
      k.add('paint', ring(r + .1, .05, 40), C.rail, x, y + h + .8, z).add('metal', cyl(.35, .35, 1.4, 10), C.steel, x, y + h + 1.5, z);
      const hp = []; for (let j = 0; j <= 22; j++) { const t = a + j / 22 * 3.4; hp.push(new V3(x + Math.cos(t) * (r + .35), y + h * j / 22, z + Math.sin(t) * (r + .35))); }
      k.add('paint', new T.TubeGeometry(new T.CatmullRomCurve3(hp), 40, .17, 5), 0x4c656d);
      for (const o of [-.7, 0, .7]) { const s = new V3(-Math.sin(a) * o, 0, Math.cos(a) * o), y2 = 9.9; k.rod('metal', new V3(Math.cos(a) * 17 + s.x, y2, Math.sin(a) * 17 + s.z), new V3(Math.cos(a) * (32.5 - r) + s.x, y2, Math.sin(a) * (32.5 - r) + s.z), .24, o ? 0xbccace : 0xd35440, 10); } }
    for (const r of [21.5, 22.4]) k.add('metal', ring(r, .26, 120), 0xb4c4c8, 0, 10.1, 0);
    /* control building and tower */
    k.add('glass', cyl(15.5, 16.5, 3.4, 64), 0x3d8ea0, 0, 11, 0).add('paint', cyl(17.6, 17.6, .55, 64), C.white, 0, 12.9, 0).add('paint', cyl(17.2, 17.2, .4, 64), C.white, 0, 9.3, 0)
     .add('glass', cyl(10, 11, 2.8, 48), 0x3d8ea0, 0, 14.5, 0).add('paint', cyl(12, 12, .5, 48), C.white, 0, 16.1, 0);
    const prof = []; for (let i = 0; i <= 20; i++) { const t = i / 20; prof.push(new T.Vector2(2.5 + 4.6 * Math.pow(1 - t, 2.1), 16 + t * 21)); }
    k.add('paint', new T.LatheGeometry(prof, 48), 0xeef3f2);
    for (let i = 0; i < 14; i++) for (const s of [1, -1]) { const hp = []; for (let j = 0; j <= 14; j++) { const t = j / 14, a = i / 14 * TAU + s * t * 1.5, r = 2.72 + 4.7 * Math.pow(1 - t, 2.1); hp.push(new V3(Math.cos(a) * r, 16 + t * 21, Math.sin(a) * r)); } k.add('paint', new T.TubeGeometry(new T.CatmullRomCurve3(hp), 20, .11, 4), 0x0e6f86); }
    k.add('paint', cyl(5.4, 3, 1.6, 48), C.white, 0, 37.6, 0).add('glass', cyl(5.9, 5.4, 2.3, 48), 0x2f7f92, 0, 39.5, 0).add('paint', cyl(6.3, 6.3, .5, 48), C.white, 0, 40.9, 0).add('paint', cyl(3, 4.6, 1.2, 40), C.white, 0, 41.7, 0)
     .add('paint', new T.SphereGeometry(1.7, 24, 16), C.white, 0, 43.4, 0).add('metal', cyl(.12, .3, 11, 8), C.white, 0, 49.5, 0);
    for (let i = 0; i < 5; i++) k.add('paint', cyl(.34, .34, .9, 8), i % 2 ? C.white : C.red, 0, 46.4 + i * 1.8, 0);
    /* deck houses, cranes, helideck */
    for (let i = 0; i < 26; i++) { const a = rr(0, TAU), r = rr(25.5, 26.6), h = rr(.9, 2.4); k.add('paint', box(rr(1, 2.6), h, rr(1, 2)), [0xe9eeec, 0x7ea1a9, 0xd9dfdd, 0xc9782f][i % 4], Math.cos(a) * r, 8.6 + h / 2, Math.sin(a) * r, 0, -a, 0); }
    for (const a of [Math.PI / 2 + .02, -Math.PI / 2]) { const x = Math.cos(a) * 45, z = Math.sin(a) * 45; k.add('paint', cyl(6, 6, .6, 8), 0x3f6c62, x, 10.6, z).add('paint', ring(4.1, .16, 48), C.white, x, 10.95, z).add('paint', box(.5, .1, 3), C.white, x - 1, 10.95, z).add('paint', box(.5, .1, 3), C.white, x + 1, 10.95, z).add('paint', box(2, .1, .5), C.white, x, 10.95, z);
      for (const o of [-3, 3]) k.rod('paint', new V3(x + o, 10.4, z), new V3(x * .86 + o, 5, z * .86), .35, 0x7f9296); }
    for (const a of [.02, Math.PI + .5]) { const x = Math.cos(a) * 37.5, z = Math.sin(a) * 37.5; k.add('paint', cyl(.7, .9, 9, 12), 0xe0a22e, x, 12.8, z).add('paint', box(2.4, 1.8, 2), 0xe0a22e, x, 17.6, z); const tip = new V3(x + Math.cos(a) * 17, 27, z + Math.sin(a) * 17);
      for (const o of [-.6, .6]) k.rod('paint', new V3(x + o, 18, z + o), tip, .16, 0xe0a22e, 6); for (let j = 1; j < 9; j++) k.rod('paint', new V3(x - .6, 18, z - .6).lerp(tip, j / 9), new V3(x + .6, 18, z + .6).lerp(tip, (j + .6) / 9.6), .09, 0xe0a22e, 4); k.rod('paint', tip, new V3(tip.x, 13, tip.z), .05, 0x223); }
    /* four berths */
    for (const a of BERTHS) { const c = Math.cos(a), s = Math.sin(a), P = (r, o, y) => new V3(c * r - s * o, y, s * r + c * o);
      const g = box(30, .8, 3.4); let p = P(55, 0, 6.8); k.add('paint', g, C.deck, p.x, p.y, p.z, 0, -a, 0); p = P(69, 0, 6.8); k.add('paint', box(7, 1, 24), C.deck, p.x, p.y, p.z, 0, -a, 0);
      for (const o of [-1.1, -.4, .4, 1.1]) k.rod('metal', P(40, o, 7.6), P(69, o, 7.6), .24, Math.abs(o) > 1 ? 0xd35440 : 0xbccace, 8);
      for (const r of [46, 54, 62]) for (const o of [-1.2, 1.2]) k.rod('paint', P(r, o, 6.5), P(r, o, -16), .45, 0x7f9296, 8);
      for (const o of [-10, -4, 4, 10]) for (const r of [67, 71]) k.rod('paint', P(r, o, 6.5), P(r, o, -16), .5, 0x7f9296, 8);
      for (const o of [-3.4, 0, 3.4]) { k.rod('paint', P(71, o, 7), P(71, o, 14), .34, 0xf0f4f3, 10).rod('paint', P(71, o, 14), P(75.5, o, 16.5), .27, 0xc93a28, 8).rod('paint', P(75.5, o, 16.5), P(78, o, 8.3), .22, 0xf0f4f3, 8); k.add('paint', cyl(.55, .55, .7, 12), 0x24363d, P(71, o, 14).x, 14, P(71, o, 14).z); }
      for (const o of [-11, 11]) { p = P(72.6, o, 3.5); k.add('paint', box(1.2, 5, 2), 0x1d2b31, p.x, p.y, p.z, 0, -a, 0); } }
    for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; k.add('glow', new T.SphereGeometry(.16, 6, 5), 0xfff0c8, Math.cos(a) * 41.6, 7.4, Math.sin(a) * 41.6); }
    hub.add(k.build(mats)); }

  /* ---- tankers ---- */
  const tankerGeo = () => { const n = 40, m = 9, half = 32, P = [], Cc = [], I = [], col = new Color();
    const hb = (s, v) => { let b = 5.6; if (s > .62) { const t = (s - .62) / (.38 + .02 * v); b *= Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(t, 1), 2.1))) * (0.80 + .2 * v) + (s < .97 ? .05 : 0); } if (s < -.8) b *= 1 - .34 * Math.pow((-s - .8) / .2, 2) * (1.6 - v); if (v < .16) b *= .82 + v * 1.12; return Math.max(b, .06); };
    const yy = (s, v) => -3.4 + v * (8 + 1.5 * sm(.7, 1, s));
    for (let i = 0; i <= n; i++) for (const sd of [1, -1]) for (let j = 0; j <= m; j++) { const s = -1 + 2 * i / n, v = j / m, y = yy(s, v); P.push(s * half + (s > .9 ? v * 1.6 * (s - .9) * 10 : 0), y, sd * hb(s, v)); col.set(y < .75 ? C.red : C.navy); Cc.push(col.r, col.g, col.b); }
    const id = (i, k, j) => (i * 2 + k) * (m + 1) + j;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { I.push(id(i, 0, j), id(i + 1, 0, j), id(i + 1, 0, j + 1), id(i, 0, j), id(i + 1, 0, j + 1), id(i, 0, j + 1)); I.push(id(i, 1, j), id(i + 1, 1, j + 1), id(i + 1, 1, j), id(i, 1, j), id(i, 1, j + 1), id(i + 1, 1, j + 1)); }
    for (let j = 0; j < m; j++) I.push(id(0, 0, j), id(0, 0, j + 1), id(0, 1, j + 1), id(0, 0, j), id(0, 1, j + 1), id(0, 1, j));
    const hull = new T.BufferGeometry(); hull.setAttribute('position', new T.Float32BufferAttribute(P, 3)); hull.setAttribute('color', new T.Float32BufferAttribute(Cc, 3)); hull.setIndex(I); hull.computeVertexNormals();
    const dp = [], di = []; for (let i = 0; i <= n; i++) { const s = -1 + 2 * i / n, y = yy(s, 1) - .35, x = s * half + (s > .9 ? 1.6 * (s - .9) * 10 : 0), b = hb(s, 1) - .08; dp.push(x, y, b, x, y, -b); if (i < n) { const a = i * 2; di.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const deck = new T.BufferGeometry(); deck.setAttribute('position', new T.Float32BufferAttribute(dp, 3)); deck.setIndex(di); deck.computeVertexNormals();
    const k = new Kit(), D = 4.3; k.add('paint', deck, 0x9c4334);
    k.add('paint', box(7.5, 3, 9.6), C.white, -25, D + 1.5, 0).add('paint', box(6.2, 5.6, 8.2), C.white, -25.3, D + 5.4, 0).add('paint', box(5.4, 1.7, 11.4), C.white, -24.4, D + 9, 0).add('glass', box(.3, .8, 10.8), 0x2f6f80, -21.6, D + 9.2, 0).add('paint', box(5.8, .3, 11.8), C.white, -24.4, D + 10, 0);
    for (let f = 0; f < 4; f++) k.add('glass', box(.14, .42, 7.2), 0x2f6f80, -22.16, D + 3.6 + f * 1.25, 0);
    k.add('paint', box(2.6, 4.8, 3), C.navy, -29.6, D + 5.6, 0).add('paint', box(2.7, .9, 3.1), C.red, -29.6, D + 6.8, 0).add('metal', cyl(.14, .2, 4.6, 8), C.white, -24.4, D + 12.3, 0).add('paint', box(.2, .2, 3), C.white, -24.4, D + 13, 0);
    for (const o of [-1.6, -.8, 0, .8, 1.6]) k.add('metal', cyl(.2, .2, 44, 8), o === 0 ? 0xd35440 : 0xc5d0d2, 2, D + .75, o, 0, 0, Math.PI / 2);
    for (let i = 0; i < 9; i++) k.add('paint', box(.3, .7, 4.4), 0xc9a24a, -18 + i * 5, D + .3, 0);
    for (const o of [-1.4, -.5, .5, 1.4]) k.add('metal', cyl(.22, .22, 9.8, 8), 0xc5d0d2, 1 + o, D + 1.25, 0, Math.PI / 2, 0, 0);
    for (const s of [-1, 1]) { k.add('paint', cyl(.18, .26, 6, 8), 0xe0a22e, 5, D + 3, s * 3.2).rod('paint', new V3(5, D + 6, s * 3.2), new V3(-3, D + 7.4, s * 3.6), .13, 0xe0a22e, 6); for (let i = 0; i < 6; i++) k.add('paint', cyl(.55, .55, .5, 12), 0xb8c4c4, -15 + i * 7, D + .15, s * 3.6); k.rod('paint', new V3(-20, D + 1.1, s * 5.35), new V3(19, D + 1.1, s * 5.35), .05, C.white, 4); }
    k.add('metal', cyl(.12, .2, 6.5, 8), C.white, 27, D + 4.4, 0).add('paint', box(4, .6, 3), 0xb8c4c4, 25.5, D + 1, 0).add('paint', new T.BoxGeometry(1.2, 1, 6), C.red, -32, D - 5.2, 0);
    return { k, hull }; };
  const decal = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.font = '800 118px Alexandria,Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('GTUS', 256, 70, 500); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2 }); })();
  const proto = (() => { const { k, hull } = tankerGeo(), g = k.build(mats), h = new T.Mesh(hull, mats.paint); h.castShadow = true; g.add(h);
    for (const s of [1, -1]) { const d = new T.Mesh(new T.PlaneGeometry(13, 3.1), decal); d.position.set(-2, 2.75, s * 5.66); d.rotation.y = s > 0 ? 0 : Math.PI; g.add(d); } return g; })();
  const ships = [];
  const ship = (x, z, ry, bob = 1) => { const s = proto.clone(); s.position.set(x, 0, z); s.rotation.y = ry; s.userData = { x, z, ry, bob, ph: rnd() * 6 }; ships.push(s); scene.add(s); return s; };
  BERTHS.forEach((a, i) => ship(HUB.x + Math.cos(a) * 80, HUB.z + Math.sin(a) * 80, -a + Math.PI / 2 * (i % 2 ? 1 : -1)));
  const mover = ships[0];
  
  /* ---- Yanbu station, palms ---- */
  { const k = new Kit(), at = (x, z) => ground(x, z);
    k.add('paint', box(50, 3, 56), 0xd9c7a0, -207, 2.5, 4);
    [[-222, -14, 6.5], [-206, -16, 6.5], [-222, 4, 6.5], [-190, -17, 4.6], [-224, 22, 5]].forEach(([x, z, r]) => { const h = r * 1.25; k.add('paint', cyl(r, r, h, 48), C.white, x, 4 + h / 2, z).add('paint', cyl(.4, r + .05, 1.1, 48), 0xe4eae8, x, 4.5 + h, z).add('paint', cyl(r + .05, r + .05, 1, 48, true), C.green, x, 2.6 + h, z).add('paint', ring(r + .1, .08, 48), 0xc3cecd, x, 4 + h, z);
      const hp = []; for (let j = 0; j <= 20; j++) { const t = j / 20 * 3; hp.push(new V3(x + Math.cos(t) * (r + .35), 4 + h * j / 20, z + Math.sin(t) * (r + .35))); } k.add('paint', new T.TubeGeometry(new T.CatmullRomCurve3(hp), 36, .16, 5), 0x4c656d); });
    k.add('paint', box(15, 6, 9), 0xf1ece0, -203, 7, 6).add('paint', box(16, .6, 10), C.white, -203, 10.2, 6).add('glass', box(13, 1.5, .2), 0x2f6f80, -203, 7.6, 10.6).add('paint', box(9, 4, 6), 0xe7dcc6, -204, 6, 22).add('paint', box(9.6, .5, 6.6), C.white, -204, 8.2, 22);
    for (let i = 0; i < 4; i++) { k.add('paint', cyl(1.1, 1.1, 2.6, 16), 0x0e6f86, -188, 5.6, 14 + i * 4, 0, 0, Math.PI / 2).add('paint', box(1.8, 1.8, 1.8), C.red, -185.4, 5.3, 14 + i * 4).rod('metal', new V3(-184, 5.4, 14 + i * 4), new V3(-180, 5.4, 14 + i * 4), .4, C.steel); }
    k.rod('metal', new V3(-180, 5.4, 6), new V3(-180, 5.4, 27), .55, C.steel, 12); k.add('metal', cyl(.12, .3, 22, 8), C.white, -196, 15, -4).add('paint', cyl(.45, .45, 1.2, 8), C.red, -196, 25, -4);
    /* date palms */
    for (let i = 0; i < 30; i++) { const x = i < 18 ? rr(-172, -163) : rr(-236, -176), z = i < 18 ? rr(-62, 70) : (rnd() < .5 ? rr(-60, -32) : rr(38, 80)); if (Math.abs(z - 9) < 7) continue; const y = Math.max(at(x, z), 1.5) - .4, h = rr(6.5, 9.5), b = rr(-.9, .9), top = new V3(x + b, y + h, z + b * .5);
      k.add('paint', new T.TubeGeometry(new T.QuadraticBezierCurve3(new V3(x, y, z), new V3(x, y + h * .6, z), top), 8, .3, 7), 0x8a6a48);
      for (let f = 0; f < 15; f++) { const a = f / 15 * 6.283 + rnd() * .3, L = rr(3, 3.9), lift = f % 2 ? 1.5 : .3, V = [], I = []; for (let j = 0; j <= 6; j++) { const t = j / 6, r = t * L, yy = lift * Math.sin(t * 2) - t * t * (f % 2 ? 2 : 2.6), w = .46 * Math.sin(Math.PI * Math.min(t * .92 + .08, 1)); for (const s of [-1, 0, 1]) V.push(Math.cos(a) * r - Math.sin(a) * w * s, yy - Math.abs(s) * .22, Math.sin(a) * r + Math.cos(a) * w * s); if (j < 6) for (const q of [0, 1]) { const o = j * 3 + q; I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3, o, o + 3, o + 1, o + 1, o + 3, o + 4); } }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(V, 3)); g.setIndex(I); const g2 = g.toNonIndexed(); g2.computeVertexNormals(); k.add('paint', g2, f % 3 ? 0x4d7a3a : 0x6b9147, top.x, top.y, top.z); } }
    const g = k.build(mats); g.traverse(o => o.castShadow = false); scene.add(g); }

  /* ---- coral, rocks, fish ---- */
  { const k = new Kit(), pal = [0xe86a5c, 0xf09a4a, 0xd84f7c, 0xe9c25a, 0x9a78c4, 0x4bb3a0];
    const N = small ? 90 : 170; for (let i = 0; i < N; i++) { const near = i < N * .72, x = near ? rr(-138, -30) : rr(-30, 60), z = 10 + 13 * Math.sin(x * .021) + (rnd() < .5 ? -1 : 1) * rr(6, near ? 34 : 40), y = ground(x, z); if (y > -4) continue; const c = pal[i % 6], ty = i % 4;
      if (ty === 0) for (let j = 0; j < 3; j++) { const R0 = rr(.7, 1.7), g = new T.IcosahedronGeometry(R0, 4), p = g.attributes.position; for (let q = 0; q < p.count; q++) { const n = .86 + .2 * noise(p.getX(q) * 5 / R0 + i, p.getZ(q) * 5 / R0 + p.getY(q) * 4 / R0); p.setXYZ(q, p.getX(q) * n * 1.15, p.getY(q) * n * .8, p.getZ(q) * n * 1.15); } k.smooth(g); k.add('paint', g, new Color(c).lerp(new Color(0xc9b28a), .45), x + rr(-2, 2), y, z + rr(-2, 2)); }
      else { /* branching coral: tapered limbs that fork twice */ const limb = (a, d, len, r, lv) => { const b = a.clone().addScaledVector(d, len), g = cyl(r * .62, r, len, 6); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d)); k.add('paint', g, new Color(c).lerp(new Color(0xfff2e0), lv * .22), (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); if (lv < 2) for (let q = 0; q < 3; q++) limb(b, d.clone().add(new V3(rr(-.8, .8), rr(0, .35), ty === 1 ? rr(-.15, .15) : rr(-.8, .8))).normalize(), len * rr(.6, .85), r * .62, lv + 1); else k.add('paint', new T.SphereGeometry(r * .66, 5, 4), 0xfff2e0, b.x, b.y, b.z); };
        for (let j = 0; j < 3; j++) limb(new V3(x + rr(-.5, .5), y - .4, z + rr(-.5, .5)), new V3(rr(-.6, .6), 1, rr(-.6, .6)).normalize(), rr(1, 1.7), .2, 0); } }
    for (let i = 0; i < (small ? 50 : 110); i++) { const x = rr(-140, 190), z = rr(-70, 80), s = rr(.8, 3.6), g = new T.IcosahedronGeometry(s, 4), p = g.attributes.position; if (Math.abs(z - 10 - 13 * Math.sin(x * .021)) < 5) continue; for (let j = 0; j < p.count; j++) { const n = .62 + .55 * noise(p.getX(j) * .8 + i, p.getZ(j) * .8 + p.getY(j) * .7) + .16 * noise(p.getX(j) * 2.6 + i, p.getZ(j) * 2.6 - p.getY(j) * 2.2); p.setXYZ(j, p.getX(j) * n * 1.4, p.getY(j) * n * .75, p.getZ(j) * n); } k.smooth(g); k.add('paint', g, 0x8f8a72, x, ground(x, z) + s * .1, z, 0, rr(0, 6), 0); }
    const g = k.build(mats); g.traverse(o => o.castShadow = false); scene.add(g); }
  const NF = small ? 110 : 220, fishG = (() => { const s = new T.Shape(); s.moveTo(1, 0); s.quadraticCurveTo(.3, .5, -.6, .08); s.lineTo(-1.1, .42); s.lineTo(-.95, 0); s.lineTo(-1.1, -.42); s.lineTo(-.6, -.08); s.quadraticCurveTo(.3, -.5, 1, 0); const g = new T.ExtrudeGeometry(s, { depth: .1, bevelEnabled: true, bevelSize: .06, bevelThickness: .1, bevelSegments: 1, curveSegments: 5 }); g.translate(0, 0, -.05); return g; })();
  const fish = new T.InstancedMesh(fishG, aqua(new T.MeshStandardMaterial({ roughness: .35, metalness: .3 })), NF); fish.frustumCulled = false; const fd = [];
  for (let i = 0; i < NF; i++) { const g = i % 3; fd.push({ g, a: rnd() * 6.28, r: rr(7, 15) + g * 3, y: rr(-3.4, 3.4), s: rr(.4, .85), v: rr(.85, 1.15) }); fish.setColorAt(i, new Color([0xffc23a, 0xdfeef0, 0xff7a4a][g])); }
  scene.add(fish);
  const schools = [new V3(-88, -13, 4), new V3(-18, -20, -4), new V3(66, -20, -14)], fm = new T.Object3D();

  /* ---- ocean: planar reflection plus wave shader ---- */
  const seg = small ? 150 : 240, og = new T.PlaneGeometry(2, 2, seg, seg); { const p = og.attributes.position; for (let i = 0; i < p.count; i++) { const f = v => Math.sign(v) * (Math.pow(Math.abs(v), 3.2) * 1850 + Math.abs(v) * 150); p.setXY(i, f(p.getX(i)), f(p.getY(i))); } }
  const pads = { value: new T.Vector4(LETTERS.x, LETTERS.z, 26, 3) }, padOn = { value: 0 };
  const oceanShader = { name: 'Ocean', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: `uniform mat4 textureMatrix;varying vec4 vR;varying vec3 vW;${WAVES}
      void main(){vec4 w=modelMatrix*vec4(position,1.);float d=distance(w.xz,cameraPosition.xz);w.y+=wave(w.xz).x*exp(-d*.0022);vW=w.xyz;vR=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 L,K;uniform vec3 fogC;uniform float fogD,uMirror;uniform vec4 pads;uniform float padOn;varying vec4 vR;varying vec3 vW;${NOISE}${WAVES}${SKY}
      void main(){vec3 E=cameraPosition-vW;float dist=length(E);vec3 V=E/dist;vec3 w=wave(vW.xz);float far=exp(-dist*.006);
        vec2 p=vW.xz;float e=.12;vec2 q=p*.62+vec2(uT*.55,uT*.33),q2=p*1.7-vec2(uT*.7,-uT*.42);float n0=fbm(q)+.45*fbm(q2);
        vec2 dn=vec2(fbm(q+vec2(e,0.))+.45*fbm(q2+vec2(e,0.))-n0,fbm(q+vec2(0.,e))+.45*fbm(q2+vec2(0.,e))-n0)/e;
        vec3 N=normalize(vec3(-w.y-dn.x*.20*(far+.12),1.,-w.z-dn.y*.20*(far+.12)));vec3 col;
        if(cameraPosition.y>0.){
          float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);F=min(F,.78);
          vec3 rd=reflect(-V,N);rd.y=abs(rd.y);vec3 refl=skyCol(normalize(rd),L);
          if(uMirror>.5){vec4 r=vR;r.xy+=N.xz*r.w*.055;refl=texture2DProj(tDiffuse,r).rgb;}
          float se=vW.x+12.*sin(vW.z*.021)+6.*sin(vW.z*.053+1.);float shallow=smoothstep(-92.,-152.,se);
          vec3 body=mix(vec3(.001,.030,.070),vec3(.004,.15,.20),clamp(.28+w.x*.42+pow(max(dot(-V,normalize(L*vec3(1.,.2,1.))),0.),3.)*.5,0.,1.));
          body=mix(body,vec3(.045,.34,.36),shallow*.85);
          col=mix(body,refl,F);vec3 H=normalize(L+V);float nh=max(dot(N,H),0.);col+=vec3(1.,.55,.22)*(pow(nh,700.)*16.+pow(nh,70.)*.50);
          float fn=fbm(p*.9+vec2(uT*.15,0.));float foam=smoothstep(.62,.98,w.x*.62+fn*.62)*.55*far;
          foam+=smoothstep(-139.,-150.,se)*smoothstep(.36,.62,fn+.22*sin(se*.7+uT*1.2));
          vec2 a=abs(p-pads.xy)-pads.zw;float bd=length(max(a,0.))+min(max(a.x,a.y),0.);foam+=padOn*smoothstep(5.5,0.,bd+fn*4.2)*.9;
          float hr=length(p-vec2(120.,0.));foam+=smoothstep(3.,0.,abs(hr-39.)+fn*4.)*.5;
          if(uRip.w>0.){float r=length(p-uRip.xy);float x=r-uRip.z*13.;foam+=exp(-abs(x)*.3)*smoothstep(.35,.7,fn+.2)*exp(-uRip.z*.8)*1.3;foam+=smoothstep(uRip.z*11.+6.,0.,r)*smoothstep(.42,.75,fn+.25*exp(-uRip.z*.5))*exp(-uRip.z*.35)*.9;}
          col=mix(col,vec3(.86,.70,.70)*(.55+.5*max(dot(N,K),0.)),clamp(foam,0.,.94));
          float fg=1.-exp(-fogD*fogD*dist*dist);vec3 hz=skyCol(normalize(vec3(-V.x,.012,-V.z)),L);col=mix(col,hz,fg);
        }else{
          float up=max(-V.y,0.);vec2 r=N.xz*.9;float sn=smoothstep(.60,.80,up+dot(r,V.xz)*.7+w.x*.05);
          vec3 inC=mix(vec3(.02,.32,.36),vec3(.55,1.05,.98),sn);float g=pow(max(dot(normalize(-V+vec3(N.x,0.,N.z)*.55),K),0.),22.);col=inC*(.55+.9*max(n0-.35,0.))+vec3(1.,.96,.8)*g*2.4;
          float fg=1.-exp(-fogD*fogD*dist*dist);col=mix(col,fogC,fg);}
        gl_FragColor=vec4(col,1.);${OUT}}` };
  const ocean = new T.Reflector(og, { shader: oceanShader, textureWidth: small ? 384 : 900, textureHeight: small ? 512 : 560, clipBias: .02, multisample: 0 });
  { const u = ocean.material.uniforms; u.uT = time; u.uRip = rip; u.uSwell = swell; u.L = { value: DUSK }; u.K = { value: SUN }; u.fogC = { value: scene.fog.color }; u.fogD = { value: .0011 }; u.pads = pads; u.padOn = padOn; u.uMirror = { value: 1 }; ocean.material.side = T.DoubleSide; }
  /* The mirrored camera sees x flipped, so the horizontal view offset must flip with it. */
  const mirror = ocean.onBeforeRender; ocean.onBeforeRender = (r, sc, c) => { if (c.position.y < 0 || slow > 2) return; const e = c.projectionMatrix.elements, o = e[8]; e[8] = -o; mirror.call(ocean, r, sc, c); e[8] = o; };
  ocean.rotation.x = -Math.PI / 2; ocean.frustumCulled = false; scene.add(ocean);

  /* ---- 3D lettering ---- */
  const lettering = (key, h, depth, bevel) => { const sh = window.GTUS_SHAPES[key].map(s => { const v = a => a.map(p => new T.Vector2(p[0] * h, p[1] * h)), o = new T.Shape(v(s.o)); o.holes = s.h.map(q => new T.Path(v(q))); return o; });
    const g = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * .55, bevelSegments: small ? 2 : 4, curveSegments: 1 }); g.computeBoundingBox(); const b = g.boundingBox; g.translate(-(b.min.x + b.max.x) / 2, 0, -depth / 2); g.userData = { w: b.max.x - b.min.x }; return g; };
  const face = (c, r = .22, e = .3) => aqua(new T.MeshStandardMaterial({ color: c, roughness: r, metalness: .05, envMapIntensity: 1.1, emissive: c, emissiveIntensity: e }));
  const whiteM = face(0xf7faf9), navyM = face(0x0d5f86, .3, .25), greenM = face(0x00a653, .16, .34);
  const brand = new T.Group(), saudi = new T.Group(); for (const g of [brand, saudi]) { g.position.copy(LETTERS); scene.add(g); g.visible = false; }
  { const m = new T.Mesh(lettering('gtus', 21, 5, .5), [whiteM, navyM]); m.castShadow = m.receiveShadow = true; m.position.y = -1.6; brand.add(m); }
  { const put = (k, h, y, mt, d = 4.5) => { const m = new T.Mesh(lettering(k, h, d, h * .034), mt); m.position.y = y; m.castShadow = m.receiveShadow = true; saudi.add(m); return m; };
    put('sunia', 12, 26.2, [greenM, whiteM]); put('saudia', 12, 8.4, [greenM, whiteM]); put('made', 5.6, 0.6, [greenM, whiteM], 3.4); }

  /* ---- splash: crown sheet, stretched droplets, mist ---- */
  const sT = { value: 99 }, sO = { value: new V3() }, sD = { value: new T.Vector2(20, 5) }, sH = { value: 20 };
  const splash = new T.Group(); splash.visible = false; scene.add(splash);
  { const N = small ? 3200 : 9000, g = new T.InstancedBufferGeometry(); g.index = new T.PlaneGeometry(1, 1).index; g.setAttribute('position', new T.PlaneGeometry(1, 1).attributes.position);
    const a = new Float32Array(N * 4), b = new Float32Array(N * 4); for (let i = 0; i < N; i++) { a.set([rnd() * 6.2832, Math.pow(rnd(), .7), rnd(), rnd()], i * 4); b.set([Math.pow(rnd(), 5), rnd(), rnd(), i % 5 === 0 ? 1 : 0], i * 4); }
    g.setAttribute('a', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new T.InstancedBufferAttribute(b, 4)); g.instanceCount = N;
    const U = { sT, sO, sD, sH, L: { value: SUN } };
    const drops = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U,
      vertexShader: `attribute vec4 a,b;uniform float sT,sH;uniform vec3 sO;uniform vec2 sD;varying vec2 q;varying float k,al;
        void main(){float dl=b.w>.5?.35+b.y*2.6:b.y*b.y*.55;float t=sT-dl;vec2 e=vec2(cos(a.x),sin(a.x));vec3 p,v;float G=22.;
          if(b.w>.5){p=sO+vec3((a.y*2.-1.)*sD.x*.92,sH*(.15+.75*a.z),sD.y*.55);v=vec3((a.w-.5)*2.,1.,2.+a.z*3.);}
          else{p=sO+vec3(e.x*sD.x*(.55+.5*a.z),0.,e.y*sD.y*(.7+.5*a.z));float up=sqrt(2.*G*sH)*(.25+1.0*a.y*(1.-.4*a.z));v=vec3(e.x*(3.+11.*a.w),up,e.y*(4.+12.*a.w));}
          float dr=.35;float f=(1.-exp(-dr*max(t,0.)))/dr;vec3 w=p+v*f;w.y-=.5*G*t*t*(1.-dr*t*.22);vec3 vel=v*exp(-dr*t);vel.y-=G*t;
          al=step(0.,t)*smoothstep(-1.2,.2,w.y-sO.y)*smoothstep(4.6,3.2,t);float s=mix(.13,.72,b.x)*(b.w>.5?.6:1.)*(1.+.02*sH);k=b.z;
          vec4 m=viewMatrix*vec4(w,1.);vec2 d=(viewMatrix*vec4(vel,0.)).xy;float sp=length(d);d=sp>.01?d/sp:vec2(0.,1.);
          m.xy+=d*position.y*s*(1.+min(sp*.075,2.6))+vec2(d.y,-d.x)*position.x*s;q=position.xy*2.;if(al<.01)m.z=10.;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 q;varying float k,al;void main(){float r=dot(q,q);if(r>1.)discard;float z=sqrt(1.-r);vec3 n=vec3(q,z);float hi=pow(max(dot(n,normalize(vec3(-.5,.6,.65))),0.),10.);
        float rim=pow(1.-z,1.5);float w=smoothstep(.42,.78,k);vec3 c=mix(vec3(.015,.20,.27),vec3(.10,.50,.56),clamp(q.y*.5+.5,0.,1.));c=mix(c,vec3(.92,.99,1.),clamp(w*(.55+.45*n.y)+rim*.35,0.,1.))+hi*1.3;gl_FragColor=vec4(c,al*(.62+.38*rim+hi)*smoothstep(1.,.70,r));${OUT}}` }));
    const crown = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 260, 44, true), new T.ShaderMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false, uniforms: { ...U, uT: time },
      vertexShader: `uniform float sT,sH,uT;uniform vec3 sO;uniform vec2 sD;varying vec2 u;varying vec3 vN,vV;varying float hh;${NOISE}
        vec3 P(vec2 c){float an=c.x*6.28318,v=c.y,t=sT;vec2 e=vec2(cos(an),sin(an));float tau=clamp(t/2.5,0.,1.);float up=4.*pow(tau,.62)*(1.-pow(tau,.62));
          float f=.55+.55*vn(e*3.1+7.)+.55*pow(vn(e*9.+3.),2.)+.5*pow(vn(e*24.+t*.4),4.);float h=sH*.80*up*f*v;float R=1.+.5*(1.-exp(-1.5*t))+.32*v*v*(.5+t*.8);R+=.05*sin(v*9.-t*7.+vn(e*8.)*6.)*v;
          return sO+vec3(e.x*sD.x*R,h-1.+0.*v,e.y*(sD.y*R+(R-1.)*7.));}
        void main(){u=uv;vec3 p=P(uv),px=P(uv+vec2(.004,0.)),py=P(uv+vec2(0.,.02));vN=normalize(cross(px-p,py-p)+1e-5);vV=normalize(cameraPosition-p);hh=p.y;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform float sT;varying vec2 u;varying vec3 vN,vV;varying float hh;uniform vec3 L;${NOISE}
        void main(){vec3 n=normalize(vN);float fr=pow(1.-abs(dot(n,normalize(vV))),2.2);vec2 c=vec2(u.x*70.,u.y*9.-sT*2.6);float w=fbm(c),w2=fbm(c*vec2(2.6,1.7)+9.);
          float tear=smoothstep(.10,.62,u.y*.62+sT*.17+(w-.5)*1.15);float a=(1.-tear)*(.80+.2*fr);float fo=smoothstep(.50,.80,w2*.80+u.y*.38);
          vec3 co=mix(vec3(.004,.16,.22),vec3(.03,.46,.50),w*.7+u.y*.45);co=mix(co,vec3(.42,.80,.84),fr*.6);co*=.75+.55*abs(dot(n,L));co=mix(co,vec3(.95,1.,1.),fo*.85);co+=pow(max(dot(reflect(-normalize(vV),n),L),0.),30.)*.9;
          a=clamp(a+fo*.4*(1.-tear),0.,.97)*smoothstep(2.5,1.7,sT)*smoothstep(0.,.12,sT)*step(-.6,hh);if(a<.015)discard;gl_FragColor=vec4(co,a);${OUT}}` }));
    const MN = small ? 60 : 110, mg = new T.InstancedBufferGeometry(); mg.index = g.index; mg.setAttribute('position', g.attributes.position); mg.setAttribute('uv', new T.PlaneGeometry(1, 1).attributes.uv); const ma = new Float32Array(MN * 4); for (let i = 0; i < MN; i++) ma.set([rnd() * 6.2832, rnd(), rnd(), rnd()], i * 4); mg.setAttribute('a', new T.InstancedBufferAttribute(ma, 4)); mg.instanceCount = MN;
    const mist = new T.Mesh(mg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: `attribute vec4 a;uniform float sT,sH;uniform vec3 sO;uniform vec2 sD;varying vec2 q;varying float al,sd;
        void main(){float t=max(sT-a.y*.5,0.);vec3 p=sO+vec3(cos(a.x)*sD.x*(.5+.6*a.z+t*.10),sH*(.05+.55*a.w)*(1.-exp(-2.2*t))-t*t*.5,sin(a.x)*(sD.y+4.)*(.6+.6*a.z+t*.2));sd=a.z*9.;
          al=.20*smoothstep(0.,.3,t)*exp(-t*.95);vec4 m=viewMatrix*vec4(p,1.);m.xy+=position.xy*sH*(.35+.45*a.y)*(1.+t*.35);q=position.xy*2.;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 q;varying float al,sd;${NOISE}void main(){float r=length(q);float n=fbm(q*2.2+sd);float a=al*smoothstep(1.,.1,r+(n-.5)*.9);gl_FragColor=vec4(vec3(.93,.98,.98),a);${OUT}}` }));
    for (const m of [mist, crown, drops]) { m.frustumCulled = false; m.renderOrder = 5; splash.add(m); } drops.renderOrder = 6; }
  const burst = (x, z, w, d, h) => { sO.value.set(x, 0, z); sD.value.set(w, d); sH.value = h; sT.value = 0; rip.value.set(x, z, 0, Math.min(h * .11, 3.4)); splash.visible = true; };

  /* ---- underwater air: drifting motes, bubbles, light shafts ---- */
  const cloud = (N, size, rise, range, color, alpha) => { const g = new T.BufferGeometry(), p = new Float32Array(N * 3), s = new Float32Array(N); for (let i = 0; i < N; i++) { p.set([rnd() * range, rnd() * range, rnd() * range], i * 3); s[i] = rnd(); } g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('s', new T.BufferAttribute(s, 1));
    const u = { uT: time, rise: { value: rise }, rg: { value: range }, sz: { value: size }, c: { value: new Color(color) }, al: { value: alpha }, px: { value: 1 } };
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: `attribute float s;uniform float uT,rise,rg,sz,px;varying float a,b;void main(){vec3 p=position+vec3(sin(uT*.4+s*40.)*.8,uT*rise*(.5+s),cos(uT*.3+s*30.)*.8);p=mod(p-cameraPosition,rg)-rg*.5+cameraPosition;vec4 m=viewMatrix*vec4(p,1.);a=smoothstep(rg*.5,rg*.22,-m.z)*smoothstep(.8,3.,-m.z)*step(p.y,-.3);b=s;gl_PointSize=sz*(.35+s)*px/-m.z;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying float a,b;uniform vec3 c;uniform float al,rise;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q);if(r>1.)discard;float k=rise>.5?smoothstep(.55,.95,r)*smoothstep(1.,.93,r)+.12+smoothstep(.35,.0,length(q-vec2(-.35,-.4))):smoothstep(1.,.0,r);gl_FragColor=vec4(c,a*al*k);${OUT}}` })); m.frustumCulled = false; scene.add(m); return m; };
  const motes = cloud(small ? 500 : 1100, 90, .12, 56, 0xbfeee6, .5), bubbles = cloud(small ? 160 : 420, 230, 6, 34, 0xe6fffb, 0);
  const shafts = new T.Group(); { const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uT: time }, vertexShader: `varying vec2 u;varying float s;void main(){u=uv;s=modelMatrix[3].x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `varying vec2 u;varying float s;uniform float uT;${NOISE}void main(){float x=u.x;float n=vn(vec2(x*7.+s,uT*.25))*vn(vec2(x*17.-s,uT*.4+3.));float a=n*smoothstep(0.,.25,x)*smoothstep(1.,.75,x)*pow(u.y,1.8)*smoothstep(1.,.80,u.y)*.26;gl_FragColor=vec4(vec3(.35,.95,.88)*a,1.);${OUT}}` });
    for (let i = 0; i < 9; i++) { const q = new T.Mesh(new T.PlaneGeometry(26, 46), m); q.position.set(-60 + i * 15, -19, -16 - (i * 37 % 23)); q.rotation.z = -.42; shafts.add(q); } scene.add(shafts); }
  /* leak plume */
  const LP = path.getPointAt(leakU.value), plume = new T.Points((() => { const g = new T.BufferGeometry(), p = new Float32Array(260 * 3); for (let i = 0; i < p.length; i++) p[i] = rnd(); g.setAttribute('position', new T.BufferAttribute(p, 3)); return g; })(), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: time, px: motes.material.uniforms.px }, vertexShader: `uniform float uT,px;varying float a;void main(){float t=fract(position.x+uT*.22);float an=position.y*6.283;vec3 p=vec3(cos(an)*t*3.2*position.z,1.5+t*15.,sin(an)*t*3.2*position.z);p.x+=sin(t*9.+uT)*.5*t;vec4 m=modelViewMatrix*vec4(p,1.);a=(1.-t)*smoothstep(0.,.06,t);gl_PointSize=(260.+500.*t)*px*(.4+position.z)/-m.z*.7;gl_Position=projectionMatrix*m;}`, fragmentShader: `varying float a;void main(){float r=length(gl_PointCoord*2.-1.);if(r>1.)discard;gl_FragColor=vec4(vec3(1.,.45,.28),a*.55*smoothstep(1.,.2,r));${OUT}}` }));
  plume.position.copy(LP); plume.visible = false; plume.frustumCulled = false; scene.add(plume);

  /* ---------- globe ---------- */
  const gs = new T.Scene(); gs.background = new Color(.004, .022, .05); const gcam = new T.PerspectiveCamera(34, 1, .1, 60), globe = new T.Group(); gs.add(globe);
  const ll = (lat, lon, r = 2) => { const a = M.degToRad(lat), b = M.degToRad(lon); return new V3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)).multiplyScalar(r); };
  const places = { med: [34.2, 25], atl: [-4, -31], ind: [-9, 92], yan: [24.09, 38.06] };
  { globe.add(new T.Mesh(new T.SphereGeometry(1.985, 96, 64), new T.ShaderMaterial({ vertexShader: `varying vec3 n,v;void main(){n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}`, fragmentShader: `varying vec3 n,v;void main(){vec3 N=normalize(n);float f=pow(1.-max(dot(N,v),0.),2.6);float l=max(dot(N,normalize(vec3(-.55,.6,.6))),0.);vec3 c=mix(vec3(.002,.045,.07),vec3(.006,.15,.20),l)+vec3(.10,.62,.62)*f*.45+pow(max(dot(reflect(-normalize(vec3(-.55,.6,.6)),N),v),0.),30.)*.12;gl_FragColor=vec4(c,1.);${OUT}}` })));
    const raw = atob(window.GTUS_LAND), by = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) by[i] = raw.charCodeAt(i); const la = new Int16Array(by.buffer), n = la.length / 2;
    const dg = new T.InstancedMesh(new T.CircleGeometry(.0135, 7), new T.MeshBasicMaterial({ color: 0xffffff }), n), o = new T.Object3D(), cc = new Color(); for (let i = 0; i < n; i++) { const lat = la[i * 2] / 100, lon = la[i * 2 + 1] / 100; o.position.copy(ll(lat, lon, 1.998)); o.lookAt(o.position.clone().multiplyScalar(2)); o.updateMatrix(); dg.setMatrixAt(i, o.matrix); const ksa = lat > 17 && lat < 31.5 && lon > 37 && lon < 54 && !(lon < 40 && lat < 21) && !(lon > 50.5 && lat > 24.6) && !(lat > 29.5 && lon > 45); dg.setColorAt(i, cc.set(ksa ? 0x35d07f : 0xd7efe9)); } globe.add(dg);
    globe.add(new T.Mesh(new T.SphereGeometry(2.32, 64, 48), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.BackSide, blending: T.AdditiveBlending, vertexShader: `varying vec3 n,v;void main(){n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}`, fragmentShader: `varying vec3 n,v;void main(){float f=pow(max(-dot(normalize(n),v),0.),3.4);gl_FragColor=vec4(vec3(.08,.55,.58)*f*.8,1.);${OUT}}` }))); }
  const arcM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: time }, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `varying vec2 u;uniform float uT;void main(){float p=fract(u.x*3.-uT*.35);float k=smoothstep(.55,1.,p);gl_FragColor=vec4(mix(vec3(.95,.30,.20),vec3(1.5,1.25,1.05),k),.55+.45*k);${OUT}}` });
  const arc = (a, b, lift, r) => { const A = ll(...places[a]), B = ll(...places[b]), P = []; for (let i = 0; i <= 40; i++) { const t = i / 40; P.push(A.clone().lerp(B, t).normalize().multiplyScalar(2.005 + lift * Math.sin(Math.PI * t))); } globe.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(P), 90, r, 8), arcM)); };
  arc('yan', 'med', .06, .011); arc('med', 'atl', .42, .011); arc('med', 'ind', .46, .011);
  const pins = {}; for (const k in places) { const g = new T.Group(), p = ll(...places[k], 2.01); g.position.copy(p); g.lookAt(p.clone().multiplyScalar(2)); const c = k === 'yan' ? 0x35d07f : 0xff5a43; g.add(new T.Mesh(new T.CircleGeometry(.038, 28), new T.MeshBasicMaterial({ color: c })), new T.Mesh(new T.RingGeometry(.055, .064, 40), new T.MeshBasicMaterial({ color: c, transparent: true, side: T.DoubleSide }))); globe.add(g); pins[k] = g; }
  let gFocus = 'med', gYaw = -.45, gPitch = .3, gDrag = 0;

  /* ---------- camera and loop ---------- */
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let W = 1, H = 1, dir = 1, running = true, reduced = !!opts.reduced, view = null, last = 0, avg = 16, slow = 0, raf = 0;
  const cur = { p: new V3(120, 26, 250), t: new V3(120, 14, 0), ox: 0, oy: 0, init: false };
  const act = { brand: 99, saudi: 99, which: 'brand', stopT: 0, valve: 0, moor: 0 };
  const resize = () => { W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight; R.setPixelRatio(dpr); R.setSize(W, H, false); for (const c of [cam, gcam]) { c.aspect = W / H; } const px = H * dpr / 900; motes.material.uniforms.px.value = bubbles.material.uniforms.px.value = px; };
  const spring = t => 1 - Math.exp(-2.7 * t) * Math.cos(3.6 * t);
  const setWhich = w => { act.which = w; brand.visible = w === 'brand' && act.brand < 90; saudi.visible = w === 'saudi'; };
  const api = {
    renderer: R, places,
    setView(v) { view = v; }, setDir(d) { dir = d; }, setRunning(b) { running = b; }, setReduced(b) { reduced = b; },
    focus(k) { gFocus = k; },
    drag(dx) { gDrag += dx; },
    rise(w) { act[w] = 0; setWhich(w); if (reduced || !running) { act[w] = 30; return; } w === 'saudi' ? burst(LETTERS.x, LETTERS.z, 33, 6, 38) : burst(LETTERS.x, LETTERS.z, 31, 5, 27); },
    show(w) { if (act.which !== w) { act[w] = 30; setWhich(w); } },
    plunge(x, z) { if (!reduced) { bubbles.material.uniforms.al.value = 1; burst(x, z, 7, 7, 12); } },
    tech(i) { mode.value = i + 1; plume.visible = i === 1; },
    pipePoint: u => path.getPointAt(M.clamp(u, 0, 1)), valveAt: VU,
    project(name, out) { const g = pins[name]; if (g) { const p = g.getWorldPosition(new V3()), n = p.clone().normalize(), d = n.dot(gcam.position.clone().sub(p).normalize()); p.project(gcam); out.x = (p.x * .5 + .5) * W; out.y = (-p.y * .5 + .5) * H; out.on = d > .12; return out; }
      const p = { hub: new V3(120, 53, 0), yanbu: new V3(-206, 27, -4) }[name].clone(); const z = p.clone().applyMatrix4(cam.matrixWorldInverse).z; p.project(cam); out.x = (p.x * .5 + .5) * W; out.y = (-p.y * .5 + .5) * H; out.on = z < 0; return out; },
    point(x, y) { ptr.tx = x; ptr.ty = y; },
    /* a tap on the water throws up a splash there */
    poke(cx, cy) { if (!view || view.globe || reduced || !running || cam.position.y < 0) return false; const v = new V3(cx / W * 2 - 1, 1 - cy / H * 2, .5).unproject(cam).sub(cam.position); if (v.y > -.01) return false; const s = -cam.position.y / v.y; v.multiplyScalar(s).add(cam.position); if (v.distanceTo(cam.position) > 420) return false; burst(v.x, v.z, 4, 4, 11); return true; },
    step(dt) { frame(dt); }, get depth() { return cur.p.y; }, snap() { cur.init = false; }, get fps() { return 1000 / avg; }
  };
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.3, '#fff6'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const life = window.GTUS_LIFE({ T, scene, globe, Kit, mats, aqua, box, cyl, rnd, rr, path, HUB, LETTERS, BERTHS, time, small, NOISE, OUT, ll, places, ground, halo, px: motes.material.uniforms.px, shipProto: () => proto.clone() });
  function frame(dt) {
    if (!view) return; const T1 = running ? dt : 0; time.value += T1; const t = time.value;
    const wide = W / H > 1.05, k = 1 - Math.exp(-dt * (reduced ? 60 : 4.2));
    const fit = view.fixed ? 1 : Math.pow(M.clamp(1.5 / (W / H), 1, 3.4), .78);
    const tp = view.p.clone().sub(view.t).multiplyScalar(view.fit === 0 ? 1 : 1 + (fit - 1) * (view.pfit ?? 1)).add(view.t);
    const ox = wide ? dir * (view.ox ?? .15) : 0, oy = wide ? (view.oy ?? 0) : (view.my ?? .2);
    if (!cur.init) { cur.p.copy(tp); cur.t.copy(view.t); cur.ox = ox; cur.oy = oy; cur.init = true; } else { const y0 = cur.p.y; cur.p.lerp(tp, k); cur.t.lerp(view.t, k); cur.ox += (ox - cur.ox) * k; cur.oy += (oy - cur.oy) * k; if (y0 > 0 !== cur.p.y > 0 && !view.globe) api.plunge(cur.p.x + (cur.t.x - cur.p.x) * .3, cur.p.z + (cur.t.z - cur.p.z) * .3); }
    if (view.globe) { const [la, lo] = places[gFocus], wantY = -M.degToRad(lo) + (reduced ? 0 : Math.sin(t * .15) * .12), dY = Math.atan2(Math.sin(wantY - gYaw), Math.cos(wantY - gYaw)); gYaw += dY * k * .5 + gDrag; gDrag *= .86; gPitch += (M.degToRad(la * .75 + 4) - gPitch) * k * .5; globe.rotation.set(gPitch, gYaw, 0, 'XYZ');
      gcam.position.set(0, 0, wide ? 9.4 : Math.min(9.4 * Math.pow(1.05 / (W / H), .9), 17)); gcam.setViewOffset(W, H, cur.ox * W * 1.15, cur.oy * H, W, H); gcam.updateProjectionMatrix(); gcam.updateMatrixWorld(); life.update({ t, dt: T1, below: true, cam: cam.position, look: cur.t, at: 'world', still: true });
      let i = 0; for (const n in pins) { const r = pins[n].children[1], s = 1 + ((t * .7 + i++ * .3) % 1) * 1.6; r.scale.setScalar(s); r.material.opacity = 1.35 - s * .5; } R.toneMappingExposure = 1.1; R.render(gs, gcam); return; }
    const bobA = reduced || !running ? 0 : 1, sea = Math.max(-1, Math.min(1, cur.p.y));
    cam.position.copy(cur.p); cam.position.y += bobA * Math.sin(t * .5) * .35 * (Math.abs(sea)); cam.position.x += bobA * (Math.sin(t * .2) * (cur.p.y > 2 ? 5 : .6) + ptr.x * (cur.p.y > 2 ? 7 : 3)); cam.position.y += bobA * (cur.p.y > 2 ? Math.abs(ptr.y) * 2.5 : -ptr.y * 1.2); if (Math.abs(cam.position.y) < .7) cam.position.y = cam.position.y < 0 ? -.7 : .7 + .5;
    cam.lookAt(cur.t); cam.setViewOffset(W, H, cur.ox * W, cur.oy * H, W, H); cam.updateMatrixWorld();
    ptr.x += (ptr.tx - ptr.x) * k * .5; ptr.y += (ptr.ty - ptr.y) * k * .5;
    const below = cam.position.y < 0; scene.fog.color.copy(below ? FOG_SEA : FOG_AIR); scene.background.copy(scene.fog.color); scene.fog.density = below ? .0135 : .00085; ocean.material.uniforms.fogD.value = scene.fog.density; ocean.material.uniforms.fogC.value = scene.fog.color;
    under.value = below ? 1 : 0; sky.position.copy(cam.position); R.toneMappingExposure = below ? 1.3 : 1.06; scene.environmentIntensity = below ? .5 : .85;
    ocean.position.set(Math.round(cam.position.x / 4) * 4, 0, Math.round(cam.position.z / 4) * 4); ocean.material.uniforms.uMirror.value = slow > 2 ? 0 : 1;
    motes.visible = shafts.visible = below; bubbles.material.uniforms.al.value *= Math.exp(-dt * .45); bubbles.visible = below && bubbles.material.uniforms.al.value > .02; shafts.position.set(cam.position.x, 0, cam.position.z - 26);
    /* flow */ const st = mode.value === 4 ? 1 : 0; stop.value += (st - stop.value) * Math.min(1, dt * 2.4); flow.value += T1 * 15 * (1 - stop.value) * (mode.value === 1 ? 1 + .45 * Math.sin(t * 1.1) : 1); wheel.rotation.y += (st * Math.PI * 3 - wheel.rotation.y) * Math.min(1, dt * 1.8);
    /* lettering */ for (const [n, g, h] of [['brand', brand, 24], ['saudi', saudi, 48]]) { act[n] += T1; if (!g.visible) continue; const a = act[n]; g.position.y = -h * (1 - spring(a)) + (a > 2 && bobA ? Math.sin(t * .8) * .25 : 0); g.rotation.x = -.34 * Math.exp(-2.2 * a) * Math.cos(4 * a); g.rotation.y = bobA * Math.sin(t * .35) * .035; }
    pads.value.z = act.which === 'saudi' ? 28 : 30; padOn.value = brand.visible || saudi.visible ? 1 : 0;
    if (splash.visible) { sT.value += T1; rip.value.z += T1; if (sT.value > 5) splash.visible = false; if (rip.value.z > 9) rip.value.w = 0; } else if (rip.value.w > 0) { rip.value.z += T1; if (rip.value.z > 9) rip.value.w = 0; }
    /* ships */ act.moor += ((mode.value === 5 ? 1 : 0) - act.moor) * Math.min(1, dt * .55); for (const s of ships) { const u = s.userData; s.position.y = -.25 + bobA * Math.sin(t * .6 + u.ph) * .16; s.rotation.set(bobA * Math.sin(t * .5 + u.ph) * .007, u.ry, bobA * Math.sin(t * .42 + u.ph) * .006); }
    if (mode.value === 5) { const u = mover.userData, o = Math.max(0, 1 - act.moor * 1.04) * 90; mover.position.x = u.x + Math.cos(BERTHS[0]) * o * .25 - Math.sin(BERTHS[0]) * -o; mover.position.z = u.z + Math.sin(BERTHS[0]) * o * .25 + Math.cos(BERTHS[0]) * -o; } else { mover.position.x = mover.userData.x; mover.position.z = mover.userData.z; if (mode.value !== 5) act.moor = 0; }
    /* fish */ fish.visible = below; if (below) for (let i = 0; i < NF; i++) { const f = fd[i], c = schools[f.g], a = f.a + t * .16 * f.v * (f.g === 1 ? -1 : 1), s = f.g === 1 ? -1 : 1; fm.position.set(c.x + Math.cos(a) * f.r * 1.7, c.y + f.y + Math.sin(a * 2 + f.a) * 1.3, c.z + Math.sin(a) * f.r); fm.rotation.set(0, -a - s * Math.PI / 2 + Math.sin(t * 7 + i) * .13 * bobA, 0); fm.scale.setScalar(f.s); fm.updateMatrix(); fish.setMatrixAt(i, fm.matrix); } fish.instanceMatrix.needsUpdate = true;
    life.update({ t, dt: T1, below, cam: cam.position, look: cur.t, at: api.at, still: reduced || !running });
    R.shadowMap.autoUpdate = act.brand < 4 || act.saudi < 4 || mode.value === 5 || time.value < 1; R.render(scene, cam);
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); opts.lost?.(); }); canvas.addEventListener('webglcontextrestored', () => { R.shadowMap.needsUpdate = true; });
  let stale = false; /* resizing empties the canvas, so it waits for the start of the next frame */
  const loop = now => { raf = requestAnimationFrame(loop); const ms = Math.min(now - last || 16, 250); last = now; opts.before && opts.before(); if (document.hidden || opts.covered?.()) return; if (stale) { stale = false; resize(); } frame(Math.min(ms, 60) / 1000); opts.after && opts.after();
    avg += (ms - avg) * .05; if (avg > 34 && slow < 4 && time.value > 2.5) { slow++; dpr = Math.max(.6, dpr * .8); stale = true; avg = 20; } };
  api.start = () => { last = performance.now(); raf = requestAnimationFrame(loop); }; api.stop = () => cancelAnimationFrame(raf); api.resize = resize; resize(); addEventListener('resize', () => { stale = true; });
  return api;
}
const BERTHS = [.62, Math.PI - .62, Math.PI + .7, -.7];
window.GTUS_SCENE = { create };
})();

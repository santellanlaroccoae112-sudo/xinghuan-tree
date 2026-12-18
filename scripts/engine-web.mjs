import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const GOLDEN = 137.508 * Math.PI / 180;
const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);
const SERIF = '"Songti SC", STSong, "Noto Serif CJK SC", SimSun, Georgia, serif';

const rings = [
  { min: 3.30, max: 4.25, y: -.35, x: .36, z: -.34, lanes: [3.54, 4.13] },
  { min: 2.80, max: 3.50, y: .55, x: .44, z: .28, lanes: [2.92, 3.36] }
];

const uniform = value => ({ value });
const smooth = THREE.MathUtils.smoothstep;
const v3 = a => new THREE.Vector3(...a);
const mix = THREE.MathUtils.lerp;
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function shaderMesh(geometry, vertexShader, fragmentShader, uniforms, props = {}) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...props }));
  mesh.frustumCulled = false;
  return mesh;
}

const uvVertex = `
varying vec2 vUv;
void main(){
  vUv=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const fullVertex = `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

const glint = `
float diamond(vec2 q) {
  vec2 a=abs(q);
  float d=a.x+a.y;
  float core=1.-smoothstep(.055,.31,d);
  vec2 l=vec2(max(a.x,a.y),min(a.x,a.y));
  float ray=pow(max(0.,1.-l.x),2.4)*exp(-l.y*24.);
  return core+.62*ray+.035*exp(-dot(q,q)*8.);
}`;

const common = `
uniform float uTime,uIgnite,uVortex,uBurst,uDim,uFocal,uSpin,uSizeBoost;
mat2 rotate2(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
`;

const skyFragment = `
varying vec2 vUv;
uniform float uBurst;
void main(){
  vec2 q=vUv-.5;
  vec3 sky=mix(vec3(.0063,.0083,.0195),vec3(.0051,.0067,.0156),smoothstep(0.,.53,vUv.y));
  sky=mix(sky,vec3(.0034,.0042,.0077),smoothstep(.53,1.,vUv.y));
  float dist=length(q*vec2(.69,1.));
  sky+=vec3(.044,.019,.0036)*exp(-dist*dist*18.)*(1.-uBurst*.78);
  sky*=1.-.24*smoothstep(.27,.68,dist);
  gl_FragColor=vec4(sky,1.);
}`;

const stageFragment = `
varying vec2 vUv;
${common}
void main(){
  vec2 p=(vUv-.5)*23.;
  float r=length(p);
  float flicker=sin(71.*r+sin(2.*atan(p.y,p.x)+uTime)*.8);
  float t=fract(sin(dot(floor(p*340.),vec2(44.1,287.2)))*4356.37);
  float ripple=pow(.5+.5*flicker,14.)*(.04+pow(t,8.));
  float pool=.16*exp(-1.15*r)+.045*exp(-.12*r*r);
  float circle=exp(-abs(r-2.73)*96.)*.12+exp(-abs(r-2.82)*140.)*.05;
  float a=(1.-smoothstep(3.,8.,r))*(1.-uBurst)*uDim*smoothstep(.0,.2,uIgnite);
  gl_FragColor=vec4(vec3(1.,.48,.094)*(pool+circle+.115*ripple),a);
}`;

function geometryOf(attributes) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, [data, size]] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  return geometry;
}

function points(geometry, vertexShader, fragmentShader, uniforms) {
  const cloud = new THREE.Points(geometry, new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, ...additive
  }));
  cloud.frustumCulled = false;
  return cloud;
}

function atmosphere(random, uniforms, near, scale) {
  const count = Math.round((near ? 1400 : 2200) * scale);
  const vertices = [], seeds = [];
  for (let i = 0; i < count; i++) {
    const a = TAU * random(), y = 2 * random() - 1, r = Math.sqrt(1 - y * y);
    if (near) vertices.push(random() - .5, random(), random());
    else vertices.push(56 * r * Math.cos(a), 56 * y, 56 * r * Math.sin(a));
    seeds.push(random(), random(), random());
  }
  return points(geometryOf({ position: [vertices, 3], aSeed: [seeds, 3] }), `
    ${common}
    attribute vec3 aSeed;
    varying vec3 vLight;
    varying float vBlur;
    void main(){
      float t=uTime;
      float flicker=.72+.28*sin(6.28*aSeed.x+t*(.8+2.1*aSeed.y));
      vec3 color=mix(vec3(1.,.69,.31),vec3(1.,.97,.9),step(.57,aSeed.y));
      color=mix(color,vec3(.62,.82,1.),step(.91,aSeed.y));
      ${near ? `
      vec3 p=vec3(position.x*31.,fract(position.y-t*(.007+.013*aSeed.z))*28.-14.,position.z*31.-12.);
      p.x+=.55*sin(t*.63+33.*aSeed.y);
      p.z+=.84*cos(aSeed.x*28.+t*.43);
      vec4 mv=viewMatrix*vec4(p,1.);
      float depth=-mv.z;
      vBlur=1.-smoothstep(2.6,6.4,depth);
      float size=(.026+.045*pow(aSeed.x,4.)+vBlur*(.065+.165*aSeed.x))*uSizeBoost;
      gl_PointSize=clamp(size*uFocal/max(.2,depth),1.,240.);
      vLight=color*flicker*mix(.24+.72*aSeed.x,.068+.155*aSeed.y,vBlur)
             *smoothstep(.8,2.4,depth)*(1.-.38*uBurst);
      ` : `
      vec4 mv=vec4(mat3(viewMatrix)*position,1.);
      gl_PointSize=max(1.5,uFocal*(.00096+.0021*pow(aSeed.z,5.))*uSizeBoost);
      vBlur=0.;
      vLight=color*flicker*(.18+.47*aSeed.y);
      `}
      gl_Position=projectionMatrix*mv;
    }`, `
    varying vec3 vLight;
    varying float vBlur;
    ${glint}
    void main(){
      vec2 q=gl_PointCoord*2.-1.;
      float r=length(q);
      float orb=(1.-smoothstep(.74,.99,r))*(.62+.35*smoothstep(.52,.86,r));
      gl_FragColor=vec4(vLight*mix(diamond(q),orb,vBlur),1.);
    }`, uniforms);
}

const pineVertex = `
${common}
attribute vec3 aTint;
attribute vec4 aTrait;
attribute vec3 aOrbit;
varying vec3 vLight;
void main(){
  float phase=aTrait.z;
  float kind=aTrait.w;
  float t=uTime;
  float h=clamp((position.y+3.65)/7.9,0.,1.);
  vec3 p=position;
  float angle=uSpin;
  float sparkle=pow(.5+.5*cos(phase*13.+t*(2.4+aOrbit.x*2.8)),12.);
  float energy=.68+.22*sin(phase*3.+t*2.)+1.75*sparkle;
  if(kind<1.5){
    if(kind>.5){
      angle-=.17*t;
      float wave=pow(.5+.5*cos(22.*h-4.5*t+phase*.12),10.);
      energy*=1.+1.35*wave;
    }
    p.xz=rotate2(angle)*p.xz;
    p.xz*=1.+.012*sin(1.7*t-4.*h);
  }else{
    bool primary=kind<2.5;
    float radius=position.x;
    float a=position.z+t*(primary?.36:-.43)*pow(3.6/radius,1.5);
    p=vec3(radius*cos(a),position.y,radius*sin(a));
    p.yz=rotate2(primary?.36:.44)*p.yz;
    p.xy=rotate2(primary?-.34:.28)*p.xy;
    p.y+=primary?-.35:.55;
    h=(p.y+3.65)/7.9;
  }
  float front=uIgnite*1.33-.11-h+.074*sin(atan(p.z,p.x)-h*14.+t*4.);
  float lit=smoothstep(-.105,.035,front);
  energy*=mix(.22,1.,lit)+1.65*exp(-abs(front)*32.);
  float v=uVortex*(1.-lit);
  p.xz=rotate2(v*(5.+4.*h+2.*aOrbit.y))*p.xz;
  p.xz+=v*vec2(cos(phase+5.*v),sin(phase+5.*v))*(1.+6.*aOrbit.x);
  p.y+=v*((aOrbit.y-.5)*12.-p.y*.74);
  float b=smoothstep(0.,1.,pow(uBurst,.77+.54*aOrbit.z));
  float lane=floor(aOrbit.z*4.)*1.570796;
  float radius=2.7+13.7*pow(aOrbit.x,.72);
  float theta=lane+.41*radius+.124*t+(aOrbit.y-.5)*(1.5+2.4*fract(phase*7.));
  vec3 outer=vec3(radius*cos(theta),radius*sin(theta)*.89,13.*sin(phase*8.)-1.);
  outer.yz=rotate2(.43)*outer.yz;
  outer.xy=rotate2(-.24)*outer.xy;
  p=mix(p,outer,b);
  p.xz=rotate2((1.-b)*b*(5.+3.*aOrbit.y))*p.xz;
  p.xy=rotate2((1.-b)*b*4.)*p.xy;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  vec2 ndc=gl_Position.xy/max(.05,gl_Position.w);
  float depth=-mv.z;
  float edge=smoothstep(.28,1.22,length(ndc*vec2(.85,1.)+vec2(.0,-.12)));
  float galaxy=(.095+.50*edge)*smoothstep(2.,6.,depth);
  float back=mv.z-modelViewMatrix[3].z;
  float behind=1.-smoothstep(-1.45,.22,back);
  float cone=max(.1,(4.28-p.y)*.285);
  float shade=1.-behind*(1.-smoothstep(.35,1.,abs(mv.x)/cone))*(kind>1.5?.96:.63);
  energy*=mix(shade,galaxy,b)*uDim;
  float size=aTrait.x*uSizeBoost*(1.+.36*sparkle)*uFocal/max(1.,depth);
  gl_PointSize=clamp(size,1.35,mix(42.,32.,b)*uFocal/4523.*uSizeBoost);
  vLight=aTint*energy*aTrait.y;
}`;

const pineFragment = `
varying vec3 vLight;
${glint}
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  gl_FragColor=vec4(vLight*diamond(q),1.);
}`;

function pine(random, uniforms, densityScale) {
  const xyz = [], color = [], trait = [], orbit = [];
  const palette = [0xffd46e, 0xf0b545, 0xc9821e, 0xfff3d4, 0xfffaec, 0xe8f3ff, 0x22d896]
    .map(n => new THREE.Color(n).toArray());
  const normal = () => random() + random() + random() - 1.5;
  function put(x, y, z, tint, diameter, intensity, kind) {
    xyz.push(x, y, z);
    color.push(...palette[tint]);
    trait.push(diameter, intensity, random() * TAU, kind);
    orbit.push(random(), random(), random());
  }
  for (let tier = 0; tier < 12; tier++) {
    const low = tier / 12, reach = 2.65 * Math.pow(1 - low, .86);
    const count = 16 - Math.floor(tier * .7);
    const branches = Array.from({ length: count }, (_, k) => ({
      a: GOLDEN * (k + tier * 19), len: reach * (.78 + .22 * random()),
      rise: .08 + random() * .17, bend: normal() * .26, level: normal() * .14
    }));
    const n = Math.max(320, Math.round((4700 - tier * 285) * densityScale));
    for (let i = 0; i < n; i++) {
      const branch = branches[i % count], inner = random() < .22;
      const u = inner ? random() * .58 : .14 + .86 * Math.pow(random(), .62);
      const fan = Math.sin(u * Math.PI);
      const needle = normal() * (.048 + .165 * fan);
      const side = (random() < .5 ? -1 : 1) * Math.abs(needle);
      const a = branch.a + branch.bend * u + side;
      const r = Math.min(2.65, branch.len * u + Math.abs(needle) * .11);
      const tip = -3.59 + 7.38 * low;
      const droop = (.94 - .32 * low) * (1 - u * u);
      const y = THREE.MathUtils.clamp(tip + branch.level + droop
        + branch.rise * fan + .10 * inner + normal() * (.065 + .20 * fan) + Math.abs(side) * .38, -3.65, 4.25);
      const c = random();
      const tint = inner && c < .16 ? 6 : c > .945 ? 5 : inner ? 2 :
        u > .78 && c < .36 ? 3 : c < .28 ? 0 : c < .62 ? 1 : c < .84 ? 2 : c < .93 ? 3 : 4;
      const jewel = Math.pow(random(), 7.5);
      const radialGain = inner ? .26 : (.36 + .74 * Math.pow(u, 1.35));
      const crownBalance = 1 - .28 * Math.pow(low, 1.4);
      put(r * Math.cos(a), y, r * Math.sin(a), tint, (.016 + .021 * random() + .042 * jewel),
        (.22 + random() * .36 + jewel * 1.18) * radialGain * crownBalance, 0);
    }
  }
  const ribbonCount = Math.round(12000 * densityScale);
  for (let i = 0; i < ribbonCount; i++) {
    const h = random(), a = h * 4.5 * TAU + (i % 2) * Math.PI + .042 * normal();
    const r = (1 - h) * 2.86 + .09 + normal() * .075;
    const precision = random();
    const crownBalance = 1 - .25 * Math.pow(h, 1.3);
    put(r * Math.cos(a), h * 7.77 - 3.47 + normal() * (.030 + .16 * precision ** 4), r * Math.sin(a),
      random() < .16 ? 3 : i % 2, .015 + .024 * random() + .024 * random() ** 8, (.30 + random() * .52) * crownBalance, 1);
  }
  const ringCount = Math.round(14000 * densityScale);
  const split = Math.round(ringCount * 8 / 14);
  for (let i = 0; i < ringCount; i++) {
    const which = i < split ? 0 : 1, ring = rings[which];
    const r = random() < .67 ? mix(ring.min, ring.max, random()) :
      ring.lanes[i % 2] + .040 * normal();
    put(r, .068 * normal(), TAU * random(), random() < .24 ? 3 : i % 3,
      .015 + .021 * random() + .041 * random() ** 7, .36 + random() * .78, which + 2);
  }
  return points(geometryOf({ position: [xyz, 3], aTint: [color, 3], aTrait: [trait, 4], aOrbit: [orbit, 3] }),
    pineVertex, pineFragment, uniforms);
}

function studio(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0);
  const plane = new THREE.PlaneGeometry();
  for (const [x, y, z, w, h, power, tint] of [
    [-4, 4, 2, 4, 6, 8, 0xffedcd], [5, 2, -1, 1.25, 7, 12, 0xfffbef],
    [-1, 5, -3, 5, 1.2, 9, 0xffffff], [0, -3, 1, 6, .65, 3, 0xffbc60],
    [1, 1, 6, 5, .55, 3, 0xffedce], [-3, -1, -4, 1, 3.8, 5, 0xffda86]
  ]) {
    const panel = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({
      color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide
    }));
    panel.position.set(x, y, z);
    panel.scale.set(w, h, 1);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0, .1, 30);
  pmrem.dispose();
  for (const panel of room.children) panel.material.dispose();
  plane.dispose();
  return target;
}

function circle(radius) {
  const curve = new THREE.Curve();
  curve.getPoint = (u, p = new THREE.Vector3()) => p.set(radius * Math.cos(u * TAU), 0, radius * Math.sin(u * TAU));
  return curve;
}

function tilted(group, ring) {
  group.rotation.set(ring.x, 0, ring.z, 'ZXY');
  group.position.y = ring.y;
  return group;
}

function spunGold(root, uniforms, segs) {
  rings.forEach((ring, i) => {
    const plane = tilted(new THREE.Group(), ring);
    root.add(plane);
    ring.lanes.forEach((r, k) => {
      const arc = shaderMesh(new THREE.TubeGeometry(circle(r), segs, k ? .0035 : .005, 6, true), `
        varying float vArc,vVisibility;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          float behind=1.-smoothstep(-1.3,.1,p.z-modelViewMatrix[3].z);
          float y=(modelMatrix*vec4(position,1.)).y;
          vVisibility=1.-.97*behind*(1.-smoothstep(.25,.93,abs(p.x)/max(.2,(4.25-y)*.305)));
          vArc=uv.x;
          gl_Position=projectionMatrix*p;
        }`, `
        ${common}
        varying float vArc,vVisibility;
        uniform float uRate,uOffset;
        void main(){
          float dist=fract((uTime*uRate+uOffset-vArc)*sign(uRate));
          float head=exp(-min(dist,1.-dist)*410.);
          float trail=exp(-dist*27.);
          vec3 c=vec3(1.,.56,.14)*(.78+trail*2.)+vec3(6.,4.4,2.8)*head;
          float a=vVisibility*smoothstep(.36,.9,uIgnite)*(1.-smoothstep(0.,.52,uBurst))*uDim;
          gl_FragColor=vec4(c,a);
        }`, { ...uniforms, uRate: uniform((i ? -1 : 1) * (.109 + .035 * k)), uOffset: uniform(.46 * k + .15 * i) }, additive);
      plane.add(arc);
    });
  });
}

function jewels(root, random, mobile) {
  const sphere = new THREE.SphereGeometry(1, mobile ? 24 : 40, mobile ? 16 : 28);
  const finishes = [
    { color: 0xffcd71, metalness: .96, roughness: .13 },
    { color: 0xfff5e3, metalness: .95, roughness: .11 },
    { color: 0x372517, metalness: .12, roughness: .04, clearcoat: 1, clearcoatRoughness: .03 }
  ].map(params => new THREE.MeshPhysicalMaterial({ ...params, envMapIntensity: 1.22 }));
  const items = Array.from({ length: 20 }, (_, i) => {
    const planet = i < 8, hero = i === 0 || i === 5, ring = rings[i % 2];
    const mesh = new THREE.Mesh(sphere, finishes[i % 3]);
    const size = hero ? .195 : planet ? .078 + random() * .06 : .061 + random() * .054;
    if (hero) {
      for (const r of [1.52, 1.69]) {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(r, .035, 8, mobile ? 56 : 96), finishes[0]);
        halo.rotation.set(1.21, -.3, i === 0 ? .45 : -.55, 'ZXY');
        mesh.add(halo);
      }
    }
    root.add(mesh);
    const h = (i - 7) / 14;
    const phase = planet ? Math.floor(i / 2) * TAU / 4 + (i % 2) * .66 - 1.23 : GOLDEN * i;
    const radius = planet ? ring.lanes[i % 4 < 2 ? 1 : 0] : (1 - h) * 2.47;
    const tilt = new THREE.Euler(ring.x, 0, ring.z, 'ZXY');
    const end = v3([Math.cos(phase) * (7 + random() * 4), (random() - .5) * 17, -random() * 8]);
    return (time, spin, ignite, burst) => {
      const angle = planet ? phase + time * (i % 2 ? -.31 : .295) : phase + spin;
      const p = mesh.position.set(radius * Math.cos(angle), 0, radius * Math.sin(angle));
      if (planet) { p.applyEuler(tilt); p.y += ring.y; }
      else p.y = h * 7.66 - 3.53;
      p.lerp(end, burst).applyAxisAngle(THREE.Object3D.DEFAULT_UP, burst * (1 - burst) * 5);
      const grow = smooth(ignite, planet ? .41 : h - .08, planet ? .9 : h + .07);
      mesh.scale.setScalar(size * grow * (1 - .8 * burst));
      mesh.visible = grow > .001;
      mesh.rotation.y = .22 * Math.sin(time + phase);
    };
  });
  return (t, spin, ignition, burst, dim) => {
    for (const m of finishes) m.envMapIntensity = 1.22 * dim;
    for (const update of items) update(t, spin, ignition, burst);
  };
}

function starGeometry() {
  const verts = [];
  const rim = (i, s, z) => {
    const a = i * Math.PI / 5;
    const r = (i % 2 ? .183 : .403) * s;
    return [Math.sin(a) * r, Math.cos(a) * r, z];
  };
  for (let i = 0; i < 10; i++) {
    for (const side of [1, -1]) {
      const j = side > 0 ? i + 1 : i, k = side > 0 ? i : i + 1;
      const a = rim(j, .923, side * .034), b = rim(k, .923, side * .034);
      const c = rim(j, 1, 0), d = rim(k, 1, 0);
      verts.push(0, 0, .164 * side, ...a, ...b, ...a, ...c, ...b, ...b, ...c, ...d);
    }
  }
  const geometry = geometryOf({ position: [verts, 3] });
  geometry.computeVertexNormals();
  return geometry;
}

function topper(root, uniforms) {
  const star = new THREE.Group();
  star.position.y = 4.48;
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffce61, metalness: .89, roughness: .155, emissive: 0xff9d25, emissiveIntensity: .35, flatShading: true
  });
  const gem = new THREE.Mesh(starGeometry(), material);
  const flare = shaderMesh(new THREE.PlaneGeometry(2.05, 2.05), `
    varying vec2 vUv;
    void main(){
      vUv=uv;
      vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
      center.xy+=position.xy*length(modelMatrix[0].xyz);
      center.z+=.24;
      gl_Position=projectionMatrix*center;
    }`, `
    ${common}
    varying vec2 vUv;
    float ray(vec2 p,float w){
      return exp(-abs(p.x*p.y)*w)*pow(max(0.,1.-length(p)),3.5);
    }
    void main(){
      vec2 p=2.*vUv-1.;
      float s=ray(p,640.)+.40*ray(rotate2(.7854)*p*1.55,420.);
      float a=.16*exp(-length(p)*7.5)+s*(.54+.16*sin(3.2*uTime));
      gl_FragColor=vec4(vec3(1.65,1.12,.36),a*uDim);
    }`, uniforms, additive);
  star.add(gem, flare);
  root.add(star);
  return (t, ignite, burst, dim) => {
    const grow = smooth(ignite, .84, 1) * (1 - smooth(burst, 0, .48));
    star.visible = grow > .001;
    star.scale.setScalar(grow);
    gem.rotation.y = .67 * Math.sin((t - 4.25) * .95);
    material.emissiveIntensity = (.32 + .08 * Math.sin(t * 3)) * dim;
    material.envMapIntensity = 1.12 * dim;
  };
}

function events(root, uniforms, random, mobile) {
  const shock = shaderMesh(new THREE.PlaneGeometry(25, 25), uvVertex, `
    uniform float uShock;
    varying vec2 vUv;
    void main(){
      float r=25.*length(vUv-.5);
      float d=r-.1-11.*(1.-pow(1.-uShock,2.));
      float rim=exp(-abs(d)*57.)+.32*exp(-abs(d+.18)*80.);
      float glow=.22*exp(-abs(d)*4.);
      float fade=smoothstep(0.,.055,uShock)*(1.-smoothstep(.29,.98,uShock));
      gl_FragColor=vec4(vec3(2.8,1.43,.34)*(rim+glow),fade);
    }`, uniforms, additive);
  shock.position.y = .1;
  shock.rotation.x = -Math.PI / 2;
  root.add(shock);

  const shootCount = mobile ? 900 : 1500;
  const seeds = [];
  for (let i = 0; i < shootCount; i++) seeds.push(random() ** 1.42, random() - .5, random() - .5);
  const shooting = points(geometryOf({ position: [seeds, 3] }), `
    ${common}
    uniform float uShoot;
    varying vec3 vLight;
    void main(){
      float d=position.x;
      float x=uShoot*1.51-.15-d*.43;
      vec3 p=vec3(mix(-6.,6.,x),5.24-5.*pow(abs(x-.48),2.)-.39*x,.56+1.7*sin(x*3.14));
      p.xy+=position.yz*pow(d,1.8)*.55;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=uFocal*(.025+.08*exp(-d*102.)+.03*abs(position.y))*uSizeBoost/max(1.,-mv.z);
      vLight=vec3(1.34,.73,.23)*exp(-d*4.)*smoothstep(.0,.095,uShoot)*(1.-smoothstep(.79,1.,uShoot));
    }`, pineFragment, uniforms);
  root.add(shooting);

  const swipeCount = mobile ? 950 : 1650;
  const swipeSeeds = [];
  for (let i = 0; i < swipeCount; i++) swipeSeeds.push(random() ** 1.18, random() - .5, random() - .5);
  const swipeDust = points(geometryOf({ position: [swipeSeeds, 3] }), `
    ${common}
    uniform float uSwipe,uSwipeDir,uSwipeY;
    varying vec3 vLight;
    void main(){
      float d=position.x;
      float head=uSwipe*1.42-.14;
      float u=head-d*.62;
      float dir=uSwipeDir;
      float x=mix(5.4,-5.4,u)*dir;
      float arc=sin(clamp(u,0.,1.)*3.14159);
      float y=uSwipeY+arc*.78+.22*sin(u*6.283)+position.y*(.04+1.45*pow(d,1.15));
      float z=6.2+arc*2.2+position.z*(.15+1.1*pow(d,1.25));
      vec4 mv=viewMatrix*vec4(x,y,z,1.);
      gl_Position=projectionMatrix*mv;
      float inRange=smoothstep(-.08,.08,u)*(1.-smoothstep(.92,1.08,u));
      float env=smoothstep(0.,.10,uSwipe)*(1.-smoothstep(.80,1.,uSwipe));
      float taper=smoothstep(0.,.06,d);
      float core=(exp(-d*9.)*1.25+exp(-d*2.8)*.75)*mix(.45,1.,taper);
      gl_PointSize=clamp(uFocal*(.012+.042*exp(-d*26.)+.020*abs(position.y))*uSizeBoost/max(1.,-mv.z),1.4,36.);
      vec3 col=mix(vec3(1.10,.70,.24),vec3(1.45,1.25,.82),exp(-d*7.));
      vLight=col*core*env*inRange;
    }`, pineFragment, uniforms);

  const swipeArc = shaderMesh(new THREE.PlaneGeometry(16.0, 4.6), uvVertex, `
    uniform float uSwipe,uSwipeDir;
    varying vec2 vUv;
    void main(){
      float u=uSwipeDir>0. ? (1.-vUv.x) : vUv.x;
      float head=uSwipe*1.42-.14;
      float dist=head-u;
      float trail=smoothstep(-.09,.04,dist)*exp(-max(0.,dist)*5.2)+exp(-dist*dist*240.)*.55;
      float curve=(vUv.y-.5)-.13*sin(vUv.x*3.14159)-.03*sin(vUv.x*6.283);
      float beam=exp(-curve*curve*1400.)*1.1+exp(-curve*curve*260.)*.18;
      float edgeX=smoothstep(0.,.14,vUv.x)*smoothstep(1.,.86,vUv.x);
      float edgeY=smoothstep(0.,.25,vUv.y)*smoothstep(1.,.75,vUv.y);
      float env=smoothstep(0.,.10,uSwipe)*(1.-smoothstep(.78,1.,uSwipe));
      vec3 col=mix(vec3(1.05,.68,.22),vec3(1.65,1.38,.86),exp(-dist*dist*90.));
      gl_FragColor=vec4(col*beam*trail,edgeX*edgeY*env*.52);
    }`, uniforms, { ...additive, depthTest: false });
  swipeArc.renderOrder = 5;

  return (a, b, swipe) => {
    shock.visible = a > 0 && a < 1;
    shooting.visible = b > 0 && b < 1;
    const sw = swipe?.progress ?? 0;
    swipeDust.visible = sw > 0 && sw < 1;
    swipeArc.visible = sw > 0 && sw < 1;
    return { swipeArc, swipeDust };
  };
}

// 纸张纹理模板：初始化时生成一次，大幅提升移动端实时换图/改字响应速度
function pageCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeMap(canvas, anisotropy) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, anisotropy || 1);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  return map;
}

function rule(c, x1, y1, x2, y2, w = 2) {
  c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}

function emblem(c, x, y, r, wide = 1) {
  c.save(); c.translate(x, y); c.scale(wide, 1);
  c.beginPath(); c.moveTo(0, -r);
  for (let i = 0; i < 4; i++) {
    c.bezierCurveTo(r * .07, -r * .23, r * .23, -r * .07, r, 0);
    c.rotate(Math.PI / 2);
  }
  c.fill(); c.restore();
}

function buildCottonBase(width, height, random, letter) {
  const canvas = pageCanvas(width, height);
  const c = canvas.getContext('2d');
  const s = width / 1600;
  c.fillStyle = letter ? '#FCF8F0' : '#FBF7EF';
  c.fillRect(0, 0, width, height);
  // Subtle warm vignette + paper grain fibers
  const vg = c.createRadialGradient(width * .5, height * .45, width * .12, width * .5, height * .5, height * .72);
  vg.addColorStop(0, 'rgba(255,253,247,0.18)');
  vg.addColorStop(1, 'rgba(182,140,78,0.09)');
  c.fillStyle = vg;
  c.fillRect(0, 0, width, height);

  c.strokeStyle = 'rgba(125,83,23,.052)';
  c.lineWidth = Math.max(0.8, s);
  c.beginPath();
  const fibers = Math.round(9000 * s);
  for (let i = 0; i < fibers; i++) {
    const x = random() * width, y = random() * height;
    c.moveTo(x, y); c.lineTo(x + (random() * 11 - 5) * s, y + (random() * 9 - 5) * s);
  }
  c.stroke();

  c.save();
  c.scale(s, s);
  const w = 1600, h = height / s;
  const gold = c.createLinearGradient(0, 0, w, h);
  ['#82501e', '#d7ab55', '#a9762b', '#e3be74', '#9b671f', '#deb565', '#9e7236']
    .forEach((st, i) => gold.addColorStop(i / 6, st));
  c.fillStyle = c.strokeStyle = gold;
  c.lineWidth = 4; c.strokeRect(43, 43, w - 86, h - 86);
  c.lineWidth = 1.8; c.strokeRect(57, 57, w - 114, h - 114);
  for (let i = 0; i < 4; i++) {
    c.save(); c.translate(i % 2 ? w : 0, i > 1 ? h : 0); c.scale(i % 2 ? -1 : 1, i > 1 ? -1 : 1);
    c.fillStyle = '#b88a3c'; c.strokeStyle = '#b88a3c';
    rule(c, 44, 94, 94, 44, 2.5);
    emblem(c, 70, 70, 21);
    if (letter) {
      c.beginPath(); c.moveTo(57, 210); c.lineTo(80, 187); c.lineTo(80, 123);
      c.lineTo(123, 80); c.lineTo(187, 80); c.lineTo(210, 57); c.stroke();
      emblem(c, 106, 106, 17);
    }
    c.restore();
  }
  c.restore();
  return canvas;
}

function ornament(c, y, r) {
  const gold = c.createLinearGradient(412, 0, 1188, 0);
  ['#efd9b0', '#bd8730', '#aa7119', '#bd8730', '#efd9b0'].forEach((s, i) => gold.addColorStop(i / 4, s));
  c.fillStyle = c.strokeStyle = gold;
  rule(c, 412, y, 800 - 2 * r, y, 2.5); rule(c, 800 + 2 * r, y, 1188, y, 2.5);
  emblem(c, 800, y, r, .78);
  for (const side of [-1, 1]) emblem(c, 800 + side * 1.6 * r, y, r * .28);
}

function wrapTextLines(c, text, maxW, maxLines) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return [];
  const chars = Array.from(cleaned);
  const out = [];
  let row = '';
  for (const ch of chars) {
    if (ch === '\n') {
      out.push(row); row = '';
      if (out.length >= maxLines) break;
      continue;
    }
    if (row && c.measureText(row + ch).width > maxW) {
      out.push(row); row = ch;
      if (out.length >= maxLines) break;
    } else {
      row += ch;
    }
  }
  if (row && out.length < maxLines) out.push(row);
  if (out.length === maxLines && out.join('').length < cleaned.replace(/\n/g, '').length) {
    out[maxLines - 1] = out[maxLines - 1].slice(0, -1) + '…';
  }
  return out;
}

function printCard(canvas, baseCanvas, image, caption, index, total) {
  const c = canvas.getContext('2d');
  const s = canvas.width / 1600;
  c.drawImage(baseCanvas, 0, 0, canvas.width, canvas.height);
  c.save();
  c.scale(s, s);
  const x = 104, y = 138, w = 1392, h = 928;
  c.fillStyle = 'rgba(102,68,34,.18)'; c.fillRect(x - 4, y - 4, w + 8, h + 8);
  c.fillStyle = '#f5ebd8'; c.fillRect(x, y, w, h);

  if (image && (image.naturalWidth || image.width)) {
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    const imgRatio = iw / ih;
    const boxRatio = w / h;
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    if (Math.abs(imgRatio - boxRatio) < 0.22) {
      const scale = Math.max(w / iw, h / ih);
      const dw = iw * scale, dh = ih * scale;
      c.drawImage(image, x + (w - dw) * .5, y + (h - dh) * .5, dw, dh);
    } else {
      // Portrait or ultra-wide: gallery mat with delicate inner hairline gold frame so faces are never clipped
      const mat = c.createLinearGradient(x, y, x + w, y + h);
      mat.addColorStop(0, '#f4e7d0');
      mat.addColorStop(.5, '#fbf4e7');
      mat.addColorStop(1, '#f0dfc4');
      c.fillStyle = mat;
      c.fillRect(x, y, w, h);
      const pad = 26;
      const scale = Math.min((w - pad * 2) / iw, (h - pad * 2) / ih);
      const dw = iw * scale, dh = ih * scale;
      const dx = x + (w - dw) * .5, dy = y + (h - dh) * .5;
      c.shadowColor = 'rgba(42,24,10,.25)'; c.shadowBlur = 16; c.shadowOffsetY = 5;
      c.drawImage(image, dx, dy, dw, dh);
      c.shadowColor = 'transparent';
      c.strokeStyle = 'rgba(168,124,54,.45)'; c.lineWidth = 2;
      c.strokeRect(dx, dy, dw, dh);
    }
    c.restore();
  }

  c.strokeStyle = '#57391d8c'; c.lineWidth = 1; c.strokeRect(x + .5, y + .5, w - 1, h - 1);
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.shadowColor = 'rgba(35,19,7,.54)'; c.shadowBlur = 8; c.shadowOffsetY = 3;
  c.strokeStyle = '#482f19'; c.lineWidth = 5; c.strokeRect(x - 2, y - 2, w + 4, h + 4); c.restore();

  ornament(c, 1232, 39);

  const text = String(caption || '').trim();
  if (text) {
    c.fillStyle = '#251E18'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const len = Array.from(text).length;
    const fontSize = len <= 14 ? 86 : len <= 22 ? 70 : len <= 36 ? 58 : 48;
    c.font = `600 ${fontSize}px ${SERIF}`;
    const lines = wrapTextLines(c, text, 1340, 2);
    const step = fontSize * 1.38;
    const baseY = lines.length > 1 ? 1428 : 1448;
    lines.forEach((ln, idx) => {
      c.fillText(ln, 800, baseY + (idx - (lines.length - 1) / 2) * step, 1360);
    });
  }

  c.fillStyle = '#ab7b32';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `500 50px ${SERIF}`;
  const label = `${index + 1} / ${Math.max(1, total)}`;
  c.fillText(label, 800, 1744);
  for (const ex of [658, 942]) emblem(c, ex, 1742, 10);
  c.restore();
}

function printLetter(paperCanvas, inkCanvas, baseCanvas, { to = '', text = '', from = '' } = {}) {
  const pc = paperCanvas.getContext('2d');
  const ic = inkCanvas.getContext('2d');
  const s = paperCanvas.width / 1600;
  pc.drawImage(baseCanvas, 0, 0, paperCanvas.width, paperCanvas.height);
  ic.clearRect(0, 0, inkCanvas.width, inkCanvas.height);

  pc.save(); pc.scale(s, s);
  ornament(pc, 200, 62);
  pc.restore();

  ic.save(); ic.scale(s, s);
  ic.strokeStyle = '#bf9754';
  if (from) rule(ic, 1115, 1744, 1402, 1744, 2.5);
  ic.fillStyle = '#251e18';
  ic.textBaseline = 'middle';
  ic.textAlign = 'left';
  ic.font = `600 96px ${SERIF}`;
  ic.fillText(`亲爱的${to || '你'}，`, 174, 410, 1260);

  ic.font = `500 76px ${SERIF}`;
  const bodyLines = wrapTextLines(ic, text, 1240, 8);
  const startY = 610;
  const gap = bodyLines.length > 5 ? 128 : 165;
  bodyLines.forEach((ln, i) => {
    ic.fillText(ln, 174, startY + i * gap, 1250);
  });

  if (from) {
    ic.textAlign = 'right';
    ic.font = `600 98px ${SERIF}`;
    ic.fillText(from, 1390, 1854, 1200);
  }
  ic.restore();
}

const faceFragment = `
varying vec2 vUv;
uniform sampler2D uPaper,uInk;
uniform float uAlpha,uSheen,uHighlight,uReveal;
void main(){
  vec3 base=texture2D(uPaper,vUv).rgb;
  vec2 q=vec2(vUv.x,1.-vUv.y);
  #ifdef LETTER
    vec4 ink=texture2D(uInk,vUv);
    float amount=smoothstep(0.,1.,(uReveal*1.25 - q.y*.95)*3.2);
    base=mix(base,ink.rgb,ink.a*amount);
  #endif
  float foil=smoothstep(.14,.46,base.r-base.b);
  #ifndef LETTER
    float photo=step(.065,q.x)*step(q.x,.935)*step(.070,q.y)*step(q.y,.541);
    foil*=1.-photo;
  #endif
  float pass=q.x*.78+.62*q.y-(2.15*uSheen-.35);
  float light=exp(-pass*pass*64.);
  vec3 gild=vec3(1.,.78,.38)*(light*.042+(light+exp(-abs(pass)*54.))*foil*.88);
  gl_FragColor=vec4(base+gild*(.30+.70*uHighlight),uAlpha);
  #include <colorspace_fragment>
}`;

function createStationeryMesh(scene, anisotropy, paperCanvas, inkCanvas, isLetter) {
  const [w, h, d] = isLetter ? [3.20, 4.30, .065] : [2.76, 3.40, .072];
  const group = new THREE.Group();
  const edge = new THREE.MeshStandardMaterial({
    color: 0xeebb60, roughness: .235, metalness: .94, transparent: true, envMapIntensity: 1.27
  });
  const slabGeo = new RoundedBoxGeometry(w, h, d, 3, .026);
  const slab = new THREE.Mesh(slabGeo, edge);
  const paperTex = makeMap(paperCanvas, anisotropy);
  const inkTex = inkCanvas ? makeMap(inkCanvas, anisotropy) : null;
  const uniforms = {
    uPaper: uniform(paperTex),
    uInk: uniform(inkTex),
    uSheen: uniform(0),
    uAlpha: uniform(1),
    uHighlight: uniform(1),
    uReveal: uniform(1)
  };
  const faceGeo = new THREE.PlaneGeometry(w - .031, h - .031);
  const face = shaderMesh(faceGeo, uvVertex, faceFragment,
    uniforms, { transparent: true, toneMapped: false, defines: isLetter ? { LETTER: 1 } : {} });
  face.position.z = d / 2 + .0015;
  const shadowGeo = new THREE.PlaneGeometry(w * 1.39, h * 1.33);
  const shadow = shaderMesh(shadowGeo, uvVertex, `
    uniform float uAlpha,uHighlight;
    varying vec2 vUv;
    void main(){
      vec2 edge=abs(vUv-.5)*vec2(1.39,1.33)-.49;
      float dist=length(max(edge,0.));
      float a=(1.-smoothstep(0.,.154,dist))*(.29+.17*uHighlight);
      gl_FragColor=vec4(mix(vec3(.02,.009,.001),vec3(.45,.245,.046),uHighlight*.69),a*uAlpha);
    }`, uniforms, { transparent: true, toneMapped: false, depthWrite: false });
  shadow.position.set(0, -.045, -.10);
  shadow.renderOrder = -2; face.renderOrder = 1;
  group.add(shadow, slab, face);
  group.visible = false;
  scene.add(group);

  const setState = state => {
    group.visible = !!state?.visible;
    if (!group.visible) return;
    group.position.fromArray(state.pos);
    group.rotation.fromArray(state.rot);
    group.scale.setScalar(state.scale);
    const alpha = state.opacity ?? 1;
    edge.opacity = uniforms.uAlpha.value = alpha;
    uniforms.uHighlight.value = state.highlight ?? 1;
    uniforms.uSheen.value = state.sheenPhase ?? -1;
    uniforms.uReveal.value = state.revealProgress ?? 1;
  };
  const dispose = () => {
    scene.remove(group);
    slabGeo.dispose(); edge.dispose();
    faceGeo.dispose(); face.material.dispose();
    shadowGeo.dispose(); shadow.material.dispose();
    paperTex.dispose();
    if (inkTex) inkTex.dispose();
  };
  const markUpdated = () => {
    paperTex.needsUpdate = true;
    if (inkTex) inkTex.needsUpdate = true;
  };
  return { setState, dispose, markUpdated, group };
}

export function computeFraming(eyeArr, targetArr, aspect, fov = 46) {
  const eye = Array.isArray(eyeArr) ? new THREE.Vector3(...eyeArr) : eyeArr;
  const target = Array.isArray(targetArr) ? new THREE.Vector3(...targetArr) : targetArr;
  const basis = new THREE.Matrix4().lookAt(eye, target, UP);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  const tangent = 2 * Math.tan(fov * DEG / 2);
  return (x, y, depth, width, physicalWidth, euler) => {
    const h = tangent * depth;
    const pos = new THREE.Vector3((x - .5) * aspect * h, (.5 - y) * h, -depth)
      .applyQuaternion(q).add(eye);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler));
    const rot = new THREE.Euler().setFromQuaternion(rotation.premultiply(q)).toArray().slice(0, 3);
    return { pos: pos.toArray(), rot, scale: width * aspect * h / physicalWidth };
  };
}

function drawDiamondHud(c, x, y, r) {
  c.beginPath();
  c.moveTo(x, y - r);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    c.quadraticCurveTo(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  c.fill();
}

export class WebHudLayer {
  constructor(width = 1080, height = 1920) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    this.camera.position.z = 1;
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.generateMipmaps = false;
    this.map.minFilter = THREE.LinearFilter;
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ map: this.map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
    );
    this.scene.add(this.quad);
    this.key = '';
  }
  update({ topText = '', topAlpha = 0, bottomText = '', bottomAlpha = 0, topY = 0.118, bottomY = 0.775 } = {}) {
    const key = `${topText}|${topAlpha.toFixed(2)}|${bottomText}|${bottomAlpha.toFixed(2)}|${topY.toFixed(3)}|${bottomY.toFixed(3)}`;
    if (this.key === key) return;
    this.key = key;
    const showTop = Boolean(topText && topAlpha > 0.01);
    const showBottom = Boolean(bottomText && bottomAlpha > 0.01);
    this.quad.visible = showTop || showBottom;
    if (!this.quad.visible) return;
    const W = this.canvas.width, H = this.canvas.height;
    const c = this.ctx;
    c.clearRect(0, 0, W, H);
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    if (showTop) {
      c.save();
      c.translate(W * .5, H * topY);
      c.globalAlpha = THREE.MathUtils.clamp(topAlpha, 0, 1);
      c.fillStyle = '#ffdf9e';
      c.shadowColor = 'rgba(8, 10, 18, 0.85)';
      c.shadowBlur = 18;
      let fontSize = 54;
      c.font = `600 ${fontSize}px ${SERIF}`;
      const maxTextW = W * .68;
      const measured = c.measureText(topText).width;
      if (measured > maxTextW) {
        fontSize = Math.max(30, Math.floor(fontSize * maxTextW / measured));
        c.font = `600 ${fontSize}px ${SERIF}`;
      }
      const tw = Math.min(maxTextW, c.measureText(topText).width);
      c.fillText(topText, 0, 0, maxTextW);
      c.shadowBlur = 0;
      const sideStart = Math.min(W * .42, tw * .5 + 26);
      const lineLen = Math.max(32, Math.min(130, W * .46 - sideStart));
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        drawDiamondHud(c, sideStart, 0, 10);
        const fade = c.createLinearGradient(sideStart + 14, 0, sideStart + 14 + lineLen, 0);
        fade.addColorStop(0, '#f7d692');
        fade.addColorStop(1, 'rgba(217,165,81,0)');
        c.fillStyle = fade;
        c.fillRect(sideStart + 16, -1, lineLen, 2);
        c.restore();
      }
      c.restore();
    }

    if (showBottom) {
      c.save();
      c.translate(W * .5, H * bottomY);
      c.globalAlpha = THREE.MathUtils.clamp(bottomAlpha, 0, 1);
      let fontSize = 36;
      c.font = `500 ${fontSize}px ${SERIF}`;
      const maxW = W * .78;
      const measured = c.measureText(bottomText).width;
      if (measured > maxW) {
        fontSize = Math.max(24, Math.floor(fontSize * maxW / measured));
        c.font = `500 ${fontSize}px ${SERIF}`;
      }
      const pw = Math.min(W * .88, c.measureText(bottomText).width + 92);
      const ph = 78;
      c.beginPath();
      if (c.roundRect) c.roundRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
      else c.rect(-pw / 2, -ph / 2, pw, ph);
      c.fillStyle = 'rgba(8,10,18,.74)';
      c.fill();
      const grad = c.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
      ['#8f622c', '#f5d796', '#a8783c', '#f5d796', '#8f622c'].forEach((s, i) => grad.addColorStop(i / 4, s));
      c.strokeStyle = grad;
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = '#ffebbf';
      c.fillText(bottomText, 0, 1, maxW);
      c.restore();
    }
    this.map.needsUpdate = true;
  }
  dispose() {
    this.map.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

export function detectTier() {
  const ua = navigator.userAgent || '';
  const mobileUA = /Android|iPhone|iPad|iPod|MicroMessenger|Mobile/i.test(ua);
  const narrow = typeof window !== 'undefined' && Math.min(window.innerWidth || 999, window.innerHeight || 999) <= 768;
  return (mobileUA || narrow) ? 'mobile' : 'desktop';
}

export function isWebGLAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

export class ObsidianGoldTreeEngine {
  constructor(canvas, options = {}) {
    this.options = options;
    this.tier = options.tier || detectTier();
    this.isMobile = this.tier === 'mobile';
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobile,
      preserveDrawingBuffer: true,
      powerPreference: this.isMobile ? 'default' : 'high-performance'
    });
    const r = this.renderer;
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    this.camera = new THREE.PerspectiveCamera(options.fov ?? 46, 9 / 16, .08, 100);
    this.bloomScene = new THREE.Scene();
    this.crispScene = new THREE.Scene();
    this.hud = options.hud || new WebHudLayer();
    this.hudScene = this.hud.scene;
    this.hudCamera = this.hud.camera;
    this.cardEntries = [];
    this.letterEntry = null;
    this.useBloom = false;
  }

  init({ width = 720, height = 1280 } = {}) {
    const random = randomStream(this.options.seed ?? 0x71571ee);
    const renderer = this.renderer;
    const gl = this.getGL();
    const isWebGL2 = renderer.capabilities.isWebGL2;
    const hasHalfFloat = isWebGL2
      ? !!gl.getExtension('EXT_color_buffer_float')
      : !!gl.getExtension('EXT_color_buffer_half_float');

    // Desktop uses selective UnrealBloomPass with HalfFloat; Mobile uses bloom if HalfFloat supported else crisp direct render
    const wantBloom = this.options.bloom !== false && hasHalfFloat;
    this.useBloom = false;
    if (wantBloom) {
      try {
        const samples = (!this.isMobile && isWebGL2) ? 2 : 0;
        const target = new THREE.WebGLRenderTarget(width, height, {
          samples,
          type: THREE.HalfFloatType
        });
        this.composer = new EffectComposer(renderer, target);
        this.composer.addPass(new RenderPass(this.bloomScene, this.camera));
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(Math.round(width * (this.isMobile ? .5 : .75)), Math.round(height * (this.isMobile ? .5 : .75))),
          this.isMobile ? .42 : .48,
          .35,
          .76
        );
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(new OutputPass());
        this.useBloom = true;
      } catch {
        this.composer = null;
        this.useBloom = false;
      }
    }
    if (!this.useBloom) {
      renderer.toneMappingExposure = 1.22;
    }

    const densityScale = this.isMobile ? 0.34 : 0.72;
    const sizeBoost = this.isMobile ? 1.28 : 1.06;
    const u = this.uniforms = {
      uTime: uniform(0), uIgnite: uniform(1), uVortex: uniform(0), uBurst: uniform(0),
      uDim: uniform(1), uSpin: uniform(0), uFocal: uniform(1), uShock: uniform(0), uShoot: uniform(0),
      uSwipe: uniform(0), uSwipeDir: uniform(1), uSwipeY: uniform(.35),
      uSizeBoost: uniform(sizeBoost)
    };
    this.resize(width, height);
    this.env = studio(renderer);
    this.bloomScene.environment = this.crispScene.environment = this.env.texture;

    const sky = shaderMesh(new THREE.PlaneGeometry(2, 2), fullVertex, skyFragment, u, { depthWrite: false, depthTest: false });
    sky.renderOrder = -100;
    const stage = shaderMesh(new THREE.CircleGeometry(11.5, this.isMobile ? 72 : 128), uvVertex, stageFragment, u, { ...additive, side: THREE.DoubleSide });
    stage.rotation.x = -Math.PI / 2;
    stage.position.y = -3.72;
    const root = this.tree = new THREE.Group();
    this.bloomScene.add(
      sky,
      atmosphere(random, u, false, this.isMobile ? 0.45 : 0.85),
      atmosphere(random, u, true, this.isMobile ? 0.42 : 0.80),
      root
    );
    root.add(stage, pine(random, u, densityScale));
    spunGold(root, u, this.isMobile ? 160 : 280);
    this.setJewels = jewels(root, random, this.isMobile);
    this.setStar = topper(root, u);
    this.setEvents = events(root, u, random, this.isMobile);
    const { swipeArc, swipeDust } = this.setEvents(0, 0, { progress: 0 });
    this.swipeArc = swipeArc;
    swipeDust.material.depthTest = false;
    swipeDust.renderOrder = 6;
    this.crispScene.add(swipeArc, swipeDust);

    // Pre-build reusable cotton-paper templates once
    this.cardW = this.isMobile ? 768 : 1024;
    this.cardH = Math.round(this.cardW * 1970 / 1600);
    this.letterW = this.isMobile ? 768 : 1024;
    this.letterH = Math.round(this.letterW * 2150 / 1600);
    this.cardPaperBase = buildCottonBase(this.cardW, this.cardH, random, false);
    this.letterPaperBase = buildCottonBase(this.letterW, this.letterH, random, true);
    this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // Pre-create 3D letter mesh
    this.letterPaperCanvas = pageCanvas(this.letterW, this.letterH);
    this.letterInkCanvas = pageCanvas(this.letterW, this.letterH);
    printLetter(this.letterPaperCanvas, this.letterInkCanvas, this.letterPaperBase, {});
    this.letterEntry = createStationeryMesh(this.crispScene, this.maxAnisotropy, this.letterPaperCanvas, this.letterInkCanvas, true);

    this.setSceneState({});
    return this;
  }

  updatePhotos(photos = [], fallbackTitle = '') {
    for (const entry of this.cardEntries) entry.dispose();
    this.cardEntries = [];
    const total = photos.length;
    for (let i = 0; i < total; i++) {
      const p = photos[i];
      const canvas = pageCanvas(this.cardW, this.cardH);
      printCard(canvas, this.cardPaperBase, p.image, p.caption || fallbackTitle || '', i, total);
      const entry = createStationeryMesh(this.crispScene, this.maxAnisotropy, canvas, null, false);
      entry.canvas = canvas;
      this.cardEntries.push(entry);
    }
  }

  updateSinglePhotoCaption(index, photo, fallbackTitle = '') {
    const entry = this.cardEntries[index];
    if (!entry) return;
    printCard(entry.canvas, this.cardPaperBase, photo.image, photo.caption || fallbackTitle || '', index, this.cardEntries.length);
    entry.markUpdated();
  }

  updateLetter({ to = '', text = '', from = '' } = {}) {
    if (!this.letterEntry) return;
    printLetter(this.letterPaperCanvas, this.letterInkCanvas, this.letterPaperBase, { to, text, from });
    this.letterEntry.markUpdated();
  }

  static computeSwipeDeckCards({
    activeIndex = 0, nextIndex = activeIndex, transition = 0,
    enterProgress = 1, exitProgress = 0, direction = 1, time = 0, zoomBoost = 0,
    cardCount = 3, physicalWidth = 2.76
  }, place) {
    const smooth01 = v => { const x = THREE.MathUtils.clamp(v, 0, 1); return x * x * (3 - 2 * x); };
    const tr = smooth01(transition);
    const enter = smooth01(enterProgress);
    const exit = smooth01(exitProgress);
    const breath = Math.sin(time * 2.15 - .5);
    const cards = [];
    for (let i = 0; i < cardCount; i++) {
      const isOutgoing = tr > 0 && i === activeIndex && nextIndex !== activeIndex;
      const isIncoming = tr > 0 && i === nextIndex && nextIndex !== activeIndex;
      const isCurrent = (tr === 0 && i === activeIndex);
      if (!isCurrent && !isOutgoing && !isIncoming) {
        cards.push({ visible: false, opacity: 0, highlight: 0, sheenPhase: -1, pos: [0, 0, -30], rot: [0, 0, 0], scale: .001 });
        continue;
      }
      const centerW = .720 + .118 * zoomBoost + .006 * breath;
      const centerD = 7.42 - .72 * zoomBoost + .10 * breath;
      const centerX = .500 + .004 * breath * (1 - .6 * zoomBoost);
      const centerY = .492 - .006 * zoomBoost + .005 * Math.sin(time * 1.75) * (1 - .5 * zoomBoost);
      let x = centerX, y = centerY, d = centerD, w = centerW;
      let rx = -.024 * Math.cos(time * 1.9) * (1 - .7 * zoomBoost);
      let ry = .068 * breath * (1 - .75 * zoomBoost);
      let rz = .010 * breath * (1 - .8 * zoomBoost);
      let opacity = 1, highlight = 1, sheenPhase = (time * .46) % 1.8 - .2;
      if (isCurrent) {
        const inv = 1 - enter;
        x = mix(centerX, centerX - .03, inv) + .08 * exit;
        y = mix(centerY, .485, inv) - .05 * exit;
        d = mix(centerD, 16.5, inv) + 6.8 * exit;
        w = mix(centerW, .18, inv) * (1 - .48 * exit);
        rx = mix(rx, .44, inv) + .22 * exit;
        ry = mix(ry, -.92, inv) + 1.18 * exit;
        rz = mix(rz, -.18, inv) + .16 * exit;
        opacity = smooth01(enter / .62) * (1 - smooth01((exit - .18) / .82));
        sheenPhase = exit > 0 ? exit : ((time * .52) % 1.75 - .25);
      } else if (isOutgoing) {
        const p = tr;
        x = centerX - direction * (.78 * Math.pow(p, 1.18));
        y = centerY + .035 * Math.sin(p * Math.PI) - .045 * p;
        d = centerD + 5.6 * Math.pow(p, 1.12);
        w = centerW * (1 - .34 * p);
        rx = rx + .10 * p;
        ry = ry + direction * (.96 * Math.pow(p, .95));
        rz = rz + direction * (.14 * p);
        opacity = 1 - smooth01((p - .18) / .76);
        highlight = 1 - p;
        sheenPhase = .35 + p * .9;
      } else if (isIncoming) {
        const inv = 1 - tr;
        x = centerX + direction * (.80 * Math.pow(inv, 1.18));
        y = centerY + .038 * Math.sin(inv * Math.PI) + .02 * inv;
        d = centerD + 5.4 * Math.pow(inv, 1.12);
        w = centerW * (1 - .32 * inv);
        rx = rx - .08 * inv;
        ry = ry - direction * (1.02 * Math.pow(inv, .95));
        rz = rz - direction * (.12 * inv);
        opacity = smooth01((tr - .10) / .68);
        highlight = tr;
        sheenPhase = tr * 1.15 - .15;
      }
      cards.push({ visible: opacity > .001, opacity, highlight, sheenPhase, ...place(x, y, d, w, physicalWidth, [rx, ry, rz]) });
    }
    return cards;
  }

  setSceneState({
    time = 0, igniteProgress = 1, vortexFactor = 0, explodeFactor = 0,
    cameraPos = [0, 1.4, 17], cameraTarget = [0, -.2, 0], treeDim = 1, treeOffsetZ = 0,
    shockwaveProgress = 0, shootingStarProgress = 0, swipeTrail = null, cards = [], letter = null, hud = null
  }) {
    const u = this.uniforms;
    this.camera.position.fromArray(cameraPos);
    this.camera.lookAt(...cameraTarget);
    this.tree.position.z = treeOffsetZ;
    const spin = time * .23 + .15 * Math.sin(time * .69);
    u.uTime.value = time; u.uIgnite.value = igniteProgress;
    u.uVortex.value = vortexFactor; u.uBurst.value = explodeFactor; u.uDim.value = treeDim;
    u.uSpin.value = spin;
    u.uShock.value = shockwaveProgress; u.uShoot.value = shootingStarProgress;
    const sw = swipeTrail?.progress ?? 0;
    u.uSwipe.value = sw;
    u.uSwipeDir.value = swipeTrail?.direction ?? 1;
    u.uSwipeY.value = swipeTrail?.y ?? .35;
    if (this.swipeArc) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.swipeArc.position.copy(this.camera.position).addScaledVector(dir, 10.2).addScaledVector(up, swipeTrail?.y ?? .42);
      this.swipeArc.quaternion.copy(this.camera.quaternion);
    }
    this.setJewels(time, spin, igniteProgress, explodeFactor, treeDim);
    this.setStar(time, igniteProgress, explodeFactor, treeDim);
    this.setEvents(shockwaveProgress, shootingStarProgress, swipeTrail);
    for (let i = 0; i < this.cardEntries.length; i++) {
      this.cardEntries[i].setState(cards[i]);
    }
    if (this.letterEntry) this.letterEntry.setState(letter);
    if (hud && this.hud) this.hud.update(hud);
  }

  render() {
    const r = this.renderer;
    if (this.useBloom && this.composer) {
      this.composer.render(0);
    } else {
      r.clear();
      r.render(this.bloomScene, this.camera);
    }
    r.autoClear = false;
    try {
      r.clearDepth();
      r.render(this.crispScene, this.camera);
      if (this.hudScene && this.hudCamera) {
        r.clearDepth();
        r.render(this.hudScene, this.hudCamera);
      }
    } finally {
      r.autoClear = true;
    }
  }

  resize(width, height) {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(w, h);
      if (this.bloomPass) {
        this.bloomPass.setSize(Math.round(w * (this.isMobile ? .5 : .75)), Math.round(h * (this.isMobile ? .5 : .75)));
      }
    }
    if (this.uniforms) {
      this.uniforms.uFocal.value = .5 * h * this.camera.projectionMatrix.elements[5];
    }
  }

  getGL() { return this.renderer.getContext(); }

  dispose() {
    for (const entry of this.cardEntries) entry.dispose();
    this.cardEntries = [];
    if (this.letterEntry) this.letterEntry.dispose();
    if (this.hud) this.hud.dispose();
    const resources = new Set();
    for (const scene of [this.bloomScene, this.crispScene]) scene.traverse(obj => {
      if (obj.geometry) resources.add(obj.geometry);
      if (obj.material) resources.add(obj.material);
      for (const u of Object.values(obj.material?.uniforms ?? {})) if (u.value?.isTexture) resources.add(u.value);
    });
    resources.forEach(resource => resource.dispose());
    this.env?.dispose();
    this.composer?.passes.forEach(pass => pass.dispose());
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

window.StarRing3D = {
  ObsidianGoldTreeEngine,
  WebHudLayer,
  computeFraming,
  detectTier,
  isWebGLAvailable
};

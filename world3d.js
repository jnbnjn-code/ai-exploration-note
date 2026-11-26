// P4의 가상 공간(World A / World B) — 코드로 만든 3D 장면.
// 제품의 화면 위치(nx, ny: 0~1)를 받아 장면이 반응합니다.
//   World A: 물 위의 반투명 꽃잎. 제품이 해의 위치를 움직이고, 가까운 꽃잎이 그쪽으로 펼쳐집니다.
//   World B: 해 질 녘의 길쭉한 잎. 제품이 등불이 되어 주변을 밝히고, 가까운 잎이 벌어집니다.
import * as THREE from "three";

const canvas = document.getElementById("world");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
camera.position.set(0, 2.3, 9.5);
camera.lookAt(0, 1.5, -6);

const c3 = (hex) => new THREE.Color(hex);

// ── 세계별 설정 (색, 형태, 반응 정도)
const WORLDS = {
  A: {
    zenith: c3("#6fb2e4"), horizon: c3("#e9f5fa"), deep: c3("#2d6c9c"), sunCol: c3("#fff4dc"), sun: 1.0,
    base: c3("#ee7d1f"), tip: c3("#ffe6c8"), vein: c3("#bd5a17"), stem: c3("#2f4f55"),
    veins: 13, back: 0.4, light: 0.3, lightCol: c3("#fff2d8"), lightR: 14,
    spread: [0.75, 1.25], cup: [0.3, 0.75], size: [1.1, 3.6], tall: 1, bloom: 0.45, lean: 0.5, count: 38, seed: 7,
  },
  B: {
    zenith: c3("#141a4a"), horizon: c3("#f0a892"), deep: c3("#0b1026"), sunCol: c3("#ffc9a8"), sun: 0.3, fixedSun: [0.25, 0.1], skyPow: 0.3,
    base: c3("#4a3aa6"), tip: c3("#86e6e0"), vein: c3("#1c1648"), stem: c3("#0f1430"),
    veins: 5, back: 0.12, light: 0.85, lightCol: c3("#ffe2b0"), lightR: 7,
    spread: [0.16, 0.3], cup: [0.05, 0.3], size: [1.6, 4.2], tall: 1.9, bloom: 1.6, lean: 0.8, count: 34, seed: 21,
  },
};

// ── 하늘
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uZenith: { value: c3("#fff") }, uHorizon: { value: c3("#fff") }, uSunDir: { value: new THREE.Vector3(0, 0.3, -1) }, uSunCol: { value: c3("#fff") }, uSun: { value: 1 }, uPow: { value: 0.5 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uZenith, uHorizon, uSunDir, uSunCol; uniform float uSun, uPow; varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir);
      vec3 col = mix(uHorizon, uZenith, pow(max(d.y, 0.0), uPow));
      float s = max(dot(d, uSunDir), 0.0);
      col += uSunCol * uSun * (pow(s, 1400.0) * 3.0 + pow(s, 160.0) * 0.35 + pow(s, 12.0) * 0.12);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat);
sky.renderOrder = -1;
scene.add(sky);

// ── 물
const waterMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uZenith: skyMat.uniforms.uZenith, uHorizon: skyMat.uniforms.uHorizon, uSunDir: skyMat.uniforms.uSunDir, uSunCol: skyMat.uniforms.uSunCol, uSun: skyMat.uniforms.uSun, uDeep: { value: c3("#000") }, uTime: { value: 0 }, uPow: skyMat.uniforms.uPow },
  vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `
    uniform vec3 uZenith, uHorizon, uSunDir, uSunCol, uDeep; uniform float uSun, uTime, uPow; varying vec3 vWorld;
    void main(){
      vec3 V = normalize(cameraPosition - vWorld);
      vec3 N = normalize(vec3(
        sin(vWorld.x * 2.6 + uTime * 0.8) * 0.018 + sin(vWorld.z * 1.3 + uTime * 0.5) * 0.02, 1.0,
        sin(vWorld.z * 3.4 - uTime * 0.9) * 0.03 + sin(vWorld.x * 0.9 + vWorld.z * 0.7 + uTime * 0.4) * 0.02));
      float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);
      vec3 R = reflect(-V, N);
      vec3 skyc = mix(uHorizon, uZenith, pow(max(R.y, 0.0), uPow));
      float s = max(dot(R, uSunDir), 0.0);
      vec3 col = mix(uDeep, skyc, 0.3 + 0.7 * fres) + uSunCol * uSun * (pow(s, 700.0) * 4.0 + pow(s, 90.0) * 0.22);
      gl_FragColor = vec4(col, mix(0.58, 0.97, fres));
    }`,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), waterMat);
water.renderOrder = 1;
scene.add(water);

// ── 꽃잎(부채꼴) : 평면을 정점 셰이더에서 부채 모양으로 펼치고 오목하게 말아 줍니다
const fanGeo = new THREE.PlaneGeometry(1, 1, 36, 22);
const FAN_VERT = `
  uniform float uSpread, uCup, uTime, uPhase; varying vec2 vUv; varying vec3 vWorld; varying float vDepth;
  void main(){
    vUv = uv;
    float x = (uv.x - 0.5) * 2.0;
    float a = x * uSpread;
    float r = uv.y * (1.0 - 0.2 * x * x + 0.035 * sin(uv.x * 44.0));
    vec3 p = vec3(sin(a) * r, cos(a) * r, 0.0);
    float curl = uCup * r * r;
    p.z += curl * cos(a * 0.7) + 0.05 * sin(uTime * 1.1 + uv.x * 8.0 + uPhase) * r;
    p.y -= curl * 0.35;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    vec4 mv = viewMatrix * w;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const FAN_FRAG = `
  uniform vec3 uBase, uTip, uVein, uHaze, uSunDir, uLightPos, uLightCol; uniform float uVeins, uBack, uLight, uLightR;
  varying vec2 vUv; varying vec3 vWorld; varying float vDepth;
  void main(){
    vec3 col = mix(uBase, uTip, smoothstep(0.02, 0.8, vUv.y));
    col = mix(col, uBase, (1.0 - vUv.y) * 0.4 * (0.5 + 0.5 * sin(vUv.x * 70.0)));
    float veins = smoothstep(0.93, 1.0, abs(sin(vUv.x * 3.14159 * uVeins))) * (0.3 + 0.7 * vUv.y);
    col = mix(col, uVein, veins * 0.6);
    vec2 toSun = normalize(uSunDir.xz + vec2(0.0001));
    vec2 toMe = normalize(vWorld.xz - cameraPosition.xz);
    col += uBack * pow(max(dot(toSun, toMe), 0.0), 5.0) * vec3(1.0, 0.86, 0.62) * (0.35 + 0.65 * vUv.y);
    float d = distance(vWorld, uLightPos);
    col += uLight * exp(-d * d / uLightR) * uLightCol;
    col = mix(col, uHaze, smoothstep(10.0, 60.0, vDepth) * 0.8);
    gl_FragColor = vec4(col, mix(0.96, 0.8, vUv.y));
  }`;

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function buildWorld(cfg) {
  const group = new THREE.Group();
  const rand = rng(cfg.seed);
  const between = ([a, b]) => a + (b - a) * rand();
  const fans = [];
  const stemMat = new THREE.MeshBasicMaterial({ color: cfg.stem });
  for (let i = 0; i < cfg.count; i++) {
    const depth = Math.pow(rand(), 1.4); // 0 가까이 ~ 1 멀리
    const z = 3.5 - depth * 42;
    const widthAt = 5 + (3.5 - z) * 0.62;
    let x = (rand() * 2 - 1) * widthAt;
    if (z > -4 && Math.abs(x) < 2.2) x = Math.sign(x || 1) * (2.2 + rand() * 2); // 제품이 놓이는 가운데 앞쪽은 비워 둠
    const size = between(cfg.size) * (0.75 + depth * 0.7);
    const stemH = size * (0.25 + rand() * 0.35);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true,
      vertexShader: FAN_VERT, fragmentShader: FAN_FRAG,
      uniforms: {
        uSpread: { value: 1 }, uCup: { value: between(cfg.cup) }, uTime: { value: 0 }, uPhase: { value: rand() * 6.28 },
        uBase: { value: cfg.base }, uTip: { value: cfg.tip }, uVein: { value: cfg.vein }, uHaze: { value: cfg.horizon },
        uSunDir: skyMat.uniforms.uSunDir, uLightPos: { value: new THREE.Vector3() }, uLightCol: { value: cfg.lightCol },
        uVeins: { value: cfg.veins }, uBack: { value: cfg.back }, uLight: { value: cfg.light }, uLightR: { value: cfg.lightR },
      },
    });
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = (rand() - 0.5) * 1.4;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * size, 0.02 * size, stemH, 6).translate(0, stemH / 2, 0), stemMat);
    const fan = new THREE.Mesh(fanGeo, mat);
    fan.frustumCulled = false;
    fan.position.y = stemH;
    fan.scale.set(size, size * cfg.tall, size);
    const lean0 = (rand() - 0.5) * 0.7, tilt0 = -0.15 + (rand() - 0.5) * 0.7;
    fan.rotation.set(tilt0, 0, lean0);
    holder.add(stem, fan);
    group.add(holder);
    fans.push({ holder, fan, mat, spread0: between(cfg.spread), spread: 0, lean0, lean: lean0, top: new THREE.Vector3(x, stemH + size * cfg.tall * 0.6, z), sx: 0, sy: 0 });
  }
  // 물에 비친 모습: 위아래를 뒤집은 복제본을 수면 아래에 둡니다 (같은 재질을 써서 움직임이 그대로 따라옵니다)
  const mirror = group.clone();
  mirror.scale.y = -1;
  mirror.traverse((o) => { o.renderOrder = 0; o.frustumCulled = false; });
  group.traverse((o) => { o.renderOrder = 2; });
  const root = new THREE.Group();
  root.add(mirror, group);
  root.visible = false;
  scene.add(root);
  return { cfg, root, fans };
}
const worlds = { A: buildWorld(WORLDS.A), B: buildWorld(WORLDS.B) };

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 세로 화면에서는 시야를 넓혀 좌우가 너무 잘리지 않게
  camera.fov = w < h ? 62 : 42;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // 각 꽃잎이 화면의 어디쯤 보이는지 미리 계산 (제품과의 거리 판단용)
  const v = new THREE.Vector3();
  Object.values(worlds).forEach((wd) => wd.fans.forEach((f) => {
    v.copy(f.top).project(camera);
    f.sx = v.x * 0.5 + 0.5; f.sy = 1 - (v.y * 0.5 + 0.5);
  }));
}
window.addEventListener("resize", resize);
resize();

const clock = new THREE.Clock();
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const lightPos = new THREE.Vector3();
const lightPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 3); // z = -3 인 세로 면: 제품(등불)이 놓이는 깊이
let current = null;

// id: "A" | "B",  nx, ny: 제품의 화면 위치(0~1, 왼쪽 위가 0)
function render(id, nx, ny) {
  if (canvas.width !== Math.round(canvas.clientWidth * renderer.getPixelRatio())) resize();
  const wd = worlds[id];
  const cfg = wd.cfg;
  if (current !== id) {
    Object.entries(worlds).forEach(([k, w]) => { w.root.visible = k === id; });
    skyMat.uniforms.uZenith.value = cfg.zenith; skyMat.uniforms.uHorizon.value = cfg.horizon;
    skyMat.uniforms.uSunCol.value = cfg.sunCol; skyMat.uniforms.uSun.value = cfg.sun;
    waterMat.uniforms.uDeep.value = cfg.deep;
    skyMat.uniforms.uPow.value = cfg.skyPow || 0.5;
    wd.fans.forEach((f) => { f.spread = f.spread0; f.lean = f.lean0; });
    current = id;
  }
  const t = clock.getElapsedTime();
  waterMat.uniforms.uTime.value = t;

  // 제품 위치 → 해의 방향 (좌우 = 방위, 위아래 = 높이)
  // (World B는 해가 고정이고, 제품은 등불 역할만 합니다)
  const az = cfg.fixedSun ? cfg.fixedSun[0] : (nx - 0.5) * 1.7, el = cfg.fixedSun ? cfg.fixedSun[1] : 0.06 + (1 - ny) * 0.5;
  skyMat.uniforms.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));

  // 제품 위치 → 장면 안의 등불 위치
  ndc.set(nx * 2 - 1, -(ny * 2 - 1));
  ray.setFromCamera(ndc, camera);
  ray.ray.intersectPlane(lightPlane, lightPos);

  wd.fans.forEach((f) => {
    const dx = f.sx - nx, dy = f.sy - ny;
    const near = Math.exp(-(dx * dx + dy * dy) / 0.045);
    f.spread += (f.spread0 * (1 + cfg.bloom * near) - f.spread) * 0.07;
    f.lean += (f.lean0 - dx * cfg.lean * near * 4 - f.lean) * 0.07;
    f.fan.rotation.z = f.lean;
    f.mat.uniforms.uSpread.value = f.spread;
    f.mat.uniforms.uTime.value = t;
    f.mat.uniforms.uLightPos.value.copy(lightPos);
  });
  renderer.render(scene, camera);
}

window.WORLD3D = { render };

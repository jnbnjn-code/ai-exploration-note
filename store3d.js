// P4 매장 장면 — 정면에서 바라본 선화 파빌리온, 두 제품, 제품을 집는 손, 집으면 자라나는 가상(AR) 요소.
// 멀리서 전체가 보이다가 가운데 통로로 걸어 들어가 두 제품 앞에 서고, 손이 제품을 차례로 집어 듭니다.
// 스크롤에 따른 진행값은 p4.js 가 넘겨줍니다 (update). 공간·제품 형태·가상 요소는 모두 코드로 만든 임시 형태입니다.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { INK, makeSketch, makeLimb, loadHand } from "./hand3d.js";

const store = document.getElementById("store");
const canvas = document.createElement("canvas");
canvas.className = "store-canvas";
store.prepend(canvas);
store.classList.add("has-3d"); // 이전의 평면 바닥선·받침대는 숨김

const FOV = 30, FAR = 30; // FAR: 처음에 물러나 있는 거리(m)
const TOP = 1.0, PX = 0.23, PR = 0.11; // 받침대: 윗면 높이, 좌우 위치, 반지름 (m)
const PRODUCT = { A: { r: 0.032, h: 0.17 }, B: { r: 0.045, h: 0.09 } }; // 제품 A: 병, B: 낮은 용기

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 400);
const sketch = makeSketch(1);

// 선의 세 단계: 뼈대(진함) / 케이블·진열대(중간) / 바닥 격자·주름(옅음), 그리고 제품·받침대용 실선
const mats = [0.85, 0.45, 0.2].map((opacity) => new LineMaterial({ color: INK, linewidth: 1, transparent: true, opacity, depthWrite: false }));
const ink = new LineMaterial({ color: INK, linewidth: 1 });
const sets = [[], [], []];
const seg = (level, a, b) => sets[level].push(a[0], a[1], a[2], b[0], b[1], b[2]);
function box(level, x0, x1, y0, y1, z0, z1) {
  const c = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => seg(level, c(a), c(b)));
}
function ringXZ(level, x, y, z, r, n = 40) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    seg(level, [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(b) * r, y, z + Math.sin(b) * r]);
  }
}
function drum(level, x, y0, y1, z, r) { // 원통: 위아래 원 + 양옆 선
  ringXZ(level, x, y0, z, r); ringXZ(level, x, y1, z, r);
  seg(level, [x - r, y0, z], [x - r, y1, z]); seg(level, [x + r, y0, z], [x + r, y1, z]);
}
const ringPts = (r, y, n = 64) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    out.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(b) * r, y, Math.sin(b) * r);
  }
  return out;
};
const inkLines = (positions, parent) => { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(positions), ink); l.renderOrder = 2; parent.add(l); return l; };

// ── 바닥 격자
for (let x = -14; x <= 14; x += 2) seg(2, [x, 0, -16], [x, 0, 34]);
for (let z = -16; z <= 34; z += 2) seg(2, [-14, 0, z], [14, 0, z]);

// ── 지붕: 얇은 판 + 아래의 보
const RX = 12, RY = 5, RZ0 = -14, RZ1 = 12;
box(0, -RX, RX, RY, RY + 0.35, RZ0, RZ1);
for (let z = RZ0 + 2; z < RZ1; z += 2) seg(2, [-RX, RY, z], [RX, RY, z]);
for (let x = -8; x <= 8; x += 4) seg(2, [x, RY, RZ0], [x, RY, RZ1]);
// 보 사이에 늘어진 천
[RZ1, 4, -4, RZ0].forEach((z) => {
  for (let s = -3; s < 3; s++) for (let i = 0; i < 12; i++) {
    const p = (u) => [s * 4 + u * 4, RY - 0.55 * Math.sin(Math.PI * u), z];
    seg(1, p(i / 12), p((i + 1) / 12));
  }
});

// ── 기둥과 케이블 (지붕 위로 솟은 기둥에서 지붕 가장자리로 당김)
[[-7, 7], [7, 7], [-7, -8], [7, -8]].forEach(([x, z]) => {
  box(0, x - 0.13, x + 0.13, 0, 9.2, z - 0.13, z + 0.13);
  [[-RX, z], [RX, z], [x * 0.3, z], [x, z + 4.5], [x, z - 4.5], [Math.sign(x) * RX, z + 4.5], [Math.sign(x) * RX, z - 4.5]]
    .forEach(([tx, tz]) => seg(1, [x, 9.2, z], [tx, RY + 0.35, tz]));
});

// ── 안쪽의 커튼 방
box(1, -4, 4, 0, 2.4, -12, -6);
for (let x = -3.6; x < 4; x += 0.4) seg(2, [x, 0, -6], [x, 2.4, -6]);
for (let z = -11.6; z < -6; z += 0.4) { seg(2, [-4, 0, z], [-4, 2.4, z]); seg(2, [4, 0, z], [4, 2.4, z]); }

// ── 통로 양옆의 진열: 지붕에서 줄로 매단 선반과 그 위의 물건
let count = 0;
[-7.6, -4.6, 4.6, 7.6].forEach((x) => [5, 1, -3].forEach((z) => {
  const y = 0.95 + ((count * 7) % 5) * 0.06, w = 0.8, d = 0.45;
  box(1, x - w, x + w, y, y + 0.1, z - d, z + d);
  [[-w, -d], [w, -d], [-w, d], [w, d]].forEach(([dx, dz]) => { // 네 귀퉁이에서 위로 모이는 줄
    seg(2, [x + dx, y + 0.1, z + dz], [x + dx * 0.35, 3.1, z + dz * 0.35]);
    seg(2, [x + dx * 0.35, 3.1, z + dz * 0.35], [x + Math.sign(dx) * 1.6, RY, z + dz * 2]);
  });
  const kind = count++ % 3, top = y + 0.1; // 물건: 상자 / 원통 / 낮은 접시
  if (kind === 0) box(1, x - 0.22, x + 0.22, top, top + 0.5, z - 0.18, z + 0.18);
  else if (kind === 1) drum(1, x + 0.15, top, top + 0.62, z, 0.16);
  else { drum(1, x - 0.2, top, top + 0.16, z, 0.3); box(1, x + 0.3, x + 0.55, top, top + 0.32, z - 0.1, z + 0.1); }
}));
sets.forEach((positions, i) => scene.add(new LineSegments2(new LineSegmentsGeometry().setPositions(positions), mats[i])));

// ── 두 제품의 받침대와 제품 (면을 채워 뒤의 선을 가림)
const HOME = { A: V(-PX, TOP, 0), B: V(PX, TOP, 0) };
const products = {};
["A", "B"].forEach((id) => {
  sketch.solid(new THREE.CylinderGeometry(PR, PR, TOP, 56).translate(HOME[id].x, TOP / 2, 0), scene);
  inkLines(ringPts(PR * 1.003, TOP), scene).position.x = HOME[id].x;
  const { r, h } = PRODUCT[id], g = new THREE.Group();
  sketch.solid(new THREE.CylinderGeometry(r, r, h, 48).translate(0, h / 2, 0), g);
  const rr = r * 1.004;
  const rings = id === "A" ? [[rr, h], [rr, h * 0.75], [rr, h * 0.75 + 0.004], [rr, 0.005]] : [[rr, h], [r * 0.74, h + 0.0004], [rr, h * 0.68], [rr, h * 0.68 + 0.004]];
  rings.forEach(([radius, y]) => inkLines(ringPts(radius, y), g));
  g.position.copy(HOME[id]);
  scene.add(g);
  products[id] = g;
});

// ── 손: 제품을 옆에서 감싸 쥠. 쥘 물건의 축(위 a → 아래 b)과 굵기를 손 모델 좌표(m)로 알려 주면 손가락이 거기에 닿을 때까지 굽습니다
const GRIPS = {
  A: { a: [0.034, -0.03, -0.083], b: [0.034, -0.03, 0.087], r: PRODUCT.A.r },
  B: { a: [0.047, -0.03, -0.024], b: [0.047, -0.03, 0.066], r: PRODUCT.B.r },
};
// 왼쪽 제품은 왼손, 오른쪽 제품은 오른손이 집습니다. 오른손은 왼손 모델을 좌우로 뒤집어 씁니다.
// (손·팔은 cm 단위로 만들어져 있어 1/100 로 줄여 놓음)
const limbs = {}, handRoots = {};
const gripFrame = {}; // 손 좌표에서 본 제품의 방향(쥐었을 때)
["A", "B"].forEach((id) => {
  const root = (handRoots[id] = new THREE.Group());
  root.scale.set(id === "A" ? 0.01 : -0.01, 0.01, 0.01);
  root.visible = false;
  scene.add(root);
  loadHand().then((gltf) => {
    const limb = (limbs[id] = makeLimb(gltf, sketch.solid, GRIPS, root));
    const { a, b } = limb.hand.anchor[id];
    const up = a.clone().sub(b).normalize(), ref = V(0, 0, 1).addScaledVector(up, -up.z).normalize(); // 손바닥에서 제품 쪽
    gripFrame[id] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ref, up, ref.clone().cross(up))).invert();
  });
});

// ── 가상(AR) 요소: 제품을 집으면 매장의 일부에서만 자라나는 유기체.
// 가까이는 이끼 덮인 실물처럼 칠해지고, 가장자리로 갈수록 철망 같은 선만 남아 스케치로 풀립니다.
const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), w = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), w);
}
const fbm = (x, z) => vnoise(x, z) * 0.5 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.2;

// 제품별 색: 돌(바탕) / 어두운 쪽 / 밝은 쪽
const PALETTE = {
  A: ["#f4f5ee", "#5d8030", "#bcd876"], // 이끼
  B: ["#f3f1f6", "#5b51b3", "#a5e2dc"], // 푸른 지의류
};
const SHARED = {
  uG: { value: 0 }, uProd: { value: V(0, 0, 0) }, uInk: { value: new THREE.Color(INK) },
  uStone: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uLight: { value: new THREE.Color() },
};
const arVertex = `
  attribute float aU; attribute float aH;
  varying vec3 vW; varying vec3 vN; varying float vU; varying float vH;
  void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; vU = aU; vH = aH; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const arFragment = `
  uniform float uG, uS, uCell, uFloor; uniform vec3 uHome, uProd, uStone, uDark, uLight, uInk;
  varying vec3 vW; varying vec3 vN; varying float vU; varying float vH;
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p) { return vn(p) * 0.5 + vn(p * 2.03) * 0.3 + vn(p * 4.1) * 0.2; }
  void main() {
    // 자라난 정도: 뿌리 내린 자리(uHome)에서 퍼지고, 들고 있는 제품(uProd) 주위에서도 피어납니다. uS 는 이 덩어리의 축척
    vec3 W = vW * uS;
    float n = fbm(W * 0.55);
    float dHome = uFloor > 0.5 ? distance(vW.xz, uHome.xz) : distance(vW, uHome);
    float m = uG * 3.4 - dHome * uS + (n - 0.5) * 2.6;
    m = max(m, (uG * 2.3 - distance(vW, uProd) * uS) * 1.5 + (n - 0.5) * 2.2);
    if (vU >= 0.0) m = min(m, (uG * 1.5 - vU) * 7.0 + (n - 0.5) * 2.0); // 가지는 뿌리부터 끝으로
    float spots = fbm(W * 1.1 + 7.3);
    float moss = smoothstep(0.46, 0.56, spots + vN.y * 0.06);
    bool flat_ = vU < 0.0 && vH < 0.03; // 평평한 바닥에서는 이끼 자리만 남김
    #ifdef WIRE
      if (m < 0.0 || (flat_ && moss < 0.35)) discard;
      // 철망 선은 칠해진 곳 바깥(가장자리)에서 또렷하고, 안쪽에서는 거의 사라짐
      gl_FragColor = vec4(uInk, 0.34 * smoothstep(0.0, 0.6, m) * (1.0 - 0.8 * smoothstep(1.0, 2.6, m)));
    #else
      float edge = 0.9 + h3(floor(vW * uCell)) * 1.3; // 가장자리는 점점이 흩어지며 사라짐
      if (m < edge || (flat_ && moss < 0.5)) discard;
      float grain = h3(floor(vW * uCell * 2.2));
      float light = 0.5 + 0.5 * dot(normalize(vN), normalize(vec3(-0.4, 0.8, 0.45)));
      vec3 mc = mix(uDark, uLight, clamp(light * 0.75 + grain * 0.45 - 0.1, 0.0, 1.0));
      vec3 sc = uStone * (0.78 + 0.22 * light);
      gl_FragColor = vec4(mix(sc, mc, moss), 1.0);
    #endif
  }`;
// 덩어리 하나의 재질 한 벌(면 + 철망 선). scale: 축척(클수록 작은 덩어리), cell: 흩어지는 조각의 잘기, floor: 바닥을 따라 퍼지는지
function arLayer(scale, cell, floor) {
  const uniforms = { ...SHARED, uHome: { value: V(0, 0, 0) }, uS: { value: scale }, uCell: { value: cell }, uFloor: { value: floor ? 1 : 0 } };
  const base = { uniforms, vertexShader: arVertex, fragmentShader: arFragment };
  const solid = new THREE.ShaderMaterial({ ...base, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const wire = new THREE.ShaderMaterial({ ...base, defines: { WIRE: 1 }, wireframe: true, transparent: true, depthWrite: false });
  const add = (geometry, parent) => {
    geometry.computeVertexNormals();
    const w = new THREE.Mesh(geometry, wire);
    w.renderOrder = 3;
    parent.add(new THREE.Mesh(geometry, solid), w);
  };
  return { home: uniforms.uHome.value, add };
}
const near = arLayer(7, 150, false), far = arLayer(1.7, 40, true);
const arRoot = new THREE.Group();
arRoot.visible = false;
scene.add(arRoot);

// 울퉁불퉁한 대롱 (가지)
function branch(points, r0, r1, seed) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => V(...q)));
  const SEG = 150, RAD = 10, frames = curve.computeFrenetFrames(SEG, false);
  const pos = [], aU = [], aH = [], idx = [], P = V(0, 0, 0);
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG;
    curve.getPointAt(u, P);
    const r = lerp(r0, r1, Math.pow(u, 0.8)) * (0.7 + 0.7 * vnoise(u * 9 + seed, seed));
    for (let j = 0; j < RAD; j++) {
      const a = (j / RAD) * Math.PI * 2, rr = r * (0.75 + 0.5 * vnoise(j * 1.3 + seed, u * 16));
      const N = frames.normals[i], B = frames.binormals[i];
      pos.push(P.x + (Math.cos(a) * N.x + Math.sin(a) * B.x) * rr, P.y + (Math.cos(a) * N.y + Math.sin(a) * B.y) * rr, P.z + (Math.cos(a) * N.z + Math.sin(a) * B.z) * rr);
      aU.push(u); aH.push(1);
      if (i < SEG) { const a0 = i * RAD + j, a1 = i * RAD + ((j + 1) % RAD); idx.push(a0, a1, a0 + RAD, a1, a1 + RAD, a0 + RAD); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aU", new THREE.Float32BufferAttribute(aU, 1));
  g.setAttribute("aH", new THREE.Float32BufferAttribute(aH, 1));
  g.setIndex(idx);
  return g;
}

// 멀리: 뒤쪽 바닥을 덮는 이끼 언덕 (제품과 무관하게 한 장, 어느 쪽에서 퍼질지만 달라짐)
{
  const g = new THREE.PlaneGeometry(16, 12, 170, 130).rotateX(-Math.PI / 2).translate(0, 0, -4.5);
  const p = g.attributes.position, aU = new Float32Array(p.count).fill(-1), aH = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const h = Math.max(0, fbm(x * 0.5 + 3, z * 0.5) - 0.45) * 1.5;
    aH[i] = h;
    p.setY(i, 0.012 + h);
  }
  g.setAttribute("aU", new THREE.BufferAttribute(aU, 1));
  g.setAttribute("aH", new THREE.BufferAttribute(aH, 1));
  far.add(g, arRoot);
}
// 제품별: 받침대를 덮어 흘러내리는 이끼 + 받침대에서 솟는 가지 + 뒤쪽 바닥에서 솟는 큰 가지
const growth = {};
[["A", -1, 3], ["B", 1, 11]].forEach(([id, s, seed]) => {
  const g = new THREE.Group(), x0 = s * PX, c = -s; // c: 가운데 쪽
  arRoot.add(g);
  // 받침대 윗면에서 옆면으로 흘러내리는 덮개
  const RINGS = 44, AROUND = 72, pos = [], aU = [], aH = [], idx = [];
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= AROUND; j++) {
    const u = i / RINGS, a = (j / AROUND) * Math.PI * 2, wob = fbm(Math.cos(a) * 2 + seed, Math.sin(a) * 2 + u * 5);
    let r, y;
    if (u < 0.4) { r = (u / 0.4) * (PR + 0.012); y = TOP + 0.003 + wob * 0.04 * Math.pow(r / PR, 2.5); } // 가운데는 평평하게(제품 자리)
    else { const t = (u - 0.4) / 0.6; r = PR + 0.006 + wob * 0.03; y = TOP + 0.02 * (1 - t) - t * 0.42; }
    pos.push(x0 + Math.cos(a) * r, y, Math.sin(a) * r); aU.push(-1); aH.push(1);
    if (i < RINGS && j < AROUND) { const k = i * (AROUND + 1) + j; idx.push(k, k + 1, k + AROUND + 1, k + 1, k + AROUND + 2, k + AROUND + 1); }
  }
  const cap = new THREE.BufferGeometry();
  cap.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  cap.setAttribute("aU", new THREE.Float32BufferAttribute(aU, 1));
  cap.setAttribute("aH", new THREE.Float32BufferAttribute(aH, 1));
  cap.setIndex(idx);
  near.add(cap, g);
  const at = (q) => q.map(([x, y, z]) => [x0 + x, TOP + y, z]);
  near.add(branch(at([[-c * 0.07, 0, -0.06], [-c * 0.16, 0.16, -0.1], [-c * 0.12, 0.34, -0.14], [c * 0.05, 0.46, -0.18], [c * 0.24, 0.42, -0.2], [c * 0.4, 0.5, -0.24]]), 0.028, 0.004, seed), g);
  near.add(branch(at([[c * 0.02, 0, -0.09], [0, 0.12, -0.16], [c * 0.1, 0.22, -0.24], [c * 0.24, 0.24, -0.3]]), 0.016, 0.003, seed + 4.1), g);
  near.add(branch(at([[-c * 0.09, 0, 0.03], [-c * 0.17, -0.06, 0.08], [-c * 0.2, -0.2, 0.1], [-c * 0.16, -0.36, 0.12]]), 0.014, 0.003, seed + 6.3), g);
  far.add(branch([[s * 2.6, 0, -2.6], [s * 3.4, 1.4, -3.2], [s * 3.0, 2.8, -3.8], [s * 1.4, 3.5, -4.4], [-s * 0.6, 3.1, -4.8]], 0.32, 0.04, seed + 1.7), g);
  growth[id] = g;
});
function grow(id, g, prod) {
  arRoot.visible = !!id && g > 0.002;
  if (!arRoot.visible) return;
  SHARED.uG.value = g;
  const [stone, dark, light] = PALETTE[id];
  SHARED.uStone.value.set(stone); SHARED.uDark.value.set(dark); SHARED.uLight.value.set(light);
  growth.A.visible = id === "A"; growth.B.visible = id === "B";
  near.home.copy(HOME[id]);
  far.home.set(HOME[id].x * 11, 0, -4.4);
  SHARED.uProd.value.copy(prod);
}

// ── 화면 크기와 카메라
let W = 0, H = 0, endZ = 1.15;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  W = w; H = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  [...mats, ink].forEach((m) => m.resolution.set(w, h));
  sketch.resize(w, h);
  // 도착했을 때의 거리: 두 받침대가 화면 안에 넉넉히 들어오도록 (좁은 화면에서는 더 물러섬)
  endZ = Math.max(1.15, 0.4 / (Math.tan((FOV * Math.PI) / 360) * camera.aspect));
}
window.addEventListener("resize", resize);

// ── 한 프레임. s: { zoom: 0 멀리 → 1 제품 앞, id: 손이 다루는 제품("A"|"B"|null), u: 그 제품 구간의 진행 0~1, cx·cy: 커서(-1~1), glow: P5로 넘어가며 남는 잔상 0~1 }
// 돌려주는 값: 받침대 위 이름표가 놓일 화면 위치(비율)와 도착 대비 크기 k
const out = { k: 1, A: { x: 0.4, y: 0.5 }, B: { x: 0.6, y: 0.5 } };
const P = V(0, 0, 0), v = V(0, 0, 0), look = V(0, 0, 0), elbow = V(0, 0, 0), hp = V(0, 0, 0), prod = V(0, 0, 0);
const Qo = new THREE.Quaternion(), hq = new THREE.Quaternion(), euler = new THREE.Euler();
const cur = { x: 0, y: 0 }, ARM = V(0, 0, 1);
function update(s) {
  if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
  if (!W) return out;

  // 카메라: 멀리서는 조금 위에서 전체를 보고, 다가와서는 제품을 살짝 내려다봄
  const t = ease(clamp(s.zoom)), z = endZ + FAR * (1 - t);
  camera.position.set(0, lerp(2.8, 1.34, t), z);
  camera.lookAt(look.set(0, lerp(2.05, 1.13, t), 0));
  camera.updateMatrixWorld();
  out.k = endZ / z;
  ["A", "B"].forEach((id) => {
    v.copy(HOME[id]); v.y += PRODUCT[id].h + 0.035;
    v.project(camera);
    out[id].x = (v.x + 1) / 2; out[id].y = (1 - v.y) / 2;
  });

  // 제품과 손
  ["A", "B"].forEach((id) => { products[id].position.copy(HOME[id]); products[id].quaternion.identity(); handRoots[id].visible = false; });
  if (s.id) {
    const id = s.id, u = s.u, m = id === "A" ? 1 : -1; // m: 오른쪽 제품은 좌우를 뒤집어 같은 동작을 씀
    const reach = ease(span(u, 0.02, 0.18)) * (1 - ease(span(u, 0.9, 1)));
    const grip = ease(span(u, 0.18, 0.26)) * (1 - ease(span(u, 0.84, 0.9)));
    const up = ease(span(u, 0.26, 0.4)) * (1 - ease(span(u, 0.72, 0.84)));
    // 쥔 뒤의 움직임: 제품을 가운데 쪽으로 크게 옮겼다가 돌아옴 (스크롤이 이 길을 따라 움직임)
    const tau = span(u, 0.38, 0.72), sweep = Math.sin(Math.PI * tau) * up, turn = Math.sin(Math.PI * 2 * tau) * up;
    // 가상 요소: 들면 피어나기 시작하고, 제품을 움직이는 동안 더 넓게 자라남
    const g = up * (0.4 + 0.6 * ease(span(u, 0.38, 0.58)));
    // 커서를 움직이면 그쪽으로 조금 더 옮겨짐 (없어도 장면은 진행됨)
    cur.x += (s.cx * up - cur.x) * 0.12; cur.y += (s.cy * up - cur.y) * 0.12;

    // 아래 값은 '왼쪽 제품' 기준. 오른쪽 제품은 m 으로 좌우를 뒤집음
    const px = -PX + 0.05 * up + 0.24 * sweep + cur.x * m * 0.12;
    P.set(px * m, TOP + 0.12 * up + 0.07 * sweep - cur.y * 0.07, 0.1 * up + 0.05 * sweep);
    const ex = 0.1 * up + 0.12 * sweep, ey = -0.45 + 0.35 * sweep, ez = (0.06 - 0.22 * turn) * up;
    Qo.setFromEuler(euler.set(ex, ey * m, ez * m, "YXZ")); // 제품의 실제 방향
    if (up > 0) { products[id].position.copy(P); products[id].quaternion.copy(Qo); }
    prod.set(0, PRODUCT[id].h / 2, 0).applyQuaternion(products[id].quaternion).add(products[id].position);

    const limb = limbs[id];
    if (limb && reach > 0.001) {
      handRoots[id].visible = true;
      limb.hand.pose(0.12 + 0.88 * grip, id);
      // 손은 뒤집힌 공간 안에서 계산: 위치는 x 를 뒤집고, 방향은 '왼쪽 제품' 기준 값을 그대로 씀
      hq.setFromEuler(euler.set(ex, ey, ez, "YXZ"));
      const away = 1 - reach;
      // 팔은 늘 같은 방향(화면 아래 바깥쪽·앞쪽)으로 뻗어 있고, 손과 팔 전체가 그 방향을 따라 함께 들어오고 물러납니다.
      // (팔꿈치를 한 곳에 고정하면 손이 움직일 때 팔이 늘어나는 것처럼 보임)
      ARM.set(-0.3, -0.58, 0.76).normalize();
      v.set(-1, 0, 0).applyQuaternion(hq); // 손바닥 반대쪽
      hq.multiply(gripFrame[id]);
      hp.set(P.x * m, P.y, P.z).multiplyScalar(100).sub(look.copy(limb.hand.anchor[id].b).applyQuaternion(hq));
      hp.addScaledVector(ARM, 70 * away); // 팔 방향으로 물러나 있음
      hp.addScaledVector(v, 5 * Math.sin(Math.PI * reach) * (grip < 1 ? 1 : 0)); // 다가올 때는 손바닥을 조금 띄움
      elbow.copy(hp).addScaledVector(ARM, 40);
      limb.place(hq, hp, elbow, 0.8);
    }
    grow(id, g, prod);
  } else if (s.glow > 0.001) {
    grow("B", s.glow * 0.85, prod.copy(HOME.B)); // P5로 넘어갈 때: 마지막 가상 요소의 색이 번지듯 남음
  } else arRoot.visible = false;

  renderer.render(scene, camera);
  return out;
}

resize();
window.STORE3D = { update };

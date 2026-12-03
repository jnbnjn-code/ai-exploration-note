// P4 매장 장면 — 정면에서 바라본 선화 공간(천장 한 장, 안쪽으로 모이는 두 벽, 가운데에 매달린 진열), 두 제품, 제품을 집는 손, 집으면 자라나는 가상(AR) 요소.
// 멀리서 전체가 보이다가 가운데 통로로 걸어 들어가 두 제품 앞에 서고, 손이 제품을 차례로 집어 듭니다.
// 스크롤에 따른 진행값은 p4.js 가 넘겨줍니다 (update). 공간·제품 형태·가상 요소는 모두 코드로 만든 임시 형태입니다.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { INK, PAPER, LINE_W, makeSketch, makeLimb, loadHand } from "./hand3d.js?v=1203T2";
import { createCat, createPaw } from "./cat.js?v=1203s"; // ?v=: 브라우저가 예전 파일을 붙들고 있지 않게 (고칠 때마다 index.html 과 함께 같은 값으로 올림)
import { createWorlds } from "./p4worlds.js?v=1203g2";

const store = document.getElementById("store");
const canvas = document.createElement("canvas");
canvas.className = "store-canvas";
store.prepend(canvas);
store.classList.add("has-3d"); // 이전의 평면 바닥선·받침대 그림은 숨김

const FOV = 30, FAR = 30; // 멀리서 볼 때의 시야각, 처음에 물러나 있는 거리(m)
// 도착했을 때: 팔을 뻗으면 닿는 거리(NEAR, 눈에서 제품까지)까지 다가가고, 그만큼 가까워도 두 제품과 판이 다 보이도록 시야를 넓힘
const FOV_NEAR = 52, NEAR = 0.68;
const TOP = 1.25, PX = 0.15; // 두 제품: 놓인 높이(판의 윗면. 가슴 높이), 좌우 위치 (m)
const EYE = TOP + 0.22; // 도착했을 때의 눈높이: 제품보다 조금만 높아, 내려다보지 않고 거의 정면을 봄 (바닥보다 벽과 안쪽 공간이 많이 보이게)
const BX = 0.23, BZ = 0, PR = 0.19; // 두 제품이 함께 놓인 판: 양 끝 둥근 부분의 중심(좌우·앞뒤), 그 반지름. 제품이 판의 앞뒤 가운데에 놓임 (제품은 그대로 두고 판을 앞으로 당김)
const ROW_Z = -0.6; // 양옆 진열이 달린 깊이 (두 제품의 판보다 조금 뒤)
const CEIL = 5.2, CX = 7.5, CZ0 = -15, CZ1 = 4; // 천장: 높이, 폭의 절반, 뒤·앞 끝
const WALL = { x0: 6.5, z0: 3, x1: 1.8, z1: -14, t: 0.3 }; // 벽: 앞 끝(바깥쪽) → 뒤 끝(가운데 쪽), 두께
// 제품 A: 둥근 마개가 얹힌 낮은 용기, B: 눌러 여는 마개의 긴 병 (형태만 참고 이미지에서 가져온 임시 형태. 상표·글자는 넣지 않음)
// r, h: 손이 쥐는 몸통의 반지름과 높이, top: 마개까지의 전체 높이 (m)
const PRODUCT = { A: { r: 0.04, h: 0.12, top: 0.151 }, B: { r: 0.03, h: 0.15, top: 0.181 } };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true }); // stencil: 팔의 윤곽선이 손·팔 자신의 면 위로 겹쳐 그려지지 않게 막는 데 씀
renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); // 레티나(2배)에서 1.5배로 그림: 화소가 44% 줄어, 가상 공간이 켜져도 한 프레임이 16ms 안에 끝남 (2배로는 매장 그림만으로 빠듯해 공간이 켜지면 초당 30프레임으로 떨어졌음)
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 400);
// 손·팔의 윤곽선은 겉면보다 7mm 뒤로 물려 그림: 손가락 사이의 선은 남기고, 손목이 꺾이는 자리의 잔주름선은 가리는 값. 이 장면은 m 단위라 0.007. (P3는 0.8mm — 손을 옆에서 크게 보는 장면이라 더 잘게 그림)
// (기본값 0.3 은 cm 단위 장면용이라, 여기서 그대로 쓰면 30cm 뒤로 물러나 손 뒤 30cm 안에 있는 판·제품에 윤곽선이 전부 가려짐)
const sketch = makeSketch(LINE_W, 0.007, 0, INK, 0, true);
// ── 선의 규칙 (2026-12-02 정리)
//   굵기: 모든 선 1px (P3 손 그림·안경과 같음)
//   색: 형태를 그리는 선은 전부 INK 하나(벽·천장·진열·용기·두 오브제·손). 이전에는 벽 85% · 진열과 오브제 45% 로 달랐음
//   예외: 매다는 줄·바닥 격자·천장의 안내선은 가늘게 보여야 해서 옅은 회색(THIN)
//   선은 반투명으로 그리지 않습니다: 짧은 선분을 이어 그린 원·띠는 이음매가 겹쳐 두 번 칠해져, 반투명이면 이음매마다 진한 점이 찍혀 점선처럼 끊겨 보임
const SOFT = new THREE.Color(INK); // (이전: PAPER 와 INK 를 45% 섞은 옅은 회색) 진열의 용기와 두 오브제의 윤곽선
const THIN = new THREE.Color(PAPER).lerp(new THREE.Color(INK), 0.29); /* 선 색이 연해진 만큼 비율을 올려 예전과 같은 회색 유지 (이전 0.22) */ // 매다는 줄·바닥 격자 등 가는 선
const soft = makeSketch(LINE_W, 0.3, 0, SOFT, 0, false, true);
// 손이 쥐는 두 제품: 면을 1.5cm 뒤로 물려 칠함 — 손이 닿아 있는 자리에서도 손의 윤곽선이 제품 위에 끊기지 않고 그려지게 (hand3d.js makeSketch 의 fillBack)
const held = makeSketch(LINE_W, 0.3, 0, SOFT, 0.015, false, true);
// 두 오브제가 놓인 판: 면을 오브제보다 조금 더(2cm) 뒤로 물려 칠함 — 오브제의 윤곽선이 1.5cm 뒤로 물려 그려져, 판에 닿는 맨 아래 몇 px 이 판의 면에 가려 옆선과 바닥 둘레 사이가 끊겨 보였음
const boardSketch = makeSketch(LINE_W, 0.3, 0, SOFT, 0.02, false, true);
const paper = new THREE.MeshBasicMaterial({ color: PAPER, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// 선의 단계(0·1·2): 0 벽·천장 / 1 매달린 진열과 용기, 두 오브제와 그 판 — 0 과 1 은 같은 선(INK) / 2 바닥 격자·천장의 선·매다는 줄(옅은 THIN)
const WALL_INK = new THREE.Color(PAPER).lerp(new THREE.Color(INK), 0.55); // 벽·천장의 선만 연하게(약 #a3a3a3): 화면 가운데의 제목·본문 글과 겹쳐 글이 덜 읽혔음. 진열·제품·판·손은 INK 그대로
const mats = [WALL_INK, INK, THIN].map((color) => new LineMaterial({ color, linewidth: LINE_W, transparent: true, opacity: 1, depthWrite: false })); // transparent 는 그리는 순서(면을 칠한 뒤)를 위해 남김. 농도는 1
// 두 오브제의 띠·둘레 선(3): 보는 쪽 반만 그림. 오브제는 면을 1.5cm 뒤로 물려 칠하므로(held), 원을 다 그리면 옆선과 만나는 자리에서 뒤쪽 반의 시작 부분이 면에 가려지지 않고 삐져나와 갈고리처럼 보임
{
  const m = new LineMaterial({ color: INK, linewidth: LINE_W, transparent: true, opacity: 1, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("void main() {", "varying float vFacing;\nvoid main() {\n vec3 rp = position.y < 0.5 ? instanceStart : instanceEnd; vec3 rn = normalize(normalMatrix * vec3(rp.x, 0.0, rp.z)); vec3 rv = normalize(-(modelViewMatrix * vec4(rp, 1.0)).xyz); vFacing = dot(rn, rv);");
    s.fragmentShader = s.fragmentShader.replace("void main() {", "varying float vFacing;\nvoid main() {\n if (vFacing < -0.02) discard;");
  };
  mats.push(m);
}
const sets = [[], [], []];
const seg = (level, a, b) => sets[level].push(a[0], a[1], a[2], b[0], b[1], b[2]);
// 상자꼴: 모서리 12개를 선으로. filled 면 면도 배경색으로 채워 뒤의 선을 가림. c(i): 꼭짓점 i(0~7; 1 은 x쪽, 2 는 y쪽, 4 는 z쪽)의 자리
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const FACES = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
const fills = [];
function block(level, c, filled) {
  EDGES.forEach(([a, b]) => seg(level, c(a), c(b)));
  if (filled) FACES.forEach(([a, b, d, e]) => fills.push(...c(a), ...c(b), ...c(d), ...c(a), ...c(d), ...c(e)));
}
const box = (level, x0, x1, y0, y1, z0, z1, filled) => block(level, (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0], filled);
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
// 돌려 깎은 모양의 면 방향을 다시 계산: 꺾인 모서리(바닥과 옆면이 만나는 곳)에서는 방향을 섞지 않음.
//   섞으면 옆면의 방향이 바닥으로 갈수록 아래로 기울어, 윤곽선(면의 방향으로 1px 밀어 그림)이 아래로 갈수록 가늘어지다 바닥 근처에서 끊김
const crease = (g) => toCreasedNormals(g, Math.PI / 5);
const ringPts = (r, y, n = 64) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    out.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(b) * r, y, Math.sin(b) * r);
  }
  return out;
};

// ── 바닥 격자
for (let x = -14; x <= 14; x += 2) seg(2, [x, 0, -30], [x, 0, 34]);
for (let z = -30; z <= 34; z += 2) seg(2, [-14, 0, z], [14, 0, z]);

// ── 천장: 얇은 판 한 장과, 안쪽으로 달리는 옅은 선 몇 줄
box(0, -CX, CX, CEIL, CEIL + 0.2, CZ0, CZ1, true);
for (let x = -6; x <= 6; x += 1.5) seg(2, [x, CEIL, CZ0], [x, CEIL, CZ1]);

// ── 양쪽 벽: 앞쪽 바깥에서 뒤쪽 가운데로 비스듬히 들어오는 큰 판. 안쪽 면은 비워 둠 (가상 요소를 입힐 자리)
[-1, 1].forEach((s) => {
  const a = [s * WALL.x0, WALL.z0], b = [s * WALL.x1, WALL.z1];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const out = [(-(b[1] - a[1]) / len) * s * WALL.t, ((b[0] - a[0]) / len) * s * WALL.t]; // 방 바깥쪽으로 두께만큼
  block(0, (i) => { const e = i & 1 ? b : a, o = i & 4 ? 1 : 0; return [e[0] + out[0] * o, i & 2 ? CEIL : 0, e[1] + out[1] * o]; }, true);
});

// ── 한 줄로 매달린 진열: 가운데에 두 제품이 함께 놓인 판, 그 양옆으로 두 개씩 (접시·선반과 그 위의 용기는 모두 임시 형태)
// 모두 허리 높이에 나란히 달려 있고(가운데 판만 조금 앞으로 나와 있음), 줄은 위로 올라가 이음쇠에서 두 갈래로 벌어져 옆 진열의 줄과 엇갈립니다.
// [x, 윗면 높이, 종류(0 접시 / 1 선반), 크기(반지름 또는 폭의 절반), 그 위에 놓인 용기들 [종류, 좌우, 앞뒤]]
const HANG = [
  [-2.5, TOP - 0.16, 0, 0.38, [["tall", -0.08, -0.02], ["jar", 0.1, 0.06]]],
  [-1.3, TOP - 0.08, 1, 0.45, [["wide", 0.02, 0.02]]],
  [1.3, TOP - 0.14, 0, 0.42, [["pump", -0.08, 0], ["spray", 0.1, -0.04]]],
  [2.5, TOP - 0.06, 1, 0.42, [["tube", -0.02, 0]]],
];
const TH = 0.05; // 접시·선반의 두께
const BASE = 0.0006; // 바닥 둘레 선을 놓인 면에서 띄우는 높이
function disc(x, y0, y1, z, r) { // 채운 원통: 옆선은 윤곽선 껍질이, 위아래 원은 선이 그림
  soft.solid(new THREE.CylinderGeometry(r, r, y1 - y0, 48).translate(x, (y0 + y1) / 2, z), scene);
  ringXZ(1, x, y0, z, r * 1.003); ringXZ(1, x, y1, z, r * 1.003);
}
// 진열 위의 용기들: 두 제품과 같은 방식(돌려 깎은 몸통 + 마개 + 띠 선 하나)으로 만들어 모양은 달라도 한 벌로 보이게 함. 실제 크기(높이 5~22cm)
const put = (g, x, z) => soft.solid(g.translate(x, 0, z), scene);
const band = (x, y, z, r) => ringXZ(1, x, y, z, r * 1.004);
function shouldered(R, n, y, h1, h2) { // 몸통(R)이 h1 부터 둥글게 좁아져 h2 에서 목(n)이 되는 병
  const pts = [new THREE.Vector2(0, y), new THREE.Vector2(R, y)], N = 10;
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(n + (R - n) * Math.cos(a), y + h1 + (h2 - h1) * Math.sin(a))); }
  pts.push(new THREE.Vector2(0, y + h2));
  return crease(new THREE.LatheGeometry(pts, 48));
}
function squeezed(y0, y1, r, w) { // 튜브의 몸통: 아래는 둥글고(r) 위로 갈수록 납작해지며 넓어져(w) 끝이 한 줄로 눌림
  const K = 14, S = 40, pos = [], idx = [];
  for (let k = 0; k <= K; k++) {
    const t = k / K, a = lerp(r, w, t), b = r * Math.pow(1 - t, 0.6) + 0.0006;
    for (let j = 0; j < S; j++) {
      const th = (j / S) * Math.PI * 2;
      pos.push(Math.sin(th) * a, lerp(y0, y1, t), Math.cos(th) * b);
      if (k < K) { const p = k * S + j, q = k * S + ((j + 1) % S); idx.push(p, q, p + S, q, q + S, p + S); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// 바닥은 평평하게 두고 바닥 둘레를 선으로 따로 그림 (놓인 면에 가려 윤곽선이 끊기지 않게)
const ITEM = {
  tall: (x, y, z) => { put(turned(0.03, y, y + 0.215, 0, 0.004), x, z); band(x, y + 0.165, z, 0.03); band(x, y + BASE, z, 0.03); }, // 몸통과 같은 굵기의 마개를 쓴 긴 병
  spray: (x, y, z) => { put(shouldered(0.028, 0.0165, y, 0.075, 0.1), x, z); put(turned(0.0165, y + 0.1, y + 0.165, 0, 0.003), x, z); band(x, y + 0.1, z, 0.0165); band(x, y + BASE, z, 0.028); }, // 어깨가 둥근 작은 병 + 긴 마개
  jar: (x, y, z) => { put(turned(0.035, y, y + 0.055, 0, 0.003), x, z); band(x, y + 0.037, z, 0.035); band(x, y + BASE, z, 0.035); }, // 작은 크림 통
  wide: (x, y, z) => { put(turned(0.052, y, y + 0.03, 0, 0), x, z); put(turned(0.055, y + 0.028, y + 0.052, 0, 0.004), x, z); band(x, y + 0.028, z, 0.055); band(x, y + BASE, z, 0.052); }, // 뚜껑이 조금 넓은 납작한 통
  pump: (x, y, z) => { // 어깨가 둥근 큰 병 + 눌러 쓰는 꼭지
    put(shouldered(0.042, 0.014, y, 0.105, 0.135), x, z); put(turned(0.016, y + 0.135, y + 0.15, 0, 0.002), x, z); put(turned(0.006, y + 0.15, y + 0.172, 0, 0), x, z);
    box(1, x - 0.045, x + 0.012, y + 0.172, y + 0.184, z - 0.008, z + 0.008, true);
    band(x, y + 0.135, z, 0.016); band(x, y + BASE, z, 0.042);
  },
  tube: (x, y, z) => { put(turned(0.02, y, y + 0.03, 0, 0), x, z); put(squeezed(y + 0.03, y + 0.16, 0.022, 0.036), x, z); band(x, y + 0.03, z, 0.022); band(x, y + BASE, z, 0.02); }, // 마개를 아래로 세운 튜브
};
// 줄: 매다는 자리마다 위로 올라가(조금씩 안으로 모임) 작은 이음쇠에서 두 갈래로 벌어져 천장에 닿음
let knot = 0;
function rig(pts, cx, cz) {
  const level = 2;
  pts.forEach(([x, y, z]) => {
    const yc = 3.3 + ((knot++ * 7) % 5) * 0.11; // 이음쇠 높이는 조금씩 다르게
    const c = [cx + (x - cx) * 0.7, yc, cz + (z - cz) * 0.7];
    seg(level, [x, y, z], c);
    seg(1, [c[0], yc - 0.06, c[2]], [c[0], yc + 0.06, c[2]]);
    [-1, 1].forEach((e) => seg(level, c, [c[0] + e * 0.62, CEIL, c[2]]));
  });
}
HANG.forEach(([x, y, kind, size, items]) => {
  const z = ROW_Z, d = kind === 0 ? size * 0.7 : 0.24, w = kind === 0 ? size * 0.7 : size - 0.04;
  if (kind === 0) disc(x, y - TH, y, z, size);
  else box(1, x - size, x + size, y - TH, y, z - d, z + d, true);
  rig([[x - w, y, z - d], [x + w, y, z - d], [x - w, y, z + d], [x + w, y, z + d]], x, z);
  items.forEach(([name, dx, dz]) => ITEM[name](x + dx, y, z + dz));
});
// 두 제품이 함께 놓인 판의 줄: 양 끝에 두 가닥씩 네 줄 (가운데는 손이 드나들도록 비움)
{
  const x = BX + PR * 0.84, d = PR * 0.5;
  rig([[-x, TOP, BZ - d], [x, TOP, BZ - d], [-x, TOP, BZ + d], [x, TOP, BZ + d]], 0, BZ);
}
scene.add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(fills, 3)), paper));
sets.forEach((positions, i) => scene.add(new LineSegments2(new LineSegmentsGeometry().setPositions(positions), mats[i])));

// ── 두 제품이 놓인 판과 제품 (면을 채워 뒤의 선을 가림)
const BOARD_TH = 0.025; // 두 제품이 놓인 판의 두께 (옆에 매달린 접시·선반은 TH 그대로)
const PZ = 0.04; // 제품이 놓인 자리(앞뒤): 판의 가운데보다 조금 앞
const HOME = { A: V(-PX, TOP, PZ), B: V(PX, TOP, PZ) };
const products = {};
// 판: 양 끝이 둥근 긴 판 하나. 둘레를 따라 옆면을 세우고 위아래를 덮어 한 덩어리로 만듦 (옆선은 윤곽선 껍질이, 위아래 테두리는 선이 그림)
{
  const N = 48, edge = []; // 둘레의 점 [x, z, 바깥 방향 x, z]: 오른쪽 끝의 반원(뒤 → 바깥 → 앞), 이어서 왼쪽 끝의 반원(앞 → 바깥 → 뒤)
  [1, -1].forEach((e) => {
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI - Math.PI / 2, c = Math.cos(a) * e, d = Math.sin(a) * e; edge.push([e * BX + c * PR, BZ + d * PR, c, d]); }
  });
  const pos = [], nor = [], M = edge.length, y0 = TOP - BOARD_TH, y1 = TOP;
  const put = (x, y, z, nx, ny, nz) => { pos.push(x, y, z); nor.push(nx, ny, nz); };
  for (let i = 0; i < M; i++) {
    const p = edge[i], q = edge[(i + 1) % M];
    const side = (o, y) => put(o[0], y, o[1], o[2], 0, o[3]);
    side(p, y0); side(p, y1); side(q, y1); side(p, y0); side(q, y1); side(q, y0);
    put(0, y1, BZ, 0, 1, 0); put(q[0], y1, q[1], 0, 1, 0); put(p[0], y1, p[1], 0, 1, 0);
    put(0, y0, BZ, 0, -1, 0); put(p[0], y0, p[1], 0, -1, 0); put(q[0], y0, q[1], 0, -1, 0);
  }
  const slab = new THREE.BufferGeometry();
  slab.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  slab.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  boardSketch.solid(slab, scene);
  [y0, y1].forEach((y) => {
    const rim = [];
    for (let i = 0; i < M; i++) { const p = edge[i], q = edge[(i + 1) % M]; rim.push(p[0] + p[2] * 0.0006, y, p[1] + p[3] * 0.0006, q[0] + q[2] * 0.0006, y, q[1] + q[3] * 0.0006); }
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(rim), mats[1]); // 양옆 진열과 같은 선
    line.renderOrder = 2;
    scene.add(line);
  });
}
// 돌려 깎은 통: 반지름 r, 높이 y0~y1, 아래·위 모서리를 rb·rt 만큼 둥글림
function turned(r, y0, y1, rb, rt) {
  const pts = [new THREE.Vector2(0, y0)], N = 8;
  for (let i = 0; i <= (rb ? N : 0); i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(r - rb + Math.sin(a) * rb, y0 + rb - Math.cos(a) * rb)); }
  for (let i = rt ? 0 : N; i <= N; i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(r - rt + Math.cos(a) * rt, y1 - rt + Math.sin(a) * rt)); }
  pts.push(new THREE.Vector2(0, y1));
  return crease(new THREE.LatheGeometry(pts, 64));
}
["A", "B"].forEach((id) => {
  const { r, h, top } = PRODUCT[id], g = new THREE.Group();
  const ring = (radius, y) => { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(ringPts(radius * 1.004, y)), mats[3]); l.renderOrder = 2; g.add(l); }; // 다른 진열과 같은 선
  ring(r, BASE); // 바닥 둘레
  if (id === "A") {
    held.solid(turned(r, 0, h, 0, 0.014), g); // 몸통: 어깨가 둥근 낮은 통
    ring(r, h * 0.13); // 바닥 쪽의 띠
    const ball = (top - h) / 1.48, sink = ball * 0.48; // 마개: 아래가 몸통에 조금 묻힌 공
    held.solid(new THREE.SphereGeometry(ball, 40, 28).translate(0, h + sink, 0), g);
    ring(Math.sqrt(ball * ball - sink * sink), h + 0.0004);
  } else {
    held.solid(turned(r, 0, h, 0, 0.009), g); // 몸통: 긴 병
    ring(r, h * 0.1); ring(r, h * 0.925); // 아래·위의 띠
    const cap = r * 0.58;
    held.solid(turned(cap, h, top, 0, 0.003), g); // 마개
    ring(cap, h + BASE); ring(cap, top - 0.006); // 마개의 아래 띠는 마개가 어깨에 닿는 자리에 (이전: 4mm 위 — 마개의 옆선이 띠 아래로 조금 삐져나옴)
  }
  g.position.copy(HOME[id]);
  scene.add(g);
  products[id] = g;
});

// ── 손: 제품을 옆에서 감싸 쥠. 쥘 물건의 축(위 a → 아래 b)과 굵기를 손 모델 좌표(m)로 알려 주면 손가락이 거기에 닿을 때까지 굽습니다
// 손의 방향·기울기·모양은 사용자가 찍어 준 영상(왼손으로 통을 집는 1인칭 영상)에서 읽어 낸 값입니다 — tools/handtrack/jar.mjs
//   · 손바닥이 제품의 바깥 옆면을 향하고, 엄지 쪽이 위, 손가락은 보는 사람에게서 멀어지는 쪽으로 제품 뒤를 감쌈. 엄지는 제품의 앞을 가로지름
//   · GRIP_ROLL·GRIP_TURN: 손목이 손가락보다 낮게 손을 26도쯤 세움 — 엄지 쪽이 보는 사람을 향해, 검지가 위에 오고 엄지는 그 아래(손목 쪽)에서 나옴 (사용자가 화면 위에 그려 준 손).
//     더 세우면(-0.6) 손목 아래로 손바닥 뿌리가 튀어나와 팔 선이 불룩해지고, 덜 세우면(-0.2) 엄지가 손 위쪽에 얹힌 것처럼 붙어 보임. 손바닥은 제품의 옆면을 똑바로 향함
//   · 다가갈 때의 손은 영상의 벌린 손을 쓰지 않고, 쥔 자세를 벌려 놓은 모양을 씀 (아래 preshape·open)
// 엄지는 관절 각도로 풂 (handrig.js 의 solveThumb): 뿌리 관절은 손목 바로 앞의 자리를 축으로 사람 손이 움직이는 범위 안에서만 돌고, 바깥 두 마디는 한 축으로만 굽어 제품 앞면에 닿음.
//   마디마다 향할 방향을 직접 정해 주던 이전 방식은 뿌리 관절이 80도 가까이 돌아가 엄지두덩이 찌그러지고, 엄지가 손목에서 바로 튀어나온 대롱처럼 보였음 (영상의 실제 손과 대조해 고침)
//   pivotBack: 뿌리 관절이 도는 자리를 뿌리뼈에서 손목 쪽으로 물린 거리(m). 길게(0.02) 하면 엄지와 손바닥 사이 살이 지느러미처럼 넓게 펴짐
//   gap: 엄지를 제품 겉면에서 띄우는 틈(m),  level: 엄지 끝의 높이 — 검지 뿌리에서 제품의 축을 따라 아래로 잰 거리(m)
//   length: 엄지 바깥 두 마디의 길이 비율 (통 A 는 0.9 — 1 이면 엄지 끝이 통의 반대쪽 가장자리까지 가서 길어 보임)
//   open: 다가갈 때의 엄지 [쥔 엄지를 바깥으로 벌리는 각도(rad), 가운데 마디 굽힘, 끝 마디 굽힘]
// extend: 손가락이 제품 끝을 벗어나도 감기게 함,  preshape: 다가갈 때 네 손가락은 이만큼(m) 더 굵은 물건을 쥔 모양으로 벌어져 있음
const HOLD = { extend: 0.05, preshape: 0.035 };
// 제품이 손아귀(엄지와 검지 사이의 U자) 가운데에 앉도록, 쥘 물건의 축을 손목 쪽으로 당겨 놓고(GRIP_Y) 손바닥 살에 조금 묻힘(GRIP_GAP, 음수).
// 손바닥에서 띄우면(양수) 엄지두덩과 제품 사이에 틈이 생겨, 그 틈으로 제품 뒤를 감싼 손가락 뿌리가 비쳐 엄지 쪽 손목에 턱·갈고리 선처럼 보이고 손이 제품에서 떠 보임 (사용자 지적: 밀착이 안 됨·이음새가 매끄럽지 않음).
// 묻힌 자리에서도 손의 윤곽선이 그려지는 것은 위 held 의 면을 뒤로 물려 칠하기 때문. 가는 병(B)은 틈이 더 커서 조금 더 묻음. GRIP_Y 를 더 당기면(+0.006) 엄지가 통의 어깨로 치켜 올라감
const GRIP_Y = { A: -0.004, B: -0.004 }, GRIP_GAP = { A: -0.006, B: -0.009 };
const GRIP_H = { A: 0.058, B: 0.075 }; // 제품 바닥에서 손 가운데까지의 높이. 몸통의 가운데쯤을 쥠 (손목이 판에 닿지 않는 높이. 통 A 를 0.07 로 높이 쥐면 엄지가 어깨의 둥근 모서리에 걸림)
const GRIPS = {
  A: { r: PRODUCT.A.r, ...HOLD, thumbJoints: { pivotBack: 0.012, gap: 0.001, level: 0.007, length: 0.86, open: [0.32, 0.12, 0.08] } },
  B: { r: PRODUCT.B.r, ...HOLD, thumbJoints: { pivotBack: 0.012, gap: 0.001, level: 0.004, open: [0.45, 0.12, 0.08] } },
};
const GRIP_ROLL = { A: -0.45, B: -0.45 };
// 손을 손바닥 면 안에서 GRIP_ROLL 만큼 기울여 쥠: 제품은 똑바로 서 있고, 손목이 손가락보다 낮음
Object.entries(GRIPS).forEach(([id, g]) => {
  const at = (d) => [g.r + GRIP_GAP[id], GRIP_Y[id] - d * Math.sin(GRIP_ROLL[id]), 0.01 + d * Math.cos(GRIP_ROLL[id])]; // d: 손 가운데에서 제품의 축을 따라 아래로 잰 거리
  g.a = at(GRIP_H[id] - PRODUCT[id].h); g.b = at(GRIP_H[id]);
});
// 왼쪽 제품은 왼손, 오른쪽 제품은 오른손이 집습니다. 오른손은 왼손 모델을 좌우로 뒤집어 씁니다.
// (손·팔은 cm 단위로 만들어져 있어 1/100 로 줄여 놓음)
const limbs = {}, handRoots = {};
// 팔의 모양: 실제 손처럼 손목이 가장 잘록하고(손바닥 뿌리가 둥글게 나왔다가 손목에서 들어감), 팔은 몸 쪽으로 가며 굵어짐 — 사용자가 준 실제 손 사진 기준.
// fill 0: 손목을 조이는 그대로, narrow: 손에서 손목 굵기까지 좁아지는 길이(길게 해서 움푹 패이지 않고 완만하게), flare: 새끼손가락 쪽 옆선이 벌어지는 정도(절반만),
// gentle·outer: 손목이 꺾이는 구간(짧게 — 길면 팔이 손 방향을 따라 처졌다가 올라와 아래쪽이 불룩해짐)
const ARM_SHAPE = { fill: 0, narrow: 5, thick: 1, grow: 1, flare: 0.5, gentle: 6, outer: 3.5 };
// 제품 A 의 팔: 손목 쪽 팔뚝을 조금 가늘게(thick 0.8)·짧게 좁힘(narrow 2.5). 굵으면 팔뚝 윗면 선이 손등 위로 덮여 끝나 손 앞에 팔을 붙인 것처럼 보임
// (손날 살을 채우던 hand.heel 은 뺌: 쥐었을 때 그 살이 제품을 파고들어 손목 옆에 혹처럼 보이고 그 자리의 선이 끊겼음)
const THENAR = { thenar: { at: -0.012, radius: 0.04, passes: 40 } }; // 엄지두덩이 손목·손바닥과 만나는 자리의 접힘을 풀어 부드럽게 넘어가게 (hand3d.js makeHand 의 shape.thenar)
const ARM_SHAPE_ID = { A: { ...ARM_SHAPE, thick: 0.8, narrow: 2.5, hand: THENAR }, B: { ...ARM_SHAPE, hand: THENAR } };
const gripFrame = {}; // 손 좌표에서 본 제품의 방향(쥐었을 때)
["A", "B"].forEach((id) => {
  const root = (handRoots[id] = new THREE.Group());
  root.scale.set(id === "A" ? 0.01 : -0.01, 0.01, 0.01);
  root.visible = false;
  scene.add(root);
  loadHand().then((gltf) => {
    const limb = (limbs[id] = makeLimb(gltf, sketch.solid, GRIPS, root, ARM_SHAPE_ID[id]));
    const { a, b } = limb.hand.anchor[id];
    const up = a.clone().sub(b).normalize(), ref = V(0, 0, 1).addScaledVector(up, -up.z).normalize(); // 손바닥에서 제품 쪽
    gripFrame[id] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ref, up, ref.clone().cross(up))).invert();
  });
});

// ── 가상(AR) 요소: 제품을 집으면 매장 대부분으로 번지는 두 세계 (사용자가 준 무드보드 기준, 형태·질감은 모두 코드로 만든 것).
// World A: 매장이 안개 낀 이끼 홀로 바뀜 — 선화가 아니라 실제 사진에 가까운 톤.  World B: 방의 면에 번지는 색과 빛 (아래 따로)
const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), w = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), w);
}
const fbm = (x, z) => vnoise(x, z) * 0.5 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.2;

const SHARED = { uG: { value: 0 }, uProd: { value: V(0, 0, 0) }, uTime: { value: 0 } };
const NOISE = `
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p) { return vn(p) * 0.5 + vn(p * 2.03) * 0.3 + vn(p * 4.1) * 0.2; }
  // 둥근 덩이 무늬: 가장 가까운 씨앗까지의 거리. 이웃 여덟 칸만 봄
  float cells(vec3 p) { vec3 i = floor(p - 0.5), f = p - i; float d = 9.0;
    for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) {
      vec3 g = vec3(float(x), float(y), float(z)), c = i + g;
      vec3 r = g + 0.25 + 0.5 * vec3(h3(c), h3(c + 17.3), h3(c + 41.7)) - f; d = min(d, dot(r, r)); }
    return sqrt(d); }`;
const arRoot = new THREE.Group();
arRoot.visible = false;
scene.add(arRoot);
const growth = {};

// ── World A: 안개 낀 이끼 홀 (사용자가 준 참고 사진의 구조를 그대로 옮김)
// 가운데 안쪽 천장에 둥근 구멍이 뚫려 빛이 쏟아지고, 그 구멍에서 흰 천이 원통으로 드리워 속에서부터 빛남. 바닥은 굽이치는 이끼 언덕 — 천 앞은 환하게 빛이 고이고 앞쪽으로 올수록 어두워짐.
// 벽과 천장은 어두운 청록 안개에 잠김. 매장의 선(벽·천장·바닥 격자)은 이 면들 뒤에 가려지고, 손·제품·진열만 원래 그림대로 남음.
// 번지는 가장자리는 종이색 안개로 풀려, 아직 바뀌지 않은 선화 매장과 이어짐.
const A_ZC = -9.2, A_RO = 2.6; // 빛이 들어오는 구멍(과 천 원통)의 깊이, 반지름 (m)
const wallX = (z) => lerp(WALL.x0, WALL.x1, clamp((WALL.z0 - z) / (WALL.z0 - WALL.z1))); // 그 깊이에서 벽까지의 거리
// 둥근 쿠션 무늬: 가장 가까운 씨앗을 꼭대기로 하는 반구
function cushions(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  let best = 9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const cx = xi + a + hash2(xi + a, zi + b), cz = zi + b + hash2(xi + a + 31.7, zi + b + 11.3);
    best = Math.min(best, (x - cx) ** 2 + (z - cz) ** 2);
  }
  return Math.sqrt(Math.max(0, 1 - best / 0.62));
}
// 이끼 언덕의 높이: 벽 쪽으로 비탈져 오르고(둑), 안쪽은 크게 굽이치고, 그 위에 둥근 쿠션이 얹힘. 판과 팔이 있는 앞쪽 가운데는 낮게 둠
function groundA(x, z) {
  const xw = wallX(z), ax = Math.abs(x);
  const bank = 1.15 * Math.pow(ease(span(ax, xw - 2.6, xw + 0.2)), 1.4);
  const far = ease(span(-z, 1.2, 5.5));
  const roll = 0.6 * Math.max(0, fbm(x * 0.24 + 3.1, z * 0.24 + 1.7) - 0.3) * (0.25 + 0.75 * far) * (0.3 + 0.7 * ease(span(ax, 0.4, 2.4))); // 가운데는 천까지 이어지는 낮은 골
  const mound = 0.22 * cushions(x * 2.1 + 5, z * 2.1) + 0.09 * cushions(x * 4.6, z * 4.6 + 9);
  const stage = 0.45 * Math.exp(-(x * x + (z - A_ZC) ** 2) / (2 * 2.1 * 2.1)); // 천이 내려앉는 자리는 조금 솟음
  const near = 1 - 0.6 * Math.exp(-(x * x + z * z) / 3);
  return 0.04 + (bank + roll + mound) * near + stage;
}
// 언덕의 모양과 빛을 그림 한 장에 구워 둠 (x -8~8, z -16~4): 좌우 기울기 / 언덕이 드리우는 그림자 / 골의 어두움 / 앞뒤 기울기. 빛의 자리가 거의 변하지 않으므로 화소마다 매번 계산하지 않고 한 번만 구함
const A_MAP = { x0: -8, z0: -16, w: 16, d: 20, n: 512 };
const A_SUN = [0, 4.4, A_ZC + 1]; // 이끼를 비추는 빛의 자리: 구멍 아래, 천보다 조금 앞
const heightAt = (() => {
  const { x0, z0, w, d, n } = A_MAP, H = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = groundA(x0 + ((i + 0.5) / n) * w, z0 + ((j + 0.5) / n) * d);
  const at = (x, z) => {
    const u = clamp(((x - x0) / w) * n - 0.5, 0, n - 1.001), v = clamp(((z - z0) / d) * n - 0.5, 0, n - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * n + i;
    return lerp(lerp(H[k], H[k + 1], fu), lerp(H[k + n], H[k + n + 1], fu), fv);
  };
  at.H = H;
  return at;
})();
const heightTex = (() => {
  const { x0, z0, w, d, n } = A_MAP, data = new Uint16Array(n * n * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) / n) * w, z = z0 + ((j + 0.5) / n) * d, h = heightAt.H[j * n + i];
    // 그림자: 빛 쪽으로 걸어가며 언덕에 가리는지 봄
    let lx = A_SUN[0] - x, ly = A_SUN[1] - h, lz = A_SUN[2] - z;
    const len = Math.hypot(lx, ly, lz);
    lx /= len; ly /= len; lz /= len;
    let sh = 1;
    for (let s = 0, t = 0.08; s < 10; s++, t *= 1.5) sh = Math.min(sh, (5 * (h + 0.04 + ly * t - heightAt(x + lx * t, z + lz * t))) / t);
    // 골: 둘레보다 낮은 자리
    const e = 0.2, around = 0.25 * (heightAt(x + e, z) + heightAt(x - e, z) + heightAt(x, z + e) + heightAt(x, z - e));
    const g = 0.04, k = (j * n + i) * 4; // 기울기: 이끼의 면이 향하는 쪽을 화소마다 여기서 읽음 (언덕의 그물을 성기게 짜도 둔덕의 음영이 그대로 남음)
    data[k] = half((heightAt(x + g, z) - heightAt(x - g, z)) / (2 * g)); data[k + 1] = half(clamp(sh));
    data[k + 2] = half(clamp(1 - 5 * (around - h), 0.15, 1)); data[k + 3] = half((heightAt(x, z + g) - heightAt(x, z - g)) / (2 * g));
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
})();
// 무늬 그림 한 장(되풀이되게 이어 붙는 256칸): 빨강·초록 = 서로 다른 알갱이, 파랑 = 둥근 덩이 무늬(가장 가까운 씨앗까지의 거리, 16칸), 알파 = 부드러운 얼룩.
// 화소마다 무늬를 계산하지 않고 여기서 읽음 (계산으로 만들면 한 프레임이 두 배 넘게 느려져 스크롤이 끊김)
const noiseTex = (() => {
  const n = 256, C = 16, data = new Uint8Array(n * n * 4), seeds = [];
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) seeds.push(i + 0.15 + 0.7 * hash2(i + 3.1, j + 7.7), j + 0.15 + 0.7 * hash2(i + 19.3, j + 2.9));
  const waves = [];
  for (let k = 0; k < 9; k++) waves.push(Math.round(hash2(k, 1.5) * 8 - 4), Math.round(hash2(k, 8.5) * 8 - 4), hash2(k, 4.2) * 6.283);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 4, x = (i / n) * C, y = (j / n) * C, xi = Math.floor(x), yi = Math.floor(y);
    let best = 9, sum = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const ci = (xi + a + C) % C, cj = (yi + b + C) % C, q = (cj * C + ci) * 2;
      best = Math.min(best, (x - (seeds[q] - ci + xi + a)) ** 2 + (y - (seeds[q + 1] - cj + yi + b)) ** 2);
    }
    for (let w = 0; w < waves.length; w += 3) sum += Math.sin(6.283185 * ((waves[w] * i) / n + (waves[w + 1] * j) / n) + waves[w + 2]);
    data[k] = 255 * hash2(i * 1.37 + 0.5, j * 2.11 + 0.5); data[k + 1] = 255 * hash2(i * 0.73 + 41.3, j * 1.91 + 17.9);
    data[k + 2] = 255 * clamp(Math.sqrt(best)); data[k + 3] = 255 * clamp(0.5 + sum / 5.2);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
})();
// uFront: 이 공간이 매장 안쪽 끝에서부터 어디까지 나와 있는지(깊이 z, m), uLean: 제품을 옮긴 쪽(-1~1) — 빛과 천이 그쪽으로 조금 쏠림
const A_UNI = {
  uTime: SHARED.uTime, uFront: { value: -20 }, uAdd: { value: 0 }, uLean: { value: 0 }, uInk: { value: new THREE.Color(0x1f1f1f) },
  uPaper: { value: new THREE.Color(PAPER) }, tH: { value: heightTex }, tN: { value: noiseTex },
};
const A_HEAD = `
  uniform float uTime, uFront, uAdd, uLean; uniform vec3 uPaper; uniform sampler2D tN;
  varying vec3 vW; varying vec3 vN;
  const float ZC = ${A_ZC.toFixed(2)}, RO = ${A_RO.toFixed(2)}, CEIL = ${CEIL.toFixed(2)};
  ${NOISE}
  // 이 공간은 매장의 안쪽만 차지함: 깊이 uFront 보다 안쪽이 이 공간이고, 바닥의 이끼는 벽·천장보다 uAdd(2.6m)만큼 더 앞으로 흘러나옴.
  // 돌려주는 값 = 경계에서 안쪽으로 들어온 정도(0.9m 에 1): 0 아래는 매장 그대로 / 0~2.6 은 그물 선 / 0.9~2.2 부터 조각이 하나둘 채워짐 / 3 을 넘으면 온전한 공간
  float reveal(vec3 P) {
    float zf = uFront + uAdd;
    vec2 q = P.xz + P.y * vec2(0.7, 0.4);
    return (zf - P.z) / 0.9 + (texture2D(tN, q * 0.045).a - 0.5) * 2.2 + (texture2D(tN, q * 0.21 + 0.3).a - 0.5) * 1.2;
  }
  // 그 방향의 공기 색: 빛이 내려오는 가운데 쪽을 볼수록 밝은 민트, 그 밖은 깊은 청록
  vec3 air(vec3 d) {
    float k = pow(max(dot(d, normalize(vec3(uLean * 0.4, 3.1, ZC) - cameraPosition)), 0.0), 16.0);
    return mix(vec3(0.004, 0.026, 0.030), vec3(0.20, 0.56, 0.48), k);
  }
  vec3 fogged(vec3 c, vec3 P, float amount) { vec3 d = P - cameraPosition; float far = length(d); return mix(c, air(d / far), (1.0 - exp(-far * 0.045)) * amount); }
  vec3 filmic(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); } // 밝은 곳은 하얗게 타고 어두운 곳은 눌리는, 사진 같은 밝기 곡선
`;
const A_CUT = "float tile = h3(floor(vW * 14.0)), m = reveal(vW); if (m < 0.9 + tile * 1.3) discard;"; // 경계는 7cm 조각으로 흩어지며 사라짐 (바깥으로 갈수록 성기게)
const A_END = `
  // 경계의 조각은 옅음: 종이색에 그 자리의 색조만 살짝 얹은 색에서 시작해 안쪽으로 갈수록 제 색이 됨 (어두운 벽이 회색 연기처럼 번지지 않게, 흰색을 섞지 않고 색조를 남김)
  c = filmic(c);
  c = mix(mix(uPaper, c / max(max(c.r, c.g), max(c.b, 0.001)), 0.3), c, smoothstep(1.4, 3.6, m + (fract(tile * 7.31) - 0.5) * 0.9)); // 조각마다 조금씩 다르게 짙어져, 옅은 조각과 짙은 조각이 섞이며 넘어감
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
`;
const A_VERT = "varying vec3 vW; varying vec3 vN; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }";
// 이 공간은 화소마다 계산이 무거워, 매장 그림에 바로 그리지 않고 작은 그림(aRT, 화면의 CSS 화소 크기 — 레티나에서는 가로세로 절반)에 따로 그린 뒤 매장 그림에 깊이와 함께 얹음 (아래 aShow)
const aScene = new THREE.Scene();
const worldA = new THREE.Group();
aScene.add(worldA);

// 이끼 언덕
const aMoss = new THREE.ShaderMaterial({
  uniforms: { ...A_UNI, uAdd: { value: 2.6 } }, vertexShader: A_VERT,
  fragmentShader: `
    ${A_HEAD}
    uniform sampler2D tH;
    void main() {
      ${A_CUT}
      // 언덕의 기울기·그림자·골의 어두움: 구워 둔 그림에서 읽음
      vec4 baked = texture2D(tH, (vW.xz - vec2(${A_MAP.x0.toFixed(1)}, ${A_MAP.z0.toFixed(1)})) / vec2(${A_MAP.w.toFixed(1)}, ${A_MAP.d.toFixed(1)}));
      vec3 N = normalize(vec3(-baked.r, 1.0, -baked.a));
      vec3 toEye = cameraPosition - vW; float far = length(toEye); vec3 E = toEye / far;
      float fw = sqrt(length(dFdx(vW)) * length(dFdy(vW))); // 이 자리에서 그림의 한 화소가 덮는 크기(m)
      // 알갱이: 거리에 맞춰 잘기를 바꿔, 가까이서도 멀리서도 화면에서 두세 화소 크기로 남음 (이끼를 찍은 사진의 자글자글한 결. 정해진 잘기의 무늬는 멀리서 뭉개져 찰흙처럼 보임)
      vec2 uv = vW.xz + vW.y * vec2(0.37, 0.21);
      float l = log2(max(fw, 0.0002) * 1.5), fl = floor(l), s = exp2(-fl) / 256.0, f = l - fl;
      vec4 n0 = textureLod(tN, uv * s, 0.0), n1 = textureLod(tN, uv * s * 0.5, 0.0), n2 = textureLod(tN, uv * s * 0.25, 0.0);
      float grain = 0.65 * mix(n0.r, n1.r, f) + 0.35 * mix(n1.g, n2.g, f);
      // 손바닥만 한 뭉치: 가까이에서만 보임. 뭉치 사이의 틈은 어두움
      float k1 = 1.0 - smoothstep(0.15, 0.6, fw * 9.0);
      float cd = texture2D(tN, vW.xz * (9.0 / 16.0)).b;
      float hgt = 0.035 * sqrt(max(0.0, 1.0 - cd * cd / 0.55)) * k1 + 1.2 * fw * grain;
      vec3 dpx = dFdx(vW), dpy = dFdy(vW); float hx = dFdx(hgt), hy = dFdy(hgt);
      vec3 r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);
      vec3 Nb = normalize(abs(det) * N - sign(det) * (hx * r1 + hy * r2));
      // 빛: 가운데 안쪽 천장의 구멍에서 비스듬히 내려옴. 천 앞에 환하게 고이고, 보는 사람 쪽으로 올수록 잦아듦
      vec3 L = normalize(vec3(${A_SUN[0].toFixed(1)}, ${A_SUN[1].toFixed(1)}, ${A_SUN[2].toFixed(2)}) - vW);
      vec2 pc = (vW.xz - vec2(uLean * 0.8, ZC + 2.8)) * vec2(1.2, 1.0);
      float pool = exp(-dot(pc, pc) / 7.5) + 0.004;
      float sh = baked.g, ao = baked.b * mix(1.0, 0.45 + 0.55 * smoothstep(0.8, 0.45, cd), k1);
      // 빛이 얼룩져 떨어짐 (천천히 흐름)
      float cloud = mix(0.42, 1.0, smoothstep(0.34, 0.6, texture2D(tN, vW.xz / 23.0 + vec2(uTime * 0.0006, 0.4)).a));
      // 이끼의 색: 넓은 얼룩으로 짙은 초록과 연두가 섞이고, 알갱이마다 밝기가 달라 끝이 밝게 빛남
      float tone = texture2D(tN, vW.xz / 15.0 + 0.3).a;
      vec3 alb = mix(vec3(0.040, 0.180, 0.020), vec3(0.210, 0.480, 0.028), smoothstep(0.3, 0.75, tone)) * (0.5 + 1.0 * grain);
      alb = mix(alb, vec3(0.50, 0.72, 0.10), smoothstep(0.6, 0.9, grain) * 0.45);
      float diff = clamp((dot(Nb, L) + 0.06) / 1.06, 0.0, 1.0);
      float rim = pow(1.0 - max(dot(Nb, E), 0.0), 3.0) * (0.5 - 0.5 * dot(L, E)); // 빛을 등진 둔덕의 능선이 솜털처럼 빛남
      vec3 sun = vec3(1.0, 1.02, 0.80) * 10.0 * pool * cloud * sh;
      vec3 c = alb * (sun * diff + vec3(0.016, 0.060, 0.060) * (0.22 + 2.0 * pool)) * ao + alb * sun * rim * 0.7;
      c = fogged(c, vW, 1.0);
      ${A_END}
    }`,
});
{
  const NU = 180, NV = 230, pos = [], idx = []; // 그물은 윤곽만 맡음(음영은 구운 그림에서). 가까운 쪽은 촘촘히, 먼 쪽은 성기게 — 멀리서 화소보다 작은 세모가 수없이 겹치면 그리는 데 오래 걸림
  for (let j = 0; j <= NV; j++) {
    const z = 2.8 - 18 * Math.pow(j / NV, 1.4), xw = wallX(z) + 0.4;
    for (let i = 0; i <= NU; i++) {
      const x = lerp(-xw, xw, i / NU);
      pos.push(x, heightAt(x, z), z);
      if (j < NV && i < NU) { const k = j * (NU + 1) + i; idx.push(k, k + 1, k + NU + 1, k + 1, k + NU + 2, k + NU + 1); }
    }
  }
  const land = new THREE.BufferGeometry();
  land.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  land.setIndex(idx);
  worldA.add(new THREE.Mesh(land, aMoss));
}

// 벽·천장·안쪽 끝: 어두운 면. 천에서 나온 빛을 조금 받고, 멀수록 안개에 잠김. 천장의 구멍은 하얗게 탐
const aShell = new THREE.ShaderMaterial({
  uniforms: A_UNI, vertexShader: A_VERT, side: THREE.DoubleSide,
  fragmentShader: `
    ${A_HEAD}
    void main() {
      ${A_CUT}
      vec3 N = normalize(vN);
      float along = vW.z - vW.x * 0.3; vec2 q = abs(N.y) < 0.5 ? vec2(along, vW.y) : vW.xz;
      float stain = texture2D(tN, q / 9.0).a, fine = texture2D(tN, q * 0.7).r;
      float drape = abs(N.y) < 0.5 ? 0.55 + 0.6 * texture2D(tN, vec2(along, 0.37)).a : 1.0; // 벽은 세로로 드리운 어두운 막 같은 결
      vec3 alb = vec3(0.050, 0.065, 0.062) * (0.6 + 0.7 * stain) * (0.9 + 0.2 * fine) * drape;
      vec3 Lv = vec3(uLean * 0.4, 2.9, ZC) - vW; float d2 = dot(Lv, Lv);
      vec3 c = alb * (vec3(0.8, 1.0, 0.9) * 9.0 * max(dot(N, normalize(Lv)), 0.0) / (3.0 + d2) + vec3(0.012, 0.036, 0.034));
      if (N.y < -0.5) {
        float r = distance(vW.xz, vec2(0.0, ZC));
        c += vec3(0.75, 1.0, 0.92) * 0.8 * exp(-max(r - RO, 0.0) * 1.3); // 구멍 둘레로 번지는 빛
        c = mix(c, vec3(7.0, 7.4, 7.2), 1.0 - smoothstep(RO - 0.04, RO + 0.02, r));
      }
      c = fogged(c, vW, 1.0);
      ${A_END}
    }`,
});
{
  const pos = [], nor = [], quad = (a, b, c, d, n) => { [a, b, c, a, c, d].forEach((q) => { pos.push(...q); nor.push(...n); }); };
  [-1, 1].forEach((sd) => {
    const dx = WALL.x1 - WALL.x0, dz = WALL.z1 - WALL.z0, len = Math.hypot(dx, dz);
    const inX = -sd * Math.abs(dz / len), inZ = Math.abs(dx / len), o = 0.08; // 방 안쪽을 보는 방향, 원래 벽에서 띄우는 거리 (작은 그림의 깊이로도 선화의 벽 선이 비쳐 나오지 않을 만큼)
    const a = [sd * (WALL.x0 - dx * 0.06) + inX * o, WALL.z0 - dz * 0.06 + inZ * o], b = [sd * WALL.x1 + inX * o, WALL.z1 + inZ * o];
    quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], CEIL, b[1]], [a[0], CEIL, a[1]], [inX, 0, inZ]);
  });
  quad([-9, CEIL - 0.08, 4.2], [9, CEIL - 0.08, 4.2], [9, CEIL - 0.08, -15], [-9, CEIL - 0.08, -15], [0, -1, 0]);
  quad([-2.4, 0, WALL.z1 + 0.1], [2.4, 0, WALL.z1 + 0.1], [2.4, CEIL, WALL.z1 + 0.1], [-2.4, CEIL, WALL.z1 + 0.1], [0, 0, 1]);
  const room = new THREE.BufferGeometry();
  room.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  room.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  const shell = new THREE.Mesh(room, aShell);
  shell.frustumCulled = false;
  worldA.add(shell);
}

// 천: 구멍의 뒤쪽 둘레에서 바닥까지 드리운 반원통 (무대의 뒷막처럼 오목한 안쪽이 보임 — 그 위로 구멍이 타원으로 보임). 잔주름이 위에서 아래로 흐르고, 아래로 갈수록 크게 휘감기며 천천히 흔들림. 속에서 빛이 비쳐 나와, 주름의 정면은 환하고 옆면은 어두움
const aCloth = new THREE.ShaderMaterial({
  uniforms: A_UNI, side: THREE.DoubleSide,
  vertexShader: `
    attribute float aT;
    uniform float uTime, uLean;
    varying vec3 vW; varying vec3 vN; varying float vFold;
    const float ZC = ${A_ZC.toFixed(2)}, RO = ${A_RO.toFixed(2)}, CEIL = ${CEIL.toFixed(2)};
    vec3 cloth(float th, float y) {
      float t = 1.0 - y / CEIL; // 0 천장 → 1 바닥
      float a = th + 0.5 * t * t + 0.05 * sin(uTime * 0.21 + y * 0.9) * t;
      float r = RO * (1.0 + 0.05 * t)
        + sin(a * 64.0 + 1.6 * sin(a * 7.0)) * (0.012 + 0.02 * t)
        + sin(a * 23.0 + 2.0 * t + 1.0) * 0.06 * smoothstep(0.0, 0.4, t)
        + sin(a * 9.0 + 3.0 * t + 4.0) * 0.12 * smoothstep(0.1, 0.7, t)
        + sin(a * 4.0 - 6.0 * t + uTime * 0.1) * 0.3 * t * t;
      vec2 sway = vec2(0.14 * sin(uTime * 0.17) + 0.25 * uLean, 0.1 * cos(uTime * 0.13)) * t * t;
      return vec3(cos(th) * r + sway.x, y, ZC + sin(th) * r + sway.y);
    }
    void main() {
      vec3 p = cloth(aT, position.y), pa = cloth(aT + 0.003, position.y), py = cloth(aT, position.y + 0.02);
      vN = normalize(cross(pa - p, py - p)); // 원통의 안쪽(보는 쪽)을 향함
      float t = 1.0 - position.y / CEIL;
      vFold = (length(p.xz - vec2(0.0, ZC)) - RO * (1.0 + 0.05 * t)) / (0.05 + 0.4 * t);
      vW = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    ${A_HEAD}
    varying float vFold;
    void main() {
      ${A_CUT}
      vec3 N = normalize(vN), E = normalize(cameraPosition - vW);
      vec3 R = -normalize(vec3(vW.x, 0.0, vW.z - ZC)); // 원통의 가운데 쪽
      float t = 1.0 - vW.y / CEIL;
      float thru = mix(0.22, 1.0, pow(clamp(dot(N, R), 0.0, 1.0), 2.5)) * (0.7 + 0.3 * smoothstep(-0.5, 0.6, vFold)); // 뒤로 물러난 골은 더 어두움 // 주름의 옆면은 어둡고 정면은 환함
      thru *= mix(0.55, 1.0, smoothstep(0.0, 0.55, abs(dot(N, E))));     // 둘레로 돌아가는 가장자리는 천이 겹쳐 어두움
      float lit = mix(1.7, 0.5, smoothstep(0.0, 0.8, t));               // 위(빛이 들어오는 구멍)일수록 하얗게 탐
      vec3 c = mix(vec3(0.12, 0.34, 0.32), vec3(0.90, 1.0, 0.96), thru) * lit;
      c *= mix(vec3(1.0), vec3(0.62, 0.95, 0.66), smoothstep(0.55, 1.0, t) * 0.7); // 아래쪽은 이끼에서 올라온 초록빛
      c *= 0.94 + 0.12 * texture2D(tN, vec2(atan(R.z, R.x) * 0.35, vW.y * 0.006)).r;
      c = fogged(c, vW, 0.6);
      ${A_END}
    }`,
});
{
  const NT = 460, NY = 90, T0 = Math.PI - 0.2, T1 = 2 * Math.PI + 0.2, pos = [], aT = [], idx = []; // 구멍의 뒤쪽 반 둘레(와 양옆으로 조금 더)에만 드리움 — 보는 사람은 그 안쪽 면을 봄
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NT; i++) {
    pos.push(0, CEIL * (1 - j / NY), 0); aT.push(lerp(T0, T1, i / NT));
    if (j < NY && i < NT) { const k = j * (NT + 1) + i; idx.push(k, k + 1, k + NT + 1, k + 1, k + NT + 2, k + NT + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aT", new THREE.Float32BufferAttribute(aT, 1));
  geo.setIndex(idx);
  const cloth = new THREE.Mesh(geo, aCloth);
  cloth.frustumCulled = false;
  worldA.add(cloth);
}

// 공기: 깊이마다 세운 옅은 안개 장막. 구멍에서 퍼지며 내려오는 빛의 원뿔 안에서는 밝고, 바닥 가까이는 짙음. 깊이마다 따로 있어 걸어 들어갈 때 겹겹이 어긋나 보임
const aHaze = new THREE.ShaderMaterial({
  uniforms: { ...A_UNI, uA: { value: 0 } }, vertexShader: A_VERT, transparent: true, depthWrite: false,
  fragmentShader: `
    ${A_HEAD}
    uniform float uA;
    void main() {
      float m = reveal(vW); if (m < 0.0) discard;
      // 빛기둥: 천장의 구멍에서 바닥의 빛 고인 자리로 비스듬히 내려옴. 그 안의 공기만 밝고, 결이 져서 천천히 흐름
      float up = clamp(vW.y / CEIL, 0.0, 1.0), drop = CEIL - vW.y;
      vec2 ax = mix(vec2(uLean * 0.8, ZC + 2.8), vec2(0.0, ZC), up);
      float r = distance(vW.xz, ax), rc = mix(2.3, RO * 0.95, up);
      float cone = 1.0 - smoothstep(rc * 0.45, rc * 1.2, r);
      float streak = 0.5 + 1.0 * texture2D(tN, vec2(atan(vW.z - ax.y, vW.x - ax.x) * 0.6, drop * 0.03 - uTime * 0.003)).a;
      float n = texture2D(tN, vec2(vW.x * 0.06 + uTime * 0.002, vW.y * 0.09 + vW.z * 0.031)).a;
      vec3 c = filmic(mix(vec3(0.006, 0.04, 0.045), vec3(0.50, 0.92, 0.80), cone * streak));
      float a = uA * (0.35 + 0.9 * n) * (0.35 + 1.5 * cone) * (1.0 + 0.9 * exp(-vW.y * 1.2)) * smoothstep(1.0, 3.2, m);
      gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
      #include <colorspace_fragment>
    }`,
});
[-3.0, -4.6, -5.8, -6.8, -7.8].forEach((z) => {
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(16, CEIL).translate(0, CEIL / 2, z), aHaze);
  plane.renderOrder = -1;
  worldA.add(plane);
});
// 빛 번짐: 천 바로 앞에 세운 장막에 더해 그리는 빛 — 천 둘레로 퍼지는 환한 기운과, 구멍 위에서 부채꼴로 내려오는 빛줄기
const aLight = new THREE.ShaderMaterial({
  uniforms: { ...A_UNI, uA: { value: 0 } }, vertexShader: A_VERT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  fragmentShader: `
    ${A_HEAD}
    uniform float uA;
    void main() {
      float m = reveal(vW); if (m < 0.0) discard;
      vec2 q = (vW.xy - vec2(uLean * 0.2, 3.5)) / vec2(3.6, 3.0);
      float glow = exp(-dot(q, q) * 1.4);
      vec2 s = vW.xy - vec2(0.0, CEIL + 2.2); float a = atan(s.x, -s.y) - uLean * 0.06, len = length(s);
      float rays = pow(texture2D(tN, vec2(a * 3.0, uTime * 0.004)).a, 2.0) * smoothstep(0.75, 0.2, abs(a)) * smoothstep(8.5, 3.0, len) * smoothstep(1.5, 2.6, len);
      gl_FragColor = vec4(0.55, 1.0, 0.86, (glow * 0.09 + rays * 0.3) * uA * smoothstep(1.0, 3.2, m));
    }`,
});
{
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(16, 9).translate(0, 3, A_ZC + 0.4), aLight);
  plane.renderOrder = -1;
  worldA.add(plane);
}

// 먼지: 빛기둥 안에서 천천히 떠오르는 작은 빛 알갱이
const aDust = new THREE.ShaderMaterial({
  uniforms: { ...A_UNI, uA: { value: 0 }, uPx: { value: 1000 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    attribute vec4 aSeed;
    uniform float uTime, uFront, uLean, uA, uPx; varying float vA;
    const float ZC = ${A_ZC.toFixed(2)}, RO = ${A_RO.toFixed(2)}, CEIL = ${CEIL.toFixed(2)};
    void main() {
      float up = fract(aSeed.y + uTime * 0.006 * (0.4 + aSeed.w));
      vec2 ax = mix(vec2(uLean * 0.8, ZC + 2.8), vec2(0.0, ZC), up);
      float ang = aSeed.x * 6.2832 + uTime * 0.05 * (aSeed.w - 0.5), rad = sqrt(aSeed.z) * mix(2.6, RO, up);
      vec3 p = vec3(ax.x + cos(ang) * rad + 0.15 * sin(uTime * 0.3 + aSeed.w * 40.0), up * CEIL + 0.1 * sin(uTime * 0.23 + aSeed.x * 30.0), ax.y + sin(ang) * rad * 0.8);
      vec4 mv = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float seen = step(p.z, uFront - 2.5);
      gl_PointSize = uPx * (0.006 + 0.012 * aSeed.w) / -mv.z * seen; // 6~18mm 알갱이를 화소 크기로
      vA = uA * (0.25 + 0.75 * (1.0 - sqrt(aSeed.z))) * seen * (0.5 + 0.5 * sin(uTime * (0.6 + aSeed.w) + aSeed.x * 50.0));
    }`,
  fragmentShader: "varying float vA; void main() { gl_FragColor = vec4(0.8, 1.0, 0.9, vA * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5))); }",
});
{
  const N = 280, seed = [];
  for (let i = 0; i < N * 4; i++) seed.push(hash2(i * 0.37 + 1.1, i * 0.11 + 5.3));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 4));
  const dust = new THREE.Points(geo, aDust);
  dust.frustumCulled = false;
  worldA.add(dust);
}

// 따로 그린 공간을 매장 그림에 얹음: 색과 함께 깊이도 옮겨 적어, 손·제품·진열은 그 앞에 그려지고 선화의 벽·천장·바닥 선은 그 뒤로 가려짐. 필름 입자는 여기서 화면 해상도로 넣음
const aRT = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) });
aRT.texture.colorSpace = THREE.SRGBColorSpace;
const aShow = new THREE.ShaderMaterial({
  uniforms: { tC: { value: aRT.texture }, tD: { value: aRT.depthTexture }, uTime: SHARED.uTime },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
    uniform sampler2D tC, tD; uniform float uTime; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tC, vUv);
      if (c.a < 0.5) discard;
      gl_FragDepth = texture2D(tD, vUv).r;
      gl_FragColor = vec4(c.rgb, 1.0);
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(vec3(gl_FragCoord.xy, fract(uTime) * 61.0), vec3(127.1, 311.7, 74.7))) * 43758.5453) - 0.5) * 0.03;
    }`,
});
growth.A = new THREE.Group();
arRoot.add(growth.A);
{
  const show = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), aShow);
  show.frustumCulled = false;
  growth.A.add(show);
}
// 경계의 그물 선: 이 공간의 바닥·벽·천장을 성긴 세모 그물로 짜서, 조각이 채워지기 전의 바깥쪽에 잉크 선으로만 그림 → 실사 공간이 선화 매장으로 풀려 나감.
// 선은 또렷해야 하므로 작은 그림이 아니라 매장 그림에 바로 그림
const wireMat = (add) => new THREE.ShaderMaterial({
  uniforms: { ...A_UNI, uAdd: { value: add } }, wireframe: true, transparent: true, depthWrite: false,
  vertexShader: `varying vec3 vW; varying vec3 vN;
    void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = vec3(0.0, 1.0, 0.0);
      vec4 mv = viewMatrix * vec4(vW, 1.0); mv.xyz *= 1.0 - 0.04 / length(mv.xyz); // 면보다 4cm 앞에 그려, 채워진 조각에 묻히지 않게
      gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `
    ${A_HEAD}
    uniform vec3 uInk;
    void main() {
      float m = reveal(vW); if (m < 0.0) discard;
      gl_FragColor = vec4(uInk, 0.3 * smoothstep(0.0, 0.7, m) * (1.0 - smoothstep(1.2, 3.0, m)));
      #include <colorspace_fragment>
    }`,
});
{
  // 그물 한 벌: at(u, v) 가 자리를 돌려주는 장들을 모아 한 덩어리로
  const net = (add, sheets) => {
    const pos = [], idx = [];
    sheets.forEach(([nu, nv, at]) => {
      const o = pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        pos.push(...at(i / nu, j / nv));
        if (j < nv && i < nu) { const k = o + j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1); }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const wire = new THREE.Mesh(geo, wireMat(add));
    wire.frustumCulled = false;
    wire.renderOrder = 3;
    growth.A.add(wire);
  };
  const Z0 = 0.6, Z1 = WALL.z1;
  net(2.6, [[22, 44, (u, v) => { const z = lerp(Z0, Z1, v), x = lerp(-1, 1, u) * (wallX(z) - 0.1); return [x, heightAt(x, z) + 0.01, z]; }]]); // 바닥(이끼 언덕)
  net(0, [
    ...[-1, 1].map((sd) => [26, 8, (u, v) => { const z = lerp(Z0, Z1, u); return [sd * (wallX(z) - 0.08), lerp(0.5, CEIL - 0.08, v), z]; }]), // 양쪽 벽
    [12, 26, (u, v) => { const z = lerp(Z0, Z1, v); return [lerp(-1, 1, u) * (wallX(z) - 0.08), CEIL - 0.08, z]; }], // 천장
  ]);
}

// ── World B: 흐릿하게 빛나는 꽃밭 (사용자가 준 참고 그림의 감성: 초점이 나간 듯 부드럽고, 파랑·보라에서 분홍·복숭아로 넘어가는 그라데이션, 바닥 가득한 꽃, 뒤에서 들어오는 빛줄기)
// 벽에 색을 칠하는 것이 아니라 A 처럼 하나의 공간을 작은 그림에 따로 그림: 하늘처럼 번지는 색(bShell) · 바닥을 채운 꽃과 잎(bFlower) · 여기저기 나는 작은 나비 · 매장의 선을 따라 들어오는 빛줄기(bBeam).
// 그 그림을 한 번 더 흐리게 만들어(bSoft) 또렷한 것과 섞어 얹음 → 형태는 남고 가장자리는 빛에 번짐. 매장 안쪽만 차지하고, 경계는 그냥 서서히 옅어짐
const lin = (hex) => new THREE.Color(hex); // 색은 선형 값으로 저장됨
const bScene = new THREE.Scene();
const bSharp = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) });
const bSoft = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), bTemp = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
const bBack = new THREE.WebGLRenderTarget(4, 4); // 배경(하늘빛 면과 바닥)만 따로 그린 그림: 색과, 빛이 닿는 정도(알파). 합칠 때 이 그림의 가장자리를 고운 입자로 흩음
[bSharp, bSoft, bTemp, bBack].forEach((rt) => { rt.texture.colorSpace = THREE.SRGBColorSpace; });
const fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new THREE.Scene(), fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
fsQuad.frustumCulled = false;
fsScene.add(fsQuad);
const blurMat = new THREE.ShaderMaterial({
  uniforms: { tMap: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false,
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D tMap; uniform vec2 uDir; varying vec2 vUv;
    void main() { vec4 c = texture2D(tMap, vUv) * 0.227027;
      c += (texture2D(tMap, vUv + uDir * 1.384615) + texture2D(tMap, vUv - uDir * 1.384615)) * 0.316216;
      c += (texture2D(tMap, vUv + uDir * 3.230769) + texture2D(tMap, vUv - uDir * 3.230769)) * 0.070270;
      gl_FragColor = c; }`,
});
// uLamp·uAim: 들고 있는 제품의 자리와 거기서 나가는 빛의 방향 — 이 공간은 그 빛이 닿은 자리에서만 보임 (손전등처럼. 매장은 그대로 있고 빛이 훑는 곳만 이 세계로 비침), uOn: 빛의 세기 0~1,
// uWarm: 제품을 옮긴 쪽(-1~1) — 그쪽이 따뜻한 색으로 기욺, uPx: 1m 가 1m 앞에서 차지하는 화소 수
const B_UNI = {
  uTime: SHARED.uTime, uLamp: { value: V(0, 1.4, 0.3) }, uAim: { value: V(0, 0, -1) }, uOn: { value: 0 }, uTrail: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, -1, 0)) }, uWarm: { value: 0 }, uPx: { value: 400 }, tN: { value: noiseTex },
  // 배경색 (참고 그림 그대로): 위는 푸른빛 → 잿빛 도는 연보라 → 탁한 분홍 → 아래는 살구·연어빛. cDusk: 왼쪽의 어두운 보라, cCoral: 아래쪽에 번지는 주황빛
  cTop: { value: lin("#5f8fc6") }, cSky: { value: lin("#86a6c8") }, cLav: { value: lin("#a5a6ba") }, cMauve: { value: lin("#c2a2a6") }, cSalmon: { value: lin("#e3a898") },
  cCoral: { value: lin("#eb9e81") }, cDusk: { value: lin("#8a7c96") }, cGlow: { value: lin("#e9d6da") },
};
const B_HEAD = `
  uniform float uTime, uOn, uWarm, uPx; uniform vec3 uLamp, uAim; uniform vec4 uTrail[10]; uniform sampler2D tN;
  uniform vec3 cTop, cSky, cLav, cMauve, cSalmon, cCoral, cDusk, cGlow;
  const float CEIL = ${CEIL.toFixed(2)};
  // 제품에서 나가는 빛이 그 자리에 닿는 정도 (0~1). 가운데는 온전하고, 둘레로 넓게 퍼지며 옅어짐 — 배경은 이 범위에서 고운 입자로 풀림(합치는 단계 bShow 가 함).
  // 범위는 고른 원이 아님 (참고 그림의 색 덩이처럼): 빛의 축을 도는 방향마다 가운데의 크기와 퍼지는 폭이 달라, 한쪽은 가깝게 맺히고 반대쪽(오른쪽 아래)은 멀리까지 흩어짐.
  // 모양은 빛에 붙어 함께 움직이므로, 빛을 옮겨도 가장자리가 울렁이지 않음. (JS 의 spread() 와 같은 식 — 꽃·나비도 같은 범위에서 보이게)
  // 지금 비추는 자리와, 방금 지나온 자리(빛이 훑은 길이 몇 초 동안 남았다가 옅어짐. uTrail: 방향 xyz, 남은 세기 w)를 합침
  float light(vec3 P) {
    vec3 d = P - uLamp; float far = length(d); d /= far;
    float c = dot(d, uAim);
    vec3 ux = normalize(cross(uAim, vec3(0.0, 1.0, 0.0))), uy = cross(ux, uAim);
    float phi = atan(dot(d, uy), dot(d, ux)), th = acos(clamp(c, -1.0, 1.0));
    float inner = 0.17 * (1.0 + 0.16 * sin(2.0 * phi + 0.6) + 0.08 * sin(3.0 * phi + 2.1));
    float outer = inner + 0.31 * (1.0 + 0.38 * sin(phi + 2.356) + 0.12 * sin(3.0 * phi + 1.0)); // 가장 좁은 쪽도 9도는 퍼짐 (더 좁으면 그쪽 가장자리가 선처럼 끊겨 보임)
    float t = clamp((outer - th) / (outer - inner), 0.0, 1.0), m = t * t * (3.0 - 2.0 * t);
    for (int i = 0; i < 10; i++) m = max(m, uTrail[i].w * smoothstep(0.955, 0.9856, dot(d, uTrail[i].xyz))); // 지나온 자리는 지금 비추는 자리보다 좁게 남김 (넓게 남기면 가만히 있을 때 둘레에 테가 한 겹 더 생김)
    return m * uOn * smoothstep(0.25, 0.9, far);
  }
  float reveal(vec3 P) { return 2.6 * smoothstep(0.3, 0.8, light(P)); } // 빛줄기·반짝이 점이 보이는 정도 (0~2.6): 배경이 어느 정도 차 있는 자리에서만
  // 하늘처럼 번지는 색: 아래는 살구·연어빛, 가운데는 탁한 분홍과 잿빛 연보라, 위는 푸른빛. 왼쪽은 조금 어두운 보라, 오른쪽은 따뜻하고, 아래쪽 군데군데 주황빛이 천천히 흐름
  vec3 sky(vec3 P) {
    vec2 q = P.xz + P.y * vec2(0.6, 0.35);
    float n = textureLod(tN, q * 0.028 + vec2(uTime * 0.0012, 0.0), 0.0).a, n2 = textureLod(tN, q * 0.07 + 0.41, 0.0).a; // (비스듬한 면에서 거친 단계의 무늬가 골라져 네모진 얼룩이 생기지 않게 가장 고운 단계만 읽음)
    // 색의 높낮이는 방 안의 높이가 아니라 보는 사람의 눈에서 올려다본 각도로 정함 (참고 그림처럼 화면의 위 3분의 1은 푸르고, 눈높이 둘레는 잿빛 연보라와 탁한 분홍, 아래는 살구빛)
    float t = clamp(0.4 + normalize(P - cameraPosition).y * 1.3 + (n - 0.5) * 0.3, 0.0, 1.0);
    vec3 c = mix(cSalmon, cMauve, smoothstep(0.0, 0.3, t));
    c = mix(c, cLav, smoothstep(0.25, 0.55, t));
    c = mix(c, cSky, smoothstep(0.45, 0.75, t));
    c = mix(c, cTop, smoothstep(0.7, 1.0, t));
    float side = clamp(P.x / 4.0, -1.0, 1.0);
    c = mix(c, cDusk, 0.45 * smoothstep(0.1, 1.0, -side + (n2 - 0.5)) * (1.0 - smoothstep(0.55, 0.9, t)));                      // 왼쪽은 조금 어두운 보라
    c = mix(c, cCoral, 0.4 * smoothstep(0.2, 1.0, side + (n - 0.5) + uWarm * 0.3) * (1.0 - smoothstep(0.3, 0.7, t)));            // 오른쪽 아래는 따뜻하게
    c = mix(c, cCoral, 0.5 * smoothstep(0.58, 0.9, n2) * (1.0 - smoothstep(0.1, 0.5, t)));                                       // 아래쪽 군데군데 주황빛이 번짐
    return c;
  }
  // 멀수록 환한 공기에 잠김
  vec3 hazed(vec3 c, float far) { return mix(c, cGlow, (1.0 - exp(-far * 0.045)) * 0.12); }
`;
// 그림에는 색에 진하기를 곱해 적음 (흐리게 만들 때 가장자리가 검게 번지지 않게)
const worldB = new THREE.Group(), backB = new THREE.Group(); // worldB: 꽃·나비·빛줄기 같은 것들, backB: 배경(하늘빛 면과 바닥)
bScene.add(backB);
bScene.add(worldB);

// 하늘빛 면: 매장의 벽·천장·안쪽 끝·바닥 자리에 세운 면이지만, 면의 방향이 아니라 방 안에서의 자리로 색을 정해 벽이 꺾이는 자리가 드러나지 않음
const shellMat = (add, floor) => new THREE.ShaderMaterial({
  uniforms: { ...B_UNI, uAdd: { value: add } }, side: THREE.DoubleSide, defines: floor ? { FLOOR: 1 } : {},
  vertexShader: "varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }",
  fragmentShader: `
    ${B_HEAD}
    varying vec3 vW;
    void main() {
      // 빛이 안 닿은 자리도 버리지 않고 투명하게 칠해 깊이를 남김 (그 앞에 선 꽃이 매장의 벽 뒤로 밀려 끊기지 않게)
      float a = light(vW), far = distance(vW, cameraPosition); // 알파에는 빛이 닿는 정도를 그대로 적음 (색은 곱하지 않음)
      #ifdef FLOOR
        float n = textureLod(tN, vW.xz * 0.11, 0.0).a;
        vec3 c = mix(mix(cSalmon, cMauve, 0.5 * n), cCoral, 0.5 * smoothstep(0.5, 0.85, textureLod(tN, vW.xz * 0.05 + 0.3, 0.0).a)); // 바닥: 풀도 잎도 없이 살구·연어빛 안개 (군데군데 주황빛). 줄기가 이 안개 속으로 풀려 사라짐
        c = mix(c, cGlow, (1.0 - exp(-max(far - 5.0, 0.0) * 0.07)) * 0.3);
      #else
        vec3 c = hazed(sky(vW), far);
      #endif
      gl_FragColor = vec4(c, a);
    }`,
});
{
  const quads = (list) => {
    const pos = [];
    list.forEach(([a, b, c, d]) => [a, b, c, a, c, d].forEach((q) => pos.push(...q)));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return geo;
  };
  const walls = [-1, 1].map((sd) => {
    const dx = WALL.x1 - WALL.x0, dz = WALL.z1 - WALL.z0, len = Math.hypot(dx, dz);
    const inX = -sd * Math.abs(dz / len), inZ = Math.abs(dx / len), o = 0.08;
    const a = [sd * (WALL.x0 - dx * 0.06) + inX * o, WALL.z0 - dz * 0.06 + inZ * o], b = [sd * WALL.x1 + inX * o, WALL.z1 + inZ * o];
    return [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], CEIL, b[1]], [a[0], CEIL, a[1]]];
  });
  const shell = new THREE.Mesh(quads([
    ...walls,
    [[-9, CEIL - 0.08, 4.2], [9, CEIL - 0.08, 4.2], [9, CEIL - 0.08, -15], [-9, CEIL - 0.08, -15]],
    [[-2.4, 0, WALL.z1 + 0.1], [2.4, 0, WALL.z1 + 0.1], [2.4, CEIL, WALL.z1 + 0.1], [-2.4, CEIL, WALL.z1 + 0.1]],
  ]), shellMat(0, false));
  const floor = new THREE.Mesh(quads([[[-9, 0.02, 4.2], [9, 0.02, 4.2], [9, 0.02, -15], [-9, 0.02, -15]]]), shellMat(3.2, true));
  shell.frustumCulled = floor.frustumCulled = false;
  backB.add(shell, floor);
}

// 꽃밭: 큼직한 꽃이 푸른 하늘 쪽에 높이 떠 있고, 줄기가 길게 내려옴.
// 꽃의 모양은 사용자가 준 참고 그림의 꽃 세 송이(꽃잎 셋이 솟고 밑동을 받침 꽃잎이 받친 컵 / 둥근 꽃잎 셋이 겹친 양귀비 / 한쪽 위로 꽃잎 끝이 삐죽 나온 기운 튤립)에서 윤곽과 안쪽 농담을 그대로 떠낸 것 — flowers.png
// (R: 꽃이 있는 정도, G: 짙은 가운데, B: 받침 꽃잎·밑동의 다른 빛. 세 칸이 왼쪽부터 컵·양귀비·튤립). 타원을 겹쳐 흉내 내던 것은 모양이 달라 버림.
// 색은 배경과 같은 그림에서 가져온 주황·복숭아를 입힘: 가장자리는 옅은 복숭아, 가운데는 붉은 주황, 컵의 받침 꽃잎은 옅은 살구빛, 양귀비의 밑동은 민트빛, 튤립의 밑동은 푸른빛.
// 잎과 풀은 없음. 바람에 천천히 흔들리고, 빛이 닿은 자리에서 자라남
const flowerTex = new THREE.TextureLoader().load("./flowers.png?v=1203s");
flowerTex.wrapS = flowerTex.wrapT = THREE.ClampToEdgeWrapping;
const FLOWER_BASE = [[0.5357, 0.8143], [0.4764, 0.7973], [0.4577, 0.8577]].map(([u, v]) => `vec2(${(u * 2 - 1).toFixed(4)}, ${(1 - v * 2).toFixed(4)})`); // 컵 · 양귀비 · 튤립 // 떠낸 네모 안에서 줄기가 닿는 밑동의 자리 (-1~1)
const FLOWER_HEAD = `
  attribute vec3 aBase; attribute vec4 aSeed; attribute float aH; // 뿌리의 자리 · (x 꽃의 종류, y 줄기가 풀리는 높이, z 크기, w 기울기·흔들림) · 다 자란 키
  ${B_HEAD}
  attribute float aK; // 빛이 닿아 자라난 정도 0~1. 꽃 한 송이 전체가 함께 자라고 옅어짐. 화소의 빛 무늬를 바로 쓰지 않고 paintB 가 꽃마다 0.5초쯤에 걸쳐 따라가게 한 값이라,
  float grown() { return aK; } // 빛의 가장자리 무늬가 일렁여도 꽃의 키·크기·진하기가 순간순간 바뀌며 떨리지 않음
  // 줄기 위의 한 점 (t: 뿌리 0 → 꽃 1). 꽃마다 한쪽으로 기울고, 아주 조금 휘어 있음. 위로 갈수록 크게 흔들림
  vec3 along(float h, float t) {
    float b = t * t * h, s = sin(t * 2.6 + aSeed.w * 6.283) * t * (1.0 - 0.4 * t);
    return aBase + vec3(((aSeed.w - 0.5) * 0.3 + 0.04 * sin(uTime * 0.9 + aSeed.w * 6.283 + aBase.z * 0.7)) * b + 0.035 * s * sqrt(h), h * t, 0.02 * b * sin(uTime * 0.7 + aSeed.w * 9.1));
  }`;
const FLOWER_UNI = {
  ...B_UNI, cHaze: { value: lin("#b9b4c8") },
  cCore: { value: lin("#ee9a7d") }, cBody: { value: lin("#e3a892") }, cPch: { value: lin("#e9bfa9") }, cMint: { value: lin("#bfe0cf") },
  cPetL: { value: lin("#f3d3c2") }, cCool: { value: lin("#b9c6ea") }, tF: { value: flowerTex },
  sTop: { value: lin("#ece6f2") }, sLow: { value: lin("#e2d0dc") },
};
const FLOWER_OPT = { transparent: true, depthWrite: false, premultipliedAlpha: true }; // 가장자리가 부드럽게 풀려야 하므로 모두 겹쳐 칠함 (먼 것부터)
// main: 매장 그림에 바로 그리는 또렷한 본 (가상 공간의 흐린 그림에만 넣으면 꽃의 윤곽이 뭉개져 모양이 읽히지 않음. 고양이와 같은 방식으로, 또렷한 본을 흐린 본 위에 겹침)
const FLOWER_MAIN = `
      #ifdef MAIN
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a * 0.88, a * 0.88);
      #endif`;
const bloomMat = (main) => new THREE.ShaderMaterial({
  uniforms: FLOWER_UNI, ...FLOWER_OPT, defines: main ? { MAIN: 1 } : {},
  vertexShader: `
    ${FLOWER_HEAD}
    varying vec2 vQ; varying float vA, vFar; varying vec4 vS;
    void main() {
      float k = grown(), h = aH * (0.5 + 0.5 * k), size = 0.6 + 0.4 * aSeed.z; // size: 꽃을 담은 네모의 폭 (꽃송이는 그 4분의 3쯤)
      vec3 top = along(h, 1.0), tn = top - along(h, 0.9);
      vec4 mv = viewMatrix * vec4(top, 1.0);
      vec2 up = normalize((viewMatrix * vec4(tn, 0.0)).xy + vec2(0.0, 1e-5)), rt = vec2(up.y, -up.x); // 꽃은 줄기 끝의 방향을 따라 놓임 (참고 그림에서 꽃과 줄기가 이루는 각도 그대로)
      float flip = aSeed.w > 0.5 ? 1.0 : -1.0; // 줄기가 왼쪽으로 기운 꽃은 좌우를 뒤집음
      vec2 base = aSeed.x < 0.33 ? ${FLOWER_BASE[0]} : aSeed.x < 0.66 ? ${FLOWER_BASE[1]} : ${FLOWER_BASE[2]}; // 꽃의 종류: 0.33 아래는 컵, 0.66 아래는 양귀비, 그 위는 튤립
      vec2 off = (rt * (position.x - flip * base.x) + up * (position.y - base.y)) * 0.5 * size * (0.55 + 0.45 * k); // 꽃의 밑동이 줄기 끝에 놓임
      mv.xy += off;
      gl_Position = projectionMatrix * mv;
      vQ = vec2(flip * position.x, position.y); vA = k; vFar = -mv.z; vS = aSeed;
    }`,
  fragmentShader: `
    uniform sampler2D tF; uniform vec3 cHaze, cCore, cBody, cPch, cMint, cPetL, cCool;
    varying vec2 vQ; varying float vA, vFar; varying vec4 vS;
    void main() {
      float kind = vS.x < 0.33 ? 0.0 : vS.x < 0.66 ? 1.0 : 2.0;
      vec4 t = texture2D(tF, vec2((clamp(vQ.x * 0.5 + 0.5, 0.005, 0.995) + kind) / 3.0, vQ.y * 0.5 + 0.5));
      float a = smoothstep(0.04, 0.8, t.r) * vA; // 윤곽은 참고 그림보다 조금 또렷하게 (그림 전체가 한 번 더 흐려지므로)
      if (a < 0.004) discard;
      float core = t.g / max(t.r, 1e-3), other = min(1.0, t.b / max(t.r, 1e-3));
      vec3 c = mix(mix(cPch, cBody, min(1.0, core * 2.0)), cCore, max(0.0, core * 2.0 - 1.0)); // 가장자리의 옅은 복숭아 → 살구 → 가운데의 붉은 주황
      c = mix(c, kind < 0.5 ? cPetL : kind < 1.5 ? cMint : cCool, other);
      c = mix(c, cHaze, (1.0 - exp(-max(vFar - 8.0, 0.0) * 0.05)) * 0.3); // 먼 꽃은 공기에 잠김
      gl_FragColor = vec4(c * a, a);${FLOWER_MAIN}
    }`,
});
const stemMat = (main) => new THREE.ShaderMaterial({
  uniforms: FLOWER_UNI, ...FLOWER_OPT, defines: main ? { MAIN: 1 } : {},
  vertexShader: `
    ${FLOWER_HEAD}
    varying float vX, vT, vA, vFar; varying vec4 vS;
    void main() {
      float k = grown(), h = aH * (0.5 + 0.5 * k), t = position.y;
      vec4 mv = viewMatrix * vec4(along(h, t), 1.0);
      mv.x += position.x * (0.014 + 0.008 * aSeed.z);
      gl_Position = projectionMatrix * mv;
      vX = position.x; vT = t; vA = k; vFar = -mv.z; vS = aSeed;
    }`,
  fragmentShader: `
    uniform vec3 cHaze, cMint, cPetL, cCool, sTop, sLow;
    varying float vX, vT, vA, vFar; varying vec4 vS;
    void main() {
      // 줄기: 가장자리가 또렷한 옅은 연보라 띠. 꽃에 닿는 끝은 꽃 밑동의 색으로 넘어가고, 바닥 가까이에서만 안개 속으로 풀림(꽃마다 조금씩 다름)
      vec3 c = mix(mix(sLow, sTop, smoothstep(0.2, 0.7, vT)), vS.x < 0.33 ? cPetL : vS.x < 0.66 ? cMint : cCool, 0.6 * smoothstep(0.88, 1.0, vT));
      float fade = 0.08 + 0.14 * vS.y;
      float a = (1.0 - smoothstep(0.72, 1.0, abs(vX))) * 0.95 * vA * smoothstep(fade, fade + 0.25, vT);
      if (a < 0.004) discard;
      c = mix(c, cHaze, (1.0 - exp(-max(vFar - 8.0, 0.0) * 0.05)) * 0.3);
      gl_FragColor = vec4(c * a, a);${FLOWER_MAIN}
    }`,
});
const flowerAt = [], flowerFront = [];
let flowerK = null; // 꽃마다 자라난 정도 (paintB 가 매 프레임 고쳐 씀)
{
  const rnd = (i, salt, k) => hash2(i * 0.731 + salt + k * 13.7, i * 0.417 + k * 5.3 + salt * 0.31);
  // 꽃: 수는 적고 한 송이씩 떨어져 섬. 판 뒤쪽부터 안쪽 끝까지 일곱 줄, 줄마다 세 송이를 조금씩 흩어 놓음.
  // 세 가지 꽃이 줄마다 하나씩 들어가고, 다음 줄에서는 한 칸씩 밀려, 어디를 비춰도 같은 꽃끼리 이웃하지 않고 고르게 섞여 보임
  // 키는 눈에서 올려다본 각도(6~17도)로 정해, 가까운 꽃도 먼 꽃도 꽃송이가 푸른 하늘 쪽에 놓임 — 참고 그림처럼 꽃은 위에, 줄기는 아래로 길게
  const flowers = [];
  for (let j = 0; j < 7; j++) for (let c = 0; c < 3; c++) {
    const i = j * 3 + c, r = (k) => rnd(i, 1.7, k);
    const z = -2.4 - j * 1.55 + (r(1) - 0.5) * 1.1, size = 0.6 + 0.4 * r(5), far = NEAR - z;
    const x = (((c + 0.5 + (r(2) - 0.5) * 0.8) / 3) * 2 - 1) * (wallX(z) - 0.3 - size * 0.5);
    flowers.push({ x, z, h: clamp(EYE + far * (0.1 + 0.2 * r(4)), 1.7, CEIL - 1.0), seed: [[0.15, 0.5, 0.85][(c + j) % 3], r(4), r(5), r(6)] });
  }
  flowers.sort((a, b) => a.z - b.z); // 먼 것부터 칠함
  flowers.forEach((f) => flowerAt.push(V(f.x, f.h, f.z))); // 꽃마다 빛이 닿는지 재는 자리 (꽃송이)
  flowerK = new THREE.InstancedBufferAttribute(new Float32Array(flowers.length), 1);
  flowerK.setUsage(THREE.DynamicDrawUsage);
  const build = (shape, mat, order) => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = shape.index;
    geo.setAttribute("position", shape.getAttribute("position"));
    const inst = (name, size, get) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(flowers.flatMap(get)), size));
    inst("aBase", 3, (f) => [f.x, 0, f.z]); inst("aSeed", 4, (f) => f.seed); inst("aH", 1, (f) => [f.h]);
    geo.setAttribute("aK", flowerK);
    geo.instanceCount = flowers.length;
    const soft = new THREE.Mesh(geo, mat(false)), crisp = new THREE.Mesh(geo, mat(true));
    soft.frustumCulled = crisp.frustumCulled = false;
    soft.renderOrder = order; crisp.renderOrder = 4 + order; // 또렷한 본은 가상 공간의 그림을 얹은 뒤, 고양이보다 먼저 그림
    worldB.add(soft);
    flowerFront.push(crisp);
  };
  build(new THREE.PlaneGeometry(2, 1, 1, 14).translate(0, 0.5, 0), stemMat, 0.2); // 줄기: 열네 마디로 휘는 띠
  build(new THREE.PlaneGeometry(2, 2), bloomMat, 0.3);
  // 반짝이는 점: 참고 그림처럼 작은 흰 점이 공간에 드문드문 떠 있음. 빛이 닿은 자리에서만 보이고 천천히 깜빡임
  const N = 70, pos = [], seed = [];
  for (let i = 0; i < N; i++) { const r = (k) => rnd(i, 61.3, k), z = -1.5 - 11 * r(1); pos.push((r(2) * 2 - 1) * (wallX(z) - 0.3), 0.5 + 3.6 * r(3), z); seed.push(r(4), r(5)); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 2));
  const dots = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: B_UNI, ...FLOWER_OPT,
    vertexShader: `
      attribute vec2 aSeed; ${B_HEAD} varying float vA;
      void main() {
        vec4 mv = viewMatrix * vec4(position + vec3(0.0, 0.05 * sin(uTime * 0.4 + aSeed.x * 6.283), 0.0), 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(2.0, uPx * (0.012 + 0.03 * aSeed.y * aSeed.y) / -mv.z);
        vA = smoothstep(0.0, 2.0, reveal(position)) * (0.45 + 0.4 * sin(uTime * (0.6 + aSeed.y) + aSeed.x * 40.0));
      }`,
    fragmentShader: "varying float vA; void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float a = vA * (1.0 - smoothstep(0.3, 1.0, length(d))); if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.95, 0.96, 1.0) * a, a); }",
  }));
  dots.frustumCulled = false;
  dots.renderOrder = 0.4;
  worldB.add(dots);
}

// 나비: 작게. 일곱 마리는 들고 있는 제품 곁을 맴돌며 쫓아오고(그중 앞장선 한 마리는 판 위를 낮게 날아 고양이가 쫓음), 나머지는 방 안을 저마다의 길로 돌다가 제품의 빛이 닿을 때만 보임
const bPaint = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const flies = [];
function butterfly(size, color, tip, seed) {
  const g = new THREE.Group(), wings = [1, -1].map((s) => {
    const pos = [], col = [], idx = [], N = 12, c = new THREE.Color();
    pos.push(0, 0, 0); col.push(color.r, color.g, color.b);
    for (let i = 0; i <= N; i++) { // 날개 한 장: 위쪽이 넓고 아래가 작은 두 갈래
      const a = lerp(-1.15, 1.35, i / N), r = size * (0.62 + 0.38 * Math.cos((a - 0.45) * 2.2)) * (a < -0.2 ? 0.72 : 1);
      c.lerpColors(color, tip, 0.85);
      pos.push(s * Math.cos(a) * r, Math.sin(a) * r, 0); col.push(c.r, c.g, c.b);
      if (i < N) idx.push(0, i + 1, i + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, bPaint);
    g.add(m);
    return m;
  });
  worldB.add(g);
  const r = (k) => hash2(seed * 3.1 + k * 7.7, seed + k * 1.3);
  // 도는 길: 가운데(home)와 좌우·위아래·앞뒤로 벌어지는 폭, 빠르기
  flies.push({ g, wings, seed, at: V(0, 1.6, -3), home: V((r(1) * 2 - 1) * 2.2, 1.0 + 1.9 * r(2), -1.4 - 4.6 * r(3)), span: V(0.5 + 1.1 * r(4), 0.2 + 0.4 * r(5), 0.5 + 1.2 * r(6)), speed: 0.22 + 0.3 * r(7) });
}
{
  const cols = [[lin("#fff3d6"), lin("#f78a45")], [lin("#fff3d6"), lin("#f9cdae")], [lin("#ffffff"), lin("#c2aef4")], [lin("#ffe9a8"), lin("#ffc034")]]; // 주황 · 복숭아 · 연보라 · 노랑 (빨강과 분홍은 뺌)
  for (let i = 0; i < 16; i++) butterfly(0.07 + 0.06 * hash2(i, 3.3), ...cols[i % cols.length], i * 1.37 + 0.3);
}

// 고양이: 판 위를 달리며 앞장선 나비를 쫓는 작은 고양이 (형태와 움직임은 cat.js). 제품을 따라다니는 나비를 쫓으므로 제품을 옮기면 고양이도 따라옴
// CAT: "paw" — 고양이는 보이지 않고, 앞발만 판의 뒤쪽 가장자리 너머에서 불쑥 솟아 나비를 탁 치고 숨음 (사용자가 해 보자고 한 안) / "whole" — 고양이 한 마리가 판 위를 달리며 나비를 쫓음 (이전 안. 그대로 남겨 둠)
const CAT = "paw";
const cat = createCat({ proj: camera.projectionMatrix, uPx: B_UNI.uPx, uTime: SHARED.uTime });
const paw = createPaw({ proj: camera.projectionMatrix, uPx: B_UNI.uPx, uTime: SHARED.uTime });
cat.g.visible = cat.front.visible = false;
worldB.add(CAT === "paw" ? paw.soft : cat.g); // 또렷한 쪽(front)은 아래에서 매장 그림(growth.B)에 넣음
const CAT_AREA = { x: 0.33, z0: -0.14, z1: 0.11 }; // 고양이가 다니는 판 위의 범위 (판의 가장자리 안쪽)

// 빛줄기: 매장의 선(벽과 천장이 만나는 선, 안쪽 끝의 틀, 벽을 따라 달리는 선)을 따라 들어오는 빛과, 공간을 가로지르는 줄기 둘.
// 흰 심과 보랏빛 번짐. 선마다 밝기가 천천히 숨 쉬고, 밝은 마디 하나가 안쪽에서 보는 사람 쪽으로 흘러옴. 제품의 빛이 닿은 토막만 보임
const bBeam = new THREE.ShaderMaterial({
  uniforms: B_UNI, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: `
    attribute vec3 aOther; attribute vec3 aInfo; // 옆으로 벌리는 쪽(-1/1), 줄기를 따라 0(안쪽)~1(앞쪽), 줄기마다 다른 값
    varying vec3 vW; varying vec3 vI;
    void main() {
      vec3 dir = normalize(aOther - position) * (aInfo.y < 0.5 ? 1.0 : -1.0);
      vec3 P = position + normalize(cross(dir, cameraPosition - position)) * aInfo.x * 0.16;
      vW = position; vI = aInfo;
      gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
    }`,
  fragmentShader: `
    ${B_HEAD}
    varying vec3 vW; varying vec3 vI;
    void main() {
      float m = reveal(vW) * 1.25; if (m < 0.01) discard;
      float core = exp(-vI.x * vI.x * 90.0), halo = exp(-vI.x * vI.x * 6.0);
      float run = (vI.y - fract(uTime * 0.07 + vI.z)) * 6.0;
      float k = (0.5 + 0.22 * sin(uTime * 0.8 + vI.z * 40.0) + 1.3 * exp(-run * run)) * smoothstep(0.0, 2.6, m);
      float a = (core + 0.3 * halo) * k;
      gl_FragColor = vec4(mix(vec3(0.72, 0.66, 1.0), vec3(1.0), core) * a, a * 0.6);
    }`,
});
{
  const pos = [], other = [], info = [], idx = [];
  let n = 0;
  const beam = (a, b) => { // a: 안쪽 끝, b: 앞쪽 끝
    const o = pos.length / 3, sd = hash2(n * 1.9 + 0.3, n * 0.7 + 4.1); n++;
    [[a, b, 0], [a, b, 0], [b, a, 1], [b, a, 1]].forEach(([p, q, t], i) => { pos.push(...p); other.push(...q); info.push(i % 2 ? 1 : -1, t, sd); });
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  const zb = WALL.z1 + 0.14, zf = WALL.z0, xb = WALL.x1 - 0.12, xf = WALL.x0 - 0.12, top = CEIL - 0.12;
  [-1, 1].forEach((sd) => {
    beam([sd * xb, top, zb], [sd * xf, top, zf]);                         // 벽과 천장이 만나는 선
    [1.55, 3.3].forEach((y) => beam([sd * xb, y, zb], [sd * xf, y, zf]));  // 벽을 따라 달리는 선
    beam([sd * xb, 0, zb], [sd * xb, top, zb]);                           // 안쪽 끝의 틀 (세로)
  });
  beam([-xb, top, zb], [xb, top, zb]);                                    // 안쪽 끝의 틀 (가로)
  [-1.5, 0, 1.5].forEach((x) => beam([x * 0.55, top, zb], [x * 2.2, top, zf])); // 천장의 선
  beam([-1.7, 0, -7.5], [-1.7, CEIL, -7.5]);                              // 공간을 가로지르는 줄기: 세로 하나,
  beam([-3.6, 2.0, -10.5], [3.4, 3.5, -5.5]);                             // 비스듬히 하나
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aOther", new THREE.Float32BufferAttribute(other, 3));
  geo.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 3));
  geo.setIndex(idx);
  const beams = new THREE.Mesh(geo, bBeam);
  beams.frustumCulled = false;
  beams.renderOrder = 2;
  worldB.add(beams);
}

// 매장 그림에 얹기: 또렷한 그림과 흐린 그림을 섞고(형태는 남고 빛은 번짐), 깊이를 함께 옮겨 손·제품·진열 뒤에 놓음. 선화의 벽·천장 선보다 나중에 그려 그 선을 덮음
const bShow = new THREE.ShaderMaterial({
  uniforms: { tSharp: { value: bSharp.texture }, tSoft: { value: bSoft.texture }, tBack: { value: bBack.texture }, tD: { value: bSharp.depthTexture }, uTime: SHARED.uTime, uDpr: { value: 1 } },
  transparent: true, depthWrite: false, premultipliedAlpha: true,
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
    uniform sampler2D tSharp, tSoft, tBack, tD; uniform float uTime, uDpr; varying vec2 vUv;
    // 배경의 가장자리: 서서히 옅어지면서 모래알 같은 고운 입자로 풀림 (참고 그림처럼. 켜짐/꺼짐 둘뿐인 입자로 자르면 경계가 띠처럼 뚜렷해 어색했음).
    // 화면의 화소마다 난수를 하나씩 주고, 빛이 닿는 정도(D)에서 그 난수만큼을 덜어 낸 값을 진하기로 씀 — 그래서 입자마다 진하기가 다르고,
    // 안쪽은 온전히 차 있다가 바깥으로 갈수록 전체가 옅어지며 입자가 성겨지다 사라짐. 입자는 화면에 고정돼 있음
    float cellHash(vec2 px) { vec2 id = floor(px); return fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453); }
    float grainEdge(float D, vec2 px) {
      if (D < 0.003) return 0.0;
      // 입자는 고르게 뿌린 잡음이 아니라 조금씩 뭉침 (화소 하나짜리 난수에 두세 화소짜리 난수를 섞음)
      float h = 0.62 * cellHash(px) + 0.25 * cellHash(floor(px / 2.0) + 53.0) + 0.13 * cellHash(floor(px / 4.0) + 131.0);
      // 안쪽은 부드럽게 옅어지고(입자의 진하기가 제각각), 바깥으로 갈수록 낱낱의 알갱이로 남아 멀리까지 드문드문 흩어짐
      float A = pow(D, 1.7), sft = mix(0.1, 0.5, A);
      return smoothstep(h - sft, h + sft, mix(-sft, 1.0 + sft, A));
    }
    void main() {
      vec4 s = texture2D(tSharp, vUv), b = texture2D(tSoft, vUv), back = texture2D(tBack, vUv);
      vec4 c = mix(s, b, 0.6);
      c.rgb += b.rgb * 0.16; // 빛 번짐
      float fa = clamp(c.a, 0.0, 1.0), ba = grainEdge(back.a, gl_FragCoord.xy), a = fa + ba * (1.0 - fa);
      back.rgb *= 1.0 + (cellHash(gl_FragCoord.xy + 91.0) - 0.5) * 0.07; // 배경 안쪽에도 같은 크기의 고운 입자감
      if (a < 0.004) discard;
      gl_FragDepth = texture2D(tD, vUv).r;
      gl_FragColor = vec4((c.rgb + back.rgb * ba * (1.0 - fa)) / max(a, 1e-4), 1.0); // 입자로 남은 배경 위에 꽃·나비·고양이를 얹음
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(vec3(gl_FragCoord.xy, fract(uTime) * 61.0), vec3(127.1, 311.7, 74.7))) * 43758.5453) - 0.5) * 0.05; // 필름 입자
      gl_FragColor = vec4(gl_FragColor.rgb * a, a);
    }`,
});
growth.B = new THREE.Group();
arRoot.add(growth.B);
{
  const show = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bShow);
  show.frustumCulled = false;
  show.renderOrder = 4;
  growth.B.add(show, ...flowerFront, CAT === "paw" ? paw.front : cat.front);
}
// World B 를 작은 그림에 그리고 흐리게 만들어 둠 (매 프레임, 매장을 그리기 전에)
const flyTo = V(0, 0, 0);
const lampAim = V(0, 0, -1), upAxis = V(0, 1, 0), spreadX = V(1, 0, 0), spreadY = V(0, 1, 0);
const trail = Array.from({ length: 10 }, () => ({ dir: V(0, 0, -1), at: -99 })); // 빛이 지나온 방향들 (6도 넘게 움직일 때마다 하나씩 적음)
let trailHead = 0, lastB = 0;
function paintB(g, prod) {
  const t = SHARED.uTime.value, on = ease(span(g, 0.12, 0.55));
  // 빛: 제품에서 매장 안쪽으로 나감. 보는 사람이 제품을 왼쪽·오른쪽으로 옮기거나 기울이면 빛은 그보다 크게 돌아(손전등을 든 손목처럼) 벽을 훑음
  flyTo.copy(prod).sub(camera.position);
  const lean = upAxis.set(0, 1, 0).applyQuaternion(products.B.quaternion).x, dz = Math.max(0.2, -flyTo.z);
  flyTo.set((flyTo.x / dz) * 2.2 + lean * 1.3, (flyTo.y / dz) * 0.45 + 0.13, -1).normalize(); // 조금 위를 향함 (꽃송이가 눈높이보다 위에 떠 있으므로)
  lampAim.lerp(flyTo, 0.2).normalize();
  B_UNI.uLamp.value.copy(prod);
  B_UNI.uAim.value.copy(lampAim);
  B_UNI.uOn.value = on;
  // 지나온 자리: 빛이 마지막으로 적어 둔 방향에서 6도 넘게 벗어나면 지금 방향을 새로 적음. 적힌 자리는 5초에 걸쳐 옅어짐
  if (on > 0.05 && lampAim.dot(trail[trailHead].dir) < 0.9945) { trailHead = (trailHead + 1) % trail.length; trail[trailHead].dir.copy(lampAim); trail[trailHead].at = t; }
  trail.forEach((s, i) => B_UNI.uTrail.value[i].set(s.dir.x, s.dir.y, s.dir.z, 0.92 * ease(clamp(1 - (t - s.at) / 5))));
  const dt = clamp(t - lastB, 0, 0.05);
  lastB = t;
  B_UNI.uWarm.value = clamp((prod.x - PX) / 0.3, -1, 1);
  // 그 자리에 빛이 닿는 정도 (재질의 reveal 과 같은 식)
  // 그 자리에 빛이 닿는 정도 (재질의 light() 와 같은 식: 방향마다 크기와 퍼지는 폭이 다른 범위 + 지나온 자리). 꽃·나비가 배경이 없는 자리에 따로 떠 보이지 않게 같은 범위를 씀
  spreadX.crossVectors(lampAim, upAxis.set(0, 1, 0)).normalize(); spreadY.crossVectors(spreadX, lampAim);
  const spread = (p) => {
    flyTo.copy(p).sub(prod).normalize();
    const phi = Math.atan2(flyTo.dot(spreadY), flyTo.dot(spreadX)), th = Math.acos(clamp(flyTo.dot(lampAim), -1, 1));
    const inner = 0.17 * (1 + 0.16 * Math.sin(2 * phi + 0.6) + 0.08 * Math.sin(3 * phi + 2.1)), outer = inner + 0.31 * (1 + 0.38 * Math.sin(phi + 2.356) + 0.12 * Math.sin(3 * phi + 1));
    let m = ease(clamp((outer - th) / (outer - inner)));
    trail.forEach((s) => { const w = 0.92 * ease(clamp(1 - (t - s.at) / 5)); if (w > m) m = Math.max(m, w * ease(span(flyTo.dot(s.dir), 0.955, 0.9856))); });
    return on * ease(span(m, 0.3, 0.8));
  };
  const lit = spread;
  flies.forEach((b, i) => {
    const a = t * b.speed + b.seed, near = i < 7;
    // 일곱 마리는 제품 곁을 맴돌며 저마다 다른 빠르기로 쫓아와, 제품을 옮기면 줄지어 따라옴. 나머지는 방 안을 돌다가 빛이 닿을 때만 보임
    const k = near ? on : lit(b.at);
    if (i === 0) flyTo.set(prod.x - 0.16 + 0.12 * Math.cos(a * 1.9), TOP + 0.165 + 0.04 * Math.sin(a * 3.1), clamp(prod.z - 0.2 + 0.1 * Math.sin(a * 2.6), CAT_AREA.z0, CAT_AREA.z1)); // 앞장선 나비: 제품을 따라, 손에 가리지 않는 쪽(제품의 왼쪽)의 판 위를 낮게 낢 (고양이가 쫓는 나비)
    else if (near) flyTo.set(prod.x + Math.cos(a * 2.1 + i) * (0.07 + 0.016 * i), prod.y + 0.03 + 0.07 * Math.sin(a * 2.7 + i * 1.9), prod.z - 0.05 - 0.02 * i + 0.05 * Math.sin(a * 2.1 + i));
    else flyTo.set(b.home.x + Math.sin(a) * b.span.x + 0.3 * Math.sin(a * 2.3), b.home.y + Math.sin(a * 1.7 + i) * b.span.y, b.home.z + Math.cos(a) * b.span.z);
    b.at.lerp(flyTo, near ? 0.035 + 0.012 * i : 0.06);
    b.g.position.copy(b.at);
    b.g.rotation.set(0.5, Math.sin(a) * 0.9 + i, 0.25 * Math.sin(a * 1.3));
    const flap = 0.25 + 1.0 * Math.abs(Math.sin(t * (7 + (i % 5)) + b.seed));
    b.wings[0].rotation.y = -flap; b.wings[1].rotation.y = flap;
    b.g.visible = k > 0.01;
    b.g.scale.setScalar(k * (near ? 0.3 : 1));
  });
  if (CAT === "paw") {
    if (paw.step(flies[0].at, dt, t, on, TOP, BZ - PR)) { flies[0].at.y += 0.07; flies[0].at.x += 0.05 * Math.sin(t * 9.7); } // 앞발이 탁 치면 나비가 놀라 훌쩍 비켜남
  } else cat.step(flies[0].at, dt, t, on, TOP + 0.003, CAT_AREA, HOME.A); // 판 위에 놓인 제품 A 는 비켜 감
  // 꽃: 지금 비추는 자리와 방금 지나온 자리에 선 꽃이 자라남. 꽃마다 0.5초쯤에 걸쳐 따라가, 빛이 스치거나 흔들려도 꽃이 떨지 않음
  const kf = 1 - Math.exp(-dt / 0.5);
  flowerAt.forEach((p, i) => { flowerK.array[i] += (spread(p) - flowerK.array[i]) * kf; });
  flowerK.needsUpdate = true;
  const w = Math.max(4, W), h = Math.max(4, H); // 또렷한 그림은 CSS 화소 크기로, 흐린 그림은 그 4분의 1 크기로
  if (bSharp.width !== w || bSharp.height !== h) { bSharp.setSize(w, h); bBack.setSize(w, h); bSoft.setSize(w >> 2, h >> 2); bTemp.setSize(w >> 2, h >> 2); }
  B_UNI.uPx.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
  // 배경만 따로 그리고, 나머지를 그릴 때 배경은 깊이만 남김 (배경은 합칠 때 가장자리를 입자로 흩고, 꽃·나비·고양이는 그대로 얹음)
  worldB.visible = false;
  renderer.setRenderTarget(bBack);
  renderer.render(bScene, camera);
  worldB.visible = true;
  backB.children.forEach((m) => { m.material.colorWrite = false; });
  renderer.setRenderTarget(bSharp);
  renderer.render(bScene, camera);
  backB.children.forEach((m) => { m.material.colorWrite = true; });
  bShow.uniforms.uDpr.value = renderer.getPixelRatio();
  fsQuad.material = blurMat;
  [1.0, 2.1].forEach((reach, i) => { // 가로·세로로 번갈아 두 번 흐림 (갈수록 넓게)
    blurMat.uniforms.tMap.value = i ? bSoft.texture : bSharp.texture; blurMat.uniforms.uDir.value.set(reach / bSoft.width, 0);
    renderer.setRenderTarget(bTemp); renderer.render(fsScene, fsCamera);
    blurMat.uniforms.tMap.value = bTemp.texture; blurMat.uniforms.uDir.value.set(0, reach / bSoft.height);
    renderer.setRenderTarget(bSoft); renderer.render(fsScene, fsCamera);
  });
  renderer.setRenderTarget(null);
}

// ── 가상 세계 (2026-12: p4-poc 의 15-A 야생마 · 03-B 실크를 옮겨 놓음. 이전의 이끼 홀·꽃밭은 이 브랜치에서 그리지 않음 — 코드는 위에 그대로 남아 있음)
// 매장 안쪽만 어두운 무대로 바뀌고(경계가 조각·그물 선으로 풀리는 방식은 이전 World A 그대로), 그 안에서 A 는 말이 달리고 B 는 천이 드리움.
const worlds = createWorlds({ A_UNI, A_HEAD, A_CUT, A_END, A_VERT, roomGeo: worldA.children.find((m) => m.material === aShell).geometry, wallX, WALL, renderer });
growth.A.children[1].visible = false; // 이끼 언덕을 따라 짠 바닥 그물은 뺌(지금 바닥은 평평함)
// hold: 제품을 들고 있는 정도(0~1) — 손의 움직임이 세계에 전해지는 세기
function grow(id, g, prod, hold = 0) {
  arRoot.visible = !!id && g > 0.002;
  if (!arRoot.visible) return;
  SHARED.uG.value = g;
  SHARED.uTime.value = performance.now() / 1000;
  growth.A.children[2].visible = false; // 벽·천장 그물 선은 그리지 않음: 제품 A 의 초원은 경계가 말 둘레의 창이고, 제품 B 의 협곡은 물감이 스미듯 번져 들어와 그물 선과 어울리지 않음
  growth.A.visible = true; growth.B.visible = false; // 얹는 판(aShow)과 경계의 그물 선은 두 세계가 함께 씀
  SHARED.uProd.value.copy(prod);
  A_UNI.uFront.value = lerp(-17.5, -3.4, ease(clamp(g / 0.55))); // 매장의 안쪽 끝에서부터 보는 사람 쪽으로 다가옴. 들어 올린 직후에 이미 말이 달리는 자리·천이 드리운 자리까지 나와 있도록 일찍 다 나옴
  const dpr = renderer.getPixelRatio(), w = Math.round(W * dpr), h = Math.round(H * dpr); // 반짝임의 글자가 또렷하도록 화면 화소 그대로 그림
  worlds.update(id, g, hold, prod, camera, W, H, dpr, energyK);
  if (aRT.width !== w || aRT.height !== h) aRT.setSize(w, h);
  renderer.setRenderTarget(aRT);
  renderer.render(worlds.scene, camera);
  renderer.setRenderTarget(null);
}

// ── 화면 크기와 카메라
let W = 0, H = 0, endZ = NEAR;
// 넓은 화면(가로:세로 1.6)에서 도착했을 때의 거리. 좁은 화면의 팔 각도를 이 거리에서 본 각도에 맞춤 (matchArmAngle)
const REF_ASPECT = 1.6, REF_END = Math.max(NEAR, 0.44 / (Math.tan((FOV_NEAR * Math.PI) / 360) * REF_ASPECT));
const refCam = new THREE.PerspectiveCamera(FOV_NEAR, REF_ASPECT, 0.01, 100), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _ax = new THREE.Vector3(), _b2 = new THREE.Vector3(), ARMR = new THREE.Vector3();
// 손목 T1(cm, '왼쪽 제품' 기준 공간)에서 뻗는 팔 방향 arm 을, 화면에서 보이는 각도가 넓은 화면의 카메라에서 본 각도와 같아지도록 돌림.
// (카메라는 좌우 가운데에 있어 좌우를 뒤집은 공간에서도 그대로 투영해도 됨)
function screenAngle(cam, aspect, base, dir) {
  _a.copy(base).multiplyScalar(0.01).project(cam); _b.copy(base).addScaledVector(dir, 20).multiplyScalar(0.01).project(cam);
  return Math.atan2(_b.y - _a.y, (_b.x - _a.x) * aspect);
}
const ARM_END_R = 0.09; // 팔 끝 둘레의 반지름(m, 넉넉히)
function clampWrist(arm, back, mw) { const a = back.angleTo(arm); if (a > mw) arm.lerp(back, 1 - mw / a).normalize(); }
function matchArmAngle(base, arm, armRef) {
  const before = _b2.copy(arm);
  refCam.fov = camera.fov; refCam.updateProjectionMatrix();
  refCam.position.set(camera.position.x, camera.position.y, camera.position.z - endZ + REF_END);
  refCam.quaternion.copy(camera.quaternion); refCam.updateMatrixWorld();
  const want = screenAngle(refCam, REF_ASPECT, base, armRef);
  for (let k = 0; k < 3; k++) { // 돌리는 축이 화면의 손목 자리를 지나므로 한 번에 거의 맞음. 두어 번 더 다듬음
    const d = Math.atan2(Math.sin(want - screenAngle(camera, camera.aspect, base, arm)), Math.cos(want - screenAngle(camera, camera.aspect, base, arm)));
    if (Math.abs(d) < 0.002) break;
    _ax.copy(base).multiplyScalar(0.01).sub(camera.position).normalize(); // 눈 → 손목
    arm.applyAxisAngle(_ax, -d).normalize();
  }
  // 팔 끝이 화면 안에 들어오면(카메라가 멀어서 보는 사람 쪽으로 뻗은 팔이 카메라 앞에서 끝남) 잘린 끝면이 보임 →
  // 눈→손목 선과 팔이 이루는 면 안에서 팔을 화면과 나란한 쪽으로 눕혀, 화면에서 보이는 각도는 그대로 둔 채 팔 끝을 화면 밖으로 보냄
  _ax.copy(base).multiplyScalar(0.01).sub(camera.position).normalize();
  for (let k = 0; k < 16; k++) {
    _a.copy(base).addScaledVector(arm, 125).multiplyScalar(0.01);
    const f = -_b.copy(_a).applyMatrix4(camera.matrixWorldInverse).z * Math.tan((camera.fov * Math.PI) / 360);
    if (f <= 0.02) break;
    _a.project(camera); // 내려 그린 만큼(view offset)까지 들어간 화면 좌표
    const rx = ARM_END_R / (f * camera.aspect), ry = ARM_END_R / f; // 팔 끝의 굵기만큼 더 바깥에 있어야 끝면이 안 보임 (좁은 화면은 가로가 좁아 굵기가 화면 좌표로 큼)
    if (Math.abs(_a.x) > 1 + rx || Math.abs(_a.y) > 1 + ry) break;
    arm.addScaledVector(_ax, -arm.dot(_ax) * 0.25).normalize();
  }
  return before.angleTo(arm); // 돌린 각도 — 손목이 꺾일 수 있는 한도를 이만큼 늘려 줌(늘리지 않으면 팔이 손 방향으로 되돌아가 각도가 안 맞음)
}
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  W = w; H = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  mats.forEach((m) => m.resolution.set(w, h));
  sketch.resize(w, h); soft.resize(w, h); held.resize(w, h); boardSketch.resize(w, h);
  // 도착했을 때의 거리: 두 제품이 놓인 판이 화면 안에 다 들어오도록 (좁은 화면에서는 더 물러섬)
  // 세로 화면: 판 전체(반폭 0.44)를 다 담으려고 물러서면 팔이 아주 길게 보이므로, 두 제품과 그 옆 여백(반폭 0.29)까지만 담고 판의 양 끝은 화면 밖으로 나가게 둠
  const fit = camera.aspect < 1 ? Math.max(0.29, 0.44 - (1 - camera.aspect) * 0.4) : 0.44;
  endZ = Math.max(NEAR, fit / (Math.tan((FOV_NEAR * Math.PI) / 360) * camera.aspect));
  // 세로로 긴 화면(휴대폰·좁은 창): 장면을 아래로 내려 그림. 그대로 두면 판이 화면 중간에 떠 있고 그 아래가 빈 바닥이라, 화면 아래에서 올라오는 팔이 아주 길게 보임
  // (2026-12-03 수정) 이전: 화면 비율로 정한 고정 값(최대 16%)만큼 내림 → 아주 좁은 창(가로:세로 0.3)에서는 판이 화면 77% 높이에 머물러 팔이 여전히 길었음.
  // 지금: 도착했을 때 판의 앞쪽 아래 모서리가 화면의 BOARD_AT 높이에 오도록 내릴 양을 계산함. 가로:세로 0.8 에서 0, 0.45 이하에서 다 내림
  let down = 0;
  if (camera.aspect < 0.8) {
    const c = camera.clone(); c.clearViewOffset(); c.fov = FOV_NEAR; c.position.set(0, EYE, endZ); c.lookAt(0, EYE - 0.02, 0);
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    const p = new THREE.Vector3(0, TOP - BOARD_TH, BZ + PR).project(c), at0 = (1 - p.y) / 2; // 내리지 않았을 때 판 아래 모서리의 높이(화면 위에서부터 비율)
    const BOARD_AT = 0.86;
    down = Math.max(0, (BOARD_AT - at0) * ease(clamp((0.8 - camera.aspect) / 0.35)));
  }
  if (down) camera.setViewOffset(w, h, 0, -down * h, w, h); else if (camera.view) camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);

// ── 한 프레임. s: { zoom: 0 멀리 → 1 제품 앞, id: 손이 다루는 제품("A"|"B"|null), u: 그 제품 구간의 진행 0~1, cx·cy: 커서(-1~1), glow: P5로 넘어가며 남는 잔상 0~1 }
// 돌려주는 값: 제품 위 이름표가 놓일 화면 위치(비율)와 도착 대비 크기 k
const out = { k: 1, A: { x: 0.4, y: 0.5 }, B: { x: 0.6, y: 0.5 } };
const P = V(0, 0, 0), v = V(0, 0, 0), look = V(0, 0, 0), elbow = V(0, 0, 0), hp = V(0, 0, 0), prod = V(0, 0, 0);
const Qo = new THREE.Quaternion(), hq = new THREE.Quaternion(), euler = new THREE.Euler();
const SWINGS = 2; // 제품을 들고 좌우로 오가는 횟수
let energyK = 1; // 배경(말)에 전하는 손 빠르기의 배율 (아래 커서 부분에서 정함)
const NEAR_HOLD = 0.27, HOLD_LIFT = 0.0; // (드는 높이는 0.12 에서 0 으로 낮춤: 높이 들면 제품과 손이 화면 가운데의 말·천·배경을 가림. 이 높이에서는 손 아래쪽과 팔뚝이 화면 아래로 조금 잘림) 쥔 제품을 보는 사람 쪽으로 가져오는 거리, 들어 올리는 높이 (m)
// 손이 도는 각도(rad): 0 이면 손바닥이 제품의 옆면을 똑바로 향하고, 클수록 손이 제품 앞으로 돎. 팔과 한 줄이 되는 값. 집을 때도 들고 있을 때도 같음
const GRIP_TURN = 0.05;
const WRIST_BOARD = 0.45, WRIST_HELD = 0.3; // 손목이 꺾일 수 있는 최대 각도(rad): 판 위에서 잡을 때 / 들고 있을 때. 크게 두면(이전 1.1 / 0.8) 팔이 손에서 46~63도 꺾여 나가, 엄지두덩 아래에서 손과 팔의 선이 모서리로 만남 (사용자가 여러 번 지적한 손목 이음새)
// 다가오는 길: 쥔 자리에서 이 방향으로 물러난 곳에서 시작해 똑바로 들어옴 (영상에서 화면에 보이는 길 그대로: 손이 보는 사람 쪽·바깥·조금 아래에서, 방향을 바꾸지 않고 미끄러지듯 들어감 → 화면의 아래 구석에서 올라옴)
const BACK = V(-0.22, -0.12, 0.97).normalize(), REACH_FROM = 46;
// 판 위의 제품을 잡을 때의 팔: 팔꿈치를 들어 팔뚝이 거의 수평으로, 판의 앞 가장자리 위를 넘어 들어옴 (제품이 판 가운데에 있어, 아래에서 올라오면 팔이 판을 뚫음).
// 보는 사람 쪽으로 곧게 뻗어 있어도 화면에서는 원근 때문에 아래 구석에서 비스듬히 올라오는 것처럼 보임. 들어 올리면 팔꿈치가 내려가 아래에서 받치는 팔로 바뀜
const ARM_BOARD_IN = V(0.2, -0.04, 0.98).normalize(), ARM_BOARD = V(0.09, -0.04, 0.99).normalize(); // 다가올 때 / 쥘 때. 첫 값(안쪽으로)이 클수록 팔꿈치가 몸 가운데 쪽에 놓여 화면에서 팔이 더 세로로 섬.
// 같은 방향으로 계속 뻗으면 손이 제품에 가까워질수록 화면에서 팔이 점점 수직으로 서 보이므로, 다가오면서 팔꿈치가 바깥으로 조금 벌어지게 해 쥘 때도 비스듬하게(세로에서 35도쯤) 둠
const PALM_OFF = 8; // 손바닥이 제품에서 떨어져 출발하는 거리(cm)
const ARM_BODY = 0.75; // 팔이 손 방향에서 몸 쪽(팔꿈치)으로 기우는 정도 (0: 손과 완전히 한 줄, 1: 손과 상관없이 팔꿈치 쪽으로). 화면에서 세로 기준 28도쯤 — 처음 그림(40도)과 사용자가 그려 준 선(16도)의 가운데
const ARM_FIT_NARROW = false; // 좁은 화면에서 팔 끝이 화면 밖에 놓이도록 팔을 눕히던 처리 (2026-12-03 끔: 각도가 화면마다 달라져 어색함)
const ARM_SWING = 0.2; // 흔들 때 손이 안쪽으로 가장 기울었을 때 팔을 손목 중심으로 돌리는 각도(rad, 약 11도)
const ARM_BODY_ID = { A: 0.5, B: ARM_BODY }; // 제품 A 는 팔을 손 방향에 조금 더 맞춤(0.5) — 손목이 덜 꺾여 손과 팔의 이음새가 매끄러움
const cur = { x: 0, y: 0 }, ARM = V(0, 0, 1), ARM_OUT = V(-0.5, -0.75, 0.43).normalize(), ELBOW = V(-32, -45, -38), // ELBOW: 눈에서 본 팔꿈치의 자리(cm) — 바깥으로 32, 아래로 45, 앞으로 38. 팔뚝이 화면의 아래 구석에서 비스듬히 올라옴(스케치의 팔 방향)
  T1 = V(0, 0, 0), T2 = V(0, 0, 0);
function update(s) {
  if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
  if (!W) return out;

  // 카메라: 멀리서는 조금 위에서 전체를 보고, 다가와서는 제품 바로 위 눈높이에서 거의 정면을 봄. 시야는 다가오는 끝 무렵에 넓어짐
  const t = ease(clamp(s.zoom)), z = endZ + FAR * (1 - t);
  camera.fov = lerp(FOV, FOV_NEAR, t * t);
  camera.updateProjectionMatrix();
  camera.position.set(0, lerp(2.8, EYE, t), z);
  camera.lookAt(look.set(0, lerp(2.05, EYE - 0.02, t), 0));
  camera.updateMatrixWorld();
  out.k = endZ / z;
  ["A", "B"].forEach((id) => {
    v.copy(HOME[id]); v.y += PRODUCT[id].top + 0.035;
    v.project(camera);
    out[id].x = (v.x + 1) / 2; out[id].y = (1 - v.y) / 2;
  });
  // 판의 앞쪽 옆면(화면 아래의 띠)의 세로 가운데: 안내 글을 그 띠의 정중앙에 놓는 데 씀 (창 비율에 따라 카메라 거리가 달라져 화면 위치가 변함)
  v.set(0, TOP - BOARD_TH / 2, BZ + PR).project(camera);
  out.bandY = (1 - v.y) / 2;

  // 제품과 손
  ["A", "B"].forEach((id) => { products[id].position.copy(HOME[id]); products[id].quaternion.identity(); handRoots[id].visible = false; });
  if (s.id) {
    const id = s.id, u = s.u, m = id === "A" ? 1 : -1; // m: 오른쪽 제품은 좌우를 뒤집어 같은 동작을 씀
    const reach = ease(span(u, 0.02, 0.18)) * (1 - ease(span(u, 0.9, 1)));
    // 엄지는 손이 제품에 닿기 전에 이미 다 감겨 있음(0.03~0.14 — 손이 1.5cm 앞에 왔을 때 끝남). 네 손가락은 닿을 즈음 제품 뒤를 감쌈(0.10~0.185).
    // 놓을 때도 같음: 제자리에서는 제품 뒤의 손가락만 풀고(0.84~0.9), 엄지는 쥔 모양 그대로 있다가 손이 물러나는 동안에 벌어짐(0.915~0.985).
    // (손이 닿은 뒤나 떼기 전에 제자리에서 엄지가 크게 움직이면 까딱하고 움켜쥐는·놓는 것처럼 보임 — 사용자 지적. 엄지는 제품 앞쪽에 있어서 감긴 채로 들어오고 나가도 제품을 지나지 않음)
    const grip = ease(span(u, 0.1, 0.185)) * (1 - ease(span(u, 0.84, 0.9))), thumb = ease(span(u, 0.03, 0.14)) * (1 - ease(span(u, 0.915, 0.985)));
    const up = ease(span(u, 0.26, 0.4)) * (1 - ease(span(u, 0.72, 0.84)));
    // 쥔 뒤의 움직임: 제품을 가운데 쪽으로 크게 옮겼다가 돌아옴 (스크롤이 이 길을 따라 움직임)
    const tau = span(u, 0.38, 0.72), sweep = 0.5 * (1 - Math.cos(Math.PI * 2 * SWINGS * tau)) * up, turn = Math.sin(Math.PI * 2 * SWINGS * tau) * up;
    // (SWINGS: 이 구간 동안 가운데로 갔다 돌아오는 횟수. 스크롤 구간을 2.5배로 늘린 뒤에도 한 번만 오가면 손이 너무 천천히 움직여, 손의 빠르기를 따르는 배경의 반응이 약해짐 → 두 번 오가게 해 빠르기를 예전 수준으로 유지)
    // 가상 요소: 들면 피어나기 시작하고, 제품을 움직이는 동안 더 넓게 자라남
    const g = up * (0.4 + 0.6 * ease(span(u, 0.38, 0.58)));
    // 커서를 움직이면 그쪽으로 조금 더 옮겨짐 (없어도 장면은 진행됨)
    // 커서를 움직이는 동안에는 제품이 커서가 있는 화면 자리로 옵니다(손이 곧 커서). 커서가 가만히 있으면 스크롤이 정한 길로 돌아갑니다
    //   s.cx·s.cy: 커서의 화면 위치(-1~1), s.cw: 커서가 방금 움직였는지(0|1)
    //   (이전: 커서가 움직인 거리를 3배로 키워 더했음 → 커서 위치와 손 위치가 어긋나 어색했음)
    const zH = lerp(PZ, NEAR_HOLD, up) + 0.03 * sweep, dist = camera.position.z - zH, tanV = Math.tan((camera.fov * Math.PI) / 360);
    const halfW = tanV * camera.aspect * dist;
    const mx = clamp(s.cx * halfW, -halfW * 0.8, halfW * 0.8); // 커서 아래의 좌우 자리(m). 화면 양 끝 10% 는 비움
    const my = clamp(camera.position.y - s.cy * tanV * dist - PRODUCT[id].h * 0.55 - TOP, -0.03, 0.13); // 위아래는 판보다 3cm 아래 ~ 13cm 위까지만 (더 올리면 팔이 떠 보이고 배경을 가림)
    cur.w = (cur.w || 0) + ((s.cw || 0) * up - (cur.w || 0)) * 0.07; // 커서를 따르는 정도: 움직이면 서서히 1, 멈추면 서서히 0
    cur.x += (mx - cur.x) * 0.16; cur.y += (my - cur.y) * 0.16;
    // 말(A)의 질주 세기에 들어가는 손 빠르기 보정: 커서로 옮기는 폭이 예전(±12cm)보다 훨씬 넓어져(화면 폭의 80%, 16:9 에서 ±28cm) 같은 마우스 움직임에도 말이 예전보다 쉽게 풀어져 흩어졌음.
    // 커서를 따르는 동안에만 빠르기를 예전 폭 기준으로 줄여 전달함 (스크롤이 정한 길의 빠르기는 그대로)
    energyK = lerp(1, clamp(0.12 / (0.8 * halfW), 0.25, 1), cur.w || 0);

    // 아래 값은 '왼쪽 제품' 기준. 오른쪽 제품은 m 으로 좌우를 뒤집음
    const px0 = -PX + 0.05 * up + (PX + 0.05) * sweep; // 스크롤이 정한 길: 가운데를 지나 반대편 10cm 까지 갔다가 돌아옴(20cm)
    const px = lerp(px0, cur.x * m, cur.w); // 커서를 움직이는 동안에는 커서 자리로
    // 쥔 제품을 눈높이 가까이 들어 보는 사람 앞으로(눈에서 40cm 안팎) 가져와, 거기서 좌우로 옮기며 돌려 봄. (낮게 들면 받치는 손과 팔뚝이 화면 아래로 잘림)
    P.set(px * m, TOP + HOLD_LIFT * up + lerp(0.04 * sweep, cur.y, cur.w), zH);
    // 팔은 보는 사람의 몸에서 뻗어 나옵니다: 팔꿈치가 눈(카메라)에서 ELBOW 만큼 떨어진 자리에 있다고 보고, 손에서 그쪽으로 팔이 뻗음
    // → 화면 아래에서 굵게 들어와 손 쪽으로 가늘어지는, 안경을 쓴 사람이 자기 팔을 볼 때의 원근. (계산은 '왼쪽 제품' 기준의 cm 좌표)
    T1.set(P.x * m, P.y + 0.08, P.z).multiplyScalar(100);
    ARM.set(camera.position.x * m * 100 + ELBOW.x, camera.position.y * 100 + ELBOW.y, camera.position.z * 100 + ELBOW.z);
    ARM.x += (P.x * m + PX) * 100; ARM.y += (P.y - TOP) * 100; ARM.z += (P.z - PZ) * 100; // 손을 들거나 옮기면 팔꿈치도 같은 만큼 따라감 (팔뚝이 늘어나지 않고, 든 손의 바로 아래에서 올라오게)
    ARM.sub(T1).normalize();
    // 손(과 쥔 제품)의 방향: 보는 사람에게서 제품 쪽을 본 방향을 기준으로 GRIP_TURN 만큼 돌아 있음 (제품이 옆으로 옮겨져도 손이 같은 면을 보임). 들면 제품을 보는 사람 쪽으로 조금 기울임
    const ex = 0.15 * up + 0.06 * sweep, ey = Math.atan2(-P.x * m, camera.position.z - P.z) + GRIP_TURN, ez = (0.06 - 0.22 * turn) * up;
    Qo.setFromEuler(euler.set(ex, ey * m, ez * m, "YXZ")); // 제품의 실제 방향
    if (up > 0) { products[id].position.copy(P); products[id].quaternion.copy(Qo); }
    prod.set(0, PRODUCT[id].h / 2, 0).applyQuaternion(products[id].quaternion).add(products[id].position);

    const limb = limbs[id];
    if (limb && reach > 0.001) {
      handRoots[id].visible = true;
      // 들어올 때부터 감싸 쥘 모양(5cm 더 굵은 물건을 쥔 손 — 위 HOLD 의 preshape: 엄지와 손가락이 제 높이·제 방향에 있고 벌어진 정도만 다름)을 하고 있다가, 그 모양 그대로 조여 쥠.
      // (편 손으로 닿은 뒤에 손가락이 따로 내려와 감기면 어색함)
      limb.hand.pose(grip, id, thumb);
      // 손은 뒤집힌 공간 안에서 계산: 위치는 x 를 뒤집고, 방향은 '왼쪽 제품' 기준 값을 그대로 씀
      hq.setFromEuler(euler.set(ex, ey, ez, "YXZ"));
      const away = 1 - reach;
      v.set(-1, 0, 0).applyQuaternion(hq); // 손바닥 반대쪽
      hq.multiply(gripFrame[id]);
      hp.set(P.x * m, P.y, P.z).multiplyScalar(100).sub(look.copy(limb.hand.anchor[id].b).applyQuaternion(hq));
      hp.addScaledVector(BACK, REACH_FROM * away * away); // 손과 팔 전체가 같은 방향 그대로 들어오고 물러남. 마지막에는 이 방향의 움직임이 잦아들고
      hp.addScaledVector(v, PALM_OFF * away * (2 - away)); // 손바닥 쪽으로 다가가 닿음: 벌린 손아귀 사이로 제품이 들어옴
      // 팔은 손이 향하는 쪽(손가락 반대쪽)으로 곧게 이어지고, 몸 쪽(팔꿈치)으로는 ARM_BODY 만큼만 기울어짐.
      // 손목이 옆으로 꺾이지 않아, 엄지 아래 선과 손의 바깥 선이 끊기지 않고 그대로 팔로 이어짐 (사용자가 화면 위에 그려 준 선: 팔이 거의 아래로 내려감)
      look.set(0, -1, 0).applyQuaternion(hq);
      ARM.lerpVectors(look, ARM, ARM_BODY_ID[id]).normalize();
      ARM.lerp(v.copy(ARM_BOARD_IN).lerp(ARM_BOARD, reach * reach), 1 - up).normalize(); // 판 위에 있는 동안은 팔을 들어 판 위로
      // 흔들 때 손이 안쪽으로 기울면(turn > 0) 팔을 손목을 중심으로 화면에서 시계 방향으로 조금 돌림 — 팔꿈치가 바깥으로 벌어져 팔이 덜 곧추섬 (오른손은 거울상이라 반시계 방향).
      // 팔이 그대로 서 있으면 기운 손만 손목에서 안쪽으로 꺾인 것처럼 보임 (사용자 지적). 돌리는 축은 눈에서 손목을 보는 방향
      const swing = ARM_SWING * Math.max(0, turn);
      if (swing > 0) ARM.applyAxisAngle(v.set(camera.position.x * m * 100, camera.position.y * 100, camera.position.z * 100).sub(T1).negate().normalize(), swing);
      // 좁은 화면: 팔이 화면에서 '넓은 화면과 같은 각도'로 보이게 맞춤 (2026-12-03, 사용자: "좁아지면 팔이 화면 안으로 더 꺾여 들어와 비정상적. 잘려 보이더라도 큰 화면 각도 유지")
      //   좁은 화면에서는 카메라가 멀리 물러나 있어, 보는 사람 쪽으로 뻗은 같은 3D 팔도 화면에서는 다른 각도로 보임(오른쪽 아래로 눕고 팔 끝까지 보임).
      //   → 넓은 화면의 카메라 자리(REF_END)에서 본 팔의 화면 각도를 구하고, 지금 카메라에서도 그 각도가 되도록 눈→손목 축을 중심으로 팔을 돌림 (깊이 방향 성분은 그대로)
      const mw = lerp(WRIST_BOARD, WRIST_HELD, up) + swing; // 손목이 꺾일 수 있는 최대 각도
      let fixed = 0;
      if (endZ > REF_END + 0.01) {
        // 넓은 화면이었다면 팔이 향했을 방향(ARMR): 위와 같은 계산을 카메라만 넓은 화면의 자리(zr)에 두고 다시 함
        const zr = camera.position.z - endZ + REF_END;
        ARMR.set(camera.position.x * m * 100 + ELBOW.x, camera.position.y * 100 + ELBOW.y, zr * 100 + ELBOW.z);
        ARMR.x += (P.x * m + PX) * 100; ARMR.y += (P.y - TOP) * 100; ARMR.z += (P.z - PZ) * 100;
        ARMR.sub(T1).normalize().lerpVectors(look, ARMR, ARM_BODY_ID[id]).normalize();
        ARMR.lerp(v.copy(ARM_BOARD_IN).lerp(ARM_BOARD, reach * reach), 1 - up).normalize();
        if (swing > 0) ARMR.applyAxisAngle(v.set(camera.position.x * m * 100, camera.position.y * 100, zr * 100).sub(T1).negate().normalize(), swing);
        clampWrist(ARMR, look, mw); clampWrist(ARM, look, mw); // 손목 한도 안으로 (place 가 하는 것과 같게) — 실제로 보일 방향끼리 비교
        fixed = matchArmAngle(T1, ARM, ARMR);
      }
      // (이전) 좁은 화면에서 팔 끝이 화면 밖에 놓일 때까지 팔을 아래·바깥으로 눕히던 처리 — 2026-12-03 끔 (각도가 화면마다 달라져 어색함). 되살리려면 ARM_FIT_NARROW = true
      if (ARM_FIT_NARROW) for (let k = 0; k < 12; k++) {
        T2.copy(T1).addScaledVector(ARM, 115).multiplyScalar(0.01); T2.x *= m;
        T2.applyMatrix4(camera.matrixWorldInverse);
        const f = -T2.z * Math.tan((camera.fov * Math.PI) / 360);
        if (f <= 0.02 || Math.abs(T2.x) > f * camera.aspect * 1.2 || Math.abs(T2.y) > f * 1.2) break;
        ARM.lerp(ARM_OUT, 0.18).normalize();
      }
      elbow.copy(hp).addScaledVector(ARM, 40);
      limb.place(hq, hp, elbow, mw + fixed);
    }
    grow(id, g, prod, up);
  } else if (s.glow > 0.001) {
    grow("B", s.glow * 0.85, prod.copy(HOME.B), 0); // P5로 넘어갈 때: 마지막 가상 요소가 번지듯 남음
  } else arRoot.visible = false;

  renderer.render(scene, camera);
  return out;
}

resize();
// 가상 세계를 한가할 때 한 번 미리 그려 둠 (재질을 처음 나타나는 순간에 한꺼번에 준비하느라 화면이 멈칫하지 않게)
(window.requestIdleCallback || setTimeout)(() => {
  if (!W) return;
  aRT.setSize(W, H);
  worlds.silk.group.visible = true;
  renderer.setRenderTarget(aRT); renderer.render(worlds.scene, camera); renderer.setRenderTarget(null);
  worlds.silk.group.visible = false;
});
window.STORE3D = { update, worlds, A_UNI }; // worlds·A_UNI: 확인용

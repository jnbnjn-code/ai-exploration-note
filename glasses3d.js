// P4 진입용 3D 안경 — 선으로만 그린 모델 (코드로 만든 형태: 얼굴을 감싸는 타원형 테와 알, 다리).
// 면은 배경색으로 칠해 뒤쪽 선을 가리고, 모서리만 선으로 그립니다.
// 나중에 정교한 모델(GLB)이 생기면 buildGlasses() 만 교체하고, 카메라 경로(render)는 그대로 씁니다.
import * as THREE from "three";
import { INK, LINE_W, makeSketch } from "./hand3d.js?v=1203T2";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const canvas = document.getElementById("glassesCanvas");
const BG = 0xffffff; // 페이지 배경색
const LINE_PX = LINE_W; // 선 굵기 (P3 그림과 같은 굵기)

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(BG, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 200);

// ── 모양 도우미: 점들을 지나는 매끄러운 닫힌 곡선 (단위: 대략 cm)
const smooth = (pts, Kind = THREE.Shape, samples = 160) => new Kind(
  new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, "centripetal").getPoints(samples).map((p) => new THREE.Vector2(p.x, p.y)));
const mirror = (pts) => pts.map(([x, y]) => [-x, y]).reverse();
// 닫힌 곡선의 점들을 바깥쪽으로 d 만큼 넓힘 (d 가 음수면 안쪽으로 줄임). 점의 순서는 그대로. d 는 숫자 하나거나, 점마다의 값(배열)
const grow = (pts, d) => {
  const n = pts.length - (pts[0].distanceTo(pts[pts.length - 1]) < 1e-6 ? 1 : 0); // (끝점이 첫 점과 같으면 한 번만 씀)
  let turn = 0; // 도는 방향 (양수: 반시계) — 어느 쪽이 바깥인지 정함
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; turn += p.x * q.y - q.x * p.y; }
  let from = pts.slice(0, n), to = from.map((p, i) => {
    const t = pts[(i + 1) % n].clone().sub(pts[(i + n - 1) % n]).normalize();
    const by = Array.isArray(d) ? d[i] : d;
    return p.clone().addScaledVector(new THREE.Vector2(t.y, -t.x), turn > 0 ? by : -by);
  });
  // 줄이는 폭보다 급하게 꺾이는 곳(다리의 뾰족한 끝)에서는 줄인 곡선이 뒤집혀 접힘 → 뒤집힌 구간의 점을 빼서 뭉툭하게 이음
  for (let pass = 0; pass < 8; pass++) {
    const m = from.length, flip = from.map((p, i) => from[(i + 1) % m].clone().sub(p).dot(to[(i + 1) % m].clone().sub(to[i])) <= 0);
    if (!flip.includes(true)) break;
    const keep = (_, i) => !flip[i] && !flip[(i + m - 1) % m];
    to = to.filter(keep); from = from.filter(keep);
  }
  return to;
};

// 얼굴을 감싸는 타원형 테: 정면에서 본 모양을 평평하게 만든 뒤 세로 원기둥(반지름 WRAP)에 감듯이 휘어, 양 끝이 뒤로 돌아가게 합니다.
// (장식·로고·카메라 같은 디테일은 그리지 않음 — 테와 알, 다리만)
const WRAP = 14, WRAP_FROM = 4.4, WRAP_END = 1, FRONT_END = 7.12; // 가운데의 곡률 반지름, 급하게 감기기 시작하는 자리, 바깥 끝의 곡률(1/cm), 테의 바깥 끝
// 알(렌즈) 한 쪽의 테두리 — 코 쪽은 둥글고 바깥쪽으로 가늘어지는 아몬드 모양 (오른쪽 알, 정면에서 본 좌표)
const LENS = [[0.8, -0.35], [1.05, 0.75], [2.2, 1.28], [3.8, 1.25], [5.2, 0.85], [5.95, 0.35], [5.3, -0.55], [3.9, -1.25], [2.4, -1.5], [1.25, -1.2]];
// 테의 바깥 윤곽 오른쪽 절반 — 위쪽 가운데(코 연결부)에서 시작해 바깥 끝(다리 속으로 들어가는 자리)을 돌아 코 아래의 아치까지
const FRONT = [[0, 0.72], [0.9, 1.05], [2.0, 1.72], [3.8, 1.78], [5.4, 1.42], [6.4, 1.0], [6.95, 0.7], [7.12, 0.42], [7.12, 0.0], [6.9, -0.3], [6.3, -0.75], [5.2, -1.25], [3.9, -1.72], [2.3, -1.95], [1.05, -1.7], [0.45, -1.0], [0.28, -0.35], [0, -0.12]];
// 다리를 옆에서 본 모양 — 테에 붙는 쪽이 넓고 귀 쪽으로 가늘어지며 끝이 살짝 아래로 휨 (가로: 뒤쪽으로의 길이)
const ARM = [[0, 0.74], [1.5, 0.72], [4, 0.6], [8.5, 0.24], [12, -0.36], [13.6, -0.95], [13.75, -1.2], [13.3, -1.3], [11.5, -0.86], [8, -0.36], [4, -0.24], [1.5, -0.3], [0, -0.34]];
const ARM_AT = 6.55; // 다리가 시작하는 자리 (테의 끝보다 안쪽 — 다리의 앞끝이 테 속에 묻혀, 테와 다리가 한 덩어리처럼 이어짐)
const ARM_SPLAY = 0.12; // 다리가 뒤로 가며 바깥으로 벌어지는 각도(rad)
// 테와 다리의 단면: 모서리를 둥글게 굴림. 각진 채로 두면 윤곽선이 모서리에서 끊기고, 앞면·뒷면의 선이 따로 놀아 어긋나 보임
// 테는 앞뒤로 두툼하게(약 0.95cm), 앞뒤 모서리는 깊게 굴림 — 얇으면 뒤로 감기는 끝부분이 종이처럼 납작해 보임. 다리는 그보다 얇게
// (bevelOffset 은 쓰지 않음: 앞·뒷면의 윤곽을 미리 bevelSize 만큼 줄여서 넣고, 둥글리며 원래 크기로 불어나게 함 — buildGlasses 참고)
const ROUND = { bevelEnabled: true, bevelSegments: 7, bevelThickness: 0.3, bevelSize: 0.12, curveSegments: 12, depth: 0.35 };
// 테의 굵기(알 둘레에서 바깥 윤곽까지의 띠): 알을 바깥으로 넓혀서 얇게 함 — 바깥 윤곽·다리와의 연결은 그대로.
// 띠가 BAND_MIN 보다 넓은 곳만 줄이고(넓을수록 더, 최대 SLIM 까지), 원래 좁던 곳(코 연결부 옆)은 그대로 두어 끊기지 않게
const SLIM = 0.14, BAND_MIN = 0.28, BAND_FULL = 0.55; // (BAND_FULL: 이보다 넓은 곳은 SLIM 만큼 다 줄임)
const ARM_ROUND = { bevelEnabled: true, bevelSegments: 5, bevelThickness: 0.14, bevelSize: 0.13, curveSegments: 12, depth: 0.22 };
const THICK = ROUND.depth + ROUND.bevelThickness * 2; // 테의 두께
const THIN_FROM = 6.2, THIN_TO = (ARM_ROUND.depth + ARM_ROUND.bevelThickness * 2 + 0.06) / THICK; // 테의 끝은 다리의 두께로 얇아지며 다리 속으로 들어감 (어디서부터, 얼마나)

const lensHoles = []; // 렌즈 자리: 다가갈수록 '뚫려서' 뒤의 매장이 보이게 됩니다
// 그리는 방식은 P3 의 손·공과 같음: 면은 배경색으로 칠하고 겉 윤곽만 한 줄로 그림 (모서리마다 선을 긋지 않음)
const sketch = makeSketch(LINE_PX, 0, 0);
const paper = new THREE.MeshBasicMaterial({ color: BG });
const glass = new THREE.MeshBasicMaterial({ color: BG, side: THREE.DoubleSide }); // 알의 면 (앞뒤 어느 쪽에서 봐도 보이게)
// 알의 테두리 선 (알 둘레를 한 줄로 따로 그림). transparent: 알이 뚫리는 면(투명 재질)보다 나중에 그려지게 — 불투명이면 먼저 그려져, 알이 뚫릴 때 선도 함께 지워짐
const rimLine = new LineMaterial({ color: INK, linewidth: LINE_PX, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
// 알 테두리 선을 보는 쪽으로 RIM_PULL(cm)만큼 당겨 그림(화면에서의 자리는 그대로): 선은 테의 두께 가운데에 있어, 구멍의 벽을 거의 옆에서 보는 자리에서는
//   테의 앞 모서리에 가려지는데, 그 자리는 윤곽선 껍질도 아직 선을 그리지 못해 테두리가 짧게 끊겨 보였음
const RIM_PULL = 0.2;
rimLine.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader
    .replace("vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );", "vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 ); start.xyz -= normalize( start.xyz ) * " + RIM_PULL.toFixed(3) + ";")
    .replace("vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );", "vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 ); end.xyz -= normalize( end.xyz ) * " + RIM_PULL.toFixed(3) + ";");
};
// 윤곽선 껍질을 보는 방향으로 조금(cm) 뒤로 물림: 휘어진 면은 잘게 나눈 조각들의 방향이 미세하게 달라, 스치듯 보이는 곳에서 조각 경계마다 윤곽선이 잔선으로 비침 → 그보다 얕은 차이는 가려지게
const HULL_BACK = 0.13;
const RIM_IN = 0.02; // 알 테두리 선을 구멍의 벽에서 안쪽으로 띄우는 거리(cm)

// 평평한 좌표를 얼굴을 감싸는 곡면 위의 좌표로: x 는 곡면을 따라 간 거리, z 는 겉면에서 앞뒤로의 두께.
// 알이 있는 가운데는 완만하게(반지름 WRAP), 바깥 끝으로 갈수록 급하게 감겨서 테의 끝이 거의 뒤쪽을 향하고 다리로 자연스럽게 이어짐
const BEND = (() => {
  const STEP = 0.02, N = 500, th = [0], px = [0], pz = [0]; // 가운데(0)에서 바깥으로 STEP 씩 가며 방향·자리를 쌓아 둠
  for (let i = 1; i <= N; i++) {
    const x = (i - 0.5) * STEP, k = 1 / WRAP + (WRAP_END - 1 / WRAP) * Math.pow(Math.min(1, Math.max(0, (x - WRAP_FROM) / (FRONT_END - WRAP_FROM))), 1.5);
    const mid = th[i - 1] + (k * STEP) / 2;
    th.push(th[i - 1] + k * STEP); px.push(px[i - 1] + Math.cos(mid) * STEP); pz.push(pz[i - 1] - Math.sin(mid) * STEP);
  }
  const at = (arr, x) => { const u = Math.min(N - 1e-6, Math.abs(x) / STEP), i = Math.floor(u); return arr[i] + (arr[i + 1] - arr[i]) * (u - i); };
  return { angle: (x) => Math.sign(x) * at(th, x), x: (x) => Math.sign(x) * at(px, x), z: (x) => at(pz, x) };
})();
const wrap = (arr) => {
  for (let i = 0; i < arr.length; i += 3) {
    const x = arr[i], a = BEND.angle(x), thin = Math.min(1, Math.max(0, (Math.abs(x) - THIN_FROM) / (FRONT_END - THIN_FROM)));
    const z = arr[i + 2] * (1 + (THIN_TO - 1) * thin * thin * (3 - 2 * thin));
    arr[i] = BEND.x(x) + z * Math.sin(a); arr[i + 2] = BEND.z(x) + z * Math.cos(a);
  }
  return arr;
};

// 삼각형들의 변이 max 보다 길면 가운데에서 나눔 (모든 변이 짧아질 때까지). 나눌지는 변의 길이로만 정하므로 이웃한 삼각형끼리 같은 변을 똑같이 나눠 틈이 생기지 않음
function split(src, max) {
  let tris = [];
  for (let i = 0; i < src.length; i += 9) tris.push([[src[i], src[i + 1], src[i + 2]], [src[i + 3], src[i + 4], src[i + 5]], [src[i + 6], src[i + 7], src[i + 8]]]);
  const long = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > max, mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  for (let pass = 0, again = true; again && pass < 12; pass++) {
    again = false;
    const out = [];
    for (const [A, B, C] of tris) {
      const ab = long(A, B), bc = long(B, C), ca = long(C, A), n = ab + bc + ca;
      if (!n) { out.push([A, B, C]); continue; }
      again = true;
      const mab = ab && mid(A, B), mbc = bc && mid(B, C), mca = ca && mid(C, A);
      if (n === 3) out.push([A, mab, mca], [mab, B, mbc], [mca, mbc, C], [mab, mbc, mca]);
      else if (n === 1) { if (ab) out.push([A, mab, C], [mab, B, C]); else if (bc) out.push([A, B, mbc], [A, mbc, C]); else out.push([A, B, mca], [mca, B, C]); }
      else if (!ab) out.push([A, B, mbc], [A, mbc, mca], [mca, mbc, C]); // 긴 변 둘: 짧은 변 맞은편의 꼭짓점 쪽 삼각형 하나와 사각형(둘로 나눔)
      else if (!bc) out.push([A, mab, mca], [mab, B, C], [mab, C, mca]);
      else out.push([mab, B, mbc], [A, mab, mbc], [A, mbc, C]);
    }
    tris = out;
  }
  return Float32Array.from(tris.flat(2));
}

// 입체 하나를 '배경색 면 + 겉 윤곽선'으로 만들어 그룹에 추가. bent 이면 얼굴을 감싸는 곡면으로 휘어 넣음.
// 윤곽선이 끊기지 않으려면 겉면의 방향(법선)이 모서리에서도 매끄럽게 이어져야 하므로, 같은 자리에 겹친 점들의 법선을 평균 냄
function addSolid(group, flat, place, bent) {
  // 휘기 전에 삼각형을 잘게 나눔: 앞·뒷면은 윤곽의 점끼리만 이은 길쭉한 삼각형이라, 그대로 휘면 면이 곡면을 따라가지 못하고 꺼져서 겉에 잔선이 생김
  const geometry = bent ? new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(split(flat.attributes.position.array, 0.3), 3)) : flat;
  const a = geometry.attributes.position.array;
  if (bent) wrap(a);
  const sum = new Map(), key = (i) => `${a[i].toFixed(4)},${a[i + 1].toFixed(4)},${a[i + 2].toFixed(4)}`;
  for (let t = 0; t < a.length; t += 9) { // 삼각형마다 넓이만큼의 무게로
    const ux = a[t + 3] - a[t], uy = a[t + 4] - a[t + 1], uz = a[t + 5] - a[t + 2], vx = a[t + 6] - a[t], vy = a[t + 7] - a[t + 1], vz = a[t + 8] - a[t + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let c = 0; c < 9; c += 3) { const k = key(t + c), acc = sum.get(k) || sum.set(k, [0, 0, 0]).get(k); acc[0] += n[0]; acc[1] += n[1]; acc[2] += n[2]; }
  }
  const N = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 3) { const n = sum.get(key(i)), l = Math.hypot(n[0], n[1], n[2]) || 1; N[i] = n[0] / l; N[i + 1] = n[1] / l; N[i + 2] = n[2] / l; }
  geometry.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  const part = sketch.solid(geometry, group);
  part.children[0].material.uniforms.back.value = HULL_BACK;
  part.material = paper; // 면을 뒤로 밀지 않는 재질로 바꿈: 얇은 테는 앞면과 뒷면이 가까워, 면을 뒤로 밀면 비스듬한 곳에서 뒷면의 윤곽선 껍질이 앞으로 비쳐 검은 줄이 생김
  if (place) place(part);
  return part;
}

function buildGlasses() {
  const g = new THREE.Group();
  // 렌즈를 '구멍'으로 만드는 재질: 그려진 자리의 화면을 opacity 만큼 투명하게 지웁니다
  const hole = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });

  // 앞면: 두 알의 테와 코 연결부가 한 덩어리
  // 앞·뒷면의 윤곽은 둥글린 만큼 미리 줄여 둠(바깥은 안으로, 구멍은 넓게) → 둥글리면서 두께 가운데에서 원래 모양이 됨.
  // (원래 모양으로 면을 짠 뒤 나중에 줄이면, 테가 좁은 곳에서 앞면의 조각들이 구멍 위를 얇은 막처럼 덮어 구멍 둘레가 군데군데 직선으로 잘리고 잔선이 생김)
  const outline = smooth([...FRONT, ...mirror(FRONT).slice(1, -1)], THREE.Shape, 400).getPoints();
  const front = new THREE.Shape(grow(outline, -ROUND.bevelSize));
  // 알의 둘레(테의 두께 가운데에서의 구멍): 그려 둔 모양(LENS)에서, 띠가 넓은 곳일수록 바깥으로 더 넓힘
  const lensOf = (side) => {
    const pts = smooth(side > 0 ? LENS : mirror(LENS), THREE.Shape, 240).getPoints().slice(0, -1);
    const band = pts.map((p) => Math.min(...outline.map((q) => p.distanceTo(q)))); // 그 자리에서의 띠 너비
    let by = band.map((d) => { const t = Math.min(1, Math.max(0, (d - BAND_MIN) / (BAND_FULL - BAND_MIN))); return SLIM * t * t * (3 - 2 * t); });
    for (let pass = 0; pass < 40; pass++) by = by.map((v, i) => (by[(i + by.length - 1) % by.length] + 2 * v + by[(i + 1) % by.length]) / 4); // 넓히는 폭이 갑자기 바뀌어 알 모양이 각지지 않게 고름
    return grow(pts, by.map((v, i) => Math.min(v, Math.max(0, band[i] - BAND_MIN + 0.02)))); // (고르면서 좁은 곳까지 번진 만큼은 되돌림)
  };
  // (구멍은 바깥 윤곽과 반대 방향으로 돌아야 구멍 안쪽 벽이 바깥을 향함 — 같은 방향이면 벽이 뒤집혀 구멍 안이 윤곽선 색으로 칠해짐)
  [1, -1].forEach((side) => front.holes.push(new THREE.Path(grow(lensOf(side), ROUND.bevelSize).reverse())));
  addSolid(g, new THREE.ExtrudeGeometry(front, ROUND).translate(0, 0, -ROUND.depth / 2), null, true);

  [1, -1].forEach((side) => {
    // 알: 테의 두께 한가운데에 끼워 넣음 (구멍을 배경색 면으로 막고, 테와 만나는 둘레에 선을 한 줄 그림).
    // 알이 테의 겉면보다 안으로 들어가 있어, 비스듬히 보면 구멍의 안쪽 벽이 드러나 테의 두께가 보임 — 겉면 높이에서 막으면 뒤로 감기는 끝부분에서 테가 얇은 판처럼 보임.
    // (알 너머로 반대쪽 다리가 비쳐 선이 복잡해지는 것도 함께 막음)
    const hollow = lensOf(side); // 테의 두께 가운데에서의 구멍 둘레
    const wide = grow(hollow, 0.03), edge = grow(hollow, -RIM_IN); // 알의 면은 벽 속으로 조금 물려 틈이 없게, 선은 벽에 반쯤 묻히지 않게 조금 안쪽에
    const pane = (z) => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(
      wrap(split(new THREE.ShapeGeometry(new THREE.Shape(wide)).toNonIndexed().translate(0, 0, z).attributes.position.array, 0.3)), 3));
    g.add(new THREE.Mesh(pane(0), glass));
    const seg = [];
    edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length]; seg.push(p.x, p.y, 0, q.x, q.y, 0); });
    const rim = new LineSegments2(new LineSegmentsGeometry().setPositions(wrap(seg)), rimLine);
    rim.renderOrder = 11; // 알이 뚫린 뒤에 그려, 뚫리는 자리의 가장자리에서 선이 함께 지워지지 않게
    g.add(rim);
    // 뚫리는 자리: 알의 바로 뒤(쓰는 사람 쪽). 테에 가려지는 부분은 뚫리지 않음
    const lens = new THREE.Mesh(pane(-0.01), hole);
    lens.renderOrder = 10;
    g.add(lens);
    lensHoles.push(lens);

    // 다리: 옆에서 본 모양을 두께만큼 밀어낸 뒤 뒤쪽(-z)으로 눕혀, 테의 바깥 끝에서 이어지게 놓음
    addSolid(g, new THREE.ExtrudeGeometry(new THREE.Shape(grow(smooth(ARM).getPoints(), -ARM_ROUND.bevelSize)), ARM_ROUND).translate(0, 0, -ARM_ROUND.depth / 2).rotateY(Math.PI / 2),
      (p) => { p.position.set(side * BEND.x(ARM_AT), 0, BEND.z(ARM_AT)); p.rotation.y = side * -ARM_SPLAY; });
  });
  return g;
}

const glasses = buildGlasses();
scene.add(glasses);

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  sketch.resize(w, h);
  rimLine.resolution.set(w, h);
}
window.addEventListener("resize", resize);
resize();

const clamp = (v) => Math.min(1, Math.max(0, v));
const span = (q, a, b) => clamp((q - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const lensLocal = new THREE.Vector3(...wrap([-3.4, -0.1, 0])); // 뒤에서 봤을 때 화면 오른쪽에 오는 렌즈의 가운데
const target = new THREE.Vector3(), look = new THREE.Vector3();
const tmp = new THREE.Vector3(); let corners = null; // 좁은 화면에서 안경을 가운데에 두기 위한 상자 구석
const START = { pan: 3.8, roll: 0.065, lift: 0 }; // 시작 장면 보정: 가로 이동(장면 단위), 기울기(rad), 세로 이동

// q: 진입 연출의 진행(0~1).  0 비스듬한 앞모습 → 다가오며 뒤로 돌아섬 → 다리 사이로 들어가 착용하듯 렌즈 너머를 봄 → 1
function render(q) {
  if (!camera.aspect || canvas.width !== Math.round(canvas.clientWidth * renderer.getPixelRatio())) resize();
  // 세로 화면에서는 안경 전체가 들어오도록 더 멀리서 봅니다
  const k = Math.max(1, 1.25 / camera.aspect);

  // 회전: 비스듬한 앞모습에서 시작해 옆모습을 지나 뒷면(착용하는 쪽)이 이쪽을 향하도록 돕니다
  const turn = 1 - ease(span(q, 0, 0.64));
  glasses.rotation.set(0.2 * turn, lerp(-Math.PI, -0.5, turn), -0.05 * turn);
  glasses.updateMatrixWorld();

  // 카메라가 바라보는 곳: 안경 중심 → 들어갈 렌즈의 중심
  target.copy(lensLocal).applyMatrix4(glasses.matrixWorld).multiplyScalar(ease(span(q, 0.4, 0.78)));

  // 거리: 천천히 다가오다가(0~0.5) 두 다리 사이를 지나 렌즈 바로 뒤까지 들어감(0.5~0.96)
  const mid = 23 * k;
  const d = q < 0.5
    ? lerp(38 * k, mid, ease(span(q, 0, 0.5)))
    : lerp(mid, THICK / 2 + 0.35, Math.pow(span(q, 0.5, 0.96), 1.6)); // (알의 뒷면보다 안쪽으로는 들어가지 않음 — 넘어가면 앞쪽 알의 면이 화면을 가림)
  // 시작 장면 보정(turn 이 1 → 0 으로 줄며 사라짐): 비스듬히 놓인 안경은 다리가 오른쪽으로 뻗어 화면 오른쪽으로 치우치고 오른쪽이 처져 보입니다.
  // 카메라를 옆으로 옮겨 안경을 화면 가운데로, 카메라를 살짝 기울여 그림을 시계 반대 방향으로 돌려 수평으로 보이게 합니다
  // 좁은 화면(가로세로 비 1.25 미만): 화면에 담기는 가로 폭이 좌우 여유 없이 안경 폭에 맞춰져 있어, 정해 둔 보정값만으로는 도는 동안 다리가 화면 밖으로 나감.
  // 그래서 안경 전체(상자 여덟 구석)의 가로 가운데를 매 프레임 구해 그쪽으로 카메라를 옮김. 렌즈로 들어가기 시작하면(q 0.4~0.62) 서서히 풀어 원래 길로 돌아감
  const O = START, narrow = clamp((1.25 - camera.aspect) / 0.3) * (1 - ease(span(q, 0.4, 0.62)));
  let pan = O.pan * turn;
  if (narrow > 0) {
    if (!corners) {
      // 안경 형상의 점을 듬성듬성 뽑아 둠 (안경 기준 좌표). 상자 구석으로 하면 빈 구석까지 세어 가운데가 어긋남
      corners = []; glasses.updateMatrixWorld(true);
      const inv = glasses.matrixWorld.clone().invert();
      glasses.traverse((o) => {
        const p = o.isMesh && o.geometry && o.geometry.attributes.position;
        if (!p || p.itemSize !== 3 || o.geometry.isLineSegmentsGeometry) return;
        const step = Math.max(1, Math.floor(p.count / 150));
        for (let i = 0; i < p.count; i += step) corners.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv));
      });
    }
    let c = pan;
    for (let n = 0; n < 3; n++) { // 가까운 점은 크게 보이므로 거리로 나눠 화면에서의 좌우 끝을 구하고, 그 가운데로 카메라를 옮기기를 몇 번 반복
      let lo = Infinity, hi = -Infinity;
      for (const pt of corners) { tmp.copy(pt).applyMatrix4(glasses.matrixWorld); const sx = (tmp.x - target.x - c) / Math.max(1, target.z + d - tmp.z); if (sx < lo) lo = sx; if (sx > hi) hi = sx; }
      c += ((lo + hi) / 2) * d;
    }
    pan = lerp(pan, c, narrow);
  }
  const roll = O.roll * turn, lift = O.lift * k * turn;
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.position.set(target.x + pan, target.y + lift + d * 0.1 * turn, target.z + d);
  look.set(target.x + pan, target.y + lift, target.z);
  camera.lookAt(look);

  // 렌즈가 뚫리며 뒤의 매장이 보임
  const open = ease(span(q, 0.58, 0.8));
  lensHoles.forEach((m) => { m.material.opacity = open; });
  renderer.render(scene, camera);
}

window.GLASSES3D = { render };

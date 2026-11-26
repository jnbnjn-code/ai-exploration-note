// P4 진입용 3D 안경 — 선으로만 그린 모델 (코드로 만든 임시 형태).
// 면은 배경색으로 칠해 뒤쪽 선을 가리고, 모서리만 선으로 그립니다.
// 나중에 정교한 모델(GLB)이 생기면 buildGlasses() 만 교체하고, 카메라 경로(render)는 그대로 씁니다.
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const canvas = document.getElementById("glassesCanvas");
const BG = 0xf9f8f6; // 페이지 배경색
const INK = 0x1f1f1f; // 선 색
const LINE_PX = 1; // 선 굵기 (P3 그림과 같은 굵기)

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(BG, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 200);

// ── 모양 도우미: 꼭짓점들을 둥글게 이은 도형
function rounded(path, pts, r) {
  const n = pts.length;
  const v = (a, b, d) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [a[0] + (dx / l) * d, a[1] + (dy / l) * d];
  };
  for (let i = 0; i < n; i++) {
    const c = pts[i], prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
    const a = v(c, prev, r), b = v(c, next, r);
    if (i === 0) path.moveTo(a[0], a[1]); else path.lineTo(a[0], a[1]);
    path.quadraticCurveTo(c[0], c[1], b[0], b[1]);
  }
  path.closePath();
  return path;
}
const mirror = (pts) => pts.map(([x, y]) => [-x, y]).reverse();

// 렌즈 한 쪽의 바깥 테두리와 안쪽 구멍 (단위: 대략 cm, 위가 넓은 사각테)
const RIM_OUT = [[-2.92, 2.0], [3.04, 2.13], [2.66, -1.85], [-2.34, -1.95]];
const RIM_IN = [[-2.5, 1.6], [2.6, 1.72], [2.25, -1.45], [-1.95, -1.55]];
const LENS_X = 3.65; // 좌우 렌즈 중심의 x 거리
const FLAT = { bevelEnabled: false, curveSegments: 28 }; // 모서리가 또렷해야 선이 깔끔하게 나옵니다

const lensHoles = []; // 렌즈 자리: 다가갈수록 '뚫려서' 뒤의 매장이 보이게 됩니다
const lineMaterial = new LineMaterial({ color: INK, linewidth: LINE_PX });
// 면: 배경색으로 칠해 뒤에 있는 선을 가림 (선과 겹쳐 깜빡이지 않도록 살짝 뒤로 밀어 그림)
const fill = new THREE.MeshBasicMaterial({ color: BG, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// 입체 하나를 '배경색 면 + 모서리 선'으로 만들어 그룹에 추가
function addSketch(group, geometry, place) {
  const part = new THREE.Group();
  part.add(new THREE.Mesh(geometry, fill));
  const edges = new THREE.EdgesGeometry(geometry, 30);
  part.add(new LineSegments2(new LineSegmentsGeometry().setPositions(edges.attributes.position.array), lineMaterial));
  if (place) place(part);
  group.add(part);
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

  [1, -1].forEach((side) => {
    const out = side > 0 ? RIM_OUT : mirror(RIM_OUT);
    const inn = side > 0 ? RIM_IN : mirror(RIM_IN);
    const shape = rounded(new THREE.Shape(), out, 1.2);
    shape.holes.push(rounded(new THREE.Path(), inn, 0.85));
    addSketch(g, new THREE.ExtrudeGeometry(shape, { ...FLAT, depth: 0.5 }).translate(0, 0, -0.25),
      (p) => { p.position.x = side * LENS_X; });

    const lens = new THREE.Mesh(new THREE.ShapeGeometry(rounded(new THREE.Shape(), inn, 0.85), 28), hole);
    lens.position.set(side * LENS_X, 0, 0);
    lens.renderOrder = 10;
    g.add(lens);
    lensHoles.push(lens);

    // 다리: 옆에서 본 모양을 두께만큼 밀어낸 뒤 뒤쪽(-z)으로 눕힘
    const arm = rounded(new THREE.Shape(),
      [[0, 0.48], [9, 0.34], [12.6, 0.1], [14.2, -1.5], [13.65, -1.8], [11.9, -0.5], [9, -0.24], [0, -0.42]], 0.22);
    addSketch(g, new THREE.ExtrudeGeometry(arm, { ...FLAT, depth: 0.3, curveSegments: 16 }).translate(0, 0, -0.15).rotateY(Math.PI / 2),
      (p) => { p.position.set(side * (LENS_X + 2.86), 1.45, -0.25); p.rotation.y = side * -0.06; });
  });

  // 코 연결부
  addSketch(g, new THREE.ExtrudeGeometry(
    rounded(new THREE.Shape(), [[-0.95, 1.5], [0.95, 1.5], [0.8, 0.8], [-0.8, 0.8]], 0.25), { ...FLAT, depth: 0.4 }).translate(0, 0, -0.2));

  // 카메라 렌즈 (AR 글라스 표시)
  addSketch(g, new THREE.CylinderGeometry(0.2, 0.2, 0.1, 40).rotateX(Math.PI / 2),
    (p) => { p.position.set(LENS_X + 2.5, 1.62, 0.3); });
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
  lineMaterial.resolution.set(w, h);
}
window.addEventListener("resize", resize);
resize();

const clamp = (v) => Math.min(1, Math.max(0, v));
const span = (q, a, b) => clamp((q - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const lensLocal = new THREE.Vector3(-(LENS_X + 0.1), 0.05, 0); // 뒤에서 봤을 때 화면 오른쪽에 오는 렌즈
const target = new THREE.Vector3();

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
    : lerp(mid, 0.45, Math.pow(span(q, 0.5, 0.96), 1.6));
  camera.position.set(target.x, target.y + d * 0.1 * turn, target.z + d);
  camera.lookAt(target);

  // 렌즈가 뚫리며 뒤의 매장이 보임
  const open = ease(span(q, 0.58, 0.8));
  lensHoles.forEach((m) => { m.material.opacity = open; });
  renderer.render(scene, camera);
}

window.GLASSES3D = { render };

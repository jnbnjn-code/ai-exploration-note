// 선화로 그리는 3D 손 — P3와 P4가 함께 씁니다.
// 손은 관절이 들어 있는 모델(assets/hand-left.glb, WebXR 표준 손 · MIT 라이선스)이고,
// 면은 배경색으로 칠한 뒤 윤곽만 가는 선으로 그립니다.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { makeRig, solveThumb } from "./handrig.js?v=1203s";

export const INK = 0x585858, PAPER = 0xffffff; // 선 색: 회색 톤 (이전 0x1f1f1f)
export const LINE_W = 0.75; // 선 굵기(px): 모든 장면 공통 (이전 1)
const HAND_URL = "assets/hand-left.glb";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const loadHand = () => new GLTFLoader().loadAsync(HAND_URL);

// ── '배경색 면 + 윤곽선' 그리기 도구. lineWidth: 선 굵기(px)
// 윤곽선은 뒷면을 화면에서 선 굵기만큼 바깥으로 밀어 그려서 가장자리에만 남깁니다 (관절로 변형되는 모델에도 적용).
// skinBack: 손의 윤곽선 껍질을 뒤로 물리는 거리(cm). 크면 손바닥의 얕은 주름선이 잘 가려지지만, 물건에 얹힌 손가락의 윤곽선까지 물건 뒤로 숨음
// solidFront: 물건(공 등)의 윤곽선 껍질을 보는 쪽으로 당기는 거리(cm). 윤곽선은 물건의 가장자리 바로 바깥에, 가장자리 깊이로 그려지기 때문에
//   손가락이 그 가장자리 바로 뒤쪽 면에 붙어 있으면(공을 감싸 쥘 때) 손가락 면이 윤곽선을 덮어 물건의 테두리가 끊겨 보임 → 조금 앞으로 당겨 그 위에 그려지게 함
//   (당긴 만큼 물건 자신의 면 위로도 선이 번져 굵어지므로, 물건의 면이 그려진 자리에는 그 윤곽선을 그리지 않게 막음 — 스텐실. 물건이 하나뿐인 장면에서만 쓸 것)
// fillBack: 물건의 면을 보는 방향으로 그만큼 뒤로 물려 칠함 (장면의 단위). 손이 물건에 닿아 있는 자리에서는 손의 윤곽선(겉면보다 skinBack 만큼 뒤)이 물건의 면 속으로 들어가
//   엄지 윗선이나 손바닥 뿌리의 선이 끊겨 보임 → 손이 쥐는 물건만 면을 skinBack 보다 조금 더 뒤로 물려, 닿은 자리에서도 손의 선이 물건 위에 그려지게 함
// armOutside: 팔의 윤곽선은 손·팔 자신의 면이 그려진 자리에는 그리지 않음 (바깥 테두리만 남김). 손목이 꺾이면 팔뚝의 선이 손등·손바닥 안쪽까지 겹쳐 들어와
//   손과 팔이 따로 붙은 것처럼 이음새가 끊겨 보임 — 손의 선(엄지·손가락이 겹치는 선)은 그대로 두고 팔의 선만 막음 (스텐실의 둘째 비트. 화면을 stencil: true 로 만들어야 함)
// capCut: 세워 놓은 통·판처럼 위아래가 평평한 물건에서, 평평한 위·아래 면은 윤곽선 껍질에서 뺌. 그 둘레는 따로 선으로 그리는데(바닥 둘레·띠),
//   껍질까지 그리면 같은 자리에 선이 두 번 겹쳐 그 구간만 굵어짐
export function makeSketch(lineWidth = 1, skinBack = 0.3, solidFront = 0, lineColor = INK, fillBack = 0, armOutside = false, capCut = false) {
  const fill = fillBack
    ? new THREE.ShaderMaterial({
        uniforms: { back: { value: fillBack }, color: { value: new THREE.Color(PAPER) } },
        vertexShader: "uniform float back; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz += normalize(mv.xyz) * back; gl_Position = projectionMatrix * mv; }",
        fragmentShader: "uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0);\n#include <colorspace_fragment>\n}",
      })
    : new THREE.MeshBasicMaterial({ color: PAPER, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const px = new THREE.Vector2();
  const hull = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { px: { value: px }, back: { value: fillBack - solidFront }, color: { value: new THREE.Color(lineColor) }, capCut: { value: capCut ? 1 : 0 } }, // 면을 뒤로 물리면 윤곽선도 같은 만큼 (따로 두면 물린 면 너머로 뒷면이 비쳐 테두리가 굵어짐)
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform vec2 px;
      uniform float back;
      varying float vCap;
      void main() {
        vCap = abs(normal.y);
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        mv.xyz += normalize(mv.xyz) * back; // 보는 방향으로 back(cm)만큼 뒤로 (화면에서의 자리는 그대로)
        vec4 c = projectionMatrix * mv;
        vec3 n = normalize(normalMatrix * objectNormal);
        c.xy += n.xy * px * c.w;
        gl_Position = c;
      }`,
    fragmentShader: "uniform vec3 color; uniform float capCut; varying float vCap; void main(){ if (capCut > 0.5 && vCap > 0.985) discard; gl_FragColor = vec4(color, 1.0);\n#include <colorspace_fragment>\n}",
  });
  // 손(관절로 접히는 모델)용 재질: 손가락이 굽으면 손바닥의 접히는 자리에 살이 살짝 겹치는데, 위의 재질 그대로면 그 얕은 겹침마다 윤곽선이 짧은 선·점으로 비쳐 나옴.
  // 면은 뒤로 밀지 않고 윤곽선 껍질을 보는 방향으로 skinBack(cm)만큼 뒤로 물려, 그보다 얕은 겹침에서는 선이 가려지게 함.
  // (기울기에 비례해 미는 방식(polygonOffset)은 윤곽 근처에서 수 cm 까지 밀려, 공 위에 얹힌 손가락의 윤곽선까지 공 뒤로 숨어 선이 끊겨 보였음)
  const skinFill = new THREE.MeshBasicMaterial({ color: PAPER });
  const skinHull = hull.clone();
  skinHull.uniforms.px.value = px;
  skinHull.uniforms.back.value = skinBack;
  skinHull.uniforms.capCut.value = 0;
  if (solidFront) {
    fill.stencilWrite = true; fill.stencilRef = 1; fill.stencilFunc = THREE.AlwaysStencilFunc; fill.stencilZPass = THREE.ReplaceStencilOp;
    hull.stencilWrite = true; hull.stencilRef = 1; hull.stencilFunc = THREE.NotEqualStencilFunc;
  }
  // 메시 하나를 '배경색 면 + 윤곽선'으로 바꿉니다. (형상만 주면 새 메시를 만들어 parent 에 넣음)
  const solid = (target, parent) => {
    const mesh = target.isMesh ? target : new THREE.Mesh(target);
    mesh.material = mesh.isSkinnedMesh ? skinFill : fill;
    const outline = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, skinHull) : new THREE.Mesh(mesh.geometry, hull);
    if (mesh.isSkinnedMesh) outline.bind(mesh.skeleton, mesh.bindMatrix);
    if (solidFront && !mesh.isSkinnedMesh) outline.renderOrder = 1; // 면을 먼저 그려 스텐실을 채운 뒤 윤곽선
    outline.frustumCulled = false; // 모양이 매 프레임 바뀌는 메시(팔 등)가 화면 밖으로 잘못 판정되어 선이 사라지지 않게
    if (!mesh.parent && parent) parent.add(mesh);
    mesh.add(outline);
    return mesh;
  };
  if (armOutside) {
    skinFill.stencilWrite = true; skinFill.stencilRef = 2; skinFill.stencilWriteMask = 2; skinFill.stencilFunc = THREE.AlwaysStencilFunc; skinFill.stencilZPass = THREE.ReplaceStencilOp;
    const armHull = skinHull.clone();
    armHull.uniforms.px.value = px; armHull.uniforms.back.value = skinBack;
    armHull.stencilWrite = true; armHull.stencilWriteMask = 0; armHull.stencilRef = 2; armHull.stencilFuncMask = 2; armHull.stencilFunc = THREE.NotEqualStencilFunc;
    solid.limbHull = [skinHull, armHull]; // 손 부분 / 팔 부분 (makeArm 이 형상을 두 묶음으로 나눠 씀)
  }
  const resize = (w, h) => px.set((2 * lineWidth) / w, (2 * lineWidth) / h);
  return { solid, resize };
}

// 가운데를 둘러싼 점들(둘레를 따라 차례대로, [x, y])의 볼록한 테두리를 구해, 가운데에서 (c, s) 방향으로 그 테두리까지의 거리를 알려 주는 함수를 돌려줌.
// round(cm)를 주면 테두리의 긴 직선 구간(꺼진 곳을 메운 자리)을 그 반지름의 완만한 활 모양으로 살짝 부풀림 — 완전히 평평하면 그 면을 옆에서 볼 때 윤곽이 두 줄로 갈라짐
function convexReach(pts, round = 0) {
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - p[1] * q[0]; });
  const turnOf = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const hull = area > 0 ? pts.slice() : pts.slice().reverse();
  for (let i = 0, calm = 0; hull.length > 3 && calm < hull.length; ) { // 안으로 꺾인 점을 하나씩 빼 나감 (한 바퀴 도는 동안 뺄 점이 없으면 끝)
    const n = hull.length, at = i % n;
    if (turnOf(hull[(at + n - 1) % n], hull[at], hull[(at + 1) % n]) > 0) { i++; calm++; } else { hull.splice(at, 1); i = Math.max(0, at - 1); calm = 0; }
  }
  const reach = (c, s) => {
    for (let i = 0; i < hull.length; i++) {
      const p = hull[i], q = hull[(i + 1) % hull.length], ex = q[0] - p[0], ey = q[1] - p[1], den = c * ey - s * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (p[0] * ey - p[1] * ex) / den, w = (p[0] * s - p[1] * c) / den;
      if (t > 0 && w >= -1e-6 && w <= 1 + 1e-6) return round ? t + ((ex * ex + ey * ey) * clamp(w) * (1 - clamp(w))) / (2 * round) : t;
    }
    return 0;
  };
  if (!round) return reach;
  // 부풀린 자리의 양 끝이 안으로 꺾이지 않도록, 부풀린 점들로 볼록한 테두리를 한 번 더 구함
  return convexReach(pts.map((p) => { const r = Math.hypot(p[0], p[1]) || 1, t = Math.max(r, reach(p[0] / r, p[1] / r)); return [(p[0] / r) * t, (p[1] / r) * t]; }));
}

// ── 손 모델을 곱게 다듬기: 모델의 면이 성겨서(삼각형 2천여 개) 윤곽선이 꺾은선처럼 자글자글하고 손끝이 각져 보임.
// 삼각형마다 넷으로 쪼개고, 새로 생긴 점을 양 끝 점의 둥근 면 쪽으로 밀어내 매끄럽게 만듭니다 (levels 번 되풀이). 관절 가중치도 함께 나눔
function smoothSkin(src, levels = 2) {
  let pos = Array.from(src.attributes.position.array), nor = Array.from(src.attributes.normal.array);
  let si = Array.from(src.attributes.skinIndex.array), sw = Array.from(src.attributes.skinWeight.array);
  let idx = src.index ? Array.from(src.index.array) : pos.map((_, i) => i).slice(0, pos.length / 3);
  // 같은 자리에 겹쳐 있는 점들은 법선을 평균해 둠 (이음매가 벌어지지 않게)
  const seen = new Map();
  for (let i = 0; i < pos.length / 3; i++) {
    const k = `${pos[i * 3].toFixed(5)},${pos[i * 3 + 1].toFixed(5)},${pos[i * 3 + 2].toFixed(5)}`;
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push(i);
  }
  seen.forEach((list) => {
    const n = [0, 0, 0];
    list.forEach((i) => { n[0] += nor[i * 3]; n[1] += nor[i * 3 + 1]; n[2] += nor[i * 3 + 2]; });
    const l = Math.hypot(...n) || 1;
    list.forEach((i) => { nor[i * 3] = n[0] / l; nor[i * 3 + 1] = n[1] / l; nor[i * 3 + 2] = n[2] / l; });
  });
  for (let level = 0; level < levels; level++) {
    const mids = new Map(), out = [];
    const mid = (a, b) => {
      const key = a < b ? a * 1e7 + b : b * 1e7 + a;
      if (mids.has(key)) return mids.get(key);
      const i = pos.length / 3, P = [], N = [];
      for (let c = 0; c < 3; c++) { P.push((pos[a * 3 + c] + pos[b * 3 + c]) / 2); N.push(nor[a * 3 + c] + nor[b * 3 + c]); }
      // 가운데 점을 양 끝 점의 접하는 면에 내린 자리의 평균 쪽으로 밀어냄
      const push = [0, 0, 0];
      for (const v of [a, b]) {
        const d = (P[0] - pos[v * 3]) * nor[v * 3] + (P[1] - pos[v * 3 + 1]) * nor[v * 3 + 1] + (P[2] - pos[v * 3 + 2]) * nor[v * 3 + 2];
        for (let c = 0; c < 3; c++) push[c] -= 0.5 * d * nor[v * 3 + c];
      }
      const l = Math.hypot(...N) || 1;
      for (let c = 0; c < 3; c++) { pos.push(P[c] + 0.75 * push[c]); nor.push(N[c] / l); }
      const w = new Map();
      for (const v of [a, b]) for (let c = 0; c < 4; c++) w.set(si[v * 4 + c], (w.get(si[v * 4 + c]) || 0) + 0.5 * sw[v * 4 + c]);
      const top = [...w.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((t, e) => t + e[1], 0) || 1;
      for (let c = 0; c < 4; c++) { si.push(top[c] ? top[c][0] : 0); sw.push(top[c] ? top[c][1] / sum : 0); }
      mids.set(key, i);
      return i;
    };
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    idx = out;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  return g;
}

// ── 손 모델의 좌표 (단위 m): 손가락은 -Y, 손바닥은 +X, 엄지는 -Z 쪽. 손바닥 면은 x≈0, 손등은 x≈-0.05
// 아래 행렬로 '손 좌표'(cm · +Y 손가락 방향 · +Z 손바닥이 향하는 쪽 · -X 엄지 쪽)로 옮겨 씁니다.
export const ADAPT = new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, -1, 0), V(1, 0, 0)).scale(V(100, 100, 100));
const PALM_N = V(1, 0, 0);
const WRIST_M = V(-0.0365, 0.064, 0.009); // 손목이 꺾이는 자리
// 굽히는 관절의 사슬: 이름 / 뼈에서 살갗까지의 두께 / 관절별 최대 굽힘
const CHAINS = [
  ...["index", "middle", "ring", "pinky"].map((n) => ({
    joints: [`${n}-finger-phalanx-proximal`, `${n}-finger-phalanx-intermediate`, `${n}-finger-phalanx-distal`, `${n}-finger-tip`],
    rad: n === "pinky" ? [0.0105, 0.009, 0.008] : [0.012, 0.0105, 0.0095],
    max: [1.35, 1.6, 1.1],
  })),
  { joints: ["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"], rad: [0.0135, 0.0115, 0.01], thumb: true },
];

// 손 하나를 만들어 돌려줍니다. { group, pose(c, grip), angles(a), anchor[grip], wrist }
//   grips: 쥐는 방식별로 쥘 물건의 모양 { 이름: { a, b, r, wrap } } — 모델 좌표(m). a→b 를 축으로 하는 굵기 r 의 둥근 막대이고, a=b 이면 공.
//          wrap: [각도 3개] 를 주면 엄지가 물건 앞을 가로질러 감쌈 (마디별로 향하는 각도, rad). 없으면 엄지는 물건에 닿을 때까지만 기울어짐
//          thumbTwist: 엄지를 제 축으로 돌리는 각도(rad, wrap 과 함께),  thumbLength: 엄지 바깥 두 마디의 길이 비율(기본 1)
//          extend: 손가락을 굽힐 때 물건을 양 끝으로 더 길게 보는 길이(m),  wrapDrop: [3개] 엄지 마디를 물건의 아래(+)·위(-)쪽으로 기울이는 정도(wrap 과 함께)
//          preshapeWrap: preshape 자세에서 엄지가 감기는 각도의 배율 (기본 1. 작게 주면 다가갈 때 엄지가 덜 굽고 더 펴져 있음)
//          preshape: 숫자(m)를 주면 pose 의 0 이 '편 손' 대신 그만큼 더 굵은 물건을 쥔 모양이 됨
//          open: [관절 각도 21개] 를 주면 pose 의 0 이 '편 손' 대신 그 자세가 됨 (촬영에서 읽어 낸, 물건으로 다가갈 때의 벌린 손). 순서는 handrig.js
//   group: 손 좌표계(cm)의 그룹   pose(c, grip): 0 편 손 → 1 그 방식으로 쥔 손   anchor[grip]: { a, b } 손 좌표(cm)
//   angles(a): 관절 각도 21개를 직접 넣음 — 촬영한 영상에서 읽어 낸 움직임을 재생할 때 (순서는 handrig.js)
const WRIST_CUT = -2.2; // 손 모델을 잘라 여는 자리 (손목에서 손 쪽으로 2.2cm — 손바닥 뿌리가 손목으로 꺾여 들어가기 전)
export function makeHand(gltf, solid, grips, shape = {}) {
  const group = new THREE.Group(), inner = new THREE.Group();
  inner.matrixAutoUpdate = false;
  inner.matrix.copy(ADAPT);
  group.add(inner);
  inner.add(gltf.scene);

  const bones = {}, skins = [];
  gltf.scene.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) skins.push(o);
  });
  skins.forEach((o) => { o.geometry = smoothSkin(o.geometry); o.frustumCulled = false; solid(o); });
  // shape.thenar: 엄지두덩 뿌리 둘레에서 '엄지 뿌리뼈를 따라 도는 정도'를 이웃 점끼리 고르게 폄 { at, radius, passes } (at: 뿌리뼈에서 그 길이 방향으로 잰 가운데 자리, radius: 고르는 범위 — m).
  //   손 모델은 엄지두덩의 살이 뿌리뼈에 묶인 정도가 손목·손바닥과 만나는 자리에서 갑자기 바뀜. 엄지를 손바닥 쪽으로 돌리면 그 경계에서 살이 접혀,
  //   엄지두덩 끝이 손목 위로 겹쳐 올라간 턱·갈고리 선이 생김 → 경계를 넓게 풀어, 엄지두덩이 손목에서 엄지 쪽으로 가며 부드럽게 휘어 넘어가게 함
  if (shape.thenar) {
    const geo = skins[0].geometry, Pg = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, tri = geo.index.array, sk = skins[0].skeleton;
    const M = sk.bones.findIndex((b) => b.name === "thumb-metacarpal"), W = sk.bones.findIndex((b) => b.name === "wrist");
    const p0 = bones["thumb-metacarpal"].position, centre = bones["thumb-phalanx-proximal"].position.clone().sub(p0).normalize().multiplyScalar(shape.thenar.at ?? -0.012).add(p0);
    const R = shape.thenar.radius || 0.035, at = V(0, 0, 0), key = new Map(), rep = new Int32Array(Pg.count), mask = new Float32Array(Pg.count);
    let cur = new Float32Array(Pg.count);
    const slot = (i, bone) => { for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bone && sw.getComponent(i, k) > 0) return k; return -1; };
    for (let i = 0; i < Pg.count; i++) {
      at.fromBufferAttribute(Pg, i);
      const k = `${at.x.toFixed(5)},${at.y.toFixed(5)},${at.z.toFixed(5)}`;
      if (!key.has(k)) key.set(k, i);
      rep[i] = key.get(k);
      mask[i] = 1 - ease(span(at.distanceTo(centre), R * 0.55, R));
      const m = slot(i, M);
      cur[i] = m < 0 ? 0 : sw.getComponent(i, m);
    }
    const near = new Map();
    const link = (a, b) => { if (mask[a] > 0) (near.get(a) || near.set(a, new Set()).get(a)).add(b); };
    for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[tri[t + e]], b = rep[tri[t + (e + 1) % 3]]; if (a !== b) { link(a, b); link(b, a); } }
    for (let pass = 0; pass < (shape.thenar.passes || 40); pass++) {
      const nxt = Float32Array.from(cur);
      near.forEach((set, a) => { let sum = 0; set.forEach((b) => { sum += cur[b]; }); nxt[a] = lerp(cur[a], sum / set.size, 0.5 * mask[a]); });
      cur = nxt;
    }
    for (let i = 0; i < Pg.count; i++) {
      if (!mask[i]) continue;
      const want = cur[rep[i]];
      let m = slot(i, M);
      const had = m < 0 ? 0 : sw.getComponent(i, m);
      if (Math.abs(want - had) < 1e-3) continue;
      if (m < 0) { m = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) < sw.getComponent(i, m)) m = k; if (sw.getComponent(i, m) > 0.03) continue; si.setComponent(i, m, M); sw.setComponent(i, m, 0); } // 가장 덜 쓰는 칸을 엄지 뿌리뼈로
      let rest = 0;
      for (let k = 0; k < 4; k++) if (k !== m) rest += sw.getComponent(i, k);
      if (rest > 1e-4) { for (let k = 0; k < 4; k++) if (k !== m) sw.setComponent(i, k, (sw.getComponent(i, k) * (1 - want)) / rest); }
      else { const w = (m + 1) % 4; si.setComponent(i, w, W); sw.setComponent(i, w, 1 - want); } // 엄지 뿌리뼈에만 묶여 있던 점: 나머지를 손목뼈에
      sw.setComponent(i, m, want);
    }
  }
  const rest = {};
  Object.values(bones).forEach((b) => { rest[b.name] = { p: b.position.toArray(), q: b.quaternion.toArray() }; });
  const rig = makeRig(rest);
  function angles(a) {
    rig.solve(a).forEach((joints, c) => joints.forEach((j, i) => {
      const bone = bones[rig.chains[c].names[i]];
      bone.position.fromArray(j.p);
      bone.quaternion.fromArray(j.q);
    }));
  }

  const chains = CHAINS.map((c) => {
    const js = c.joints.map((n) => bones[n]);
    const p0 = js.map((b) => b.position.clone()), q0 = js.map((b) => b.quaternion.clone());
    // 마디마다, 그 마디의 길이 방향을 관절 자신의 좌표로 본 것 (마디를 길이 방향으로만 줄일 때 씀)
    const along = js.map((b, i) => (i < 3 ? p0[i + 1].clone().sub(p0[i]).normalize().applyQuaternion(q0[i].clone().invert()) : V(0, 1, 0)));
    return { ...c, js, p0, q0, along, sets: {}, len: {}, open: {}, pivot: {} };
  });

  // 쥔 자세 계산: 뿌리부터 마디 하나씩, 물건 표면에 닿을 때까지만 굽힙니다.
  // 손가락은 실제 관절처럼 한 축으로만 접히고(옆으로 휘지 않음), 엄지만 물건 쪽으로 방향을 틉니다.
  const ab = V(0, 0, 0), ap = V(0, 0, 0), pt = V(0, 0, 0);
  const nearest = (p, g, out) => { // 물건의 축 위에서 p 에 가장 가까운 점
    ab.subVectors(g.b, g.a);
    const l2 = ab.lengthSq();
    return out.copy(g.a).addScaledVector(ab, l2 ? clamp(ap.subVectors(p, g.a).dot(ab) / l2) : 0);
  };
  const segDist = (from, d, L, g) => { // 마디(선분)와 물건 축 사이의 가장 가까운 거리
    let best = Infinity;
    for (let k = 0; k <= 6; k++) {
      pt.copy(from).addScaledVector(d, (L * k) / 6);
      best = Math.min(best, pt.distanceTo(nearest(pt, g, ap.clone())));
    }
    return best;
  };
  const anchor = {};
  Object.entries(grips).forEach(([key, raw]) => {
    const g = { a: V(...raw.a), b: V(...(raw.b || raw.a)), r: raw.r };
    anchor[key] = { a: g.a.clone().applyMatrix4(ADAPT), b: g.b.clone().applyMatrix4(ADAPT) };
    // 손가락을 굽힐 때만 물건을 양 끝으로 조금 길게 봄: 손을 기울여 쥐면 검지나 새끼손가락이 물건의 끝을 벗어나는데, 그때도 펴진 채 남지 않고 같은 굵기로 감기게 함
    if (raw.extend && g.a.distanceTo(g.b) > 0) { const along = g.b.clone().sub(g.a).normalize(); g.a.addScaledVector(along, -raw.extend); g.b.addScaledVector(along, raw.extend); }
    // preshape: 같은 자리에 놓인 더 굵은 물건(반지름 +preshape, 손바닥에 닿은 채)을 쥔 자세를 pose 의 0 으로 삼음.
    // 엄지와 손가락이 쥘 때와 같은 높이·같은 방향에서 벌어져만 있는 손 — 물건으로 다가갈 때의 모양 (닿은 뒤에 손가락이 따로 움직여 감기지 않게)
    const wide = raw.preshape ? { a: g.a.clone().addScaledVector(PALM_N, raw.preshape), b: g.b.clone().addScaledVector(PALM_N, raw.preshape), r: g.r + raw.preshape } : null;
    chains.forEach((ch, c) => {
      if (ch.thumb) ch.len[key] = raw.thumbLength || 1;
      if (raw.open) { // 다가갈 때의 손 모양: 관절 각도 → 마디별 굽힘 (handrig.js 의 solve 와 같은 계산)
        const o = raw.open, h = V(...rig.chains[c].hinge), at = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
        const rv = V(o[16], o[17], o[18]), ra = rv.length();
        ch.open[key] = ch.thumb ? [at(ra ? rv.normalize() : h, ra), at(h, o[19]), at(h, o[20])] : [at(PALM_N, o[c * 4]).multiply(at(h, o[c * 4 + 1])), at(h, o[c * 4 + 2]), at(h, o[c * 4 + 3])];
      }
      // dirs: 엄지 마디 방향을 직접 줌(thumbDir 와 같은 뜻), noPush: 물건을 파고들어도 밀어내지 않음 (다가갈 때의 엄지 — 아직 물건에 닿지 않으므로)
      const solve = (g, wrapK = 1, dirs = raw.thumbDir, noPush = false) => { // 물건 g 를 쥔 자세 (마디별 굽힘). wrapK: 엄지가 감기는 각도의 배율
      const R = new THREE.Quaternion(), cur = ch.p0[0].clone(), local = [];
      if (ch.thumb && raw.thumbPose) {
        // 엄지 자세를 관절 각도로 직접 줌 (촬영에서 읽어 낸 자세를 그대로 쓸 때): [뿌리 관절의 회전 x, y, z, 가운데 마디 굽힘, 끝 마디 굽힘] — handrig.js 와 같은 뜻
        const [rx, ry, rz, b1, b2] = raw.thumbPose, turn = V(rx, ry, rz), angle = turn.length(), bend = V(...rig.chains[4].hinge);
        local.push(new THREE.Quaternion().setFromAxisAngle(angle ? turn.normalize() : V(1, 0, 0), angle));
        [b1, b2].forEach((b) => local.push(new THREE.Quaternion().setFromAxisAngle(bend, b)));
        return local;
      }
      const hinge = ch.p0[1].clone().sub(ch.p0[0]).normalize().cross(PALM_N).normalize();
      for (let i = 0; i < 3; i++) {
        const rest = ch.p0[i + 1].clone().sub(ch.p0[i]), L = rest.length() * (ch.thumb && i > 0 ? raw.thumbLength || 1 : 1);
        const from = rest.normalize().applyQuaternion(R), touch = g.r + ch.rad[i];
        const toward = nearest(cur, g, V(0, 0, 0)).sub(cur).normalize();
        let best = from.clone(), bestDist = Infinity;
        if (ch.thumb && (raw.wrap || dirs)) {
          // 엄지가 물건의 앞쪽을 가로질러 감쌈: 마디마다 손바닥이 향하는 쪽(+X)에서 손가락 쪽(-Y)으로 조금씩 더 도는 방향을 향하되,
          // 물건을 파고들지 않는 데까지만 돌림 (손가락들과 반대쪽에서 마주 감싸는, 컵을 쥘 때의 엄지)
          // 감기는 방향은 물건의 축과 직각인 면 안에서만 (손이 기울어 쥐어도 엄지가 물건의 위아래로 휘지 않고 둘레를 따라 돎)
          const axis = g.b.clone().sub(g.a), round = axis.lengthSq() ? axis.normalize().cross(PALM_N).normalize() : V(0, -1, 0);
          if (round.y > 0) round.negate();
          const turn = raw.wrap ? raw.wrap[i] * wrapK : 0, target = PALM_N.clone().multiplyScalar(Math.cos(turn)).addScaledVector(round, Math.sin(turn));
          // 엄지를 검지에서 벌림: 마디마다 물건의 아래쪽(+)이나 위쪽(-)으로 기울임. 뿌리 마디를 아래로 내리면 엄지가 손의 맨 위가 아니라 물건 앞 아래쪽을 지나고, 엄지와 검지 사이가 벌어져 그 사이에 물건이 놓임
          if (raw.wrapDrop && axis.lengthSq()) target.addScaledVector(axis, raw.wrapDrop[i]).normalize();
          // thumbDir: 엄지 마디가 향할 방향을 손 모델 좌표로 직접 줌 ([x, y, z] 세 개. +X 손바닥이 향하는 쪽, -Y 손가락 쪽, -Z 엄지 쪽). wrap 계산 대신 씀
          if (dirs) target.set(...dirs[i]).normalize();
          const out = cur.clone().sub(nearest(cur, g, V(0, 0, 0))).normalize(); // 물건의 축에서 바깥으로
          best = target.clone();
          for (let k = 0; k <= 30; k++) { // 그 방향이 물건을 파고들면, 겉면을 스칠 때까지 바깥으로 눕힘 (엄지가 겉면을 따라 감김)
            const d = target.clone().addScaledVector(out, k * 0.1).normalize();
            best = d;
            if (noPush || segDist(cur, d, L, g) >= touch) break;
          }
          const Q = new THREE.Quaternion().setFromUnitVectors(from, best);
          const twist = Array.isArray(raw.thumbTwist) ? raw.thumbTwist[i] : i === 0 ? raw.thumbTwist : 0; // 엄지를 제 축으로 돌림: 숫자면 뿌리 관절에서 한 번에, [a, b, c] 면 마디마다 나눠서 (그 마디부터 끝까지 함께 돎)
          if (twist) Q.premultiply(new THREE.Quaternion().setFromAxisAngle(best, twist));
          local.push(R.clone().invert().multiply(Q).multiply(R));
          R.premultiply(Q);
          cur.addScaledVector(best, L);
          continue;
        }
        const steps = ch.thumb ? 86 : Math.round(ch.max[i] / 0.02);
        for (let s = 0; s <= steps; s++) {
          const d = ch.thumb ? from.clone().lerp(toward, s * 0.01).normalize() : from.clone().applyAxisAngle(hinge, s * 0.02);
          const dist = segDist(cur, d, L, g);
          if (dist < bestDist) { bestDist = dist; best = d; }
          if (dist <= touch) { best = d; break; }
        }
        const Q = new THREE.Quaternion().setFromUnitVectors(from, best);
        local.push(R.clone().invert().multiply(Q).multiply(R)); // 부모 마디 기준의 굽힘
        R.premultiply(Q);
        cur.addScaledVector(best, L);
      }
      return local;
      };
      if (ch.thumb && raw.thumbJoints) {
        // thumbJoints: 엄지를 관절 각도로 풂 (handrig.js 의 solveThumb — 뿌리 관절은 사람 손이 움직이는 범위 안에서만 돌고, 바깥 두 마디는 한 축으로만 굽음). { level, gap, pivotBack … } 를 줄 수 있음
        //   open: [벌리는 각도(rad), 가운데 마디 굽힘, 끝 마디 굽힘] — 다가갈 때(pose 0)의 엄지. 쥔 엄지를 물건의 축과 나란한 축으로 물건에서 멀어지는 쪽으로 그만큼 돌려 벌리고 굽힘을 풂.
        //     (뿌리 관절을 덜 돌리는 식으로 벌리면 엄지가 검지 옆으로 곧추서서 들어왔다가, 쥘 때 한꺼번에 내려와 까딱하는 것처럼 보임 — 벌린 손아귀가 그대로 물건에 끼워지듯 들어와야 함)
        const hinge = V(...rig.chains[4].hinge), turnOf = (rv) => { const v = V(...rv), a = v.length(); return new THREE.Quaternion().setFromAxisAngle(a ? v.normalize() : hinge, a); };
        const bendOf = (a) => new THREE.Quaternion().setFromAxisAngle(hinge, a);
        const x = solveThumb(rig, { a: g.a.toArray(), b: g.b.toArray(), r: g.r }, { rad: ch.rad, ...raw.thumbJoints }), o = raw.thumbJoints.open || [0.45, 0.12, 0.08];
        const pivot = V(...x.pivot), Q0 = turnOf([x[0], x[1], x[2]]), axis = g.b.clone().sub(g.a).normalize();
        const tipAway = (R0, b1, b2) => { // 그 자세에서 엄지 끝이 물건의 축에서 떨어진 거리
          const R = R0.clone(), at = ch.p0[0].clone().sub(pivot).applyQuaternion(R).add(pivot);
          [b1, b2, 0].forEach((b, i) => { at.add(ch.p0[i + 1].clone().sub(ch.p0[i]).applyQuaternion(R)); R.multiply(bendOf(b)); });
          return at.sub(g.a).addScaledVector(axis, -at.dot(axis)).length();
        };
        const swung = [1, -1].map((sign) => new THREE.Quaternion().setFromAxisAngle(axis, sign * o[0]).multiply(Q0)).sort((p, q) => tipAway(q, o[1], o[2]) - tipAway(p, o[1], o[2]))[0];
        ch.len[key] = raw.thumbJoints.length || 1; // 엄지 바깥 두 마디의 길이 비율 (풀 때도 같은 길이로 풂)
        ch.pivot[key] = pivot; // 뿌리 관절이 도는 자리 (pose 에서 뿌리뼈를 이 자리를 축으로 돌림)
        ch.sets[key] = [Q0, bendOf(x[3]), bendOf(x[4])];
        ch.open[key] = [swung, bendOf(o[1]), bendOf(o[2])];
        return;
      }
      ch.sets[key] = solve(g);
      // openThumbDir: 다가갈 때(pose 0)의 엄지만 마디 방향을 직접 줌 — 쥔 자세를 벌려 놓은 엄지는 첫 마디가 손목 쪽으로 꺾여 엄지두덩이 갈고리처럼 튀어나옴
      if (wide) ch.open[key] = ch.thumb && raw.openThumbDir ? solve(wide, 1, raw.openThumbDir, true) : solve(wide, raw.preshapeWrap || 1);
    });
  });

  const R = new THREE.Quaternion(), q = new THREE.Quaternion(), I = new THREE.Quaternion();
  const origin = V(0, 0, 0), base = V(0, 0, 0), tmp = V(0, 0, 0);
  function pose(cAll, grip, cThumb = cAll) { // cThumb: 엄지만 따로 조이는 정도 (엄지는 다가가는 동안 미리 감기고, 손가락은 닿을 때 감기게 할 때)
    chains.forEach((ch) => {
      const local = ch.sets[grip], from = ch.open[grip], c = ch.thumb ? cThumb : cAll;
      R.identity(); origin.copy(ch.p0[0]); base.copy(ch.p0[0]);
      if (ch.pivot[grip]) origin.sub(ch.pivot[grip]).applyQuaternion(q.slerpQuaternions(from ? from[0] : I, local[0], c)).add(ch.pivot[grip]); // 엄지 뿌리뼈를 손목 앞의 축을 중심으로 돌림
      for (let i = 0; i < 4; i++) {
        // 이 관절의 현재 위치 = 부모 마디를 따라 옮겨진 자리
        tmp.copy(ch.p0[i]).sub(base);
        if (ch.thumb && i > 1) tmp.multiplyScalar(ch.len[grip] || 1); // 엄지의 바깥 두 마디 길이 (쥐는 방식에서 정함)
        tmp.applyQuaternion(R).add(origin);
        if (i < 3) R.multiply(q.slerpQuaternions(from ? from[i] : I, local[i], c));
        ch.js[i].position.copy(tmp);
        ch.js[i].quaternion.copy(R).multiply(ch.q0[i]);
        // 엄지를 짧게 할 때는 마디의 살도 길이 방향으로 같이 줄임 (간격만 당기면 이웃한 마디의 살이 겹쳐 엄지 윤곽이 울퉁불퉁해짐)
        if (ch.thumb && (i === 1 || i === 2)) { const k = (ch.len[grip] || 1) - 1, ax = ch.along[i]; ch.js[i].scale.set(1 + k * ax.x * ax.x, 1 + k * ax.y * ax.y, 1 + k * ax.z * ax.z); }
        origin.copy(tmp); base.copy(ch.p0[i]);
      }
    });
  }
  // 손목 부근의 단면을 길이 방향으로 여러 군데에서 잼(방향별 반지름, cm). 팔이 손 모델의 겉면을 그대로 따라 시작해서
  // 손이 좁아지는 흐름까지 이어받아야, 손과 팔이 만나는 자리에 꺾인 모서리가 생기지 않음
  const wristH = WRIST_M.clone().applyMatrix4(ADAPT), BINS = 48, LENS = [-3, -2.25, -1.5, -0.75, 0, 0.75];
  const table = LENS.map(() => new Array(BINS).fill(0));
  const P = skins[0].geometry.attributes.position, v = V(0, 0, 0);
  // 새끼손가락 쪽 옆선 고르기: 손 모델은 손바닥 뿌리(손목에서 3.9cm)에서 손목으로 좁아지는 길이 고르지 않아 선이 물결침.
  // 그 구간의 굵기를 방향마다 '뿌리 굵기 → 손목의 가장 잘록한 굵기'를 잇는 직선에 맞춰, 뿌리에서 손목까지 한 직선으로 좁아지게 함 (엄지 쪽은 엄지 뿌리 살이 있어 그대로 둠)
  {
    const measure = (lens, half) => { // 길이별·방향별 가장 바깥 반지름
      const t = lens.map(() => new Array(BINS).fill(0));
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
        const b = Math.round(((Math.atan2(v.x, v.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * BINS) % BINS, r = Math.hypot(v.x, v.z);
        lens.forEach((L, k) => { if (Math.abs(-v.y - L) < half) t[k][b] = Math.max(t[k][b], r); });
      }
      return t;
    };
    const HEEL = -3.9, steps = [-3.9, -3.4, -2.9, -2.4, -1.9, -1.4], env = measure(steps, 0.3), neck = measure([-0.75, 0, 0.75], 0.45);
    const at = (row, u) => { const i = Math.floor(u) % BINS, j = (i + 1) % BINS, f = u - Math.floor(u), a = row[i] || row[j], c = row[j] || row[i]; return lerp(a, c, f); };
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
      const L = -v.y, r = Math.hypot(v.x, v.z);
      if (L < HEEL || L > -1.4 || r < 0.5) continue;
      const side = ease(clamp((v.x / r) / 0.5)); // 새끼손가락 쪽 절반에서만 (엄지 쪽은 0)
      if (!side) continue;
      const u = ((Math.atan2(v.x, v.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * BINS;
      const s = (L - HEEL) / 0.5, k = Math.min(steps.length - 2, Math.floor(s)), now = lerp(at(env[k], u), at(env[k + 1], u), clamp(s - k));
      const narrow = Math.min(...neck.map((row) => at(row, u) || 99)), want = lerp(at(env[0], u), narrow, clamp((L - HEEL) / (WRIST_CUT + 3 - HEEL)));
      if (!now || narrow > 90) continue;
      const f = lerp(1, want / now, side * ease(span(L, HEEL, HEEL + 0.6)));
      P.setX(i, (wristH.z + v.z * f) / 100); // 모델의 x 가 손바닥–손등 방향, z 가 좌우 방향
      P.setZ(i, (wristH.x + v.x * f) / 100);
    }
    // 손등 쪽 단면을 볼록하게: 위에서 새끼손가락 쪽만 깎다 보니 깎인 곳과 그대로인 곳의 경계가 손등 위에 얕은 턱으로 남고,
    // 손이 돌 때 그 턱이 윤곽 근처를 지나며 손목~팔 안쪽에 선이 한 줄 더 그려짐 → 길이별 단면에서 안으로 꺼진 곳을 볼록한 테두리까지 밀어내 메움 (손바닥 쪽 골은 그대로 둠)
    const cuts = []; for (let L = HEEL - 0.6; L < 0.9; L += 0.3) cuts.push(L);
    const TAU = Math.PI * 2, rim = measure(cuts, 0.2);
    const fillUp = rim.map((row) => {
      const pts = []; row.forEach((r, b) => { if (r) pts.push([Math.cos((b / BINS) * TAU) * r, Math.sin((b / BINS) * TAU) * r]); });
      if (pts.length < BINS * 0.8) return row.map(() => 1);
      const reach = convexReach(pts, 4);
      return row.map((r, b) => (r ? Math.max(1, reach(Math.cos((b / BINS) * TAU), Math.sin((b / BINS) * TAU)) / r) : 1));
    });
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
      const L = -v.y, r = Math.hypot(v.x, v.z);
      if (L < cuts[0] || L > cuts[cuts.length - 1] || r < 0.5) continue;
      const dorsal = ease(clamp((-v.z / r) / 0.4)); // 손등 쪽 절반에서만
      if (!dorsal) continue;
      const u = ((Math.atan2(v.x, v.z) + TAU) % TAU) / TAU * BINS, s = (L - cuts[0]) / 0.3, k = Math.min(cuts.length - 2, Math.floor(s));
      const f = lerp(1, lerp(at(fillUp[k], u), at(fillUp[k + 1], u), clamp(s - k)), dorsal * ease(span(L, cuts[0], cuts[0] + 1)));
      P.setX(i, (wristH.z + v.z * f) / 100);
      P.setZ(i, (wristH.x + v.x * f) / 100);
    }
  }
  // 위에서 굵기를 방향별 칸(48칸) 단위로 고치다 보니 손목 부근 겉면에 0.1~0.5mm 의 잔 울퉁불퉁함이 남음. 평소에는 안 보이지만 손이 돌아 그 면을 옆에서 스치듯 보게 되면
  // 윤곽선이 두세 가닥으로 갈라져 짧은 선·턱으로 보임 → 고친 쪽(손등·새끼손가락 쪽)의 손목 부근 겉면을 이웃 점끼리 평균 내어 매끈하게 폄 (엄지·손바닥 쪽은 그대로)
  {
    const tri = skins[0].geometry.index.array, key = new Map(), rep = new Int32Array(P.count), weight = new Float32Array(P.count);
    for (let i = 0; i < P.count; i++) {
      const k = `${P.getX(i).toFixed(5)},${P.getY(i).toFixed(5)},${P.getZ(i).toFixed(5)}`; // 같은 자리에 겹친 점은 한 점으로 다룸
      if (!key.has(k)) key.set(k, i);
      rep[i] = key.get(k);
      v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
      const L = -v.y, r = Math.hypot(v.x, v.z) || 1;
      weight[i] = ease(span(L, WRIST_CUT - 3.2, WRIST_CUT - 2)) * (1 - ease(span(L, WRIST_CUT + 0.8, WRIST_CUT + 1.6))) * Math.max(ease(clamp((-v.z / r) / 0.4)), ease(clamp((v.x / r) / 0.5)));
    }
    const near = new Map();
    const link = (a, b) => { if (weight[a] > 0) (near.get(a) || near.set(a, new Set()).get(a)).add(b); };
    for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[tri[t + e]], b = rep[tri[t + (e + 1) % 3]]; if (a !== b) { link(a, b); link(b, a); } }
    let cur = Float32Array.from(P.array);
    for (let pass = 0; pass < 30; pass++) {
      const nxt = Float32Array.from(cur);
      near.forEach((set, a) => {
        let x = 0, y = 0, z = 0;
        set.forEach((b) => { x += cur[b * 3]; y += cur[b * 3 + 1]; z += cur[b * 3 + 2]; });
        const k = 0.5 * weight[a], n = set.size;
        nxt[a * 3] = lerp(cur[a * 3], x / n, k); nxt[a * 3 + 1] = lerp(cur[a * 3 + 1], y / n, k); nxt[a * 3 + 2] = lerp(cur[a * 3 + 2], z / n, k);
      });
      cur = nxt;
    }
    for (let i = 0; i < P.count; i++) P.setXYZ(i, cur[rep[i] * 3], cur[rep[i] * 3 + 1], cur[rep[i] * 3 + 2]);
  }
  // shape.heel: 손 모델의 살을 구역별로 도톰하게(+)/얇게(-) 다듬음 [{ amt(cm), ang(도: 손바닥 쪽 0, 새끼손가락 쪽 +90), wid(도), l0·peak·l1(손목에서의 거리 cm, 손가락 쪽이 음수) }]
  //   P4 제품 A: 다가갈 때 새끼손가락 뿌리 아래 손날이 안으로 꺼져 손 아랫선에 홈이 파임 → 손날 살을 채워 손목까지 한 대각선으로 이어지게 (사용자가 그려 준 선 기준)
  if (shape.heel && shape.heel.length) {
    const bump = (t, a, b, c) => (t <= a || t >= c) ? 0 : t < b ? ease((t - a) / (b - a)) : ease((c - t) / (c - b));
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
      const L = -v.y, r = Math.hypot(v.x, v.z);
      if (r < 0.3) continue;
      const ang = Math.atan2(v.x, v.z) * 180 / Math.PI;
      let add = 0;
      for (const H of shape.heel) { const d = ((ang - H.ang + 540) % 360) - 180; add += H.amt * bump(d, -H.wid, 0, H.wid) * bump(L, H.l1, H.peak, H.l0); }
      if (!add) continue;
      const f = (r + add) / r;
      P.setX(i, (wristH.z + v.z * f) / 100);
      P.setZ(i, (wristH.x + v.x * f) / 100);
    }
  }
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH); // x: 새끼손가락 쪽, y: 손가락 쪽, z: 손바닥 쪽
    const b = Math.round(((Math.atan2(v.x, v.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * BINS) % BINS, r = Math.hypot(v.x, v.z);
    LENS.forEach((L, k) => { if (Math.abs(-v.y - L) < 0.45) table[k][b] = Math.max(table[k][b], r); });
  }
  const wristProfile = (angle) => { // angle: 손바닥 쪽이 0, 새끼손가락 쪽이 +90도 → [[손목에서의 거리, 반지름], ...] (손 모델이 있는 데까지만)
    const u = ((angle + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * BINS, i = Math.floor(u) % BINS, j = (i + 1) % BINS, out = [];
    LENS.forEach((L, k) => { const a = table[k][i], c = table[k][j]; if (a && c) out.push([L, lerp(a, c, u - Math.floor(u))]); });
    return out;
  };
  // 손 모델의 손목 끝(막혀 있음)을 잘라 열고, 열린 테두리의 점들을 차례로 구함. 팔은 바로 이 점들에서 이어 자라나므로 손과 팔 사이에 이음매가 없음
  const geo = skins[0].geometry, Nn = geo.attributes.normal, idx = Array.from(geo.index.array);
  const local = (i) => { v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH); return [v.z, -v.y, v.x]; }; // 팔 좌표: [손바닥 쪽, 손목에서 팔 쪽으로의 거리, 새끼손가락 쪽]
  const far = new Uint8Array(P.count), weld = new Map(), wid = new Int32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    far[i] = local(i)[1] > WRIST_CUT ? 1 : 0;
    const k = `${P.getX(i).toFixed(5)},${P.getY(i).toFixed(5)},${P.getZ(i).toFixed(5)}`;
    if (!weld.has(k)) weld.set(k, i);
    wid[i] = weld.get(k);
  }
  // 자르는 면이 삼각형 모서리와 만나는 점들(원래 겉면 위의 정확한 자리)을 미리 구해 둠. 테두리 점을 이 자리로 옮기면 테두리가 겉면에서 벗어나지 않음
  const crossing = new Map(), pa = V(0, 0, 0), pb = V(0, 0, 0);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) for (const [a, b] of [[idx[t + e], idx[t + (e + 1) % 3]], [idx[t + (e + 1) % 3], idx[t + e]]]) {
    if (far[a] || !far[b]) continue;
    const la = local(a)[1], lb = local(b)[1];
    pa.fromBufferAttribute(P, a).lerp(pb.fromBufferAttribute(P, b), clamp((WRIST_CUT - la) / (lb - la)));
    const acc = crossing.get(wid[a]) || crossing.set(wid[a], [0, 0, 0, 0]).get(wid[a]);
    acc[0] += pa.x; acc[1] += pa.y; acc[2] += pa.z; acc[3]++;
  }
  let kept = [];
  for (let t = 0; t < idx.length; t += 3) if (!far[idx[t]] && !far[idx[t + 1]] && !far[idx[t + 2]]) kept.push(idx[t], idx[t + 1], idx[t + 2]);
  // 잘린 테두리가 한 줄의 고리가 되도록 다듬음: 한 점에서 테두리가 세 갈래 이상으로 만나는 곳(삼각형이 꼭짓점 하나로만 매달린 곳)이 있으면
  // 고리를 따라갈 때 그 조각이 빠져서, 팔과 이어지지 않은 작은 틈·삐져나온 선으로 남음 → 그런 조각을 떼어 냄
  const next = new Map();
  for (let pass = 0; pass < 12; pass++) {
    const edge = new Map();
    for (let t = 0; t < kept.length; t += 3) for (let e = 0; e < 3; e++) { const a = wid[kept[t + e]], b = wid[kept[t + (e + 1) % 3]], k = a < b ? `${a}_${b}` : `${b}_${a}`; edge.set(k, (edge.get(k) || 0) + 1); }
    next.clear();
    edge.forEach((count, k) => { if (count !== 1) return; const [a, b] = k.split("_").map(Number); (next.get(a) || next.set(a, []).get(a)).push(b); (next.get(b) || next.set(b, []).get(b)).push(a); });
    const pinch = new Set([...next].filter(([, list]) => list.length > 2).map(([id]) => id));
    if (!pinch.size) break;
    const lone = (a, b) => edge.get(a < b ? `${a}_${b}` : `${b}_${a}`) === 1;
    const out = [];
    for (let t = 0; t < kept.length; t += 3) {
      const w = [wid[kept[t]], wid[kept[t + 1]], wid[kept[t + 2]]], open = (lone(w[0], w[1]) ? 1 : 0) + (lone(w[1], w[2]) ? 1 : 0) + (lone(w[2], w[0]) ? 1 : 0);
      if (w.some((id) => pinch.has(id)) && open >= 1 && (open >= 2 || pass > 3)) continue; // 매달린 조각을 떼어 냄
      out.push(kept[t], kept[t + 1], kept[t + 2]);
    }
    kept = out;
  }
  geo.setIndex(kept);
  // 열린 테두리는 삼각형 모서리를 따라 잘려 들쭉날쭉함 → 테두리 점들을 자른 면(같은 거리)에 가지런히 맞춤. 들쭉날쭉한 채로 팔을 이으면 이음매를 따라 잔선·점이 생김
  // 이때 팔 쪽으로 옮긴 거리만큼 굵기도 손 모델이 좁아지는 기울기를 따라 줄임. 굵기를 그대로 두면 옮긴 점이 겉면 밖으로 살짝 튀어나와(가파른 엄지 뿌리에서는 3mm 까지) 이음 자리에 짧은 선·턱이 생김
  const modelY = -(wristH.y - WRIST_CUT) / 100, iA = LENS.indexOf(-3), iB = LENS.indexOf(-2.25);
  for (let i = 0; i < P.count; i++) {
    if (!next.has(wid[i])) continue;
    const hit = crossing.get(wid[i]);
    if (hit) { P.setXYZ(i, hit[0] / hit[3], hit[1] / hit[3], hit[2] / hit[3]); continue; } // 겉면 위의 정확한 자리가 있으면 그리로
    v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
    const r = Math.hypot(v.x, v.z), b = Math.round(((Math.atan2(v.x, v.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * BINS) % BINS;
    const slope = table[iA][b] && table[iB][b] ? clamp((table[iB][b] - table[iA][b]) / 0.75, -2, 0) : 0, f = r > 0.5 ? (r + slope * (WRIST_CUT + v.y)) / r : 1; // -v.y 가 지금 거리
    P.setXYZ(i, (wristH.z + v.z * f) / 100, modelY, (wristH.x + v.x * f) / 100);
  }
  const seen = new Set();
  let longest = [];
  for (const startId of next.keys()) { // 고리가 여러 개면 가장 긴 것(손목 둘레)을 씀
    if (seen.has(startId)) continue;
    const ring = [];
    let prev = -1, cur = startId;
    while (cur !== undefined && !seen.has(cur)) { seen.add(cur); ring.push(cur); const to = next.get(cur).find((x) => x !== prev && !seen.has(x)); prev = cur; cur = to; }
    if (ring.length > longest.length) longest = ring;
  }
  // 열린 테두리(팔이 자라나는 자리)의 단면을 볼록하게: 테두리 점에는 0.3mm 안팎의 들쭉날쭉함이 남아 있어, 그대로 팔을 이으면 이음 자리에 얕은 골이 생기고
  // 손이 돌 때 그 골이 윤곽 근처를 지나며 짧은 선이 겹쳐 그려짐 → 안으로 꺼진 점을 볼록한 테두리까지 밀어내고, 손 쪽으로 2.5cm 에 걸쳐 원래 모양으로 돌아가게 함
  {
    const pts = longest.map((id) => { const q = local(id); return [q[0], q[2]]; }), reach = convexReach(pts, 4);
    const gains = pts.map((p) => { const r = Math.hypot(p[0], p[1]), t = reach(p[0] / r, p[1] / r); return [Math.atan2(p[1], p[0]), t > r ? t / r : 1]; }).sort((a, b) => a[0] - b[0]);
    const gain = (ang) => { // 방향별 밀어내는 비율 (테두리 점 사이는 고르게 이음, 한 바퀴 이어짐)
      const n = gains.length, found = gains.findIndex((g) => g[0] >= ang), hi = Math.max(0, found), lo = (hi + n - 1) % n;
      const a0 = gains[lo][0] - (found === 0 ? Math.PI * 2 : 0), a1 = gains[hi][0] + (found < 0 ? Math.PI * 2 : 0);
      return lerp(gains[lo][1], gains[hi][1], clamp((ang - a0) / ((a1 - a0) || 1)));
    };
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(ADAPT).sub(wristH);
      const L = -v.y, r = Math.hypot(v.x, v.z);
      if (L < WRIST_CUT - 2.5 || L > WRIST_CUT + 1e-3 || r < 0.5) continue;
      const f = lerp(1, gain(Math.atan2(v.x, v.z)), ease(span(L, WRIST_CUT - 2.5, WRIST_CUT)));
      if (f === 1) continue;
      P.setX(i, (wristH.z + v.z * f) / 100);
      P.setZ(i, (wristH.x + v.x * f) / 100);
    }
  }
  P.needsUpdate = true;
  // 손 모델의 모양을 고쳤으므로 법선을 다시 계산함 (같은 자리에 겹친 점끼리는 평균). 팔은 이음 자리에서 이 법선이 말해 주는 기울기를 그대로 이어받음
  geo.computeVertexNormals();
  {
    const sum = new Map();
    for (let i = 0; i < P.count; i++) { const a = sum.get(wid[i]) || sum.set(wid[i], [0, 0, 0]).get(wid[i]); a[0] += Nn.getX(i); a[1] += Nn.getY(i); a[2] += Nn.getZ(i); }
    for (let i = 0; i < P.count; i++) { const a = sum.get(wid[i]), l = Math.hypot(a[0], a[1], a[2]) || 1; Nn.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
    Nn.needsUpdate = true;
  }
  const wristLoop = [];
  longest.forEach((cur) => { // (법선을 먼저 배열로 꺼내 둠: local() 이 같은 임시 벡터 v 를 덮어씀)
    v.fromBufferAttribute(Nn, cur).transformDirection(ADAPT);
    const normal = [v.z, -v.y, v.x];
    wristLoop.push({ p: local(cur), n: normal });
  });
  const seam = { geo, ids: longest, bone: Math.max(0, skins[0].skeleton.bones.findIndex((b) => b.name === "wrist")), mesh: skins[0], thumb: bones["thumb-metacarpal"], limbHull: solid.limbHull };
  // 손끝 따라가기: 기준 자세 a0 에서 손끝을 조금(1cm 안쪽) 옮기려면 관절을 얼마나 움직여야 하는지 미리 구해 두고,
  // 손가락별로 '손끝을 옮길 양'(손 좌표, cm)을 주면 그만큼 움직인 관절 각도를 돌려줍니다. 쥔 물건이 손 안에서 살짝 움직일 때 손끝이 물건에서 떨어지지 않게 하는 데 씀.
  // 손가락은 [벌림, 첫 마디, 둘째 마디], 엄지는 뿌리 관절의 회전 셋으로 따라감. 손가락 길이 방향처럼 따라가기 어려운 쪽은 무리하게 꺾지 않고 덜 따라감
  function follower(a0) {
    const tips = (a) => rig.solve(a).map((joints) => { const p = joints[3].p; return [p[2] * 100, -p[1] * 100, p[0] * 100]; });
    const t0 = tips(a0), EPS = 1e-3, SOFT = 1.2;
    const gain = t0.map((tip, c) => {
      const J = [0, 1, 2].map((k) => { // 관절 하나를 조금 움직였을 때 손끝이 가는 방향
        const a = a0.slice(); a[(c === 4 ? 16 : c * 4) + k] += EPS;
        const t = tips(a)[c];
        return [(t[0] - tip[0]) / EPS, (t[1] - tip[1]) / EPS, (t[2] - tip[2]) / EPS];
      });
      const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => J[0][i] * J[0][j] + J[1][i] * J[1][j] + J[2][i] * J[2][j] + (i === j ? SOFT * SOFT : 0)));
      const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const inv = [0, 1, 2].map((i) => [0, 1, 2].map((j) => { const r = [(j + 1) % 3, (j + 2) % 3], q = [(i + 1) % 3, (i + 2) % 3]; return (m[r[0]][q[0]] * m[r[1]][q[1]] - m[r[0]][q[1]] * m[r[1]][q[0]]) / det; }));
      return J.map((col) => [0, 1, 2].map((j) => col[0] * inv[0][j] + col[1] * inv[1][j] + col[2] * inv[2][j])); // 관절 k 의 변화 = gain[k] · (손끝을 옮길 양)
    });
    const out = a0.slice();
    return (moves) => { // moves[손가락] = [x, y, z]
      gain.forEach((g, c) => { const o = c === 4 ? 16 : c * 4, d = moves[c]; for (let k = 0; k < 3; k++) out[o + k] = a0[o + k] + g[k][0] * d[0] + g[k][1] * d[1] + g[k][2] * d[2]; });
      return out;
    };
  }
  // 손가락 하나를 공에 감아 쥔 자세: 자세 a 에서 그 손가락(0 검지 ~ 3 새끼)만 뿌리 마디부터 차례로, 마디가 공 표면에 닿을 때까지 더 굽힌 굽힘 각도 셋을 out 에 담아 돌려줍니다.
  // ball: 공의 중심(손 좌표, cm), r: 공의 반지름(cm), skin: 공 표면에서 띄울 틈(cm) — 파고들면 손가락 윤곽과 공의 선이 서로 가려 끊겨 보임.
  // 이미 닿아 있는 마디는 그대로 두고, 끝까지 굽혀도 닿지 않는 마디(공이 손가락 옆에 있을 때)는 공에 가장 가까워지는 데까지만 굽힘
  const wrapped = [0, 0, 0], trial = [];
  function wrap(a, finger, ball, r, skin = 0, out = wrapped) {
    const o = finger * 4, ch = CHAINS[finger], c = [ball[2] / 100, -ball[1] / 100, ball[0] / 100]; // 손 좌표 → 모델 좌표(m)
    for (let i = 0; i < a.length; i++) trial[i] = a[i];
    const gap = (k) => { // k 번째 마디(선분)와 공 표면 사이의 틈 (m)
      const j = rig.solve(trial)[finger], p = j[k].p, q = j[k + 1].p, d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const t = clamp(((c[0] - p[0]) * d[0] + (c[1] - p[1]) * d[1] + (c[2] - p[2]) * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]));
      return Math.hypot(p[0] + d[0] * t - c[0], p[1] + d[1] * t - c[1], p[2] + d[2] * t - c[2]) - (r + skin) / 100 - ch.rad[k];
    };
    for (let k = 0; k < 3; k++) {
      const i = o + 1 + k, from = trial[i];
      let best = from, least = gap(k);
      for (let x = from + 0.02; least > 0 && x <= ch.max[k]; x += 0.02) { trial[i] = x; const g = gap(k); if (g < least) { least = g; best = x; } }
      out[k] = trial[i] = best;
    }
    return out;
  }
  return { group, pose, angles, follower, wrap, anchor, wrist: wristH, wristProfile, wristLoop, seam };
}

// ── 맨팔: 손목에서 팔꿈치 쪽으로 굵어지는 납작한 대롱 (단위 cm). 손 안쪽(-2.25cm)에서 손 모델의 겉면을 따라 시작해 손목 살갗과 이어지고,
// 손이 향하는 방향에서 팔이 뻗는 방향으로 손목(3cm 안쪽)에서만 꺾이고, 그 뒤 팔뚝은 곧은 막대처럼 모양이 변하지 않습니다 (뼈가 있으니 휘지 않게).
const ARM_FLARE = 0.06; // 새끼손가락 쪽 팔 선이 1cm 갈 때마다 바깥으로 벌어지는 양(cm). 0.06 이면 약 3.4도
const HINGE_AT = WRIST_CUT, GENTLE = 3.5, NARROW0 = 3; // 꺾이는 축(손이 끝나는 자리 바로 앞), 안쪽이 완만하게 도는 길이, 손목 굵기까지 좁아지는 길이 (cm)
// opts.fill (0~1): 손목을 가늘게 조이지 않고, 손 모델이 끝나는 자리의 굵기를 그대로 이어 감 (1 이면 전혀 조이지 않음).
//   엄지 쪽에서 보면 엄지 뿌리의 도톰한 곳 아래가 움푹 패여 보이는 것을 메워, 엄지 아래 선이 팔 선으로 곧게 이어지게 함 (P4)
// opts.thick: 팔뚝 굵기의 배율 (기본 1)
// opts.grow / opts.flare: 팔꿈치 쪽으로 굵어지는 정도 / 새끼손가락 쪽 옆선이 벌어지는 정도 (기본 1. 0 이면 손목 굵기 그대로 곧게 뻗는 대롱 — 팔을 거의 정면에서 볼 때 원근만으로 넓어지게)
// opts.narrow: 손 모델이 끝나는 자리에서 손목 굵기까지 좁아지는 길이(cm, 기본 3). 길수록 완만하게 좁아짐
// opts.gentle / opts.outer: 손목이 꺾일 때 꺾이는 안쪽 / 바깥쪽 선이 팔 방향으로 도는 길이(cm). 길수록 모서리 없이 완만한 곡선 (기본 3.5 / 0.6)
export function makeArm(wristProfile, loop, seam, opts = {}) {
  const fill = opts.fill || 0, thick = opts.thick || 1, gentleLen = opts.gentle || GENTLE, outerLen = opts.outer || 0.6, NARROW = opts.narrow || NARROW0, widen = opts.grow ?? 1, flare = opts.flare ?? 1;
  // 팔의 단면(납작한 타원)에서 방향 a 쪽 반지름. 손목 쪽은 가늘고 팔꿈치 쪽으로 굵어짐
  const armRadius = (a, y) => {
    const s = clamp(y / 26) * widen, c = Math.cos(a), sn = Math.sin(a); // 굵기는 거리에 비례해 일정하게 늘어남 → 팔의 옆선이 곧은 직선
    const pinky = ARM_FLARE * flare * Math.max(0, y) * Math.max(0, sn); // 새끼손가락 쪽 옆선만 팔꿈치 쪽으로 가며 더 벌어짐 (그쪽 선의 각도만 돌아감)
    return 1 / Math.hypot(c / lerp(2.0, 3.1, s), sn / (lerp(2.8, 3.9, s) + pinky));
  };
  // 손 모델의 열린 테두리 점 하나하나에서 팔꿈치 쪽으로 줄기를 뻗음. 줄기의 굵기는 손 모델의 그 자리 굵기와 기울기에서 출발해 팔의 단면으로 매끄럽게 넘어감
  const M = loop.length, K = 80, R = K + 1, N = M * R;
  const base = new Float32Array(N * 3), baseN = new Float32Array(N * 3), len = new Float32Array(N);
  // 굵기: 손 모델이 끝나는 자리의 굵기(r0)와 좁아지던 기울기(m0)를 이어받아, 손목 굵기(rT)까지 둥글게 잦아듦 (다시 부풀지 않음 — 부풀면 손목뼈처럼 볼록해 보임).
  // 그 뒤로는 팔꿈치 쪽으로 아주 천천히 굵어짐. 줄기마다 값이 들쭉날쭉하면 면이 울어 잔선이 생기므로 이웃끼리 고르게 다듬음
  const pick = (prof, L) => { const e = prof.find((q) => Math.abs(q[0] - L) < 0.01); return e ? e[1] : null; };
  const even = (arr, times) => { let a = arr; for (let n = 0; n < times; n++) a = a.map((_, i) => (a[(i + M - 2) % M] + a[(i + M - 1) % M] * 2 + a[i] * 2 + a[(i + 1) % M] * 2 + a[(i + 2) % M]) / 8); return a; };
  const col = loop.map((L) => { const [lx, l0, lz] = L.p, a = Math.atan2(lz, lx), prof = wristProfile(a), ra = pick(prof, -3), rb = pick(prof, -2.25);
    const rw = Math.min(...[-0.75, 0, 0.75].map((y) => pick(prof, y) || 99));
    return { a, l0, r0: Math.hypot(lx, lz), m0: ra && rb ? clamp((rb - ra) / 0.75, -1.5, 0) : -0.2, rT: rw < 99 ? rw : armRadius(a, 0) }; });
  const m0s = even(col.map((c) => c.m0), 4), rTs = even(col.map((c) => c.rT), 4);
  // 손목의 단면을 모서리 없는 둥근 모양으로: 손 모델의 손목은 손등 쪽 모서리가 각져 있어서, 그 모양을 그대로 이어받으면 모서리가 팔을 따라 능선으로 남고
  // 손이 돌 때 그 능선이 윤곽 근처를 지나며 팔 안쪽에 선이 한 줄 더 그려짐 → 네 방향(손바닥·손등·엄지·새끼손가락 쪽)의 굵기만 재서 매끈한 타원꼴로 바꿈
  const near = (x) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
  const toward = (ang) => { let sum = 0, n = 0; col.forEach((c, j) => { if (near(c.a - ang) < 0.35) { sum += rTs[j]; n++; } }); return n ? sum / n : 2.4; };
  const palmR = toward(0), backR = toward(Math.PI), pinkyR = toward(Math.PI / 2), thumbR = toward(-Math.PI / 2);
  const neck = (a) => 1 / Math.hypot(Math.cos(a) / (Math.cos(a) > 0 ? palmR : backR), Math.sin(a) / (Math.sin(a) > 0 ? pinkyR : thumbR));
  // 줄기들의 방향이 둘레를 따라 앞뒤로 엇갈리는 곳이 있으면(테두리 점의 차례가 살짝 뒤바뀐 곳) 팔의 면이 접혀 팔을 따라 잔선이 생김.
  // 이웃끼리 조금만 고르게 하고 차례가 뒤바뀌지 않게만 바로잡음 (고르게 다시 벌려 놓을 만큼 크게 옮기면 단면이 일그러져 이음 자리에 턱이 생김)
  {
    const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
    const un = [col[0].a];
    for (let j = 1; j < M; j++) un.push(un[j - 1] + wrap(col[j].a - col[j - 1].a));
    const total = un[M - 1] + wrap(col[0].a - col[M - 1].a) - un[0], dir = Math.sign(total) || 1; // 한 바퀴 (±2π)
    const get = (arr, j) => arr[((j % M) + M) % M] + Math.floor(j / M) * total;
    let sm = un;
    for (let n = 0; n < 2; n++) sm = sm.map((_, j) => (get(sm, j - 1) + 2 * get(sm, j) + get(sm, j + 1)) / 4);
    for (let j = 1; j < M; j++) if (dir * (sm[j] - sm[j - 1]) < 0.004) sm[j] = sm[j - 1] + dir * 0.004;
    col.forEach((c, j) => { c.turn = sm[j] - un[j]; });
  }
  // 테두리 점마다의 굵기·기울기에는 0.3mm 안팎의 잔떨림이 있음(손 모델을 자른 자리라서). 그대로 줄기마다 따로 쓰면 그 떨림이 팔을 따라 잔주름으로 이어지고,
  // 손이 돌 때 주름이 윤곽 근처를 지나며 선이 겹쳐 그려짐 → 팔은 이웃끼리 고르게 다듬은 값으로 만들고, 실제 값과의 차이는 이음 자리에서 0.8cm 에 걸쳐 잦아들게 함
  const r0s = even(col.map((c) => c.r0), 2);
  const slope = even(loop.map((L, j) => { const r0 = col[j].r0, out = (L.n[0] * L.p[0] + L.n[2] * L.p[2]) / r0; return out > 0.25 ? clamp(-L.n[1] / out, -4, 0) : m0s[j]; }), 2);
  loop.forEach((L, j) => {
    const { a, l0, r0 } = col[j], cx = L.p[0] / r0, cz = L.p[2] / r0;
    for (let k = 0; k <= K; k++) {
      const i = j * R + k, u = k / K, y = l0 + 10 * u + 120 * u * u * u; // 첫 칸부터 1mm 넘게 띄움 (첫 칸이 너무 얇으면 그 면이 뒤집힌 것처럼 판정되어 이음 자리에 실선이 그려짐)
      // 줄기의 방향 b: 굵기도 이 방향으로 계산해야 함 (원래 방향 a 로 계산한 굵기를 b 자리에 놓으면, 차례가 뒤바뀐 줄기에서 단면이 들쭉날쭉해짐)
      const b = a + col[j].turn * ease(span(y - l0, 0, 1.2)), bx = k === 0 ? cx : Math.cos(b), bz = k === 0 ? cz : Math.sin(b), rT = lerp(neck(b), Math.max(neck(b), r0s[j] + clamp(slope[j] * NARROW, -1.5, 0) / 3), fill); // fill: 손 모델의 겉면이 좁아지던 기울기를 그대로 이어받아 조금만(0.5cm 안쪽) 더 좁아지고 멈춤 — 다시 부풀지도, 깊게 패이지도 않게
      // l0(손이 끝나는 자리)부터 3cm 에 걸쳐 손목 굵기 rT 로 좁아지고, 그 뒤로는 팔꿈치 쪽으로 일정하게 조금씩 굵어짐.
      // 처음 기울기는 손 모델의 겉면이 그 자리에서 실제로 기울어진 만큼(법선에서 구함), 끝 기울기는 0 — 처음과 끝이 모두 매끄럽게 이어지는 곡선 하나
      const yN = l0 + NARROW, sN = span(y, l0, yN), s2 = sN * sN, s3 = s2 * sN, mh = clamp(slope[j] * NARROW, 3 * (rT - r0s[j]), 0);
      const smooth = (2 * s3 - 3 * s2 + 1) * r0s[j] + (s3 - 2 * s2 + sN) * mh + (-2 * s3 + 3 * s2) * rT;
      // 손목을 지나 8cm 에 걸쳐 둥근 팔 단면으로 바꿈
      const r = (y < yN ? smooth : lerp(rT * (armRadius(b, y) / armRadius(b, yN)), armRadius(b, y) * thick, ease(span(y, yN, yN + 8)))) + (r0 - r0s[j]) * (1 - ease(span(y - l0, 0, 0.8)));
      base.set([bx * r, 0, bz * r], i * 3);
      // 법선: 첫 점은 손 모델의 것 그대로이고, 1.5cm 에 걸쳐 팔의 것으로 서서히 바뀜 (갑자기 바뀌면 이음매를 따라 윤곽선 조각이 점처럼 삐져나옴)
      const wn = ease(span(y - l0, 0, 1.5)), nx = lerp(L.n[0], bx, wn), ny = lerp(L.n[1], 0, wn), nz = lerp(L.n[2], bz, wn), nl = Math.hypot(nx, ny, nz) || 1;
      baseN.set([nx / nl, ny / nl, nz / nl], i * 3);
      len[i] = y;
    }
  });
  // 팔의 점들을 손 모델의 형상에 덧붙여 손과 팔을 정말로 한 겉면으로 만듦: 줄기의 첫 점은 손 모델의 테두리 점 자체를 함께 씀.
  // (팔을 따로 만든 덩어리로 두면, 자리가 정확히 겹쳐도 윤곽선용 겉껍질이 이음 자리에서 끊겨 그 끝이 짧은 선으로 보임)
  const geo = seam.geo, off = geo.attributes.position.count, extra = M * K;
  const grow = (name, size, Type) => { const old = geo.attributes[name].array, arr = new Type(old.length + extra * size); arr.set(old); geo.setAttribute(name, new THREE.BufferAttribute(arr, size)); return arr; };
  grow("position", 3, Float32Array); grow("normal", 3, Float32Array);
  const si = grow("skinIndex", 4, Uint16Array), sw = grow("skinWeight", 4, Float32Array);
  for (let i = 0; i < extra; i++) { si[(off + i) * 4] = seam.bone; sw[(off + i) * 4] = 1; } // 손목 관절에 붙임 (움직이지 않는 관절이라 자리는 아래 bend 가 직접 정함)
  const vid = (j, k) => (k === 0 ? seam.ids[j % M] : off + (j % M) * K + k - 1);
  // 면: 이웃한 줄기끼리 잇기. 바깥이 앞면이 되도록 방향을 맞춤
  const index = Array.from(geo.index.array);
  let turn = 0;
  for (let j = 0; j < M; j++) { const a = loop[j].p, b = loop[(j + 1) % M].p; turn += a[2] * b[0] - a[0] * b[2]; }
  for (let j = 0; j < M; j++) for (let k = 0; k < K; k++) {
    const a = vid(j, k), b = vid(j + 1, k), c = vid(j, k + 1), d = vid(j + 1, k + 1);
    if (turn > 0) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d);
  }
  geo.setIndex(index);
  if (seam.limbHull) { // 윤곽선을 손 부분과 팔 부분으로 나눠, 팔 부분은 손·팔의 면 위에 그리지 않음 (makeSketch 의 armOutside)
    const hand = index.length - M * K * 6, outline = seam.mesh.children.find((c) => c.isSkinnedMesh);
    geo.clearGroups(); geo.addGroup(0, hand, 0); geo.addGroup(hand, M * K * 6, 1);
    if (outline) { outline.material = seam.limbHull; outline.renderOrder = 1; } // 면을 먼저 그려 자리를 표시한 뒤 윤곽선
  }
  const p = geo.attributes.position, n = geo.attributes.normal;
  // 엄지를 따라가는 손목: 손 모델의 테두리(팔이 자라나는 자리)의 엄지 쪽 점들은 엄지 뿌리뼈에 조금씩 묶여 있어서, 엄지를 손바닥 쪽으로 돌리면 테두리가 몇 mm 따라 움직임.
  // 팔을 편 손 기준의 자리에서 시작하게 두면 그만큼 어긋나 엄지 쪽 손목 이음매에 턱·갈고리 선이 생기므로, 테두리 점이 지금 움직인 만큼을 팔의 줄기에도 더하고 팔꿈치 쪽으로 FOLLOW(cm)에 걸쳐 잦아들게 함
  // → 엄지두덩이 손바닥 쪽으로 넘어올 때 그 아래 손목 살도 함께 따라와, 엄지두덩에서 팔로 넘어가는 선이 한 줄로 이어짐
  const FOLLOW = opts.follow ?? 5, thumb = seam.thumb, drift = loop.map(() => new THREE.Vector3()), now = new THREE.Matrix4();
  const thumbId = seam.mesh.skeleton.bones.indexOf(thumb), restInv = thumb ? new THREE.Matrix4().compose(thumb.position, thumb.quaternion, thumb.scale).invert() : null;
  const rimAt = seam.ids.map((id) => new THREE.Vector3().fromBufferAttribute(geo.attributes.position, id));
  const rimW = seam.ids.map((id) => { let w = 0; for (let k = 0; k < 4; k++) if (geo.attributes.skinIndex.getComponent(id, k) === thumbId) w += geo.attributes.skinWeight.getComponent(id, k); return w; });
  const rot = new THREE.Quaternion(), v = new THREE.Vector3(), d = new THREE.Vector3(), hinge = new THREE.Vector3(), inner = new THREE.Vector3();
  // wrist: 손목 위치, qHand: 손 쪽 방향(+Y 가 손목에서 팔 쪽), back: 손이 가리키는 팔 방향, toElbow: 실제로 팔이 뻗을 방향
  // 손목이 꺾이면 팔 전체를 꺾이는 축(손이 끝나는 자리의 가운데)을 중심으로 팔 방향으로 돌립니다
  const one = new THREE.Quaternion(), q = new THREE.Quaternion(), o = new THREE.Vector3();
  function bend(wrist, qHand, back, toElbow, toModel, slim = 1) { // toModel: 무대 좌표 → 손 모델 좌표. slim: 팔뚝 굵기의 배율(손목에서 6cm 에 걸쳐 서서히 적용, 손과 만나는 자리는 그대로)
    rot.setFromUnitVectors(back, toElbow);
    inner.copy(toElbow).addScaledVector(back, -toElbow.dot(back));
    const bent = inner.length() > 1e-4;
    if (bent) inner.normalize();
    hinge.copy(wrist).addScaledVector(back, HINGE_AT);
    if (thumb) { now.compose(thumb.position, thumb.quaternion, thumb.scale).multiply(restInv); drift.forEach((dv, j) => dv.copy(rimAt[j]).applyMatrix4(now).sub(rimAt[j]).multiplyScalar(rimW[j])); }
    for (let i = 0; i < len.length; i++) {
      if (i % R === 0) continue; // 첫 점은 손 모델의 테두리 점 그대로
      o.fromArray(base, i * 3).applyQuaternion(qHand); // 팔의 중심선에서 겉면까지의 벌어짐
      if (slim !== 1) o.multiplyScalar(lerp(1, slim, ease(span(len[i] - HINGE_AT, 0, 6))));
      d.fromArray(baseN, i * 3).applyQuaternion(qHand);
      const t = len[i] - HINGE_AT;
      v.copy(o).addScaledVector(back, t); // 꺾이지 않았을 때의 자리 (꺾이는 축 기준)
      if (bent) {
        // 팔 방향으로 도는 정도: 꺾이는 바깥쪽은 0.6cm 안에 다 돌아 손이 끝나는 자리에서 바로 직선이 되고, 안쪽은 3.5cm 에 걸쳐 완만하게 돎.
        // 둘레를 따라 '도는 길이'만 서서히 달라지고 도는 방식은 하나라서, 면이 뒤틀려 팔 안쪽에 선이 생기지 않음
        const gentle = ease(clamp(0.5 + o.dot(inner) / 4)), frac = ease(span(t, 0, lerp(outerLen, gentleLen, gentle)));
        q.slerpQuaternions(one, rot, frac);
        v.applyQuaternion(q); d.applyQuaternion(q);
      }
      v.add(hinge);
      const at = vid(Math.floor(i / R), i % R);
      v.applyMatrix4(toModel); d.transformDirection(toModel);
      if (thumb) { const j = Math.floor(i / R); v.addScaledVector(drift[j], 1 - ease(span(len[i] - len[j * R], 0, FOLLOW))); }
      p.setXYZ(at, v.x, v.y, v.z);
      n.setXYZ(at, d.x, d.y, d.z);
    }
    p.needsUpdate = true; n.needsUpdate = true;
  }
  return { bend };
}

// ── 손과 팔을 한 벌로: 손의 방향·위치를 정하면 팔이 팔꿈치 쪽으로 뻗습니다. (단위 cm)
//   place(quaternion, position, elbow, maxWrist, slim): 손 그룹의 방향·위치, 팔꿈치 위치, 손목이 꺾일 수 있는 최대 각도, 팔뚝 굵기의 배율(그때그때 바꿀 수 있음).   armOpts: 팔의 모양(makeArm 의 opts)
export function makeLimb(gltf, solid, grips, parent, armOpts) {
  const H = makeHand(gltf, solid, grips, (armOpts && armOpts.hand) || {}), A = makeArm(H.wristProfile, H.wristLoop, H.seam, armOpts);
  parent.add(H.group);
  // 손 그룹 좌표 → 손 모델(메시) 좌표로 가는 길의 변환 (고정). 팔의 점을 손 모델 안에 써 넣을 때 씀
  const chain = new THREE.Matrix4(), toModel = new THREE.Matrix4();
  for (let node = H.seam.mesh; node && node !== H.group; node = node.parent) { if (node.matrixAutoUpdate) node.updateMatrix(); chain.premultiply(node.matrix); }
  const basis = new THREE.Matrix4(), F = V(0, 0, 0), N = V(0, 0, 0), X = V(0, 0, 0), back = V(0, 0, 0), wrist = V(0, 0, 0);
  const qHand = new THREE.Quaternion(), qArm = new THREE.Quaternion();
  function place(quaternion, position, elbow, maxWrist = 0.6, slim = 1) {
    H.group.quaternion.copy(quaternion);
    H.group.position.copy(position);
    wrist.copy(H.wrist).applyQuaternion(quaternion).add(position);
    // 팔의 손 쪽 끝은 손과 같은 방향(손가락 반대쪽으로 뻗음)
    back.set(0, -1, 0).applyQuaternion(quaternion);
    N.set(0, 0, 1).applyQuaternion(quaternion);
    qHand.setFromRotationMatrix(basis.makeBasis(N, back, X.crossVectors(N, back)));
    // 팔꿈치 쪽 방향. 손목이 무리하게 꺾이지 않도록 손 방향에서 maxWrist 이상 벗어나지 않게 합니다
    F.copy(elbow).sub(wrist).normalize();
    const angle = back.angleTo(F);
    if (angle > maxWrist) F.lerp(back, 1 - maxWrist / angle).normalize();
    N.addScaledVector(F, -N.dot(F)).normalize(); // 팔의 납작한 면은 손바닥 방향을 따라 돎
    qArm.setFromRotationMatrix(basis.makeBasis(N, F, X.crossVectors(N, F)));
    H.group.updateMatrix();
    A.bend(wrist, qHand, back, F, toModel.copy(H.group.matrix).multiply(chain).invert(), slim);
  }
  return { hand: H, place };
}

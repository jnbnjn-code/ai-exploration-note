// 선화로 그리는 3D 손 — P3와 P4가 함께 씁니다.
// 손은 관절이 들어 있는 모델(assets/hand-left.glb, WebXR 표준 손 · MIT 라이선스)이고,
// 면은 배경색으로 칠한 뒤 윤곽만 가는 선으로 그립니다.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const INK = 0x1f1f1f, PAPER = 0xf9f8f6;
const HAND_URL = "assets/hand-left.glb";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const loadHand = () => new GLTFLoader().loadAsync(HAND_URL);

// ── '배경색 면 + 윤곽선' 그리기 도구. lineWidth: 선 굵기(px)
// 윤곽선은 뒷면을 화면에서 선 굵기만큼 바깥으로 밀어 그려서 가장자리에만 남깁니다 (관절로 변형되는 모델에도 적용).
export function makeSketch(lineWidth = 1) {
  const fill = new THREE.MeshBasicMaterial({ color: PAPER, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const px = new THREE.Vector2();
  const hull = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { px: { value: px }, color: { value: new THREE.Color(INK) } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform vec2 px;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 c = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
        vec3 n = normalize(normalMatrix * objectNormal);
        c.xy += n.xy * px * c.w;
        gl_Position = c;
      }`,
    fragmentShader: "uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }",
  });
  // 메시 하나를 '배경색 면 + 윤곽선'으로 바꿉니다. (형상만 주면 새 메시를 만들어 parent 에 넣음)
  const solid = (target, parent) => {
    const mesh = target.isMesh ? target : new THREE.Mesh(target);
    mesh.material = fill;
    const outline = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, hull) : new THREE.Mesh(mesh.geometry, hull);
    if (mesh.isSkinnedMesh) outline.bind(mesh.skeleton, mesh.bindMatrix);
    outline.frustumCulled = false; // 모양이 매 프레임 바뀌는 메시(팔 등)가 화면 밖으로 잘못 판정되어 선이 사라지지 않게
    if (!mesh.parent && parent) parent.add(mesh);
    mesh.add(outline);
    return mesh;
  };
  const resize = (w, h) => px.set((2 * lineWidth) / w, (2 * lineWidth) / h);
  return { solid, resize };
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

// 손 하나를 만들어 돌려줍니다. { group, pose(c, grip), anchor[grip], wrist }
//   grips: 쥐는 방식별로 쥘 물건의 모양 { 이름: { a, b, r } } — 모델 좌표(m). a→b 를 축으로 하는 굵기 r 의 둥근 막대이고, a=b 이면 공.
//   group: 손 좌표계(cm)의 그룹   pose(c, grip): 0 편 손 → 1 그 방식으로 쥔 손   anchor[grip]: { a, b } 손 좌표(cm)
export function makeHand(gltf, solid, grips) {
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
  skins.forEach((o) => { o.frustumCulled = false; solid(o); });

  const chains = CHAINS.map((c) => {
    const js = c.joints.map((n) => bones[n]);
    return { ...c, js, p0: js.map((b) => b.position.clone()), q0: js.map((b) => b.quaternion.clone()), sets: {} };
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
    chains.forEach((ch) => {
      const R = new THREE.Quaternion(), cur = ch.p0[0].clone(), local = [];
      const hinge = ch.p0[1].clone().sub(ch.p0[0]).normalize().cross(PALM_N).normalize();
      for (let i = 0; i < 3; i++) {
        const rest = ch.p0[i + 1].clone().sub(ch.p0[i]), L = rest.length();
        const from = rest.normalize().applyQuaternion(R), touch = g.r + ch.rad[i];
        const toward = nearest(cur, g, V(0, 0, 0)).sub(cur).normalize();
        let best = from.clone(), bestDist = Infinity;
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
      ch.sets[key] = local;
    });
  });

  const R = new THREE.Quaternion(), q = new THREE.Quaternion(), I = new THREE.Quaternion();
  const origin = V(0, 0, 0), base = V(0, 0, 0), tmp = V(0, 0, 0);
  function pose(c, grip) {
    chains.forEach((ch) => {
      const local = ch.sets[grip];
      R.identity(); origin.copy(ch.p0[0]); base.copy(ch.p0[0]);
      for (let i = 0; i < 4; i++) {
        // 이 관절의 현재 위치 = 부모 마디를 따라 옮겨진 자리
        tmp.copy(ch.p0[i]).sub(base).applyQuaternion(R).add(origin);
        if (i < 3) R.multiply(q.slerpQuaternions(I, local[i], c));
        ch.js[i].position.copy(tmp);
        ch.js[i].quaternion.copy(R).multiply(ch.q0[i]);
        origin.copy(tmp); base.copy(ch.p0[i]);
      }
    });
  }
  return { group, pose, anchor, wrist: WRIST_M.clone().applyMatrix4(ADAPT) };
}

// ── 맨팔: 손목에서 팔꿈치 쪽으로 굵어지는 납작한 대롱 (단위 cm). 손 안쪽(-3cm)에서 시작해 손목 살갗과 이어지고,
// 손이 향하는 방향에서 팔이 뻗는 방향으로 손목 부근에서 부드럽게 휩니다 (꺾이는 모서리가 생기지 않게).
export function makeArm() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 28);
  const p = g.attributes.position, n = g.attributes.normal, N = p.count;
  const base = new Float32Array(N * 3), baseN = new Float32Array(N * 3), len = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = p.getY(i) + 0.5, y = -3 + 130 * u * u * u; // 손목 쪽을 촘촘하게, 팔꿈치 쪽은 화면 밖까지 길게
    const k = lerp(0.78, 1, ease(span(y, -3, 1.2))); // 손 안쪽에서는 가늘게 시작해 손목에서 살갗과 만남
    const s = ease(clamp(y / 26)), hx = lerp(2.0, 3.1, s) * k, hz = lerp(2.8, 3.9, s) * k;
    const x0 = p.getX(i), z0 = p.getZ(i), side = Math.abs(n.getY(i)) < 0.5;
    const l = Math.hypot(x0 / hx, z0 / hz) || 1;
    base.set([x0 * hx, 0, z0 * hz], i * 3);
    baseN.set(side ? [x0 / hx / l, 0, z0 / hz / l] : [0, n.getY(i), 0], i * 3);
    len[i] = y;
  }
  const order = [...len.keys()].sort((a, b) => len[a] - len[b]);
  const q = new THREE.Quaternion(), v = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  // wrist: 손목 위치, qHand: 손 쪽 방향(+Y 가 손목에서 팔 쪽), qArm: 팔 쪽 방향
  function bend(wrist, qHand, qArm) {
    let y = 0;
    c.copy(wrist);
    order.forEach((i) => {
      if (len[i] <= 0) { q.copy(qHand); v.set(0, len[i], 0).applyQuaternion(q).add(wrist); } // 손 안쪽 구간은 손과 같은 방향 그대로
      else {
        const mid = (y + len[i]) / 2;
        q.slerpQuaternions(qHand, qArm, ease(span(mid, 1.6, 10.5)));
        c.add(d.set(0, len[i] - y, 0).applyQuaternion(q)); // 중심선을 이 구간만큼 전진
        y = len[i];
        q.slerpQuaternions(qHand, qArm, ease(span(y, 1.6, 10.5)));
        v.copy(c);
      }
      d.fromArray(base, i * 3).applyQuaternion(q).add(v);
      p.setXYZ(i, d.x, d.y, d.z);
      d.fromArray(baseN, i * 3).applyQuaternion(q);
      n.setXYZ(i, d.x, d.y, d.z);
    });
    p.needsUpdate = true; n.needsUpdate = true;
  }
  return { geometry: g, bend };
}

// ── 손과 팔을 한 벌로: 손의 방향·위치를 정하면 팔이 팔꿈치 쪽으로 뻗습니다. (단위 cm)
//   place(quaternion, position, elbow, maxWrist): 손 그룹의 방향·위치, 팔꿈치 위치, 손목이 꺾일 수 있는 최대 각도
export function makeLimb(gltf, solid, grips, parent) {
  const H = makeHand(gltf, solid, grips), A = makeArm();
  parent.add(H.group);
  solid(A.geometry, parent).frustumCulled = false;
  const basis = new THREE.Matrix4(), F = V(0, 0, 0), N = V(0, 0, 0), X = V(0, 0, 0), back = V(0, 0, 0), wrist = V(0, 0, 0);
  const qHand = new THREE.Quaternion(), qArm = new THREE.Quaternion();
  function place(quaternion, position, elbow, maxWrist = 0.6) {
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
    A.bend(wrist, qHand, qArm);
  }
  return { hand: H, place };
}

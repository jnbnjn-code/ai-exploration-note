// P3 — 일상에서 사물을 다루는 세 가지 행동을 짧은 선화 애니메이션으로 보여 줍니다.
//   lift  들어 올리다   → 공을 쥔 채 들어 올렸다 내려놓는다. 쥔 손 모양은 직접 촬영한 영상에서 읽어 낸 것 (assets/lift-motion.json, 만드는 법은 tools/handtrack)
//   shake 흔들다        → 공을 손끝으로 쥐고 팔뚝째 좌우로 흔든다 (손 모양과 팔 각도는 촬영한 영상 참고)
//   toss  튕겨 올리다   → 손바닥 위에서 공을 통통 던져 올렸다 받는다
// 손은 관절이 들어 있는 3D 모델(assets/hand-left.glb, WebXR 표준 손 · MIT 라이선스)이고,
// 면은 배경색으로 칠한 뒤 윤곽만 가는 선으로 그립니다. 손을 다른 장면에서 쓸 때도 makeHand() 를 그대로 씁니다.
import * as THREE from "three";
import { INK, LINE_W, makeSketch, makeLimb, loadHand } from "./hand3d.js?v=1203T2";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { makeFx } from "./p3fx.js?v=1202z"; // 행동에 따라 일어나는 가상의 변화(등고선 · 모래 무늬 · 연속 사진)

const LINE = LINE_W; // 선 굵기(px) — 전체 그림 공통
const RB = 2.9; // 공의 반지름 (cm) — 세 장면 모두 같은 공 (촬영한 영상 속 공의 크기)
const LIFT_URL = "assets/lift-motion.json", SHAKE_URL = "assets/shake-grip.json";
const SHAKE_PERIOD = 2.4, SHAKE_ANGLE = 0.2; // 흔들기: 한 번 왕복(초), 팔이 좌우로 기우는 각도(rad) — 영상은 0.8초, 약 0.19
const SHAKE_SLIP = 0.7, SHAKE_LAG = 0.5; // 흔들 때 공이 손끝 안에서 쏠리는 양(cm)과 팔보다 늦는 정도(rad)
const ZOOM = 1.5; // 세 그림을 손과 공 쪽으로 확대하는 배율 (1 이면 예전 크기)
const BALL_FRONT = 1.8; // 공의 테두리 선을 보는 쪽으로 당겨 그리는 거리(cm). 작으면 공 가장자리에 걸친 손가락이 테두리를 덮어 선이 끊기고, 너무 크면 공 앞을 지나는 손가락 위로 테두리가 비쳐 보임 (실제 화면 크기에서 맞춘 값)
const SHAKE_SKIN = 0.25; // 감긴 검지를 공 표면에서 띄우는 틈(cm) — 딱 붙이면 검지의 윤곽선이 공에 묻혀 끊겨 보임
const SHAKE_WRAP = 0.7, SHAKE_WRAP_LEAD = 0.4; // 손이 내려갈 때 검지가 공을 감싸는 정도(0 그대로 ~ 1 공에 닿을 때까지)와 내려가기보다 앞서 움직이는 정도(rad)
const SHAKE_FINGER = [[1, 0], [1, 0.1], [0.95, 0.2], [0.9, 0.3], [1, 0.05]]; // 손가락별(검지·중지·약지·새끼·엄지) 따라가는 비율과 시차(rad)
const SHAKE_AXIS = new THREE.Vector3(0, Math.sin(0.42), Math.cos(0.42)); // 화면에 수직인 축 (화면에서 좌우로 오가게)
const LIFT_RISE = 17, LIFT_TWIST = 0.7; // 들어 올리는 높이(cm), 들면서 손을 비트는 정도(영상의 0~1배)
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 원 하나를 선분들의 좌표로 (plane: 원이 놓이는 평면)
function ring(rx, rz, y, plane = "xz", n = 96) {
  const out = [];
  const pt = (a) => (plane === "xz" ? [Math.cos(a) * rx, y, Math.sin(a) * rz] : [Math.cos(a) * rx, Math.sin(a) * rz, y]);
  for (let i = 0; i < n; i++) out.push(...pt((i / n) * Math.PI * 2), ...pt(((i + 1) / n) * Math.PI * 2));
  return out;
}

// 공을 쥐는 방식별 공의 중심 (손 모델 좌표, m). 손가락은 여기에 닿을 때까지만 굽습니다.
const GRIPS = {
  palm: { a: [0.003 + RB / 100, -0.008, 0.01], r: RB / 100 }, // 편 손바닥 위에 올려놓음 (손바닥 면에서 공의 반지름만큼 떨어진 자리가 공의 중심)
};

function makeScene(canvas, mode, index, gltf, motion, shakeGrip) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true }); // stencil: 공의 윤곽선이 공 자신의 면 위로 번지지 않게 막는 데 씀
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  // 화각을 좁혀 손과 공 쪽으로 당겨 봄 (카메라 자리는 그대로라 원근감은 변하지 않고, 팔이 덜 보이게 화면만 잘라 키우는 셈)
  const camera = new THREE.PerspectiveCamera((Math.atan(Math.tan((25 * Math.PI) / 360) / ZOOM) * 360) / Math.PI, 1, 1, 500);

  // ── 재질
  // 손바닥이 보이는 튕겨 올리다는 손바닥 주름선을 가리는 쪽으로, 손가락이 공 위에 얹혀 보이는 나머지 둘은 손가락 윤곽선이 공에 묻히지 않는 쪽으로
  const sketch = makeSketch(LINE, mode === "toss" ? 0.7 : 0.08, BALL_FRONT), solid = sketch.solid;
  const ink = new LineMaterial({ color: INK, linewidth: LINE, side: THREE.DoubleSide }); // 양면: 좌우를 뒤집은 무대에서도 선이 보이게
  const lines = (positions, parent) => {
    const l = new LineSegments2(new LineSegmentsGeometry().setPositions(positions), ink);
    parent.add(l);
    return l;
  };

  // 손 모델은 왼손입니다. 촬영한 영상이 오른손이라, 세 장면 모두 무대를 좌우로 뒤집어 오른손으로 보여 줍니다
  // (들어 올리는 장면의 움직임은 영상을 좌우로 뒤집어 왼손 모델에 맞춰 둔 것이라, 뒤집으면 영상과 같은 방향이 됩니다)
  const lift = mode === "lift", vid = lift || mode === "shake", flip = -1; // vid: 영상에서 읽은 쥔 손 모양을 쓰는 장면
  const stage = new THREE.Group();
  stage.scale.x = flip;
  scene.add(stage);
  const rb = RB;

  // ── 공 (도는 것이 보이도록 이음선 두 줄)
  const ball = new THREE.Group();
  stage.add(ball);
  solid(new THREE.SphereGeometry(rb, 56, 36), ball);
  lines(ring(rb * 1.004, rb * 1.004, 0, "xz"), ball);
  lines(ring(rb * 1.004, rb * 1.004, 0, "xy"), ball);

  // ── 손과 팔
  const limb = makeLimb(gltf, solid, GRIPS, stage), H = limb.hand;
  const hand = H.group;
  // 가상의 변화: 공의 자리(무대를 뒤집기 전 좌표 → 화면 좌표)만 넘겨주면 그 둘레에 그림
  const fx = makeFx(mode, { scene, camera, rb, still }), fxBall = V(0, 0, 0), fxIn = { rest: V(0, 0, 0), air: 0 };
  let fxT = 0;

  // 손의 방향을 '손가락이 향하는 쪽 F'와 '손바닥이 향하는 쪽 N'으로 정하고, 손 좌표의 한 점(anchor)이 world 위치에 오도록 놓습니다.
  // 팔은 손목에서 팔꿈치(elbow)를 향해 뻗습니다. 손과 팔의 방향이 다르면 그만큼 손목이 꺾입니다.
  const basis = new THREE.Matrix4(), F = V(0, 0, 0), N = V(0, 0, 0), X = V(0, 0, 0), tmp = V(0, 0, 0);
  const hq = new THREE.Quaternion(), hp = V(0, 0, 0);
  function setHand(f, n, anchor, world, elbow) {
    F.copy(f).normalize();
    N.copy(n).addScaledVector(F, -n.dot(F)).normalize();
    X.crossVectors(F, N);
    hq.setFromRotationMatrix(basis.makeBasis(X, F, N));
    hp.copy(world).sub(tmp.copy(anchor).applyQuaternion(hq));
    limb.place(hq, hp, elbow);
  }

  // ── 화면 크기
  let W = 0, Hh = 0;
  const target = V(-3, mode === "toss" ? -0.8 : 4.5, 0); // x 를 왼쪽으로 옮겨 손과 공이 그림 가운데로 오게 함 (팔은 오른쪽 가장자리에서 더 일찍 잘림)
  const LIFT_LOOK = V(2, 9.5 + (LIFT_RISE - 10) / 2, 0), LIFT_DIST = 82.3; // 들어 올리는 장면: 카메라가 바라보는 점과 거리(cm)
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    W = w; Hh = h;
    renderer.setSize(w, h, false);
    // 캔버스는 그림 칸보다 위로 더 넓습니다(data-up = 칸 높이에 대한 비율). 구도는 아래쪽의 칸 크기(w × h0)로 잡고, 늘어난 위쪽은 같은 축척으로 그려
    // 손의 크기·위치는 그대로 두고 위로 튀거나 번지는 그림만 잘리지 않게 합니다
    const up = parseFloat(canvas.dataset.up) || 0, h0 = h / (1 + up);
    camera.aspect = w / h0;
    if (up) camera.setViewOffset(w, h0, 0, h0 - h, w, h); else camera.clearViewOffset();
    if (lift) {
      // 영상을 찍은 방향에서 보되, 다른 두 그림처럼 멀리서 좁은 화각으로 봅니다 (가까이서 찍은 영상의 원근감은 빼고)
      const c = motion.camera.position, k = Math.max(1, 1.3 / camera.aspect) * LIFT_DIST;
      camera.position.set(c[0] * flip, c[1] - rb, c[2]).normalize().multiplyScalar(k).add(LIFT_LOOK);
      camera.lookAt(LIFT_LOOK);
    } else {
      const k = Math.max(1, 1.3 / camera.aspect) * (mode === "shake" ? 82.3 : 79.3); // 좁은 화면에서는 조금 더 멀리서. 거리는 세 장면의 손이 화면에서 같은 크기로 보이도록 맞춘 값
      const el = 0.42; // 내려다보는 각도
      camera.position.set(target.x, target.y + Math.sin(el) * k, Math.cos(el) * k);
      camera.lookAt(target);
    }
    camera.updateProjectionMatrix();
    sketch.resize(w, h);
    ink.resolution.set(w, h);
    fx.resize(w, h, renderer.getPixelRatio());
  }

  // ── 장면별 움직임. t: 초
  const f = V(0, 0, 0), n = V(0, 0, 0), p = V(0, 0, 0), elbow = V(0, 0, 0), e = new THREE.Euler();
  // 들어 올리는 장면: 쥔 손 모양과 방향은 촬영한 영상에서 읽어 낸 것(공을 쥐고 있는 한 프레임)을 그대로 씁니다
  let grip = null;
  if (vid) {
    const g = motion.frames[Math.round(1.95 * motion.fps)];
    const q = new THREE.Quaternion().fromArray(g, 0), pos = V(g[4], g[5], g[6]);
    H.angles(g.slice(7, 28));
    const wrist = H.wrist.clone().applyQuaternion(q).add(pos);
    const top = motion.frames.reduce((best, fr) => (fr[29] > best[29] ? fr : best)); // 영상에서 가장 높이 든 순간
    const q1 = new THREE.Quaternion().fromArray(top, 0);
    grip = {
      q, p: pos, q1, qi: q.clone().invert(), wrist,
      elbow1: V(0, -1, 0).applyQuaternion(q1).multiplyScalar(45).add(wrist),
      ball: V(g[28], g[29], g[30]).sub(pos).applyQuaternion(q.clone().invert()), // 손 안에서 공이 있는 자리
      elbow: V(0, -1, 0).applyQuaternion(q).multiplyScalar(45).add(wrist), // 팔은 손등에서 일직선으로 이어지는 방향
    };
  }
  // 흔드는 장면의 기본 자세: 손가락은 화면 왼쪽 위(팔이 뻗는 방향), 손바닥은 공 쪽(왼쪽 아래), 엄지는 보는 사람 쪽
  let shake = null;
  if (mode === "shake") {
    // 손 모양·방향·공의 자리는 흔드는 영상(IMG_8325)에서 읽어 낸 것 (assets/shake-grip.json). 방향은 카메라 기준이라 이 그림의 카메라만큼 돌려 씀
    H.angles(shakeGrip.angles);
    grip.ball.fromArray(shakeGrip.ball);
    const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.42).multiply(new THREE.Quaternion().fromArray(shakeGrip.q));
    const pos = V(4, 6, 0).sub(grip.ball.clone().applyQuaternion(q));
    const wrist = H.wrist.clone().applyQuaternion(q).add(pos);
    shake = { q, p: pos, elbow: V(0, -1, 0).applyQuaternion(q).multiplyScalar(28).add(wrist) }; // 팔꿈치: 손등에서 일직선으로 28cm
    // 흔들릴 때 공은 손끝 안에서 살짝 늦게 따라오고(SHAKE_SLIP cm), 손가락들이 그 공을 따라 조금씩 오감 — 손을 딱딱하게 굳힌 채 흔드는 것처럼 보이지 않게.
    // 손 기준으로 본 '흔들리는 방향'은 늘 같으므로 한 번만 구해 둠
    shake.dir = V(0, 0, 0).crossVectors(SHAKE_AXIS, grip.ball.clone().applyQuaternion(q).add(pos).sub(shake.elbow)).normalize().applyQuaternion(q.clone().invert());
    shake.follow = H.follower(shakeGrip.angles);
    shake.moves = [0, 1, 2, 3, 4].map(() => [0, 0, 0]);
    // 검지: 촬영한 손 모양에서는 공 위로 펴져 있음. 손이 아래로 내려갈 때는 공을 더 감싸 쥐고, 올라갈 때 다시 풀리게 함
    shake.at = [0, 0, 0];
    shake.down = pos.clone().sub(shake.elbow).applyAxisAngle(SHAKE_AXIS, 0.1).add(shake.elbow).y < pos.y ? 1 : -1; // 팔이 +쪽으로 기울 때 손이 내려가면 +1, 올라가면 -1
  }
  const q2 = new THREE.Quaternion();
  let tossArm = null; // 튕겨 올리는 장면: 손 기준으로 본 팔꿈치의 자리
  const t0 = performance.now() - index * 900;

  function update(now) {
    const t = still ? 3.6 : Math.max(0, (now - t0) / 1000);

    if (lift) {
      // 쥔 채로 시작해 들어 올렸다 내려놓기를 되풀이 (공에서 손을 떼지 않음). 팔꿈치는 거의 제자리, 손은 팔의 연장선 위에서 오르내림
      const c = t % 4.8;
      const up = still ? 1 : ease(span(c, 0.5, 2.0)) * (1 - ease(span(c, 2.8, 4.4)));
      const rise = up * LIFT_RISE, sway = Math.sin(t * 1.4) * up;
      // 들면서 손목을 살짝 비틂: 영상에서 들어 올렸을 때의 손 방향 쪽으로 조금 돌아감 (오르는 것보다 살짝 늦게 따라옴)
      const turn = still ? 1 : ease(span(c, 0.7, 2.3)) * (1 - ease(span(c, 2.7, 4.2)));
      hq.copy(grip.q).slerp(grip.q1, LIFT_TWIST * turn + 0.02 * sway);
      hp.copy(grip.p); hp.y += rise; hp.x += 0.4 * sway;
      // 팔은 손이 도는 만큼 함께 돌고 함께 오르내림 (손만 돌면 손목이 꺾이면서 그 자리에 주름선이 생김)
      elbow.copy(grip.elbow).sub(grip.wrist).applyQuaternion(q2.copy(hq).multiply(grip.qi)).add(tmp.copy(H.wrist).applyQuaternion(hq).add(hp));
      limb.place(hq, hp, elbow, 0.35);
      ball.position.copy(grip.ball).applyQuaternion(hq).add(hp);
      ball.quaternion.copy(hq).multiply(grip.qi);
    } else if (mode === "shake") {
      // 촬영한 영상(IMG_8325)의 손 모양과 팔 각도: 손끝으로 쥐고(엄지가 앞), 팔은 아래에서 비스듬히 올라옴.
      // 팔꿈치를 축으로 팔뚝과 손이 한 덩어리로 좌우로 오감 (손목·팔이 따로 휘지 않게 통째로 돌림)
      const swing = still ? 0 : SHAKE_ANGLE * Math.sin((t / SHAKE_PERIOD) * Math.PI * 2);
      q2.setFromAxisAngle(SHAKE_AXIS, swing);
      hq.copy(q2).multiply(shake.q);
      hp.copy(shake.p).sub(shake.elbow).applyQuaternion(q2).add(shake.elbow);
      limb.place(hq, hp, shake.elbow, 0.05);
      // 공은 팔의 움직임보다 조금 늦게 따라옴(끝에서는 바깥으로 쏠림). 손가락은 검지부터 새끼손가락까지 조금씩 시차를 두고 그 공을 따라감
      const phase = (t / SHAKE_PERIOD) * Math.PI * 2 - SHAKE_LAG, slip = still ? 0 : SHAKE_SLIP * Math.sin(phase);
      shake.moves.forEach((m, c) => { const k = still ? 0 : SHAKE_SLIP * SHAKE_FINGER[c][0] * Math.sin(phase - SHAKE_FINGER[c][1]); m[0] = shake.dir.x * k; m[1] = shake.dir.y * k; m[2] = shake.dir.z * k; });
      const pose = shake.follow(shake.moves);
      const wrapIn = still ? 0 : SHAKE_WRAP * ease(clamp(0.5 + 0.5 * shake.down * Math.sin((t / SHAKE_PERIOD) * Math.PI * 2 + SHAKE_WRAP_LEAD)));
      // 검지가 지금 공의 자리에서 공 표면에 닿을 때까지 감긴 모양을 구해, 그쪽으로 wrapIn 만큼 다가감 (공이 손 안에서 움직여도 파고들지 않게 매번 다시 구함)
      shake.at[0] = grip.ball.x + shake.dir.x * slip; shake.at[1] = grip.ball.y + shake.dir.y * slip; shake.at[2] = grip.ball.z + shake.dir.z * slip;
      pose[3] = shakeGrip.angles[3]; // (끝 마디는 follow 가 건드리지 않으므로 기준값으로 되돌려 놓고 시작)
      const full = H.wrap(pose, 0, shake.at, rb, SHAKE_SKIN);
      for (let k = 0; k < 3; k++) pose[1 + k] = lerp(pose[1 + k], full[k], wrapIn);
      H.angles(pose);
      ball.position.copy(grip.ball).addScaledVector(shake.dir, slip).applyQuaternion(hq).add(hp);
      ball.quaternion.copy(hq);
    } else {
      // 손바닥 위에서 던져 올렸다 받기: 한 번은 높이, 한 번은 낮게. 손목 스냅으로 밀어 올림
      const T = 1.25, hold = 0.32, c = t % (T * 2), second = c >= T, u = (c % T) / T;
      const height = second ? 6.5 : 11;
      let handY, air = 0, cup, flick;
      if (u < hold) { // 받았다가 밀어 올림
        const v = u / hold;
        handY = -2 * Math.sin(Math.PI * v) + 1.4 * ease(span(v, 0.55, 1));
        cup = 0.55 - 0.2 * ease(span(v, 0.5, 1));
        flick = -0.1 * Math.sin(Math.PI * v) + 0.22 * ease(span(v, 0.55, 1));
      } else {
        const a = (u - hold) / (1 - hold);
        air = 4 * height * a * (1 - a);
        handY = 1.4 * (1 - ease(span(a, 0, 0.55)));
        cup = 0.35 + 0.2 * ease(span(a, 0.7, 1));
        flick = 0.22 * (1 - ease(span(a, 0, 0.6)));
      }
      f.set(0.72, 0.1 + flick, -0.68); n.set(0, 1, 0.12);
      p.set(0, 1.5 + handY, 0);
      H.pose(cup, "palm");
      // 팔은 손에 붙어 통째로 따라 움직임 (팔꿈치를 한자리에 묶어 두면 손이 움직일 때마다 손목이 휘었다 펴졌다 해서 팔 선이 출렁임)
      if (!tossArm) { // 기준 자세에서 손과 팔 사이의 각도를 한 번 정해 두고 계속 그대로 씀
        const f0 = V(0.72, 0.1, -0.68), n0 = V(0, 1, 0.12), p0 = V(0, 1.5, 0);
        setHand(f0, n0, H.anchor.palm.a, p0, V(-25, -19, 17));
        tossArm = V(-25, -19, 17).sub(tmp.copy(H.wrist).applyQuaternion(hq).add(hp)).applyQuaternion(hq.clone().invert());
      }
      setHand(f, n, H.anchor.palm.a, p, elbow.set(0, 0, 0));
      elbow.copy(tossArm).applyQuaternion(hq).add(tmp.copy(H.wrist).applyQuaternion(hq).add(hp));
      limb.place(hq, hp, elbow);
      ball.position.set(0, p.y + air, 0);
      fxIn.air = air;
      ball.quaternion.setFromEuler(e.set(t * 2.2, 0.4, t * 1.3));
    }
    if (lift) fxIn.rest.copy(grip.ball).applyQuaternion(grip.q).add(grip.p).setX(fxIn.rest.x * flip); // 놓여 있을 때의 공의 자리
    else if (shake) fxIn.rest.copy(grip.ball).applyQuaternion(shake.q).add(shake.p).setX(fxIn.rest.x * flip); // 흔들림의 가운데
    fxBall.copy(ball.position).setX(ball.position.x * flip);
    fx.update(t, Math.min(0.05, Math.max(0.001, t - fxT)), fxBall, fxIn); fxT = t;
    renderer.render(scene, camera);
  }

  let visible = true;
  new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(canvas);
  window.addEventListener("resize", resize);
  resize();
  return (now) => {
    if (!visible) return;
    if (canvas.clientWidth !== W || canvas.clientHeight !== Hh) resize();
    if (W) update(now);
  };
}

// 장면마다 손 모델을 따로 불러옵니다 (파일은 한 번만 내려받고 브라우저가 재사용)
const canvases = [...document.querySelectorAll(".insight-canvas")];
Promise.all([fetch(LIFT_URL).then((r) => r.json()), fetch(SHAKE_URL).then((r) => r.json()), ...canvases.map(() => loadHand())]).then(([motion, shakeGrip, ...models]) => {
  const scenes = canvases.map((c, i) => makeScene(c, c.dataset.mode, i, models[i], motion, shakeGrip));
  const frame = (now) => { scenes.forEach((s) => s(now)); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
});

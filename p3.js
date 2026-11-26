// P3 — 일상에서 사물을 다루는 세 가지 행동을 짧은 선화 애니메이션으로 보여 줍니다.
//   lift  들어 올리다   → 손이 위에서 내려와 받침대 위의 공을 집게처럼 집어 올린다
//   look  둘러보다      → 손목을 돌려 가며 공을 이리저리 살핀다
//   toss  튕겨 올리다   → 손바닥 위에서 공을 통통 던져 올렸다 받는다
// 손은 관절이 들어 있는 3D 모델(assets/hand-left.glb, WebXR 표준 손 · MIT 라이선스)이고,
// 면은 배경색으로 칠한 뒤 윤곽만 가는 선으로 그립니다. 손을 다른 장면에서 쓸 때도 makeHand() 를 그대로 씁니다.
import * as THREE from "three";
import { INK, makeSketch, makeLimb, loadHand } from "./hand3d.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const LINE = 1; // 선 굵기(px) — 전체 그림 공통
const RB = 3.6; // 공의 반지름 (cm)
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// 원 하나를 선분들의 좌표로 (plane: 원이 놓이는 평면)
function ring(rx, rz, y, plane = "xz", n = 96) {
  const out = [];
  const pt = (a) => (plane === "xz" ? [Math.cos(a) * rx, y, Math.sin(a) * rz] : [Math.cos(a) * rx, Math.sin(a) * rz, y]);
  for (let i = 0; i < n; i++) out.push(...pt((i / n) * Math.PI * 2), ...pt(((i + 1) / n) * Math.PI * 2));
  return out;
}

// 공을 쥐는 방식별 공의 중심 (손 모델 좌표, m). 손가락은 여기에 닿을 때까지만 굽습니다.
const GRIPS = {
  hold: { a: [0.035, -0.03, 0.008], r: RB / 100 }, // 손바닥과 손가락으로 감싸 쥠
  claw: { a: [0.05, -0.064, 0.004], r: RB / 100 }, // 손끝으로 집게처럼 집음 (공이 손바닥에서 떨어져 있음)
  palm: { a: [0.039, -0.008, 0.01], r: RB / 100 }, // 편 손바닥 위에 올려놓음
};

function makeScene(canvas, mode, index, gltf) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 1, 500);

  // ── 재질
  const sketch = makeSketch(LINE), solid = sketch.solid;
  const ink = new LineMaterial({ color: INK, linewidth: LINE });
  const lines = (positions, parent) => {
    const l = new LineSegments2(new LineSegmentsGeometry().setPositions(positions), ink);
    parent.add(l);
    return l;
  };

  // ── 공 (도는 것이 보이도록 이음선 두 줄)
  const ball = new THREE.Group();
  scene.add(ball);
  solid(new THREE.SphereGeometry(RB, 56, 36), ball);
  lines(ring(RB * 1.004, RB * 1.004, 0, "xz"), ball);
  lines(ring(RB * 1.004, RB * 1.004, 0, "xy"), ball);

  // ── 받침대 (들어 올리는 장면에만)
  if (mode === "lift") {
    solid(new THREE.CylinderGeometry(6.4, 6.4, 60, 64).translate(0, -30, 0), scene);
    lines(ring(6.41, 6.41, 0), scene);
  }

  // ── 손과 팔
  const limb = makeLimb(gltf, solid, GRIPS, scene), H = limb.hand;
  const hand = H.group;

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
  const target = V(0, mode === "lift" ? 10.5 : mode === "toss" ? 7 : 3, 0);
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    W = w; Hh = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const k = Math.max(1, 1.3 / camera.aspect) * 80; // 좁은 화면에서는 조금 더 멀리서
    const el = 0.42; // 내려다보는 각도
    camera.position.set(target.x, target.y + Math.sin(el) * k, Math.cos(el) * k);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    sketch.resize(w, h);
    ink.resolution.set(w, h);
  }

  // ── 장면별 움직임. t: 초
  const f = V(0, 0, 0), n = V(0, 0, 0), p = V(0, 0, 0), elbow = V(0, 0, 0), e = new THREE.Euler();
  const t0 = performance.now() - index * 900;

  function update(now) {
    const t = still ? 3.6 : (now - t0) / 1000;

    if (mode === "lift") {
      const c = t % 8;
      const down = ease(span(c, 0.3, 1.5)) * (1 - ease(span(c, 6.7, 7.8)));
      const pinch = ease(span(c, 1.4, 2.0)) * (1 - ease(span(c, 6.1, 6.7)));
      const up = ease(span(c, 2.1, 3.4)) * (1 - ease(span(c, 4.9, 6.1)));
      const sway = Math.sin(t * 1.5) * up;
      // 손등이 위로 오게 손목을 꺾고, 손끝으로 공의 옆을 집음
      f.set(0.665 + 0.05 * sway, -0.554 + 0.1 * (1 - down), -0.504);
      n.set(-0.6, -0.75, 0.3 + 0.06 * sway);
      ball.position.set(0.5 * sway, RB + up * 6, 0);
      ball.quaternion.setFromEuler(e.set(0, 0, -0.12 * sway));
      p.copy(ball.position);
      p.y += 9 * (1 - down);
      p.x -= 2 * (1 - down);
      if (up === 0) ball.position.set(0, RB, 0);
      elbow.set(-27, 15 + up * 4.5 + 3 * (1 - down), 17);
      H.pose(0.4 + 0.6 * pinch, "claw");
      setHand(f, n, H.anchor.claw.a, p, elbow);
    } else if (mode === "look") {
      // 손바닥을 위로 해 공을 받쳐 들고, 손목을 돌려 이쪽저쪽을 살핌
      const w = t * 0.9;
      const roll = 0.1 + 0.8 * Math.sin(w), yaw = 0.3 * Math.sin(w * 0.6 + 1), pitch = 0.22 * Math.sin(w * 0.8);
      f.set(0.72, 0.2 + pitch, -0.66).normalize();
      n.set(0, 1, 0.25).applyAxisAngle(f, roll).applyAxisAngle(UP, yaw);
      f.applyAxisAngle(UP, yaw);
      p.set(Math.sin(w * 0.6) * 1.2, 4 + Math.sin(w * 1.3) * 0.6, 0);
      elbow.set(-25, -7, 17);
      H.pose(1, "hold");
      setHand(f, n, H.anchor.hold.a, p, elbow);
      ball.position.copy(p);
      ball.quaternion.copy(hand.quaternion);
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
      elbow.set(-25, -6 + handY * 0.25, 17);
      H.pose(cup, "palm");
      setHand(f, n, H.anchor.palm.a, p, elbow);
      ball.position.set(0, p.y + air, 0);
      ball.quaternion.setFromEuler(e.set(t * 2.2, 0.4, t * 1.3));
    }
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
Promise.all(canvases.map(() => loadHand())).then((models) => {
  const scenes = canvases.map((c, i) => makeScene(c, c.dataset.mode, i, models[i]));
  const frame = (now) => { scenes.forEach((s) => s(now)); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
});

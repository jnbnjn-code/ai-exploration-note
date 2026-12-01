// P4 의 가상 세계 두 개 (p4-poc 의 15-A · 03-B 를 매장에 옮겨 놓은 것)
//   제품 A → 반짝임으로 이루어진 야생마가 매장 안쪽을 달림 (horse.js)
//   제품 B → 매장 안쪽을 가득 채운 거대한 천이 드리워 펄럭임 (silk.js)
// 둘 다 매장의 '안쪽만' 어두운 무대로 바뀐 자리에서 보임. 무대의 벽·천장·바닥과 경계가 조각으로 풀리는 방식은 이전 World A 의 것을 그대로 씀(store3d.js 가 넘겨줌).
// 입력은 손이 든 제품: 화면에서의 자리(-1~1)와 그 빠르기 — PoC 에서 마우스가 하던 일을 그대로 대신함.
import * as THREE from "three";
import { createHorse } from "./horse.js";
import { createSilk } from "./silk.js";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);

// 말이 달리는 길(매장 안쪽을 도는 납작한 타원)과 크기 — 15a-store.js 의 값에서 길만 안쪽으로 옮김
const PATH = { cx: 0, cz: -7.7, rx: 2.9, rz: 2.3 };
const SCALE = 1.6 / 150, DMAX = 0.58, STRIDE = 3.4;
// 천: 03b 의 치수(폭 60)를 매장에 맞게 줄여 안쪽에 놓음. 윗단은 천장 언저리, 아랫단은 진열 판보다 조금 위
const SILK = { s: 0.15, x: 0, y: 0.55, z: -5.9 };

export function createWorlds({ A_UNI, A_HEAD, A_CUT, A_END, A_VERT, roomGeo, wallX, WALL, renderer }) {
  const scene = new THREE.Scene();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // ── 어두운 무대: 매장 안쪽의 벽·천장·안쪽 끝 + 바닥. uSpot = 바닥에 고이는 빛(x, z, 세기, 반지름)
  const U = { ...A_UNI, uSpot: { value: new THREE.Vector4(0, -7, 0, 2) }, uTint: { value: new THREE.Color(0.9, 1.0, 0.94) }, uPool: { value: new THREE.Vector3(0, 0.2, 0.035) } };   // uPool: 바닥 전체에 깔리는 빛 / 고인 빛의 세기 / 벽 아래쪽에 번지는 빛
  const shellMat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: A_VERT, side: THREE.DoubleSide,
    fragmentShader: `
      ${A_HEAD}
      uniform vec4 uSpot; uniform vec3 uTint, uPool;
      void main() {
        ${A_CUT}
        vec3 N = normalize(vN);
        float along = vW.z - vW.x * 0.3; vec2 q = abs(N.y) < 0.5 ? vec2(along, vW.y) : vW.xz;
        float stain = texture2D(tN, q / 9.0).a, fine = texture2D(tN, q * 0.7).r;
        vec3 c = vec3(0.0075, 0.0085, 0.009) * (0.65 + 0.7 * stain) * (0.9 + 0.2 * fine);   // 거의 검은 면: 얼룩만 옅게
        c *= 1.0 + 0.9 * smoothstep(-2.0, -16.0, vW.z);                                    // 안쪽으로 갈수록 아주 조금 떠 보임(깊이가 읽히게)
        vec2 s = (vW.xz - uSpot.xy) / (uSpot.w * mix(vec2(1.0), vec2(1.55, 0.8), step(0.001, uPool.x)));   // 실크의 무대에서는 옆으로 길게 고임(참고 사진)
        s += (vec2(texture2D(tN, vW.xz * 0.06).a, texture2D(tN, vW.xz * 0.06 + 0.37).a) - 0.5) * 0.7 * step(0.001, uPool.x);   // 실크의 무대: 고인 빛의 가장자리가 반듯한 원이 아니라 얼룩지게
        float pool = exp(-dot(s, s));
        if (N.y > 0.5) {                                                                  // 바닥
          // 실크의 무대는 바닥이 밝은 막으로 덮여 있음(참고 사진): 넓게 깔린 옅은 빛 위에 환한 자리가 고이고, 막의 구김이 빛을 받아 결이 보임
          float wr = texture2D(tN, vW.xz * vec2(0.9, 0.25)).a * 0.6 + texture2D(tN, vW.xz * vec2(2.6, 0.8) + 0.2).r * 0.4;
          float seam = 1.0 - 0.10 * smoothstep(0.035, 0.0, abs(fract(vW.z / 1.6) - 0.5)) * step(0.001, uPool.x);   // 바닥 막의 이음매(1.6m 마다 가로로 한 줄)
          c += uTint * uSpot.z * (uPool.x + uPool.y * pool) * mix(1.0, 0.72 + 0.56 * wr, step(0.001, uPool.x)) * seam;
        } else c += uTint * uPool.z * uSpot.z * pool * smoothstep(3.2, 0.0, vW.y);          // 벽의 아래쪽에도 옅게 번짐
        ${A_END}
      }`,
  });
  const shell = new THREE.Mesh(roomGeo, shellMat); shell.frustumCulled = false; scene.add(shell);
  {
    const pos = [], nor = [], Z0 = 1.0, Z1 = WALL.z1, n = 16;
    for (let i = 0; i < n; i++) {
      const za = lerp(Z0, Z1, i / n), zb = lerp(Z0, Z1, (i + 1) / n), xa = wallX(za), xb = wallX(zb);
      [[-xa, za], [xa, za], [xb, zb], [-xa, za], [xb, zb], [-xb, zb]].forEach(([x, z]) => { pos.push(x, 0.012, z); nor.push(0, 1, 0); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const floor = new THREE.Mesh(g, shellMat); floor.frustumCulled = false; scene.add(floor);
  }

  // ── 제품 A: 야생마
  const horse = { E: 0, D: 0, phase: 0.1, th: 2.2, dir: 1, dirS: 1, fx: 1, fz: 0, x: PATH.cx + PATH.rx * Math.cos(2.2), z: PATH.cz + PATH.rz * Math.sin(2.2), v: 0, steer: 0 };
  let Hs = null;
  const horseRoot = new THREE.Group(); horseRoot.visible = false; scene.add(horseRoot);
  createHorse(THREE).then((h) => { Hs = h; horseRoot.add(h.group); }).catch((e) => console.error("말 모델을 읽지 못했습니다", e));

  // ── 제품 B: 실크
  const silk = createSilk();
  silk.group.scale.set(SILK.s * 0.9, SILK.s, SILK.s);   // 좌우만 조금 좁혀 천이 벽 밖으로 나가 잘리는 자리를 줄임
  silk.group.position.set(SILK.x, SILK.y, SILK.z); silk.group.visible = false;
  {
    const c = silk.sun.shadow.camera, k = SILK.s;                 // 그림자 범위도 줄인 크기에 맞춤
    Object.assign(c, { left: -40 * k, right: 40 * k, top: 40 * k, bottom: -40 * k, near: 1 * k, far: 150 * k }); c.updateProjectionMatrix();
    silk.sun.shadow.normalBias = 0.6 * k; silk.sun.shadow.bias = -0.0012 * k * 4;
    [silk.sun, silk.sun2, silk.back].forEach((l) => { l.intensity *= 0.86; });   // 03b 는 화면에 그릴 때 밝기를 0.86 배로 낮췄음(그 값을 빛에 옮김)
  }
  scene.add(silk.group);
  silk.group.updateMatrixWorld(true);
  // 참고 사진의 빛: 오른쪽 위에서 세게 드는 빛에 천의 밝은 면은 하얗게 타고 접힌 골은 깊게 어두움. (PoC 의 고른 밝기보다 대비를 키움 — 이 값은 매장 안에서만 씀)
  silk.sun.intensity *= 1.5; silk.sun2.intensity *= 1.45; silk.back.intensity *= 1.6;
  silk.group.children.forEach((o) => { if (o.isHemisphereLight) { o.intensity *= 0.55; o.color.set(0xd3dcea); o.groundColor.set(0x6a7078); } });
  // 참고 사진의 천은 크림색이 아니라 찬 은백색: 빛의 색을 따뜻한 흰빛에서 조금 푸른 흰빛으로
  [silk.sun, silk.sun2].forEach((l) => l.color.set(0xf8fafd)); silk.back.color.set(0xf0f4ff);
  // 공기 중에 비껴 드는 빛줄기(03b 의 것). 무대가 그려진 자리에만 얹히도록 색만 더하고 가림값은 건드리지 않음
  const BU = { uT: { value: 0 }, uAsp: { value: 1 }, uA: { value: 0 } };
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: BU, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `uniform float uT, uAsp, uA; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - vec2(1.05, 1.08))*vec2(uAsp, 1.);                       // 빛이 드는 자리: 오른쪽 위 화면 밖
        float ang = atan(p.y, p.x), r = length(p);
        float rays = .5 + .5*sin(ang*9. + sin(ang*3. + uT*.04)*1.5); rays *= .65 + .35*sin(ang*23. + 1.7 + uT*.03);
        float a = pow(rays, 1.5)*smoothstep(2.0, .3, r)*smoothstep(-2.85, -2.3, ang)*smoothstep(-1.7, -2.1, ang);
        gl_FragColor = vec4(vec3(1.,.92,.78)*a*.20*uA, 0.);
      }`,
  }));
  beam.frustumCulled = false; beam.renderOrder = 10; beam.visible = false; scene.add(beam);

  // ── 손이 든 제품 → 입력. nd = 제품의 화면 자리(-1~1), sv = 화면 기준 빠르기(1초에 화면 높이의 절반을 가면 1)
  const nd = { x: 0, y: 0, sv: 0, has: false };
  const v3 = new THREE.Vector3();
  let last = 0;

  // id: "A" | "B", g: 가상 공간이 자라난 정도(0~1), hold: 제품을 들고 있는 정도(0~1), prod: 제품의 자리(공간), front: 무대가 나와 있는 깊이
  function update(id, g, hold, prod, camera, W, H, dpr) {
    const now = performance.now() / 1000, dt = last ? Math.min(0.05, Math.max(0.001, now - last)) : 1 / 60; last = now;
    v3.copy(prod).project(camera);
    const ax = v3.x * camera.aspect;                              // 좌우도 화면 높이 기준으로 재어, 창이 넓든 좁든 같은 손놀림이 같은 빠르기
    if (!nd.has) { nd.x = ax; nd.y = v3.y; nd.has = true; }
    const sp = Math.hypot(ax - nd.x, v3.y - nd.y) / dt; nd.x = ax; nd.y = v3.y;
    nd.sv += (sp - nd.sv) * (1 - Math.exp(-10 * dt));
    const front = A_UNI.uFront.value, t = now;
    horseRoot.visible = id === "A"; silk.group.visible = beam.visible = id === "B";

    if (id === "A") {
      // 15-A 와 같은 규칙: 빠르기 → 질주의 세기(빨리 오르고 천천히 잦아듦), 제품이 있는 쪽 → 달리는 방향, 높낮이 → 흐름의 위아래
      const want = (1 - Math.exp(-nd.sv / 0.9)) * hold;
      horse.E += (want - horse.E) * (1 - Math.exp(-(want > horse.E ? 3.4 : 0.55) * dt));
      if (Math.abs(nd.x) > 0.12) horse.dir = Math.sign(nd.x);
      horse.dirS = damp(horse.dirS, horse.dir, 2.2, dt);
      const cyc = 0.06 + 2.5 * Math.pow(horse.E, 1.1);
      horse.phase = (horse.phase + cyc * dt) % 1;
      horse.v = cyc * STRIDE * horse.dirS;
      // 길의 좌우 폭은 화면에 보이는 폭에 맞춤(좁은 창에서 말이 화면 밖으로 나가 버리지 않게)
      const RX = clamp(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * (camera.position.z - PATH.cz) * 0.62, 0.9, PATH.rx);
      let tx = -RX * Math.sin(horse.th), tz = PATH.rz * Math.cos(horse.th); const tl = Math.hypot(tx, tz) || 1;
      horse.th -= (horse.v / tl) * dt;
      const px = horse.x, pz = horse.z; horse.x = PATH.cx + RX * Math.cos(horse.th); horse.z = PATH.cz + PATH.rz * Math.sin(horse.th);
      const sgn = horse.dir >= 0 ? -1 : 1; tx = (tx / tl) * sgn; tz = (tz / tl) * sgn;
      const k = 1 - Math.exp(-5 * dt); let fx = horse.fx + (tx - horse.fx) * k, fz = horse.fz + (tz - horse.fz) * k;
      if (Math.hypot(fx, fz) < 0.2) { fx += -horse.fz * 0.3; fz += horse.fx * 0.3; }
      const fl = Math.hypot(fx, fz) || 1; horse.fx = fx / fl; horse.fz = fz / fl;
      horse.steer = damp(horse.steer, clamp(nd.y * 1.6, -1, 1) * hold, 2.5, dt);
      const Dt = DMAX * smooth(0.36, 0.9, horse.E); horse.D = damp(horse.D, Dt, Dt > horse.D ? 2.4 : 0.9, dt);
      if (Hs) {
        // 반짝임 한 칸의 크기: 말이 길의 가운데 깊이에 있을 때 몸길이에 72칸이 들어가는 크기로 '고정'(15-A 의 촘촘함). 말이 가까이 와서 커져도 칸은 커지지 않고, 칸의 수가 늘어남
        const ppm = H / 2 / Math.tan((camera.fov * Math.PI) / 360) / (camera.position.z - PATH.cz);   // 그 깊이에서 1m 가 차지하는 화면 화소
        Hs.setView(W * dpr, H * dpr, Math.max(4, (322 * SCALE * ppm) / 72) * dpr);
        Hs.setClip(front - 0.6);
        Hs.update(dt, t, { phase: horse.phase, x: horse.x, y: 0, z: horse.z, fx: horse.fx, fz: horse.fz, scale: SCALE, E: horse.E, D: horse.D, steer: horse.steer,
          vx: (horse.x - px) / dt, vz: (horse.z - pz) / dt, ex: camera.position.x, ey: camera.position.y, ez: camera.position.z });
        U.uSpot.value.set(horse.x, horse.z, (0.35 + 0.65 * horse.E) * (1 - 0.5 * smooth(0, 0.12, Hs.lift)) * smooth(0.2, 0.7, g), 1.9);
      }
      U.uTint.value.setRGB(0.9, 1.0, 0.94); U.uPool.value.set(0, 0.2, 0.035);
    } else {
      // 03-B 와 같은 규칙: 자리 → 주름이 모이는 골짜기가 따라갈 곳, 빠르기 → 펄럭임
      silk.drive(dt, clamp(nd.x * 1.25, -1, 1), clamp(nd.y * 1.6 + 0.1, -1, 1), hold);
      silk.step(dt);
      silk.prepare(camera);
      silk.clipZ.value = front - 0.8;
      // 바닥: 천 아래 앞쪽에 환한 자리가 고이고, 그 둘레로 옅은 빛이 넓게 깔림
      U.uSpot.value.set(0.6, -6.6, smooth(0.2, 0.8, g), 3.6);
      U.uTint.value.setRGB(1.0, 0.97, 0.93); U.uPool.value.set(0.045, 0.62, 0.10);
      BU.uT.value = t; BU.uAsp.value = camera.aspect; BU.uA.value = 0;   // 참고 사진에는 공기 중의 빛줄기가 없음 → 끔(값만 올리면 다시 켜짐)
    }
  }
  return { scene, update, horse, silk, nd };
}

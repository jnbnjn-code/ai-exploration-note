// World B 의 고양이 — 판 위를 달리며 나비를 쫓는 작은 고양이 (참고 그림의 색: 푸른 몸, 주황 귀, 붉은 눈).
// 몸·목·머리·다리·꼬리를 따로 붙인 덩이가 아니라, 관절 사이를 잇는 둥근 막대들을 하나로 녹여 붙인 한 덩어리의 면으로 그림
// (화소마다 그 면까지의 거리를 따라가 찾음). 그래서 이음매가 없고, 관절을 움직이면 살이 따라 이어짐.
// 관절의 자리는 매 프레임 pose() 가 정함: 발은 바닥에 놓일 자리를 먼저 정하고 무릎·팔꿈치는 거기에 맞춰 꺾음.
import * as THREE from "three";

const J = 29; // 관절: 0 엉덩이 · 1 허리 · 2 가슴 · 3 목 끝 · 4 머리 / 5~20 다리 넷(뿌리·무릎·발목·발) 순서는 왼앞·오른앞·왼뒤·오른뒤 / 21~28 꼬리
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lin = (hex) => new THREE.Color(hex);
const TAU = Math.PI * 2, XAX = V(1, 0, 0);

const VERT = `
  varying vec3 vP; varying vec3 vO;
  void main() { vP = position; vO = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAG = `
  uniform vec3 uJ[${J}]; uniform vec4 uB[7]; uniform mat3 uHead; uniform mat4 modelMatrix; uniform mat4 uProj; uniform float uPx, uBlink, uA, uTime;
  uniform vec3 cCore, cDeep, cTop, cRim, cWarm, cEar, cEarIn, cEye, cNose;
  varying vec3 vP; varying vec3 vO;
  float gEar, gSkull; vec3 gQ;
  float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  // 두 끝의 굵기가 다른 둥근 막대
  float cone(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
  float ell(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
  float map(vec3 p) {
    // 몸통: 엉덩이 → 허리 → 가슴, 그리고 목
    float d = cone(p, uJ[0], uJ[1], 0.0235, 0.0215);
    d = smin(d, cone(p, uJ[1], uJ[2], 0.0215, 0.0235), 0.014);
    d = smin(d, cone(p, uJ[2], uJ[3], 0.0185, 0.0135), 0.012);
    // 머리 (머리의 좌표로 옮겨서 빚음. 좌우는 접어서 한쪽만 계산)
    float hb = length(p - uJ[4]) - 0.06, h;
    if (hb > d + 0.007) { h = hb; gEar = 1.0; gSkull = hb; gQ = vec3(0.0); } // 머리에서 먼 자리는 머리를 빚지 않고 넘어감 (다리·꼬리도 같은 식으로, 감싸는 공 uB 로 거름)
    else {
      vec3 q = (p - uJ[4]) * uHead, qa = vec3(abs(q.x), q.y, q.z);
      gQ = q;
      h = ell(q, vec3(0.0235, 0.02, 0.021));
      h = smin(h, length(qa - vec3(0.0125, -0.006, 0.008)) - 0.0115, 0.008);                 // 볼
      h = smin(h, ell(q - vec3(0.0, -0.0068, 0.0165), vec3(0.0098, 0.007, 0.0076)), 0.006);     // 주둥이
      gSkull = h;
      gEar = cone(vec3(qa.xy, qa.z * 1.5), vec3(0.0125, 0.008, -0.003), vec3(0.0195, 0.037, -0.0105), 0.0158, 0.0015) / 1.5; // 귀: 앞에서 보면 넓은 세모, 옆에서 봐도 두께가 있는 납작한 뿔
      h = smin(h, gEar, 0.004);
    }
    d = smin(d, h, 0.007);
    // 다리 넷: 뿌리 → 무릎(팔꿈치) → 발목 → 발
    for (int i = 0; i < 4; i++) {
      if (length(p - uB[i].xyz) - uB[i].w > d + 0.009) continue;
      int b = 5 + i * 4; bool hind = i > 1;
      float r0 = hind ? 0.015 : 0.0112, r1 = hind ? 0.0094 : 0.0086;
      float l = cone(p, uJ[b], uJ[b + 1], r0, r1);
      l = smin(l, cone(p, uJ[b + 1], uJ[b + 2], r1, 0.0066), 0.005);
      l = smin(l, cone(p, uJ[b + 2], uJ[b + 3], 0.0066, 0.0078), 0.004);
      d = smin(d, l, 0.009);
    }
    // 꼬리: 끝으로 갈수록 조금 가늘어짐
    float tl = 1.0;
    for (int i = 0; i < 7; i++) if (length(p - uB[i < 4 ? 4 : 5].xyz) - uB[i < 4 ? 4 : 5].w < d + 0.008) tl = min(tl, cone(p, uJ[21 + i], uJ[22 + i], mix(0.0076, 0.0054, float(i) / 7.0), mix(0.0076, 0.0054, float(i + 1) / 7.0)));
    return smin(d, tl, 0.008);
  }
  // 싼 어림: 고양이를 감싸는 막대 하나(몸통)와 공 일곱(머리·다리 넷·꼬리 둘). 이 안에 들어온 화소만 제대로 빚음
  float bound(vec3 p) {
    float b = min(cone(p, uJ[0], uJ[2], 0.043, 0.043), length(p - uB[6].xyz) - uB[6].w);
    for (int i = 0; i < 6; i++) b = min(b, length(p - uB[i].xyz) - uB[i].w);
    return b;
  }
  void main() {
    vec3 rd = normalize(vP - vO);
    float t = length(vP - vO), tEnd = t + 0.4, mn = 1e3, tm = t; bool hit = false;
    for (int i = 0; i < 64; i++) {
      vec3 p = vO + rd * t;
      float d = bound(p);
      if (d > 0.004) { t += d; if (t > tEnd) break; continue; }
      d = map(p);
      float r = d / t;
      if (r < mn) { mn = r; tm = t; }
      if (d < max(0.0002, 0.3 * t / uPx)) { hit = true; break; }
      t += d * 0.9;
      if (t > tEnd) break;
    }
    float a = hit ? 1.0 : clamp(1.0 - mn * uPx, 0.0, 1.0) * 0.85; // 스치듯 지나간 화소는 옅게 칠해 가장자리를 매끈하게
    if (a < 0.02) discard;
    if (!hit) t = tm;
    vec3 p = vO + rd * t;
    const vec2 e = vec2(1.0, -1.0) * 0.0007;
    vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
    float ao = clamp(0.5 * (map(p + n * 0.006) / 0.006 + map(p + n * 0.016) / 0.016), 0.0, 1.0); // 다리 사이·배 밑·목덜미처럼 접힌 데
    map(p); // 닿은 자리가 귀인지, 머리의 어디인지 다시 읽음
    vec3 q = gQ, N = normalize(mat3(modelMatrix) * n), Vw = normalize(mat3(modelMatrix) * -rd);
    float up = N.y * 0.5 + 0.5, fr = pow(1.0 - max(dot(N, Vw), 0.0), 2.2);
    // 몸: 깊은 푸른빛에서 위로 갈수록 옅어지고, 아래쪽에는 꽃밭의 따뜻한 빛이 조금 비침. 둘레는 뒤의 하늘빛에 번짐
    vec3 c = mix(cDeep, cCore, ao * (0.55 + 0.45 * smoothstep(0.1, 0.6, up)));
    c = mix(c, cTop, smoothstep(0.45, 1.0, up) * 0.7 * ao);
    c = mix(c, cWarm, smoothstep(0.4, 0.0, up) * 0.22);
    // 귀: 주황으로 비침. 안쪽(앞을 향한 면)은 더 붉고, 뿌리는 몸빛에 녹아듦
    float ear = clamp(0.5 + (gSkull - gEar) / 0.005, 0.0, 1.0) * smoothstep(0.006, 0.016, q.y) * (1.0 - smoothstep(0.002, 0.006, gEar));
    vec3 nh = n * uHead;
    c = mix(c, mix(cEar, cEarIn, smoothstep(0.25, 0.9, nh.z) * 0.8 * smoothstep(0.039, 0.022, q.y)), ear);
    // 눈과 코
    vec2 ex = vec2(abs(q.x) - 0.0108, q.y - 0.0026) / vec2(0.0037, 0.0043 * uBlink + 0.0004);
    float eye = (1.0 - smoothstep(0.75, 1.05, length(ex))) * step(0.008, q.z);
    c = mix(c, cEye, eye);
    c = mix(c, vec3(1.0), eye * (1.0 - smoothstep(0.0006, 0.0012, length(q.xy - vec2(sign(q.x) * 0.0108 - 0.0011, 0.004)))) * 0.9 * step(0.5, uBlink));
    c = mix(c, cNose, (1.0 - smoothstep(0.7, 1.1, length((q.xy - vec2(0.0, -0.0046)) / vec2(0.0024, 0.0017)))) * step(0.021, q.z));
    c = mix(c, cRim, fr * (0.62 - 0.25 * ear));
    vec4 clip = uProj * viewMatrix * modelMatrix * vec4(p, 1.0);
    gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
    gl_FragColor = vec4(c * a, a);
    #ifdef MAIN
      // 매장 그림에 바로 그릴 때: 화면 색으로 바꾸고, 가상 공간의 그림과 같은 입자를 얹음
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(vec3(gl_FragCoord.xy, fract(uTime) * 61.0), vec3(127.1, 311.7, 74.7))) * 43758.5453) - 0.5) * 0.04;
      gl_FragColor = vec4(gl_FragColor.rgb * a * uA, a * uA);
    #endif
  }`;

const SIZE = 1.0; // 고양이의 크기 (1 = 귀 끝까지 14cm)
// g: 가상 공간의 흐린 그림에 들어가는 고양이(빛에 번진 둘레가 됨), front: 매장 그림에 바로 그리는 또렷한 고양이와 발밑 그늘. 둘을 겹쳐, 형태는 또렷하고 둘레는 번지게 함
export function createCat({ proj, uPx, uTime }) {
  const joints = Array.from({ length: J }, () => V());
  const balls = Array.from({ length: 7 }, () => new THREE.Vector4()); // 감싸는 공: 0~3 다리 넷 · 4, 5 꼬리의 앞·뒤 절반 · 6 머리와 목
  const headM = new THREE.Matrix3(), m4 = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, "YXZ");
  const uniforms = {
    uJ: { value: joints }, uB: { value: balls }, uHead: { value: headM }, uProj: { value: proj }, uPx, uTime, uBlink: { value: 1 }, uA: { value: 0.82 },
    cCore: { value: lin("#6f95cf") }, cDeep: { value: lin("#4a66ad") }, cTop: { value: lin("#a8c2ea") }, cRim: { value: lin("#f3eaff") }, cWarm: { value: lin("#f2a68f") },
    cEar: { value: lin("#f6814f") }, cEarIn: { value: lin("#e4513f") }, cEye: { value: lin("#a8243f") }, cNose: { value: lin("#f29aa6") },
  };
  const BOUND = new THREE.SphereGeometry(0.18, 20, 12).translate(0, 0.075, -0.02); // 이 공 안에서만 고양이를 찾음
  const g = new THREE.Group(), front = new THREE.Group();
  const soft = new THREE.Mesh(BOUND, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true }));
  const crisp = new THREE.Mesh(BOUND, new THREE.ShaderMaterial({ uniforms, defines: { MAIN: 1 }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false }));
  soft.frustumCulled = crisp.frustumCulled = false;
  soft.renderOrder = 3; crisp.renderOrder = 5;
  // 발밑의 옅은 그늘: 판 위에 서 있다는 것이 읽히게 (판은 매장 그림에 있으므로 그늘도 거기에 그림)
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uK: { value: 1 }, uC: { value: lin("#7d86d6") } }, transparent: true, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uK; uniform vec3 uC; varying vec2 vUv; void main() { vec2 d = (vUv - 0.5) / vec2(0.12, 0.25); float a = 0.3 * uK * exp(-dot(d, d) * 2.4); if (a < 0.004) discard; gl_FragColor = vec4(uC, a);\n#include <colorspace_fragment>\n}",
  }));
  shade.renderOrder = 3.5;
  g.add(soft); front.add(shade, crisp);

  // 두 마디 다리: 뿌리(root)에서 발목(end)까지 닿도록 가운데 관절(mid)을 bend 쪽으로 꺾음. 다리가 모자라면 발목을 당겨 옴
  const ax = V(), pv = V();
  function ik(root, mid, end, a, b, bend) {
    ax.copy(end).sub(root);
    let d = ax.length();
    const max = (a + b) * 0.995;
    if (d > max) { end.copy(root).addScaledVector(ax, max / d); d = max; }
    ax.divideScalar(d || 1);
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
    pv.copy(bend).addScaledVector(ax, -bend.dot(ax)).normalize();
    mid.copy(root).addScaledVector(ax, x).addScaledVector(pv, h);
  }

  const f = V(), u = V(), paw = V(), off = V(), bend = V(), tmp = V(), reach = V();
  // s: vl(몸에 견준 빠르기 m/s) · phase(걸음의 박자) · sit(앉은 정도) · crouch(웅크린 정도) · air(공중에 뜬 정도) · leap(뛰어오른 뒤 지난 정도 0→1)
  //    yaw·pitch(머리가 보는 방향) · t(시간) · bat(앞발을 뻗는 정도) · batTo(뻗는 곳, 고양이 좌표) · batSide(뻗는 발 0 왼·1 오른) · blink
  function pose(s) {
    const v = s.vl ?? s.v, moving = smooth(0.01, 0.07, v) * (1 - s.sit) * (1 - s.air), gal = s.gal ?? smooth(0.15, 0.3, v), ph = s.phase / TAU;
    const sit = s.sit, cr = s.crouch, air = s.air, lp = s.leap;
    // 몸의 기울기와 높이. 달릴 때는 뒷발로 찰 때 앞이 들리고 앞발로 디딜 때 앞이 내려감
    const gait = moving * gal;
    let pitch = gait * 0.16 * Math.cos(TAU * (ph - 0.12)) + air * lerp(0.62, -0.35, smooth(0.15, 0.95, lp));
    let H = 0.064 + moving * 0.002 + gait * 0.006 * Math.sin(TAU * (ph - 0.28));
    let arch = 0.004 + gait * 0.008 * Math.cos(TAU * (ph - 0.92)) - air * 0.006 * Math.sin(Math.PI * lp);
    const half = 0.034 + air * 0.004 * Math.sin(Math.PI * lp); // 뛸 때는 몸이 길게 늘어남
    f.set(0, Math.sin(pitch), Math.cos(pitch)); u.set(0, Math.cos(pitch), -Math.sin(pitch));
    const hip = joints[0], waist = joints[1], chest = joints[2], neck = joints[3], head = joints[4];
    hip.set(0, H, 0).addScaledVector(f, -half); chest.set(0, H, 0).addScaledVector(f, half);
    // 앉기: 엉덩이를 내려놓고 가슴을 세움 / 웅크리기: 가슴을 낮추고 엉덩이를 듦 (뛰기 직전, 엉덩이를 좌우로 씰룩임)
    hip.lerp(tmp.set(0, 0.03, -0.03), sit); chest.lerp(tmp.set(0, 0.075, 0.016), sit);
    hip.lerp(tmp.set(0.0025 * Math.sin(s.t * 14), 0.05, -0.036), cr); chest.lerp(tmp.set(0, 0.04, 0.03), cr);
    arch = lerp(arch, 0.011, sit); arch = lerp(arch, 0.008, cr);
    tmp.copy(chest).sub(hip).normalize();
    waist.copy(hip).add(chest).multiplyScalar(0.5).add(off.set(0, tmp.z, -tmp.y).multiplyScalar(arch));
    // 목과 머리: 보는 쪽으로 목이 조금 따라가고, 달릴 때는 앞으로 뻗음
    const run = moving * gal;
    neck.copy(chest).add(tmp.set(Math.sin(s.yaw) * 0.008, 0.026 - 0.006 * run - 0.008 * cr + 0.006 * Math.max(0, s.pitch), 0.018 + 0.006 * run + 0.004 * cr - 0.008 * sit).applyAxisAngle(XAX, -pitch * 0.6));
    eul.set(-s.pitch - pitch * 0.3, s.yaw, -s.yaw * 0.12 + 0.05 * Math.sin(s.t * 0.9));
    headM.setFromMatrix4(m4.makeRotationFromEuler(eul));
    head.copy(neck).add(tmp.set(0, 0.008, 0.008).applyMatrix3(headM));
    // 다리
    for (let i = 0; i < 4; i++) {
      const b = 5 + i * 4, hind = i > 1, sx = i % 2 ? -1 : 1, root = joints[b], mid = joints[b + 1], ank = joints[b + 2], toe = joints[b + 3];
      root.copy(hind ? hip : chest).add(tmp.set(sx * (hind ? 0.013 : 0.0125), hind ? -0.004 : -0.008, hind ? -0.002 : 0.002));
      // 걸음: 디딘 발은 몸이 나아가는 만큼 뒤로 밀리고, 뗀 발은 들려서 앞으로 나감. 천천히는 대각선끼리(잰걸음), 빠르게는 뒷발 둘 → 앞발 둘(뜀박질)
      const at = [lerp(0, 0.45, gal), lerp(0.5, 0.57, gal), lerp(0.5, 1.0, gal), lerp(0, 0.1, gal)][i], duty = lerp(0.56, 0.4, gal), stride = lerp(0.045, 0.11, gal) * duty;
      const c = (((ph + at) % 1) + 1) % 1;
      let dz, lift = 0;
      if (c < duty) dz = stride * (0.5 - c / duty);
      else { const w = (c - duty) / (1 - duty), e = w * w * (3 - 2 * w); dz = stride * (e - 0.5); lift = Math.sin(Math.PI * w) * lerp(0.008, 0.02, gal); }
      paw.set(sx * (hind ? 0.0145 : 0.013), 0.0092 + lift * moving, (hind ? -0.04 : 0.031) + dz * moving + (hind ? 0.014 : -0.004) * gait); // 달릴 때는 발이 몸 밑으로 모임
      off.set(0, hind ? 0.017 : 0.009, hind ? -0.01 : -0.002);
      if (lift * moving > 0.001) off.z -= (hind ? 0.006 : 0.004) * Math.sin(Math.PI * ((c - duty) / (1 - duty))) * moving; // 뗀 발은 발끝이 처짐
      // 앉기 · 웅크리기
      paw.lerp(tmp.set(sx * (hind ? 0.0175 : 0.011), 0.0092, hind ? 0.002 : 0.024), sit);
      off.lerp(tmp.set(0, hind ? 0.006 : 0.009, hind ? -0.017 : -0.003), sit);
      paw.lerp(tmp.set(sx * (hind ? 0.017 : 0.014), 0.0092, hind ? -0.03 : 0.044), cr);
      // 공중: 오를 때는 앞발을 앞·위로 뻗고 뒷발은 뒤로 끌림, 내려올 때는 앞발이 먼저 바닥을 찾고 뒷발은 몸 밑으로 당겨 옴
      if (air > 0) {
        const down = smooth(0.45, 0.95, lp);
        if (hind) reach.copy(root).addScaledVector(f, lerp(-0.036, 0.012, down)).addScaledVector(u, lerp(-0.026, -0.04, down));
        else reach.copy(root).addScaledVector(f, lerp(0.052, 0.022, down)).addScaledVector(u, lerp(0.012, -0.04, down));
        reach.x = sx * (hind ? 0.014 : 0.01);
        paw.lerp(reach, air);
        off.lerp(tmp.copy(root).sub(reach).normalize().multiplyScalar(hind ? 0.017 : 0.01), air);
      }
      // 앞발 뻗기 (앉아서 나비를 건드림)
      if (!hind && s.bat > 0 && (i === s.batSide)) {
        reach.copy(s.batTo).sub(root).normalize().multiplyScalar(0.046).add(root);
        paw.lerp(reach, s.bat);
        off.lerp(tmp.copy(root).sub(reach).normalize().multiplyScalar(0.01), s.bat);
      }
      toe.copy(paw); ank.copy(paw).add(off);
      // 무릎이 꺾이는 쪽: 앞다리의 팔꿈치는 뒤로, 뒷다리의 무릎은 앞으로(앉으면 바깥으로 벌어짐)
      if (hind) bend.set(sx * (0.25 + 0.45 * sit), 0.1, 1); else bend.set(sx * 0.08, -0.1 + 0.4 * air, -1);
      const before = tmp.copy(ank);
      ik(root, mid, ank, hind ? 0.026 : 0.0215, hind ? 0.026 : 0.0215, bend);
      toe.add(before.sub(ank).negate()); // 발목이 당겨졌으면 발도 함께
    }
    // 꼬리: 서 있을 때는 위로 휘어 살랑이고, 달릴 때는 뒤로 뻗어 물결치고, 앉으면 바닥에 내려 몸 옆으로 감음
    const stand = (1 - sit) * (1 - moving * 0.85) * (1 - air);
    joints[21].copy(hip).add(tmp.set(0, 0.008, -0.02).applyAxisAngle(XAX, -pitch));
    for (let k = 0; k < 7; k++) {
      const elRun = 0.1 + 0.04 * k + 0.13 * Math.sin(s.phase - k * 0.7) * moving + air * (0.5 - 0.18 * k), elStand = 0.35 + 0.95 * Math.sin(k * 0.4) + 0.07 * Math.sin(s.t * 1.9 + k * 0.5), elSit = -0.5 + 0.1 * k + (k > 4 ? 0.3 * Math.max(0, Math.sin(s.t * 2.3)) : 0);
      const el = lerp(lerp(elRun, elStand, stand), elSit, sit) + cr * (0.3 + 0.1 * k);
      const az = lerp(0.24 * Math.sin(s.t * 1.6 + k * 0.5) * (0.3 + 0.7 * stand), 0.8 + 0.36 * k, sit) + cr * 0.3 * Math.sin(s.t * 7 + k * 0.7);
      const pt = joints[22 + k].copy(joints[21 + k]).add(tmp.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(0.0155));
      if (air < 0.5) pt.y = Math.max(pt.y, 0.0058);
    }
    uniforms.uBlink.value = s.blink ?? 1;
    // 감싸는 공: 관절들의 가운데에 놓고, 가장 먼 관절까지의 거리에 살의 두께를 더함
    const wrap = (k, from, to, pad) => {
      tmp.set(0, 0, 0);
      for (let i = from; i <= to; i++) tmp.add(joints[i]);
      tmp.multiplyScalar(1 / (to - from + 1));
      let r = 0;
      for (let i = from; i <= to; i++) r = Math.max(r, tmp.distanceTo(joints[i]));
      balls[k].set(tmp.x, tmp.y, tmp.z, r + pad);
    };
    for (let i = 0; i < 4; i++) wrap(i, 5 + i * 4, 8 + i * 4, i > 1 ? 0.019 : 0.016);
    wrap(4, 21, 25, 0.0115); wrap(5, 25, 28, 0.0105);
    balls[6].set(head.x, head.y, head.z, 0.064);
    const nk = balls[6]; // 목(가슴~머리 사이)까지 덮이게, 가슴 쪽으로 조금 당겨 키움
    tmp.set(nk.x, nk.y, nk.z).lerp(chest, 0.25); nk.set(tmp.x, tmp.y, tmp.z, 0.064 + tmp.distanceTo(head));
  }

  // 움직임: 앞장선 나비(lead, 세계 좌표)를 쫓아 달려가고, 가까워지면 웅크렸다가 뛰어올라 앞발을 뻗고, 내려와서는 앉아서 올려다보다가 다시 쫓음
  // base: 판 윗면의 높이, area: 다닐 수 있는 범위 { x, z0, z1 }, avoid: 비켜 갈 자리(판 위에 놓인 제품)
  const st = { x: 0.2, z: 0, dir: -1.5, v: 0, vs: 0, w: 0, gal: 0, tx: 0.2, tz: 0, going: false, idle: 0, phase: 0, jump: 0, rest: 0, sit: 0, yaw: 0, pitch: 0.2, bat: 0, batSide: 0, crouch: 0, air: 0, leap: 0, t: 0, blink: 1, batTo: V() };
  const local = V();
  function step(lead, dt, t, on, base, area, avoid) {
    // 쫓아갈 자리: 나비의 발밑. 나비가 팔랑거리는 대로 몸이 떨리지 않게, 0.35초쯤 늦게 따라가는 고른 값을 씀
    let tx = lead.x, tz = lead.z;
    const keep = 0.06 + 0.04 * SIZE; // 비켜 갈 자리에서 두는 거리
    if (avoid) { const ax = tx - avoid.x, az = tz - avoid.z, ad = Math.hypot(ax, az) || 1; if (ad < keep + 0.02) { tx = avoid.x + (ax / ad) * (keep + 0.02); tz = avoid.z + (az / ad) * (keep + 0.02); } } // 나비가 제품 위에 떠 있으면 그 곁까지만 감
    tx = clamp(tx, -area.x, area.x); tz = clamp(tz, area.z0, area.z1);
    const kt = 1 - Math.exp(-dt / 0.35);
    st.tx += (tx - st.tx) * kt; st.tz += (tz - st.tz) * kt;
    const dx = st.tx - st.x, dz = st.tz - st.z, far = Math.hypot(dx, dz), ox = st.x, oz = st.z;
    let turn = far > 0.02 ? Math.atan2(dx, dz) - st.dir : 0; // 이미 그 자리에 와 있으면 방향은 따지지 않음
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const jumping = st.jump > 0, flying = jumping && st.jump > 0.26 && st.jump < 0.86;
    // 갈지 말지: 나비가 14cm(앉아 있을 때는 22cm) 넘게 멀어지면 쫓기 시작하고, 발밑(5cm)까지 가면 멈춤. 그 사이에서는 하던 대로 함 (경계에서 가다 서다를 되풀이하며 떨지 않게)
    if (!jumping && (st.going ? far < 0.05 : far > lerp(0.14, 0.22, st.sit))) st.going = !st.going;
    st.idle = st.going || jumping ? 0 : st.idle + dt;
    st.rest -= dt;
    // 앉기: 멈춰 선 지 1.2초가 지나면 앉아서 올려다봄. 다시 쫓기 시작하면 일어나고, 다 일어난 뒤에 움직임
    const wantSit = !jumping && !st.going && st.idle > 1.2;
    st.sit += ((wantSit ? 1 : 0) - st.sit) * Math.min(1, dt * (wantSit ? 4 : 7));
    const free = 1 - smooth(0.1, 0.5, st.sit);
    // 몸을 돌림: 쫓는 동안은 나비 쪽으로(벗어난 만큼 빠르게), 멈춰 있을 때는 나비가 옆으로 70도 넘게 갔을 때만 천천히. 그보다 작은 움직임은 머리만 따라감
    const wWant = flying ? 0 : st.going ? clamp(turn * 6, -6, 6) * free : Math.abs(turn) > 1.2 ? clamp(turn * 2, -2.5, 2.5) * (1 - st.sit) : 0;
    st.w += (wWant - st.w) * Math.min(1, dt * 10);
    st.dir += st.w * dt;
    const want = jumping ? (flying ? 0.14 : 0) : st.going ? clamp(far * 3.2, 0.03, 0.42) * Math.max(0.15, Math.cos(turn)) * free : 0; // 가까워질수록 천천히 — 나비가 계속 움직이면 서지 않고 걸어서 따라감
    st.v += (want - st.v) * Math.min(1, dt * (jumping ? 14 : want > st.v ? 4 : 7));
    st.x = clamp(st.x + Math.sin(st.dir) * st.v * dt, -area.x, area.x);
    st.z = clamp(st.z + Math.cos(st.dir) * st.v * dt, area.z0, area.z1);
    if (avoid) { const ax = st.x - avoid.x, az = st.z - avoid.z, ad = Math.hypot(ax, az); if (ad < keep) { st.x = avoid.x + (ax / (ad || 1)) * keep; st.z = avoid.z + (az / (ad || 1)) * keep; } }
    // 실제로 나아간 빠르기: 발은 이 값만큼 움직임 (막혀서 못 나아가면 발도 헛돌지 않음). 한 프레임씩 튀지 않게 고르게 따라감
    if (dt > 0.001) st.vs += (Math.hypot(st.x - ox, st.z - oz) / dt - st.vs) * Math.min(1, dt * 10);
    // 뛰어오르기: 웅크림(0~0.26) → 공중(0.26~0.86) → 내려앉음(0.86~1). 한 번 뛰고 나면 한동안 쉼
    if (!jumping && on > 0.6 && st.rest <= 0 && !st.going && st.idle > 0.25 && Math.hypot(lead.x - st.x, lead.z - st.z) < 0.09 * SIZE) st.jump = 0.001; // 멈춰서 보고 있다가, 나비가 손 닿는 데로 오면 뜀
    if (st.jump > 0) { st.jump += dt / 0.85; if (st.jump >= 1) { st.jump = 0; st.rest = 2.4; } }
    const j = st.jump;
    st.leap = clamp((j - 0.26) / 0.6);
    st.air = smooth(0.24, 0.32, j) * (1 - smooth(0.8, 0.88, j));
    st.crouch = Math.max(smooth(0, 0.14, j) * (1 - smooth(0.22, 0.3, j)), 0.6 * smooth(0.82, 0.9, j) * (1 - smooth(0.9, 1, j)));
    const lift = j > 0.26 && j < 0.86 ? 0.085 * 4 * st.leap * (1 - st.leap) : 0; // 고양이 좌표에서의 높이
    const vl = st.vs / SIZE; // 고양이의 몸에 견준 빠르기
    st.gal += (smooth(0.15, 0.3, vl) - st.gal) * Math.min(1, dt * 3); // 잰걸음 ↔ 뜀박질은 천천히 넘어감 (빠르기가 오르내릴 때마다 발의 박자가 바뀌어 다리가 허우적거리지 않게)
    st.phase += (TAU * vl * dt) / lerp(0.045, 0.11, st.gal);
    g.position.set(st.x, base + lift * SIZE, st.z);
    g.rotation.y = st.dir;
    g.scale.setScalar(on * SIZE);
    g.visible = on > 0.02;
    front.position.copy(g.position); front.rotation.y = st.dir; front.scale.copy(g.scale); front.visible = g.visible;
    shade.position.y = -lift - 0.0012;
    shade.material.uniforms.uK.value = on * (1 - 0.55 * smooth(0, 0.08, lift));
    // 머리: 나비를 눈으로 좇음 (조금 늦게 따라감)
    local.copy(lead).sub(g.position).divideScalar(SIZE); local.y -= 0.1;
    const lx = local.x * Math.cos(st.dir) - local.z * Math.sin(st.dir), lz = local.x * Math.sin(st.dir) + local.z * Math.cos(st.dir);
    const k = Math.min(1, dt * 6);
    st.yaw += (clamp(Math.atan2(lx, lz), -1.15, 1.15) - st.yaw) * k;
    st.pitch += (clamp(Math.atan2(local.y, Math.hypot(lx, lz) + 0.02), -0.25, 1.05) - st.pitch) * k;
    // 앉아 있을 때 나비가 손 닿는 데 오면 가까운 쪽 앞발을 뻗어 건드림
    const near = st.sit > 0.85 && Math.hypot(lx, lz) < 0.085 && lz > -0.01 ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
    st.bat += (near - st.bat) * Math.min(1, dt * 8);
    if (st.bat < 0.05) st.batSide = lx > 0 ? 0 : 1;
    st.batTo.set(lx, local.y + 0.1, lz);
    st.blink = (t * 0.37) % 1 > 0.965 ? 0.1 : 1;
    st.t = t;
    st.vl = vl;
    pose(st);
  }
  st.vl = 0;
  pose(st);
  return { g, front, pose, step, state: st };
}

// ── 앞발만: 고양이의 앞발이 판의 뒤쪽 가장자리 너머에서 불쑥 솟아, 나비를 노리다가 탁 치고는 도로 숨음 ──
// 팔(어깨 → 팔꿈치 → 손목)과 발(손바닥 덩이 + 발가락 넷)을 고양이 몸과 같은 방식으로 한 덩어리로 그림. 손바닥 쪽에는 분홍 젤리.
// 좌표는 세계 좌표 그대로 (어깨는 판보다 아래, 판에 가려 안 보이는 자리에 둠)
const PAW_FRAG = `
  uniform vec3 uJ[3]; uniform vec3 uP; uniform mat3 uM; uniform mat4 uProj; uniform float uPx, uA, uTime, uK;
  uniform vec3 cCore, cDeep, cTop, cRim, cWarm, cNose;
  varying vec3 vW;
  vec3 gQ; float gPalm;
  const float S = 1.45; // 앞발의 크기 (1 = 손바닥 폭 6.8cm)
  float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  float cone(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
  float ell(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
  float map(vec3 p) {
    float d = smin(cone(p, uJ[0], uJ[1], 0.026 * S, 0.023 * S), cone(p, uJ[1], uJ[2], 0.023 * S, 0.021 * S), 0.012 * S); // 팔
    vec3 q = (p - uP) * uM / S; gQ = q;                                                                   // 발의 좌표: z 는 발끝 쪽, -y 는 손바닥 쪽
    float h = ell(q, vec3(0.034, 0.021, 0.034));
    for (int i = 0; i < 4; i++) { float x = -0.0255 + 0.017 * float(i), z = 0.027 + (i == 1 || i == 2 ? 0.008 : 0.0); h = smin(h, length(q - vec3(x, -0.002, z)) - 0.0128, 0.007); } // 발가락 넷
    gPalm = h;
    return smin(d, h * S, 0.014 * S);
  }
  void main() {
    vec3 ro = cameraPosition, rd = normalize(vW - ro);
    float t = length(vW - ro), tEnd = t + 0.9, mn = 1e3, tm = t; bool hit = false;
    for (int i = 0; i < 64; i++) {
      vec3 p = ro + rd * t;
      float b = min(cone(p, uJ[0], uJ[2], 0.08 * S, 0.06 * S), length(p - uP) - 0.075 * S); // 싼 어림: 이 안에 들어온 화소만 제대로 빚음
      if (b > 0.004) { t += b; if (t > tEnd) break; continue; }
      float d = map(p), r = d / t;
      if (r < mn) { mn = r; tm = t; }
      if (d < max(0.0002, 0.3 * t / uPx)) { hit = true; break; }
      t += d * 0.9;
      if (t > tEnd) break;
    }
    float a = hit ? 1.0 : clamp(1.0 - mn * uPx, 0.0, 1.0) * 0.85;
    if (a < 0.02) discard;
    if (!hit) t = tm;
    vec3 p = ro + rd * t;
    const vec2 e = vec2(1.0, -1.0) * 0.0009;
    vec3 n = normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
    float ao = clamp(0.5 * (map(p + n * 0.008) / 0.008 + map(p + n * 0.02) / 0.02), 0.0, 1.0);
    map(p);
    vec3 q = gQ, nq = n * uM, V = -rd;
    float up = n.y * 0.5 + 0.5, fr = pow(1.0 - max(dot(n, V), 0.0), 2.2);
    vec3 c = mix(cDeep, cCore, ao * (0.55 + 0.45 * smoothstep(0.1, 0.6, up)));
    c = mix(c, cTop, smoothstep(0.45, 1.0, up) * 0.7 * ao);
    c = mix(c, cWarm, smoothstep(0.4, 0.0, up) * 0.22);
    // 분홍 젤리: 손바닥 쪽 면에만 — 가운데 큰 것 하나와 발가락마다 하나씩
    float bean = 1.0 - smoothstep(0.8, 1.1, length((q.xz - vec2(0.0, -0.004)) / vec2(0.017, 0.013)));
    for (int i = 0; i < 4; i++) { float x = -0.0255 + 0.017 * float(i), z = 0.03 + (i == 1 || i == 2 ? 0.008 : 0.0); bean = max(bean, 1.0 - smoothstep(0.8, 1.15, length(q.xz - vec2(x, z)) / 0.0068)); }
    c = mix(c, cNose, bean * smoothstep(0.25, 0.6, -nq.y) * step(gPalm, 0.004));
    c = mix(c, cRim, fr * 0.6);
    vec4 clip = uProj * viewMatrix * vec4(p, 1.0);
    gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
    gl_FragColor = vec4(c * a, a);
    #ifdef MAIN
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(vec3(gl_FragCoord.xy, fract(uTime) * 61.0), vec3(127.1, 311.7, 74.7))) * 43758.5453) - 0.5) * 0.04;
      gl_FragColor = vec4(gl_FragColor.rgb * a * uA, a * uA);
    #endif
  }`;

export function createPaw({ proj, uPx, uTime }) {
  const J = [V(), V(), V()], P = V(), M = new THREE.Matrix3();
  const uniforms = {
    uJ: { value: J }, uP: { value: P }, uM: { value: M }, uProj: { value: proj }, uPx, uTime, uA: { value: 0.86 }, uK: { value: 1 },
    cCore: { value: lin("#6f95cf") }, cDeep: { value: lin("#4a66ad") }, cTop: { value: lin("#a8c2ea") }, cRim: { value: lin("#f3eaff") }, cWarm: { value: lin("#f2a68f") }, cNose: { value: lin("#f5a6b4") },
  };
  const VERT_W = "varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }";
  const BOUND = new THREE.SphereGeometry(0.36, 20, 12);
  const soft = new THREE.Mesh(BOUND, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT_W, fragmentShader: PAW_FRAG, transparent: true, premultipliedAlpha: true }));
  const front = new THREE.Mesh(BOUND, new THREE.ShaderMaterial({ uniforms, defines: { MAIN: 1 }, vertexShader: VERT_W, fragmentShader: PAW_FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false }));
  soft.frustumCulled = front.frustumCulled = false;
  soft.renderOrder = 3; front.renderOrder = 5;
  soft.visible = front.visible = false;

  const ax = V(), pv = V(), bend = V(0, 0.25, -1), f = V(), n = V(), x = V(), hint = V(), tmp = V(), rdy = V(), hid = V();
  const st = { mode: "wait", tm: 1.2, x: 0.1, strikes: 0, hit: false, from: V(), to: V(), aim: V(), paw: V(), k: 0 };
  const ARM = 0.28, WRIST = 0.03 * 1.45; // 위팔·아래팔의 길이, 발의 가운데에서 손목까지
  const smoother = (v) => v * v * (3 - 2 * v);
  // lead: 노리는 나비의 자리, on: 가상 공간이 켜진 정도, base: 판 윗면의 높이, edgeZ: 판의 뒤쪽 가장자리(앞발이 솟는 자리)
  // 돌려주는 값: 방금 탁 쳤으면 true (나비가 놀라 달아나게)
  function step(lead, dt, t, on, base, edgeZ) {
    st.hit = false;
    st.tm -= dt;
    const root = J[0].set(st.x, base - 0.22, edgeZ - 0.12);                 // 어깨: 판 아래, 뒤쪽 (판에 가려 안 보임)
    const hidden = hid.set(st.x, base - 0.18, edgeZ - 0.08);
    const ready = rdy.set(st.x + 0.03 * Math.sin(t * 2.1), base + 0.22, edgeZ - 0.01); // 노리는 자세: 가장자리 위로 치켜든 발
    if (on < 0.5 && st.mode !== "wait" && st.mode !== "drop") { st.mode = "drop"; st.tm = 0.42; st.from.copy(st.paw); }
    if (st.mode === "wait") {
      st.paw.copy(hidden); st.k = 0;
      if (st.tm <= 0 && on > 0.7) { st.mode = "rise"; st.tm = 0.24; st.x = clamp(lead.x - 0.05 + 0.07 * Math.sin(t * 7.3), -0.34, 0.34); st.strikes = 1 + (Math.sin(t * 3.7) > 0 ? 1 : 0); st.from.copy(hidden).setX(st.x); }
    } else if (st.mode === "rise") {                                       // 불쑥 솟음 (조금 지나쳤다가 제자리로)
      const u = 1 - clamp(st.tm / 0.24), e = 1 - Math.pow(1 - u, 3) + 0.25 * Math.sin(Math.PI * u) * (1 - u);
      st.paw.lerpVectors(st.from, ready, e); st.k = smoother(clamp(u * 2));
      if (st.tm <= 0) { st.mode = "aim"; st.tm = 0.42 + 0.3 * (0.5 + 0.5 * Math.sin(t * 5.1)); }
    } else if (st.mode === "aim") {                                        // 나비를 따라 좌우로 움찔거리며 노림
      st.x += (clamp(lead.x - 0.05, -0.34, 0.34) - st.x) * Math.min(1, dt * 2.5);
      st.paw.copy(ready); st.paw.x += 0.012 * Math.sin(t * 17); st.paw.y += 0.008 * Math.sin(t * 23);
      st.k = 1;
      if (st.tm <= 0) { st.mode = "strike"; st.tm = 0.12; st.from.copy(st.paw); st.to.copy(lead).sub(root); if (st.to.length() > ARM * 1.9) st.to.setLength(ARM * 1.9); st.to.add(root); st.to.y = Math.max(st.to.y, base + 0.03); }
    } else if (st.mode === "strike") {                                     // 탁!
      const u = 1 - clamp(st.tm / 0.12);
      st.paw.lerpVectors(st.from, st.to, u * u);
      if (st.tm <= 0) { st.mode = "hold"; st.tm = 0.16; st.hit = true; }
    } else if (st.mode === "hold") {                                       // 친 자리에서 잠깐 머묾
      st.paw.copy(st.to); st.paw.y -= 0.01 * Math.sin(Math.PI * clamp(st.tm / 0.16));
      if (st.tm <= 0) { st.strikes--; st.from.copy(st.paw); if (st.strikes > 0) { st.mode = "back"; st.tm = 0.22; } else { st.mode = "drop"; st.tm = 0.42; } }
    } else if (st.mode === "back") {                                       // 다시 치켜듦
      const u = smoother(1 - clamp(st.tm / 0.22));
      st.paw.lerpVectors(st.from, ready, u);
      if (st.tm <= 0) { st.mode = "aim"; st.tm = 0.3; }
    } else {                                                                // 도로 숨음
      const u = 1 - clamp(st.tm / 0.42);                                   // 먼저 가장자리 위로 거둬들인 다음 아래로 내림 (곧장 내리면 판 위의 제품을 스치고 지나감)
      if (u < 0.45) st.paw.lerpVectors(st.from, ready, smoother(u / 0.45)); else st.paw.lerpVectors(ready, hidden, Math.pow((u - 0.45) / 0.55, 2));
      st.k = 1;
      if (st.tm <= 0) { st.mode = "wait"; st.tm = 1.1 + 1.6 * (0.5 + 0.5 * Math.sin(t * 2.9)); }
    }
    // 발의 방향: 치켜들었을 때는 발끝이 위, 손바닥(젤리)이 보는 사람 쪽 / 칠 때는 발끝이 나비 쪽, 손바닥이 아래로
    const strike = st.mode === "strike" ? 1 - clamp(st.tm / 0.12) : st.mode === "hold" ? 1 : st.mode === "back" ? clamp(st.tm / 0.22) : 0;
    f.set(0.0, 0.94, 0.34).lerp(tmp.copy(st.to).sub(ready).normalize(), strike * 0.85).normalize();
    hint.set(0, 0.1, 1).lerp(tmp.set(0, -1, 0.35), strike).normalize();
    n.copy(hint).addScaledVector(f, -hint.dot(f)).normalize();   // 손바닥이 향하는 쪽
    x.crossVectors(f, n).normalize();                            // 발의 좌표축: x, y(= 손등 쪽 = -n), z(= 발끝 쪽 = f)
    M.set(x.x, -n.x, f.x, x.y, -n.y, f.y, x.z, -n.z, f.z);
    P.copy(st.paw);
    J[2].copy(P).addScaledVector(f, -WRIST);                     // 손목
    // 팔꿈치: 어깨에서 손목까지 닿도록 뒤쪽으로 꺾음
    ax.copy(J[2]).sub(root);
    let d = ax.length();
    const max = ARM * 2 * 0.995;
    if (d > max) { J[2].copy(root).addScaledVector(ax, max / d); P.copy(J[2]).addScaledVector(f, WRIST); d = max; }
    ax.divideScalar(d || 1);
    pv.copy(bend).addScaledVector(ax, -bend.dot(ax)).normalize();
    J[1].copy(root).addScaledVector(ax, d / 2).addScaledVector(pv, Math.sqrt(Math.max(0, ARM * ARM - (d * d) / 4)));
    const k = on * st.k;
    uniforms.uK.value = 1; // (크기는 그대로, 나타나고 숨는 것은 판 뒤에서 솟는 움직임으로)
    soft.visible = front.visible = k > 0.02 && st.mode !== "wait";
    soft.position.copy(root).lerp(P, 0.5); front.position.copy(soft.position);
    return st.hit;
  }
  return { soft, front, step, state: st };
}

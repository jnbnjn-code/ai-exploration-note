// P3 — 세 가지 행동에 따라 일어나는 가상의 변화: 공 뒤에 번지는 아주 연한 연두빛(참고 그림 — 민트에서 연노랑으로 살짝만 넘어가는, 거의 단색인 옅은 번짐).
// 손·공의 움직임은 p3.js 가 정하고, 여기서는 공의 자리만 받아 그 뒤에 그립니다. 색·연하기·흐림은 셋이 같고, 움직이는 방식만 다릅니다.
//   lift  들어 올리다   → 늘어남: 놓였던 자리에서 공까지 빛이 길게 이어짐. 드는 만큼 길어지고, 내려놓는 만큼 짧아짐
//   shake 흔들다        → 통통: 빛이 공을 따라다니며, 흔드는 방향이 바뀔 때마다 통 하고 부풀었다 되돌아옴
//   toss  튕겨 올리다   → 팡: 튕겨 올리는 순간 그 자리에서 둥근 빛이 한 번 퍼져 나가고 서서히 사라짐
import * as THREE from "three";

const SIZE = 64; // 그리는 판의 한 변(cm)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export function makeFx(mode, { scene, camera, rb, still }) {
  const U = {
    uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, // 빛의 줄기: 시작과 끝(cm). 같으면 둥근 빛
    uR: { value: 4.4 }, uAmp: { value: 0.5 },                               // 줄기의 굵기(번지는 반지름) · 진하기
    uBurst: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] }, // 퍼져 나가는 둥근 빛: 자리 · 반지름 · 진하기
    uT: { value: 0 }, uPx: { value: 1 },
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform vec2 uA, uB; uniform float uR, uAmp, uT, uPx; uniform vec4 uBurst[2]; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = (vUv - 0.5) * ${SIZE.toFixed(1)};
        vec2 q = p + (vec2(vn(p * 0.09 + vec2(uT * 0.10, 0.0)), vn(p * 0.09 + vec2(4.2, uT * 0.09))) - 0.5) * 1.6;   // 가장자리가 아주 천천히 일렁임
        vec2 ab = uB - uA; float l2 = dot(ab, ab), t = l2 > 0.01 ? clamp(dot(q - uA, ab) / l2, 0.0, 1.0) : 1.0;
        float d = length(q - (uA + ab * t));
        float a = uAmp * exp(-d * d / (uR * uR)) * mix(0.45, 1.0, t);                                                // 공 쪽이 조금 더 짙고, 놓였던 자리 쪽으로 옅어짐
        for (int i = 0; i < 2; i++) {
          float bd = length(p - uBurst[i].xy), R = uBurst[i].z;
          a += uBurst[i].w * (0.65 * exp(-bd * bd / (R * R)) + 0.45 * exp(-pow((bd - R * 0.9) / (R * 0.28), 2.0)));   // 속은 옅게 차 있고 테두리가 살짝 더 짙은 둥근 빛
        }
        a = min(a, 0.70);
        float g = clamp(p.y / 26.0 + 0.45 + (vn(q * 0.05 + uT * 0.04) - 0.5) * 0.5, 0.0, 1.0);
        vec3 col = mix(vec3(0.52, 0.90, 0.70), vec3(0.74, 0.92, 0.46), g);                                           // 민트 → 연두(거의 한 색)
        a *= 1.0 + (hash(floor(gl_FragCoord.xy / max(1.0, uPx * 0.75))) - 0.5) * 0.12;                               // 아주 옅은 입자
        gl_FragColor = vec4(col, a);
      }`,
  }));
  quad.frustumCulled = false; scene.add(quad);
  const view = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), o = new THREE.Vector3();
  // 판을 center 뒤에 세우고, 공이 그 자리에서 화면 위로 얼마나 옮겨졌는지(cm) 돌려줌
  const place = (center, ball) => {
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    view.copy(center).sub(camera.position).normalize();
    quad.position.copy(center).addScaledVector(view, 12); quad.quaternion.copy(camera.quaternion); // 손보다 뒤에: 손과 공이 그 앞을 가림
    o.copy(ball).sub(center);
    return [o.dot(right), o.dot(up)];
  };
  let update;

  if (mode === "lift") {
    const tip = [0, 0];
    update = (t, dt, ball, { rest }) => {
      const [x, y] = place(rest, ball), k = still ? 1 : 1 - Math.exp(-14 * dt); // 드는 대로·내리는 대로 바로 따라감
      tip[0] += (x - tip[0]) * k; tip[1] += (y - tip[1]) * k;
      const h = clamp(Math.hypot(tip[0], tip[1]) / 17);
      U.uA.value.set(0, 0); U.uB.value.set(tip[0], tip[1]);
      U.uR.value = 6.0 + 1.2 * h; U.uAmp.value = 0.47 + 0.16 * h; U.uT.value = t;
    };
  } else if (mode === "shake") {
    const c = [0, 0, 0, 0]; let s = 1, sv = 0, lastX = null, lastV = 0;
    update = (t, dt, ball, { rest }) => {
      const [x, y] = place(rest, ball);
      if (!still) {
        // 자리: 공을 조금 크게, 살짝 늦게 따라감
        const w = 13, z = 0.55, tx = x * 1.5, ty = y * 1.5;
        c[2] += (w * w * (tx - c[0]) - 2 * z * w * c[2]) * dt; c[3] += (w * w * (ty - c[1]) - 2 * z * w * c[3]) * dt;
        c[0] += c[2] * dt; c[1] += c[3] * dt;
        // 크기: 흔드는 방향이 바뀌는 순간마다 통 하고 부풀었다가 탄력 있게 되돌아옴
        const vx = lastX === null ? 0 : (x - lastX) / dt; lastX = x;
        if (vx * lastV < 0) sv += 5.5;
        if (vx !== 0) lastV = vx;
        const ws = 15, zs = 0.24;
        sv += (ws * ws * (1 - s) - 2 * zs * ws * sv) * dt; s += sv * dt;
      }
      U.uA.value.set(c[0], c[1]); U.uB.value.set(c[0], c[1]);
      U.uR.value = 8.6 * clamp(s, 0.6, 1.8); U.uAmp.value = 0.52 + 0.11 * clamp(s - 1, -1, 1); U.uT.value = t;
    };
  } else {
    const base = new THREE.Vector3(), age = [9, 9]; let lastAir = 0, bi = 0;
    update = (t, dt, ball, { air }) => {
      base.copy(ball); base.y -= air; // 손바닥 위의 자리(튕겨 올리는 자리)
      place(base, ball);
      if (still) age[0] = 0.3;
      else { if (lastAir <= 0 && air > 0) { age[bi] = 0; bi = 1 - bi; } lastAir = air; age[0] += dt; age[1] += dt; }
      U.uBurst.value.forEach((b, i) => {
        const e = clamp(age[i] / 0.55), out = 1 - Math.pow(1 - e, 3), f = clamp(age[i] / 1.7); // 팡 하고 빠르게 퍼진 뒤, 서서히 사라짐
        b.set(0, 0, rb * 1.1 + 6.8 * out, 0.56 * Math.pow(1 - f, 1.6));
      });
      U.uA.value.set(0, 0); U.uB.value.set(0, 0); U.uR.value = 4.1; U.uAmp.value = 0.30; U.uT.value = t; // 손바닥에는 옅은 빛이 늘 남아 있음
    };
  }
  return { update, resize(w, h, dpr) { U.uPx.value = dpr; } };
}

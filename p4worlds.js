// P4 의 가상 세계 두 개 (p4-poc 의 15-A · 03-B 를 매장에 옮겨 놓은 것)
//   제품 A → 반짝임으로 이루어진 야생마가 매장 안쪽을 달림 (horse.js)
//   제품 B → 매장 안쪽을 가득 채운 거대한 천이 드리워 펄럭임 (silk.js)
// 둘 다 매장의 '안쪽만' 어두운 무대로 바뀐 자리에서 보임. 무대의 벽·천장·바닥과 경계가 조각으로 풀리는 방식은 이전 World A 의 것을 그대로 씀(store3d.js 가 넘겨줌).
// 입력은 손이 든 제품: 화면에서의 자리(-1~1)와 그 빠르기 — PoC 에서 마우스가 하던 일을 그대로 대신함.
import * as THREE from "three";
import { createHorse } from "./horse.js?v=1204b1";
import { createSilk } from "./silk.js?v=1202w1";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);

// 말이 달리는 길(매장 안쪽을 도는 납작한 타원)과 크기 — 15a-store.js 의 값에서 길만 안쪽으로 옮김
const PATH = { cx: 0, cz: -7.7, rx: 2.9, rz: 2.3 };
const SCALE = 1.6 / 150, DMAX = 0.58, STRIDE = 3.4;
// 천: 03b 의 치수(폭 60)를 매장에 맞게 줄여 안쪽에 놓음. 윗단은 천장 언저리, 아랫단은 진열 판보다 조금 위
const SILK = { s: 0.30, x: 0, y: -0.6, z: -8.8 };   // 압도적으로 큰 천(참고 사진): 방보다 크게 키워 멀리·높이 걸어, 화면 양옆과 위로 넘치고 머리 위를 덮음(이전 0.15 / -5.9)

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
  // ── 제품 A 의 무대: 바람 부는 초원(참고 그림 — 흐린 하늘, 완만한 언덕, 바람에 쓸려 흩날리는 풀. 사진보다는 흐릿한 그림에 가까운 결).
  // 방의 벽·천장·바닥 면에 그리지만 색은 면의 자리가 아니라 '보는 방향'으로 정함 → 방 안쪽이 통째로 트인 들판으로 보임.
  // 바탕은 미리 그려 둔 그림 한 장(assets/meadow/wind.jpg)이고, 그 위에 바람 방향으로 흐르는 풀결·지나가는 돌풍·흐르는 구름·필름 입자·말 아래 그늘을 실시간으로 얹음
  const meadowTex = new THREE.TextureLoader().load("assets/meadow/wind.jpg");
  meadowTex.colorSpace = THREE.SRGBColorSpace; meadowTex.wrapS = THREE.MirroredRepeatWrapping; meadowTex.wrapT = THREE.ClampToEdgeWrapping;
  meadowTex.minFilter = THREE.LinearMipmapLinearFilter; meadowTex.anisotropy = 4;
  // 초원이 보이는 '창': 방 안쪽 전체가 아니라 말 둘레만 열리고, 말을 따라 움직이며 손이 빠를수록 넓어짐. 가장자리는 작은 점으로 부서져 흩어짐
  // uBlob = 창의 가운데(보는 쪽 기준 기울기 x, y) · 세로 반지름 · 손의 세기 / uCell = 글자 한 칸의 크기(말의 반짝임과 같은 칸)
  const EU = { uBlob: { value: new THREE.Vector4(0, 0, 0, 0) }, uRes: { value: new THREE.Vector2(1, 1) }, uTan: { value: new THREE.Vector2(1, 1) }, uCell: { value: 10 } };
  const MEADOW = { span: 1.745, horizon: 0.53 };   // span: 그림 가로가 차지하는 시야(rad, 100도) / horizon: 그림에서 들판이 끝나는 높이(아래에서부터의 비율)
  const meadowMat = new THREE.ShaderMaterial({
    uniforms: { ...U, ...EU, tM: { value: meadowTex }, uGrade: { value: 0.9 } }, vertexShader: A_VERT, side: THREE.DoubleSide,
    fragmentShader: `
      ${A_HEAD}
      uniform vec4 uSpot, uBlob; uniform sampler2D tM; uniform float uGrade, uCell; uniform vec2 uRes, uTan;
      float nL(vec2 p) { return textureLod(tN, p, 0.0).a; }
      const float HZ = ${MEADOW.horizon.toFixed(3)};
      const vec2 WD = vec2(0.981, 0.196);                                                     // 그림 속 풀결의 방향(왼쪽 아래 → 오른쪽 위로 비스듬히)
      float nA(vec2 p) { return texture2D(tN, p).a; }
      vec3 smearTex(vec2 uv, float r) { return (texture2D(tM, uv - WD * r).rgb + texture2D(tM, uv).rgb * 1.4 + texture2D(tM, uv + WD * r).rgb) / 3.4; }   // 결을 따라 한 번 더 문질러 흐릿하게
      void main() {
        vec3 ro = cameraPosition, d = normalize(vW - ro);
        float T = uTime, zf = max(-d.z, 0.05), ty = d.y / zf;
        // 창의 안쪽인 정도 k (0 = 가장자리 밖, 1 = 온전한 초원). 글자 칸마다 한 값으로 정해, 가장자리가 칸 단위로 부서짐
        vec2 cell = floor(gl_FragCoord.xy / uCell), ft = ((cell + 0.5) * uCell / uRes * 2.0 - 1.0) * uTan;
        vec2 bq = (ft - uBlob.xy) / (max(uBlob.z, 0.001) * vec2(1.5, 1.0));
        float wob = (nL(ft * 0.55 + vec2(T * 0.035, -T * 0.02)) - 0.5) * 0.55 + (nL(ft * 1.9 - vec2(T * 0.08, 0.3)) - 0.5) * 0.22;   // 가장자리가 반듯한 타원이 아니라 천천히 일렁임
        float bl = length(bq), rim = smoothstep(0.45, 0.85, bl);                               // rim: 테두리에 가까운 정도. 가운데(말이 있는 자리)는 일렁이지도 부서지지도 않음
        float k = min(clamp((1.0 - bl + wob * rim) / 0.30, 0.0, 1.0), clamp((reveal(vW) - 0.2) / 1.2, 0.0, 1.0)) * step(0.002, uBlob.z);
        if (k <= 0.0) discard;
        float ch = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), ch2 = fract(ch * 57.31);
        float er = k + (nL(cell * 0.017 + vec2(-T * 0.07, T * 0.03)) - 0.5) * 0.35 * (1.0 - k * k);           // 부서지는 자리가 흘러 다님
        // 온전한 면의 끝은 칸 단위가 아니라 화소 단위로 정해 네모난 계단이 생기지 않게 하고, 그 끝은 고운 점으로 성기게 풀림
        vec2 fp = (gl_FragCoord.xy / uRes * 2.0 - 1.0) * uTan; float pl = length((fp - uBlob.xy) / (max(uBlob.z, 0.001) * vec2(1.5, 1.0)));
        float pw = (nL(fp * 0.55 + vec2(T * 0.035, -T * 0.02)) - 0.5) * 0.55 + (nL(fp * 1.9 - vec2(T * 0.08, 0.3)) - 0.5) * 0.22;
        float kp = min(clamp((1.0 - pl + pw * smoothstep(0.45, 0.85, pl)) / 0.30, 0.0, 1.0), k + 0.25);
        float glyphOnly = 1.0 - step(0.62, kp + (h3(vec3(floor(gl_FragCoord.xy / 2.0), 3.7)) - 0.5) * 0.30 * (1.0 - kp * kp));                         // 안쪽일수록 온전한 칸, 가장자리로 갈수록 글자 모양만 남은 칸
        if (glyphOnly > 0.5) {
          if (ch2 > er * 1.35 + 0.05) discard;                                                 // 더 바깥은 칸이 하나둘 비어 감
          float tw = pow(0.5 + 0.5 * sin(T * (1.2 + 4.0 * ch2) + ch * 40.0), 2.0);          // 말의 반짝임과 같은 빠르기로 깜빡임
          vec2 gq = fract(gl_FragCoord.xy / uCell) - 0.5;
          if (length(gq) > (0.16 + 0.20 * ch) * (0.55 + 0.45 * tw) * (0.6 + 0.6 * er)) discard;   // 칸마다 작은 둥근 점 하나(바깥으로 갈수록 더 작게)
        }
        // 보는 방향 → 그림의 자리. 가로는 각도로(넓은 창에서도 가장자리가 늘어지지 않게), 세로는 가운데와 같은 비율로
        vec2 uv = vec2(0.5 + atan(d.x, zf) / ${MEADOW.span.toFixed(3)}, HZ + ty / ${(MEADOW.span / 1.5).toFixed(4)});
        float low = smoothstep(HZ + 0.015, HZ - 0.10, uv.y), near = smoothstep(HZ, 0.0, uv.y);   // 들판인 정도 / 앞쪽(아래)인 정도
        // 구름: 하늘에서만 아주 천천히 흘러 모양이 바뀜
        float skyM = smoothstep(HZ + 0.15, HZ + 0.24, uv.y);
        uv += vec2(nA(vec2(uv.x * 0.6 - T * 0.008, uv.y * 0.8)) - 0.5, (nA(vec2(uv.x * 0.7 + 0.4, uv.y * 0.9 - T * 0.006)) - 0.5) * 0.4) * 0.035 * skyM;
        // 돌풍: 넓은 물결이 바람 방향으로 들판을 지나가며 풀을 눕힘(그 자리의 풀결이 더 밀리고 밝게 뒤집힘)
        float gust = nA(vec2(dot(uv, WD) * 0.55 - T * 0.050, dot(uv, vec2(-WD.y, WD.x)) * 1.3 + 0.2));
        float gust2 = nA(vec2(dot(uv, WD) * 1.5 - T * 0.105, dot(uv, vec2(-WD.y, WD.x)) * 3.4 + 0.6));
        vec2 guv = uv + WD * ((gust - 0.5) * 0.030 + (gust2 - 0.5) * 0.012) * low * (0.35 + 0.65 * near);
        // 풀결의 흐름: 그림을 바람 방향으로 계속 밀어 보내되, 두 장을 반 박자 어긋나게 번갈아 겹쳐 끊김 없이 이어지게 함. 앞쪽일수록 빠르게
        float ph = T * 0.42 + nA(uv * 1.7) * 0.9, p1 = fract(ph), p2 = fract(ph + 0.5);
        float reach = (0.012 + 0.058 * near) * low, blurR = (0.0025 + 0.0075 * near) * low + 0.0008;
        vec3 c = mix(smearTex(guv - WD * reach * (p1 - 0.5), blurR), smearTex(guv - WD * reach * (p2 - 0.5), blurR), abs(2.0 * p1 - 1.0));
        c *= 1.0 + ((gust - 0.5) * 0.34 + (gust2 - 0.5) * 0.16) * low;                          // 돌풍이 지나는 자리는 풀이 누워 밝아지고, 그 사이는 어두워짐
        c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), 0.06) * uGrade;                           // 살짝 빛바랜 색, 노출은 조금 낮게(흰 반짝임이 묻히지 않게)
        if (d.y < 0.0) { float t = -ro.y / d.y; vec2 s = (ro.xz + d.xz * t - uSpot.xy) / vec2(1.3, 0.55); c *= 1.0 - 0.24 * exp(-dot(s, s)); }   // 말 아래 옅은 그늘
        c += (h3(vec3(floor(gl_FragCoord.xy / 1.5), fract(T * 0.5) * 61.0)) - 0.5) * 0.085 * (0.25 + c.g);   // 굵은 필름 입자(참고 그림의 거친 결)
        c = max(c, 0.0) * mix(1.0, 0.86, glyphOnly);                                           // 글자만 남은 칸은 조금 짙게(종이 위에서도 읽히게)
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  // 가장자리에서 떨어져 나와 흩어지는 점: 초원의 색을 띤 작은 점이 창의 테두리에서 나와 바깥으로 밀리며 테두리를 따라 돎(말의 반짝임이 몸에서 떨어져 흐르는 것과 같은 식).
  // 자리는 보는 쪽 기준 기울기(x, y)로 계산하고, 말의 반짝임과 같은 칸에 맞춰 그림
  const EDGE_N = 1100, eP = new Float32Array(EDGE_N * 3), eV = new Float32Array(EDGE_N * 2), eA = new Float32Array(EDGE_N), eAge = new Float32Array(EDGE_N), eLife = new Float32Array(EDGE_N).fill(0), eWait = new Float32Array(EDGE_N), eSeed = new Float32Array(EDGE_N);
  for (let i = 0; i < EDGE_N; i++) { eWait[i] = Math.random() * 1.6; eSeed[i] = Math.random(); }
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute("position", new THREE.BufferAttribute(eP, 3).setUsage(THREE.DynamicDrawUsage));
  edgeGeo.setAttribute("aA", new THREE.BufferAttribute(eA, 1).setUsage(THREE.DynamicDrawUsage));
  const edgePoints = new THREE.Points(edgeGeo, new THREE.ShaderMaterial({
    uniforms: { ...EU, uTime: A_UNI.uTime, tM: { value: meadowTex }, uGrade: meadowMat.uniforms.uGrade },
    depthFunc: THREE.AlwaysDepth, depthWrite: true,
    vertexShader: `uniform vec2 uTan; uniform float uCell, uTime; attribute float aA; varying float vA; varying vec2 vT;
      void main() {
        float h = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453), h2 = fract(h * 57.31);
        vA = aA * (0.5 + 0.5 * pow(0.5 + 0.5 * sin(uTime * (1.2 + 4.0 * h2) + h * 40.0), 2.0));   // 말의 반짝임과 같은 빠르기로 깜빡임
        vT = position.xy;
        gl_Position = aA > 0.0 ? vec4(position.xy / uTan, 0.988, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);   // 깊이는 8m 쯤: 손·제품·앞쪽 진열이 그 앞을 가림
        gl_PointSize = uCell * (0.22 + 0.30 * h) * (0.5 + 0.5 * vA);                               // 아주 작은 점(글자 한 칸의 절반 안팎), 사라질수록 더 작게
      }`,
    fragmentShader: `uniform sampler2D tM; uniform float uGrade; varying float vA; varying vec2 vT;
      void main() {
        if (length(gl_PointCoord - 0.5) > 0.5 || vA < 0.08) discard;
        vec3 c = textureLod(tM, vec2(0.5 + atan(vT.x) / ${MEADOW.span.toFixed(3)}, ${MEADOW.horizon.toFixed(3)} + vT.y / ${(MEADOW.span / 1.5).toFixed(4)}), 2.0).rgb * uGrade * 0.82;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  edgePoints.frustumCulled = false; edgePoints.renderOrder = 3; edgePoints.visible = false; scene.add(edgePoints);
  const blob = { x: 0, y: 0, r: 0, has: false, vx: 0, vy: 0 };
  function stepEdge(dt, t, E, dirS) {
    const cx = blob.x, cy = blob.y, R = blob.r, kd = 1 - Math.exp(-3.2 * dt), on = R > 0.3;   // 창이 충분히 열린 뒤에만 점이 떨어져 나옴(집는 순간 빈 매장에 점만 떠다니지 않게)
    for (let i = 0, q = 0, w = 0; i < EDGE_N; i++, q += 3, w += 2) {
      if (eAge[i] >= eLife[i]) {                                // 쉬는 중 → 차례가 오면 테두리 어딘가에서 떨어져 나옴(손이 빠를수록 자주)
        eA[i] = 0; eWait[i] -= dt * (0.25 + 2.6 * E);
        if (eWait[i] > 0 || !on) continue;
        const a = Math.random() * 6.2832, rr = 0.86 + 0.2 * Math.random(), ox = Math.cos(a) * 1.5, oy = Math.sin(a), ol = Math.hypot(ox, oy);
        eP[q] = cx + ox * R * rr; eP[q + 1] = cy + oy * R * rr;
        const sp = (0.012 + 0.035 * Math.random()) * (0.35 + E);
        eV[w] = (ox / ol) * sp + blob.vx * 0.4; eV[w + 1] = (oy / ol) * sp + blob.vy * 0.4;
        eAge[i] = 0; eLife[i] = 0.5 + 1.0 * Math.random(); eWait[i] = 0.3 + Math.random() * 1.6;
        continue;
      }
      // 흐르는 중: 바깥으로 밀리면서 테두리를 따라 돌고(말이 달리는 방향의 반대로 쓸림), 창이 움직이면 뒤에 남아 꼬리를 끎
      const rx = (eP[q] - cx) / 1.5, ry = eP[q + 1] - cy, rl = Math.hypot(rx, ry) || 1, us = 0.2 + 0.7 * E;
      const tx = (rx / rl) * 0.035 * us + (-ry / rl) * 0.11 * us * dirS - dirS * 0.05 * us, ty = (ry / rl) * 0.03 * us + (rx / rl) * 0.09 * us * dirS + 0.02 * Math.sin(t * 2 + eSeed[i] * 40);
      eV[w] += (tx - eV[w]) * kd; eV[w + 1] += (ty - eV[w + 1]) * kd;
      eP[q] += eV[w] * dt; eP[q + 1] += eV[w + 1] * dt; eAge[i] += dt;
      const u = eAge[i] / eLife[i];
      eA[i] = u >= 1 ? 0 : Math.min(1, eAge[i] * 6) * Math.pow(1 - u, 0.7);
    }
    edgeGeo.attributes.position.needsUpdate = edgeGeo.attributes.aA.needsUpdate = true;
  }
  // ── 제품 B 의 무대: 사암 협곡과 불빛이 새어 나오는 동굴, 잔잔한 물(참고 그림). A 와는 다른 방식으로 나타나고 반응함:
  //   · 나타남 = 손이 지나간 자리에만 물감 방울이 떨어져 동그랗게 번지며 그 안에 협곡이 비치고, 몇 초 뒤 마르듯 희미해짐(점 없이, 번진 끝에는 물감이 고인 테가 남음). 그 밖은 흰 종이
  //   · 반응 = 손이 창을 옮기는 게 아니라 '빛과 물'을 움직임: 동굴의 불빛이 손이 있는 쪽으로 옮겨 가고 손이 빠르면 환해지며, 천 아래에서 물결이 동그랗게 퍼져 나감
  const canyonTex = new THREE.TextureLoader().load("assets/canyon/canyon.jpg");
  canyonTex.colorSpace = THREE.SRGBColorSpace; canyonTex.wrapS = THREE.MirroredRepeatWrapping; canyonTex.wrapT = THREE.ClampToEdgeWrapping;
  canyonTex.minFilter = THREE.LinearMipmapLinearFilter; canyonTex.anisotropy = 4;
  const CANYON = { span: 1.6, horizon: 0.40, water: 0.272, glow: [0.53, 0.335] };   // span: 그림 가로가 차지하는 시야(rad) / horizon: 눈높이가 놓이는 그림의 높이 / water: 물이 끝나는 높이 / glow: 동굴 불빛의 자리
  // 물감 방울: 손이 든 제품이 화면에서 지나간 자리(보는 쪽 기준 기울기 x, y) · 떨어진 뒤 흐른 시간(초, 음수 = 비어 있음) · 방울마다 다른 값(0~1)
  const WASH_N = 16, WASH_LIFE = 3.0, washes = Array.from({ length: WASH_N }, () => new THREE.Vector4(0, 0, -1, 0));
  const wash = { i: 0, x: 0, y: 0, since: 9, has: false };
  const LIVE = { value: new THREE.Vector4(0, 0, 0, 0) };                                // 손을 따라다니는 방울: 자리(x, y) · 반지름 · 짙기. 손이 움직이면 커지고 멈추면 줄어들며 사라짐
  const HAND = { value: new THREE.Vector3(0, 0, 0) };                                // 손이 든 제품: 좌우(-1~1) · 높낮이(-1~1) · 움직임의 세기(0~1)
  const canyonMat = new THREE.ShaderMaterial({
    uniforms: { ...U, tC: { value: canyonTex }, uHand: HAND, uWash: { value: washes }, uLive: LIVE, uRes: EU.uRes, uTan: EU.uTan }, vertexShader: A_VERT, side: THREE.DoubleSide,
    fragmentShader: `
      ${A_HEAD}
      uniform sampler2D tC; uniform vec3 uHand; uniform vec4 uWash[${WASH_N}], uLive; uniform vec2 uRes, uTan;
      const float HZ = ${CANYON.horizon.toFixed(3)}, WL = ${CANYON.water.toFixed(3)};
      float nA(vec2 p) { return texture2D(tN, p).a; }
      void main() {
        float m = reveal(vW);
        if (m < 0.1) discard;
        vec3 ro = cameraPosition, d = normalize(vW - ro);
        float T = uTime, zf = max(-d.z, 0.05), flap = uHand.z;
        vec2 uv = vec2(0.5 + atan(d.x, zf) / ${CANYON.span.toFixed(3)}, HZ + (d.y / zf) / ${(CANYON.span / 1.5).toFixed(4)});
        uv -= vec2(uHand.x * 0.035, uHand.y * 0.018);                                              // 손이 가는 쪽으로 고개를 돌리듯 그림이 살짝 밀림(배경이 박혀 보이지 않게)
        float gx = ${CANYON.glow[0].toFixed(3)} + 0.15 * uHand.x;                                 // 불빛의 자리: 손이 있는 쪽으로 옮겨 감
        // 물: 늘 잔잔히 일렁이고, 손이 움직이면 천 아래에서 동그란 물결이 퍼져 나가며 비친 모습이 흔들림
        float wl = smoothstep(WL + 0.004, WL - 0.03, uv.y);
        if (d.y < 0.0) {
          float t = -ro.y / d.y; vec2 P = ro.xz + d.xz * t, rc = P - vec2(uHand.x * 1.6, -5.9); float rr = length(rc);
          float ring = sin(rr * 5.5 - T * 4.2) * exp(-rr * 0.22) * flap, lap = nA(vec2(P.x * 0.25 + T * 0.02, P.y * 0.6 - T * 0.05)) - 0.5;
          uv += vec2(ring * 0.004 + lap * 0.004, ring * 0.011 + lap * 0.006) * wl;
        }
        vec3 c = texture2D(tC, uv).rgb;
        // 동굴의 불빛: 손을 따라 옮겨 가고, 움직임이 클수록 환하게 번짐. 물 위에는 그 빛이 세로로 길게 비침
        vec2 gv = (uv - vec2(gx, ${CANYON.glow[1].toFixed(3)} + 0.04 * uHand.y)) * vec2(1.5, 1.0);
        c += vec3(1.0, 0.46, 0.15) * exp(-dot(gv, gv) * 13.0) * (0.06 + 0.42 * flap + 0.03 * sin(T * 0.8));
        c += vec3(1.0, 0.62, 0.32) * exp(-pow((uv.x - gx) * 7.0, 2.0)) * wl * (0.03 + 0.22 * flap) * (0.6 + 0.4 * sin(uv.y * 240.0 - T * 3.0));
        c *= 1.0 + 0.12 * uHand.x * (uv.x - 0.5) * 2.0;                                            // 손이 있는 쪽 바위가 조금 더 밝음
        c += (h3(vec3(floor(gl_FragCoord.xy / 1.5), fract(T * 0.5) * 61.0)) - 0.5) * 0.05 * (0.3 + c.g);   // 필름 입자
        c = max(c, 0.0);
        // 물감 방울: 떨어진 자리에서 동그랗게 번져 나가다 멈추고, 마르면서 희미해짐. 가장자리는 종이결을 따라 울퉁불퉁하고, 방울이 겹치면 더 짙어짐
        vec2 ft = (gl_FragCoord.xy / uRes * 2.0 - 1.0) * uTan;
        float wob = (nA(ft * 0.9 + 0.3) - 0.5) * 0.55 + (nA(ft * 2.6 + 0.7) - 0.5) * 0.22, paint = 0.0, rim = 0.0;
        for (int i = 0; i < ${WASH_N}; i++) {
          vec4 w = uWash[i]; if (w.z < 0.0) continue;
          float rad = (0.26 + 0.18 * w.w) * (0.22 + 0.78 * (1.0 - exp(-w.z * 1.5)));                 // 처음엔 빠르게, 갈수록 느리게 번짐
          float fade = smoothstep(0.0, 0.25, w.z) * (1.0 - smoothstep(${(WASH_LIFE * 0.30).toFixed(2)}, ${WASH_LIFE.toFixed(2)}, w.z));
          float dd = length(ft - w.xy) / rad + wob * (0.6 + 0.4 * w.w);
          float body = smoothstep(1.0, 0.55, dd) * fade;
          paint = 1.0 - (1.0 - paint) * (1.0 - body);
          rim = max(rim, smoothstep(1.02, 0.90, dd) * smoothstep(0.70, 0.88, dd) * fade);            // 번짐의 끝에 물감이 고여 조금 짙은 테
        }
        { // 손을 따라다니는 방울: 움직임이 클수록 넓게 퍼지고, 멈추면 오그라들며 마름
          float dd = length(ft - uLive.xy) / max(uLive.z, 0.001) + wob * 0.8, body = smoothstep(1.0, 0.5, dd) * uLive.w;
          paint = 1.0 - (1.0 - paint) * (1.0 - body);
          rim = max(rim, smoothstep(1.02, 0.90, dd) * smoothstep(0.70, 0.88, dd) * uLive.w);
        }
        float gr = texture2D(tN, gl_FragCoord.xy / 190.0).r;                                         // 종이결: 물감이 고르게 먹지 않고 알갱이져 보임
        paint = clamp(paint * (0.90 + 0.20 * gr), 0.0, 1.0);
        c = mix(c, c * 0.78, rim * 0.8);
        c = mix(uPaper, c, max(paint, 0.05) * smoothstep(0.1, 2.6, m));                              // 방울이 없는 자리는 흰 종이(아주 옅은 물기만 남음)
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const shell = new THREE.Mesh(roomGeo, shellMat); shell.frustumCulled = false; scene.add(shell);
  let floorMesh = null;
  {
    const pos = [], nor = [], Z0 = 1.0, Z1 = WALL.z1, n = 16;
    for (let i = 0; i < n; i++) {
      const za = lerp(Z0, Z1, i / n), zb = lerp(Z0, Z1, (i + 1) / n), xa = wallX(za), xb = wallX(zb);
      [[-xa, za], [xa, za], [xb, zb], [-xa, za], [xb, zb], [-xb, zb]].forEach(([x, z]) => { pos.push(x, 0.012, z); nor.push(0, 1, 0); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const floor = new THREE.Mesh(g, shellMat); floor.frustumCulled = false; scene.add(floor); floorMesh = floor;
  }
  // (2026-12-04) 방의 벽·바닥이 말을 가리지 않게 함 — 사용자: "말이 왼쪽·오른쪽으로 많이 가면 상반신 절반이 잘려 보임".
  //   매장 벽이 안쪽으로 좁아져 말이 달리는 깊이에서 방은 ±3.7m 뿐이고, 몸길이 3.4m 인 말이 끝으로 가면 벽 쪽 절반(머리 또는 꼬리)이 벽 뒤로 들어가 깊이에서 가려졌음.
  //   이 방의 면은 초원 그림을 비추는 창일 뿐이므로(천(B)도 같은 이유로 가리지 않음), 면의 색은 깊이를 쓰지 않고 먼저 그리고,
  //   면의 깊이는 말의 반짝임을 다 그린 뒤에 따로 씀(매장 그림에 얹을 때 쓰는 깊이는 그대로 → 손·제품·판과의 앞뒤는 이전과 같음)
  for (const m of [meadowMat, canyonMat]) m.depthWrite = false;
  {
    const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, transparent: true });
    for (const src of [shell, floorMesh]) { const d = new THREE.Mesh(src.geometry, depthOnly); d.frustumCulled = false; d.renderOrder = 20; scene.add(d); }
  }

  // ── 제품 A: 야생마
  const horse = { E: 0, D: 0, phase: 0.1, th: 2.2, dir: 1, dirS: 1, fx: 1, fz: 0, x: PATH.cx + PATH.rx * Math.cos(2.2), z: PATH.cz + PATH.rz * Math.sin(2.2), v: 0, steer: 0 };
  let Hs = null;
  const horseRoot = new THREE.Group(); horseRoot.visible = false; scene.add(horseRoot);
  createHorse(THREE).then((h) => { Hs = h; horseRoot.add(h.group); }).catch((e) => console.error("말 모델을 읽지 못했습니다", e));

  // ── 제품 B: 실크
  const silk = createSilk();
  silk.group.scale.set(SILK.s, SILK.s, SILK.s);   // 좌우만 조금 좁혀 천이 벽 밖으로 나가 잘리는 자리를 줄임
  silk.group.position.set(SILK.x, SILK.y, SILK.z); silk.group.visible = false;
  {
    const c = silk.sun.shadow.camera, k = SILK.s;                 // 그림자 범위도 줄인 크기에 맞춤
    Object.assign(c, { left: -40 * k, right: 40 * k, top: 40 * k, bottom: -40 * k, near: 1 * k, far: 150 * k }); c.updateProjectionMatrix();
    silk.sun.shadow.normalBias = 0.6 * k; silk.sun.shadow.bias = -0.0012 * k * 4;
    [silk.sun, silk.sun2, silk.back].forEach((l) => { l.intensity *= 0.86; });   // 03b 는 화면에 그릴 때 밝기를 0.86 배로 낮췄음(그 값을 빛에 옮김)
  }
  scene.add(silk.group);
  silk.group.updateMatrixWorld(true);
  // 참고 그림의 천: 얇고 부드러운 쉬폰. 번들거리지 않고(무광), 뒤가 은은히 비치며, 제각각인 세로 주름과 잔구김·직물 결이 있고, 동굴의 불빛이 천을 지나 따뜻하게 비쳐 듦.
  // 천의 움직임(silk.js)은 그대로 두고 여기서 재질과 빛만 바꿈
  silk.sun.intensity *= 2.0; silk.sun2.intensity *= 0.9; silk.back.intensity *= 1.6; silk.sun.shadow.radius = 14;   // 그늘의 가장자리를 더 부드럽게(얇은 천의 그늘은 또렷이 지지 않음)   // 그림자를 만드는 빛을 세게, 고르게 채우는 빛은 약하게 → 큰 굴곡마다 밝고 어두운 면이 뚜렷해 덩치가 읽힘
  [silk.sun, silk.sun2].forEach((l) => l.color.set(0xffe3bd)); silk.back.color.set(0xffd9b8);   // 낮은 해의 금빛 햇살            // 앞의 빛은 크림색, 뒤에서 드는 빛은 동굴의 주황
  silk.group.children.forEach((o) => { if (o.isHemisphereLight) { o.intensity *= 0.55; o.color.set(0xfff0dc); o.groundColor.set(0xdcae8e); } });   // 그늘도 회색이 아니라 바위에서 되비친 복숭아빛
  const GLOW = { value: new THREE.Vector4(0, 1.6, 0, 1.7) };                                             // 천 뒤의 불빛: 자리(x, y) · 세기 · 번지는 반지름(m)
  {
    // 천의 겉: 자로 그은 듯 고른 줄무늬 대신 실제 천처럼 — 굵기와 길이가 제각각이고 중간에 사라지는 세로 주름, 그 사이의 잔구김, 올이 보일 듯한 고운 직물 결.
    // 같은 높이 그림에서 면의 방향(빛이 걸리는 결)과 색(골은 조금 어둡고 따뜻하게, 마루는 밝게 — 얇은 천이 겹친 자리가 짙어 보이는 것)을 함께 만듦
    const fabric = (() => {
      const n = 1024, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d");
      let sd = 11; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      x.fillStyle = "#808080"; x.fillRect(0, 0, n, n); x.lineCap = "round";
      const stroke = (count, len0, len1, w0, w1, a0, a1, tilt) => {
        for (let k = 0; k < count; k++) {
          const px = r() * n, py = r() * n, len = len0 + r() * len1, ang = (r() - 0.5) * tilt, g = r() < 0.5 ? 255 : 0, bend = (r() - 0.5) * 40;
          x.strokeStyle = `rgba(${g},${g},${g},${a0 + r() * a1})`; x.lineWidth = w0 + r() * w1;
          for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {                        // 이어 붙여도 끊기지 않게 가장자리 너머까지 그림
            x.beginPath(); x.moveTo(px + ox, py + oy);
            x.quadraticCurveTo(px + ox + Math.sin(ang) * len * 0.5 + bend, py + oy + Math.cos(ang) * len * 0.5, px + ox + Math.sin(ang) * len, py + oy + Math.cos(ang) * len); x.stroke();
          }
        }
      };
      stroke(120, 380, 620, 18, 36, 0.025, 0.035, 0.10);   // 넓고 긴 드레이프(천이 제 무게로 늘어지며 생기는 완만한 골)
      stroke(900, 140, 420, 3, 9, 0.04, 0.07, 0.16);      // 중간 굵기의 세로 주름: 길이가 제각각이고 살짝 휨
      stroke(5200, 14, 110, 0.6, 1.5, 0.04, 0.10, 0.9);   // 잔구김: 방향이 흩어진 짧은 금
      { const c2 = document.createElement("canvas"); c2.width = c2.height = n; const y = c2.getContext("2d"); y.filter = "blur(1.6px)"; y.drawImage(c, 0, 0); x.drawImage(c2, 0, 0); }
      const src = x.getImageData(0, 0, n, n).data, hgt = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const weave = Math.sin(i * Math.PI * 0.5) * Math.sin(j * Math.PI * 0.5) * 2.2 + (r() - 0.5) * 5;   // 직물의 올(씨실·날실)과 고르지 않은 실 굵기
        hgt[j * n + i] = src[(j * n + i) * 4] + weave;
      }
      const H = (i, j) => hgt[((j + n) % n) * n + ((i + n) % n)];
      const nImg = x.createImageData(n, n), cImg = x.createImageData(n, n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const dx = (H(i + 1, j) - H(i - 1, j)) / 255 * 2.4, dy = (H(i, j + 1) - H(i, j - 1)) / 255 * 2.4, l = Math.hypot(dx, dy, 1), q = (j * n + i) * 4;
        nImg.data[q] = (-dx / l * 0.5 + 0.5) * 255; nImg.data[q + 1] = (dy / l * 0.5 + 0.5) * 255; nImg.data[q + 2] = (1 / l * 0.5 + 0.5) * 255; nImg.data[q + 3] = 255;
        const v = Math.max(-1, Math.min(1, (src[q] - 128) / 70)), t = 0.965 + 0.035 * v + (r() - 0.5) * 0.02;   // 골은 조금 어둡게, 마루는 밝게 + 실마다 다른 옅은 얼룩
        cImg.data[q] = 255 * Math.min(1, t * 1.0); cImg.data[q + 1] = 255 * Math.min(1, t * (0.985 + 0.01 * v)); cImg.data[q + 2] = 255 * Math.min(1, t * (0.96 + 0.025 * v)); cImg.data[q + 3] = 255;
      }
      const tex = (img, srgb) => {
        const cv = document.createElement("canvas"); cv.width = cv.height = n; cv.getContext("2d").putImageData(img, 0, 0);
        const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 5); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
      };
      return { normal: tex(nImg, false), color: tex(cImg, true) };
    })();
    const mt = silk.silk.material;
    mt.color.set(0xfdf9f4); mt.map = fabric.color; mt.roughness = 0.9; mt.clearcoat = 0; mt.clearcoatNormalMap = null; mt.sheen = 1.0; mt.sheenRoughness = 0.9; mt.sheenColor.set(0xffe6c8);   // 번들거림 없이 보송한 겉: 비스듬히 볼 때만 솜털처럼 옅게 밝아짐
    mt.emissive.set(0x3a2b20); mt.opacity = 0.80; mt.normalMap = fabric.normal; mt.normalScale.set(0.42, 0.42);
    mt.depthTest = false; silk.silk.renderOrder = 5;   // 천이 방보다 커서 벽·천장 밖으로 나가도 가려지지 않게(방의 면은 배경을 비추는 창일 뿐이라)
    const base = mt.onBeforeCompile;
    mt.onBeforeCompile = (sh) => {
      base(sh);
      sh.fragmentShader = sh.fragmentShader.replace("vec3(0.96, 0.97, 0.95) * pow(max(dot(-normal, uSunV), 0.0), 1.15) * 0.62", "vec3(1.0, 0.92, 0.80) * pow(max(dot(-normal, uSunV), 0.0), 1.2) * 0.48");   // 해를 등진 면으로 햇살이 얇은 천을 지나 금빛으로 비쳐 듦(silk.js 의 흰 비침을 여기서만 따뜻하게 바꿈)
      sh.uniforms.uGlow = GLOW;
      sh.vertexShader = "varying vec3 vWp;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = "uniform vec4 uGlow; varying vec3 vWp;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n  { vec2 gd = (vWp.xy - uGlow.xy) / uGlow.w; totalEmissiveRadiance += vec3(1.0, 0.88, 0.74) * uGlow.z * 0.6 * exp(-dot(gd, gd)); }");   // 천 뒤의 불빛이 얇은 천을 지나 비쳐 듦
    };
    mt.needsUpdate = true;
  }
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
  const v3 = new THREE.Vector3(), BOXT = new Float32Array(16); // BOXT: 말의 몸 상자 여덟 귀퉁이의 화면 자리(보는 쪽 기준 기울기)
  let last = 0;

  // id: "A" | "B", g: 가상 공간이 자라난 정도(0~1), hold: 제품을 들고 있는 정도(0~1), prod: 제품의 자리(공간), front: 무대가 나와 있는 깊이
  function update(id, g, hold, prod, camera, W, H, dpr, energyK = 1) { // energyK: 말의 세기에 쓰는 손 빠르기의 배율 (store3d.js 가 정함)
    const now = performance.now() / 1000, dt = last ? Math.min(0.05, Math.max(0.001, now - last)) : 1 / 60; last = now;
    v3.copy(prod).project(camera);
    const ax = v3.x * camera.aspect;                              // 좌우도 화면 높이 기준으로 재어, 창이 넓든 좁든 같은 손놀림이 같은 빠르기
    if (!nd.has) { nd.x = ax; nd.y = v3.y; nd.has = true; }
    const sp = (Math.hypot(ax - nd.x, v3.y - nd.y) / dt) * (id === "A" ? energyK : 1); nd.x = ax; nd.y = v3.y;
    nd.sv += (sp - nd.sv) * (1 - Math.exp(-10 * dt));
    const front = A_UNI.uFront.value, t = now;
    horseRoot.visible = id === "A"; silk.group.visible = beam.visible = id === "B";
    shell.material = floorMesh.material = id === "A" ? meadowMat : canyonMat;   // A: 초원 / B: 협곡
    edgePoints.visible = id === "A";

    if (id === "A") {
      // 15-A 와 같은 규칙: 빠르기 → 질주의 세기(빨리 오르고 천천히 잦아듦), 제품이 있는 쪽 → 달리는 방향, 높낮이 → 흐름의 위아래
      const want = (1 - Math.exp(-nd.sv / 0.9)) * hold;
      horse.E += (want - horse.E) * (1 - Math.exp(-(want > horse.E ? 3.4 : 0.55) * dt));
      // ── 말이 손의 흐름을 따라 달림 (2026-12-03 오후. 이전 방식: ~/ow-tmp/p4worlds.pre-flow.js (손 옆 띠를 오감))
      //    이전 방식의 문제: 띠 끝에 닿을 때마다 손과 상관없이 돌아서서 손과 반대로 달리는 때가 많았고,
      //    좌우 끝(±5.8m)이 매장 벽(말이 달리는 깊이에서 ±3.5m) 밖이라 말이 벽 뒤로 사라졌다가 나오기도 했음
      //  지금:
      //    ① 손이 움직이는 동안: 말은 손과 같은 방향으로 달림. 손이 말 쪽으로 오면 앞장서고, 멀어지면 뒤따르다가
      //       손이 0.6초 넘게 계속 멀어지면 손 뒤(조금 먼 쪽)로 앞질러 나감. 자리보다 앞서 있으면 돌아서지 않고 늦추기만 함 → 손과 반대로 달리지 않음
      //    ② 앞장서 가다 벽에 몰리면: 그 자리에서 늦춰 멈추고 기다렸다가, 손이 돌아오면 뒤따라 달림
      //    ③ 손이 멈추면: 말이 있는 쪽의 빈 자리를 끝에서 끝까지 넓게 오감(손을 세게 움직였을수록 빠르고 넓게).
      //       손을 천천히 옮기는 중이면 그 방향으로. 그쪽이 좁고 손이 1.5초 넘게 가만히 있으면 손 뒤(조금 먼 쪽)를 빠르게 지나 반대편으로
      //    ④ 손 앞을 지날 때는 2.4m 물러나 작고 조금 높게 지나감(말은 대부분 손보다 위에 그려져, 제품 윗부분과 다리만 겹침)
      //  좌우 자리(horse.X)는 '기본 깊이에서의 화면 자리'로 셈. 깊이가 바뀌어도 화면에서 손과의 간격이 그대로 유지되게 하고, 실제 자리는 깊이에 맞춰 늘림
      const camZ = camera.position.z, tanV = Math.tan((camera.fov * Math.PI) / 360);
      const Z0 = 1.0;                                                               // 기본 깊이: 길의 가운데(-7.7)보다 1m 앞 — 벽 사이가 넓어 화면에서 더 넓게 달림
      const D0 = camZ - (PATH.cz + Z0);
      const handX = clamp(nd.x * tanV * D0, -8, 8) * hold;                         // 손(제품)의 화면 자리 → 기본 깊이에서의 좌우 자리(m)
      if (horse.R === undefined) { horse.R = 0; horse.Z = Z0; horse.vx = 0; horse.hv = 0; horse.hx = handX; horse.b = horse.fx >= 0 ? 0 : Math.PI; horse.tilt = 0; horse.mov = false; horse.side = 1; horse.goal = 1; horse.cross = false; horse.still = 0; horse.runT = 0; horse.runDir = 1; }
      // 손의 좌우 빠르기(m/s). 0.8초쯤으로 고르게 해 '흐름'만 남김 → 제자리에서 빠르게 흔들면 좌우가 상쇄되어 방향은 그대로, 세기(E)만 올라 더 힘차게 달림
      horse.hv = damp(horse.hv, (handX - horse.hx) / dt, 1.2, dt); horse.hx = handX;
      const hv = horse.hv, ahv = Math.abs(hv);
      horse.still = ahv < 0.25 ? horse.still + dt : 0;                             // 손이 가만히 있은 시간
      horse.mov = horse.mov ? ahv > 0.3 : ahv > 0.5;                                // 손이 움직이는 중인지 (켜고 끄는 문턱을 달리 해 깜빡이지 않게)
      if (ahv > 0.3 && Math.sign(hv) === horse.runDir) horse.runT += dt; else { horse.runDir = Math.sign(hv) || 1; horse.runT = 0; } // 손이 한 방향으로 계속 움직인 시간
      const zh = PATH.cz + horse.Z, Dh = camZ - zh;
      const Xlim = Math.max(0.6, Math.min(wallX(zh) - 1.0, tanV * camera.aspect * Dh - 1.0) * (D0 / Dh)); // 벽(또는 화면 끝)에서 몸 반 길이만큼 안쪽 — 기본 깊이의 화면 자리로
      const NEAR = 1.2;                                                             // 제품 가운데에서 이만큼 떨어져 있으면 말이 손·제품에 거의 가리지 않음(캡처로 잼: 말은 대부분 손보다 위에 그려져 제품 윗부분과 다리만 겹침)
      const Lb = handX - NEAR, Rb = handX + NEAR;
      const room = (sd) => (sd > 0 ? Xlim - Rb : Lb + Xlim);                        // 그쪽에 남은 빈 자리(m)
      const over = smooth(-0.6, 0, horse.R - Lb) * smooth(-0.6, 0, Rb - horse.R) * hold; // 지금 손·제품과 겹치는 정도
      horse.over = over; // 확인용
      // 말이 있는 쪽: 반대편으로 넘어가는 중이 아니면 실제 자리로. 넘어가는 중이면 새 쪽 경계를 넘거나 그쪽 자리가 사라질 때까지 유지
      if (horse.cross) { if ((horse.side > 0 ? horse.R > Rb : horse.R < Lb) || room(horse.side) < 0.2) horse.cross = false; }
      if (!horse.cross && over < 0.3) horse.side = horse.R > handX ? 1 : -1;
      const crossTo = (sd) => { horse.side = sd; horse.cross = true; };
      const vmax = 1.4 + 4.6 * horse.E;
      let vdes;
      if (horse.mov) {
        // 손이 말에게서 멀어지는 쪽으로 0.6초 넘게 계속 가면: 말이 손 뒤(조금 먼 쪽)로 손을 앞질러 같은 방향으로 달려 나감 → 화면 전체를 넓게 씀
        if (Math.sign(hv) !== horse.side && !horse.cross && horse.runT > 0.6 && room(Math.sign(hv)) > 0.8) crossTo(Math.sign(hv));
        const want = Math.sign(hv), leadIt = want === horse.side;
        const gap = Math.min(Math.max(room(horse.side), 0), leadIt ? 0.4 + 0.25 * ahv : 0.3 + 0.1 * ahv);
        const target = clamp(horse.side > 0 ? Rb + gap : Lb - gap, -Xlim, Xlim);
        // ② 앞장서 가다 벽에 몰리면 그 자리에서 늦춰 멈추고 기다림 → 손이 돌아오면 뒤따라 달림 (가로질러 되돌아가면 손과 반대로 달리는 것처럼 보임)
        const push = leadIt ? smooth(0, 0.6, room(horse.side)) : 1;
        vdes = hv * push + 1.4 * (target - horse.R) + Math.sign(target - horse.R) * 2.5 * over; // 겹친 자리에 있으면 서둘러 빠져나옴
        if (horse.cross) vdes = Math.sign(target - horse.R) * Math.max(Math.abs(vdes), ahv + 2.4 + 2.5 * horse.E); // 앞지를 때는 손보다 훨씬 빠르게
        else if (Math.sign(vdes) !== want) vdes = hv * 0.25;                       // ① 손과 반대로는 달리지 않음
      } else {
        // ③ 손이 멈춘 동안
        if (!horse.cross && horse.still > 1.5 && room(horse.side) < 0.6 && room(-horse.side) > 1.4) crossTo(-horse.side); // 손이 1.5초 넘게 가만히 있을 때만 넘어감
        const inner = clamp(horse.side > 0 ? Rb + 0.3 : Lb - 0.3, -Xlim, Xlim), outer = horse.side > 0 ? Math.max(inner, Xlim) : Math.min(inner, -Xlim);
        const span = Math.min(Math.abs(outer - inner), 1.4 + 3 * horse.E);
        const a = inner, b2 = inner + horse.side * span, lo = Math.min(a, b2), hi = Math.max(a, b2);
        if (horse.R >= hi - 0.25) horse.goal = -1; else if (horse.R <= lo + 0.25) horse.goal = 1;
        else if (ahv > 0.5) horse.goal = Math.sign(hv);                             // 손을 천천히 옮기는 중이면 그 방향으로 (손과 반대로 가지 않게)
        const cap = 0.8 + 2.0 * horse.E + 2.5 * over;                               // 손 앞을 지날 때는 빨리
        vdes = clamp(1.5 * ((horse.goal > 0 ? hi : lo) - horse.R), -cap, cap);
      }
      horse.vx = damp(horse.vx, clamp(vdes, -vmax, vmax), Math.abs(vdes) > Math.abs(horse.vx) ? 2.4 : 1.6, dt); // 빠르기는 서서히 바뀜
      horse.R = clamp(horse.R + horse.vx * dt, -Xlim - 0.3, Xlim + 0.3);
      // 깊이: 기본 깊이 + 천천히 앞뒤로 넘실거림 + 손 앞을 지날 때 물러남
      const zT = Z0 - 2.4 * over + 0.6 * Math.sin(t * 0.17);
      const pz0 = horse.Z; horse.Z = damp(horse.Z, zT, 2.4, dt); const vz = (horse.Z - pz0) / dt;
      horse.X = horse.R * ((camZ - (PATH.cz + horse.Z)) / D0);                     // 실제 좌우 자리
      horse.v = Math.hypot(horse.vx, vz);
      if (Math.abs(horse.vx) > 0.5) horse.dir = Math.sign(horse.vx);                 // 잠깐 늦추거나 머뭇거릴 때는 돌아서지 않음
      horse.dirS = damp(horse.dirS, horse.dir, 2.2, dt);
      // 발놀림: 실제로 달리는 빠르기에 맞춤(제자리 헛걸음이 되지 않게). 손을 세게 흔드는 동안은 조금 더 힘차게
      const cyc = Math.max(0.06 + 1.0 * Math.pow(horse.E, 1.1), horse.v / STRIDE);
      horse.phase = (horse.phase + cyc * dt) % 1;
      const px = horse.x, pz = horse.z;
      horse.x = PATH.cx + horse.X; horse.z = PATH.cz + horse.Z;
      // 몸의 방향 = 좌우(오른쪽 0 / 왼쪽 π, 돌아설 때는 늘 보는 사람 쪽을 거쳐 반 바퀴) + 깊이로 달리는 만큼의 기울기
      horse.b = damp(horse.b, horse.dir >= 0 ? 0 : Math.PI, 3.2, dt);
      horse.tilt = damp(horse.tilt, clamp(Math.atan2(vz, Math.max(Math.abs(horse.vx), 0.8)), -0.9, 0.9), 3, dt);
      horse.ang = horse.b + horse.tilt * Math.cos(horse.b);
      horse.fx = Math.cos(horse.ang); horse.fz = Math.sin(horse.ang);
      horse.steer = damp(horse.steer, clamp(nd.y * 1.6, -1, 1) * hold, 2.5, dt);
      const Dt = DMAX * smooth(0.36, 0.9, horse.E); horse.D = damp(horse.D, Dt, Dt > horse.D ? 2.4 : 0.9, dt);
      {
        // 초원의 창: 말이 있는 자리를 따라가고, 손이 빠를수록 넓게 열림(빨리 열리고 천천히 닫힘)
        const tanV = Math.tan((camera.fov * Math.PI) / 360), ppm0 = H / 2 / tanV / (camera.position.z - PATH.cz);
        EU.uTan.value.set(tanV * camera.aspect, tanV); EU.uRes.value.set(W * dpr, H * dpr); EU.uCell.value = Math.max(4, (322 * SCALE * ppm0) / 72) * dpr;
        v3.set(horse.x, 0.85, horse.z).applyMatrix4(camera.matrixWorldInverse);
        let bx = v3.x / -v3.z, by = v3.y / -v3.z;
        const Rt = (0.31 + 0.16 * smooth(0.05, 0.85, horse.E)) * smooth(0.15, 0.6, g); // 창의 반지름: 0.40~0.66 → 0.31~0.47 (2026-12-02: 범위가 너무 크다는 지적)
        // (2026-12-04) 창을 말의 몸에 맞춤 — 사용자: "천천히 해도 말 상체가 양쪽 끝에서 잘려 보임". 말의 반짝임은 흰색이라 창 밖(흰 종이)에서는 안 보임.
        //   창이 가장 작을 때(0.31) 말보다 작아, 머리와 엉덩이 윗선이 창의 일렁이는 테두리에 걸려 사라졌음 → 이번 자세의 몸 상자(Hs.box)를 화면에 옮겨,
        //   창의 가운데를 몸의 가운데로 두고, 몸의 네 귀퉁이가 테두리가 일렁여도 닿지 않는 안쪽(타원 반지름의 0.6 안)에 들도록 반지름을 키움
        const Hb = Hs && Hs.box, bt = BOXT;
        if (Hb && Hb[3] > Hb[0]) {
          let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
          for (let c = 0; c < 8; c++) {
            v3.set(Hb[c & 1 ? 3 : 0], Hb[c & 2 ? 4 : 1], Hb[c & 4 ? 5 : 2]).applyMatrix4(camera.matrixWorldInverse);
            const tx = v3.x / -v3.z, ty = v3.y / -v3.z; bt[c * 2] = tx; bt[c * 2 + 1] = ty;
            x0 = Math.min(x0, tx); x1 = Math.max(x1, tx); y0 = Math.min(y0, ty); y1 = Math.max(y1, ty);
          }
          bx = (x0 + x1) / 2; by = (y0 + y1) / 2;
        }
        if (!blob.has) { blob.x = bx; blob.y = by; blob.has = true; }
        const ox = blob.x, oy = blob.y;
        blob.x = damp(blob.x, bx, 8, dt); blob.y = damp(blob.y, by, 8, dt); blob.vx = (blob.x - ox) / dt; blob.vy = (blob.y - oy) / dt;
        let need = 0;
        if (Hb && Hb[3] > Hb[0]) for (let c = 0; c < 8; c++) need = Math.max(need, Math.hypot((bt[c * 2] - blob.x) / 1.5, bt[c * 2 + 1] - blob.y) / 0.6); // 창이 뒤따라오며 어긋난 만큼도 포함
        const Rn = Math.max(Rt, need * smooth(0.15, 0.6, g));
        blob.r = damp(blob.r, Rn, Rn > blob.r ? (need > blob.r ? 8 : 3.2) : 0.8, dt);
        EU.uBlob.value.set(blob.x, blob.y, blob.r, horse.E);
        stepEdge(dt, t, horse.E, horse.dirS);
      }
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
      silk.clipZ.value = front + 1.0;   // 천은 펄럭일 때 무대 앞 끝(-3.4m) 언저리까지 부풀어 나옴. 이전 값(-0.8)은 그 안쪽이라 부푼 자리가 구멍처럼 잘려 나갔음 → 다 자란 뒤에는 잘리지 않게 넉넉히 앞에 둠
      // 손이 지나간 자리에 물감 방울을 떨어뜨림: 제품이 화면에서 얼마쯤 옮겨 갔거나, 움직이는 채로 시간이 조금 지나면 한 방울. 멈추면 더 떨어지지 않고 있던 방울이 말라 감
      {
        const tanV = Math.tan((camera.fov * Math.PI) / 360);
        EU.uTan.value.set(tanV * camera.aspect, tanV); EU.uRes.value.set(W * dpr, H * dpr);
        const wx = v3.x * tanV * camera.aspect, wy = v3.y * tanV + 0.24; // 제품의 화면 자리 그대로, 조금 위. (이전: 좌우 1.8배·상하 1.6배로 부풀렸는데, 손이 넓게 움직이게 된 뒤로는 번짐이 손에서 멀리 떨어졌음)                 // 손의 움직임을 화면에서 더 크게 옮김(제품은 좁은 범위만 오가므로). 제품보다 조금 위                               // 제품보다 조금 위(손과 제품에 가려지지 않게)
        for (const w of washes) if (w.z >= 0) { w.z += dt; if (w.z > WASH_LIFE) w.z = -1; }
        wash.since += dt;
        { // 손을 따라다니는 방울: 자리는 바짝 따라가고, 크기와 짙기는 움직임의 세기를 따름(빨리 퍼지고, 멈추면 1~2초에 걸쳐 사라짐)
          const L = LIVE.value, kf = 1 - Math.exp(-7 * dt), e = silk.flap * hold * smooth(0.2, 0.6, g);
          if (L.w < 0.01) { L.x = wx; L.y = wy; } else { L.x += (wx - L.x) * kf; L.y += (wy - L.y) * kf; }
          const rt = 0.12 + 0.46 * e, st = smooth(0.04, 0.30, e); // 반지름 1.4배 (2026-12-02: 번짐을 더 크게, 더 위로)
          L.z += (rt - L.z) * (1 - Math.exp(-(rt > L.z ? 5 : 1.6) * dt)); L.w += (st - L.w) * (1 - Math.exp(-(st > L.w ? 8 : 1.4) * dt));
        }
        const moved = wash.has ? Math.hypot(wx - wash.x, wy - wash.y) : 9;
        if (hold > 0.5 && g > 0.3 && (moved > 0.11 || (wash.since > 0.4 && silk.flap > 0.2 && moved > 0.03))) {
          washes[wash.i].set(wx + (Math.random() - 0.5) * 0.05, wy + (Math.random() - 0.5) * 0.05, 0, Math.random());
          wash.i = (wash.i + 1) % WASH_N; wash.x = wx; wash.y = wy; wash.since = 0; wash.has = true;
        }
      }
      // 손 → 빛과 물: 불빛은 손이 있는 쪽으로 천천히 옮겨 가고, 움직임의 세기(천이 펄럭이는 정도)만큼 환해지며 물결이 임
      const k2 = 1 - Math.exp(-2.6 * dt), hx = clamp(nd.x, -1, 1) * hold, hy = clamp(nd.y * 1.6, -1, 1) * hold;
      HAND.value.x += (hx - HAND.value.x) * k2; HAND.value.y += (hy - HAND.value.y) * k2; HAND.value.z = silk.flap;
      GLOW.value.set(HAND.value.x * 2.6, 3.0 + 0.9 * HAND.value.y, (0.16 + 0.55 * silk.flap) * smooth(0.2, 0.8, g), 3.0);
      BU.uT.value = t; BU.uAsp.value = camera.aspect; BU.uA.value = 0;   // 참고 사진에는 공기 중의 빛줄기가 없음 → 끔(값만 올리면 다시 켜짐)
    }
  }
  return { scene, update, horse, silk, nd, meadowMat, blob, canyonMat, HAND, GLOW, washes, LIVE };
}

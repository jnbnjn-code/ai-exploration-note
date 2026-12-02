// 실크 — p4-poc/03b.js(화면을 가득 채우는 천 + 펄럭임)에서 천·빛·움직임만 떼어 낸 모듈. 값은 03b.js 와 같음.
// 어느 장면에도 놓을 수 있게 묶음(group) 하나로 돌려줌. 안의 치수는 03b 의 것(폭 60 · 길이 44)이라, 쓰는 쪽에서 묶음의 크기와 자리를 정함.
// 입력은 마우스가 아니라 drive(dt, nx, ny, hold): 제품의 자리(-1~1)와 들고 있는 정도.
import { THREE, clamp, lerp, smooth, rng } from './poc-common.js';
import { Cloth, clothGeometry } from './cloth.js';

export function createSilk() {
const group = new THREE.Group();
// ── 햇살: 오른쪽 위 앞에서 드는 따뜻한 빛, 하늘의 찬 빛, 천을 지나 뒤에서 비쳐 드는 빛 ──
const sun = new THREE.DirectionalLight(0xfff6e6, 1.15);
sun.position.set(30, 46, 26); sun.target.position.set(0, 14, -2); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.6; sun.shadow.radius = 9;
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 150 }); sun.shadow.camera.updateProjectionMatrix();
const sun2 = new THREE.DirectionalLight(0xfff6e6, 1.35); sun2.position.copy(sun.position); sun2.target.position.copy(sun.target.position);   // 그림자를 만들지 않는 같은 방향의 빛: 얇은 막이라 그늘이 까맣게 떨어지지 않게
const back = new THREE.DirectionalLight(0xffeedd, 0.5); back.position.set(-8, 30, -45);
group.add(sun, sun.target, sun2, sun2.target, back, new THREE.HemisphereLight(0xd3dcea, 0x6a7078, 0.95));

// ── 천 ──────────────────────────────────────────────
const COLS = 100, ROWS = 76, W = 60, L = 44, du = W / (COLS - 1), dv = L / (ROWS - 1);
// 윗단의 선: 왼쪽이 높고 가운데 오른쪽에서 꺼졌다가 오른쪽으로 다시 오름(참고 그림의 산등성이)
const ridge = u => 34.5 + 3.4 * Math.cos((u + 0.95) * 1.5) - 3.6 * Math.exp(-(((u - 0.22) / 0.34) ** 2)) + 2.2 * smooth(0.45, 1, u) + 0.7 * Math.sin(u * 9 + 1) + 0.4 * Math.sin(u * 21);
const TOP_Z = -13, HEM = { y: 4.6, z: 6 };
const cloth = new Cloth({
  cols: COLS, rows: ROWS, du, dv, shear: 0.35, bend: 0.2,
  place: (i, j) => {
    const u = i / (COLS - 1) * 2 - 1, t = j / (ROWS - 1);
    const top = ridge(u);
    return [u * (23 + 4 * t), lerp(top, HEM.y + 2, t) + 5 * Math.sin(t * Math.PI) * (0.4 + 0.6 * u * u), TOP_Z + (HEM.z - TOP_Z) * t + 4 * Math.sin(t * Math.PI)];
  },
  pin: (i, j) => j === 0,
});
const geo = clothGeometry(THREE, cloth);

function crinkle() {                                   // 얇은 막의 잔주름: 가는 줄무늬를 높이로 그려 면의 방향 그림으로 바꿈
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), r = rng(3);
  x.fillStyle = '#808080'; x.fillRect(0, 0, n, n); x.lineCap = 'round';
  for (let k = 0; k < 9000; k++) {
    const big = k < 500, px = r() * n, py = r() * n, len = big ? 160 + r() * 420 : 14 + r() * 130, a = (r() - 0.5) * (big ? 0.9 : 0.6) + (r() < 0.2 ? 1.2 * (r() - 0.5) : 0), g = r() < 0.5 ? 255 : 0;
    x.strokeStyle = `rgba(${g},${g},${g},${big ? 0.06 + r() * 0.08 : 0.06 + r() * 0.18})`; x.lineWidth = big ? 4 + r() * 12 : 0.5 + r() * 1.6;   // 굵고 긴 주름 + 가는 잔주름
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + Math.sin(a) * len, py + oy + Math.cos(a) * len); x.stroke(); }
  }
  { const c2 = document.createElement('canvas'); c2.width = c2.height = n; const y = c2.getContext('2d'); y.filter = 'blur(1.1px)'; y.drawImage(c, 0, 0); x.drawImage(c2, 0, 0); }   // 날카로운 금이 검은 점으로 튀지 않게 살짝 풀어 줌
  const h = x.getImageData(0, 0, n, n).data, out = x.createImageData(n, n), o = out.data, H = (i, j) => h[(((j + n) % n) * n + ((i + n) % n)) * 4];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (H(i + 1, j) - H(i - 1, j)) / 255 * 2.2, dy = (H(i, j + 1) - H(i, j - 1)) / 255 * 2.2, l = Math.hypot(dx, dy, 1), q = (j * n + i) * 4;
    o[q] = (-dx / l * 0.5 + 0.5) * 255; o[q + 1] = (dy / l * 0.5 + 0.5) * 255; o[q + 2] = (1 / l * 0.5 + 0.5) * 255; o[q + 3] = 255;
  }
  x.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 3.2); t.anisotropy = 4; return t;
}
const CR = crinkle();
const silk = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
  color: 0xf7f9fb, roughness: 0.42, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide,
  transparent: true, depthWrite: false, opacity: 1,                     // 살짝 비치는 비닐: 겹친 뒤쪽 막이 옅게 비쳐 보임(색이 같은 막이라 겹쳐 칠하는 순서는 거의 드러나지 않음)
  emissive: 0x262b30, emissiveIntensity: 1,                               // 그늘 속에도 남는 푸르스름한 비침
  sheen: 1.0, sheenRoughness: 0.4, sheenColor: 0xffffff,                // 부드럽게 도는 윤(쇠붙이처럼 날카롭게 번쩍이지 않게)
  clearcoat: 1.0, clearcoatRoughness: 0.2,                                // 구김마다 빛이 맺히는 얇은 막의 광택                             // 얇은 막의 옅은 광택
  normalMap: CR, normalScale: new THREE.Vector2(0.6, 0.6), clearcoatNormalMap: CR, clearcoatNormalScale: new THREE.Vector2(1.2, 1.2),
}));
// 얇은 막을 지나 비쳐 드는 햇살: 보는 쪽 면이 해를 등지고 있으면 뒷면이 받은 빛이 비쳐 환해짐
const sunView = { value: new THREE.Vector3() };
const clipZ = { value: 1e9 };
silk.material.onBeforeCompile = sh => {
  sh.uniforms.uSunV = sunView;
  sh.uniforms.uClipZ = clipZ;                              // 이 깊이보다 앞(보는 사람 쪽)의 천은 그리지 않음 — 가상 공간이 아직 닿지 않은 자리
  sh.vertexShader = 'varying float vWz;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWz = (modelMatrix * vec4(transformed, 1.0)).z;');
  sh.fragmentShader = 'uniform vec3 uSunV; uniform float uClipZ; varying float vWz;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>',
    'if (vWz > uClipZ) discard;\n{ float nv = abs(dot(normalize(vNormal), normalize(vViewPosition))); diffuseColor.a *= mix(0.98, 0.80, pow(nv, 1.4)); }\n#include <alphatest_fragment>').replace('#include <emissivemap_fragment>',   // 정면으로 볼수록 조금 더 비치고, 비스듬한 곳은 거의 불투명
    '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(0.96, 0.97, 0.95) * pow(max(dot(-normal, uSunV), 0.0), 1.15) * 0.62;');
};
silk.castShadow = silk.receiveShadow = true; silk.frustumCulled = false; group.add(silk);

// 막에 남은 접힌 자국: 천과 함께 움직이는 1~3m 크기의 굴곡을 표면에 더해 빛이 걸리게 함
const crease = new Float32Array(cloth.n);
{
  const h2 = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const vn2 = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), fx), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), fx), fy); };
  const ridged = (x, y) => { const r = 1 - Math.abs(2 * vn2(x, y) - 1); return r * r; };
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const u = i / (COLS - 1), v = j / (ROWS - 1), edge = Math.min(1, j / 4);
    crease[j * COLS + i] = (0.42 * ridged(u * 11 + v * 3, v * 5) + 0.26 * ridged(u * 23 + 5, v * 13 - u * 4) - 0.25) * edge;
  }
}

// ── 제품 상태 → 골짜기의 꼭짓점 ─────────────────────
const REST = { x: 0.6, y: 7.2 }, VZ = 4.5;
const product = { x: REST.x, y: REST.y, vx: 0, vy: 0, speed: 0 };
const vee = { x: REST.x, y: REST.y, vx: 0, vy: 0 };     // 주름이 모이는 자리(무게 있게 따라감)
const gust = { x: 0, y: 0 };
                                           // 펄럭임의 세기(0~1): 제품이 움직이면 바로 오르고, 멈추면 1초 남짓에 걸쳐 가라앉음
let idle = 99, settle = 1, lastN = null, scr = 0, flap = 0;
// 제품 상태를 넣어 줌: nx·ny = 제품의 자리(-1~1, 화면에서의 좌우·높낮이), hold = 들고 있는 정도(0~1).
// PoC 에서 마우스가 하던 일을 그대로 함 — 자리는 골짜기가 따라갈 곳, 화면 기준 빠르기는 펄럭임의 세기.
function drive(dt, nx, ny, hold) {
  if (warm <= WARM) warmUp(WARM); // 사전 준비가 덜 끝났으면 마저 끝냄
  const x = 13 * clamp(nx, -1, 1), y = lerp(6.6, 15, clamp(ny * 0.5 + 0.5, 0, 1));
  if (lastN === null) lastN = [nx, ny];
  const sv = dt > 0 ? Math.hypot(nx - lastN[0], ny - lastN[1]) / dt : 0; lastN[0] = nx; lastN[1] = ny;
  const a = 1 - Math.exp(-10 * dt); product.vx += ((x - product.x) / Math.max(dt, 1e-3) - product.vx) * a; product.vy += ((y - product.y) / Math.max(dt, 1e-3) - product.vy) * a;
  product.x = x; product.y = y; product.speed = Math.hypot(product.vx, product.vy);
  const gs = Math.min(1, 10 / (product.speed || 1)), gk = 1 - Math.exp(-(product.speed > Math.hypot(gust.x, gust.y) ? 3 : 1.1) * dt);
  gust.x += (product.vx * gs * 0.4 - gust.x) * gk; gust.y += (product.vy * gs * 0.4 - gust.y) * gk;
  scr += (sv - scr) * (1 - Math.exp(-12 * dt));
  const e = Math.min(1, scr / 1.0) * hold; flap += (e - flap) * (1 - Math.exp(-(e > flap ? 10 : 0.8) * dt));
  settle = 1 - hold;
}

const EAVE = ROWS - 9;                                // 이 줄을 받치고, 그 아래 아홉 줄은 늘어뜨림
const G = 2.7, CD = 1.1, H = 1 / 90, VW = 3.6, VMAX = 16, FLAP = 42;   // FLAP: 제품이 움직일 때 그 둘레에서 퍼져 나가는 펄럭임 바람의 세기
function forces(t, h) {
  const { pos, prev, nor, acc, inv, n } = cloth, ih = 1 / h, gx = gust.x, gy = gust.y;
  for (let k = 0, q = 0; k < n; k++, q += 3) {
    if (!inv[k]) continue;
    const x = pos[q], y = pos[q + 1], z = pos[q + 2];
    const dx = vee.x - x, dy = vee.y - y, dz = VZ - z, w = Math.exp(-(dx * dx + dy * dy) / 110);       // 골짜기 가까이일수록 그쪽으로 끌림
    const px = x - product.x, py = y - product.y, pr = Math.sqrt(px * px + py * py), fl = flap * FLAP * Math.exp(-pr * pr / 700) * Math.sin(pr * 0.4 - t * 4.6);   // 제품 자리에서 바깥으로 퍼져 나가는 물결 모양의 바람 → 천이 펄럭임
    const wx = 1.2 * Math.sin(x * 0.13 + t * 0.42) + 0.7 * Math.sin(y * 0.25 - t * 0.27) + gx * w;    // 아래에서 받쳐 부풀리는 바람(느리게 일렁임) + 제품이 민 바람
    const wy = 3.3 + 1.3 * Math.sin(z * 0.18 + x * 0.09 + t * 0.33) + gy * w + fl * 0.5;
    const wz = 5.2 + 2.4 * Math.cos(x * 0.10 - t * 0.38) + 1.4 * Math.sin(y * 0.18 + t * 0.5) + 1.6 * Math.sin(x * 0.31 + y * 0.22 + t * 0.21) + fl;
    const lee = k > (EAVE + 1) * COLS ? 0.25 : 1;                                 // 늘어뜨린 단은 받치는 바람을 거의 받지 않음(위로 뒤집히지 않게)
    const rx = wx * lee - (x - prev[q]) * ih * CD, ry = wy * lee - (y - prev[q + 1]) * ih * CD, rz = wz * lee - (z - prev[q + 2]) * ih * CD;
    const nx = nor[q], ny = nor[q + 1], nz = nor[q + 2], dn = rx * nx + ry * ny + rz * nz;
    acc[q] = nx * dn + dx * 0.45 * w; acc[q + 1] = ny * dn - G + dy * 1.5 * w; acc[q + 2] = nz * dn + dz * 1.1 * w;   // 주로 아래·앞으로 끌어 골짜기를 만들고, 옆으로는 거의 모으지 않음(천이 한 줄로 몰려 좁은 등줄기가 서지 않게)
    if (y < 0.06) { pos[q + 1] = 0.06; prev[q] = x; prev[q + 2] = z; }
  }
  // 회색 띠의 정체: 천이 가장 낮은 곳을 지난 뒤 다시 위로 말려 올라가면, 그 말린 부분은 그늘진 안쪽 면을 보는 사람에게 내보인다.
  // (아랫단을 귀퉁이나 가닥으로 들어 올리면 늘 이런 말린 턱이 생겼음.) 그래서 아랫단은 들지 않고, 단에서 아홉 줄 위(EAVE)를
  // 보이지 않는 아홉 가닥이 붙들어 처마처럼 받치고, 그 아래는 그냥 늘어뜨린다 → 천은 위에서 단까지 내려오기만 하고 되말리지 않는다.
  for (let sI = 0; sI < 9; sI++) {
    const ic = Math.round(sI / 8 * (COLS - 1)), u = ic / (COLS - 1) * 2 - 1, sx = u * 27.5;
    const sy = lerp(10.4 + 2.6 * u * u, vee.y + 4.2, 0.8 * Math.exp(-((sx - vee.x) ** 2) / 90)) + [0.7, -0.6, 0.5, -0.8, 0.2, -0.5, 0.8, -0.4, 0.6][sI];   // 가닥마다 높이를 조금 달리해 받친 줄이 한 일자로 보이지 않게
    // 펄럭임: 제품이 움직이는 동안 받친 가닥들이 물결치듯 앞뒤·위아래로 흔들림(제품 가까운 가닥일수록 크게). 팽팽히 받친 천은 바람만으로는 크게 못 움직이므로 받친 자리 자체를 흔듦
    const near = 0.35 + 0.65 * Math.exp(-((sx - product.x) ** 2) / 320), phs = sx * 0.21 - t * 4.4 + sI * 0.7;
    const swZ = flap * near * 5.4 * Math.sin(phs), swY = flap * near * 3.0 * Math.cos(phs * 0.8 + 1.3);
    for (let r = 0; r < 2; r++) for (let di = -1; di <= 1; di++) {
      const i = ic + di; if (i < 0 || i >= COLS) continue;
      const q = ((EAVE - r) * COLS + i) * 3, K = r ? 12 : 26;
      acc[q] += (sx + di * du * 0.9 - pos[q]) * K; acc[q + 1] += (sy + swY + r * 0.4 - pos[q + 1]) * K; acc[q + 2] += (HEM.z + swZ + [0.6, -0.9, 0.4, -0.5, 0.9, -0.7, 0.3, -0.8, 0.5][sI] - r * 0.5 - pos[q + 2]) * K;
    }
  }
}
function limit() {                                     // 세로로 고무처럼 늘어나지 않게
  const { pos } = cloth, maxV = dv * 1.08;
  for (let j = 1; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const q = (j * COLS + i) * 3, u = q - COLS * 3, dx = pos[q] - pos[u], dy = pos[q + 1] - pos[u + 1], dz = pos[q + 2] - pos[u + 2], d = Math.hypot(dx, dy, dz);
    if (d > maxV) { const f = maxV / d; pos[q] = pos[u] + dx * f; pos[q + 1] = pos[u + 1] + dy * f; pos[q + 2] = pos[u + 2] + dz * f; }
  }
  // 옆으로 접혀 겹치지 않게: 이웃한 열의 좌우 순서가 뒤집히려 하면 서로 밀어냄. (겹쳐 접힌 가운데 겹이 그늘진 뒷면으로 드러나
  // 회색 띠처럼 보이던 것을 막음. 주름은 겹치는 대신 앞뒤로 굽이치며 모임)
  const gap = du * 0.10, SPAN = 6, minC = SPAN * du * 0.80;
  for (let pass = 0; pass < 2; pass++) for (let j = 1; j < ROWS; j++) {
    const row = j * COLS * 3, k0 = j * COLS;
    for (let i = 1; i < COLS; i++) {
      const q = row + i * 3, l = q - 3, over = pos[l] + gap - pos[q];
      if (over > 0) { const wl = cloth.inv[k0 + i - 1], wq = cloth.inv[k0 + i], ws = wl + wq; if (ws) { pos[l] -= over * wl / ws; pos[q] += over * wq / ws; } }
    }
    // 좁게 접힌 주름도 막음: 여섯 칸 떨어진 두 점이 너무 가까워지면(천이 그 사이에서 급하게 접혔다는 뜻) 서로 밀어내 주름을 넓고 완만하게 편다
    for (let i = 0; i + SPAN < COLS; i++) {
      const a = row + i * 3, b = a + SPAN * 3, dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2], d = Math.hypot(dx, dy, dz);
      if (d < minC && d > 1e-6) { const wa = cloth.inv[k0 + i], wb = cloth.inv[k0 + i + SPAN], ws = wa + wb; if (!ws) continue; const f = (minC - d) / d * 0.5 / ws;
        pos[a] -= dx * f * wa; pos[a + 1] -= dy * f * wa; pos[a + 2] -= dz * f * wa; pos[b] += dx * f * wb; pos[b + 1] += dy * f * wb; pos[b + 2] += dz * f * wb; }
    }
  }
}
let bank = 0, simT = 0;
function sub() {
  simT += H;
  const tx = lerp(product.x, REST.x, settle), ty = lerp(product.y, REST.y, settle);
  vee.vx += (VW * VW * (tx - vee.x) - 2 * VW * vee.vx) * H; vee.vy += (VW * VW * (ty - vee.y) - 2 * VW * vee.vy) * H;
  const sp = Math.hypot(vee.vx, vee.vy); if (sp > VMAX) { vee.vx *= VMAX / sp; vee.vy *= VMAX / sp; }
  vee.x += vee.vx * H; vee.y += vee.vy * H;
  forces(simT, H); cloth.step(H, 0.008, 5); limit();
}
function step(dt) {
  if (warm <= WARM) warmUp(WARM);
  bank = Math.min(bank + dt, 5 * H);
  while (bank >= H) { sub(); bank -= H; }
  cloth.normals();
}
cloth.normals();
// 처음 모양이 자리 잡을 때까지 미리 돌림(420번).
// (2026-12-02) 한 번에 다 돌리면 화면이 2초쯤 멈춰서(실측), 세 번씩 나눠 틈틈이 돌립니다. 돌리는 횟수와 순서는 같아서 자리 잡힌 모양도 같습니다.
// 다 돌기 전에 천을 써야 하면(drive·step) 남은 만큼을 그 자리에서 마저 돌립니다.
const WARM = 420;
let warm = 0;
function warmUp(n) {
  for (; n > 0 && warm < WARM; n--, warm++) { sub(); if (warm % 3 === 0) cloth.normals(); }
  if (warm === WARM) { warm++; cloth.normals(); }
}
(function later() { warmUp(3); if (warm <= WARM) setTimeout(later, 0); })();


// 그릴 준비: 천의 점을 형상에 옮기고 접힌 자국을 얹음. camera 는 비쳐 드는 빛의 방향을 화면 기준으로 바꾸는 데 씀
function prepare(camera) {
  geo.sync();
  { const p = geo.attributes.position.array, n = geo.attributes.normal.array; for (let k = 0, q = 0; k < crease.length; k++, q += 3) { const h = crease[k]; p[q] += n[q] * h; p[q + 1] += n[q + 1] * h; p[q + 2] += n[q + 2] * h; } }
  geo.computeVertexNormals();
  sunView.value.copy(sun.position).sub(sun.target.position).normalize().transformDirection(camera.matrixWorldInverse);
}
return { group, silk, clipZ, sun, sun2, back, cloth, product, vee, drive, step, prepare, get flap() { return flap; } };
}

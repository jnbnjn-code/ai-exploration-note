// 반짝임으로 이루어진 말 (15-A 의 말을 그대로 떼어 낸 것). 어느 카메라·어느 공간에도 놓을 수 있게 자리·방향·크기를 밖에서 받는다.
// 15a.js 는 사용자가 고른 상태라 건드리지 않고, 매장 배경 실험(15a-store.js)이 이 파일을 쓴다. 값은 15a.js 와 같게 맞춰 둠.
//
// 미리 만들어진 것: 질주 한 주기 15장면(assets/horse/Horse.glb — three.js 예제의 모델, "model by mirada from rome").
// 실시간: 자세 잇기, 표면 위 점 30,000개의 반짝임, 세기에 따라 떨어져 나와 말 둘레를 돌며 흐르고 다시 모이는 움직임.
import { noiseTexture, NOISE_GLSL, clamp, smooth, rng } from './poc-common.js';

const KS0 = 1.04 / 322;                                   // 15a.js 에서 쓰던 크기(화면 단위/모델 단위) — 흐름의 수치는 이 크기를 기준으로 적혀 있음
const VORT = [[-1.0, 1.0, 0.20], [0.95, 1.3, -0.15], [0.25, 0.12, 0.13]];   // 소용돌이 자리(말 기준: 꼬리 뒤 위 / 머리 앞 위 / 배 아래)와 세기
const LX = -0.35, LY = 0.75, LZ = 0.55;                   // 형태를 읽히게 하는 빛의 방향

async function loadGlb(url) {
  const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf);
  let off = 12, json, bin;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    else if (type === 0x004E4942) bin = buf.slice(off + 8, off + 8 + len);
    off += 8 + len;
  }
  const acc = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }[a.componentType];
    return new T(bin, (v.byteOffset || 0) + (a.byteOffset || 0), a.count * n);
  };
  const prim = json.meshes[0].primitives[0], base = acc(prim.attributes.POSITION), index = acc(prim.indices);
  const frames = prim.targets.map(t => { const d = acc(t.POSITION), f = new Float32Array(base.length); for (let q = 0; q < f.length; q++) f[q] = base[q] + d[q]; return f; });
  return { base, index, frames };
}

export async function createHorse(THREE, { url = 'assets/horse/Horse.glb', count = 30000 } = {}) {
  const { base, index, frames } = await loadGlb(url);
  const noise = noiseTexture();
  const nv = base.length / 3, nt = index.length / 3, K = frames.length, N = count;
  const weld = new Uint32Array(nv), keyOf = new Map(); let ng = 0;
  for (let v = 0; v < nv; v++) { const k = Math.round(base[v * 3] * 20) + '_' + Math.round(base[v * 3 + 1] * 20) + '_' + Math.round(base[v * 3 + 2] * 20); if (!keyOf.has(k)) keyOf.set(k, ng++); weld[v] = keyOf.get(k); }
  const h3 = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
  const vn3 = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let fx = x - xi, fy = y - yi, fz = z - zi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), fx), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), fx), fy),
             L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), fx), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), fx), fy), fz);
  };
  const field = new Float32Array(nv); let lo = 9, hi = -9;           // 떨어져 나가는 순서: 꼬리와 엉덩이·등의 윗선부터, 다리와 머리는 끝까지
  for (let v = 0; v < nv; v++) {
    const x = base[v * 3], y = base[v * 3 + 1], z = base[v * 3 + 2];
    const n = vn3(x * 0.020, y * 0.020, z * 0.020) * 0.7 + vn3(x * 0.055 + 9, y * 0.055, z * 0.055) * 0.3;
    field[v] = 0.26 * n + 0.40 * clamp((z + 187) / 322, 0, 1) + 0.34 * (1 - smooth(30, 150, y));
    lo = Math.min(lo, field[v]); hi = Math.max(hi, field[v]);
  }
  for (let v = 0; v < nv; v++) field[v] = (field[v] - lo) / (hi - lo);

  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), gn = new Float32Array(ng * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aField', new THREE.BufferAttribute(field, 1));
  geo.setAttribute('aRest', new THREE.BufferAttribute(Float32Array.from(base), 3));
  geo.setIndex(new THREE.BufferAttribute(Uint16Array.from(index), 1));
  const MU = { uNoise: { value: noise }, uD: { value: 0 } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({         // 몸은 그리지 않고 깊이만 남김(뒤편의 점을 가리는 용도)
    uniforms: MU, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8,
    vertexShader: `attribute float aField; attribute vec3 aRest; varying vec3 vR; varying float vF;
      void main(){ vR = aRest; vF = aField; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uD; varying vec3 vR; varying float vF;
      ${NOISE_GLSL}
      void main(){ float f = vF + (vn(vR.zy*.11) + vn(vR.xy*.27+4.)*.5 - .75)*.075; if (f - uD*1.12 + .06 < 0.) discard; gl_FragColor = vec4(0.); }`,
  }));
  mesh.frustumCulled = false;

  const r = rng(77), area = new Float32Array(nt); let total = 0;
  for (let t = 0; t < nt; t++) {
    const a = index[t * 3] * 3, b = index[t * 3 + 1] * 3, c = index[t * 3 + 2] * 3;
    const ux = base[b] - base[a], uy = base[b + 1] - base[a + 1], uz = base[b + 2] - base[a + 2], vx = base[c] - base[a], vy = base[c + 1] - base[a + 1], vz = base[c + 2] - base[a + 2];
    total += area[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const tri = new Uint32Array(N * 3), bary = new Float32Array(N * 3), sf = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let x = r() * total, t = 0; while (t < nt - 1 && (x -= area[t]) > 0) t++;
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    tri.set([index[t * 3], index[t * 3 + 1], index[t * 3 + 2]], i * 3); bary.set([1 - u - v, u, v], i * 3);
    sf[i] = (1 - u - v) * field[tri[i * 3]] + u * field[tri[i * 3 + 1]] + v * field[tri[i * 3 + 2]]; sf[i] = 0.55 * sf[i] + 0.45 * r(); seed[i] = r();
  }
  const st = new Uint8Array(N), was = new Uint8Array(N), wait = new Float32Array(N), age = new Float32Array(N), life = new Float32Array(N);
  // (2026-12-03 추가) 몸에 붙어 있던 점이 떨어져 나오기까지의 기다림을 점마다 다르게 둠. 0 이면 세기가 갑자기 오를 때 수천 개가 같은 순간에 떨어져 나와 몸 모양 한 덩어리로 흘러감
  const WAIT0 = 2.5;
  for (let i = 0; i < N; i++) wait[i] = Math.random() * WAIT0;
  const pp = new Float32Array(N * 3), pu = new Float32Array(N * 3), ph = new Float32Array(N * 3).fill(NaN), pa = new Float32Array(N);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3).setUsage(THREE.DynamicDrawUsage));
  pg.setAttribute('aA', new THREE.BufferAttribute(pa, 1).setUsage(THREE.DynamicDrawUsage));
  const atlas = (() => {
    const G = 'o/:=m0b#+*1x-|.e', c = document.createElement('canvas'); c.width = 8 * 64; c.height = 2 * 64;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.font = '700 54px ui-monospace, Menlo, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < 16; i++) x.fillText(G[i], (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34);
    const t = new THREE.CanvasTexture(c); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
  })();
  const PU = { uAtlas: { value: atlas }, uRes: { value: new THREE.Vector2(1, 1) }, uCell: { value: 14 }, uT: { value: 0 }, uClipZ: { value: 1e9 }, uGamma: { value: 1 } };   // uGamma: 그리는 곳이 밝기를 다시 펴서 저장하는 그림(sRGB)이면 2.2 — 그러지 않으면 옅은 반짝임이 두세 배 밝고 굵게 나옴   // uClipZ: 이 깊이보다 앞(보는 사람 쪽)의 반짝임은 그리지 않음
  const points = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: PU, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `uniform vec2 uRes; uniform float uCell, uT, uClipZ; attribute float aA; varying float vA, vG, vHot;
      void main(){
        vec4 c = projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec2 ndc = c.xy/c.w, cell = floor((ndc*.5+.5)*uRes/uCell);
        c.xy = ((cell+.5)*uCell/uRes*2.-1.)*c.w;                                              // 가장 가까운 격자 칸에 놓임
        float h = fract(sin(dot(cell, vec2(12.9898,78.233)))*43758.5453), h2 = fract(h*57.31);
        float tw = pow(.5 + .5*sin(uT*(1.2 + 4.*h2) + h*40.), 2.);
        vHot = step(.80, h2);
        vA = aA*(.45 + .55*tw)*(1. + vHot*1.2);
        vG = floor(mod(h*16. + floor(uT*.8 + h2*7.), 16.));
        gl_Position = (aA > 0. && position.z < uClipZ) ? c : vec4(2.,2.,2.,1.);
        gl_PointSize = uCell*3.;
      }`,
    fragmentShader: `uniform sampler2D uAtlas; uniform float uGamma; varying float vA, vG, vHot;
      void main(){
        vec2 q = (gl_PointCoord - .5)*3.; float g = 0.;
        if (abs(q.x) < .5 && abs(q.y) < .5) g = texture2D(uAtlas, vec2((mod(vG,8.) + q.x + .5)/8., 1. - (floor(vG/8.) + q.y + .5)/2.)).a;
        float a = clamp(vA*(g*1.15 + exp(-dot(q,q)*7.)*(.03 + .16*vHot)), 0., 1.);
        gl_FragColor = vec4(vec3(pow(a, uGamma)), a);
      }`,
  }));
  points.frustumCulled = false; points.renderOrder = 2;
  const group = new THREE.Group(); group.add(mesh, points);

  const H = {
    group, N, flying: 0, lift: 0, box: new Float32Array(6), // box: 이번 자세의 몸이 차지하는 공간 상자 [x0,y0,z0,x1,y1,z1] (초원의 창을 몸에 맞추는 데 씀)
    setView(w, h, cell) { PU.uRes.value.set(w, h); PU.uCell.value = cell; },
    setClip(z) { PU.uClipZ.value = z; },
    setGamma(g) { PU.uGamma.value = g; },
    // s: { phase, x,y,z (발이 닿는 자리), fx,fz (달리는 방향, 길이 1), scale (모델 단위 → 공간 단위), E, D, steer, vx,vz (말의 속도), ex,ey,ez (보는 눈의 자리) }
    update(dt, t, s) {
      const U = s.scale / KS0, { fx, fz } = s;                         // 15a 의 화면 단위 하나가 이 공간에서 갖는 길이
      { // 자세: 앞뒤 장면 넷을 부드럽게 이어 붙이고 공간에 놓음
        const f = s.phase * K, i1 = Math.floor(f) % K, u = f - Math.floor(f), u2 = u * u, u3 = u2 * u;
        const F0 = frames[(i1 + K - 1) % K], F1 = frames[i1], F2 = frames[(i1 + 1) % K], F3 = frames[(i1 + 2) % K];
        const w0 = -0.5 * u3 + u2 - 0.5 * u, w1 = 1.5 * u3 - 2.5 * u2 + 1, w2 = -1.5 * u3 + 2 * u2 + 0.5 * u, w3 = 0.5 * u3 - 0.5 * u2;
        let low = 1e9, x0 = 1e9, x1 = -1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let q = 0; q < nv * 3; q += 3) {
          const mx = w0 * F0[q] + w1 * F1[q] + w2 * F2[q] + w3 * F3[q], my = w0 * F0[q + 1] + w1 * F1[q + 1] + w2 * F2[q + 1] + w3 * F3[q + 1], mz = w0 * F0[q + 2] + w1 * F1[q + 2] + w2 * F2[q + 2] + w3 * F3[q + 2];
          const lx = (mz + 18) * s.scale, lz = mx * s.scale;
          pos[q] = s.x + lx * fx - lz * fz; pos[q + 1] = s.y + my * s.scale; pos[q + 2] = s.z + lx * fz + lz * fx;
          if (pos[q + 1] < low) low = pos[q + 1];
          if (pos[q] < x0) x0 = pos[q]; if (pos[q] > x1) x1 = pos[q]; if (pos[q + 1] > y1) y1 = pos[q + 1];
          if (pos[q + 2] < z0) z0 = pos[q + 2]; if (pos[q + 2] > z1) z1 = pos[q + 2];
        }
        H.box[0] = x0; H.box[1] = low; H.box[2] = z0; H.box[3] = x1; H.box[4] = y1; H.box[5] = z1;
        H.lift = (low - s.y) / U;
        gn.fill(0);
        for (let k = 0; k < nt; k++) {
          const ia = index[k * 3], ib = index[k * 3 + 1], ic = index[k * 3 + 2], a = ia * 3, b = ib * 3, c = ic * 3;
          const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          let g = weld[ia] * 3; gn[g] += nx; gn[g + 1] += ny; gn[g + 2] += nz;
          g = weld[ib] * 3; gn[g] += nx; gn[g + 1] += ny; gn[g + 2] += nz;
          g = weld[ic] * 3; gn[g] += nx; gn[g + 1] += ny; gn[g + 2] += nz;
        }
        for (let v = 0; v < nv; v++) { const g = weld[v] * 3, l = Math.hypot(gn[g], gn[g + 1], gn[g + 2]) || 1; nor[v * 3] = gn[g] / l; nor[v * 3 + 1] = gn[g + 1] / l; nor[v * 3 + 2] = gn[g + 2] / l; }
        geo.attributes.position.needsUpdate = true;
      }
      // 반짝임: 몸에 붙어 있음(0) / 떨어져 흐름(1) / 돌아옴(2)
      const { E, D, steer } = s, us = 0.14 + 0.95 * E, S2 = 0.5;
      const vc = VORT.map(([x, y, g]) => [S2 * x, S2 * (y + steer * 0.55), g * (0.6 + 0.9 * E)]);
      const loose = 0.007 * E * U, level = Math.max(0.045, D * 1.12 - 0.06), kd = 1 - Math.exp(-5 * dt), kr = 1 - Math.exp(-5 * dt), idt = 1 / dt, far2 = (4.5 * U) ** 2;
      let flying = 0;
      for (let i = 0, q = 0; i < N; i++, q += 3) {
        const zone = sf[i] < level; let m = st[i];
        const a = tri[q] * 3, b = tri[q + 1] * 3, c = tri[q + 2] * 3, b0 = bary[q], b1 = bary[q + 1], b2 = bary[q + 2];
        const hx = b0 * pos[a] + b1 * pos[b] + b2 * pos[c], hy = b0 * pos[a + 1] + b1 * pos[b + 1] + b2 * pos[c + 1], hz = b0 * pos[a + 2] + b1 * pos[b + 2] + b2 * pos[c + 2];
        const known = ph[q] === ph[q], svx = known ? (hx - ph[q]) * idt : s.vx, svy = known ? (hy - ph[q + 1]) * idt : 0, svz = known ? (hz - ph[q + 2]) * idt : s.vz;
        ph[q] = hx; ph[q + 1] = hy; ph[q + 2] = hz;
        if (m === 0 && !zone) {
          if (!was[i]) {                              // 몸을 이루는 점: 표면 위 제자리. 보는 쪽을 향한 면이 받는 빛으로 밝기가 달라 형태가 읽힘
            let nx = nor[a], ny = nor[a + 1], nz = nor[a + 2]; if (nx * (s.ex - hx) + ny * (s.ey - hy) + nz * (s.ez - hz) < 0) { nx = -nx; ny = -ny; nz = -nz; }
            const j = loose * Math.sin(t * 9 + seed[i] * 50) + 0.004 * U;
            pp[q] = hx + nx * j; pp[q + 1] = hy + ny * j; pp[q + 2] = hz + nz * j;
            pa[i] = (0.42 + 0.58 * Math.max(0, LX * nx + LY * ny + LZ * nz)) * 0.17; continue;
          }
          was[i] = 0; st[i] = m = 2; pa[i] = 0;        // 다시 메워지는 자리: 뒤쪽 어딘가에서 모여듦
          const back = (0.1 + 0.6 * Math.random()) * U, side = (Math.random() - 0.5) * 0.2 * U;
          pp[q] = hx - fx * back - fz * side; pp[q + 1] = hy + (Math.random() - 0.35) * 0.3 * U; pp[q + 2] = hz - fz * back + fx * side;
        }
        if (zone) was[i] = 1;
        if (m === 0) {                                // 몸에서 빠져나간 자리 → 차례가 오면 표면에서 떨어져 나옴
          pa[i] = 0; wait[i] -= dt * (0.6 + 3.0 * E);
          if (wait[i] <= 0 && known) {
            st[i] = 1; age[i] = 0; life[i] = 1.3 + Math.random() * 1.9;
            pp[q] = hx; pp[q + 1] = hy; pp[q + 2] = hz;
            pu[q] = s.vx + (svx - s.vx) * 0.5 + (Math.random() - 0.5) * 0.1 * U; pu[q + 1] = svy * 0.5 + (Math.random() - 0.3) * 0.2 * U; pu[q + 2] = s.vz + (svz - s.vz) * 0.5;
          }
          continue;
        }
        if (m === 1 && !zone) st[i] = 2;
        else if (m === 2 && zone) { st[i] = 1; age[i] = 0; life[i] = 0.8 + 2.4 * seed[i]; pu[q] = s.vx; pu[q + 1] = 0; pu[q + 2] = s.vz; }
        if (st[i] === 2) {
          // (2026-12-03 추가) 돌아오는 점은 먼저 말이 이번 프레임에 움직인 만큼 같이 옮긴 뒤 제자리와의 차이를 줄임. 제자리만 늦게 따라가면 달리는 동안 끝까지 못 따라잡음
          if (known) { pp[q] += svx * dt; pp[q + 1] += svy * dt; pp[q + 2] += svz * dt; }
          let dx = hx - pp[q], dy = hy - pp[q + 1], dz = hz - pp[q + 2], d = Math.hypot(dx, dy, dz);
          if (d < 0.012 * U) { st[i] = 0; wait[i] = Math.random() * WAIT0; continue; }
          if (d > 1.1 * U) { const f = 1.1 * U / d; pp[q] = hx - dx * f; pp[q + 1] = hy - dy * f; pp[q + 2] = hz - dz * f; dx *= f; dy *= f; dz *= f; }
          pp[q] += dx * kr; pp[q + 1] += dy * kr; pp[q + 2] += dz * kr;
          pa[i] = Math.min(pa[i] + dt * 2.2, 0.5); flying++; continue;
        }
        // 흐르는 중: 말과 함께 나아가면서, 말 기준으로는 뒤로 흐르고 둘레의 소용돌이를 따라 돎. 제품의 높이가 흐름을 위아래로 휨
        const rx = pp[q] - s.x, rz = pp[q + 2] - s.z, ra = (rx * fx + rz * fz) / U, ry = (pp[q + 1] - s.y) / U;
        // (2026-12-03 수정) 뒤로 흐르는 빠르기를 점마다 더 다르게: 0.85~1.15배 → 0.4~1.6배 (평균은 그대로 1).
        // 거의 같은 빠르기로 흘러서, 몸에서 떨어져 나온 점들이 몸 모양을 유지한 채 반 몸길이쯤 뒤에 떠 있어 말이 두 마리로 겹쳐 보였음 (숨겨 보는 시험으로 확인)
        let ua = -us * (0.4 + 1.2 * seed[i]), uy = steer * 0.5 * (0.25 + us) + 0.06 * Math.sin(t * 2 + seed[i] * 40 + ra * 6);
        for (const o of vc) { const ax = ra - o[0], ay = ry - o[1], k = o[2] / (ax * ax + ay * ay + 0.012); ua -= ay * k; uy += ax * k; }
        const tx = s.vx + fx * ua * U, tz = s.vz + fz * ua * U;
        pu[q] += (tx - pu[q]) * kd; pu[q + 1] += (uy * U - pu[q + 1]) * kd; pu[q + 2] += (tz - pu[q + 2]) * kd;
        pp[q] += pu[q] * dt; pp[q + 1] += pu[q + 1] * dt; pp[q + 2] += pu[q + 2] * dt; age[i] += dt;
        const u = age[i] / life[i];
        if (u >= 1 || rx * rx + rz * rz > far2) { st[i] = 0; wait[i] = 0.1 + Math.random() * 0.7; pa[i] = 0; continue; }
        pa[i] = 0.75 * Math.min(1, age[i] * 8) * Math.pow(1 - u, 0.7); flying++;
      }
      pg.attributes.position.needsUpdate = pg.attributes.aA.needsUpdate = true;
      MU.uD.value = D; PU.uT.value = t; H.flying = flying;
    },
  };
  return H;
}

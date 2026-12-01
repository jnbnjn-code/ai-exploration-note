// p4-poc/common.js 를 그대로 옮긴 것(말·실크 모듈이 쓰는 작은 도구들). three 만 이 페이지의 것을 씀.
// 마우스는 "추적되는 제품"을 대신하는 입력일 뿐이라, 각 프로토타입은 제품 상태(회전·위치·기울기)만 읽는다.
import * as THREE from 'three';
export { THREE };

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
export const fmt = (v, d = 0) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 무늬 계산용 난수 그림. 화소마다 식으로 무늬를 만들지 않고 이 그림을 읽는다.
export function noiseTexture(n = 256, seed = 11) {
  const r = rng(seed), d = new Uint8Array(n * n * 4);
  for (let i = 0; i < d.length; i++) d[i] = r() * 256;
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
export const NOISE_GLSL = `
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return texture2D(uNoise,(i+f+.5)/256.).r; }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s/.9375; }
`;

export function stage() {
  const canvas = document.getElementById('gl'), overlay = document.getElementById('ui');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const ctx = overlay.getContext('2d');
  const size = { w: 1, h: 1, dpr: 1, aspect: 1 }, subs = [];
  function resize() {
    size.w = Math.max(1, canvas.clientWidth || innerWidth); size.h = Math.max(1, canvas.clientHeight || innerHeight);   // 캔버스가 차지한 크기(보통은 창 전체)
    size.dpr = Math.min(devicePixelRatio || 1, 2); size.aspect = size.w / size.h;
    renderer.setPixelRatio(size.dpr); renderer.setSize(size.w, size.h, false);
    overlay.width = Math.round(size.w * size.dpr); overlay.height = Math.round(size.h * size.dpr);
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    subs.forEach(f => f(size));
  }
  addEventListener('resize', resize); resize();
  return { canvas, overlay, renderer, ctx, size, onResize(f) { subs.push(f); f(size); } };
}

// 포인터: px·py 는 CSS 화소, x·y 는 화면 단위(세로 -1..1, 가로 -비율..비율, 위가 +).
export function pointer(canvas, size) {
  const p = { px: 0, py: 0, x: 0, y: 0, vx: 0, vy: 0, dx: 0, dy: 0, down: false, inside: false, used: false };
  let has = false, lx = 0, ly = 0, vInit = false;
  p.set = (px, py, down) => {
    if (has) { p.dx += px - p.px; p.dy += py - p.py; }
    p.px = px; p.py = py; has = true; p.inside = true; p.used = true;
    if (down !== undefined) p.down = down;
    p.x = (px / size.w * 2 - 1) * size.aspect; p.y = 1 - py / size.h * 2;
  };
  p.update = dt => {
    if (!vInit) { vInit = true; lx = p.x; ly = p.y; }
    const k = 1 - Math.exp(-14 * dt);
    p.vx += ((p.x - lx) / dt - p.vx) * k; p.vy += ((p.y - ly) / dt - p.vy) * k;
    lx = p.x; ly = p.y;
  };
  const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };          // 캔버스 안에서의 자리
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch (_) {} has = false; p.set(...at(e), true); });
  canvas.addEventListener('pointermove', e => p.set(...at(e)));
  const up = () => { p.down = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!p.down) p.inside = false; });
  return p;
}

// 그리기 루프. window.POC 로 시간을 손으로 넘길 수 있게 해 둔다(검증·나중에 스크롤 연결용).
export function run({ step, render, expose = {} }) {
  let last = performance.now(), t = 0, paused = false;
  const tick = now => {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    if (!paused) { t += dt; step(dt, t); render(t); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.POC = Object.assign(expose, {
    pause(v = true) { paused = v; },
    advance(sec, fn, each) {                       // each: 프레임마다 그리기(잔상처럼 그림이 쌓이는 효과를 볼 때)
      const n = Math.max(1, Math.round(sec * 60));
      for (let i = 0; i < n; i++) { if (fn) fn((i + 1) / n, i); t += 1 / 60; step(1 / 60, t); if (each) render(t); }
      if (!each) render(t); return t;
    },
  });
}

export function hud(text) {
  const el = document.getElementById('hud');
  if (el && el._t !== text) { el.textContent = text; el._t = text; }
}

// 제품을 대신하는 선화 상자. 회전 순서는 roll(z) → pitch(x) → yaw(y), three.js 와 같은 부호.
export function drawBox(ctx, cx, cy, s, yaw, pitch, roll, color) {
  const H = [0.42, 0.62, 0.26];
  const cy_ = Math.cos(yaw), sy_ = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const pts = [];
  for (let i = 0; i < 8; i++) {
    let x = (i & 1 ? 1 : -1) * H[0], y = (i & 2 ? 1 : -1) * H[1], z = (i & 4 ? 1 : -1) * H[2];
    const x1 = x * cr - y * sr, y1 = x * sr + y * cr;
    const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp;
    const x3 = x1 * cy_ + z2 * sy_, z3 = -x1 * sy_ + z2 * cy_;
    const k = 1 / (1 - z3 * 0.28);
    pts.push([cx + x3 * s * k, cy - y2 * s * k, z3]);
  }
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.lineJoin = 'round';
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
    const d = a ^ b; if (d !== 1 && d !== 2 && d !== 4) continue;
    const back = pts[a][2] + pts[b][2] < -0.05;
    ctx.globalAlpha = back ? 0.35 : 1; ctx.setLineDash(back ? [3, 3] : []);
    ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); ctx.stroke();
  }
  ctx.restore();
}

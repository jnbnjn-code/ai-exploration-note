// 손 관절 계산 — 숫자 배열만 씁니다 (three.js 없음).
// 브라우저의 hand3d.js(그리기)와 tools/handtrack(촬영한 영상에서 손 움직임을 읽어 내는 도구)이 똑같은 계산을 쓰도록 따로 뺐습니다.
// 좌표는 손 모델 그대로(단위 m): 손가락 -Y, 손바닥이 향하는 쪽 +X, 엄지 -Z.
//
// 관절 각도 21개(라디안)의 순서:
//   검지·중지·약지·새끼 각각 [벌림, 첫 마디 굽힘, 둘째 마디 굽힘, 끝 마디 굽힘]  → 16개
//   엄지 [뿌리 관절의 회전 x, y, z, 가운데 마디 굽힘, 끝 마디 굽힘]              → 5개

export const FINGERS = ["index", "middle", "ring", "pinky"];
export const CHAINS = [
  ...FINGERS.map((n) => [`${n}-finger-phalanx-proximal`, `${n}-finger-phalanx-intermediate`, `${n}-finger-phalanx-distal`, `${n}-finger-tip`]),
  ["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"],
];
export const N_ANGLES = 21;
const PALM_N = [1, 0, 0];

// ── 벡터·사원수 [x, y, z, w]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => mul(a, 1 / (len(a) || 1));
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qaxis = (axis, angle) => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
export const qvec = (v) => { const a = len(v); return a < 1e-9 ? [0, 0, 0, 1] : qaxis(mul(v, 1 / a), a); }; // 회전 벡터 → 사원수
export const qrot = (q, v) => { // 벡터를 사원수로 돌림
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q[3])), cross(q, t));
};
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];

// rest: { 관절 이름: { p: [x, y, z], q: [x, y, z, w] } } — 편 손(모델 그대로)의 관절 위치와 방향
export function makeRig(rest) {
  const chains = CHAINS.map((names, c) => {
    const p0 = names.map((n) => rest[n].p), q0 = names.map((n) => rest[n].q);
    // 굽히는 축: 손가락은 손바닥과 나란한 축 하나로만 접힘
    let hinge = unit(cross(unit(sub(p0[1], p0[0])), PALM_N));
    if (c === 4) {
      // 엄지: 관절 자체의 가로축. 굽혔을 때 엄지 끝이 손바닥 앞쪽으로 가는 방향을 양(+)으로 잡음
      hinge = qrot(q0[1], [1, 0, 0]);
      const palm = add(rest["middle-finger-phalanx-proximal"].p, [0.03, 0, 0]);
      const tipAt = (h) => add(p0[1], qrot(qaxis(h, 0.5), sub(p0[3], p0[1])));
      if (len(sub(tipAt(hinge), palm)) > len(sub(tipAt(mul(hinge, -1)), palm))) hinge = mul(hinge, -1);
    }
    return { names, p0, q0, hinge, thumb: c === 4 };
  });

  // 각도 → 관절 20개의 위치와 방향. out[사슬][마디] = { p, q }
  function solve(a) {
    return chains.map((ch, c) => {
      const o = c * 4;
      const first = ch.thumb ? qvec([a[16], a[17], a[18]]) : qmul(qaxis(PALM_N, a[o]), qaxis(ch.hinge, a[o + 1]));
      const bends = ch.thumb ? [first, qaxis(ch.hinge, a[19]), qaxis(ch.hinge, a[20])] : [first, qaxis(ch.hinge, a[o + 2]), qaxis(ch.hinge, a[o + 3])];
      let R = [0, 0, 0, 1], p = ch.p0[0];
      const out = [];
      for (let i = 0; i < 4; i++) {
        if (i > 0) p = add(p, qrot(R, sub(ch.p0[i], ch.p0[i - 1])));
        if (i < 3) R = qmul(R, bends[i]);
        out.push({ p, q: qmul(R, ch.q0[i]) });
      }
      return out;
    });
  }
  return { chains, solve };
}

// ── 엄지를 물건에 감아 쥔 자세를 '관절 각도'로 풉니다. 돌려주는 값: [뿌리 관절의 회전 x, y, z, 가운데 마디 굽힘, 끝 마디 굽힘] (위 21개 중 엄지 5개와 같은 뜻)
// 마디마다 향할 방향을 정해 주던 방식은 사람 손이 못 하는 자세(뿌리 관절이 80도 넘게 돌아감, 끝 마디가 뒤로 접힘)도 그대로 만들어 엄지두덩이 찌그러졌음.
// 여기서는 관절이 움직일 수 있는 범위 안에서만 찾음: 뿌리 관절은 cmcMax 까지(비틀림은 twistMax 까지), 바깥 두 마디는 한 축으로만 굽음.
//   obj: 쥘 물건 { a, b, r } — a→b 를 축으로 하는 굵기 r 의 둥근 막대 (손 모델 좌표, m)
//   opt.rad: 엄지 마디의 뼈에서 살갗까지 두께 [3개],  opt.level: 엄지 끝이 놓일 높이 — 검지 뿌리 관절에서 물건의 축을 따라(a→b) 잰 거리(m),  opt.gap: 물건 겉면에서 띄울 틈(m)
//   opt.length: 엄지 바깥 두 마디의 길이 비율 (기본 1. 그릴 때도 같은 비율로 줄여야 함 — hand3d.js 의 ch.len)
//   opt.pivotBack: 뿌리 관절이 실제로 도는 자리 — 모델의 엄지 뿌리뼈는 엄지두덩 한가운데에 있어서, 거기를 축으로 돌리면 손목 쪽 절반이 반대로 밀려 나와 엄지와 손목 사이가 불룩 꺾임.
//     뼈를 그 길이 방향 뒤쪽(손목 쪽)으로 pivotBack(m)만큼 물린 자리를 축으로 돌려, 엄지두덩이 손목에 붙은 채 통째로 손바닥 쪽으로 넘어오게 함 (사람 손의 엄지 뿌리 관절은 손목 바로 앞에 있음)
// 돌려주는 배열에는 그 축의 자리가 pivot 으로 붙어 있음
const THUMB_LIMIT = { cmcMax: 0.9, twistMax: 0.35, mcp: [-0.1, 0.95], ip: [-0.15, 1.2] };
export function solveThumb(rig, obj, opt = {}) {
  const ch = rig.chains[4], L = { ...THUMB_LIMIT, ...opt }, rad = opt.rad || [0.0135, 0.0115, 0.01], gap = opt.gap || 0, level = opt.level ?? 0.01;
  const seg = [0, 1, 2].map((i) => mul(sub(ch.p0[i + 1], ch.p0[i]), i ? opt.length || 1 : 1)), dir0 = seg.map(unit), // opt.length: 엄지 바깥 두 마디의 길이 비율
  pad0 = dir0.map((d) => unit(cross(ch.hinge, d))); // pad0: 굽히면 마디가 넘어가는 쪽 = 엄지 바닥(지문 쪽)
  const axis = sub(obj.b, obj.a), axisLen = len(axis), ax = axisLen ? mul(axis, 1 / axisLen) : [0, 0, 1];
  const foot = (p) => add(obj.a, mul(ax, dot(sub(p, obj.a), ax))); // 물건의 축(끝없이 긴 것으로 봄) 위에서 p 에 가장 가까운 점
  const pivot = sub(ch.p0[0], mul(dir0[0], opt.pivotBack ?? 0.02)), arm = sub(ch.p0[0], pivot), knuckle = rig.chains[0].p0[0];
  const fk = (x) => {
    const R0 = qvec([x[0], x[1], x[2]]), R1 = qmul(R0, qaxis(ch.hinge, x[3])), R2 = qmul(R1, qaxis(ch.hinge, x[4])), R = [R0, R1, R2], p = [add(pivot, qrot(R0, arm))];
    for (let i = 0; i < 3; i++) p.push(add(p[i], qrot(R[i], seg[i])));
    return { R, p };
  };
  const over = (v, lo, hi) => Math.max(0, lo - v) + Math.max(0, v - hi);
  function cost(x) {
    const { R, p } = fk(x);
    let c = 0;
    for (let i = 0; i < 3; i++) for (let k = 0; k <= 4; k++) { // 파고들지 않게 (엄지두덩이 물건 속으로 들어가면 그 자리에서 손의 윤곽선이 사라짐)
      const q = add(p[i], mul(sub(p[i + 1], p[i]), k / 4)), d = len(sub(q, foot(q))), pen = Math.max(0, obj.r + gap + rad[i] * (i ? 1 : 0.85) - d) * 100;
      c += (i ? 30 : 20) * pen * pen;
    }
    for (const i of [2, 3]) { const d = (len(sub(p[i], foot(p[i]))) - (obj.r + gap + rad[i - 1])) * 100; c += 3 * d * d; } // 끝 관절과 엄지 끝이 겉면에 닿게
    for (const i of [1, 2]) { // 엄지 바닥이 물건을 향하게
      const mid = mul(add(p[i], p[i + 1]), 0.5), inward = unit(sub(foot(mid), mid)), f = 1 - dot(qrot(R[i], pad0[i]), inward);
      c += (i === 2 ? 2 : 1) * f * f;
    }
    const along = (dot(sub(p[3], knuckle), ax) - level) * 100; c += 1.5 * along * along; // 엄지 끝의 높이: 검지와 마주 보는 자리
    const rv = [x[0], x[1], x[2]], turn = len(rv), twist = dot(rv, dir0[0]); // 관절의 한계
    c += 400 * over(turn, 0, L.cmcMax) ** 2 + 400 * over(twist, -L.twistMax, L.twistMax) ** 2 + 400 * over(x[3], L.mcp[0], L.mcp[1]) ** 2 + 400 * over(x[4], L.ip[0], L.ip[1]) ** 2;
    c += 0.15 * turn * turn + 2 * x[4] * x[4]; // 같은 결과면 뿌리 관절을 덜 돌리고 끝 마디를 덜 굽힌 쪽
    return c;
  }
  // 시작: 뿌리 마디를 손바닥이 향하는 쪽으로 한계의 0.8 배까지 기울인 자세 (엄지가 손가락들과 마주 보는 쪽에서 출발해야 물건의 앞을 가로지르는 답으로 감)
  const lean = unit(cross(dir0[0], PALM_N)), tilt = Math.min(L.cmcMax * 0.8, Math.acos(Math.max(-1, Math.min(1, dot(dir0[0], PALM_N)))));
  let best = null;
  for (const start of opt.seed ? [opt.seed] : [[...mul(lean, tilt), 0.4, 0.3], [...mul(lean, tilt * 0.6), 0.7, 0.5], [...add(mul(lean, tilt), mul(dir0[0], 0.25)), 0.2, 0.2]]) {
    const s = nelderMead(cost, start, 0.25);
    if (!best || s.cost < best.cost) best = s;
  }
  return Object.assign(best.x, { pivot });
}

// 미분 없이 최솟값 찾기 (Nelder–Mead). 변수가 몇 개뿐인 자세 풀이용
export function nelderMead(fn, x0, step = 0.2, iters = 900) {
  const n = x0.length;
  let S = [x0.slice(), ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? step : 0)))].map((x) => ({ x, cost: fn(x) }));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (let it = 0; it < iters; it++) {
    S.sort((a, b) => a.cost - b.cost);
    if (S[n].cost - S[0].cost < 1e-10) break;
    const c = S[0].x.map((_, i) => S.slice(0, n).reduce((s, p) => s + p.x[i], 0) / n), worst = S[n];
    const at = (t) => { const x = mix(c, worst.x, t); return { x, cost: fn(x) }; };
    const r = at(-1);
    if (r.cost < S[0].cost) { const e = at(-2); S[n] = e.cost < r.cost ? e : r; }
    else if (r.cost < S[n - 1].cost) S[n] = r;
    else { const k = at(r.cost < worst.cost ? -0.5 : 0.5); if (k.cost < Math.min(r.cost, worst.cost)) S[n] = k; else S = S.map((p, i) => (i ? ((p = { x: mix(S[0].x, p.x, 0.5) }), (p.cost = fn(p.x)), p) : p)); }
  }
  S.sort((a, b) => a.cost - b.cost);
  return S[0];
}

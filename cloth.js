// 천 계산(03-B, 16-B 공용). 점 격자를 줄로 이은 뒤, 매 걸음마다 줄 길이를 되맞추는 방식.
export class Cloth {
  // place(i,j) → [x,y,z] 처음 자리, pin(i,j) → 고정 여부, du·dv 를 주면 그 길이를 줄의 원래 길이로 쓴다.
  // wrap: 가로로 한 바퀴 이어 붙임(원통). slack: 늘어날 때만 당김(접히는 것은 막지 않음).
  // bend: 한 칸 건너 잇는 줄의 세기(0 이면 없음) — 주름이 잘게 꺾이지 않고 둥글게 말리게 한다. tangents: 가로 방향(올 방향)도 구해 둠.
  constructor({ cols, rows, wrap = false, place, pin = () => false, du, dv, shear = 0.5, slack = false, bend = 0, tangents = false }) {
    const n = cols * rows;
    Object.assign(this, { cols, rows, wrap, n, slack, du });
    const pos = this.pos = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3); this.acc = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3); this.fold = new Float32Array(n); this.inv = new Float32Array(n);
    if (tangents) this.tan = new Float32Array(n * 3);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i; pos.set(place(i, j), k * 3); this.inv[k] = pin(i, j) ? 0 : 1;
    }
    this.prev.set(pos);
    const A = [], B = [], R = [], S = [];
    const dist = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
    const add = (a, b, rest, s) => { A.push(a); B.push(b); R.push(rest ?? dist(a, b)); S.push(s); };
    const diag = du && dv ? Math.hypot(du, dv) : undefined;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i, i1 = i + 1 < cols ? i + 1 : (wrap ? 0 : -1);
      if (i1 >= 0) add(k, j * cols + i1, du, 1);
      if (j + 1 < rows) add(k, k + cols, dv, 1);
      if (shear && i1 >= 0 && j + 1 < rows) { add(k, (j + 1) * cols + i1, diag, shear); add(j * cols + i1, k + cols, diag, shear); }
      if (bend) {
        const i2 = i + 2 < cols ? i + 2 : (wrap ? (i + 2) % cols : -1);
        if (i2 >= 0) add(k, j * cols + i2, du ? du * 2 : undefined, bend);
        if (j + 2 < rows) add(k, k + 2 * cols, dv ? dv * 2 : undefined, bend);
      }
    }
    this.A = Uint32Array.from(A); this.B = Uint32Array.from(B); this.R = Float32Array.from(R); this.S = Float32Array.from(S);
  }

  step(h, damping = 0.015, iters = 4) {
    const { pos, prev, acc, inv, n, A, B, R, S, slack } = this, hh = h * h, keep = 1 - damping;
    for (let k = 0, q = 0; k < n; k++, q += 3) {
      if (inv[k]) for (let c = 0; c < 3; c++) {
        const x = pos[q + c]; pos[q + c] = x + (x - prev[q + c]) * keep + acc[q + c] * hh; prev[q + c] = x;
      }
      acc[q] = acc[q + 1] = acc[q + 2] = 0;
    }
    const m = A.length;
    for (let it = 0; it < iters; it++) for (let c = 0; c < m; c++) {
      const ka = A[c], kb = B[c], wa = inv[ka], wb = inv[kb], ws = wa + wb; if (!ws) continue;
      const a = ka * 3, b = kb * 3;
      const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 1e-9) continue;
      if (slack && d < R[c]) continue;
      const f = (d - R[c]) / d * S[c] / ws;
      pos[a] += dx * f * wa; pos[a + 1] += dy * f * wa; pos[a + 2] += dz * f * wa;
      pos[b] -= dx * f * wb; pos[b + 1] -= dy * f * wb; pos[b + 2] -= dz * f * wb;
    }
  }

  // 면의 방향(바람·음영용)과 가로로 뭉친 정도(fold: 0 펴짐 → 1 완전히 접힘).
  normals() {
    const { pos, nor, fold, tan, cols, rows, wrap, du } = this;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const il = i > 0 ? i - 1 : (wrap ? cols - 1 : i), ir = i < cols - 1 ? i + 1 : (wrap ? 0 : i);
      const ju = j > 0 ? j - 1 : j, jd = j < rows - 1 ? j + 1 : j;
      const a = (j * cols + il) * 3, b = (j * cols + ir) * 3, c = (ju * cols + i) * 3, d = (jd * cols + i) * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[d] - pos[c], vy = pos[d + 1] - pos[c + 1], vz = pos[d + 2] - pos[c + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1, k = j * cols + i;
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
      if (tan) { const ul = Math.hypot(ux, uy, uz) || 1; tan[k * 3] = ux / ul; tan[k * 3 + 1] = uy / ul; tan[k * 3 + 2] = uz / ul; }
      if (du) { const span = (il !== i ? 1 : 0) + (ir !== i ? 1 : 0); fold[k] = span ? 1 - Math.hypot(ux, uy, uz) / (span * du) : 0; }
    }
  }
}

// 천을 그릴 형상. wrap 이면 이음매 열을 한 번 더 넣어 무늬 좌표가 끊기지 않게 한다.
export function clothGeometry(THREE, cloth) {
  const { cols, rows, wrap } = cloth, C = cols + (wrap ? 1 : 0), n = C * rows;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), F = new Float32Array(n), I = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < C; i++) { const k = j * C + i; U[k * 2] = i / (C - 1); U[k * 2 + 1] = j / (rows - 1); }
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < C - 1; i++) { const a = j * C + i, b = a + 1, c = a + C, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('aFold', new THREE.BufferAttribute(F, 1));
  const T = cloth.tan ? new Float32Array(n * 3) : null;
  if (T) g.setAttribute('aTan', new THREE.BufferAttribute(T, 3));
  g.setIndex(I);
  g.sync = () => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < C; i++) {
      const s = j * cols + (i % cols), k = j * C + i;
      P[k * 3] = cloth.pos[s * 3]; P[k * 3 + 1] = cloth.pos[s * 3 + 1]; P[k * 3 + 2] = cloth.pos[s * 3 + 2];
      N[k * 3] = cloth.nor[s * 3]; N[k * 3 + 1] = cloth.nor[s * 3 + 1]; N[k * 3 + 2] = cloth.nor[s * 3 + 2];
      F[k] = cloth.fold[s];
      if (T) { T[k * 3] = cloth.tan[s * 3]; T[k * 3 + 1] = cloth.tan[s * 3 + 1]; T[k * 3 + 2] = cloth.tan[s * 3 + 2]; }
    }
    if (T) g.attributes.aTan.needsUpdate = true;
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.aFold.needsUpdate = true;
  };
  return g;
}

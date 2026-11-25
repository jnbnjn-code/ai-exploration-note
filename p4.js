// P4 — 제품 A/B 인터랙션 (콘셉트 시뮬레이션)
// 상태: explore → pickup → interact → return → explore. 사용자가 직접 건너뛸 수 없습니다.
(() => {
  const stage = document.getElementById("stage");
  if (!stage) return;
  const canvas = document.getElementById("world");
  const ctx = canvas.getContext("2d");
  const hint = document.getElementById("hint");
  const drop = document.getElementById("drop");
  const worldTag = document.getElementById("worldTag");
  const store = document.getElementById("store");
  const assets = (window.ASSETS && window.ASSETS.p4) || {};

  // 제품의 진열 위치(무대 대비 비율)와 들었을 때 위치
  // 가로 화면 / 세로 화면(모바일)에 따라 다릅니다
  const LAYOUT = {
    wide: { A: { x: 0.36, y: 0.58 }, B: { x: 0.64, y: 0.58 }, held: { x: 0.5, y: 0.56 } },
    tall: { A: { x: 0.28, y: 0.7 }, B: { x: 0.72, y: 0.7 }, held: { x: 0.5, y: 0.62 } },
  };
  const HOME = { A: { ...LAYOUT.wide.A }, B: { ...LAYOUT.wide.B } };
  const HELD = { ...LAYOUT.wide.held };
  const WORLD = {
    A: { dark: false, label: "World A (임시) — 제품을 따라 빛과 그림자가 움직임" },
    B: { dark: true, label: "World B (임시) — 제품 주변의 형태가 부풀고 밀려남" },
  };

  const products = {};
  stage.querySelectorAll(".product").forEach((el) => {
    const id = el.dataset.id;
    products[id] = { el, pos: { ...HOME[id] }, target: { ...HOME[id] }, scale: 1, tilt: 0 };
    const src = assets["product" + id] && assets["product" + id].src;
    if (src) {
      el.classList.add("has-image");
      el.querySelector("i").style.backgroundImage = `url("${src}")`;
    }
  });
  if (assets.store && assets.store.src) {
    store.classList.add("has-image");
    store.style.backgroundImage = `url("${assets.store.src}")`;
  }

  let state = "explore";
  let active = null; // "A" | "B"
  let reveal = 0; // 0 = 매장, 1 = 가상 공간
  let dragging = false;
  let moved = false;
  const visited = new Set();
  let last = null; // 마지막으로 경험한 제품
  const api = (window.P4 = { glow: 0 }); // glow 0~1: P5 전환 때 마지막 가상 공간을 다시 띄우는 정도
  let W = 0, H = 0;

  function setState(next) {
    state = next;
    stage.dataset.state = next;
    stage.querySelectorAll(".steps li").forEach((li) => li.classList.toggle("on", li.dataset.step === next));
    if (next === "explore") {
      hint.textContent = visited.size
        ? "다른 제품을 집어 보거나, 스크롤해 계속 보세요"
        : "제품을 선택해 집어 보세요";
    } else if (next === "interact") {
      hint.textContent = "제품을 드래그해 움직여 보세요";
    } else {
      hint.textContent = "";
    }
  }

  // ── 스크롤 잠금: 제품을 들고 있는 동안 페이지가 넘어가지 않게 합니다
  let locked = false;
  const block = (e) => { if (locked) e.preventDefault(); };
  const blockKeys = (e) => {
    if (!locked) return;
    if (e.key === "Escape") return putDown();
    if ([" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) e.preventDefault();
  };
  window.addEventListener("wheel", block, { passive: false });
  window.addEventListener("touchmove", block, { passive: false });
  window.addEventListener("keydown", blockKeys);

  // ── 집기
  function pickUp(id) {
    if (state !== "explore") return;
    active = id;
    moved = false;
    const p = products[id];
    p.el.classList.add("held");
    p.target = { ...HELD };
    worldTag.textContent = WORLD[id].label;
    drop.classList.remove("near");
    // 무대가 화면에 꽉 차지 않은 상태라면 고정 구간의 끝으로 맞춥니다
    const pin = stage.closest(".pin");
    if (pin && Math.abs(stage.getBoundingClientRect().top) > 1) {
      window.scrollTo({ top: pin.offsetTop + (pin.offsetHeight - window.innerHeight) * 0.7, behavior: "smooth" });
    }
    locked = true;
    setState("pickup");
  }

  // ── 내려놓기
  function putDown() {
    if (state !== "interact") return;
    dragging = false;
    const p = products[active];
    p.el.classList.remove("dragging");
    p.target = { ...HOME[active] };
    setState("return");
  }

  Object.entries(products).forEach(([id, p]) => {
    p.el.addEventListener("click", () => pickUp(id));
    p.el.addEventListener("pointerdown", (e) => {
      if (state !== "interact" || id !== active) return;
      dragging = true;
      p.el.classList.add("dragging");
      p.el.setPointerCapture(e.pointerId);
    });
    p.el.addEventListener("pointermove", (e) => {
      if (!dragging || id !== active) return;
      const r = stage.getBoundingClientRect();
      p.target.x = Math.min(0.94, Math.max(0.06, (e.clientX - r.left) / r.width));
      p.target.y = Math.min(0.86, Math.max(0.16, (e.clientY - r.top) / r.height));
      if (!moved) {
        moved = true;
        hint.textContent = "제자리에 내려놓으면 매장으로 돌아갑니다";
      }
    });
    const end = () => {
      if (!dragging || id !== active) return;
      dragging = false;
      p.el.classList.remove("dragging");
      if (nearHome(p.target)) putDown();
    };
    p.el.addEventListener("pointerup", end);
    p.el.addEventListener("pointercancel", end);
  });
  drop.addEventListener("click", putDown);

  function nearHome(pos) {
    const h = HOME[active];
    return Math.hypot((pos.x - h.x) * W, (pos.y - h.y) * H) < Math.max(W * 0.07, 56);
  }

  // ── 크기
  function resize() {
    const r = stage.getBoundingClientRect();
    W = r.width;
    H = r.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const L = W < H ? LAYOUT.tall : LAYOUT.wide;
    Object.assign(HELD, L.held);
    ["A", "B"].forEach((id) => {
      Object.assign(HOME[id], L[id]);
      const pr = products[id];
      if (pr && id !== active) { pr.pos = { ...HOME[id] }; pr.target = { ...HOME[id] }; }
      const plinth = stage.querySelector(`.plinth[data-for="${id}"]`);
      plinth.style.left = HOME[id].x * 100 + "%";
      plinth.style.top = (HOME[id].y + 0.08) * 100 + "%";
    });
    store.querySelector(".store-floor").style.height = (1 - HOME.A.y - 0.08) * 100 + "%";
  }
  window.addEventListener("resize", resize);
  resize();

  // ── 가상 공간 그리기 (임시). 실제 에셋이 오면 이 두 함수만 교체합니다.
  const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;

  // World A — 제품이 광원. 기둥의 밝기와 그림자 방향이 제품 위치를 따라 바뀝니다.
  const posts = [];
  [[0.46, 7, 0.16], [0.62, 6, 0.22], [0.8, 5, 0.3]].forEach(([y, n, h], row) => {
    for (let i = 0; i < n; i++) posts.push({ x: (i + 0.5 + (row % 2 ? 0.15 : -0.1)) / n, y, h });
  });
  function drawWorldA(px, py) {
    ctx.fillStyle = "#dde5e8";
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(px, py, 0, px, py, W * 0.48);
    g.addColorStop(0, "rgba(255,238,216,0.95)");
    g.addColorStop(1, "rgba(255,238,216,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.lineCap = "round";
    posts.forEach((p) => {
      const bx = p.x * W, by = p.y * H, h = p.h * Math.min(H, W * 0.8), w = h * 0.2;
      const dx = bx - px, dy = by - py, d = Math.hypot(dx, dy) || 1;
      const len = h * (0.5 + (d / W) * 1.8);
      ctx.strokeStyle = "rgba(45,55,65,0.14)";
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + (dx / d) * len, by + (dy / d) * len * 0.6);
      ctx.stroke();
    });
    posts.forEach((p) => {
      const bx = p.x * W, by = p.y * H, h = p.h * Math.min(H, W * 0.8), w = h * 0.2;
      const d = Math.hypot(bx - px, by - h / 2 - py);
      const t = Math.exp(-Math.pow(d / (W * 0.3), 2));
      ctx.fillStyle = mix([176, 188, 194], [246, 186, 138], t);
      ctx.beginPath();
      ctx.roundRect(bx - w / 2, by - h, w, h, w / 2);
      ctx.fill();
    });
  }

  // World B — 제품이 형태를 밀어냅니다. 가까운 원일수록 커지고 바깥으로 밀려납니다.
  function drawWorldB(px, py) {
    ctx.fillStyle = "#17191c";
    ctx.fillRect(0, 0, W, H);
    const tall = W < H, S = Math.max(W, H); // 세로 화면에서는 격자를 세로로 배치
    const cols = tall ? 7 : 14, rows = tall ? 14 : 7, base = S * 0.011;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const cx = ((i + 0.5) / cols) * W, cy = ((j + 0.5) / rows) * H;
        const dx = cx - px, dy = cy - py, d = Math.hypot(dx, dy) || 1;
        const t = Math.exp(-Math.pow(d / (S * 0.24), 2));
        const x = cx + (dx / d) * t * S * 0.035, y = cy + (dy / d) * t * S * 0.035;
        const r = base * (1 + t * 2.6);
        ctx.strokeStyle = `rgba(255,255,255,${0.18 + t * 0.7})`;
        ctx.lineWidth = 1 + t * 1.5;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.moveTo(x, y);
        ctx.lineTo(x - (dx / d) * r, y - (dy / d) * r);
        ctx.stroke();
      }
    }
  }

  // ── 매 프레임
  function frame() {
    Object.entries(products).forEach(([id, p]) => {
      const k = dragging && id === active ? 0.35 : 0.1;
      const vx = (p.target.x - p.pos.x) * k;
      p.pos.x += vx;
      p.pos.y += (p.target.y - p.pos.y) * k;
      const held = id === active && state !== "return";
      p.scale += ((held ? 1.35 : 1) - p.scale) * 0.1;
      p.tilt += (Math.max(-14, Math.min(14, vx * W * 0.9)) - p.tilt) * 0.2;
      p.el.style.transform =
        `translate(${p.pos.x * W}px, ${p.pos.y * H}px) translate(-50%, -50%) scale(${p.scale}) rotate(${p.tilt}deg)`;
    });

    const goal = state === "pickup" || state === "interact" ? 1 : 0;
    reveal += (goal - reveal) * 0.075;

    if (active) {
      const h = HOME[active], p = products[active];
      canvas.style.clipPath = `circle(${reveal * Math.hypot(W, H)}px at ${h.x * W}px ${h.y * H}px)`;
      drop.style.transform = `translate(${h.x * W}px, ${h.y * H}px)`;
      (active === "A" ? drawWorldA : drawWorldB)(p.pos.x * W, p.pos.y * H);
      stage.classList.toggle("dark", WORLD[active].dark && reveal > 0.5);
      if (state === "interact") drop.classList.toggle("near", nearHome(p.pos));

      if (state === "pickup" && reveal > 0.985) setState("interact");
      if (state === "return" && reveal < 0.01) {
        reveal = 0;
        canvas.style.clipPath = "circle(0 at 50% 50%)";
        p.el.classList.remove("held");
        visited.add(active);
        last = active;
        active = null;
        locked = false;
        setState("explore");
      }
    } else if (last && api.glow > 0.001) {
      // P5로 넘어갈 때: 마지막으로 본 가상 공간이 다시 번지듯 나타납니다
      const h = HOME[last];
      canvas.style.clipPath = "none";
      canvas.style.opacity = api.glow;
      (last === "A" ? drawWorldA : drawWorldB)(h.x * W, h.y * H);
    } else if (canvas.style.clipPath === "none") {
      canvas.style.clipPath = "circle(0 at 50% 50%)";
    }
    if (active) canvas.style.opacity = 1;
    requestAnimationFrame(frame);
  }
  setState("explore");
  requestAnimationFrame(frame);
})();

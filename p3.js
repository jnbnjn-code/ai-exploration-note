// P3 — 실물을 다루는 행동(왼쪽, 실선)과 가상 요소의 반응(오른쪽, 점선)을 한 쌍으로 보여 줍니다.
// 커서를 올리면 위아래 = 들어 올리기, 좌우 = 기울이기. 손을 떼면 스스로 천천히 움직입니다.
(() => {
  const canvas = document.getElementById("insightCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const INK = "#1f1f1f";
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0;
  let lift = 0.5, tilt = 0; // 현재 값: lift 0(놓임)~1(들림), tilt 라디안
  let goal = null; // 커서가 정한 목표. null 이면 자동 재생
  let idleAt = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    goal = { lift: Math.min(1, Math.max(0, 1.15 - y * 1.3)), tilt: (x - 0.5) * 1.1 };
  });
  canvas.addEventListener("pointerleave", () => { goal = null; idleAt = performance.now(); });

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const floor = H * 0.84, u = Math.min(H, W * 0.33); // u: 크기 기준 (좁은 화면에서는 폭에 맞춤)
    const lx = W * 0.26, rx = W * 0.74;
    ctx.lineJoin = "round"; ctx.lineCap = "round";

    // ── 왼쪽: 실물 (실선)
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(W * 0.08, floor); ctx.lineTo(W * 0.44, floor); ctx.stroke();
    // 바닥의 그림자: 들수록 작고 옅어짐
    ctx.globalAlpha = 0.12 * (1 - lift * 0.7);
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.ellipse(lx, floor, u * 0.13 * (1 - lift * 0.45), u * 0.012, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // 사물: 뚜껑 있는 원통
    const ow = u * 0.17, oh = u * 0.27, ry = ow * 0.16;
    ctx.save();
    ctx.translate(lx, floor - ry - lift * u * 0.3);
    ctx.rotate(tilt);
    ctx.fillStyle = "#f9f8f6";
    ctx.beginPath();
    ctx.moveTo(-ow / 2, -oh);
    ctx.lineTo(-ow / 2, 0);
    ctx.ellipse(0, 0, ow / 2, ry, 0, Math.PI, 0, true);
    ctx.lineTo(ow / 2, -oh);
    ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -oh, ow / 2, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -oh * 0.72, ow / 2, ry, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();

    // ── 가운데: 연결
    const my = H * 0.5;
    ctx.strokeStyle = INK; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W * 0.455, my); ctx.lineTo(W * 0.545, my);
    ctx.moveTo(W * 0.545 - 7, my - 5); ctx.lineTo(W * 0.545, my); ctx.lineTo(W * 0.545 - 7, my + 5);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // ── 오른쪽: 가상 (점선). 들린 만큼 펼쳐지고, 기운 만큼 함께 기웁니다.
    ctx.setLineDash([3, 5]); ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.ellipse(rx, floor, u * 0.2, u * 0.018, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.85;
    const n = 9, spread = 0.06 + lift * 1.25, len = u * (0.3 + lift * 0.34);
    ctx.save();
    ctx.translate(rx, floor);
    ctx.rotate(tilt);
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 2 * spread;
      const wdt = len * (0.05 + lift * 0.13);
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-wdt, -len * 0.35, -wdt, -len * 0.8, 0, -len);
      ctx.bezierCurveTo(wdt, -len * 0.8, wdt, -len * 0.35, 0, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  function frame(now) {
    let gl, gt;
    if (goal) { gl = goal.lift; gt = goal.tilt; }
    else if (still) { gl = 0.6; gt = 0.2; }
    else {
      const t = (now - idleAt) / 1000;
      gl = 0.5 - 0.5 * Math.cos(t * 0.9);
      gt = 0.38 * Math.sin(t * 0.55);
    }
    lift += (gl - lift) * 0.08;
    tilt += (gt - tilt) * 0.08;
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

// P4 고정 화면의 스크롤 진행: 글라스 진입 → 매장(제품 인터랙션) → 흐려지며 P5
(() => {
  const pin = document.getElementById("application");
  const layer = document.getElementById("glasses");
  const stage = document.getElementById("stage");
  const value = document.getElementById("value");
  const cfg = window.ASSETS && window.ASSETS.p4 && window.ASSETS.p4.glasses;
  if (!pin || !layer || !cfg) return;
  const far = document.getElementById("g1");
  const front = document.getElementById("g3");
  [[far, cfg.far], [front, cfg.front]].forEach(([el, c]) => {
    el.style.backgroundImage = `url("${c.src}")`;
    el.style.transformOrigin = `${c.focus[0]}% ${c.focus[1]}%`;
  });

  // 고정 구간(0~1) 안의 배분
  const ENTRY_END = 0.63; // 0 ~ 0.63: 글라스 진입
  const BLUR = [0.78, 0.9]; // 0.63 ~ 0.78: 매장에 머무는 구간, 이후 흐려짐
  const TEXT = [0.84, 0.93]; // P5 텍스트 등장. 0.93 ~ 1: P5에 머무는 구간

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const span = (q, a, b) => clamp((q - a) / (b - a)); // q 가 a→b 를 지나는 동안 0→1
  const ease = (t) => t * t * (3 - 2 * t);
  let p = -1;

  function frame() {
    const range = pin.offsetHeight - window.innerHeight;
    const target = clamp(-pin.getBoundingClientRect().top / range);
    p = p < 0 ? target : p + (target - p) * 0.14;
    if (Math.abs(target - p) < 0.0004) p = target;
    const q = clamp(p / ENTRY_END);

    // 1) 멀리서 본 글라스가 나타나 다가옴
    far.style.opacity = span(q, 0.02, 0.14) * (1 - span(q, 0.44, 0.58));
    // 세로 화면에서는 글라스 전체가 폭 안에 들어오도록 작게 시작합니다
    const s0 = Math.min(1, window.innerWidth / (far.offsetWidth * 0.42));
    far.style.transform = `scale(${s0 + (cfg.far.zoom - s0) * ease(span(q, 0.06, 0.58))})`;
    // 2) 정면 컷으로 넘어가고, 렌즈가 화면을 가득 채움
    front.style.opacity = span(q, 0.44, 0.58) * (1 - span(q, 0.9, 1));
    front.style.transform = `scale(${1 + (cfg.front.zoom - 1) * ease(span(q, 0.6, 0.94))})`;
    // 3) 렌즈 너머의 매장이 드러남
    layer.style.backgroundColor = q > 0.6 ? "transparent" : "";
    layer.classList.toggle("done", q >= 1);

    // 4) 매장(또는 마지막으로 본 가상 공간)이 흐려지고 P5 텍스트가 나타남
    const v = ease(span(p, BLUR[0], BLUR[1]));
    stage.style.filter = v > 0.001 ? `blur(${v * 64}px)` : "";
    stage.style.transform = v > 0.001 ? `scale(${1 + v * 0.12})` : "";
    stage.style.pointerEvents = v > 0.02 ? "none" : "";
    if (window.P4) window.P4.glow = v;
    value.style.backgroundColor = `rgba(255,255,255,${v * 0.6})`;
    value.style.opacity = v > 0 ? 1 : 0;
    value.firstElementChild.style.opacity = ease(span(p, TEXT[0], TEXT[1]));

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

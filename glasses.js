// P4 고정 화면의 스크롤 진행: 글라스 진입 → 매장(제품 인터랙션) → 흐려지며 P5
// 3D 안경 자체는 glasses3d.js 가 그리고, 여기서는 스크롤 진행값만 넘겨줍니다.
(() => {
  const pin = document.getElementById("application");
  const layer = document.getElementById("glasses");
  const stage = document.getElementById("stage");
  const value = document.getElementById("value");
  if (!pin || !layer) return;

  // 고정 구간(0~1) 안의 배분. (2026-12-02: 제품을 흔드는 구간을 늘리며 고정 구간이 900vh → 954vh → 1104.7vh 로 길어짐. 아래 값은 다른 구간의 실제 스크롤 길이가 그대로이도록 다시 계산한 비율)
  const ENTRY_END = 0.2785; // 0 ~ 0.365: 글라스 진입
  const BLUR = [0.8956, 0.9453]; // 0.44 ~ 0.86: 손이 제품 A, B 를 차례로 집는 구간(p4.js), 이후 흐려짐
  const TEXT = [0.9186, 0.9567]; // P5 텍스트 등장. 이후는 P5에 머무는 구간

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const span = (q, a, b) => clamp((q - a) / (b - a)); // q 가 a→b 를 지나는 동안 0→1
  const ease = (t) => t * t * (3 - 2 * t);
  let p = -1;
  let lastQ = -1;

  // ── P5 글자 등장: P1~P3 와 같은 방식 (deck.js 와 같은 값)
  //   12px 아래에서 제자리로 올라오며 옅게 나타남. 등장 1초 / 퇴장 0.4초 / 요소 사이 80ms, 제목의 줄 사이 55ms. 두 번째 판은 첫 번째보다 120ms 늦게
  //   판이 스크롤을 따라 나타난 뒤(판이 60% 보일 때) 글자가 한 번 재생됩니다
  const E_FADE = "cubic-bezier(0.5, 0, 0.5, 1)", E_ENTER = "cubic-bezier(0, 0, 0.2, 1)", E_EXIT = "cubic-bezier(0.4, 0, 1, 1)";
  const TT = { enter: 1000, exit: 400, dist: 12, stagger: 80, line: 55, col: 120 };
  const parts = [];
  [...value.firstElementChild.children].forEach((col, ci) => {
    let at = ci * TT.col;
    const eyebrow = col.querySelector(".eyebrow");
    if (eyebrow) { parts.push({ el: eyebrow, delay: at }); at += TT.stagger; }
    const h2 = col.querySelector("h2");
    if (h2) {
      h2.innerHTML = h2.innerHTML.split(/<br[^>]*>/i).map((s) => `<span class="ln">${s}</span>`).join("");
      h2.querySelectorAll(".ln").forEach((ln) => { parts.push({ el: ln, delay: at }); at += TT.line; });
      at += TT.stagger - TT.line;
    }
    const body = col.querySelector(".body");
    if (body) parts.push({ el: body, delay: at });
  });
  let textOn = null;
  function setText(on) {
    if (on === textOn) return;
    const first = textOn === null;
    textOn = on;
    for (const part of parts) {
      part.el.getAnimations().forEach((a) => a.cancel());
      part.el.style.opacity = on ? "" : "0";
      if (on) {
        const o = { duration: TT.enter, delay: part.delay, fill: "backwards" };
        part.el.animate([{ opacity: 0 }, { opacity: 1 }], { ...o, easing: E_FADE });
        part.el.animate([{ transform: `translateY(${TT.dist}px)` }, { transform: "none" }], { ...o, easing: E_ENTER });
      } else if (!first) {
        part.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TT.exit, easing: E_FADE });
      }
    }
  }

  function frame() {
    const range = pin.offsetHeight - window.innerHeight;
    const target = clamp(-pin.getBoundingClientRect().top / range);
    p = p < 0 ? target : p + (target - p) * 0.14;
    if (Math.abs(target - p) < 0.0004) p = target;
    const q = clamp(p / ENTRY_END);

    // 1~3) 안경이 다가오며 정면으로 돌고, 렌즈 안으로 들어가 매장이 드러남
    const done = q >= 1;
    layer.classList.toggle("done", done);
    if (window.GLASSES3D) {
      layer.classList.add("ready");
      // 고정 구간이 화면에 걸쳐 있는 동안은 매 프레임 다시 그립니다 (창 크기 변경 등으로 그림이 지워져도 바로 복구)
      const box = pin.getBoundingClientRect();
      const onScreen = box.top < window.innerHeight && box.bottom > 0;
      if (!done && (onScreen || q !== lastQ)) window.GLASSES3D.render(q);
      layer.style.opacity = 1 - span(q, 0.95, 1);
      // 렌즈가 뚫리기 전까지는 불투명한 바탕을 깔아, 어떤 경우에도 뒤의 매장이 먼저 비치지 않게 합니다
      layer.style.backgroundColor = q < 0.56 ? "" : "transparent";
    } else {
      layer.style.opacity = 1 - span(q, 0.7, 1); // 3D를 못 불러온 경우: 배경이 걷히며 매장이 나타남
    }
    lastQ = q;

    // 4) 매장(또는 마지막으로 본 가상 공간)이 흐려지고 P5 텍스트가 나타남
    const v = ease(span(p, BLUR[0], BLUR[1]));
    stage.style.filter = v > 0.001 ? `blur(${v * 64}px)` : "";
    stage.style.transform = v > 0.001 ? `scale(${1 + v * 0.12})` : "";
    stage.style.pointerEvents = v > 0.02 ? "none" : "";
    if (window.P4) window.P4.glow = 0; // P5 로 넘어갈 때 마지막 가상 공간(제품 B 의 천)을 다시 띄우지 않음. 매장만 흐려짐 (이전: = v)
    // 매장 공간으로 걸어 들어가는 정도: 렌즈가 열릴 때는 멀리서 전체가 보이고, 안경이 사라지며 제품 앞에 도착
    window.STORE_ZOOM = ease(span(p, 0.1754, 0.2938));
    window.PIN_P = p;
    value.style.backgroundColor = `rgba(255,255,255,${Math.min(1, v * 1.25)})`; // 흐려진 무대가 흰 바탕으로 완전히 덮인 뒤 P5 의 판이 나타남
    value.style.opacity = v > 0 ? 1 : 0;
    const tv = ease(span(p, TEXT[0], TEXT[1]));
    value.firstElementChild.style.opacity = tv; // 회색 판은 스크롤을 따라 나타남
    setText(tv >= 0.6); // 글자는 판이 어느 정도 보인 뒤 차례로 등장

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

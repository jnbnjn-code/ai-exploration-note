// P1~P3: 틀(제목 자리·그림 자리·본문 자리)은 화면에 고정하고, 스크롤에 따라 안의 내용만 교체합니다.
// 전환은 스크롤을 따라 진행됩니다(스크롤은 smooth.js 가 부드럽게 만들어 줌).
// 글자(머리말·제목·본문)는 제자리에서 옅어졌다 다음 글자로 바뀌고, 그림 영역은 스크롤되듯 위로 밀려 나가며 다음 그림이 아래에서 따라 올라옵니다.
// 자동으로 넘기거나 마무리하지 않고, 스크롤한 만큼만 진행합니다.
(() => {
  const deck = document.getElementById("deck");
  if (!deck) return;
  const mobile = window.matchMedia("(max-width: 900px)");
  // 고정 구간의 배분(단위 vh). HOLD × 3 + TRANS × 2 + 100 이 styles.css 의 .deck 높이입니다
  const HOLD = 30; // 각 화면에 머무는 길이
  const TRANS = 110; // 전환 한 번의 길이
  const SHIFT = 0.12; // 그림이 나가고 들어올 때 움직이는 거리 (그림 영역 높이에 대한 비율)

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const span = (q, a, b) => clamp((q - a) / (b - a)); // q 가 a→b 를 지나는 동안 0→1
  const ease = (t) => t * t * (3 - 2 * t);
  const out3 = (t) => 1 - Math.pow(1 - t, 3);

  // ── 글자 등장 (참고: infinitegarden.com 의 값 그대로)
  //   흐림이나 큰 움직임 없이, 12px 아래에서 제자리로 올라오며 나타남. 투명도와 이동에 서로 다른 가감속 곡선을 씀
  //   등장 1초 / 퇴장 0.4초 / 요소 사이 80ms, 제목의 줄 사이 55ms
  //   스크롤 양에 맞춰 진행하지 않고, 전환의 가운데를 지나는 순간 한 번 재생됩니다
  const E_FADE = "cubic-bezier(0.5, 0, 0.5, 1)", E_ENTER = "cubic-bezier(0, 0, 0.2, 1)", E_EXIT = "cubic-bezier(0.4, 0, 1, 1)";
  const T = { enter: 1000, exit: 400, dist: 12, stagger: 80, line: 55, wait: 220 };

  function textParts(el) {
    const parts = [];
    let at = 0;
    const eyebrow = el.querySelector(".eyebrow");
    if (eyebrow) { parts.push({ el: eyebrow, delay: at }); at += T.stagger; }
    // 제목: <br> 로 나뉜 줄마다 따로 움직이도록 감쌐
    const h2 = el.querySelector("h2");
    if (h2) {
      h2.innerHTML = h2.innerHTML.split(/<br[^>]*>/i).map((s) => `<span class="ln">${s}</span>`).join("");
      h2.querySelectorAll(".ln").forEach((ln) => { parts.push({ el: ln, delay: at }); at += T.line; });
      at += T.stagger - T.line;
    }
    const body = el.querySelector(".slide-body");
    if (body) [...body.children].forEach((b) => { parts.push({ el: b, delay: at }); at += T.stagger; });
    return parts;
  }

  const slides = [...deck.querySelectorAll(".slide")].map((el, i) => ({
    el,
    first: i === 0, // P1: 표지 위로 올라올 때 그림도 글자와 함께 서서히 나타남
    blocks: [el.querySelector(".slide-head"), el.querySelector(".slide-body")], // 글자 묶음(머리말+제목, 본문)
    parts: textParts(el), // 제자리에서 바뀌는 글자 조각들(머리말 · 제목의 각 줄 · 본문 덩어리)
    panels: el.querySelector(".panels"), // 스크롤되듯 밀려 나가고 들어오는 그림 영역
    on: null,
  }));
  const last = slides.length - 1;
  const AT = slides.slice(0, last).map((_, k) => HOLD + k * (TRANS + HOLD)); // 전환이 시작되는 자리

  // 영상은 화면에 드러나기 시작할 때 처음부터 재생하고, 가려지면 멈춥니다 (main.js 가 켜 둔 자동 재생은 끔)
  const videos = [...deck.querySelectorAll("video")];
  for (const v of videos) { v.autoplay = false; v.removeAttribute("autoplay"); v.pause(); v._on = false; }
  function setPlaying(v, on) {
    if (v._on === on) return;
    v._on = on;
    if (on) { try { v.currentTime = 0; } catch (e) {} const r = v.play(); if (r && r.catch) r.catch(() => {}); } else v.pause();
  }
  function play(s, on) {
    if (s.on === on) return;
    s.on = on;
    s.el.querySelectorAll("video").forEach((v) => setPlaying(v, on));
  }
  let inView = false; // 고정 구간이 화면에 걸쳐 있는지 (표지 위로 P1 이 올라오기 시작하면 참)

  // a: 이 화면이 들어오는 전환의 진행(다 들어왔으면 1), b: 이 화면이 나가는 전환의 진행(아직이면 0)
  function apply(s, a, b) {
    const on = a > 0 && b < 1;
    s.el.style.visibility = on ? "visible" : "hidden";
    play(s, on && inView && a > 0.48 && b < 0.4); // 그림이 보이는 동안
    if (!on) return;
    s.el.style.pointerEvents = a >= 1 && b <= 0 ? "" : "none";

    // 글자: 스크롤을 따라 나타나고 사라집니다 (머리말 → 제목 줄 → 본문 순으로 조금씩 늦게)
    //   사라짐: 나가는 그림이 40% 정도로 옅어졌을 때(전환 22%) 시작해, 그림이 다 사라진(38%) 조금 뒤(48%)에 다 사라짐. 제자리에서 옅어지기만 함
    //   나타남: 들어오는 그림과 함께(전환 52~82%) 12px 아래에서 제자리로 올라오며 진해짐
    s.parts.forEach((p, j) => {
      const i = ease(span(a, 0.52 + j * 0.02, 0.8 + j * 0.02)), o = ease(span(b, 0.22 + j * 0.008, 0.46 + j * 0.008));
      p.el.style.opacity = i * (1 - o);
      p.el.style.transform = i < 1 ? `translateY(${((1 - i) * T.dist).toFixed(2)}px)` : "";
    });

    // 그림 영역: 길게 밀려 올라가며 그라데이션으로 지워지는 대신, 짧게 움직이며 빠르게 바뀝니다
    //   나가는 그림: 전환의 앞 40% 동안 위로 조금(영역 높이의 12%) 올라가며 사라짐. 제목 자리에 닿기 전에 다 사라져서 잘라 낼 선이 필요 없음
    //   들어오는 그림: 전환의 뒤 절반 동안 아래 12% 에서 제자리로 올라오며 나타남. 자리를 거의 잡은 뒤에 마저 진해짐
    const H = s.panels.offsetHeight * SHIFT;
    const dy = (1 - out3(span(a, 0.44, 0.92))) * H - ease(span(b, 0, 0.42)) * H;
    s.panels.style.transform = dy ? `translateY(${dy}px)` : "";
    const pop = ease(span(a, 0.5, 1)) * (1 - ease(span(b, 0.02, 0.38)));
    s.panels.style.opacity = pop < 1 ? pop : "";
  }

  function reset() {
    for (const s of slides) {
      s.el.style.visibility = s.el.style.pointerEvents = "";
      for (const p of s.parts) p.el.style.opacity = p.el.style.transform = "";
      s.panels.style.transform = s.panels.style.opacity = "";
      s.on = null;
    }
  }

  // P1 영상의 위쪽 위치: 오른쪽 본문 글이 끝나는 자리 + 20 (styles.css 의 --p1-gap)
  const p1body = document.querySelector("#discovery .slide-body");
  if (p1body && window.ResizeObserver) new ResizeObserver(() => deck.style.setProperty("--p1-gap", p1body.offsetHeight + 20 + "px")).observe(p1body);

  const cover = document.getElementById("cover");
  // 표지의 흐림·떠오름은 브라우저가 지원하면 CSS(스크롤 연동 애니메이션)가 맡고, 아니면 아래 frame() 에서 처리
  const cssCover = !!(window.CSS && CSS.supports && CSS.supports("animation-timeline: view()"));
  let coverP = -1, coverL = -1;
  const coverText = cover ? [...cover.children] : [];
  const PARALLAX = 0.28; // 표지 글자가 올라가는 속도 (P1 이 올라오는 속도 대비)
  const inner = deck.querySelector(".deck-inner");
  let leaveP = -1, leaveL = -1;
  const LEAVE_TEXT = 0.35, LEAVE_PANEL = 0.2; // P3 가 사라질 때: 글자는 이만큼 더 빨리, 그림은 이만큼 더 느리게 올라감 (화면이 올라가는 속도 대비)
  let wasMobile = false;
  // 표지의 흐림·떠오름 (CSS 스크롤 연동을 못 쓰는 브라우저용). 넓은 화면·좁은 화면 공통
  function coverFx(top, vh) {
    if (cover && !cssCover) {
      const lin = clamp(1 - top / vh), c = ease(lin); // 흐림은 P1 이 다 올라왔을 때 최대 (70% 에서 최대였던 것을 늦춤)
      if (lin !== coverL) {
        // 표지 글자: P1 이 올라오는 속도의 PARALLAX 배로 천천히 위로 따라 올라감 (바탕은 그대로)
        coverL = lin;
        const y = lin > 0.0005 ? `translateY(${(-lin * vh * PARALLAX).toFixed(1)}px)` : "";
        for (const el of coverText) el.style.translate = y ? `0 ${(-lin * vh * PARALLAX).toFixed(1)}px` : "";
      }
      if (c !== coverP) {
        coverP = c;
        // 흐림은 글자에만 겁니다. (표지 상자 전체에 걸면 바탕색의 가장자리가 흰 배경과 섞이며 화면 테두리에 줄무늬가 생김)
        for (const el of coverText) {
          el.style.filter = c > 0.001 ? `blur(${(c * 56).toFixed(2)}px)` : ""; // 최대 56px (18 → 36 → 90 은 과해서 56)
          el.style.opacity = c > 0.001 ? (1 - 0.45 * c).toFixed(3) : ""; // 넓게 번진 자국이 남도록 덜 옅게
          el.style.scale = c > 0.001 ? (1 + 0.2 * c).toFixed(3) : ""; // 번지며 바깥으로 퍼지듯 커짐
        }
      }
    }
  }
  function frame() {
    requestAnimationFrame(frame);
    if (mobile.matches) {
      if (!wasMobile) { reset(); if (cover) { coverP = coverL = -1; for (const el of coverText) el.style.translate = el.style.scale = el.style.filter = el.style.opacity = ""; } inner.style.filter = inner.style.opacity = ""; leaveP = leaveL = -1; for (const el of slides[last].blocks) el.style.translate = ""; slides[last].panels.style.translate = ""; }
      wasMobile = true;
      coverFx(deck.getBoundingClientRect().top, window.innerHeight); // 좁은 화면에서도 표지는 고정된 채 P1 에 덮이며 흐려짐
      // 쌓아 놓은 화면: 영상마다 화면에 들어오면 처음부터 재생
      for (const v of videos) { const r = v.getBoundingClientRect(); setPlaying(v, r.top < window.innerHeight && r.bottom > 0); }
      return;
    }
    wasMobile = false;
    const vh = window.innerHeight, box = deck.getBoundingClientRect();
    inView = box.top < vh - 1 && box.bottom > 0;
    // 표지: P1 이 덮어 오는 만큼 전체가 점점 뿌옇게 흐려짐 (흐림 0 → 18px, 흰 바탕이 비쳐 조금 밝아짐)
    // P3: 고정이 풀려 위로 올라가며 다음 구간에 자리를 내줄 때도 같은 방식으로 뿌옇게 흐려짐
    {
      // 올라가는 속도 차이: 글자는 화면보다 빨리(1.35배), 그림은 더 느리게(0.8배) 올라감
      const L = Math.min(vh, Math.max(0, vh - box.bottom));
      if (L !== leaveL) {
        leaveL = L;
        const s = slides[last];
        const ty = L > 0.5 ? `0 ${(-L * LEAVE_TEXT).toFixed(1)}px` : "", py = L > 0.5 ? `0 ${(L * LEAVE_PANEL).toFixed(1)}px` : "";
        for (const el of s.blocks) el.style.translate = ty;
        s.panels.style.translate = py;
      }
      const c = ease(clamp((vh - box.bottom) / (vh * 0.5))); // 화면의 절반만 올라가도 다 흐려짐 (표지보다 2배 빠르게)
      if (c !== leaveP) {
        leaveP = c;
        inner.style.filter = c > 0.001 ? `blur(${(c * 36).toFixed(2)}px)` : ""; // 흐림도 2배 (최대 36px)
        inner.style.opacity = c > 0.001 ? (1 - 0.75 * c).toFixed(3) : "";
      }
    }
    coverFx(box.top, vh);
    const range = deck.offsetHeight - vh;
    const y = (Math.min(range, Math.max(0, -box.top)) / vh) * 100; // 고정 구간 안에서 스크롤한 거리(vh)
    const t = AT.map((at) => span(y, at, at + TRANS));
    const intro = 0.44 + 0.56 * span(box.top / vh, 0.52, 0.12); // P1 의 첫 등장: 위쪽이 화면 높이의 52% → 12% 로 올라오는 동안, 다른 화면이 들어올 때와 같은 방식으로 나타남
    slides.forEach((s, i) => apply(s, i === 0 ? intro : t[i - 1], i === last ? 0 : t[i]));

  }
  // ── 좁은 화면(쌓아 놓은 P1~P3): 고정 무대 전환 대신, 글과 그림이 화면에 들어올 때 한 번씩 아래에서 떠오르며 나타남
  //    (넓은 화면의 글자 등장과 같은 값: 12px, 1초. 모양은 styles.css 의 .m-rise — 좁은 화면에서만 적용됨)
  if (window.IntersectionObserver) {
    const rise = new IntersectionObserver((list) => {
      for (const e of list) if (e.isIntersecting) { e.target.classList.add("in"); rise.unobserve(e.target); }
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    deck.querySelectorAll(".slide").forEach((slide) => {
      slide.querySelectorAll(".slide-head .eyebrow, .slide-head h2, .slide-body, figure").forEach((el, i) => {
        el.classList.add("m-rise");
        if (i < 3) el.style.setProperty("--rise-delay", i * 80 + "ms"); // 머리말 → 제목 → 본문 순서로
        rise.observe(el);
      });
    });
  }

  requestAnimationFrame(frame);
})();

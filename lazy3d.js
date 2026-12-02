// 3D 장면(P3 손 그림 · 안경 · 매장)을 나중에, 하나씩 불러옵니다.
// 페이지를 열자마자 한꺼번에 준비하면 화면이 2.5초쯤 멈춥니다(실측). 그동안 스크롤은 되는데 스크립트가 못 돌아서
// 표지가 흐려지는 효과나 P1 의 글자 등장이 따라오지 못했습니다.
//   · 표지에 있거나 표지에서 P1 로 넘어가는 동안에는 아무것도 불러오지 않습니다
//   · P1 에 도착해 스크롤이 잠깐 멈추면 하나씩 불러옵니다 (손 그림 → 안경 → 매장)
//   · 기다리지 않고 계속 내려가면, 필요한 화면에 닿기 전에 미리 불러옵니다
//   · 페이지 중간에서 새로고침한 경우에는 바로 불러옵니다
(() => {
  const mods = window.LAZY3D || [];
  const AHEAD = [1.4, 1.42, 2.8]; // 고정 구간 안으로 들어온 거리(화면 높이의 배수)
  const deck = document.getElementById("deck");
  let i = 0, busy = false, lastScroll = performance.now(), lastDone = 0;
  window.addEventListener("scroll", () => { lastScroll = performance.now(); }, { passive: true });

  function next() {
    busy = true;
    import("./" + mods[i++]).catch((e) => console.error(e)).finally(() => { busy = false; lastDone = performance.now(); });
  }
  function tick() {
    if (i >= mods.length) return;
    setTimeout(tick, 150);
    if (busy) return;
    const now = performance.now(), vh = window.innerHeight;
    const s = deck ? -deck.getBoundingClientRect().top : vh * 9; // 고정 구간 안으로 들어온 거리 (음수: 아직 표지)
    // 앞서 내려가는 중이면 기다리지 않고 불러옴. 단, 화면이 바뀌는 전환 도중이 아니라 한 화면에 머무는 구간에서 시작합니다
    // (불러오는 0.2~0.4초 동안 화면이 잠깐 멈추므로, 전환 도중에 시작하면 전환이 뚝 끊김)
    //   손 그림: P2 에 도착했을 때(1.40) / 안경: 그 직후(1.42) / 매장: P3 에 도착했을 때(2.80)
    const ahead = s > vh * AHEAD[Math.min(i, AHEAD.length - 1)];
    const calm = s >= -2 && now - lastScroll > 450 && now - lastDone > 350; // P1 에 도착해 멈춰 있음
    if (ahead || calm) next();
  }
  tick();
})();

// 부드러운 스크롤: 휠·트랙패드 입력을 바로 반영하지 않고, 목표 위치를 향해 매 프레임 조금씩 따라갑니다.
// (참고: latentelight.com 이 쓰는 Lenis 와 같은 원리, 같은 따라가는 비율 0.11)
// 터치 화면과 '동작 줄이기' 설정에서는 쓰지 않고 기본 스크롤 그대로 둡니다.
(() => {
  if (window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const LERP = 0.11; // 60fps 기준 한 프레임에 남은 거리의 11% 씩
  const STALL = 120; // 화면이 이만큼(ms) 넘게 멈춰 있었으면 '밀린 상태'로 봄
  const max = () => document.documentElement.scrollHeight - window.innerHeight;
  const clamp = (v) => Math.min(max(), Math.max(0, v));

  let y = window.scrollY, target = y, lerp = LERP, active = false, lastSet = y, lastWheel = 0, dir = 0, prev = 0;
  let lastFrame = performance.now(); // 마지막으로 화면을 그린 시각
  let ready = false; // 페이지를 불러온 직후의 무거운 준비(3D 장면·영상)가 끝났는지

  function onWheel(e) {
    if (e.ctrlKey) return; // 확대·축소 동작은 그대로
    e.preventDefault();
    const now = performance.now();
    const d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
    if (!active) { y = target = lastSet = window.scrollY; prev = 0; }
    // 화면이 멈춰 있는 동안 들어온 입력은 쌓지 않습니다. 쌓아 두면 화면이 풀리는 순간 한꺼번에 밀려 올라갑니다
    target = now - lastFrame > STALL ? clamp(y + d) : clamp(target + d);
    // 한 번에 따라갈 거리도 화면 한 장 반까지만
    const lim = window.innerHeight * 1.5;
    target = Math.min(y + lim, Math.max(y - lim, target));
    lerp = LERP;
    if (d) dir = Math.sign(d);
    lastWheel = now;
    active = true;
  }

  // 준비가 끝나기 전에는 기본 스크롤을 그대로 둡니다. (휠을 가로채면 화면이 바쁜 동안 스크롤이 먹통이 됨)
  // 준비 끝: 페이지를 다 불러온 뒤 화면이 20번 연속으로 끊김 없이 그려졌을 때
  let calm = 0, loaded = document.readyState === "complete";
  if (!loaded) window.addEventListener("load", () => { loaded = true; });

  function raf(now) {
    requestAnimationFrame(raf);
    const gap = now - lastFrame;
    lastFrame = now;
    if (!ready) {
      calm = loaded && gap < 50 ? calm + 1 : 0;
      if (calm >= 20) { ready = true; window.addEventListener("wheel", onWheel, { passive: false }); }
      return;
    }
    if (!active) return;
    // 스크롤바·키보드 등 다른 방법으로 위치가 바뀌면 거기서부터 다시
    if (Math.abs(window.scrollY - lastSet) > 2) { y = target = window.scrollY; active = false; return; }
    // 화면이 한동안 멈췄다 풀렸으면, 밀린 거리를 따라잡으려 하지 않고 지금 자리 근처에서 이어 갑니다
    if (gap > STALL) target = Math.min(y + 160, Math.max(y - 160, target));
    const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 1 / 60;
    prev = now;
    y += (target - y) * (1 - Math.pow(1 - lerp, dt * 60)); // 화면 주사율이 달라도 같은 속도
    if (Math.abs(target - y) < 0.4) { y = target; active = false; prev = 0; }
    window.scrollTo(0, y);
    lastSet = window.scrollY;
  }
  requestAnimationFrame(raf);

  window.SMOOTH = {
    get idle() { return ready ? performance.now() - lastWheel : 0; }, // 마지막 휠 입력 뒤 지난 시간(ms). 준비 전에는 0 (마무리 동작을 하지 않게)
    get dir() { return dir; }, // 마지막 스크롤 방향 (1 아래, -1 위)
    get target() { return active ? target : window.scrollY; }, // 따라가는 중이면 도착할 위치
    // 정해진 위치로 천천히 이동 (전환 도중에 멈췄을 때 가까운 화면으로 마무리하는 데 씀)
    to(v, l) { y = lastSet = window.scrollY; target = clamp(v); lerp = l || 0.05; active = true; prev = 0; },
  };
})();

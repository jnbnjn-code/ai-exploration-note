// P4 — 스크롤이 손을 움직여 제품 A, B 를 차례로 집어 보는 시연 (콘셉트 시뮬레이션)
// 단계: Explore → Pick Up → Interact → Return 이 제품마다 한 번씩 흘러갑니다. 스크롤을 올리면 되감깁니다.
// 장면(매장·제품·손·가상 요소)은 store3d.js 가 그리고, 여기서는 스크롤 진행을 단계로 바꿔 넘겨줍니다.
(() => {
  const stage = document.getElementById("stage");
  if (!stage) return;
  const hint = document.getElementById("hint");
  const worldTag = document.getElementById("worldTag");
  const labels = { A: stage.querySelector(".product-a"), B: stage.querySelector(".product-b") };

  // 고정 구간(0~1) 가운데 손이 제품을 다루는 범위. 앞 절반은 제품 A, 뒤 절반은 제품 B (glasses.js 의 배분과 맞춤)
  const SEQ = [0.384, 0.8931]; // 손이 오브제를 다루는 범위 (고정 구간 1179.7vh 기준. 453.0vh ~ 1053.6vh)
  const HEAD_END = 0.3569; // 이 지점(421.0vh)까지는 가운데 제목·본문만 보이고, 지나면 그 글이 사라진 뒤 단계 표시·이름표·안내 글이 나타남 (매장 도착 후 화면 0.75장 분량)
  // 제품을 들고 흔드는 구간(장면 진행 0.38~0.72)만 스크롤을 길게 씀(원래의 1.4 × 1.8 = 2.52배). 집고 내려놓는 구간의 스크롤 길이는 그대로
  const W0 = 0.2505, W1 = 0.8154; // 늘어난 구간의 시작·끝 (스크롤 기준)
  const warp = (v) => (v < W0 ? (v / W0) * 0.38 : v < W1 ? 0.38 + ((v - W0) / (W1 - W0)) * 0.34 : 0.72 + ((v - W1) / (1 - W1)) * 0.28);
  const WORLD = {
    A: "World A (임시) — 매장 안쪽에서 반짝임의 야생마가 달림",
    B: "World B (임시) — 매장 안쪽에 거대한 천이 드리워 펄럭임",
  };
  const HINT = {
    explore: "스크롤하면 오브제를 집어 듭니다",
    pickup: "",
    interact: "오브제를 움직이면 가상 공간이 달라집니다",
    return: "",
  };
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const api = (window.P4 = { glow: 0 }); // glow 0~1: P5 전환 때 마지막 가상 요소가 남는 정도 (glasses.js 가 넣어 줌)

  // 안내 글 교체: 바로 바꾸지 않고, 옅어진 뒤 글을 바꾸고 다시 나타남
  let hintText = null, hintTimer = 0;
  function setHint(text) {
    if (text === hintText) return;
    const first = hintText === null;
    hintText = text;
    if (first) { hint.textContent = text; return; }
    hint.classList.add("swap");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { hint.textContent = hintText; if (hintText) hint.classList.remove("swap"); }, 450);
  }

  let state = "";
  function setState(next, id) {
    if (id) worldTag.textContent = WORLD[id];
    if (next === state) return;
    state = next;
    stage.dataset.state = next;
    stage.querySelectorAll(".steps li").forEach((li) => li.classList.toggle("on", li.dataset.step === next));
    setHint(HINT[next]);
  }

  // 커서 위치 (-1 ~ 1). 터치 기기에서는 0 으로 둠
  const cursor = { x: 0, y: 0 };
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
    cursor.y = (e.clientY / window.innerHeight) * 2 - 1;
  });

  // 커서가 방금 움직였는지: 움직이는 동안에는 제품이 커서의 화면 자리로 오고(store3d.js), 1.4초 가만히 있으면 스크롤이 정한 길로 돌아감
  let lastMove = -1e9;
  window.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") lastMove = performance.now(); });

  const input = { zoom: 1, id: null, u: 0, cx: 0, cy: 0, cw: 0, glow: 0 };
  let bandY = -1;
  let introOn = null, introTimer = 0, first = true;
  // 준비 전에는 예전 임시 매장(선으로 그린 받침대)과 제자리를 못 잡은 글자가 보이므로 숨겨 둠(index.html 의 loading · no3d).
  // 3D 가 늦어지면 8초 뒤 가운데 글(머리말·제목·본문)만 먼저 보이고, 임시 매장·이름표 등(no3d)은 3D 가 그려질 때까지 계속 숨김
  let loading = true;
  setTimeout(() => { stage.classList.remove("loading"); }, 8000);
  function frame() {
    requestAnimationFrame(frame);
    const S3 = window.STORE3D, r = stage.getBoundingClientRect();
    if (!S3 || r.bottom < 0 || r.top > window.innerHeight) return;
    const p = window.PIN_P ?? 0;
    const s = clamp((p - SEQ[0]) / (SEQ[1] - SEQ[0]));
    const id = s <= 0 || s >= 1 ? null : s < 0.5 ? "A" : "B";
    const u = id ? warp((s % 0.5) / 0.5) : 0;

    input.zoom = window.STORE_ZOOM ?? 1;
    input.id = id; input.u = u;
    const holding = !!id && u > 0.24 && u < 0.86; // 제품을 들고 있는 동안
    stage.classList.toggle("holding", holding); // 들고 있는 동안은 마우스 커서를 숨김: 손이 커서 역할을 함 (커서와 손이 따로 보여 어긋나 보이지 않게)
    input.cx = cursor.x; input.cy = cursor.y;
    input.cw = holding && performance.now() - lastMove < 1400 ? 1 : 0;
    input.glow = api.glow;
    const view = S3.update(input);
    if (loading) { loading = false; stage.classList.remove("loading", "no3d"); } // 3D 매장이 처음 그려진 뒤에 글자를 보임

    // 제품 B 를 내려놓은 뒤에는 처음(01 Explore)으로 돌아가지 않고 04 Return 에 머문 채 끝남
    const ended = s >= 1 || (id === "B" && u >= 0.7);
    setState(ended ? "return" : !id || u < 0.18 || u >= 0.9 ? "explore" : u < 0.42 ? "pickup" : u < 0.7 ? "interact" : "return", id);
    stage.classList.toggle("far", view.k < 0.94);
    // 안내 글: 판 옆면 띠의 세로 정중앙 (창 비율이 달라도 맞도록 장면에서 직접 구한 위치)
    if (view.bandY > 0 && view.bandY < 1 && Math.abs(view.bandY - bandY) > 0.0002) { bandY = view.bandY; hint.style.top = (bandY * 100).toFixed(2) + "%"; }
    // 처음에는 가운데 글(머리말·제목·본문)만 → 그 글이 사라진 뒤 나머지 글자(단계 표시·이름표·안내 글)가 나타남
    //   intro: 나머지 글자를 숨김 / busy: 가운데 글을 숨김. 한쪽이 사라지고 0.4초 뒤에 다른 쪽이 나타남
    const introWant = p < HEAD_END;
    if (introWant !== introOn) {
      introOn = introWant;
      clearTimeout(introTimer);
      if (introWant) { stage.classList.add("intro"); introTimer = setTimeout(() => stage.classList.remove("busy"), first ? 0 : 400); }
      else { stage.classList.add("busy"); introTimer = setTimeout(() => stage.classList.remove("intro"), first ? 0 : 400); }
      first = false;
    }
    // 제품 B 까지 다 보고 내려놓은 뒤: 이름표와 안내 글을 다시 띄우지 않음 (스크롤을 되돌리면 다시 나타남)
    const done = s >= 1 || (id === "B" && u >= 0.16);
    stage.classList.toggle("done", done);
    // 제품 위 이름표
    ["A", "B"].forEach((k) => {
      labels[k].style.transform = `translate(${view[k].x * r.width}px, ${view[k].y * r.height}px)`;
      labels[k].classList.toggle("held", done || (!!id && u > 0.16 && u < 0.92)); // 한쪽을 잡고 있는 동안에는 두 이름표를 함께 숨김. 다 끝난 뒤에도 숨긴 채로 둠
    });
  }
  setState("explore");
  requestAnimationFrame(frame);
})();

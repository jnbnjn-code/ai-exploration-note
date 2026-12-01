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
  const SEQ = [0.44, 0.86];
  const WORLD = {
    A: "World A (임시) — 매장 안쪽에서 반짝임의 야생마가 달림",
    B: "World B (임시) — 매장 안쪽에 거대한 천이 드리워 펄럭임",
  };
  const HINT = {
    explore: "스크롤하면 손이 제품을 집어 듭니다",
    pickup: "",
    interact: "제품을 움직이면 주변이 함께 변합니다",
    return: "",
  };
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const api = (window.P4 = { glow: 0 }); // glow 0~1: P5 전환 때 마지막 가상 요소가 남는 정도 (glasses.js 가 넣어 줌)

  let state = "";
  function setState(next, id) {
    if (id) worldTag.textContent = WORLD[id];
    if (next === state) return;
    state = next;
    stage.dataset.state = next;
    stage.querySelectorAll(".steps li").forEach((li) => li.classList.toggle("on", li.dataset.step === next));
    hint.textContent = HINT[next];
  }

  // 커서 위치 (-1 ~ 1). 터치 기기에서는 0 으로 둠
  const cursor = { x: 0, y: 0 };
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
    cursor.y = (e.clientY / window.innerHeight) * 2 - 1;
  });

  const input = { zoom: 1, id: null, u: 0, cx: 0, cy: 0, glow: 0 };
  function frame() {
    requestAnimationFrame(frame);
    const S3 = window.STORE3D, r = stage.getBoundingClientRect();
    if (!S3 || r.bottom < 0 || r.top > window.innerHeight) return;
    const p = window.PIN_P ?? 0;
    const s = clamp((p - SEQ[0]) / (SEQ[1] - SEQ[0]));
    const id = s <= 0 || s >= 1 ? null : s < 0.5 ? "A" : "B";
    const u = id ? (s % 0.5) / 0.5 : 0;

    input.zoom = window.STORE_ZOOM ?? 1;
    input.id = id; input.u = u;
    input.cx = cursor.x; input.cy = cursor.y;
    input.glow = api.glow;
    const view = S3.update(input);

    setState(!id || u < 0.18 || u >= 0.9 ? "explore" : u < 0.42 ? "pickup" : u < 0.7 ? "interact" : "return", id);
    stage.classList.toggle("far", view.k < 0.94);
    stage.classList.toggle("busy", !!id && u > 0.1 && !(id === "B" && u > 0.95)); // 손이 움직이는 동안은 제목을 잠시 숨김
    // 제품 위 이름표
    ["A", "B"].forEach((k) => {
      labels[k].style.transform = `translate(${view[k].x * r.width}px, ${view[k].y * r.height}px)`;
      labels[k].classList.toggle("held", id === k && u > 0.16 && u < 0.92);
    });
  }
  setState("explore");
  requestAnimationFrame(frame);
})();

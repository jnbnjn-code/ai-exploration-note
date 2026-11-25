// 에셋 교체는 이 파일에서만 합니다.
// src 에 파일 경로(예: "assets/p1-case01.mp4")를 넣으면 임시 블록 대신 영상/이미지가 표시됩니다.
// 비워 두면 라벨이 적힌 임시 블록이 보입니다.
window.ASSETS = {
  p1: {
    case01: { src: "", poster: "" }, // CASE 01 — Independent Developer
    case02: { src: "", poster: "" }, // CASE 02 — Apple Official
  },
  p2: {
    identify: { src: "", poster: "" },
    track: { src: "", poster: "" },
    respond: { src: "", poster: "" },
  },
  p4: {
    // AR 글라스 진입: far = 멀리서 본 컷, front = 정면 렌즈 컷 (16:9 이미지)
    // focus = 확대의 중심이 되는 위치(가로%, 세로%), zoom = 최대 확대 배율
    // front 의 focus 는 매장 화면이 될 렌즈 영역의 중심, zoom 은 그 영역이 화면을 가득 채우는 배율
    glasses: {
      far: { src: "assets/glasses-temp-1.png", focus: [49.5, 52], zoom: 2.4 },
      front: { src: "assets/glasses-temp-3.webp", focus: [50.25, 51.2], zoom: 1.75 },
    },
    store: { src: "" }, // 기본 매장
    productA: { src: "" },
    productB: { src: "" },
    worldA: { src: "" },
    worldB: { src: "" },
  },
};

// 에셋 교체는 이 파일에서만 합니다.
// src 에 파일 경로(예: "assets/p1-case01.mp4")를 넣으면 임시 블록 대신 영상/이미지가 표시됩니다.
// 비워 두면 라벨이 적힌 임시 블록이 보입니다.
window.ASSETS = {
  p1: {
    // CASE 01 — Independent Developer (robomex 유튜브 영상 j4cPzciaW-I, 1:01~1:12 구간)
    case01: { src: "assets/p1-case01.mp4", poster: "" },
    // CASE 02 — Apple Official (WWDC26 세션 283, 3:08~3:24 구간)
    case02: { src: "assets/p1-case02.mp4", poster: "" },
  },
  p2: {
    identify: { src: "assets/p2-identify-2.mp4", poster: "" },
    track: { src: "assets/p2-track-2.mp4", poster: "" },
    respond: { src: "assets/p2-respond-2.mp4", poster: "" },
  },
  p4: {
    // AR 글라스는 glasses3d.js 에서 코드로 만든 3D 모델을 씁니다
    store: { src: "" }, // 기본 매장
    productA: { src: "" },
    productB: { src: "" },
    worldA: { src: "" },
    worldB: { src: "" },
  },
};

// assets.js 에 경로가 있으면 임시 블록을 실제 영상/이미지로 바꿉니다.
document.querySelectorAll("[data-asset]").forEach((el) => {
  const asset = el.dataset.asset.split(".").reduce((o, k) => (o ? o[k] : null), window.ASSETS);
  if (!asset || !asset.src) return;
  const isVideo = /\.(mp4|mov|webm)$/i.test(asset.src);
  const node = document.createElement(isVideo ? "video" : "img");
  node.src = asset.src;
  if (isVideo) {
    node.muted = true;
    node.loop = true;
    node.playsInline = true;
    node.autoplay = true;
    if (asset.poster) node.poster = asset.poster;
  }
  el.appendChild(node);
  el.classList.add("filled");
});

// 화면에 들어올 때 가볍게 떠오르기
const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add("in");
        io.unobserve(e.target);
      }
    });
  },
  { threshold: 0.15 }
);
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

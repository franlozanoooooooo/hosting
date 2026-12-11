// Clínica GALA — "Magic scrolling" + acabado premium.
// Entradas con zoom, parallax suave, título del héroe palabra a palabra
// y foco que sigue al ratón en las tarjetas. Respeta prefers-reduced-motion.
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 0) Foco que sigue al ratón en tarjetas (también sin animaciones: es estático)
  document.addEventListener("pointermove", (e) => {
    const c = e.target.closest && e.target.closest(".card, .tcard, .tech-card, .info-card, .post-card, .svc-card, .team-card");
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", `${e.clientX - r.left}px`);
    c.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, { passive: true });

  if (reduce) return;

  // 1) Título del héroe: entra palabra a palabra
  const h1 = document.querySelector(".hero h1");
  if (h1 && !h1.dataset.split) {
    h1.dataset.split = "1";
    let i = 0;
    const wrap = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            const s = document.createElement("span");
            s.className = "w"; s.style.setProperty("--i", i++); s.textContent = part;
            frag.appendChild(s);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) wrap(n);
      });
    };
    wrap(h1);
  }

  // 2) Marcos de imagen que entran con un sutil zoom al aparecer
  const frames = document.querySelectorAll(
    ".cat-card, .split-media, .team-card .photo, .gallery a, .svc-card .thumb, .post-card .post-thumb"
  );
  if (frames.length && "IntersectionObserver" in window) {
    frames.forEach((f) => f.classList.add("ms-media"));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("ms-in"); io.unobserve(e.target); }
    }, { threshold: 0.18, rootMargin: "0px 0px -50px 0px" });
    frames.forEach((f) => io.observe(f));
  }

  // 3) Parallax continuo y suave
  const layers = [];
  const push = (sel, speed) => document.querySelectorAll(sel).forEach((el) => layers.push({ el, speed }));
  push(".hero .float-card", 0.05);
  push(".hero-deco", -0.12);
  push(".marquee-track", 0); // (sin efecto: su propia animación)
  let ticking = false;
  function update() {
    ticking = false;
    const mid = window.innerHeight / 2;
    for (const l of layers) {
      if (!l.speed) continue;
      const r = l.el.getBoundingClientRect();
      const prog = ((r.top + r.height / 2) - mid) / window.innerHeight;
      l.el.style.transform = `translate3d(0, ${(Math.max(-1, Math.min(1, prog)) * l.speed * 220).toFixed(1)}px, 0)`;
    }
  }
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  if (layers.some((l) => l.speed)) {
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    update();
  }
})();

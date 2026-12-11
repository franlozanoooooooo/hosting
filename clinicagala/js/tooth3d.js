// Clínica GALA — Dentadura 3D realista (modelo anatómico) con Three.js
// Modelo "mouth/teeth" (boca y dientes reales) cargado vía glTF.
// Crédito del modelo: AdnanKhan45/interactive_3d (MIT). Carga diferida,
// respeta prefers-reduced-motion y degrada sin WebGL.

const canvas = document.getElementById("tooth-canvas");
const wrap = document.querySelector(".tech-3d");

if (canvas && wrap) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let started = false;

  const startObserver = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting && !started) {
          started = true;
          startObserver.disconnect();
          init().catch(() => wrap.classList.add("no-3d"));
        }
      }
    },
    { rootMargin: "400px 0px" }
  );
  startObserver.observe(canvas);

  async function init() {
    const THREE = await import("three");
    const { OrbitControls } = await import("./vendor/OrbitControls.js");
    const { GLTFLoader } = await import("./vendor/GLTFLoader.js");

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (err) { wrap.classList.add("no-3d"); return; }
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    // Indicador de carga (el modelo pesa unos MB)
    const loadingEl = document.createElement("div");
    loadingEl.className = "tooth-loading";
    loadingEl.innerHTML = '<span class="spin" aria-hidden="true"></span>';
    wrap.appendChild(loadingEl);
    const clearLoading = () => loadingEl.remove();
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
    camera.position.set(0, 0.24, 5.3);

    // Entorno PMREM (gradiente) para reflejos suaves y realistas
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    {
      const c = document.createElement("canvas"); c.width = 16; c.height = 256;
      const ctx = c.getContext("2d");
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#f4fbfa"); g.addColorStop(0.45, "#c2e2dd");
      g.addColorStop(0.78, "#2f6f72"); g.addColorStop(1, "#0c2a2f");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 256);
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 32), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide })));
    }
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;

    // Iluminación de estudio + acentos de marca
    scene.add(new THREE.AmbientLight(0xc6dcd8, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(2, 4, 4.5); scene.add(key);
    const teal = new THREE.DirectionalLight(0x2fa3a0, 0.9); teal.position.set(-3.5, 0.8, -2.2); scene.add(teal);
    const coral = new THREE.PointLight(0xd9a99c, 8, 30); coral.position.set(3, -2, 3); scene.add(coral);
    const fill = new THREE.DirectionalLight(0xeaf6f4, 0.45); fill.position.set(0, 3.5, 2); scene.add(fill);

    // Materiales para los modos brackets / ortodoncia invisible
    const bracketMat = new THREE.MeshPhysicalMaterial({ color: 0xc9d0d6, metalness: 1.0, roughness: 0.28, clearcoat: 0.6, envMapIntensity: 1.5 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0xeef1f3, metalness: 1.0, roughness: 0.24, envMapIntensity: 1.6 });
    const clearMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf7ff, metalness: 0.0, roughness: 0.04, transmission: 0.92, thickness: 0.2, ior: 1.4,
      clearcoat: 1.0, clearcoatRoughness: 0.03, transparent: true, opacity: 0.55, depthWrite: false, envMapIntensity: 1.7,
    });

    function roundedBox(seg, r) {
      const geo = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
      const pos = geo.attributes.position; const v = new THREE.Vector3(); const core = 0.5 - r;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const qx = Math.max(-core, Math.min(core, v.x)), qy = Math.max(-core, Math.min(core, v.y)), qz = Math.max(-core, Math.min(core, v.z));
        const dx = v.x - qx, dy = v.y - qy, dz = v.z - qz; const len = Math.hypot(dx, dy, dz);
        if (len > 1e-5) { const k = r / len; v.set(qx + dx * k, qy + dy * k, qz + dz * k); }
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals(); return geo;
    }
    const bracketBox = roundedBox(5, 0.28);
    // Bracket metálico: placa base + 4 aletas, con canal horizontal para el alambre.
    function makeBracket(s) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(bracketBox, bracketMat); base.scale.set(s, s, s * 0.34); g.add(base);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const w = new THREE.Mesh(bracketBox, bracketMat);
        w.scale.set(s * 0.3, s * 0.32, s * 0.55);
        w.position.set(sx * s * 0.32, sy * s * 0.3, s * 0.2);
        g.add(w);
      }
      return g;
    }

    // Pivote que gira suavemente; cámara orbitable por el usuario
    const pivot = new THREE.Group();
    scene.add(pivot);

    const bracesGroup = new THREE.Group(); bracesGroup.visible = false; pivot.add(bracesGroup);
    const alignerGroup = new THREE.Group(); alignerGroup.visible = false; pivot.add(alignerGroup);

    const loader = new GLTFLoader();
    loader.load(
      "models/tooth/Tooth-2.gltf",
      (gltf) => { clearLoading(); onModel(gltf); },
      undefined,
      () => { clearLoading(); wrap.classList.add("no-3d"); }
    );

    let teethMesh = null;
    function onModel(gltf) {
      const model = gltf.scene;
      // Centrar y escalar
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const ctr = box.getCenter(new THREE.Vector3());
      const maxd = Math.max(size.x, size.y, size.z) || 1;
      const s = 2.7 / maxd;
      model.position.sub(ctr);
      model.scale.setScalar(s);
      model.position.multiplyScalar(s);
      model.rotation.x = 0.07; // vista casi frontal de las arcadas
      pivot.add(model);

      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = o.receiveShadow = false;
          if (o.material) { o.material.envMapIntensity = 1.1; o.material.needsUpdate = true; }
          if (o.name === "Object_6") teethMesh = o; // malla de dientes
        }
      });

      // Calcular brackets/férula SIEMPRE con la boca en posición neutra:
      // la animación de scroll puede haber girado el pivote antes de cargar el modelo.
      const savedRot = pivot.rotation.clone(), savedPos = pivot.position.clone();
      pivot.rotation.set(0, 0, 0); pivot.position.set(0, 0, 0);
      pivot.updateMatrixWorld(true);
      if (teethMesh) { buildAligner(); buildBraces(); }
      pivot.rotation.copy(savedRot); pivot.position.copy(savedPos);
      pivot.updateMatrixWorld(true);

      buildToggle();
      resize();
      start();
    }

    // Férula transparente: copia de la malla de dientes, ligeramente mayor
    function buildAligner() {
      teethMesh.updateWorldMatrix(true, false);
      const geo = teethMesh.geometry.clone();
      geo.applyMatrix4(teethMesh.matrixWorld); // a coords del pivote (identidad)
      geo.computeBoundingBox();
      const c = geo.boundingBox.getCenter(new THREE.Vector3());
      geo.translate(-c.x, -c.y, -c.z); geo.scale(1.035, 1.025, 1.035); geo.translate(c.x, c.y, c.z);
      const shell = new THREE.Mesh(geo, clearMat);
      alignerGroup.add(shell);
    }

    // Brackets: un cuadrado centrado en CADA diente (detectando la parte más
    // saliente de cada corona) y el alambre pasando por la ranura de todos.
    function buildBraces() {
      teethMesh.updateWorldMatrix(true, false);
      const geo = teethMesh.geometry, pos = geo.attributes.position, idx = geo.index;
      const n = pos.count;

      // 1) Separar los 28 dientes: componentes conexas de la malla
      const par = new Int32Array(n);
      for (let i = 0; i < n; i++) par[i] = i;
      const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[b] = a; };
      const seen = new Map();
      for (let i = 0; i < n; i++) {
        const k = pos.getX(i).toFixed(4) + "," + pos.getY(i).toFixed(4) + "," + pos.getZ(i).toFixed(4);
        const j = seen.get(k);
        if (j === undefined) seen.set(k, i); else join(i, j);
      }
      if (idx) for (let t = 0; t < idx.count; t += 3) { join(idx.getX(t), idx.getX(t + 1)); join(idx.getX(t), idx.getX(t + 2)); }

      // Posiciones en coordenadas del pivote (identidad en este momento)
      const W = new Float32Array(n * 3), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(teethMesh.matrixWorld); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }

      const groups = new Map();
      for (let i = 0; i < n; i++) { const r = find(i); let g = groups.get(r); if (!g) groups.set(r, (g = [])); g.push(i); }
      const teeth = [];
      for (const ids of groups.values()) {
        if (ids.length < 30) continue;
        let cx = 0, cy = 0, cz = 0, minY = Infinity, maxY = -Infinity;
        for (const i of ids) { cx += W[i * 3]; cy += W[i * 3 + 1]; cz += W[i * 3 + 2]; minY = Math.min(minY, W[i * 3 + 1]); maxY = Math.max(maxY, W[i * 3 + 1]); }
        teeth.push({ ids, c: new THREE.Vector3(cx / ids.length, cy / ids.length, cz / ids.length), minY, maxY });
      }
      if (teeth.length < 8) return;

      // 2) Arcada superior / inferior: corte en el mayor salto vertical entre centros
      teeth.sort((a, b) => a.c.y - b.c.y);
      let cut = 1, best = -1;
      for (let i = 1; i < teeth.length; i++) { const d = teeth[i].c.y - teeth[i - 1].c.y; if (d > best) { best = d; cut = i; } }
      const arches = [{ teeth: teeth.slice(cut), upper: true }, { teeth: teeth.slice(0, cut), upper: false }];

      const worldUp = new THREE.Vector3(0, 1, 0);
      let refS = 0; // tamaño de referencia (arcada superior)
      for (const arch of arches) {
        const T = arch.teeth;
        const center = new THREE.Vector3();
        T.forEach((t) => center.add(t.c)); center.divideScalar(T.length);
        // Brackets reales: de incisivos a segundos premolares (los 10 más adelantados)
        const front = T.slice().sort((a, b) => b.c.z - a.c.z).slice(0, Math.min(10, T.length));
        const placed = [];
        for (const t of front) {
          const dir = new THREE.Vector3(t.c.x - center.x, 0, t.c.z - center.z);
          if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
          dir.normalize();
          const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
          // Altura del bracket: a distancia fija del borde incisal (como en clínica)
          const L = t.maxY - t.minY;
          const yb = arch.upper ? t.minY + 0.27 * L : t.maxY - 0.19 * L;
          // Punto labial: el vértice más exterior a esa altura
          let bestP = null, bestD = -Infinity, wMin = Infinity, wMax = -Infinity;
          const tmp = new THREE.Vector3();
          for (const i of t.ids) {
            tmp.set(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
            const rel = tmp.clone().sub(t.c);
            const w = rel.dot(right); wMin = Math.min(wMin, w); wMax = Math.max(wMax, w);
            if (Math.abs(tmp.y - yb) > 0.06 * L) continue;
            const d = rel.dot(dir) - Math.abs(w) * 0.6; // exterior y centrado en el diente
            if (d > bestD) { bestD = d; bestP = tmp.clone(); }
          }
          if (!bestP) continue;
          placed.push({ p: bestP, dir, right, width: wMax - wMin, ang: Math.atan2(dir.x, dir.z) });
        }
        if (!placed.length) continue;
        const widths = placed.map((q) => q.width).sort((a, b) => a - b);
        const medW = widths[Math.floor(widths.length / 2)];
        placed.sort((a, b) => a.ang - b.ang);
        const pts = [];
        for (const q of placed) {
          let s = THREE.MathUtils.clamp(q.width * 0.5, medW * 0.38, medW * 0.6);
          if (arch.upper) refS = Math.max(refS, s);
          else if (refS) s = Math.min(s, refS * 0.78); // incisivos inferiores más pequeños
          const basis = new THREE.Matrix4().makeBasis(q.right, worldUp, q.dir);
          const br = makeBracket(s);
          br.quaternion.setFromRotationMatrix(basis);
          br.position.copy(q.p).addScaledVector(q.dir, s * 0.17); // base apoyada en el esmalte
          bracesGroup.add(br);
          pts.push(q.p.clone().addScaledVector(q.dir, s * 0.36)); // ranura
        }
        if (pts.length > 1) {
          const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
          bracesGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 240, (arch.upper ? medW : refS * 2) * 0.028, 8, false), wireMat));
        }
      }
    }

    // ---- Conmutador: Natural / Con brackets / Invisible ----
    function setMode(mode) {
      bracesGroup.visible = mode === "brackets";
      alignerGroup.visible = mode === "invisible";
      renderer.render(scene, camera);
    }
    function buildToggle() {
      if (wrap.querySelector(".tooth-modes")) return;
      const ctrl = document.createElement("div");
      ctrl.className = "tooth-modes";
      ctrl.setAttribute("role", "group");
      ctrl.setAttribute("aria-label", "Comparar sonrisa: natural, con brackets u ortodoncia invisible");
      [["natural", "Natural"], ["brackets", "Con brackets"], ["invisible", "Invisible"]].forEach(([key, label], i) => {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = label; b.dataset.mode = key;
        if (i === 0) b.classList.add("is-active");
        b.addEventListener("click", () => {
          ctrl.querySelectorAll("button").forEach((x) => x.classList.remove("is-active"));
          b.classList.add("is-active");
          setMode(key);
        });
        ctrl.appendChild(b);
      });
      wrap.appendChild(ctrl);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.rotateSpeed = 0.55;
    controls.minPolarAngle = Math.PI * 0.30;
    controls.maxPolarAngle = Math.PI * 0.70;
    let userActive = false;
    controls.addEventListener("start", () => (userActive = true));
    controls.addEventListener("end", () => (userActive = false));

    function resize() {
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener("resize", resize);

    // Rotación ligada al scroll (magic scrolling): el 3D gira según avanzas.
    function scrollYaw() {
      const r = canvas.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const center = r.top + r.height / 2;
      const p = Math.max(0, Math.min(1, 1 - center / vh)); // 0 (abajo) .. 1 (arriba)
      return (p - 0.5) * 1.7; // gira ~ -0.85 a 0.85 rad al recorrer la sección
    }
    let raf = null, running = false, last = 0;
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (ts - last < 33) return; // ~30 fps: menos carga de GPU/CPU
      last = ts;
      if (!userActive && !reduce) {
        const target = scrollYaw();
        pivot.rotation.y += (target - pivot.rotation.y) * 0.09; // suavizado
      }
      pivot.position.y = Math.sin(ts * 0.001) * 0.02;
      controls.update();
      renderer.render(scene, camera);
    }
    function start() { if (running) return; running = true; reduce ? (controls.update(), renderer.render(scene, camera)) : (raf = requestAnimationFrame(frame)); }
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = null; }
    controls.addEventListener("change", () => { if (!running || reduce) renderer.render(scene, camera); });

    const playObserver = new IntersectionObserver(
      (entries) => { for (const e of entries) e.isIntersecting ? start() : stop(); }, { threshold: 0.01 }
    );
    playObserver.observe(canvas);
  }
}

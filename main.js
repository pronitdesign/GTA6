import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);

/* ---------- helpers ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const range = (p, a, b) => clamp((p - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const win = (p, a, b, c, d) => smooth(range(p, a, b)) * (1 - smooth(range(p, c, d)));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapPI = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* =========================================================
   PRODUCT DATA — single source of truth (edit here)
   Prices are null until officially announced: never invent them.
   ========================================================= */
const PRODUCT = {
  title: 'Grand Theft Auto VI',
  currency: 'USD',
  checkoutUrl: null, // set a real checkout URL to enable Buy Now redirect
  editions: [{ id: 'standard', label: 'Standard Edition', price: null }],
  platforms: [
    { id: 'ps5', label: 'PlayStation 5', has3D: true },
    { id: 'xbox', label: 'Xbox Series X|S', has3D: false },
  ],
};
const state = { edition: PRODUCT.editions[0].id, platform: PRODUCT.platforms[0].id, cart: [] };

/* ---------- smooth scroll ---------- */
let lenis = null;
if (!reduceMotion && Lenis) {
  lenis = new Lenis({ lerp: 0.09, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
function scrollToSel(sel) {
  const el = $(sel);
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY;
  if (lenis) lenis.scrollTo(y, { duration: 1.8 });
  else window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
}
document.querySelectorAll('[data-scroll]').forEach((a) =>
  a.addEventListener('click', (e) => { e.preventDefault(); scrollToSel(a.dataset.scroll); })
);

/* ---------- 00 header ---------- */
const nav = $('#nav');
const onScrollNav = () => nav.classList.toggle('is-solid', window.scrollY > 40);
window.addEventListener('scroll', onScrollNav, { passive: true });
onScrollNav();

/* ---------- loader ---------- */
let loadParts = { frames: 0, model: 0 };
function setLoad() {
  const pct = Math.round((loadParts.frames * 0.7 + loadParts.model * 0.3) * 100);
  $('#loaderPct').textContent = pct + '%';
  if (pct >= 100) hideLoader();
}
function hideLoader() { $('#loader').classList.add('is-done'); }
setTimeout(hideLoader, 9000); // never block the page

/* =========================================================
   Scroll-scrubbed image sequences (Hero + Explore)
   ========================================================= */
const ready = (im) => im && im.complete && im.naturalWidth > 0;
function makeSequence(canvas, folder, count, onProgress) {
  const ctx = canvas.getContext('2d');
  const frames = new Array(count);
  let idx = 0, loaded = 0;
  function draw() {
    let im = frames[idx];
    if (!ready(im)) {
      for (let d = 1; d < count; d++) {
        if (ready(frames[idx - d])) { im = frames[idx - d]; break; }
        if (ready(frames[idx + d])) { im = frames[idx + d]; break; }
      }
    }
    if (!ready(im)) return;
    const cw = canvas.width, ch = canvas.height;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const s = Math.max(cw / im.naturalWidth, ch / im.naturalHeight);
    const w = im.naturalWidth * s, h = im.naturalHeight * s;
    ctx.drawImage(im, (cw - w) / 2, (ch - h) / 2, w, h);
  }
  function size() {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    draw();
  }
  for (let i = 0; i < count; i++) {
    const im = new Image();
    im.decoding = 'async';
    im.onload = im.onerror = () => { loaded++; onProgress && onProgress(loaded / count); if (i === idx) draw(); };
    im.src = `${folder}/f_${String(i + 1).padStart(3, '0')}.jpg`;
    frames[i] = im;
  }
  size();
  return {
    size,
    seek(p) { const i = Math.round(clamp(p) * (count - 1)); if (i !== idx) { idx = i; draw(); } },
  };
}

/* 01 HERO */
const heroSeq = makeSequence($('#heroCanvas'), 'assets/hero', 193, (f) => { loadParts.frames = f; setLoad(); });
const exploreSeq = makeSequence($('#exploreCanvas'), 'assets/explore', 193);
const sizeHero = () => { heroSeq.size(); exploreSeq.size(); };

const heroContent = $('#heroContent'), heroClosing = $('#heroClosing'), heroFade = $('#heroFade');
ScrollTrigger.create({
  trigger: '#hero', start: 'top top', end: 'bottom bottom',
  onUpdate(self) {
    const p = self.progress;
    heroSeq.seek(p);
    const out = smooth(range(p, 0.16, 0.34));
    heroContent.style.opacity = 1 - out;
    heroContent.style.transform = `translateY(${-50 * out}px)`;
    heroContent.style.pointerEvents = out > 0.5 ? 'none' : '';
    const c = win(p, 0.78, 0.84, 0.93, 0.98);
    heroClosing.style.opacity = c;
    heroClosing.style.transform = `scale(${1.06 - 0.06 * c})`;
    heroFade.style.opacity = smooth(range(p, 0.93, 1));
  },
});

/* =========================================================
   02 EXPLORE — sticky stacking cards over a pinned background
   ========================================================= */
const cards = gsap.utils.toArray('[data-card]');
gsap.set(cards, { transformPerspective: 1400, transformOrigin: '50% 0%' });
function enterCard(el) {
  // one continuous tween (no two-step hand-off) so the scrub stays fluid
  return gsap.fromTo(el, { y: '110vh', scale: 1.3, rotationX: -12 },
    { y: 0, scale: 1, rotationX: 0, duration: 0.24, ease: 'power3.out', force3D: true });
}
function pushBack(el, depth) {
  // darken with an opacity overlay instead of a CSS filter (filters repaint every frame)
  return gsap.timeline()
    .to(el, { y: -34 * depth, scale: 1 - 0.07 * depth, rotationX: 6 * depth, duration: 0.24, ease: 'power2.inOut', force3D: true }, 0)
    .to(el.querySelector('.card__dim'), { opacity: depth === 1 ? 0.45 : 0.65, duration: 0.24, ease: 'none' }, 0);
}
gsap.timeline({
  defaults: { ease: 'none' },
  scrollTrigger: { trigger: '#explore', start: 'top top', end: 'bottom bottom', scrub: 1 },
})
  .set({}, {}, 1) // timeline length = 1 so positions read as section progress
  // each card enters BIG and tilted toward the viewer, then settles to its size;
  // when the next card comes in, the previous one shrinks back into depth
  .add(enterCard(cards[0]), 0.08)
  .add(enterCard(cards[1]), 0.34)
  .add(pushBack(cards[0], 1), 0.34)
  .add(enterCard(cards[2]), 0.60)
  .add(pushBack(cards[0], 2), 0.60)
  .add(pushBack(cards[1], 1), 0.60)
  .to('.stack', { yPercent: -10, scale: 0.94, opacity: 0, duration: 0.12, ease: 'power1.in' }, 0.88);

// background video: scrubbed by the section's own scroll progress (no lag, plays backwards too)
ScrollTrigger.create({ trigger: '#explore', start: 'top bottom', end: 'bottom bottom', onUpdate: (st) => exploreSeq.seek(st.progress) });

/* =========================================================
   03 + 04 — ONE persistent 3D case travelling Reveal → Product
   ========================================================= */
const gl = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
/* Photo-studio environment: soft boxes + strip lights give the long, clean
   reflections you see on real packaging shots (instead of a generic room). */
function studioEnv() {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x060608);
  const box = (w, h, intensity, pos, color = 0xffffff) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  box(1.4, 5, 2.4, [-3.4, 0.8, 1.6]);           // big key softbox (left, kept off the cover's centre)
  box(0.5, 5, 3.0, [3.4, 0.4, 1.6]);            // strip light (right)
  box(6, 1.2, 1.6, [0, 4.2, 0.5]);              // overhead
  box(1.2, 4, 1.4, [0.5, 0, -3.6]);            // neutral back rim (no coloured spill)
  return pmrem.fromScene(s, 0.02).texture;
}
scene.environment = studioEnv();
scene.environmentIntensity = 1.15;

/* micro-scratch / fingerprint map for the plastic clear-coat (procedural, 512px) */
function scratchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = 'rgb(90,90,90)'; x.fillRect(0, 0, 512, 512);
  const img = x.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) { const n = 90 + (Math.random() - 0.5) * 26; img.data[i] = img.data[i + 1] = img.data[i + 2] = n; }
  x.putImageData(img, 0, 0);
  x.lineCap = 'round';
  for (let i = 0; i < 140; i++) {           // fine hairline scratches
    x.strokeStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.18})`;
    x.lineWidth = 0.4 + Math.random() * 0.8;
    const px = Math.random() * 512, py = Math.random() * 512, a = Math.random() * Math.PI, l = 10 + Math.random() * 70;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  for (let i = 0; i < 6; i++) {             // soft smudges
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 40 + Math.random() * 50);
    g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.save(); x.translate(Math.random() * 512, Math.random() * 512); x.fillStyle = g; x.fillRect(-100, -100, 200, 200); x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  return t;
}
const scratches = scratchTexture();

const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
camera.position.set(0, 0, 1);

const key = new THREE.DirectionalLight(0xfff1e6, 2.6); key.position.set(-1.2, 1.4, 0.6);
// soft front fill from below the camera: lifts the cover without a specular hotspot on the logo
const fill = new THREE.DirectionalLight(0xffffff, 1.3); fill.position.set(0.2, -0.6, 1); scene.add(fill);
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2233, 0.6)); scene.add(key);
const rim = new THREE.DirectionalLight(0xffffff, 1.2); rim.position.set(0.9, 0.4, -0.7); scene.add(rim);
const pink = new THREE.PointLight(0xf45b91, 0, 2, 2); pink.position.set(-0.32, 0.08, 0.28); scene.add(pink);
const cyan = new THREE.PointLight(0x67dde2, 0, 2, 2); cyan.position.set(0.34, 0.02, 0.24); scene.add(cyan);

const rig = new THREE.Group(); scene.add(rig);   // position + scale
const spin = new THREE.Group(); rig.add(spin);   // rotation
let modelH = 0.167, modelReady = false, hinge = null;

new GLTFLoader().load(
  'assets/model/gta_vi_ps5_case.glb',
  (g) => {
    const root = g.scene;
    const box = new THREE.Box3().setFromObject(root);
    modelH = box.getSize(new THREE.Vector3()).y;
    root.position.sub(box.getCenter(new THREE.Vector3()));
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const upgrade = (m) => {
      if (m.map) { m.map.anisotropy = aniso; m.map.colorSpace = THREE.SRGBColorSpace; }
      const n = m.name;
      if (n.startsWith('M_Plastico_Azul')) // tinted PS5 blue polypropylene + glossy coat
        return new THREE.MeshPhysicalMaterial({ name: n, color: 0x0a3fe6, roughness: 0.32, metalness: 0,
          clearcoat: 1, clearcoatRoughness: 0.35, clearcoatRoughnessMap: scratches, specularIntensity: 0.6 });
      if (n.startsWith('M_Encarte')) // printed paper under the clear plastic sleeve
        return new THREE.MeshPhysicalMaterial({ name: n, map: m.map, roughness: 0.72, metalness: 0,
          clearcoat: 1, clearcoatRoughness: 0.3, clearcoatRoughnessMap: scratches, specularIntensity: 0.25 });
      if (n === 'W_Disco_Rotulo') // printed label side of the disc
        return new THREE.MeshPhysicalMaterial({ name: n, map: m.map, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.12 });
      if (n === 'W_Disco_Dados') // rainbow data side
        return new THREE.MeshPhysicalMaterial({ name: n, color: 0xd9dce4, metalness: 1, roughness: 0.07,
          iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [220, 720] });
      return m;
    };
    root.traverse((o) => {
      if (o.name === 'Dobradica') hinge = o;
      if (!o.isMesh) return;
      const isFilm = (Array.isArray(o.material) ? o.material : [o.material]).some((m) => m.name.startsWith('M_Filme'));
      if (isFilm) { o.visible = false; return; } // the sleeve is now the clear-coat layer on the paper
      o.material = Array.isArray(o.material) ? o.material.map(upgrade) : upgrade(o.material);
    });
    spin.add(root);
    modelReady = true;
    loadParts.model = 1; setLoad();
  },
  (e) => { if (e.total) { loadParts.model = e.loaded / e.total * 0.99; setLoad(); } },
  (err) => { console.error(err); loadParts.model = 1; setLoad(); }
);

/* Scroll path in SCREEN space: x,y = case centre as fraction of viewport, h = case height / viewport height.
   The last key is the live Product anchor so the case docks without teleporting. */
const TAU = Math.PI * 2;
const KEYS = [
  // enters SMALL from the top and grows as it descends — reads as falling toward the viewer
  { p: 0.00, x: 0.50, y: -0.12, h: 0.12, rx: 0.40, ry: -0.70, rz: 0.55 },
  { p: 0.09, x: 0.50, y: 0.24, h: 0.24, rx: 0.30, ry: -0.20, rz: 0.38 },
  { p: 0.19, x: 0.50, y: 0.50, h: 0.58, rx: 0.10, ry: 0.30, rz: 0.18 },
  { p: 0.33, x: 0.52, y: 0.50, h: 0.56, rx: 0.08, ry: -0.15, rz: 0.00 },  // faces camera, lid starts opening
  { p: 0.42, x: 0.58, y: 0.52, h: 0.58, rx: 0.24, ry: 0.30, rz: 0.00 },   // fully open — disc visible
  { p: 0.56, x: 0.58, y: 0.52, h: 0.58, rx: 0.18, ry: 0.30 + TAU, rz: 0.00 }, // spins 360° while open
  { p: 0.64, x: 0.52, y: 0.50, h: 0.58, rx: 0.08, ry: 0.55 + TAU, rz: 0.04 }, // lid closed again
  { p: 0.74, x: 0.50, y: 0.46, h: 0.56, rx: 0.05, ry: 2.6 + TAU, rz: 0.00 },
  { p: 0.81, x: 0.50, y: 0.40, h: 0.52, rx: 0.06, ry: 3.6 + TAU, rz: 0.00 },
  { p: 1.00, anchor: true, rx: 0.06, ry: 2 * TAU + 0.5, rz: 0.0 },
];
/* lid: opens as the text ribbon wraps the case, stays open for the spin, then closes */
const LID_OPEN_DEG = 112;
const lidOpen = (P) => smooth(range(P, 0.33, 0.42)) * (1 - smooth(range(P, 0.56, 0.64)));
const anchor = $('#caseAnchor');
function anchorKey() {
  const r = anchor.getBoundingClientRect();
  const h = Math.min(r.height / innerHeight, r.width / (0.95 * innerHeight)) * 0.92;
  return { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight, h };
}
function sample(P) {
  const ks = KEYS.map((k) => (k.anchor ? { ...k, ...anchorKey() } : k));
  if (P <= ks[0].p) return ks[0];
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (P <= b.p) {
      const t = smooth((P - a.p) / (b.p - a.p));
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), h: lerp(a.h, b.h, t), rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t) };
    }
  }
  return ks[ks.length - 1];
}

let P = 0; // reveal → dock progress
ScrollTrigger.create({
  trigger: '#reveal', start: 'top bottom', endTrigger: '#product', end: 'top top',
  onUpdate: (s) => { P = s.progress; },
  onRefresh: (s) => { P = s.progress; },
});

/* user interaction (only once docked) */
const user = { ry: 0, rx: 0, vy: 0, zoom: 1, zoomTarget: 1, dragging: false, lastX: 0, lastY: 0 };
let docked = false, wasDocked = false;
gl.style.touchAction = 'pan-y';
let interactive = false;
gl.addEventListener('pointerdown', (e) => {
  if (!interactive) return;
  e.preventDefault(); // no text selection while dragging
  let r;
  if (docked) {
    r = anchor.getBoundingClientRect();
  } else { // during the reveal: grab area around the case's current screen position
    const w = innerWidth * 0.32, h = innerHeight * 0.7, k = sample(P);
    r = { left: k.x * innerWidth - w / 2, right: k.x * innerWidth + w / 2, top: k.y * innerHeight - h / 2, bottom: k.y * innerHeight + h / 2 };
  }
  const pad = 60;
  if (e.clientX < r.left - pad || e.clientX > r.right + pad || e.clientY < r.top - pad || e.clientY > r.bottom + pad) return;
  user.dragging = true; user.lastX = e.clientX; user.lastY = e.clientY; user.vy = 0;
  gl.setPointerCapture(e.pointerId); gl.classList.add('is-dragging'); document.body.classList.add('is-dragging');
});
gl.addEventListener('pointermove', (e) => {
  if (!user.dragging) return;
  const dx = e.clientX - user.lastX, dy = e.clientY - user.lastY;
  user.lastX = e.clientX; user.lastY = e.clientY;
  user.vy = dx * 0.012;
  user.ry += user.vy;
  user.rx = clamp(user.rx + dy * 0.004, -0.45, 0.45);
});
const endDrag = () => { user.dragging = false; gl.classList.remove('is-dragging'); document.body.classList.remove('is-dragging'); };
gl.addEventListener('pointerup', endDrag);
gl.addEventListener('pointercancel', endDrag);
document.querySelectorAll('[data-zoom]').forEach((b) =>
  b.addEventListener('click', () => { user.zoomTarget = clamp(user.zoomTarget + Number(b.dataset.zoom) * 0.15, 0.8, 1.45); })
);

/* reveal typography + product UI */
const rv = ['#rv1', '#rv2', '#rv3', '#rv4'].map((s) => $(s));
// headlines are kept OUT of the open/spin/close window (0.34–0.62) so the disc stays visible;
// during that window only the text ribbon wraps around the case
const rvWin = [[0.13, 0.19, 0.29, 0.33], [0.60, 0.64, 0.69, 0.72], [0.71, 0.74, 0.77, 0.80], [0.78, 0.81, 0.87, 0.91]];
const fg = $('#fg'), fgChaos = $('#fgChaos'), ghost = $('#rv2 .ghost');
const textPaths = document.querySelectorAll('.ribbon__text');
const rvEyebrow = $('#rvEyebrow'), revealGlow = $('#revealGlow'), ribbonBack = $('.ribbon--back');

const productTL = gsap.timeline({ paused: true })
  .to('#productFloor', { opacity: 0.85, duration: 0.8 }, 0.1)
  .to('.product [data-reveal]', { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.07 }, 0.25)
  .to(['#dragHint', '#zoomCtl'], { opacity: 1, duration: 0.6 }, 0.9);
let productShown = false;

function updateReveal() {
  rv.forEach((el, i) => {
    const [a, b, c, d] = rvWin[i];
    const o = win(P, a, b, c, d);
    el.style.opacity = o;
    el.style.transform = `translate(-50%, calc(-50% + ${(1 - range(P, a, b)) * 40 - range(P, c, d) * 40}px)) scale(${0.96 + 0.04 * o})`;
  });
  rvEyebrow.style.opacity = win(P, 0.2, 0.26, 0.7, 0.76);
  // ribbons + eyebrow only appear once the case has settled, so nothing piles up during its entrance
  const f = win(P, 0.2, 0.26, 0.74, 0.8);
  fg.style.opacity = f;
  ribbonBack.style.opacity = f;
  const off = lerp(6, -58, range(P, 0.12, 0.84));
  textPaths.forEach((t) => t.setAttribute('startOffset', off + '%'));
  // "CHAOS." sits in FRONT of the case, exactly where the hidden word is in the back layer
  const o2 = win(P, ...rvWin[1]);
  fgChaos.style.opacity = o2;
  if (o2 > 0) {
    const r = ghost.getBoundingClientRect();
    fgChaos.style.fontSize = getComputedStyle(rv[1]).fontSize;
    fgChaos.style.transform = `translate(${r.left}px, ${r.top}px)`;
    fgChaos.style.left = '0'; fgChaos.style.top = '0';
  }
  revealGlow.style.opacity = 1 - 0.4 * range(P, 0.6, 0.8);

  if (P > 0.96 && !productShown) { productShown = true; productTL.timeScale(1).play(); }
  if (P < 0.86 && productShown) { productShown = false; productTL.timeScale(2).reverse(); }
}

function resize3D() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize3D();

const clock = new THREE.Clock();
function frame3D() {
  updateReveal();
  const ar = anchor.getBoundingClientRect();
  const visible = P > 0 && ar.bottom > -innerHeight * 0.2;
  gl.classList.toggle('is-on', visible && modelReady);
  if (!visible || !modelReady) return;

  // during the entrance the case flies in FRONT of the end of Explore, then drops behind the reveal typography layer
  gl.style.zIndex = P < 0.2 ? 5 : 2;
  docked = P >= 0.995;
  interactive = docked || (P > 0.17 && P < 0.86);
  gl.classList.toggle('is-interactive', interactive);
  if (wasDocked && !docked) { user.ry = wrapPI(user.ry); }
  wasDocked = docked;

  if (!user.dragging) { user.vy *= 0.94; user.ry += user.vy; }
  if (!docked) {
    // during the reveal the user can spin it; once released the scroll choreography eases back in
    if (!user.dragging) { user.ry *= 0.975; user.rx *= 0.95; }
    user.zoomTarget = 1;
  }
  user.zoom += (user.zoomTarget - user.zoom) * 0.12;

  const k = sample(P);
  const worldH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  const worldW = worldH * camera.aspect;
  const t = clock.getElapsedTime();
  const bob = docked ? Math.sin(t * 1.2) * 0.004 : 0;
  rig.position.set((k.x - 0.5) * worldW, (0.5 - k.y) * worldH + bob, 0);
  rig.scale.setScalar((k.h * worldH / modelH) * user.zoom);
  spin.rotation.set(k.rx + user.rx, k.ry + user.ry, k.rz);
  if (hinge) hinge.rotation.y = -THREE.MathUtils.degToRad(LID_OPEN_DEG) * lidOpen(P);

  // lighting: Vice City pink/cyan switches on as the case docks; key light swings with rotation
  const L = smooth(range(P, 0.72, 1));
  pink.intensity = 0; // coloured stage lights removed (they left a hotspot on the cover)
  cyan.intensity = 0;
  pink.position.set(rig.position.x - 0.3, rig.position.y + 0.06, 0.26);
  cyan.position.set(rig.position.x + 0.32, rig.position.y, 0.22);
  key.position.set(-1.2 + Math.sin(user.ry) * 0.35, 1.4, 0.6);
  renderer.render(scene, camera);
}
gsap.ticker.add(frame3D);

window.addEventListener('resize', () => { sizeHero(); resize3D(); });

/* =========================================================
   04 PRODUCT UI + cart
   ========================================================= */
const fmt = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: PRODUCT.currency }).format(n);
function chip(label, pressed, onClick) {
  const b = document.createElement('button');
  b.className = 'chip'; b.type = 'button'; b.textContent = label;
  b.setAttribute('aria-pressed', String(pressed));
  b.addEventListener('click', onClick);
  return b;
}
function renderOptions() {
  const eo = $('#editionOpts'), po = $('#platformOpts');
  eo.replaceChildren(...PRODUCT.editions.map((e) => chip(e.label, e.id === state.edition, () => { state.edition = e.id; renderOptions(); })));
  po.replaceChildren(...PRODUCT.platforms.map((p) => chip(p.label, p.id === state.platform, () => { state.platform = p.id; renderOptions(); })));
  const ed = PRODUCT.editions.find((e) => e.id === state.edition);
  const pl = PRODUCT.platforms.find((p) => p.id === state.platform);
  $('#priceValue').textContent = ed.price == null ? 'TBA' : fmt(ed.price);
  $('#priceNote').textContent = ed.price == null ? 'Official pricing not yet announced.' : '';
  $('#platformNote').textContent = pl.has3D ? '' : '3D preview shows the PlayStation 5 case.';
}
renderOptions();

try { state.cart = JSON.parse(localStorage.getItem('gta6-cart') || '[]'); } catch { state.cart = []; }
const saveCart = () => { try { localStorage.setItem('gta6-cart', JSON.stringify(state.cart)); } catch {} };
function variantLabel(it) {
  const ed = PRODUCT.editions.find((e) => e.id === it.edition);
  const pl = PRODUCT.platforms.find((p) => p.id === it.platform);
  return { ed, pl };
}
function renderCart() {
  const count = state.cart.reduce((n, it) => n + it.qty, 0);
  const c = $('#cartCount');
  c.textContent = count;
  c.classList.toggle('has', count > 0);
  const ul = $('#drawerItems');
  if (!state.cart.length) { ul.innerHTML = '<li class="drawer__empty">Your cart is empty.</li>'; return; }
  ul.replaceChildren(...state.cart.map((it) => {
    const { ed, pl } = variantLabel(it);
    const li = document.createElement('li');
    li.innerHTML = `<span>${PRODUCT.title}<small>${ed.label} · ${pl.label}</small></span><span>×${it.qty}<small>${ed.price == null ? 'TBA' : fmt(ed.price * it.qty)}</small></span>`;
    return li;
  }));
}
function addToCart() {
  const found = state.cart.find((it) => it.edition === state.edition && it.platform === state.platform);
  if (found) found.qty++; else state.cart.push({ edition: state.edition, platform: state.platform, qty: 1 });
  saveCart(); renderCart();
  const c = $('#cartCount'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  const { ed, pl } = variantLabel({ edition: state.edition, platform: state.platform });
  toast(`Added to cart — ${ed.label} · ${pl.label}`);
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 2600);
}
const drawer = $('#drawer');
const openDrawer = () => { drawer.classList.add('is-open'); drawer.setAttribute('aria-hidden', 'false'); lenis && lenis.stop(); };
const closeDrawer = () => { drawer.classList.remove('is-open'); drawer.setAttribute('aria-hidden', 'true'); lenis && lenis.start(); };
$('#addToCart').addEventListener('click', addToCart);
$('#buyNow').addEventListener('click', () => {
  if (PRODUCT.checkoutUrl) { window.open(PRODUCT.checkoutUrl, '_blank', 'noopener'); return; }
  if (!state.cart.length) addToCart();
  openDrawer();
});
$('#cartBtn').addEventListener('click', openDrawer);
$('#drawerClose').addEventListener('click', closeDrawer);
drawer.addEventListener('click', (e) => { if (e.target === drawer) closeDrawer(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
renderCart();

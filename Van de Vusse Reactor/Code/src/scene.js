// Van de Vusse reactor digital twin · scene.js
// 3D scene of the rig (three.js). It only displays the state of the plant.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const V3 = (n, e, t) => new THREE.Vector3(n, e, t);
const PI = Math.PI;
const MAT = {
  white: new THREE.MeshPhysicalMaterial({ color: 0xf6f5f2, roughness: 0.35, clearcoat: 0.4 }),
  board: new THREE.MeshStandardMaterial({ color: 0xfbfaf8, roughness: 0.85 }),
  alu: new THREE.MeshStandardMaterial({ color: 0xc3c7cc, roughness: 0.3, metalness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3d3f43, roughness: 0.55, metalness: 0.4 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc5050c, roughness: 0.42, metalness: 0.15 }),
  redDark: new THREE.MeshStandardMaterial({ color: 0x9b0000, roughness: 0.5, metalness: 0.2 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb8bdc2, roughness: 0.25, metalness: 0.9 }),
  bench: new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.7 }),
  floor: new THREE.MeshStandardMaterial({ color: 0xefedea, roughness: 0.95 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.04,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
    clearcoat: 1,
  }),
  sash: new THREE.MeshPhysicalMaterial({ color: 0xdde6ea, roughness: 0.05, transparent: true, opacity: 0.12, depthWrite: false }),
  tube: new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.4, transparent: true, opacity: 0.7 }),
};
function mesh(n, e, x = 0, y = 0, r = 0) {
  const m = new THREE.Mesh(n, e);
  m.position.set(x, y, r);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const box = (n, e, t) => new THREE.BoxGeometry(n, e, t);
const cylinder = (n, e, t = 32) => new THREE.CylinderGeometry(n, n, e, t);
function makeArrowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 32);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(50, 0);
  ctx.lineTo(70, 16);
  ctx.lineTo(50, 32);
  ctx.lineTo(62, 32);
  ctx.lineTo(82, 16);
  ctx.lineTo(62, 0);
  ctx.closePath();
  ctx.fill();
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.wrapS = canvasTexture.wrapT = THREE.RepeatWrapping;
  return canvasTexture;
}

const arrowTexture = makeArrowTexture();
function tubePath(pts, rad = 0.25) {
  const curvePath = new THREE.CurvePath();
  let i = pts[0].clone();
  for (let i2 = 1; i2 < pts.length; i2++) {
    const a = pts[i2 - 1],
      b = pts[i2];
    const c = pts[i2 + 1];
    if (!c) {
      curvePath.add(new THREE.LineCurve3(i, b.clone()));
      break;
    }
    const l = b.clone().sub(a);
    const c2 = c.clone().sub(b);
    const r = Math.min(rad, l.length() / 2, c2.length() / 2);
    const u = b.clone().sub(l.normalize().multiplyScalar(r));
    const d = b.clone().add(c2.normalize().multiplyScalar(r));
    if (i.distanceTo(u) > 0.0001) curvePath.add(new THREE.LineCurve3(i, u));
    curvePath.add(new THREE.QuadraticBezierCurve3(u, b.clone(), d));
    i = d;
  }
  return curvePath;
}

const COLOR_A = new THREE.Color(0xf1e3b8);
const COLOR_B = new THREE.Color(0xc5050c);
const COLOR_CD = new THREE.Color(0x5a3a1c);
function mixtureColor(n, e, t, i, r) {
  const s = 0.35 * n;
  const a = 3 * e;
  const o = 0.5 * (t + i);
  const l = s + a + o + 1e-9;
  r.r = (COLOR_A.r * s + COLOR_B.r * a + COLOR_CD.r * o) / l;
  r.g = (COLOR_A.g * s + COLOR_B.g * a + COLOR_CD.g * o) / l;
  r.b = (COLOR_A.b * s + COLOR_B.b * a + COLOR_CD.b * o) / l;
  return r;
}

const jacketColor = (n, e) => {
  const t = Math.min(1, Math.max(0, (n - 90) / 50));
  return e.setRGB(0.75 + 0.25 * t, 0.82 - 0.6 * t, 0.88 - 0.8 * t);
};
export function buildRig(n) {
  const root = new THREE.Group();
  n.add(root);
  const pick = {};
  const i = [];
  const r = [];
  const labels = [];
  const a = {};
  const anim = [];
  const fn = (key, name) => {
    const g = new THREE.Group();
    g.userData.pick = key;
    g.userData.name = name;
    root.add(g);
    pick[key] = g;
    return g;
  };
  function fn2(E, _, id, unit, fn, cls = '', pri = true) {
    const div = document.createElement('div');
    div.className = 'tag ' + cls;
    div.innerHTML = `<span class="t">${id}</span><span class="v">–</span><span class="u">${unit}</span>`;
    const cSS2DObject = new CSS2DObject(div);
    cSS2DObject.position.copy(_);
    E.add(cSS2DObject);
    r.push({ el: div, v: div.querySelector('.v'), fn, o: cSS2DObject, pri, valve: cls === 'valve' });
    return cSS2DObject;
  }
  function label(parent, pos, text, sub, key) {
    const div = document.createElement('div');
    div.className = 'eqlabel';
    div.innerHTML = `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`;
    if (key) {
      div.dataset.key = key;
      div.style.pointerEvents = 'auto';
    }
    const cSS2DObject = new CSS2DObject(div);
    cSS2DObject.position.copy(pos);
    parent.add(cSS2DObject);
    labels.push(cSS2DObject);
    return cSS2DObject;
  }
  function fn3(E, _, fn, re = 0.07, color = 0xc5050c, oe = MAT.tube, key) {
    const _e = tubePath(_.map((v) => V3(...v)));
    const length = _e.getLength();
    const vt = Math.max(8, Math.round(length * 10));
    const m = mesh(new THREE.TubeGeometry(_e, vt, re, 10, false), oe);
    if (key) m.userData.pick = key;
    E.add(m);
    if (fn) {
      const Fe = arrowTexture.clone();
      Fe.needsUpdate = true;
      Fe.repeat.set(Math.max(1, Math.round(length / 0.5)), 1);
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(_e, vt, re * 1.2, 10, false),
        new THREE.MeshBasicMaterial({ color, alphaMap: Fe, transparent: true, depthWrite: false }),
      );
      mesh.renderOrder = 3;
      if (key) mesh.userData.pick = key;
      E.add(mesh);
      i.push({ tex: Fe, fn, ov: mesh });
    }
    return _e;
  }
  const ground = mesh(new THREE.PlaneGeometry(80, 60), MAT.floor, 0, -9, 0);
  ground.rotation.x = -PI / 2;
  ground.castShadow = false;
  root.add(ground);
  const gridHelper = new THREE.GridHelper(80, 80, 0xd6d1cb, 0xe2ded9);
  gridHelper.position.y = -8.99;
  root.add(gridHelper);
  const v = fn('hood', 'Fume hood');
  v.add(mesh(box(16, 0.4, 7), MAT.bench, 0, -0.2, 0));
  v.add(mesh(box(16, 8.6, 6.6), MAT.white, 0, -4.7, 0.1));
  for (const E of [-7.9, 7.9]) v.add(mesh(box(0.3, 12, 7), MAT.white, E, 6, 0));
  v.add(mesh(box(16, 1.6, 7), MAT.white, 0, 12.4, 0));
  v.add(mesh(box(16.1, 0.4, 7.1), MAT.red, 0, 11.6, 0.02));
  v.add(mesh(box(15.6, 12, 0.15), MAT.board, 0, 6, -3.4));
  const y = mesh(box(15.6, 4.5, 0.08), MAT.sash, 0, 9, 3.4);
  v.add(y);
  v.add(mesh(box(15.6, 0.25, 0.15), MAT.alu, 0, 6.8, 3.42));
  for (const E of [-4, 0, 4]) v.add(mesh(cylinder(0.06, 11, 10), MAT.alu, E, 5.5, -2.6));
  for (const E of [3.6, 7.6]) v.add(mesh(cylinder(0.06, 12, 10).rotateZ(PI / 2), MAT.alu, 0, E, -2.6));
  const root2 = fn('reactor', 'R-1 · 10 L jacketed CSTR');
  let p = 0;
  let b = 1.6;
  let T = 1.25;
  let M = 2.7;
  let U = 1.55;
  for (const E of [0, (2 * PI) / 3, (4 * PI) / 3])
    root2.add(mesh(cylinder(0.07, b + 0.2, 10), MAT.alu, p + 1.7 * Math.cos(E), (b + 0.2) / 2 - 0.2, 1.7 * Math.sin(E)));
  root2.add(mesh(new THREE.TorusGeometry(1.75, 0.06, 8, 40), MAT.alu, p, b, 0).rotateX(PI / 2));
  root2.add(mesh(new THREE.CylinderGeometry(U, U, M, 48, 1, true), MAT.glass, p, b + M / 2, 0));
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffd9c4,
    roughness: 0.1,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  root2.add(mesh(new THREE.CylinderGeometry(U - 0.03, U - 0.03, M - 0.1, 48, 1, true), mat, p, b + M / 2, 0));
  const L = mesh(new THREE.SphereGeometry(U, 40, 12, 0, 2 * PI, PI / 2, PI / 2), MAT.glass, p, b, 0);
  L.scale.y = 0.5;
  root2.add(L);
  root2.add(mesh(new THREE.CylinderGeometry(T, T, M, 48, 1, true), MAT.glass, p, b + M / 2, 0));
  const mat2 = new THREE.MeshPhysicalMaterial({ color: 0xc5050c, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.86 });
  let A = 2.25;
  const p2 = mesh(cylinder(T - 0.03, A, 48), mat2, p, b + A / 2, 0);
  p2.castShadow = false;
  root2.add(p2);
  const k = mesh(new THREE.SphereGeometry(T - 0.03, 40, 12, 0, 2 * PI, PI / 2, PI / 2), mat2, p, b, 0);
  k.scale.y = 0.45;
  root2.add(k);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      for (let j = 0; j < 6; j += 0.05) {
        const re = 6 + j * 9;
        ctx.lineTo(64 + re * Math.cos(j + (i * PI) / 2), 64 + re * Math.sin(j + (i * PI) / 2));
      }
      ctx.stroke();
    }
  }
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.center.set(0.5, 0.5);
  const ring = mesh(
    new THREE.CircleGeometry(T - 0.04, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: canvasTexture, transparent: true, opacity: 0.35, depthWrite: false }),
    p,
    b + A + 0.01,
    0,
  );
  ring.rotation.x = -PI / 2;
  root2.add(ring);
  for (let i = 0; i < 4; i++) {
    const _ = (i * PI) / 2 + PI / 4;
    const G = mesh(box(0.05, A + 0.2, 0.2), MAT.steel, p + (T - 0.15) * Math.cos(_), b + A / 2 + 0.1, (T - 0.15) * Math.sin(_));
    G.rotation.y = -_;
    root2.add(G);
  }
  root2.add(mesh(cylinder(U + 0.12, 0.18, 48), MAT.steel, p, b + M + 0.09, 0));
  root2.add(mesh(new THREE.TorusGeometry(U + 0.12, 0.05, 8, 48), MAT.red, p, b + M + 0.18, 0).rotateX(PI / 2));
  root2.add(mesh(cylinder(0.35, 0.6, 24), MAT.dark, p, b + M + 0.5, 0));
  root2.add(mesh(box(0.9, 0.8, 0.9), MAT.red, p, b + M + 1.2, 0));
  root2.add(mesh(cylinder(0.38, 0.9, 24), MAT.white, p, b + M + 2.05, 0));
  const group = new THREE.Group();
  group.position.set(p, 0, 0);
  root2.add(group);
  group.add(mesh(cylinder(0.05, M + 0.5, 10), MAT.steel, 0, b + M / 2 + 0.3, 0));
  for (const E of [b + 0.45, b + 1.35])
    for (let i = 0; i < 4; i++) {
      const G = mesh(box(0.65, 0.05, 0.22), MAT.steel);
      G.position.set(0.38 * Math.cos((i * PI) / 2), E, 0.38 * Math.sin((i * PI) / 2));
      G.rotation.set(0.6, (-i * PI) / 2, 0);
      group.add(G);
    }
  anim.push((E) => (group.rotation.y += E * 9));
  root2.add(mesh(cylinder(0.05, M, 8), MAT.steel, p + 0.75, b + M / 2 + 0.3, 0.55));
  root2.add(mesh(box(0.25, 0.25, 0.25), MAT.red, p + 0.75, b + M + 0.45, 0.55));
  root2.add(mesh(cylinder(0.12, 0.4, 12), MAT.redDark, p - 0.8, b + M + 0.38, -0.6));
  label(root2, V3(p, b + M + 3.3, 0), 'R-1 Reactor', 'A → B → C, 2A → D', 'reactor');
  fn2(root2, V3(p - 2.6, b + 2.6, 1.2), 'TI-1', '°C', (E) => E.meas.T);
  fn2(root2, V3(p - 2.6, b + 1.9, 1.2), 'ĉ_A EKF', 'mol/L', (E) => E.ekf.x[0], 'an');
  fn2(root2, V3(p - 2.6, b + 1.2, 1.2), 'ĉ_B EKF', 'mol/L', (E) => E.ekf.x[1], 'an');
  a.reactor = { pos: V3(p + 4, b + 4, 10), target: V3(p, b + 1.4, 0) };
  const ee = fn('thermo', 'Thermostat / jacket circulator');
  ee.add(mesh(box(2.6, 2.8, 2.4), MAT.white, 5, 1.4, -0.3));
  ee.add(mesh(box(2.62, 0.3, 2.42), MAT.red, 5, 2.75, -0.3));
  const canvas2 = document.createElement('canvas');
  canvas2.width = 256;
  canvas2.height = 128;
  const canvasTexture2 = new THREE.CanvasTexture(canvas2);
  const Ee = mesh(new THREE.PlaneGeometry(1.8, 0.9), new THREE.MeshBasicMaterial({ map: canvasTexture2 }), 5, 1.8, 0.91);
  ee.add(Ee);
  fn3(
    ee,
    [
      [3.7, 0.5, 0.3],
      [2.6, 0.5, 0.3],
      [2.6, b + 0.3, 0.3],
      [U + 0.05, b + 0.3, 0.3],
    ],
    (E) => 1,
    0.09,
    0x9b0000,
    MAT.tube,
    'thermo',
  );
  fn3(
    ee,
    [
      [U + 0.05, b + M - 0.3, -0.3],
      [2.9, b + M - 0.3, -0.3],
      [2.9, 1.6, -0.3],
      [3.7, 1.6, -0.3],
    ],
    (E) => 1,
    0.09,
    0x9b0000,
    MAT.tube,
    'thermo',
  );
  label(ee, V3(5, 3.6, -0.3), 'Thermostat', 'jacket heat removal Q̇_K', 'thermo');
  fn2(ee, V3(5, 4.6, 0.6), 'TI-2 jacket', '°C', (E) => E.meas.TK);
  fn2(ee, V3(5, 5.3, 0.6), 'Q̇_K', 'kJ/h', (E) => E.u[1], 'valve');
  a.thermo = { pos: V3(8.5, 4.5, 8), target: V3(4.2, 1.6, 0) };
  const be = fn('feed', 'Feed: reservoir, metering pump, pre-heater');
  be.add(mesh(box(1.8, 0.25, 1.8), MAT.dark, -5.2, 0.12, 0.2));
  be.add(mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.2, 32, 1, true), MAT.glass, -5.2, 1.35, 0.2));
  const D = mesh(
    cylinder(0.72, 1.8, 32),
    new THREE.MeshPhysicalMaterial({ color: 0xf1e3b8, roughness: 0.2, transparent: true, opacity: 0.85 }),
    -5.2,
    1.15,
    0.2,
  );
  be.add(D);
  be.add(mesh(cylinder(0.3, 0.35, 16), MAT.dark, -5.2, 2.6, 0.2));
  be.add(mesh(box(1.4, 1.1, 1.2), MAT.red, -3.4, 0.55, 1.2));
  const group2 = new THREE.Group();
  group2.position.set(-3.4, 0.6, 1.82);
  be.add(group2);
  group2.add(mesh(cylinder(0.38, 0.08, 24).rotateX(PI / 2), MAT.white));
  for (let i = 0; i < 3; i++) {
    const _ = mesh(cylinder(0.08, 0.12, 12).rotateX(PI / 2), MAT.steel);
    _.position.set(0.25 * Math.cos((i * 2 * PI) / 3), 0.25 * Math.sin((i * 2 * PI) / 3), 0.06);
    group2.add(_);
  }
  be.add(mesh(box(1.2, 1.4, 1), MAT.white, -2.5, 3.8, -1.2));
  const curve = new THREE.Curve();
  curve.getPoint = (E) => V3(-2.5 + 0.35 * Math.cos(E * 2 * PI * 5), 3.25 + E * 1.1, -0.65 + 0.12 * Math.sin(E * 2 * PI * 5));
  const mat3 = new THREE.MeshStandardMaterial({ color: 0xc5050c, emissive: 0x550000, roughness: 0.4 });
  be.add(mesh(new THREE.TubeGeometry(curve, 200, 0.05, 6, false), mat3));
  fn3(
    be,
    [
      [-5.2, 2.6, 0.2],
      [-5.2, 3, 0.2],
      [-4.1, 3, 0.2],
      [-4.1, 0.6, 1.2],
      [-3.9, 0.6, 1.2],
    ],
    (E) => E.u[0] / 14.19,
    0.06,
    0xc5050c,
    MAT.tube,
    'feed',
  );
  fn3(
    be,
    [
      [-2.9, 0.6, 1.2],
      [-2.2, 0.6, 1.2],
      [-2.2, 3.2, -0.6],
      [-2.5, 4.6, -0.8],
      [-1, b + M + 1, -0.5],
      [-0.5, b + M + 0.2, -0.4],
      [-0.5, b + A + 0.3, -0.4],
    ],
    (E) => E.u[0] / 14.19,
    0.06,
    0xc5050c,
    MAT.tube,
    'feed',
  );
  label(be, V3(-5.2, 3.6, 0.2), 'Feed', 'A in solvent', 'feed');
  fn2(be, V3(-3.4, 1.7, 2.2), 'FI-1', 'L/h', (E) => E.meas.F);
  fn2(be, V3(-2.5, 5, -1.2), 'T₀', '°C', (E) => E.exTrue().T0, 'an', false);
  a.feed = { pos: V3(-2, 4.5, 9), target: V3(-4, 1.5, 0) };
  const j = fn('product', 'Overflow product vessel');
  fn3(
    j,
    [
      [p + T, b + A - 0.05, 0.6],
      [p + 2, b + A - 0.05, 0.6],
      [p + 2, 0.9, 1.6],
      [2.4, 0.9, 2],
    ],
    (E) => E.u[0] / 14.19,
    0.07,
    0x9b0000,
    MAT.tube,
    'product',
  );
  j.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.4, 32, 1, true), MAT.glass, 2.4, 0.7, 2));
  const mat4 = new THREE.MeshPhysicalMaterial({ color: 0xc5050c, roughness: 0.2, transparent: true, opacity: 0.85 });
  const W = mesh(cylinder(0.57, 1, 32), mat4, 2.4, 0.4, 2);
  j.add(W);
  label(j, V3(2.4, 1.9, 2.4), 'Product', 'overflow', 'product');
  const te = fn('analyser', 'Online HPLC analyser');
  te.add(mesh(box(2, 1, 1.6), MAT.white, 3.6, 4.4, -2.2));
  te.add(mesh(box(2, 0.9, 1.6), MAT.white, 3.6, 5.4, -2.2));
  te.add(mesh(box(2, 0.6, 1.6), MAT.red, 3.6, 6.15, -2.2));
  const canvas3 = document.createElement('canvas');
  canvas3.width = 256;
  canvas3.height = 96;
  const canvasTexture3 = new THREE.CanvasTexture(canvas3);
  te.add(mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshBasicMaterial({ map: canvasTexture3 }), 3.6, 5.4, -1.39));
  fn3(
    te,
    [
      [p + 0.3, b + M + 0.2, -0.9],
      [p + 0.3, b + M + 1.3, -1.6],
      [2.6, 4.5, -1.6],
    ],
    (E) => 0.4,
    0.03,
    0x282728,
    MAT.tube,
    'analyser',
  );
  label(te, V3(3.6, 7, -2.2), 'HPLC', 'c_B every 2 min, 2-min delay', 'analyser');
  fn2(te, V3(5.2, 6.4, -1.4), 'AI-1 c_B', 'mol/L', (E) => E.an.cB, 'an');
  a.analyser = { pos: V3(6, 7.5, 6), target: V3(3.4, 5, -2) };
  const ge = fn('daq', 'Control PC');
  ge.add(mesh(box(2.2, 0.06, 1.5), MAT.dark, -5, 0.04, 2.4));
  const canvas4 = document.createElement('canvas');
  canvas4.width = 256;
  canvas4.height = 160;
  const canvasTexture4 = new THREE.CanvasTexture(canvas4);
  const O = mesh(new THREE.PlaneGeometry(2, 1.25), new THREE.MeshBasicMaterial({ map: canvasTexture4 }), -5, 0.8, 1.75);
  O.rotation.x = -0.15;
  ge.add(O);
  ge.add(mesh(box(2.08, 1.33, 0.04), MAT.dark, -5, 0.8, 1.72).rotateX(-0.15));
  label(ge, V3(-5, 1.9, 2.4), 'Control PC', 'PI · MPC · NMPC', 'daq');
  a.daq = { pos: V3(-3, 3, 8), target: V3(-5, 0.8, 2) };
  a.overview = { pos: V3(1.5, 7.5, 21), target: V3(0, 3.2, 0) };
  const color = new THREE.Color();
  const color2 = new THREE.Color();
  let he = 0.3;
  let Se = 0;
  function fn4(E) {
    let g = canvas2.getContext('2d');
    g.fillStyle = '#1d1e20';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#ff5a5f';
    g.font = 'bold 34px monospace';
    g.fillText(`${E.meas.TK.toFixed(1)}\xB0C`, 14, 50);
    g.fillStyle = '#e6e6e6';
    g.font = '20px monospace';
    g.fillText(`Q ${E.u[1].toFixed(0)} kJ/h`, 14, 92);
    canvasTexture2.needsUpdate = true;
    g = canvas3.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#c5050c';
    g.font = 'bold 30px sans-serif';
    g.fillText(`cB ${E.an.cB.toFixed(3)}`, 10, 42);
    g.fillStyle = '#646569';
    g.font = '16px sans-serif';
    g.fillText('mol/L · HPLC', 10, 74);
    canvasTexture3.needsUpdate = true;
    g = canvas4.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#c5050c';
    g.fillRect(0, 0, 256, 18);
    g.fillStyle = '#fff';
    g.font = 'bold 11px sans-serif';
    g.fillText('Van de Vusse CSTR · ' + E.mode.toUpperCase(), 6, 13);
    const hist = E.hist.slice(-300);
    if (hist.length > 2) {
      const t = hist[0].t;
      const t2 = hist.at(-1).t;
      g.strokeStyle = '#c5050c';
      g.lineWidth = 2;
      g.beginPath();
      hist.forEach((v, j) => {
        const x = 6 + ((v.t - t) / Math.max(0.000001, t2 - t)) * 244;
        const y = 150 - ((v.x[1] - 0.6) / 0.6) * 125;
        if (j) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
        }
      });
      g.stroke();
    }
    canvasTexture4.needsUpdate = true;
  }
  function fn5(p, dt, t, re) {
    mixtureColor(p.x[0], p.x[1], p.xp[0], p.xp[1], color);
    mat2.color.lerp(color, 0.2);
    mat4.color.lerp(color, 0.05);
    jacketColor(p.x[3], color2);
    mat.color.lerp(color2, 0.2);
    mat3.emissive.setRGB(0.25 + 0.5 * Math.min(1, (p.exTrue().T0 - 90) / 40), 0, 0);
    canvasTexture.rotation += dt * 4;
    group2.rotation.z -= (dt * 3 * p.u[0]) / 14.19;
    he += dt * p.u[0] * 0.004 * Math.min(4, re.speed);
    if (he > 1.25) he = 0.2;
    W.scale.y = he;
    W.position.y = 0.05 + he / 2;
    for (const f of i) {
      const oe = Math.max(0, f.fn(p));
      f.tex.offset.x -= dt * oe * 1.2;
      f.ov.visible = re.flows && oe > 0.01 && !p.tripped;
    }
    for (const a of anim) a(dt, p, t);
    if (t - Se > 0.5) {
      Se = t;
      fn4(p);
    }
  }
  return { root, pick, update: fn5, tags: r, labels, focus: a };
}

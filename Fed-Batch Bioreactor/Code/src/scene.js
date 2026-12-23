// Fed-batch penicillin digital twin · scene.js
// 3D scene of the production bay (three.js). It only displays the state of the plant.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const V3 = (n, e, t) => new THREE.Vector3(n, e, t);
const PI = Math.PI;
const MAT = {
  white: new THREE.MeshPhysicalMaterial({ color: 0xf6f5f2, roughness: 0.35, clearcoat: 0.4 }),
  ss: new THREE.MeshStandardMaterial({ color: 0xd4d8dc, roughness: 0.22, metalness: 0.85 }),
  ssDark: new THREE.MeshStandardMaterial({ color: 0x9ea4aa, roughness: 0.3, metalness: 0.8 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3d3f43, roughness: 0.55, metalness: 0.4 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc5050c, roughness: 0.42, metalness: 0.15 }),
  redDark: new THREE.MeshStandardMaterial({ color: 0x9b0000, roughness: 0.5, metalness: 0.2 }),
  grate: new THREE.MeshStandardMaterial({ color: 0x6b6e72, roughness: 0.6, metalness: 0.5 }),
  floor: new THREE.MeshStandardMaterial({ color: 0xe9e6e1, roughness: 0.95 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xcfcac2, roughness: 0.9 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.05,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  pipe: new THREE.MeshStandardMaterial({ color: 0xbfc4c9, roughness: 0.3, metalness: 0.8 }),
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
function tubePath(pts, rad = 0.5) {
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

export const FLOW_COLORS = { sugar: 0xe0a21e, paa: 0x8e5bb5, air: 0x5f8fae, offgas: 0x8e9297, cw: 0x2f7fc1, base: 0x2fa56b, harvest: 0x9b6a3c };
export function buildBay(n) {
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
  function fn2(te, re, id, unit, fn, cls = '', pri = true) {
    const div = document.createElement('div');
    div.className = 'tag ' + cls;
    div.innerHTML = `<span class="t">${id}</span><span class="v">–</span><span class="u">${unit}</span>`;
    const cSS2DObject = new CSS2DObject(div);
    cSS2DObject.position.copy(re);
    te.add(cSS2DObject);
    r.push({ el: div, v: div.querySelector('.v'), fn, o: cSS2DObject, pri });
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
  function fn3(te, re, fn, be = 0.08, color = 0xc5050c, key) {
    const W = tubePath(re.map((v) => V3(...v)));
    const length = W.getLength();
    const Q = Math.max(8, Math.round(length * 4));
    const m = mesh(new THREE.TubeGeometry(W, Q, be, 10, false), MAT.pipe);
    if (key) m.userData.pick = key;
    te.add(m);
    if (fn) {
      const ne = arrowTexture.clone();
      ne.needsUpdate = true;
      ne.repeat.set(Math.max(1, Math.round(length / 1.2)), 1);
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(W, Q, be * 1.25, 10, false),
        new THREE.MeshBasicMaterial({ color, alphaMap: ne, transparent: true, depthWrite: false }),
      );
      mesh.renderOrder = 3;
      te.add(mesh);
      i.push({ tex: ne, fn, ov: mesh });
    }
    return W;
  }
  const ground = mesh(new THREE.PlaneGeometry(160, 120), MAT.floor, 0, 0, 0);
  ground.rotation.x = -PI / 2;
  ground.castShadow = false;
  root.add(ground);
  const gridHelper = new THREE.GridHelper(160, 80, 0xd6d1cb, 0xe2ded9);
  gridHelper.position.y = 0.01;
  root.add(gridHelper);
  root.add(mesh(box(30, 0.3, 18), MAT.concrete, 0, 0.15, 0));
  const full = fn('vessel', 'F-101 · 100 m³ fed-batch fermenter');
  let y = 2.1;
  let g = 8.5;
  let b = 2.4;
  const _ = PI * y * y;
  for (let i = 0; i < 4; i++) {
    const re = (i * PI) / 2 + PI / 4;
    full.add(mesh(box(0.35, b, 0.35), MAT.ssDark, 1.9 * Math.cos(re), b / 2, 1.9 * Math.sin(re)));
    full.add(mesh(box(0.5, 0.25, 0.5), MAT.red, 1.9 * Math.cos(re), 0.5, 1.9 * Math.sin(re)));
  }
  const T = mesh(new THREE.CylinderGeometry(y, y, g, 48, 1, true, PI * 0.15, PI * 1.2), MAT.ss, 0, b + g / 2, 0);
  T.rotation.y = PI / 2;
  full.add(T);
  full.add(mesh(new THREE.CylinderGeometry(y, y, g, 48, 1, true), MAT.glass, 0, b + g / 2, 0));
  for (let i = 0; i < 9; i++) {
    const re = mesh(new THREE.TorusGeometry(y + 0.06, 0.07, 6, 48, PI * 1.2), MAT.ssDark, 0, b + 0.6 + i * 0.95, 0);
    re.rotation.set(PI / 2, 0, PI * 0.65);
    full.add(re);
  }
  const w = mesh(new THREE.SphereGeometry(y, 40, 12, 0, 2 * PI, PI / 2, PI / 2), MAT.ss, 0, b, 0);
  w.scale.y = 0.35;
  full.add(w);
  const H = mesh(new THREE.SphereGeometry(y, 40, 12, 0, 2 * PI, 0, PI / 2), MAT.ss, 0, b + g, 0);
  H.scale.y = 0.35;
  full.add(H);
  const mat = new THREE.MeshLambertMaterial({ color: 0xd9c49a, transparent: true, opacity: 0.88 });
  const p = mesh(cylinder(y - 0.05, 1, 48), mat, 0, b + 3, 0);
  p.castShadow = false;
  full.add(p);
  const O = mesh(
    new THREE.CylinderGeometry(y - 0.05, y - 0.05, 0.25, 48),
    new THREE.MeshLambertMaterial({ color: 0xf6f0e2, transparent: true, opacity: 0.85 }),
    0,
    b + 6,
    0,
  );
  full.add(O);
  full.add(mesh(box(1.2, 0.8, 1.2), MAT.ssDark, 0, b + g + 1, 0));
  full.add(mesh(cylinder(0.55, 1.4, 24), MAT.red, 0, b + g + 2.1, 0));
  full.add(mesh(cylinder(0.35, 0.4, 24), MAT.dark, 0, b + g + 3, 0));
  const group = new THREE.Group();
  full.add(group);
  group.add(mesh(cylinder(0.08, g + 0.6, 10), MAT.ss, 0, b + g / 2 + 0.2, 0));
  for (const te of [b + 0.9, b + 3.6, b + 6.3]) {
    group.add(mesh(cylinder(0.45, 0.05, 24), MAT.ss, 0, te, 0));
    for (let i = 0; i < 6; i++) {
      const Me = mesh(box(0.35, 0.3, 0.04), MAT.ss);
      Me.position.set(0.6 * Math.cos((i * PI) / 3), te, 0.6 * Math.sin((i * PI) / 3));
      Me.rotation.y = (-i * PI) / 3;
      group.add(Me);
    }
  }
  for (let i = 0; i < 4; i++) {
    const re = (i * PI) / 2;
    const Me = mesh(box(0.06, g - 0.6, 0.3), MAT.ssDark, (y - 0.2) * Math.cos(re), b + g / 2, (y - 0.2) * Math.sin(re));
    Me.rotation.y = -re;
    full.add(Me);
  }
  const ring = mesh(new THREE.TorusGeometry(0.8, 0.06, 8, 32), MAT.ss, 0, b + 0.4, 0);
  ring.rotation.x = PI / 2;
  full.add(ring);
  let U = 260;
  const instancedMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }),
    U,
  );
  instancedMesh.frustumCulled = false;
  full.add(instancedMesh);
  const J = Array.from({ length: U }, () => ({
      a: Math.random() * 2 * PI,
      r: 0.3 + Math.random() * (y - 0.5),
      y: Math.random(),
      s: 0.6 + Math.random() * 0.8,
    })),
    object3D = new THREE.Object3D();
  for (const [te, re] of [
    [b + 1.5, MAT.red],
    [b + 2.2, MAT.dark],
    [b + 2.9, MAT.redDark],
  ]) {
    const Me = mesh(cylinder(0.05, 0.7, 10), MAT.ss, y + 0.25, te, 0.6);
    Me.rotation.z = PI / 2.4;
    full.add(Me);
    full.add(mesh(cylinder(0.1, 0.25, 12), re, y + 0.55, te + 0.12, 0.6));
  }
  full.add(mesh(box(7, 0.08, 7), MAT.grate, 0, b + g + 0.5, 0));
  for (const [te, re] of [
    [-3.4, -3.4],
    [3.4, -3.4],
    [-3.4, 3.4],
    [3.4, 3.4],
  ])
    full.add(mesh(box(0.15, b + g + 0.5, 0.15), MAT.grate, te, (b + g + 0.5) / 2, re));
  full.add(mesh(box(7, 0.05, 0.05), MAT.red, 0, b + g + 1.5, 3.5));
  full.add(mesh(box(7, 0.05, 0.05), MAT.red, 0, b + g + 1.5, -3.5));
  label(full, V3(0, b + g + 4, 0), 'F-101 Fermenter', 'Penicillium chrysogenum · 100 m³', 'vessel');
  fn2(full, V3(-y - 1.5, b + 6.4, 1.6), 'TIC', '°C', (te) => te.meas.T);
  fn2(full, V3(-y - 1.5, b + 5.6, 1.6), 'pHIC', '', (te) => te.meas.pH);
  fn2(full, V3(-y - 1.5, b + 4.8, 1.6), 'DO', '%', (te) => te.meas.DO);
  fn2(full, V3(-y - 1.5, b + 4, 1.6), 'WT vol', 'm³', (te) => te.meas.V);
  fn2(full, V3(y + 1.4, b + 7, 1.2), 'P̂ titer', 'g/L', (te) => te.ekf.x[2], 'an');
  fn2(full, V3(y + 1.4, b + 6.2, 1.2), 'X̂ biomass', 'g/L', (te) => te.ekf.x[0], 'an');
  fn2(full, V3(1.4, b + g + 3, 0.8), 'SIC agit.', 'rpm', (te) => te.actual().N, 'valve');
  a.vessel = { pos: V3(10, 9, 18), target: V3(0, 6, 0) };
  const de = fn('sugar', 'Sugar feed (glucose 600 g/L)');
  de.add(mesh(cylinder(1.6, 5, 32), MAT.white, -9, 2.8, -3.5));
  de.add(mesh(cylinder(1.62, 0.3, 32), new THREE.MeshStandardMaterial({ color: FLOW_COLORS.sugar }), -9, 4.6, -3.5));
  de.add(mesh(new THREE.SphereGeometry(1.6, 24, 8, 0, 2 * PI, 0, PI / 2).scale(1, 0.3, 1), MAT.white, -9, 5.3, -3.5));
  de.add(mesh(box(0.8, 0.7, 0.7), MAT.red, -6.6, 0.65, -1.6));
  fn3(
    de,
    [
      [-9, 0.6, -2],
      [-9, 0.6, -1.6],
      [-7, 0.6, -1.6],
    ],
    null,
    0.07,
    0,
    'sugar',
  );
  fn3(
    de,
    [
      [-6.2, 0.65, -1.6],
      [-5.2, 0.65, -1.6],
      [-5.2, b + g + 0.9, -1.6],
      [-0.9, b + g + 0.9, -0.9],
      [-0.9, b + g + 0.2, -0.9],
    ],
    (te) => te.actual().Fs / 100,
    0.08,
    FLOW_COLORS.sugar,
    'sugar',
  );
  label(de, V3(-9, 6.6, -3.5), 'Sugar', '600 g/L glucose', 'sugar');
  fn2(de, V3(-6.6, 1.8, -0.8), 'FIC sugar', 'L/h', (te) => te.u.Fs, 'valve');
  a.sugar = { pos: V3(-3, 7, 9), target: V3(-7, 3, -2.5) };
  const oe = fn('paa', 'Phenylacetic acid precursor feed');
  oe.add(mesh(cylinder(0.9, 2.6, 24), MAT.white, -9.5, 1.6, 3));
  oe.add(mesh(cylinder(0.92, 0.2, 24), new THREE.MeshStandardMaterial({ color: FLOW_COLORS.paa }), -9.5, 2.5, 3));
  oe.add(mesh(box(0.6, 0.5, 0.5), MAT.redDark, -7.6, 0.55, 2.2));
  fn3(
    oe,
    [
      [-7.3, 0.55, 2.2],
      [-4.8, 0.55, 2.2],
      [-4.8, b + g + 1.1, 1.6],
      [-0.9, b + g + 1.1, 0.9],
      [-0.9, b + g + 0.2, 0.9],
    ],
    (te) => te.actual().Fpaa / 8,
    0.06,
    FLOW_COLORS.paa,
    'paa',
  );
  label(oe, V3(-9.5, 3.6, 3), 'PAA', 'precursor', 'paa');
  fn2(oe, V3(-7.6, 1.5, 2.9), 'FIC PAA', 'L/h', (te) => te.u.Fpaa, 'valve');
  a.paa = { pos: V3(-3, 5, 10), target: V3(-8, 2, 2.5) };
  const fe = fn('ph', 'pH control: acid and base dosing');
  fe.add(mesh(cylinder(0.6, 2, 20), MAT.white, 7.5, 1.3, 4.2));
  fe.add(mesh(cylinder(0.62, 0.15, 20), new THREE.MeshStandardMaterial({ color: FLOW_COLORS.base }), 7.5, 2, 4.2));
  fe.add(mesh(cylinder(0.5, 1.6, 20), MAT.white, 9, 1.1, 4.2));
  fe.add(mesh(cylinder(0.52, 0.15, 20), MAT.red, 9, 1.7, 4.2));
  fn3(
    fe,
    [
      [7.5, 2.4, 4.2],
      [7.5, b + g + 0.8, 2.5],
      [0.9, b + g + 0.8, 0.9],
      [0.9, b + g + 0.2, 0.9],
    ],
    (te) => te.u.Fb / 10,
    0.05,
    FLOW_COLORS.base,
    'ph',
  );
  label(fe, V3(8.2, 3.2, 4.2), 'Base / acid', 'pH 6.5 control', 'ph');
  fn2(fe, V3(8.2, 4.2, 5.2), 'base', 'L/h', (te) => te.u.Fb, 'valve');
  a.ph = { pos: V3(13, 6, 12), target: V3(7.5, 2, 3.5) };
  const ie = fn('air', 'Air compressor, filter and sparger');
  ie.add(mesh(box(2.4, 1.6, 1.6), MAT.white, -8.5, 0.95, 7.2));
  ie.add(mesh(box(2.42, 0.25, 1.62), MAT.red, -8.5, 1.85, 7.2));
  ie.add(mesh(cylinder(0.35, 1.2, 16), MAT.ssDark, -6.2, 1.2, 7.2));
  const Ie = mesh(cylinder(0.45, 0.1, 16).rotateX(PI / 2), MAT.dark, -8.5, 1, 8.05);
  ie.add(Ie);
  anim.push((te, re) => (Ie.rotation.z += te * 0.3 * re.actual().Fg));
  fn3(
    ie,
    [
      [-5.9, 1.2, 7.2],
      [-3.2, 1.2, 7.2],
      [-3.2, 1.2, 0],
      [-1, 1.2, 0],
      [-1, b + 0.4, 0],
      [-0.8, b + 0.4, 0],
    ],
    (te) => te.actual().Fg / 60,
    0.14,
    FLOW_COLORS.air,
    'air',
  );
  label(ie, V3(-8.5, 3, 7.2), 'Air', 'compressor · filter', 'air');
  fn2(ie, V3(-6.2, 2.5, 8.2), 'FIC air', 'm³/min', (te) => te.u.Fg, 'valve');
  a.air = { pos: V3(-2, 6, 16), target: V3(-6, 1.5, 6) };
  const Re = fn('offgas', 'Off-gas line, pressure control and mass spectrometer');
  fn3(
    Re,
    [
      [0.9, b + g + 0.4, -0.9],
      [0.9, b + g + 2.2, -0.9],
      [5.5, b + g + 2.2, -3.5],
      [5.5, 4.2, -3.5],
    ],
    (te) => te.actual().Fg / 60,
    0.14,
    FLOW_COLORS.offgas,
    'offgas',
  );
  Re.add(mesh(box(0.5, 0.5, 0.5), MAT.red, 3.2, b + g + 2.2, -2.2));
  Re.add(mesh(box(1.8, 2.4, 1.2), MAT.white, 5.5, 2.4, -5));
  Re.add(mesh(box(1.82, 0.4, 1.22), MAT.red, 5.5, 3.8, -5));
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const canvasTexture = new THREE.CanvasTexture(canvas);
  Re.add(mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshBasicMaterial({ map: canvasTexture }), 5.5, 2.7, -4.39));
  label(Re, V3(5.5, 5, -5), 'Off-gas MS', 'O₂, CO₂ → OUR, CER', 'offgas');
  fn2(Re, V3(3.2, b + g + 3, -2.2), 'PIC', 'bar g', (te) => te.actual().Pg, 'valve');
  fn2(Re, V3(7.2, 3.6, -4.2), 'OUR', 'mmol/L/h', (te) => te.meas.OUR);
  fn2(Re, V3(7.2, 2.8, -4.2), 'CER', 'mmol/L/h', (te) => te.meas.CER);
  a.offgas = { pos: V3(12, 9, 6), target: V3(5, 4, -4) };
  const ee = fn('cooling', 'Cooling water to jacket and coils');
  ee.add(mesh(box(2.6, 2.2, 2), MAT.white, 9.5, 1.25, -1));
  ee.add(mesh(box(2.62, 0.3, 2.02), new THREE.MeshStandardMaterial({ color: FLOW_COLORS.cw }), 9.5, 2.4, -1));
  fn3(
    ee,
    [
      [8.2, 0.7, -1],
      [3, 0.7, -1],
      [3, b + 0.6, -1],
      [y + 0.1, b + 0.6, -1],
    ],
    (te) => te.u.Fc / 20000,
    0.12,
    FLOW_COLORS.cw,
    'cooling',
  );
  fn3(
    ee,
    [
      [y + 0.1, b + g - 0.4, -1.2],
      [3.6, b + g - 0.4, -1.2],
      [3.6, 1.8, -1.2],
      [8.2, 1.8, -1.2],
    ],
    (te) => te.u.Fc / 20000,
    0.12,
    0x9b0000,
    'cooling',
  );
  ee.add(mesh(box(0.4, 0.4, 0.4), MAT.red, 5, 0.7, -1));
  label(ee, V3(9.5, 3.4, -1), 'Cooling water', 'jacket + coils', 'cooling');
  fn2(ee, V3(5, 1.6, 0.2), 'TIC → CW', 'L/h', (te) => te.u.Fc, 'valve');
  a.cooling = { pos: V3(15, 6, 8), target: V3(7, 2, -1) };
  const F = fn('harvest', 'Harvest / broth discharge tank');
  fn3(
    F,
    [
      [0, b - 0.7, 0],
      [0, 0.6, 0],
      [4, 0.6, 3.5],
      [8, 0.6, 7.5],
    ],
    (te) => (te.dis.on ? 1 : 0),
    0.12,
    FLOW_COLORS.harvest,
    'harvest',
  );
  F.add(mesh(cylinder(1.4, 3, 32), MAT.ss, 9.5, 1.8, 8.5));
  const N = mesh(cylinder(1.35, 1, 32), new THREE.MeshLambertMaterial({ color: 0xb89a6a }), 9.5, 0.5, 8.5);
  F.add(N);
  label(F, V3(9.5, 4, 8.5), 'Harvest tank', 'discharged broth', 'harvest');
  a.harvest = { pos: V3(15, 6, 16), target: V3(8, 1.5, 7) };
  const Y = fn('daq', 'Control room (DCS)');
  Y.add(mesh(box(4, 3, 3), MAT.white, 12, 1.65, -8));
  Y.add(mesh(box(4.02, 0.3, 3.02), MAT.red, 12, 3.3, -8));
  const canvas2 = document.createElement('canvas');
  canvas2.width = 256;
  canvas2.height = 160;
  const canvasTexture2 = new THREE.CanvasTexture(canvas2);
  Y.add(mesh(new THREE.PlaneGeometry(3, 1.9), new THREE.MeshBasicMaterial({ map: canvasTexture2 }), 12, 1.9, -6.48));
  label(Y, V3(12, 4.2, -8), 'DCS', 'recipe · feeding · soft sensors', 'daq');
  a.daq = { pos: V3(15, 4, 2), target: V3(12, 2, -7) };
  a.overview = { pos: V3(12, 16, 30), target: V3(0, 5, 0) };
  const color = new THREE.Color();
  let color2 = new THREE.Color(0xe6d6ae),
    color3 = new THREE.Color(0x8a5a2b),
    De = 0;
  let Ue = 0;
  let B = 0.05;
  function fn4(te) {
    let g = canvas2.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#c5050c';
    g.fillRect(0, 0, 256, 18);
    g.fillStyle = '#fff';
    g.font = 'bold 11px sans-serif';
    g.fillText(`Batch ${te.seed} \xB7 ${te.t.toFixed(0)} h \xB7 ${te.mode.toUpperCase()}`, 6, 13);
    const hist = te.hist;
    if (hist.length > 2) {
      g.strokeStyle = '#c5050c';
      g.lineWidth = 2;
      g.beginPath();
      hist.forEach((v, j) => {
        const x = 6 + (v.t / te.tEnd) * 244;
        const y = 150 - (v.ekf[2] / 35) * 125;
        if (j) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
        }
      });
      g.stroke();
      g.strokeStyle = '#282728';
      g.lineWidth = 1.2;
      g.beginPath();
      hist.forEach((v, j) => {
        const x = 6 + (v.t / te.tEnd) * 244;
        const y = 150 - (v.m.DO / 200) * 125;
        if (j) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
        }
      });
      g.stroke();
    }
    canvasTexture2.needsUpdate = true;
    g = canvas.getContext('2d');
    g.fillStyle = '#1d1e20';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#ff5a5f';
    g.font = 'bold 26px monospace';
    g.fillText(`O₂ ${te.meas.O2.toFixed(2)}%`, 12, 50);
    g.fillStyle = '#e6e6e6';
    g.fillText(`CO₂ ${te.meas.CO2.toFixed(2)}%`, 12, 98);
    canvasTexture.needsUpdate = true;
  }
  function fn5(p2, dt, t, be) {
    const R = Math.min(g - 0.3, p2.x[4] / _);
    const M = p2.actual();
    p.scale.y = R;
    p.position.y = b + R / 2;
    O.position.y = b + R + 0.12;
    color.copy(color2).lerp(color3, Math.min(1, p2.x[0] / 40));
    mat.color.lerp(color, 0.1);
    group.rotation.y += ((dt * M.N) / 60) * 2 * PI * 0.25;
    Ue += dt * (0.3 + M.Fg / 60);
    const W = Math.round(U * Math.min(1, M.Fg / 75));
    for (let i = 0; i < U; i++) {
      const Q = J[i];
      const j = ((Q.y + Ue * 0.15 * Q.s) % 1) * R;
      object3D.position.set(Q.r * Math.cos(Q.a + j * 0.6), b + 0.4 + j, Q.r * Math.sin(Q.a + j * 0.6));
      object3D.scale.setScalar(i < W ? 1 + j / R : 0.0001);
      object3D.updateMatrix();
      instancedMesh.setMatrixAt(i, object3D.matrix);
    }
    instancedMesh.instanceMatrix.needsUpdate = true;
    B = Math.min(2.8, 0.05 + (p2.acc.Vdis / 20) * 2.8);
    N.scale.y = B;
    N.position.y = 0.3 + B / 2;
    for (const f of i) {
      const Q = Math.max(0, f.fn(p2));
      f.tex.offset.x -= dt * Q * 1.5;
      f.ov.visible = be.flows && Q > 0.01 && !p2.done;
    }
    for (const a of anim) a(dt, p2, t);
    if (t - De > 0.5) {
      De = t;
      fn4(p2);
    }
  }
  return { root, pick, update: fn5, tags: r, labels, focus: a };
}

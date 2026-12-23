// pH neutralization digital twin · scene.js
// 3D scene of the bench rig (three.js). It only displays the state of the plant.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PAR } from './model.js';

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
  hdpe: new THREE.MeshPhysicalMaterial({
    color: 0xf3f1ea,
    roughness: 0.5,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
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
function tubePath(pts, rad = 0.2) {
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

const INDICATOR = [
  [1, 0xc4122f],
  [3, 0xe8452c],
  [4.5, 0xf28c28],
  [6, 0xf2d33a],
  [7, 0x8cc63f],
  [8, 0x2fa56b],
  [9, 0x2f7fc1],
  [10.5, 0x3b4fa8],
  [12, 0x5b2b8c],
].map(([n, e]) => [n, new THREE.Color(e)]);
function indicatorColor(n, e) {
  if (n <= INDICATOR[0][0]) return e.copy(INDICATOR[0][1]);
  for (let i = 1; i < INDICATOR.length; i++) {
    if (n <= INDICATOR[i][0])
      return e.copy(INDICATOR[i - 1][1]).lerp(INDICATOR[i][1], (n - INDICATOR[i - 1][0]) / (INDICATOR[i][0] - INDICATOR[i - 1][0]));
  }
  return e.copy(INDICATOR.at(-1)[1]);
}

export const INDICATOR_CSS = INDICATOR.map(([n, e]) => [n, '#' + e.getHexString()]);
export function buildRig(n) {
  const root = new THREE.Group();
  n.add(root);
  const pick = {};
  const i = [];
  const r = [];
  const labels = [];
  const a = {};
  const anim = [];
  const group = (key, name) => {
    const g = new THREE.Group();
    g.userData.pick = key;
    g.userData.name = name;
    root.add(g);
    pick[key] = g;
    return g;
  };
  function fn(Y, ae, id, unit, fn, cls = '', pri = true) {
    const div = document.createElement('div');
    div.className = 'tag ' + cls;
    div.innerHTML = `<span class="t">${id}</span><span class="v">–</span><span class="u">${unit}</span>`;
    const cSS2DObject = new CSS2DObject(div);
    cSS2DObject.position.copy(ae);
    Y.add(cSS2DObject);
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
  function fn2(Y, ae, fn, We = 0.06, color = 0xc5050c, key, L = MAT.tube) {
    const Be = tubePath(ae.map((v) => V3(...v)));
    const length = Be.getLength();
    const Qe = Math.max(8, Math.round(length * 12));
    const m = mesh(new THREE.TubeGeometry(Be, Qe, We, 10, false), L);
    if (key) m.userData.pick = key;
    Y.add(m);
    if (fn) {
      const pt = arrowTexture.clone();
      pt.needsUpdate = true;
      pt.repeat.set(Math.max(1, Math.round(length / 0.4)), 1);
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(Be, Qe, We * 1.2, 10, false),
        new THREE.MeshBasicMaterial({ color, alphaMap: pt, transparent: true, depthWrite: false }),
      );
      mesh.renderOrder = 3;
      Y.add(mesh);
      i.push({ tex: pt, fn, ov: mesh });
    }
    return Be;
  }
  const ground = mesh(new THREE.PlaneGeometry(80, 60), MAT.floor, 0, -9, 0);
  ground.rotation.x = -PI / 2;
  ground.castShadow = false;
  root.add(ground);
  const gridHelper = new THREE.GridHelper(80, 80, 0xd6d1cb, 0xe2ded9);
  gridHelper.position.y = -8.99;
  root.add(gridHelper);
  const v = group('bench', 'Laboratory bench');
  v.add(mesh(box(16, 0.4, 6.5), MAT.bench, 0, -0.2, 0));
  v.add(mesh(box(16, 8.6, 6.2), MAT.white, 0, -4.7, 0.1));
  v.add(mesh(box(16, 9, 0.15), MAT.board, 0, 4.5, -3.2));
  v.add(mesh(box(16, 0.3, 0.2), MAT.red, 0, 9, -3.15));
  for (const Y of [-5, 0, 5]) v.add(mesh(cylinder(0.05, 8.5, 10), MAT.alu, Y, 4.3, -2.6));
  for (const Y of [3, 6.4]) v.add(mesh(cylinder(0.05, 15, 10).rotateZ(PI / 2), MAT.alu, 0, Y, -2.6));
  const root2 = group('tank', 'Neutralization tank (A = 207 cm²)');
  const g = Math.sqrt(PAR.A / 100 / PI);
  let b = 2;
  let b2 = 3;
  let p = 0.6;
  root2.add(mesh(cylinder(g + 0.35, 0.12, 40), MAT.dark, p, b - 0.06, 0));
  for (const Y of [0, (2 * PI) / 3, (4 * PI) / 3])
    root2.add(mesh(cylinder(0.06, b, 10), MAT.alu, p + (g + 0.25) * Math.cos(Y), b / 2, (g + 0.25) * Math.sin(Y)));
  root2.add(mesh(new THREE.CylinderGeometry(g, g, b2, 48, 1, true), MAT.glass, p, b + b2 / 2, 0));
  root2.add(mesh(new THREE.CircleGeometry(g, 40).rotateX(-PI / 2), MAT.glass, p, b + 0.01, 0));
  for (let i = 1; i <= 5; i++)
    root2.add(mesh(box(0.12, 0.012, 0.01), MAT.dark, p + g * Math.cos(-PI / 4) + 0.02, b + i * 0.5, g * Math.sin(-PI / 4) + 0.04).rotateY(PI / 4));
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x8cc63f, roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.82 });
  const p2 = mesh(cylinder(g - 0.02, 1, 48), mat, p, b + 0.7, 0);
  p2.castShadow = false;
  root2.add(p2);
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
        const We = 6 + j * 9;
        ctx.lineTo(64 + We * Math.cos(j + (i * PI) / 2), 64 + We * Math.sin(j + (i * PI) / 2));
      }
      ctx.stroke();
    }
  }
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.center.set(0.5, 0.5);
  const ring = mesh(
    new THREE.CircleGeometry(g - 0.03, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: canvasTexture, transparent: true, opacity: 0.35, depthWrite: false }),
    p,
    b + 1.4,
    0,
  );
  ring.rotation.x = -PI / 2;
  root2.add(ring);
  root2.add(mesh(cylinder(g + 0.08, 0.1, 40), MAT.white, p, b + b2 + 0.05, 0));
  root2.add(mesh(new THREE.TorusGeometry(g + 0.08, 0.03, 8, 40), MAT.red, p, b + b2 + 0.1, 0).rotateX(PI / 2));
  root2.add(mesh(box(0.55, 0.5, 0.55), MAT.red, p, b + b2 + 0.4, 0));
  root2.add(mesh(cylinder(0.22, 0.5, 20), MAT.white, p, b + b2 + 0.9, 0));
  const group2 = new THREE.Group();
  group2.position.set(p, 0, 0);
  root2.add(group2);
  group2.add(mesh(cylinder(0.03, b2 - 0.2, 8), MAT.steel, 0, b + b2 / 2 + 0.15, 0));
  for (let i = 0; i < 4; i++) {
    const ae = mesh(box(0.4, 0.04, 0.12), MAT.steel);
    ae.position.set(0.2 * Math.cos((i * PI) / 2), b + 0.35, 0.2 * Math.sin((i * PI) / 2));
    ae.rotation.set(0.6, (-i * PI) / 2, 0);
    group2.add(ae);
  }
  anim.push((Y) => (group2.rotation.y += Y * 10));
  root2.add(mesh(cylinder(0.16, 0.3, 16), MAT.dark, p - 0.45, b + b2 + 0.25, 0.35));
  root2.add(mesh(cylinder(0.1, 0.06, 16), MAT.redDark, p - 0.45, b + b2 + 0.08, 0.35));
  label(root2, V3(p, b + b2 + 1.8, 0), 'Neutralization tank', 'HNO₃ + NaOH, NaHCO₃ buffer', 'tank');
  fn(root2, V3(p - 2, b + b2 + 0.3, 0.6), 'LT-1', 'cm', (Y) => Y.meas.h);
  fn(root2, V3(p - 2, b + 1.3, 0.8), 'Ŵ_a EKF', 'mM', (Y) => Y.ekf.x[1], 'an', false);
  fn(root2, V3(p - 2, b + 0.7, 0.8), 'Ŵ_b EKF', 'mM', (Y) => Y.ekf.x[2], 'an', false);
  a.tank = { pos: V3(p + 2.5, b + 3.5, 6.5), target: V3(p, b + 1.4, 0) };
  const T = [
      {
        key: 'acid',
        name: 'Acid wastewater (HNO₃ 3 mM)',
        x: -5.6,
        col: 0xe8452c,
        lab: 'Acid',
        sub: 'q₁ · wastewater',
        fn: (Y) => Y.exTrue().q1 / 16.6,
        tagF: (Y) => Y.meas.q1,
        tagN: 'FT-1',
      },
      {
        key: 'buffer',
        name: 'Buffer (NaHCO₃ 30 mM)',
        x: -3.7,
        col: 0xf2d33a,
        lab: 'Buffer',
        sub: 'q₂ · bicarbonate',
        fn: (Y) => Y.exTrue().q2 / 0.55,
        tagF: (Y) => Y.exTrue().q2,
        tagN: 'q₂',
      },
      {
        key: 'base',
        name: 'Base titrant (NaOH 3 mM)',
        x: -1.8,
        col: 0x2f7fc1,
        lab: 'Base',
        sub: 'q₃ · manipulated',
        fn: (Y) => Y.actual()[0] / 15.6,
        tagF: (Y) => Y.meas.q3,
        tagN: 'FT-3',
      },
    ],
    w = [];
  for (const f of T) {
    const g = group(f.key, f.name);
    const ue = f.key === 'buffer' ? 0.9 : 1.4;
    const We = f.key === 'buffer' ? 0.45 : 0.75;
    g.add(mesh(box(We * 2 + 0.3, 0.12, We * 2 + 0.3), MAT.dark, f.x, 0.06, -1.6));
    g.add(mesh(new THREE.CylinderGeometry(We, We, ue * 2, 32, 1, true), MAT.hdpe, f.x, ue + 0.12, -1.6));
    const qe = mesh(
      cylinder(We - 0.03, ue * 1.6, 32),
      new THREE.MeshLambertMaterial({ color: f.col, transparent: true, opacity: 0.6 }),
      f.x,
      ue * 0.8 + 0.12,
      -1.6,
    );
    g.add(qe);
    g.add(mesh(cylinder(0.2, 0.25, 16), MAT.dark, f.x, ue * 2 + 0.25, -1.6));
    g.add(mesh(box(We * 1.2, 0.5, 0.02), new THREE.MeshBasicMaterial({ color: f.col }), f.x, ue + 0.2, -1.6 + We + 0.01));
    const Fe = f.x + 0.2;
    let L = 0.9;
    g.add(mesh(box(0.9, 0.7, 0.8), f.key === 'base' ? MAT.red : MAT.white, Fe, 0.35, L));
    const group2 = new THREE.Group();
    group2.position.set(Fe, 0.4, L + 0.42);
    g.add(group2);
    group2.add(mesh(cylinder(0.24, 0.06, 20).rotateX(PI / 2), f.key === 'base' ? MAT.white : MAT.red));
    for (let i = 0; i < 3; i++) {
      const pt = mesh(cylinder(0.05, 0.08, 10).rotateX(PI / 2), MAT.steel);
      pt.position.set(0.15 * Math.cos((i * 2 * PI) / 3), 0.15 * Math.sin((i * 2 * PI) / 3), 0.04);
      group2.add(pt);
    }
    w.push({ rot: group2, fn: f.fn });
    fn2(
      g,
      [
        [f.x, ue * 2 + 0.3, -1.6],
        [f.x, ue * 2 + 0.6, -1.6],
        [Fe - 0.6, ue * 2 + 0.6, -0.2],
        [Fe - 0.6, 0.4, L],
        [Fe - 0.3, 0.4, L],
      ],
      f.fn,
      0.045,
      f.col,
      f.key,
    );
    const ze = b + b2 + 0.25;
    const Qe = f.key === 'acid' ? -0.35 : f.key === 'buffer' ? 0 : 0.35;
    fn2(
      g,
      [
        [Fe + 0.3, 0.4, L],
        [Fe + 0.55, 0.4, L],
        [Fe + 0.55, ze + 0.6 + (f.key === 'buffer' ? 0.2 : f.key === 'base' ? 0.4 : 0), L],
        [p - 0.3, ze + 0.6 + (f.key === 'buffer' ? 0.2 : f.key === 'base' ? 0.4 : 0), Qe],
        [p - 0.3, b + b2 - 0.2, Qe],
      ],
      f.fn,
      0.045,
      f.col,
      f.key,
    );
    label(g, V3(f.x, ue * 2 + 1.2, -1.6), f.lab, f.sub, f.key);
    fn(g, V3(Fe, 1.3, L + 0.6), f.tagN, 'mL/s', f.tagF, f.key === 'base' ? 'valve' : '');
    a[f.key] = { pos: V3(f.x + 1.5, 3.5, 5.5), target: V3(f.x, 1, -0.4) };
  }
  const N = group('outlet', 'Outlet: control valve, pH flow cell, effluent');
  const I = b + 0.1;
  fn2(
    N,
    [
      [p + g, I, 0],
      [p + 1.6, I, 0],
      [p + 1.6, I, 0.6],
    ],
    (Y) => Y.actual()[1] / 0.62,
    0.07,
    0x282728,
    'outlet',
    MAT.steel,
  );
  N.add(mesh(box(0.35, 0.35, 0.35), MAT.steel, p + 1.6, I, 0.85));
  N.add(mesh(cylinder(0.04, 0.5, 8), MAT.steel, p + 1.6, I + 0.42, 0.85));
  N.add(mesh(cylinder(0.3, 0.2, 24), MAT.red, p + 1.6, I + 0.75, 0.85));
  const q = mesh(box(0.1, 0.04, 0.04), MAT.dark, p + 1.6, I + 0.55, 0.85);
  N.add(q);
  fn2(
    N,
    [
      [p + 1.6, I, 1.05],
      [p + 1.6, I, 1.4],
      [p + 2.8, I, 1.4],
      [p + 2.8, I, 0.4],
    ],
    (Y) => Y.actual()[1] / 0.62,
    0.07,
    0x282728,
    'outlet',
    MAT.steel,
  );
  const z = group('probe', 'pH flow cell and electrode');
  z.add(mesh(cylinder(0.22, 0.6, 24), MAT.glass, p + 2.8, I + 0.1, 0.4));
  z.add(mesh(cylinder(0.05, 1, 10), MAT.dark, p + 2.8, I + 0.7, 0.4));
  z.add(mesh(cylinder(0.09, 0.2, 12), MAT.red, p + 2.8, I + 1.25, 0.4));
  const F = mesh(
    cylinder(0.19, 0.5, 20),
    new THREE.MeshLambertMaterial({ color: 0x8cc63f, transparent: true, opacity: 0.7 }),
    p + 2.8,
    I + 0.08,
    0.4,
  );
  z.add(F);
  fn2(
    z,
    [
      [p + 3.05, I + 1.25, 0.4],
      [p + 3.6, I + 2.4, -0.4],
      [p + 4.4, 3.2, -1.2],
    ],
    null,
    0.02,
    0,
    'probe',
    new THREE.MeshStandardMaterial({ color: 0x282728 }),
  );
  label(z, V3(p + 2.8, I + 2, 0.6), 'pH cell', '6 s transport delay · 10 s electrode', 'probe');
  fn(z, V3(p + 3.6, I + 1.6, 1), 'AIC-1 pH', '', (Y) => Y.meas.pH, 'an');
  a.probe = { pos: V3(p + 5.5, 4.4, 6.5), target: V3(p + 2.4, I + 0.4, 0.6) };
  fn2(
    N,
    [
      [p + 2.8, I - 0.25, 0.4],
      [p + 2.8, I - 0.6, 0.4],
      [p + 4.6, I - 0.6, 0.4],
      [p + 4.6, 1.3, 0.4],
    ],
    (Y) => Y.actual()[1] / 0.62,
    0.07,
    0x282728,
    'outlet',
    MAT.steel,
  );
  N.add(mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.3, 32, 1, true), MAT.hdpe, p + 4.6, 0.65, 0.4));
  const mat2 = new THREE.MeshLambertMaterial({ color: 0x8cc63f, transparent: true, opacity: 0.7 });
  const V = mesh(cylinder(0.77, 1, 32), mat2, p + 4.6, 0.3, 0.4);
  N.add(V);
  label(N, V3(p + 4.6, 1.9, 0.6), 'Effluent', 'discharge spec pH 6–9', 'outlet');
  fn(N, V3(p + 1.6, I + 1.3, 1.4), 'FV-4', '%', (Y) => Y.actual()[1] * 100, 'valve');
  fn(N, V3(p + 4.6, 2.5, 1), 'FT-4', 'mL/s', (Y) => Y.meas.q4);
  a.outlet = { pos: V3(p + 5, 3.2, 5.5), target: V3(p + 2.8, 0.8, 0.6) };
  const ne = group('daq', 'Control PC');
  ne.add(mesh(box(2, 0.06, 1.4), MAT.dark, 5.9, 0.04, 1.9));
  const canvas2 = document.createElement('canvas');
  canvas2.width = 256;
  canvas2.height = 160;
  const canvasTexture2 = new THREE.CanvasTexture(canvas2);
  const ge = mesh(new THREE.PlaneGeometry(1.9, 1.2), new THREE.MeshBasicMaterial({ map: canvasTexture2 }), 5.9, 0.75, 1.25);
  ge.rotation.x = -0.15;
  ne.add(ge);
  ne.add(mesh(box(1.98, 1.28, 0.04), MAT.dark, 5.9, 0.75, 1.22).rotateX(-0.15));
  label(ne, V3(5.9, 1.8, 1.9), 'Control PC', 'PI · scheduling · invariants · NMPC', 'daq');
  a.daq = { pos: V3(6.5, 2.8, 6.5), target: V3(5.9, 0.7, 1.5) };
  a.overview = { pos: V3(0.5, 6.5, 15.5), target: V3(0, 2.4, 0) };
  const color = new THREE.Color();
  let j = 0;
  let Q = 0.4;
  function fn3(Y) {
    const g = canvas2.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#c5050c';
    g.fillRect(0, 0, 256, 18);
    g.fillStyle = '#fff';
    g.font = 'bold 11px sans-serif';
    g.fillText('pH neutralization · ' + Y.mode.toUpperCase(), 6, 13);
    const hist = Y.hist.slice(-300);
    if (hist.length > 2) {
      const t = hist[0].t;
      const t2 = hist.at(-1).t;
      g.strokeStyle = '#c5050c';
      g.lineWidth = 2;
      g.beginPath();
      hist.forEach((v, j) => {
        const x = 6 + ((v.t - t) / Math.max(0.000001, t2 - t)) * 244;
        const y = 150 - ((v.m.pH - 3) / 8) * 125;
        if (j) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
        }
      });
      g.stroke();
      g.strokeStyle = '#28272866';
      g.setLineDash([4, 3]);
      const Fe = 150 - ((Y.sp.pH - 3) / 8) * 125;
      g.beginPath();
      g.moveTo(6, Fe);
      g.lineTo(250, Fe);
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = '#282728';
    g.font = 'bold 20px monospace';
    g.fillText('pH ' + Y.meas.pH.toFixed(2), 150, 42);
    canvasTexture2.needsUpdate = true;
  }
  function fn5(p3, dt, t, We) {
    const qe = Math.max(0.05, p3.x[0] / 10);
    p2.scale.y = qe;
    p2.position.y = b + qe / 2;
    ring.position.y = b + qe + 0.005;
    indicatorColor(p3.pHnow ?? 7, color);
    mat.color.lerp(color, 0.25);
    F.material.color.lerp(indicatorColor(p3.meas.pH, color), 0.2);
    mat2.color.lerp(mat.color, 0.03);
    canvasTexture.rotation += dt * 4;
    for (const f of w) f.rot.rotation.z -= dt * 4 * Math.max(0, f.fn(p3));
    q.position.x = p + 1.6 + (p3.actual()[1] - 0.5) * 0.2;
    Q += dt * p3.actual()[1] * 0.02 * Math.min(4, We.speed);
    if (Q > 1.2) Q = 0.25;
    V.scale.y = Q;
    V.position.y = 0.02 + Q / 2;
    for (const f of i) {
      const L = Math.max(0, f.fn(p3));
      f.tex.offset.x -= dt * L * 1.2;
      f.ov.visible = We.flows && L > 0.01;
    }
    for (const a of anim) a(dt, p3, t);
    if (t - j > 0.5) {
      j = t;
      fn3(p3);
    }
  }
  return { root, pick, update: fn5, tags: r, labels, focus: a };
}

// Wastewater treatment (BSM1) digital twin · scene.js
// 3D scene of the plant (three.js). It only displays the state of the plant.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PLANT, tssOf } from './model.js';

const V3 = (n, e, t) => new THREE.Vector3(n, e, t);
const PI = Math.PI;
const MAT = {
  concrete: new THREE.MeshStandardMaterial({ color: 0xd9d6d0, roughness: 0.92 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0xbdb9b2, roughness: 0.95 }),
  white: new THREE.MeshPhysicalMaterial({ color: 0xf6f5f2, roughness: 0.35, clearcoat: 0.4 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc5050c, roughness: 0.42, metalness: 0.15 }),
  redDark: new THREE.MeshStandardMaterial({ color: 0x9b0000, roughness: 0.5, metalness: 0.2 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3d3f43, roughness: 0.55, metalness: 0.4 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb8bdc2, roughness: 0.32, metalness: 0.8 }),
  grate: new THREE.MeshStandardMaterial({ color: 0x8e9297, roughness: 0.6, metalness: 0.5 }),
  pipe: new THREE.MeshStandardMaterial({ color: 0xdfe2e5, roughness: 0.35, metalness: 0.3 }),
  grass: new THREE.MeshStandardMaterial({ color: 0xe6e8df, roughness: 1 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xbfd0da, roughness: 0.05, transparent: true, opacity: 0.4 }),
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
  ctx.lineTo(72, 16);
  ctx.lineTo(50, 32);
  ctx.lineTo(64, 32);
  ctx.lineTo(86, 16);
  ctx.lineTo(64, 0);
  ctx.closePath();
  ctx.fill();
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.wrapS = canvasTexture.wrapT = THREE.RepeatWrapping;
  return canvasTexture;
}

function makeGrassTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    for (let j = 0; j < 7; j += 0.05) {
      const s = 12 + j * 16;
      ctx.lineTo(128 + s * Math.cos(j + (i * PI) / 3), 128 + s * Math.sin(j + (i * PI) / 3));
    }
    ctx.stroke();
  }
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.center.set(0.5, 0.5);
  return canvasTexture;
}

function makeWaterTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#5f8fae');
  grad.addColorStop(0.5, '#8fb6cf');
  grad.addColorStop(1, '#5f8fae');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.wrapS = canvasTexture.wrapT = THREE.RepeatWrapping;
  return canvasTexture;
}

export const arrowTexture = makeArrowTexture(),
  FLOW_COLORS = { ml: 0x8a6a3c, inf: 0x6b5132, air: 0xc5050c, sludge: 0x5a3f1e, eff: 0x4f86b0, ir: 0x9b0000 };
function tubePath(pts, rad = 1) {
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

const liquorColor = (n, e) => new THREE.Color().setHSL(0.085, 0.5, 0.17 + 0.09 * Math.min(1, n / 2.5) + 0.03 * (1 - Math.min(1, e / 4000)));
export function buildPlant3D(n) {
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
  function fn2(q, Q, id, unit, fn, cls = '', pri = true) {
    const div = document.createElement('div');
    div.className = 'tag ' + cls;
    div.innerHTML = `<span class="t">${id}</span><span class="v">–</span><span class="u">${unit}</span>`;
    const cSS2DObject = new CSS2DObject(div);
    cSS2DObject.position.copy(Q);
    q.add(cSS2DObject);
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
  function fn3(q, Q, fn, xe = 0.35, Ce = 'ml', key = null, we = MAT.pipe) {
    const Oe = tubePath(Q.map((v) => V3(...v)));
    const length = Oe.getLength();
    const G = Math.max(8, Math.round(length * 1.5));
    const m = mesh(new THREE.TubeGeometry(Oe, G, xe, 14, false), we);
    if (key) m.userData.pick = key;
    q.add(m);
    if (fn) {
      const re = arrowTexture.clone();
      re.needsUpdate = true;
      re.repeat.set(Math.max(1, Math.round(length / 3)), 1);
      const mat = new THREE.MeshBasicMaterial({ color: FLOW_COLORS[Ce], alphaMap: re, transparent: true, depthWrite: false }),
        mesh = new THREE.Mesh(new THREE.TubeGeometry(Oe, G, xe * 1.1, 14, false), mat);
      mesh.renderOrder = 3;
      if (key) mesh.userData.pick = key;
      q.add(mesh);
      i.push({ tex: re, fn, ov: mesh });
    }
    return Oe;
  }
  function fn4(q, x, y, r, y2, key) {
    const g = new THREE.Group();
    g.position.set(x, y, r);
    g.rotation.y = y2;
    q.add(g);
    g.add(mesh(box(3.2, 0.3, 1.4), MAT.dark, 0.6, 0.15, 0));
    g.add(mesh(cylinder(0.7, 0.6, 24).rotateX(PI / 2), MAT.redDark, 0, 0.95, 0));
    g.add(mesh(cylinder(0.5, 1.6, 20).rotateZ(PI / 2), MAT.red, 1.4, 0.9, 0));
    const fanCap = new THREE.Group();
    fanCap.position.set(2.25, 0.9, 0);
    g.add(fanCap);
    for (let i = 0; i < 4; i++) {
      const b = mesh(box(0.06, 0.8, 0.14), MAT.steel);
      b.rotation.x = (i * PI) / 4;
      fanCap.add(b);
    }
    if (key) g.traverse((obj) => (obj.userData.pick = key));
    return fanCap;
  }
  function fn5(q, Q, oe, xe, Ce) {
    for (const ge of [0.55, 1.05]) q.add(mesh(cylinder(0.04, oe - Q, 6).rotateZ(PI / 2), MAT.red, (Q + oe) / 2, Ce + ge, xe));
    for (let ge = Q; ge <= oe + 0.000001; ge += 2.5) q.add(mesh(cylinder(0.04, 1.05, 6), MAT.red, ge, Ce + 0.525, xe));
  }
  const ring = mesh(new THREE.PlaneGeometry(400, 300), MAT.grass);
  ring.rotation.x = -PI / 2;
  ring.position.y = -0.02;
  ring.castShadow = false;
  root.add(ring);
  const gridHelper = new THREE.GridHelper(400, 100, 0xd6d1cb, 0xe1ddd8);
  gridHelper.position.y = 0;
  root.add(gridHelper);
  root.add(mesh(box(122, 0.2, 58), MAT.concreteDark, 22, 0.08, 2));
  let g = [12.5, 12.5, 16.7, 16.7, 16.7],
    p = 20;
  let _ = 4.8;
  let w = 4;
  let M = 0.45;
  let z = -44;
  const L = [];
  const group = new THREE.Group();
  root.add(group);
  for (let i = 0; i < 5; i++) {
    const root = fn('t' + (i + 1), `Tank ${i + 1} \xB7 ${i < 2 ? 'anoxic' : 'aerated'} \xB7 ${PLANT.V[i]} m\xB3`);
    const oe = g[i];
    const xe = z + oe / 2;
    root.add(mesh(box(oe + M, 0.4, p + M), MAT.concrete, xe, 0.2, 0));
    root.add(mesh(box(oe + M, _, M), MAT.concrete, xe, _ / 2, -p / 2));
    root.add(mesh(box(oe + M, 1.4, M), MAT.concrete, xe, 0.7, p / 2));
    root.add(mesh(box(M, _, p + M), MAT.concrete, z, _ / 2, 0));
    if (i === 4) root.add(mesh(box(M, _, p + M), MAT.concrete, z + oe, _ / 2, 0));
    root.add(mesh(new THREE.PlaneGeometry(oe - 0.1, _ - 1.4), MAT.glass, xe, 1.4 + (_ - 1.4) / 2, p / 2 + 0.01));
    const Ce = liquorColor(i < 2 ? 0 : 2, 3300);
    const mat = new THREE.MeshLambertMaterial({ color: Ce, transparent: true, opacity: 0.8 });
    const p2 = mesh(box(oe - M, w - 0.4, p - M), mat, xe, 0.4 + (w - 0.4) / 2, 0);
    p2.castShadow = false;
    root.add(p2);
    const mat2 = new THREE.MeshLambertMaterial({ color: Ce.clone().offsetHSL(0, 0, 0.06), transparent: true, opacity: 0.9 });
    const ring = mesh(new THREE.PlaneGeometry(oe - M, p - M), mat2, xe, w + 0.01, 0);
    ring.rotation.x = -PI / 2;
    root.add(ring);
    let G = null;
    if (i < 2) {
      G = makeGrassTexture();
      const ring = new THREE.Mesh(
        new THREE.PlaneGeometry(p - 4, p - 4),
        new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: G, transparent: true, opacity: 0.16, depthWrite: false }),
      );
      ring.rotation.x = -PI / 2;
      ring.position.set(xe, w + 0.03, 0);
      root.add(ring);
      root.add(mesh(cylinder(0.08, 4.6, 8), MAT.steel, xe - oe / 2 + 1.2, 2.6, -p / 2 + 2));
      const group = new THREE.Group();
      group.position.set(xe - oe / 2 + 1.6, 1.8, -p / 2 + 2.4);
      root.add(group);
      group.add(mesh(cylinder(0.35, 1.1, 16).rotateX(PI / 2), MAT.red));
      const group2 = new THREE.Group();
      group2.position.z = 0.8;
      group.add(group2);
      for (let i = 0; i < 3; i++) {
        const De = mesh(box(0.25, 1.3, 0.05), MAT.dark);
        De.rotation.z = (i * 2 * PI) / 3;
        De.position.set(0.3 * Math.sin((i * 2 * PI) / 3), 0.3 * Math.cos((i * 2 * PI) / 3), 0);
        group2.add(De);
      }
      anim.push((Re) => (group2.rotation.z += Re * 8));
    } else {
      for (let Me = -3; Me <= 3; Me++) root.add(mesh(cylinder(0.07, p - 2, 6).rotateX(PI / 2), MAT.dark, xe + Me * (oe / 8), 0.55, 0));
    }
    root.add(mesh(box(oe, 0.12, 1.4), MAT.grate, xe, _ + 0.06, -p / 2 - 0.9));
    fn5(root, z, z + oe, -p / 2 - 1.55, _);
    fn5(root, z, z + oe, p / 2 + 0.25, 1.4);
    L.push({ water: p2, wmat: mat, surf: ring, surfMat: mat2, cx: xe, w: oe, swirlT: G, k: i });
    label(root, V3(xe, _ + 3.6, -p / 2), `Tank ${i + 1}`, i < 2 ? 'anoxic · 1000 m³' : 'aerated · 1333 m³', 't' + (i + 1));
    a['t' + (i + 1)] = { pos: V3(xe + 10, 18, 34), target: V3(xe, 1.5, 0) };
    z += oe;
  }
  const F = z;
  let R = 260;
  const T = [];
  for (let i = 2; i < 5; i++) {
    const Q = L[i];
    const instancedMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 5), new THREE.MeshLambertMaterial({ color: 0xffffff }), R);
    instancedMesh.castShadow = false;
    instancedMesh.frustumCulled = false;
    group.add(instancedMesh);
    const xe = Array.from({ length: R }, () =>
      V3(Q.cx + (Math.random() - 0.5) * (Q.w - 1.5), 0.6 + Math.random() * 3.3, (Math.random() - 0.5) * (p - 2)),
    );
    T.push({ im: instancedMesh, P: xe, T: Q, k: i });
    const ring = mesh(
      new THREE.PlaneGeometry(Q.w - 1, p - 1),
      new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 1, transparent: true, opacity: 0.35 }),
      Q.cx,
      w + 0.04,
      0,
    );
    ring.rotation.x = -PI / 2;
    group.add(ring);
    Q.foam = ring;
  }
  const fn6 = (q, Q, oe, xe) => {
    q.add(mesh(cylinder(0.05, 3.2, 6), MAT.steel, Q, 3.5, oe));
    q.add(mesh(box(0.35, 0.5, 0.3), MAT.red, Q, 5.2, oe));
  };
  fn6(pick.t2, L[1].cx + 3, -p / 2 + 1.2);
  for (const q of [2, 3, 4]) fn6(pick['t' + (q + 1)], L[q].cx + 3, -p / 2 + 1.2);
  fn6(pick.t5, L[4].cx - 3, -p / 2 + 1.2);
  const A = _ + 2;
  const I = -p / 2 + 1.2;
  fn2(pick.t2, V3(L[1].cx + 3, A, I), 'NO₃-2', 'g N/m³', (q) => q.meas.NO2);
  for (const q of [2, 3, 4]) fn2(pick['t' + (q + 1)], V3(L[q].cx + 3, A, I), `DO-${q + 1}`, 'g/m³', (Q) => Q.meas.DO[q]);
  fn2(pick.t5, V3(L[4].cx - 3, A, I), 'NH₄-5', 'g N/m³', (q) => q.meas.NH5);
  fn2(pick.t5, V3(L[4].cx - 3, A + 1.3, I), 'TSS-5', 'g/m³', (q) => q.meas.TSS5, 'an', false);
  const k = fn('blower', 'Blowers & aeration');
  let B = 8;
  let H = -24;
  k.add(mesh(box(22, 0.4, 7), MAT.concrete, B, 0.2, H));
  k.add(mesh(box(22.4, 0.3, 7.4), MAT.white, B, 5.2, H));
  for (const q of [-10.8, 10.8]) {
    for (const Q of [-3.4, 3.4]) k.add(mesh(box(0.35, 5, 0.35), MAT.grate, B + q, 2.7, H + Q));
  }
  const K = [];
  for (let i = 0; i < 3; i++) {
    const Q = B - 6.5 + i * 6.5;
    k.add(mesh(box(4.2, 0.3, 2.6), MAT.dark, Q, 0.55, H));
    k.add(mesh(cylinder(1, 2, 28).rotateZ(PI / 2), MAT.white, Q - 0.6, 1.7, H));
    k.add(mesh(cylinder(1.02, 0.25, 28).rotateZ(PI / 2), MAT.red, Q - 1.5, 1.7, H));
    k.add(mesh(box(1.6, 1.4, 1.4), MAT.red, Q + 1.3, 1.5, H));
    const fanCap = new THREE.Group();
    fanCap.position.set(Q + 2.15, 1.5, H);
    k.add(fanCap);
    for (let i = 0; i < 4; i++) {
      const b = mesh(box(0.06, 1.1, 0.2), MAT.steel);
      b.rotation.x = (i * PI) / 4;
      fanCap.add(b);
    }
    K.push(fanCap);
  }
  label(k, V3(B, 7.2, H), 'Blowers', 'aeration air', 'blower');
  a.blower = { pos: V3(B + 14, 14, H + 22), target: V3(B, 1.5, H) };
  fn2(k, V3(B + 8, 6.4, H + 2), 'AE', 'kWh/d', (q) => q.energy().AE);
  for (const q of [2, 3, 4]) {
    const Q = L[q];
    fn3(
      k,
      [
        [B - 6.5 + (q - 2) * 6.5 - 0.6, 2.8, H + 1.2],
        [B - 6.5 + (q - 2) * 6.5 - 0.6, 7.2, H + 1.2],
        [Q.cx, 7.2, H + 1.2],
        [Q.cx, 7.2, -p / 2 - 0.4],
        [Q.cx, 0.8, -p / 2 - 0.4],
      ],
      (oe) => oe.act.KLa[q] / 120,
      0.3,
      'air',
      'blower',
    );
    fn2(pick['t' + (q + 1)], V3(Q.cx - 1.6, 8.6, -p / 2 - 0.4), `KLa${q + 1}`, 'd⁻¹', (oe) => oe.act.KLa[q], 'valve');
  }
  const q = fn('inf', 'Influent pumping station');
  let j = -58;
  q.add(mesh(box(10, 3, 8), MAT.concrete, j, 1.5, -4));
  q.add(mesh(box(10.4, 0.3, 8.4), MAT.red, j, 3.15, -4));
  q.add(mesh(box(26, 0.8, 3), MAT.concreteDark, j - 15, 0.4, -4));
  const surf = mesh(new THREE.PlaneGeometry(26, 2.4), new THREE.MeshStandardMaterial({ color: 0x6b5132, roughness: 0.4 }), j - 15, 0.82, -4);
  surf.rotation.x = -PI / 2;
  q.add(surf);
  const ve = fn4(q, j - 2, 0, 4.5, 0, 'inf');
  fn3(
    q,
    [
      [j + 1, 1.2, 4.5],
      [j + 6, 1.2, 4.5],
      [j + 6, 3.2, 4.5],
      [-44.6, 3.2, 4.5],
    ],
    (q) => q.infNow.Q / 18446,
    0.45,
    'inf',
    'inf',
  );
  label(q, V3(j, 5.5, -4), 'Influent', 'screens & pumps', 'inf');
  fn2(q, V3(j, 7, 0), 'Q_in', 'm³/d', (q) => q.infNow.Q);
  fn2(q, V3(j, 8.2, 0), 'NH₄_in', 'g N/m³', (q) => q.infNow.Z[9], 'an', false);
  a.inf = { pos: V3(j + 12, 16, 26), target: V3(j - 4, 1, 0) };
  const Xe = fn('ir', 'Internal recycle pump (Q_a)');
  const et = fn4(Xe, F - 4, 0, p / 2 + 4, PI, 'ir');
  fn3(
    Xe,
    [
      [F - 1, 1, p / 2 - 1],
      [F - 1, 1, p / 2 + 4],
      [F - 3, 1, p / 2 + 4],
    ],
    null,
    0.45,
    'ir',
    'ir',
  );
  fn3(
    Xe,
    [
      [F - 7, 1, p / 2 + 4],
      [-42, 1, p / 2 + 4],
      [-42, 1, p / 2 - 1],
    ],
    (q) => q.act.Qa / 30000,
    0.45,
    'ir',
    'ir',
  );
  label(Xe, V3(F - 6, 3.6, p / 2 + 6), 'Internal recycle', 'nitrate to anoxic zone', 'ir');
  fn2(Xe, V3(-10, 2.6, p / 2 + 4), 'Q_a', 'm³/d', (q) => q.act.Qa);
  a.ir = { pos: V3(F + 2, 12, p / 2 + 26), target: V3(F - 10, 1, p / 2 + 3) };
  const cut = fn('clar', 'Secondary clarifier · 1500 m² × 4 m · 10 layers');
  let ee = 64;
  let Se = 0;
  const se = Math.sqrt(PLANT.A / PI);
  let Pe = 4;
  const Ye = -PI * 0.22,
    tt = PI * 0.55;
  const mt = Ye + tt;
  const st = 2 * PI - tt;
  cut.add(
    mesh(
      new THREE.CylinderGeometry(se + 0.4, se + 0.4, Pe + 0.6, 96, 1, true, mt, st),
      new THREE.MeshStandardMaterial({ color: 0xd9d6d0, roughness: 0.9, side: THREE.DoubleSide }),
      ee,
      (Pe + 0.6) / 2,
      Se,
    ),
  );
  cut.add(mesh(new THREE.CylinderGeometry(se + 0.4, 2.5, 1.6, 96, 1, false, mt, st), MAT.concreteDark, ee, -0.2, Se));
  for (const q of [mt, mt + st])
    cut.add(mesh(box(0.5, Pe + 0.6, 0.5), MAT.red, ee + (se + 0.4) * Math.sin(q), (Pe + 0.6) / 2, Se + (se + 0.4) * Math.cos(q)));
  const vt = [];
  const X = Pe / 10;
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.6,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      envMapIntensity: 0.3,
    });
    const oe = Pe - (i + 0.5) * X;
    const group = new THREE.Group();
    cut.add(group);
    group.add(mesh(new THREE.CylinderGeometry(se, se, X * 0.98, 96, 1, false, mt, st), mat, ee, oe, Se));
    for (const Ce of [mt, mt + st]) {
      const ge = mesh(new THREE.PlaneGeometry(se, X * 0.98), mat, ee + (se / 2) * Math.sin(Ce), oe, Se + (se / 2) * Math.cos(Ce));
      ge.rotation.y = Ce - PI / 2;
      group.add(ge);
    }
    vt.push(mat);
  }
  cut.add(
    mesh(
      new THREE.CylinderGeometry(3.2, 3.2, 2.6, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xb8bdc2, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }),
      ee,
      Pe - 0.7,
      Se,
    ),
  );
  const arc = mesh(new THREE.TorusGeometry(se - 0.8, 0.35, 8, 96, st), MAT.concrete, ee, Pe + 0.3, Se);
  arc.rotation.set(-PI / 2, 0, 0);
  arc.rotateZ(mt - PI / 2);
  cut.add(arc);
  const group2 = new THREE.Group();
  group2.position.set(ee, Pe + 0.9, Se);
  cut.add(group2);
  group2.add(mesh(box(se, 0.6, 2.2), MAT.white, se / 2, 0.4, 0));
  fn5(group2, 0, se, 1.2, 0.7);
  fn5(group2, 0, se, -1.2, 0.7);
  group2.add(mesh(box(1.6, 1.4, 2.4), MAT.red, se - 0.8, 1.4, 0));
  group2.add(mesh(cylinder(0.12, Pe, 8), MAT.steel, se * 0.5, -Pe / 2, 0));
  group2.add(mesh(box(se * 0.9, 0.15, 0.6), MAT.dark, se * 0.47, -Pe + 0.2, 0));
  cut.add(mesh(cylinder(1.2, 1.4, 24), MAT.red, ee, Pe + 1.1, Se));
  anim.push((q) => (group2.rotation.y += q * 0.25));
  label(cut, V3(ee, Pe + 6.5, Se - se * 0.7), 'Secondary clarifier', 'Takács 10-layer settler', 'clar');
  fn2(cut, V3(ee - se * 0.4, Pe + 4.5, Se + se * 0.5), 'Blanket', 'm', (q) => q.blanket());
  fn2(cut, V3(ee + se * 0.55, Pe + 4, Se + se * 0.55), 'TSS_e', 'g/m³', (q) => q.meas.effTSS);
  a.clar = { pos: V3(ee + 18, 28, Se + 52), target: V3(ee, 1, Se) };
  fn3(
    cut,
    [
      [F + 0.3, 3.2, 0],
      [ee - se - 3, 3.2, 0],
      [ee - se - 3, -0.5, 0],
      [ee, -0.5, Se],
      [ee, Pe - 1.5, Se],
    ],
    (q) => q.flows.Qf / 37000,
    0.55,
    'ml',
    'clar',
  );
  const nt = fn('eff', 'Effluent to river');
  let Ve = 102;
  fn3(
    nt,
    [
      [ee + se + 0.6, Pe - 0.2, Se + 4],
      [ee + se + 4, Pe - 0.2, Se + 4],
      [ee + se + 4, 0.8, Se + 4],
      [Ve - 3, 0.8, Se + 4],
    ],
    (q) => q.flows.Qe / 18000,
    0.5,
    'eff',
    'eff',
  );
  const xt = makeWaterTexture();
  xt.repeat.set(1, 8);
  const ground = mesh(
    new THREE.PlaneGeometry(12, 200),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: xt, roughness: 0.15, metalness: 0.1 }),
    Ve + 4,
    0.06,
    0,
  );
  ground.rotation.x = -PI / 2;
  ground.castShadow = false;
  nt.add(ground);
  nt.add(mesh(box(1.4, 2, 1.2), MAT.white, ee + se + 6, 1, Se + 7));
  nt.add(mesh(box(1.5, 0.15, 1.3), MAT.red, ee + se + 6, 2.08, Se + 7));
  label(nt, V3(Ve + 4, 4, 22), 'River', 'effluent outfall', 'eff');
  fn2(nt, V3(ee + se + 6, 3.4, Se + 7), 'NH₄_e', 'g N/m³', (q) => q.meas.effNH, 'an');
  fn2(nt, V3(ee + se + 6, 4.6, Se + 7), 'N_tot,e', 'g N/m³', (q) => q.eff.Ntot, 'an', false);
  fn2(nt, V3(ee + se + 6, 5.8, Se + 7), 'COD_e', 'g/m³', (q) => q.eff.COD, 'an', false);
  a.eff = { pos: V3(Ve + 18, 16, 34), target: V3(ee + se + 6, 1, 6) };
  anim.push((q, Q) => (xt.offset.y -= q * 0.25 * Math.max(0.2, Q.flows.Qe / 18000)));
  const D = fn('ras', 'Return & waste sludge pumps (Q_r, Q_w)');
  const E = fn4(D, ee - se - 8, 0, -16, 0, 'ras');
  fn3(
    D,
    [
      [ee, -0.8, Se],
      [ee - se - 4, -0.8, -16],
      [ee - se - 4, 0.9, -16],
      [ee - se - 5, 0.9, -16],
    ],
    null,
    0.4,
    'sludge',
    'ras',
  );
  fn3(
    D,
    [
      [ee - se - 9, 0.9, -16],
      [-42, 0.9, -16],
      [-42, 0.9, -p / 2 - 0.3],
      [-42, 3.6, -p / 2 - 0.3],
      [-42, 3.6, -p / 2 + 1],
    ],
    (q) => q.act.Qr / 18446,
    0.4,
    'sludge',
    'ras',
  );
  const J = fn4(D, ee - se - 6, 0, -22, 0, 'ras');
  fn3(
    D,
    [
      [ee - se - 3, 0.9, -22],
      [ee - 6, 0.9, -32],
      [ee - 6, 0.9, -36],
    ],
    (q) => q.act.Qw / 385,
    0.25,
    'sludge',
    'ras',
  );
  D.add(mesh(cylinder(4, 5, 40), MAT.white, ee - 6, 2.5, -40));
  D.add(mesh(cylinder(4.05, 0.4, 40), MAT.red, ee - 6, 4.2, -40));
  label(D, V3(ee - se - 7, 4.2, -18), 'Return sludge', 'RAS pump', 'ras');
  label(D, V3(ee - 6, 7.6, -40), 'Waste sludge', 'to sludge treatment', 'ras');
  fn2(D, V3(-12, 2.6, -16), 'Q_r', 'm³/d', (q) => q.act.Qr);
  fn2(D, V3(ee - 6, 6.2, -36), 'Q_w', 'm³/d', (q) => q.act.Qw);
  a.ras = { pos: V3(ee - 4, 20, -2), target: V3(ee - se - 6, 0, -22) };
  const ce = fn('ctrl', 'Control room / SCADA');
  ce.add(mesh(box(10, 4, 7), MAT.white, -54, 2, 24));
  ce.add(mesh(box(10.2, 0.4, 7.2), MAT.red, -54, 4.2, 24));
  ce.add(mesh(box(8, 1.3, 0.05), MAT.glass, -54, 2.4, 27.53));
  label(ce, V3(-54, 6.2, 24), 'Control room', 'SCADA · twin', 'ctrl');
  a.overview = { pos: V3(6, 78, 118), target: V3(12, 0, 2) };
  a.reactor = { pos: V3(-8, 34, 62), target: V3(-12, 1, 0) };
  const d = new THREE.Object3D();
  const color = new THREE.Color();
  const color2 = new THREE.Color(0x9cc3db),
    color3 = new THREE.Color(0x4a3218);
  function fn52(p2, dt, t, xe) {
    for (const we of L) {
      const Oe = p2.Z[we.k];
      const Qe = liquorColor(we.k < 2 ? 0 : Oe[7], tssOf(Oe));
      we.wmat.color.lerp(Qe, 0.1);
      we.surfMat.color.lerp(Qe.clone().offsetHSL(0, 0, 0.07), 0.1);
      if (we.swirlT) we.swirlT.rotation += dt * 0.6;
      if (we.foam) we.foam.material.opacity = 0.05 + 0.25 * Math.min(1, p2.act.KLa[we.k] / 240);
    }
    for (const drops of T) {
      const Oe = p2.act.KLa[drops.k],
        Qe = Math.round(R * Math.min(1, Oe / 240));
      drops.im.count = Qe;
      for (let i = 0; i < Qe; i++) {
        const Me = drops.P[i];
        Me.y += dt * (2 + (i % 5) * 0.4);
        if (Me.y > 4.18) {
          Me.y = 0.6;
          Me.x = drops.T.cx + (Math.random() - 0.5) * (drops.T.w - 1.5);
          Me.z = (Math.random() - 0.5) * (p - 2);
        }
        d.position.copy(Me);
        d.scale.setScalar(0.6 + (i % 4) * 0.25);
        d.updateMatrix();
        drops.im.setMatrixAt(i, d.matrix);
      }
      drops.im.instanceMatrix.needsUpdate = true;
    }
    p2.X.forEach((v, i) => {
      const Qe = Math.min(1, Math.max(0, (Math.log10(1 + v) - 1) / (Math.log10(12000) - 1)));
      color.copy(color2).lerp(color3, Math.pow(Qe, 0.8));
      vt[i].color.copy(color);
      vt[i].opacity = 0.7 + 0.28 * Qe;
    });
    const act = p2.act;
    const ge = act.KLa.reduce((acc, v) => acc + v, 0);
    K.forEach((v) => (v.rotation.x += (dt * 4 * ge) / 560));
    ve.rotation.x += (dt * 10 * p2.infNow.Q) / 18446;
    et.rotation.x += (dt * 10 * act.Qa) / 30000;
    E.rotation.x += (dt * 10 * act.Qr) / 18446;
    J.rotation.x += (dt * 10 * act.Qw) / 385;
    for (const f of i) {
      const Q = Math.max(0, f.fn(p2));
      f.tex.offset.x -= dt * Q * 1.4;
      f.ov.visible = xe.flows && Q > 0.01;
    }
    for (const a of anim) a(dt, p2, t);
  }
  return { root, pick, update: fn52, tags: r, labels, focus: a };
}

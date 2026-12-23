// Quadruple-tank digital twin · scene.js
// 3D scene of the rig (three.js). It only displays the state of the plant and generates no numbers of its own.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PAR } from './model.js';

const V3 = (n, e, t) => new THREE.Vector3(n, e, t);
const PI = Math.PI;
const MAT = {
  white: new THREE.MeshPhysicalMaterial({ color: 0xf6f5f2, roughness: 0.35, metalness: 0.05, clearcoat: 0.5 }),
  board: new THREE.MeshStandardMaterial({ color: 0xfbfaf8, roughness: 0.8 }),
  alu: new THREE.MeshStandardMaterial({ color: 0xc3c7cc, roughness: 0.3, metalness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3d3f43, roughness: 0.55, metalness: 0.4 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc5050c, roughness: 0.42, metalness: 0.15 }),
  redDark: new THREE.MeshStandardMaterial({ color: 0x9b0000, roughness: 0.5, metalness: 0.2 }),
  pipe: new THREE.MeshStandardMaterial({ color: 0xe9ebed, roughness: 0.3, metalness: 0.2 }),
  acrylic: new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    clearcoat: 1,
  }),
  water: new THREE.MeshPhysicalMaterial({ color: 0x4f9fd0, roughness: 0.1, transparent: true, opacity: 0.72, clearcoat: 1, depthWrite: false }),
  waterTop: new THREE.MeshPhysicalMaterial({ color: 0x8cc4e6, roughness: 0.05, transparent: true, opacity: 0.75, clearcoat: 1, depthWrite: false }),
  bench: new THREE.MeshStandardMaterial({ color: 0xdedbd6, roughness: 0.85 }),
  floor: new THREE.MeshStandardMaterial({ color: 0xefedea, roughness: 0.95 }),
  screen: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};
function mesh(n, e, x = 0, y = 0, r = 0) {
  const m = new THREE.Mesh(n, e);
  m.position.set(x, y, r);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const cylinder = (n, e, t = 28) => new THREE.CylinderGeometry(n, n, e, t);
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

function makeJetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#9fd0ea');
  grad.addColorStop(0.5, '#e8f6ff');
  grad.addColorStop(1, '#9fd0ea');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 64);
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.wrapS = canvasTexture.wrapT = THREE.RepeatWrapping;
  return canvasTexture;
}

const arrowTexture = makeArrowTexture(),
  jetTexture = makeJetTexture();
function tubePath(pts, rad = 0.18) {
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
    const f = b.clone().add(c2.normalize().multiplyScalar(r));
    if (i.distanceTo(u) > 0.0001) curvePath.add(new THREE.LineCurve3(i, u));
    curvePath.add(new THREE.QuadraticBezierCurve3(u, b.clone(), f));
    i = f;
  }
  return curvePath;
}

export function buildRig(n) {
  const root = new THREE.Group();
  n.add(root);
  const pick = {};
  const i = [];
  const r = [];
  const labels = [];
  const a = {};
  const o = [];
  const fn = (key, name) => {
    const g = new THREE.Group();
    g.userData.pick = key;
    g.userData.name = name;
    root.add(g);
    pick[key] = g;
    return g;
  };
  function fn2(E, z, id, unit, fn, cls = '', pri = true) {
    const div = document.createElement('div');
    div.className = 'tag ' + cls;
    div.innerHTML = `<span class="t">${id}</span><span class="v">–</span><span class="u">${unit}</span>`;
    const cSS2DObject = new CSS2DObject(div);
    cSS2DObject.position.copy(z);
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
  function fn3(E, z, fn, ee = 0.055, key = null) {
    const te = tubePath(z.map((v) => V3(...v)));
    const length = te.getLength();
    const ne = Math.max(8, Math.round(length * 10));
    const m = mesh(new THREE.TubeGeometry(te, ne, ee, 12, false), MAT.pipe);
    if (key) m.userData.pick = key;
    E.add(m);
    if (fn) {
      const ae = arrowTexture.clone();
      ae.needsUpdate = true;
      ae.repeat.set(Math.max(1, Math.round(length / 0.45)), 1);
      const mat = new THREE.MeshBasicMaterial({ color: 0xc5050c, alphaMap: ae, transparent: true, depthWrite: false }),
        mesh = new THREE.Mesh(new THREE.TubeGeometry(te, ne, ee * 1.12, 12, false), mat);
      mesh.renderOrder = 3;
      E.add(mesh);
      i.push({ tex: ae, fn, ov: mesh });
    }
    return te;
  }
  const ring = mesh(new THREE.PlaneGeometry(80, 60), MAT.floor);
  ring.rotation.x = -PI / 2;
  ring.position.y = -7.6;
  ring.castShadow = false;
  root.add(ring);
  const gridHelper = new THREE.GridHelper(80, 80, 0xd6d1cb, 0xe2ded9);
  gridHelper.position.y = -7.59;
  root.add(gridHelper);
  const v = fn('bench', 'Lab bench');
  v.add(mesh(new THREE.BoxGeometry(9.6, 0.3, 3.6), MAT.bench, 0.6, -0.15, 0));
  for (const E of [-3.9, 5.1]) {
    for (const z of [-1.5, 1.5]) v.add(mesh(new THREE.BoxGeometry(0.25, 7.3, 0.25), MAT.alu, E, -3.95, z));
  }
  v.add(mesh(new THREE.BoxGeometry(9.2, 0.12, 3.2), MAT.alu, 0.6, -6.6, 0));
  const y = fn('frame', 'Rig frame');
  for (const E of [-3.3, 3.3]) {
    for (const z of [-1, 0.9]) y.add(mesh(new THREE.BoxGeometry(0.16, 9.6, 0.16), MAT.alu, E, 4.8, z));
  }
  for (const E of [9.6]) {
    for (const z of [-1, 0.9]) y.add(mesh(new THREE.BoxGeometry(6.76, 0.16, 0.16), MAT.alu, 0, E, z));
  }
  y.add(mesh(new THREE.BoxGeometry(6.5, 8.7, 0.06), MAT.board, 0, 5.25, -1.08));
  y.add(mesh(new THREE.BoxGeometry(6.5, 0.35, 0.07), MAT.red, 0, 9.4, -1.05));
  for (const E of [1.72, 5.22]) {
    y.add(mesh(new THREE.BoxGeometry(6.6, 0.08, 1.7), MAT.dark, 0, E, -0.05));
    y.add(mesh(new THREE.BoxGeometry(6.6, 0.1, 0.06), MAT.red, 0, E, 0.82));
  }
  const g = fn('sump', 'Sump (reservoir)');
  g.add(mesh(new THREE.BoxGeometry(6.2, 1, 1.6), MAT.acrylic, 0, 0.5, 0));
  const p = mesh(new THREE.BoxGeometry(6.08, 0.55, 1.5), MAT.water, 0, 0.3, 0);
  p.castShadow = false;
  g.add(p);
  label(g, V3(0, 1.25, 1.1), 'Sump', 'reservoir', 'sump');
  const A = PAR.A.map((v) => (Math.sqrt(v / PI) / 10) * 1.4);
  const w = [-1, 1, -1, 1];
  const b = [1.8, 1.8, 5.3, 5.3];
  let k = 2.4;
  let D = 0.1;
  const N = [];
  for (let i = 0; i < 4; i++) {
    const root = fn('tank' + (i + 1), `Tank ${i + 1}`);
    const X = w[i];
    const ee = b[i];
    const se = A[i];
    root.add(mesh(new THREE.CylinderGeometry(se, se, k, 40, 1, true), MAT.acrylic, X, ee + k / 2, 0));
    root.add(mesh(cylinder(se + 0.03, 0.08, 40), MAT.redDark, X, ee + 0.04, 0));
    root.add(mesh(new THREE.TorusGeometry(se, 0.018, 6, 40), MAT.alu, X, ee + k, 0).rotateX(PI / 2));
    const p = mesh(cylinder(se * 0.97, 1, 40), MAT.water, X, ee, 0);
    p.castShadow = false;
    root.add(p);
    const ring = mesh(new THREE.CircleGeometry(se * 0.97, 40), MAT.waterTop, X, ee, 0);
    ring.rotation.x = -PI / 2;
    root.add(ring);
    const ne = X + (i % 2 ? se + 0.12 : -(se + 0.12));
    root.add(mesh(new THREE.BoxGeometry(0.12, k, 0.02), MAT.white, ne, ee + k / 2, 0.02));
    for (let i = 0; i <= 20; i += 2) root.add(mesh(new THREE.BoxGeometry(i % 10 === 0 ? 0.12 : 0.07, 0.012, 0.025), MAT.dark, ne, ee + i * D, 0.03));
    root.add(mesh(cylinder(0.05, 0.16, 12), MAT.alu, X, ee - 0.08, 0));
    root.add(mesh(new THREE.BoxGeometry(0.18, 0.14, 0.12), MAT.red, X + (i % 2 ? 0.28 : -0.28), ee - 0.1, 0.12));
    const ue = mesh(
      cylinder(1, 1, 14, 1),
      new THREE.MeshBasicMaterial({ color: 0x7fc0e6, map: jetTexture.clone(), transparent: true, opacity: 0.85, depthWrite: false }),
    );
    ue.material.map.needsUpdate = true;
    ue.castShadow = false;
    root.add(ue);
    N.push({ w: p, top: ring, x: X, y0: ee, r: se, jet: ue });
    label(root, V3(X + (i % 2 ? 0.95 : -0.95), ee + k - 0.2, 0), `Tank ${i + 1}`, i < 2 ? 'lower' : 'upper', 'tank' + (i + 1));
    fn2(root, V3(X + (i % 2 ? 0.95 : -0.95), ee + k - 0.8, 0), `LT-${i + 1}`, 'cm', (ae) => ae.y[i]);
    if (i >= 2) fn2(root, V3(X + (i % 2 ? 0.95 : -0.95), ee + k - 1.3, 0), `ĥ${i + 1} EKF`, 'cm', (ae) => ae.twin?.xh[i], 'an');
    a['tank' + (i + 1)] = { pos: V3(X + 3.5, ee + 2.2, 7.5), target: V3(X, ee + 1.2, 0) };
  }
  const O = [];
  const C = [];
  const T = [];
  for (let i = 0; i < 2; i++) {
    const z = i === 0 ? -2.6 : 2.6;
    const X = i === 0 ? -1 : 1;
    const ee = fn('pump' + (i + 1), `Pump ${i + 1}`);
    ee.add(mesh(new THREE.BoxGeometry(0.8, 0.08, 0.6), MAT.dark, z, 1.08, 0.2));
    ee.add(mesh(cylinder(0.2, 0.5, 24).rotateZ(PI / 2), MAT.red, z + X * 0.12, 1.32, 0.2));
    ee.add(mesh(cylinder(0.16, 0.2, 24).rotateX(PI / 2), MAT.redDark, z - X * 0.25, 1.32, 0.2));
    const fanCap = new THREE.Group();
    fanCap.position.set(z + X * 0.39, 1.32, 0.2);
    ee.add(fanCap);
    for (let i = 0; i < 4; i++) {
      const b = mesh(new THREE.BoxGeometry(0.02, 0.3, 0.05), MAT.alu);
      b.rotation.x = (i * PI) / 4;
      fanCap.add(b);
    }
    O.push(fanCap);
    fn3(
      ee,
      [
        [z - X * 0.25, 1.15, 0.2],
        [z - X * 0.25, 0.9, 0.2],
        [z - X * 0.25, 0.3, 0.2],
      ],
      null,
      0.04,
      'pump' + (i + 1),
    );
    let te = 4.65;
    fn3(
      ee,
      [
        [z - X * 0.25, 1.5, 0.2],
        [z - X * 0.25, te - 0.2, 0.2],
        [z - X * 0.25, te, 0.2],
      ],
      (Ve) => Ve._fl.qp[i] / 10,
      0.05,
      'pump' + (i + 1),
    );
    label(ee, V3(z + X * 0.2, 0.62, 1), `Pump ${i + 1}`, '', 'pump' + (i + 1));
    fn2(ee, V3(z + X * 0.65, 1.9, 0.4), `v${i + 1}`, 'V', (Ve) => Ve.v[i], '', true);
    fn2(ee, V3(z + X * 0.65, 2.3, 0.4), `q${i + 1}`, 'cm³/s', (Ve) => Ve._fl.qp[i], 'an', false);
    a['pump' + (i + 1)] = { pos: V3(z + X * 3, 3.6, 6), target: V3(z, 2.5, 0) };
    const W = fn('valve' + (i + 1), `Three-way valve ${i + 1}`);
    const ne = z - X * 0.25;
    W.add(mesh(new THREE.SphereGeometry(0.13, 20, 14), MAT.dark, ne, te, 0.2));
    const group = new THREE.Group();
    group.position.set(ne, te, 0.36);
    W.add(group);
    group.add(mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04), MAT.red, 0, 0.18, 0));
    group.add(mesh(cylinder(0.05, 0.05, 12).rotateX(PI / 2), MAT.red, 0, 0, 0));
    C.push(group);
    const ae = i === 0 ? 0 : 1;
    const Me = i === 0 ? 3 : 2;
    const Ee = w[ae] + X * (A[ae] * 0.45);
    const we = w[Me] - X * (A[Me] * 0.45);
    fn3(
      W,
      [
        [ne, te, 0.2],
        [Ee, te, 0.2],
        [Ee, b[ae] + k + 0.15, 0.2],
      ],
      (Ve) => Ve._fl.in[ae] / 8,
      0.045,
      'valve' + (i + 1),
    );
    const Qe = i === 0 ? 8.55 : 8.85;
    const Xe = i === 0 ? 0.32 : 0.08;
    fn3(
      W,
      [
        [ne, te, 0.2],
        [ne, te + 0.4, 0.2],
        [ne, Qe, 0.2],
        [ne, Qe, Xe],
        [we, Qe, Xe],
        [we, b[Me] + k + 0.15, Xe],
      ],
      (Ve) => Ve._fl.in[Me] / 8,
      0.045,
      'valve' + (i + 1),
    );
    fn2(W, V3(ne + X * 0.55, te + 0.45, 0.3), `γ${i + 1}`, '', (Ve) => Ve.gam[i], 'valve', true);
    label(W, V3(ne + X * 0.6, te - 0.35, 0.5), `V${i + 1}`, `3-way \xB7 to tanks ${ae + 1} & ${Me + 1}`, 'valve' + (i + 1));
    a['valve' + (i + 1)] = { pos: V3(ne + X * 2.5, te + 1.5, 5), target: V3(ne, te, 0) };
    for (const [Ve, Y, Gt] of [
      [ae, Ee, 0.2],
      [Me, we, Xe],
    ]) {
      const nt = mesh(
        cylinder(1, 1, 12, 1),
        new THREE.MeshBasicMaterial({ color: 0x7fc0e6, map: jetTexture.clone(), transparent: true, opacity: 0.8, depthWrite: false }),
      );
      nt.material.map.needsUpdate = true;
      nt.castShadow = false;
      W.add(nt);
      T.push({ j: nt, ti: Ve, x: Y, z: Gt, s: i });
    }
  }
  const V = fn('daq', 'DAQ and control PC');
  V.add(mesh(new THREE.BoxGeometry(1.2, 0.5, 0.9), MAT.white, 4.4, 0.25, 0.2));
  V.add(mesh(new THREE.BoxGeometry(1.22, 0.08, 0.92), MAT.red, 4.4, 0.52, 0.2));
  V.add(mesh(new THREE.BoxGeometry(1.5, 0.05, 1), MAT.dark, 4.4, 0.6, 0.35).rotateY(-0.25));
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const canvasTexture = new THREE.CanvasTexture(canvas);
  const L = mesh(new THREE.PlaneGeometry(1.4, 0.88), new THREE.MeshBasicMaterial({ map: canvasTexture }), 4.4, 1.1, -0.1);
  L.rotation.y = -0.25;
  L.rotation.x = -0.15;
  V.add(L);
  V.add(
    mesh(new THREE.BoxGeometry(1.48, 0.95, 0.04), MAT.dark, 4.4, 1.1, -0.13)
      .rotateY(-0.25)
      .rotateX(-0.15),
  );
  label(V, V3(4.4, 1.9, 0), 'DAQ + PC', 'controller & logging', 'daq');
  a.daq = { pos: V3(6.5, 3, 6), target: V3(4.4, 1, 0) };
  a.overview = { pos: V3(2.5, 6.8, 19.5), target: V3(0.6, 4.2, 0) };
  a.upper = { pos: V3(2.5, 8.5, 8), target: V3(0, 6.6, 0) };
  a.lower = { pos: V3(2.5, 4.5, 8), target: V3(0, 3, 0) };
  function fn4(E) {
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#c5050c';
    g.fillRect(0, 0, 256, 18);
    g.fillStyle = '#fff';
    g.font = 'bold 11px sans-serif';
    g.fillText('Quadruple tank · ' + E.mode.toUpperCase(), 6, 13);
    const hist = E.hist.slice(-240);
    if (hist.length < 2) return;
    const t = hist[0].t;
    const t2 = hist.at(-1).t || 1;
    for (const [te, W] of [
      [0, '#c5050c'],
      [1, '#282728'],
    ]) {
      g.strokeStyle = W;
      g.lineWidth = 2;
      g.beginPath();
      hist.forEach((v, j) => {
        const x = 6 + ((v.t - t) / Math.max(1, t2 - t)) * 244;
        const y = 150 - (v.y[te] / 20) * 125;
        if (j) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
        }
      });
      g.stroke();
    }
    canvasTexture.needsUpdate = true;
  }
  let U = 0;
  function fn5(p, z, X, ee) {
    const se = p.flows();
    p._fl = se;
    for (let i = 0; i < 4; i++) {
      const W = N[i];
      const ne = Math.max(0.02, p.h[i]) * D;
      W.w.scale.set(1, ne, 1);
      W.w.position.y = W.y0 + ne / 2;
      W.top.position.y = W.y0 + ne + 0.002;
      const ue = se.q[i] + (i === 0 ? se.leak : 0);
      const ae = i >= 2 ? N[i - 2] : null;
      const Me = ae ? ae.y0 + Math.max(0.02, p.h[i - 2]) * D : 0.58;
      const Ee = W.y0 - 0.16 - Me;
      const we = 0.012 + 0.016 * Math.sqrt(Math.max(0, ue) / 10);
      W.jet.visible = ue > 0.05 && Ee > 0;
      W.jet.scale.set(we, Ee, we);
      W.jet.position.set(W.x, Me + Ee / 2, 0);
      W.jet.material.map.offset.y -= z * 3;
      W.jet.material.map.repeat.set(1, Ee * 3);
    }
    for (const te of T) {
      const W = N[te.ti];
      const ne = W.y0 + k + 0.15,
        ue = W.y0 + Math.max(0.02, p.h[te.ti]) * D;
      const ae = ne - ue;
      const Me = se.in[te.ti];
      const Ee = 0.012 + 0.014 * Math.sqrt(Math.max(0, Me) / 10);
      te.j.visible = Me > 0.05;
      te.j.scale.set(Ee, ae, Ee);
      te.j.position.set(te.x, ue + ae / 2, te.z);
      te.j.material.map.offset.y -= z * 3;
      te.j.material.map.repeat.set(1, ae * 3);
    }
    O.forEach((v, i) => (v.rotation.x += z * 12 * p.v[i]));
    C.forEach((v, i) => (v.rotation.z = (i === 0 ? -1 : 1) * (p.gam[i] - 0.5) * PI));
    for (const f of i) {
      const W = Math.max(0, f.fn(p));
      f.tex.offset.x -= z * W * 1.2 * Math.min(3, Math.sqrt(ee.speed));
      f.ov.visible = ee.flows && W > 0.01;
    }
    if (X - U > 0.5) {
      U = X;
      fn4(p);
    }
  }
  return { root, pick, update: fn5, tags: r, labels, focus: a };
}

// Tennessee Eastman digital twin · scene.js
// 3D scene of the plant (three.js). It only displays the state of the plant.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const V3 = (i, e, t) => new THREE.Vector3(i, e, t);
const PI = Math.PI;
const PALETTE = { red: 0xc5050c, redDark: 0x9b0000, redDeep: 0x6e0006, white: 0xf7f6f3, grey: 0xdadfe1, ink: 0x282728 };
const MAT = {
  white: new THREE.MeshPhysicalMaterial({ color: 0xf6f5f2, roughness: 0.34, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
  inner: new THREE.MeshStandardMaterial({ color: 0xc9c3bd, roughness: 0.75, metalness: 0.1, side: THREE.BackSide }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb8bdc2, roughness: 0.32, metalness: 0.85 }),
  pipe: new THREE.MeshStandardMaterial({ color: 0xd4d7da, roughness: 0.38, metalness: 0.6 }),
  cwPipe: new THREE.MeshStandardMaterial({ color: 0x9aa6b0, roughness: 0.45, metalness: 0.5 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3d3f43, roughness: 0.55, metalness: 0.5 }),
  red: new THREE.MeshStandardMaterial({ color: PALETTE.red, roughness: 0.42, metalness: 0.15 }),
  redDark: new THREE.MeshStandardMaterial({ color: PALETTE.redDark, roughness: 0.5, metalness: 0.2 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xe7e5e1, roughness: 0.95 }),
  slab: new THREE.MeshStandardMaterial({ color: 0xd8d5d0, roughness: 0.9 }),
  grate: new THREE.MeshStandardMaterial({ color: 0x6d7075, roughness: 0.6, metalness: 0.6 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xbfd0da, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45 }),
  liquid: new THREE.MeshPhysicalMaterial({
    color: 0xc5050c,
    roughness: 0.15,
    metalness: 0,
    clearcoat: 1,
    transparent: true,
    opacity: 0.82,
    emissive: 0x3a0002,
  }),
  liquidLight: new THREE.MeshPhysicalMaterial({ color: 0xe0565b, roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.6, emissive: 0x2a0002 }),
  bubble: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, transparent: true, opacity: 0.75 }),
  struct: new THREE.MeshStandardMaterial({ color: 0x8e9297, roughness: 0.55, metalness: 0.45 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xb87a5a, roughness: 0.35, metalness: 0.85 }),
};
function mesh(i, e, x = 0, y = 0, r = 0) {
  const m = new THREE.Mesh(i, e);
  m.position.set(x, y, r);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(i, e, t, n = 32) {
  return new THREE.CylinderGeometry(i, i, e, n);
}

function makeArrowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(100, 0);
  g.lineTo(124, 16);
  g.lineTo(100, 32);
  g.lineTo(114, 32);
  g.lineTo(138, 16);
  g.lineTo(114, 0);
  g.closePath();
  g.fill();
  const canvasTexture = new THREE.CanvasTexture(c);
  canvasTexture.wrapS = canvasTexture.wrapT = THREE.RepeatWrapping;
  return canvasTexture;
}

export const arrowTexture = makeArrowTexture(),
  STREAM_COL = { gas: 0xe8343a, liquid: 0x8a0007, feed: 0xff7a7f, cw: 0x5d6d7a, steam: 0x9aa0a6, purge: 0xf29b43 };
function tubePath(pts, rad = 0.45) {
  const curvePath = new THREE.CurvePath();
  let prev = pts[0].clone();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const c = pts[i + 1];
    if (!c) {
      curvePath.add(new THREE.LineCurve3(prev, b.clone()));
      break;
    }
    const l = b.clone().sub(a);
    const c2 = c.clone().sub(b);
    const r = Math.min(rad, l.length() / 2, c2.length() / 2);
    const u = b.clone().sub(l.normalize().multiplyScalar(r));
    const f = b.clone().add(c2.normalize().multiplyScalar(r));
    if (prev.distanceTo(u) > 0.0001) curvePath.add(new THREE.LineCurve3(prev, u));
    curvePath.add(new THREE.QuadraticBezierCurve3(u, b.clone(), f));
    prev = f;
  }
  return curvePath;
}

export function buildPlant(i) {
  const root = new THREE.Group();
  i.add(root);
  const pick = {};
  const anim = [];
  const flows = [];
  const valves = [];
  const tags = [];
  const labels = [];
  const focus = {};
  function group(key, name) {
    const g = new THREE.Group();
    g.userData.pick = key;
    g.userData.name = name;
    root.add(g);
    pick[key] = g;
    return g;
  }
  function tag(A, pos, id, unit, fn, cls = '', pri = false) {
    const div = document.createElement('div');
    div.className = 'tag ' + cls;
    div.innerHTML = `<span class="t">${id}</span><span class="v">–</span><span class="u">${unit}</span>`;
    const f = new CSS2DObject(div);
    f.position.copy(pos);
    A.add(f);
    tags.push({ el: div, v: div.querySelector('.v'), fn, o: f, pri, valve: cls === 'valve' });
    return f;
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
  function pipe(pts, { r = 0.13, mat = MAT.pipe, kind = 'gas', fn = null, rad = 0.5, parent = root, key = null } = {}) {
    const curve = tubePath(
      pts.map((p) => (p.isVector3 ? p : V3(...p))),
      rad,
    );
    const len = curve.getLength();
    const segs = Math.max(8, Math.round(len * 6));
    const m = mesh(new THREE.TubeGeometry(curve, segs, r, 14, false), mat);
    if (key) m.userData.pick = key;
    parent.add(m);
    for (const u of [0, 1]) {
      const p = curve.getPointAt(u),
        t = curve.getTangentAt(u),
        f = mesh(cyl(r * 1.55, 0.08, MAT.steel, 20), MAT.steel);
      f.position.copy(p);
      f.quaternion.setFromUnitVectors(V3(0, 1, 0), t);
      parent.add(f);
    }
    if (fn) {
      const tex2 = arrowTexture.clone();
      tex2.needsUpdate = true;
      tex2.repeat.set(Math.max(1, Math.round(len / 1.4)), 1);
      const mat = new THREE.MeshBasicMaterial({ color: STREAM_COL[kind], alphaMap: tex2, transparent: true, depthWrite: false, opacity: 0.95 });
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r * 1.07, 14, false), mat);
      m.renderOrder = 2;
      m.userData.flow = true;
      if (key) m.userData.pick = key;
      parent.add(m);
      flows.push({ tex: tex2, len, fn, ov: m, mat });
    }
    return { curve, mesh: m };
  }
  function valve(parent, pos, axis, xmv, label2, xe = 'gas') {
    const g = new THREE.Group();
    g.position.copy(pos);
    const Be = mesh(new THREE.SphereGeometry(0.24, 20, 14), MAT.dark);
    g.add(Be);
    const fl1 = mesh(cyl(0.22, 0.08, MAT.steel, 20), MAT.steel);
    const fl2 = fl1.clone();
    const dir = axis === 'x' ? V3(1, 0, 0) : axis === 'z' ? V3(0, 0, 1) : V3(0, 1, 0);
    fl1.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
    fl2.quaternion.copy(fl1.quaternion);
    fl1.position.copy(dir.clone().multiplyScalar(0.27));
    fl2.position.copy(dir.clone().multiplyScalar(-0.27));
    g.add(fl1, fl2);
    const up = axis === 'y' ? V3(1, 0, 0) : V3(0, 1, 0);
    const yoke = new THREE.Group();
    yoke.quaternion.setFromUnitVectors(V3(0, 1, 0), up);
    g.add(yoke);
    yoke.add(mesh(cyl(0.035, 0.5, MAT.steel, 8), MAT.steel, 0.09, 0.45, 0));
    yoke.add(mesh(cyl(0.035, 0.5, MAT.steel, 8), MAT.steel, -0.09, 0.45, 0));
    const stem = mesh(cyl(0.025, 0.55, MAT.steel, 8), MAT.steel, 0, 0.45, 0);
    yoke.add(stem);
    const act = mesh(new THREE.SphereGeometry(0.3, 24, 12, 0, 2 * PI, 0, PI / 2), MAT.red, 0, 0.72, 0);
    act.scale.y = 0.55;
    yoke.add(act);
    const actB = mesh(cyl(0.3, 0.06, MAT.redDark, 24), MAT.redDark, 0, 0.72, 0);
    yoke.add(actB);
    const ind = mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), MAT.red, 0.16, 0.3, 0);
    yoke.add(ind);
    parent.add(g);
    const v = { g, xmv, ind, stem };
    valves.push(v);
    if (label2) {
      const Gi = up.clone().multiplyScalar(1.25);
      tag(g, Gi, label2, '%', (p) => p.valve[xmv], 'valve');
    }
    return v;
  }
  function fn(parent, x, x2, r, h, n = 4, he = 0.09) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * PI + PI / n;
      parent.add(mesh(cyl(he, h, MAT.dark, 10), MAT.dark, x + r * Math.cos(a), h / 2, x2 + r * Math.sin(a)));
      parent.add(mesh(new THREE.BoxGeometry(0.5, 0.15, 0.5), MAT.slab, x + r * Math.cos(a), 0.075, x2 + r * Math.sin(a)));
    }
  }
  function platform(parent, x, re, y, rIn, rOut, gapStart = PI * 0.15, gapLen = PI * 0.3) {
    const ring = mesh(new THREE.RingGeometry(rIn, rOut, 40, 1, gapStart + gapLen, 2 * PI - gapLen), MAT.grate);
    ring.rotation.x = -PI / 2;
    ring.position.set(x, y, re);
    ring.material.side = THREE.DoubleSide;
    parent.add(ring);
    const railR = rOut - 0.05;
    for (const st of [0.55, 1.05]) {
      const tor = mesh(new THREE.TorusGeometry(railR, 0.025, 6, 48, 2 * PI - gapLen), MAT.red);
      tor.position.set(x, y + st, re);
      tor.rotation.set(-PI / 2, 0, 0);
      tor.rotateZ(gapStart + gapLen);
      parent.add(tor);
    }
    let At = 12;
    for (let i = 0; i <= At; i++) {
      const a = gapStart + gapLen + (i / At) * (2 * PI - gapLen);
      parent.add(mesh(cyl(0.025, 1.05, MAT.red, 6), MAT.red, x + railR * Math.cos(a), y + 0.525, re - railR * Math.sin(a)));
    }
    for (let i = 0; i < 6; i++) {
      const a = gapStart + gapLen + ((i + 0.5) / 6) * (2 * PI - gapLen);
      const b = mesh(new THREE.BoxGeometry(rOut - rIn, 0.08, 0.06), MAT.dark);
      b.position.set(x + ((rIn + rOut) / 2) * Math.cos(a), y - 0.06, re - ((rIn + rOut) / 2) * Math.sin(a));
      b.rotation.y = a;
      parent.add(b);
    }
  }
  function ladder(parent, x, re, ne, ue, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, re);
    g.rotation.y = rotY;
    parent.add(g);
    const h = ue - ne;
    for (const s of [-0.22, 0.22]) g.add(mesh(cyl(0.025, h, MAT.red, 6), MAT.red, s, ne + h / 2, 0));
    for (let y = ne + 0.3; y < ue; y += 0.3) {
      const r = mesh(cyl(0.015, 0.44, MAT.steel, 6), MAT.steel, 0, y, 0);
      r.rotation.z = PI / 2;
      g.add(r);
    }
    for (let Le = ne + 2.2; Le < ue; Le += 0.9) {
      const t = mesh(new THREE.TorusGeometry(0.36, 0.012, 4, 20, PI), MAT.red, 0, Le, 0);
      t.rotation.x = PI / 2;
      t.position.z = 0;
      t.rotation.z = PI;
      g.add(t);
    }
  }
  function vessel(parent, { x, z: x2, r, y0, h, head = 0.5, cutCenter = PI / 2.6, cutLen = PI / 2 }) {
    const full = new THREE.Group();
    const cut = new THREE.Group();
    parent.add(full, cut);
    const fn = (g, ts2, tl2) => {
      const full = mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true, ts2, tl2), MAT.white, x, y0 + h / 2, x2),
        cut = mesh(new THREE.CylinderGeometry(r * 0.985, r * 0.985, h, 64, 1, true, ts2, tl2), MAT.inner, x, y0 + h / 2, x2);
      g.add(full, cut);
      const phiS = ts2 - PI / 2 + PI;
      const phiL = tl2;
      for (const wi of [true, false]) {
        const sphereGeo = new THREE.SphereGeometry(r, 64, 20, phiS, phiL, wi ? 0 : PI / 2, PI / 2),
          li = mesh(sphereGeo, MAT.white, x, wi ? y0 + h : y0, x2);
        li.scale.y = head;
        const ci = mesh(new THREE.SphereGeometry(r * 0.985, 64, 20, phiS, phiL, wi ? 0 : PI / 2, PI / 2), MAT.inner, x, wi ? y0 + h : y0, x2);
        ci.scale.y = head;
        g.add(li, ci);
      }
    };
    fn(full, 0, 2 * PI);
    const Se = cutCenter + cutLen / 2;
    const Ct = 2 * PI - cutLen;
    fn(cut, Se, Ct);
    for (const a of [Se, Se + Ct]) {
      const Ot = mesh(new THREE.BoxGeometry(0.06, h, 0.06), MAT.red, x + r * Math.sin(a), y0 + h / 2, x2 + r * Math.cos(a));
      cut.add(Ot);
    }
    for (const ot of [y0, y0 + h]) {
      const arc = mesh(new THREE.TorusGeometry(r, 0.03, 6, 64, Ct), MAT.red, x, ot, x2);
      arc.rotation.set(-PI / 2, 0, 0);
      arc.rotateZ(Se - PI / 2);
      cut.add(arc);
    }
    for (let k = 1; k < 4; k++) {
      const ring = mesh(new THREE.TorusGeometry(r + 0.02, 0.035, 6, 64), MAT.steel, x, y0 + (h * k) / 4, x2);
      ring.rotation.x = PI / 2;
      full.add(ring);
    }
    return { full, cut, top: y0 + h + r * head, bot: y0 - r * head };
  }
  function liquid(A, { x, z, r, y0, h, head = 0.5, mat = MAT.liquid }) {
    const g = new THREE.Group();
    A.add(g);
    const bot = mesh(new THREE.SphereGeometry(r * 0.96, 40, 12, 0, 2 * PI, PI / 2, PI / 2), mat, x, y0, z);
    bot.scale.y = head;
    g.add(bot);
    const bot2 = mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 1, 48), mat, x, y0, z);
    g.add(bot2);
    const ring = mesh(
      new THREE.CircleGeometry(r * 0.955, 48),
      new THREE.MeshPhysicalMaterial({ color: 0xff4a50, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.5, emissive: 0x400004 }),
      x,
      y0,
      z,
    );
    ring.rotation.x = -PI / 2;
    g.add(ring);
    return {
      g,
      set(frac) {
        const head = Math.max(0.001, Math.min(1, frac)) * h;
        bot2.scale.y = head;
        bot2.position.y = y0 + head / 2;
        ring.position.y = y0 + head + 0.003;
      },
      level: () => bot2.scale.y,
    };
  }
  function bubbles(A, n, emit, ne = MAT.bubble, ue = 0.06) {
    const instancedMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(ue, 8, 6), ne, n);
    A.add(instancedMesh);
    const he = [];
    for (let i = 0; i < n; i++) he.push({ p: emit(Math.random()), life: Math.random() });
    const d = new THREE.Object3D();
    return {
      im: instancedMesh,
      step(dt, speed, ceil, emitF = emit) {
        for (let i = 0; i < n; i++) {
          const b = he[i];
          b.p.y += dt * speed * (0.7 + (0.6 * ((i * 7919) % 13)) / 13);
          b.p.x += Math.sin(b.p.y * 6 + i) * dt * 0.08;
          if (b.p.y > ceil(b.p)) b.p = emitF(Math.random());
          d.position.copy(b.p);
          const s = 0.6 + ((i * 31) % 7) / 7;
          d.scale.setScalar(s);
          d.updateMatrix();
          instancedMesh.setMatrixAt(i, d.matrix);
        }
        instancedMesh.instanceMatrix.needsUpdate = true;
      },
    };
  }
  const ground = mesh(new THREE.PlaneGeometry(160, 110), MAT.concrete);
  ground.rotation.x = -PI / 2;
  ground.castShadow = false;
  root.add(ground);
  const grid = new THREE.GridHelper(160, 80, 0xcfcac4, 0xdcd8d3);
  grid.position.y = 0.005;
  root.add(grid);
  const mat = new THREE.MeshBasicMaterial({ color: PALETTE.red }),
    stripe = (x, Y, re, ne) => {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(re, ne), mat);
      s.rotation.x = -PI / 2;
      s.position.set(x, 0.012, Y);
      root.add(s);
    };
  stripe(-2, 11.5, 50, 0.18);
  stripe(-2, -10.5, 50, 0.18);
  stripe(-27, 0.5, 0.18, 22);
  stripe(23, 0.5, 0.18, 22);
  const pad = (A, Y, re, ne) => {
    const p = mesh(new THREE.BoxGeometry(re, 0.12, ne), MAT.slab, A, 0.06, Y);
    p.castShadow = false;
    root.add(p);
  };
  pad(-10, 0, 6, 6);
  pad(5, -3, 6, 6);
  pad(12.5, 2, 6, 5);
  pad(3.5, 5.5, 6.5, 3.2);
  pad(-24.5, -1.5, 8, 9);
  pad(19.5, 7, 7, 7);
  const rack = group('rack', 'Pipe rack');
  for (let A = -17; A <= 15; A += 4) {
    for (const Y of [-8.2, -6.6]) rack.add(mesh(new THREE.BoxGeometry(0.25, 8, 0.25), MAT.struct, A, 4, Y));
    for (const Y of [5.4, 7.2]) rack.add(mesh(new THREE.BoxGeometry(0.2, 0.2, 1.8), MAT.dark, A, Y - 0.25, -7.4));
  }
  for (const A of [5.15, 6.95]) {
    for (const Y of [-8.2, -6.6]) rack.add(mesh(new THREE.BoxGeometry(32.5, 0.18, 0.18), MAT.dark, -1, A, Y));
  }
  const E = group('ct', 'Cooling tower');
  E.add(mesh(new THREE.BoxGeometry(7, 4.2, 4.5), MAT.white, -4, 2.1, -15));
  for (let i = 0; i < 9; i++) E.add(mesh(new THREE.BoxGeometry(6.6, 0.08, 0.06), MAT.dark, -4, 0.6 + i * 0.36, -12.73));
  E.add(mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.4, 40, 1, true), MAT.red, -4, 4.9, -15));
  const fan = new THREE.Group();
  fan.position.set(-4, 5.3, -15);
  E.add(fan);
  for (let i = 0; i < 5; i++) {
    const b = mesh(new THREE.BoxGeometry(1.35, 0.03, 0.28), MAT.dark);
    b.position.x = 0.7;
    const h = new THREE.Group();
    h.rotation.y = (i * 2 * PI) / 5;
    h.add(b);
    fan.add(h);
  }
  E.add(mesh(new THREE.BoxGeometry(7.4, 0.25, 4.9), MAT.redDark, -4, 4.3, -15));
  anim.push((dt) => {
    fan.rotation.y += dt * 4;
  });
  label(E, V3(-4, 6.6, -15), 'CT-101', 'Cooling water');
  const Q = group('control', 'Control room');
  Q.add(mesh(new THREE.BoxGeometry(9, 3.6, 5.5), MAT.white, -22, 1.8, 15));
  Q.add(mesh(new THREE.BoxGeometry(9.2, 0.3, 5.7), MAT.grey || MAT.white, -22, 3.75, 15));
  Q.add(mesh(new THREE.BoxGeometry(9.06, 0.35, 5.56), MAT.red, -22, 3.45, 15));
  const M = mesh(new THREE.BoxGeometry(7.6, 1.1, 0.05), MAT.glass, -22, 2.2, 12.24);
  Q.add(M);
  Q.add(mesh(new THREE.BoxGeometry(1.2, 2.2, 0.06), MAT.dark, -18.6, 1.1, 12.23));
  label(Q, V3(-22, 4.6, 15), 'Control room', 'DCS · operator console');
  const feedRows = [
    {
      key: 'feedA',
      z: -4.5,
      name: 'A feed',
      sub: 'Stream 1 · tube trailer',
      xmv: 2,
      mi: 0,
      unit: 'kscmh',
      tagId: 'FI-1',
      fn: (c) => c.F1 / 11.2,
      kind: 'feed',
    },
    {
      key: 'feedD',
      z: -1.5,
      name: 'D feed',
      sub: 'Stream 2 · liquid bullet',
      xmv: 0,
      mi: 1,
      unit: 'kg/h',
      tagId: 'FI-2',
      fn: (c) => c.F2 / 112,
      kind: 'feed',
    },
    {
      key: 'feedE',
      z: 1.5,
      name: 'E feed',
      sub: 'Stream 3 · liquid bullet',
      xmv: 1,
      mi: 2,
      unit: 'kg/h',
      tagId: 'FI-3',
      fn: (c) => c.F3 / 98,
      kind: 'feed',
    },
  ];
  for (const f of feedRows) {
    const g = group(f.key, f.name);
    if (f.key === 'feedA') {
      const re = mesh(new THREE.BoxGeometry(6, 0.25, 2.4), MAT.dark, -25, 0.55, f.z);
      g.add(re);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const r = mesh(new THREE.CapsuleGeometry(0.34, 5, 8, 20), MAT.white, -25, 1.05 + j * 0.7, f.z - 0.75 + i * 0.75);
          r.rotation.z = PI / 2;
          g.add(r);
        }
      g.add(mesh(new THREE.BoxGeometry(0.2, 1.9, 2.4), MAT.red, -27.9, 1.3, f.z));
      g.add(mesh(new THREE.BoxGeometry(0.2, 1.9, 2.4), MAT.red, -22.1, 1.3, f.z));
      pipe(
        [
          [-22, 1.4, f.z],
          [-21, 1.4, f.z],
          [-21, 2.4, f.z],
          [-16, 2.4, f.z],
        ],
        { kind: 'feed', fn: (p) => f.fn(p.c), key: f.key, parent: g },
      );
    } else {
      const t = mesh(new THREE.CapsuleGeometry(0.85, 3.6, 10, 32), MAT.white, -25, 1.55, f.z);
      t.rotation.z = PI / 2;
      g.add(t);
      g.add(mesh(new THREE.CylinderGeometry(0.87, 0.87, 0.35, 32), MAT.red, -25, 1.55, f.z).rotateZ(PI / 2));
      for (const ne of [-26.4, -23.6]) g.add(mesh(new THREE.BoxGeometry(0.35, 0.9, 1.5), MAT.dark, ne, 0.45, f.z));
      g.add(mesh(cyl(0.22, 0.6, MAT.red, 16).rotateZ(PI / 2), MAT.red, -21.3, 0.45, f.z));
      pipe(
        [
          [-22.6, 1, f.z],
          [-21.7, 0.45, f.z],
        ],
        { r: 0.08, parent: g },
      );
      pipe(
        [
          [-21, 0.45, f.z],
          [-20.6, 0.45, f.z],
          [-20.6, 2.4, f.z],
          [-16, 2.4, f.z],
        ],
        { kind: 'feed', fn: (p) => f.fn(p.c), key: f.key, parent: g },
      );
    }
    valve(g, V3(-18.6, 2.4, f.z), 'x', f.xmv, null);
    tag(g, V3(-18.6, 3.65, f.z), f.tagId, f.unit, (p) => p.meas[f.mi]);
    label(g, V3(-25, 3.6, f.z), f.name, f.sub, f.key);
    focus[f.key] = { pos: V3(-15, 8, f.z + 10), target: V3(-22, 1.5, f.z) };
  }
  const hdr = group('header', 'Reactor feed header');
  pipe(
    [
      [-16, 2.4, -4.5],
      [-16, 2.4, -0.2],
    ],
    { r: 0.17, kind: 'feed', fn: (p) => (p.c.F1 + p.c.F2) / 125, parent: hdr, key: 'header' },
  );
  pipe(
    [
      [-16, 2.4, 1.5],
      [-16, 2.4, 0.2],
    ],
    { r: 0.17, kind: 'feed', fn: (p) => p.c.F3 / 98, parent: hdr, key: 'header' },
  );
  pipe(
    [
      [-16, 2.4, 0],
      [-11.75, 2.4, 0],
    ],
    { r: 0.22, kind: 'gas', fn: (p) => p.c.F6 / 1890, parent: hdr, key: 'header' },
  );
  hdr.add(mesh(new THREE.BoxGeometry(1.2, 2, 1), MAT.white, -13.8, 1, -2.2));
  hdr.add(mesh(new THREE.BoxGeometry(1.35, 0.15, 1.15), MAT.red, -13.8, 2.05, -2.2));
  pipe(
    [
      [-13.8, 2.4, 0],
      [-13.8, 2.4, -1.4],
      [-13.8, 1.7, -1.4],
    ],
    { r: 0.03, parent: hdr },
  );
  tag(hdr, V3(-13.8, 3, -2.2), 'AI-6 A', 'mol%', (p) => p.meas[22], 'an');
  tag(hdr, V3(-14.6, 3.3, 0), 'FI-6', 'kscmh', (p) => p.meas[5]);
  const F = group('feedC', 'A & C feed');
  F.add(mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), MAT.white, -28.5, 0.7, 9));
  F.add(mesh(new THREE.BoxGeometry(1.5, 0.12, 1.5), MAT.red, -28.5, 1.45, 9));
  F.add(mesh(new THREE.TorusGeometry(0.25, 0.04, 8, 24), MAT.red, -27.7, 1.5, 9));
  pipe(
    [
      [-27.8, 0.6, 9],
      [10.4, 0.6, 9],
      [10.4, 0.6, 2],
      [10.4, 2.6, 2],
      [11.1, 2.6, 2],
    ],
    { r: 0.18, kind: 'feed', fn: (p) => p.c.F4 / 410, key: 'feedC', parent: F },
  );
  valve(F, V3(-19, 0.6, 9), 'x', 3, null);
  tag(F, V3(-19, 1.85, 9), 'FI-4', 'kscmh', (p) => p.meas[3]);
  label(F, V3(-28.5, 2.6, 9), 'A & C feed', 'Stream 4 · C header', 'feedC');
  for (let A = -24; A <= 8; A += 4) F.add(mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), MAT.slab, A, 0.2, 9));
  focus.feedC = { pos: V3(-18, 7, 20), target: V3(-22, 0.8, 9) };
  let N = -10;
  let H = 0;
  let X = 1.7;
  let RY0 = 2;
  let CBASE = 5;
  const sg2 = group('reactor', 'R-101 Reactor');
  fn(sg2, N, H, 1.35, RY0 - 0.6, 4, 0.12);
  const rliq = vessel(sg2, { x: N, z: H, r: X, y0: RY0, h: CBASE });
  const sliq = liquid(sg2, { x: N, z: H, r: X, y0: RY0, h: CBASE });
  const curve = new THREE.Curve();
  curve.getPoint = (t) => V3(N + 1.3 * Math.cos(t * 2 * PI * 7), RY0 + 0.4 + t * 3.6, H + 1.3 * Math.sin(t * 2 * PI * 7));
  sg2.add(mesh(new THREE.TubeGeometry(curve, 420, 0.06, 8, false), MAT.copper));
  const t = mesh(new THREE.TorusGeometry(0.9, 0.06, 8, 40), MAT.steel, N, RY0 + 0.15, H);
  t.rotation.x = PI / 2;
  sg2.add(t);
  pipe(
    [
      [N - 1.75, 2.4, H],
      [N - 0.9, 2.4, H],
      [N - 0.9, RY0 + 0.15, H],
    ],
    { r: 0.09, parent: sg2 },
  );
  const shaft = new THREE.Group();
  shaft.position.set(N, 0, H);
  sg2.add(shaft);
  shaft.add(mesh(cyl(0.07, 6.3, MAT.steel, 12), MAT.steel, 0, RY0 + 3.6, 0));
  for (const A of [RY0 + 0.9, RY0 + 2.6]) {
    shaft.add(mesh(cyl(0.18, 0.25, MAT.steel, 16), MAT.steel, 0, A, 0));
    for (let i = 0; i < 4; i++) {
      const re = mesh(new THREE.BoxGeometry(0.75, 0.32, 0.05), MAT.red);
      const h = new THREE.Group();
      h.rotation.y = (i * PI) / 2;
      re.position.x = 0.45;
      h.add(re);
      h.position.y = A;
      shaft.add(h);
    }
  }
  sg2.add(mesh(cyl(0.5, 0.35, MAT.dark, 32), MAT.dark, N, rliq.top + 0.2, H));
  sg2.add(mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), MAT.red, N, rliq.top + 0.7, H));
  sg2.add(mesh(cyl(0.38, 1.1, MAT.white, 28), MAT.white, N, rliq.top + 1.6, H));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * PI;
    sg2.add(mesh(new THREE.BoxGeometry(0.04, 0.9, 0.1), MAT.steel, N + 0.4 * Math.cos(a), rliq.top + 1.6, H + 0.4 * Math.sin(a)).rotateY(-a));
  }
  sg2.add(mesh(cyl(0.3, 0.08, MAT.red, 20), MAT.red, N, rliq.top + 2.2, H));
  sg2.add(mesh(cyl(0.22, 0.6, MAT.white, 20), MAT.white, N + 0.6, rliq.top - 0.1, H));
  platform(sg2, N, H, RY0 + CBASE - 0.2, X + 0.05, X + 1);
  ladder(sg2, N - X - 0.75, H - 0.9, 0, RY0 + CBASE + 0.8, PI / 2);
  pipe(
    [
      [N + 0.6, rliq.top + 0.2, H],
      [N + 0.6, 9.6, H],
      [N + 0.6, 9.6, -3],
      [-5.2, 9.6, -3],
      [-5.2, 6.75, -3],
    ],
    { r: 0.24, kind: 'gas', fn: (p) => p.c.F7 / 1490, key: 'reactor', parent: sg2 },
  );
  pipe(
    [
      [-9.2, 5.15, -7.8],
      [-9.2, 5.15, -3.2],
      [-9.2, 2.6, -3.2],
      [-9.2, 2.6, -1.45],
    ],
    { r: 0.12, mat: MAT.cwPipe, kind: 'cw', fn: (p) => p.valve[9] / 41, key: 'reactor', parent: sg2 },
  );
  pipe(
    [
      [-10.9, 5.9, -1.45],
      [-10.9, 5.9, -3.2],
      [-10.9, 5.15, -3.2],
      [-10.9, 5.15, -7],
    ],
    { r: 0.12, mat: MAT.cwPipe, kind: 'cw', fn: (p) => p.valve[9] / 41, key: 'reactor', parent: sg2 },
  );
  valve(sg2, V3(-9.2, 4, -3.2), 'y', 9, 'XMV10');
  tag(sg2, V3(N - 2.4, 6.6, H + 1), 'PI-7', 'kPa', (p) => p.meas[6], '', true);
  tag(sg2, V3(N - 2.4, 4.4, H + 1), 'LI-8', '%', (p) => p.meas[7], '', true);
  tag(sg2, V3(N - 2.4, 2.6, H + 1.4), 'TI-9', '°C', (p) => p.meas[8], '', true);
  tag(sg2, V3(-10.9, 7, -3.3), 'TI-21', '°C', (p) => p.meas[20]);
  label(sg2, V3(N, rliq.top + 3.1, H), 'R-101 Reactor', 'A+C+D→G · A+C+E→H', 'reactor');
  focus.reactor = { pos: V3(N + 6, 8.5, H + 11), target: V3(N, 4.6, H) };
  let rBub = bubbles(sg2, 160, () => {
      const a = Math.random() * 2 * PI;
      const Y = Math.sqrt(Math.random()) * 1.3;
      return V3(N + Y * Math.cos(a), RY0 + 0.15, H + Y * Math.sin(a));
    }),
    Oe = -3;
  let Ne = 6;
  let ut = -3;
  let et = 5;
  let ft = 0.72;
  const q = group('condenser', 'E-101 Condenser');
  const eShell = new THREE.Group();
  q.add(eShell);
  const shellFull = mesh(new THREE.CylinderGeometry(ft, ft, et, 48, 1, true), MAT.white, Oe, Ne, ut);
  shellFull.rotation.z = PI / 2;
  const shellCut = new THREE.Group();
  const sc1 = mesh(new THREE.CylinderGeometry(ft, ft, et, 48, 1, true, PI * 0.5, PI * 1.5), MAT.white, Oe, Ne, ut);
  sc1.rotation.z = PI / 2;
  const sc2 = mesh(new THREE.CylinderGeometry(ft * 0.98, ft * 0.98, et, 48, 1, true, PI * 0.5, PI * 1.5), MAT.inner, Oe, Ne, ut);
  sc2.rotation.z = PI / 2;
  shellCut.add(sc1, sc2);
  eShell.add(shellFull, shellCut);
  for (const A of [-1, 1]) {
    const Y = mesh(new THREE.SphereGeometry(ft, 32, 12, 0, 2 * PI, 0, PI / 2), MAT.white, Oe + (A * et) / 2, Ne, ut);
    Y.rotation.z = (-A * PI) / 2;
    Y.scale.y = 0.6;
    q.add(Y);
    q.add(mesh(cyl(ft + 0.08, 0.12, MAT.red, 40).rotateZ(PI / 2), MAT.red, Oe + (A * et) / 2, Ne, ut));
  }
  const tubes = new THREE.InstancedMesh(cyl(0.045, et - 0.1, MAT.steel, 8), MAT.steel, 37);
  q.add(tubes);
  {
    const d = new THREE.Object3D();
    let k = 0;
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        if (!(k >= 37 || i * i + j * j > 10)) {
          d.position.set(Oe, Ne + i * 0.16, ut + j * 0.16);
          d.rotation.set(0, 0, PI / 2);
          d.updateMatrix();
          tubes.setMatrixAt(k++, d.matrix);
        }
      }
    tubes.count = k;
  }
  const eLiq = mesh(new THREE.BoxGeometry(et - 0.2, 0.18, ft * 1.1), MAT.liquidLight, Oe, Ne - ft + 0.18, ut);
  q.add(eLiq);
  for (const A of [-1.6, 1.6]) {
    for (const Y of [-0.6, 0.6]) q.add(mesh(new THREE.BoxGeometry(0.18, Ne - 0.5, 0.18), MAT.struct, Oe + A, (Ne - 0.5) / 2, ut + Y));
  }
  for (const A of [-1.6, 1.6]) q.add(mesh(new THREE.BoxGeometry(0.4, 0.4, 1.6), MAT.dark, Oe + A, Ne - ft + 0.05, ut));
  q.add(mesh(new THREE.BoxGeometry(3.6, 0.15, 1.5), MAT.grate, Oe, Ne - 0.9, ut));
  pipe(
    [
      [-0.6, 5.45, -3],
      [3.25, 5.45, -3],
    ],
    { r: 0.22, kind: 'gas', fn: (p) => p.c.F7 / 1490, key: 'condenser', parent: q },
  );
  pipe(
    [
      [-1.3, 5.15, -7.8],
      [-1.3, 5.15, -4.6],
      [-1.3, 6.3, -4.6],
      [-1.3, 6.3, -3.6],
    ],
    { r: 0.1, mat: MAT.cwPipe, kind: 'cw', fn: (p) => p.valve[10] / 18, key: 'condenser', parent: q },
  );
  pipe(
    [
      [-4.7, 6.3, -3.6],
      [-4.7, 6.3, -4.6],
      [-4.7, 5.15, -4.6],
      [-4.7, 5.15, -7],
    ],
    { r: 0.1, mat: MAT.cwPipe, kind: 'cw', fn: (p) => p.valve[10] / 18, key: 'condenser', parent: q },
  );
  valve(q, V3(-1.3, 5.15, -5.9), 'z', 10, 'XMV11');
  tag(q, V3(-4.7, 7.2, -4.6), 'TI-22', '°C', (p) => p.meas[21]);
  label(q, V3(Oe, Ne + 1.6, ut), 'E-101 Condenser', 'shell & tube', 'condenser');
  focus.condenser = { pos: V3(Oe + 3, 9.5, ut + 8), target: V3(Oe, Ne, ut) };
  const drops = bubbles(
    q,
    40,
    () => V3(Oe - et / 2 + 0.3 + Math.random() * (et - 0.6), Ne + 0.35, ut + (Math.random() - 0.5) * 0.7),
    MAT.liquidLight,
    0.035,
  );
  let K = 5;
  let ce = -3;
  let ge = 1.8;
  let SY0 = 1.9;
  let CBASE2 = 5.4;
  const sg22 = group('separator', 'V-101 Separator');
  fn(sg22, K, ce, 1.4, SY0 - 0.7, 4, 0.12);
  const qe = vessel(sg22, { x: K, z: ce, r: ge, y0: SY0, h: CBASE2, cutCenter: PI / 2.2 });
  const cliq = liquid(sg22, { x: K, z: ce, r: ge, y0: SY0, h: CBASE2 }),
    Pe = mesh(
      new THREE.CylinderGeometry(ge * 0.95, ge * 0.95, 0.3, 40),
      new THREE.MeshStandardMaterial({ color: 0xa9adb2, roughness: 0.9, wireframe: true }),
      K,
      SY0 + CBASE2 - 0.4,
      ce,
    );
  sg22.add(Pe);
  sg22.add(mesh(new THREE.BoxGeometry(0.1, 1, 1.2), MAT.steel, K - ge + 0.5, 5.3, ce));
  platform(sg22, K, ce, SY0 + CBASE2 - 0.1, ge + 0.05, ge + 1, PI * 0.1, PI * 0.35);
  ladder(sg22, K + ge + 0.75, ce - 0.9, 0, SY0 + CBASE2 + 0.9, -PI / 2);
  pipe(
    [
      [K, qe.top, ce],
      [K, 9.3, ce],
      [K, 9.3, 5.5],
      [K, 2.05, 5.5],
    ],
    { r: 0.24, kind: 'gas', fn: (p) => p.c.Fcomp / 1335, key: 'separator', parent: sg22, rad: 0.6 },
  );
  tag(sg22, V3(K - 2.7, 6.8, ce + 1), 'PI-13', 'kPa', (p) => p.meas[12], '', true);
  tag(sg22, V3(K - 2.7, 4.6, ce + 1), 'LI-12', '%', (p) => p.meas[11], '', true);
  tag(sg22, V3(K - 2.7, 2.6, ce + 1.4), 'TI-11', '°C', (p) => p.meas[10]);
  label(sg22, V3(K, qe.top + 1.6, ce), 'V-101 Separator', 'vapour / liquid', 'separator');
  focus.separator = { pos: V3(K + 7, 8, ce + 11), target: V3(K, 4.5, ce) };
  const group2 = new THREE.Group();
  sg22.add(group2);
  pipe(
    [
      [K, qe.bot, ce],
      [K, 0.45, ce],
      [7.2, 0.45, ce],
      [7.2, 0.45, -1],
      [7.5, 0.45, -1],
    ],
    { r: 0.12, kind: 'liquid', fn: (p) => p.c.Q10 / 29, key: 'separator', parent: sg22 },
  );
  const pumpG = (A, x, re, rotY, key) => {
    const g = new THREE.Group();
    g.position.set(x, 0, re);
    g.rotation.y = rotY;
    A.add(g);
    g.add(mesh(new THREE.BoxGeometry(1.8, 0.18, 0.7), MAT.dark, 0.5, 0.09, 0));
    g.add(mesh(cyl(0.32, 0.25, MAT.redDark, 24).rotateX(PI / 2), MAT.redDark, 0, 0.45, 0));
    g.add(mesh(cyl(0.24, 0.8, MAT.red, 20).rotateZ(PI / 2), MAT.red, 0.85, 0.42, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * PI;
      g.add(mesh(new THREE.BoxGeometry(0.75, 0.03, 0.03), MAT.redDark, 0.85, 0.42 + 0.25 * Math.cos(a), 0.25 * Math.sin(a)));
    }
    const cpl = mesh(cyl(0.1, 0.18, MAT.steel, 12).rotateZ(PI / 2), MAT.steel, 0.35, 0.42, 0);
    g.add(cpl);
    const fanCap = new THREE.Group();
    fanCap.position.set(1.28, 0.42, 0);
    g.add(fanCap);
    for (let i = 0; i < 4; i++) {
      const b = mesh(new THREE.BoxGeometry(0.02, 0.36, 0.06), MAT.steel);
      b.rotation.x = (i * PI) / 4;
      fanCap.add(b);
    }
    if (key) g.traverse((obj) => (obj.userData.pick = key));
    return { g, spin: fanCap, cpl };
  };
  const P102 = pumpG(sg22, 7.6, -1, 0, 'separator');
  pipe(
    [
      [7.9, 0.8, -1],
      [8, 0.8, -1],
      [8, 7.6, -1],
      [8, 7.6, 2],
      [11.05, 7.6, 2],
    ],
    { r: 0.12, kind: 'liquid', fn: (p) => p.c.Q10 / 29, key: 'separator', parent: sg22 },
  );
  valve(sg22, V3(8, 4, -1), 'y', 6, 'XMV7');
  tag(sg22, V3(8.9, 5.4, -1), 'FI-14', 'm³/h', (p) => p.meas[13]);
  label(sg22, V3(7.8, 1.6, -1), 'P-102', '', 'separator');
  const Me = group('compressor', 'K-101 Recycle compressor');
  Me.add(mesh(new THREE.BoxGeometry(6, 0.3, 2.4), MAT.dark, 3.2, 0.15, 5.5));
  const casing = mesh(cyl(0.75, 1.5, MAT.white, 40).rotateZ(PI / 2), MAT.white, 5, 1.3, 5.5);
  Me.add(casing);
  Me.add(mesh(new THREE.TorusGeometry(0.75, 0.25, 16, 40), MAT.white, 4.6, 1.3, 5.5).rotateY(PI / 2));
  Me.add(mesh(cyl(0.78, 0.12, MAT.red, 40).rotateZ(PI / 2), MAT.red, 5.78, 1.3, 5.5));
  Me.add(mesh(cyl(0.3, 0.75, MAT.white, 24), MAT.white, 5, 1.85, 5.5));
  Me.add(mesh(cyl(0.25, 0.9, MAT.white, 24).rotateX(PI / 2), MAT.white, 5, 1, 6.3));
  const _t = mesh(new THREE.BoxGeometry(0.9, 0.7, 0.8), MAT.red, 3.7, 1.25, 5.5);
  Me.add(_t);
  const shaftK = mesh(cyl(0.08, 0.95, MAT.steel, 12).rotateZ(PI / 2), MAT.steel, 3.7, 1.25, 5.5);
  Me.add(shaftK);
  Me.add(mesh(new THREE.BoxGeometry(2.4, 1.4, 1.4), MAT.white, 2, 1, 5.5));
  for (let i = 0; i < 10; i++) Me.add(mesh(new THREE.BoxGeometry(2.2, 0.04, 1.5), MAT.steel, 2, 0.45 + i * 0.12, 5.5));
  const motFan = new THREE.Group();
  motFan.position.set(0.7, 1, 5.5);
  Me.add(motFan);
  Me.add(mesh(cyl(0.6, 0.15, MAT.redDark, 30).rotateZ(PI / 2), MAT.redDark, 0.72, 1, 5.5));
  for (let i = 0; i < 6; i++) {
    const b = mesh(new THREE.BoxGeometry(0.03, 1, 0.12), MAT.steel);
    b.rotation.x = (i * PI) / 6;
    motFan.add(b);
  }
  pipe(
    [
      [5, 1, 6.75],
      [5, 1, 7.6],
      [-14.5, 1, 7.6],
      [-14.5, 1, 0.45],
      [-14.5, 2.2, 0.45],
    ],
    { r: 0.22, kind: 'gas', fn: (p) => p.c.F8 / 1200, key: 'compressor', parent: Me, rad: 0.6 },
  );
  pipe(
    [
      [3.4, 1, 7.6],
      [3.4, 3.7, 7.6],
      [5, 3.7, 7.6],
      [5, 3.7, 5.5],
    ],
    { r: 0.12, kind: 'gas', fn: (p) => (p.c.Fcomp - p.c.F8) / 150, key: 'compressor', parent: Me },
  );
  valve(Me, V3(4.2, 3.7, 7.6), 'x', 4, 'XMV5');
  tag(Me, V3(1.2, 2.6, 5.5), 'JI-20', 'kW', (p) => p.meas[19], '', true);
  tag(Me, V3(-2, 2, 7.6), 'FI-5', 'kscmh', (p) => p.meas[4]);
  label(Me, V3(3.2, 3.3, 4.2), 'K-101 Compressor', 'recycle gas', 'compressor');
  focus.compressor = { pos: V3(9, 5.5, 13), target: V3(3.4, 1.2, 5.5) };
  anim.push((dt, p) => {
    const w = p.c.W / 346;
    shaftK.rotation.x += dt * 25 * w;
    motFan.rotation.x += dt * 25 * w;
  });
  const Fe = group('purge', 'Purge & flare');
  pipe(
    [
      [K, 9.3, ce],
      [14.3, 9.3, ce],
      [14.3, 9.3, -11],
      [14.3, 1.8, -11],
      [15.55, 1.8, -11],
    ],
    { r: 0.1, kind: 'purge', fn: (p) => p.c.F9 / 15, key: 'purge', parent: Fe },
  );
  valve(Fe, V3(9.5, 9.3, ce), 'x', 5, 'XMV6');
  tag(Fe, V3(11.5, 10.5, ce), 'FI-10', 'kscmh', (p) => p.meas[9], '', true);
  Fe.add(mesh(new THREE.BoxGeometry(1, 1.6, 0.9), MAT.white, 12.3, 0.8, -4.9));
  Fe.add(mesh(new THREE.BoxGeometry(1.1, 0.12, 1), MAT.red, 12.3, 1.66, -4.9));
  tag(Fe, V3(12.3, 2.4, -4.9), 'AI-9 B', 'mol%', (p) => p.meas[29], 'an');
  let oe = 16;
  let ve = -11;
  Fe.add(mesh(cyl(1, 0.4, MAT.slab, 24), MAT.slab, oe, 0.2, ve));
  Fe.add(mesh(new THREE.CylinderGeometry(0.32, 0.45, 17, 24), MAT.white, oe, 8.9, ve));
  for (let i = 2; i < 17; i += 3) Fe.add(mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 24), MAT.red, oe, i, ve));
  Fe.add(mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.7, 24), MAT.dark, oe, 17.6, ve));
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3 + 0.4;
    const top = V3(oe, 14, ve);
    const bot = V3(oe + 8 * Math.cos(a), 0, ve + 8 * Math.sin(a));
    const len = top.distanceTo(bot),
      w = mesh(cyl(0.015, len, MAT.dark, 4), MAT.dark);
    w.position.copy(top).add(bot).multiplyScalar(0.5);
    w.quaternion.setFromUnitVectors(V3(0, 1, 0), top.clone().sub(bot).normalize());
    Fe.add(w);
  }
  const flame = new THREE.Group();
  flame.position.set(oe, 18, ve);
  Fe.add(flame);
  const fOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 2.4, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff7b2e, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
  );
  const fInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 1.5, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  fOuter.position.y = 1.2;
  fInner.position.y = 0.75;
  flame.add(fOuter, fInner);
  const fLight = new THREE.PointLight(0xff7733, 6, 14, 2);
  fLight.position.set(0, 1, 0);
  flame.add(fLight);
  label(Fe, V3(oe, 21.5, ve), 'Flare', 'purge (stream 9)', 'purge');
  focus.purge = { pos: V3(25, 14, 6), target: V3(14, 10, -9) };
  anim.push((dt, p, t) => {
    const f = Math.max(0, p.c.F9 / 15);
    const s = 0.25 + 0.75 * Math.min(2, f);
    flame.visible = f > 0.02;
    const xe = 1 + 0.12 * Math.sin(t * 23) + 0.08 * Math.sin(t * 37);
    flame.scale.set(s * xe, s * (1 + 0.1 * Math.sin(t * 17)), s * xe);
    fLight.intensity = 5 * s;
  });
  let Mt = 12;
  let nt = 2;
  let Zt = 0.95;
  let CY0 = 2;
  let fr = 10;
  const Lt = group('stripper', 'C-101 Stripper');
  Lt.add(mesh(new THREE.CylinderGeometry(1.05, 1.25, CY0 - 0.5, 32), MAT.white, Mt, (CY0 - 0.5) / 2, nt));
  const ni = vessel(Lt, { x: Mt, z: nt, r: Zt, y0: CY0, h: fr, cutCenter: PI / 2.3, cutLen: PI * 0.62 });
  const na = liquid(Lt, { x: Mt, z: nt, r: Zt, y0: CY0, h: 2 }),
    ia = [];
  for (let i = 0; i < 8; i++) {
    const Y = CY0 + 2.6 + i * 0.95;
    Lt.add(mesh(new THREE.CylinderGeometry(Zt * 0.97, Zt * 0.97, 0.04, 40), MAT.steel, Mt, Y, nt));
    Lt.add(mesh(new THREE.BoxGeometry(0.04, 0.6, Zt * 1.3), MAT.steel, Mt + (i % 2 ? 0.55 : -0.55), Y - 0.3, nt));
    const re = mesh(new THREE.CylinderGeometry(Zt * 0.94, Zt * 0.94, 0.07, 40), MAT.liquidLight, Mt, Y + 0.055, nt);
    Lt.add(re);
    ia.push(re);
  }
  platform(Lt, Mt, nt, CY0 + 5.6, Zt + 0.05, Zt + 0.9, PI * 0.05, PI * 0.4);
  platform(Lt, Mt, nt, CY0 + fr - 0.2, Zt + 0.05, Zt + 0.9, PI * 0.05, PI * 0.4);
  ladder(Lt, Mt + Zt + 0.65, nt - 0.7, 0, CY0 + fr + 0.9, -PI / 2);
  const ra = mesh(new THREE.CapsuleGeometry(0.5, 1.6, 8, 24), MAT.white, 14.4, 1.25, nt);
  ra.rotation.z = PI / 2;
  Lt.add(ra);
  Lt.add(mesh(cyl(0.52, 0.12, MAT.red, 30).rotateZ(PI / 2), MAT.red, 14.4, 1.25, nt));
  for (const A of [13.8, 15]) Lt.add(mesh(new THREE.BoxGeometry(0.3, 0.75, 0.8), MAT.dark, A, 0.37, nt));
  pipe(
    [
      [Mt + 0.9, 2.3, nt],
      [13.7, 2.3, nt],
      [13.7, 1.7, nt],
    ],
    { r: 0.1, parent: Lt },
  );
  pipe(
    [
      [15.1, 1.7, nt],
      [15.1, 2.9, nt],
      [Mt + 0.9, 2.9, nt],
    ],
    { r: 0.1, kind: 'gas', fn: (p) => p.c.steam / 200, key: 'stripper', parent: Lt },
  );
  pipe(
    [
      [20.5, 1.25, 0.4],
      [16.1, 1.25, 0.4],
      [16.1, 1.25, nt],
      [15.4, 1.25, nt],
    ],
    { r: 0.1, kind: 'steam', fn: (p) => p.c.steam / 200, key: 'stripper', parent: Lt },
  );
  valve(Lt, V3(18, 1.25, 0.4), 'x', 8, 'XMV9');
  tag(Lt, V3(18, 3.6, 0.4), 'FI-19', 'kg/h', (p) => p.meas[18]);
  label(Lt, V3(20.8, 2.2, 0.4), 'Steam', 'LP header');
  pipe(
    [
      [Mt, ni.top, nt],
      [Mt, 13.4, nt],
      [Mt, 13.4, -7.4],
      [Mt, 7.45, -7.4],
      [-15.3, 7.45, -7.4],
      [-15.3, 7.45, 0],
      [-15.3, 2.6, 0],
    ],
    { r: 0.18, kind: 'gas', fn: (p) => p.c.F5.reduce((s, x) => s + x, 0) / 470, key: 'stripper', parent: Lt, rad: 0.7 },
  );
  pipe(
    [
      [Mt, ni.bot, nt],
      [Mt, 0.45, nt],
      [Mt, 0.45, 4.5],
      [13.3, 0.45, 4.5],
    ],
    { r: 0.12, kind: 'liquid', fn: (p) => p.c.Q11 / 23, key: 'product', parent: Lt },
  );
  const P101 = pumpG(Lt, 13.4, 4.5, 0, 'product');
  pipe(
    [
      [13.7, 0.8, 4.5],
      [16.2, 0.8, 4.5],
      [16.2, 5.3, 4.5],
      [16.2, 5.3, 7],
      [17.1, 5.3, 7],
    ],
    { r: 0.12, kind: 'liquid', fn: (p) => p.c.Q11 / 23, key: 'product', parent: Lt },
  );
  valve(Lt, V3(16.2, 2.6, 4.5), 'y', 7, 'XMV8');
  tag(Lt, V3(Mt - 2, CY0 + fr - 0.6, nt + 0.6), 'PI-16', 'kPa', (p) => p.meas[15]);
  tag(Lt, V3(Mt - 2, CY0 + 3.6, nt + 0.6), 'TI-18', '°C', (p) => p.meas[17], '', true);
  tag(Lt, V3(Mt - 2, CY0 + 1, nt + 0.9), 'LI-15', '%', (p) => p.meas[14], '', true);
  tag(Lt, V3(17.1, 3.4, 4.5), 'FI-17', 'm³/h', (p) => p.meas[16], '', true);
  label(Lt, V3(Mt, ni.top + 1.9, nt), 'C-101 Stripper', '8 sieve trays', 'stripper');
  focus.stripper = { pos: V3(Mt + 7, 9, nt + 11), target: V3(Mt, 6, nt) };
  const cBub = bubbles(Lt, 90, () => V3(Mt + (Math.random() - 0.5) * 1.3, CY0 + 2.2, nt + (Math.random() - 0.5) * 1.3), MAT.bubble, 0.05),
    Dn = group('product', 'T-201 Product tank');
  let Bi = 20;
  let Hi = 7.5;
  let Mi = 2.4;
  let Vi = 4.6;
  Dn.add(mesh(new THREE.CylinderGeometry(Mi, Mi, Vi, 48, 1, true, PI * 0.35, PI * 1.55), MAT.white, Bi, Vi / 2 + 0.12, Hi));
  Dn.add(mesh(new THREE.CylinderGeometry(Mi * 0.985, Mi * 0.985, Vi, 48, 1, true, PI * 0.35, PI * 1.55), MAT.inner, Bi, Vi / 2 + 0.12, Hi));
  Dn.add(mesh(new THREE.ConeGeometry(Mi + 0.1, 0.8, 48, 1, false, PI * 0.35, PI * 1.55), MAT.white, Bi, Vi + 0.52, Hi));
  for (const A of [1, 2.6])
    Dn.add(mesh(new THREE.CylinderGeometry(Mi + 0.02, Mi + 0.02, 0.28, 48, 1, true, PI * 0.35, PI * 1.55), MAT.red, Bi, A, Hi));
  const tliq = liquid(Dn, { x: Bi, z: Hi, r: Mi, y0: 0.15, h: Vi, head: 0.001 });
  Dn.add(mesh(new THREE.BoxGeometry(1, 1.6, 0.9), MAT.white, 17.2, 0.8, 9.6));
  Dn.add(mesh(new THREE.BoxGeometry(1.1, 0.12, 1), MAT.red, 17.2, 1.66, 9.6));
  tag(Dn, V3(17.2, 2.5, 9.6), 'AI-11 G', 'mol%', (p) => p.meas[39], 'an');
  tag(Dn, V3(17.2, 3.25, 9.6), 'AI-11 H', 'mol%', (p) => p.meas[40], 'an');
  label(Dn, V3(Bi, Vi + 1.9, Hi), 'T-201 Product', 'G / H', 'product');
  focus.product = { pos: V3(27, 8, 17), target: V3(18, 2, 6) };
  let P = 0.45;
  const object3D = new THREE.Object3D();
  function update(p, dt, t, opts) {
    const c = p.c;
    sliq.set(0.04 + (0.86 * Math.max(0, c.levR)) / 100);
    cliq.set(0.04 + (0.86 * Math.max(0, c.levS)) / 100);
    na.set(0.04 + (0.92 * Math.max(0, c.levC)) / 100);
    P += (c.Q11 / 1500) * dt * (opts.speed / 3600);
    if (P > 0.9) P = 0.25;
    tliq.set(P);
    eLiq.scale.y = 0.5 + Math.min(2, c.Lcond / 250);
    shaft.rotation.y += (dt * 6 * p.valve[11]) / 50;
    rBub.step(dt, ((0.9 * c.F6) / 1890) * 1, () => RY0 + sliq.level());
    drops.step(
      -dt,
      (0.7 * c.Lcond) / 250,
      () => 1000000000,
      (r) => V3(Oe - et / 2 + 0.3 + r * (et - 0.6), Ne + 0.35, ut + (Math.random() - 0.5) * 0.7),
    );
    cBub.step(dt, (1.2 * (c.F4 + c.steam)) / 600, () => CY0 + fr - 0.2);
    ia.forEach((v, i) => {
      v.scale.y = 0.5 + Math.min(2, c.Q10 / 29);
    });
    P101.spin.rotation.x += (dt * 20 * c.Q11) / 23;
    P102.spin.rotation.x += (dt * 20 * c.Q10) / 29;
    for (const f of flows) {
      const v = Math.max(0, f.fn(p)) * Math.min(4, 0.6 + 0.4 * Math.log10(1 + opts.speed));
      f.tex.offset.x -= dt * v * 0.75;
      f.ov.visible = opts.flows && v > 0.003;
    }
    for (const v of valves) {
      const Be = p.valve[v.xmv] / 100;
      v.ind.position.y = 0.18 + 0.32 * Be;
      v.stem.position.y = 0.35 + 0.2 * Be;
    }
    for (const a of anim) a(dt, p, t);
    for (const k of Object.values(cutParts)) {
      k.full.visible = !opts.cutaway;
      k.cut.visible = opts.cutaway;
    }
    shellFull.visible = !opts.cutaway;
    shellCut.visible = opts.cutaway;
  }
  const GEOH = (r, h) => Math.PI * r * r * h;
  drops.step = ((A) => (dt, speed) => {
    const n = drops.im.count;
    const d = new THREE.Object3D();
    if (!drops._p)
      drops._p = Array.from({ length: n }, () =>
        V3(Oe - et / 2 + 0.3 + Math.random() * (et - 0.6), Ne - Math.random() * 0.5, ut + (Math.random() - 0.5) * 0.8),
      );
    for (let i = 0; i < n; i++) {
      const b = drops._p[i];
      b.y -= Math.abs(dt) * (0.3 + speed);
      if (b.y < Ne - ft + 0.25) {
        b.y = Ne + 0.3;
        b.x = Oe - et / 2 + 0.3 + Math.random() * (et - 0.6);
      }
      d.position.copy(b);
      d.updateMatrix();
      drops.im.setMatrixAt(i, d.matrix);
    }
    drops.im.instanceMatrix.needsUpdate = true;
  })(drops.step);
  const cutParts = { r: rliq, s: qe, c: ni };
  return { root, pick, update, tags, labels, focus, flows };
}

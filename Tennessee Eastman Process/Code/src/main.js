// Tennessee Eastman digital twin · main.js
// Entry point: renderer, panels, faceplates, inspector, trends, forecast, equations panel and simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import katex from 'katex';
import { Plant, XMV, IDV, COMP, MW, MEAS, K, psat } from './sim.js';
import { buildPlant, STREAM_COL } from './scene.js';
import { init_default } from './init.js';
import { Twin } from './twin.js';
import { initLabs } from './labs.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const plant = new Plant(init_default);
window.__plant = plant;
const BASE = new Plant(init_default);
const baseM = BASE.meas.slice();
const twin = new Twin(BASE);
plant.hooks.push((p, dt) => twin.step(p, dt));
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
$('viewport').appendChild(renderer.domElement);
const css = new CSS2DRenderer();
css.setSize(innerWidth, innerHeight);
Object.assign(css.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 2, clipPath: 'inset(0 var(--rw) 0 0)' });
document.body.appendChild(css.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4f3f0);
scene.fog = new THREE.Fog(0xf4f3f0, 70, 140);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c8, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(-18, 34, 22);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 30, bottom: -30, near: 1, far: 100 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 4;
controls.maxDistance = 110;
const plant3d = buildPlant(scene);
plant3d.focus.overview = { pos: new THREE.Vector3(-6, 27, 50), target: new THREE.Vector3(-3, 2.5, -1) };
plant3d.focus.feeds = { pos: new THREE.Vector3(-12, 10, 16), target: new THREE.Vector3(-22, 1.5, 0) };
for (const [k, f] of Object.entries(plant3d.focus)) {
  if (k !== 'overview') f.pos.sub(f.target).multiplyScalar(1.45).add(f.target);
}
camera.position.copy(plant3d.focus.overview.pos);
controls.target.copy(plant3d.focus.overview.target);
function viewOffset() {
  const i = innerWidth > 820 ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lw')) : 0,
    e = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rw'));
  camera.setViewOffset(innerWidth, innerHeight, (-(i - e) / 2) * 0.9, 0, innerWidth, innerHeight);
}

viewOffset();
const insetCam = new THREE.PerspectiveCamera(38, 1.6, 0.1, 200);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  css.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  viewOffset();
  camera.updateProjectionMatrix();
  drawTrend();
});
const ui = { run: true, speed: 60, pick: null, opts: { flows: true, cutaway: true, speed: 60 }, spin: false, fly: null, lastEvents: -1 };
function flyTo(key) {
  const f = plant3d.focus[key];
  if (f) {
    ui.fly = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: f.pos.clone(), t1: f.target.clone() };
    document.querySelectorAll('.sb-views button').forEach((b) => b.classList.toggle('on', b.dataset.view === key));
  }
}

document.querySelectorAll('.sb-views button').forEach((b) =>
  b.addEventListener('click', () => {
    flyTo(b.dataset.view);
    if (b.dataset.view !== 'overview' && b.dataset.view !== 'feeds') {
      select(b.dataset.view);
    } else {
      select(null);
    }
  }),
);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pickables = Object.values(plant3d.pick);
function pickAt(i) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((i.clientX - r.left) / r.width) * 2 - 1, -((i.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickables, true);
  for (const h of hits) {
    let object = h.object;
    for (; object && !object.userData.pick;) object = object.parent;
    if (object && object.visible !== false) return object.userData.pick;
  }
  return null;
}

let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const k = pickAt(e);
  select(k && k !== 'rack' ? k : null);
});
renderer.domElement.addEventListener('dblclick', (e) => {
  const k = pickAt(e);
  if (k && plant3d.focus[k]) flyTo(k);
});
let hoverT = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (now - hoverT < 60) return;
  hoverT = now;
  const k = pickAt(e);
  const tip = $('hoverTip');
  if (k && plant3d.pick[k]) {
    tip.hidden = false;
    tip.textContent = plant3d.pick[k].userData.name;
    tip.style.left = e.clientX + 'px';
    tip.style.top = e.clientY + 'px';
    renderer.domElement.style.cursor = 'pointer';
  } else {
    tip.hidden = true;
    renderer.domElement.style.cursor = '';
  }
});
renderer.domElement.addEventListener('pointerleave', () => {
  $('hoverTip').hidden = true;
});
document.addEventListener('click', (e) => {
  const target = e.target.closest('.eqlabel');
  if (target && target.dataset.key) {
    select(target.dataset.key);
    flyTo(target.dataset.key);
  }
});
function select(k) {
  ui.pick = k;
  document.querySelectorAll('.eqlabel').forEach((el) => el.classList.toggle('sel', !!k && el.dataset.key === k));
  const card = document.querySelector('.insetcard');
  card.hidden = !k || !plant3d.focus[k];
  if (k && plant3d.pick[k]) $('inspTitle').textContent = plant3d.pick[k].userData.name;
  renderInspector(true);
}

document.querySelectorAll('.ptabs').forEach((nav) =>
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const g = nav.dataset.group;
    nav.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll(`.tabpage[data-group="${g}"]`).forEach((p) => (p.hidden = p.dataset.page !== b.dataset.tab));
    if (g === 'charts') renderCharts(true);
    if (g === 'lab') labs.draw(b.dataset.tab);
  }),
);
const SPS = [
  [7, 'Production rate', 'm³/h', 16, 26, 0.05, 2],
  [8, 'Product G', 'mol %', 35, 70, 0.1, 1],
  [1, 'Reactor pressure', 'kPa', 2550, 2900, 1, 0],
  [2, 'Reactor level', '%', 55, 90, 0.5, 1],
  [0, 'Reactor temperature', '°C', 115, 128, 0.05, 2],
  [4, 'Separator level', '%', 25, 75, 0.5, 1],
  [5, 'Stripper level', '%', 25, 75, 0.5, 1],
  [6, 'Stripper temperature', '°C', 58, 75, 0.05, 2],
  [9, 'Reactor feed A', 'mol %', 28, 36, 0.05, 2],
  [10, 'Purge B', 'mol %', 8, 20, 0.05, 2],
];
$('spList').innerHTML = SPS.map(
  ([
    k,
    n,
    u,
    lo,
    hi,
    s,
    d,
  ]) => `<div class="sp"><div class="top"><span class="nm"><span class="tg">${plant.ctrl[k].tag}</span>${n}</span><span class="val"><output id="sp_o${k}"></output> ${u}</span></div>
<input type="range" id="sp_${k}" min="${lo}" max="${hi}" step="${s}" aria-label="${n} set-point"><div class="pv" id="sp_pv${k}"></div></div>`,
).join('');
for (const [k, , , , , , d] of SPS) {
  const t = $('sp_' + k);
  t.value = plant.ctrl[k].sp;
  $('sp_o' + k).textContent = fmt(plant.ctrl[k].sp, d);
  t.addEventListener('input', () => {
    $('sp_o' + k).textContent = fmt(+t.value, d);
  });
  t.addEventListener('change', () => {
    plant.setSP(k, +t.value);
    markEvent();
  });
}
function syncSP() {
  for (const [k, , , , , , d] of SPS) {
    const c = plant.ctrl[k];
    const n = $('sp_' + k);
    if (document.activeElement !== n) {
      n.value = c.sp;
      $('sp_o' + k).textContent = fmt(c.sp, d);
    }
    $('sp_pv' + k).textContent = `PV ${fmt(plant.meas[c.pv], d)}${c.mode === 'MAN' ? ' · loop in MAN' : ''}${k === 3 ? ' · set by LC-101' : ''}`;
  }
}

for (const [id, i] of [
  ['xmv5', 4],
  ['xmv12', 11],
]) {
  const t = $(id);
  t.value = plant.cmd[i];
  $('o_' + id).textContent = fmt(+t.value, 1);
  t.addEventListener('input', () => ($('o_' + id).textContent = fmt(+t.value, 1)));
  t.addEventListener('change', () => {
    plant.setXMV(i, +t.value);
    markEvent();
  });
}
const PRESETS = {
    base: () => {
      CTRL0.forEach((sp, k) => plant.ctrl[k].sp !== sp && plant.setSP(k, sp));
    },
    prodDown: () => plant.setSP(7, CTRL0[7] * 0.85),
    prodUp: () => plant.setSP(7, CTRL0[7] * 1.08),
    gh6040: () => plant.setSP(8, 60),
    gh4060: () => plant.setSP(8, 40),
    pLow: () => plant.setSP(1, CTRL0[1] - 100),
  },
  CTRL0 = plant.ctrl.map((c) => c.sp);
document.querySelectorAll('[data-preset]').forEach((b) =>
  b.addEventListener('click', () => {
    PRESETS[b.dataset.preset]();
    syncSP();
    markEvent();
  }),
);
function renderLoops() {
  $('loopList').innerHTML = plant.ctrl
    .map((c, k) => {
      const tgt = c.casc != null ? `→ ${plant.ctrl[c.casc].tag} SP` : `→ ${XMV[c.mv].tag}`;
      return `<div class="loop${c.disabled ? ' off' : ''}" data-k="${k}"><div class="lh"><b>${c.tag}</b><span>${c.name}${c.disabled ? ' · not used in structure ' + plant.structure : ''}${c.useSoft ? ' · soft sensor PV' : ''}</span><button class="mode ${c.mode === 'AUTO' ? 'auto' : 'man'}" data-k="${k}">${c.mode === 'AUTO' ? 'AUTO' : 'MAN'}</button></div>
    <div class="lv"><div>PV<b id="lp${k}">–</b></div><div>SP<b id="ls${k}">–</b></div><div>OUT ${tgt}<b id="lo${k}">–</b></div></div>
    <div class="obar"><i id="lb${k}"></i></div>
    ${c.mode === 'MAN' && c.casc == null ? `<input type="range" min="0" max="100" step="0.5" value="${plant.cmd[c.mv].toFixed(1)}" data-man="${c.mv}" aria-label="${c.tag} output">` : ''}
    <div class="tune">K<sub>c</sub><input type="number" step="any" value="${c.kc}" data-kc="${k}" aria-label="${c.tag} gain"> τ<sub>I</sub><input type="number" step="any" value="${c.ti}" data-ti="${k}" aria-label="${c.tag} integral time">h \xB7 IAE <b id="li${k}">–</b></div></div>`;
    })
    .join('');
}

$('loopList').addEventListener('click', (e) => {
  const b = e.target.closest('button.mode');
  if (!b) return;
  const k = +b.dataset.k;
  plant.setMode(k, plant.ctrl[k].mode === 'AUTO' ? 'MAN' : 'AUTO');
  renderLoops();
  markEvent();
});
$('loopList').addEventListener('change', (e) => {
  const d = e.target.dataset;
  if (d.man != null) {
    plant.setXMV(+d.man, +e.target.value);
    markEvent();
  }
  for (const [key, n] of [
    ['kc', 'Kc'],
    ['ti', 'τI'],
  ]) {
    if (d[key] != null) {
      const c = plant.ctrl[+d[key]];
      const v = +e.target.value;
      if (v > 0) {
        plant.log(`${c.tag} ${n} ${c[key]} → ${v}`, 'sp');
        c[key] = v;
        c.e1 = null;
        markEvent();
      } else {
        e.target.value = c[key];
      }
    }
  }
});
function syncLoops() {
  plant.ctrl.forEach((c, k) => {
    const d = c.unit === 'kPa' ? 0 : 2;
    $('lp' + k).textContent = fmt(plant.meas[c.pv], d);
    $('ls' + k).textContent = fmt(c.sp, d);
    const n = c.casc != null ? c.out : plant.cmd[c.mv];
    $('lo' + k).textContent = c.casc != null ? fmt(n, 2) + ' °C' : fmt(n, 1) + ' %';
    $('li' + k).textContent = fmt(c.iae, 2);
    $('lb' + k).style.width = (c.casc != null ? ((n - c.olo) / (c.ohi - c.olo)) * 100 : n) + '%';
  });
}

renderLoops();
$('idvList').innerHTML = IDV.map(
  (d) =>
    `<label class="idv" id="idvrow${d.id}"><input type="checkbox" data-idv="${d.id}"><span class="in"><span class="id">IDV(${d.id})</span>${d.name} <span class="ty">${d.type}</span></span></label>`,
).join('');
$('idvList').addEventListener('change', (e) => {
  const i = +e.target.dataset.idv;
  if (i) {
    plant.setIDV(i, e.target.checked);
    $('idvrow' + i).classList.toggle('on', e.target.checked);
    markEvent();
  }
});
$('btnClearIdv').addEventListener('click', () => {
  for (let i = 1; i <= 15; i++) {
    if (plant.idv[i]) plant.setIDV(i, false);
  }
  document.querySelectorAll('[data-idv]').forEach((c) => {
    c.checked = false;
  });
  document.querySelectorAll('.idv').forEach((r) => r.classList.remove('on'));
  markEvent();
});
const optMap = {
  optFlows: (v) => (ui.opts.flows = v),
  optCut: (v) => (ui.opts.cutaway = v),
  optTags: (v) => document.body.classList.toggle('notags', !v),
  optValves: (v) => document.body.classList.toggle('novalves', !v),
  optLabels: (v) => document.body.classList.toggle('nolabels', !v),
  optSpin: (v) => (ui.spin = v),
};
for (const id in optMap) $(id).addEventListener('change', (e) => optMap[id](e.target.checked));
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
$('legend').innerHTML = [
  ['gas', 'Process gas (streams 6, 7, 8, 5)'],
  ['feed', 'Fresh feeds A, D, E, A&C'],
  ['liquid', 'Liquid (separator → stripper → product)'],
  ['purge', 'Purge to flare'],
  ['cw', 'Cooling water'],
  ['steam', 'LP steam'],
]
  .map(([k, t]) => `<span><i style="background:${hex(STREAM_COL[k])}"></i>${t}</span>`)
  .join('');
$('btnPlay').addEventListener('click', () => togglePlay());
function togglePlay() {
  ui.run = !ui.run;
  $('btnPlay').textContent = ui.run ? '❚❚' : '▶';
  $('runState').textContent = ui.run ? '● running' : '❚❚ paused';
}

$('speed').addEventListener('change', (e) => {
  ui.speed = +e.target.value;
  ui.opts.speed = ui.speed;
});
$('btnReset').addEventListener('click', () => resetPlant());
$('btnFF').addEventListener('click', () => {
  $('busy').hidden = false;
  setTimeout(() => {
    plant.advance(3600);
    $('busy').hidden = true;
    refreshAll();
  }, 30);
});
function resetPlant() {
  plant.reset();
  document.querySelectorAll('[data-idv]').forEach((c) => (c.checked = false));
  document.querySelectorAll('.idv').forEach((r) => r.classList.remove('on'));
  $('trip').hidden = true;
  plant.log('Plant restarted from base-case steady state', 'ok');
  twin.reset();
  twin.opts.inferential = 'off';
  const hi = document.getElementById('hyInf');
  if (hi) hi.value = 'off';
  labs.sync();
  syncSP();
  renderLoops();
  refreshAll();
  $('xmv5').value = plant.cmd[4];
  $('xmv12').value = plant.cmd[11];
}

$('btnTripReset').addEventListener('click', resetPlant);
$('btnTripClose').addEventListener('click', () => ($('trip').hidden = true));
addEventListener('keydown', (e) => {
  if (!e.target.matches('input,select,textarea')) {
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    }
    if (e.key === 'e' || e.key === 'E') toggleEq();
    if (e.key === 'l' || e.key === 'L') toggleLab();
    if (e.key === 'Escape')
      if ($('labPanel').hidden) {
        if ($('eqPanel').hidden) {
          select(null);
          flyTo('overview');
        } else {
          toggleEq(false);
        }
      } else {
        toggleLab(false);
      }
  }
});
function fmtTime(h) {
  const s = Math.floor(h * 3600);
  const t = Math.floor(s / 3600),
    n = Math.floor((s % 3600) / 60),
    r = s % 60;
  return `${String(t).padStart(2, '0')}:${String(n).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function renderAlarms() {
  const A = plant.alarmList || [];
  $('alarms').innerHTML = A.length
    ? A.slice(0, 4)
        .map((a) => `<span class="alm ${a.sev}">${a.txt}</span>`)
        .join('') + (A.length > 4 ? `<span class="alm">+${A.length - 4}</span>` : '')
    : '<span class="alm ok">✓ No alarms</span>';
  const act = plant.idv.map((v, i) => (v ? i : 0)).filter(Boolean);
  const g = plant.ctrl[8].sp;
  $('modeTxt').textContent =
    `${act.length ? 'IDV(' + act.join(',') + ') active · ' : ''}G/H set-point ${fmt(g, 0)}/${fmt(100 - g, 0)} \xB7 ${fmt(plant.ctrl[7].sp, 1)} m\xB3/h`;
}

const COST2 = [2.206, 0, 6.177, 22.06, 14.56, 17.89, 30.44, 22.94];

// operating cost of Downs and Vogel (purge, product losses, compressor, steam)
function opCost(plant2 = window.__plant) {
  const c = plant2.c;
  const purge = c.F9,
    n = plant2.cl.reduce((s, x) => s + x, 0),
    purgeCost = purge * c.yS.reduce((s, y, i) => s + y * COST2[i], 0);
  const prodLoss = c.F11 * [3, 4, 5].reduce((s, i) => s + (plant2.cl[i] / Math.max(n, 1e-9)) * COST2[i], 0);
  const comp2 = 0.0536 * c.W;
  const steam = 0.0318 * c.steam;
  return { total: purgeCost + prodLoss + comp2 + steam, purgeCost, prodLoss, comp: comp2, steam };
}

const gauge = (lbl, val, txt, frac, warn, bad, mark) =>
  `<div class="gauge"><div class="lbl"><span>${lbl}</span><b>${txt}</b></div><div class="bar"><i class="${frac > bad ? 'bad' : frac > warn ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i>${mark != null ? `<em style="left:${mark * 100}%"></em>` : ''}</div></div>`;
const kvRows = (rows) =>
  `<div class="kv">${rows.map((r) => (r.length === 1 ? `<div class="grp">${r[0]}</div>` : `<div class="k">${r[0]}</div><div class="v">${r[1]}</div>`)).join('')}</div>`;
const comp = (title, x, base, idx = [0, 1, 2, 3, 4, 5, 6, 7], scale = 1) =>
  `<h4>${title}</h4><div class="compbars">${idx
    .map((i) => {
      const v = x[i] * scale;
      const b = base ? base[i] * scale : null;
      return `<b>${COMP[i]}</b><div class="cb"><i style="width:${Math.min(100, v)}%"></i>${b != null ? `<em style="left:${Math.min(100, b)}%"></em>` : ''}</div><span>${fmt(v, 2)}</span>`;
    })
    .join('')}</div>`;
const baseC = BASE.c;
let inspT = 0;
function renderInspector(force) {
  const now = performance.now();
  if (!force && now - inspT < 350) return;
  inspT = now;
  const p = plant;
  const c = p.c;
  const m = p.meas;
  const k = ui.pick;
  let h = '';
  if (k) {
    if (k === 'reactor') {
      const r = c.r;
      h = `${gauge('Pressure (trip 3000 kPa)', m[6], fmt(m[6], 1) + ' kPa', (m[6] - 2400) / 600, 0.82, 0.92, (p.ctrl[1].sp - 2400) / 600)}
    ${gauge('Level', m[7], fmt(m[7], 1) + ' %', m[7] / 100, 0.9, 0.97, p.ctrl[2].sp / 100)}
    ${gauge('Temperature (trip 175 °C)', m[8], fmt(m[8], 2) + ' °C', (m[8] - 90) / 85, 0.6, 0.8, (p.ctrl[0].sp - 90) / 85)}
    ${kvRows([['Reactions (kmol/h)'], ['① A+C+D → G', fmt(r[0], 1)], ['② A+C+E → H', fmt(r[1], 1)], ['③ A+E → F', fmt(r[2], 2)], ['④ 3D → 2F', fmt(r[3], 2)], ['Heat released', fmt(c.Qrxn / 3600, 2) + ' MW'], ['Cooling coil'], ['CW flow (XMV10)', fmt(c.FcwR, 1) + ' m³/h · ' + fmt(p.valve[9], 1) + ' %'], ['CW in / out', fmt(c.D.TcwR, 1) + ' / ' + fmt(c.TcwRout, 1) + ' °C'], ['Duty', fmt(c.Qcw / 3600, 2) + ' MW'], ['Agitator', fmt(p.valve[11], 0) + ' %'], ['Digital twin estimates'], ['Catalyst activity', fmt(twin.alpha, 3)], ['Coil UA vs clean', fmt(twin.ua * 100, 1) + ' %'], ['Holdup'], ['Vapour space', fmt(c.VvR, 1) + ' m³'], ['Liquid', fmt(c.VLR, 1) + ' m³'], ['Feed / effluent', fmt(c.F6, 0) + ' / ' + fmt(c.F7, 0) + ' kmol/h']])}
    ${comp(
      'Vapour (mol %) <small>│ = base</small>',
      c.yR.map((y) => y * 100),
      baseC.yR.map((y) => y * 100),
    )}
    ${comp(
      'Liquid (mol %)',
      c.xR.map((y) => y * 100),
      baseC.xR.map((y) => y * 100),
      [3, 4, 5, 6, 7],
    )}`;
    } else if (k === 'condenser') {
      h = `${kvRows([['Process side'], ['Inlet (stream 7)', fmt(c.F7, 0) + ' kmol/h'], ['Outlet temperature', fmt(p.TS, 2) + ' °C'], ['Condensed', fmt(c.Lcond, 1) + ' kmol/h'], ['Vapour fraction β', fmt(c.fl.beta, 3)], ['Cooling water'], ['Flow (XMV11)', fmt(c.FcwC, 1) + ' m³/h · ' + fmt(p.valve[10], 1) + ' %'], ['In / out', fmt(c.D.TcwC, 1) + ' / ' + fmt(c.TcwCout, 1) + ' °C'], ['Duty', fmt(c.Qcond / 3600, 2) + ' MW']])}
    <div class="note">TC-102 holds the separator temperature with condenser cooling water. Its set-point is trimmed by the reactor level controller LC-101: a warmer separator recycles more G and H vapour, which condenses in the reactor.</div>`;
    } else if (k === 'separator') {
      h = `${gauge('Level', m[11], fmt(m[11], 1) + ' %', m[11] / 100, 0.85, 0.95, p.ctrl[4].sp / 100)}
    ${kvRows([['State'], ['Pressure', fmt(m[12], 1) + ' kPa'], ['Temperature', fmt(m[10], 2) + ' °C (SP ' + fmt(p.ctrl[3].sp, 2) + ')'], ['Liquid holdup', fmt(c.VLS, 2) + ' m³'], ['Flows'], ['Vapour to compressor', fmt(c.Fcomp, 0) + ' kmol/h'], ['Purge', fmt(c.F9, 2) + ' kmol/h'], ['Underflow (XMV7)', fmt(c.Q10, 2) + ' m³/h']])}
    ${comp(
      'Vapour (mol %)',
      c.yS.map((y) => y * 100),
      baseC.yS.map((y) => y * 100),
    )}
    ${comp(
      'Liquid (mol %)',
      c.xS.map((y) => y * 100),
      baseC.xS.map((y) => y * 100),
      [3, 4, 5, 6, 7],
    )}`;
    } else if (k === 'compressor') {
      h = `${gauge('Compressor work', m[19], fmt(m[19], 1) + ' kW', m[19] / 500, 0.85, 0.95, 341.4 / 500)}
    ${kvRows([['Duty'], ['Suction flow', fmt(c.Fcomp, 0) + ' kmol/h'], ['Net recycle (stream 8)', fmt(m[4], 2) + ' kscmh'], ['Recycled via bypass', fmt(c.Fcomp - c.F8, 0) + ' kmol/h'], ['Recycle valve (XMV5)', fmt(p.valve[4], 1) + ' %'], ['Head (P_R − P_S)', fmt(c.head, 1) + ' kPa'], ['Discharge temperature', fmt(c.Trec, 1) + ' °C']])}
    <div class="note">Opening the recycle valve wastes compressor work: the gas loops back to suction. The base case keeps it at 22 %.</div>`;
    } else if (k === 'stripper') {
      h = `${gauge('Level', m[14], fmt(m[14], 1) + ' %', m[14] / 100, 0.85, 0.95, p.ctrl[5].sp / 100)}
    ${kvRows([['State'], ['Pressure', fmt(m[15], 1) + ' kPa'], ['Temperature', fmt(m[17], 2) + ' °C'], ['Steam (XMV9)', fmt(m[18], 1) + ' kg/h'], ['Stripping (fraction overhead)'], ...[3, 4, 5, 6, 7].map((i) => [COMP[i], fmt(c.phi[i] * 100, 1) + ' %']), ['Flows'], ['Feed (stream 10)', fmt(c.Q10, 2) + ' m³/h'], ['Stripping gas (stream 4)', fmt(c.F4, 0) + ' kmol/h'], ['Product (stream 11)', fmt(c.Q11, 2) + ' m³/h']])}
    ${comp('Product (mol %, D–H basis)', [0, 0, 0, ...c.prodAn], [0, 0, 0, ...baseC.prodAn], [3, 4, 5, 6, 7])}`;
    } else if (k === 'purge') {
      const o = opCost();
      h = `${kvRows([['Purge (stream 9)'], ['Flow', fmt(m[9], 4) + ' kscmh · ' + fmt(c.F9, 2) + ' kmol/h'], ['Valve (XMV6)', fmt(p.valve[5], 1) + ' %'], ['Value lost', '$' + fmt(o.purgeCost, 1) + ' /h']])}
    ${comp('Purge analyzer (mol %, 6 min)', p.anPurge, baseM.slice(28, 36))}
    <div class="note">The purge is the only exit for inert B and by-product F. AC-130 trims it to hold B at its set-point; every kmol purged also loses valuable A, C, G and H.</div>`;
    } else if (k === 'product') {
      h = `${kvRows([['Product (stream 11)'], ['Flow', fmt(m[16], 2) + ' m³/h'], ['Mass', fmt(c.prodKgh, 0) + ' kg/h'], ['G : H (mass)', fmt((c.prodAn[3] * MW[6]) / (c.prodAn[4] * MW[7]), 3)]])}
    ${comp('Product analyzer (mol %, 15 min)', [0, 0, 0, ...p.anProd], [0, 0, 0, ...baseM.slice(36, 41)], [3, 4, 5, 6, 7])}`;
    } else if (k === 'header') {
      h = `${kvRows([['Stream 6 to reactor'], ['Total', fmt(m[5], 2) + ' kscmh · ' + fmt(c.F6, 0) + ' kmol/h'], ['Temperature', fmt(c.Tfeed, 1) + ' °C'], ['Recycle share', fmt((c.F8 / c.F6) * 100, 1) + ' %']])}
    ${comp('Feed analyzer (mol %, 6 min)', p.anFeed, baseM.slice(22, 28), [0, 1, 2, 3, 4, 5])}`;
    } else if (k.startsWith('feed')) {
      const i = {
        feedA: [0, 2, 'Stream 1 · A, 99.99 %'],
        feedD: [1, 0, 'Stream 2 · D, 99.99 %'],
        feedE: [2, 1, 'Stream 3 · E, 99.99 %'],
        feedC: [3, 3, 'Stream 4 · A 48.5 % / B 0.5 % / C 51 %'],
      }[k];
      const loop = p.ctrl.find((v) => v.mv === i[1]);
      h = `${kvRows([['Feed'], ['Composition', i[2]], ['Flow', fmt(m[i[0]], i[0] === 1 || i[0] === 2 ? 0 : 4) + ' ' + MEAS[i[0]][2]], ['Valve ' + XMV[i[1]].tag, fmt(p.valve[i[1]], 1) + ' %'], ['Base flow', fmt(baseM[i[0]], i[0] === 1 || i[0] === 2 ? 0 : 4)], ['Adjusted by', loop ? `${loop.tag} (${loop.name})` : 'hand']])}
    <div class="note">${k === 'feedA' ? 'IDV(6) cuts this feed: A starves, unreacted C builds up and the reactor pressure climbs to the 3000 kPa trip.' : k === 'feedC' ? 'Stream 4 strips the separator liquid in C-101 before it reaches the reactor. IDV(1), (2), (7) and (8) act here.' : 'Liquid feed, vaporised into the reactor feed header.'}</div>`;
    } else {
      if (k === 'ct') {
        h =
          kvRows([
            ['Cooling water'],
            ['Reactor CW supply', fmt(c.D.TcwR, 1) + ' °C'],
            ['Condenser CW supply', fmt(c.D.TcwC, 1) + ' °C'],
            ['Total CW', fmt(c.FcwR + c.FcwC, 0) + ' m³/h'],
          ]) + '<div class="note">IDV(4), (5), (11) and (12) change the cooling-water inlet temperatures.</div>';
      } else {
        if (k === 'control')
          h =
            kvRows(p.ctrl.map((v) => [v.tag + ' ' + v.name, v.mode])) +
            '<div class="note">Open the Loops tab to switch loops between AUTO and MAN.</div>';
      }
    }
  } else {
    const o = opCost();
    h = `<h3>Plant overview <small>\xB7 base case = Downs &amp; Vogel (1993) Mode 1</small></h3>
    <div class="kpis">
      <div class="kpi hl"><div class="l">Production</div><div class="v">${fmt(m[16], 2)} <small>m\xB3/h</small></div><div class="l2">${fmt(c.prodKgh / 1000, 2)} t/h G + H</div></div>
      <div class="kpi"><div class="l">Product G / H</div><div class="v">${fmt(m[39], 1)}<small> / ${fmt(m[40], 1)} %</small></div><div class="l2">analyzer, 15 min delay</div></div>
      <div class="kpi"><div class="l">Operating cost</div><div class="v">$${fmt(o.total, 1)}<small> /h</small></div><div class="l2">${fmt(o.total / Math.max(0.1, c.prodKgh / 1000), 2)} $/t product</div></div>
      <div class="kpi"><div class="l">Reactor</div><div class="v">${fmt(m[6], 0)}<small> kPa</small></div><div class="l2">${fmt(m[8], 1)} \xB0C \xB7 level ${fmt(m[7], 0)} %</div></div>
    </div>
    ${gauge('Reactor pressure vs 3000 kPa trip', m[6], fmt(m[6], 0) + ' kPa', (m[6] - 2400) / 600, 0.82, 0.92, 305 / 600)}
    ${gauge('Reactor liquid (2–24 m³ trip band)', c.VLR, fmt(c.VLR, 1) + ' m³', (c.VLR - 2) / 22, 0.85, 0.95)}
    ${gauge('Separator liquid (1–12 m³)', c.VLS, fmt(c.VLS, 1) + ' m³', (c.VLS - 1) / 11, 0.85, 0.95)}
    ${gauge('Stripper liquid (1–8 m³)', c.VLC, fmt(c.VLC, 1) + ' m³', (c.VLC - 1) / 7, 0.85, 0.95)}
    ${kvRows([['Cost breakdown'], ['Purge losses', '$' + fmt(o.purgeCost, 1) + ' /h'], ['D, E, F lost in product', '$' + fmt(o.prodLoss, 1) + ' /h'], ['Compressor power', '$' + fmt(o.comp, 1) + ' /h'], ['Stripper steam', '$' + fmt(o.steam, 1) + ' /h']])}
    <div class="note">Click any unit in the 3D view to inspect it. Trends below follow every set-point change and disturbance.</div>`;
  }
  $('inspector').innerHTML = h;
}

const GROUPS = {
    reactor: [
      ['Reactor pressure', (h) => h.m[6], 'kPa', 0, 1],
      ['Reactor temperature', (h) => h.m[8], '°C', 2, 0],
      ['Reactor level', (h) => h.m[7], '%', 1, 2],
      ['Reactor CW out', (h) => h.m[20], '°C', 2],
    ],
    sepstrip: [
      ['Separator temperature', (h) => h.m[10], '°C', 2, 3],
      ['Separator level', (h) => h.m[11], '%', 1, 4],
      ['Stripper level', (h) => h.m[14], '%', 1, 5],
      ['Stripper temperature', (h) => h.m[17], '°C', 2, 6],
    ],
    product: [
      ['Production (stream 11)', (h) => h.m[16], 'm³/h', 2, 7],
      ['Product G', (h) => h.m[39], 'mol %', 2, 8],
      ['Product H', (h) => h.m[40], 'mol %', 2],
      ['Product E', (h) => h.m[38], 'mol %', 3],
    ],
    feeds: [
      ['A feed', (h) => h.m[0], 'kscmh', 4],
      ['D feed', (h) => h.m[1], 'kg/h', 0],
      ['E feed', (h) => h.m[2], 'kg/h', 0],
      ['A & C feed', (h) => h.m[3], 'kscmh', 3],
    ],
    gasloop: [
      ['Recycle flow', (h) => h.m[4], 'kscmh', 2],
      ['Purge rate', (h) => h.m[9], 'kscmh', 4],
      ['Purge B', (h) => h.m[29], 'mol %', 2, 10],
      ['Compressor work', (h) => h.m[19], 'kW', 1],
    ],
    valves: [
      ['XMV10 reactor CW', (h) => h.v[9], '%', 1],
      ['XMV4 A & C feed', (h) => h.v[3], '%', 1],
      ['XMV6 purge', (h) => h.v[5], '%', 1],
      ['XMV11 condenser CW', (h) => h.v[10], '%', 1],
    ],
    cost: [
      ['Operating cost', (h) => h.cost, '$/h', 1],
      ['G reaction r₁', (h) => h.r[0], 'kmol/h', 1],
      ['H reaction r₂', (h) => h.r[1], 'kmol/h', 1],
      ['By-product F (r₃+r₄)', (h) => h.r[2] + h.r[3], 'kmol/h', 2],
    ],
  },
  evMarks = [];
function markEvent() {
  evMarks.push({ t: plant.t, n: evMarks.length + 1 });
  renderEvents();
  drawTrend();
}

function drawTrend() {
  const chTrendEl = $('chTrend');
  if (!chTrendEl || chTrendEl.offsetParent === null) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const clientWidth = chTrendEl.clientWidth;
  const clientHeight = chTrendEl.clientHeight;
  if (chTrendEl.width !== Math.round(clientWidth * dpr)) {
    chTrendEl.width = Math.round(clientWidth * dpr);
    chTrendEl.height = Math.round(clientHeight * dpr);
  }
  const g = chTrendEl.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, clientWidth, clientHeight);
  const grp = GROUPS[$('trendKey').value];
  const win = +$('trendWin').value;
  const o = ui.fc && ui.fc.t0 <= plant.t + 1e-9 && plant.t < ui.fc.t0 + 2 ? ui.fc : null;
  const tNow = plant.t;
  const c = o ? ui.fc.t0 + 2 : tNow;
  const h = Math.max(0, tNow - win);
  const hist = plant.hist.filter((h2) => h2.t >= h);
  const n = grp.length,
    d = clientHeight / n;
  let padL = 8;
  let padR = 8;
  g.font = '600 11px "Red Hat Text", system-ui, sans-serif';
  grp.forEach(([name, f, unit, d2, spk], i) => {
    const I = i * d + 18;
    const L = (i + 1) * d - 8;
    const vals = hist.map(f).filter(Number.isFinite);
    const fvals = o ? o.hist.map(f).filter(Number.isFinite) : [];
    let lo = Math.min(...vals, ...fvals);
    let hi = Math.max(...vals, ...fvals);
    if (spk != null) {
      lo = Math.min(lo, plant.ctrl[spk].sp);
      hi = Math.max(hi, plant.ctrl[spk].sp);
    }
    {
      const mid = (hi + lo) / 2;
      const N = Math.max(Math.abs(mid) * 0.006, 0.05);
      if (!(hi - lo >= N)) {
        lo = mid - N / 2;
        hi = mid + N / 2;
      }
    }
    const pad = (hi - lo) * 0.12;
    lo -= pad;
    hi += pad;
    const fn = (t) => padL + ((t - h) / Math.max(0.000001, c - h || win)) * (clientWidth - padL - padR);
    const fn2 = (v) => L - ((v - lo) / (hi - lo)) * (L - I);
    g.fillStyle = i % 2 ? '#f7f6f3' : '#ffffff';
    g.fillRect(0, i * d, clientWidth, d);
    g.strokeStyle = '#2827281a';
    g.beginPath();
    g.moveTo(0, (i + 1) * d - 0.5);
    g.lineTo(clientWidth, (i + 1) * d - 0.5);
    g.stroke();
    g.strokeStyle = '#9b000055';
    g.setLineDash([2, 3]);
    for (const e of evMarks) {
      if (e.t >= h) {
        const x = fn(e.t);
        g.beginPath();
        g.moveTo(x, I - 6);
        g.lineTo(x, L);
        g.stroke();
      }
    }
    g.setLineDash([]);
    if (spk != null) {
      const sp = plant.ctrl[spk].sp;
      g.strokeStyle = '#282728aa';
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(padL, fn2(sp));
      g.lineTo(clientWidth - padR, fn2(sp));
      g.stroke();
      g.setLineDash([]);
    }
    g.strokeStyle = '#c5050c';
    g.lineWidth = 1.6;
    g.beginPath();
    hist.forEach((h, j) => {
      const v = f(h);
      if (!Number.isFinite(v)) return;
      const x = fn(h.t);
      const y = fn2(v);
      if (j) {
        g.lineTo(x, y);
      } else {
        g.moveTo(x, y);
      }
    });
    g.stroke();
    g.lineWidth = 1;
    if (o) {
      o.hist.map(f).filter(Number.isFinite).length;
      g.fillStyle = '#c5050c0d';
      g.fillRect(fn(tNow), I - 6, fn(c) - fn(tNow), L - I + 6);
      g.strokeStyle = '#c5050c';
      g.setLineDash([4, 3]);
      g.lineWidth = 1.4;
      g.beginPath();
      o.hist.forEach((h, j) => {
        const v = f(h);
        if (!Number.isFinite(v)) return;
        const x = fn(h.t);
        const y = Math.max(I - 6, Math.min(L + 4, fn2(v)));
        if (j) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
        }
      });
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
      if (i === 0) {
        g.fillStyle = '#9b0000';
        g.font = '600 10px "Red Hat Text",sans-serif';
        g.textAlign = 'left';
        g.fillText(o.tripped ? 'forecast: TRIP ahead' : 'forecast', fn(tNow) + 4, I + 2);
        g.font = '600 11px "Red Hat Text", system-ui, sans-serif';
      }
    }
    const cur = vals.length ? vals[vals.length - 1] : NaN;
    g.fillStyle = '#282728';
    g.textAlign = 'left';
    g.fillText(name, padL, i * d + 13);
    g.textAlign = 'right';
    g.fillStyle = '#c5050c';
    g.fillText(`${fmt(cur, d2)} ${unit}`, clientWidth - padR, i * d + 13);
    g.fillStyle = '#646569';
    g.font = '500 10px "Red Hat Mono", monospace';
    g.fillText(fmt(hi - pad, d2), clientWidth - padR, I + 9);
    g.fillText(fmt(lo + pad, d2), clientWidth - padR, L - 1);
    g.font = '600 11px "Red Hat Text", system-ui, sans-serif';
  });
  g.fillStyle = '#646569';
  g.font = '500 10px "Red Hat Mono", monospace';
  g.textAlign = 'left';
  g.fillText(fmtTime(h).slice(0, 5), padL, clientHeight - 1);
  g.textAlign = 'right';
  g.fillText(fmtTime(c).slice(0, 5), clientWidth - padR, clientHeight - 1);
}

$('btnFc').addEventListener('click', () => {
  const q = plant.clone();
  q.tripped = null;
  q.advance(2 * 3600);
  for (const h of q.hist) h.cost = NaN;
  ui.fc = { t0: plant.t, hist: q.hist, tripped: q.tripped };
  plant.log(`Twin forecast 2 h ahead${q.tripped ? ' — predicts trip: ' + q.tripped : ''}`, q.tripped ? 'bad' : 'info');
  drawTrend();
});
$('trendKey').addEventListener('change', drawTrend);
$('trendWin').addEventListener('change', drawTrend);
function renderEvents() {
  if (!(ui.lastEvents === plant.events.length && plant.events[0] === ui.lastEv0)) {
    ui.lastEvents = plant.events.length;
    ui.lastEv0 = plant.events[0];
    $('eventLog').innerHTML =
      plant.events
        .slice(0, 120)
        .map((e) => `<li class="${e.kind}"><b>${fmtTime(e.t)}</b><span>${e.msg}</span></li>`)
        .join('') || '<li><span>No events yet.</span></li>';
  }
}

function renderCharts(force) {
  const tab = document.querySelector('.ptabs[data-group="charts"] button.on').dataset.tab;
  if (tab === 'trends') {
    drawTrend();
  } else {
    if (tab === 'events') {
      renderEvents();
    } else {
      if (tab === 'comp') {
        $('compView').innerHTML =
          comp('Reactor feed · XMEAS 23–28', plant.anFeed, baseM.slice(22, 28), [0, 1, 2, 3, 4, 5]) +
          comp('Purge · XMEAS 29–36', plant.anPurge, baseM.slice(28, 36)) +
          comp('Product · XMEAS 37–41', [0, 0, 0, ...plant.anProd], [0, 0, 0, ...baseM.slice(36, 41)], [3, 4, 5, 6, 7]) +
          '<div class="note">Sampled analyzers: feed and purge every 6 min, product every 15 min, each reporting one sample late. │ marks the base case.</div>';
      } else {
        if (tab === 'valves')
          $('valveView').innerHTML =
            XMV.map((x, i) => {
              const man = plant.ctrl.find((c) => c.mv === i && c.mode === 'MAN') || ![0, 1, 2, 3, 5, 6, 7, 8, 9, 10].includes(i);
              return `<div class="vrow"><span>${x.tag} ${x.name}${man ? '<span class="man">MAN</span>' : ''}</span><div class="vb"><i style="width:${plant.valve[i]}%"></i><em style="left:${x.base}%"></em></div><span>${fmt(plant.valve[i], 1)}</span></div>`;
            }).join('') + '<div class="note">│ marks the Downs &amp; Vogel base-case position.</div>';
      }
    }
  }
}

function toggleEq(force) {
  const p = $('eqPanel');
  p.hidden = force === void 0 ? !p.hidden : !force;
  if (!p.hidden) renderEq();
}

$('btnEq').addEventListener('click', () => toggleEq());
$('eqClose').addEventListener('click', () => toggleEq(false));
const tex = (i) => katex.renderToString(i, { displayMode: true, throwOnError: false });
const eqBlock = (i, sub, row, v, note) =>
  `<div class="eqblk"><div class="eqhead"><span>${i}</span>${sub ? `<em>${sub}</em>` : ''}</div>${row.map(tex).join('')}${v ? `<div class="live"><span class="livetag">LIVE</span>${v.map(tex).join('')}</div>` : ''}${note ? `<div class="eqnote">${note}</div>` : ''}</div>`;

// equations panel: general form and live values
function renderEq() {
  const p = plant;
  const c = p.c;
  const T = p.TR;
  const n = T + 273.15,
    f = (v, d = 2) => fmt(v, d);
  const pp = c.pp;
  const r = c.r;
  const o = opCost();
  const l = [];
  l.push(
    '<div class="eqnote">Reduced-order mechanistic model of the Tennessee Eastman challenge process (Downs &amp; Vogel, 1993): 8 components, 4 gas-phase reactions, ≈45 states integrated with explicit Euler (Δt = 0.5 s). Parameters are tuned so the closed-loop steady state reproduces the published Mode 1 base case. Units: kmol, h, kPa, °C, m³, MJ.</div>',
  );
  l.push('<h5>1 · Reactions and kinetics</h5>');
  l.push(
    eqBlock('Stoichiometry', 'all exothermic, irreversible', [
      '\\text{A(g)}+\\text{C(g)}+\\text{D(g)}\\rightarrow\\text{G(liq)}\\quad\\text{A(g)}+\\text{C(g)}+\\text{E(g)}\\rightarrow\\text{H(liq)}',
      '\\text{A(g)}+\\text{E(g)}\\rightarrow\\text{F(liq)}\\qquad 3\\,\\text{D(g)}\\rightarrow 2\\,\\text{F(liq)}',
    ]),
  );
  l.push(
    eqBlock(
      'Rate laws (Arrhenius, power law in partial pressures)',
      'r ∝ vapour volume',
      [
        'r_1 = r_1^{0}\\,\\alpha\\,\\frac{V_v}{V_v^0}\\,e^{-\\frac{E_1}{R}\\left(\\frac{1}{T}-\\frac{1}{T_0}\\right)}\\left(\\tfrac{p_A}{p_A^0}\\right)^{1.08}\\left(\\tfrac{p_C}{p_C^0}\\right)^{0.311}\\left(\\tfrac{p_D}{p_D^0}\\right)^{0.874}',
        'r_2 = r_2^{0}\\,\\alpha\\,\\frac{V_v}{V_v^0}\\,e^{-\\frac{E_2}{R}\\left(\\frac{1}{T}-\\frac{1}{T_0}\\right)}\\left(\\tfrac{p_A}{p_A^0}\\right)^{1.15}\\left(\\tfrac{p_C}{p_C^0}\\right)^{0.370}\\tfrac{p_E}{p_E^0}',
      ],
      [
        `T=${f(n, 2)}\\,\\text{K},\\; p_A=${f(pp[0], 0)},\\; p_C=${f(pp[2], 0)},\\; p_D=${f(pp[3], 1)},\\; p_E=${f(pp[4], 0)}\\;\\text{kPa},\\; V_v=${f(c.VvR, 2)}\\,\\text{m}^3,\\;\\alpha=${f(c.D.kin, 3)}`,
        `r_1=${f(r[0], 1)},\\quad r_2=${f(r[1], 1)},\\quad r_3=${f(r[2], 3)},\\quad r_4=${f(r[3], 3)}\\;\\;\\text{kmol/h}`,
      ],
      `E₁/R = ${K.E1} K is twice E₂/R = ${K.E2} K, so raising the reactor temperature favours G over H. α is the kinetics factor (IDV 13 drifts it).`,
    ),
  );
  l.push('<h5>2 · Reactor R-101</h5>');
  l.push(
    eqBlock(
      'Component balances, vapour and liquid',
      'i = A … H',
      [
        '\\frac{dn_i^V}{dt} = F_6\\,y_{6,i} - F_7\\,y_i + \\sum_k \\nu_{ik} r_k - N_i,\\qquad \\frac{dn_i^L}{dt}=N_i',
        'N_i = k_M\\left(p_i - \\gamma\\,x_i\\,P_i^{sat}(T)\\right),\\qquad P_R=\\frac{n^V R T}{V_R - V_L}',
      ],
      [`P_R = ${f(c.PR, 1)}\\,\\text{kPa},\\; V_L=${f(c.VLR, 2)}\\,\\text{m}^3,\\; N_G=${f(c.N[6], 2)},\\; N_H=${f(c.N[7], 2)}\\;\\text{kmol/h}`],
      'Products leave the reactor only as vapour: the liquid level drifts whenever condensation and evaporation are out of balance, which makes the level an integrating variable.',
    ),
  );
  l.push(
    eqBlock(
      'Vapour pressure (Antoine)',
      '',
      ['\\ln P_i^{sat}[\\text{Pa}] = A_i + \\frac{B_i}{T[^\\circ\\text{C}] + C_i}'],
      [
        `P_G^{sat}(${f(T, 1)}^\\circ\\text{C}) = ${f(psat(6, T), 0)}\\,\\text{kPa},\\quad P_H^{sat} = ${f(psat(7, T), 0)}\\,\\text{kPa},\\quad P_E^{sat} = ${f(psat(4, T), 0)}\\,\\text{kPa}`,
      ],
    ),
  );
  l.push(
    eqBlock(
      'Energy balance and cooling coil',
      '',
      [
        'C_R\\frac{dT}{dt} = \\sum_k(-\\Delta H_k)r_k - Q_{cw} - F_6 c_p (T - T_6) + \\lambda\\sum_i N_i',
        'Q_{cw} = \\dot m c_p (T - T_{cw,in})\\left(1 - e^{-UA/\\dot m c_p}\\right)',
      ],
      [
        `${f(c.Qrxn, 0)} - ${f(c.Qcw, 0)} - ${f(c.F6 * 0.033 * (T - c.Tfeed), 0)} + ${f(K.lam * c.N.reduce((s, x) => s + x, 0), 0)} \\;\\text{MJ/h}`,
        `T_{cw,out} = ${f(c.TcwRout, 2)}^\\circ\\text{C},\\quad \\dot m = ${f(c.FcwR, 1)}\\,\\text{m}^3/\\text{h}`,
      ],
    ),
  );
  l.push('<h5>3 · Condenser, separator, gas loop</h5>');
  l.push(
    eqBlock(
      'Pressure-driven flows',
      '',
      [
        'F_7 = C_{v7}\\sqrt{P_R - P_S},\\qquad F_8 = F_c^0\\left(1-\\frac{P_R-P_S}{\\Delta P_{sh}}\\right)\\left(1-\\tfrac{1}{2}x_{5}\\right),\\qquad F_9 = C_{v9}\\,x_6\\sqrt{P_S - P_{atm}}',
      ],
      [`F_7=${f(c.F7, 0)},\\; F_8=${f(c.F8, 0)},\\; F_9=${f(c.F9, 2)}\\;\\text{kmol/h},\\quad P_S=${f(c.PS, 1)}\\,\\text{kPa}`],
    ),
  );
  l.push(
    eqBlock(
      'Isothermal flash of the condenser outlet (Rachford–Rice)',
      'A, B, C non-condensable',
      ['\\sum_i \\frac{z_i (K_i - 1)}{1 + \\beta (K_i - 1)} = 0,\\qquad K_i = \\frac{\\gamma P_i^{sat}(T_S)}{P_S}'],
      [
        `\\beta = ${f(c.fl.beta, 4)},\\quad K_G = ${f(psat(6, p.TS) / c.PS, 4)},\\quad K_H = ${f(psat(7, p.TS) / c.PS, 4)},\\quad L = ${f(c.Lcond, 1)}\\,\\text{kmol/h}`,
      ],
    ),
  );
  l.push(
    eqBlock(
      'Separator energy balance',
      '',
      ['C_S\\frac{dT_S}{dt} = F_7 c_p (T_R - T_S) + \\lambda L - Q_{cond}'],
      [`T_S = ${f(p.TS, 2)}^\\circ\\text{C},\\; Q_{cond} = ${f(c.Qcond, 0)}\\,\\text{MJ/h}`],
    ),
  );
  l.push('<h5>4 · Stripper C-101</h5>');
  l.push(
    eqBlock(
      'Kremser stripping (N = 4 ideal stages)',
      '',
      ['\\phi_i = \\frac{S_i^{N+1} - S_i}{S_i^{N+1} - 1},\\qquad S_i = K_i(T_C, P_C)\\,\\frac{V}{L}'],
      [
        `V/L = ${f(c.F4 / Math.max(1, c.F10), 3)},\\quad \\phi_E = ${f(c.phi[4], 3)},\\quad \\phi_G = ${f(c.phi[6], 3)},\\quad \\phi_H = ${f(c.phi[7], 3)}`,
      ],
      'Stripped D, E, F return to the reactor with stream 4; what remains of E and F leaves in the product and costs money.',
    ),
  );
  l.push(
    eqBlock(
      'Stripper energy balance',
      '',
      ['C_C\\frac{dT_C}{dt} = F_{10} c_{p,L}(T_S - T_C) + F_4 c_p (T_4 - T_C) + Q_{steam} - \\lambda_S \\sum_i \\phi_i F_{10,i}'],
      [`T_C = ${f(p.TC, 2)}^\\circ\\text{C},\\quad Q_{steam} = ${f(c.steam * 2, 0)}\\,\\text{MJ/h}`],
    ),
  );
  l.push('<h5>5 · Control</h5>');
  l.push(
    eqBlock('Velocity-form PI controller', 'with clamped output (anti-windup)', [
      '\\Delta u = \\pm K_c\\left[\\Delta e + \\frac{\\Delta t}{\\tau_I}\\,e\\right],\\qquad e = y - y_{sp}',
    ]),
  );
  l.push(
    `<table class="eqtable"><tr><th>Loop</th><th>Controlled → manipulated</th><th>K<sub>c</sub></th><th>τ<sub>I</sub> (h)</th><th>PV</th><th>SP</th></tr>${p.ctrl.map((k) => `<tr><td>${k.tag}</td><td>${k.name} → ${k.casc != null ? p.ctrl[k.casc].tag + ' SP' : XMV[k.mv].tag + ' ' + XMV[k.mv].name}</td><td>${k.kc}</td><td>${k.ti}</td><td>${fmt(p.meas[k.pv], 2)}</td><td>${fmt(k.sp, 2)}</td></tr>`).join('')}</table>`,
  );
  l.push('<h5>6 · Economics</h5>');
  l.push(
    eqBlock(
      'Operating cost (Downs & Vogel)',
      '$/h',
      ['C = \\sum_i c_i F_9 y_{9,i} + \\sum_{i\\in\\{D,E,F\\}} c_i F_{11} x_{11,i} + 0.0536\\,W_{comp} + 0.0318\\,\\dot m_{steam}'],
      [`C = ${f(o.purgeCost, 1)} + ${f(o.prodLoss, 1)} + ${f(o.comp, 1)} + ${f(o.steam, 1)} = ${f(o.total, 1)}\\;\\$/\\text{h}`],
    ),
  );
  l.push('<h5>7 · Digital-twin layer (Labs)</h5>');
  l.push(
    eqBlock(
      'Catalyst activity estimate',
      'D balance vs nominal kinetics',
      [
        '\\hat\\alpha = \\frac{F_D - F_9\\,y_{9,D}}{r_1^{\\text{model}}(T, P, \\mathbf{y}_9;\\,\\alpha=1)},\\qquad \\tau_f\\frac{d\\bar\\alpha}{dt}=\\hat\\alpha-\\bar\\alpha',
      ],
      [`\\bar\\alpha = ${f(twin.alpha, 3)}\\;\\;(\\text{true } ${f(p.deg.cat, 3)})`],
    ),
  );
  l.push(
    eqBlock(
      'Cooling-coil UA estimate (ε-NTU)',
      '',
      ['\\widehat{UA} = -\\dot m c_p \\ln\\frac{T_R - T_{cw,out}}{T_R - T_{cw,in}^{\\text{assumed}}}'],
      [`\\widehat{UA}/UA_0 = ${f(twin.ua, 3)}\\;\\;(\\text{true } ${f(p.deg.foul, 3)})`],
    ),
  );
  l.push(
    eqBlock(
      'Soft sensor for product G',
      'mechanistic, data-driven, hybrid',
      [
        '\\hat y_{\\text{mech}} = \\mathcal{L}\\!\\left[c_0\\frac{100\\,F_D}{F_D+\\eta_E F_E}\\right],\\quad \\hat y_{\\text{dd}} = \\theta^\\top\\phi,\\quad \\hat y_{\\text{hyb}} = \\hat y_{\\text{mech}} + \\theta_r^\\top\\phi',
        '\\theta_k = \\theta_{k-1} + \\frac{P_{k-1}\\phi_k}{\\lambda + \\phi_k^\\top P_{k-1}\\phi_k}\\left(y_k - \\theta_{k-1}^\\top\\phi_k\\right),\\quad P_k = \\frac{1}{\\lambda}\\left(P_{k-1} - \\frac{P_{k-1}\\phi_k\\phi_k^\\top P_{k-1}}{\\lambda+\\phi_k^\\top P_{k-1}\\phi_k}\\right)',
      ],
      [
        `\\hat y_{\\text{mech}} = ${f(twin.est.mech, 2)},\\; \\hat y_{\\text{dd}} = ${f(twin.est.dd, 2)},\\; \\hat y_{\\text{hyb}} = ${f(twin.est.hyb, 2)},\\; y_{\\text{true}} = ${f(c.prodAn[3], 2)}\\;\\text{mol\\%}`,
      ],
      'ℒ is a chain of first-order lags whose time constants come from measured holdups divided by measured flows. φ holds seven filtered measurements and a bias. Each analyzer sample is matched to the features from 15 min earlier (its dead time). The neural-net option replaces θᵀφ with an 8-unit tanh network trained by Adam on a replay buffer.',
    ),
  );
  $('eqBody').innerHTML = l.join('');
}

const labs = initLabs({
  plant,
  twin,
  opCost,
  markEvent,
  renderLoops,
  syncSP,
  refresh: () => refreshAll(),
  labTab: (t) => document.querySelector(`.labtabs button[data-tab="${t}"]`).click(),
});
function toggleLab(force) {
  const p = $('labPanel');
  p.hidden = force === void 0 ? !p.hidden : !force;
  if (!p.hidden) {
    labs.sync();
    labs.draw(document.querySelector('.labtabs button.on').dataset.tab);
  }
}

$('btnLab').addEventListener('click', () => toggleLab());
$('labClose').addEventListener('click', () => toggleLab(false));
let labT = 0;
function refreshAll() {
  $('simTime').textContent = fmtTime(plant.t);
  renderAlarms();
  syncSP();
  syncLoops();
  renderInspector(true);
  renderCharts(true);
  if (!$('labPanel').hidden && document.querySelector('.labtabs button.on').dataset.tab === 'hybrid' && performance.now() - labT > 900) {
    labT = performance.now();
    labs.draw('hybrid');
  }
  if (!$('eqPanel').hidden) renderEq();
}

let last = performance.now();
let slow = 0;
const tmpV = new THREE.Clock();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (ui.run && !plant.tripped) {
    const length = plant.hist.length;
    plant.advance(dt * ui.speed);
    for (let i = length; i < plant.hist.length; i++) plant.hist[i].cost = opCost().total;
  }
  if (plant.tripped && $('trip').hidden && !ui.tripShown) {
    ui.tripShown = true;
    $('tripWhy').textContent = plant.tripped;
    $('trip').hidden = false;
  }
  if (!plant.tripped) ui.tripShown = false;
  $('runState').textContent = plant.tripped ? '■ tripped' : ui.run ? '● running' : '❚❚ paused';
  plant3d.update(plant, ui.run ? dt : 0, now / 1000, ui.opts);
  const camPos = camera.position,
    vec = new THREE.Vector3();
  for (const t of plant3d.tags) {
    t.o.getWorldPosition(vec);
    const d = vec.distanceTo(camPos);
    const show2 = t.pri ? d < 75 : t.valve ? d < 26 : d < 36;
    if (t.o.visible !== show2) t.o.visible = show2;
    if (!show2) continue;
    const v = t.fn(plant);
    t.v.textContent = fmt(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 2 : 3);
  }
  if (ui.fly) {
    ui.fly.t = Math.min(1, ui.fly.t + dt / 1.1);
    const e = ui.fly.t < 0.5 ? 2 * ui.fly.t ** 2 : 1 - (-2 * ui.fly.t + 2) ** 2 / 2;
    camera.position.lerpVectors(ui.fly.p0, ui.fly.p1, e);
    controls.target.lerpVectors(ui.fly.t0, ui.fly.t1, e);
    if (ui.fly.t >= 1) ui.fly = null;
  }
  controls.autoRotate = ui.spin;
  controls.autoRotateSpeed = 0.4;
  controls.update();
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
  renderer.render(scene, camera);
  css.render(scene, camera);
  const card = document.querySelector('.insetcard');
  if (ui.pick && !card.hidden && plant3d.focus[ui.pick]) {
    const r = $('inset').getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight && r.width > 10) {
      const f = plant3d.focus[ui.pick];
      const a = Math.sin((now / 1000) * 0.35) * 0.55,
        off = f.pos.clone().sub(f.target).multiplyScalar(0.62);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      insetCam.position.copy(f.target).add(off);
      insetCam.lookAt(f.target);
      insetCam.aspect = r.width / r.height;
      insetCam.updateProjectionMatrix();
      const y = innerHeight - r.bottom;
      renderer.setScissorTest(true);
      renderer.setScissor(r.left, y, r.width, r.height);
      renderer.setViewport(r.left, y, r.width, r.height);
      renderer.render(scene, insetCam);
      renderer.setScissorTest(false);
    }
  }
  slow += dt;
  if (slow > 0.25) {
    slow = 0;
    refreshAll();
  }
}

plant.log('Plant at Mode 1 base-case steady state · all loops in AUTO', 'ok');
plant.alarms();
refreshAll();
requestAnimationFrame(frame);

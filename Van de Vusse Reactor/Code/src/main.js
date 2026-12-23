// Van de Vusse reactor digital twin · main.js
// Entry point: renderer, panels, inspector, trends, equations panel and simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import katex from 'katex';
import './linalg.js';
import { cBmax, PAR, LIM, FAULTS, rates, linearAnalysis } from './model.js';
import './estimator.js';
import './mpc.js';
import { Reactor } from './plant.js';
import { Twin, RESIDUALS } from './twin.js';
import { buildRig } from './scene.js';
import './chart.js';
import './labtools.js';
import { initLabs } from './labs.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const plant = new Reactor();
const twin = new Twin(plant);
plant.twin = twin;
plant.hooks.push((p, dt) => twin.step(p, dt));
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$('viewport').appendChild(renderer.domElement);
const css = new CSS2DRenderer();
css.setSize(innerWidth, innerHeight);
Object.assign(css.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 2, clipPath: 'inset(0 var(--rw) 0 0)' });
document.body.appendChild(css.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4f3f0);
scene.fog = new THREE.Fog(0xf4f3f0, 60, 140);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c8, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.position.set(-12, 25, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -14, near: 1, far: 80 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 300);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 3;
controls.maxDistance = 60;
const rig3d = buildRig(scene);
camera.position.copy(rig3d.focus.overview.pos);
controls.target.copy(rig3d.focus.overview.target);
function viewOffset() {
  const n = getComputedStyle(document.documentElement);
  const e = innerWidth > 820 ? parseFloat(n.getPropertyValue('--lw')) : 0,
    t = parseFloat(n.getPropertyValue('--rw'));
  camera.setViewOffset(innerWidth, innerHeight, (-(e - t) / 2) * 0.9, 0, innerWidth, innerHeight);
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
const ui = { run: true, speed: 1 / 12, pick: null, opts: { flows: true, speed: 1 }, spin: false, fly: null };
function flyTo(key) {
  const f = rig3d.focus[key];
  if (f) {
    ui.fly = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: f.pos.clone(), t1: f.target.clone() };
    document.querySelectorAll('.sb-views button').forEach((b) => b.classList.toggle('on', b.dataset.view === key));
  }
}

document.querySelectorAll('.sb-views button').forEach((el) =>
  el.addEventListener('click', () => {
    flyTo(el.dataset.view);
    select(el.dataset.view === 'overview' ? null : el.dataset.view);
  }),
);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pickables = Object.values(rig3d.pick).filter((v) => v.userData.pick !== 'hood');
function pickAt(n) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((n.clientX - r.left) / r.width) * 2 - 1, -((n.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  for (const t of ray.intersectObjects(pickables, true)) {
    let object = t.object;
    for (; object && !object.userData.pick;) object = object.parent;
    if (object) return object.userData.pick;
  }
  return null;
}

let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!(!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)) select(pickAt(e));
});
renderer.domElement.addEventListener('dblclick', (e) => {
  const k = pickAt(e);
  if (k && rig3d.focus[k]) flyTo(k);
});
let hoverT = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (now - hoverT < 60) return;
  hoverT = now;
  const k = pickAt(e);
  const tip = $('hoverTip');
  if (k && rig3d.pick[k]) {
    tip.hidden = false;
    tip.textContent = rig3d.pick[k].userData.name;
    tip.style.left = e.clientX + 'px';
    tip.style.top = e.clientY + 'px';
    renderer.domElement.style.cursor = 'pointer';
  } else {
    tip.hidden = true;
    renderer.domElement.style.cursor = '';
  }
});
document.addEventListener('click', (e) => {
  const target = e.target.closest('.eqlabel');
  if (target && target.dataset.key) {
    select(target.dataset.key);
    flyTo(target.dataset.key);
  }
});
function select(k) {
  if (k === 'product') k = 'product';
  ui.pick = k;
  document.querySelectorAll('.eqlabel').forEach((el) => el.classList.toggle('sel', !!k && el.dataset.key === k));
  const el = document.querySelector('.insetcard');
  el.hidden = !k || !(rig3d.focus[k] || k === 'product');
  if (k && rig3d.pick[k]) $('inspTitle').textContent = rig3d.pick[k].userData.name;
  renderInspector();
}

rig3d.focus.product = { pos: new THREE.Vector3(5, 3.5, 7), target: new THREE.Vector3(2.2, 1, 1.6) };
document.querySelectorAll('.ptabs').forEach((nav) =>
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const g = nav.dataset.group;
    nav.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll(`.tabpage[data-group="${g}"]`).forEach((p) => (p.hidden = p.dataset.page !== b.dataset.tab));
    if (g === 'charts') {
      drawTrend();
      renderEvents(true);
    }
    if (g === 'lab') labs.draw(b.dataset.tab);
  }),
);
const marks = [];
function markEvent() {
  marks.push({ t: plant.t });
  renderEvents(true);
  drawTrend();
}

function bindSlider(n, d, t, i) {
  const r = $(n);
  const s = $('o_' + n);
  r.addEventListener('input', () => (s.textContent = (+r.value).toFixed(d)));
  r.addEventListener('change', () => {
    i(+r.value);
    markEvent();
    refreshAll();
  });
  return () => {
    if (document.activeElement !== r) {
      r.value = t();
      s.textContent = (+t()).toFixed(d);
    }
  };
}

const sliderSync = [
  bindSlider(
    'spCB',
    3,
    () => plant.sp.cB,
    (n) => plant.setSP('cB', n),
  ),
  bindSlider(
    'spT',
    1,
    () => plant.sp.T,
    (n) => plant.setSP('T', n),
  ),
  bindSlider(
    'cA0',
    2,
    () => plant.feed.cA0,
    (cA0) => {
      plant.log(`Feed c_A0 → ${cA0} mol/L (known to the twin)`, 'sp');
      plant.feed.cA0 = cA0;
      plant.relin();
    },
  ),
  bindSlider(
    'T0',
    1,
    () => plant.feed.T0,
    (T0) => {
      plant.log(`Feed T₀ → ${T0} \xB0C (known to the twin)`, 'sp');
      plant.feed.T0 = T0;
      plant.relin();
    },
  ),
];
$('branch').addEventListener('change', (ev) => {
  plant.branch = ev.target.value;
  plant.log(`Operating branch → ${plant.branch}`, 'sp');
  plant.relin();
  plant.bumpless();
  markEvent();
  refreshAll();
});
function syncOperate() {
  sliderSync.forEach((v) => v());
  if (document.activeElement !== $('branch')) $('branch').value = plant.branch;
  const ss = plant.ss;
  const e = cBmax(plant.sp.T, plant.exNom());
  $('ssNote').innerHTML =
    `Target steady state: D = ${fmt(ss.D, 2)} h⁻\xB9 (F = ${fmt(ss.D * PAR.VR, 0)} L/h), Q̇<sub>K</sub> = ${fmt(ss.QK, 0)} kJ/h, T<sub>K</sub> = ${fmt(ss.TK, 1)} \xB0C. Maximum c<sub>B</sub> at ${fmt(plant.sp.T, 1)} \xB0C is ${fmt(e.cB, 3)} mol/L at D = ${fmt(e.D, 2)} h⁻\xB9.${ss.feasible ? '' : ` <b style="color:var(--red)">Infeasible: ${ss.reason || 'inputs outside limits'}.</b>`}`;
}

document.querySelectorAll('[data-sc]').forEach((el) =>
  el.addEventListener('click', () => {
    const sc = el.dataset.sc;
    const t = plant;
    if (sc === 'cb1') t.setSP('cB', 1);
    if (sc === 't120') {
      t.setSP('cB', 1);
      t.setSP('T', 110);
    }
    if (sc === 'max') {
      const i = cBmax(t.sp.T, t.exNom());
      t.setSP('cB', +(i.cB - 0.001).toFixed(3));
    }
    if (sc === 'low') {
      t.setSP('cB', 1);
      t.branch = 'low';
      t.log('Operating branch → low (D below the c_B maximum)', 'sp');
      t.relin();
      t.bumpless();
    }
    if (sc === 'feed') {
      t.setFault(3, true);
      syncFaults();
    }
    if (sc === 'hot') {
      t.setFault(4, true);
      syncFaults();
    }
    markEvent();
    refreshAll();
  }),
);
document.querySelector('[data-sc="t120"]').innerHTML = 'T → 110 °C, c<sub>B</sub> 1.00';
document.querySelectorAll('input[name=mode]').forEach((el) =>
  el.addEventListener('change', () => {
    plant.setMode(el.value);
    renderCtl();
    markEvent();
  }),
);
$('cbSrc').addEventListener('change', (e) => {
  plant.cbSrc = e.target.value;
  plant.log(`c_B feedback → ${e.target.selectedOptions[0].textContent}`, 'sp');
  plant.bumpless();
  markEvent();
});
function renderCtl() {
  document.querySelectorAll('input[name=mode]').forEach((el) => (el.checked = el.value === plant.mode));
  $('cbSrc').value = plant.cbSrc;
  const n = plant;
  const pi = n.pi;
  const mpcOpt = n.mpcOpt;
  let i = '';
  if (n.mode === 'manual') {
    i = `<p class="hint">Inputs are held. Move them by hand to explore open-loop behaviour.</p><label>Dilution rate D <output id="o_mD">${fmt(n.man[0], 2)}</output> h⁻\xB9<input type="range" min="${LIM.D[0]}" max="${LIM.D[1]}" step="0.05" value="${n.man[0]}" data-man="0"></label><label>Jacket heat Q̇<sub>K</sub> <output id="o_mQ">${fmt(n.man[1], 0)}</output> kJ/h<input type="range" min="${LIM.QK[0]}" max="${LIM.QK[1]}" step="10" value="${n.man[1]}" data-man="1"></label>`;
  } else if (n.mode === 'pi') {
    const fn = (s, a, o, l) =>
      `<div class="loop"><div class="lh"><b>${s}</b><span>${a}</span></div><div class="tune">K<sub>c</sub><input type="number" step="any" value="${pi[o].kc}" data-kc="${o}"> ${l} \xB7 τ<sub>I</sub><input type="number" step="any" value="${+(pi[o].ti * 60).toFixed(2)}" data-ti="${o}"> min \xB7 IAE <b id="iae${o}">–</b></div></div>`;
    i = fn('TC-1', 'Reactor T → Q̇<sub>K</sub>', 'T', '(kJ/h)/K') + fn('AC-1', 'c<sub>B</sub> → D (sign follows the branch)', 'cB', 'h⁻¹/(mol/L)');
    i += `<div class="note">The steady-state gain ∂c<sub>B</sub>/∂D changes sign at the c<sub>B</sub> maximum, so the composition loop's action must match the branch (${n.branch === 'high' ? 'reverse-acting on the high branch' : 'direct-acting on the low branch'}). Near the maximum the gain → 0 and any fixed-gain PI degrades; Labs → Identification shows why.</div>`;
  } else {
    i = `<div class="loop"><div class="lh"><b>${n.mode === 'mpc' ? 'MPC' : 'NMPC'}</b><span>${n.mode === 'mpc' ? 'QP by accelerated projected gradient' : 'projected gradient on RK4 shooting'}</span></div>
      <div class="tune">Weight c<sub>B</sub><input type="number" step="any" value="${mpcOpt.q[0]}" data-mq="0"> \xB7 T<input type="number" step="any" value="${mpcOpt.q[1]}" data-mq="1"></div>
      <div class="tune">Move penalty r<input type="number" step="any" value="${mpcOpt.r}" data-mr="1"> \xB7 T<sub>s</sub><input type="number" step="1" value="${mpcOpt.Ts}" data-mts="1"> s</div>
      <div class="tune" id="mpcInfo">–</div></div>
      <div class="note">${n.mode === 'mpc' ? 'Linearised at the target steady state; the EKF feed-concentration estimate enters as a measured disturbance, giving offset-free tracking near the operating point. Far from it, or across the c<sub>B</sub> maximum, the linear model has the wrong gain sign.' : 'Predicts with the full nonlinear model (24 steps × 20 s, 5 move blocks) from the EKF state and feed-offset estimates, with a terminal cost and a soft input target that keep it on the chosen branch. Handles the gain reversal at the c<sub>B</sub> maximum.'}</div>`;
  }
  $('ctlBody').innerHTML = i;
  renderTrip();
}

function renderTrip() {
  $('tripBox').innerHTML = plant.tripped
    ? '<div class="note" style="border-color:var(--red)"><b>Interlock tripped</b> — feed stopped and full cooling applied.</div><button class="primary wide" id="btnTrip">Reset interlock</button>'
    : '';
  const btnTripEl = $('btnTrip');
  if (btnTripEl)
    btnTripEl.onclick = () => {
      plant.resetTrip();
      renderCtl();
      markEvent();
    };
}

$('ctlBody').addEventListener('input', (ev) => {
  const dataset = ev.target.dataset;
  if (dataset.man) {
    plant.man[+dataset.man] = +ev.target.value;
    $(+dataset.man ? 'o_mQ' : 'o_mD').textContent = fmt(+ev.target.value, +dataset.man ? 0 : 2);
  }
});
$('ctlBody').addEventListener('change', (ev) => {
  const dataset = ev.target.dataset;
  const t = +ev.target.value;
  const i = plant;
  if (dataset.man) {
    i.log(`Manual ${+dataset.man ? 'Q̇K' : 'D'} → ${t}`, 'sp');
    markEvent();
  }
  if (dataset.kc) {
    i.pi[dataset.kc].kc = t;
    i.log(`${dataset.kc} loop Kc → ${t}`, 'sp');
    i.bumpless();
    markEvent();
  }
  if (dataset.ti && t > 0) {
    i.pi[dataset.ti].ti = t / 60;
    i.log(`${dataset.ti} loop τI → ${t} min`, 'sp');
    i.bumpless();
    markEvent();
  }
  if (dataset.mq) {
    i.mpcOpt.q[+dataset.mq] = t;
    i.relin();
    i.bumpless();
    i.log(`MPC weight ${+dataset.mq ? 'T' : 'c_B'} → ${t}`, 'sp');
  }
  if (dataset.mr) {
    i.mpcOpt.r = t;
    i.relin();
    i.bumpless();
    i.log(`MPC move penalty → ${t}`, 'sp');
  }
  if (dataset.mts && t >= 5) {
    i.mpcOpt.Ts = t;
    i.relin();
    i.bumpless();
    i.log(`MPC sample time → ${t} s`, 'sp');
  }
});
renderCtl();
$('faultList').innerHTML = FAULTS.map(
  (v) =>
    `<label class="idv" id="frow${v.id}"><input type="checkbox" data-f="${v.id}"><span class="in"><span class="id">F${v.id}</span>${v.name} <span class="ty">${v.type}</span></span></label>`,
).join('');
$('faultList').addEventListener('change', (ev) => {
  const e = +ev.target.dataset.f;
  if (e) {
    plant.setFault(e, ev.target.checked);
    $('frow' + e).classList.toggle('on', ev.target.checked);
    markEvent();
  }
});
function syncFaults() {
  FAULTS.forEach((v) => {
    const el = document.querySelector(`[data-f="${v.id}"]`);
    el.checked = plant.faults[v.id];
    $('frow' + v.id).classList.toggle('on', plant.faults[v.id]);
  });
}

$('btnClearF').addEventListener('click', () => {
  for (let i = 1; i <= FAULTS.length; i++) {
    if (plant.faults[i]) plant.setFault(i, false);
  }
  syncFaults();
  markEvent();
});
$('thr').addEventListener('input', (ev) => {
  twin.thr = +ev.target.value;
  $('o_thr').textContent = (+ev.target.value).toFixed(1);
});
$('btnResync').addEventListener('click', () => {
  twin.resync(plant);
  plant.log('Twin re-synchronised with the plant state', 'ok');
  markEvent();
});
const optMap = {
  optFlows: (v) => (ui.opts.flows = v),
  optTags: (v) => document.body.classList.toggle('notags', !v),
  optValves: (v) => document.body.classList.toggle('novalves', !v),
  optLabels: (v) => document.body.classList.toggle('nolabels', !v),
  optSpin: (v) => (ui.spin = v),
};
for (const id in optMap) $(id).addEventListener('change', (e) => optMap[id](e.target.checked));
function togglePlay() {
  ui.run = !ui.run;
  $('btnPlay').textContent = ui.run ? '❚❚' : '▶';
  $('runState').textContent = ui.run ? '● running' : '❚❚ paused';
}

$('btnPlay').addEventListener('click', togglePlay);
$('speed').addEventListener('change', (e) => (ui.speed = +e.target.value));
$('btnFF').addEventListener('click', () => {
  $('busy').hidden = false;
  setTimeout(() => {
    plant.advance(1);
    $('busy').hidden = true;
    renderCtl();
    refreshAll();
  }, 30);
});
$('btnReset').addEventListener('click', () => {
  plant.reset();
  twin.reset(plant);
  marks.length = 0;
  plant.log('Plant restarted at the Chen et al. (1995) operating point', 'ok');
  syncFaults();
  renderCtl();
  refreshAll();
});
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
const fmtTime = (n) => {
  const e = Math.floor(n + 1e-9);
  const t = Math.floor((n - e) * 60 + 0.000001);
  return `${e} h ${String(t).padStart(2, '0')} min`;
};
const MODE_NAMES = { manual: 'Manual', pi: 'Decentralised PI', mpc: 'Linear MPC', nmpc: 'Nonlinear MPC' };
let alarmOpen = false;
function renderAlarms() {
  const alarmList = plant.alarmList || [];
  $('alarms').innerHTML = alarmList.length
    ? alarmList
        .slice(0, 2)
        .map((v) => `<span class="alm ${v.sev}" title="${v.txt}">${v.txt}</span>`)
        .join('') +
      (alarmList.length > 2
        ? `<span class="alm" title="${alarmList
            .slice(2)
            .map((v) => v.txt)
            .join(' · ')}">+${alarmList.length - 2}</span>`
        : '')
    : '<span class="alm ok">✓ On target, within limits</span>';
  const faults = plant.faults.map((fault, i) => (fault ? 'F' + i : '')).filter(Boolean);
  $('modeTxt').textContent =
    `${MODE_NAMES[plant.mode]} \xB7 c_B ${fmt(plant.sp.cB, 3)} mol/L \xB7 T ${fmt(plant.sp.T, 1)} \xB0C \xB7 ${plant.branch} branch${faults.length ? ' · ' + faults.join(', ') : ''}`;
  if (plant.tripped !== alarmOpen) {
    alarmOpen = plant.tripped;
    renderTrip();
  }
}

const kvRows = (rows) =>
  `<div class="kv">${rows.map((r) => (r.length === 1 ? `<div class="grp">${r[0]}</div>` : `<div class="k">${r[0]}</div><div class="v">${r[1]}</div>`)).join('')}</div>`;
const gauge = (n, e, frac, mark) =>
  `<div class="gauge"><div class="lbl"><span>${n}</span><b>${e}</b></div><div class="bar"><i class="${frac > 1 ? 'bad' : frac > 0.85 ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i>${mark != null ? `<em style="left:${mark * 100}%"></em>` : ''}</div></div>`;
function renderInspector() {
  const n = plant;
  const x = n.x;
  const pick = ui.pick;
  const i = n.exTrue();
  const r = rates(x[0], x[1], x[2], i.kin);
  const s = n.econ();
  const a = n.actual();
  let o = '';
  const l = (r.r1 - r.r2) / Math.max(1e-9, r.r1 + r.r3),
    c = x[1] / Math.max(1e-9, i.cA0);
  if (!pick) {
    o = `<h3>Reactor overview <small>\xB7 Van de Vusse benchmark (Klatt & Engell 1998)</small></h3>
    <div class="kpis">
      <div class="kpi hl"><div class="l">Product c<sub>B</sub> (EKF)</div><div class="v">${fmt(n.ekf.x[1], 3)} <small>mol/L</small></div><div class="l2">set-point ${fmt(n.sp.cB, 3)} \xB7 HPLC ${fmt(n.an.cB, 3)}</div></div>
      <div class="kpi hl"><div class="l">Reactor T</div><div class="v">${fmt(n.meas.T, 1)} <small>\xB0C</small></div><div class="l2">set-point ${fmt(n.sp.T, 1)} \xB7 alarm ${LIM.Tmax}</div></div>
      <div class="kpi"><div class="l">Production of B</div><div class="v">${fmt(s.prod, 1)} <small>mol/h</small></div><div class="l2">F = ${fmt(a[0] * PAR.VR, 0)} L/h</div></div>
      <div class="kpi"><div class="l">Margin</div><div class="v">${fmt(s.profit, 0)} <small>€/h</small></div><div class="l2">B value − A cost − cooling</div></div>
    </div>
    ${gauge(`Reactor temperature (alarm ${LIM.Tmax}, trip ${LIM.Ttrip} \xB0C)`, fmt(n.meas.T, 1) + ' °C', (n.meas.T - 90) / (LIM.Ttrip - 90), (LIM.Tmax - 90) / (LIM.Ttrip - 90))}
    ${gauge(`Dilution rate D (${LIM.D[0]}–${LIM.D[1]} h⁻\xB9)`, fmt(a[0], 2) + ' h⁻¹', (a[0] - LIM.D[0]) / (LIM.D[1] - LIM.D[0]))}
    ${gauge('Cooling used −Q̇<sub>K</sub> (max 9000 kJ/h)', fmt(-a[1], 0) + ' kJ/h', -a[1] / -LIM.QK[0])}
    ${kvRows([['Reactor (true state)'], ['c<sub>A</sub> · c<sub>B</sub>', `${fmt(x[0], 3)} \xB7 ${fmt(x[1], 3)} mol/L`], ['c<sub>C</sub> · c<sub>D</sub>', `${fmt(n.xp[0], 3)} \xB7 ${fmt(n.xp[1], 3)} mol/L`], ['T · T<sub>K</sub>', `${fmt(x[2], 2)} \xB7 ${fmt(x[3], 2)} \xB0C`], ['Selectivity to B', fmt(l * 100, 1) + ' %'], ['Yield c<sub>B</sub>/c<sub>A0</sub>', fmt(c * 100, 1) + ' %'], ['Estimator'], ['EKF ĉ<sub>A</sub> · ĉ<sub>B</sub>', `${fmt(n.ekf.x[0], 3)} \xB7 ${fmt(n.ekf.x[1], 3)}`], ['EKF feed offsets Δĉ<sub>A0</sub> · ΔT̂<sub>0</sub>', `${fmt(n.ekf.x[4], 3)} mol/L \xB7 ${fmt(n.ekf.x[5], 2)} K`], ['True feed c<sub>A0</sub> · T<sub>0</sub>', `${fmt(i.cA0, 2)} mol/L \xB7 ${fmt(i.T0, 1)} \xB0C`], ['Operation'], ['Controller', MODE_NAMES[n.mode] + (n.tripped ? ' · TRIPPED' : '')], ['c<sub>B</sub> feedback', n.cbSrc === 'ekf' ? 'EKF' : 'HPLC analyser'], ['Branch', n.branch], ['Twin residuals', twin.rf.map((v) => fmt(v, 2)).join(' · ')]])}`;
  } else if (pick === 'reactor') {
    const ss = n.ss;
    o =
      kvRows([
        ['Concentrations (mol/L)'],
        ['A (reactant, cyclopentadiene)', fmt(x[0], 3)],
        ['B (product, cyclopentenol)', fmt(x[1], 3)],
        ['C (cyclopentanediol)', fmt(n.xp[0], 3)],
        ['D (dicyclopentadiene)', fmt(n.xp[1], 3)],
        ['Reaction rates (mol/L/h)'],
        ['r₁ = k₁c<sub>A</sub>  (A → B)', fmt(r.r1, 2)],
        ['r₂ = k₂c<sub>B</sub>  (B → C)', fmt(r.r2, 2)],
        ['r₃ = k₃c<sub>A</sub>²  (2A → D)', fmt(r.r3, 2)],
        ['k₁ · k₂ · k₃', `${fmt(r.k1, 2)} \xB7 ${fmt(r.k2, 2)} \xB7 ${fmt(r.k3, 3)}`],
        ['Energy'],
        ['Heat of reaction', fmt(-(r.r1 * PAR.dH[0] + r.r2 * PAR.dH[1] + r.r3 * PAR.dH[2]) * PAR.VR, 0) + ' kJ/h released'],
        ['Through jacket wall', fmt(PAR.kw * PAR.AR * i.kwf * (x[3] - x[2]), 0) + ' kJ/h'],
        ['Residence time', fmt(60 / a[0], 2) + ' min'],
        ['Target steady state'],
        ['D · Q̇<sub>K</sub>', `${fmt(ss.D, 2)} h⁻\xB9 \xB7 ${fmt(ss.QK, 0)} kJ/h`],
      ]) +
      '<div class="note">B is the desired intermediate. Too short a residence time leaves A unconverted; too long lets B react on to C. That trade-off gives the c<sub>B</sub> maximum and the sign change of the gain.</div>';
  } else if (pick === 'thermo') {
    o =
      kvRows([
        ['Jacket'],
        ['Q̇<sub>K</sub> commanded', fmt(n.u[1], 0) + ' kJ/h'],
        ['Q̇<sub>K</sub> delivered', fmt(a[1], 0) + ' kJ/h' + (n.faults[6] ? ' (limited, F6)' : '')],
        ['Jacket T<sub>K</sub>', fmt(x[3], 2) + ' °C (measured ' + fmt(n.meas.TK, 2) + ')'],
        ['k<sub>w</sub>A<sub>R</sub>', fmt(PAR.kw * PAR.AR * i.kwf, 0) + ' kJ/(h·K)'],
        ['Coolant mass · c<sub>p</sub>', `${PAR.mK} kg \xB7 ${PAR.cpK} kJ/(kg\xB7K)`],
      ]) +
      '<div class="note">Q̇<sub>K</sub> ≤ 0 means heat removal. The plant can only cool, so temperatures that need heat input are unreachable (watch the steady-state note on the Operate tab).</div>';
  } else if (pick === 'feed') {
    o = kvRows([
      ['Feed'],
      ['Flow F', fmt(a[0] * PAR.VR, 1) + ' L/h' + (n.faults[5] ? ' (pump −15 %, F5)' : '')],
      ['D = F/V<sub>R</sub>', fmt(a[0], 2) + ' h⁻¹'],
      ['c<sub>A0</sub> nominal / true', `${fmt(n.feed.cA0, 2)} / ${fmt(i.cA0, 2)} mol/L`],
      ['T<sub>0</sub> nominal / true', `${fmt(n.feed.T0, 1)} / ${fmt(i.T0, 1)} \xB0C`],
      ['Feed cost', fmt(a[0] * PAR.VR * n.feed.cA0 * 4, 0) + ' €/h'],
    ]);
  } else if (pick === 'product') {
    o = kvRows([
      ['Product stream'],
      ['Flow', fmt(a[0] * PAR.VR, 1) + ' L/h'],
      ['B produced', fmt(s.prod, 1) + ' mol/h'],
      ['Unconverted A', fmt(a[0] * PAR.VR * x[0], 1) + ' mol/h'],
      ['Margin', fmt(s.profit, 0) + ' €/h'],
    ]);
  } else if (pick === 'analyser') {
    o =
      kvRows([
        ['HPLC'],
        ['Last c<sub>B</sub> result', fmt(n.an.cB, 3) + ' mol/L'],
        ['Last c<sub>A</sub> result', fmt(n.an.cA, 3) + ' mol/L'],
        ['True c<sub>B</sub> now', fmt(x[1], 3) + ' mol/L'],
        ['Sampling · delay', '2 min · 2 min'],
        ['Drift (F8)', fmt(n.fs.drift, 3) + ' mol/L'],
      ]) +
      '<div class="note">The analyser is slow and delayed. The EKF fuses it with the fast temperature measurements to estimate c<sub>A</sub>, c<sub>B</sub> and the unknown feed concentration every 5 s.</div>';
  } else if (pick === 'daq') {
    const h = n.mode === 'nmpc' ? n.nmpc : n.mode === 'mpc' ? n.lmpc : null;
    o = kvRows([
      ['Control PC'],
      ['Mode', MODE_NAMES[n.mode]],
      ['Commanded D · Q̇<sub>K</sub>', `${fmt(n.u[0], 2)} \xB7 ${fmt(n.u[1], 0)}`],
      ['MPC first move', h?.U ? 'computed' : '–'],
      ['NMPC cost', fmt(h?.cost, 3)],
      ['Twin alarm', twin.alarm || 'none'],
    ]);
  }
  $('inspector').innerHTML = o;
}

const GROUPS = {
  conc: [
    ['c_B true (dashed = set-point)', (n) => n.x[1], 'mol/L', null, (n) => n.sp.cB],
    ['c_B HPLC analyser', (n) => n.an, 'mol/L', null, (n) => n.x[1]],
    ['c_A', (n) => n.x[0], 'mol/L'],
    ['c_C + c_D', (n) => n.xp[0] + n.xp[1], 'mol/L'],
  ],
  temp: [
    ['Reactor T (dashed = set-point)', (n) => n.m.T, '°C', LIM.Tmax, (n) => n.sp.T],
    ['Jacket T_K', (n) => n.m.TK, '°C'],
    ['Feed T₀ (true)', () => NaN, '°C'],
  ],
  inp: [
    ['Dilution rate D', (n) => n.u[0], 'h⁻¹'],
    ['Jacket heat Q̇_K', (n) => n.u[1], 'kJ/h'],
    ['Feed c_A0 (true)', (n) => n.cA0, 'mol/L'],
  ],
  econ: [
    ['Margin', (n) => n.ec.profit, '€/h'],
    ['Production of B', (n) => n.ec.prod, 'mol/h'],
    ['c_B', (n) => n.x[1], 'mol/L'],
  ],
  est: [
    ['c_B: EKF (dashed = true)', (n) => n.ekf[1], 'mol/L', null, (n) => n.x[1]],
    ['c_A: EKF (dashed = true)', (n) => n.ekf[0], 'mol/L', null, (n) => n.x[0]],
    ['Feed c_A0 offset: EKF (dashed = true)', (n) => n.ekf[4], 'mol/L', null, (n) => n.cA0 - plant.feed.cA0],
    ['Feed T₀ offset: EKF (dashed = true)', (n) => n.ekf[5], 'K', null, (n) => n.T0 - plant.feed.T0],
  ],
  resid: RESIDUALS.map(([n], i) => [`Residual: ${n}`, (t) => t.res?.r[i], 'norm.', 'thr']),
};
GROUPS.temp.pop();
function drawTrend() {
  const n = $('chTrend');
  if (!n || n.offsetParent === null) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const clientWidth = n.clientWidth;
  const clientHeight = n.clientHeight;
  if (n.width !== Math.round(clientWidth * dpr)) {
    n.width = Math.round(clientWidth * dpr);
    n.height = Math.round(clientHeight * dpr);
  }
  const g = n.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, clientWidth, clientHeight);
  const grp = GROUPS[$('trendKey').value];
  const th = +$('trendWin').value,
    tNow = plant.t;
  const head = Math.max(0, tNow - th);
  const hist = plant.hist.filter((h) => h.t >= head);
  const length = grp.length,
    d = clientHeight / length;
  let d2 = 8;
  let padR = 8;
  grp.forEach(([v, f, g2, p, b], i) => {
    const D = i * d + 18;
    const U = (i + 1) * d - 8;
    const vals = hist.map(f).filter(Number.isFinite);
    const C = b ? hist.map(b).filter(Number.isFinite) : [];
    const A = (p === 'thr' ? [twin.thr, -twin.thr] : p != null ? [p] : []).filter((v) => p === 'thr' || vals.some((val) => val > v - 15));
    let lo = Math.min(...vals, ...C, ...A);
    let hi = Math.max(...vals, ...C, ...A);
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    if (hi - lo < 0.001 + Math.abs(hi) * 0.004) {
      const Z = (hi + lo) / 2;
      const Ee = Math.max(0.01, Math.abs(Z) * 0.004);
      lo = Z - Ee;
      hi = Z + Ee;
    }
    const pad = (hi - lo) * 0.1;
    lo -= pad;
    hi += pad;
    const fn = (Z) => d2 + ((Z - head) / Math.max(0.000001, tNow - head)) * (clientWidth - d2 - padR);
    const fn2 = (v) => U - ((v - lo) / (hi - lo)) * (U - D);
    g.fillStyle = i % 2 ? '#f7f6f3' : '#fff';
    g.fillRect(0, i * d, clientWidth, d);
    g.strokeStyle = '#9b000055';
    g.setLineDash([2, 3]);
    for (const Z of marks) {
      if (Z.t >= head) {
        g.beginPath();
        g.moveTo(fn(Z.t), D - 6);
        g.lineTo(fn(Z.t), U);
        g.stroke();
      }
    }
    g.setLineDash([]);
    for (const sp of A) {
      g.strokeStyle = '#c5050c99';
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(d2, fn2(sp));
      g.lineTo(clientWidth - padR, fn2(sp));
      g.stroke();
      g.setLineDash([]);
    }
    const fn3 = (Z, strokeStyle, lineWidth, D) => {
      g.strokeStyle = strokeStyle;
      g.lineWidth = lineWidth;
      g.setLineDash(D || []);
      g.beginPath();
      let J = false;
      for (const se of hist) {
        const q = Z(se);
        if (!Number.isFinite(q)) {
          J = false;
          continue;
        }
        if (J) {
          g.lineTo(fn(se.t), fn2(q));
        } else {
          g.moveTo(fn(se.t), fn2(q));
        }
        J = true;
      }
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    };
    if (b) fn3(b, '#282728aa', 1.2, [5, 4]);
    fn3(f, '#c5050c', 1.6);
    g.font = '600 11px "Red Hat Text",system-ui,sans-serif';
    g.fillStyle = '#282728';
    g.textAlign = 'left';
    g.fillText(v + (typeof p == 'number' ? `  (alarm ${p})` : ''), d2, i * d + 13);
    const ee = vals.at(-1);
    g.textAlign = 'right';
    g.fillStyle = '#c5050c';
    g.fillText(`${fmt(ee, Math.abs(ee) >= 100 ? 0 : Math.abs(ee) >= 10 ? 1 : 3)} ${g2}`, clientWidth - padR, i * d + 13);
    g.fillStyle = '#646569';
    g.font = '500 10px "Red Hat Mono",monospace';
    const d3 = hi - lo > 20 ? 0 : hi - lo > 2 ? 1 : 3;
    g.fillText(fmt(hi - pad, d3), clientWidth - padR, D + 9);
    g.fillText(fmt(lo + pad, d3), clientWidth - padR, U - 1);
  });
  g.fillStyle = '#646569';
  g.font = '500 10px "Red Hat Mono",monospace';
  g.textAlign = 'left';
  g.fillText(fmtTime(head), d2, clientHeight - 1);
}

$('trendKey').addEventListener('change', drawTrend);
$('trendWin').addEventListener('change', drawTrend);
let lastEventCount = -1;
function renderEvents(n) {
  if (!(!n && lastEventCount === plant.events.length && plant.events[0] === ui.ev0)) {
    lastEventCount = plant.events.length;
    ui.ev0 = plant.events[0];
    $('eventLog').innerHTML = plant.events
      .slice(0, 150)
      .map(
        (event) =>
          `<li class="${event.kind === 'trip' ? 'bad' : event.kind}"><b>${fmtTime(event.t).replace(' min', '′')}</b><span>${event.msg}</span></li>`,
      )
      .join('');
  }
}

function toggleEq(force) {
  const p = $('eqPanel');
  p.hidden = force === void 0 ? !p.hidden : !force;
  if (!p.hidden) renderEq();
}

$('btnEq').addEventListener('click', () => toggleEq());
$('eqClose').addEventListener('click', () => toggleEq(false));
const tex = (n) => katex.renderToString(n, { displayMode: true, throwOnError: false });
const eqBlock = (n, e, t, i, r) =>
  `<div class="eqblk"><div class="eqhead"><span>${n}</span>${e ? `<em>${e}</em>` : ''}</div>${t.map(tex).join('')}${i ? `<div class="live"><span class="livetag">LIVE</span>${i.map(tex).join('')}</div>` : ''}${r ? `<div class="eqnote">${r}</div>` : ''}</div>`;

// equations panel: general form and live values
function renderEq() {
  const n = plant;
  const t = fmt;
  const x = n.x;
  const i = n.exTrue();
  const r = rates(x[0], x[1], x[2], i.kin);
  const s = n.actual();
  const r2 = [];
  let o = null;
  try {
    o = linearAnalysis(n.ss.feasible ? n.ss : { ...n.ss }, n.exNom());
  } catch {
    o = null;
  }
  r2.push(
    '<div class="eqnote">Van de Vusse (1964) reaction scheme in a jacketed CSTR, with the parameters of Chen et al. (1995) and the benchmark set-up of Klatt &amp; Engell (1998). States c<sub>A</sub>, c<sub>B</sub>, T, T<sub>K</sub>; inputs D = F/V<sub>R</sub> and Q̇<sub>K</sub>; time in hours. RK4 with Δt = 1 s.</div>',
  );
  r2.push('<h5>1 · Kinetics</h5>');
  r2.push(
    eqBlock(
      'Arrhenius rate constants',
      'A → B → C, 2A → D',
      [
        'k_i(T) = k_{i0}\\exp\\!\\Big(\\frac{-E_i}{T + 273.15}\\Big),\\qquad k_{10} = k_{20} = 1.287\\times10^{12}\\,\\text{h}^{-1},\\; k_{30} = 9.043\\times10^{9}\\,\\tfrac{\\text{L}}{\\text{mol h}}',
        'E_1/R = E_2/R = 9758.3\\,\\text{K},\\qquad E_3/R = 8560\\,\\text{K}',
      ],
      [
        `k_1 = ${t(r.k1, 2)},\\; k_2 = ${t(r.k2, 2)}\\;\\text{h}^{-1},\\quad k_3 = ${t(r.k3, 4)}\\;\\text{L/(mol h)}\\quad (T = ${t(x[2], 2)}\\,^\\circ\\text{C})`,
      ],
    ),
  );
  r2.push('<h5>2 · Material and energy balances</h5>');
  r2.push(
    eqBlock(
      'Component balances',
      '',
      ['\\dot c_A = D\\,(c_{A0} - c_A) - k_1c_A - k_3c_A^2,\\qquad \\dot c_B = -D\\,c_B + k_1c_A - k_2c_B'],
      [
        `\\dot c_A = ${t(s[0], 2)}(${t(i.cA0, 2)} - ${t(x[0], 3)}) - ${t(r.r1, 2)} - ${t(r.r3, 2)},\\qquad \\dot c_B = -${t(s[0], 2)}\\cdot${t(x[1], 3)} + ${t(r.r1, 2)} - ${t(r.r2, 2)}`,
      ],
    ),
  );
  r2.push(
    eqBlock(
      'Reactor and jacket energy balances',
      '',
      [
        '\\dot T = D\\,(T_0 - T) - \\frac{k_1c_A\\Delta H_{AB} + k_2c_B\\Delta H_{BC} + k_3c_A^2\\Delta H_{AD}}{\\rho c_p} + \\frac{k_wA_R}{\\rho c_p V_R}(T_K - T)',
        '\\dot T_K = \\frac{\\dot Q_K + k_wA_R\\,(T - T_K)}{m_Kc_{pK}},\\qquad \\Delta H = (4.2,\\,-11.0,\\,-41.85)\\;\\text{kJ/mol}',
      ],
      [
        `T = ${t(x[2], 2)},\\; T_K = ${t(x[3], 2)}\\,^\\circ\\text{C},\\quad \\dot Q_K = ${t(s[1], 0)}\\;\\text{kJ/h},\\quad k_wA_R = ${t(PAR.kw * PAR.AR * i.kwf, 0)}\\;\\text{kJ/(h K)}`,
      ],
    ),
  );
  r2.push('<h5>3 · Steady state and input multiplicity</h5>');
  r2.push(
    eqBlock(
      'Closed-form steady state at fixed T',
      '',
      [
        'c_A^{ss} = \\frac{-(D + k_1) + \\sqrt{(D + k_1)^2 + 4k_3Dc_{A0}}}{2k_3},\\qquad c_B^{ss} = \\frac{k_1c_A^{ss}}{D + k_2}',
        '\\frac{\\partial c_B^{ss}}{\\partial D} = 0 \\;\\text{at}\\; D^\\star(T):\\quad \\text{one } c_B \\text{ set-point} < c_B^{\\max} \\text{ is reached by two dilution rates}',
      ],
      [
        `c_B^{\\max}(${t(n.sp.T, 1)}\\,^\\circ\\text{C}) = ${t(cBmax(n.sp.T, n.exNom()).cB, 3)}\\;\\text{at}\\;D^\\star = ${t(cBmax(n.sp.T, n.exNom()).D, 2)},\\quad \\text{target } D = ${t(n.ss.D, 2)}\\;(${n.branch})${o ? `,\\quad \\partial c_B/\\partial D = ${t(o.gD0, 4)}${o.zero ? `,\\; \\text{RHP zero at } s = ${t(o.zero, 1)}\\,\\text{h}^{-1}` : ''}` : ''}`,
      ],
      'On the low branch the D → c<sub>B</sub> transfer function has a right-half-plane zero: a feed increase first lowers c<sub>B</sub> (more washout) before raising it (inverse response).',
    ),
  );
  r2.push('<h5>4 · Estimation and control</h5>');
  r2.push(
    eqBlock(
      'Extended Kalman filter with a feed disturbance state',
      '',
      [
        '\\hat x = [\\hat c_A,\\hat c_B,\\hat T,\\hat T_K,\\Delta\\hat c_{A0},\\Delta\\hat T_0]^\\top,\\quad \\hat x_{k|k-1} = f(\\hat x_{k-1}, u),\\; P_{k|k-1} = F P F^\\top + Q',
        'K = PC^\\top(CPC^\\top + R)^{-1},\\quad y = [T,\\,T_K]\\;\\text{every 5 s},\\;\\; c_B^{HPLC}\\;\\text{every 2 min (delayed)}',
      ],
      [
        `\\hat c_A = ${t(n.ekf.x[0], 3)},\\; \\hat c_B = ${t(n.ekf.x[1], 3)},\\; \\Delta\\hat c_{A0} = ${t(n.ekf.x[4], 3)}\\;\\text{mol/L},\\; \\Delta\\hat T_0 = ${t(n.ekf.x[5], 2)}\\;\\text{K}`,
      ],
    ),
  );
  r2.push(
    eqBlock('Model predictive control', n.mode === 'mpc' ? 'linear (active)' : n.mode === 'nmpc' ? 'nonlinear (active)' : '', [
      '\\min_{\\Delta u}\\;\\sum_{k=1}^{N}\\Big[q_B\\Big(\\frac{\\hat c_{B,k} - c_B^{sp}}{0.2}\\Big)^2 + q_T\\Big(\\frac{\\hat T_k - T^{sp}}{5}\\Big)^2\\Big] + r\\sum_j \\Big\\|\\frac{\\Delta u_j}{u_{scale}}\\Big\\|^2',
      '\\text{s.t. } 3 \\le D \\le 35\\;\\text{h}^{-1},\\quad -9000 \\le \\dot Q_K \\le 0\\;\\text{kJ/h},\\quad T \\le 140\\,^\\circ\\text{C (soft, NMPC)}',
    ]),
  );
  r2.push('<h5>5 · Economics and twin</h5>');
  r2.push(
    eqBlock(
      'Operating margin',
      '',
      ['\\Phi = F\\,(p_B\\,c_B - p_A\\,c_{A0}) - p_Q\\,|\\dot Q_K|\\quad [\\text{EUR/h}]'],
      [`\\Phi = ${t(n.econ().profit, 1)}\\;\\text{EUR/h}`],
    ),
  );
  r2.push(
    eqBlock(
      'Parallel nominal model and residuals',
      '',
      [
        '\\dot{\\tilde x} = f(\\tilde x, u;\\,\\text{nominal}),\\qquad r = \\Big(\\frac{T - \\tilde T}{0.6},\\,\\frac{T_K - \\tilde T_K}{0.6},\\,\\frac{c_B^{HPLC} - \\tilde c_B}{0.04},\\,\\frac{\\Delta\\hat c_{A0}}{0.15},\\,\\frac{\\Delta\\hat T_0}{1.5}\\Big)',
      ],
      [`r = (${twin.rf.map((v) => t(v, 2)).join(',\\;')})`],
    ),
  );
  $('eqBody').innerHTML = r2.join('');
}

const labs = initLabs({ plant, twin, markEvent, renderCtl, syncFaults, syncOperate: () => syncOperate() });
function toggleLab(force) {
  const p = $('labPanel');
  p.hidden = force === void 0 ? !p.hidden : !force;
  if (!p.hidden) labs.draw(document.querySelector('.labtabs button.on').dataset.tab);
}

$('btnLab').addEventListener('click', () => toggleLab());
$('labClose').addEventListener('click', () => toggleLab(false));
function iaeLastHour(n) {
  const hist = plant.hist.filter((v) => v.t > plant.t - 1);
  let t = 0;
  for (let i = 1; i < hist.length; i++) {
    const r = hist[i].t - hist[i - 1].t;
    t += r * Math.abs(n === 'T' ? hist[i].m.T - hist[i].sp.T : hist[i].x[1] - hist[i].sp.cB);
  }
  return t;
}

function refreshAll() {
  $('simTime').textContent = fmtTime(plant.t);
  renderAlarms();
  syncOperate();
  renderInspector();
  drawTrend();
  renderEvents();
  for (const e of ['T', 'cB']) {
    const t = $('iae' + e);
    if (t) t.textContent = fmt(iaeLastHour(e), 3);
  }
  const mpcInfoEl = $('mpcInfo');
  if (mpcInfoEl) {
    const e = plant.mode === 'nmpc' ? plant.nmpc : plant.lmpc;
    mpcInfoEl.innerHTML = e?.pred
      ? `Predicted c<sub>B</sub> at horizon end ${fmt(e.pred.at(-2), 3)} \xB7 T ${fmt(e.pred.at(-1), 1)} \xB0C`
      : 'waiting for first solve…';
  }
  if (!$('labPanel').hidden) labs.tick(document.querySelector('.labtabs button.on').dataset.tab);
  if (!$('eqPanel').hidden && performance.now() - (ui.eqT || 0) > 1500) {
    ui.eqT = performance.now();
    renderEq();
  }
}

let last = performance.now();
let simAccumulator = 0;
const tmpV = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (ui.run) plant.advance(dt * ui.speed);
  ui.opts.speed = ui.speed * 60;
  rig3d.update(plant, ui.run ? dt : 0, now / 1000, ui.opts);
  for (const t of rig3d.tags) {
    t.o.getWorldPosition(tmpV);
    const show2 = t.pri || tmpV.distanceTo(camera.position) < 14;
    if (t.o.visible !== show2) t.o.visible = show2;
    if (!show2) continue;
    const v = t.fn(plant);
    t.v.textContent = fmt(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 2 : 3);
  }
  if (ui.fly) {
    ui.fly.t = Math.min(1, ui.fly.t + dt / 1.2);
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
  const el = document.querySelector('.insetcard');
  if (ui.pick && !el.hidden && rig3d.focus[ui.pick]) {
    const r = $('inset').getBoundingClientRect();
    if (r.width > 10 && r.bottom > 0) {
      const f = rig3d.focus[ui.pick];
      const off = f.pos
        .clone()
        .sub(f.target)
        .multiplyScalar(0.6)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin((now / 1000) * 0.3) * 0.5);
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
  simAccumulator += dt;
  if (simAccumulator > 0.3) {
    simAccumulator = 0;
    refreshAll();
  }
}

plant.log('Plant at the Chen et al. (1995) operating point: c_B 1.09 mol/L, T 114.2 °C · decentralised PI · c_B from the EKF', 'ok');
refreshAll();
requestAnimationFrame(frame);

// Fed-batch penicillin digital twin · main.js
// Entry point: renderer, panels, inspector, trends, equations panel and simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import katex from 'katex';
import './linalg.js';
import { LIM, FAULTS, PAR } from './model.js';
import './estimator.js';
import { Fermenter, MODE_NAMES } from './plant.js';
import { Twin, RESIDUALS } from './twin.js';
import { buildBay, FLOW_COLORS } from './scene.js';
import './chart.js';
import './labtools.js';
import { initLabs } from './labs.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const plant = new Fermenter(1);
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
scene.fog = new THREE.Fog(0xf4f3f0, 90, 200);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c8, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(-20, 40, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -20, near: 1, far: 120 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.2, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 4;
controls.maxDistance = 90;
const rig3d = buildBay(scene);
camera.position.copy(rig3d.focus.overview.pos);
controls.target.copy(rig3d.focus.overview.target);
function viewOffset() {
  const n = getComputedStyle(document.documentElement);
  const e = innerWidth > 820 ? parseFloat(n.getPropertyValue('--lw')) : 0,
    t = parseFloat(n.getPropertyValue('--rw'));
  camera.setViewOffset(innerWidth, innerHeight, (-(e - t) / 2) * 0.9, 0, innerWidth, innerHeight);
}

viewOffset();
const insetCam = new THREE.PerspectiveCamera(38, 1.6, 0.2, 300);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  css.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  viewOffset();
  camera.updateProjectionMatrix();
  drawTrend();
});
const ui = { run: true, speed: 1, pick: null, opts: { flows: true }, spin: false, fly: null, auto: true, doneT: null };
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
const pickables = Object.values(rig3d.pick);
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
  ui.pick = k;
  document.querySelectorAll('.eqlabel').forEach((el) => el.classList.toggle('sel', !!k && el.dataset.key === k));
  const card = document.querySelector('.insetcard');
  card.hidden = !k || !rig3d.focus[k];
  if (k && rig3d.pick[k]) $('inspTitle').textContent = rig3d.pick[k].userData.name;
  renderInspector();
}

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
      renderBatches();
    }
    if (g === 'lab') labs.draw(b.dataset.tab);
  }),
);
const marks = [];
function markEvent() {
  marks.push({ t: plant.t, seed: plant.seed });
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

const bindScale = (n, e) =>
  bindSlider(
    'sc' + n,
    2,
    () => plant.scale[n],
    (t) => {
      plant.scale[n] = t;
      plant.log(`${e} recipe \xD7 ${t}`, 'sp');
    },
  );
const sliderSync = [
  bindSlider(
    'tEnd',
    0,
    () => plant.tEnd,
    (tEnd) => {
      plant.tEnd = tEnd;
      plant.log(`Harvest time → ${tEnd} h`, 'sp');
    },
  ),
  bindScale('Fs', 'Sugar feed'),
  bindScale('Fpaa', 'PAA feed'),
  bindScale('Fg', 'Aeration'),
  bindScale('N', 'Agitation'),
  bindScale('Pg', 'Back-pressure'),
  bindSlider(
    'spT',
    1,
    () => plant.sp.T,
    (T) => {
      plant.log(`Temperature set-point → ${T} \xB0C`, 'sp');
      plant.sp.T = T;
    },
  ),
  bindSlider(
    'spPH',
    2,
    () => plant.sp.pH,
    (pH) => {
      plant.log(`pH set-point → ${pH}`, 'sp');
      plant.sp.pH = pH;
    },
  ),
];
$('optVar').addEventListener('change', (ev) => {
  plant.var = ev.target.checked;
  plant.log(`Batch-to-batch variability ${plant.var ? 'on' : 'off'} (from the next batch)`, 'sp');
});
$('optAuto').addEventListener('change', (ev) => (ui.auto = ev.target.checked));
$('btnHarvest').addEventListener('click', () => {
  plant.harvest();
  refreshAll();
});
function startNewBatch() {
  plant.newBatch();
  twin.reset(plant);
  marks.length = 0;
  ui.doneT = null;
  plant.log(`Batch ${plant.seed} inoculated \xB7 ${MODE_NAMES[plant.mode]}`, 'ok');
  syncFaults();
  renderCtl();
  refreshAll();
}

$('btnNew').addEventListener('click', startNewBatch);
function syncOperate() {
  sliderSync.forEach((v) => v());
  const n = plant.econ();
  $('batchNote').innerHTML =
    `Batch <b>${plant.seed}</b> \xB7 ${fmt(plant.t, 1)} of ${plant.tEnd} h${plant.done ? ' · <b>harvested</b>' : ''}. Penicillin so far ${fmt(n.Ptot, 0)} kg (${plant.dis.n} discharge${plant.dis.n === 1 ? '' : 's'}). ${plant.batches.length} completed batch${plant.batches.length === 1 ? '' : 'es'} in the library.`;
}

$('legend').innerHTML = [
  ['sugar', 'Sugar feed'],
  ['paa', 'PAA precursor'],
  ['air', 'Air'],
  ['offgas', 'Off-gas'],
  ['cw', 'Cooling water'],
  ['base', 'Base'],
  ['harvest', 'Broth discharge'],
]
  .map(([n, e]) => `<span><i style="background:#${FLOW_COLORS[n].toString(16).padStart(6, '0')}"></i>${e}</span>`)
  .join('');
document.querySelectorAll('input[name=mode]').forEach((el) =>
  el.addEventListener('change', () => {
    if (el.value === 'opt' && !plant.optRecipe) {
      renderCtl();
      return;
    }
    plant.setMode(el.value);
    renderCtl();
    markEvent();
  }),
);
function renderCtl() {
  document.querySelectorAll('input[name=mode]').forEach((el) => (el.checked = el.value === plant.mode));
  $('modeOpt').disabled = !plant.optRecipe;
  const n = plant;
  const pi = n.pi;
  let sp = n.sp,
    i = '';
  const fn = (a, o, l, c, h = 'h') =>
    `<div class="loop"><div class="lh"><b>${a}</b><span>${o}</span></div><div class="tune">K<sub>c</sub><input type="number" step="any" value="${pi[l].kc}" data-kc="${l}"> ${c} \xB7 τ<sub>I</sub><input type="number" step="any" value="${pi[l].ti}" data-ti="${l}"> ${h}</div></div>`;
  const fn2 = (a, o, l, c = 'any') => `<div class="tune">${a}<input type="number" step="${c}" value="${sp[o]}" data-sp="${o}"> ${l}</div>`;
  if (n.mode === 'recipe')
    i =
      '<p class="hint">The sugar feed follows the time-based recipe (× the Operate multiplier), as in a standard sequential batch-control (SBC) operation. Nothing reacts to the culture.</p>';
  if (n.mode === 'opt') i = '<p class="hint">The sugar and PAA profiles found in Labs → Batch optimization replace the default recipe.</p>';
  if (n.mode === 'dostat')
    i = `<div class="loop"><div class="lh"><b>DO-stat</b><span>sugar trimmed by DO (after 30 h)</span></div>${fn2('DO set-point', 'DO', '%')}<div class="tune">K<sub>c</sub><input type="number" step="any" value="${pi.DO.kc}" data-kc="DO"> %/% \xB7 τ<sub>I</sub><input type="number" step="any" value="${pi.DO.ti}" data-ti="DO"> h</div></div><div class="note">More sugar → more growth and respiration → lower DO. Holding DO at its set-point uses the oxygen-transfer capacity fully, but sugar above what the culture needs represses penicillin synthesis.</div>`;
  if (n.mode === 'mu')
    i = `<div class="loop"><div class="lh"><b>\xB5-control</b><span>F<sub>s</sub> = σ(\xB5*)\xB7X̂\xB7V/S<sub>f</sub></span></div>${fn2('µ* growth phase', 'muX', 'h⁻¹')}${fn2('until X̂ reaches', 'Xt', 'g/L')}${fn2('µ* production phase', 'muP', 'h⁻¹')}</div><div class="note">Feed-forward feeding from the EKF soft sensor's biomass estimate (OUR online, offline assays every 12 h): fast exponential growth, then a slow production-phase growth rate.</div>`;
  if (n.mode === 'sctrl')
    i = `<div class="loop"><div class="lh"><b>AIC-S</b><span>at-line Raman sugar → feed (after 60 h)</span></div>${fn2('Sugar set-point', 'S', 'g/L')}<div class="tune">K<sub>c</sub><input type="number" step="any" value="${pi.S.kc}" data-kc="S"> (L/h)/(g/L) \xB7 τ<sub>I</sub><input type="number" step="any" value="${pi.S.ti}" data-ti="S"> h</div></div><div class="note">Holds residual sugar low but non-zero, where penicillin synthesis is not repressed (S\xB2/K<sub>I</sub> term) and growth is not starved. The Raman model has \xB10.015 g/L noise.</div>`;
  if (n.mode !== 'recipe' && n.mode !== 'opt')
    i += `<label class="row"><input type="checkbox" data-opt="doGuard" ${n.doGuard ? 'checked' : ''}> <span>DO guard: cut the feed below ${LIM.DOcrit + 5} % DO</span></label>`;
  i += `<h4>Precursor</h4><label class="row"><input type="checkbox" data-opt="paaCtl" ${n.paaCtl ? 'checked' : ''}> <span>PAA feedback on the soft-sensor estimate</span></label>${n.paaCtl ? fn2('PAA set-point', 'PAA', 'g/L') : ''}`;
  i +=
    '<h4>Regulatory loops</h4>' +
    fn('TIC', 'Temperature → cooling water', 'T', '(L/h)/K') +
    fn('pHIC', 'pH → base / acid (split range)', 'pH', '(L/h)/pH');
  $('ctlBody').innerHTML = i;
}

$('ctlBody').addEventListener('change', (ev) => {
  const dataset = ev.target.dataset;
  const t = +ev.target.value;
  const i = plant;
  if (dataset.kc) {
    i.pi[dataset.kc].kc = t;
    i.log(`${dataset.kc} loop Kc → ${t}`, 'sp');
    markEvent();
  }
  if (dataset.ti && t > 0) {
    i.pi[dataset.ti].ti = t;
    i.log(`${dataset.ti} loop τI → ${t} h`, 'sp');
    markEvent();
  }
  if (dataset.sp) {
    i.sp[dataset.sp] = t;
    i.log(`${dataset.sp} set-point → ${t}`, 'sp');
    markEvent();
  }
  if (dataset.opt) {
    i[dataset.opt] = ev.target.checked;
    i.log(`${dataset.opt === 'paaCtl' ? 'PAA feedback' : 'DO guard'} ${ev.target.checked ? 'on' : 'off'}`, 'sp');
    renderCtl();
    markEvent();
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
  plant.log('Twin re-synchronised with the soft-sensor state', 'ok');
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
    plant.advance(12);
    $('busy').hidden = true;
    refreshAll();
  }, 30);
});
$('btnReset').addEventListener('click', startNewBatch);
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
const fmtTime = (n) => `${n.toFixed(1)} h`;
function renderAlarms() {
  const alarmList = plant.alarmList || [];
  $('alarms').innerHTML = plant.done
    ? '<span class="alm ok">✓ Batch harvested</span>'
    : alarmList.length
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
      : '<span class="alm ok">✓ Batch on track</span>';
  const faults = plant.faults.map((fault, i) => (fault ? 'F' + i : '')).filter(Boolean);
  $('modeTxt').textContent =
    `Batch ${plant.seed} \xB7 ${MODE_NAMES[plant.mode].split(' (')[0]}${plant.paaCtl ? ' + PAA control' : ''}${faults.length ? ' · ' + faults.join(', ') : ''}`;
}

const kvRows = (rows) =>
  `<div class="kv">${rows.map((r) => (r.length === 1 ? `<div class="grp">${r[0]}</div>` : `<div class="k">${r[0]}</div><div class="v">${r[1]}</div>`)).join('')}</div>`;
const gauge = (n, e, frac, mark) =>
  `<div class="gauge"><div class="lbl"><span>${n}</span><b>${e}</b></div><div class="bar"><i class="${frac > 1 ? 'bad' : frac > 0.85 ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i>${mark != null ? `<em style="left:${mark * 100}%"></em>` : ''}</div></div>`;
function renderInspector() {
  const n = plant;
  const pick = ui.pick;
  const x = n.x;
  const aux = n.aux;
  const meas = n.meas;
  const s = n.actual();
  const a = n.econ();
  const x2 = n.ekf.x;
  let l = '';
  if (pick) {
    if (pick === 'vessel') {
      l =
        kvRows([
          ['Broth'],
          ['Volume', fmt(x[4], 2) + ' m³ (level ' + fmt(x[4] / (Math.PI * 2.1 * 2.1), 2) + ' m)'],
          ['Biomass · sugar', `${fmt(x[0], 2)} \xB7 ${fmt(x[1], 4)} g/L`],
          ['Penicillin · PAA', `${fmt(x[2], 2)} \xB7 ${fmt(x[3], 2)} g/L`],
          ['Temperature · pH', `${fmt(x[5], 2)} \xB0C \xB7 ${fmt(x[6], 2)}`],
          ...(x[7] > 0.0001 ? [['Contaminant', fmt(x[7], 3) + ' g/L']] : []),
          ['Kinetics'],
          ['Specific growth rate µ', fmt(aux.mu, 4) + ' h⁻¹'],
          ['Specific production q<sub>P</sub>', fmt(aux.qp * 1000, 3) + ' mg/(g·h)'],
          ['Sugar uptake σ', fmt(aux.sig, 4) + ' g/(g·h)'],
          ['Death k<sub>d</sub>', fmt(aux.kd, 4) + ' h⁻¹'],
          ['Oxygen'],
          ['True DO', fmt(aux.DO, 1) + ' %'],
          ['OUR', fmt(aux.our, 1) + ' mmol/(L·h)'],
          ['k<sub>L</sub>a · C*', `${fmt(aux.kla, 0)} h⁻\xB9 \xB7 ${fmt(aux.Cs, 3)} mmol/L`],
          ['Agitation power', fmt(aux.Pag, 0) + ' kW'],
          ['Discharges', n.dis.n + ' (' + fmt(n.acc.Vdis, 1) + ' m³)'],
        ]) +
        '<div class="note">Penicillin is a secondary metabolite: it is made fastest when growth is slow and sugar is low but non-zero. High sugar represses synthesis; no sugar starves the culture; low oxygen stops both.</div>';
    } else {
      if (pick === 'sugar') {
        l = kvRows([
          ['Sugar feed'],
          ['Commanded · actual', `${fmt(n.u.Fs, 1)} \xB7 ${fmt(s.Fs, 1)} L/h`],
          ['Feed concentration (nominal)', PAR.Sf + ' g/L'],
          ['Sugar fed', fmt(n.acc.sugar / 1000, 2) + ' t'],
          ['Sugar cost', fmt((n.acc.sugar * n.price.sugar) / 1000, 2) + ' k€'],
          ['Strategy', MODE_NAMES[n.mode]],
        ]);
      } else {
        if (pick === 'paa') {
          l =
            kvRows([
              ['Phenylacetic acid'],
              ['Feed', fmt(s.Fpaa, 2) + ' L/h of ' + PAR.Cpaa + ' g/L'],
              ['Broth PAA (true / estimated)', `${fmt(x[3], 2)} / ${fmt(x2[3], 2)} g/L`],
              ['PAA control', n.paaCtl ? 'on, set-point ' + n.sp.PAA + ' g/L' : 'off (recipe)'],
            ]) +
            '<div class="note">PAA is the side-chain precursor of penicillin G. Too little limits synthesis; too much is toxic, which cuts synthesis and so consumption, and the excess accumulates further — a positive feedback.</div>';
        } else {
          if (pick === 'air') {
            l = kvRows([
              ['Aeration'],
              ['Air flow', fmt(s.Fg, 1) + ' m³/min (setpoint ' + fmt(n.u.Fg, 1) + ')'],
              ['Agitation', fmt(s.N, 0) + ' rpm'],
              ['k<sub>L</sub>a', fmt(aux.kla, 0) + ' h⁻¹'],
              ['Oxygen transfer capacity k<sub>L</sub>a·C*', fmt(aux.kla * aux.Cs, 0) + ' mmol/(L·h)'],
            ]);
          } else {
            if (pick === 'offgas') {
              l =
                kvRows([
                  ['Off-gas analysis'],
                  ['O₂ · CO₂ out', `${fmt(meas.O2, 2)} \xB7 ${fmt(meas.CO2, 2)} %`],
                  ['OUR · CER', `${fmt(meas.OUR, 1)} \xB7 ${fmt(meas.CER, 1)} mmol/(L\xB7h)`],
                  ['Respiratory quotient', fmt(meas.CER / Math.max(1, meas.OUR), 3)],
                  ['Back-pressure', fmt(s.Pg, 2) + ' bar g'],
                  ['Saturation C*', fmt(aux.Cs, 3) + ' mmol/L'],
                ]) +
                '<div class="note">OUR and CER from the gas balance are the main online window on the culture; the soft sensor uses OUR to track biomass between offline assays.</div>';
            } else {
              if (pick === 'cooling') {
                l = kvRows([
                  ['Heat balance'],
                  ['Metabolic + agitation heat', fmt(aux.Qgen / 3600, 0) + ' kW'],
                  ['Removed by cooling water', fmt(aux.Qc / 3600, 0) + ' kW'],
                  ['Cooling water', fmt(s.Fc / 1000, 1) + ' m³/h'],
                  ['Water inlet temperature', fmt(n.exTrue().Tcw, 1) + ' °C'],
                  ['Water used', fmt(n.acc.cool / 1000, 0) + ' m³'],
                ]);
              } else {
                if (pick === 'ph') {
                  l = kvRows([
                    ['pH control'],
                    ['Measured pH', fmt(meas.pH, 3)],
                    ['Base · acid', `${fmt(s.Fb, 1)} \xB7 ${fmt(s.Fa, 1)} L/h`],
                    ['Expected base for this OUR', fmt((PAR.kA * meas.OUR * meas.V) / PAR.kB, 1) + ' L/h'],
                  ]);
                } else {
                  if (pick === 'harvest') {
                    l = kvRows([
                      ['Harvest'],
                      ['Broth discharged', fmt(n.acc.Vdis, 2) + ' m³'],
                      ['Penicillin in discharges', fmt(n.acc.Pharv, 0) + ' kg'],
                      ['In the vessel now', fmt(x[2] * x[4], 0) + ' kg'],
                    ]);
                  } else {
                    if (pick === 'daq')
                      l = kvRows([
                        ['DCS'],
                        ['Feeding', MODE_NAMES[n.mode]],
                        ['Soft sensor θ<sub>µ</sub> · θ<sub>qP</sub>', `${fmt(x2[4], 3)} \xB7 ${fmt(x2[5], 3)}`],
                        [
                          'Last offline assay',
                          n.off.X != null ? `${fmt(n.off.t, 0)} h: X ${fmt(n.off.X, 1)}, P ${fmt(n.off.P, 1)}, PAA ${fmt(n.off.PAA, 2)} g/L` : '–',
                        ],
                        ['Twin alarm', twin.alarm || 'none'],
                      ]);
                  }
                }
              }
            }
          }
        }
      }
    }
  } else {
    l = `<h3>Batch overview <small>\xB7 industrial penicillin fed-batch</small></h3>
    <div class="kpis">
      <div class="kpi hl"><div class="l">Penicillin titer (soft sensor)</div><div class="v">${fmt(x2[2], 1)} <small>g/L</small></div><div class="l2">last assay ${n.off.P != null ? fmt(n.off.P, 1) + ' g/L at ' + fmt(n.off.t, 0) + ' h' : '–'}</div></div>
      <div class="kpi hl"><div class="l">Batch time</div><div class="v">${fmt(n.t, 1)} <small>h</small></div><div class="l2">harvest at ${n.tEnd} h${n.done ? ' · done' : ''}</div></div>
      <div class="kpi"><div class="l">Penicillin produced</div><div class="v">${fmt(a.Ptot, 0)} <small>kg</small></div><div class="l2">yield ${fmt(a.yield * 100, 1)} % on sugar</div></div>
      <div class="kpi"><div class="l">Batch margin so far</div><div class="v">${fmt(a.profit / 1000, 1)} <small>k€</small></div><div class="l2">revenue − sugar, PAA, power, water</div></div>
    </div>
    ${gauge(`Dissolved oxygen (critical ${LIM.DOcrit} %)`, fmt(meas.DO, 0) + ' %', meas.DO / 200, LIM.DOcrit / 200)}
    ${gauge(`Broth volume (discharge at ${PAR.Vdis} m\xB3)`, fmt(meas.V, 1) + ' m³', meas.V / PAR.Vmax, PAR.Vdis / PAR.Vmax)}
    ${gauge('Cooling water', fmt(s.Fc / 1000, 1) + ' m³/h', s.Fc / LIM.Fc[1])}
    ${gauge('Batch progress', fmt((100 * n.t) / n.tEnd, 0) + ' %', n.t / n.tEnd)}
    ${kvRows([['Culture (true / soft sensor)'], ['Biomass X', `${fmt(x[0], 1)} / ${fmt(x2[0], 1)} g/L`], ['Sugar S', `${fmt(x[1], 3)} g/L (Raman ${fmt(n.ram.S, 3)})`], ['Penicillin P', `${fmt(x[2], 2)} / ${fmt(x2[2], 2)} g/L`], ['PAA', `${fmt(x[3], 2)} / ${fmt(x2[3], 2)} g/L`], ['µ · q<sub>P</sub>', `${fmt(aux.mu, 4)} h⁻\xB9 \xB7 ${fmt(aux.qp * 1000, 2)} mg/(g\xB7h)`], ['Respiration'], ['OUR · CER · RQ', `${fmt(meas.OUR, 1)} \xB7 ${fmt(meas.CER, 1)} \xB7 ${fmt(meas.CER / Math.max(1, meas.OUR), 2)}`], ['k<sub>L</sub>a', fmt(aux.kla, 0) + ' h⁻¹'], ['Operation'], ['Sugar feeding', MODE_NAMES[n.mode]], ['Sugar · PAA · air', `${fmt(s.Fs, 0)} L/h \xB7 ${fmt(s.Fpaa, 1)} L/h \xB7 ${fmt(s.Fg, 0)} m\xB3/min`], ['Twin residuals', twin.rf.map((v) => fmt(v, 2)).join(' · ')]])}`;
  }
  if (n.done)
    l =
      '<div class="note" style="border-color:var(--red)"><b>Batch harvested.</b> ' +
      (ui.auto ? 'The next batch starts shortly.' : 'Start a new batch from the Operate tab.') +
      '</div>' +
      l;
  $('inspector').innerHTML = l;
}

const GROUPS = {
  conc: [
    ['Penicillin: soft sensor (dashed = true)', (n) => n.ekf[2], 'g/L', null, (n) => n.x[2]],
    ['Biomass: soft sensor (dashed = true)', (n) => n.ekf[0], 'g/L', null, (n) => n.x[0]],
    ['Sugar: at-line Raman (dashed = true)', (n) => n.ram, 'g/L', null, (n) => n.x[1]],
    ['PAA: soft sensor (dashed = true)', (n) => n.ekf[3], 'g/L', null, (n) => n.x[3]],
  ],
  gas: [
    ['Dissolved oxygen', (n) => n.m.DO, '%', LIM.DOcrit],
    ['OUR', (n) => n.m.OUR, 'mmol/L/h'],
    ['CER', (n) => n.m.CER, 'mmol/L/h'],
    ['RQ', (n) => n.m.CER / Math.max(1, n.m.OUR), ''],
  ],
  loops: [
    ['Temperature (dashed = set-point)', (n) => n.m.T, '°C', null, () => plant.sp.T],
    ['Cooling water', (n) => n.u.Fc / 1000, 'm³/h'],
    ['pH (dashed = set-point)', (n) => n.m.pH, '', null, () => plant.sp.pH],
    ['Base', (n) => n.u.Fb, 'L/h'],
  ],
  feeds: [
    ['Sugar feed', (n) => n.u.Fs, 'L/h'],
    ['PAA feed', (n) => n.u.Fpaa, 'L/h'],
    ['Aeration', (n) => n.u.Fg, 'm³/min'],
    ['Volume', (n) => n.m.V, 'm³', PAR.Vdis],
  ],
  econ: [
    ['Penicillin produced (incl. discharges)', (n) => n.ec, 'kg'],
    ['Specific production q_P', (n) => n.qp * 1000, 'mg/(g·h)'],
    ['Specific growth µ', (n) => n.mu, 'h⁻¹'],
  ],
  resid: RESIDUALS.map(([n], i) => [`Residual: ${n}`, (t) => t.res?.r[i], 'norm.', 'thr']),
};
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
  const a = +$('trendWin').value;
  const tNow = Math.max(plant.t, 1);
  const head = a ? Math.max(0, tNow - a) : 0;
  const hist = plant.hist.filter((h) => h.t >= head);
  const length = grp.length,
    d = clientHeight / length;
  let padL = 8;
  let padR = 8;
  grp.forEach(([name, f, g2, p, b], i) => {
    const D = i * d + 18;
    const H = (i + 1) * d - 8;
    const vals = hist.map(f).filter(Number.isFinite);
    const C = b ? hist.map(b).filter(Number.isFinite) : [];
    const A = p === 'thr' ? [twin.thr, -twin.thr] : p != null ? [p] : [];
    let lo = Math.min(...vals, ...C, ...A);
    let hi = Math.max(...vals, ...C, ...A);
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    if (hi - lo < 0.001 + Math.abs(hi) * 0.004) {
      const fe = (hi + lo) / 2;
      const ie = Math.max(0.01, Math.abs(fe) * 0.004);
      lo = fe - ie;
      hi = fe + ie;
    }
    const pad = (hi - lo) * 0.1;
    lo -= pad;
    hi += pad;
    const fn = (fe) => padL + ((fe - head) / Math.max(0.000001, tNow - head)) * (clientWidth - padL - padR);
    const fn2 = (v) => H - ((v - lo) / (hi - lo)) * (H - D);
    g.fillStyle = i % 2 ? '#f7f6f3' : '#fff';
    g.fillRect(0, i * d, clientWidth, d);
    g.strokeStyle = '#9b000055';
    g.setLineDash([2, 3]);
    for (const fe of marks) {
      if (fe.t >= head && fe.seed === plant.seed) {
        g.beginPath();
        g.moveTo(fn(fe.t), D - 6);
        g.lineTo(fn(fe.t), H);
        g.stroke();
      }
    }
    g.setLineDash([]);
    for (const sp of A) {
      g.strokeStyle = '#c5050c99';
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(padL, fn2(sp));
      g.lineTo(clientWidth - padR, fn2(sp));
      g.stroke();
      g.setLineDash([]);
    }
    const fn3 = (fe, strokeStyle, lineWidth, Re) => {
      g.strokeStyle = strokeStyle;
      g.lineWidth = lineWidth;
      g.setLineDash(Re || []);
      g.beginPath();
      let P = false;
      for (const q of hist) {
        const q2 = fe(q);
        if (!Number.isFinite(q2)) {
          P = false;
          continue;
        }
        if (P) {
          g.lineTo(fn(q.t), fn2(q2));
        } else {
          g.moveTo(fn(q.t), fn2(q2));
        }
        P = true;
      }
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    };
    if (b) fn3(b, '#282728aa', 1.2, [5, 4]);
    fn3(f, '#c5050c', 1.6);
    if ($('trendKey').value === 'conc' && i < 2) {
      g.fillStyle = '#282728';
      for (const fe of hist) {
        if (fe.off) {
          const ie = i === 0 ? fe.off.P : fe.off.X;
          g.beginPath();
          g.arc(fn(fe.t), fn2(ie), 3, 0, 7);
          g.fill();
        }
      }
    }
    g.font = '600 11px "Red Hat Text",system-ui,sans-serif';
    g.fillStyle = '#282728';
    g.textAlign = 'left';
    g.fillText(name, padL, i * d + 13);
    const de = vals.at(-1);
    g.textAlign = 'right';
    g.fillStyle = '#c5050c';
    g.fillText(`${fmt(de, Math.abs(de) >= 100 ? 0 : Math.abs(de) >= 10 ? 1 : 3)} ${g2}`, clientWidth - padR, i * d + 13);
    g.fillStyle = '#646569';
    g.font = '500 10px "Red Hat Mono",monospace';
    const d2 = hi - lo > 20 ? 0 : hi - lo > 2 ? 1 : 3;
    g.fillText(fmt(hi - pad, d2), clientWidth - padR, D + 9);
    g.fillText(fmt(lo + pad, d2), clientWidth - padR, H - 1);
  });
  g.fillStyle = '#646569';
  g.font = '500 10px "Red Hat Mono",monospace';
  g.textAlign = 'left';
  g.fillText(fmtTime(head) + (a ? '' : ' · dots = offline assays'), padL, clientHeight - 1);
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
      .map((e) => `<li class="${e.kind}"><b>${fmtTime(e.t)}</b><span>${e.msg}</span></li>`)
      .join('');
  }
}

let lastBatchCount = -1;
function renderBatches(n) {
  if (!(!n && lastBatchCount === plant.batches.length)) {
    lastBatchCount = plant.batches.length;
    $('batchList').innerHTML = plant.batches.length
      ? `<table class="eqtable"><tr><th>Batch</th><th>Feeding</th><th>Faults</th><th>h</th><th>titer</th><th>kg</th><th>k€</th></tr>${plant.batches
          .slice()
          .reverse()
          .map(
            (v) =>
              `<tr><td>${v.seed}</td><td>${v.mode}</td><td>${v.faults.map((fault) => 'F' + fault).join(' ') || '–'}</td><td>${fmt(v.tEnd, 0)}</td><td>${fmt(v.titer, 1)}</td><td>${fmt(v.Ptot, 0)}</td><td>${fmt(v.profit / 1000, 1)}</td></tr>`,
          )
          .join('')}</table>`
      : '<p class="hint">Completed batches appear here (and feed the batch-monitoring lab).</p>';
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
  const aux = n.aux;
  const r = n.actual(),
    r2 = [];
  r2.push(
    '<div class="eqnote">A reduced-order model in the spirit of IndPenSim (Goldrick et al. 2015, 2019), built on the PenSim kinetics of Birol et al. (2002) and Bajpai &amp; Reuss (1980). Time in h, concentrations in g/L, volume in m³, flows in L/h. Dissolved oxygen is solved quasi-steadily; RK4 with Δt = 0.02 h.</div>',
  );
  r2.push('<h5>1 · Kinetics</h5>');
  r2.push(
    eqBlock(
      'Growth (Monod) and penicillin synthesis (Haldane-type, PAA-dependent)',
      '',
      [
        '\\mu = \\mu_{max}\\frac{S}{K_S + S}\\frac{DO}{K_{oX} + DO}f_T f_{pH},\\qquad q_P = q_{P,max}\\frac{S}{K_P + S + S^2/K_I}\\frac{DO}{K_{oP} + DO}\\frac{PAA}{K_{PAA} + PAA}\\frac{1}{1 + (PAA/PAA_{tox})^2}f_T f_{pH}',
        '\\sigma = \\frac{\\mu}{Y_{X/S}} + \\frac{q_P}{Y_{P/S}} + m_S,\\qquad OUR = \\Big(\\frac{\\mu}{Y_{X/O}} + \\frac{q_P}{Y_{P/O}} + m_O\\Big)X',
      ],
      [
        `\\mu = ${t(aux.mu, 4)}\\;\\text{h}^{-1},\\quad q_P = ${t(aux.qp * 1000, 3)}\\;\\text{mg/(g h)},\\quad \\sigma = ${t(aux.sig, 4)}\\;\\text{g/(g h)},\\quad OUR = ${t(aux.our, 1)}\\;\\text{mmol/(L h)}`,
      ],
    ),
  );
  r2.push('<h5>2 · Fed-batch balances</h5>');
  r2.push(
    eqBlock(
      'Biomass, sugar, penicillin, precursor and volume',
      '',
      [
        '\\dot X = (\\mu - k_d)X - DX,\\quad \\dot S = -\\sigma X + \\frac{F_sS_f}{V} - DS,\\quad \\dot P = q_PX - k_hP - DP,\\quad \\dot{PAA} = \\frac{F_{PAA}C_{PAA}}{V} - Y_{PAA}q_PX - D\\,PAA',
        '\\dot V = F_s + F_{PAA} + F_b + F_a - F_{evap} - F_{dis},\\qquad D = (F_s + F_{PAA} + F_b + F_a)/V',
      ],
      [
        `X = ${t(x[0], 2)},\\; S = ${t(x[1], 4)},\\; P = ${t(x[2], 2)},\\; PAA = ${t(x[3], 2)}\\;\\text{g/L},\\quad V = ${t(x[4], 2)}\\;\\text{m}^3,\\quad F_s = ${t(r.Fs, 1)}\\;\\text{L/h}`,
      ],
    ),
  );
  r2.push('<h5>3 · Oxygen and heat</h5>');
  r2.push(
    eqBlock(
      'Quasi-steady dissolved oxygen',
      'solved by bisection',
      [
        'k_La\\,(C^* - C) = OUR(C),\\qquad k_La = k_0\\Big(\\frac{N}{100}\\Big)^{1.5}\\Big(\\frac{F_g}{60}\\Big)^{0.4}\\frac{1}{1 + X/45},\\qquad C^* = C^*_0(1 + p_g)',
      ],
      [`k_La = ${t(aux.kla, 0)}\\;\\text{h}^{-1},\\; C^* = ${t(aux.Cs, 3)}\\;\\text{mmol/L},\\; DO = ${t(aux.DO, 1)}\\,\\%`],
    ),
  );
  r2.push(
    eqBlock(
      'Energy balance and off-gas',
      '',
      [
        '\\rho c_pV\\dot T = \\Delta H_{O_2}\\,OUR\\,V + P_{ag} - \\dot m_c c_p(1 - e^{-UA/\\dot m_cc_p})(T - T_{cw}) - \\sum F c_p(T - T_f)',
        'OUR = \\frac{\\dot n_{air}(y^{in}_{O_2}) - \\dot n_{out}y^{out}_{O_2}}{V},\\qquad RQ = CER/OUR',
      ],
      [
        `Q_{gen} = ${t(aux.Qgen / 3600, 0)}\\;\\text{kW},\\; Q_c = ${t(aux.Qc / 3600, 0)}\\;\\text{kW},\\; RQ = ${t(n.meas.CER / Math.max(1, n.meas.OUR), 3)}`,
      ],
    ),
  );
  r2.push('<h5>4 · Soft sensor and feeding</h5>');
  r2.push(
    eqBlock(
      'EKF on [X, S, P, PAA, θ_µ, θ_qP]',
      '',
      ['\\hat z_{k+1} = f(\\hat z_k, F, DO_m, T_m, pH_m),\\qquad y_{online} = OUR(\\hat z),\\qquad y_{offline} = [X, P, PAA]\\;\\text{every 12 h}'],
      [
        `\\hat X = ${t(n.ekf.x[0], 2)},\\; \\hat P = ${t(n.ekf.x[2], 2)}\\;\\text{g/L},\\; \\theta_\\mu = ${t(n.ekf.x[4], 3)},\\; \\theta_{qP} = ${t(n.ekf.x[5], 3)}`,
      ],
    ),
  );
  r2.push(
    eqBlock('Feeding strategies', MODE_NAMES[n.mode], [
      '\\text{DO-stat: } F_s = F_s^{rec}\\big(1 + K_c(e + \\tfrac{1}{\\tau_I}\\textstyle\\int e)\\big),\\; e = DO - DO^{sp};\\qquad \\mu\\text{-control: } F_s = \\frac{\\sigma(\\mu^*)\\hat XV}{S_f};\\qquad \\text{S-control: PI on Raman } S',
    ]),
  );
  r2.push('<h5>5 · Economics and twin</h5>');
  const a = n.econ();
  r2.push(
    eqBlock(
      'Batch margin',
      '',
      ['\\Phi = p_P\\,(P\\,V + m_{P,dis}) - p_S\\,m_S - p_{PAA}m_{PAA} - p_e E - p_w V_{cw}'],
      [`\\Phi = ${t(a.profit / 1000, 1)}\\;\\text{k EUR},\\quad P_{tot} = ${t(a.Ptot, 0)}\\;\\text{kg}`],
    ),
  );
  r2.push(
    eqBlock(
      'Residuals',
      'twin re-anchored to every offline assay',
      [
        'r = \\Big(\\frac{DO_m - \\widetilde{DO}}{10},\\; \\frac{OUR_m - \\widetilde{OUR}}{4},\\; \\frac{RQ_m - \\widetilde{RQ}}{0.06},\\; \\frac{F_b - F_a - k_A OUR\\,V/k_B}{4}\\Big)',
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
function refreshAll() {
  $('simTime').textContent = `B${plant.seed} \xB7 ${fmtTime(plant.t)}`;
  renderAlarms();
  syncOperate();
  renderInspector();
  drawTrend();
  renderEvents();
  renderBatches();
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
  if (ui.run && !plant.done) plant.advance(dt * ui.speed);
  if (plant.done)
    if (ui.doneT == null) {
      ui.doneT = now;
    } else {
      if (ui.auto && ui.run && now - ui.doneT > 4000) startNewBatch();
    }
  rig3d.update(plant, ui.run ? dt : 0, now / 1000, ui.opts);
  for (const t of rig3d.tags) {
    t.o.getWorldPosition(tmpV);
    const show2 = t.pri || tmpV.distanceTo(camera.position) < 30;
    if (t.o.visible !== show2) t.o.visible = show2;
    if (!show2) continue;
    const s = t.fn(plant);
    t.v.textContent = fmt(s, Math.abs(s) >= 1000 || Math.abs(s) >= 100 ? 0 : Math.abs(s) >= 10 ? 1 : 2);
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

plant.log('Batch 1 inoculated: 58 m³, recipe feeding, 25 °C, pH 6.5', 'ok');
refreshAll();
requestAnimationFrame(frame);

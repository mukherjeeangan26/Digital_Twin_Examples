// Wastewater treatment (BSM1) digital twin · main.js
// Entry point: renderer, panels, inspector, trends, equations panel and simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import katex from 'katex';
import { parseInfluent, tssOf, PLANT, FAULTS, asm1Rates, STATES, STATE_NAMES, LIMITS } from './model.js';
import { BSM1Plant, evaluate, RESIDUALS } from './plant.js';
import { Twin } from './twin.js';
import { buildPlant3D, FLOW_COLORS } from './scene.js';
import './chart.js';
import './labtools.js';
import { initLabs } from './labs.js';
import { INIT } from './init.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const plant = new BSM1Plant(INIT);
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
scene.fog = new THREE.Fog(0xf4f3f0, 180, 360);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c8, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.9);
sun.position.set(-50, 90, 60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 80, bottom: -80, near: 1, far: 300 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
scene.add(sun);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 800);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 6;
controls.maxDistance = 260;
const plant3d = buildPlant3D(scene);
camera.position.copy(plant3d.focus.overview.pos);
controls.target.copy(plant3d.focus.overview.target);
function viewOffset() {
  const n = getComputedStyle(document.documentElement);
  const e = innerWidth > 820 ? parseFloat(n.getPropertyValue('--lw')) : 0,
    t = parseFloat(n.getPropertyValue('--rw'));
  camera.setViewOffset(innerWidth, innerHeight, (-(e - t) / 2) * 0.9, 0, innerWidth, innerHeight);
}

viewOffset();
const insetCam = new THREE.PerspectiveCamera(38, 1.6, 0.5, 600);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  css.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  viewOffset();
  camera.updateProjectionMatrix();
  drawTrend();
});
const ui = { run: true, speed: 1 / 24, pick: null, opts: { flows: true }, spin: false, fly: null };
function flyTo(key) {
  const f = plant3d.focus[key];
  if (f) {
    ui.fly = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: f.pos.clone(), t1: f.target.clone() };
    document.querySelectorAll('.sb-views button').forEach((b) => b.classList.toggle('on', b.dataset.view === key));
  }
}

document.querySelectorAll('.sb-views button').forEach((el) =>
  el.addEventListener('click', () => {
    flyTo(el.dataset.view);
    select(['overview', 'reactor'].includes(el.dataset.view) ? null : el.dataset.view);
  }),
);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pickables = Object.values(plant3d.pick);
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
    'spDO',
    2,
    () => plant.sp.DO,
    (DO) => {
      plant.log(`DO set-point → ${DO} g/m\xB3`, 'sp');
      plant.sp.DO = DO;
    },
  ),
  bindSlider(
    'spNO',
    2,
    () => plant.sp.NO,
    (NO) => {
      plant.log(`Nitrate set-point → ${NO} g N/m\xB3`, 'sp');
      plant.sp.NO = NO;
    },
  ),
  bindSlider(
    'spNH',
    2,
    () => plant.sp.NH,
    (NH) => {
      plant.log(`Ammonium set-point → ${NH} g N/m\xB3`, 'sp');
      plant.sp.NH = NH;
    },
  ),
  bindSlider(
    'Qr',
    0,
    () => plant.cmd.Qr,
    (Qr) => {
      plant.log(`Q_r → ${Qr} m\xB3/d`, 'sp');
      plant.cmd.Qr = Qr;
    },
  ),
  bindSlider(
    'Qw',
    0,
    () => plant.cmd.Qw,
    (Qw) => {
      plant.log(`Q_w → ${Qw} m\xB3/d`, 'sp');
      plant.cmd.Qw = Qw;
    },
  ),
  bindSlider(
    'KL34',
    0,
    () => plant.cmd.KLa[2],
    (n) => {
      plant.log(`K_La3,4 → ${n} d⁻\xB9`, 'sp');
      plant.cmd.KLa[2] = n;
      plant.cmd.KLa[3] = n;
    },
  ),
];
$('infSel').addEventListener('change', (e) => {
  if (e.target.value === 'file' && !plant.table) {
    $('infNote').textContent = 'Load a file first: 15 columns, time in days, BSM1 influent format.';
    e.target.value = plant.inf;
    return;
  }
  plant.inf = e.target.value;
  plant.log(`Influent → ${e.target.selectedOptions[0].textContent}`, 'sp');
  markEvent();
});
$('infFile').addEventListener('change', async (ev) => {
  const e = ev.target.files[0];
  if (e)
    try {
      const hist = parseInfluent(await e.text());
      plant.table = hist;
      plant.inf = 'file';
      $('infSel').value = 'file';
      $('infNote').textContent = `Loaded ${hist.length} rows covering ${fmt(hist.at(-1).t - hist[0].t, 1)} days (looped).`;
      plant.log(`Influent file loaded: ${e.name}`, 'sp');
      markEvent();
    } catch (t) {
      $('infNote').textContent = t.message;
    }
});
$('tempSel').addEventListener('change', (e) => {
  plant.tempMode = e.target.value;
  plant.log(`Temperature → ${e.target.selectedOptions[0].textContent}`, 'warn');
  markEvent();
});
function sludgeAge() {
  const solids = plant.Z.reduce((acc, v, i) => acc + tssOf(v) * PLANT.V[i], 0) + plant.X.reduce((acc, v) => acc + (v * PLANT.A * PLANT.zs) / 10, 0),
    e = plant.flows.Qw * tssOf(plant.Zu) + plant.flows.Qe * tssOf(plant.Ze);
  return solids / Math.max(e, 1);
}

function syncOperate() {
  sliderSync.forEach((v) => v());
  $('srtNote').textContent =
    `Sludge age ≈ ${fmt(sludgeAge(), 1)} d \xB7 HRT ${fmt((6000 / plant.flows.Q0) * 24, 1)} h \xB7 MLSS (tank 5) ${fmt(tssOf(plant.Z[4]), 0)} g/m\xB3`;
}

document.querySelectorAll('input[name=strat]').forEach((el) =>
  el.addEventListener('change', () => {
    plant.setStrategy(el.value);
    renderCtl();
    markEvent();
  }),
);
function renderCtl() {
  document.querySelectorAll('input[name=strat]').forEach((el) => (el.checked = el.value === plant.strategy));
  const ctl = plant.ctl;
  let e = '';
  if (plant.strategy === 'open') {
    e = `<p class="hint">Fixed actuators, as in the BSM1 open-loop case.</p><label>K<sub>La</sub> tank 5 <output id="o_kl5">${fmt(plant.cmd.KLa[4], 0)}</output> d⁻\xB9<input type="range" min="0" max="360" step="1" value="${plant.cmd.KLa[4]}" data-open="kl5"></label><label>Internal recycle Q<sub>a</sub> <output id="o_qa">${fmt(plant.cmd.Qa, 0)}</output> m\xB3/d<input type="range" min="0" max="92230" step="100" value="${plant.cmd.Qa}" data-open="qa"></label>`;
  } else {
    const fn = (i, r, s, a) =>
      `<div class="loop"><div class="lh"><b>${i}</b><span>${r}</span></div><div class="tune">K<sub>c</sub><input type="number" step="any" value="${ctl[s].kc}" data-kc="${s}"> ${a} \xB7 τ<sub>I</sub><input type="number" step="any" value="${+(ctl[s].ti * 1440).toFixed(2)}" data-ti="${s}"> min \xB7 IAE <b id="iae${s}">–</b></div></div>`;
    if (plant.strategy === 'abac') e += fn('AC-NH5', 'NH₄ tank 5 → DO set-point (outer loop)', 'NH', '(g O₂)/(g N)');
    e +=
      fn('DC-5', 'DO tank 5 → K<sub>La5</sub>', 'DO', 'd⁻¹/(g/m³)') +
      fn('NC-2', 'NO₃ tank 2 → Q<sub>a</sub> (10 min analyser delay)', 'NO', '(m³/d)/(g N/m³)');
    e += `<div class="note">BSM1 defaults: DO K<sub>c</sub> = 25, τ<sub>I</sub> = 2.88 min; nitrate K<sub>c</sub> = 10 000, τ<sub>I</sub> = 36 min. ABAC trims the DO set-point between ${ctl.NH.lo} and ${ctl.NH.hi} g/m\xB3 to hold tank-5 ammonium at its set-point.</div>`;
  }
  $('ctlBody').innerHTML = e;
}

$('ctlBody').addEventListener('input', (ev) => {
  const dataset = ev.target.dataset;
  if (dataset.open === 'kl5') {
    plant.cmd.KLa[4] = +ev.target.value;
    $('o_kl5').textContent = ev.target.value;
  }
  if (dataset.open === 'qa') {
    plant.cmd.Qa = +ev.target.value;
    $('o_qa').textContent = ev.target.value;
  }
});
$('ctlBody').addEventListener('change', (ev) => {
  const dataset = ev.target.dataset;
  const t = +ev.target.value;
  if (dataset.open) {
    plant.log(`Open-loop ${dataset.open === 'kl5' ? 'K_La5' : 'Q_a'} → ${t}`, 'sp');
    markEvent();
  }
  if (dataset.kc) {
    plant.ctl[dataset.kc].kc = t;
    plant.log(`${dataset.kc} loop Kc → ${t}`, 'sp');
    plant.bumpless();
    markEvent();
  }
  if (dataset.ti && t > 0) {
    plant.ctl[dataset.ti].ti = t / 1440;
    plant.log(`${dataset.ti} loop τI → ${t} min`, 'sp');
    plant.bumpless();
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
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
$('legend').innerHTML = [
  ['inf', 'Raw wastewater'],
  ['ml', 'Mixed liquor to clarifier'],
  ['ir', 'Internal recycle (nitrate)'],
  ['sludge', 'Return and waste sludge'],
  ['air', 'Aeration air'],
  ['eff', 'Treated effluent'],
]
  .map(([k, t]) => `<span><i style="background:${hex(FLOW_COLORS[k])}"></i>${t}</span>`)
  .join('');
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
    refreshAll();
  }, 30);
});
$('btnReset').addEventListener('click', () => {
  plant.reset();
  twin.reset(plant);
  marks.length = 0;
  $('infSel').value = 'dry';
  $('tempSel').value = 'const';
  plant.log('Plant restarted at the closed-loop steady state', 'ok');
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
  const e = Math.floor(n);
  const m = Math.floor((n - e) * 1440);
  return `Day ${e} \xB7 ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
function renderAlarms() {
  const alarmList = plant.alarmList || [];
  $('alarms').innerHTML = alarmList.length
    ? alarmList
        .slice(0, 3)
        .map((a) => `<span class="alm ${a.sev}">${a.txt}</span>`)
        .join('') + (alarmList.length > 3 ? `<span class="alm">+${alarmList.length - 3}</span>` : '')
    : '<span class="alm ok">✓ Effluent within limits</span>';
  const faults = plant.faults.map((fault, i) => (fault ? 'F' + i : '')).filter(Boolean);
  $('modeTxt').textContent =
    `${{ open: 'Open loop', pi: 'Default DO + NO₃ PI', abac: 'Ammonium-based aeration' }[plant.strategy]} \xB7 ${$('infSel').selectedOptions[0].textContent.split(' (')[0]} \xB7 ${fmt(plant.T, 1)} \xB0C${faults.length ? ' · ' + faults.join(', ') : ''}`;
}

const kvRows = (rows) =>
  `<div class="kv">${rows.map((r) => (r.length === 1 ? `<div class="grp">${r[0]}</div>` : `<div class="k">${r[0]}</div><div class="v">${r[1]}</div>`)).join('')}</div>`;
const gauge = (n, e, frac, mark) =>
  `<div class="gauge"><div class="lbl"><span>${n}</span><b>${e}</b></div><div class="bar"><i class="${frac > 1 ? 'bad' : frac > 0.85 ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i>${mark != null ? `<em style="left:${mark * 100}%"></em>` : ''}</div></div>`;
let dayEval = null;
let dayEvalT = -1;
function renderInspector() {
  const n = plant;
  const eff = n.eff;
  const pick = ui.pick;
  let i = '';
  if (n.t - dayEvalT > 1 / 96) {
    dayEvalT = n.t;
    dayEval = evaluate(n.hist, Math.max(0, n.t - 1), n.t);
  }
  if (pick) {
    if (/^t\d$/.test(pick)) {
      const r = +pick[1] - 1;
      const s = n.Z[r];
      const a = asm1Rates(s, n.tfNow, new Float64Array(13));
      i = `${kvRows([['State (g/m³)'], ...[7, 8, 9, 1, 3, 4, 5].map((v) => [`${STATES[v]} \xB7 ${STATE_NAMES[v].toLowerCase()}`, fmt(s[v], v === 4 || v === 3 ? 0 : 2)]), ['TSS', fmt(tssOf(s), 0)], ['Process rates (g COD/m³/d)'], ['① aerobic heterotrophic growth', fmt(a[0], 0)], ['② anoxic growth (denitrification)', fmt(a[1], 0)], ['③ nitrification (autotrophs)', fmt(a[2], 1)], ['⑦ hydrolysis', fmt(a[6], 0)], ['Operation'], ['Volume', PLANT.V[r] + ' m³'], ['K<sub>La</sub>', fmt(n.act.KLa[r], 0) + ' d⁻¹'], ['Throughflow', fmt(n.flows.Q1, 0) + ' m³/d'], ['Twin estimate NH₄ / NO₃', `${fmt(twin.m.Z[r][9], 2)} / ${fmt(twin.m.Z[r][8], 2)}`]])}
      <div class="note">${r < 2 ? 'Anoxic: heterotrophs use nitrate from the internal recycle instead of oxygen (denitrification).' : 'Aerated: autotrophs oxidise ammonium to nitrate (nitrification) and heterotrophs remove organic matter.'}</div>`;
    } else if (pick === 'clar') {
      const r = n.X.map(
        (v, i) => `<div class="k">Layer ${i + 1}${i === PLANT.feedL ? ' (feed)' : ''}</div><div class="v">${fmt(v, 0)} g/m\xB3</div>`,
      ).join('');
      i = `${gauge('Sludge blanket height (of 4 m)', fmt(n.blanket(), 2) + ' m', n.blanket() / 4, 0.65)}<div class="kv"><div class="grp">TSS profile, top to bottom</div>${r}</div>
      ${kvRows([['Hydraulics'], ['Feed Q<sub>f</sub>', fmt(n.flows.Qf, 0) + ' m³/d'], ['Overflow rate', fmt(n.flows.Qe / PLANT.A / 24, 2) + ' m/h'], ['Underflow', fmt(n.flows.Qu, 0) + ' m³/d · ' + fmt(n.X[9], 0) + ' g/m³'], ['Effluent TSS', fmt(n.eff.TSS, 1) + ' g/m³'], ['Settling (bulking factor)', fmt(1 - 0.45 * n.fs.bulk, 2)]])}`;
    } else if (pick === 'blower') {
      const r = n.energy();
      i =
        kvRows([
          ['Aeration'],
          [
            'K<sub>La</sub> 3 / 4 / 5',
            n.act.KLa.slice(2)
              .map((v) => fmt(v, 0))
              .join(' / ') + ' d⁻¹',
          ],
          ['Aeration energy', fmt(r.AE, 0) + ' kWh/d'],
          ['Mixing energy (anoxic)', fmt(r.ME, 0) + ' kWh/d'],
        ]) +
        '<div class="note">BSM1 aeration energy: AE = S<sub>O,sat</sub>/(1.8·1000) Σ V<sub>i</sub> K<sub>La,i</sub>. F4 and F5 limit what the blowers can deliver.</div>';
    } else {
      if (pick === 'inf') {
        i = kvRows([
          ['Influent now'],
          ['Flow', fmt(n.infNow.Q, 0) + ' m³/d'],
          ...[1, 3, 9, 10, 0, 2].map((v) => [STATE_NAMES[v], fmt(n.infNow.Z[v], 1) + ' g/m³']),
        ]);
      } else {
        if (pick === 'ir') {
          i = kvRows([
            ['Internal recycle'],
            ['Q<sub>a</sub>', fmt(n.act.Qa, 0) + ' m³/d'],
            ['Ratio to influent', fmt(n.act.Qa / n.infNow.Q, 2)],
            ['Nitrate returned', fmt((n.act.Qa * n.Z[4][8]) / 1000, 0) + ' kg N/d'],
            ['Pumping energy', fmt(0.004 * n.act.Qa, 0) + ' kWh/d'],
          ]);
        } else {
          if (pick === 'ras') {
            i = kvRows([
              ['Sludge'],
              ['Return Q<sub>r</sub>', fmt(n.act.Qr, 0) + ' m³/d'],
              ['Waste Q<sub>w</sub>', fmt(n.act.Qw, 0) + ' m³/d'],
              ['Underflow TSS', fmt(n.X[9], 0) + ' g/m³'],
              ['Sludge wasted', fmt((n.act.Qw * tssOf(n.Zu)) / 1000, 0) + ' kg TSS/d'],
              ['Sludge age', fmt(sludgeAge(), 1) + ' d'],
            ]);
          } else {
            if (pick === 'eff') {
              i = kvRows([
                ['Effluent (measured)'],
                ['NH₄ analyser', fmt(n.meas.effNH, 2)],
                ['TSS', fmt(n.meas.effTSS, 1)],
                ['NO₃', fmt(n.meas.effNO, 2)],
                ['Effluent (true model values)'],
                ['N<sub>tot</sub>', fmt(n.eff.Ntot, 2)],
                ['COD', fmt(n.eff.COD, 1)],
                ['BOD₅', fmt(n.eff.BOD5, 2)],
                ['Flow', fmt(n.flows.Qe, 0) + ' m³/d'],
              ]);
            } else {
              if (pick === 'ctrl')
                i = kvRows([
                  ['SCADA'],
                  ['Strategy', n.strategy],
                  ['Twin residuals (normalised)', twin.rf.map((v) => fmt(v, 1)).join(' · ')],
                  ['Twin alarm', twin.alarm || 'none'],
                ]);
            }
          }
        }
      }
    }
  } else {
    const r = dayEval;
    i = `<h3>Plant overview <small>\xB7 IWA/COST Benchmark Simulation Model No. 1</small></h3>
    <div class="kpis">
      <div class="kpi hl"><div class="l">Effluent NH₄</div><div class="v">${fmt(eff.SNH, 2)} <small>g N/m\xB3</small></div><div class="l2">limit ${LIMITS.SNH}</div></div>
      <div class="kpi hl"><div class="l">Effluent N<sub>tot</sub></div><div class="v">${fmt(eff.Ntot, 1)} <small>g N/m\xB3</small></div><div class="l2">limit ${LIMITS.Ntot}</div></div>
      <div class="kpi"><div class="l">EQI, last 24 h</div><div class="v">${fmt(r?.EQI, 0)}<small> kg PU/d</small></div><div class="l2">effluent quality index</div></div>
      <div class="kpi"><div class="l">OCI, last 24 h</div><div class="v">${fmt(r?.OCI, 0)}</div><div class="l2">operational cost index</div></div>
    </div>
    ${[
      ['NH₄', eff.SNH, 'SNH', 2],
      ['N_tot', eff.Ntot, 'Ntot', 1],
      ['COD', eff.COD, 'COD', 0],
      ['TSS', eff.TSS, 'TSS', 1],
      ['BOD₅', eff.BOD5, 'BOD5', 1],
    ]
      .map(([s, a, o, l]) => gauge(`Effluent ${s} (limit ${LIMITS[o]})`, fmt(a, l) + ' g/m³', a / LIMITS[o] / 1.25, 0.8))
      .join('')}
    ${kvRows([
      ['Operation'],
      ['Influent', fmt(n.infNow.Q, 0) + ' m³/d · NH₄ ' + fmt(n.infNow.Z[9], 1)],
      [
        'DO tanks 3 / 4 / 5',
        n.Z.slice(2)
          .map((v) => fmt(v[7], 2))
          .join(' / ') + ' g/m³',
      ],
      ['DO set-point', fmt(n.spDO ?? n.sp.DO, 2)],
      [
        'K<sub>La</sub> 3 / 4 / 5',
        n.act.KLa.slice(2)
          .map((v) => fmt(v, 0))
          .join(' / ') + ' d⁻¹',
      ],
      ['Q<sub>a</sub> · Q<sub>r</sub> · Q<sub>w</sub>', `${fmt(n.act.Qa, 0)} \xB7 ${fmt(n.act.Qr, 0)} \xB7 ${fmt(n.act.Qw, 0)}`],
      ['Sludge age', fmt(sludgeAge(), 1) + ' d'],
      ['Temperature', fmt(n.T, 1) + ' °C'],
      ['Cost, last 24 h'],
      ['Aeration energy', fmt(r?.AE, 0) + ' kWh/d'],
      ['Pumping energy', fmt(r?.PE, 0) + ' kWh/d'],
      ['Sludge production', fmt(r?.SP, 0) + ' kg/d'],
      ['Twin soft sensors (unmeasured)'],
      ['Effluent COD / BOD₅', `${fmt(twin.m.eff.COD, 1)} / ${fmt(twin.m.eff.BOD5, 2)} g/m\xB3`],
      ['Effluent N<sub>tot</sub>', fmt(twin.m.eff.Ntot, 2) + ' g N/m³'],
    ])}`;
  }
  $('inspector').innerHTML = i;
}

const GROUPS = {
  eff: [
    ['Effluent NH₄', (n) => n.e.SNH, 'g N/m³', LIMITS.SNH],
    ['Effluent N_tot', (n) => n.e.Ntot, 'g N/m³', LIMITS.Ntot],
    ['Effluent TSS', (n) => n.e.TSS, 'g/m³', LIMITS.TSS],
    ['Effluent COD', (n) => n.e.COD, 'g/m³', LIMITS.COD],
  ],
  ctl: [
    ['DO tank 5 (dashed = set-point)', (n) => n.SO[4], 'g/m³', null, (n) => n.spDO],
    ['K_La tank 5', (n) => n.KLa[4], 'd⁻¹'],
    ['NO₃ tank 2', (n) => n.SNO2, 'g N/m³', null, () => plant.sp.NO],
    ['Internal recycle Q_a', (n) => n.Qa, 'm³/d'],
  ],
  inf: [
    ['Influent flow', (n) => n.Q0, 'm³/d'],
    ['Influent NH₄', (n) => n.infNH, 'g N/m³'],
    ['NH₄ tank 5', (n) => n.SNH5, 'g N/m³'],
    ['Temperature', (n) => n.T, '°C'],
  ],
  energy: [
    ['Aeration energy', (n) => n.AE, 'kWh/d'],
    ['Pumping energy', (n) => n.PE, 'kWh/d'],
    ['Pollution load (EQ rate)', (n) => n.EQrate, 'kg PU/d'],
    ['Sludge wasted', (n) => n.SPrate, 'kg/d'],
  ],
  clar: [
    ['Sludge blanket height', (n) => n.blanket, 'm'],
    ['MLSS tank 5', (n) => n.TSS5, 'g/m³'],
    ['Effluent TSS', (n) => n.e.TSS, 'g/m³', LIMITS.TSS],
    ['Return sludge Q_r', (n) => n.Qr, 'm³/d'],
  ],
  resid: RESIDUALS.map(([n], v) => [`Residual: ${n}`, (e) => e.x?.r[v], 'norm.', 'thr']),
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
  const th = +$('trendWin').value,
    tNow = plant.t;
  const head = Math.max(0, tNow - th);
  const hist = plant.hist.filter((h) => h.t >= head);
  const length = grp.length,
    d = clientHeight / length;
  let padL = 8;
  let padR = 8;
  grp.forEach(([v, f, g2, p, b], i) => {
    const D = i * d + 18;
    const z = (i + 1) * d - 8;
    const vals = hist.map(f).filter(Number.isFinite);
    const C = b ? hist.map(b).filter(Number.isFinite) : [];
    const A = p === 'thr' ? [twin.thr, -twin.thr] : p != null ? [p] : [];
    let lo = Math.min(...vals, ...C, ...A);
    let hi = Math.max(...vals, ...C, ...A);
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    if (hi - lo < 0.001 + Math.abs(hi) * 0.02) {
      const B = (hi + lo) / 2;
      const H = Math.max(0.05, Math.abs(B) * 0.05);
      lo = B - H;
      hi = B + H;
    }
    const b2 = (hi - lo) * 0.1;
    lo -= b2;
    hi += b2;
    const fn = (B) => padL + ((B - head) / Math.max(0.000001, tNow - head)) * (clientWidth - padL - padR);
    const fn2 = (v) => z - ((v - lo) / (hi - lo)) * (z - D);
    g.fillStyle = i % 2 ? '#f7f6f3' : '#fff';
    g.fillRect(0, i * d, clientWidth, d);
    g.strokeStyle = '#9b000055';
    g.setLineDash([2, 3]);
    for (const B of marks) {
      if (B.t >= head) {
        g.beginPath();
        g.moveTo(fn(B.t), D - 6);
        g.lineTo(fn(B.t), z);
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
    const fn3 = (B, strokeStyle, lineWidth, q) => {
      g.strokeStyle = strokeStyle;
      g.lineWidth = lineWidth;
      g.setLineDash(q || []);
      g.beginPath();
      let j = false;
      for (const q of hist) {
        const q2 = B(q);
        if (!Number.isFinite(q2)) {
          j = false;
          continue;
        }
        if (j) {
          g.lineTo(fn(q.t), fn2(q2));
        } else {
          g.moveTo(fn(q.t), fn2(q2));
        }
        j = true;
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
    g.fillText(v + (typeof p == 'number' ? `  (limit ${p})` : ''), padL, i * d + 13);
    g.textAlign = 'right';
    g.fillStyle = '#c5050c';
    g.fillText(`${fmt(vals.at(-1), Math.abs(vals.at(-1)) >= 100 ? 0 : 2)} ${g2}`, clientWidth - padR, i * d + 13);
    g.fillStyle = '#646569';
    g.font = '500 10px "Red Hat Mono",monospace';
    g.fillText(fmt(hi - b2, 1), clientWidth - padR, D + 9);
    g.fillText(fmt(lo + b2, 1), clientWidth - padR, z - 1);
  });
  g.fillStyle = '#646569';
  g.font = '500 10px "Red Hat Mono",monospace';
  g.textAlign = 'left';
  g.fillText(fmtTime(head), padL, clientHeight - 1);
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
      .map((event) => `<li class="${event.kind}"><b>${fmtTime(event.t).replace('Day ', 'd')}</b><span>${event.msg}</span></li>`)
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
  const t2 = n.Z[4];
  const i = asm1Rates(t2, n.tfNow, new Float64Array(13)),
    r = [];
  r.push(
    '<div class="eqnote">BSM1 (Copp 2002; Alex et al. 2008): ASM1 (Henze et al. 1987) in two anoxic (1000 m³) and three aerated (1333 m³) completely mixed tanks, followed by a Takács 10-layer secondary settler (1500 m² × 4 m). 145 states, RK4 with Δt = 15 s. Parameters at 15 °C; live values for tank 5 unless stated.</div>',
  );
  r.push('<h5>1 · ASM1 process rates</h5>');
  r.push(
    eqBlock(
      'Growth, decay, ammonification, hydrolysis',
      '',
      [
        '\\rho_1 = \\mu_H\\tfrac{S_S}{K_S+S_S}\\tfrac{S_O}{K_{OH}+S_O}X_{BH},\\quad \\rho_2 = \\mu_H\\tfrac{S_S}{K_S+S_S}\\tfrac{K_{OH}}{K_{OH}+S_O}\\tfrac{S_{NO}}{K_{NO}+S_{NO}}\\eta_g X_{BH},\\quad \\rho_3 = \\mu_A\\tfrac{S_{NH}}{K_{NH}+S_{NH}}\\tfrac{S_O}{K_{OA}+S_O}X_{BA}',
        '\\rho_4 = b_H X_{BH},\\;\\; \\rho_5 = b_A X_{BA},\\;\\; \\rho_6 = k_a S_{ND}X_{BH},\\;\\; \\rho_7 = k_h\\tfrac{X_S/X_{BH}}{K_X + X_S/X_{BH}}\\Big[\\tfrac{S_O}{K_{OH}+S_O} + \\eta_h\\tfrac{K_{OH}}{K_{OH}+S_O}\\tfrac{S_{NO}}{K_{NO}+S_{NO}}\\Big]X_{BH},\\;\\; \\rho_8 = \\rho_7\\tfrac{X_{ND}}{X_S}',
      ],
      [`\\rho_{1..8} = ${[...i.slice(0, 3)].map((v) => t(v, 0)).join(',\\;')},\\;\\dots\\;\\;\\text{(g/m}^3\\text{/d)}`],
    ),
  );
  r.push(
    eqBlock('Conversion rates (Petersen matrix)', '', [
      'r_{S_S} = -\\tfrac{1}{Y_H}(\\rho_1+\\rho_2)+\\rho_7,\\quad r_{S_O} = -\\tfrac{1-Y_H}{Y_H}\\rho_1 - \\tfrac{4.57-Y_A}{Y_A}\\rho_3,\\quad r_{S_{NO}} = -\\tfrac{1-Y_H}{2.86Y_H}\\rho_2 + \\tfrac{\\rho_3}{Y_A}',
      'r_{S_{NH}} = -i_{XB}(\\rho_1+\\rho_2) - \\big(i_{XB}+\\tfrac{1}{Y_A}\\big)\\rho_3 + \\rho_6,\\quad r_{X_{BH}} = \\rho_1+\\rho_2-\\rho_4,\\quad r_{X_{BA}} = \\rho_3-\\rho_5,\\quad r_{X_S} = (1-f_P)(\\rho_4+\\rho_5)-\\rho_7',
    ]),
  );
  r.push('<h5>2 · Reactors</h5>');
  r.push(
    eqBlock(
      'Completely mixed tank k',
      '',
      [
        '\\frac{dZ_k}{dt} = \\frac{Q_k}{V_k}(Z_{k-1} - Z_k) + r_k,\\qquad \\frac{dS_{O,k}}{dt} = \\dots + K_{La,k}(S_O^{sat} - S_{O,k})',
        'Q_1 = Q_0 + Q_a + Q_r,\\qquad Z_{in,1} = \\frac{Q_0Z_0 + Q_aZ_5 + Q_rZ_r}{Q_1}',
      ],
      [
        `Q_0 = ${t(n.flows.Q0, 0)},\\;Q_a = ${t(n.flows.Qa, 0)},\\;Q_r = ${t(n.flows.Qr, 0)}\\;\\text{m}^3/\\text{d},\\quad S_{O,5} = ${t(t2[7], 2)},\\;K_{La,5} = ${t(n.act.KLa[4], 1)}\\;\\text{d}^{-1}`,
      ],
    ),
  );
  r.push('<h5>3 · Secondary settler (Takács et al. 1991)</h5>');
  r.push(
    eqBlock(
      'Double-exponential settling velocity and layer balances',
      '',
      [
        "v_s(X) = \\max\\!\\Big(0,\\min\\big(v_0',\\,v_0\\big(e^{-r_h(X-X_{min})} - e^{-r_p(X-X_{min})}\\big)\\big)\\Big),\\quad X_{min} = f_{ns}X_f",
        'J_{s,j} = \\min(v_{s,j}X_j,\\, v_{s,j+1}X_{j+1}),\\qquad \\frac{dX_j}{dt} = \\frac{1}{z_j}\\big(v_{bulk}\\,\\Delta X + J_{s,j-1} - J_{s,j}\\big)',
      ],
      [
        `X_{top} = ${t(n.X[0], 1)},\\; X_{feed} = ${t(n.X[5], 0)},\\; X_{bottom} = ${t(n.X[9], 0)}\\;\\text{g/m}^3,\\quad \\text{blanket} = ${t(n.blanket(), 2)}\\;\\text{m}`,
      ],
    ),
  );
  r.push('<h5>4 · Control</h5>');
  r.push(
    eqBlock('PI with back-calculation anti-windup (BSM1 default)', '', [
      'u = u_0 + K_c\\Big(e + \\frac{1}{\\tau_I}\\int e\\,dt\\Big),\\qquad \\frac{dI}{dt} = e + \\frac{\\tau_I}{K_c\\tau_t}(u_{sat} - u)',
      '\\text{DO: } S_{O,5}\\to K_{La,5}\\;(K_c=25,\\;\\tau_I=0.002\\,\\text{d});\\qquad \\text{NO}_3\\text{: } S_{NO,2}\\to Q_a\\;(K_c=10^4,\\;\\tau_I=0.025\\,\\text{d})',
    ]),
  );
  r.push('<h5>5 · Evaluation criteria</h5>');
  r.push(
    eqBlock(
      'Effluent quality index and operational cost index',
      '',
      [
        'EQI = \\frac{1}{1000T}\\int\\big(2\\,TSS_e + COD_e + 30\\,S_{NKj,e} + 10\\,S_{NO,e} + 2\\,BOD_{5,e}\\big)Q_e\\,dt',
        'OCI = AE + PE + 5\\,SP + 3\\,EC + ME,\\qquad AE = \\frac{S_O^{sat}}{1.8\\cdot1000\\,T}\\int\\sum_k V_kK_{La,k}\\,dt',
      ],
      dayEval
        ? [
            `\\text{last 24 h: } EQI = ${t(dayEval.EQI, 0)}\\;\\text{kg PU/d},\\quad OCI = ${t(dayEval.OCI, 0)}\\;(AE\\,${t(dayEval.AE, 0)},\\;PE\\,${t(dayEval.PE, 0)},\\;SP\\,${t(dayEval.SP, 0)})`,
          ]
        : null,
    ),
  );
  r.push('<h5>6 · Digital-twin layer</h5>');
  r.push(
    eqBlock(
      'Parallel nominal model and residuals',
      '',
      [
        '\\hat Z(t) = \\text{ASM1}_{15^\\circ C}\\big(Q_0(t), K_{La}(t), Q_a(t), Q_r(t), Q_w(t)\\big),\\qquad r_i = \\frac{y_i - \\hat y_i}{\\sigma_i}',
      ],
      [`r = (${twin.rf.map((v) => t(v, 2)).join(',\\;')})`],
    ),
  );
  $('eqBody').innerHTML = r.join('');
}

const labs = initLabs({ plant, twin, markEvent, renderCtl, syncFaults, syncOperate: () => syncOperate() });
function toggleLab(force) {
  const p = $('labPanel');
  p.hidden = force === void 0 ? !p.hidden : !force;
  if (!p.hidden) labs.draw(document.querySelector('.labtabs button.on').dataset.tab);
}

$('btnLab').addEventListener('click', () => toggleLab());
$('labClose').addEventListener('click', () => toggleLab(false));
function iaeLastDay(n) {
  const hist = plant.hist.filter((v) => v.t > plant.t - 1);
  let t = 0;
  for (let i = 1; i < hist.length; i++) {
    const r = hist[i].t - hist[i - 1].t;
    t += r * Math.abs(n === 'DO' ? hist[i].SO[4] - hist[i].spDO : n === 'NO' ? hist[i].SNO2 - plant.sp.NO : hist[i].SNH5 - plant.sp.NH);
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
  for (const e of ['DO', 'NO', 'NH']) {
    const t = $('iae' + e);
    if (t) t.textContent = fmt(iaeLastDay(e), 3);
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
  plant3d.update(plant, ui.run ? dt : 0, now / 1000, ui.opts);
  for (const t of plant3d.tags) {
    t.o.getWorldPosition(tmpV);
    const show2 = t.pri || tmpV.distanceTo(camera.position) < 70;
    if (t.o.visible !== show2) t.o.visible = show2;
    if (!show2) continue;
    const a = t.fn(plant);
    t.v.textContent = fmt(a, Math.abs(a) >= 1000 ? 0 : Math.abs(a) >= 100 ? 1 : 2);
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
  if (ui.pick && !el.hidden && plant3d.focus[ui.pick]) {
    const r = $('inset').getBoundingClientRect();
    if (r.width > 10 && r.bottom > 0) {
      const f = plant3d.focus[ui.pick];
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

plant.log('Plant at the BSM1 closed-loop steady state · dry-weather influent · default DO and nitrate PI', 'ok');
refreshAll();
requestAnimationFrame(frame);

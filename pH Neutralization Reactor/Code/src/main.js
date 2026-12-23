// pH neutralization digital twin · main.js
// Entry point: renderer, panels, inspector, trends, equations panel and simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import katex from 'katex';
import './linalg.js';
import { slopeAt, SLOPE_7, LIM, FAULTS, PAR } from './model.js';
import './estimator.js';
import './nmpc.js';
import { Neutralizer, MODE_NAMES } from './plant.js';
import { Twin, RESIDUALS } from './twin.js';
import { buildRig, INDICATOR_CSS } from './scene.js';
import './chart.js';
import './labtools.js';
import { initLabs } from './labs.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const plant = new Neutralizer();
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
controls.minDistance = 2.5;
controls.maxDistance = 50;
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
const ui = { run: true, speed: 10, pick: null, opts: { flows: true, speed: 1 }, spin: false, fly: null };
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
const pickables = Object.values(rig3d.pick).filter((v) => v.userData.pick !== 'bench');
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
    'spPH',
    2,
    () => plant.sp.pH,
    (n) => plant.setSP('pH', n),
  ),
  bindSlider(
    'spH',
    1,
    () => plant.sp.h,
    (n) => plant.setSP('h', n),
  ),
  bindSlider(
    'q1',
    1,
    () => plant.feed.q1,
    (q1) => {
      plant.log(`Acid wastewater flow → ${q1} mL/s (metered)`, 'sp');
      plant.feed.q1 = q1;
      plant.relin();
    },
  ),
  bindSlider(
    'q2',
    2,
    () => plant.feed.q2,
    (q2) => {
      plant.log(`Buffer flow → ${q2} mL/s (known to the twin)`, 'sp');
      plant.feed.q2 = q2;
      plant.relin();
    },
  ),
];
function syncOperate() {
  sliderSync.forEach((v) => v());
  const ss = plant.ss;
  $('ssNote').innerHTML =
    `Target steady state: base q<sub>3</sub> = ${fmt(ss.q3, 2)} mL/s, valve ${fmt(ss.v * 100, 0)} %, W<sub>a</sub> = ${fmt(ss.Wa, 3)} mM. Titration slope there: <b>${fmt(slopeAt(Math.min(12, Math.max(2, plant.sp.pH))), 3)} pH per mL/s</b> (${fmt(slopeAt(Math.min(12, Math.max(2, plant.sp.pH))) / SLOPE_7, 1)}\xD7 the slope at pH 7).${ss.feasible ? '' : ` <b style="color:var(--red)">Infeasible: ${ss.reason}.</b>`}`;
}

document.querySelectorAll('[data-sc]').forEach((el) =>
  el.addEventListener('click', () => {
    const sc = el.dataset.sc;
    const t = plant;
    if (sc === 'p9') t.setSP('pH', 8.5);
    if (sc === 'p5') t.setSP('pH', 6.3);
    if (sc === 'load') t.setFault(7, true);
    if (sc === 'conc') t.setFault(2, true);
    if (sc === 'buf') t.setFault(1, true);
    if (sc === 'rand') t.setFault(10, true);
    syncFaults();
    markEvent();
    refreshAll();
  }),
);
$('legend').innerHTML = INDICATOR_CSS.map(([n, e]) => `<span><i style="background:${e}"></i>pH ${n}</span>`).join('');
document.querySelectorAll('input[name=mode]').forEach((el) =>
  el.addEventListener('change', () => {
    plant.setMode(el.value);
    renderCtl();
    markEvent();
  }),
);
function renderCtl() {
  document.querySelectorAll('input[name=mode]').forEach((el) => (el.checked = el.value === plant.mode));
  const n = plant;
  const pi = n.pi;
  const mpcOpt = n.mpcOpt;
  let i = '';
  const fn = (s, a, o, l, c = '') =>
    `<div class="loop"><div class="lh"><b>${s}</b><span>${a}</span></div><div class="tune">K<sub>c</sub><input type="number" step="any" value="${pi[o].kc}" data-kc="${o}"> ${l} \xB7 τ<sub>I</sub><input type="number" step="any" value="${pi[o].ti}" data-ti="${o}"> s ${c}</div></div>`;
  if (n.mode === 'manual') {
    i = `<p class="hint">Inputs are held. Move them by hand to trace the titration curve.</p><label>Base flow q<sub>3</sub> <output id="o_mQ">${fmt(n.man[0], 2)}</output> mL/s<input type="range" min="${LIM.q3[0]}" max="${LIM.q3[1]}" step="0.05" value="${n.man[0]}" data-man="0"></label><label>Outlet valve <output id="o_mV">${fmt(n.man[1] * 100, 0)}</output> %<input type="range" min="${LIM.v[0]}" max="${LIM.v[1]}" step="0.005" value="${n.man[1]}" data-man="1"></label>`;
  } else {
    if (n.mode === 'nmpc') {
      i = `<div class="loop"><div class="lh"><b>NMPC</b><span>projected gradient on RK4 shooting</span></div>
      <div class="tune">Weight pH<input type="number" step="any" value="${mpcOpt.q[0]}" data-mq="0"> \xB7 level<input type="number" step="any" value="${mpcOpt.q[1]}" data-mq="1"></div>
      <div class="tune">Move penalty r<input type="number" step="any" value="${mpcOpt.r}" data-mr="1"> \xB7 T<sub>s</sub><input type="number" step="1" value="${mpcOpt.Ts}" data-mts="1"> s</div>
      <div class="tune" id="mpcInfo">–</div></div><div class="note">Predicts pH with the full invariant model and charge balance (16 steps \xD7 T<sub>s</sub>, 5 move blocks), from the EKF state and acid-load estimate, and moves the base pump and outlet valve together. A terminal cost on W<sub>a</sub> anchors it to the steady-state target.</div>`;
    } else {
      if (n.mode === 'pi')
        i +=
          fn('AIC-1', 'pH → q<sub>3</sub>', 'pH', '(mL/s)/pH', '· IAE <b id="iaepH">–</b>') +
          `<div class="note">One fixed gain for a process whose gain varies ${fmt(Math.max(...[5, 6, 7, 8, 9].map(slopeAt)) / Math.min(...[5, 6, 7, 8, 9].map(slopeAt)), 0)}-fold between pH 5 and 9: sluggish where the titration curve is flat, oscillatory where it is steep.</div>`;
      if (n.mode === 'gs')
        i +=
          fn('AIC-1', 'pH → q<sub>3</sub>, gain-scheduled', 'pH', '(mL/s)/pH at pH 7', '· IAE <b id="iaepH">–</b>') +
          '<div class="tune" id="gsInfo">–</div><div class="note">K<sub>c</sub>(pH) = K<sub>c,7</sub>·g(7)/g(pH), with g the nominal titration slope looked up at the measured pH. It assumes the nominal buffer; when the buffer changes, the schedule is wrong.</div>';
      if (n.mode === 'inv')
        i +=
          fn('AIC-1', 'W<sub>a</sub> → q<sub>3</sub> (reaction invariant)', 'inv', '(mL/s)/mM', '· IAE <b id="iaepH">–</b>') +
          `<div class="tune" id="invInfo">–</div><div class="note">The measured pH and the EKF's buffer invariant Ŵ<sub>b</sub> are converted to the strong-acid equivalent W<sub>a</sub> through the charge balance, which removes the titration nonlinearity (Gustafsson &amp; Waller 1983). The loop on W<sub>a</sub> is nearly linear.</div>`;
      i += fn('LIC-1', 'Level → outlet valve', 'h', '1/cm');
    }
  }
  $('ctlBody').innerHTML = i;
  renderTrip();
}

function renderTrip() {
  $('tripBox').innerHTML = plant.tripped
    ? '<div class="note" style="border-color:var(--red)"><b>Interlock tripped</b> — base pump stopped, outlet fully open.</div><button class="primary wide" id="btnTrip">Reset interlock</button>'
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
    if (+dataset.man) {
      $('o_mV').textContent = fmt(+ev.target.value * 100, 0);
    } else {
      $('o_mQ').textContent = fmt(+ev.target.value, 2);
    }
  }
});
$('ctlBody').addEventListener('change', (ev) => {
  const dataset = ev.target.dataset;
  const t = +ev.target.value;
  const i = plant;
  if (dataset.man) {
    i.log(`Manual ${+dataset.man ? 'valve' : 'q3'} → ${t}`, 'sp');
    markEvent();
  }
  if (dataset.kc) {
    i.pi[dataset.kc].kc = t;
    i.log(`${dataset.kc} loop Kc → ${t}`, 'sp');
    markEvent();
  }
  if (dataset.ti && t > 0) {
    i.pi[dataset.ti].ti = t;
    i.log(`${dataset.ti} loop τI → ${t} s`, 'sp');
    markEvent();
  }
  if (dataset.mq) {
    i.mpcOpt.q[+dataset.mq] = t;
    i.bumpless();
    i.log(`NMPC weight → ${t}`, 'sp');
  }
  if (dataset.mr) {
    i.mpcOpt.r = t;
    i.bumpless();
    i.log(`NMPC move penalty → ${t}`, 'sp');
  }
  if (dataset.mts && t >= 2) {
    i.mpcOpt.Ts = t;
    i.bumpless();
    i.log(`NMPC sample time → ${t} s`, 'sp');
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
    plant.advance(600);
    $('busy').hidden = true;
    renderCtl();
    refreshAll();
  }, 30);
});
$('btnReset').addEventListener('click', () => {
  plant.reset();
  twin.reset(plant);
  marks.length = 0;
  plant.log('Plant restarted at the Henson & Seborg operating point', 'ok');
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
const fmtTime = (s) => {
  const e = Math.floor(s / 3600),
    t = Math.floor((s % 3600) / 60),
    i = Math.floor(s % 60);
  return `${e}:${String(t).padStart(2, '0')}:${String(i).padStart(2, '0')}`;
};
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
    : '<span class="alm ok">✓ Discharge in spec</span>';
  const faults = plant.faults.map((fault, i) => (fault ? 'F' + i : '')).filter(Boolean);
  $('modeTxt').textContent =
    `${MODE_NAMES[plant.mode]} \xB7 pH set-point ${fmt(plant.sp.pH, 2)} \xB7 level ${fmt(plant.sp.h, 1)} cm${faults.length ? ' · ' + faults.join(', ') : ''}`;
  if (plant.tripped !== alarmOpen) {
    alarmOpen = plant.tripped;
    renderTrip();
  }
}

const kvRows = (rows) =>
  `<div class="kv">${rows.map((r) => (r.length === 1 ? `<div class="grp">${r[0]}</div>` : `<div class="k">${r[0]}</div><div class="v">${r[1]}</div>`)).join('')}</div>`;
const gauge = (n, e, frac, mark) =>
  `<div class="gauge"><div class="lbl"><span>${n}</span><b>${e}</b></div><div class="bar"><i class="${frac > 1 ? 'bad' : frac > 0.85 ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i>${mark != null ? `<em style="left:${mark * 100}%"></em>` : ''}</div></div>`;

// concentrations of the acid-base species at the current pH
function species(plant) {
  const pHnow = plant.pHnow ?? 7;
  const k = plant.exTrue().k;
  const i = 10 ** -pHnow,
    r = plant.x[2];
  const s = 1 + 10 ** (k.pK1 - pHnow) + 10 ** (pHnow - k.pK2);
  return { H: i * 1000, OH: 10 ** (pHnow - 14) * 1000, H2CO3: (r * 10 ** (k.pK1 - pHnow)) / s, HCO3: r / s, CO3: (r * 10 ** (pHnow - k.pK2)) / s };
}

function renderInspector() {
  const n = plant;
  const pick = ui.pick;
  const t = n.exTrue();
  const i = n.actual();
  const meas = n.meas;
  const acc = n.acc;
  let a = '';
  const o = PAR.Cv * i[1] * Math.sqrt(n.x[0]);
  const l = acc.t > 0 ? 100 * (1 - acc.off / acc.t) : 100;
  if (!pick) {
    a = `<h3>Plant overview <small>\xB7 pH neutralization benchmark (Henson & Seborg 1994)</small></h3>
    <div class="kpis">
      <div class="kpi hl"><div class="l">Effluent pH (measured)</div><div class="v">${fmt(meas.pH, 2)}</div><div class="l2">set-point ${fmt(n.sp.pH, 2)} \xB7 true ${fmt(n.pHnow, 2)}</div></div>
      <div class="kpi hl"><div class="l">Tank level</div><div class="v">${fmt(meas.h, 1)} <small>cm</small></div><div class="l2">set-point ${fmt(n.sp.h, 1)}</div></div>
      <div class="kpi"><div class="l">Time in spec (pH 6–9)</div><div class="v">${fmt(l, 1)} <small>%</small></div><div class="l2">off-spec ${fmt(acc.offV / 1000, 2)} L discharged</div></div>
      <div class="kpi"><div class="l">Reagent + penalty cost</div><div class="v">${fmt(n.costRate(), 2)} <small>€/h</small></div><div class="l2">${fmt(acc.cost, 2)} € so far</div></div>
    </div>
    ${gauge('Effluent pH on a 2–12 scale (spec 6–9)', fmt(meas.pH, 2), (meas.pH - 2) / 10, (n.sp.pH - 2) / 10)}
    ${gauge(`Base pump q<sub>3</sub> (0–${LIM.q3[1]} mL/s)`, fmt(i[0], 2) + ' mL/s', i[0] / LIM.q3[1])}
    ${gauge('Tank level (alarm 24, trip 28 cm)', fmt(meas.h, 1) + ' cm', meas.h / 30, LIM.hHi / 30)}
    ${kvRows([['Flows (mL/s)'], ['Acid q<sub>1</sub> · buffer q<sub>2</sub> · base q<sub>3</sub>', `${fmt(t.q1, 2)} \xB7 ${fmt(t.q2, 2)} \xB7 ${fmt(i[0], 2)}`], ['Outlet q<sub>4</sub> · valve', `${fmt(o, 2)} \xB7 ${fmt(i[1] * 100, 0)} %`], ['Residence time', fmt((PAR.A * n.x[0]) / o, 0) + ' s'], ['Reaction invariants (mM)'], ['W<sub>a</sub> · W<sub>b</sub> (true)', `${fmt(n.x[1], 4)} \xB7 ${fmt(n.x[2], 4)}`], ['EKF Ŵ<sub>a</sub> · Ŵ<sub>b</sub>', `${fmt(n.ekf.x[1], 4)} \xB7 ${fmt(n.ekf.x[2], 4)}`], ['EKF acid-load offset', fmt(n.ekf.x[3], 2) + ' mM·mL/s'], ['Process gain'], ['Titration slope at this pH', fmt(slopeAt(Math.min(12, Math.max(2, meas.pH))), 3) + ' pH per mL/s'], ['Controller', MODE_NAMES[n.mode] + (n.tripped ? ' · TRIPPED' : '')], ['Twin residuals', twin.rf.map((v) => fmt(v, 2)).join(' · ')]])}`;
  } else if (pick === 'tank') {
    const c = species(n);
    a =
      kvRows([
        ['Invariants (mM)'],
        ['W<sub>a</sub> = [H⁺] − [OH⁻] − [HCO₃⁻] − 2[CO₃²⁻]', fmt(n.x[1], 4)],
        ['W<sub>b</sub> = [H₂CO₃] + [HCO₃⁻] + [CO₃²⁻]', fmt(n.x[2], 4)],
        ...(n.x[3] > 0.000001 ? [['Hidden weak acid W<sub>c</sub>', fmt(n.x[3], 4)]] : []),
        ['Species (mM)'],
        ['H⁺ · OH⁻', `${c.H.toExponential(2)} \xB7 ${c.OH.toExponential(2)}`],
        ['H₂CO₃ · HCO₃⁻ · CO₃²⁻', `${fmt(c.H2CO3, 4)} \xB7 ${fmt(c.HCO3, 4)} \xB7 ${fmt(c.CO3, 5)}`],
        ['Hydraulics'],
        ['Level', fmt(n.x[0], 2) + ' cm'],
        ['Volume', fmt((PAR.A * n.x[0]) / 1000, 2) + ' L'],
        ['Residence time', fmt((PAR.A * n.x[0]) / Math.max(0.000001, PAR.Cv * i[1] * Math.sqrt(n.x[0])), 0) + ' s'],
      ]) +
      '<div class="note">Neutralization reactions are effectively instantaneous; the tank dynamics are pure mixing of the invariants. All the nonlinearity sits in the static charge balance that turns W<sub>a</sub>, W<sub>b</sub> into pH, a Wiener structure.</div>';
  } else if (['acid', 'buffer', 'base'].includes(pick)) {
    const c = {
      acid: [
        ['Flow q<sub>1</sub> (metered)', fmt(meas.q1, 2) + ' mL/s'],
        ['Strength W<sub>a1</sub> nominal / true', `${PAR.Wa1} / ${fmt(t.Wa1, 3)} mM HNO₃`],
        ['Acid load q<sub>1</sub>W<sub>a1</sub>', fmt(t.q1 * t.Wa1, 1) + ' mM·mL/s'],
      ],
      buffer: [
        ['Flow q<sub>2</sub> nominal / true', `${fmt(n.feed.q2, 2)} / ${fmt(t.q2, 2)} mL/s`],
        ['Composition', '30 mM NaHCO₃ (W<sub>a2</sub> = −30, W<sub>b2</sub> = 30 mM)'],
        ['Buffer cost', fmt(t.q2 * 3.6 * n.price.buffer, 2) + ' €/h'],
      ],
      base: [
        ['Flow q<sub>3</sub> commanded / actual', `${fmt(n.u[0], 2)} / ${fmt(i[0], 2)} mL/s${n.faults[6] ? ' (stuck)' : ''}`],
        ['Composition', `${fmt(-t.Wa3, 2)} mM NaOH-equivalent, W<sub>b3</sub> = ${fmt(t.Wb3, 3)} mM`],
        ['Base cost', fmt(i[0] * 3.6 * n.price.base, 2) + ' €/h'],
      ],
    }[pick];
    a = kvRows([['Stream'], ...c]);
  } else if (pick === 'probe') {
    a =
      kvRows([
        ['pH measurement'],
        ['Measured pH', fmt(meas.pH, 3)],
        ['True tank pH', fmt(n.pHnow, 3)],
        ['Transport delay', 6 + (n.faults[12] ? 20 : 0) + ' s'],
        ['Electrode time constant', (n.faults[5] ? 60 : 10) + ' s'],
        ['Drift (F4)', fmt(n.fs.drift, 3) + ' pH'],
      ]) +
      `<div class="note">The probe sits in a flow cell on the outlet line, so it sees the tank contents after a transport delay and through the electrode's first-order response.</div>`;
  } else if (pick === 'outlet') {
    a = kvRows([
      ['Outlet'],
      ['Valve command / position', `${fmt(n.u[1] * 100, 1)} / ${fmt(i[1] * 100, 1)} %${n.faults[8] ? ' (sticking)' : ''}`],
      ['Flow q<sub>4</sub> = C<sub>v</sub>·v·√h', fmt(o, 2) + ' mL/s (metered ' + fmt(meas.q4, 2) + ')'],
      ['Discharge pH', fmt(n.pHnow, 2) + (n.pHnow < 6 || n.pHnow > 9 ? ' — OFF SPEC' : ' — in spec')],
      ['Off-spec volume so far', fmt(acc.offV / 1000, 2) + ' L'],
    ]);
  } else if (pick === 'daq') {
    const nmpc = n.nmpc;
    a = kvRows([
      ['Control PC'],
      ['Mode', MODE_NAMES[n.mode]],
      ['Commanded q<sub>3</sub> · valve', `${fmt(n.u[0], 2)} mL/s \xB7 ${fmt(n.u[1] * 100, 0)} %`],
      ['Scheduled K<sub>c</sub>', n.mode === 'gs' ? fmt(n.kcEff, 3) : '–'],
      ['NMPC cost', fmt(nmpc?.cost, 3)],
      ['Twin alarm', twin.alarm || 'none'],
    ]);
  }
  $('inspector').innerHTML = a;
}

const GROUPS = {
  ph: [
    ['pH measured (dashed = set-point)', (n) => n.m.pH, '', 'spec', (n) => n.sp.pH],
    ['pH in the tank (true)', (n) => n.pH, '', 'spec'],
    ['Level (dashed = set-point)', (n) => n.m.h, 'cm', null, (n) => n.sp.h],
  ],
  inp: [
    ['Base flow q₃', (n) => n.u[0], 'mL/s'],
    ['Outlet valve', (n) => n.u[1] * 100, '%'],
    ['Acid flow q₁ (metered)', (n) => n.m.q1, 'mL/s'],
  ],
  chem: [
    ['W_a: EKF (dashed = true)', (n) => n.ekf[1], 'mM', null, (n) => n.x[1]],
    ['W_b: EKF (dashed = true)', (n) => n.ekf[2], 'mM', null, (n) => n.x[2]],
  ],
  dist: [
    ['EKF acid-load offset', (n) => n.ekf[3], 'mM·mL/s'],
    ['Acid strength W_a1 (true)', (n) => n.Wa1, 'mM'],
    ['Buffer flow q₂ (true)', (n) => n.q2, 'mL/s'],
  ],
  econ: [
    ['Cost rate (reagents + off-spec penalty)', (n) => n.cost, '€/h'],
    ['Discharge in spec (1 = yes)', (n) => (n.pH >= 6 && n.pH <= 9 ? 1 : 0), ''],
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
    const H = (i + 1) * d - 8;
    const vals = hist.map(f).filter(Number.isFinite);
    const C = b ? hist.map(b).filter(Number.isFinite) : [];
    const A =
      p === 'thr' ? [twin.thr, -twin.thr] : p === 'spec' ? LIM.spec.filter((v) => vals.some((val) => Math.abs(val - v) < 1.5)) : p != null ? [p] : [];
    let lo = Math.min(...vals, ...C, ...A);
    let hi = Math.max(...vals, ...C, ...A);
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    if (hi - lo < 0.001 + Math.abs(hi) * 0.004) {
      const X = (hi + lo) / 2;
      const V = Math.max(0.01, Math.abs(X) * 0.004);
      lo = X - V;
      hi = X + V;
    }
    const pad = (hi - lo) * 0.1;
    lo -= pad;
    hi += pad;
    const fn = (X) => d2 + ((X - head) / Math.max(0.000001, tNow - head)) * (clientWidth - d2 - padR);
    const fn2 = (v) => H - ((v - lo) / (hi - lo)) * (H - D);
    g.fillStyle = i % 2 ? '#f7f6f3' : '#fff';
    g.fillRect(0, i * d, clientWidth, d);
    g.strokeStyle = '#9b000055';
    g.setLineDash([2, 3]);
    for (const X of marks) {
      if (X.t >= head) {
        g.beginPath();
        g.moveTo(fn(X.t), D - 6);
        g.lineTo(fn(X.t), H);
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
    const fn3 = (X, strokeStyle, lineWidth, ie) => {
      g.strokeStyle = strokeStyle;
      g.lineWidth = lineWidth;
      g.setLineDash(ie || []);
      g.beginPath();
      let se = false;
      for (const ge of hist) {
        const q = X(ge);
        if (!Number.isFinite(q)) {
          se = false;
          continue;
        }
        if (se) {
          g.lineTo(fn(ge.t), fn2(q));
        } else {
          g.moveTo(fn(ge.t), fn2(q));
        }
        se = true;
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
    g.fillText(v + (p === 'spec' ? '  (spec 6–9)' : ''), d2, i * d + 13);
    const z = vals.at(-1);
    g.textAlign = 'right';
    g.fillStyle = '#c5050c';
    g.fillText(`${fmt(z, Math.abs(z) >= 100 ? 0 : Math.abs(z) >= 10 ? 1 : 3)} ${g2}`, clientWidth - padR, i * d + 13);
    g.fillStyle = '#646569';
    g.font = '500 10px "Red Hat Mono",monospace';
    const d3 = hi - lo > 20 ? 0 : hi - lo > 2 ? 1 : 3;
    g.fillText(fmt(hi - pad, d3), clientWidth - padR, D + 9);
    g.fillText(fmt(lo + pad, d3), clientWidth - padR, H - 1);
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
      .map((event) => `<li class="${event.kind === 'trip' ? 'bad' : event.kind}"><b>${fmtTime(event.t)}</b><span>${event.msg}</span></li>`)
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
  const r = n.actual();
  const r2 = [];
  const a = PAR.Cv * r[1] * Math.sqrt(x[0]);
  r2.push(
    '<div class="eqnote">Hall &amp; Seborg (1989) and Henson &amp; Seborg (1994): acid (HNO₃), buffer (NaHCO₃) and base (NaOH with a little NaHCO₃) streams enter a 207-cm² tank with a gravity outlet. Neutralization is instantaneous, so the dynamics are written for reaction invariants and pH follows from the charge balance. Concentrations in mM, flows in mL/s, time in s; RK4 with Δt = 1 s.</div>',
  );
  r2.push('<h5>1 · Reaction invariants</h5>');
  r2.push(
    eqBlock(
      'Definitions',
      'H₂CO₃ ⇌ HCO₃⁻ + H⁺ ⇌ CO₃²⁻ + 2H⁺, H₂O ⇌ H⁺ + OH⁻',
      [
        'W_a = [\\text{H}^+] - [\\text{OH}^-] - [\\text{HCO}_3^-] - 2[\\text{CO}_3^{2-}],\\qquad W_b = [\\text{H}_2\\text{CO}_3] + [\\text{HCO}_3^-] + [\\text{CO}_3^{2-}]',
      ],
      [`W_a = ${t(x[1], 4)}\\;\\text{mM},\\quad W_b = ${t(x[2], 4)}\\;\\text{mM}`],
    ),
  );
  r2.push('<h5>2 · Tank balances</h5>');
  r2.push(
    eqBlock(
      'Level and invariant balances',
      '',
      [
        'A\\frac{dh}{dt} = q_1 + q_2 + q_3 - C_v\\,v\\sqrt{h}',
        'A h\\frac{dW_a}{dt} = q_1(W_{a1} - W_a) + q_2(W_{a2} - W_a) + q_3(W_{a3} - W_a),\\qquad A h\\frac{dW_b}{dt} = \\sum_i q_i(W_{bi} - W_b)',
      ],
      [
        `q_1 = ${t(i.q1, 2)},\\; q_2 = ${t(i.q2, 2)},\\; q_3 = ${t(r[0], 2)},\\; q_4 = ${t(a, 2)}\\;\\text{mL/s},\\quad h = ${t(x[0], 2)}\\;\\text{cm}`,
      ],
    ),
  );
  r2.push('<h5>3 · Charge balance (static nonlinearity)</h5>');
  r2.push(
    eqBlock(
      'Implicit pH equation',
      'solved by bisection every step',
      [
        'W_a + 10^{pH-14} + W_b\\,\\frac{1 + 2\\cdot10^{pH-pK_2}}{1 + 10^{pK_1-pH} + 10^{pH-pK_2}} - 10^{-pH} = 0,\\qquad pK_1 = 6.35,\\; pK_2 = 10.33',
      ],
      [
        `pH = ${t(n.pHnow, 3)},\\qquad \\frac{\\partial pH}{\\partial q_3}\\Big|_{ss} = ${t(slopeAt(Math.min(12, Math.max(2, n.pHnow))), 3)}\\;\\text{pH/(mL/s)}`,
      ],
      'The steady-state gain from base flow to pH changes by more than an order of magnitude over the operating range, which is what makes pH control hard.',
    ),
  );
  r2.push('<h5>4 · Control</h5>');
  r2.push(
    eqBlock(
      'PI (velocity form) and gain scheduling',
      '',
      [
        '\\Delta q_3 = K_c\\Big(\\Delta e + \\frac{\\Delta t}{\\tau_I}e\\Big),\\quad e = pH^{sp} - pH_m,\\qquad K_c^{GS}(pH_m) = K_{c,7}\\,\\frac{g(7)}{g(pH_m)}',
      ],
      n.mode === 'gs' ? [`K_c^{GS} = ${t(n.kcEff, 3)}`] : null,
    ),
  );
  r2.push(
    eqBlock(
      'Reaction-invariant (Wiener-inverse) control',
      n.mode === 'inv' ? 'active' : '',
      [
        'W_{a,m} = -\\Big(10^{pH_m-14} + \\hat W_b\\,\\alpha(pH_m) - 10^{-pH_m}\\Big),\\quad W_a^{sp} = W_a(pH^{sp}, \\hat W_b),\\qquad \\Delta q_3 = K_c\\Big(\\Delta e_W + \\frac{\\Delta t}{\\tau_I}e_W\\Big)',
      ],
      n.mode === 'inv' ? [`W_{a,m} = ${t(n.waM, 4)},\\; W_a^{sp} = ${t(n.waS, 4)}\\;\\text{mM}`] : null,
    ),
  );
  r2.push(
    eqBlock(
      'EKF and NMPC',
      '',
      [
        '\\hat x = [h, W_a, W_b, d_L]^\\top,\\quad A h\\,\\dot W_a = \\dots + d_L,\\quad y = [h,\\; pH(W_a, W_b)]',
        '\\min_{\\Delta u}\\sum_{k=1}^{N}\\Big[q_{pH}\\Big(\\frac{pH_k - pH^{sp}}{0.5}\\Big)^2 + q_h\\Big(\\frac{h_k - h^{sp}}{2}\\Big)^2\\Big] + r\\sum\\|\\Delta u/u_s\\|^2 + w\\Big(\\frac{W_{a,N} - W_a^\\star}{0.3}\\Big)^2',
      ],
      [
        `\\hat W_a = ${t(n.ekf.x[1], 4)},\\; \\hat W_b = ${t(n.ekf.x[2], 4)}\\;\\text{mM},\\quad \\hat d_L = ${t(n.ekf.x[3], 2)}\\;\\text{mM\xB7mL/s}`,
      ],
    ),
  );
  r2.push('<h5>5 · Twin</h5>');
  r2.push(
    eqBlock(
      'Parallel nominal model and residuals',
      '',
      [
        'r = \\Big(\\frac{pH_m - \\tilde{pH}}{0.25},\\; \\frac{h_m - \\tilde h}{0.5},\\; \\frac{q_{4,m} - C_v v\\sqrt{h_m}}{1.0},\\; \\frac{\\hat d_L}{3}\\Big)',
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
function iaeRecent() {
  const hist = plant.hist.filter((v) => v.t > plant.t - 1800);
  let e = 0;
  for (let i = 1; i < hist.length; i++) e += (hist[i].t - hist[i - 1].t) * Math.abs(hist[i].m.pH - hist[i].sp.pH);
  return e;
}

function refreshAll() {
  $('simTime').textContent = fmtTime(plant.t);
  renderAlarms();
  syncOperate();
  renderInspector();
  drawTrend();
  renderEvents();
  const iaepHEl = $('iaepH');
  if (iaepHEl) iaepHEl.textContent = fmt(iaeRecent(), 0) + ' pH·s/30 min';
  const gsInfoEl = $('gsInfo');
  if (gsInfoEl) gsInfoEl.innerHTML = `Scheduled K<sub>c</sub> now ${fmt(plant.kcEff, 3)} (\xD7${fmt(plant.kcEff / plant.pi.pH.kc, 2)})`;
  const invInfoEl = $('invInfo');
  if (invInfoEl) invInfoEl.innerHTML = `W<sub>a,m</sub> = ${fmt(plant.waM, 4)} mM \xB7 target ${fmt(plant.waS, 4)} mM`;
  const mpcInfoEl = $('mpcInfo');
  if (mpcInfoEl) {
    const e = plant.nmpc;
    mpcInfoEl.innerHTML = e?.pred
      ? `Predicted pH at horizon end ${fmt(e.pred.at(-2), 2)} \xB7 level ${fmt(e.pred.at(-1), 1)} cm`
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
  if (ui.run) {
    ui.simAcc = (ui.simAcc || 0) + dt * ui.speed;
    const i = Math.floor(ui.simAcc);
    if (i > 0) {
      plant.advance(i);
      ui.simAcc -= i;
    }
  }
  ui.opts.speed = ui.speed / 10;
  rig3d.update(plant, ui.run ? dt : 0, now / 1000, ui.opts);
  for (const t of rig3d.tags) {
    t.o.getWorldPosition(tmpV);
    const show2 = t.pri || tmpV.distanceTo(camera.position) < 10;
    if (t.o.visible !== show2) t.o.visible = show2;
    if (!show2) continue;
    const s = t.fn(plant);
    t.v.textContent = fmt(s, Math.abs(s) >= 100 ? 0 : Math.abs(s) >= 10 ? 1 : 2);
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

plant.log('Plant at the Henson & Seborg operating point: pH 7.0, level 14 cm · PI on pH, PI on level', 'ok');
refreshAll();
requestAnimationFrame(frame);

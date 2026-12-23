// Quadruple-tank digital twin · main.js
// Entry point: renderer, panels, inspector, trends, equations panel and simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import katex from 'katex';
import './linalg.js';
import { CONFIGS, FAULTS, PAR } from './model.js';
import './mpc.js';
import { Rig } from './plant.js';
import { Twin } from './twin.js';
import { buildRig } from './scene.js';
import './chart.js';
import './labtools.js';
import { initLabs } from './labs.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const plant = new Rig('minus');
const twin = new Twin(plant);
plant.twin = twin;
plant.hooks.push((p, dt) => twin.step(p, dt));
window.__plant = plant;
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
scene.fog = new THREE.Fog(0xf4f3f0, 30, 70);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c8, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.9);
sun.position.set(-6, 14, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 12, bottom: -9, near: 1, far: 40 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 40;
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
const insetCam = new THREE.PerspectiveCamera(38, 1.6, 0.05, 100);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  css.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  viewOffset();
  camera.updateProjectionMatrix();
  drawTrend();
});
const ui = { run: true, speed: 5, pick: null, opts: { flows: true, speed: 5 }, spin: false, fly: null };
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
    select(['overview', 'upper', 'lower'].includes(el.dataset.view) ? null : el.dataset.view);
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
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const e2 = pickAt(e);
  select(e2 && !['frame', 'bench'].includes(e2) ? e2 : null);
});
renderer.domElement.addEventListener('dblclick', (e) => {
  const k = pickAt(e);
  if (k && rig3d.focus[k]) flyTo(k);
});
let lastHover = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (now - lastHover < 60) return;
  lastHover = now;
  const k = pickAt(e);
  const tip = $('hoverTip');
  if (k && rig3d.pick[k] && !['frame', 'bench'].includes(k)) {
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
  const fn = () => {
    if (document.activeElement !== r) r.value = t();
    s.textContent = (+(document.activeElement === r ? r.value : t())).toFixed(d);
  };
  r.addEventListener('input', () => (s.textContent = (+r.value).toFixed(d)));
  r.addEventListener('change', () => {
    i(+r.value);
    markEvent();
    refreshAll();
  });
  fn();
  return fn;
}

const sliderSync = [
  bindSlider(
    'g1',
    2,
    () => plant.gamSet[0],
    (n) => plant.setGamma(0, n),
  ),
  bindSlider(
    'g2',
    2,
    () => plant.gamSet[1],
    (n) => plant.setGamma(1, n),
  ),
  bindSlider(
    'r1',
    1,
    () => plant.r[0],
    (n) => plant.setSP(0, n),
  ),
  bindSlider(
    'r2',
    1,
    () => plant.r[1],
    (n) => plant.setSP(1, n),
  ),
];
document.querySelectorAll('[data-cfg]').forEach((el) =>
  el.addEventListener('click', () => {
    plant.setConfig(el.dataset.cfg);
    twin.reset(plant);
    renderCtl();
    markEvent();
    refreshAll();
  }),
);
document.querySelectorAll('[data-sc]').forEach((el) =>
  el.addEventListener('click', () => {
    const e = CONFIGS[plant.cfg];
    const sc = el.dataset.sc;
    if (sc === 'h1up') plant.setSP(0, Math.min(19, plant.r[0] + 2));
    if (sc === 'h2up') plant.setSP(1, Math.min(19, plant.r[1] + 2));
    if (sc === 'both') {
      plant.setSP(0, plant.r[0] + 1.5);
      plant.setSP(1, plant.r[1] + 1.5);
    }
    if (sc === 'back') {
      plant.setSP(0, e.h[0]);
      plant.setSP(1, e.h[1]);
    }
    markEvent();
    refreshAll();
  }),
);
$('nonideal').addEventListener('change', (ev) => {
  plant.nonideal = ev.target.checked;
  plant.log(`Real-rig non-idealities ${ev.target.checked ? 'ON' : 'off'}`, 'warn');
  markEvent();
});
function syncOperate() {
  sliderSync.forEach((v) => v());
  const lin = plant.lin;
  const zeros = lin.zeros;
  const rhpZero = lin.rhpZero;
  $('cfgNote').innerHTML =
    `γ<sub>1</sub>+γ<sub>2</sub> = ${fmt(plant.gamSet[0] + plant.gamSet[1], 2)} → <b class="${rhpZero ? 'bad' : ''}">${rhpZero ? 'non-minimum phase' : 'minimum phase'}</b> \xB7 zeros ${fmt(zeros[0], 4)}, ${fmt(zeros[1], 4)} s⁻\xB9 \xB7 RGA λ₁₁ = ${fmt(lin.lam, 2)}`;
  for (let i = 0; i < 2; i++) $('pv' + (i + 1)).textContent = `PV ${fmt(plant.y[i], 2)} cm \xB7 v${i + 1} ${fmt(plant.v[i], 2)} V`;
  const ss = plant.ss;
  $('ssNote').innerHTML = ss.feasible
    ? `Steady state needs v = ${fmt(ss.v[0], 2)} / ${fmt(ss.v[1], 2)} V, upper tanks ${fmt(ss.h[2], 1)} / ${fmt(ss.h[3], 1)} cm.`
    : `<b class="bad">Not reachable at steady state</b>: needs v = ${fmt(ss.v[0], 2)} / ${fmt(ss.v[1], 2)} V, upper tanks ${fmt(ss.h[2], 1)} / ${fmt(ss.h[3], 1)} cm.`;
  document
    .querySelectorAll('[data-cfg]')
    .forEach((el) =>
      el.classList.toggle(
        'on',
        el.dataset.cfg === plant.cfg &&
          Math.abs(plant.gamSet[0] - CONFIGS[plant.cfg].gam[0]) < 0.000001 &&
          Math.abs(plant.gamSet[1] - CONFIGS[plant.cfg].gam[1]) < 0.000001,
      ),
    );
}

document.querySelectorAll('input[name=mode]').forEach((el) =>
  el.addEventListener('change', () => {
    plant.setMode(el.value);
    renderCtl();
    markEvent();
  }),
);
function renderCtl() {
  document.querySelectorAll('input[name=mode]').forEach((el) => (el.checked = el.value === plant.mode));
  let n = '';
  if (plant.mode === 'manual')
    n = `<p class="hint">Open loop: drive the pumps directly.</p>${[0, 1].map((v) => `<label>Pump ${v + 1} voltage <output id="o_vm${v}">${fmt(plant.vman[v], 2)}</output> V<input type="range" min="0" max="10" step="0.05" value="${plant.vman[v]}" data-vm="${v}"></label>`).join('')}`;
  if (plant.mode === 'pi')
    n = `<label>Pairing<select id="pairSel"><option value="diag">h₁ ← v₁, h₂ ← v₂ (diagonal)</option><option value="off">h₁ ← v₂, h₂ ← v₁ (off-diagonal)</option></select></label>
    ${plant.pi.map((v, i) => `<div class="loop"><div class="lh"><b>LC-${i + 1}</b><span>h${i + 1} → pump ${plant.pairOf(i) + 1}</span></div><div class="tune">K<sub>c</sub><input type="number" step="any" value="${v.kc}" data-pk="${i}"> V/cm \xB7 τ<sub>I</sub><input type="number" step="any" value="${v.ti}" data-pt="${i}"> s \xB7 IAE <b id="iae${i}">–</b></div></div>`).join('')}
    <button class="wide" id="btnSimc">Auto-tune (SIMC on the linearised model)</button>
    <div class="note">Johansson's own settings are the defaults for the diagonal pairing. In P+ the diagonal RGA is negative, so loop 2 needs a negative, very slow gain; the off-diagonal pairing avoids that.</div>`;
  if (plant.mode === 'decoupled')
    n = `<p class="hint">v = v<sub>ss</sub>(r) + G(0)⁻\xB9 w, where each w<sub>i</sub> comes from a PI on e<sub>i</sub>. At steady state each loop then sees unit gain.</p>${plant.dec.map((v, i) => `<div class="loop"><div class="lh"><b>LC-${i + 1}</b><span>h${i + 1} → virtual input w${i + 1}</span></div><div class="tune">K<sub>c</sub><input type="number" step="any" value="${v.kc}" data-dk="${i}"> \xB7 τ<sub>I</sub><input type="number" step="any" value="${v.ti}" data-dt="${i}"> s</div></div>`).join('')}`;
  if (plant.mode === 'mpc')
    n = `<p class="hint">Linear MPC on the model linearised at the set-point steady state: T<sub>s</sub> = 3 s, horizon 80 steps (4 min), 9 move blocks; inputs held within 0–10 V; soft limit keeps upper tanks below 19 cm; Kalman filter with output-disturbance states for offset-free tracking.</p>
    <label>Weight on h₁ error q₁ <output id="o_mq1">${plant.mpcOpt.q[0]}</output><input type="range" id="mq1" min="0.1" max="5" step="0.1" value="${plant.mpcOpt.q[0]}"></label>
    <label>Weight on h₂ error q₂ <output id="o_mq2">${plant.mpcOpt.q[1]}</output><input type="range" id="mq2" min="0.1" max="5" step="0.1" value="${plant.mpcOpt.q[1]}"></label>
    <label>Move suppression r <output id="o_mr">${plant.mpcOpt.r}</output><input type="range" id="mr" min="0.01" max="5" step="0.01" value="${plant.mpcOpt.r}"></label>
    <div class="note">The dashed lines on the level trend are the controller's current predictions.</div>`;
  $('ctlBody').innerHTML = n;
  if ($('pairSel')) {
    $('pairSel').value = plant.pairing;
    $('pairSel').addEventListener('change', (ev) => {
      plant.setPairing(ev.target.value);
      renderCtl();
      markEvent();
    });
  }
  if ($('btnSimc'))
    $('btnSimc').addEventListener('click', () => {
      plant.pi = plant.pairing === 'off' ? plant.defaultPI('off') : autoTune();
      plant.bumpless();
      plant.log('PI loops auto-tuned (SIMC)', 'sp');
      renderCtl();
      markEvent();
    });
  for (const e of ['mq1', 'mq2', 'mr']) {
    if ($(e))
      $(e).addEventListener('change', () => {
        plant.mpcOpt = { q: [+$('mq1').value, +$('mq2').value], r: +$('mr').value };
        $('o_mq1').textContent = $('mq1').value;
        $('o_mq2').textContent = $('mq2').value;
        $('o_mr').textContent = $('mr').value;
        plant.buildMPC();
        plant.log(`MPC weights q = (${plant.mpcOpt.q}), r = ${plant.mpcOpt.r}`, 'sp');
        markEvent();
      });
  }
}

function autoTune() {
  const lin = plant.lin;
  return [0, 1].map((v) => {
    const t = lin.G0[v][v];
    const tau = lin.Tc[v];
    let th = 3;
    const s = Math.max(th, 0.35 * tau);
    return { kc: +((Math.sign(t) * tau) / (Math.abs(t) * (s + th))).toFixed(2), ti: +Math.min(tau, 4 * (s + th)).toFixed(0), I: 0 };
  });
}

$('ctlBody').addEventListener('input', (ev) => {
  const dataset = ev.target.dataset;
  if (dataset.vm != null) {
    plant.vman[+dataset.vm] = +ev.target.value;
    $('o_vm' + dataset.vm).textContent = (+ev.target.value).toFixed(2);
  }
});
$('ctlBody').addEventListener('change', (ev) => {
  const dataset = ev.target.dataset;
  const t = +ev.target.value;
  if (dataset.vm != null) {
    plant.log(`Pump ${+dataset.vm + 1} manual → ${t.toFixed(2)} V`, 'sp');
    markEvent();
  }
  if (dataset.pk != null) {
    plant.pi[+dataset.pk].kc = t;
    plant.log(`LC-${+dataset.pk + 1} Kc → ${t}`, 'sp');
    plant.bumpless();
    markEvent();
  }
  if (dataset.pt != null && t > 0) {
    plant.pi[+dataset.pt].ti = t;
    plant.log(`LC-${+dataset.pt + 1} τI → ${t} s`, 'sp');
    plant.bumpless();
    markEvent();
  }
  if (dataset.dk != null) {
    plant.dec[+dataset.dk].kc = t;
    markEvent();
  }
  if (dataset.dt != null && t > 0) {
    plant.dec[+dataset.dt].ti = t;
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
  plant.log('Twin model re-synchronised with measured levels', 'ok');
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
}

$('btnPlay').addEventListener('click', togglePlay);
$('speed').addEventListener('change', (e) => {
  ui.speed = +e.target.value;
  ui.opts.speed = ui.speed;
});
$('btnFF').addEventListener('click', () => {
  $('busy').hidden = false;
  setTimeout(() => {
    plant.advance(600);
    $('busy').hidden = true;
    refreshAll();
  }, 30);
});
$('btnReset').addEventListener('click', () => {
  plant.reset(plant.cfg);
  twin.reset(plant);
  marks.length = 0;
  $('nonideal').checked = false;
  plant.log(`Rig restarted at the ${CONFIGS[plant.cfg].name} steady state`, 'ok');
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
const fmtTime = (m) => {
  m = Math.floor(m);
  return `${String(Math.floor(m / 3600)).padStart(2, '0')}:${String(Math.floor(m / 60) % 60).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
function renderAlarms() {
  const A = plant.alarmList || [];
  $('alarms').innerHTML = A.length
    ? A.slice(0, 4)
        .map((a) => `<span class="alm ${a.sev}">${a.txt}</span>`)
        .join('') + (A.length > 4 ? `<span class="alm">+${A.length - 4}</span>` : '')
    : '<span class="alm ok">✓ No alarms</span>';
  const faults = plant.faults.map((fault, i) => (fault ? 'F' + i : '')).filter(Boolean);
  $('modeTxt').textContent =
    `${CONFIGS[plant.cfg].name.split(' · ')[0]} \xB7 ${{ manual: 'manual', pi: 'decentralized PI', decoupled: 'decoupled PI', mpc: 'MPC' }[plant.mode]}${faults.length ? ' · ' + faults.join(', ') + ' active' : ''}${plant.nonideal ? ' · non-ideal rig' : ''}`;
}

const gauge = (lbl, txt, frac, mark, warn = 0.9, bad = 0.97) =>
  `<div class="gauge"><div class="lbl"><span>${lbl}</span><b>${txt}</b></div><div class="bar"><i class="${frac > bad ? 'bad' : frac > warn ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, frac * 100))}%"></i>${mark != null ? `<em style="left:${mark * 100}%"></em>` : ''}</div></div>`;
const kvRows = (rows) =>
  `<div class="kv">${rows.map((r) => (r.length === 1 ? `<div class="grp">${r[0]}</div>` : `<div class="k">${r[0]}</div><div class="v">${r[1]}</div>`)).join('')}</div>`;
function recentIAE() {
  const hist = plant.hist.filter((v) => v.t > plant.t - 300);
  let e = 0;
  for (let i = 1; i < hist.length; i++)
    e += (Math.abs(hist[i].y[0] - hist[i].r[0]) + Math.abs(hist[i].y[1] - hist[i].r[1])) * (hist[i].t - hist[i - 1].t);
  return e;
}

function renderInspector() {
  const n = plant;
  const lin = n.lin;
  const pick = ui.pick;
  const _fl = n._fl || n.flows();
  let r = '';
  if (!pick) {
    r = `<h3>Rig overview <small>\xB7 Johansson (2000), ${CONFIGS[n.cfg].name}</small></h3>
    <div class="kpis">
      <div class="kpi hl"><div class="l">Tank 1</div><div class="v">${fmt(n.y[0], 2)} <small>cm</small></div><div class="l2">SP ${fmt(n.r[0], 2)} cm</div></div>
      <div class="kpi hl"><div class="l">Tank 2</div><div class="v">${fmt(n.y[1], 2)} <small>cm</small></div><div class="l2">SP ${fmt(n.r[1], 2)} cm</div></div>
      <div class="kpi"><div class="l">Transmission zero</div><div class="v">${lin.rhpZero ? '+' : ''}${fmt(Math.max(...lin.zeros), 4)}<small> s⁻\xB9</small></div><div class="l2">${lin.rhpZero ? 'right half-plane → NMP' : 'left half-plane → MP'}</div></div>
      <div class="kpi"><div class="l">RGA λ₁₁</div><div class="v">${fmt(lin.lam, 2)}</div><div class="l2">${lin.lam < 0 ? 'pair off-diagonal' : lin.lam > 0.5 ? 'pair diagonal' : 'pair off-diagonal'}</div></div>
    </div>
    ${[0, 1, 2, 3].map((v) => gauge(`Tank ${v + 1} level`, fmt(n.y[v], 2) + ' cm', n.y[v] / PAR.hmax, v < 2 ? n.r[v] / PAR.hmax : null)).join('')}
    ${kvRows([['Actuators'], ['Pump 1 / 2', `${fmt(n.v[0], 2)} / ${fmt(n.v[1], 2)} V`], ['Pump flows', `${fmt(_fl.qp[0], 2)} / ${fmt(_fl.qp[1], 2)} cm\xB3/s`], ['Valve splits γ₁ / γ₂', `${fmt(n.gam[0], 2)} / ${fmt(n.gam[1], 2)}`], ['Linearised at set-point'], ['T₁ … T₄', lin.Tc.map((v) => fmt(v, 0)).join(' · ') + ' s'], ['G(0)', `[${fmt(lin.G0[0][0], 2)} ${fmt(lin.G0[0][1], 2)}; ${fmt(lin.G0[1][0], 2)} ${fmt(lin.G0[1][1], 2)}] cm/V`], ['Performance'], ['IAE h₁+h₂, last 5 min', fmt(recentIAE(), 1) + ' cm·s']])}
    <div class="note">Click a tank, pump or valve for detail. Switch between P− and P+ in Operate to change the zero location and the right pairing.</div>`;
  } else if (pick.startsWith('tank')) {
    const s = +pick.slice(4) - 1;
    const a = PAR.A[s],
      o = PAR.a[s],
      l = s === 0 ? _fl.in[0] + _fl.q[2] : s === 1 ? _fl.in[1] + _fl.q[3] : _fl.in[s] + (_fl.din[s - 2] || 0);
    r = `${gauge('Level (overflow at 20 cm)', fmt(n.y[s], 2) + ' cm', n.y[s] / PAR.hmax, s < 2 ? n.r[s] / PAR.hmax : null)}
    ${kvRows([['Measurement and estimate'], ['Measured level', fmt(n.y[s], 2) + ' cm'], ['Twin EKF estimate', fmt(twin.xh[s], 2) + ' cm'], ['Parallel-model residual', fmt(twin.rf[s], 2) + ' cm'], ['Flows'], ['In', fmt(l, 2) + ' cm³/s'], ['Out (Torricelli)', fmt(_fl.q[s] + (s === 0 ? _fl.leak : 0), 2) + ' cm³/s'], ...(n.spill[s] > 0 ? [['Overflow', fmt(n.spill[s], 2) + ' cm³/s']] : []), ['Geometry'], ['Cross-section A', a + ' cm²'], ['Outlet a', o + ' cm²'], ['Time constant T', fmt(lin.Tc[s], 1) + ' s at ' + fmt(lin.h0[s], 1) + ' cm']])}
    <div class="note">${s < 2 ? `Tank ${s + 1} receives γ${s + 1} of pump ${s + 1} plus the outflow of tank ${s + 3}.` : `Tank ${s + 1} receives 1−γ${s === 2 ? 2 : 1} of pump ${s === 2 ? 2 : 1}: this cross-feed is what couples the two loops.`}</div>`;
  } else if (pick.startsWith('pump')) {
    const s = +pick.slice(4) - 1;
    r =
      kvRows([
        ['Pump'],
        ['Voltage', fmt(n.v[s], 2) + ' V (command ' + fmt(n.vcmd[s], 2) + ')'],
        ['Flow k·v', fmt(_fl.qp[s], 2) + ' cm³/s'],
        ['Constant k', n.k[s] + ' cm³/(V s)'],
        ['To tank ' + (s + 1), fmt(_fl.in[s], 2) + ' cm³/s'],
        ['To tank ' + (s === 0 ? 4 : 3), fmt(_fl.in[s === 0 ? 3 : 2], 2) + ' cm³/s'],
      ]) + `<div class="note">F${s === 0 ? 4 : 5} ${s === 0 ? 'wears this pump' : 'trips this pump'}.</div>`;
  } else if (pick.startsWith('valve')) {
    const s = +pick.slice(5) - 1;
    r =
      kvRows([
        ['Three-way valve'],
        ['Split γ' + (s + 1), fmt(n.gam[s], 3) + ' (set ' + fmt(n.gamSet[s], 2) + ')'],
        ['To lower tank ' + (s + 1), fmt(_fl.in[s], 2) + ' cm³/s'],
        ['To upper tank ' + (s === 0 ? 4 : 3), fmt(_fl.in[s === 0 ? 3 : 2], 2) + ' cm³/s'],
      ]) +
      '<div class="note">γ₁ + γ₂ &gt; 1 gives a minimum-phase rig; below 1 a right-half-plane zero appears and the diagonal pairing becomes wrong.</div>';
  } else {
    if (pick === 'sump') {
      r = kvRows([
        ['Sump'],
        ['Return flow', fmt(_fl.q[0] + _fl.q[1] + _fl.leak + n.spill.reduce((acc, v) => acc + v, 0), 2) + ' cm³/s'],
        ['Pump draw', fmt(_fl.qp[0] + _fl.qp[1], 2) + ' cm³/s'],
      ]);
    } else {
      if (pick === 'daq')
        r =
          kvRows([
            ['Controller'],
            ['Mode', n.mode],
            ['Sample time', n.mode === 'mpc' ? '3 s (MPC)' : '1 s'],
            ['Level sensors', '4 pressure transducers, σ = ' + fmt(n.noise, 2) + ' cm'],
          ]) + '<div class="note">Open the Control tab to change the controller, or Labs to compare controllers on copies of the rig.</div>';
    }
  }
  $('inspector').innerHTML = r;
}

const GROUPS = {
  levels: [
    ['h₁ tank 1', (n) => n.y[0], 'cm', 0],
    ['h₂ tank 2', (n) => n.y[1], 'cm', 1],
  ],
  upper: [
    ['h₃ measured vs EKF', (n) => n.y[2], 'cm', null, (n) => n.x?.xh[2]],
    ['h₄ measured vs EKF', (n) => n.y[3], 'cm', null, (n) => n.x?.xh[3]],
  ],
  inputs: [
    ['Pump 1 voltage', (n) => n.v[0], 'V'],
    ['Pump 2 voltage', (n) => n.v[1], 'V'],
    ['Valve split γ₁', (n) => n.g[0], ''],
    ['Valve split γ₂', (n) => n.g[1], ''],
  ],
  resid: [0, 1, 2, 3].map((v) => [`Residual tank ${v + 1}`, (e) => e.x?.r[v], 'cm', 'thr']),
};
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
  const th = +$('trendWin').value;
  const o = plant.mode === 'mpc' && plant.mpc?.pred && $('trendKey').value === 'levels';
  const tNow = plant.t;
  const head = Math.max(0, tNow - th);
  const h = o ? tNow + th * 0.25 : tNow;
  const hist = plant.hist.filter((h) => h.t >= head);
  const length = grp.length,
    d = clientHeight / length;
  let v = 8;
  let R = 8;
  grp.forEach(([g2, f, _, w, f2], i) => {
    const D = i * d + 18;
    const N = (i + 1) * d - 8;
    const vals = hist.map(f).filter(Number.isFinite);
    const C = f2 ? hist.map(f2).filter(Number.isFinite) : [];
    const T = o ? plant.mpc.pred.y.filter((v, j) => (j & 1) === i) : [];
    const V = w === 'thr' ? [twin.thr, -twin.thr] : w != null ? hist.map((v) => v.r[w]) : [];
    let lo = Math.min(...vals, ...C, ...V, ...T);
    let hi = Math.max(...vals, ...C, ...V, ...T);
    if (!Number.isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    {
      const E = _ === 'cm' ? 1 : _ === 'V' ? 0.5 : 0.05;
      if (hi - lo < E) {
        const mid = (hi + lo) / 2;
        lo = mid - E / 2;
        hi = mid + E / 2;
      }
    }
    const L = (hi - lo) * 0.12;
    lo -= L;
    hi += L;
    const fn = (E) => v + ((E - head) / Math.max(1, h - head)) * (clientWidth - v - R);
    const fn2 = (v) => N - ((v - lo) / (hi - lo)) * (N - D);
    g.fillStyle = i % 2 ? '#f7f6f3' : '#fff';
    g.fillRect(0, i * d, clientWidth, d);
    g.strokeStyle = '#9b000055';
    g.setLineDash([2, 3]);
    for (const E of marks) {
      if (E.t >= head) {
        g.beginPath();
        g.moveTo(fn(E.t), D - 6);
        g.lineTo(fn(E.t), N);
        g.stroke();
      }
    }
    g.setLineDash([]);
    const fn3 = (E, strokeStyle, lineWidth, ee) => {
      g.strokeStyle = strokeStyle;
      g.lineWidth = lineWidth;
      g.setLineDash(ee || []);
      g.beginPath();
      let se = false;
      for (const te of hist) {
        const W = E(te);
        if (!Number.isFinite(W)) {
          se = false;
          continue;
        }
        if (se) {
          g.lineTo(fn(te.t), fn2(W));
        } else {
          g.moveTo(fn(te.t), fn2(W));
        }
        se = true;
      }
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    };
    if (w === 'thr') {
      g.strokeStyle = '#c5050c88';
      g.setLineDash([5, 4]);
      for (const sp of [twin.thr, -twin.thr]) {
        g.beginPath();
        g.moveTo(v, fn2(sp));
        g.lineTo(clientWidth - R, fn2(sp));
        g.stroke();
      }
      g.setLineDash([]);
    } else {
      if (w != null) fn3((E) => E.r[w], '#282728aa', 1.2, [5, 4]);
    }
    fn3(f, '#c5050c', 1.6);
    if (f2) fn3(f2, '#282728', 1.4, [4, 3]);
    if (o) {
      g.fillStyle = '#c5050c0d';
      g.fillRect(fn(tNow), D - 6, fn(h) - fn(tNow), N - D + 6);
      g.strokeStyle = '#c5050c';
      g.setLineDash([4, 3]);
      g.beginPath();
      T.forEach((v, j) => {
        const x = fn(tNow + (j + 1) * 3);
        const y = fn2(v);
        if (!(x > clientWidth - R))
          if (j) {
            g.lineTo(x, y);
          } else {
            g.moveTo(x, y);
          }
      });
      g.stroke();
      g.setLineDash([]);
    }
    g.font = '600 11px "Red Hat Text",system-ui,sans-serif';
    g.fillStyle = '#282728';
    g.textAlign = 'left';
    g.fillText(g2 + (f2 ? '  (dashed = EKF)' : '') + (o && i === 0 ? '  · shaded = MPC prediction' : ''), v, i * d + 13);
    g.textAlign = 'right';
    g.fillStyle = '#c5050c';
    g.fillText(`${fmt(vals.at(-1), 2)} ${_}`, clientWidth - R, i * d + 13);
    g.fillStyle = '#646569';
    g.font = '500 10px "Red Hat Mono",monospace';
    g.fillText(fmt(hi - L, 2), clientWidth - R, D + 9);
    g.fillText(fmt(lo + L, 2), clientWidth - R, N - 1);
  });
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
  const lin = n.lin;
  const t = fmt;
  const i = n.flows(),
    r = [];
  r.push(
    '<div class="eqnote">Johansson (2000), <i>IEEE Trans. Control Systems Technology</i> 8(3). Units: cm, s, V. Nominal parameters A = (28, 32, 28, 32) cm², a = (0.071, 0.057, 0.071, 0.057) cm², g = 981 cm/s². Integrated with RK4, Δt = 0.25 s.</div>',
  );
  r.push('<h5>1 · Nonlinear mass balances (Bernoulli / Torricelli outflow)</h5>');
  r.push(
    eqBlock(
      'Tank levels',
      '',
      [
        '\\frac{dh_1}{dt} = -\\frac{a_1}{A_1}\\sqrt{2gh_1} + \\frac{a_3}{A_1}\\sqrt{2gh_3} + \\frac{\\gamma_1 k_1}{A_1}v_1,\\qquad \\frac{dh_2}{dt} = -\\frac{a_2}{A_2}\\sqrt{2gh_2} + \\frac{a_4}{A_2}\\sqrt{2gh_4} + \\frac{\\gamma_2 k_2}{A_2}v_2',
        '\\frac{dh_3}{dt} = -\\frac{a_3}{A_3}\\sqrt{2gh_3} + \\frac{(1-\\gamma_2) k_2}{A_3}v_2,\\qquad \\frac{dh_4}{dt} = -\\frac{a_4}{A_4}\\sqrt{2gh_4} + \\frac{(1-\\gamma_1) k_1}{A_4}v_1',
      ],
      [
        `h = (${n.h.map((v) => t(v, 2)).join(',\\;')})\\;\\text{cm},\\quad v = (${t(n.v[0], 2)},\\;${t(n.v[1], 2)})\\;\\text{V},\\quad \\gamma = (${t(n.gam[0], 2)},\\;${t(n.gam[1], 2)})`,
        `q_{out} = (${i.q.map((v) => t(v, 2)).join(',\\;')})\\;\\text{cm}^3/\\text{s}`,
      ],
    ),
  );
  r.push('<h5>2 · Linearisation at the set-point steady state</h5>');
  r.push(
    eqBlock(
      'State space',
      'x = h − h⁰, u = v − v⁰',
      [
        '\\dot x = \\begin{bmatrix}-\\tfrac{1}{T_1}&0&\\tfrac{A_3}{A_1T_3}&0\\\\0&-\\tfrac{1}{T_2}&0&\\tfrac{A_4}{A_2T_4}\\\\0&0&-\\tfrac{1}{T_3}&0\\\\0&0&0&-\\tfrac{1}{T_4}\\end{bmatrix}x + \\begin{bmatrix}\\tfrac{\\gamma_1k_1}{A_1}&0\\\\0&\\tfrac{\\gamma_2k_2}{A_2}\\\\0&\\tfrac{(1-\\gamma_2)k_2}{A_3}\\\\\\tfrac{(1-\\gamma_1)k_1}{A_4}&0\\end{bmatrix}u,\\qquad T_i = \\frac{A_i}{a_i}\\sqrt{\\frac{2h_i^0}{g}}',
      ],
      [`T = (${lin.Tc.map((v) => t(v, 1)).join(',\\;')})\\;\\text{s}`],
    ),
  );
  r.push(
    eqBlock(
      'Transfer matrix',
      '',
      [
        'G(s) = \\begin{bmatrix}\\dfrac{\\gamma_1c_1}{1+sT_1} & \\dfrac{(1-\\gamma_2)c_1}{(1+sT_3)(1+sT_1)}\\\\[2mm] \\dfrac{(1-\\gamma_1)c_2}{(1+sT_4)(1+sT_2)} & \\dfrac{\\gamma_2c_2}{1+sT_2}\\end{bmatrix},\\qquad c_i = \\frac{T_ik_i}{A_i}',
      ],
      [
        `G(0) = \\begin{bmatrix}${t(lin.G0[0][0], 2)} & ${t(lin.G0[0][1], 2)}\\\\ ${t(lin.G0[1][0], 2)} & ${t(lin.G0[1][1], 2)}\\end{bmatrix}\\;\\text{cm/V}`,
      ],
    ),
  );
  r.push(
    eqBlock(
      'Zeros and interaction',
      'the key result of the benchmark',
      [
        '\\det G(s) = 0 \\iff (1+sT_3)(1+sT_4) = \\frac{(1-\\gamma_1)(1-\\gamma_2)}{\\gamma_1\\gamma_2},\\qquad \\lambda_{11} = \\frac{\\gamma_1\\gamma_2}{\\gamma_1+\\gamma_2-1}',
      ],
      [
        `z = ${t(lin.zeros[0], 4)},\\; ${t(lin.zeros[1], 4)}\\;\\text{s}^{-1}\\;(${lin.rhpZero ? '\\text{RHP zero: non-minimum phase}' : '\\text{both LHP: minimum phase}'}),\\quad \\lambda_{11} = ${t(lin.lam, 3)}`,
      ],
      '1 < γ₁+γ₂ ≤ 2: minimum phase; 0 ≤ γ₁+γ₂ < 1: one zero in the right half-plane, which limits the achievable closed-loop bandwidth to roughly ω_B < z/2.',
    ),
  );
  r.push('<h5>3 · Control laws</h5>');
  r.push(
    eqBlock('Decentralized PI with anti-windup', '', [
      'v_j = v_j^{0} + K_c\\left(e_i + \\frac{1}{\\tau_I}\\int e_i\\,dt\\right),\\quad e_i = r_i - y_i,\\quad (i,j) \\in \\{(1,1),(2,2)\\}\\text{ or }\\{(1,2),(2,1)\\}',
    ]),
  );
  r.push(
    eqBlock('Static decoupling', '', [
      'v = v_{ss}(r) + G(0)^{-1}w,\\qquad w_i = K_{c,i}\\left(e_i + \\tfrac{1}{\\tau_{I,i}}\\textstyle\\int e_i\\right)',
    ]),
  );
  r.push(
    eqBlock(
      'Model predictive control',
      'solved every 3 s by accelerated projected gradient (FISTA)',
      [
        '\\min_{U}\\sum_{k=1}^{N}\\lVert \\hat y_k - r\\rVert^2_{Q} + r\\sum_{j}\\lVert u_j - u_{j-1}\\rVert^2 + w_z\\sum_k \\lVert\\max(0,\\hat z_k - z_{max})\\rVert^2\\quad\\text{s.t.}\\quad 0 \\le v \\le 10\\,\\text{V}',
        '\\hat x_{k+1} = A_d\\hat x_k + B_du_k,\\quad \\hat y = C\\hat x + \\hat d,\\quad \\hat d_{k+1} = \\hat d_k\\;\\;(\\text{offset-free; Kalman filter on }[x;d])',
      ],
      n.mode === 'mpc' && n.mpc
        ? [
            `v^{*} = (${t(n.vcmd[0], 2)},\\;${t(n.vcmd[1], 2)})\\;\\text{V},\\quad \\hat d = (${t(n.mpc.x[4], 3)},\\;${t(n.mpc.x[5], 3)})\\;\\text{cm}`,
          ]
        : null,
    ),
  );
  r.push('<h5>4 · Digital-twin layer</h5>');
  r.push(
    eqBlock(
      'Extended Kalman filter',
      'all four levels from h₁, h₂ only',
      [
        '\\hat x^- = \\hat x + \\int f(\\hat x, v)\\,dt,\\quad P^- = FPF^\\top + Q,\\quad K = P^-C^\\top(CP^-C^\\top + R)^{-1},\\quad \\hat x = \\hat x^- + K(y - C\\hat x^-)',
      ],
      [`\\hat h = (${twin.xh.map((v) => t(v, 2)).join(',\\;')})\\;\\text{cm vs measured }(${n.y.map((v) => t(v, 2)).join(',\\;')})`],
    ),
  );
  r.push(
    eqBlock(
      'Parallel-model residuals',
      'for fault detection',
      [
        'r_i = y_i - h_i^{\\text{model}},\\qquad \\dot h^{\\text{model}} = f_{\\text{nominal}}(h^{\\text{model}}, v),\\qquad \\text{alarm if } |\\bar r_i| > r_{th}',
      ],
      [`\\bar r = (${twin.rf.map((v) => t(v, 2)).join(',\\;')})\\;\\text{cm}`],
    ),
  );
  $('eqBody').innerHTML = r.join('');
}

const labs = initLabs({
  plant,
  twin,
  markEvent,
  refresh: () => refreshAll(),
  renderCtl,
  syncFaults,
  labTab: (t) => document.querySelector(`.labtabs button[data-tab="${t}"]`).click(),
});
function toggleLab(force) {
  const p = $('labPanel');
  p.hidden = force === void 0 ? !p.hidden : !force;
  if (!p.hidden) labs.draw(document.querySelector('.labtabs button.on').dataset.tab);
}

$('btnLab').addEventListener('click', () => toggleLab());
$('labClose').addEventListener('click', () => toggleLab(false));
function refreshAll() {
  $('simTime').textContent = fmtTime(plant.t);
  renderAlarms();
  syncOperate();
  renderInspector();
  drawTrend();
  renderEvents();
  if (plant.mode === 'pi')
    for (let i = 0; i < 2; i++) {
      const e = $('iae' + i);
      if (e) {
        const hist = plant.hist.filter((v) => v.t > plant.t - 300);
        let i2 = 0;
        for (let j = 1; j < hist.length; j++) i2 += Math.abs(hist[j].y[i] - hist[j].r[i]) * (hist[j].t - hist[j - 1].t);
        e.textContent = fmt(i2, 1);
      }
    }
  if (!$('labPanel').hidden) labs.tick(document.querySelector('.labtabs button.on').dataset.tab);
  if (!$('eqPanel').hidden && performance.now() - (ui.eqT || 0) > 1000) {
    ui.eqT = performance.now();
    renderEq();
  }
}

let last = performance.now();
let slow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (ui.run) plant.advance(dt * ui.speed);
  rig3d.update(plant, ui.run ? dt : 0, now / 1000, ui.opts);
  const vec = new THREE.Vector3();
  for (const t of rig3d.tags) {
    t.o.getWorldPosition(vec);
    const show2 = t.pri || vec.distanceTo(camera.position) < 12;
    if (t.o.visible !== show2) t.o.visible = show2;
    if (!show2) continue;
    const a = t.fn(plant);
    t.v.textContent = fmt(a, Math.abs(a) >= 100 ? 1 : 2);
    const o = t.el.querySelector('.t').textContent.startsWith('LT') && a > 19.3;
    t.el.classList.toggle('alarm', o);
  }
  if (ui.fly) {
    ui.fly.t = Math.min(1, ui.fly.t + dt / 1.1);
    const e = ui.fly.t < 0.5 ? 2 * ui.fly.t ** 2 : 1 - (-2 * ui.fly.t + 2) ** 2 / 2;
    camera.position.lerpVectors(ui.fly.p0, ui.fly.p1, e);
    controls.target.lerpVectors(ui.fly.t0, ui.fly.t1, e);
    if (ui.fly.t >= 1) ui.fly = null;
  }
  controls.autoRotate = ui.spin;
  controls.autoRotateSpeed = 0.5;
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
        .multiplyScalar(0.55)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin((now / 1000) * 0.35) * 0.5);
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

plant.log('Rig at the P− (minimum-phase) operating point · decentralized PI in AUTO', 'ok');
refreshAll();
requestAnimationFrame(frame);

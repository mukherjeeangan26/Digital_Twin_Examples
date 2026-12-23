// pH neutralization digital twin · labs.js
// The five labs: identification, control comparison, titration and design, monitoring, hybrid modelling.
import { PAR, NOMINAL, steadyFor, WaFrom, slopeAt, steadyAt, FAULTS, rk4, pHfrom } from './model.js';
import { ekfInit } from './estimator.js';
import { Neutralizer } from './plant.js';
import { Twin, RESIDUALS } from './twin.js';
import { drawChart } from './chart.js';
import { fitFOPDT, fopdtCurve, pcaTrain, pcaScore, MLP } from './labtools.js';

const byId = (id) => document.getElementById(id);
const fx = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
const COLORS = ['#c5050c', '#282728', '#e08a1e', '#5f8fae', '#8e9297', '#9b0000'];
const withArea = (A, e) => {
  if (!A) return e();
  const A2 = PAR.A;
  PAR.A = A;
  try {
    return e();
  } finally {
    PAR.A = A2;
  }
};
async function runAsync(n, e, t = 120, i, r) {
  const r2 = Math.ceil(e / t - 1e-9);
  for (let j = 0; j < r2; j++) {
    withArea(r, () => n.advance(Math.min(t, e - j * t)));
    if (i) i(j + 1, r2);
    await yieldNow();
  }
}

function lcg(n) {
  let e = n >>> 0 || 1;
  return () => {
    e = (e * 1664525 + 1013904223) >>> 0;
    return e / 4294967296;
  };
}

function normalFrom(n) {
  return () => {
    let u = 0;
    for (; !u;) u = n();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * n());
  };
}

function plantAt(pH, h = NOMINAL.h, t = {}) {
  const t2 = new Neutralizer();
  if (t.q2 != null) t2.feed.q2 = t.q2;
  const r = withArea(t.A, () => steadyFor(pH, h, t2.exNom()));
  t2.x = [r.h, r.Wa, r.Wb, 0];
  t2.u = [r.q3, r.v];
  t2.man = t2.u.slice();
  t2.pump = r.q3;
  t2.vAct = r.v;
  t2.sp = { pH, h };
  t2.pHq = t2.pHq.map(() => r.pH);
  t2.pHe = r.pH;
  t2.pHnow = r.pH;
  t2.ekf = ekfInit(t2.x);
  t2.meas = t2.measure(true);
  t2.relin();
  t2.events = [];
  t2.hist = [];
  t2.record(true);
  return t2;
}

// SIMC PI settings from a FOPDT model
const simc = (K, tau, th, ratio) => {
  const tc = ratio * Math.max(th, 0.1 * tau);
  return { kc: tau / (Math.abs(K) * (tc + th)), ti: Math.min(tau, 4 * (tc + th)) };
};

// builds the Labs workspace; every experiment runs on clones of the live plant and only the Apply buttons change it
export function initLabs(n) {
  const { plant, twin, markEvent, renderCtl, syncFaults } = n;
  const res = { idPts: [] };
  const prog = (id, txt) => {
    const I = byId(id);
    if (I) I.textContent = txt;
  };
  byId('labBody').innerHTML = `
  <div class="tabpage" data-group="lab" data-page="ident"><div class="labgrid"><div class="lctl">
    <p class="hint">Open-loop step in base flow on a copy of the plant, a first-order-plus-dead-time fit and SIMC PI settings. Repeat at several operating pHs: each identified gain is added to the gain map, which traces the titration slope.</p>
    <label>Operating point<select id="idOp"><option value="live">Live plant state</option><option value="5">pH 5.0</option><option value="6">pH 6.0</option><option value="7" selected>pH 7.0</option><option value="8">pH 8.0</option><option value="9">pH 9.0</option></select></label>
    <label>Output<select id="idOut"><option value="pH">Measured pH</option><option value="Wa">Strong-acid equivalent W_a from pH (invariant)</option></select></label>
    <label>Step in q<sub>3</sub> <output id="o_idDu">0.30</output> mL/s<input type="range" id="idDu" min="-2" max="2" step="0.05" value="0.3"></label>
    <label>Record for <output id="o_idH">8</output> min<input type="range" id="idH" min="3" max="20" step="1" value="8"></label>
    <button class="primary wide" id="idRun">Run step test</button><div class="prog" id="idProg"></div>
    <button class="wide" id="idClr">Clear gain map</button>
    <label>Closed-loop speed τ<sub>c</sub>/θ <output id="o_idTc">1.5</output><input type="range" id="idTc" min="0.5" max="5" step="0.1" value="1.5"></label>
    <button class="wide" id="idApply" disabled>Apply SIMC tuning to the live loop</button>
  </div><div class="lfig"><canvas id="idPlot" class="fig2"></canvas><canvas id="idGain" class="fig2" style="height:230px;margin-top:6px"></canvas><div id="idRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="ctl" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">The same scenario under each strategy, each on its own copy of the plant at pH 7 and 14 cm.</p>
    <label>Scenario<select id="ccSc">
      <option value="p9">Set-point pH 7 → 8.5 (into the steep region)</option>
      <option value="p5">Set-point pH 7 → 6.3 (into the buffer zone)</option>
      <option value="F7">Acid flow +25 % (measured)</option>
      <option value="F2">Acid strength +25 % (hidden)</option>
      <option value="F1">Buffer surge (hidden)</option>
      <option value="F3">Base titrant weakened −20 %</option>
      <option value="F10">Random acid strength (30 min)</option>
      <option value="F12">Probe dead time +20 s</option>
    </select></label>
    <label>Duration <output id="o_ccH">20</output> min (event at 1 min)<input type="range" id="ccH" min="5" max="60" step="5" value="20"></label>
    <h4>Strategies</h4>
    <label class="row"><input type="checkbox" data-cc="pi" checked> <span>PI on pH (live tuning)</span></label>
    <label class="row"><input type="checkbox" data-cc="gs" checked> <span>Gain-scheduled PI</span></label>
    <label class="row"><input type="checkbox" data-cc="inv" checked> <span>Reaction-invariant PI</span></label>
    <label class="row"><input type="checkbox" data-cc="nmpc" checked> <span>Nonlinear MPC</span></label>
    <label class="row"><input type="checkbox" data-cc="manual"> <span>Open loop (inputs held)</span></label>
    <button class="primary wide" id="ccRun">Run comparison</button><div class="prog" id="ccProg"></div>
  </div><div class="lfig"><canvas id="ccP1" class="fig2"></canvas><canvas id="ccP2" class="fig3"></canvas><canvas id="ccP3" class="fig3"></canvas><div id="ccRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="design" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">The titration curve is the process. Buffer flattens it, which makes pH easier to control but costs reagent; a bigger tank averages out disturbances but costs volume. The sweep runs a 30-min random-load test at each design point.</p>
    <h4>Titration curves</h4>
    <label>Acid flow q<sub>1</sub> for the curves <output id="o_tcQ1">16.6</output> mL/s<input type="range" id="tcQ1" min="8" max="25" step="0.1" value="16.6"></label>
    <h4>Design sweep</h4>
    <label>Design variable<select id="dsVar"><option value="q2">Buffer flow q₂ (mL/s)</option><option value="A">Tank cross-section A (cm\xB2)</option></select></label>
    <div class="rgarow"><label>from<input type="number" id="dsLo" step="any" value="0"></label><label>to<input type="number" id="dsHi" step="any" value="2.5"></label><label>points<input type="number" id="dsN" value="6" min="3" max="10"></label></div>
    <label>Controller<select id="dsCtl"><option value="pi">PI on pH (live tuning)</option><option value="inv">Reaction-invariant PI</option></select></label>
    <label>Acid-strength fluctuation \xB1<output id="o_dsAmp">15</output> %<input type="range" id="dsAmp" min="5" max="40" step="5" value="15"></label>
    <button class="primary wide" id="dsRun">Run design sweep</button><div class="prog" id="dsProg"></div>
    <button class="wide" id="dsApply" disabled>Apply best buffer flow to the live plant</button>
  </div><div class="lfig"><canvas id="tcP1" class="fig2"></canvas><canvas id="tcP2" class="fig3"></canvas><canvas id="dsP" class="fig3"></canvas><div id="dsRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="monitor" hidden><div class="labgrid"><div class="lctl">
    <h4>Data-driven monitoring (PCA)</h4>
    <p class="hint">Variables: pH, level, q<sub>1</sub>, q<sub>3</sub>, valve, q<sub>4</sub>, EKF Ŵ<sub>a</sub>, Ŵ<sub>b</sub> and the acid-load estimate. Train on fault-free history, then watch T\xB2 and Q.</p>
    <label>Train on the last <output id="o_pcN">10</output> min<input type="range" id="pcN" min="5" max="60" step="5" value="10"></label>
    <button class="primary wide" id="pcTrain">Train PCA on live history</button><div class="prog" id="pcProg"></div>
    <h4>Model-based diagnosis</h4>
    <p class="hint">Simulates each fault for 15 min on copies of the plant, each with its own twin, records the residual signature, then ranks the live residuals by cosine similarity.</p>
    <button class="wide" id="sigBuild">Build fault-signature library</button><div class="prog" id="sigProg"></div>
    <h4>Inject</h4>
    <div class="presets"><button data-mf="1">F1 buffer surge</button><button data-mf="2">F2 acid strength</button><button data-mf="4">F4 electrode drift</button><button data-mf="8">F8 valve stiction</button><button data-mf="9">F9 level bias</button><button data-mf="11">F11 CO₂ in base</button><button data-mf="0">Clear faults</button></div>
  </div><div class="lfig"><canvas id="pcPlot" class="fig2"></canvas><canvas id="pcCont" class="fig3"></canvas><canvas id="ekPlot" class="fig3"></canvas><canvas id="rsPlot" class="fig3"></canvas><div id="mnRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="hybrid" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">The "real" wastewater has chemistry the textbook model lacks. Run a campaign of random base-flow steps (pH logged every 5 s), then compare four models of pH, each simulated from the inputs alone on unseen data: textbook invariants + charge balance, gray-box (pK₁ and pK₂ fitted by Gauss–Newton), a neural network alone (NARX), and gray-box plus a neural-network correction of the charge balance (hybrid).</p>
    <label>Hidden plant chemistry<select id="hyKin"><option value="pk">Shifted equilibria: pK₁ 6.35 → 6.6, pK₂ 10.33 → 10.0</option><option value="weak" selected>Above, plus 0.4 mM acetic acid in the wastewater</option><option value="strong">Strong: 1.2 mM acetic acid, pK₁ 6.8</option></select></label>
    <label>Campaign length <output id="o_hyD">40</output> min<input type="range" id="hyD" min="20" max="90" step="10" value="40"></label>
    <label>Test conditions<select id="hyTest"><option value="same">Same range of base flows, new sequence</option><option value="wide">Wider range (extrapolation)</option></select></label>
    <label>Neural net hidden units <output id="o_hyNh">10</output><input type="range" id="hyNh" min="4" max="24" step="2" value="10"></label>
    <button class="primary wide" id="hyRun">Collect data, fit and validate</button><div class="prog" id="hyProg"></div>
  </div><div class="lfig"><canvas id="hyP1" class="fig2"></canvas><canvas id="hyP2" class="fig3"></canvas><div id="hyRes"></div></div></div></div>`;
  document.querySelectorAll('#labBody input[type=range]').forEach((r) => {
    const s = byId('o_' + r.id);
    if (s) {
      const f = () => {
        const d = (r.step.split('.')[1] || '').length;
        s.textContent = (+r.value).toFixed(d);
      };
      r.addEventListener('input', f);
      f();
    }
  });
  byId('idRun').addEventListener('click', async () => {
    const w = +byId('idDu').value;
    const N = +byId('idH').value * 60;
    const value = byId('idOp').value;
    const value2 = byId('idOut').value;
    if (!w) return;
    byId('idRun').disabled = true;
    let t;
    if (value === 'live') {
      t = plant.clone();
      t.hooks = [];
      t.tripped = false;
    } else {
      t = plantAt(+value);
    }
    t.mode = 'manual';
    t.man = t.u.slice();
    t.bumpless();
    const F = t.ekf.x[2],
      fn = () => (value2 === 'pH' ? t.meas.pH : WaFrom(t.meas.pH, F));
    const V = [];
    const ne = [];
    let ie = 60;
    const pH = t.meas.pH;
    for (let i = 0; i < 30; i++) {
      t.advance(2);
      V.push(t.t);
      ne.push(fn());
    }
    t.man[0] += w;
    const tStep = V[0];
    for (let i = 0; i < N / 2; i++) {
      t.advance(2);
      V.push(t.t);
      ne.push(fn());
      if (i % 60 === 59) {
        prog('idProg', `Simulating… ${Math.round((i / (N / 2)) * 100)} %`);
        await yieldNow();
      }
    }
    const T = V.map((t) => t - tStep);
    const j = fitFOPDT(T, ne, ie, w);
    if (value2 === 'pH') res.idPts.push([pH, Math.abs(j.K)]);
    res.id = { tt: T, ys: ne, f: j, du: w, pre: ie, out: value2, pH0: pH, slope: slopeAt(Math.min(12, Math.max(2, pH))) };
    prog('idProg', `Done: K = ${fx(j.K, 4)}, τ = ${fx(j.tau, 0)} s, θ = ${fx(j.th, 0)} s, R\xB2 = ${fx(j.r2, 3)}`);
    byId('idRun').disabled = false;
    byId('idApply').disabled = j.r2 < 0.6;
    drawIdent();
  });
  byId('idClr').addEventListener('click', () => {
    res.idPts = [];
    drawIdent();
  });
  byId('idTc').addEventListener('input', drawIdent);
  byId('idApply').addEventListener('click', () => {
    const id = res.id;
    if (!id) return;
    const N = simc(id.f.K, id.f.tau, id.f.th, +byId('idTc').value);
    const I = id.out === 'pH' ? 'pH' : 'inv';
    plant.pi[I].kc = +N.kc.toPrecision(3);
    plant.pi[I].ti = Math.round(N.ti);
    plant.log(`SIMC tuning applied to the ${I === 'pH' ? 'pH' : 'invariant'} loop: Kc = ${plant.pi[I].kc}, τI = ${plant.pi[I].ti} s`, 'sp');
    const q = I === 'pH' ? (plant.mode === 'gs' ? 'gs' : 'pi') : 'inv';
    if (plant.mode !== q) {
      plant.setMode(q);
    } else {
      plant.bumpless();
    }
    renderCtl();
    markEvent();
  });
  function drawIdent() {
    const id = res.id;
    const N = [];
    for (let i = 3; i <= 11.001; i += 0.05) N.push([i, Math.log10(slopeAt(i))]);
    drawChart(byId('idGain'), {
      title: 'Gain map: log₁₀ |dpH/dq₃| (pH per mL/s) — curve: nominal titration slope; dots: your step tests',
      xlab: 'operating pH',
      series: [
        { pts: N, color: '#c5050c', label: 'titration slope' },
        { pts: res.idPts.map(([X, V]) => [X, Math.log10(V)]), color: '#282728', dots: true, r: 5, label: 'identified' },
      ],
    });
    if (!id) {
      drawChart(byId('idPlot'), { series: [], empty: 'Run a step test to see the response and the FOPDT fit.' });
      byId('idRes').innerHTML = '';
      return;
    }
    const fn = (X) => X / 60;
    const q = id.out === 'pH' ? 'pH' : 'W_a (mM)';
    drawChart(byId('idPlot'), {
      title: `${q} after a step of ${id.du} mL/s in base flow (from pH ${fx(id.pH0, 2)})`,
      xlab: 'min',
      vlines: [{ x: fn(id.pre), label: 'step' }],
      series: [
        { pts: id.tt.map((v, i) => [fn(v), id.ys[i]]), color: '#28272899', dots: true, r: 1.4, label: 'measured' },
        { pts: fopdtCurve(id.f, id.tt, id.pre, id.du).map(([X, V]) => [fn(X), V]), color: '#c5050c', width: 2.2, label: 'FOPDT fit' },
      ],
    });
    const z = simc(id.f.K, id.f.tau, id.f.th, +byId('idTc').value);
    const F = plant.pi[id.out === 'pH' ? 'pH' : 'inv'];
    byId('idRes').innerHTML =
      `<div class="kv"><div class="k">Identified gain K</div><div class="v">${fx(id.f.K, 4)} ${id.out === 'pH' ? 'pH' : 'mM'} per mL/s</div>${id.out === 'pH' ? `<div class="k">Nominal titration slope at pH ${fx(id.pH0, 2)}</div><div class="v">${fx(id.slope, 4)}</div>` : ''}<div class="k">Time constant τ \xB7 dead time θ</div><div class="v">${fx(id.f.tau, 0)} \xB7 ${fx(id.f.th, 1)} s</div><div class="k">Fit R\xB2</div><div class="v">${fx(id.f.r2, 3)}</div></div>
      <table class="eqtable"><tr><th>Tuning</th><th>K<sub>c</sub></th><th>τ<sub>I</sub> (s)</th></tr><tr><td>Current live ${id.out === 'pH' ? 'pH' : 'invariant'} loop</td><td>${F.kc}</td><td>${F.ti}</td></tr><tr><td>SIMC, τ<sub>c</sub> = ${fx(+byId('idTc').value, 1)}\xB7max(θ, 0.1τ)</td><td>${fx(z.kc, 3)}</td><td>${fx(z.ti, 0)}</td></tr></table>
      ${id.f.r2 < 0.6 ? '<div class="note" style="border-color:var(--red)"><b>Poor FOPDT fit</b> (R² < 0.6): the step crossed a region where the gain changes sharply, so the response is not first-order. Use a smaller step.</div>' : ''}
      <div class="note">${id.out === 'pH' ? 'The pH gain is the local titration slope. Repeat the test at pH 5, 6, 8 and 9: the dots follow the curve over more than an order of magnitude, so any one SIMC tuning is right at one pH only.' : 'Expressed as the strong-acid equivalent W<sub>a</sub>, the gain is (W<sub>a3</sub> − W<sub>a</sub>)/q<sub>total</sub>, nearly the same at every pH. That is why control in invariant coordinates works with one tuning.'}</div>`;
  }
  const CC_MODES = {
    pi: ['PI on pH', COLORS[0], null],
    gs: ['Gain-scheduled PI', COLORS[2], [6, 3]],
    inv: ['Reaction-invariant PI', COLORS[1], null],
    nmpc: ['Nonlinear MPC', COLORS[3], [2, 2]],
    manual: ['Open loop', COLORS[4], [2, 3]],
  };
  function applyScenario(D, N) {
    if (N === 'p9') D.setSP('pH', 8.5);
    if (N === 'p5') D.setSP('pH', 6.3);
    if (/^F\d+/.test(N)) D.faults[+N.slice(1)] = true;
  }
  byId('ccRun').addEventListener('click', async () => {
    const D = [...document.querySelectorAll('[data-cc]:checked')].map((v) => v.dataset.cc);
    if (!D.length) return;
    const value = byId('ccSc').value;
    const I = +byId('ccH').value * 60;
    const q = [];
    byId('ccRun').disabled = true;
    for (const [j, F] of D.entries()) {
      const X = new Neutralizer();
      X.pi = structuredClone(plant.pi);
      X.mpcOpt = structuredClone(plant.mpcOpt);
      X.setMode(F);
      X.rng = lcg(42);
      await runAsync(X, 60);
      applyScenario(X, value);
      const now = performance.now();
      await runAsync(X, I - 60, 120, (Q, Te) => prog('ccProg', `${CC_MODES[F][0]} (${j + 1}/${D.length}): ${Math.round((Q / Te) * 100)} %`));
      const hist = X.hist.filter((v) => v.t > 60);
      let ie = 0;
      let se = 0;
      let ge = 0;
      let _e = 0;
      let j2 = 0;
      for (let i = 1; i < hist.length; i++) {
        const r = hist[i].t - hist[i - 1].t;
        ie += r * Math.abs(hist[i].pH - hist[i].sp.pH);
        se = Math.max(se, Math.abs(hist[i].pH - hist[i].sp.pH));
        ge += hist[i].pH < 6 || hist[i].pH > 9 ? r : 0;
        _e += Math.abs(hist[i].u[0] - hist[i - 1].u[0]);
        j2 += (r * hist[i].cost) / 3600;
      }
      q.push({
        k: F,
        hs: X.hist.map((v) => ({ t: v.t, pH: v.pH, h: v.x[0], q3: v.u[0], sp: v.sp.pH })),
        iae: ie,
        dmax: se,
        off: (100 * ge) / Math.max(1, I - 60),
        mv: _e,
        cost: j2,
        ms: (performance.now() - now) / (I - 60),
      });
    }
    res.cc = { res: q, sc: value };
    prog('ccProg', 'Done.');
    byId('ccRun').disabled = false;
    drawCompare();
  });
  function drawCompare() {
    const cc = res.cc;
    if (!cc) {
      drawChart(byId('ccP1'), { series: [], empty: 'Choose a scenario and strategies, then run.' });
      drawChart(byId('ccP2'), { series: [] });
      drawChart(byId('ccP3'), { series: [] });
      byId('ccRes').innerHTML = '';
      return;
    }
    const fn = (z) => z / 60;
    const fn2 = (z) =>
      cc.res.map((run) => ({
        pts: run.hs.map((v) => [fn(v.t), z(v)]),
        color: CC_MODES[run.k][1],
        dash: CC_MODES[run.k][2],
        label: CC_MODES[run.k][0],
      }));
    drawChart(byId('ccP1'), {
      title: 'Tank pH — dotted: set-point; dashed red: discharge spec',
      xlab: 'min',
      series: [{ pts: cc.res[0].hs.map((v) => [fn(v.t), v.sp]), color: '#28272877', dash: [2, 3], width: 1.2 }, ...fn2((z) => z.pH)],
      hlines: [
        { y: 6, color: '#c5050c', label: 'pH 6' },
        { y: 9, color: '#c5050c', label: 'pH 9' },
      ],
    });
    drawChart(byId('ccP2'), { title: 'Base flow q₃ (mL/s)', xlab: 'min', series: fn2((z) => z.q3) });
    drawChart(byId('ccP3'), { title: 'Tank level (cm)', xlab: 'min', series: fn2((z) => z.h) });
    const q = cc.res.reduce((acc, v) => (v.iae < acc.iae ? v : acc));
    byId('ccRes').innerHTML =
      `<table class="eqtable"><tr><th>Strategy</th><th>IAE (pH\xB7s)</th><th>max |error|</th><th>time off spec</th><th>base travel (mL/s)</th><th>cost (€)</th><th>CPU ms per s</th></tr>${cc.res.map((re) => `<tr${re === q ? ' class="best"' : ''}><td>${CC_MODES[re.k][0]}</td><td>${fx(re.iae, 0)}</td><td>${fx(re.dmax, 2)}</td><td>${fx(re.off, 1)} %</td><td>${fx(re.mv, 1)}</td><td>${fx(re.cost, 3)}</td><td>${fx(re.ms, 2)}</td></tr>`).join('')}</table>
      <div class="note">${{ p9: 'Moving into the steep part of the titration curve: the fixed-gain PI, tuned at pH 7, becomes much more aggressive there. The invariant controller sees an almost linear process and settles fastest.', p5: 'Moving down into the bicarbonate buffer zone (pK₁ = 6.35), where the curve is flat and the process gain small: the fixed PI is sluggish; gain scheduling speeds it up.', F7: 'A measured load change. Every strategy sees it only through pH, except NMPC, which uses the metered acid flow in its model and reacts at once (feedforward).', F2: 'An unmeasured change in acid strength. The EKF attributes it to an acid-load offset; feedback strategies all recover, at different speeds.', F1: 'More buffer flattens the titration curve and shifts the base demand. The gain schedule (built for nominal buffer) is now wrong. With a single pH probe the EKF cannot tell extra buffer from less acid, so it reports an acid-load offset and keeps W<sub>b</sub> near nominal; integral action in every strategy removes the offset.', F3: 'Weaker titrant: more base is needed for the same pH, an unmeasured gain change.', F10: 'Continuous random acid-strength fluctuations: a regulatory test. Compare time off spec and reagent use.', F12: 'More dead time at the probe. Controllers tuned for 16 s of delay become oscillatory; detune or rely on the model.' }[cc.sc]}</div>`;
  }
  const BUFFER_FLOWS = [0, 0.55, 1.5, 3];
  function drawTitration() {
    const w = +byId('tcQ1').value;
    const N = [];
    const I = [];
    BUFFER_FLOWS.forEach((q2, i) => {
      const F = [];
      const X = [];
      for (let i = 0; i <= 40; i += 0.1) {
        const ne = steadyAt(i, 0.5, { q1: w, q2 });
        F.push([i, ne.pH]);
      }
      for (let i = 1; i < F.length; i++) X.push([(F[i][1] + F[i - 1][1]) / 2, Math.log10(Math.max(0.0001, (F[i][1] - F[i - 1][1]) / 0.1))]);
      N.push({ pts: F, color: COLORS[i], width: q2 === 0.55 ? 2.4 : 1.6, label: `q₂ = ${q2} mL/s` });
      I.push({ pts: X.filter((v) => v[0] > 3 && v[0] < 11.5), color: COLORS[i], label: `q₂ = ${q2}` });
    });
    drawChart(byId('tcP1'), {
      title: `Steady-state titration curves: pH vs base flow (acid flow ${fx(w, 1)} mL/s); live plant shown as a dot`,
      xlab: 'q₃ (mL/s)',
      yr: [2, 12],
      series: [...N, { pts: [[plant.actual()[0], plant.pHnow]], color: '#282728', dots: true, r: 5, label: 'live' }],
      hlines: [
        { y: 6, color: '#c5050c', label: 'spec' },
        { y: 9, color: '#c5050c' },
      ],
    });
    drawChart(byId('tcP2'), { title: 'Process gain log₁₀ dpH/dq₃ against pH', xlab: 'pH', series: I });
  }
  byId('tcQ1').addEventListener('input', drawTitration);
  const DESIGN_VARS = { q2: { lo: 0, hi: 2.5, lab: 'q₂ (mL/s)' }, A: { lo: 120, hi: 600, lab: 'A (cm²)' } };
  byId('dsVar').addEventListener('change', () => {
    const w = DESIGN_VARS[byId('dsVar').value];
    byId('dsLo').value = w.lo;
    byId('dsHi').value = w.hi;
  });
  byId('dsRun').addEventListener('click', async () => {
    const value = byId('dsVar').value;
    const lo = +byId('dsLo').value;
    const hi = +byId('dsHi').value,
      n = Math.max(3, Math.min(10, +byId('dsN').value));
    const z = +byId('dsAmp').value / 100,
      value2 = byId('dsCtl').value,
      X = [];
    byId('dsRun').disabled = true;
    for (let i = 0; i < n; i++) {
      const se = lo + ((hi - lo) * i) / (n - 1);
      const ge = value === 'A' ? se : null;
      const _e = plantAt(7, NOMINAL.h, value === 'q2' ? { q2: se, A: ge } : { A: ge });
      _e.pi = structuredClone(plant.pi);
      _e.setMode(value2);
      _e.rng = lcg(99);
      _e.faults[10] = true;
      _e.fs.amp = z;
      let n2 = 30;
      for (let i2 = 0; i2 < n2; i2++) {
        withArea(ge, () => _e.advance(60));
        if (i2 % 5 === 4) {
          prog('dsProg', `Design point ${i + 1}/${n}: ${Math.round(((i2 + 1) / n2) * 100)} %`);
          await yieldNow();
        }
      }
      const hist = _e.hist.filter((v) => v.t > 60);
      let Te = 0;
      let ve = 0;
      let Y = 0;
      for (let i = 1; i < hist.length; i++) {
        const r = hist[i].t - hist[i - 1].t;
        Te += r * (hist[i].pH - 7) ** 2;
        ve += hist[i].pH < 6 || hist[i].pH > 9 ? r : 0;
        Y += (r * hist[i].cost) / 3600;
      }
      const ae = hist.at(-1).t - hist[0].t;
      X.push({ x: se, sd: Math.sqrt(Te / ae), off: (100 * ve) / ae, cost: (Y * 3600) / ae, hs: hist.map((v) => [v.t / 60, v.pH]) });
    }
    const V = X.filter((v) => v.off < 0.5);
    const ne = (V.length ? V : X).reduce((acc, v) => (v.cost < acc.cost ? v : acc));
    res.ds = { v: value, pts: X, best: ne };
    prog('dsProg', 'Done.');
    byId('dsRun').disabled = false;
    byId('dsApply').disabled = value !== 'q2';
    drawDesign();
  });
  byId('dsApply').addEventListener('click', () => {
    const best = res.ds?.best;
    if (best) {
      plant.feed.q2 = +best.x.toFixed(2);
      plant.relin();
      plant.log(`Design applied: buffer flow → ${plant.feed.q2} mL/s`, 'sp');
      n.syncOperate();
      markEvent();
    }
  });
  function drawDesign() {
    drawTitration();
    const ds = res.ds;
    if (!ds) {
      drawChart(byId('dsP'), { series: [], empty: 'Run the design sweep to see variability and cost against the design variable.' });
      byId('dsRes').innerHTML = '';
      return;
    }
    drawChart(byId('dsP'), {
      title: `pH standard deviation (red) and cost \xF7 10 (grey, €/h) against ${DESIGN_VARS[ds.v].lab}`,
      xlab: DESIGN_VARS[ds.v].lab,
      series: [
        { pts: ds.pts.map((pt) => [pt.x, pt.sd]), color: '#c5050c', label: 'pH std', marks: [[ds.best.x, ds.best.sd]] },
        { pts: ds.pts.map((pt) => [pt.x, pt.cost / 10]), color: '#8e9297', label: 'cost ÷ 10' },
      ],
    });
    byId('dsRes').innerHTML =
      `<table class="eqtable"><tr><th>${DESIGN_VARS[ds.v].lab}</th><th>pH std</th><th>time off spec</th><th>cost (€/h)</th></tr>${ds.pts.map((pt) => `<tr${pt === ds.best ? ' class="best"' : ''}><td>${fx(pt.x, ds.v === 'A' ? 0 : 2)}</td><td>${fx(pt.sd, 3)}</td><td>${fx(pt.off, 1)} %</td><td>${fx(pt.cost, 2)}</td></tr>`).join('')}</table>
      <div class="note">Highlighted: the cheapest design that stays in spec (pH 6–9) more than 99.5 % of the time. ${ds.v === 'q2' ? 'Buffer is dosed continuously, so it costs money every hour; it pays only if it removes off-spec penalties or lets a simpler controller cope.' : 'A larger tank filters fast acid-strength fluctuations (longer residence time) at the same reagent cost; the price is capital, not shown here.'}</div>`;
  }
  const PCA_VARS = ['pH', 'level', 'q₁', 'q₃', 'valve', 'q₄', 'Ŵ_a', 'Ŵ_b', 'd̂_L'];
  const featOf = (w) => [w.m.pH, w.m.h, w.m.q1, w.m.q3, w.uc[1], w.m.q4, w.ekf[1], w.ekf[2], w.ekf[3]];
  byId('pcTrain').addEventListener('click', () => {
    const D = +byId('pcN').value * 60,
      hist = plant.hist.filter((v) => v.t > plant.t - D),
      I = hist.map(featOf);
    if (I.length < 30) {
      prog('pcProg', 'Not enough history yet: let the plant run a little longer.');
      return;
    }
    if (plant.faults.some(Boolean)) prog('pcProg', 'Warning: faults are active; the model will learn them as normal.');
    res.pca = pcaTrain(I);
    res.pcaT = plant.t;
    prog('pcProg', `Trained on ${I.length} samples \xB7 ${res.pca.k} components (${fx(res.pca.expl * 100, 0)} % variance)`);
    drawMonitor();
  });
  byId('sigBuild').addEventListener('click', async () => {
    const R = [];
    byId('sigBuild').disabled = true;
    for (const N of FAULTS) {
      if (N.id === 10) continue;
      const I = plant.clone();
      I.faults = I.faults.map(() => false);
      I.tripped = false;
      I.fs = { drift: 0, ou: 0, stuck: null };
      const twin = new Twin(I);
      twin.thr = 1000000000;
      I.twin = twin;
      I.hooks = [(p, dt) => twin.step(p, dt)];
      await runAsync(I, 60);
      twin.resync(I);
      I.faults[N.id] = true;
      if (N.id === 6) {
        const pH = I.sp.pH;
        await runAsync(I, 120);
        I.setSP('pH', pH + 0.5);
      }
      await runAsync(I, 900, 150, (j, F) => prog('sigProg', `F${N.id}: ${Math.round((j / F) * 100)} %`));
      R.push({ id: N.id, name: N.name, r: twin.rf.slice() });
    }
    res.sig = R;
    byId('sigBuild').disabled = false;
    prog('sigProg', `${R.length} signatures recorded at the current operating point.`);
    drawMonitor();
  });
  document.querySelectorAll('[data-mf]').forEach((el) =>
    el.addEventListener('click', () => {
      const N = +el.dataset.mf;
      if (N) {
        plant.setFault(N, true);
      } else {
        for (let i = 1; i <= FAULTS.length; i++) {
          if (plant.faults[i]) plant.setFault(i, false);
        }
      }
      syncFaults();
      markEvent();
    }),
  );
  function drawMonitor() {
    const hist = plant.hist.filter((v) => v.t > plant.t - 1800);
    const fn = (F) => F / 60;
    if (res.pca) {
      const F = hist.map((v) => ({ t: v.t, ...pcaScore(res.pca, featOf(v)) }));
      const pca = res.pca;
      drawChart(byId('pcPlot'), {
        title: 'PCA statistics, last 30 min (log₁₀)',
        xlab: 'min',
        series: [
          { pts: F.map((v) => [fn(v.t), Math.log10(v.T2 + 0.000001)]), color: '#c5050c', label: 'T²' },
          { pts: F.map((v) => [fn(v.t), Math.log10(v.Q + 0.000001)]), color: '#282728', label: 'Q (SPE)' },
        ],
        hlines: [
          { y: Math.log10(pca.T2lim), label: 'T² 99 %', color: '#c5050c' },
          { y: Math.log10(pca.Qlim), label: 'Q 99 %' },
        ],
        vlines: res.pcaT > plant.t - 1800 ? [{ x: fn(res.pcaT), label: 'trained' }] : [],
      });
      const V = F.slice(-30);
      const ne = PCA_VARS.map((v, i) => V.reduce((acc, v) => acc + v.cQ[i], 0) / Math.max(1, V.length));
      drawChart(byId('pcCont'), {
        title: `Contributions to Q, last minute (${PCA_VARS.map((v, i) => `${i + 1} ${v}`).join(', ')})`,
        xlab: 'variable',
        xr: [0.4, PCA_VARS.length + 0.6],
        series: [{ pts: ne.map((v, i) => [i + 1, v]), bars: true, color: '#c5050c' }],
      });
    } else {
      drawChart(byId('pcPlot'), { series: [], empty: 'Train the PCA model on fault-free history first.' });
      drawChart(byId('pcCont'), { series: [] });
    }
    drawChart(byId('ekPlot'), {
      title: 'EKF: Ŵ_b (red) vs true W_b (grey, mM); acid-load estimate d̂_L ÷ 20 (orange)',
      xlab: 'min',
      series: [
        { pts: hist.map((v) => [fn(v.t), v.x[2]]), color: '#8e9297', width: 2.4 },
        { pts: hist.map((v) => [fn(v.t), v.ekf[2]]), color: '#c5050c' },
        { pts: hist.map((v) => [fn(v.t), v.ekf[3] / 20]), color: '#e08a1e' },
      ],
    });
    drawChart(byId('rsPlot'), {
      title: 'Twin residuals (normalised), last 30 min',
      xlab: 'min',
      series: RESIDUALS.map(([label], i) => ({ pts: hist.map((v) => [fn(v.t), v.res?.r[i]]), color: COLORS[i], label })),
      hlines: [
        { y: twin.thr, color: '#c5050c' },
        { y: -twin.thr, color: '#c5050c' },
      ],
    });
    const rf = twin.rf;
    const dist = Math.hypot(...rf);
    let z = '';
    if (res.sig) {
      z = `<table class="eqtable"><tr><th>Candidate</th><th>Fault</th><th>similarity</th><th>signature (pH, level, outlet flow, acid load)</th></tr>${res.sig
        .map((v) => {
          const dist2 = Math.hypot(...v.r);
          return { ...v, c: dist2 > 0.000001 && dist > 0.000001 ? v.r.reduce((s, n, i) => s + n * rf[i], 0) / (dist2 * dist) : 0 };
        })
        .sort((a, b) => b.c - a.c)
        .slice(0, 5)
        .map(
          (v, i) =>
            `<tr${i === 0 && dist > 0.8 ? ' class="best"' : ''}><td>${i + 1}</td><td>F${v.id} ${v.name}</td><td>${fx(v.c, 2)}</td><td>${v.r.map((v) => fx(v, 1)).join(', ')}</td></tr>`,
        )
        .join('')}</table>`;
      const sig = res.sig.filter((v) => Math.hypot(...v.r) < 1).map((v) => 'F' + v.id);
      if (sig.length)
        z += `<div class="note">Hard to see in these residuals at steady state: ${sig.join(', ')}. Dynamic faults (probe lag and dead time, stuck pump) only show when something moves; try a set-point step after injecting them.</div>`;
    }
    byId('mnRes').innerHTML =
      `<div class="kv"><div class="k">Live residual vector</div><div class="v">${rf.map((v) => fx(v, 2)).join(', ')} (|r| = ${fx(dist, 2)})</div><div class="k">Twin alarm</div><div class="v">${twin.alarm || 'none'}</div><div class="k">EKF acid-load estimate</div><div class="v">${fx(plant.ekf.x[3], 2)} mM\xB7mL/s</div></div>${dist < 0.8 && res.sig ? '<div class="note">Residuals are small: nothing to diagnose yet.</div>' : ''}${z}`;
  }
  const HIDDEN_CHEM = { pk: { pK1: 6.6, pK2: 10, Wc1: 0 }, weak: { pK1: 6.6, pK2: 10, Wc1: 0.4 }, strong: { pK1: 6.8, pK2: 10, Wc1: 1.2 } },
    HY_MODELS = {
      phys: ['Textbook model', '#8e9297', [5, 4]],
      gray: ['Gray-box (fitted pK₁, pK₂)', '#282728', null],
      nn: ['Neural network only (NARX)', '#e08a1e', [2, 3]],
      hyb: ['Hybrid: gray-box + NN', '#c5050c', null],
    };
  let DT = 5;
  async function campaign(w, N, q, q2, z) {
    const t = plantAt(7);
    t.truth = { ...w };
    t.mode = 'manual';
    t.man = t.u.slice();
    const X = lcg(N);
    const V = normalFrom(lcg(N + 5)),
      ne = [];
    let ie = 0;
    await runAsync(t, 300);
    const n = Math.round((q2 * 60) / DT);
    for (let i = 0; i < n; i++) {
      if ((ie -= DT) <= 0) {
        ie = 30 + 120 * X();
        t.man[0] = q[0] + (q[1] - q[0]) * X();
      }
      ne.push({ t: t.t, u: [t.actual()[0], t.actual()[1]], q1: t.meas.q1, h: t.x[0], pH: t.pHnow + 0.01 * V() });
      t.advance(DT);
      if (i % 60 === 59) {
        prog('hyProg', `${z}: ${Math.round(((i + 1) / n) * 100)} %`);
        await yieldNow();
      }
    }
    return { recs: ne, x0: null };
  }
  function simInvariants(w, N) {
    let I = N.slice();
    const q = [];
    for (const z of w) {
      q.push(I);
      I = rk4(I, z.u, DT, { q1: z.q1, q2: PAR.q2 });
    }
    return q;
  }
  function fitPK(w, N) {
    let I = [PAR.pK1, PAR.pK2];
    const fn2 = (z) => w.map((v, i) => N[i] - pHfrom(v[1], v[2], 0, { pK1: z[0], pK2: z[1] }));
    for (let i = 0; i < 12; i++) {
      const x = fn2(I);
      const a = I.map((v, i) => {
        const j = I.slice();
        j[i] += 0.0001;
        return fn2(j).map((v, i) => -(v - x[i]) / 0.0001);
      });
      const B = [
        [0, 0],
        [0, 0],
      ];
      const q = [0, 0];
      for (let j = 0; j < x.length; j++)
        for (let i = 0; i < 2; i++) {
          q[i] += a[i][j] * x[j];
          for (let p = 0; p < 2; p++) B[i][p] += a[i][j] * a[p][j];
        }
      B[0][0] += 0.000001;
      B[1][1] += 0.000001;
      const det = B[0][0] * B[1][1] - B[0][1] * B[1][0];
      const se = [(B[1][1] * q[0] - B[0][1] * q[1]) / det, (B[0][0] * q[1] - B[1][0] * q[0]) / det];
      I = I.map((v, i) => v + Math.max(-0.5, Math.min(0.5, se[i])));
      if (Math.hypot(...se) < 0.000001) break;
    }
    return { pK1: I[0], pK2: I[1] };
  }
  async function trainNN(D, N, I, q, z = 200) {
    const j = new MLP(D[0].length, I, N[0].length, 5);
    const X = D.map((v, i) => i);
    let rng = lcg(3),
      ne = 0;
    for (let i = 0; i < z; i++) {
      for (let c = X.length - 1; c > 0; c--) {
        const piv = Math.floor(rng() * (c + 1));
        [X[c], X[piv]] = [X[piv], X[c]];
      }
      ne = 0;
      for (let i = 0; i < X.length; i += 32) {
        const ge = X.slice(i, i + 32).map((v) => [D[v], N[v]]);
        ne += j.trainBatch(ge, 0.004) * ge.length;
      }
      ne /= X.length;
      if (i % 20 === 19) {
        prog('hyProg', `${q}: epoch ${i + 1}/${z}, loss ${fx(ne, 4)}`);
        await yieldNow();
      }
    }
    return { net: j, loss: ne };
  }
  byId('hyRun').addEventListener('click', async () => {
    byId('hyRun').disabled = true;
    const D = HIDDEN_CHEM[byId('hyKin').value];
    const N = +byId('hyD').value,
      I = +byId('hyNh').value;
    const q = byId('hyTest').value === 'wide';
    const z = steadyFor(7, NOMINAL.h);
    const F = await campaign(D, 11, [13.5, 18.5], N, 'Training campaign');
    const X = await campaign(D, 23, q ? [11, 21] : [13.5, 18.5], 30, 'Test campaign');
    const V = (() => {
        const L = F.recs[0];
        const Be = steadyAt(L.u[0], L.u[1], { q1: L.q1 });
        return [Be.h, Be.Wa, Be.Wb, 0];
      })(),
      ne = (() => {
        const L = X.recs[0];
        const Be = steadyAt(L.u[0], L.u[1], { q1: L.q1 });
        return [Be.h, Be.Wa, Be.Wb, 0];
      })(),
      ie = simInvariants(F.recs, V);
    const se = simInvariants(X.recs, ne);
    const recs = F.recs.map((rec) => rec.pH);
    const recs2 = X.recs.map((rec) => rec.pH);
    prog('hyProg', 'Fitting pK₁ and pK₂…');
    await yieldNow();
    const j = fitPK(ie, recs);
    const fn = (L) => [(L[1] + 0.4) / 0.6, (L[2] - 0.53) / 0.1, (L[0] - 14) / 4];
    const Te = ie.map((v) => pHfrom(v[1], v[2], 0, j));
    const ve = await trainNN(
      ie.map((v, i) => [...fn(v), (Te[i] - 7) / 2]),
      ie.map((v, i) => [(recs[i] - Te[i]) / 0.5]),
      I,
      'Neural network (residual)',
    );
    const fn2 = (L, Be, ze, Qe) => [
      (ze - 7) / 2,
      (Qe - 7) / 2,
      (L[Be].u[0] - 15.5) / 3,
      (L[Math.max(0, Be - 1)].u[0] - 15.5) / 3,
      (L[Be].q1 - 16.6) / 2,
      (L[Be].u[1] - 0.62) / 0.1,
    ];
    const ae = [];
    const ue = [];
    for (let i = 1; i < F.recs.length - 1; i++) {
      ae.push(fn2(F.recs, i, recs[i], recs[i - 1]));
      ue.push([(recs[i + 1] - recs[i]) / 0.2]);
    }
    const We = await trainNN(ae, ue, I, 'Neural network (NARX)');
    const qe = { phys: se.map((v) => pHfrom(v[1], v[2])), gray: se.map((v) => pHfrom(v[1], v[2], 0, j)) };
    qe.hyb = se.map((v, i) => {
      const ze = qe.gray[i];
      return ze + 0.5 * ve.net.fwd([...fn(v), (ze - 7) / 2]).y[0];
    });
    {
      const L = [recs2[0], recs2[1]];
      for (let i = 1; i < X.recs.length - 1; i++) {
        const ze = L[i];
        const Qe = L[i - 1];
        L.push(Math.min(14, Math.max(0, ze + 0.2 * We.net.fwd(fn2(X.recs, i, ze, Qe)).y[0])));
      }
      qe.nn = L;
    }
    const Fe = {};
    for (const L in qe) Fe[L] = Math.sqrt(qe[L].reduce((acc, v, i) => acc + (v - recs2[i]) ** 2, 0) / recs2.length);
    res.hy = { te: X.recs, yte: recs2, preds: qe, rmse: Fe, k: j, chem: D, lb: We.loss, lr: ve.loss, wide: q, tr: F.recs };
    prog('hyProg', 'Done.');
    byId('hyRun').disabled = false;
    drawHybrid();
  });
  function drawHybrid() {
    const hy = res.hy;
    if (!hy) {
      drawChart(byId('hyP1'), { series: [], empty: 'Run the campaign to compare the four models.' });
      drawChart(byId('hyP2'), { series: [] });
      byId('hyRes').innerHTML = '';
      return;
    }
    const t = hy.te[0].t,
      fn = (z) => (z - t) / 60;
    drawChart(byId('hyP1'), {
      title: 'pH on the unseen test run, each model simulated from the inputs alone',
      xlab: 'min',
      series: [
        { pts: hy.te.map((v, i) => [fn(v.t), hy.yte[i]]), color: '#28272866', dots: true, r: 1.3, label: 'measured' },
        ...Object.entries(HY_MODELS).map(([z, [label, color, dash]]) => ({
          pts: hy.preds[z].map((v, i) => [fn(hy.te[i].t), v]),
          color,
          dash,
          width: z === 'hyb' ? 2.4 : 1.6,
          label,
        })),
      ],
    });
    drawChart(byId('hyP2'), {
      title: 'Base flow q₃: training (grey) and test (red), mL/s',
      xlab: 'min',
      series: [
        { pts: hy.tr.map((v) => [(v.t - hy.tr[0].t) / 60, v.u[0]]), color: '#8e9297' },
        { pts: hy.te.map((v) => [fn(v.t), v.u[0]]), color: '#c5050c', width: 2 },
      ],
    });
    const j = Object.keys(hy.rmse).reduce((acc, v) => (hy.rmse[v] < hy.rmse[acc] ? v : acc));
    byId('hyRes').innerHTML = `<table class="eqtable"><tr><th>Model</th><th>RMSE pH on test</th></tr>${Object.entries(HY_MODELS)
      .map(([z, [F]]) => `<tr${z === j ? ' class="best"' : ''}><td>${F}</td><td>${fx(hy.rmse[z], 3)}</td></tr>`)
      .join('')}</table>
      <div class="kv"><div class="k">Fitted pK₁ \xB7 pK₂</div><div class="v">${fx(hy.k.pK1, 3)} \xB7 ${fx(hy.k.pK2, 3)}</div><div class="k">True plant pK₁ \xB7 pK₂ \xB7 acetic acid</div><div class="v">${hy.chem.pK1} \xB7 ${hy.chem.pK2} \xB7 ${hy.chem.Wc1} mM</div><div class="k">NN training loss (NARX / residual)</div><div class="v">${fx(hy.lb, 4)} / ${fx(hy.lr, 4)}</div></div>
      <div class="note">Best on this test: <b>${HY_MODELS[j][0]}</b>. Mixing of the invariants is known exactly, so every physics-based model gets the dynamics right; the uncertainty sits in the static charge balance. Fitting pK₁ and pK₂ fixes shifted equilibria but cannot represent an extra weak acid, so the hybrid adds a small network that corrects the charge balance as a function of the invariants. The black-box NARX model has to learn both the dynamics and the steep titration curve from data, and errors accumulate in free-run simulation${hy.wide ? '; on the wider test range it also has to extrapolate' : ''}. Fitted pK values that differ from the truth are a sign that the parameters are compensating for missing structure.</div>`;
  }
  return {
    draw(w) {
      if (w === 'ident') drawIdent();
      if (w === 'ctl') drawCompare();
      if (w === 'design') drawDesign();
      if (w === 'monitor') drawMonitor();
      if (w === 'hybrid') drawHybrid();
    },
    tick(w) {
      if (w === 'monitor') {
        const now = performance.now();
        if (now - (res.mt || 0) > 1500) {
          res.mt = now;
          drawMonitor();
        }
      }
    },
  };
}

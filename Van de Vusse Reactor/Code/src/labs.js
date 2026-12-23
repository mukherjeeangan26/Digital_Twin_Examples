// Van de Vusse reactor digital twin · labs.js
// The five labs: identification, control comparison, steady state and RTO, monitoring, hybrid modelling.
import { cBmax, steadyFor, NOMINAL, steadyAt, linearAnalysis, LIM, PAR, FAULTS, rk4 } from './model.js';
import { ekfInit } from './estimator.js';
import { Reactor } from './plant.js';
import { Twin, RESIDUALS } from './twin.js';
import { drawChart } from './chart.js';
import { fitFOPDT, fopdtCurve, pcaTrain, pcaScore, MLP } from './labtools.js';

const byId = (id) => document.getElementById(id);
const fx = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
const COLORS = ['#c5050c', '#282728', '#e08a1e', '#8e9297', '#9b0000', '#5f8fae'];
const MIN = 1 / 60;
async function runAsync(n, e, t = 0.05, i) {
  const r = Math.ceil(e / t - 1e-9);
  for (let j = 0; j < r; j++) {
    n.advance(Math.min(t, e - j * t));
    if (i) i(j + 1, r);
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

function reactorAt(n, mode = 'manual') {
  const t = new Reactor();
  t.x = [n.cA, n.cB, n.T, n.TK];
  t.u = [n.D, n.QK];
  t.man = t.u.slice();
  t.sp = { cB: n.cB, T: n.T };
  t.branch = n.D >= cBmax(n.T).D ? 'high' : 'low';
  t.ekf = ekfInit(t.x);
  t.an = { cB: n.cB, cA: n.cA, last: 0, pend: null };
  t.meas = t.measure(true);
  t.mode = mode;
  t.relin();
  t.bumpless();
  t.events = [];
  t.hist = [];
  t.record(true);
  return t;
}

// SIMC PI settings from a FOPDT model
const simc = (K, tau, th, ratio) => {
  const tc = ratio * Math.max(th, 0.1 * tau);
  return { kc: tau / (Math.abs(K) * (tc + th)), ti: Math.min(tau, 4 * (tc + th)) };
};

// builds the Labs workspace; every experiment runs on clones of the live plant and only the Apply buttons change it
export function initLabs(n) {
  const { plant, twin, markEvent, renderCtl, syncFaults, syncOperate } = n;
  const res = {};
  const prog = (id, txt) => {
    const se = byId(id);
    if (se) se.textContent = txt;
  };
  byId('labBody').innerHTML = `
  <div class="tabpage" data-group="lab" data-page="ident"><div class="labgrid"><div class="lctl">
    <p class="hint">Open-loop step test on a copy of the plant, a first-order-plus-dead-time fit, a check against the linearised model, and SIMC PI settings. Try the same test on both branches: the D → c<sub>B</sub> gain changes sign, and the low branch shows inverse response.</p>
    <label>Input → output<select id="idPair"><option value="DcB">D → c<sub>B</sub> (composition loop)</option><option value="QT">Q̇_K → T (temperature loop)</option><option value="DT">D → T (interaction)</option></select></label>
    <label>Operating point<select id="idOp"><option value="live">Live plant state</option><option value="high" selected>High branch, c_B 1.00 mol/L, 114.2 \xB0C</option><option value="low">Low branch, c_B 1.00 mol/L, 114.2 \xB0C</option><option value="max">At the c_B maximum, 114.2 \xB0C</option></select></label>
    <label>Step size <output id="o_idDu"></output> <span id="idUnit"></span><input type="range" id="idDu"></label>
    <label>Record for <output id="o_idH">20</output> min<input type="range" id="idH" min="5" max="60" step="5" value="20"></label>
    <button class="primary wide" id="idRun">Run step test</button><div class="prog" id="idProg"></div>
    <label>Closed-loop speed τ<sub>c</sub>/θ <output id="o_idTc">1.0</output><input type="range" id="idTc" min="0.3" max="5" step="0.1" value="1"></label>
    <button class="wide" id="idApply" disabled>Apply SIMC tuning to the live PI loop</button>
  </div><div class="lfig"><canvas id="idPlot" class="fig1"></canvas><canvas id="idGain" class="fig3"></canvas><div id="idRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="ctl" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Run the same scenario under each controller, each on its own copy of the reactor starting at the nominal operating point, and compare tracking, constraint handling and economics.</p>
    <label>Scenario<select id="ccSc">
      <option value="sp">Set-point c_B 1.09 → 1.00 mol/L (high branch)</option>
      <option value="spT">c_B 1.00 and T 114.2 → 110 \xB0C</option>
      <option value="low">Switch to the low branch at c_B 1.00 (cross the maximum)</option>
      <option value="F3">Hidden feed-concentration drop (F3)</option>
      <option value="F4">Hot feed +8 \xB0C (F4)</option>
      <option value="F2">Kinetic drift k₁ −25 % (F2)</option>
      <option value="F12">Exothermic impurity (F12)</option>
      <option value="F6">Cooling capacity limit (F6) with T 114.2 → 108 \xB0C</option>
    </select></label>
    <label>Duration <output id="o_ccH">1.5</output> h (event at 5 min)<input type="range" id="ccH" min="0.5" max="4" step="0.25" value="1.5"></label>
    <h4>Controllers</h4>
    <label class="row"><input type="checkbox" data-cc="pi" checked> <span>Decentralised PI (live tuning)</span></label>
    <label class="row"><input type="checkbox" data-cc="mpc" checked> <span>Linear MPC (live weights)</span></label>
    <label class="row"><input type="checkbox" data-cc="nmpc" checked> <span>Nonlinear MPC</span></label>
    <label class="row"><input type="checkbox" data-cc="manual"> <span>Open loop (inputs held)</span></label>
    <label>c<sub>B</sub> feedback<select id="ccSrc"><option value="ekf">EKF estimate</option><option value="analyser">HPLC analyser</option></select></label>
    <button class="primary wide" id="ccRun">Run comparison</button><div class="prog" id="ccProg"></div>
  </div><div class="lfig"><canvas id="ccP1" class="fig2"></canvas><canvas id="ccP2" class="fig3"></canvas><canvas id="ccP3" class="fig3"></canvas><div id="ccRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="rto" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Steady states come in closed form at a fixed temperature, so the whole operating map is cheap. Curves are dashed where the jacket would need heating or more than 9000 kJ/h of cooling.</p>
    <label>Objective<select id="rtObj"><option value="profit">Maximise margin Φ (€/h)</option><option value="prod">Maximise production of B (mol/h)</option><option value="cB">Maximise c_B (yield)</option></select></label>
    <label>Price of B <output id="o_rtB">20</output> €/mol<input type="range" id="rtB" min="6" max="40" step="1" value="20"></label>
    <label>Cost of A <output id="o_rtA">3</output> €/mol<input type="range" id="rtA" min="0" max="10" step="0.5" value="3"></label>
    <label>Cooling cost <output id="o_rtQ">10</output> €/MJ<input type="range" id="rtQ" min="0" max="30" step="1" value="10"></label>
    <label>Upper limit on T <output id="o_rtT">130</output> \xB0C<input type="range" id="rtT" min="110" max="140" step="1" value="130"></label>
    <label class="row"><input type="checkbox" id="rtAd"> <span>Adaptive RTO: correct the feed with the EKF estimate Δĉ<sub>A0</sub></span></label>
    <button class="primary wide" id="rtRun">Optimise</button><div class="prog" id="rtProg"></div>
    <button class="wide" id="rtApply" disabled>Apply optimum as set-points (and prices)</button>
  </div><div class="lfig"><canvas id="rtP1" class="fig2"></canvas><canvas id="rtP2" class="fig2" style="height:230px;margin-top:6px"></canvas><canvas id="rtP3" class="fig3"></canvas><div id="rtRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="monitor" hidden><div class="labgrid"><div class="lctl">
    <h4>Data-driven monitoring (PCA)</h4>
    <p class="hint">Variables: T, T<sub>K</sub>, F, Q̇<sub>K</sub>, HPLC c<sub>B</sub>, EKF ĉ<sub>A</sub>, ĉ<sub>B</sub>, Δĉ<sub>A0</sub> and ΔT̂<sub>0</sub>. Train on fault-free history at a steady operating point, then watch T\xB2 and Q.</p>
    <label>Train on the last <output id="o_pcN">30</output> min<input type="range" id="pcN" min="10" max="120" step="5" value="30"></label>
    <button class="primary wide" id="pcTrain">Train PCA on live history</button><div class="prog" id="pcProg"></div>
    <h4>Model-based diagnosis</h4>
    <p class="hint">Simulates each fault for 45 min on copies of the plant, each with its own twin, records the residual signature, then ranks the live residuals against them by cosine similarity.</p>
    <button class="wide" id="sigBuild">Build fault-signature library</button><div class="prog" id="sigProg"></div>
    <h4>Inject</h4>
    <div class="presets"><button data-mf="3">F3 feed drop</button><button data-mf="1">F1 jacket fouling</button><button data-mf="7">F7 T sensor bias</button><button data-mf="8">F8 analyser drift</button><button data-mf="10">F10 stirrer</button><button data-mf="12">F12 impurity</button><button data-mf="0">Clear faults</button></div>
  </div><div class="lfig"><canvas id="pcPlot" class="fig2"></canvas><canvas id="pcCont" class="fig3"></canvas><canvas id="ekPlot" class="fig3"></canvas><canvas id="rsPlot" class="fig3"></canvas><div id="mnRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="hybrid" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">The "real" reactor gets hidden kinetics that differ from the textbook parameters. Run an identification campaign (random steps in D and Q̇<sub>K</sub>, all four states sampled every 30 s), then compare four models simulated from the inputs alone on unseen data: textbook physics, gray-box (rate multipliers fitted by Gauss–Newton), a neural network alone, and gray-box plus a neural-network correction (hybrid).</p>
    <label>Hidden plant kinetics<select id="hyKin"><option value="mult">Catalyst ageing: k₁ −15 %, dimerisation k₃ +30 %</option><option value="temp" selected>Above, plus B → C with a higher activation energy</option><option value="strong">Strong: k₂ +40 % and E₂ +4000 K, k₃ +50 %</option></select></label>
    <label>Campaign length <output id="o_hyD">2</output> h<input type="range" id="hyD" min="1" max="5" step="0.5" value="2"></label>
    <label>Test conditions<select id="hyTest"><option value="same">Same region, new input sequence</option><option value="hot">Hotter, faster operation (extrapolation)</option></select></label>
    <label>Neural net hidden units <output id="o_hyNh">10</output><input type="range" id="hyNh" min="4" max="24" step="2" value="10"></label>
    <button class="primary wide" id="hyRun">Collect data, fit and validate</button><div class="prog" id="hyProg"></div>
  </div><div class="lfig"><canvas id="hyP1" class="fig2"></canvas><canvas id="hyP2" class="fig3"></canvas><canvas id="hyP3" class="fig3"></canvas><div id="hyRes"></div></div></div></div>`;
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
  const ID_PAIRS = {
    DcB: { du: [-5, 5, 0.25, 2], unit: 'h⁻¹ of D', inp: 0, out: 'cB', yl: 'c_B (mol/L)' },
    QT: { du: [-1000, 1000, 50, 300], unit: 'kJ/h of Q̇_K', inp: 1, out: 'T', yl: 'T (°C)' },
    DT: { du: [-5, 5, 0.25, 2], unit: 'h⁻¹ of D', inp: 0, out: 'T', yl: 'T (°C)' },
  };
  const syncPair = () => {
    const D = ID_PAIRS[byId('idPair').value];
    const idDuEl = byId('idDu');
    idDuEl.min = D.du[0];
    idDuEl.max = D.du[1];
    idDuEl.step = D.du[2];
    idDuEl.value = D.du[3];
    byId('idUnit').textContent = D.unit;
    idDuEl.dispatchEvent(new Event('input'));
  };
  byId('idPair').addEventListener('change', () => {
    syncPair();
    drawIdent();
  });
  syncPair();
  const startPoint = (D) => {
    const J = plant.exNom();
    if (D === 'high') return steadyFor(1, NOMINAL.T, 'high', J);
    if (D === 'low') return steadyFor(1, NOMINAL.T, 'low', J);
    if (D === 'max') {
      const se = cBmax(NOMINAL.T, J);
      return steadyAt(se.D, NOMINAL.T, J);
    }
    return null;
  };
  byId('idRun').addEventListener('click', async () => {
    const value = byId('idPair').value;
    const J = ID_PAIRS[value];
    const se = +byId('idDu').value;
    const q = +byId('idH').value * MIN;
    const value2 = byId('idOp').value;
    if (!se) return;
    byId('idRun').disabled = true;
    let X;
    if (value2 === 'live') {
      X = plant.clone();
      X.hooks = [];
      X.tripped = false;
      X.mode = 'manual';
      X.man = X.u.slice();
    } else {
      X = reactorAt(startPoint(value2));
    }
    X.fs.ou = 0;
    const t = X.t,
      te = 2 * MIN;
    const ue = [];
    const fe = [];
    const man = X.man.slice();
    const Pe = normalFrom(lcg(7)),
      fn = () => {
        ue.push(X.t - t);
        fe.push(J.out === 'cB' ? X.x[1] + 0.002 * Pe() : X.meas.T);
      };
    for (let i = 0; i < 24; i++) {
      X.advance(te / 24);
      fn();
    }
    X.man[J.inp] = man[J.inp] + se;
    let O = 120;
    for (let i = 0; i < O; i++) {
      X.advance(q / O);
      fn();
      if (i % 20 === 19) {
        prog('idProg', `Simulating… ${Math.round(((i + 1) / O) * 100)} %`);
        await yieldNow();
      }
    }
    const ot = fitFOPDT(ue, fe, te, se);
    const y0 = ot.y0;
    const he = fe.slice(-6).reduce((acc, v) => acc + v, 0) / 6 - y0;
    const Se = fe.filter((v, i) => ue[i] > te && ue[i] < te + q * 0.3).map((v) => v - y0);
    const Ye = he > 0 ? Math.min(0, ...Se) : Math.max(0, ...Se);
    const Le = Math.abs(Ye) > 0.08 * Math.abs(he) && Math.abs(he) > 0.0001,
      E = value2 === 'live' ? { cA: X.x[0], cB: X.x[1], T: X.x[2], TK: X.x[3], D: man[0], QK: man[1] } : startPoint(value2);
    let _ = null;
    try {
      _ = linearAnalysis(E, plant.exNom());
    } catch {
      _ = null;
    }
    const G = _ ? (value === 'DcB' ? _.G0[0][0] : value === 'QT' ? _.G0[1][1] : _.G0[1][0]) : NaN;
    res.id = {
      pair: value,
      ts: ue,
      ys: fe,
      f: ot,
      du: se,
      pre: te,
      inverse: Le,
      opp: Ye,
      fin: he,
      Kth: G,
      zero: value === 'DcB' && _ ? _.zero : null,
      D0: man[0],
      T0: E.T,
      opk: value2,
    };
    prog('idProg', `Done: K = ${fx(ot.K, 4)}, τ = ${fx(ot.tau * 60, 2)} min, θ = ${fx(ot.th * 60, 2)} min, R\xB2 = ${fx(ot.r2, 3)}`);
    byId('idRun').disabled = false;
    byId('idApply').disabled = value === 'DT' || ot.r2 < 0.6;
    drawIdent();
  });
  byId('idTc').addEventListener('input', drawIdent);
  byId('idApply').addEventListener('click', () => {
    const id = res.id;
    if (!id) return;
    const J = simc(id.f.K, id.f.tau, id.f.th, +byId('idTc').value);
    const se = id.pair === 'DcB' ? 'cB' : 'T';
    plant.pi[se].kc = +J.kc.toPrecision(3);
    plant.pi[se].ti = +J.ti.toPrecision(3);
    if (se === 'cB' && id.f.K !== 0) {
      const q = id.f.K < 0 ? 'high' : 'low';
      if (q !== plant.branch)
        plant.log(`Note: the identified gain sign suggests the ${q} branch, but the live plant is on the ${plant.branch} branch`, 'warn');
    }
    plant.log(`SIMC tuning applied to the ${se === 'cB' ? 'c_B' : 'T'} loop: Kc = ${plant.pi[se].kc}, τI = ${fx(plant.pi[se].ti * 60, 2)} min`, 'sp');
    if (plant.mode !== 'pi') {
      plant.setMode('pi');
    } else {
      plant.bumpless();
    }
    renderCtl();
    markEvent();
  });
  function drawIdent() {
    const id = res.id;
    const J = ID_PAIRS[byId('idPair').value];
    if (!id) {
      drawChart(byId('idPlot'), { series: [], empty: 'Run a step test to see the response and the FOPDT fit.' });
      drawChart(byId('idGain'), { series: [] });
      byId('idRes').innerHTML = '';
      return;
    }
    const se = ID_PAIRS[id.pair];
    const fn = (ge) => ge * 60;
    drawChart(byId('idPlot'), {
      title: `${se.yl} after a step of ${id.du} ${se.unit}`,
      xlab: 'min',
      ylab: se.yl,
      vlines: [{ x: fn(id.pre), label: 'step' }],
      series: [
        { pts: id.ts.map((v, i) => [fn(v), id.ys[i]]), color: '#28272899', dots: true, r: 1.4, label: 'plant' },
        { pts: fopdtCurve(id.f, id.ts, id.pre, id.du).map(([ge, Pe]) => [fn(ge), Pe]), color: '#c5050c', width: 2.2, label: 'FOPDT fit' },
      ],
    });
    const j = plant.exNom();
    const X = [];
    const W = [];
    for (let i = 3; i <= 35; i += 0.25) {
      const Pe = steadyAt(i, id.T0, j);
      const Me = steadyAt(i + 0.05, id.T0, j);
      X.push([i, Pe.cB]);
      W.push([i, (Me.cB - Pe.cB) / 0.05]);
    }
    drawChart(byId('idGain'), {
      title: `Steady-state c_B and gain ∂c_B/∂D along D at ${fx(id.T0, 1)} \xB0C`,
      xlab: 'D (h⁻¹)',
      series: [
        { pts: W.map(([ge, Pe]) => [ge, Pe * 10]), color: '#e08a1e', label: '10 × ∂c_B/∂D' },
        { pts: X, color: '#c5050c', label: 'c_B (mol/L)' },
        { pts: [[id.D0, steadyAt(id.D0, id.T0, j).cB]], color: '#282728', dots: true, r: 5, label: 'test point' },
      ],
      hlines: [{ y: 0, label: 'gain = 0' }],
    });
    const te = simc(id.f.K, id.f.tau, id.f.th, +byId('idTc').value);
    const ue = id.pair === 'DcB' ? 'cB' : 'T',
      fe = plant.pi[ue];
    byId('idRes').innerHTML =
      `<div class="kv"><div class="k">Identified gain K</div><div class="v">${fx(id.f.K, 5)}</div><div class="k">Linearised model gain</div><div class="v">${fx(id.Kth, 5)}</div><div class="k">Time constant τ \xB7 dead time θ</div><div class="v">${fx(id.f.tau * 60, 2)} \xB7 ${fx(id.f.th * 60, 2)} min</div><div class="k">Fit R\xB2</div><div class="v">${fx(id.f.r2, 3)}</div>
      <div class="k">Inverse response</div><div class="v">${id.inverse ? `<b style="color:var(--red)">yes</b>: initial move ${fx(id.opp, 4)} against a final change of ${fx(id.fin, 4)}` : 'no'}</div>${id.zero ? `<div class="k">RHP zero of the linear model</div><div class="v">s = ${fx(id.zero, 1)} h⁻\xB9 (non-minimum phase)</div>` : ''}</div>
      ${id.pair !== 'DT' ? `<table class="eqtable"><tr><th>Tuning</th><th>K<sub>c</sub></th><th>τ<sub>I</sub> (min)</th></tr><tr><td>Current live loop</td><td>${fe.kc}</td><td>${fx(fe.ti * 60, 2)}</td></tr><tr><td>SIMC, τ<sub>c</sub> = ${fx(+byId('idTc').value, 1)}\xB7max(θ, 0.1τ)</td><td>${fx(te.kc, te.kc < 10 ? 2 : 0)}</td><td>${fx(te.ti * 60, 2)}</td></tr></table>` : ''}
      ${id.f.r2 < 0.6 ? '<div class="note" style="border-color:var(--red)"><b>Poor FOPDT fit</b> (R² < 0.6): the response is not first-order here, so SIMC settings would be meaningless and Apply is disabled. Near the c<sub>B</sub> maximum the gain is close to zero and changes sign during the test.</div>' : ''}<div class="note">${id.pair === 'DcB' ? `The gain is ${id.f.K < 0 ? 'negative: you are on the high branch, where more feed washes out B.' : 'positive: you are on the low branch, where more feed means less over-reaction of B to C.'} Near the maximum it tends to zero, so the loop gain collapses and a fixed PI design cannot hold c<sub>B</sub> there. A FOPDT model cannot represent the inverse response, so the fit lumps it into dead time.` : id.pair === 'QT' ? 'The jacket loop is fast and well-behaved. Its gain shrinks at high throughput because the feed carries away more of the heat.' : 'D also moves the temperature (through convection and reaction heat). This interaction is why the decentralised PI loops fight, and why multivariable MPC helps.'}</div>`;
  }
  const CC_MODES = {
    pi: ['Decentralised PI', COLORS[0], null],
    mpc: ['Linear MPC', COLORS[1], [6, 3]],
    nmpc: ['Nonlinear MPC', COLORS[2], null],
    manual: ['Open loop', COLORS[3], [2, 3]],
  };
  function applyScenario(D, J) {
    if (J === 'sp') D.setSP('cB', 1);
    if (J === 'spT') {
      D.setSP('cB', 1);
      D.setSP('T', 110);
    }
    if (J === 'low') {
      D.setSP('cB', 1);
      D.branch = 'low';
      D.relin();
      D.bumpless();
    }
    if (/^F\d+/.test(J)) D.faults[+J.slice(1)] = true;
    if (J === 'F6') D.setSP('T', 108);
  }
  byId('ccRun').addEventListener('click', async () => {
    const D = [...document.querySelectorAll('[data-cc]:checked')].map((v) => v.dataset.cc);
    if (!D.length) return;
    const value = byId('ccSc').value;
    const se = +byId('ccH').value;
    const q = [];
    byId('ccRun').disabled = true;
    for (const [j, X] of D.entries()) {
      const W = new Reactor();
      W.pi = structuredClone(plant.pi);
      W.mpcOpt = structuredClone(plant.mpcOpt);
      W.cbSrc = byId('ccSrc').value;
      W.setMode(X);
      const now = performance.now();
      await runAsync(W, 5 * MIN, 0.05);
      applyScenario(W, value);
      let ue = 0;
      const now2 = performance.now();
      await runAsync(W, se - 5 * MIN, 0.1, (he, Se) => prog('ccProg', `${CC_MODES[X][0]} (${j + 1}/${D.length}): ${Math.round((he / Se) * 100)} %`));
      const hist = W.hist;
      let Pe = 0;
      let Me = 0;
      let O = 0;
      let ot = 0;
      let qe = -1000000000;
      for (let i = 1; i < hist.length; i++) {
        const Se = hist[i].t - hist[i - 1].t;
        Pe += Se * Math.abs(hist[i].x[1] - hist[i].sp.cB);
        Me += Se * Math.abs(hist[i].x[2] - hist[i].sp.T);
        O += Math.abs(hist[i].u[0] - hist[i - 1].u[0]) / 32 + Math.abs(hist[i].u[1] - hist[i - 1].u[1]) / 9000;
        ot += Se * hist[i].ec.profit;
        qe = Math.max(qe, hist[i].x[2]);
      }
      q.push({
        k: X,
        hs: hist.map((v) => ({ t: v.t, cB: v.x[1], T: v.x[2], D: v.u[0], Q: v.u[1], sp: v.sp.cB, spT: v.sp.T })),
        iB: Pe,
        iT: Me,
        mv: O,
        prof: ot / W.t,
        Tmax: qe,
        fin: W.x[1],
        tripped: W.tripped,
        ms: (performance.now() - now2) / (((se - 5 * MIN) * 3600) / 5),
      });
    }
    res.cc = { res: q, sc: value, H: se };
    prog('ccProg', 'Done.');
    byId('ccRun').disabled = false;
    drawCompare();
  });
  function drawCompare() {
    const cc = res.cc;
    if (!cc) {
      drawChart(byId('ccP1'), { series: [], empty: 'Choose a scenario and controllers, then run.' });
      drawChart(byId('ccP2'), { series: [] });
      drawChart(byId('ccP3'), { series: [] });
      byId('ccRes').innerHTML = '';
      return;
    }
    const fn = (X) => X * 60;
    const fn2 = (X) =>
      cc.res.map((run) => ({
        pts: run.hs.map((v) => [fn(v.t), X(v)]),
        color: CC_MODES[run.k][1],
        dash: CC_MODES[run.k][2],
        label: CC_MODES[run.k][0],
      }));
    const hs = cc.res[0].hs.map((v) => [fn(v.t), v.sp]);
    drawChart(byId('ccP1'), {
      title: 'Product concentration c_B (mol/L) — dotted: set-point',
      xlab: 'min',
      series: [{ pts: hs, color: '#28272877', dash: [2, 3], width: 1.2 }, ...fn2((X) => X.cB)],
    });
    drawChart(byId('ccP2'), {
      title: 'Reactor temperature (°C)',
      xlab: 'min',
      series: [{ pts: cc.res[0].hs.map((v) => [fn(v.t), v.spT]), color: '#28272877', dash: [2, 3], width: 1.2 }, ...fn2((X) => X.T)],
    });
    drawChart(byId('ccP3'), { title: 'Dilution rate D (h⁻¹)', xlab: 'min', series: fn2((X) => X.D), hlines: [{ y: LIM.D[0], label: 'D min' }] });
    const j = cc.res.reduce((acc, v) => (v.iB < acc.iB ? v : acc));
    byId('ccRes').innerHTML =
      `<table class="eqtable"><tr><th>Controller</th><th>IAE c<sub>B</sub> (mol\xB7h/L)</th><th>IAE T (K\xB7h)</th><th>max T (\xB0C)</th><th>final c<sub>B</sub></th><th>mean margin (€/h)</th><th>input travel</th><th>CPU ms per 5-s step</th></tr>${cc.res.map((re) => `<tr${re === j ? ' class="best"' : ''}><td>${CC_MODES[re.k][0]}${re.tripped ? ' (TRIPPED)' : ''}</td><td>${fx(re.iB, 4)}</td><td>${fx(re.iT, 3)}</td><td>${fx(re.Tmax, 1)}</td><td>${fx(re.fin, 3)}</td><td>${fx(re.prof, 0)}</td><td>${fx(re.mv, 2)}</td><td>${fx(re.ms, 2)}</td></tr>`).join('')}</table>
      <div class="note">${{ sp: 'A small move on the high branch. The MPCs use both inputs together and settle much faster (lower IAE), at the price of an undershoot; the PI is slow but smooth. Raise the MPC move penalty r on the Control tab to trade speed for smoothness.', spT: 'Lower temperature means a lower c<sub>B</sub> maximum and a much higher D on the high branch, so the operating point moves far from where the linear MPC was linearised.', low: 'Crossing the maximum reverses the sign of the D → c<sub>B</sub> gain. The PI and linear MPC are switched to low-branch models at the event, but the plant must pass through the zero-gain point on the way; only the nonlinear model knows the whole path.', F3: 'The feed is weaker than the models think. The EKF estimates the offset; with c<sub>B</sub> = 1.09 no longer reachable, linear controllers push D to a limit in the wrong direction, while NMPC settles at the new best achievable c<sub>B</sub>.', F4: 'A hot feed brings extra heat. The EKF estimates the feed-temperature offset, the temperature loop absorbs it with more cooling, and c<sub>B</sub> is barely disturbed.', F2: 'Slow loss of catalyst activity. Less B is made, so c<sub>B</sub> = 1.09 becomes unreachable; the EKF lumps the loss into the feed offset. The linear controllers chase the unreachable set-point in the wrong direction; NMPC settles near the new maximum.', F12: 'An unmeasured heat source. The EKF has no state for it and attributes it to a warmer feed, which is equivalent at fixed throughput, so the MPCs still cope.', F6: 'The colder set-point needs more cooling than the limited thermostat can give. Watch which controllers saturate gracefully.' }[cc.sc]}</div>`;
  }
  const MAP_TEMPS = [105, 110, 114.2, 118, 122],
    exWithEKF = () => {
      const D = plant.exNom();
      if (byId('rtAd').checked) D.cA0 = (D.cA0 ?? PAR.cA0) + plant.ekf.x[4];
      return D;
    };
  const prices = () => ({ B: +byId('rtB').value, A: +byId('rtA').value, Q: +byId('rtQ').value / 1000 });
  const marginOf = (D, J, se) => D.D * PAR.VR * (D.cB * J.B - se * J.A) - Math.abs(D.QK) * J.Q;
  const objectiveOf = (D, J, se, q) => (J === 'profit' ? marginOf(D, se, q.cA0 ?? PAR.cA0) : J === 'prod' ? D.D * PAR.VR * D.cB : D.cB);
  function feasible(D, J) {
    return D.feasible && D.T <= J;
  }
  byId('rtRun').addEventListener('click', async () => {
    const value = byId('rtObj').value;
    const J = prices();
    const se = exWithEKF();
    const q = +byId('rtT').value;
    let j = null;
    byId('rtRun').disabled = true;
    for (let i = 100; i <= q + 1e-9; i += 0.5) {
      for (let te = LIM.D[0]; te <= LIM.D[1]; te += 0.25) {
        const ue = steadyAt(te, i, se);
        if (!feasible(ue, q)) continue;
        const fe = objectiveOf(ue, value, J, se);
        if (!j || fe > j.J) j = { ...ue, J: fe };
      }
      if (i % 5 === 0) {
        prog('rtProg', `Grid search T = ${i} \xB0C…`);
        await yieldNow();
      }
    }
    if (j) {
      let W = [0.25, 0.5];
      for (let i = 0; i < 60; i++) {
        let ue = false;
        for (const [fe, ge] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const Pe = steadyAt(j.D + fe * W[0], j.T + ge * W[1], se);
          if (Pe.D < LIM.D[0] || Pe.D > LIM.D[1] || !feasible(Pe, q)) continue;
          const Me = objectiveOf(Pe, value, J, se);
          if (Me > j.J) {
            j = { ...Pe, J: Me };
            ue = true;
          }
        }
        if (!ue && ((W = W.map((v) => v / 2)), W[0] < 0.001)) break;
      }
    }
    const X = { ...steadyAt(plant.u[0], plant.x[2], se) };
    X.J = objectiveOf({ ...X, cB: plant.x[1], D: plant.actual()[0], QK: plant.actual()[1] }, value, J, se);
    res.rt = { best: j, cur: X, k: value, pr: J, ex: se, Tmax: q, live: { D: plant.actual()[0], cB: plant.x[1], T: plant.x[2] } };
    prog('rtProg', j ? `Optimum: D = ${fx(j.D, 2)} h⁻\xB9, T = ${fx(j.T, 1)} \xB0C` : 'No feasible point.');
    byId('rtRun').disabled = false;
    byId('rtApply').disabled = !j;
    drawMap();
  });
  ['rtB', 'rtA', 'rtQ', 'rtT', 'rtAd', 'rtObj'].forEach((v) => byId(v).addEventListener('change', drawMap));
  byId('rtApply').addEventListener('click', () => {
    const best = res.rt?.best;
    if (!best) return;
    const J = cBmax(best.T, plant.exNom());
    const se = best.D >= J.D ? 'high' : 'low';
    plant.price = { ...res.rt.pr };
    plant.branch = se;
    plant.log(`RTO optimum applied: c_B ${fx(best.cB, 3)} mol/L, T ${fx(best.T, 1)} \xB0C, ${se} branch (D ≈ ${fx(best.D, 2)} h⁻\xB9)`, 'sp');
    plant.sp.T = +best.T.toFixed(2);
    plant.setSP('cB', +Math.min(best.cB, J.cB - 0.0001).toFixed(4));
    plant.bumpless();
    syncOperate();
    renderCtl();
    markEvent();
  });
  function drawMap() {
    const D = exWithEKF();
    const J = prices();
    const se = +byId('rtT').value,
      q = [];
    const j = [];
    const X = [];
    const W = [];
    MAP_TEMPS.forEach((v, i) => {
      const ot = [];
      const qe = [];
      const he = [];
      for (let i = 1; i <= 60; i += 0.25) {
        const Le = steadyAt(i, v, D);
        const E = feasible(Le, se) && i >= LIM.D[0] && i <= LIM.D[1];
        (E ? ot : qe).push([i, Le.cB]);
        (E ? qe : ot).push([i, NaN]);
        if (E) {
          he.push([i, marginOf(Le, J, D.cA0 ?? PAR.cA0)]);
        } else {
          he.push([i, NaN]);
        }
      }
      const Se = i === 2 ? COLORS[0] : ['#e08a1e', '#8e9297', '', '#5f8fae', '#9b0000'][i];
      q.push({ pts: ot, color: Se, width: i === 2 ? 2.4 : 1.6, label: `${v} \xB0C` });
      j.push({ pts: qe, color: Se + '77', dash: [4, 4], width: 1.2 });
      X.push({ pts: he, color: Se, width: i === 2 ? 2.4 : 1.6, label: `${v} \xB0C` });
    });
    for (let i = 100; i <= 135; i += 1) {
      const O = cBmax(i, D);
      W.push([O.D, O.cB]);
    }
    const rt = res.rt;
    const ue = [{ pts: [[plant.actual()[0], plant.x[1]]], color: '#282728', dots: true, r: 5, label: 'live plant' }];
    if (rt?.best) ue.push({ pts: [[rt.best.D, rt.best.cB]], color: '#c5050c', dots: true, r: 6, label: 'optimum' });
    drawChart(byId('rtP1'), {
      title: 'Steady-state c_B (mol/L) vs dilution rate — input multiplicity',
      xlab: 'D (h⁻¹)',
      xr: [0, 45],
      series: [...j, ...q, { pts: W, color: '#282728', dots: true, r: 1.6, label: 'locus of c_B maxima' }, ...ue],
      vlines: [
        { x: LIM.D[0], label: 'D min' },
        { x: LIM.D[1], label: 'D max' },
      ],
    });
    drawChart(byId('rtP2'), {
      title: `Steady-state margin Φ (€/h), B ${J.B} €/mol, A ${J.A} €/mol, cooling ${fx(J.Q * 1000, 1)} €/MJ (feasible points only)`,
      xlab: 'D (h⁻¹)',
      xr: [0, 45],
      series: [
        ...X,
        ...(rt?.best && rt.k === 'profit' ? [{ pts: [[rt.best.D, rt.best.J]], color: '#c5050c', dots: true, r: 6, label: 'optimum' }] : []),
      ],
    });
    const fe = [];
    for (let i = 3; i <= 35; i += 0.25) fe.push([i, steadyAt(i, plant.sp.T, D).QK]);
    drawChart(byId('rtP3'), {
      title: `Jacket duty needed at T = ${fx(plant.sp.T, 1)} \xB0C (kJ/h): positive means heating, which the rig cannot do`,
      xlab: 'D (h⁻¹)',
      series: [{ pts: fe, color: '#c5050c' }],
      hlines: [
        { y: 0, label: 'no heating' },
        { y: LIM.QK[0], label: 'max cooling' },
      ],
    });
    if (!rt) {
      byId('rtRes').innerHTML = '<div class="note">Run the optimiser to locate the best steady state for the chosen objective.</div>';
      return;
    }
    const best = rt.best;
    const Pe = { profit: '€/h', prod: 'mol/h', cB: 'mol/L' }[rt.k];
    byId('rtRes').innerHTML = best
      ? `<table class="eqtable"><tr><th></th><th>D (h⁻\xB9)</th><th>T (\xB0C)</th><th>c<sub>B</sub></th><th>Q̇<sub>K</sub> (kJ/h)</th><th>objective (${Pe})</th></tr>
      <tr><td>Live plant (model at live inputs)</td><td>${fx(rt.live.D, 2)}</td><td>${fx(rt.live.T, 1)}</td><td>${fx(rt.live.cB, 3)}</td><td>${fx(rt.cur.QK, 0)}</td><td>${fx(rt.cur.J, rt.k === 'cB' ? 3 : 1)}</td></tr>
      <tr class="best"><td>Optimum</td><td>${fx(best.D, 2)}</td><td>${fx(best.T, 1)}</td><td>${fx(best.cB, 3)}</td><td>${fx(best.QK, 0)}</td><td>${fx(best.J, rt.k === 'cB' ? 3 : 1)}</td></tr></table>
      <div class="note">${rt.k === 'profit' ? 'The margin trades throughput (more B per hour, more A bought) against concentration (less unconverted A). The economic optimum sits on the high branch and usually on a constraint: at the default prices, the edge where the jacket would have to start heating (adiabatic operation); with cheap cooling or dear product, the maximum D.' : rt.k === 'prod' ? 'Production keeps rising with throughput, so the optimum runs into a constraint: maximum D or maximum cooling.' : 'Maximum yield is on the locus of c<sub>B</sub> maxima. It rises slightly with temperature until the jacket would need heating.'} ${byId('rtAd').checked ? `Adaptive RTO used c<sub>A0</sub> = ${fx(rt.ex.cA0, 2)} mol/L from the EKF.` : 'If the feed has drifted (try F3), tick “Adaptive RTO” to re-optimise on the EKF-corrected model.'}</div>`
      : '<div class="note">No feasible steady state under these limits.</div>';
  }
  const PCA_VARS = ['T', 'T_K', 'F', 'Q̇_K', 'c_B HPLC', 'ĉ_A', 'ĉ_B', 'Δĉ_A0', 'ΔT̂_0'],
    featOf = (D) => [D.m.T, D.m.TK, D.m.F, D.m.QK, D.an, D.ekf[0], D.ekf[1], D.ekf[4], D.ekf[5]];
  byId('pcTrain').addEventListener('click', () => {
    const D = +byId('pcN').value * MIN,
      hist = plant.hist.filter((v) => v.t > plant.t - D),
      se = hist.map(featOf);
    if (se.length < 30) {
      prog('pcProg', 'Not enough history yet: let the plant run a little longer.');
      return;
    }
    if (plant.faults.some(Boolean)) prog('pcProg', 'Warning: faults are active; the model will learn them as normal.');
    res.pca = pcaTrain(se);
    res.pcaT = plant.t;
    prog('pcProg', `Trained on ${se.length} samples \xB7 ${res.pca.k} components (${fx(res.pca.expl * 100, 0)} % variance)`);
    drawMonitor();
  });
  byId('sigBuild').addEventListener('click', async () => {
    const R = [];
    byId('sigBuild').disabled = true;
    for (const J of FAULTS) {
      if (J.id === 11) continue;
      const se = plant.clone();
      se.faults = se.faults.map(() => false);
      se.tripped = false;
      se.fs = { k1: 1, drift: 0, frozen: null, ou: 0 };
      const twin = new Twin(se);
      twin.thr = 1000000000;
      se.twin = twin;
      se.hooks = [(p, dt) => twin.step(p, dt)];
      await runAsync(se, 5 * MIN, 0.05);
      twin.resync(se);
      se.faults[J.id] = true;
      await runAsync(se, 0.75, 0.05, (j, X) => prog('sigProg', `F${J.id}: ${Math.round((j / X) * 100)} %`));
      R.push({ id: J.id, name: J.name, r: twin.rf.slice() });
    }
    res.sig = R;
    byId('sigBuild').disabled = false;
    prog('sigProg', `${R.length} signatures recorded at the current operating point.`);
    drawMonitor();
  });
  document.querySelectorAll('[data-mf]').forEach((el) =>
    el.addEventListener('click', () => {
      const J = +el.dataset.mf;
      if (J) {
        plant.setFault(J, true);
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
    const hist = plant.hist.filter((v) => v.t > plant.t - 1);
    const fn = (X) => X * 60;
    if (res.pca) {
      const X = hist.map((v) => ({ t: v.t, ...pcaScore(res.pca, featOf(v)) }));
      const pca = res.pca;
      drawChart(byId('pcPlot'), {
        title: 'PCA statistics, last hour (log scale: log₁₀)',
        xlab: 'min',
        series: [
          { pts: X.map((v) => [fn(v.t), Math.log10(v.T2 + 0.000001)]), color: '#c5050c', label: 'T²' },
          { pts: X.map((v) => [fn(v.t), Math.log10(v.Q + 0.000001)]), color: '#282728', label: 'Q (SPE)' },
        ],
        hlines: [
          { y: Math.log10(pca.T2lim), label: 'T² 99 %', color: '#c5050c' },
          { y: Math.log10(pca.Qlim), label: 'Q 99 %' },
        ],
        vlines: res.pcaT > plant.t - 1 ? [{ x: fn(res.pcaT), label: 'trained' }] : [],
      });
      const te = X.slice(-12);
      const ue = PCA_VARS.map((v, i) => te.reduce((acc, v) => acc + v.cQ[i], 0) / Math.max(1, te.length));
      drawChart(byId('pcCont'), {
        title: 'Contributions to Q, last 2 min (1 T, 2 T_K, 3 F, 4 Q̇_K, 5 c_B HPLC, 6 ĉ_A, 7 ĉ_B, 8 Δĉ_A0, 9 ΔT̂_0)',
        xlab: 'variable',
        xr: [0.4, 9.6],
        series: [{ pts: ue.map((v, i) => [i + 1, v]), bars: true, color: '#c5050c' }],
      });
    } else {
      drawChart(byId('pcPlot'), { series: [], empty: 'Train the PCA model on fault-free history first.' });
      drawChart(byId('pcCont'), { series: [] });
    }
    drawChart(byId('ekPlot'), {
      title: 'EKF: ĉ_B (red) vs true c_B (grey); Δĉ_A0 ×0.2 (orange) vs true offset ×0.2 (dashed)',
      xlab: 'min',
      series: [
        { pts: hist.map((v) => [fn(v.t), v.x[1]]), color: '#8e9297', width: 2.4 },
        { pts: hist.map((v) => [fn(v.t), v.ekf[1]]), color: '#c5050c' },
        { pts: hist.map((v) => [fn(v.t), 1 + 0.2 * v.ekf[4]]), color: '#e08a1e' },
        { pts: hist.map((v) => [fn(v.t), 1 + 0.2 * (v.cA0 - plant.feed.cA0)]), color: '#282728', dash: [4, 3] },
      ],
    });
    drawChart(byId('rsPlot'), {
      title: 'Twin residuals (normalised), last hour',
      xlab: 'min',
      series: RESIDUALS.map(([label], i) => ({ pts: hist.map((v) => [fn(v.t), v.res?.r[i]]), color: COLORS[i], label })),
      hlines: [
        { y: twin.thr, color: '#c5050c' },
        { y: -twin.thr, color: '#c5050c' },
      ],
    });
    const rf = twin.rf;
    const dist = Math.hypot(...rf);
    let j = '';
    if (res.sig) {
      j = `<table class="eqtable"><tr><th>Candidate</th><th>Fault</th><th>similarity</th><th>signature (T, T<sub>K</sub>, c<sub>B</sub>, Δc<sub>A0</sub>, ΔT<sub>0</sub>)</th></tr>${res.sig
        .map((v) => {
          const dist2 = Math.hypot(...v.r);
          return { ...v, c: dist2 > 0.000001 && dist > 0.000001 ? v.r.reduce((s, n, i) => s + n * rf[i], 0) / (dist2 * dist) : 0, mag: dist2 };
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
        j += `<div class="note">Hard to see with these residuals (signature below threshold): ${sig.join(', ')}. Feedback control and the EKF absorb them, which is itself a lesson: a fault that the controller hides from one signal shows up in another (inputs, economics).</div>`;
    }
    byId('mnRes').innerHTML =
      `<div class="kv"><div class="k">Live residual vector</div><div class="v">${rf.map((v) => fx(v, 2)).join(', ')} (|r| = ${fx(dist, 2)})</div><div class="k">Twin alarm</div><div class="v">${twin.alarm || 'none'}</div><div class="k">EKF feed offsets</div><div class="v">Δc<sub>A0</sub> ${fx(plant.ekf.x[4], 3)} mol/L (true ${fx(plant.exTrue().cA0 - plant.feed.cA0, 3)}) \xB7 ΔT<sub>0</sub> ${fx(plant.ekf.x[5], 2)} K (true ${fx(plant.exTrue().T0 - plant.feed.T0, 2)})</div></div>${dist < 0.8 && res.sig ? '<div class="note">Residuals are small: nothing to diagnose yet.</div>' : ''}${j}`;
  }
  const HIDDEN_KIN = {
      mult: { a1: 0.85, a2: 1, a3: 1.3, e1: 0, e2: 0, e3: 0 },
      temp: { a1: 0.85, a2: Math.exp(2500 / 385.15), a3: 1.3, e1: 0, e2: 2500, e3: 0 },
      strong: { a1: 1, a2: 1.4 * Math.exp(4000 / 385.15), a3: 1.5, e1: 0, e2: 4000, e3: 0 },
    },
    HY_MODELS = {
      phys: ['Textbook physics', '#8e9297', [5, 4]],
      gray: ['Gray-box (fitted k multipliers)', '#282728', null],
      nn: ['Neural network only', '#e08a1e', [2, 3]],
      hyb: ['Hybrid: gray-box + NN', '#c5050c', null],
    };
  const DT = 30 / 3600;
  const SCALE = [0.05, 0.02, 0.4, 0.4];
  const normIn = (D, J) => [(D[0] - 2.2) / 0.6, (D[1] - 1) / 0.1, (D[2] - 112) / 6, (D[3] - 110) / 6, (J[0] - 15) / 8, (J[1] + 2000) / 1500];
  const stepModel = (D, J, se) => {
    let q = D;
    for (let i = 0; i < 6; i++) q = rk4(q, J, DT / 6, se);
    return q;
  };
  async function campaign(kin, J, se, q, hours, X) {
    const W = new Reactor();
    W.truth.kin = kin;
    W.mode = 'manual';
    W.man = W.u.slice();
    const te = lcg(J);
    const ue = normalFrom(lcg(J + 99));
    const fe = [];
    let ge = 0;
    await runAsync(W, 0.1, 0.05);
    const n = Math.round(hours / DT);
    for (let i = 0; i < n; i++) {
      if ((ge -= DT) <= 0) {
        ge = (3 + 9 * te()) / 60;
        W.man = [se[0] + (se[1] - se[0]) * te(), q[0] + (q[1] - q[0]) * te()];
      }
      const x = W.x.slice(),
        ot = W.actual();
      W.advance(DT);
      fe.push({
        t: W.t,
        x: x.map((v, i) => v + [0.005, 0.003, 0.05, 0.05][i] * ue()),
        u: ot.slice(),
        xn: W.x.map((v, i) => v + [0.005, 0.003, 0.05, 0.05][i] * ue()),
      });
      if (i % 30 === 29) {
        prog('hyProg', `${X}: ${Math.round(((i + 1) / n) * 100)} %`);
        await yieldNow();
      }
    }
    return fe;
  }
  function fitGrayBox(D) {
    let J = [0, 0, 0];
    const fn = (j) => ({ kin: { a1: Math.exp(j[0]), a2: Math.exp(j[1]), a3: Math.exp(j[2]), e1: 0, e2: 0, e3: 0 } });
    const fn2 = (j) => {
      const X = [];
      for (const W of D) {
        const te = stepModel(W.x, W.u, fn(j));
        for (let i = 0; i < 3; i++) X.push((W.xn[i] - te[i]) / SCALE[i]);
      }
      return X;
    };
    for (let i = 0; i < 8; i++) {
      const X = fn2(J);
      const B = J.map((v, i) => {
        const ot = J.slice();
        ot[i] += 0.0001;
        return fn2(ot).map((v, i) => -(v - X[i]) / 0.0001);
      });
      const te = [0, 1, 2].map((v) => [0, 1, 2].map((i) => B[v].reduce((x, s, j) => x + s * B[i][j], 0) + (v === i ? 0.000001 : 0)));
      const ue = [0, 1, 2].map((v) => B[v].reduce((s, n, i) => s + n * X[i], 0)),
        fn = (Me) =>
          Me[0][0] * (Me[1][1] * Me[2][2] - Me[1][2] * Me[2][1]) -
          Me[0][1] * (Me[1][0] * Me[2][2] - Me[1][2] * Me[2][0]) +
          Me[0][2] * (Me[1][0] * Me[2][1] - Me[1][1] * Me[2][0]);
      const ge = fn(te),
        Pe = [0, 1, 2].map((v) => fn(te.map((v2, i) => v2.map((v2, j) => (j === v ? ue[i] : v2)))) / ge);
      J = J.map((v, i) => v + Math.max(-1, Math.min(1, Pe[i])));
      if (Math.hypot(...Pe) < 0.00001) break;
    }
    return fn(J);
  }
  async function trainNN(D, J, se, q) {
    const j = new MLP(D[0].length, se, J[0].length, 5);
    const X = D.map((v, i) => i);
    let rng = lcg(3),
      te = 0;
    for (let i = 0; i < 220; i++) {
      for (let c = X.length - 1; c > 0; c--) {
        const piv = Math.floor(rng() * (c + 1));
        [X[c], X[piv]] = [X[piv], X[c]];
      }
      te = 0;
      for (let i = 0; i < X.length; i += 32) {
        const ge = X.slice(i, i + 32).map((v) => [D[v], J[v]]);
        te += j.trainBatch(ge, 0.004) * ge.length;
      }
      te /= X.length;
      if (i % 20 === 19) {
        prog('hyProg', `${q}: epoch ${i + 1}/220, loss ${fx(te, 4)}`);
        await yieldNow();
      }
    }
    return { net: j, loss: te };
  }
  const clampState = (D) => [
    Math.min(6, Math.max(0, D[0])),
    Math.min(3, Math.max(0, D[1])),
    Math.min(170, Math.max(60, D[2])),
    Math.min(170, Math.max(60, D[3])),
  ];
  byId('hyRun').addEventListener('click', async () => {
    byId('hyRun').disabled = true;
    const D = HIDDEN_KIN[byId('hyKin').value];
    const J = +byId('hyD').value,
      value = byId('hyTest').value;
    const q = +byId('hyNh').value;
    const j = await campaign(D, 11, [6, 22], [-4500, -800], J, 'Training campaign');
    const X =
      value === 'hot'
        ? await campaign(D, 23, [14, 32], [-1500, 0], 1, 'Test campaign')
        : await campaign(D, 23, [6, 22], [-4500, -800], 1, 'Test campaign');
    prog('hyProg', 'Fitting gray-box multipliers…');
    await yieldNow();
    const W = fitGrayBox(j);
    const te = j.map((v) => normIn(v.x, v.u));
    const ue = j.map((v) => v.xn.map((v2, i) => (v2 - v.x[i]) / SCALE[i] / 4)),
      fe = j.map((v) => {
        const Se = stepModel(v.x, v.u, W);
        return v.xn.map((v, i) => (v - Se[i]) / SCALE[i]);
      }),
      ge = await trainNN(te, ue, q, 'Neural network (black box)');
    const Pe = await trainNN(te, fe, q, 'Neural network (residual)');
    const Me = {
      phys: (he, Se) => stepModel(he, Se, {}),
      gray: (he, Se) => stepModel(he, Se, W),
      nn: (he, Se) => {
        const y = ge.net.fwd(normIn(he, Se)).y;
        return he.map((v, i) => v + y[i] * SCALE[i] * 4);
      },
      hyb: (he, Se) => {
        const Ye = stepModel(he, Se, W),
          v = Pe.net.fwd(normIn(he, Se)).y;
        return Ye.map((acc, i) => acc + v[i] * SCALE[i]);
      },
    };
    const O = {};
    const ot = {};
    const qe = {};
    for (const he in Me) {
      let x = X[0].x.slice();
      const Ye = [];
      for (const Le of X) {
        Ye.push(x);
        x = clampState(Me[he](x, Le.u));
      }
      O[he] = Ye;
      ot[he] = Math.sqrt(Ye.reduce((acc, v, i) => acc + (v[1] - X[i].x[1]) ** 2, 0) / Ye.length);
      qe[he] = Math.sqrt(Ye.reduce((acc, v, i) => acc + (v[2] - X[i].x[2]) ** 2, 0) / Ye.length);
    }
    res.hy = { tr: j, te: X, preds: O, rmse: ot, rmseT: qe, gx: W, kin: D, lb: ge.loss, lr: Pe.loss, test: value };
    prog('hyProg', 'Done.');
    byId('hyRun').disabled = false;
    drawHybrid();
  });
  function drawHybrid() {
    const hy = res.hy;
    if (!hy) {
      drawChart(byId('hyP1'), { series: [], empty: 'Run the campaign to compare the four models.' });
      drawChart(byId('hyP2'), { series: [] });
      drawChart(byId('hyP3'), { series: [] });
      byId('hyRes').innerHTML = '';
      return;
    }
    const t = hy.te[0].t,
      fn = (W) => (W - t) * 60;
    drawChart(byId('hyP1'), {
      title: 'c_B on the unseen test run (mol/L), each model simulated from the inputs alone',
      xlab: 'min',
      series: [
        { pts: hy.te.map((v) => [fn(v.t), v.x[1]]), color: '#28272866', dots: true, r: 1.3, label: 'measured' },
        ...Object.entries(HY_MODELS).map(([W, [label, color, dash]]) => ({
          pts: hy.preds[W].map((v, i) => [fn(hy.te[i].t), v[1]]),
          color,
          dash,
          width: W === 'hyb' ? 2.4 : 1.6,
          label,
        })),
      ],
    });
    drawChart(byId('hyP2'), {
      title: 'Reactor temperature on the test run (°C)',
      xlab: 'min',
      series: [
        { pts: hy.te.map((v) => [fn(v.t), v.x[2]]), color: '#28272866', dots: true, r: 1.3 },
        ...Object.entries(HY_MODELS).map(([W, [, color, dash]]) => ({ pts: hy.preds[W].map((v, i) => [fn(hy.te[i].t), v[2]]), color, dash })),
      ],
    });
    drawChart(byId('hyP3'), {
      title: 'Inputs: training (grey) and test (red) — D (h⁻¹) against T (°C) visited',
      xlab: 'T (°C)',
      series: [
        { pts: hy.tr.map((v) => [v.x[2], v.u[0]]), color: '#8e929788', dots: true, r: 1.4, label: 'training' },
        { pts: hy.te.map((v) => [v.x[2], v.u[0]]), color: '#c5050c', dots: true, r: 1.6, label: 'test' },
      ],
    });
    const kin = hy.gx.kin;
    const j = Object.keys(hy.rmse).reduce((acc, v) => (hy.rmse[v] < hy.rmse[acc] ? v : acc));
    const fn2 = (W) => (hy.kin.a2 * Math.exp(-(PAR.E2 + hy.kin.e2) / (W + 273.15))) / Math.exp(-PAR.E2 / (W + 273.15));
    byId('hyRes').innerHTML = `<table class="eqtable"><tr><th>Model</th><th>RMSE c<sub>B</sub> (mol/L)</th><th>RMSE T (K)</th></tr>${Object.entries(
      HY_MODELS,
    )
      .map(([W, [te]]) => `<tr${W === j ? ' class="best"' : ''}><td>${te}</td><td>${fx(hy.rmse[W], 4)}</td><td>${fx(hy.rmseT[W], 3)}</td></tr>`)
      .join('')}</table>
      <div class="kv"><div class="k">Fitted multipliers k₁ \xB7 k₂ \xB7 k₃</div><div class="v">${fx(kin.a1, 3)} \xB7 ${fx(kin.a2, 3)} \xB7 ${fx(kin.a3, 3)}</div><div class="k">True plant k₁ \xB7 k₂ (at 105 / 120 \xB0C) \xB7 k₃</div><div class="v">${fx(hy.kin.a1, 2)} \xB7 ${fx(fn2(105), 2)} / ${fx(fn2(120), 2)} \xB7 ${fx(hy.kin.a3, 2)}</div><div class="k">NN training loss (black box / residual)</div><div class="v">${fx(hy.lb, 4)} / ${fx(hy.lr, 4)}</div></div>
      <div class="note">Best on this test: <b>${HY_MODELS[j][0]}</b>. Constant multipliers capture a catalyst that is uniformly more or less active, but not a different activation energy: the true k₂ multiplier changes with temperature, so the gray-box is right on average and wrong at the extremes. The hybrid adds a small network trained only on what the gray-box still misses, so it keeps the physics (mass and energy balances) when it extrapolates. The black-box network has to learn the balances too, and tends to drift when the test leaves the training region${hy.test === 'hot' ? (hy.rmse.nn > 1.5 * hy.rmse.hyb ? ' — as it does here' : ' (here it held up; try the Strong kinetics or a shorter campaign)') : ' (choose the hotter test conditions to see this)'}.</div>`;
  }
  return {
    draw(D) {
      if (D === 'ident') drawIdent();
      if (D === 'ctl') drawCompare();
      if (D === 'rto') drawMap();
      if (D === 'monitor') drawMonitor();
      if (D === 'hybrid') drawHybrid();
    },
    tick(D) {
      if (D === 'monitor') {
        const now = performance.now();
        if (now - (res.mt || 0) > 1500) {
          res.mt = now;
          drawMonitor();
        }
      }
    },
  };
}

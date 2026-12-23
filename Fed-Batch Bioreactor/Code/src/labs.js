// Fed-batch penicillin digital twin · labs.js
// The five labs: loop tuning, feeding strategies, batch optimization and run-to-run, batch monitoring (MPCA), hybrid modelling.
import { jacobiEig } from './linalg.js';
import { LIM, RECIPE, kinetics, PAR, interpolate, FAULTS } from './model.js';
import { Fermenter } from './plant.js';
import { Twin, RESIDUALS } from './twin.js';
import { drawChart } from './chart.js';
import { fitFOPDT, fopdtCurve, MLP } from './labtools.js';

const byId = (id) => document.getElementById(id);
const fx = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
const COLORS = ['#c5050c', '#282728', '#e08a1e', '#5f8fae', '#8e9297', '#9b0000'];
function lcg(n) {
  let e = n >>> 0 || 1;
  return () => {
    e = (e * 1664525 + 1013904223) >>> 0;
    return e / 4294967296;
  };
}

// run a batch to harvest without blocking the page
async function runBatch(n, e, t = 10) {
  let i = 0;
  for (; !n.done;) {
    n.advance(Math.min(t, n.tEnd - n.t + 1e-9));
    if (e) e(n.t / n.tEnd);
    if (++i % 2 === 0) await yieldNow();
  }
  return n;
}

// a new batch with the settings of the live plant
function batchLike(n, e, t = {}) {
  const i = new Fermenter(e);
  i.var = t.var ?? n.var;
  for (const r of ['recipe', 'scale', 'sp', 'pi', 'price', 'optRecipe', 'doGuard', 'paaCtl', 'tEnd']) i[r] = structuredClone(n[r]);
  i.truth = structuredClone(t.truth ?? n.truth);
  i.noEKF = t.noEKF ?? false;
  i.newBatch(e);
  if (t.mode) i.mode = t.mode;
  return i;
}

// SIMC PI settings from a FOPDT model
const simc = (K, tau, th, ratio) => {
  const tc = ratio * Math.max(th, 0.1 * tau);
  return { kc: tau / (Math.abs(K) * (tc + th)), ti: Math.min(tau, 4 * (tc + th)) };
};

// chi-square quantile (Wilson-Hilferty)
const chi2lim = (dof, z = 2.326) => dof * (1 - 2 / (9 * dof) + z * Math.sqrt(2 / (9 * dof))) ** 3;

// builds the Labs workspace; every experiment runs on clones of the live plant and only the Apply buttons change it
export function initLabs(n) {
  const { plant, twin, markEvent, renderCtl, syncFaults } = n;
  const res = {};
  const prog = (id, txt) => {
    const ee = byId(id);
    if (ee) ee.textContent = txt;
  };
  byId('labBody').innerHTML = `
  <div class="tabpage" data-group="lab" data-page="ident"><div class="labgrid"><div class="lctl">
    <p class="hint">Open-loop step test on a copy of the batch at a chosen time, a FOPDT fit and SIMC PI settings. Batch processes never sit at steady state, so the "step response" rides on a drifting baseline and the gains change as the culture grows.</p>
    <label>Loop<select id="idLoop"><option value="T">Temperature ← cooling water</option><option value="pH">pH ← base</option><option value="DO">DO ← agitation (open loop, information only)</option></select></label>
    <label>Batch time for the test <output id="o_idT">80</output> h<input type="range" id="idT" min="20" max="200" step="10" value="80"></label>
    <label class="row"><input type="checkbox" id="idLive"> <span>Use the live batch state instead</span></label>
    <label>Step size <output id="o_idDu"></output> <span id="idUnit"></span><input type="range" id="idDu"></label>
    <label>Record for <output id="o_idH">2.0</output> h<input type="range" id="idH" min="0.5" max="6" step="0.5" value="2"></label>
    <button class="primary wide" id="idRun">Run step test</button><div class="prog" id="idProg"></div>
    <label>Closed-loop speed τ<sub>c</sub>/θ <output id="o_idTc">1.5</output><input type="range" id="idTc" min="0.5" max="5" step="0.1" value="1.5"></label>
    <button class="wide" id="idApply" disabled>Apply SIMC tuning to the live loop</button>
  </div><div class="lfig"><canvas id="idPlot" class="fig1"></canvas><div id="idRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="ctl" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Whole batches, inoculum to harvest, under each sugar-feeding strategy. Every run uses the same batch seed, so differences come from the strategy alone.</p>
    <label>Scenario<select id="ccSc"><option value="nom">Nominal batch</option><option value="F1">Aeration blower degraded at 80 h (F1)</option><option value="F2">Back-pressure lost at 100 h (F2)</option><option value="F12">Dilute sugar feed from the start (F12)</option><option value="F11">Culture degeneration from 60 h (F11)</option><option value="F8">Contamination at 120 h (F8)</option></select></label>
    <h4>Strategies</h4>
    <label class="row"><input type="checkbox" data-cc="recipe" checked> <span>Recipe</span></label>
    <label class="row"><input type="checkbox" data-cc="dostat" checked> <span>DO-stat</span></label>
    <label class="row"><input type="checkbox" data-cc="mu" checked> <span>\xB5-control (soft sensor)</span></label>
    <label class="row"><input type="checkbox" data-cc="sctrl" checked> <span>Sugar control (Raman)</span></label>
    <label class="row"><input type="checkbox" data-cc="opt" id="ccOpt" disabled> <span>Optimized recipe (run Batch optimization first)</span></label>
    <label class="row"><input type="checkbox" id="ccPaa"> <span>PAA feedback on for every run</span></label>
    <button class="primary wide" id="ccRun">Run batches</button><div class="prog" id="ccProg"></div>
  </div><div class="lfig"><canvas id="ccP1" class="fig2"></canvas><canvas id="ccP2" class="fig3"></canvas><canvas id="ccP3" class="fig3"></canvas><div id="ccRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="opt" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Dynamic optimization of the batch recipe on the nominal model: sugar feed in the growth phase, a switch time, a linear production-phase profile, the PAA multiplier and the harvest time. Pattern search maximises the batch margin with a penalty on DO below ${LIM.DOcrit} %. Then run-to-run: run a plant batch (hidden mismatch, batch-to-batch noise off for clarity), re-fit \xB5 and q<sub>P</sub> multipliers to its offline assays, and re-optimize.</p>
    <label>Objective<select id="opObj"><option value="profit">Batch margin (k€)</option><option value="rate">Margin per hour of vessel time (incl. 20 h turnaround)</option><option value="kg">Penicillin produced (kg)</option></select></label>
    <label>Hidden plant–model mismatch<select id="opMis"><option value="none">None</option><option value="slow" selected>Plant grows 10 % faster, produces 15 % less</option><option value="paa">Plant more PAA-sensitive (toxicity at 3 g/L)</option></select></label>
    <label>Evaluations per optimization <output id="o_opN">30</output><input type="range" id="opN" min="12" max="60" step="6" value="30"></label>
    <button class="primary wide" id="opRun">Optimize on the model</button>
    <button class="wide" id="opR2R" disabled>Run-to-run: 3 plant batches with model update</button><div class="prog" id="opProg"></div>
    <button class="wide" id="opApply" disabled>Apply optimized recipe to the live plant</button>
  </div><div class="lfig"><canvas id="opP1" class="fig2"></canvas><canvas id="opP2" class="fig3"></canvas><canvas id="opP3" class="fig3"></canvas><div id="opRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="monitor" hidden><div class="labgrid"><div class="lctl">
    <h4>Multiway PCA (Nomikos &amp; MacGregor)</h4>
    <p class="hint">Batch-wise unfolding of 9 online variables on an hourly grid (DO, OUR, CER, T, pH, sugar feed, cooling water, base, volume). The live batch is projected onto the model with the data available so far (missing future handled by projection), giving T\xB2 and SPE against batch time, and principal-component regression predicts the final penicillin.</p>
    <label>Reference batches <output id="o_mpN">15</output><input type="range" id="mpN" min="8" max="30" step="1" value="15"></label>
    <button class="primary wide" id="mpGen">Simulate reference batches and train</button>
    <button class="wide" id="mpLib">Train on completed fault-free live batches</button><div class="prog" id="mpProg"></div>
    <h4>Twin-residual diagnosis</h4>
    <p class="hint">Simulates each fault for 24 h from the live state on copies, each with its own twin, then ranks the live residuals by cosine similarity.</p>
    <button class="wide" id="sigBuild">Build fault-signature library</button><div class="prog" id="sigProg"></div>
    <h4>Inject</h4>
    <div class="presets"><button data-mf="1">F1 aeration</button><button data-mf="3">F3 sugar pump</button><button data-mf="7">F7 DO probe</button><button data-mf="8">F8 contamination</button><button data-mf="11">F11 degeneration</button><button data-mf="0">Clear faults</button></div>
  </div><div class="lfig"><canvas id="mpT2" class="fig3"></canvas><canvas id="mpSPE" class="fig3"></canvas><canvas id="mpQ" class="fig3"></canvas><canvas id="mpC" class="fig3"></canvas><canvas id="rsPlot" class="fig3"></canvas><div id="mnRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="hybrid" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Historical batches with different recipes, offline assays every 12 h. The "real" culture loses productivity with age (hyphal differentiation) and is more PAA-sensitive than the textbook model. Four models predict the penicillin trajectory of an unseen batch from its recorded inputs: textbook kinetics, gray-box (q<sub>P</sub> multiplier and PAA-toxicity constant fitted by Gauss–Newton), a neural network alone (12-h steps), and a serial hybrid: mass balances with q<sub>P</sub> from a neural network of batch age, PAA and DO.</p>
    <label>Training batches <output id="o_hyN">6</output><input type="range" id="hyN" min="3" max="10" step="1" value="6"></label>
    <label>Test batch recipe<select id="hyTest"><option value="in">Within the training range</option><option value="out">High PAA, lean sugar (extrapolation)</option></select></label>
    <label>Neural net hidden units <output id="o_hyNh">8</output><input type="range" id="hyNh" min="4" max="16" step="2" value="8"></label>
    <button class="primary wide" id="hyRun">Generate history, fit and validate</button><div class="prog" id="hyProg"></div>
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
  const ID_LOOPS = {
    T: { k: 'Fc', du: [-20000, 20000, 1000, 8000], unit: 'L/h of cooling water', y: (P) => P.meas.T, yl: 'T (°C)', H: 2 },
    pH: { k: 'Fb', du: [-8, 8, 0.5, 3], unit: 'L/h of base', y: (P) => P.meas.pH, yl: 'pH', H: 1 },
    DO: { k: 'N', du: [-20, 20, 1, 8], unit: 'rpm', y: (P) => P.meas.DO, yl: 'DO (%)', H: 1 },
  };
  const syncLoop = () => {
    const D = ID_LOOPS[byId('idLoop').value];
    const idDuEl = byId('idDu');
    idDuEl.min = D.du[0];
    idDuEl.max = D.du[1];
    idDuEl.step = D.du[2];
    idDuEl.value = D.du[3];
    byId('idUnit').textContent = D.unit;
    byId('idH').value = D.H;
    idDuEl.dispatchEvent(new Event('input'));
    byId('idH').dispatchEvent(new Event('input'));
  };
  byId('idLoop').addEventListener('change', syncLoop);
  syncLoop();
  byId('idRun').addEventListener('click', async () => {
    const value = byId('idLoop').value;
    const q = ID_LOOPS[value];
    const ee = +byId('idDu').value;
    const F = +byId('idH').value;
    if (!ee) return;
    byId('idRun').disabled = true;
    let N;
    if (byId('idLive').checked && !plant.done) {
      N = plant.clone();
      N.hooks = [];
    } else {
      N = batchLike(plant, plant.seed, { noEKF: true });
      const Ue = +byId('idT').value;
      for (; N.t < Ue - 1e-9;) {
        N.advance(Math.min(10, Ue - N.t));
        prog('idProg', `Running the batch to ${Ue} h… ${Math.round((N.t / Ue) * 100)} %`);
        await yieldNow();
      }
    }
    N.control(0.02);
    const Y = N.u[q.k];
    N.ovr = { [q.k]: Y };
    const K = [];
    const pe = [];
    const t = N.t;
    let Se = 0.25;
    for (let i = 0; i < 25; i++) {
      N.advance(0.01);
      K.push(N.t - t);
      pe.push(q.y(N));
    }
    N.ovr[q.k] = Y + ee;
    const Fe = Math.round(F / 0.02);
    for (let i = 0; i < Fe; i++) {
      N.advance(0.02);
      K.push(N.t - t);
      pe.push(q.y(N));
    }
    const De = fitFOPDT(K, pe, Se, ee);
    res.id = { lp: value, ts: K, ys: pe, f: De, du: ee, pre: Se, t, unit: q.unit, yl: q.yl };
    prog(
      'idProg',
      `Done at ${fx(t, 0)} h: K = ${De.K.toExponential(2)}, τ = ${fx(De.tau * 60, 1)} min, θ = ${fx(De.th * 60, 1)} min, R\xB2 = ${fx(De.r2, 3)}`,
    );
    byId('idRun').disabled = false;
    byId('idApply').disabled = value === 'DO' || De.r2 < 0.6;
    drawIdent();
  });
  byId('idTc').addEventListener('input', drawIdent);
  byId('idApply').addEventListener('click', () => {
    const id = res.id;
    if (!id) return;
    const q = simc(id.f.K, id.f.tau, id.f.th, +byId('idTc').value);
    plant.pi[id.lp].kc = +q.kc.toPrecision(3);
    plant.pi[id.lp].ti = +q.ti.toPrecision(3);
    plant.log(`SIMC tuning applied to the ${id.lp} loop: Kc = ${plant.pi[id.lp].kc}, τI = ${plant.pi[id.lp].ti} h`, 'sp');
    renderCtl();
    markEvent();
  });
  function drawIdent() {
    const id = res.id;
    if (!id) {
      drawChart(byId('idPlot'), { series: [], empty: 'Run a step test to see the response and the FOPDT fit.' });
      byId('idRes').innerHTML = '';
      return;
    }
    const fn = (N) => N * 60;
    drawChart(byId('idPlot'), {
      title: `${id.yl} after a step of ${id.du} ${id.unit} at ${fx(id.t, 0)} h of the batch`,
      xlab: 'min',
      vlines: [{ x: fn(id.pre), label: 'step' }],
      series: [
        { pts: id.ts.map((v, i) => [fn(v), id.ys[i]]), color: '#28272899', dots: true, r: 1.4, label: 'measured' },
        { pts: fopdtCurve(id.f, id.ts, id.pre, id.du).map(([N, Y]) => [fn(N), Y]), color: '#c5050c', width: 2.2, label: 'FOPDT fit' },
      ],
    });
    const ee = simc(id.f.K, id.f.tau, id.f.th, +byId('idTc').value);
    const F = plant.pi[id.lp];
    byId('idRes').innerHTML =
      `<div class="kv"><div class="k">Gain K</div><div class="v">${id.f.K.toExponential(3)} per ${id.unit.split(' of')[0]}</div><div class="k">τ \xB7 θ</div><div class="v">${fx(id.f.tau * 60, 1)} \xB7 ${fx(id.f.th * 60, 1)} min</div><div class="k">Fit R\xB2</div><div class="v">${fx(id.f.r2, 3)}</div></div>
      ${id.lp !== 'DO' ? `<table class="eqtable"><tr><th>Tuning</th><th>K<sub>c</sub></th><th>τ<sub>I</sub> (h)</th></tr><tr><td>Current live loop</td><td>${F.kc}</td><td>${F.ti}</td></tr><tr><td>SIMC, τ<sub>c</sub> = ${fx(+byId('idTc').value, 1)}\xB7max(θ, 0.1τ)</td><td>${fx(ee.kc, ee.kc > 100 ? 0 : 2)}</td><td>${fx(ee.ti, 3)}</td></tr></table>` : ''}
      <div class="note">${{ T: 'The thermal time constant grows with the broth volume, and the heat load grows with respiration, so a temperature loop tuned early in the batch is slower than needed late in the batch. Repeat the test at 30 h and 200 h.', pH: 'The pH responds almost as an integrator to base addition (acid is produced continuously by respiration), so the FOPDT fit is approximate and a long record shows a ramp.', DO: 'The DO response to agitation is fast but its gain changes strongly along the batch: early, oxygen demand is small and DO sits near saturation; late, the broth is viscous and DO is sensitive. That is why DO is usually manipulated through the sugar feed (DO-stat) rather than agitation alone.' }[id.lp]}</div>`;
  }
  const CC_MODES = {
    recipe: ['Recipe', COLORS[1], null],
    dostat: ['DO-stat', COLORS[2], [6, 3]],
    mu: ['µ-control', COLORS[3], null],
    sctrl: ['Sugar control', COLORS[0], null],
    opt: ['Optimized recipe', COLORS[5], [2, 2]],
  };
  const CC_FAULTS = { F1: [1, 80], F2: [2, 100], F12: [12, 0], F11: [11, 60], F8: [8, 120] };
  byId('ccRun').addEventListener('click', async () => {
    const D = [...document.querySelectorAll('[data-cc]:checked')].map((v) => v.dataset.cc);
    if (!D.length) return;
    const value = byId('ccSc').value;
    const q = [];
    byId('ccRun').disabled = true;
    for (const [F, N] of D.entries()) {
      const Y = batchLike(plant, plant.seed, { mode: N });
      Y.paaCtl = byId('ccPaa').checked;
      Y.tEnd = N === 'opt' && plant.optRecipe?.tEnd ? plant.optRecipe.tEnd : plant.tEnd;
      const K = CC_FAULTS[value];
      let pe = 1000000000;
      let ge = 0;
      for (; !Y.done;) {
        if (K && !Y.faults[K[0]] && Y.t >= K[1]) Y.faults[K[0]] = true;
        Y.advance(Math.min(5, Y.tEnd - Y.t + 1e-9));
        if (Y.t > 30) {
          pe = Math.min(pe, Y.aux.DO);
          if (Y.aux.DO < LIM.DOcrit) ge += 5;
        }
        prog('ccProg', `${CC_MODES[N][0]} (${F + 1}/${D.length}): ${Math.round((Y.t / Y.tEnd) * 100)} %`);
        await yieldNow();
      }
      const Se = Y.econ();
      q.push({
        k: N,
        hs: Y.hist.filter((v, i) => i % 5 === 0).map((v) => ({ t: v.t, P: v.x[2], DO: v.DO, Fs: v.u.Fs, S: v.x[1] })),
        titer: Y.x[2],
        kg: Se.Ptot,
        sugar: Y.acc.sugar,
        yield: Se.yield,
        profit: Se.profit,
        dmin: pe,
        tLow: ge,
      });
    }
    res.cc = { res: q, sc: value };
    prog('ccProg', 'Done.');
    byId('ccRun').disabled = false;
    drawCompare();
  });
  function drawCompare() {
    byId('ccOpt').disabled = !plant.optRecipe;
    const cc = res.cc;
    if (!cc) {
      drawChart(byId('ccP1'), { series: [], empty: 'Choose strategies and run whole batches.' });
      drawChart(byId('ccP2'), { series: [] });
      drawChart(byId('ccP3'), { series: [] });
      byId('ccRes').innerHTML = '';
      return;
    }
    const fn = (F) =>
      cc.res.map((run) => ({ pts: run.hs.map((v) => [v.t, F(v)]), color: CC_MODES[run.k][1], dash: CC_MODES[run.k][2], label: CC_MODES[run.k][0] }));
    drawChart(byId('ccP1'), { title: 'Penicillin titer (g/L)', xlab: 'batch time (h)', series: fn((F) => F.P) });
    drawChart(byId('ccP2'), {
      title: 'Dissolved oxygen (%) — dashed: critical level',
      xlab: 'h',
      series: fn((F) => F.DO),
      hlines: [{ y: LIM.DOcrit, color: '#c5050c' }],
    });
    drawChart(byId('ccP3'), { title: 'Sugar feed (L/h)', xlab: 'h', series: fn((F) => F.Fs) });
    const ee = cc.res.reduce((acc, v) => (v.profit > acc.profit ? v : acc));
    byId('ccRes').innerHTML =
      `<table class="eqtable"><tr><th>Strategy</th><th>final titer (g/L)</th><th>penicillin (kg)</th><th>sugar (t)</th><th>yield (%)</th><th>min DO (%)</th><th>h below ${LIM.DOcrit} %</th><th>margin (k€)</th></tr>${cc.res.map((re) => `<tr${re === ee ? ' class="best"' : ''}><td>${CC_MODES[re.k][0]}</td><td>${fx(re.titer, 1)}</td><td>${fx(re.kg, 0)}</td><td>${fx(re.sugar / 1000, 1)}</td><td>${fx(re.yield * 100, 1)}</td><td>${fx(re.dmin, 0)}</td><td>${fx(re.tLow, 0)}</td><td>${fx(re.profit / 1000, 1)}</td></tr>`).join('')}</table>
      <div class="note">${{ nom: 'In a nominal batch a well-made recipe is hard to beat: the differences are a few percent. Feedback strategies earn their keep when something changes. Try the fault scenarios, and tick PAA feedback: precursor management is worth more than any sugar strategy here.', F1: 'Less air means less oxygen transfer. The recipe keeps feeding as if nothing happened; DO-stat and the DO guard throttle the sugar to what the culture can respire.', F2: 'Losing back-pressure halves oxygen solubility. Strategies that watch DO protect the culture; the recipe drives it into oxygen limitation, sugar accumulates and synthesis collapses.', F12: 'A dilute feed delivers less sugar per litre. Feedback strategies (sugar control, µ-control via the soft sensor) compensate by pumping more; the recipe under-feeds.', F11: 'Lower productivity cannot be fixed by feeding, but strategies that feed less sugar waste less.', F8: 'Contamination consumes sugar and oxygen. Watch the RQ and the twin residuals in the Monitoring lab.' }[cc.sc]}</div>`;
  }
  const MISMATCH = { none: {}, slow: { mu: 1.1, qp: 0.85 }, paa: { paaTox: 3 } },
    REC0 = { F1: 120, t1: 55, F2: 95, F3: 115, paa: 1, tEnd: 230 };
  const REC_LO = { F1: 60, t1: 35, F2: 50, F3: 50, paa: 0.4, tEnd: 150 },
    REC_HI = { F1: 180, t1: 110, F2: 170, F3: 200, paa: 1.8, tEnd: 300 },
    REC_STEP = { F1: 20, t1: 10, F2: 15, F3: 20, paa: 0.25, tEnd: 20 },
    recipeOf = (P) => ({
      Fs: [
        [0, 8],
        [10, 20],
        [20, 45],
        [30, P.F1 * 0.7],
        [40, P.F1],
        [P.t1, P.F1],
        [P.t1 + 10, P.F2],
        [Math.max(P.tEnd, P.t1 + 20), P.F3],
      ],
      Fpaa: RECIPE.Fpaa.map(([q, ee]) => [q, ee * P.paa]),
      tEnd: P.tEnd,
    });
  function runRecipe(P, q = {}, ee = false, F = 777) {
    const N = batchLike(plant, F, { var: false, noEKF: true, truth: { k: ee ? MISMATCH[byId('opMis').value] : q }, mode: 'opt' });
    N.optRecipe = recipeOf(P);
    N.tEnd = P.tEnd;
    N.scale = { Fs: 1, Fpaa: 1, Fg: 1, N: 1, Pg: 1 };
    let Y = 0;
    for (; !N.done;) {
      N.advance(Math.min(10, N.tEnd - N.t + 1e-9));
      if (N.t > 30 && N.aux.DO < LIM.DOcrit) Y += (LIM.DOcrit - N.aux.DO) * 10;
    }
    const K = N.econ();
    const value = byId('opObj').value;
    return {
      J: (value === 'profit' ? K.profit / 1000 : value === 'rate' ? (K.profit / 1000 / (N.t + 20)) * 250 : K.Ptot) - Y * (value === 'kg' ? 1 : 0.01),
      e: K,
      q: N,
    };
  }
  async function patternSearch(P, q) {
    let ee = { ...(res.op?.z || REC0) };
    let F = runRecipe(ee, P);
    const N = { ...REC_STEP };
    let Y = 1;
    const K = +byId('opN').value;
    const pe = [{ n: Y, J: F.J }];
    for (; Y < K;) {
      let ge = false;
      for (const Se of Object.keys(REC0)) {
        for (const Fe of [1, -1]) {
          if (Y >= K) break;
          const De = { ...ee, [Se]: Math.min(REC_HI[Se], Math.max(REC_LO[Se], ee[Se] + Fe * N[Se])) };
          if (De[Se] === ee[Se]) continue;
          const Ue = runRecipe(De, P);
          Y++;
          pe.push({ n: Y, J: Math.max(Ue.J, F.J) });
          prog('opProg', `${q}: evaluation ${Y}/${K}, best ${fx(Math.max(Ue.J, F.J), 1)}`);
          await yieldNow();
          if (Ue.J > F.J) {
            F = Ue;
            ee = De;
            ge = true;
            break;
          }
        }
      }
      if (!ge) {
        for (const Se in N) N[Se] /= 2;
        if (N.F1 < 2) break;
      }
    }
    return { z: ee, best: F, path: pe };
  }
  function fitMultipliers(P) {
    const hist = P.hist;
    if (hist.filter((v) => v.off).length < 3) return { mu: 1, qp: 1 };
    const fn = (Y) => {
      let [K, pe, ge, Se] = [hist[0].x[0], hist[0].x[1], 0, hist[0].x[3]];
      const Fe = [];
      let De = 0;
      for (let i = 1; i < hist.length; i++) {
        const B = hist[i - 1];
        const ht = hist[i].t - B.t;
        const Ze = B.m.V * 1000;
        const uc = B.uc;
        const re = (uc.Fs + uc.Fpaa + uc.Fb + uc.Fa) / Ze;
        const Me = Math.ceil(ht / 0.02);
        for (let i = 0; i < Me; i++) {
          const R = kinetics(K, pe, Se, B.m.T, B.m.pH, B.m.DO, { mu: Y[0], qp: Y[1] });
          const M = ht / Me;
          K += M * ((R.mu - R.kd) * K - re * K);
          pe = Math.max(0, pe + M * (-R.sig * K + (uc.Fs * PAR.Sf) / Ze - re * pe));
          ge += M * (R.qp * K - PAR.kh * ge - re * ge);
          Se = Math.max(0, Se + M * ((uc.Fpaa * PAR.Cpaa) / Ze - PAR.Ypaa * R.qp * K - re * Se));
        }
        if (hist[i].off) Fe.push([K - hist[i].off.X, (ge - hist[i].off.P) * 2]);
      }
      return Fe.flat();
    };
    let N = [1, 1];
    for (let i = 0; i < 6; i++) {
      const x = fn(N);
      const a = [0, 1].map((v) => {
        const B = N.slice();
        B[v] += 0.01;
        return fn(B).map((v, i) => (v - x[i]) / 0.01);
      });
      const B = [
        [0, 0],
        [0, 0],
      ];
      const q = [0, 0];
      for (let j = 0; j < x.length; j++)
        for (let i = 0; i < 2; i++) {
          q[i] -= a[i][j] * x[j];
          for (let p = 0; p < 2; p++) B[i][p] += a[i][j] * a[p][j];
        }
      const det = B[0][0] * B[1][1] - B[0][1] * B[1][0] + 1e-9;
      const De = [(B[1][1] * q[0] - B[0][1] * q[1]) / det, (B[0][0] * q[1] - B[1][0] * q[0]) / det];
      N = N.map((v, i) => Math.min(1.6, Math.max(0.6, v + Math.max(-0.2, Math.min(0.2, De[i])))));
      if (Math.hypot(...De) < 0.001) break;
    }
    return { mu: N[0], qp: N[1] };
  }
  byId('opRun').addEventListener('click', async () => {
    byId('opRun').disabled = true;
    const P = runRecipe(REC0, {});
    const q = await patternSearch({}, 'Model optimization');
    res.op = { z: q.z, base: P, best: q.best, path: q.path, k: {}, r2r: [] };
    prog('opProg', `Done: ${fx(P.J, 1)} → ${fx(q.best.J, 1)}`);
    byId('opRun').disabled = false;
    byId('opR2R').disabled = false;
    byId('opApply').disabled = false;
    drawOptim();
  });
  byId('opR2R').addEventListener('click', async () => {
    if (!res.op) return;
    byId('opR2R').disabled = true;
    let P = { ...res.op.k };
    for (let i = 0; i < 3; i++) {
      prog('opProg', `Run-to-run ${i + 1}/3: running a plant batch…`);
      await yieldNow();
      const ee = runRecipe(res.op.z, {}, true, 900 + i);
      const F = fitMultipliers(ee.q);
      P = { mu: F.mu, qp: F.qp };
      const N = runRecipe(res.op.z, P);
      res.op.r2r.push({
        it: i + 1,
        real: ee.J,
        model: N.J,
        fit: F,
        z: { ...res.op.z },
        P: ee.q.hist.filter((v, i) => i % 5 === 0).map((v) => [v.t, v.x[2]]),
        off: ee.q.hist.filter((v) => v.off).map((v) => [v.t, v.off.P]),
      });
      const Y = await patternSearch(P, `Run-to-run ${i + 1}/3: re-optimizing with \xB5\xD7${fx(F.mu, 2)}, qP\xD7${fx(F.qp, 2)}`);
      res.op.z = Y.z;
      res.op.best = Y.best;
      res.op.k = P;
      drawOptim();
    }
    prog('opProg', 'Run-to-run done.');
    byId('opR2R').disabled = false;
    drawOptim();
  });
  byId('opApply').addEventListener('click', () => {
    if (res.op) {
      plant.optRecipe = recipeOf(res.op.z);
      plant.log(`Optimized recipe stored (harvest at ${fx(res.op.z.tEnd, 0)} h); applies to the live plant now`, 'sp');
      plant.setMode('opt');
      plant.tEnd = Math.max(plant.t + 1, res.op.z.tEnd);
      renderCtl();
      n.syncOperate();
      markEvent();
    }
  });
  function drawOptim() {
    const op = res.op;
    if (!op) {
      drawChart(byId('opP1'), { series: [], empty: 'Optimize to see the recipe and the predicted batch.' });
      drawChart(byId('opP2'), { series: [] });
      drawChart(byId('opP3'), { series: [] });
      byId('opRes').innerHTML = '';
      return;
    }
    const fn = (Y) => {
      const Fs = recipeOf(Y).Fs,
        pe = [];
      for (let i = 0; i <= Y.tEnd; i += 2) pe.push([i, interpolate(Fs, i)]);
      return pe;
    };
    drawChart(byId('opP1'), {
      title: 'Sugar feed profile (L/h): default recipe (grey) and optimized (red)',
      xlab: 'h',
      series: [
        { pts: fn(REC0), color: '#8e9297', label: 'default' },
        { pts: fn(op.z), color: '#c5050c', width: 2.4, label: 'optimized' },
      ],
    });
    const fn2 = (Y) => Y.q.hist.filter((v, i) => i % 5 === 0).map((v) => [v.t, v.x[2]]);
    drawChart(byId('opP2'), {
      title: 'Predicted titer on the model (g/L); dots: real run-to-run batches',
      xlab: 'h',
      series: [
        { pts: fn2(op.base), color: '#8e9297', label: 'default' },
        { pts: fn2(op.best), color: '#c5050c', label: 'optimized (model)' },
        ...op.r2r.map((v, i) => ({ pts: v.off, color: COLORS[i + 1], dots: true, r: 3, label: `plant batch ${v.it}` })),
      ],
    });
    drawChart(byId('opP3'), {
      title: 'Optimizer progress: best objective against evaluations',
      xlab: 'evaluation',
      series: [{ pts: op.path.map((v) => [v.n, v.J]), color: '#c5050c' }],
    });
    const z = op.z;
    const N = { profit: 'k€', rate: 'k€ per 250 h', kg: 'kg' }[byId('opObj').value];
    byId('opRes').innerHTML =
      `<table class="eqtable"><tr><th></th><th>growth feed</th><th>switch (h)</th><th>production feed</th><th>PAA \xD7</th><th>harvest (h)</th><th>objective (${N})</th></tr><tr><td>Default</td><td>${REC0.F1}</td><td>${REC0.t1}</td><td>${REC0.F2} → ${REC0.F3}</td><td>${REC0.paa}</td><td>${REC0.tEnd}</td><td>${fx(op.base.J, 1)}</td></tr><tr class="best"><td>Optimized</td><td>${fx(z.F1, 0)}</td><td>${fx(z.t1, 0)}</td><td>${fx(z.F2, 0)} → ${fx(z.F3, 0)}</td><td>${fx(z.paa, 2)}</td><td>${fx(z.tEnd, 0)}</td><td>${fx(op.best.J, 1)}</td></tr></table>
      ${op.r2r.length ? `<table class="eqtable"><tr><th>Run-to-run batch</th><th>plant result (${N})</th><th>model prediction after update</th><th>fitted \xB5 \xD7</th><th>fitted q<sub>P</sub> \xD7</th></tr>${op.r2r.map((v) => `<tr><td>${v.it}</td><td>${fx(v.real, 1)}</td><td>${fx(v.model, 1)}</td><td>${fx(v.fit.mu, 2)}</td><td>${fx(v.fit.qp, 2)}</td></tr>`).join('')}</table>` : ''}
      <div class="note">The optimum balances a fast growth phase (more biomass to make penicillin) against oxygen limitation, sugar repression and volume, and picks the harvest time where the marginal penicillin no longer pays for another hour. ${op.r2r.length ? `Run-to-run: each plant batch re-fits the model and the recipe is re-optimized on the corrected model. Plant margin by batch: ${op.r2r.map((v) => fx(v.real, 1)).join(' → ')} ${N}; the first batch shows the cost of optimizing on a wrong model.` : 'With a mismatched plant, an optimum computed on the textbook model is not the plant optimum; run-to-run corrects that.'}</div>`;
  }
  const MPCA_VARS = ['DO', 'OUR', 'CER', 'T', 'pH', 'Fs', 'Fc', 'Fb', 'V'];
  let NT = 230;
  const gridOf = (P) => {
    const q = [];
    let ee = 0;
    for (let i = 0; i <= NT; i++) {
      for (; ee < P.length - 1 && P[ee + 1].t <= i;) ee++;
      const N = P[ee];
      q.push(N ? [N.DO, N.OUR, N.CER, N.T, N.pH, N.Fs, N.Fc / 1000, N.Fb, N.V] : null);
    }
    return q;
  };
  const histOf = (P) =>
    P.map((v) => ({ t: v.t, DO: v.m.DO, OUR: v.m.OUR, CER: v.m.CER, T: v.m.T, pH: v.m.pH, Fs: v.u.Fs, Fc: v.u.Fc, Fb: v.u.Fb, V: v.m.V }));
  function mpcaTrain(P) {
    const n = P.length;
    const m = MPCA_VARS.length * (NT + 1);
    const F = P.map((v) => v.grid.flat());
    const grad = new Array(m).fill(0);
    const grad2 = new Array(m).fill(0);
    for (const p of F) p.forEach((v, i) => (grad[i] += v / n));
    for (const p of F) p.forEach((v, i) => (grad2[i] += (v - grad[i]) ** 2 / (n - 1)));
    const K = MPCA_VARS.map((v, i) => {
        let ne = 0;
        for (let j = 0; j <= NT; j++) ne += grad2[j * MPCA_VARS.length + i];
        return Math.sqrt(ne / (NT + 1)) + 0.000001;
      }),
      pe = [1, 0.5, 0.5, 0.05, 0.01, 1, 0.5, 0.5, 0.2],
      ge = grad2.map((v, i) => Math.max(Math.sqrt(v), 0.25 * K[i % MPCA_VARS.length], pe[i % MPCA_VARS.length]));
    const Se = F.map((v) => v.map((v, i) => (v - grad[i]) / ge[i]));
    const C = Se.map((row) => Se.map((v) => row.reduce((s, x, i) => s + x * v[i], 0) / (n - 1))),
      { val, vec } = jacobiEig(C);
    const tot = val.reduce((acc, v) => acc + Math.max(v, 0), 0);
    let ht = 0;
    let Ze = 0;
    for (; ht < n - 2 && Ze / tot < 0.8;) {
      Ze += val[ht];
      ht++;
    }
    ht = Math.max(2, ht);
    const te = [];
    for (let i = 0; i < ht; i++) {
      const f = Se.reduce((acc, v, j) => acc.map((v2, k) => v2 + v[k] * vec[j][i]), new Array(m).fill(0));
      const den = Math.hypot(...f);
      te.push(f.map((v) => v / den));
    }
    const re = te.map((v) => Se.reduce((acc, row) => acc + row.reduce((s, x, i) => s + x * v[i], 0) ** 2, 0) / (n - 1)),
      Me = { mu: grad, s: ge, Pm: te, lam: re, k: ht, N: n, expl: Ze / tot };
    const be = Se.map((row) => te.map((v) => row.reduce((s, x, j) => s + x * v[j], 0)));
    const R = P.reduce((acc, v) => acc + v.y, 0) / n;
    const M = te.map((v, i) => te.map((v, j) => be.reduce((acc, v) => acc + v[i] * v[j], 0) + (i === j ? 0.001 : 0))),
      W = te.map((v, i) => be.reduce((acc, v, j) => acc + v[i] * (P[j].y - R), 0));
    Me.beta = M.map((v, i) => W[i] / v[i]);
    Me.ym = R;
    Me.speLim = [];
    const r = P.map((v) => mpcaScore(Me, v.grid, NT).spe);
    for (let j = 0; j <= NT; j++) {
      const pre = r.map((row) => row[j]);
      const ne = pre.reduce((s, v) => s + v, 0) / n;
      const se = Math.sqrt(pre.reduce((acc, v) => acc + (v - ne) ** 2, 0) / (n - 1));
      Me.speLim.push(ne + 2.6 * se);
    }
    Me.t2Lim = chi2lim(ht);
    return Me;
  }
  function mpcaScore(P, q, ee) {
    const length = MPCA_VARS.length;
    const rows = P.k;
    const Y = [];
    const K = [];
    const pe = [];
    const ge = [];
    const Se = Array.from({ length: rows }, () => new Array(rows).fill(0));
    const grad = new Array(rows).fill(0);
    for (let i = 0; i <= Math.min(ee, NT); i++) {
      const Ue = q[i];
      if (!Ue) break;
      const B = Ue.map((v, j) => (v - P.mu[i * length + j]) / P.s[i * length + j]);
      for (let j = 0; j < length; j++) {
        const Me = i * length + j;
        for (let i = 0; i < rows; i++) {
          grad[i] += P.Pm[i][Me] * B[j];
          for (let j = 0; j < rows; j++) Se[i][j] += P.Pm[i][Me] * P.Pm[j][Me];
        }
      }
      const ht = Se.map((v, j) => v.map((v, k) => v + (j === k ? 0.000001 + 0.5 / (i + 1) : 0))),
        Ze = solveLS(ht, grad);
      const d = B.map((v, j) => v - Ze.reduce((acc, v, k) => acc + v * P.Pm[k][i * length + j], 0));
      Y.push(Ze.reduce((acc, v, i) => acc + (v * v) / Math.max(P.lam[i], 1e-9), 0));
      K.push(d.reduce((acc, v) => acc + v * v, 0));
      pe.push(P.ym + Ze.reduce((acc, v, i) => acc + v * P.beta[i], 0));
      ge.push(d.map((y) => y * y));
    }
    return { T2: Y, spe: K, yhat: pe, cont: ge };
  }
  function solveLS(P, q) {
    const length = q.length;
    const F = P.map((v, i) => [...v, q[i]]);
    for (let c = 0; c < length; c++) {
      let piv = c;
      for (let r = c + 1; r < length; r++) {
        if (Math.abs(F[r][c]) > Math.abs(F[piv][c])) piv = r;
      }
      [F[c], F[piv]] = [F[piv], F[c]];
      for (let r = 0; r < length; r++) {
        if (r !== c) {
          const f = F[r][c] / F[c][c];
          for (let j = c; j <= length; j++) F[r][j] -= f * F[c][j];
        }
      }
    }
    return F.map((v, i) => v[length] / v[i]);
  }
  byId('mpGen').addEventListener('click', async () => {
    const P = +byId('mpN').value;
    const q = [];
    byId('mpGen').disabled = true;
    for (let i = 0; i < P; i++) {
      const F = batchLike(plant, 5000 + i, { var: true, noEKF: plant.mode !== 'mu' });
      await runBatch(F, (N) => prog('mpProg', `Reference batch ${i + 1}/${P}: ${Math.round(N * 100)} %`));
      if (F.t < NT) continue;
      q.push({ grid: gridOf(histOf(F.hist)), y: F.econ().Ptot });
    }
    res.mp = mpcaTrain(q);
    res.mp.ys = q.map((v) => v.y);
    prog('mpProg', `MPCA on ${q.length} batches \xB7 ${res.mp.k} components (${fx(res.mp.expl * 100, 0)} % variance)`);
    byId('mpGen').disabled = false;
    drawMonitor();
  });
  byId('mpLib').addEventListener('click', () => {
    const batches = plant.batches
      .filter((batche) => !batche.faults.length && batche.tEnd >= NT)
      .map((batche) => ({ grid: gridOf(batche.traj.map((v) => ({ ...v, Fc: v.Fc }))), y: batche.Ptot }));
    if (batches.length < 6) {
      prog(
        'mpProg',
        `Only ${batches.length} fault-free completed batches (need 6). Let the live plant run more batches at 1 s = 8 h, or simulate references.`,
      );
      return;
    }
    res.mp = mpcaTrain(batches);
    prog('mpProg', `MPCA on ${batches.length} live batches \xB7 ${res.mp.k} components`);
    drawMonitor();
  });
  byId('sigBuild').addEventListener('click', async () => {
    if (plant.done) {
      prog('sigProg', 'The live batch is harvested; start a new one first.');
      return;
    }
    const R = [];
    byId('sigBuild').disabled = true;
    for (const q of FAULTS) {
      const ee = plant.clone();
      ee.faults = ee.faults.map(() => false);
      ee.x[7] = 0;
      const twin = new Twin(ee);
      twin.thr = 1000000000;
      ee.twin = twin;
      ee.hooks = [(p, dt) => twin.step(p, dt)];
      twin.resync(ee);
      ee.faults[q.id] = true;
      for (let i = 0; i < 24 && !ee.done; i += 4) {
        ee.advance(4);
        prog('sigProg', `F${q.id}: ${Math.round(((i + 4) / 24) * 100)} %`);
        await yieldNow();
      }
      R.push({ id: q.id, name: q.name, r: twin.rf.slice() });
    }
    res.sig = R;
    byId('sigBuild').disabled = false;
    prog('sigProg', `${R.length} signatures recorded from ${fx(plant.t, 0)} h of the live batch.`);
    drawMonitor();
  });
  document.querySelectorAll('[data-mf]').forEach((el) =>
    el.addEventListener('click', () => {
      const q = +el.dataset.mf;
      if (q) {
        plant.setFault(q, true);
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
    const mp = res.mp;
    if (mp) {
      const Y = gridOf(histOf(plant.hist)),
        K = Math.floor(plant.t);
      const pe = mpcaScore(mp, Y, K);
      const T2 = pe.T2.map((v, i) => i);
      drawChart(byId('mpT2'), {
        title: `Live batch ${plant.seed}: Hotelling T\xB2 against batch time (log₁₀; dashed: 99 % limit)`,
        xlab: 'h',
        xr: [0, NT],
        series: [{ pts: T2.map((v) => [v, Math.log10(pe.T2[v] + 0.000001)]), color: '#c5050c' }],
        hlines: [{ y: Math.log10(mp.t2Lim), color: '#c5050c', label: '99 %' }],
      });
      drawChart(byId('mpSPE'), {
        title: 'SPE of the current hour (log₁₀) with its hourly 99 % limit',
        xlab: 'h',
        xr: [0, NT],
        series: [
          { pts: T2.map((v) => [v, Math.log10(pe.spe[v] + 0.000001)]), color: '#282728', label: 'SPE' },
          { pts: mp.speLim.map((v, i) => [i, Math.log10(v)]), color: '#c5050c', dash: [5, 4], label: 'limit' },
        ],
      });
      drawChart(byId('mpQ'), {
        title: 'Predicted final penicillin (kg) as the batch progresses — band: reference batches',
        xlab: 'h',
        xr: [0, NT],
        series: [
          { pts: T2.map((v) => [v, pe.yhat[v]]), color: '#c5050c', width: 2.2, label: 'prediction' },
          {
            pts: [
              [0, Math.min(...(mp.ys || [mp.ym]))],
              [NT, Math.min(...(mp.ys || [mp.ym]))],
            ],
            color: '#8e9297',
            dash: [3, 3],
            label: 'min ref.',
          },
          {
            pts: [
              [0, Math.max(...(mp.ys || [mp.ym]))],
              [NT, Math.max(...(mp.ys || [mp.ym]))],
            ],
            color: '#8e9297',
            dash: [3, 3],
            label: 'max ref.',
          },
        ],
      });
      const Se = pe.cont.at(-1) || MPCA_VARS.map(() => 0);
      drawChart(byId('mpC'), {
        title: `SPE contributions at ${K} h (${MPCA_VARS.map((v, i) => `${i + 1} ${v}`).join(', ')})`,
        xlab: 'variable',
        xr: [0.4, MPCA_VARS.length + 0.6],
        series: [{ pts: Se.map((v, i) => [i + 1, v]), bars: true, color: '#c5050c' }],
      });
    } else {
      drawChart(byId('mpT2'), { series: [], empty: 'Simulate reference batches (or use completed live batches) to train the MPCA model.' });
      drawChart(byId('mpSPE'), { series: [] });
      drawChart(byId('mpQ'), { series: [] });
      drawChart(byId('mpC'), { series: [] });
    }
    const hist = plant.hist;
    drawChart(byId('rsPlot'), {
      title: 'Twin residuals (normalised), whole batch',
      xlab: 'h',
      series: RESIDUALS.map(([label], i) => ({ pts: hist.filter((v, i) => i % 3 === 0).map((v) => [v.t, v.res?.r[i]]), color: COLORS[i], label })),
      hlines: [
        { y: twin.thr, color: '#c5050c' },
        { y: -twin.thr, color: '#c5050c' },
      ],
    });
    const rf = twin.rf;
    const dist = Math.hypot(...rf);
    let N = '';
    if (res.sig) {
      N = `<table class="eqtable"><tr><th>Candidate</th><th>Fault</th><th>similarity</th><th>signature (DO, OUR, RQ, base)</th></tr>${res.sig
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
        N += `<div class="note">Weak in these residuals within 24 h: ${sig.join(', ')}. Loop-compensated faults (warm cooling water, T-sensor bias) show in the actuators instead; product-side faults (degeneration) only in the offline assays and the MPCA quality prediction.</div>`;
    }
    byId('mnRes').innerHTML =
      `<div class="kv"><div class="k">Live residual vector</div><div class="v">${rf.map((v) => fx(v, 2)).join(', ')} (|r| = ${fx(dist, 2)})</div><div class="k">Twin alarm</div><div class="v">${twin.alarm || 'none'}</div></div>${N}`;
  }
  const HY_MODELS = {
    phys: ['Textbook kinetics', '#8e9297', [5, 4]],
    gray: ['Gray-box (fitted q_P and PAA toxicity)', '#282728', null],
    nn: ['Neural network only', '#e08a1e', [2, 3]],
    hyb: ['Hybrid: balances + NN q_P', '#c5050c', null],
  };
  const HIDDEN = { age: 400, paaTox: 3.5 };
  function simBatch(P, q, ee = {}) {
    const hist = P.hist;
    let [N, Y, K, pe] = [hist[0].x[0], hist[0].x[1], 0, hist[0].x[3]];
    const ge = [[hist[0].t, K, N]];
    for (let i = 1; i < hist.length; i++) {
      const Fe = hist[i - 1];
      const De = hist[i].t - Fe.t;
      const Ue = Fe.m.V * 1000;
      const uc = Fe.uc;
      const ht = (uc.Fs + uc.Fpaa + uc.Fb + uc.Fa) / Ue;
      const Ze = Math.ceil(De / 0.02);
      for (let i = 0; i < Ze; i++) {
        const re = kinetics(N, Y, pe, Fe.m.T, Fe.m.pH, Fe.m.DO, ee, Fe.t);
        const Me = q ? q(Fe.t, pe, Fe.m.DO, Y, re) : re.qp;
        const be = De / Ze;
        const R = re.mu / PAR.Yxs + Me / PAR.Yps + PAR.ms;
        N += be * ((re.mu - re.kd) * N - ht * N);
        Y = Math.max(0, Y + be * (-R * N + (uc.Fs * PAR.Sf) / Ue - ht * Y));
        K += be * (Me * N - PAR.kh * K - ht * K);
        pe = Math.max(0, pe + be * ((uc.Fpaa * PAR.Cpaa) / Ue - PAR.Ypaa * Me * N - ht * pe));
      }
      ge.push([hist[i].t, K, N, pe, Y]);
    }
    return ge;
  }
  byId('hyRun').addEventListener('click', async () => {
    byId('hyRun').disabled = true;
    const P = +byId('hyN').value;
    const q = +byId('hyNh').value;
    const ee = lcg(17);
    const F = [];
    const fn = async (ne, se, ue) => {
      const Ce = batchLike(plant, ne, { var: true, noEKF: true, truth: { k: HIDDEN }, mode: 'recipe' });
      Ce.scale = { Fs: se.Fs, Fpaa: se.Fpaa, Fg: 1, N: 1, Pg: 1 };
      Ce.paaCtl = false;
      await runBatch(Ce, (ve) => prog('hyProg', `${ue}: ${Math.round(ve * 100)} %`));
      return {
        hist: Ce.hist.filter((v, i) => i % 5 === 0),
        offs: Ce.hist.filter((v) => v.off).map((v) => ({ t: v.t, X: v.off.X, P: v.off.P, PAA: v.off.PAA })),
      };
    };
    for (let i = 0; i < P; i++) F.push(await fn(3000 + i, { Fs: 0.85 + 0.3 * ee(), Fpaa: 0.6 + 0.8 * ee() }, `Historical batch ${i + 1}/${P}`));
    const Y = await fn(3999, byId('hyTest').value === 'in' ? { Fs: 1, Fpaa: 1 } : { Fs: 0.72, Fpaa: 1.6 }, 'Test batch');
    const fn2 = (ne, se) =>
      se.map((v) => {
        let Ce = ne[0];
        for (const ve of ne) {
          if (Math.abs(ve[0] - v.t) < Math.abs(Ce[0] - v.t)) Ce = ve;
        }
        return Ce;
      });
    prog('hyProg', 'Fitting gray-box multipliers…');
    await yieldNow();
    const fn3 = (ne) =>
      F.flatMap((v) =>
        fn2(simBatch(v, null, { qp: ne[0], paaTox: ne[1] * PAR.PAAtox }), v.offs).flatMap((v2, i) => [
          0.3 * (v2[2] - v.offs[i].X),
          2 * (v2[1] - v.offs[i].P),
        ]),
      );
    let ge = [1, 1];
    for (let i = 0; i < 6; i++) {
      const x = fn3(ge);
      const a = [0, 1].map((v) => {
        const Oe = ge.slice();
        Oe[v] += 0.01;
        return fn3(Oe).map((v, i) => (v - x[i]) / 0.01);
      });
      const B = [
        [0, 0],
        [0, 0],
      ];
      const q = [0, 0];
      for (let j = 0; j < x.length; j++)
        for (let i = 0; i < 2; i++) {
          q[i] -= a[i][j] * x[j];
          for (let p = 0; p < 2; p++) B[i][p] += a[i][j] * a[p][j];
        }
      const det = B[0][0] * B[1][1] - B[0][1] * B[1][0] + 1e-9;
      const Ye = [(B[1][1] * q[0] - B[0][1] * q[1]) / det, (B[0][0] * q[1] - B[1][0] * q[0]) / det];
      ge = ge.map((v, i) => Math.min(2, Math.max(0.3, v + Math.max(-0.3, Math.min(0.3, Ye[i])))));
      if (Math.hypot(...Ye) < 0.001) break;
      await yieldNow();
    }
    const Se = { qp: ge[0], paaTox: ge[1] * PAR.PAAtox };
    const D = [];
    const De = [];
    for (const ne of F)
      for (let i = 1; i < ne.offs.length; i++) {
        const ue = ne.offs[i - 1];
        const Ce = ne.offs[i];
        const ve = Ce.t - ue.t;
        const hist = ne.hist.filter((v) => v.t > ue.t && v.t <= Ce.t);
        if (!hist.length) continue;
        const Ye = (ue.X + Ce.X) / 2,
          Ke = (ue.P + Ce.P) / 2,
          Oe = hist.reduce((acc, v) => acc + (v.uc.Fs + v.uc.Fpaa + v.uc.Fb + v.uc.Fa) / (v.m.V * 1000), 0) / hist.length,
          ft = hist.reduce((acc, v) => acc + v.m.DO, 0) / hist.length,
          ut = ((Ce.P - ue.P) / ve + (PAR.kh + Oe) * Ke) / Math.max(1, Ye);
        D.push([(ue.t + ve / 2) / 230, (ue.PAA + Ce.PAA) / 2 / 2, ft / 100]);
        De.push([ut / PAR.qp]);
      }
    const Ue = new MLP(3, q, 1, 5);
    const B = D.map((v, i) => i);
    let rng = lcg(3),
      Ze = 0;
    for (let i = 0; i < 600; i++) {
      for (let c = B.length - 1; c > 0; c--) {
        const piv = Math.floor(rng() * (c + 1));
        [B[c], B[piv]] = [B[piv], B[c]];
      }
      Ze = Ue.trainBatch(
        B.map((v) => [D[v], De[v]]),
        0.01,
      );
      if (i % 100 === 99) {
        prog('hyProg', `Hybrid q_P network: epoch ${i + 1}/600, loss ${fx(Ze, 4)}`);
        await yieldNow();
      }
    }
    const T = [];
    const D2 = [];
    const fn4 = (ne, se, ue, Ce) => {
      const hist = se.hist.filter((v) => v.t > ue && v.t <= Ce);
      const fn = (Ye) => hist.reduce((acc, v) => acc + Ye(v), 0) / Math.max(1, hist.length);
      return [ue / 230, ne.X / 30, ne.P / 30, ne.PAA / 2, fn((Ye) => Ye.uc.Fs) / 100, fn((Ye) => Ye.uc.Fpaa) / 10, fn((Ye) => Ye.m.DO) / 100];
    };
    for (const ne of F)
      for (let i = 1; i < ne.offs.length; i++) {
        const ue = ne.offs[i - 1];
        const Ce = ne.offs[i];
        T.push(fn4(ue, ne, ue.t, Ce.t));
        D2.push([(Ce.X - ue.X) / 5, (Ce.P - ue.P) / 3, Ce.PAA - ue.PAA]);
      }
    const be = new MLP(7, q, 3, 9);
    for (let i = 0; i < 800; i++) {
      Ze = be.trainBatch(
        T.map((t, i) => [t, D2[i]]),
        0.01,
      );
      if (i % 100 === 99) {
        prog('hyProg', `Black-box network: epoch ${i + 1}/800`);
        await yieldNow();
      }
    }
    const fn5 = (ne, se, ue) => Math.max(0, PAR.qp * Ue.fwd([ne / 230, se / 2, ue / 100]).y[0]),
      M = { phys: simBatch(Y, null), gray: simBatch(Y, null, Se), hyb: simBatch(Y, fn5) };
    const offs = Y.offs;
    const he = {};
    for (const ne in M) he[ne] = M[ne].map((v) => [v[0], v[1]]);
    {
      let ne = { ...offs[0] };
      const se = [[offs[0].t, ne.P]];
      for (let i = 1; i < offs.length; i++) {
        const y = be.fwd(fn4(ne, Y, offs[i - 1].t, offs[i].t)).y;
        ne = { t: offs[i].t, X: Math.max(0, ne.X + 5 * y[0]), P: Math.max(0, ne.P + 3 * y[1]), PAA: Math.max(0, ne.PAA + y[2]) };
        se.push([ne.t, ne.P]);
      }
      he.nn = se;
    }
    const Q = {};
    for (const ne in he) {
      const pre = offs.map((off) => {
        let Ce = he[ne][0];
        for (const ve of he[ne]) {
          if (Math.abs(ve[0] - off.t) < Math.abs(Ce[0] - off.t)) Ce = ve;
        }
        return (Ce[1] - off.P) ** 2;
      });
      Q[ne] = Math.sqrt(pre.reduce((s, v) => s + v, 0) / pre.length);
    }
    const j = [];
    for (let i = 0; i <= 230; i += 5) j.push([i, Ue.fwd([i / 230, 1 / 2, 0.45]).y[0]]);
    res.hy = { te: Y, preds: he, rmse: Q, kg: Se, loss: Ze, age: j, qpObs: D.map((v, i) => [v[0] * 230, De[i][0]]), test: byId('hyTest').value };
    prog('hyProg', 'Done.');
    byId('hyRun').disabled = false;
    drawHybrid();
  });
  function drawHybrid() {
    const hy = res.hy;
    if (!hy) {
      drawChart(byId('hyP1'), { series: [], empty: 'Generate the historical batches to compare the four models.' });
      drawChart(byId('hyP2'), { series: [] });
      byId('hyRes').innerHTML = '';
      return;
    }
    drawChart(byId('hyP1'), {
      title: 'Penicillin on the unseen test batch (g/L): offline assays (dots) and model predictions from its inputs',
      xlab: 'h',
      series: [
        { pts: hy.te.offs.map((off) => [off.t, off.P]), color: '#282728', dots: true, r: 3.5, label: 'assays' },
        ...Object.entries(HY_MODELS).map(([ee, [label, color, dash]]) => ({
          pts: hy.preds[ee],
          color,
          dash,
          width: ee === 'hyb' ? 2.4 : 1.6,
          label,
        })),
      ],
    });
    drawChart(byId('hyP2'), {
      title: 'Relative q_P: estimated from assays (dots) and learned by the hybrid network against batch age (PAA 1 g/L, DO 45 %)',
      xlab: 'batch time (h)',
      series: [
        { pts: hy.qpObs, color: '#8e9297', dots: true, r: 2 },
        { pts: hy.age, color: '#c5050c', width: 2.2 },
      ],
    });
    const j = Object.keys(hy.rmse).reduce((acc, v) => (hy.rmse[v] < hy.rmse[acc] ? v : acc));
    byId('hyRes').innerHTML =
      `<table class="eqtable"><tr><th>Model</th><th>RMSE penicillin at assays (g/L)</th><th>final titer predicted</th></tr>${Object.entries(HY_MODELS)
        .map(
          ([ee, [F]]) =>
            `<tr${ee === j ? ' class="best"' : ''}><td>${F}</td><td>${fx(hy.rmse[ee], 2)}</td><td>${fx(hy.preds[ee].at(-1)[1], 1)}</td></tr>`,
        )
        .join('')}<tr><td>Measured</td><td></td><td>${fx(hy.te.offs.at(-1).P, 1)}</td></tr></table>
      <div class="kv"><div class="k">Gray-box fit: q<sub>P</sub> \xD7 \xB7 PAA toxicity</div><div class="v">${fx(hy.kg.qp, 3)} \xB7 ${fx(hy.kg.paaTox, 2)} g/L</div><div class="k">Hidden truth</div><div class="v">q<sub>P</sub> decays as e<sup>−t/${HIDDEN.age}</sup>; PAA toxicity at ${HIDDEN.paaTox} g/L (textbook ${PAR.PAAtox})</div></div>
      <div class="note">Best on this test: <b>${HY_MODELS[j][0]}</b>. ${j === 'gray' ? 'Here the fitted PAA-toxicity constant carries the physics into the extrapolated region, while the network inside the hybrid has never seen this combination of PAA and sugar: structure extrapolates, data interpolates. ' : 'A constant q<sub>P</sub> multiplier (even with a fitted PAA toxicity) averages over the batch, so it over-predicts late and under-predicts early. The hybrid keeps the mass balances (dilution, PAA consumption, hydrolysis) and lets the network learn how productivity depends on batch age, PAA and DO; the curve above recovers the hidden decline. '}${j === 'nn' ? 'Within the training range the black-box network, trained on ' + nHist() + ' assay intervals, interpolates well too; try the extrapolation test or fewer training batches, where it has no balances to fall back on.' : 'The black-box network, trained on ' + nHist() + ' assay intervals, has no mass balances to fall back on' + (hy.test === 'out' ? ', and the extrapolated recipe exposes it.' : '.')}</div>`;
  }
  const nHist = () => +byId('hyN').value * 18;
  return {
    draw(P) {
      if (P === 'ident') drawIdent();
      if (P === 'ctl') drawCompare();
      if (P === 'opt') drawOptim();
      if (P === 'monitor') drawMonitor();
      if (P === 'hybrid') drawHybrid();
    },
    tick(P) {
      if (P === 'monitor') {
        const now = performance.now();
        if (now - (res.mt || 0) > 2000) {
          res.mt = now;
          drawMonitor();
        }
      }
    },
  };
}

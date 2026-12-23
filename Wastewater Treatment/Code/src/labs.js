// Wastewater treatment (BSM1) digital twin · labs.js
// The five labs: identification, strategy evaluation, design and optimization, monitoring, hybrid modelling.
import { PLANT, INFLUENT_NAMES, LIMITS, FAULTS } from './model.js';
import { evaluate, RESIDUALS } from './plant.js';
import { Twin } from './twin.js';
import { drawChart } from './chart.js';
import { fitFOPDT, fopdtCurve, pcaTrain, pcaScore, MLP } from './labtools.js';

const byId = (id) => document.getElementById(id);
const fx = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
const COLORS = ['#c5050c', '#282728', '#e08a1e', '#8e9297', '#9b0000', '#5f8fae'];
const MINUTE = 1 / 1440;
const withVolumes = (n, e) => {
  if (!n) return e();
  const V = PLANT.V.slice();
  PLANT.V.splice(0, 5, ...n);
  try {
    return e();
  } finally {
    PLANT.V.splice(0, 5, ...V);
  }
};
async function runAsync(n, e, t = 0.25, i, r) {
  const r2 = Math.ceil(e / t - 1e-9);
  for (let j = 0; j < r2; j++) {
    withVolumes(r, () => n.advance(Math.min(t, e - j * t)));
    if (i) i(j + 1, r2);
    await yieldNow();
  }
}

// builds the Labs workspace; every experiment runs on clones of the live plant and only the Apply buttons change it
export function initLabs(n) {
  const { plant, twin, markEvent, renderCtl, syncFaults, syncOperate } = n;
  const res = {};
  const prog = (id, txt) => {
    const I = byId(id);
    if (I) I.textContent = txt;
  };
  const options = (R, A) => R.map(([I, k]) => `<option value="${I}" ${I === A ? 'selected' : ''}>${k}</option>`).join(''),
    INFLUENTS = Object.entries(INFLUENT_NAMES).filter(([b]) => b !== 'file' || plant.table);
  byId('labBody').innerHTML = `
  <div class="tabpage" data-group="lab" data-page="ident"><div class="labgrid"><div class="lctl">
    <p class="hint">Open-loop step test on a copy of the plant, a first-order-plus-dead-time fit, and SIMC PI settings for the chosen loop.</p>
    <label>Loop<select id="idLoop"><option value="DO">DO tank 5 ← K_La5</option><option value="NO">Nitrate tank 2 ← Q_a</option><option value="NH">Ammonium tank 5 ← DO set-point (ABAC outer loop)</option></select></label>
    <label>Step size <output id="o_idDu"></output> <span id="idUnit"></span><input type="range" id="idDu"></label>
    <label>Record for <output id="o_idH"></output> h<input type="range" id="idH" min="0.25" max="12" step="0.25"></label>
    <label class="row"><input type="checkbox" id="idConst" checked> Use constant influent during the test (cleaner data)</label>
    <button class="primary wide" id="idRun">Run step test</button><div class="prog" id="idProg"></div>
    <label>Closed-loop speed τ<sub>c</sub>/θ <output id="o_idTc">1.0</output><input type="range" id="idTc" min="0.3" max="5" step="0.1" value="1"></label>
    <button class="wide" id="idApply" disabled>Apply SIMC tuning to the live loop</button>
  </div><div class="lfig"><canvas id="idPlot" class="fig1"></canvas><div id="idRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="eval" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">The BSM1 protocol: run each strategy from the current plant state, then score the evaluation window with the effluent quality index (EQI), the operational cost index (OCI), and the time spent above effluent limits.</p>
    <label>Influent<select id="evInf">${options(INFLUENTS, 'dry')}</select></label>
    <label>Stabilise for <output id="o_evS">1</output> d<input type="range" id="evS" min="0" max="7" step="0.5" value="1"></label>
    <label>Evaluate for <output id="o_evD">7</output> d (aligned to days 7–14 of the influent cycle)<input type="range" id="evD" min="1" max="7" step="1" value="7"></label>
    <h4>Strategies</h4>
    <label class="row"><input type="checkbox" data-ev="open" checked> Open loop (K_La5 = 84 d⁻\xB9, Q_a = 55 338 m\xB3/d)</label>
    <label class="row"><input type="checkbox" data-ev="pi" checked> BSM1 default PI (DO 2, NO₃ 1)</label>
    <label class="row"><input type="checkbox" data-ev="abac" checked> Ammonium-based aeration (NH₄ 1)</label>
    <label class="row"><input type="checkbox" data-ev="live" checked> Live plant settings (your strategy, tuning and set-points)</label>
    <button class="primary wide" id="evRun">Evaluate</button><div class="prog" id="evProg"></div>
  </div><div class="lfig"><canvas id="evP1" class="fig3"></canvas><canvas id="evP2" class="fig3"></canvas><div id="evRes"></div><canvas id="evSc" class="fig2" style="height:240px"></canvas></div></div></div>

  <div class="tabpage" data-group="lab" data-page="design" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Sweep one decision variable and map the trade-off between effluent quality (EQI) and operating cost (OCI). Each point is a copy of the live plant settled and then evaluated on dry weather.</p>
    <label>Decision variable<select id="dsVar"><option value="DO">DO set-point, tank 5 (g/m\xB3)</option><option value="NO">Nitrate set-point, tank 2 (g N/m\xB3)</option><option value="NH">Ammonium set-point, ABAC (g N/m\xB3)</option><option value="Qw">Waste sludge Q_w (m\xB3/d) → sludge age</option><option value="Qr">Return sludge Q_r (m\xB3/d)</option><option value="Vax">Design: anoxic tank volume (m\xB3 each)</option><option value="KL34">K_La of tanks 3 and 4 (d⁻\xB9)</option></select></label>
    <div class="rgarow"><label>from<input type="number" id="dsLo" step="any"></label><label>to<input type="number" id="dsHi" step="any"></label><label>points<input type="number" id="dsN" value="6" min="3" max="12"></label></div>
    <label>Settle <output id="o_dsS">2</output> d, then evaluate <output id="o_dsE">3</output> d<input type="range" id="dsS" min="1" max="15" step="1" value="2"><input type="range" id="dsE" min="1" max="7" step="1" value="3"></label>
    <label>Weight on EQI in J = OCI + w\xB7EQI: w = <output id="o_dsW">1.0</output><input type="range" id="dsW" min="0" max="5" step="0.1" value="1"></label>
    <label>Max time above the NH₄ or N<sub>tot</sub> limit <output id="o_dsV">20</output> %<input type="range" id="dsV" min="0" max="60" step="1" value="20"></label>
    <button class="primary wide" id="dsRun">Run sweep</button><div class="prog" id="dsProg"></div>
    <button class="wide" id="dsApply" disabled>Apply best point to the live plant</button>
    <div class="note">Sludge age responds slowly: give Q<sub>w</sub> sweeps at least 10 days to settle. ABAC sweeps use ABAC regardless of the live strategy.</div>
  </div><div class="lfig"><canvas id="dsPar" class="fig2" style="height:300px"></canvas><canvas id="dsP2" class="fig3"></canvas><div id="dsRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="monitor" hidden><div class="labgrid"><div class="lctl">
    <h4>Data-driven monitoring (PCA)</h4>
    <p class="hint">Variables: Q_in, DO₅, NO₃,₂, NH₄,₅, TSS₅, K_La5, Q_a, effluent NH₄ and TSS. Train on fault-free history (it includes the normal diurnal cycle), then watch T\xB2 and Q.</p>
    <label>Train on the last <output id="o_pcN">24</output> h<input type="range" id="pcN" min="6" max="96" step="6" value="24"></label>
    <button class="primary wide" id="pcTrain">Train PCA on live history</button><div class="prog" id="pcProg"></div>
    <h4>Model-based diagnosis</h4>
    <p class="hint">Simulates each fault for 12 h on copies of the plant, each with its own twin, records the residual signature, then ranks the live residuals against them.</p>
    <button class="wide" id="sigBuild">Build fault-signature library</button><div class="prog" id="sigProg"></div>
    <h4>Inject</h4>
    <div class="presets"><button data-mf="4">F4 diffuser fouling</button><button data-mf="6">F6 toxic shock</button><button data-mf="1">F1 DO sensor bias</button><button data-mf="8">F8 RAS pump</button><button data-mf="10">F10 NH₄ shock</button><button data-mf="0">Clear faults</button></div>
  </div><div class="lfig"><canvas id="pcPlot" class="fig2"></canvas><canvas id="pcCont" class="fig3"></canvas><canvas id="rsPlot" class="fig3"></canvas><div id="mnRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="hybrid" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">The real plant's kinetics depend on temperature, but the twin's ASM1 runs at 15 \xB0C. Compare four models of tank-5 ammonium on unseen data: textbook ASM1, ASM1 with an estimated nitrifier Arrhenius coefficient θ<sub>A</sub> (gray-box), a neural network alone, and the gray-box model plus a neural-network correction (hybrid).</p>
    <label>Training period <output id="o_hyD">4</output> d<input type="range" id="hyD" min="2" max="8" step="1" value="4"></label>
    <label>Test conditions<select id="hyTest"><option value="vary">Same regime (11–19 \xB0C)</option><option value="cold">Cold snap at 11 \xB0C (extrapolation)</option></select></label>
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
  const ID_LOOPS = {
    DO: { du: [-60, 60, 5, 20], unit: 'd⁻¹ of K_La5', H: 0.75, y: (b) => b.Z[4][7], yl: 'DO tank 5 (g/m³)' },
    NO: { du: [-30000, 30000, 1000, 10000], unit: 'm³/d of Q_a', H: 3, y: (b) => b.Z[1][8], yl: 'NO₃ tank 2 (g N/m³)' },
    NH: { du: [-1, 1, 0.05, 0.5], unit: 'g/m³ of DO set-point', H: 6, y: (b) => b.Z[4][9], yl: 'NH₄ tank 5 (g N/m³)' },
  };
  const syncLoop = () => {
    const D = ID_LOOPS[byId('idLoop').value];
    const idDuEl = byId('idDu');
    idDuEl.min = D.du[0];
    idDuEl.max = D.du[1];
    idDuEl.step = D.du[2];
    idDuEl.value = D.du[3];
    byId('idH').value = D.H;
    byId('idUnit').textContent = D.unit;
    idDuEl.dispatchEvent(new Event('input'));
    byId('idH').dispatchEvent(new Event('input'));
  };
  byId('idLoop').addEventListener('change', syncLoop);
  syncLoop();
  byId('idRun').addEventListener('click', async () => {
    const value = byId('idLoop').value;
    const q = ID_LOOPS[value],
      I = +byId('idDu').value;
    const k = +byId('idH').value / 24;
    const B = plant.clone();
    B.faults = B.faults.map(() => false);
    byId('idRun').disabled = true;
    if (byId('idConst').checked) {
      B.inf = 'constant';
      prog('idProg', 'Settling on constant influent…');
      await runAsync(B, 1);
    }
    if (value === 'NH') {
      B.strategy = 'pi';
      B.bumpless();
    } else {
      B.strategy = 'open';
      B.cmd.KLa = B.KLa.slice();
      B.cmd.Qa = B.Qa;
    }
    const H = 10 * MINUTE;
    const K = [];
    const q2 = [];
    for (let i = 0; i <= H + k + 1e-9; i += MINUTE) {
      if (Math.abs(i - H) < 1e-9)
        if (value === 'DO') {
          B.cmd.KLa[4] += I;
        } else {
          if (value === 'NO') {
            B.cmd.Qa = Math.max(0, B.cmd.Qa + I);
          } else {
            B.sp.DO += I;
          }
        }
      B.advance(MINUTE);
      K.push(i * 1440);
      q2.push(q.y(B));
      if (K.length % 120 === 0) {
        prog('idProg', `Simulating ${fx(i * 24, 1)} / ${fx((H + k) * 24, 1)} h`);
        await yieldNow();
      }
    }
    byId('idRun').disabled = false;
    prog('idProg', '');
    byId('idApply').disabled = false;
    res.id = { loop: value, du: I, ts: K, ys: q2, pre: H * 1440, fit: fitFOPDT(K, q2, H * 1440, I) };
    drawIdent();
  });
  byId('idTc').addEventListener('input', () => drawIdent());
  function drawIdent() {
    const r = res.id;
    if (!r) {
      drawChart(byId('idPlot'), { series: [], empty: 'Choose a loop and run the step test.' });
      return;
    }
    const fit = r.fit;
    const I = ID_LOOPS[r.loop];
    drawChart(byId('idPlot'), {
      title: `${I.yl} after a step of ${fx(r.du, r.loop === 'NH' ? 2 : 0)} ${I.unit}`,
      xlab: 'time (min)',
      vlines: [{ x: r.pre, label: 'step' }],
      series: [
        { pts: r.ts.map((t, i) => [t, r.ys[i]]), color: '#282728', dots: true, r: 1.4, label: 'plant copy' },
        { pts: fopdtCurve(fit, r.ts, r.pre, r.du), color: '#c5050c', width: 2.4, label: 'FOPDT fit' },
      ],
    });
    const k = +byId('idTc').value;
    const B = Math.max(fit.th, 1);
    const H = k * B;
    const K = Math.abs(fit.tau / (fit.K * (H + B)));
    const q = Math.min(fit.tau, 4 * (H + B));
    const j = plant.ctl[r.loop];
    res.idTune = { loop: r.loop, kc: K, ti: q };
    byId('idRes').innerHTML =
      `<div class="kpis k4"><div class="kpi"><div class="l">Gain K</div><div class="v">${fx(fit.K, 5)}</div></div><div class="kpi"><div class="l">Time constant τ</div><div class="v">${fx(fit.tau, 1)}<small> min</small></div></div><div class="kpi"><div class="l">Dead time θ</div><div class="v">${fx(fit.th, 1)}<small> min</small></div></div><div class="kpi"><div class="l">R\xB2</div><div class="v">${fx(fit.r2, 3)}</div></div></div>
      <table class="eqtable"><tr><th>Tuning</th><th>K<sub>c</sub></th><th>τ<sub>I</sub> (min)</th></tr><tr><td>Current live loop</td><td>${j.kc}</td><td>${fx(j.ti * 1440, 2)}</td></tr><tr><td>SIMC, τ<sub>c</sub> = ${fx(k, 1)}θ</td><td>${fx(K, K < 10 ? 3 : 0)}</td><td>${fx(q, 2)}</td></tr></table>
      <div class="note">${r.loop === 'NO' ? 'The 10-minute analyser delay is not in this test (it measures the true state), so add it to θ before tuning tightly.' : r.loop === 'NH' ? 'Outer loop of a cascade: keep it at least 5× slower than the DO loop.' : `DO dynamics are fast (minutes). The current K<sub>c</sub> = ${j.kc} corresponds to τ<sub>c</sub> + θ ≈ ${fx(fit.tau / (Math.abs(fit.K) * j.kc), 1)} min in SIMC terms: a deliberately robust choice. θ is floored at 1 min for sensor and sampling lag.`}</div>`;
  }
  byId('idApply').addEventListener('click', () => {
    const idTune = res.idTune;
    if (!idTune) return;
    const A = plant.ctl[idTune.loop];
    A.kc = +idTune.kc.toPrecision(3);
    A.ti = idTune.ti / 1440;
    plant.bumpless();
    plant.log(`${idTune.loop} loop tuned from step test: Kc ${A.kc}, τI ${fx(idTune.ti, 2)} min`, 'sp');
    renderCtl();
    markEvent();
  });
  const EV_STRATS = {
    open: ['Open loop', COLORS[3]],
    pi: ['BSM1 default PI', COLORS[1]],
    abac: ['Ammonium-based (ABAC)', COLORS[2]],
    live: ['Live settings', COLORS[0]],
  };
  byId('evRun').addEventListener('click', async () => {
    const value = byId('evInf').value;
    const A = +byId('evS').value;
    const I = +byId('evD').value;
    const k = [...document.querySelectorAll('[data-ev]:checked')].map((v) => v.dataset.ev);
    if (!k.length) return;
    byId('evRun').disabled = true;
    const B = [];
    for (const H of k) {
      const K = plant.clone();
      K.inf = value;
      K.faults = K.faults.map(() => false);
      K.t = 7 - A;
      K.histT = -1000000000;
      K.delay = { NO: [], NH: [], eff: [] };
      if (H === 'open') {
        K.strategy = 'open';
        K.cmd.KLa = [0, 0, 240, 240, 84];
        K.cmd.Qa = PLANT.Qa0;
        K.cmd.Qr = PLANT.Qr0;
        K.cmd.Qw = PLANT.Qw0;
      }
      if (H === 'pi' || H === 'abac') {
        K.strategy = H;
        K.sp = { DO: 2, NO: 1, NH: 1 };
        K.ctl.DO.kc = 25;
        K.ctl.DO.ti = 0.002;
        K.ctl.NO.kc = 10000;
        K.ctl.NO.ti = 0.025;
        K.cmd.KLa = [0, 0, 240, 240, K.KLa[4]];
        K.cmd.Qr = PLANT.Qr0;
        K.cmd.Qw = PLANT.Qw0;
        K.bumpless();
      }
      await runAsync(K, A + I, 0.25, (q, j) => prog('evProg', `${EV_STRATS[H][0]}: ${fx((q / j) * (A + I), 1)} / ${A + I} d`));
      B.push({ k: H, r: evaluate(K.hist, 7, 7 + I), h: K.hist.filter((v) => v.t >= 7) });
    }
    byId('evRun').disabled = false;
    prog('evProg', '');
    res.ev = { res: B, inf: value, D: I };
    drawEval();
  });
  function drawEval() {
    const ev = res.ev;
    if (!ev) {
      ['evP1', 'evP2', 'evSc'].forEach((v) => drawChart(byId(v), { series: [], empty: 'Pick strategies and Evaluate.' }));
      return;
    }
    drawChart(byId('evP1'), {
      title: 'Effluent ammonium (g N/m³)',
      xlab: 'day',
      hlines: [{ y: LIMITS.SNH, label: 'limit 4', color: '#c5050c' }],
      series: ev.res.map((run) => ({
        pts: run.h.map((v) => [v.t, v.e.SNH]),
        color: EV_STRATS[run.k][1],
        width: run.k === 'live' ? 2.2 : 1.5,
        label: EV_STRATS[run.k][0],
      })),
    });
    drawChart(byId('evP2'), {
      title: 'Effluent total nitrogen (g N/m³)',
      xlab: 'day',
      hlines: [{ y: LIMITS.Ntot, label: 'limit 18', color: '#c5050c' }],
      series: ev.res.map((run) => ({ pts: run.h.map((v) => [v.t, v.e.Ntot]), color: EV_STRATS[run.k][1], width: run.k === 'live' ? 2.2 : 1.5 })),
    });
    drawChart(byId('evSc'), {
      title: 'Trade-off: EQI (lower is cleaner) against OCI (lower is cheaper)',
      xlab: 'OCI (–)',
      ylab: 'EQI (kg PU/d)',
      series: ev.res.map((run) => ({ pts: [[run.r.OCI, run.r.EQI]], color: EV_STRATS[run.k][1], dots: true, r: 7, label: EV_STRATS[run.k][0] })),
    });
    byId('evRes').innerHTML =
      `<table class="eqtable"><tr><th>Strategy</th><th>EQI</th><th>OCI</th><th>AE</th><th>PE</th><th>SP</th><th>NH₄ &gt; 4</th><th>N<sub>tot</sub> &gt; 18</th><th>TSS &gt; 30</th><th>mean NH₄</th><th>mean N<sub>tot</sub></th></tr>${ev.res.map((re) => `<tr><td>${EV_STRATS[re.k][0]}</td><td>${fx(re.r.EQI, 0)}</td><td>${fx(re.r.OCI, 0)}</td><td>${fx(re.r.AE, 0)}</td><td>${fx(re.r.PE, 0)}</td><td>${fx(re.r.SP, 0)}</td><td>${fx(re.r.viol.SNH, 1)} %</td><td>${fx(re.r.viol.Ntot, 1)} %</td><td>${fx(re.r.viol.TSS, 1)} %</td><td>${fx(re.r.mean.SNH, 2)}</td><td>${fx(re.r.mean.Ntot, 2)}</td></tr>`).join('')}</table>
      <div class="note">EQI in kg pollution units/d; AE and PE in kWh/d; SP in kg TSS/d; OCI = AE + PE + 5\xB7SP + ME. Influent: ${INFLUENT_NAMES[ev.inf]}. The synthetic influent resembles the BSM1 files but is not them, so expect the same ranking as the published results, not the same numbers. Load the official files (Operate → Influent) for exact benchmarking.</div>`;
  }
  const DS_RANGE = { DO: [0.5, 3], NO: [0.4, 3], NH: [0.4, 3], Qw: [200, 600], Qr: [9000, 36000], Vax: [500, 2000], KL34: [100, 340] },
    syncRange = () => {
      const w = DS_RANGE[byId('dsVar').value];
      byId('dsLo').value = w[0];
      byId('dsHi').value = w[1];
      if (byId('dsVar').value === 'Qw') {
        byId('dsS').value = 12;
        byId('dsS').dispatchEvent(new Event('input'));
      }
    };
  byId('dsVar').addEventListener('change', syncRange);
  syncRange();
  ['dsW', 'dsV'].forEach((v) =>
    byId(v).addEventListener('input', () => {
      if (res.ds) {
        rankSweep();
        drawSweep();
      }
    }),
  );
  byId('dsRun').addEventListener('click', async () => {
    const value = byId('dsVar').value;
    const lo = +byId('dsLo').value;
    const hi = +byId('dsHi').value,
      n = Math.max(3, Math.min(12, +byId('dsN').value | 0));
    const B = +byId('dsS').value;
    const H = +byId('dsE').value;
    byId('dsRun').disabled = true;
    const K = [];
    for (let i = 0; i < n; i++) {
      const j = lo + ((hi - lo) * i) / (n - 1);
      const ae = plant.clone();
      ae.inf = 'dry';
      ae.faults = ae.faults.map(() => false);
      let ve = null;
      if (value === 'DO') ae.sp.DO = j;
      if (value === 'NO') ae.sp.NO = j;
      if (value === 'NH') {
        ae.sp.NH = j;
        ae.strategy = 'abac';
        ae.bumpless();
      }
      if (value === 'Qw') ae.cmd.Qw = j;
      if (value === 'Qr') ae.cmd.Qr = j;
      if (value === 'KL34') {
        ae.cmd.KLa[2] = j;
        ae.cmd.KLa[3] = j;
      }
      if (value === 'Vax') ve = [j, j, 1333, 1333, 1333];
      const t = ae.t;
      await runAsync(ae, B + H, 0.5, (ie, ee) => prog('dsProg', `Point ${i + 1}/${n}: ${fx((ie / ee) * (B + H), 1)} / ${B + H} d`), ve);
      const et = evaluate(ae.hist, t + B, t + B + H);
      K.push({ x: j, r: et, V: ve });
    }
    byId('dsRun').disabled = false;
    prog('dsProg', '');
    res.ds = { v: value, pts: K, label: byId('dsVar').selectedOptions[0].textContent };
    rankSweep();
    drawSweep();
  });
  function rankSweep() {
    const ds = res.ds;
    const A = +byId('dsW').value,
      I = +byId('dsV').value;
    ds.pts.forEach((pt) => {
      pt.J = pt.r.OCI + A * pt.r.EQI;
      pt.ok = pt.r.viol.SNH <= I && pt.r.viol.Ntot <= I;
    });
    const pts = ds.pts.filter((pt) => pt.ok);
    ds.best = pts.length ? pts.reduce((acc, v) => (v.J < acc.J ? v : acc)) : null;
    byId('dsApply').disabled = !ds.best;
  }
  function drawSweep() {
    const ds = res.ds;
    if (!ds) {
      drawChart(byId('dsPar'), { series: [], empty: 'Run a sweep to map EQI against OCI.' });
      drawChart(byId('dsP2'), { series: [] });
      return;
    }
    const pts = ds.pts.filter((pt) => pt.ok),
      pts2 = ds.pts.filter((pt) => !pt.ok);
    drawChart(byId('dsPar'), {
      title: `EQI against OCI while varying ${ds.label}`,
      xlab: 'OCI (–)',
      ylab: 'EQI (kg PU/d)',
      series: [
        { pts: ds.pts.map((pt) => [pt.r.OCI, pt.r.EQI]), color: '#c5050c55', width: 1 },
        { pts: pts.map((pt) => [pt.r.OCI, pt.r.EQI]), color: '#c5050c', dots: true, r: 5, label: 'meets violation limit' },
        { pts: pts2.map((v) => [v.r.OCI, v.r.EQI]), color: '#8e9297', dots: true, r: 5, label: 'too many violations' },
        ...(ds.best ? [{ pts: [], marks: [[ds.best.r.OCI, ds.best.r.EQI]], color: '#282728', label: 'best J' }] : []),
      ],
    });
    drawChart(byId('dsP2'), {
      title: 'Aeration energy (kWh/d) and time above the NH₄ limit (% × 100)',
      xlab: ds.label,
      series: [
        { pts: ds.pts.map((pt) => [pt.x, pt.r.AE]), color: '#282728', label: 'AE' },
        { pts: ds.pts.map((pt) => [pt.x, pt.r.viol.SNH * 100]), color: '#c5050c', dash: [4, 3], label: 'NH₄ violation ×100' },
      ],
    });
    byId('dsRes').innerHTML =
      `<table class="eqtable"><tr><th>${ds.label}</th><th>EQI</th><th>OCI</th><th>AE</th><th>SP</th><th>NH₄ viol.</th><th>N<sub>tot</sub> viol.</th><th>J</th></tr>${ds.pts.map((pt) => `<tr${pt === ds.best ? ' class="best"' : ''}><td>${fx(pt.x, 2)}</td><td>${fx(pt.r.EQI, 0)}</td><td>${fx(pt.r.OCI, 0)}</td><td>${fx(pt.r.AE, 0)}</td><td>${fx(pt.r.SP, 0)}</td><td>${fx(pt.r.viol.SNH, 1)} %</td><td>${fx(pt.r.viol.Ntot, 1)} %</td><td>${fx(pt.J, 0)}</td></tr>`).join('')}</table><div class="note">${ds.best ? `Best: <b>${fx(ds.best.x, 2)}</b> (J = ${fx(ds.best.J, 0)}).` : 'No point meets the violation limit.'} The points trace a Pareto-type trade-off: more air or a longer sludge age buys a cleaner effluent at higher cost.</div>`;
  }
  byId('dsApply').addEventListener('click', () => {
    const ds = res.ds;
    const best = ds?.best;
    if (!best) return;
    const I = +best.x.toFixed(2);
    if (ds.v === 'DO') plant.sp.DO = I;
    if (ds.v === 'NO') plant.sp.NO = I;
    if (ds.v === 'NH') {
      plant.sp.NH = I;
      if (plant.strategy !== 'abac') plant.setStrategy('abac');
    }
    if (ds.v === 'Qw') plant.cmd.Qw = I;
    if (ds.v === 'Qr') plant.cmd.Qr = I;
    if (ds.v === 'KL34') {
      plant.cmd.KLa[2] = I;
      plant.cmd.KLa[3] = I;
    }
    if (ds.v === 'Vax') PLANT.V.splice(0, 2, I, I);
    plant.log(`Applied optimum: ${ds.label} = ${I}`, 'sp');
    renderCtl();
    syncOperate();
    markEvent();
  });
  const PCA_VARS = ['Q_in', 'DO₅', 'NO₃,₂', 'NH₄,₅', 'TSS₅', 'K_La5', 'Q_a', 'NH₄,e', 'TSS_e'],
    featOf = (b) => [b.Q0, b.m.DO[4], b.m.NO2, b.m.NH5, b.m.TSS5, b.KLa[4], b.Qa, b.m.effNH, b.m.effTSS],
    filterFeat = (b) => {
      let A = null;
      return b.map((v) => {
        const k = featOf(v);
        A = A ? A.map((v, i) => v + (k[i] - v) * 0.35) : k.slice();
        return A.slice();
      });
    };
  byId('pcTrain').addEventListener('click', () => {
    const R = +byId('pcN').value / 24,
      A = filterFeat(plant.hist.filter((v) => v.t >= plant.t - R)).slice(5);
    if (A.length < 40) {
      prog('pcProg', 'Not enough history yet: run the plant for a few hours first (or press +1 day).');
      return;
    }
    res.pca = pcaTrain(A);
    prog('pcProg', `Trained on ${A.length} samples (5-min) \xB7 ${res.pca.k} PCs explain ${fx(res.pca.expl * 100, 0)} %`);
    plant.log('PCA monitoring model trained', 'ok');
    drawMonitor();
  });
  byId('sigBuild').addEventListener('click', async () => {
    const R = [];
    byId('sigBuild').disabled = true;
    for (const q of FAULTS) {
      const plant2 = plant.clone();
      plant2.faults = plant2.faults.map(() => false);
      const twin = new Twin(plant2);
      plant2.twin = twin;
      plant2.hooks.push((p, dt) => twin.step(p, dt));
      await runAsync(plant2, 0.1);
      plant2.faults[q.id] = true;
      await runAsync(plant2, 0.5);
      R.push({ id: q.id, name: q.name, r: twin.rf.slice() });
      prog('sigProg', `Simulated F${q.id}`);
    }
    res.sig = R;
    byId('sigBuild').disabled = false;
    prog('sigProg', `${R.length} signatures recorded at the current operating point.`);
    drawMonitor();
  });
  document.querySelectorAll('[data-mf]').forEach((el) =>
    el.addEventListener('click', () => {
      const A = +el.dataset.mf;
      if (A) {
        plant.setFault(A, true);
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
    const hist = plant.hist.filter((v) => v.t >= plant.t - 1.5);
    const fn = (B) => (B.t - plant.t) * 24;
    if (res.pca) {
      const pca = res.pca;
      const H = filterFeat(hist),
        K = hist.map((v, i) => [fn(v), pcaScore(pca, H[i])]).slice(5);
      const q = Math.max(pca.T2lim, pca.Qlim) * 5;
      drawChart(byId('pcPlot'), {
        title: `PCA monitoring, last 36 h (${pca.k} PCs; values clipped at 5\xD7 limit)`,
        xlab: 'hours before now',
        yr: [0, q],
        hlines: [
          { y: pca.T2lim, label: 'T² 99 %', color: '#c5050c' },
          { y: pca.Qlim, label: 'Q 99 %', color: '#e08a1e' },
        ],
        series: [
          { pts: K.map(([ae, ve]) => [ae, Math.min(q, ve.T2)]), color: '#c5050c', label: 'Hotelling T²' },
          { pts: K.map(([ae, ve]) => [ae, Math.min(q, ve.Q)]), color: '#e08a1e', label: 'SPE Q' },
        ],
      });
      const j = K.at(-1)?.[1];
      res.pcNow = j;
      if (j)
        drawChart(byId('pcCont'), {
          title: 'Contributions now (bars: Q, dots: T²)',
          xlab: PCA_VARS.map((v, i) => `${i + 1}=${v}`).join(' '),
          xr: [0.4, 9.6],
          series: [
            { pts: j.cQ.map((v, i) => [i + 1, v]), color: '#e08a1e', bars: true },
            { pts: j.cT.map((v, i) => [i + 1, v]), color: '#c5050c', dots: true, r: 4 },
          ],
        });
    } else {
      drawChart(byId('pcPlot'), { series: [], empty: 'Train the PCA model on fault-free history first.' });
      drawChart(byId('pcCont'), { series: [] });
    }
    drawChart(byId('rsPlot'), {
      title: 'Twin residuals (normalised), last 36 h',
      xlab: 'hours before now',
      hlines: [
        { y: twin.thr, color: '#c5050c' },
        { y: -twin.thr, color: '#c5050c' },
      ],
      series: RESIDUALS.map(([label], i) => ({
        pts: hist.filter((v) => v.x).map((v) => [fn(v), Math.max(-8, Math.min(8, v.x.r[i]))]),
        color: COLORS[i],
        label,
      })),
    });
    let I = '';
    if (res.sig) {
      const rf = twin.rf;
      const dist = Math.hypot(...rf);
      const K = res.sig
        .map((v) => {
          const dist2 = Math.hypot(...v.r);
          return { ...v, cos: dist > 0.000001 && dist2 > 0.000001 ? rf.reduce((acc, v2, i) => acc + v2 * v.r[i], 0) / (dist * dist2) : 0 };
        })
        .sort((a, b) => b.cos - a.cos);
      I = `<h4>Most likely faults now ${Math.max(...rf.map(Math.abs)) < twin.thr ? '<small>(residuals below threshold: no fault indicated)</small>' : ''}</h4><table class="eqtable"><tr><th>Fault</th><th>Signature (${RESIDUALS.map((p) => p[0]).join(' · ')})</th><th>Match</th></tr>${K.slice(
        0,
        5,
      )
        .map((v) => `<tr><td>F${v.id} ${v.name}</td><td>${v.r.map((v) => fx(v, 1)).join(' · ')}</td><td>${fx(v.cos * 100, 0)} %</td></tr>`)
        .join('')}</table>`;
    }
    const k = res.pcNow
      ? res.pcNow.T2 > res.pca.T2lim || res.pcNow.Q > res.pca.Qlim
        ? '<b class="bad">PCA: abnormal</b>'
        : 'PCA: normal'
      : 'PCA: not trained';
    byId('mnRes').innerHTML =
      `<div class="kv"><div class="k">Status</div><div class="v">${k} \xB7 ${twin.alarm ? '<b class="bad">' + twin.alarm + '</b>' : 'twin residuals normal'}</div></div>${I}<div class="note">Rain and storm influent, or temperature changes, also break the PCA correlations and the 15 \xB0C twin. Distinguishing disturbances from faults is the real challenge in wastewater monitoring.</div>`;
  }
  async function replay(b, A, I) {
    b.strategy = 'open';
    b.noise = false;
    const k = [];
    for (let i = 0; i < A.length; i++) {
      const H = A[i];
      b.cmd.KLa = H.KLa.slice();
      b.cmd.Qa = H.Qa;
      b.cmd.Qr = H.Qr;
      b.cmd.Qw = H.Qw;
      b.Tdrv = H.T;
      const K = i + 1 < A.length ? A[i + 1].t - H.t : 5 * MINUTE;
      k.push(b.Z[4][9]);
      b.advance(K);
      if (i % 144 === 0) {
        if (I) prog('hyProg', I + ` ${fx(H.t - A[0].t, 1)} d`);
        await yieldNow();
      }
    }
    return k;
  }
  byId('hyRun').addEventListener('click', async () => {
    byId('hyRun').disabled = true;
    const b = +byId('hyD').value;
    let A = 2;
    const I = plant.clone();
    I.faults = I.faults.map(() => false);
    I.inf = 'dry';
    I.tempMode = 'vary';
    I.strategy = 'pi';
    I.bumpless();
    await runAsync(I, 0.5, 0.25, () => prog('hyProg', 'Warm-up…'));
    const fn = (he, t) => {
      const q = I.clone();
      q.ideal = true;
      q.t = t;
      q.delay = { NO: [], NH: [], eff: [] };
      q.Z = he.Z.map((v) => v.slice());
      q.X = he.X.slice();
      q.S = he.S.map((v) => v.slice());
      q.faults = q.faults.map(() => false);
      q.fs = { drift: 0, bulk: 0, frozen: null };
      return q;
    };
    const B = I.snapshot();
    const t = I.t;
    await runAsync(I, b, 0.25, (he, pe) => prog('hyProg', `Collecting training data ${fx((he / pe) * b, 1)} / ${b} d`));
    const K = I.snapshot();
    const t2 = I.t;
    I.tempMode = byId('hyTest').value;
    await runAsync(I, A, 0.25, (he, pe) => prog('hyProg', `Collecting test data ${fx((he / pe) * A, 1)} / ${A} d`));
    const hist = I.hist.filter((v) => v.t >= t - 1e-9 && v.t < t2 - 1e-9);
    const hist2 = I.hist.filter((v) => v.t >= t2 - 1e-9);
    const ve = await replay(fn(B, t), hist, 'ASM1 on training data');
    const Xe = await replay(fn(K, t2), hist2, 'ASM1 on test data');
    const fn2 = async (thetaA) => {
      const pe = fn(B, t);
      pe.thetaA = thetaA;
      const q = await replay(pe, hist, `Estimating θ_A = ${fx(thetaA, 3)}`);
      return Math.sqrt(q.reduce((acc, v, i) => acc + (v - hist[i].m.NH5) ** 2, 0) / q.length);
    };
    let ie = 1;
    let ee = 1.16;
    const Se = (Math.sqrt(5) - 1) / 2;
    let se = ee - Se * (ee - ie);
    let Pe = ie + Se * (ee - ie);
    let Ye = await fn2(se);
    let tt = await fn2(Pe);
    for (let i = 0; i < 7; i++) {
      if (Ye < tt) {
        ee = Pe;
        Pe = se;
        tt = Ye;
        se = ee - Se * (ee - ie);
        Ye = await fn2(se);
      } else {
        ie = se;
        se = Pe;
        Ye = tt;
        Pe = ie + Se * (ee - ie);
        tt = await fn2(Pe);
      }
    }
    const mt = (ie + ee) / 2;
    const st = fn(K, t2);
    st.thetaA = mt;
    const vt = await replay(st, hist2, 'Gray-box on test data');
    const X = fn(B, t);
    X.thetaA = mt;
    const Zt = await replay(X, hist, 'Gray-box on training data');
    const fn3 = (he, pe) => {
      const q = he[pe];
      const hist = he.slice(Math.max(0, pe - 12), pe + 1);
      const fn = (Ce) => hist.reduce((acc, v) => acc + Ce(v), 0) / hist.length;
      const v = q.t % 1;
      return [
        (q.T - 15) / 4,
        fn((Ce) => Ce.Q0) / 18446 - 1,
        fn((Ce) => Ce.infNH) / 31.56 - 1,
        q.KLa[4] / 200 - 0.7,
        q.m.DO[4] / 2 - 1,
        q.Qa / 40000 - 0.5,
        Math.sin(2 * Math.PI * v),
        Math.cos(2 * Math.PI * v),
      ];
    };
    const nt = +byId('hyNh').value;
    const Ve = new MLP(8, nt, 1, 3);
    const xt = new MLP(9, nt, 1, 5);
    let He = hist.map((v, i) => [fn3(hist, i), [v.m.NH5 / 3]]),
      D = hist.map((v, i) => [[...fn3(hist, i), Zt[i] / 3], [(v.m.NH5 - Zt[i]) / 3]]),
      E = 0;
    let J = 0;
    for (let i = 0; i < 400; i++) {
      for (let i = 0; i < 4; i++) {
        const fn = (Q) => Array.from({ length: 48 }, () => Q[(Math.random() * Q.length) | 0]);
        E = Ve.trainBatch(fn(He), 0.006);
        J = xt.trainBatch(fn(D), 0.006);
      }
      if (i % 40 === 0) {
        prog('hyProg', `Training neural nets ${i}/400`);
        await yieldNow();
      }
    }
    const ce = hist2.map((v, i) => 3 * Ve.fwd(fn3(hist2, i)).y[0]);
    const de = hist2.map((v, i) => vt[i] + 3 * xt.fwd([...fn3(hist2, i), vt[i] / 3]).y[0]);
    const recs2 = hist2.map((v) => v.m.NH5);
    const fn4 = (he) => Math.sqrt(he.reduce((acc, v, i) => acc + (v - recs2[i]) ** 2, 0) / he.length);
    res.hy = {
      recTe: hist2,
      recTr: hist,
      y: recs2,
      preds: { mech: Xe, gray: vt, nn: ce, hyb: de },
      rmse: { mech: fn4(Xe), gray: fn4(vt), nn: fn4(ce), hyb: fn4(de) },
      thA: mt,
      lb: E,
      lr: J,
      test: byId('hyTest').value,
    };
    byId('hyRun').disabled = false;
    prog('hyProg', '');
    drawHybrid();
  });
  const HY_MODELS = {
    mech: ['ASM1 at 15 °C (textbook)', '#8e9297', [5, 3]],
    gray: ['ASM1 + estimated θ_A (gray-box)', '#282728', [2, 2]],
    nn: ['Neural net only', '#e08a1e', []],
    hyb: ['Hybrid: gray-box ASM1 + neural correction', '#c5050c', []],
  };
  function drawHybrid() {
    const v = res.hy;
    if (!v) {
      drawChart(byId('hyP1'), { series: [], empty: 'Collect data, fit and validate.' });
      drawChart(byId('hyP2'), { series: [] });
      return;
    }
    const recTe = v.recTe.map((v) => v.t);
    drawChart(byId('hyP1'), {
      title: 'Tank-5 ammonium on unseen test days (g N/m³), simulated from inputs only',
      xlab: 'day',
      series: [
        { pts: v.recTe.map((v2, i) => [recTe[i], v.y[i]]), color: '#28272866', dots: true, r: 1.2, label: 'measured' },
        ...Object.entries(HY_MODELS).map(([I, [label, color, dash]]) => ({
          pts: v.preds[I].map((v, i) => [recTe[i], v]),
          color,
          dash,
          width: I === 'hyb' ? 2.4 : 1.6,
          label,
        })),
      ],
    });
    drawChart(byId('hyP2'), {
      title: 'Temperature: training (grey) and test (red)',
      xlab: 'day',
      series: [
        { pts: v.recTr.map((v) => [v.t, v.T]), color: '#8e9297' },
        { pts: v.recTe.map((v) => [v.t, v.T]), color: '#c5050c', width: 2 },
      ],
    });
    byId('hyRes').innerHTML = `<table class="eqtable"><tr><th>Model</th><th>RMSE NH₄,₅ on test (g N/m\xB3)</th></tr>${Object.entries(HY_MODELS)
      .map(([I, [k]]) => `<tr><td>${k}</td><td>${fx(v.rmse[I], 3)}</td></tr>`)
      .join('')}</table>
      <div class="kv"><div class="k">Estimated θ<sub>A</sub> (nitrifier growth Arrhenius)</div><div class="v">${fx(v.thA, 3)} (true plant 1.103)</div><div class="k">Neural-net training loss (black box / residual)</div><div class="v">${fx(v.lb, 4)} / ${fx(v.lr, 4)}</div></div>
      <div class="note">Best on this test: <b>${HY_MODELS[Object.keys(v.rmse).reduce((acc, v2) => (v.rmse[v2] < v.rmse[acc] ? v2 : acc))][0]}</b>. The true plant also scales heterotroph growth, decay and hydrolysis with temperature. The gray-box model estimates only θ<sub>A</sub>, and the hybrid adds a small network trained on what the gray-box still misses. A learned correction helps only when the residual is systematic and the training data cover the test conditions; otherwise it can add noise. The ASM1 models are simulated in free run from the recorded pump and aeration inputs. ${v.test === 'cold' ? 'The test is a cold snap outside the training range: compare how each model extrapolates.' : ''}</div>`;
  }
  return {
    draw(b) {
      if (b === 'ident') drawIdent();
      if (b === 'eval') drawEval();
      if (b === 'design') drawSweep();
      if (b === 'monitor') drawMonitor();
      if (b === 'hybrid') drawHybrid();
    },
    tick(b) {
      if (b === 'monitor') {
        const now = performance.now();
        if (now - (res.mt || 0) > 1500) {
          res.mt = now;
          drawMonitor();
        }
      }
    },
  };
}

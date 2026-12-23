// Quadruple-tank digital twin · labs.js
// The five labs: identification, control comparison, design and optimization, monitoring, hybrid modelling.
import { matMul, transpose, inverse } from './linalg.js';
import { PAR, steadyFromLevels, linearize, steadyFromVoltages, FAULTS, balances } from './model.js';
import { Twin } from './twin.js';
import { drawChart } from './chart.js';
import { byId, fx, yieldNow, fitFOPDT, COLORS, fopdtCurve, pcaTrain, pcaScore, MLP } from './labtools.js';

// builds the Labs workspace; every experiment runs on clones of the live plant and only the Apply buttons change it
export function initLabs(n) {
  const { plant, twin, markEvent, renderCtl, syncFaults } = n;
  const meanVolt = () => {
    const hist = plant.hist.filter((v) => v.t >= plant.t - 90);
    return hist.length > 5 ? [0, 1].map((v) => hist.reduce((acc, v2) => acc + v2.v[v], 0) / hist.length) : plant.v.slice();
  };
  const res = {};
  const prog = (id, txt) => {
    const H = byId(id);
    if (H) H.textContent = txt;
  };
  const options = (R, L) => R.map(([H, U]) => `<option value="${H}" ${H === L ? 'selected' : ''}>${U}</option>`).join('');
  byId('labBody').innerHTML = `
  <div class="tabpage" data-group="lab" data-page="ident"><div class="labgrid"><div class="lctl">
    <p class="hint">Open-loop step tests on a copy of the rig (manual mode at the current pump voltages). Each pump is stepped in turn and first-order-plus-dead-time models are fitted to h₁ and h₂, giving the full 2\xD72 process model.</p>
    <label>Step size <output id="o_idDu">0.5</output> V<input type="range" id="idDu" min="-1.5" max="1.5" step="0.1" value="0.5"></label>
    <label>Record for <output id="o_idH">10</output> min<input type="range" id="idH" min="3" max="25" step="1" value="10"></label>
    <button class="primary wide" id="idRun">Run step tests (pump 1, then pump 2)</button><div class="prog" id="idProg"></div>
    <label>Closed-loop speed τ<sub>c</sub>/τ <output id="o_idTc">0.35</output><input type="range" id="idTc" min="0.1" max="1.5" step="0.05" value="0.35"></label>
    <label>Pairing to tune<select id="idPair"><option value="diag">diagonal (h₁←v₁, h₂←v₂)</option><option value="off">off-diagonal (h₁←v₂, h₂←v₁)</option></select></label>
    <button class="wide" id="idApply" disabled>Apply SIMC tuning to the live PI loops</button>
  </div><div class="lfig"><canvas id="idPlot" class="fig1"></canvas><div id="idRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="ctrl" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Run the same scenario on identical copies of the rig under different controllers, using each controller's current settings.</p>
    <label>Scenario<select id="ccScen"><option value="h1">Set-point step h₁ +2 cm</option><option value="h2">Set-point step h₂ +2 cm</option><option value="both">Both set-points +1.5 cm</option><option value="10">Disturbance: inflow into tank 3 (F10)</option><option value="11">Random inflows into tanks 3 and 4 (F11)</option><option value="4">Pump 1 wear (F4)</option></select></label>
    <label>Duration <output id="o_ccH">12</output> min<input type="range" id="ccH" min="4" max="40" step="1" value="12"></label>
    <h4>Controllers</h4>
    <label class="row"><input type="checkbox" data-cc="pi-diag" checked> Decentralized PI, diagonal pairing</label>
    <label class="row"><input type="checkbox" data-cc="pi-off" checked> Decentralized PI, off-diagonal pairing</label>
    <label class="row"><input type="checkbox" data-cc="decoupled" checked> Decoupled PI</label>
    <label class="row"><input type="checkbox" data-cc="mpc" checked> MPC</label>
    <button class="primary wide" id="ccRun">Compare</button><div class="prog" id="ccProg"></div>
    <div class="note">Try it in both P− and P+ (Operate tab). With the right-half-plane zero in P+, the diagonal PI and the decoupler slow down or oscillate, while MPC handles the coupling and the 0–10 V limits.</div>
  </div><div class="lfig"><canvas id="ccP1" class="fig3"></canvas><canvas id="ccP2" class="fig3"></canvas><canvas id="ccU" class="fig3"></canvas><div id="ccRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="design" hidden><div class="labgrid"><div class="lctl">
    <h4>Valve-split design map</h4>
    <p class="hint">Each point is a choice of (γ₁, γ₂). Colour shows the RGA λ₁₁: red regions favour the diagonal pairing, grey regions the off-diagonal pairing. Below the dashed line γ₁+γ₂ = 1 the rig is non-minimum phase. Click the map to pick a design.</p>
    <div class="kv" id="dmPick"></div>
    <button class="wide" id="dmApply" disabled>Apply picked γ to the live rig</button>
    <h4>Steady-state optimization</h4>
    <label>Objective<select id="opObj"><option value="power">Minimise pump power Σ v\xB2</option><option value="margin">Maximise overflow margin of upper tanks</option><option value="interact">Minimise interaction |λ₁₁ − 1|</option></select></label>
    <label class="row"><input type="checkbox" id="opMP" checked> Require minimum phase (γ₁+γ₂ ≥ 1.05)</label>
    <label>Upper-tank limit <output id="o_opZ">18</output> cm<input type="range" id="opZ" min="8" max="20" step="0.5" value="18"></label>
    <button class="primary wide" id="opRun">Optimize γ for the current set-points</button>
    <div class="note" id="opNote"></div>
    <button class="wide" id="opApply" disabled>Apply optimum to the live rig</button>
  </div><div class="lfig"><canvas id="dmPlot" class="fig1" style="height:360px"></canvas><canvas id="owPlot" class="fig2" style="height:300px"></canvas><div class="note" id="owNote"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="monitor" hidden><div class="labgrid"><div class="lctl">
    <h4>Data-driven monitoring (PCA)</h4>
    <p class="hint">Train a principal-component model on recent fault-free operation (h₁…h₄, v₁, v₂), then watch Hotelling's T\xB2 and the squared prediction error Q.</p>
    <label>Train on the last <output id="o_pcN">10</output> min<input type="range" id="pcN" min="3" max="30" step="1" value="10"></label>
    <button class="primary wide" id="pcTrain">Train PCA on live history</button><div class="prog" id="pcProg"></div>
    <h4>Model-based diagnosis</h4>
    <p class="hint">Simulates every fault on copies of the rig to record its residual signature, then ranks the live residual against them.</p>
    <button class="wide" id="sigBuild">Build fault-signature library</button><div class="prog" id="sigProg"></div>
    <h4>Inject</h4>
    <div class="presets"><button data-mf="2">F2 clog T3</button><button data-mf="4">F4 pump wear</button><button data-mf="7">F7 sensor bias</button><button data-mf="1">F1 leak T1</button><button data-mf="0">Clear faults</button></div>
  </div><div class="lfig"><canvas id="pcPlot" class="fig2"></canvas><canvas id="pcCont" class="fig3"></canvas><canvas id="rsPlot" class="fig3"></canvas><div id="mnRes"></div></div></div></div>

  <div class="tabpage" data-group="lab" data-page="hybrid" hidden><div class="labgrid"><div class="lctl">
    <p class="hint">Compare four models of the rig on data they have never seen: textbook physics, physics with re-estimated parameters, a neural network alone, and physics plus a neural-network correction.</p>
    <label class="row"><input type="checkbox" id="hyNon" checked> Rig has unmodelled effects (discharge coefficient, pump curve, valve leakage)</label>
    <label>Training excitation \xB1 <output id="o_hyA">1.0</output> V<input type="range" id="hyA" min="0.3" max="2.5" step="0.1" value="1"></label>
    <label>Training length <output id="o_hyT">30</output> min<input type="range" id="hyT" min="10" max="90" step="5" value="30"></label>
    <label>Test shift of mean voltage <output id="o_hyS">0.0</output> V<input type="range" id="hyS" min="-1.5" max="2" step="0.1" value="0"></label>
    <button class="primary wide" id="hyData">1 \xB7 Collect training and test data</button><div class="prog" id="hyProg1"></div>
    <label>Neural net hidden units <output id="o_hyNh">12</output><input type="range" id="hyNh" min="4" max="32" step="2" value="12"></label>
    <label>Training epochs <output id="o_hyEp">300</output><input type="range" id="hyEp" min="50" max="1000" step="50" value="300"></label>
    <button class="primary wide" id="hyFit" disabled>2 \xB7 Fit models and validate</button><div class="prog" id="hyProg2"></div>
    <div class="note">Shift the test mean to probe extrapolation: the pure neural net degrades outside its training range, while physics-based structure carries over.</div>
  </div><div class="lfig"><canvas id="hyP1" class="fig2"></canvas><canvas id="hyP2" class="fig3"></canvas><div id="hyRes"></div></div></div></div>`;
  document.querySelectorAll('#labBody input[type=range]').forEach((el) => {
    const L = byId('o_' + el.id);
    if (L) {
      const d = (el.step.split('.')[1] || '').length,
        f = () => (L.textContent = (+el.value).toFixed(d));
      el.addEventListener('input', f);
      f();
    }
  });
  byId('idRun').addEventListener('click', async () => {
    const R = +byId('idDu').value;
    const L = +byId('idH').value * 60;
    let H = 60;
    const U = [];
    byId('idRun').disabled = true;
    for (let i = 0; i < 2; i++) {
      const E = plant.clone();
      E.mode = 'manual';
      E.vman = meanVolt();
      E.advance(120);
      const z = [];
      const X = [[], [], [], []];
      for (let j = 0; j <= H + L; j += 2) {
        if (j === H) E.vman[i] = Math.min(10, Math.max(0, E.vman[i] + R));
        E.advance(2);
        z.push(j);
        for (let i = 0; i < 4; i++) X[i].push(E.y[i]);
        if (z.length % 150 === 0) {
          prog('idProg', `Pump ${i + 1}: ${fx(j / 60, 0)} / ${fx((H + L) / 60, 0)} min`);
          await yieldNow();
        }
      }
      U.push({ ts: z, ys: X, fits: [0, 1].map((v) => fitFOPDT(z, X[v], H, R)) });
    }
    byId('idRun').disabled = false;
    prog('idProg', '');
    byId('idApply').disabled = false;
    res.id = { du: R, pre: H, out: U, lin: plant.lin };
    drawIdent();
  });
  ['idTc', 'idPair'].forEach((v) => byId(v).addEventListener('input', () => drawIdent()));
  function drawIdent() {
    const id = res.id;
    if (!id) {
      drawChart(byId('idPlot'), { series: [], empty: 'Run the step tests to identify the 2×2 model.' });
      return;
    }
    const L = [];
    const H = ['h₁', 'h₂'];
    id.out.forEach((v, i) =>
      [0, 1].forEach((v2) => {
        const Me = COLORS[2 * i + v2];
        L.push({ pts: v.ts.map((v3, i) => [v3 / 60, v.ys[v2][i]]), color: Me, dots: true, r: 1.3, label: `${H[v2]} after v${i + 1} step` });
        L.push({ pts: fopdtCurve(v.fits[v2], v.ts, id.pre, id.du).map(([Ee, we]) => [Ee / 60, we]), color: Me, width: 2 });
      }),
    );
    drawChart(byId('idPlot'), {
      title: `Responses to ${fx(id.du, 1)} V steps (dots) and FOPDT fits (lines)`,
      xlab: 'time (min)',
      ylab: 'level (cm)',
      vlines: [{ x: id.pre / 60, label: 'step' }],
      series: L,
    });
    const U = [
      [id.out[0].fits[0].K, id.out[1].fits[0].K],
      [id.out[0].fits[1].K, id.out[1].fits[1].K],
    ];
    const q = (U[0][0] * U[1][1]) / (U[0][0] * U[1][1] - U[0][1] * U[1][0]);
    const lin = id.lin;
    const value = byId('idPair').value;
    const X = +byId('idTc').value;
    const fn = (ne, ue) => id.out[ue].fits[ne];
    const te = (
      value === 'diag'
        ? [
            [0, 0],
            [1, 1],
          ]
        : [
            [0, 1],
            [1, 0],
          ]
    ).map(([i, j]) => {
      const ae = fn(i, j);
      const Me = Math.max(X * ae.tau, ae.th, 3);
      return { kc: ae.tau / (ae.K * (Me + ae.th)), ti: Math.min(ae.tau, 4 * (Me + ae.th)), i, j };
    });
    res.idTune = { pair: value, tun: te };
    const fn2 = (ne) => `${fx(ne.K, 2)} \xB7 τ ${fx(ne.tau, 0)} s \xB7 θ ${fx(ne.th, 0)} s \xB7 R\xB2 ${fx(ne.r2, 3)}`;
    byId('idRes').innerHTML = `<table class="eqtable"><tr><th></th><th>Pump 1 (v₁)</th><th>Pump 2 (v₂)</th></tr>
      <tr><td>h₁ identified</td><td>${fn2(fn(0, 0))}</td><td>${fn2(fn(0, 1))}</td></tr><tr><td>h₂ identified</td><td>${fn2(fn(1, 0))}</td><td>${fn2(fn(1, 1))}</td></tr>
      <tr><td>h₁ from linearisation</td><td>${fx(lin.G0[0][0], 2)} \xB7 T₁ ${fx(lin.Tc[0], 0)} s</td><td>${fx(lin.G0[0][1], 2)} \xB7 T₁, T₃ = ${fx(lin.Tc[0], 0)}, ${fx(lin.Tc[2], 0)} s</td></tr>
      <tr><td>h₂ from linearisation</td><td>${fx(lin.G0[1][0], 2)} \xB7 T₂, T₄ = ${fx(lin.Tc[1], 0)}, ${fx(lin.Tc[3], 0)} s</td><td>${fx(lin.G0[1][1], 2)} \xB7 T₂ ${fx(lin.Tc[1], 0)} s</td></tr></table>
      <div class="kpis k4"><div class="kpi"><div class="l">RGA λ₁₁ from data</div><div class="v">${fx(q, 2)}</div></div><div class="kpi"><div class="l">RGA λ₁₁ theory</div><div class="v">${fx(lin.lam, 2)}</div><div class="l2">γ₁γ₂ / (γ₁+γ₂−1)</div></div>
      <div class="kpi"><div class="l">Recommended pairing</div><div class="v"><small>${q > 0.5 ? 'diagonal' : 'off-diagonal'}</small></div></div><div class="kpi"><div class="l">Zero (theory)</div><div class="v">${fx(Math.max(...lin.zeros), 4)}<small> s⁻\xB9</small></div></div></div>
      <table class="eqtable"><tr><th>SIMC loop (${value})</th><th>K<sub>c</sub> (V/cm)</th><th>τ<sub>I</sub> (s)</th></tr>${te.map((v) => `<tr><td>h${v.i + 1} ← v${v.j + 1}</td><td>${fx(v.kc, 3)}</td><td>${fx(v.ti, 0)}</td></tr>`).join('')}</table>
      <div class="note">Cross-couplings (h₁←v₂, h₂←v₁) are second order through the upper tanks, so their fitted "dead time" is really the lag of the upper tank. SIMC with τc = ${fx(X, 2)}\xB7τ ignores interaction; check the result in the control-comparison lab.</div>`;
  }
  byId('idApply').addEventListener('click', () => {
    const idTune = res.idTune;
    if (idTune) {
      if (plant.pairing !== idTune.pair) plant.setPairing(idTune.pair);
      idTune.tun.forEach((v, i) => {
        plant.pi[i].kc = +v.kc.toFixed(3);
        plant.pi[i].ti = +v.ti.toFixed(0);
      });
      if (plant.mode !== 'pi') plant.setMode('pi');
      plant.bumpless();
      plant.log('PI loops tuned from identified models (SIMC)', 'sp');
      renderCtl();
      markEvent();
    }
  });
  const CC_MODES = {
    'pi-diag': ['PI diagonal', COLORS[1]],
    'pi-off': ['PI off-diagonal', COLORS[3]],
    decoupled: ['Decoupled PI', COLORS[2]],
    mpc: ['MPC', COLORS[0]],
  };
  byId('ccRun').addEventListener('click', async () => {
    const value = byId('ccScen').value;
    const L = +byId('ccH').value * 60;
    const H = [...document.querySelectorAll('[data-cc]:checked')].map((v) => v.dataset.cc);
    if (!H.length) return;
    const U = H.map((mode) => {
      const z = plant.clone();
      z.faults = z.faults.map(() => false);
      if (mode === 'pi-diag' || mode === 'pi-off') {
        const X = mode === 'pi-diag' ? 'diag' : 'off';
        if (z.pairing !== X) {
          z.pairing = X;
          z.pi = z.defaultPI(X);
        }
        z.mode = 'pi';
      } else {
        z.mode = mode;
      }
      z.relin();
      z.bumpless();
      return { k: mode, q: z, ts: [], y: [[], []], r: [[], []], v: [[], []], z: 0, tv: 0 };
    });
    byId('ccRun').disabled = true;
    let q = 20;
    for (let i = 0; i <= q + L; i += 2) {
      for (const z of U) {
        const q2 = z.q;
        if (i === q) {
          if (value === 'h1') {
            q2.r[0] += 2;
          } else {
            if (value === 'h2') {
              q2.r[1] += 2;
            } else {
              if (value === 'both') {
                q2.r[0] += 1.5;
                q2.r[1] += 1.5;
              } else {
                q2.faults[+value] = true;
              }
            }
          }
          q2.relin();
          if (q2.mode === 'mpc') q2.buildMPC();
        }
        const v = q2.v.slice();
        q2.advance(2);
        z.ts.push(i / 60);
        for (let i = 0; i < 2; i++) {
          z.y[i].push(q2.y[i]);
          z.r[i].push(q2.r[i]);
          z.v[i].push(q2.v[i]);
          z.tv += Math.abs(q2.v[i] - v[i]);
        }
        z.z = Math.max(z.z, q2.h[2], q2.h[3]);
      }
      if (i % 120 === 0) {
        prog('ccProg', `${fx(i / 60, 0)} / ${fx((q + L) / 60, 0)} min`);
        await yieldNow();
      }
    }
    byId('ccRun').disabled = false;
    prog('ccProg', '');
    for (const E of U) {
      E.iae = [0, 1].map((v) => E.y[v].reduce((acc, v2, i) => acc + Math.abs(v2 - E.r[v][i]) * 2, 0));
      E.ov = [0, 1].map((v) => Math.max(0, ...E.y[v].map((v2, i) => (v2 - E.r[v][i]) * Math.sign(E.r[v].at(-1) - E.r[v][0] || 1))));
    }
    res.cc = { runs: U, sc: value };
    drawCompare();
  });
  function drawCompare() {
    const cc = res.cc;
    if (!cc) {
      ['ccP1', 'ccP2', 'ccU'].forEach((v) => drawChart(byId(v), { series: [], empty: 'Pick a scenario and controllers, then Compare.' }));
      return;
    }
    for (const L of [0, 1])
      drawChart(byId(['ccP1', 'ccP2'][L]), {
        title: `Tank ${L + 1} level (cm)`,
        xlab: 'time (min)',
        series: [
          { pts: cc.runs[0].ts.map((v, i) => [v, cc.runs[0].r[L][i]]), color: '#646569', dash: [5, 4], width: 1.2, label: 'set-point' },
          ...cc.runs.map((run) => ({
            pts: run.ts.map((v, i) => [v, run.y[L][i]]),
            color: CC_MODES[run.k][1],
            width: run.k === 'mpc' ? 2.2 : 1.6,
            label: CC_MODES[run.k][0],
          })),
        ],
      });
    drawChart(byId('ccU'), {
      title: 'Pump voltages (V): solid v₁, dashed v₂',
      xlab: 'time (min)',
      yr: [0, 10.3],
      hlines: [{ y: 10, label: 'limit 10 V', color: '#c5050c' }],
      series: cc.runs.flatMap((run) => [
        { pts: run.ts.map((v, i) => [v, run.v[0][i]]), color: CC_MODES[run.k][1] },
        { pts: run.ts.map((v, i) => [v, run.v[1][i]]), color: CC_MODES[run.k][1], dash: [4, 3] },
      ]),
    });
    byId('ccRes').innerHTML =
      `<table class="eqtable"><tr><th>Controller</th><th>IAE h₁ (cm\xB7s)</th><th>IAE h₂ (cm\xB7s)</th><th>Max overshoot h₁ / h₂ (cm)</th><th>Max upper level (cm)</th><th>Pump travel (V)</th></tr>${cc.runs.map((run) => `<tr><td>${CC_MODES[run.k][0]}</td><td>${fx(run.iae[0], 0)}</td><td>${fx(run.iae[1], 0)}</td><td>${fx(run.ov[0], 2)} / ${fx(run.ov[1], 2)}</td><td>${fx(run.z, 1)}${run.z >= PAR.hmax - 0.01 ? ' <b class="bad">overflow</b>' : ''}</td><td>${fx(run.tv, 1)}</td></tr>`).join('')}</table>`;
  }
  let NG = 46;
  let mapCache = null;
  function designMap() {
    const R = plant.k.join() + plant.r.join();
    if (mapCache && mapCache.key === R) return mapCache;
    const L = [];
    for (let i = 0; i < NG; i++)
      for (let j = 0; j < NG; j++) {
        const q = 0.02 + (0.96 * (i + 0.5)) / NG;
        const E = 0.02 + (0.96 * (j + 0.5)) / NG;
        const z = (q * E) / (q + E - 1),
          X = steadyFromLevels(plant.r, [q, E], plant.k);
        L.push({ g1: q, g2: E, lam: z, feas: X.feasible });
      }
    return (mapCache = { key: R, cells: L });
  }
  function drawDesignMap() {
    const dmPlotEl = byId('dmPlot');
    if (!dmPlotEl || dmPlotEl.offsetParent === null) return;
    const dpr = Math.min(2, devicePixelRatio);
    const clientWidth = dmPlotEl.clientWidth;
    const clientHeight = dmPlotEl.clientHeight;
    dmPlotEl.width = clientWidth * dpr;
    dmPlotEl.height = clientHeight * dpr;
    const g = dmPlotEl.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, clientWidth, clientHeight);
    let E = 52;
    let z = 150;
    let X = 24;
    let ee = 34,
      se = Math.min(clientWidth - E - z, clientHeight - X - ee);
    const fn = (we) => E + we * se;
    const fn2 = (we) => X + (1 - we) * se;
    const ne = designMap(),
      ue = (se / NG) * 0.96 + 1;
    for (const cell of ne.cells) {
      const lam = cell.lam;
      let Xe;
      if (lam < 0) {
        Xe = `rgba(40,39,40,${Math.min(0.55, 0.12 + 0.1 * Math.log10(1 + Math.abs(lam)) * 3)})`;
      } else {
        const Ve = Math.min(1, Math.abs(Math.log(Math.max(lam, 0.001))) / 2.5);
        Xe = lam >= 0.5 ? `rgba(197,5,12,${(0.75 - 0.6 * Ve).toFixed(2)})` : `rgba(142,146,151,${(0.25 + 0.4 * (1 - Ve)).toFixed(2)})`;
      }
      g.fillStyle = Xe;
      g.fillRect(fn(cell.g1) - ue / 2, fn2(cell.g2) - ue / 2, ue, ue);
      if (!cell.feas) {
        g.fillStyle = '#ffffffaa';
        g.fillRect(fn(cell.g1) - ue / 2, fn2(cell.g2) - ue / 2, ue, ue);
      }
    }
    g.strokeStyle = '#282728';
    g.setLineDash([6, 4]);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(fn(0), fn2(1));
    g.lineTo(fn(1), fn2(0));
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 1;
    g.strokeStyle = '#28272855';
    g.strokeRect(fn(0), fn2(1), se, se);
    g.font = '500 10.5px "Red Hat Mono",monospace';
    g.fillStyle = '#646569';
    for (const we of [0, 0.25, 0.5, 0.75, 1]) {
      g.textAlign = 'center';
      g.fillText(we, fn(we), fn2(0) + 14);
      g.textAlign = 'right';
      g.fillText(we, fn(0) - 5, fn2(we) + 3);
    }
    g.font = '600 11px "Red Hat Text",sans-serif';
    g.fillStyle = '#282728';
    g.textAlign = 'left';
    g.fillText('RGA λ₁₁ over valve splits; faded = set-points unreachable', E, 14);
    g.textAlign = 'center';
    g.fillText('γ₁', fn(0.5), clientHeight - 6);
    g.save();
    g.translate(14, fn2(0.5));
    g.rotate(-Math.PI / 2);
    g.fillText('γ₂', 0, 0);
    g.restore();
    g.textAlign = 'left';
    g.font = '600 10.5px "Red Hat Text",sans-serif';
    g.fillStyle = '#282728';
    g.fillText('minimum phase', fn(0.62), fn2(0.95));
    g.fillText('non-minimum phase', fn(0.05), fn2(0.06));
    const fn3 = (we, Qe, Xe, fillStyle, Y) => {
      g.fillStyle = fillStyle;
      g.strokeStyle = fillStyle;
      g.beginPath();
      g.arc(fn(we), fn2(Qe), Y ? 7 : 4.5, 0, 7);
      if (Y) {
        g.lineWidth = 2.2;
        g.stroke();
        g.lineWidth = 1;
      } else {
        g.fill();
      }
      g.fillStyle = '#282728';
      g.textAlign = we > 0.8 ? 'right' : 'left';
      g.fillText(Xe, fn(we) + (we > 0.8 ? -10 : 9), fn2(Qe) + 4);
      g.textAlign = 'left';
    };
    fn3(0.7, 0.6, 'P−', '#282728');
    fn3(0.43, 0.34, 'P+', '#282728');
    fn3(plant.gamSet[0], plant.gamSet[1], 'live', '#c5050c', true);
    if (res.pick) fn3(res.pick[0], res.pick[1], 'picked', '#e08a1e', true);
    if (res.opt) fn3(res.opt.g1, res.opt.g2, 'optimum', '#9b0000', true);
    const Me = fn(1) + 18;
    [
      ['rgba(197,5,12,0.75)', 'λ ≈ 1: diagonal, weak coupling'],
      ['rgba(197,5,12,0.3)', 'λ > 0.5, strong coupling'],
      ['rgba(142,146,151,0.55)', '0 < λ < 0.5: off-diagonal'],
      ['rgba(40,39,40,0.4)', 'λ < 0: off-diagonal (P+ side)'],
    ].forEach(([fillStyle, Qe], i) => {
      g.fillStyle = fillStyle;
      g.fillRect(Me, X + 10 + i * 34, 14, 14);
      g.fillStyle = '#282728';
      g.font = '500 10.5px "Red Hat Text",sans-serif';
      wrapText(g, Qe, Me + 20, X + 20 + i * 34, z - 30);
    });
    dmPlotEl.onclick = (we) => {
      const rect = dmPlotEl.getBoundingClientRect();
      const Xe = (we.clientX - rect.left - E) / se;
      const Ve = 1 - (we.clientY - rect.top - X) / se;
      if (!(Xe < 0.02 || Xe > 0.98 || Ve < 0.02 || Ve > 0.98)) {
        res.pick = [+Xe.toFixed(2), +Ve.toFixed(2)];
        renderPick();
        drawDesignMap();
      }
    };
    drawWindow();
  }
  function wrapText(R, L, H, U, q) {
    let E = L.split(' '),
      z = '';
    for (const X of E) {
      if (R.measureText(z + X).width > q) {
        R.fillText(z, H, U);
        z = '';
        U += 12;
      }
      z += X + ' ';
    }
    R.fillText(z, H, U);
  }
  function renderPick() {
    const pick = res.pick;
    if (!pick) {
      byId('dmPick').innerHTML = '<div class="k">Picked design</div><div class="v">click the map</div>';
      return;
    }
    const L = steadyFromLevels(plant.r, pick, plant.k);
    const H = linearize(L.h, pick, plant.k);
    byId('dmPick').innerHTML =
      `<div class="k">Picked γ₁, γ₂</div><div class="v">${pick[0]}, ${pick[1]}</div><div class="k">RGA λ₁₁</div><div class="v">${fx(H.lam, 2)}</div><div class="k">Zeros (s⁻\xB9)</div><div class="v">${fx(H.zeros[0], 4)}, ${fx(H.zeros[1], 4)}</div><div class="k">Pumps needed</div><div class="v">${fx(L.v[0], 2)} / ${fx(L.v[1], 2)} V</div><div class="k">Upper tanks</div><div class="v">${fx(L.h[2], 1)} / ${fx(L.h[3], 1)} cm</div><div class="k">Reachable</div><div class="v">${L.feasible ? 'yes' : '<b class="bad">no</b>'}</div>`;
    byId('dmApply').disabled = !L.feasible;
  }
  byId('dmApply').addEventListener('click', () => {
    const pick = res.pick;
    if (pick) {
      plant.setGamma(0, pick[0]);
      plant.setGamma(1, pick[1]);
      markEvent();
      drawDesignMap();
    }
  });
  function drawWindow() {
    const R = [];
    const L = [];
    const gamSet = plant.gamSet;
    for (let i = 0; i <= 40; i++)
      for (let j = 0; j <= 40; j++) {
        const E = [(10 * i) / 40, (10 * j) / 40];
        const z = steadyFromVoltages(E, gamSet, plant.k);
        if (!(z[0] > 21 || z[1] > 21)) (z[2] <= PAR.hmax && z[3] <= PAR.hmax && z[0] <= PAR.hmax && z[1] <= PAR.hmax ? R : L).push([z[0], z[1], E]);
      }
    drawChart(byId('owPlot'), {
      title: `Operating window for γ = (${fx(gamSet[0], 2)}, ${fx(gamSet[1], 2)}): steady (h₁, h₂) reachable with 0–10 V`,
      xlab: 'h₁ (cm)',
      ylab: 'h₂ (cm)',
      xr: [0, 20.5],
      yr: [0, 20.5],
      series: [
        { pts: L.map((v) => [v[0], v[1]]), color: '#28272833', dots: true, r: 2, label: 'an upper tank overflows' },
        { pts: R.map((v) => [v[0], v[1]]), color: '#c5050c66', dots: true, r: 2.2, label: 'feasible' },
        { pts: [], marks: [[plant.r[0], plant.r[1]]], color: '#282728', label: 'set-point' },
      ],
    });
    byId('owNote').textContent =
      'Each dot is the steady state for one pump-voltage pair. The cross-feed makes the reachable set a sheared parallelogram; in P+ most flow goes to the upper tanks, so high h₁ and h₂ quickly overflow tanks 3 and 4.';
  }
  byId('opRun').addEventListener('click', () => {
    const value = byId('opObj').value;
    const checked = byId('opMP').checked,
      H = +byId('opZ').value;
    let U = null;
    for (let i = 5; i <= 95; i++)
      for (let j = 5; j <= 95; j++) {
        const X = i / 100;
        const ee = j / 100;
        if (checked && X + ee < 1.05) continue;
        const se = steadyFromLevels(plant.r, [X, ee], plant.k);
        if (!se.v.every((v) => v >= 0.2 && v <= 9.8) || se.h[2] > H || se.h[3] > H) continue;
        const te = (X * ee) / (X + ee - 1);
        const W =
          value === 'power'
            ? se.v[0] ** 2 + se.v[1] ** 2
            : value === 'margin'
              ? -Math.min(H - se.h[2], H - se.h[3])
              : Math.abs(te - 1) + 0.001 * (se.v[0] ** 2 + se.v[1] ** 2);
        if (!U || W < U.J) U = { J: W, g1: X, g2: ee, ss: se, lam: te };
      }
    res.opt = U;
    byId('opApply').disabled = !U;
    const q = steadyFromLevels(plant.r, plant.gamSet, plant.k);
    byId('opNote').innerHTML = U
      ? `Optimum γ = (${U.g1}, ${U.g2}), pumps ${fx(U.ss.v[0], 2)} / ${fx(U.ss.v[1], 2)} V (Σv\xB2 = ${fx(U.ss.v[0] ** 2 + U.ss.v[1] ** 2, 1)} vs ${fx(q.v[0] ** 2 + q.v[1] ** 2, 1)} now), upper tanks ${fx(U.ss.h[2], 1)} / ${fx(U.ss.h[3], 1)} cm, λ₁₁ = ${fx(U.lam, 2)}.`
      : '<b class="bad">No feasible γ</b> for these set-points and limits.';
    drawDesignMap();
  });
  byId('opApply').addEventListener('click', () => {
    const opt = res.opt;
    if (opt) {
      plant.setGamma(0, opt.g1);
      plant.setGamma(1, opt.g2);
      markEvent();
      drawDesignMap();
    }
  });
  const PCA_VARS = ['h₁', 'h₂', 'h₃', 'h₄', 'v₁', 'v₂'],
    featOf = (R) => [...R.y, ...R.v],
    filterFeat = (R) => {
      let L = null;
      return R.map((v) => {
        const U = featOf(v);
        L = L ? L.map((v, i) => v + (U[i] - v) * 0.12) : U.slice();
        return L.slice();
      });
    };
  byId('pcTrain').addEventListener('click', () => {
    const R = +byId('pcN').value * 60,
      L = filterFeat(plant.hist.filter((v) => v.t >= plant.t - R)).slice(20);
    if (L.length < 60) {
      prog('pcProg', 'Not enough history yet: let the rig run a few minutes.');
      return;
    }
    res.pca = { M: pcaTrain(L), t0: plant.t };
    prog('pcProg', `Trained on ${L.length} samples \xB7 ${res.pca.M.k} components explain ${fx(res.pca.M.expl * 100, 0)} % of variance`);
    plant.log('PCA monitoring model trained', 'ok');
    drawMonitor();
  });
  byId('sigBuild').addEventListener('click', async () => {
    const R = [];
    byId('sigBuild').disabled = true;
    for (const L of FAULTS) {
      if (L.id === 12 || L.id === 11) continue;
      const plant2 = plant.clone();
      plant2.faults = plant2.faults.map(() => false);
      const twin = new Twin(plant2);
      plant2.twin = twin;
      plant2.hooks.push((p, dt) => twin.step(p, dt));
      twin.resync(plant2);
      plant2.advance(30);
      plant2.faults[L.id] = true;
      plant2.advance(240);
      R.push({ id: L.id, name: L.name, r: twin.rf.slice() });
      prog('sigProg', `Simulating F${L.id}…`);
      await yieldNow();
    }
    res.sig = R;
    byId('sigBuild').disabled = false;
    prog('sigProg', `${R.length} signatures recorded at the current operating point and controller.`);
    drawMonitor();
  });
  document.querySelectorAll('[data-mf]').forEach((el) =>
    el.addEventListener('click', () => {
      const L = +el.dataset.mf;
      if (L) {
        plant.setFault(L, true);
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
    const hist = plant.hist.filter((v) => v.t >= plant.t - 1200);
    const fn = (E) => (E.t - plant.t) / 60;
    if (res.pca) {
      const M = res.pca.M;
      const z = filterFeat(hist),
        X = hist.map((v, i) => [fn(v), pcaScore(M, z[i])]).slice(20);
      const ee = Math.max(M.T2lim, M.Qlim) * 4;
      drawChart(byId('pcPlot'), {
        title: `PCA monitoring, last 20 min (${M.k} PCs) — values clipped at 4\xD7 limit`,
        xlab: 'minutes before now',
        yr: [0, ee],
        hlines: [
          { y: M.T2lim, label: 'T² 99 %', color: '#c5050c' },
          { y: M.Qlim, label: 'Q 99 %', color: '#e08a1e' },
        ],
        series: [
          { pts: X.map(([te, W]) => [te, Math.min(ee, W.T2)]), color: '#c5050c', label: 'Hotelling T²' },
          { pts: X.map(([te, W]) => [te, Math.min(ee, W.Q)]), color: '#e08a1e', label: 'SPE Q' },
        ],
      });
      const se = X.at(-1)?.[1];
      if (se)
        drawChart(byId('pcCont'), {
          title: 'Contributions now (bars: Q, dots: T²) per variable',
          xlab: PCA_VARS.map((v, i) => `${i + 1}=${v}`).join('  '),
          xr: [0.4, 6.6],
          series: [
            { pts: se.cQ.map((v, i) => [i + 1, v]), color: '#e08a1e', bars: true },
            { pts: se.cT.map((v, i) => [i + 1, v]), color: '#c5050c', dots: true, r: 4 },
          ],
        });
      res.pcaNow = se;
    } else {
      drawChart(byId('pcPlot'), { series: [], empty: 'Train the PCA model on fault-free history first.' });
      drawChart(byId('pcCont'), { series: [] });
    }
    drawChart(byId('rsPlot'), {
      title: 'Twin residuals r = y − parallel nominal model (cm)',
      xlab: 'minutes before now',
      hlines: [
        { y: twin.thr, color: '#c5050c' },
        { y: -twin.thr, color: '#c5050c' },
      ],
      series: [0, 1, 2, 3].map((v) => ({ pts: hist.filter((v) => v.x).map((v2) => [fn(v2), v2.x.r[v]]), color: COLORS[v], label: `tank ${v + 1}` })),
    });
    let U = '';
    if (res.sig) {
      const rf = twin.rf;
      const dist = Math.hypot(...rf);
      const X = res.sig
        .map((v) => {
          const dist2 = Math.hypot(...v.r);
          return { ...v, cos: dist > 0.000001 && dist2 > 0.000001 ? rf.reduce((acc, v2, i) => acc + v2 * v.r[i], 0) / (dist * dist2) : 0 };
        })
        .sort((a, b) => b.cos - a.cos);
      U = `<h4>Most likely faults now ${dist < twin.thr ? '<small>(residual below threshold: no fault indicated)</small>' : ''}</h4><table class="eqtable"><tr><th>Fault</th><th>Signature r₁…r₄ (cm)</th><th>Match</th></tr>${X.slice(
        0,
        5,
      )
        .map((v) => `<tr><td>F${v.id} ${v.name}</td><td>${v.r.map((v) => fx(v, 1)).join(' · ')}</td><td>${fx(v.cos * 100, 0)} %</td></tr>`)
        .join('')}</table>`;
    }
    const q = res.pcaNow
      ? res.pcaNow.T2 > res.pca.M.T2lim || res.pcaNow.Q > res.pca.M.Qlim
        ? '<b class="bad">PCA: abnormal</b>'
        : 'PCA: normal'
      : '';
    byId('mnRes').innerHTML =
      `<div class="kv"><div class="k">Status</div><div class="v">${q} ${twin.alarm ? ' · <b class="bad">' + twin.alarm + '</b>' : ' · residuals normal'}</div><div class="k">EKF upper-tank estimates</div><div class="v">ĥ₃ ${fx(twin.xh[2], 2)} (meas. ${fx(plant.y[2], 2)}) \xB7 ĥ₄ ${fx(twin.xh[3], 2)} (meas. ${fx(plant.y[3], 2)}) cm</div></div>${U}
      <div class="note">PCA detects anything that breaks the correlations it learned, including harmless set-point moves outside the training data. The model residual is specific to physics: a sensor bias appears on one residual only, while a leak or clog shifts the tank and its neighbours.</div>`;
  }
  async function runRBS(R, L, H, U, q) {
    let E = q;
    const fn = () => {
      E = (E * 16807) % 2147483647;
      return E / 2147483647;
    };
    R.mode = 'manual';
    const X = meanVolt().map((v) => v + U);
    R.vman = X.slice();
    const ee = [];
    const se = [0, 0];
    for (let i = 0; i < H * 60; i += 1) {
      for (let j = 0; j < 2; j++) {
        if (i >= se[j]) {
          R.vman[j] = Math.min(10, Math.max(0, X[j] + (fn() < 0.5 ? -L : L) * (0.4 + 0.6 * fn())));
          se[j] = i + 20 + fn() * 70;
        }
      }
      R.advance(1);
      ee.push({ t: i, y: R.y.slice(), v: R.v.slice() });
      if (i % 600 === 0) await yieldNow();
    }
    return ee;
  }
  byId('hyData').addEventListener('click', async () => {
    byId('hyData').disabled = true;
    const checked = byId('hyNon').checked;
    const L = +byId('hyA').value;
    const H = +byId('hyT').value,
      U = +byId('hyS').value,
      fn = () => {
        const X = plant.clone();
        X.faults = X.faults.map(() => false);
        X.nonideal = checked;
        return X;
      };
    prog('hyProg1', 'Collecting training data…');
    const E = await runRBS(fn(), L, H, 0, 101);
    prog('hyProg1', 'Collecting test data…');
    const z = await runRBS(fn(), L, 15, U, 977);
    res.hy = { tr: E, te: z, non: checked, gam: plant.gamSet.slice(), k: plant.k.slice() };
    byId('hyData').disabled = false;
    byId('hyFit').disabled = false;
    prog('hyProg1', `${E.length} training and ${z.length} test samples (1 s).`);
  });
  const smooth = (R) =>
    R.map((v, i) => {
      const q = Math.max(0, i - 5);
      const E = Math.min(R.length - 1, i + 5);
      return R[q].y.map((v, i) => {
        let ee = 0;
        for (let se = q; se <= E; se++) ee += R[se].y[i];
        return ee / (E - q + 1);
      });
    });
  function sampleDerivs(R) {
    const L = smooth(R);
    const H = [];
    for (let i = 6; i < R.length - 6; i += 2) H.push({ h: L[i], v: R[i].v, d: L[i].map((v, j) => (L[i + 5][j] - L[i - 5][j]) / 10) });
    return H;
  }
  byId('hyFit').addEventListener('click', async () => {
    const hy = res.hy;
    if (!hy) return;
    byId('hyFit').disabled = true;
    const gam = hy.gam;
    const k = hy.k;
    const A = PAR.A;
    const g = PAR.g,
      E = sampleDerivs(hy.tr);
    const z = [];
    const X = [];
    for (const pe of E) {
      const h = pe.h.map((v) => Math.sqrt(2 * g * Math.max(v, 0)));
      z.push([-h[0], 0, h[2], 0, gam[0] * pe.v[0], 0]);
      X.push(A[0] * pe.d[0]);
      z.push([0, -h[1], 0, h[3], 0, gam[1] * pe.v[1]]);
      X.push(A[1] * pe.d[1]);
      z.push([0, 0, -h[2], 0, 0, (1 - gam[1]) * pe.v[1]]);
      X.push(A[2] * pe.d[2]);
      z.push([0, 0, 0, -h[3], (1 - gam[0]) * pe.v[0], 0]);
      X.push(A[3] * pe.d[3]);
    }
    const ee = matMul(transpose(z), z),
      se = matMul(
        transpose(z),
        X.map((v) => [v]),
      ),
      te = matMul(inverse(ee), se).map((v) => v[0]);
    const W = te.slice(0, 4);
    const ne = te.slice(4, 6);
    const ue = +byId('hyNh').value;
    const ae = +byId('hyEp').value;
    const fn = (pe, I) => [...pe.map((v) => v / 10 - 1), ...I.map((v) => v / 5 - 1)];
    const Ee = new MLP(6, ue, 4, 3);
    const we = new MLP(6, ue, 4, 5);
    let Qe = E.map((v) => [fn(v.h, v.v), v.d.map((v) => v * 20)]),
      Xe = E.map((v) => {
        const I = balances(v.h, v.v, gam, k);
        return [fn(v.h, v.v), v.d.map((v, i) => (v - I[i]) * 20)];
      }),
      Ve = 0;
    let Y = 0;
    for (let i = 0; i < ae; i++) {
      for (let i = 0; i < 6; i++) {
        const fn = (Q) => Array.from({ length: 48 }, () => Q[(Math.random() * Q.length) | 0]);
        Ve = Ee.trainBatch(fn(Qe), 0.006);
        Y = we.trainBatch(fn(Xe), 0.006);
      }
      if (i % 25 === 0) {
        prog('hyProg2', `Training neural nets: epoch ${i} / ${ae} \xB7 loss ${fx(Ve, 4)} / ${fx(Y, 4)}`);
        await yieldNow();
      }
    }
    const te2 = hy.te;
    const nt = {
      phys: (pe, I) => balances(pe, I, gam, k),
      gray: (pe, I) => balances(pe, I, gam, ne, W),
      nn: (pe, I) => Ee.fwd(fn(pe, I)).y.map((v) => v / 20),
      hyb: (pe, I) => {
        const S = balances(pe, I, gam, k),
          y = we.fwd(fn(pe, I)).y;
        return S.map((v, i) => v + y[i] / 20);
      },
    };
    const lt = {};
    const y = te2[0].y.map((v) => Math.max(0, v));
    for (const [pe, I] of Object.entries(nt)) {
      let S = y.slice();
      const Q = [S.slice()];
      for (let i = 1; i < te2.length; i++) {
        const v = te2[i - 1].v;
        for (let i = 0; i < 4; i++) {
          const He = I(S, v);
          S = S.map((v, i) => Math.min(25, Math.max(0, v + 0.25 * He[i])));
        }
        Q.push(S.slice());
      }
      lt[pe] = Q;
    }
    const fn2 = (pe, I) => Math.sqrt(te2.reduce((acc, v, i) => acc + (lt[pe][i][I] - v.y[I]) ** 2, 0) / te2.length);
    res.hyRes = {
      sim: lt,
      te: te2,
      rmse: Object.fromEntries(Object.keys(nt).map((v) => [v, [0, 1, 2, 3].map((v2) => fn2(v, v2))])),
      aE: W,
      kE: ne,
      lb: Ve,
      lr: Y,
      k,
    };
    byId('hyFit').disabled = false;
    prog('hyProg2', '');
    drawHybrid();
  });
  const HY_MODELS = {
    phys: ['Physics, textbook parameters', '#8e9297', [5, 3]],
    gray: ['Physics, re-estimated a and k', '#282728', [2, 2]],
    nn: ['Neural net only', '#e08a1e', []],
    hyb: ['Hybrid: physics + neural correction', '#c5050c', []],
  };
  function drawHybrid() {
    const hyRes = res.hyRes;
    if (!hyRes) {
      drawChart(byId('hyP1'), { series: [], empty: 'Collect data, then fit and validate the models.' });
      drawChart(byId('hyP2'), { series: [] });
      return;
    }
    const te = hyRes.te.map((v) => v.t / 60);
    for (const [H, U] of [
      ['hyP1', 0],
      ['hyP2', 1],
    ])
      drawChart(byId(H), {
        title: `Free-run prediction of h${U + 1} on unseen test data (cm)`,
        xlab: 'time (min)',
        series: [
          { pts: hyRes.te.map((v, i) => [te[i], v.y[U]]), color: '#28272855', dots: true, r: 1, label: 'measured' },
          ...Object.entries(HY_MODELS).map(([q, [label, color, dash]]) => ({
            pts: hyRes.sim[q].map((v, i) => [te[i], v[U]]),
            color,
            dash,
            width: q === 'hyb' ? 2.4 : 1.6,
            label,
          })),
        ],
      });
    byId('hyRes').innerHTML =
      `<table class="eqtable"><tr><th>Model</th><th>RMSE h₁</th><th>RMSE h₂</th><th>RMSE h₃</th><th>RMSE h₄</th></tr>${Object.entries(HY_MODELS)
        .map(([H, [U]]) => `<tr><td>${U}</td>${hyRes.rmse[H].map((v) => `<td>${fx(v, 2)}</td>`).join('')}</tr>`)
        .join('')}</table>
      <div class="kv"><div class="grp">Re-estimated parameters (least squares on training derivatives)</div>${['a₁', 'a₂', 'a₃', 'a₄'].map((v, i) => `<div class="k">${v} (cm\xB2)</div><div class="v">${fx(hyRes.aE[i], 4)} vs nominal ${PAR.a[i]}</div>`).join('')}${['k₁', 'k₂'].map((v, i) => `<div class="k">${v} (cm\xB3/V s)</div><div class="v">${fx(hyRes.kE[i], 3)} vs nominal ${hyRes.k[i]}</div>`).join('')}
      <div class="k">Neural-net training loss (black box / residual)</div><div class="v">${fx(hyRes.lb, 4)} / ${fx(hyRes.lr, 4)}</div></div>
      <div class="note">Free-run means each model is simulated from the first test sample using only the recorded pump voltages, with no correction from measurements, which is the hardest test of a dynamic model. The hybrid model learns only what the physics misses, so it needs less data and extrapolates better than the network alone.</div>`;
  }
  return {
    draw(R) {
      if (R === 'ident') drawIdent();
      if (R === 'ctrl') drawCompare();
      if (R === 'design') {
        renderPick();
        drawDesignMap();
      }
      if (R === 'monitor') drawMonitor();
      if (R === 'hybrid') drawHybrid();
    },
    tick(R) {
      if (R === 'monitor') {
        const now = performance.now();
        if (now - (res.mt || 0) > 1000) {
          res.mt = now;
          drawMonitor();
        }
      }
    },
  };
}

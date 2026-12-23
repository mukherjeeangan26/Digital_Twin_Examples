// Tennessee Eastman digital twin · labs.js
// The five labs: step test and identification, loop tuning, control structure and RGA, design and optimization, hybrid twin.
import { K, K_BASE, MEAS, XMV, IDV } from './sim.js';
import { FEAT_NAMES } from './twin.js';

const byId = (id) => document.getElementById(id);
const fx = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const sleep = () => new Promise((r) => setTimeout(r, 0));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function nice(lo, hi, n = 5) {
  const span = hi - lo || 1,
    step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) || mag * 10;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

function plot(c, e) {
  if (!c || c.offsetParent === null) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = c.clientWidth;
  const h = c.clientHeight;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  let a = 52;
  let R = 12;
  const T = e.title ? 22 : 10;
  let B = 30;
  const all = e.series.flatMap((sery) => sery.pts).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!all.length) {
    g.fillStyle = '#646569';
    g.font = '13px "Red Hat Text",sans-serif';
    g.fillText(e.empty || 'Run the experiment to see results here.', a, h / 2);
    return;
  }
  let [u, f] = e.xr || [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  let [d, v] = e.yr || [
    Math.min(...all.map((p) => p[1]), ...(e.hlines || []).map((h) => h.y)),
    Math.max(...all.map((p) => p[1]), ...(e.hlines || []).map((h) => h.y)),
  ];
  if (f === u) f = u + 1;
  if (v - d < 1e-9) {
    d -= 0.5;
    v += 0.5;
  }
  if (!e.yr) {
    const p = (v - d) * 0.08;
    d -= p;
    v += p;
  }
  const fn = (x) => a + ((x - u) / (f - u)) * (w - a - R);
  const fn2 = (y) => h - B - ((y - d) / (v - d)) * (h - B - T);
  g.font = '500 10.5px "Red Hat Mono",monospace';
  g.strokeStyle = '#2827281a';
  g.fillStyle = '#646569';
  for (const v2 of nice(d, v)) {
    g.beginPath();
    g.moveTo(a, fn2(v2));
    g.lineTo(w - R, fn2(v2));
    g.stroke();
    g.textAlign = 'right';
    g.fillText(+v2.toPrecision(6), a - 5, fn2(v2) + 3);
  }
  for (const v of nice(u, f, 6)) {
    g.textAlign = 'center';
    g.fillText(+v.toPrecision(6), fn(v), h - B + 14);
  }
  g.strokeStyle = '#28272855';
  g.beginPath();
  g.moveTo(a, T);
  g.lineTo(a, h - B);
  g.lineTo(w - R, h - B);
  g.stroke();
  g.font = '600 11px "Red Hat Text",sans-serif';
  g.fillStyle = '#282728';
  if (e.title) {
    g.textAlign = 'left';
    g.fillText(e.title, a, 14);
  }
  g.textAlign = 'center';
  g.fillStyle = '#646569';
  g.fillText(e.xlab || '', (a + w - R) / 2, h - 3);
  g.save();
  g.translate(11, (T + h - B) / 2);
  g.rotate(-Math.PI / 2);
  g.fillText(e.ylab || '', 0, 0);
  g.restore();
  for (const v of e.vlines || []) {
    g.strokeStyle = v.color || '#9b000066';
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(fn(v.x), T);
    g.lineTo(fn(v.x), h - B);
    g.stroke();
    g.setLineDash([]);
    if (v.label) {
      g.fillStyle = v.color || '#9b0000';
      g.textAlign = 'left';
      g.font = '600 10px "Red Hat Text",sans-serif';
      g.fillText(v.label, fn(v.x) + 3, T + 10);
    }
  }
  for (const h of e.hlines || []) {
    g.strokeStyle = h.color || '#282728aa';
    g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(a, fn2(h.y));
    g.lineTo(w - R, fn2(h.y));
    g.stroke();
    g.setLineDash([]);
    if (h.label) {
      g.fillStyle = h.color || '#282728';
      g.textAlign = 'right';
      g.font = '600 10px "Red Hat Text",sans-serif';
      g.fillText(h.label, w - R - 2, fn2(h.y) - 3);
    }
  }
  g.save();
  g.beginPath();
  g.rect(a, T - 2, w - a - R, h - B - T + 4);
  g.clip();
  for (const s of e.series) {
    g.strokeStyle = g.fillStyle = s.color || '#c5050c';
    g.lineWidth = s.width || 1.6;
    g.setLineDash(s.dash || []);
    if (s.dots) {
      for (const p of s.pts) {
        g.beginPath();
        g.arc(fn(p[0]), fn2(p[1]), s.r || 2.4, 0, 7);
        g.fill();
      }
    } else if (s.bars) {
      for (const p of s.pts) g.fillRect(fn(p[0]) - 6, Math.min(fn2(0), fn2(p[1])), 12, Math.abs(fn2(p[1]) - fn2(0)));
    } else {
      g.beginPath();
      let S = false;
      for (const p of s.pts) {
        if (!Number.isFinite(p[1])) {
          S = false;
          continue;
        }
        if (S) {
          g.lineTo(fn(p[0]), fn2(p[1]));
        } else {
          g.moveTo(fn(p[0]), fn2(p[1]));
        }
        S = true;
      }
      g.stroke();
    }
    if (s.marks)
      for (const p of s.marks) {
        g.beginPath();
        g.arc(fn(p[0]), fn2(p[1]), 5, 0, 7);
        g.lineWidth = 2;
        g.stroke();
      }
  }
  g.restore();
  g.setLineDash([]);
  g.lineWidth = 1;
  const leg = e.series.filter((s) => s.label);
  if (leg.length) {
    g.font = '600 10.5px "Red Hat Text",sans-serif';
    let x = a + 8;
    const y = T + 6;
    for (const s of leg) {
      const w = g.measureText(s.label).width;
      g.fillStyle = '#ffffffd9';
      g.fillRect(x - 3, y - 4, w + 26, 15);
      g.fillStyle = g.strokeStyle = s.color;
      g.setLineDash(s.dash || []);
      g.lineWidth = 2;
      if (s.dots) {
        g.beginPath();
        g.arc(x + 8, y + 3, 3, 0, 7);
        g.fill();
      } else {
        g.beginPath();
        g.moveTo(x, y + 3);
        g.lineTo(x + 16, y + 3);
        g.stroke();
      }
      g.setLineDash([]);
      g.fillStyle = '#282728';
      g.textAlign = 'left';
      g.fillText(s.label, x + 20, y + 7);
      x += w + 32;
    }
    g.lineWidth = 1;
  }
}

// first-order-plus-dead-time fit: grid search on (tau, theta), least squares for the gain K
export function fitFOPDT(i, e, tStep, n) {
  const pre = e.filter((v, i2) => i[i2] < tStep);
  const s = pre.reduce((s, v) => s + v, 0) / Math.max(1, pre.length);
  const T = i.map((t) => t - tStep),
    D = e.map((y) => y - s),
    post = T.map((t, i) => [t, D[i]]).filter((p) => p[0] >= 0);
  const tEnd = post.at(-1)[0];
  let best = null;
  for (let th = 0; th <= tEnd * 0.4; th += tEnd / 120)
    for (let k = 0; k < 60; k++) {
      const tau = tEnd * 0.005 * Math.pow(1.13, k);
      let sxy = 0;
      let sxx = 0;
      for (const [t, d] of post) {
        const f = t > th ? 1 - Math.exp(-(t - th) / tau) : 0;
        sxy += f * d;
        sxx += f * f;
      }
      const S = sxx > 0 ? sxy / sxx : 0;
      let sse = 0;
      for (const [t, d] of post) {
        const f = t > th ? 1 - Math.exp(-(t - th) / tau) : 0;
        sse += (d - S * f) ** 2;
      }
      if (!best || sse < best.sse) best = { sse, K: S / n, tau, th };
    }
  let u = null;
  for (let th = 0; th <= tEnd * 0.4; th += tEnd / 120) {
    let sxy = 0;
    let sxx = 0;
    for (const [t, d] of post) {
      const f = Math.max(0, t - th);
      sxy += f * d;
      sxx += f * f;
    }
    const m = sxx > 0 ? sxy / sxx : 0;
    let sse = 0;
    for (const [t, d] of post) sse += (d - m * Math.max(0, t - th)) ** 2;
    if (!u || sse < u.sse) u = { sse, kp: m / n, th };
  }
  const sst = post.reduce((s, [, d]) => s + d * d, 0) - post.reduce((s, [, d]) => s + d, 0) ** 2 / post.length;
  best.r2 = 1 - best.sse / Math.max(sst, 1e-12);
  u.r2 = 1 - u.sse / Math.max(sst, 1e-12);
  best.th = Math.max(best.th, 1 / 240);
  u.th = Math.max(u.th, 1 / 240);
  const integrating = best.tau > 1.5 * tEnd && u.r2 >= best.r2 - 0.01;
  return { y0: s, fo: best, it: u, integrating, tEnd };
}

export function tuningRules(id, tcF) {
  const rows = [];
  if (id.integrating) {
    const { kp, th } = id.it;
    const s = tcF * th;
    rows.push(['SIMC integrating, τc = ' + fx(tcF, 1) + 'θ', 1 / (kp * (s + th)), 4 * (s + th)]);
    rows.push(['Ziegler–Nichols (integrating)', 0.9 / (kp * th), 3.33 * th]);
  } else {
    const { K, tau, th } = id.fo;
    const a = tcF * th;
    rows.push(['SIMC (Skogestad), τc = ' + fx(tcF, 1) + 'θ', tau / (K * (a + th)), Math.min(tau, 4 * (a + th))]);
    rows.push(['IMC-PI, λ = max(0.8θ, 0.25τ)', (tau + th / 2) / (K * (Math.max(0.8 * th, 0.25 * tau) + th / 2)), tau + th / 2]);
    rows.push(['Ziegler–Nichols (reaction curve)', (0.9 * tau) / (K * th), 3.33 * th]);
    const r = th / tau;
    rows.push(['Cohen–Coon', (1 / K) * (1 / r) * (0.9 + r / 12), (th * (30 + 3 * r)) / (9 + 20 * r)]);
  }
  return rows;
}

function stepMetrics(i, e, sp0, sp1, r) {
  const d = sp1 - sp0;
  let iae = 0;
  let o = 0;
  let settle2 = null;
  for (let i2 = 1; i2 < i.length; i2++) {
    if (!(i[i2] < r)) {
      iae += Math.abs(e[i2] - sp1) * (i[i2] - i[i2 - 1]);
      o = Math.max(o, (e[i2] - sp1) / d);
    }
  }
  for (let i2 = i.length - 1; i2 >= 0 && !(i[i2] < r); i2--) {
    if (Math.abs(e[i2] - sp1) > 0.05 * Math.abs(d)) {
      settle2 = i[i2 + 1] != null ? i[i2 + 1] - r : null;
      break;
    }
  }
  if (settle2 === null) settle2 = 0;
  const lastBad = e.slice(-3).some((y) => Math.abs(y - sp1) > 0.05 * Math.abs(d));
  return { iae, ov: Math.max(0, o) * 100, settle: lastBad ? NaN : settle2 };
}

function capitalRate(k = K) {
  return 0.9 * k.NS + 6 * Math.pow(k.UAR / K_BASE.UAR, 0.65) + 4 * Math.pow(k.UAC / K_BASE.UAC, 0.65) + 10 * Math.pow(k.Fc0 / K_BASE.Fc0, 0.7);
}

function withK(over, e) {
  if (!over) return e();
  const save = { ...K };
  Object.assign(K, over);
  try {
    return e();
  } finally {
    Object.assign(K, save);
  }
}

// builds the Labs workspace; every experiment runs on clones of the live plant and only the Apply buttons change it
export function initLabs(ctx) {
  const { plant: plant2, twin: twin2, opCost: opCost2, markEvent: markEvent2, renderLoops: renderLoops2, syncSP: syncSP2 } = ctx;
  const R = {};
  const CVS = MEAS.slice(0, 22).map((m, i) => [i, `${m[0]} ${m[1]} (${m[2]})`]);
  CVS.push([100, 'Product G, true composition (mol %)'], [39, 'XMEAS40 Product G analyzer (mol %)']);
  const cvVal = (p, i) => (i === 100 ? p.c.prodAn[3] : p.meas[i]);
  const opt = (arr, sel) => arr.map(([v, t]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const xmvOpts = XMV.map((x, i) => [i, `${x.tag} ${x.name}`]);
  const loopOpts = () => plant2.ctrl.map((c, k) => [k, `${c.tag} ${c.name}`]),
    prog = (id, txt) => {
      const W = byId(id);
      if (W) W.textContent = txt;
    };
  byId('labBody').innerHTML = `
  <div class="tabpage" data-group="lab" data-page="ident">
    <div class="labgrid"><div class="lctl">
      <p class="hint">Open-loop step test on a copy of the live plant, then fit a first-order-plus-dead-time model <i>K e<sup>−θs</sup>/(τs+1)</i> (or an integrator) and derive PI settings.</p>
      <label>Manipulated variable<select id="idMV">${opt(xmvOpts, 0)}</select></label>
      <label>Measured response<select id="idCV">${opt(CVS, 100)}</select></label>
      <label>Step size <output id="o_idDu">5</output> %<input type="range" id="idDu" min="-15" max="15" step="0.5" value="5"></label>
      <label>Record for <output id="o_idH">4</output> h<input type="range" id="idH" min="0.5" max="10" step="0.5" value="4"></label>
      <label class="row"><input type="checkbox" id="idOpenCV" checked> Also open the loop that controls this response</label>
      <button class="primary wide" id="idRun">Run step test</button><div class="prog" id="idProg"></div>
      <label>Closed-loop speed τ<sub>c</sub>/θ <output id="o_idTc">1.0</output><input type="range" id="idTc" min="0.3" max="4" step="0.1" value="1"></label>
    </div><div class="lfig"><canvas id="idPlot" class="fig1"></canvas><div id="idRes"></div></div></div>
  </div>
  <div class="tabpage" data-group="lab" data-page="tune" hidden>
    <div class="labgrid"><div class="lctl">
      <p class="hint">Compare the current PI settings with a candidate on two identical copies of the plant.</p>
      <label>Loop<select id="tuLoop">${opt(loopOpts(), 0)}</select></label>
      <label>Test<select id="tuTest"><option value="sp">Set-point step</option>${IDV.map((d) => `<option value="${d.id}">Disturbance IDV(${d.id}) ${esc(d.name)}</option>`).join('')}</select></label>
      <label>Set-point step <output id="o_tuDs">1</output><input type="range" id="tuDs" min="-5" max="5" step="0.1" value="1"></label>
      <label>Duration <output id="o_tuH">3</output> h<input type="range" id="tuH" min="0.5" max="12" step="0.5" value="3"></label>
      <div class="tunebox"><div><b>Current</b><span id="tuCur"></span></div>
      <div><b>Candidate</b>K<sub>c</sub> <input type="number" id="tuKc" step="any"> τ<sub>I</sub> <input type="number" id="tuTi" step="any"> h</div></div>
      <button class="primary wide" id="tuRun">Compare</button><div class="prog" id="tuProg"></div>
      <button class="wide" id="tuApply">Apply candidate to the live loop</button>
    </div><div class="lfig"><canvas id="tuPlot" class="fig2"></canvas><canvas id="tuPlotU" class="fig3"></canvas><div id="tuRes"></div></div></div>
  </div>
  <div class="tabpage" data-group="lab" data-page="struct" hidden>
    <div class="labgrid"><div class="lctl">
      <h4>Control structure</h4>
      <label class="row"><input type="radio" name="cs" value="A" checked> <span><b>A \xB7 plant-wide</b> — level → separator T (cascade), pressure → A&amp;C feed, production → E feed, purge → B composition</span></label>
      <label class="row"><input type="radio" name="cs" value="B"> <span><b>B \xB7 P&amp;ID pairing</b> — level → E feed, pressure → purge, production → A&amp;C feed</span></label>
      <button class="wide" id="csApply">Apply selected structure to the live plant</button>
      <label>Scenario for comparison<select id="csScen"><option value="prodUp">Production +8 %</option><option value="prodDn">Production −15 %</option><option value="G60">G/H 60/40</option><option value="1">IDV(1) A/C ratio step</option><option value="6">IDV(8) random feed composition</option><option value="13">IDV(13) kinetics drift</option></select></label>
      <button class="primary wide" id="csRun">Compare A vs B (8 h)</button><div class="prog" id="csProg"></div>
      <h4>Relative gain array</h4>
      <p class="hint">Gains at horizon <i>t<sub>h</sub></i> from +2 % steps on a plant copy, with the loops being paired opened.</p>
      ${[0, 1, 2].map((i) => `<div class="rgarow"><select id="rgY${i}">${opt(CVS, [16, 100, 6][i])}</select><select id="rgU${i}">${opt(xmvOpts, [1, 0, 3][i])}</select></div>`).join('')}
      <label>Horizon <output id="o_rgH">1.00</output> h<input type="range" id="rgH" min="0.25" max="4" step="0.25" value="1"></label>
      <button class="primary wide" id="rgRun">Compute RGA</button><div class="prog" id="rgProg"></div>
    </div><div class="lfig"><canvas id="csPlot" class="fig2"></canvas><canvas id="csPlot2" class="fig3"></canvas><div id="csRes"></div><div id="rgRes"></div></div></div>
  </div>
  <div class="tabpage" data-group="lab" data-page="design" hidden>
    <div class="labgrid"><div class="lctl">
      <h4>Equipment design</h4>
      <label>Stripper stages N <output id="o_dsN"></output><input type="range" id="dsN" min="1" max="10" step="1"></label>
      <label>Reactor coil area \xD7 <output id="o_dsUAR"></output><input type="range" id="dsUAR" min="0.5" max="2" step="0.05"></label>
      <label>Condenser area \xD7 <output id="o_dsUAC"></output><input type="range" id="dsUAC" min="0.5" max="2" step="0.05"></label>
      <label>Compressor capacity \xD7 <output id="o_dsFc"></output><input type="range" id="dsFc" min="0.8" max="1.4" step="0.02"></label>
      <div class="dsbtns"><button id="dsApply" class="primary">Apply to live plant</button><button id="dsReset">Reset design</button></div>
      <div class="note" id="dsCap"></div>
      <h4>Steady-state sweep</h4>
      <label>Decision variable<select id="opVar">
        <option value="sp1">PC-101 reactor pressure SP (kPa)</option><option value="sp0">TC-101 reactor temperature SP (\xB0C)</option><option value="sp2">LC-101 reactor level SP (%)</option>
        <option value="sp10">AC-130 purge B SP (mol %)</option><option value="sp6">TC-103 stripper temperature SP (\xB0C)</option><option value="sp9">AC-123 reactor feed A SP (mol %)</option>
        <option value="x4">XMV5 compressor recycle valve (%)</option><option value="x11">XMV12 agitator speed (%)</option>
        <option value="dNS">Design: stripper stages N</option><option value="dUAR">Design: reactor coil area \xD7</option><option value="dUAC">Design: condenser area \xD7</option></select></label>
      <div class="rgarow"><label>from<input type="number" id="opLo" step="any"></label><label>to<input type="number" id="opHi" step="any"></label><label>points<input type="number" id="opN" value="7" min="3" max="15"></label></div>
      <label>Settle each point <output id="o_opH">6</output> h<input type="range" id="opH" min="3" max="16" step="1" value="6"></label>
      <label>Objective<select id="opObj"><option value="op">Operating cost ($/h)</option><option value="tot">Operating + capital ($/h)</option><option value="spec">Operating cost per tonne ($/t)</option></select></label>
      <button class="primary wide" id="opRun">Run sweep</button><div class="prog" id="opProg"></div>
      <button class="wide" id="opApply" disabled>Apply best point to the live plant</button>
    </div><div class="lfig"><canvas id="opPlot" class="fig2"></canvas><canvas id="opPlot2" class="fig3"></canvas><div id="opRes"></div></div></div>
  </div>
  <div class="tabpage" data-group="lab" data-page="hybrid" hidden>
    <div class="labgrid"><div class="lctl">
      <h4>Plant truth <small>(hidden from the twin)</small></h4>
      <label>Catalyst deactivation <output id="o_hyCat">0</output> %/h<input type="range" id="hyCat" min="0" max="5" step="0.1" value="0"></label>
      <label>Reactor coil fouling <output id="o_hyFoul">0</output> %/h<input type="range" id="hyFoul" min="0" max="5" step="0.1" value="0"></label>
      <div class="dsbtns"><button id="hyRegen">Regenerate catalyst</button><button id="hyClean">Clean coil</button></div>
      <h4>Soft sensor for product G</h4>
      <label>Data-driven learner<select id="hyModel"><option value="rls">Linear, recursive least squares</option><option value="mlp">Neural net, 8 tanh units (Adam)</option></select></label>
      <label>Forgetting factor λ <output id="o_hyLam">0.990</output><input type="range" id="hyLam" min="0.9" max="1" step="0.002" value="0.99"></label>
      <label class="row"><input type="checkbox" id="hyTrain" checked> Learn online from analyzer samples</label>
      <button class="wide" id="hyReset">Reset learned models</button>
      <label>AC-140 measurement (inferential control)<select id="hyInf"><option value="off">Analyzer, 15 min delay</option><option value="mech">Mechanistic soft sensor</option><option value="dd">Data-driven soft sensor</option><option value="hyb">Hybrid soft sensor</option></select></label>
      <label>Twin's assumed CW inlet <output id="o_hyTcw">35.0</output> \xB0C<input type="range" id="hyTcw" min="30" max="45" step="0.5" value="35"></label>
      <h4>Try</h4>
      <div class="presets"><button data-hy="g60">G/H → 60/40</button><button data-hy="g48">G/H → 48/52</button><button data-hy="idv8">Toggle IDV(8)</button><button data-hy="idv4">Toggle IDV(4)</button></div>
    </div><div class="lfig">
      <div class="hydiag">${HYB_SVG}</div>
      <canvas id="hyPlot" class="fig2"></canvas><div id="hyRes"></div><canvas id="hyPlot2" class="fig3"></canvas>
    </div></div>
  </div>`;
  document.querySelectorAll('#labBody input[type=range]').forEach((el) => {
    const k = byId('o_' + el.id);
    if (k) {
      const d = (el.step.split('.')[1] || '').length,
        f = () => (k.textContent = (+el.value).toFixed(d));
      el.addEventListener('input', f);
      f();
    }
  });
  const syncIdDefaults = () => {
    const i = +byId('idMV').value,
      c = plant2.ctrl.find((k) => k.mv === i && k.casc == null && !k.disabled);
  };
  byId('idMV').addEventListener('change', syncIdDefaults);
  byId('idRun').addEventListener('click', async () => {
    const M = +byId('idMV').value;
    const k = +byId('idCV').value;
    const W = +byId('idDu').value;
    const F = +byId('idH').value;
    const q = plant2.clone();
    q.tripped = null;
    q.ctrl.forEach((k2) => {
      if (k2.mv === M && k2.casc == null) k2.mode = 'MAN';
      if (byId('idOpenCV').checked && (k2.pv === k || (k === 100 && k2.pv === 39))) k2.mode = 'MAN';
    });
    const H = [];
    const X = [];
    const ie = [];
    let pre = 0.25;
    byId('idRun').disabled = true;
    for (let t = 0; t < pre + F && !q.tripped; t += 1 / 120) {
      if (Math.abs(t - pre) < 0.000001) q.cmd[M] = Math.max(0, Math.min(100, q.cmd[M] + W));
      q.advance(30);
      H.push(t);
      X.push(cvVal(q, k));
      ie.push(q.valve[M]);
      if (H.length % 60 === 0) {
        prog('idProg', `Simulating… ${fx(t, 1)} / ${fx(pre + F, 1)} h`);
        await sleep();
      }
    }
    byId('idRun').disabled = false;
    if (q.tripped) {
      prog('idProg', `The copy tripped: ${q.tripped}. Try a smaller step.`);
    } else {
      prog('idProg', '');
    }
    R.id = { mv: M, cv: k, du: W, ts: H, ys: X, us: ie, pre, fit: fitFOPDT(H, X, pre, W), tripped: q.tripped };
    drawId();
  });
  byId('idTc').addEventListener('input', () => drawId());
  function drawId() {
    const r = R.id;
    if (!r) {
      plot(byId('idPlot'), { series: [] });
      return;
    }
    const f = r.fit;
    const model = r.ts.map((t) => {
      const ie = t - r.pre;
      return f.integrating
        ? [t, f.y0 + f.it.kp * r.du * Math.max(0, ie - f.it.th)]
        : [t, f.y0 + (ie > f.fo.th ? f.fo.K * r.du * (1 - Math.exp(-(ie - f.fo.th) / f.fo.tau)) : 0)];
    });
    plot(byId('idPlot'), {
      title: `${CVS.find((c) => c[0] === r.cv)[1]} after a ${fx(r.du, 1)} % step in ${XMV[r.mv].tag}`,
      xlab: 'time (h)',
      ylab: '',
      vlines: [{ x: r.pre, label: 'step' }],
      series: [
        { pts: r.ts.map((t, i) => [t, r.ys[i]]), color: '#282728', dots: true, r: 1.6, label: 'plant copy' },
        { pts: model, color: '#c5050c', width: 2.4, label: f.integrating ? 'integrator + dead time' : 'FOPDT fit' },
      ],
    });
    const rows = tuningRules(f, +byId('idTc').value);
    const loop = plant2.ctrl.findIndex((k) => k.mv === r.mv && k.casc == null && (k.pv === r.cv || (r.cv === 100 && k.pv === 39)));
    const unit = r.cv === 100 ? 'mol %' : (MEAS[r.cv] || [, , ''])[2];
    byId('idRes').innerHTML = `<div class="kpis k4">
      ${f.integrating ? `<div class="kpi"><div class="l">Slope k′</div><div class="v">${fx(f.it.kp, 4)}</div><div class="l2">${unit}/(%\xB7h)</div></div><div class="kpi"><div class="l">Dead time θ</div><div class="v">${fx(f.it.th * 60, 1)}<small> min</small></div></div><div class="kpi"><div class="l">R\xB2</div><div class="v">${fx(f.it.r2, 3)}</div></div><div class="kpi"><div class="l">Model</div><div class="v"><small>integrating</small></div></div>` : `<div class="kpi"><div class="l">Gain K</div><div class="v">${fx(f.fo.K, 4)}</div><div class="l2">${unit} per %</div></div><div class="kpi"><div class="l">Time constant τ</div><div class="v">${fx(f.fo.tau * 60, 1)}<small> min</small></div></div><div class="kpi"><div class="l">Dead time θ</div><div class="v">${fx(f.fo.th * 60, 1)}<small> min</small></div></div><div class="kpi"><div class="l">R\xB2</div><div class="v">${fx(f.fo.r2, 3)}</div></div>`}</div>
      <table class="eqtable"><tr><th>Tuning rule</th><th></th><th>K<sub>c</sub> (%/${unit})</th><th>τ<sub>I</sub> (h)</th><th></th></tr>
      ${rows.map((row, i) => `<tr><td>${row[0]}</td><td></td><td>${fx(Math.abs(row[1]), 3)}</td><td>${fx(row[2], 3)}</td><td>${loop >= 0 ? `<button class="small" data-sendtune="${i}">To tuning lab</button>` : ''}</td></tr>`).join('')}</table>
      <div class="note">${loop >= 0 ? `Pairing matches loop <b>${plant2.ctrl[loop].tag}</b> (current K<sub>c</sub> ${plant2.ctrl[loop].kc}, τ<sub>I</sub> ${plant2.ctrl[loop].ti} h). Send a rule to the tuning lab to test it closed-loop.` : 'No loop in the current structure pairs this input with this output, so these settings are for discussion only.'} Gain sign decides the controller action: ${fx(f.integrating ? f.it.kp : f.fo.K, 3) > 0 ? 'positive gain → reverse acting' : 'negative gain → direct acting'}.</div>`;
    R.idRows = rows;
    R.idLoop = loop;
  }
  byId('idRes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sendtune]');
    if (!b) return;
    const W = R.idRows[+b.dataset.sendtune];
    byId('tuLoop').value = R.idLoop;
    syncTune();
    byId('tuKc').value = +Math.abs(W[1]).toPrecision(3);
    byId('tuTi').value = +W[2].toPrecision(3);
    ctx.labTab('tune');
  });
  function syncTune() {
    const c = plant2.ctrl[+byId('tuLoop').value];
    byId('tuCur').innerHTML = ` K<sub>c</sub> ${c.kc} \xB7 τ<sub>I</sub> ${c.ti} h \xB7 ${c.mode}${c.disabled ? ' (not used)' : ''}`;
    if (!byId('tuKc').value || R.tuLoop !== +byId('tuLoop').value) {
      byId('tuKc').value = +(c.kc * 1.5).toPrecision(3);
      byId('tuTi').value = c.ti;
    }
    R.tuLoop = +byId('tuLoop').value;
    const span = Math.max(0.5, Math.abs(c.sp) * 0.02);
    byId('tuDs').min = -3 * span;
    byId('tuDs').max = 3 * span;
    byId('tuDs').step = +(span / 20).toPrecision(2);
  }
  byId('tuLoop').addEventListener('change', () => {
    byId('tuKc').value = '';
    syncTune();
  });
  syncTune();
  byId('tuRun').addEventListener('click', async () => {
    const k = +byId('tuLoop').value;
    const test = byId('tuTest').value;
    const W = +byId('tuDs').value;
    const F = +byId('tuH').value;
    const N = +byId('tuKc').value;
    const H = +byId('tuTi').value;
    if (!(N > 0 && H > 0)) {
      prog('tuProg', 'Enter a positive Kc and τI.');
      return;
    }
    const A = plant2.clone();
    const B = plant2.clone();
    B.ctrl[k].kc = N;
    B.ctrl[k].ti = H;
    for (const q of [A, B]) {
      q.ctrl[k].mode = 'AUTO';
      q.ctrl[k].e1 = null;
      q.ctrl[k].iae = 0;
    }
    const sp0 = A.ctrl[k].sp;
    let pre = 0.2;
    const out = { ts: [], a: [], b: [], ua: [], ub: [], sp: [] };
    const c = A.ctrl[k];
    const outv = (q) => (c.casc != null ? q.ctrl[c.casc].sp : q.valve[c.mv]);
    byId('tuRun').disabled = true;
    for (let t = 0; t < pre + F; t += 1 / 120) {
      if (Math.abs(t - pre) < 0.000001)
        for (const q of [A, B]) {
          if (test === 'sp') {
            q.ctrl[k].sp = sp0 + W;
          } else {
            q.idv[+test] = true;
          }
        }
      A.advance(30);
      B.advance(30);
      out.ts.push(t);
      out.a.push(A.tripped ? NaN : A.meas[c.pv]);
      out.b.push(B.tripped ? NaN : B.meas[c.pv]);
      out.ua.push(outv(A));
      out.ub.push(outv(B));
      out.sp.push(A.ctrl[k].sp);
      if (out.ts.length % 60 === 0) {
        prog('tuProg', `Simulating… ${fx(t, 1)} / ${fx(pre + F, 1)} h`);
        await sleep();
      }
    }
    byId('tuRun').disabled = false;
    prog('tuProg', [A, B].some((q) => q.tripped) ? `Trip: current ${A.tripped || 'ok'} \xB7 candidate ${B.tripped || 'ok'}` : '');
    R.tu = {
      k,
      test,
      ds: W,
      sp0,
      pre,
      ...out,
      mA: test === 'sp' ? stepMetrics(out.ts, out.a, sp0, sp0 + W, pre) : null,
      mB: test === 'sp' ? stepMetrics(out.ts, out.b, sp0, sp0 + W, pre) : null,
      iaeA: A.ctrl[k].iae,
      iaeB: B.ctrl[k].iae,
      kc: N,
      ti: H,
      kc0: c.kc,
      ti0: c.ti,
      tripA: A.tripped,
      tripB: B.tripped,
      du: (arr) => arr.reduce((s, v, i) => s + (i ? Math.abs(v - arr[i - 1]) : 0), 0),
    };
    drawTune();
  });
  function drawTune() {
    const r = R.tu;
    if (!r) {
      plot(byId('tuPlot'), { series: [] });
      plot(byId('tuPlotU'), { series: [] });
      return;
    }
    const c = plant2.ctrl[r.k];
    plot(byId('tuPlot'), {
      title: `${c.tag} ${c.name} (${c.unit})`,
      xlab: 'time (h)',
      series: [
        { pts: r.ts.map((t, i) => [t, r.sp[i]]), color: '#646569', dash: [5, 4], width: 1.2, label: 'set-point' },
        { pts: r.ts.map((t, i) => [t, r.a[i]]), color: '#282728', label: `current Kc ${r.kc0}, τI ${r.ti0}` },
        { pts: r.ts.map((t, i) => [t, r.b[i]]), color: '#c5050c', width: 2.2, label: `candidate Kc ${r.kc}, τI ${r.ti}` },
      ],
    });
    plot(byId('tuPlotU'), {
      title: c.casc != null ? 'Controller output (TC-102 set-point, °C)' : `Controller output ${XMV[c.mv].tag} (%)`,
      xlab: 'time (h)',
      series: [
        { pts: r.ts.map((t, i) => [t, r.ua[i]]), color: '#282728' },
        { pts: r.ts.map((t, i) => [t, r.ub[i]]), color: '#c5050c', width: 2 },
      ],
    });
    const row = (n, m, iae, X, trip) =>
      `<tr><td>${n}</td><td>${fx(iae, 3)}</td><td>${m ? fx(m.ov, 1) + ' %' : '–'}</td><td>${m ? (Number.isFinite(m.settle) ? fx(m.settle * 60, 0) + ' min' : 'not settled') : '–'}</td><td>${fx(X, 1)} %</td><td>${trip || 'ok'}</td></tr>`;
    byId('tuRes').innerHTML =
      `<table class="eqtable"><tr><th>Tuning</th><th>IAE</th><th>Overshoot</th><th>Settling (\xB15 %)</th><th>Total valve travel</th><th>Status</th></tr>${row('Current', r.mA, r.iaeA, r.du(r.ua), r.tripA)}${row('Candidate', r.mB, r.iaeB, r.du(r.ub), r.tripB)}</table>
      <div class="note">IAE in ${c.unit}\xB7h. Faster tuning lowers IAE but moves the valve more, and through recycle interaction it can upset other loops: check the Loops tab after applying.</div>`;
  }
  byId('tuApply').addEventListener('click', () => {
    const k = +byId('tuLoop').value,
      k2 = +byId('tuKc').value;
    const W = +byId('tuTi').value;
    if (!(k2 > 0 && W > 0)) return;
    const c = plant2.ctrl[k];
    plant2.log(`${c.tag} retuned: Kc ${c.kc} → ${k2}, τI ${c.ti} → ${W} h`, 'sp');
    c.kc = k2;
    c.ti = W;
    c.e1 = null;
    renderLoops2();
    syncTune();
    markEvent2();
  });
  byId('csApply').addEventListener('click', () => {
    const v = document.querySelector('input[name=cs]:checked').value;
    plant2.setStructure(v);
    renderLoops2();
    syncSP2();
    markEvent2();
    ctx.refresh();
  });
  byId('csRun').addEventListener('click', async () => {
    const value = byId('csScen').value;
    const res = {};
    byId('csRun').disabled = true;
    for (const W of ['A', 'B']) {
      const q = plant2.clone();
      q.tripped = null;
      q.setStructure(W, true);
      if (value === 'prodUp') {
        q.ctrl[7].sp *= 1.08;
      } else {
        if (value === 'prodDn') {
          q.ctrl[7].sp *= 0.85;
        } else {
          if (value === 'G60') {
            q.ctrl[8].sp = 60;
          } else {
            q.idv[+value] = true;
          }
        }
      }
      const d = { ts: [], P: [], F: [], L: [], trip: null, tt: null };
      for (let t = 0; t < 8 && !q.tripped; t += 1 / 60) {
        q.advance(60);
        d.ts.push(t);
        d.P.push(q.meas[6]);
        d.F.push(q.meas[16]);
        d.L.push(q.meas[7]);
        if (d.ts.length % 30 === 0) {
          prog('csProg', `Structure ${W}: ${fx(t, 1)} h`);
          await sleep();
        }
      }
      d.trip = q.tripped;
      d.tt = q.tripped ? d.ts.at(-1) : null;
      d.iae = q.ctrl.reduce((s, c) => s + (c.disabled ? 0 : c.iae), 0);
      d.cost = opCost2(q).total;
      res[W] = d;
    }
    byId('csRun').disabled = false;
    prog('csProg', '');
    R.cs = { sc: value, res };
    drawCS();
  });
  function drawCS() {
    const r = R.cs;
    if (!r) {
      plot(byId('csPlot'), { series: [], empty: 'Compare structures A and B under the same upset.' });
      plot(byId('csPlot2'), { series: [] });
      return;
    }
    const A = r.res.A;
    const B = r.res.B;
    const trip = (d) => (d.trip ? [[d.tt, d.P.at(-1)]] : []);
    plot(byId('csPlot'), {
      title: 'Reactor pressure (kPa)',
      xlab: 'time (h)',
      hlines: [{ y: 3000, label: 'trip 3000 kPa', color: '#c5050c' }],
      series: [
        { pts: A.ts.map((t, i) => [t, A.P[i]]), color: '#282728', label: 'A plant-wide', marks: trip(A) },
        { pts: B.ts.map((t, i) => [t, B.P[i]]), color: '#c5050c', width: 2, label: 'B P&ID pairing', marks: trip(B) },
      ],
    });
    plot(byId('csPlot2'), {
      title: 'Reactor level (%)',
      xlab: 'time (h)',
      series: [
        { pts: A.ts.map((t, i) => [t, A.L[i]]), color: '#282728' },
        { pts: B.ts.map((t, i) => [t, B.L[i]]), color: '#c5050c', width: 2 },
      ],
    });
    const fn = (d) =>
      d.trip ? `<b class="bad">tripped after ${fx(d.tt, 1)} h</b> — ${d.trip}` : `ran 8 h \xB7 Σ IAE ${fx(d.iae, 0)} \xB7 cost $${fx(d.cost, 0)}/h`;
    byId('csRes').innerHTML =
      `<div class="kv"><div class="k">Structure A</div><div class="v">${fn(A)}</div><div class="k">Structure B</div><div class="v">${fn(B)}</div></div><div class="note">Pairing pressure with the small purge stream leaves the large A&amp;C excess nowhere to go; pairing it with the A&amp;C feed lets the reactor's biggest inlet balance the gas inventory.</div>`;
  }
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  function inv3(a) {
    const [[k, W, F], [N, H, X], [ie, we, _e]] = a;
    const det = k * (H * _e - X * we) - W * (N * _e - X * ie) + F * (N * we - H * ie);
    const m = [
      [H * _e - X * we, F * we - W * _e, W * X - F * H],
      [X * ie - N * _e, k * _e - F * ie, F * N - k * X],
      [N * we - H * ie, W * ie - k * we, k * H - W * N],
    ];
    return { det, inv: m.map((r) => r.map((v) => v / det)) };
  }
  byId('rgRun').addEventListener('click', async () => {
    const M = [0, 1, 2].map((i) => +byId('rgY' + i).value);
    const k = [0, 1, 2].map((i) => +byId('rgU' + i).value);
    const W = +byId('rgH').value;
    let F = 2;
    if (new Set(k).size < 3 || new Set(M).size < 3) {
      prog('rgProg', 'Pick three different inputs and three different outputs.');
      return;
    }
    const base = plant2.clone();
    base.tripped = null;
    base.ctrl.forEach((k2) => {
      if (k.includes(k2.mv) && k2.casc == null) k2.mode = 'MAN';
      if (M.includes(k2.pv) || (M.includes(100) && k2.pv === 39)) k2.mode = 'MAN';
    });
    const run = async (j) => {
      const q = base.clone();
      if (j >= 0) q.cmd[k[j]] = Math.min(100, q.cmd[k[j]] + F);
      const n = Math.round(W * 60);
      for (let s = 0; s < n && !q.tripped; s++) {
        q.advance(60);
        if (s % 30 === 29) await sleep();
      }
      return { y: M.map((i) => cvVal(q, i)), trip: q.tripped };
    };
    byId('rgRun').disabled = true;
    prog('rgProg', 'Base run…');
    const X = await run(-1);
    const cols = [];
    for (let j = 0; j < 3; j++) {
      prog('rgProg', `Step in ${XMV[k[j]].tag}…`);
      cols.push(await run(j));
    }
    byId('rgRun').disabled = false;
    prog('rgProg', '');
    const we = M.map((v, i) => k.map((v, j) => (cols[j].y[i] - X.y[i]) / F));
    const { det, inv } = inv3(we);
    const te = we.map((r, i) => r.map((g, j) => g * inv[j][i]));
    let best = null;
    for (const p of perms) {
      const s = p.reduce((a, j, i) => a + (te[i][j] > 0 ? -Math.abs(Math.log(Math.max(te[i][j], 0.000001))) : -50), 0);
      if (!best || s > best.s) best = { p, s };
    }
    const De = det / best.p.reduce((a, j, i) => a * we[i][j], 1);
    R.rg = { Y: M, U: k, G: we, L: te, best, ni: De, det, H: W, trips: [X, ...cols].map((c) => c.trip).filter(Boolean) };
    drawRGA();
  });
  function drawRGA() {
    const r = R.rg;
    if (!r) return;
    const fn = (i) =>
      esc(
        CVS.find((c) => c[0] === r.Y[i])[1]
          .replace(/\(.*\)/, '')
          .replace(/XMEAS\d+ /, ''),
      );
    const fn2 = (j) => XMV[r.U[j]].tag + ' ' + XMV[r.U[j]].name;
    const cell = (v, i, j) => {
      const pick = r.best.p[i] === j,
        a = Math.min(1, Math.abs(v - 1) / 2);
      return `<td style="background:${v < 0 ? '#28272820' : `rgba(197,5,12,${(0.65 * (1 - a)).toFixed(2)})`};${pick ? 'outline:2px solid #282728;outline-offset:-2px;' : ''}${1 - a > 0.55 && v >= 0 ? 'color:#fff;' : ''}">${fx(v, 2)}</td>`;
    };
    byId('rgRes').innerHTML = `<h4>Gain matrix G at ${fx(r.H, 2)} h <small>(output change per 1 % input)</small></h4>
      <table class="eqtable rga"><tr><th></th>${[0, 1, 2].map((j) => `<th>${fn2(j)}</th>`).join('')}</tr>${r.G.map((row, i) => `<tr><td>${fn(i)}</td>${row.map((g) => `<td>${fx(g, 4)}</td>`).join('')}</tr>`).join('')}</table>
      <h4>Relative gain array Λ = G ∘ (G⁻\xB9)ᵀ</h4>
      <table class="eqtable rga"><tr><th></th>${[0, 1, 2].map((j) => `<th>${fn2(j)}</th>`).join('')}</tr>${r.L.map((row, i) => `<tr><td>${fn(i)}</td>${row.map((v, j) => cell(v, i, j)).join('')}</tr>`).join('')}</table>
      <div class="note">Boxed cells: suggested pairing (relative gains closest to 1, none negative). Niederlinski index ${fx(r.ni, 3)} ${r.ni < 0 ? '— <b class="bad">negative: this pairing is unstable under integral control</b>' : '(positive)'}. ${Math.abs(r.det) < 1e-9 ? 'G is nearly singular.' : ''} ${r.trips.length ? '<b class="bad">A run tripped; shorten the horizon.</b>' : ''} Gains are taken at a finite horizon because pressure and level are integrating in open loop.</div>`;
  }
  const dsSync = () => {
    byId('dsN').value = K.NS;
    byId('dsUAR').value = K.UAR / K_BASE.UAR;
    byId('dsUAC').value = K.UAC / K_BASE.UAC;
    byId('dsFc').value = K.Fc0 / K_BASE.Fc0;
    for (const id of ['dsN', 'dsUAR', 'dsUAC', 'dsFc']) byId(id).dispatchEvent(new Event('input'));
    dsCap();
  };
  const dsVals = () => ({
    NS: +byId('dsN').value,
    UAR: K_BASE.UAR * byId('dsUAR').value,
    UAC: K_BASE.UAC * byId('dsUAC').value,
    Fc0: K_BASE.Fc0 * byId('dsFc').value,
  });
  const dsCap = () => {
    const k = { ...K, ...dsVals() };
    byId('dsCap').innerHTML =
      `Annualised capital (illustrative scaling): <b>$${fx(capitalRate(k), 1)}/h</b> for this design vs $${fx(capitalRate(K_BASE), 1)}/h for the base design. Operating cost now $${fx(opCost2(plant2).total, 1)}/h.`;
  };
  ['dsN', 'dsUAR', 'dsUAC', 'dsFc'].forEach((id) => byId(id).addEventListener('input', dsCap));
  byId('dsApply').addEventListener('click', () => {
    Object.assign(K, dsVals());
    plant2.log(
      `Design changed: N = ${K.NS}, coil \xD7${fx(K.UAR / K_BASE.UAR)}, condenser \xD7${fx(K.UAC / K_BASE.UAC)}, compressor \xD7${fx(K.Fc0 / K_BASE.Fc0)}`,
      'sp',
    );
    markEvent2();
    dsCap();
  });
  byId('dsReset').addEventListener('click', () => {
    Object.assign(K, { NS: K_BASE.NS, UAR: K_BASE.UAR, UAC: K_BASE.UAC, Fc0: K_BASE.Fc0 });
    plant2.log('Design reset to base', 'sp');
    dsSync();
    markEvent2();
  });
  dsSync();
  const OPV = {
      sp1: [2550, 2900],
      sp0: [116, 126],
      sp2: [60, 90],
      sp10: [8, 20],
      sp6: [58, 74],
      sp9: [29, 35],
      x4: [0, 60],
      x11: [20, 100],
      dNS: [1, 9],
      dUAR: [0.6, 1.8],
      dUAC: [0.6, 1.8],
    },
    opDef = () => {
      const v = OPV[byId('opVar').value];
      byId('opLo').value = v[0];
      byId('opHi').value = v[1];
    };
  byId('opVar').addEventListener('change', opDef);
  opDef();
  byId('opRun').addEventListener('click', async () => {
    const v = byId('opVar').value;
    const lo = +byId('opLo').value;
    const hi = +byId('opHi').value,
      n = Math.max(3, Math.min(15, +byId('opN').value | 0));
    const N = +byId('opH').value;
    const obj = byId('opObj').value;
    const X = Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1)).map((x) => (v === 'dNS' ? Math.round(x) : x));
    const pts = [];
    byId('opRun').disabled = true;
    for (let i = 0; i < X.length; i++) {
      const x = X[i];
      const q = plant2.clone();
      q.tripped = null;
      let over = null;
      if (v.startsWith('sp')) {
        q.ctrl[+v.slice(2)].sp = x;
      } else if (v.startsWith('x')) {
        const j = +v.slice(1);
        q.cmd[j] = x;
        q.ctrl.forEach((c) => {
          if (c.mv === j && c.casc == null) c.mode = 'MAN';
        });
      } else {
        over = v === 'dNS' ? { NS: x } : v === 'dUAR' ? { UAR: K_BASE.UAR * x } : { UAC: K_BASE.UAC * x };
      }
      const acc = { cost: 0, prod: 0, P: 0, G: 0, kg: 0, n: 0, sat: 0 };
      const steps = N * 12;
      for (let s = 0; s < steps && !q.tripped; s++) {
        withK(over, () => q.advance(300));
        if (s >= steps - 12) {
          const ft = opCost2(q);
          acc.cost += ft.total;
          acc.prod += q.meas[16];
          acc.P += q.meas[6];
          acc.G += q.meas[39];
          acc.kg += q.c.prodKgh;
          acc.n++;
          acc.sat += q.valve.some((u, j) => j !== 11 && (u > 99.5 || u < 0.5)) ? 1 : 0;
        }
        if (s % 12 === 11) {
          prog('opProg', `Point ${i + 1}/${n} \xB7 ${fx((s + 1) / 12, 0)} / ${N} h`);
          await sleep();
        }
      }
      const capK = { ...K, ...(over || {}) },
        a = acc.n ? Object.fromEntries(Object.entries(acc).map(([et, val]) => [et, val / acc.n])) : {};
      const feas2 = !q.tripped && a.P < 2895 && a.sat < 0.5;
      pts.push({
        x,
        trip: q.tripped,
        feas: feas2,
        op: a.cost,
        tot: a.cost + capitalRate(capK),
        spec: a.cost / Math.max(0.1, a.kg / 1000),
        prod: a.prod,
        P: a.P,
        G: a.G,
      });
    }
    byId('opRun').disabled = false;
    prog('opProg', '');
    const feas = pts.filter((p) => p.feas);
    const best = feas.length ? feas.reduce((a, b) => (b[obj] < a[obj] ? b : a)) : null;
    R.op = { v, pts, obj, best, label: byId('opVar').selectedOptions[0].textContent };
    byId('opApply').disabled = !best;
    drawOp();
  });
  function drawOp() {
    const r = R.op;
    if (!r) {
      plot(byId('opPlot'), { series: [], empty: 'Pick a decision variable and run the sweep.' });
      plot(byId('opPlot2'), { series: [] });
      return;
    }
    const ok = r.pts.filter((p) => p.feas),
      bad = r.pts.filter((p) => !p.feas && !p.trip),
      objLbl = { op: 'Operating cost ($/h)', tot: 'Operating + capital ($/h)', spec: 'Cost per tonne ($/t)' }[r.obj];
    plot(byId('opPlot'), {
      title: objLbl,
      xlab: r.label,
      series: [
        { pts: r.pts.filter((p) => !p.trip).map((p) => [p.x, p[r.obj]]), color: '#c5050c', width: 2.2, label: 'steady state' },
        { pts: bad.map((p) => [p.x, p[r.obj]]), color: '#e08a1e', dots: true, r: 5, label: 'violates a limit' },
        { pts: ok.map((p) => [p.x, p[r.obj]]), color: '#c5050c', dots: true, r: 3.5 },
        ...(r.best ? [{ pts: [], marks: [[r.best.x, r.best[r.obj]]], color: '#282728', label: 'best feasible' }] : []),
      ],
      vlines: r.pts.filter((p) => p.trip).map((p) => ({ x: p.x, label: 'trip', color: '#c5050c' })),
    });
    plot(byId('opPlot2'), {
      title: 'Reactor pressure (kPa) and production (m³/h × 100)',
      xlab: r.label,
      hlines: [{ y: 2895, label: 'alarm 2895', color: '#e08a1e' }],
      series: [
        { pts: r.pts.filter((p) => !p.trip).map((p) => [p.x, p.P]), color: '#282728', label: 'pressure' },
        { pts: r.pts.filter((p) => !p.trip).map((p) => [p.x, p.prod * 100]), color: '#9b0000', dash: [4, 3], label: 'production ×100' },
      ],
    });
    byId('opRes').innerHTML =
      `<table class="eqtable"><tr><th>${esc(r.label)}</th><th>Status</th><th>Op. $/h</th><th>Total $/h</th><th>$/t</th><th>m\xB3/h</th><th>kPa</th><th>G %</th></tr>${r.pts.map((p) => `<tr${p === r.best ? ' class="best"' : ''}><td>${fx(p.x, 2)}</td><td>${p.trip ? 'trip' : p.feas ? 'ok' : 'limit'}</td><td>${fx(p.op, 1)}</td><td>${fx(p.tot, 1)}</td><td>${fx(p.spec, 2)}</td><td>${fx(p.prod, 2)}</td><td>${fx(p.P, 0)}</td><td>${fx(p.G, 1)}</td></tr>`).join('')}</table>
      <div class="note">${r.best ? `Best feasible point: <b>${fx(r.best.x, 2)}</b>. ` : 'No feasible point in this range. '}Feasible = no trip, reactor pressure below the 2895 kPa alarm, no valve saturated. Each point is the average of the last hour after settling, with all loops in AUTO.</div>`;
  }
  byId('opApply').addEventListener('click', () => {
    const r = R.op;
    if (!r?.best) return;
    const v = r.v;
    const x = r.best.x;
    if (v.startsWith('sp')) {
      plant2.setSP(+v.slice(2), x);
    } else {
      if (v.startsWith('x')) {
        plant2.setXMV(+v.slice(1), x);
      } else {
        Object.assign(K, v === 'dNS' ? { NS: x } : v === 'dUAR' ? { UAR: K_BASE.UAR * x } : { UAC: K_BASE.UAC * x });
        plant2.log(`Design: ${r.label} → ${fx(x, 2)}`, 'sp');
        dsSync();
      }
    }
    syncSP2();
    renderLoops2();
    markEvent2();
  });
  byId('hyCat').addEventListener('change', (e) => {
    plant2.deg.catRate = +e.target.value;
    plant2.log(`Hidden: catalyst deactivation ${e.target.value} %/h`, 'warn');
    markEvent2();
  });
  byId('hyFoul').addEventListener('change', (e) => {
    plant2.deg.foulRate = +e.target.value;
    plant2.log(`Hidden: reactor coil fouling ${e.target.value} %/h`, 'warn');
    markEvent2();
  });
  byId('hyRegen').addEventListener('click', () => {
    plant2.deg.cat = 1;
    plant2.log('Catalyst regenerated', 'ok');
    markEvent2();
  });
  byId('hyClean').addEventListener('click', () => {
    plant2.deg.foul = 1;
    plant2.log('Reactor coil cleaned', 'ok');
    markEvent2();
  });
  byId('hyModel').addEventListener('change', (e) => {
    twin2.setModel(e.target.value);
  });
  byId('hyLam').addEventListener('change', (e) => {
    twin2.opts.lam = +e.target.value;
    twin2.rls.lam = twin2.rlsR.lam = +e.target.value;
  });
  byId('hyTrain').addEventListener('change', (e) => {
    twin2.opts.train = e.target.checked;
    plant2.log(`Soft-sensor learning ${e.target.checked ? 'on' : 'frozen'}`, 'sp');
  });
  byId('hyReset').addEventListener('click', () => {
    twin2.rls.reset();
    twin2.rlsR.reset();
    twin2.mlp.reset();
    twin2.mlpR.reset();
    plant2.log('Soft-sensor models reset', 'sp');
  });
  byId('hyInf').addEventListener('change', (e) => {
    const v = e.target.value;
    twin2.opts.inferential = v;
    plant2.ctrl[8].useSoft = v !== 'off';
    plant2.ctrl[8].e1 = null;
    plant2.log(`AC-140 measurement → ${e.target.selectedOptions[0].textContent}`, 'sp');
    markEvent2();
  });
  byId('hyTcw').addEventListener('change', (e) => {
    twin2.opts.TcwAssumed = +e.target.value;
  });
  document.querySelectorAll('[data-hy]').forEach((b) =>
    b.addEventListener('click', () => {
      const a = b.dataset.hy;
      if (a === 'g60') plant2.setSP(8, 60);
      if (a === 'g48') plant2.setSP(8, 48);
      if (a === 'idv8' || a === 'idv4') {
        const i = +a.slice(3);
        plant2.setIDV(i, !plant2.idv[i]);
        const el = document.querySelector(`[data-idv="${i}"]`);
        if (el) {
          el.checked = plant2.idv[i];
          byId('idvrow' + i).classList.toggle('on', plant2.idv[i]);
        }
      }
      syncSP2();
      markEvent2();
    }),
  );
  function drawHybrid() {
    const hist = twin2.hist,
      t = plant2.t;
    const W = t - 12;
    const h = hist.filter((x) => x.t >= W);
    plot(byId('hyPlot'), {
      title: 'Product G (mol %) — last 12 h',
      xlab: 'plant time (h)',
      xr: [Math.max(0, W), Math.max(t, 0.1)],
      series: [
        { pts: h.map((x) => [x.t, x.truth]), color: '#282728', width: 1.2, label: 'true (unmeasurable)' },
        { pts: twin2.samples.filter((s) => s.t >= W).map((s) => [s.t, s.y]), color: '#282728', dots: true, r: 3, label: 'analyzer' },
        { pts: h.map((x) => [x.t, x.mech]), color: '#8e9297', dash: [5, 3], width: 1.8, label: 'mechanistic' },
        { pts: h.map((x) => [x.t, x.dd]), color: '#e08a1e', width: 1.6, label: 'data-driven' },
        { pts: h.map((x) => [x.t, x.hyb]), color: '#c5050c', width: 2.4, label: 'hybrid' },
      ],
      hlines: [{ y: plant2.ctrl[8].sp, label: 'AC-140 SP' }],
    });
    plot(byId('hyPlot2'), {
      title: 'Equipment health — twin estimate vs hidden truth',
      xlab: 'plant time (h)',
      xr: [Math.max(0, W), Math.max(t, 0.1)],
      yr: [Math.min(0.5, ...h.map((x) => Math.min(x.alpha, x.ua, x.alphaT, x.uaT))) - 0.02, 1.12],
      series: [
        { pts: h.map((x) => [x.t, x.alphaT]), color: '#282728', width: 1.2, label: 'catalyst true' },
        { pts: h.map((x) => [x.t, x.alpha]), color: '#c5050c', width: 2.2, label: 'catalyst est.' },
        { pts: h.map((x) => [x.t, x.uaT]), color: '#8e9297', width: 1.2, label: 'coil UA true' },
        { pts: h.map((x) => [x.t, x.ua]), color: '#e08a1e', width: 2, dash: [5, 3], label: 'coil UA est.' },
      ],
    });
    const mod = twin2.opts.model === 'mlp' ? twin2.mlpR : twin2.rlsR,
      fn = (k, ref) => fx(twin2.rmse(k, 4, ref), 2);
    byId('hyRes').innerHTML = `<table class="eqtable"><tr><th>Model (last 4 h)</th><th>RMSE vs truth</th><th>RMSE vs analyzer*</th><th>Now</th></tr>
      ${[
        ['mech', 'Mechanistic: material balance + measured-holdup lags'],
        ['dd', 'Data-driven: ' + (twin2.opts.model === 'mlp' ? 'neural net' : 'linear RLS') + ' on 7 measurements'],
        ['hyb', 'Hybrid: mechanistic + learned residual'],
      ]
        .map(([k, n]) => `<tr><td>${n}</td><td>${fn(k, 'truth')}</td><td>${fn(k, 'an')}</td><td>${fx(twin2.est[k], 2)}</td></tr>`)
        .join('')}</table>
      <div class="kv"><div class="k">Analyzer samples learned</div><div class="v">${mod.N}${twin2.opts.train ? '' : ' · frozen'}</div><div class="k">Catalyst activity (est. / true)</div><div class="v">${fx(twin2.alpha, 3)} / ${fx(plant2.deg.cat, 3)}</div><div class="k">Coil UA ratio (est. / true)</div><div class="v">${fx(twin2.ua, 3)} / ${fx(plant2.deg.foul, 3)}</div>
      ${twin2.opts.model !== 'mlp' ? `<div class="grp">Residual model coefficients (mol % per unit feature)</div>${FEAT_NAMES.map((n, i) => `<div class="k">${n}</div><div class="v">${fx(twin2.rlsR.th[i] * 5, 3)}</div>`).join('')}` : `<div class="k">Training loss (residual net)</div><div class="v">${fx(twin2.mlpR.loss, 4)}</div>`}</div>
      <div class="note">*The analyzer reads 15 min late, so even a perfect estimator scores a non-zero RMSE against it. Catalyst activity comes from a D balance against nominal kinetics using the purge analysis; coil UA from the cooling-water ε-NTU relation, which assumes a CW inlet of ${fx(twin2.opts.TcwAssumed, 1)} \xB0C (try IDV(4) to see a biased estimate).</div>`;
  }
  return {
    draw(tab) {
      if (tab === 'ident') {
        drawId();
      } else {
        if (tab === 'tune') {
          syncTune();
          drawTune();
        } else {
          if (tab === 'struct') {
            drawCS();
            drawRGA();
          } else {
            if (tab === 'design') {
              drawOp();
              dsCap();
            } else {
              if (tab === 'hybrid') drawHybrid();
            }
          }
        }
      }
    },
    sync() {
      document.querySelectorAll('input[name=cs]').forEach((r) => (r.checked = r.value === plant2.structure));
      byId('hyCat').value = plant2.deg.catRate;
      byId('hyFoul').value = plant2.deg.foulRate;
    },
  };
}

const HYB_SVG = `<svg viewBox="0 0 560 110" role="img" aria-label="Hybrid model structure">
<defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#282728"/></marker></defs>
<g font-family="Red Hat Text,sans-serif" font-size="12" fill="#282728">
<rect x="4" y="36" width="104" height="38" rx="6" fill="#fff" stroke="#28272855"/><text x="56" y="52" text-anchor="middle" font-weight="600">Measurements</text><text x="56" y="66" text-anchor="middle" font-size="10.5" fill="#646569">feeds, T, P, levels</text>
<rect x="160" y="6" width="170" height="38" rx="6" fill="#f2f1ee" stroke="#8e9297"/><text x="245" y="22" text-anchor="middle" font-weight="600">Mechanistic model</text><text x="245" y="36" text-anchor="middle" font-size="10.5" fill="#646569">D/E balance + holdup lags</text>
<rect x="160" y="66" width="170" height="38" rx="6" fill="#fff4e8" stroke="#e08a1e"/><text x="245" y="82" text-anchor="middle" font-weight="600">Learned residual</text><text x="245" y="96" text-anchor="middle" font-size="10.5" fill="#646569">RLS or neural net, online</text>
<circle cx="390" cy="55" r="15" fill="#fff" stroke="#c5050c" stroke-width="2"/><text x="390" y="60" text-anchor="middle" font-size="16" font-weight="700" fill="#c5050c">+</text>
<rect x="436" y="36" width="118" height="38" rx="6" fill="#c5050c"/><text x="495" y="52" text-anchor="middle" font-weight="700" fill="#fff">Hybrid estimate</text><text x="495" y="66" text-anchor="middle" font-size="10.5" fill="#ffe0e0">no analyzer delay</text>
<path d="M108 50 L160 25 M108 60 L160 85 M330 25 L378 47 M330 85 L378 63 M405 55 L436 55" stroke="#282728" fill="none" marker-end="url(#ah)"/>
<path d="M495 74 L495 106 L332 106" stroke="#28272877" stroke-dasharray="4 3" fill="none"/><text x="340" y="99" font-size="10" fill="#646569">learns analyzer − mechanistic</text>
</g></svg>`;

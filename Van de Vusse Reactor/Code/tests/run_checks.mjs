// Verification checks for the Van de Vusse twin: the published operating point, the closed-form steady state
// against the integrator, the c_B maximum and the branch logic, and the convergence of RK4. Run with: npm test
import { PAR, LIM, NOMINAL, rates, balances, rk4, steadyAt, cBmax, steadyFor, linearAnalysis } from '../src/model.js';
import { Reactor } from '../src/plant.js';

const out = [];
const add = (name, what, value, pass, note = '') => out.push({ name, what, value, pass, note });
const ex = { cA0: PAR.cA0, T0: PAR.T0 };

// 1 · the published operating point is a steady state (to the precision it is published at)
{
  let x = [NOMINAL.cA, NOMINAL.cB, NOMINAL.T, NOMINAL.TK];
  for (let i = 0; i < 360; i++) x = rk4(x, [NOMINAL.D, NOMINAL.QK], 1 / 3600, ex);   // 6 minutes
  const dc = Math.abs(x[1] - NOMINAL.cB), dT = Math.abs(x[2] - NOMINAL.T);
  add('Published operating point', 'drift in 6 min from c_A 2.14, c_B 1.09, T 114.2 °C, T_K 112.9 °C, D 14.19 h⁻¹',
      `Δc_B = ${dc.toFixed(4)} mol/L, ΔT = ${dT.toFixed(3)} °C`, dc < 5e-3 && dT < 0.3,
      'Chen et al. (1995) / Klatt and Engell (1998). The published values are rounded, so the twin settles to the nearby exact steady state rather than sitting still.');
}

// 2 · the closed-form steady state agrees with the integrated one
{
  const ss = steadyAt(NOMINAL.D, NOMINAL.T, ex);
  let x = [ss.cA, ss.cB, ss.T, ss.TK];
  for (let i = 0; i < 20000; i++) x = rk4(x, [ss.D, ss.QK], 1 / 3600, ex);
  const worst = Math.max(Math.abs(x[0] - ss.cA), Math.abs(x[1] - ss.cB), Math.abs(x[2] - ss.T), Math.abs(x[3] - ss.TK));
  add('Closed form vs integration', 'start at the analytic steady state and integrate 5.5 h',
      `max drift ${worst.toExponential(1)}`, worst < 1e-6,
      'The quadratic solution and the RK4 integrator describe the same reactor.');
}

// 3 · the c_B maximum really is a maximum
{
  const m = cBmax(NOMINAL.T, ex);
  const lo = steadyAt(m.D * 0.9, NOMINAL.T, ex).cB, hi = steadyAt(m.D * 1.1, NOMINAL.T, ex).cB;
  add('c_B maximum', 'c_B at 0.9 D*, D* and 1.1 D*',
      `${lo.toFixed(4)} < ${m.cB.toFixed(4)} > ${hi.toFixed(4)} mol/L at D* = ${m.D.toFixed(2)} h⁻¹`,
      m.cB > lo && m.cB > hi);
}

// 4 · input multiplicity: one c_B, two dilution rates, one on each branch
{
  const T = NOMINAL.T, target = 1.0;
  const hiB = steadyFor(target, T, 'high', ex), loB = steadyFor(target, T, 'low', ex);
  const m = cBmax(T, ex);
  add('Input multiplicity', 'c_B = 1.00 mol/L reached from both branches',
      `D = ${loB.D.toFixed(2)} (low) and ${hiB.D.toFixed(2)} (high) h⁻¹, maximum at ${m.D.toFixed(2)}`,
      Math.abs(hiB.cB - target) < 1e-3 && Math.abs(loB.cB - target) < 1e-3 && loB.D < m.D && hiB.D > m.D);
}

// 5 · the steady-state gain changes sign across the maximum
{
  const T = NOMINAL.T, m = cBmax(T, ex), d = 0.5;
  const gHi = (steadyAt(m.D + 2 * d, T, ex).cB - steadyAt(m.D + d, T, ex).cB) / d;
  const gLo = (steadyAt(m.D - d, T, ex).cB - steadyAt(m.D - 2 * d, T, ex).cB) / d;
  add('Gain sign change', '∂c_B/∂D just below and just above the maximum',
      `${gLo.toExponential(2)} (low branch) and ${gHi.toExponential(2)} (high branch)`, gLo > 0 && gHi < 0,
      'Positive on the low branch, negative on the high branch, zero in between: no fixed-gain controller works on both.');
}

// 6 · an unreachable set-point is reported as unreachable
{
  const m = cBmax(NOMINAL.T, ex);
  const bad = steadyFor(m.cB + 0.05, NOMINAL.T, 'high', ex);
  add('Infeasible set-point', 'asking for 0.05 mol/L more c_B than the maximum',
      bad.feasible ? 'reported feasible' : 'refused: ' + bad.reason.slice(0, 60), bad.feasible === false);
}

// 7 · Arrhenius: the rate constants follow the published form
{
  const T = 100, r1 = rates(1, 1, T, null), r2 = rates(1, 1, T + 10, null);
  const want = Math.exp(-PAR.E1 / (T + 283.15) + PAR.E1 / (T + 273.15));
  add('Arrhenius', 'k₁(110 °C)/k₁(100 °C) against exp[−E₁(1/T₂ − 1/T₁)]',
      `${(r2.k1 / r1.k1).toFixed(6)} vs ${want.toFixed(6)}`, Math.abs(r2.k1 / r1.k1 / want - 1) < 1e-12);
}

// 8 · no reactant, no reaction
{
  const r = rates(0, 0, NOMINAL.T, null);
  add('Limiting case: empty reactor', 'rates with c_A = c_B = 0',
      `r₁, r₂, r₃ = ${r.r1}, ${r.r2}, ${r.r3}`, r.r1 === 0 && r.r2 === 0 && r.r3 === 0);
}

// 9 · the jacket can only cool, and the twin's steady state respects it
{
  const ss = steadyAt(NOMINAL.D, NOMINAL.T, ex);
  add('Jacket duty', 'Q̇_K at the base case, which must be ≤ 0 and within the rig limit',
      `${ss.QK.toFixed(1)} kJ/h (limit ${LIM.QK[0]})`, ss.QK <= 0 && ss.QK >= LIM.QK[0]);
}

// 10 · the integrator converges
{
  const run = (dt) => { let x = [NOMINAL.cA, NOMINAL.cB, NOMINAL.T, NOMINAL.TK];
    for (let t = 0; t < 1; t += dt) x = rk4(x, [20, -3000], dt, ex); return x; };
  const a = run(1 / 3600), b = run(1 / 14400);
  const worst = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  add('Time-step convergence', 'RK4 Δt = 1 s vs 0.25 s over 1 h away from the operating point',
      `max difference ${worst.toExponential(1)}`, worst < 1e-6);
}

// 11 · the closed loop holds a reachable set-point
{
  const p = new Reactor();
  p.setSP('cB', 1.0); p.advance(3);
  add('Closed loop', 'decentralised PI, c_B set to 1.00 mol/L, 3 h',
      `c_B = ${p.x[1].toFixed(3)} mol/L, T = ${p.x[2].toFixed(1)} °C`,
      Math.abs(p.x[1] - 1.0) < 0.02 && Math.abs(p.x[2] - p.sp.T) < 1.0);
}

// 12 · the interlock fires when the reactor runs away
{
  const p = new Reactor();
  p.setMode('manual'); p.man = [5, 0]; p.feed.T0 = 140;      // hot feed, no cooling
  let T = NaN;
  for (let i = 0; i < 200 && !p.tripped; i++) { p.advance(0.05); T = p.x[2]; }
  add('Interlock', 'hot feed at 140 °C with the cooler off, until the interlock fires',
      p.tripped ? `tripped after ${p.t.toFixed(2)} h at T = ${T.toFixed(1)} °C` : `no trip in 10 h (T = ${T.toFixed(1)} °C)`,
      p.tripped === true && T > LIM.Ttrip - 5 && T < LIM.Ttrip + 5,
      'The twin protects itself at 150 °C, as the real rig would. The trip marks the edge of the'
      + ' feasible operating envelope: states beyond it (thermal runaway, the tripped plant left'
      + ' unreset) are outside the region this model is valid in and are not exercised here.');
}

for (const r of out) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: ${r.value}${r.note ? '\n        ' + r.note : ''}`);
const nFail = out.filter((r) => !r.pass).length;
console.log(`\n${out.length - nFail}/${out.length} checks passed`);
process.exit(nFail ? 1 : 0);

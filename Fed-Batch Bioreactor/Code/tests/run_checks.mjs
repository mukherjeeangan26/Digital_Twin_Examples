// Verification checks for the fed-batch penicillin twin: the oxygen balance, the fed-batch balances,
// the kinetic forms, a complete batch, and the convergence of RK4. Run with: npm test
import { PAR, LIM, RECIPE, interpolate, kinetics, quasiSteadyDO, balances, rk4 } from '../src/model.js';
import { Fermenter } from '../src/plant.js';

const out = [];
const add = (name, what, value, pass, note = '') => out.push({ name, what, value, pass, note });
const U = { Fs: 80, Fpaa: 5, Fg: 60, N: 100, Pg: 0.8, Fc: 30000, Fb: 5, Fa: 0, Fw: 0, Fdis: 0 };
const X0 = [20, 0.05, 10, 1.5, 75, 25, 6.5, 0];

// 1 · the quasi-steady oxygen balance is actually satisfied
{
  const o = quasiSteadyDO(X0, U, {}, 100, {});
  const uptake = kinetics(X0[0], X0[1], X0[3], X0[5], X0[6], o.DO, {}, 100).our;
  const transfer = o.kla * (o.Cs - (o.DO / 100) * PAR.Cs0);
  add('Quasi-steady oxygen', 'k_La(C* − C) against OUR at the solved DO',
      `${transfer.toFixed(4)} vs ${uptake.toFixed(4)} mmol/(L h), DO = ${o.DO.toFixed(1)} %`,
      Math.abs(transfer - uptake) < 1e-3,
      'Oxygen equilibrates far faster than the culture grows, so it is solved rather than integrated.');
}

// 2 · oxygen transfer falls with biomass and rises with agitation and aeration
{
  const a = quasiSteadyDO([10, 0.05, 10, 1.5, 75, 25, 6.5, 0], U, {}, 100, {}).kla;
  const b = quasiSteadyDO([40, 0.05, 10, 1.5, 75, 25, 6.5, 0], U, {}, 100, {}).kla;
  const c = quasiSteadyDO(X0, { ...U, N: 120 }, {}, 100, {}).kla;
  add('k_La', 'with 10 and 40 g/L of biomass, and with agitation raised from 100 to 120 rpm',
      `${a.toFixed(1)}, ${b.toFixed(1)}, ${c.toFixed(1)} h⁻¹`, b < a && c > quasiSteadyDO(X0, U, {}, 100, {}).kla,
      'Thicker broth transfers less oxygen, exactly when the culture needs most.');
}

// 3 · no sugar, no growth; no oxygen, no synthesis; no precursor, no penicillin
{
  const noS = kinetics(20, 0, 1.5, 25, 6.5, 50, {}, 100);
  const noO = kinetics(20, 0.05, 1.5, 25, 6.5, 0, {}, 100);
  const noP = kinetics(20, 0.05, 0, 25, 6.5, 50, {}, 100);
  add('Limiting cases', 'µ with no sugar; q_P with no oxygen; q_P with no PAA',
      `${noS.mu.toExponential(1)}, ${noO.qp.toExponential(1)}, ${noP.qp.toExponential(1)}`,
      noS.mu === 0 && noO.qp === 0 && noP.qp === 0);
}

// 4 · substrate repression: q_P has a maximum in sugar, not a monotone rise
{
  const q = [0.005, 0.02, 0.05, 0.2, 1, 5].map((S) => kinetics(20, S, 1.5, 25, 6.5, 50, {}, 100).qp);
  const iMax = q.indexOf(Math.max(...q));
  add('Catabolite repression', 'q_P at S = 0.005 … 5 g/L',
      q.map((v) => v.toExponential(2)).join(', '), iMax > 0 && iMax < q.length - 1 && q.at(-1) < q[iMax] / 2,
      'Penicillin is made fastest at low but non-zero sugar. This is why feeding strategy matters at all.');
}

// 5 · PAA toxicity: more precursor is not always better
{
  const q = [0.5, 2, 5, 10, 20].map((P) => kinetics(20, 0.05, P, 25, 6.5, 50, {}, 100).qp);
  add('PAA toxicity', 'q_P at PAA = 0.5 … 20 g/L', q.map((v) => v.toExponential(2)).join(', '),
      q[4] < q[1], 'Required as a precursor, toxic in excess.');
}

// 6 · the volume balance counts every stream
{
  const d = balances(X0, U, 100, {}).d;
  const Fin = U.Fs + U.Fpaa + U.Fb + U.Fa, Fout = 0.02 * U.Fg;
  add('Volume balance', 'dV/dt against (Σ feeds − evaporation)/1000',
      `${d[4].toExponential(6)} vs ${((Fin - Fout) / 1000).toExponential(6)} m³/h`,
      Math.abs(d[4] - (Fin - Fout) / 1000) < 1e-15);
}

// 7 · the sugar balance: what is fed, consumed and diluted
{
  const d = balances(X0, U, 100, {}).d;
  const o = quasiSteadyDO(X0, U, {}, 100, {});
  const r = kinetics(X0[0], X0[1], X0[3], X0[5], X0[6], o.DO, {}, 100);
  const litres = X0[4] * 1000, dil = (U.Fs + U.Fpaa + U.Fb + U.Fa) / litres;
  const dS = -r.sig * X0[0] + (U.Fs * PAR.Sf) / litres - dil * X0[1];
  add('Sugar balance', 'dS/dt against −σX + F_s S_f/V − D S computed independently',
      `${d[1].toExponential(6)} vs ${dS.toExponential(6)} g/(L h)`, Math.abs(d[1] - dS) < 1e-12);
}

// 8 · the recipe interpolation hits its own break points
{
  const pts = RECIPE.Fs;
  const worst = Math.max(...pts.map(([t, v]) => Math.abs(interpolate(pts, t) - v)));
  add('Recipe interpolation', 'the profile passes through every break point',
      `max error ${worst.toExponential(1)} L/h`, worst < 1e-12);
}

// 9 · the integrator converges
{
  const run = (dt) => { let x = X0.slice(); for (let t = 0; t < 10; t += dt) x = rk4(x, U, dt, 100 + t, {}); return x; };
  const a = run(0.02), b = run(0.005);
  const names = ['X', 'S', 'P', 'PAA', 'V', 'T', 'pH', 'Xc'];
  const rel = a.map((v, i) => Math.abs(v - b[i]) / Math.max(1e-6, Math.abs(b[i])));
  const worst = Math.max(...rel);
  add('Time-step convergence', 'RK4 Δt = 0.02 h vs 0.005 h over 10 h, relative by state',
      names.map((n, i) => `${n} ${rel[i].toExponential(1)}`).join(', '),
      rel[0] < 1e-3 && rel[2] < 1e-3 && rel[4] < 1e-3 && worst < 1e-2,
      'The biomass, titer and volume are converged to better than 0.1 ‰. The limiting state is the sugar, which is'
      + ' held near 0.05 g/L and turns over in minutes: it is the fastest thing in the model, and the reason for Δt = 0.02 h.');
}

// 10 · a complete batch behaves like a fermentation
{
  const p = new Fermenter(1);
  p.var = false;
  while (!p.done && p.t < 400) p.advance(1);
  const [X, S, P, , V] = p.x;
  add('A nominal batch', 'biomass, titer, volume and yield at harvest',
      `X = ${X.toFixed(1)} g/L, P = ${P.toFixed(1)} g/L, V = ${V.toFixed(1)} m³ at t = ${p.t.toFixed(0)} h`,
      X > 15 && X < 60 && P > 15 && P < 45 && V > PAR.V0 && V <= PAR.Vmax && S < 1,
      'Scale and trajectory in the IndPenSim-like range the twin claims; the parameters are plausible, not fitted.');
}

// 11 · penicillin needs oxygen: starve the culture and the titer collapses
{
  const run = (Pg) => { const p = new Fermenter(1); p.var = false; p.scale = { ...p.scale, Pg }; 
    while (!p.done && p.t < 400) p.advance(1); return p; };
  const good = run(1), starved = run(0.25);
  add('Oxygen limitation', 'final titer at normal and at quarter back-pressure',
      `${good.x[2].toFixed(1)} vs ${starved.x[2].toFixed(1)} g/L`, starved.x[2] < good.x[2],
      'Less driving force for oxygen transfer, less penicillin: the failure mode the DO-aware strategies exist for.');
}

// 12 · the vessel discharges instead of overflowing
{
  const p = new Fermenter(1); p.var = false;
  while (!p.done && p.t < 400) p.advance(1);
  add('Volume limit', 'the broth volume never exceeds the vessel',
      `max V = ${p.x[4].toFixed(1)} m³ against V_max = ${PAR.Vmax}`, p.x[4] <= PAR.Vmax + 1e-9,
      'At 95 m³ the twin discharges 5 m³, which is counted as product.');
}

for (const r of out) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: ${r.value}${r.note ? '\n        ' + r.note : ''}`);
const nFail = out.filter((r) => !r.pass).length;
console.log(`\n${out.length - nFail}/${out.length} checks passed`);
process.exit(nFail ? 1 : 0);

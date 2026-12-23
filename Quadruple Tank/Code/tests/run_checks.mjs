// Verification checks for the quadruple-tank twin: conservation, limiting cases, published values,
// steady-state consistency and the convergence of the integrator. Run with: npm test
import { PAR, CONFIGS, balances, steadyFromLevels, steadyFromVoltages, linearize } from '../src/model.js';
import { Rig } from '../src/plant.js';

const out = [];
const add = (name, what, value, pass, note = '') => out.push({ name, what, value, pass, note });
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

// 1 · the steady state the model computes really is one, and the published point is next to it
{
  const c = CONFIGS.minus;
  const ss = steadyFromLevels([c.h[0], c.h[1]], c.gam, c.k);
  const exact = Math.max(...balances(ss.h, ss.v, c.gam, c.k).map(Math.abs));
  add('Steady state is exact', 'dh/dt at the steady state the model solves for',
      `max |dh/dt| = ${exact.toExponential(1)} cm/s`, exact < 1e-12);
  const pub = Math.max(...balances(c.h, c.v, c.gam, c.k).map(Math.abs));
  add('Published operating point', 'dh/dt at Johansson (2000), Table 1 (values rounded to 0.1 cm and 0.01 V)',
      `max |dh/dt| = ${pub.toExponential(1)} cm/s`, pub < 2e-2,
      'Not exactly zero, and should not be: the published table is rounded. The twin settles to the nearby exact point.');
}

// 2 · steadyFromLevels and steadyFromVoltages are inverses
{
  const c = CONFIGS.minus;
  const ss = steadyFromLevels([c.h[0], c.h[1]], c.gam, c.k);
  const back = steadyFromVoltages(ss.v, c.gam, c.k);
  const worst = Math.max(...back.map((h, i) => Math.abs(h - ss.h[i])));
  add('Steady-state round trip', 'levels → voltages → levels', `max error ${worst.toExponential(1)} cm`, worst < 1e-8);
}

// 3 · the relative gain matches the analytic formula of the benchmark
{
  for (const key of ['minus', 'plus']) {
    const c = CONFIGS[key];
    const lin = linearize(c.h, c.gam, c.k);
    const lam = (c.gam[0] * c.gam[1]) / (c.gam[0] + c.gam[1] - 1);
    add(`RGA ${key === 'minus' ? 'P−' : 'P+'}`, 'λ₁₁ against γ₁γ₂/(γ₁+γ₂−1)',
        `${lin.lam.toFixed(4)} vs ${lam.toFixed(4)}`, rel(lin.lam, lam) < 1e-12);
  }
}

// 4 · the zero crosses into the right half-plane exactly at γ₁+γ₂ = 1
{
  const c = CONFIGS.minus;
  const zOf = (g1, g2) => Math.max(...linearize(c.h, [g1, g2], c.k).zeros);
  const lhp = zOf(0.7, 0.6), rhp = zOf(0.43, 0.34), edge = zOf(0.5, 0.5);
  add('Transmission zero', 'largest zero for γ₁+γ₂ = 1.30, 0.77 and 1.00',
      `${lhp.toExponential(2)}, ${rhp.toExponential(2)}, ${edge.toExponential(2)} s⁻¹`,
      lhp < 0 && rhp > 0 && Math.abs(edge) < 1e-9,
      'Minimum phase above 1, non-minimum phase below, and exactly at the origin on the boundary.');
}

// 5 · the time constants the twin reports at its own P− steady state
{
  const c = CONFIGS.minus;
  const ss = steadyFromLevels([c.h[0], c.h[1]], c.gam, c.k);
  const T = linearize(ss.h, c.gam, c.k).Tc.map((t) => Math.round(t));
  const want = [63, 90, 22, 31];
  add('Time constants P−', 'T₁…T₄ at the P− steady state, against the published 63, 90, 22, 31 s',
      T.join(', ') + ' s', T.every((t, i) => Math.abs(t - want[i]) <= 1),
      'Tᵢ = (Aᵢ/aᵢ)√(2hᵢ⁰/g): the upper-tank values depend on the levels the splits actually produce.');
}

// 6 · limiting case: pumps off, every tank can only drain
{
  const d = balances([10, 10, 5, 5], [0, 0], [0.7, 0.6], CONFIGS.minus.k);
  add('Limiting case: pumps off', 'with no inflow, every dhᵢ/dt ≤ 0 except where an upper tank still feeds a lower one',
      d.map((x) => x.toFixed(4)).join(', ') + ' cm/s', d[2] < 0 && d[3] < 0 && d[0] < 0 && d[1] < 0,
      'The upper tanks drain; the lower tanks drain faster than the upper tanks refill them.');
}

// 7 · volumetric balance: pumped in = accumulated + drained to the sump
{
  const c = CONFIGS.minus, h = [8, 9, 3, 2], v = [4, 3.5], a = PAR.a, g = PAR.g;
  const d = balances(h, v, c.gam, c.k);
  const acc = d.reduce((s, x, i) => s + x * PAR.A[i], 0);
  const pumped = c.k[0] * v[0] + c.k[1] * v[1];
  const drained = a[0] * Math.sqrt(2 * g * h[0]) + a[1] * Math.sqrt(2 * g * h[1]);
  add('Volumetric balance', 'Σ Aᵢ dhᵢ/dt vs pumped in − drained to the sump',
      `${acc.toFixed(6)} vs ${(pumped - drained).toFixed(6)} cm³/s`, Math.abs(acc - (pumped - drained)) < 1e-9,
      'Nothing is created inside the rig: the two three-way valves only split what the pumps deliver.');
}

// 8 · the integrator converges (RK4 at Δt = 0.25 s against Δt = 0.0625 s)
{
  const run = (dt) => { const q = new Rig('minus'); q.noise = 0; q.mode = 'manual'; q.vman = [4, 3]; q.advance(600, dt); return q.h; };
  const a = run(0.25), b = run(0.0625);
  const worst = Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  add('Time-step convergence', 'RK4 Δt = 0.25 s vs 0.0625 s, 10 min open loop',
      `max difference ${worst.toExponential(1)} cm`, worst < 1e-4);
}

// 9 · the closed loop holds the set-point it is given
{
  const q = new Rig('minus');
  q.setSP(0, 14); q.advance(1800);
  const err = Math.abs(q.h[0] - 14);
  add('Closed loop', 'decentralized PI, h₁ set to 14 cm, 30 min', `|h₁ − sp| = ${err.toFixed(3)} cm`, err < 0.15);
}

// 10 · overflow is conservative: a tank cannot exceed its height, and the excess is accounted for
{
  const q = new Rig('minus'); q.mode = 'manual'; q.vman = [10, 10]; q.advance(3000);
  const over = Math.max(...q.h) - PAR.hmax;
  add('Overflow limit', 'both pumps at 10 V for 50 min', `max level − hmax = ${over.toExponential(1)} cm`, over <= 1e-9);
}

for (const r of out) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: ${r.value}${r.note ? '\n        ' + r.note : ''}`);
const nFail = out.filter((r) => !r.pass).length;
console.log(`\n${out.length - nFail}/${out.length} checks passed`);
process.exit(nFail ? 1 : 0);

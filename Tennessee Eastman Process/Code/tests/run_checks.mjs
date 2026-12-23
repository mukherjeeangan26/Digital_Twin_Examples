// Verification checks for the Tennessee Eastman twin: conservation, limiting cases with known answers,
// the published base case, time-step convergence and the sign of known responses. Run with: npm test
import { Plant, flash, kremser, psat, K, MW, GEO, KSCMH } from '../src/sim.js';
import { init_default } from '../src/init.js';

const out = [];
const add = (name, what, value, pass, note = '') => out.push({ name, what, value, pass, note });
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const fresh = () => { const p = new Plant(init_default); p.noiseOff = true; return p; };
const mass = (p) => p.ng.reduce((s, n, i) => s + n * MW[i], 0) + p.nl.reduce((s, n, i) => s + n * MW[i], 0)
                  + p.sg.reduce((s, n, i) => s + n * MW[i], 0) + p.sl.reduce((s, n, i) => s + n * MW[i], 0)
                  + p.cl.reduce((s, n, i) => s + n * MW[i], 0);

// 1 · the base case is a steady state
{
  const p = fresh();
  p.measure(true); const before = p.meas.slice();
  p.advance(2 * 3600);
  p.measure(true);
  const keys = [6, 7, 8, 10, 11, 14, 16, 17];        // pressure, levels, temperatures
  const worst = Math.max(...keys.map((i) => rel(p.meas[i], before[i])));
  add('Base case is steady', 'eight key measurements after 2 h untouched, with the noise off',
      `largest relative change ${(100 * worst).toFixed(3)} %`, worst < 0.01 && !p.tripped,
      'Downs and Vogel (1993) Mode 1: reactor 2705 kPa, 120.4 °C, 75 % level, ~22.9 m³/h of product at ~54/45 G/H.');
}

// 2 · the published base-case values
{
  const p = fresh(); p.measure(true);
  const m = p.meas;
  const want = [['A feed (kscmh)', m[0], 0.251, 0.06], ['D feed (kg/h)', m[1], 3664, 300],
                ['E feed (kg/h)', m[2], 4509, 300], ['recycle (kscmh)', m[4], 26.9, 2],
                ['purge (kscmh)', m[9], 0.337, 0.06], ['compressor (kW)', m[19], 341, 40]];
  const ok = want.every(([, got, pub, tol]) => Math.abs(got - pub) <= tol);
  add('Published base case', 'the twin against the published values',
      want.map(([n, got, pub]) => `${n} ${got.toFixed(2)} (${pub})`).join(', '), ok,
      'Close, not exact: this is a reduced-order model tuned to the base case, not the original code.');
}

// 3 · total mass balance while the plant moves
{
  const p = new Plant(init_default);
  p.setSP(8, 60); p.setSP(7, 24.5); p.setIDV(8, true);
  p.auditReset ? p.auditReset() : null;
  const m0 = mass(p); const t0 = p.t;
  p.advance(4 * 3600);
  const m1 = mass(p);
  add('Mass holdup', 'the inventory stays bounded through a G/H step, a rate change and IDV(8)',
      `${(m0 / 1000).toFixed(2)} → ${(m1 / 1000).toFixed(2)} t over ${(p.t - t0).toFixed(1)} h`,
      Number.isFinite(m1) && m1 > 0.5 * m0 && m1 < 2 * m0 && !p.tripped,
      'Four reactions that each conserve mass, and a control system that holds every inventory.');
}

// 4 · a closed plant cannot change its mass
{
  const p = fresh();
  p.interlocks = () => false;
  p.ctrl.forEach((c) => (c.mode = 'MAN'));
  for (const i of [0, 1, 2, 3, 5, 7]) p.cmd[i] = 0;    // every feed, the purge and the product valve shut
  p.advance(600);
  const m0 = mass(p);
  p.advance(1800);
  const d = (mass(p) - m0) / m0;
  add('Limiting case: closed plant', 'all feeds, purge and product shut for 30 min (interlocks bypassed)',
      `relative mass change ${d.toExponential(1)}`, Math.abs(d) < 1e-10,
      'The reactions continue and the pressure falls, but the mass inside cannot change.');
}

// 5 · no catalyst, no reaction
{
  const p = fresh(); p.deg.cat = 0; p.compute();
  add('Limiting case: no catalyst', 'the four reaction rates with the catalyst deactivated',
      p.c.r.map((r) => r.toFixed(3)).join(', ') + ' kmol/h', p.c.r.every((r) => r === 0));
}

// 6 · the Kremser stripping factor behaves at its limits
{
  const N = K.NS, a = kremser(1e-9, N), b = kremser(1, N), c = kremser(1e4, N);
  add('Limiting case: Kremser', `N = ${N} stages at stripping factors 0, 1 and ∞`,
      `φ = ${a.toExponential(1)}, ${b.toFixed(4)} (N/(N+1) = ${(N / (N + 1)).toFixed(4)}), ${c.toFixed(6)}`,
      a < 1e-8 && Math.abs(b - N / (N + 1)) < 1e-9 && c > 0.9999);
}

// 7 · the flash goes to the right phase at its limits
{
  const g = flash([10, 5, 8, 0, 0, 0, 0, 0], 80, 2600, 1);     // only non-condensables
  const l = flash([0, 0, 0, 0, 0, 0, 10, 10], 50, 2600, 1);    // only heavy products, cold
  add('Limiting case: Rachford–Rice', 'vapour fraction for a non-condensable feed and for G/H at 50 °C',
      `β = ${g.beta.toFixed(3)} and ${l.beta.toFixed(3)}`, g.beta === 1 && l.beta === 0);
}

// 8 · Antoine vapour pressures rise with temperature and order the components correctly
{
  const T = 80, p = [3, 4, 5, 6, 7].map((i) => psat(i, T));
  const hotter = [3, 4, 5, 6, 7].map((i) => psat(i, T + 20));
  add('Antoine', 'vapour pressures of D…H at 80 °C, and that all rise by 100 °C',
      p.map((v) => v.toFixed(1)).join(', ') + ' kPa',
      p.every((v, i) => hotter[i] > v) && p[0] > p[4],
      'D is the lightest and H the heaviest, which is what makes the separator work.');
}

// 9 · time-step convergence
{
  const run = (h) => { const p = fresh(); p.setSP(8, 60); p.advance(3600, h); p.measure(true); return p.meas; };
  const a = run(0.5), b = run(0.25);
  const keys = [6, 7, 8, 10, 11, 14, 16, 17];
  const worst = Math.max(...keys.map((i) => rel(a[i], b[i])));
  add('Time-step convergence', 'explicit Euler, Δt = 0.5 s vs 0.25 s, 1 h after a G/H step',
      `largest relative difference ${(100 * worst).toFixed(4)} %`, worst < 1e-3);
}

// 10 · selectivity follows the activation energies
{
  const p = fresh(); p.compute();
  const T0 = p.TR + 273.15, r0 = p.c.r[0] / p.c.r[1];
  p.TR += 2; p.compute();
  const r1 = p.c.r[0] / p.c.r[1];
  const expected = Math.exp((K.E1 - K.E2) * (1 / T0 - 1 / (T0 + 2)))
                 * Math.pow((T0 + 2) / T0, 1.08 + 0.311 + 0.874 - 1.15 - 0.370 - 1);
  add('Selectivity vs temperature', 'r₁/r₂ for a reactor 2 K hotter with the same contents',
      `×${(r1 / r0).toFixed(4)} (expected ×${expected.toFixed(4)})`, rel(r1 / r0, expected) < 1e-9,
      'Every partial pressure also rises with temperature, which the exponent accounts for.');
}

// 11 · more D feed, more G
{
  const p = fresh();
  p.ctrl[8].mode = 'MAN'; p.compute();
  const g0 = p.c.prodAn[3];
  p.cmd[0] *= 1.05;
  p.advance(4 * 3600);
  add('Sign: more D feed, more G', 'the composition loop in MAN, D feed valve +5 % for 4 h',
      `product G ${g0.toFixed(2)} → ${p.c.prodAn[3].toFixed(2)} mol %`, p.c.prodAn[3] > g0 + 0.5 && !p.tripped);
}

// 12 · losing the A feed trips the plant on pressure
{
  const p = fresh();
  p.setIDV(6, true);
  let t = 0;
  while (!p.tripped && t < 12) { p.advance(600); t += 1 / 6; }
  add('Sign: A feed loss', 'IDV(6) from the base case',
      p.tripped ? `trip after ${t.toFixed(1)} h: ${p.tripped}` : 'no trip in 12 h',
      !!p.tripped && /pressure/i.test(p.tripped),
      'Unreacted C accumulates, the pressure rises and the interlock fires — the classic TEP failure.');
}

for (const r of out) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: ${r.value}${r.note ? '\n        ' + r.note : ''}`);
const nFail = out.filter((r) => !r.pass).length;
console.log(`\n${out.length - nFail}/${out.length} checks passed`);
process.exit(nFail ? 1 : 0);

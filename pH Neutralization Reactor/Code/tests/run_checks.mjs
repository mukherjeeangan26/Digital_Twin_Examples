// Verification checks for the pH neutralization twin: the charge balance and its inverse, the published
// operating point, the shape of the titration curve, and the convergence of RK4. Run with: npm test
import { PAR, NOMINAL, LIM, pHfrom, WaFrom, balances, rk4, steadyAt, steadyFor, titrationSlope, slopeAt }
  from '../src/model.js';
import { Neutralizer } from '../src/plant.js';

const out = [];
const add = (name, what, value, pass, note = '') => out.push({ name, what, value, pass, note });

// 1 · the charge balance and its inverse agree
{
  let worst = 0;
  for (const Wa of [-3, -1, -0.1, 0, 0.1, 1, 3]) for (const Wb of [0, 0.5, 2, 5]) {
    const pH = pHfrom(Wa, Wb), back = WaFrom(pH, Wb);
    worst = Math.max(worst, Math.abs(back - Wa));
  }
  add('Charge balance inverse', 'Wa → pH → Wa over 28 (Wa, Wb) pairs', `max error ${worst.toExponential(1)} mM`,
      worst < 1e-3, 'This inverse is what the reaction-invariant controller uses; if it drifts, that controller is wrong.');
}

// 2 · pure water is neutral, and the acid and base streams are where they should be
{
  const w = pHfrom(0, 0), acid = pHfrom(PAR.Wa1, PAR.Wb1), base = pHfrom(PAR.Wa3, PAR.Wb3);
  add('Limiting cases', 'pH of pure water, of the acid stream (3 mM HNO₃) and of the base stream',
      `${w.toFixed(3)}, ${acid.toFixed(2)}, ${base.toFixed(2)}`,
      Math.abs(w - 7) < 1e-3 && Math.abs(acid - (-Math.log10(3e-3))) < 0.02 && base > 10.5);
}

// 3 · the published operating point gives the published pH
{
  const ss = steadyAt(NOMINAL.q3, NOMINAL.v, {});
  add('Published operating point', 'pH at q₁ = 16.6, q₂ = 0.55, q₃ = 15.6 mL/s',
      `pH = ${pHfrom(ss.Wa, ss.Wb).toFixed(2)}`, Math.abs(pHfrom(ss.Wa, ss.Wb) - 7.03) < 0.05,
      'Henson and Seborg (1994) report 7.03 at these flows; the twin starts at 7.00 by trimming q₃ slightly.');
}

// 4 · the steady state the model solves for really is one
{
  const ss = steadyFor(7.0, NOMINAL.h, {});
  let x = [ss.h, ss.Wa, ss.Wb, 0];
  for (let i = 0; i < 3600; i++) x = rk4(x, [ss.q3, ss.v], 1, {});
  add('Steady state is steady', 'start at the solved steady state and integrate 1 h',
      `Δh = ${Math.abs(x[0] - ss.h).toExponential(1)} cm, ΔpH = ${Math.abs(pHfrom(x[1], x[2]) - 7).toExponential(1)}`,
      Math.abs(x[0] - ss.h) < 1e-6 && Math.abs(pHfrom(x[1], x[2]) - 7) < 1e-4);
}

// 5 · the invariants obey plain mixing: no reaction term anywhere
{
  const h = 14, Wa = 0.2, Wb = 0.3, q3 = 15, v = 0.5;
  const d = balances([h, Wa, Wb, 0], [q3, v], {});
  const q1 = PAR.q1, q2 = PAR.q2, V = PAR.A * h;
  const dWa = (q1 * (PAR.Wa1 - Wa) + q2 * (PAR.Wa2 - Wa) + q3 * (PAR.Wa3 - Wa)) / V;
  add('Mixing balances', 'dWa/dt against Σ qᵢ(Wa,ᵢ − Wa)/V computed independently',
      `${d[1].toExponential(6)} vs ${dWa.toExponential(6)} mM/s`, Math.abs(d[1] - dWa) < 1e-15,
      'The invariants are not changed by the reactions, which is the whole point of using them as states.');
}

// 6 · the level balance is a volume balance
{
  const h = 12, q3 = 20, v = 0.6;
  const d = balances([h, 0, 0, 0], [q3, v], {});
  const net = (PAR.q1 + PAR.q2 + q3 - PAR.Cv * v * Math.sqrt(h)) / PAR.A;
  add('Level balance', 'A dh/dt against (q₁ + q₂ + q₃ − C_v v √h)',
      `${d[0].toExponential(6)} vs ${net.toExponential(6)} cm/s`, Math.abs(d[0] - net) < 1e-15);
}

// 7 · the titration gain varies by more than an order of magnitude
{
  const pts = [4, 5, 6, 7, 8, 9, 10].map((p) => [p, Math.abs(slopeAt(p))]);
  const g = pts.map((p) => p[1]);
  const ratio = Math.max(...g) / Math.min(...g);
  add('Gain variation', '|dpH/dq₃| between pH 4 and 10',
      pts.map(([p, s]) => `${p}: ${s.toExponential(1)}`).join(', ') + ` — ratio ${ratio.toFixed(0)}×`,
      ratio > 10, 'This spread is the reason a PI controller tuned at pH 7 misbehaves at pH 8.5.');
}

// 8 · the slope table agrees with a direct finite difference
{
  const pH = 8.0, ss = steadyFor(pH, NOMINAL.h, {});
  const direct = Math.abs(titrationSlope(ss.q3, {}));
  const table = Math.abs(slopeAt(pH));
  add('Slope table', 'the pre-computed slope used for gain scheduling against a direct difference at pH 8',
      `${table.toExponential(3)} vs ${direct.toExponential(3)}`, Math.abs(table / direct - 1) < 0.05);
}

// 9 · buffering flattens the curve
{
  const noBuf = Math.abs(titrationSlope(steadyFor(7, NOMINAL.h, { q2: 0 }).q3, { q2: 0 }));
  const buf = Math.abs(titrationSlope(steadyFor(7, NOMINAL.h, { q2: 3 }).q3, { q2: 3 }));
  add('Buffering', 'slope at pH 7 with no buffer and with 3 mL/s of buffer',
      `${noBuf.toExponential(2)} vs ${buf.toExponential(2)} pH per mL/s`, noBuf > buf * 3,
      'More carbonate, a flatter curve: the design variable the twin lets you sweep.');
}

// 10 · the integrator converges
{
  const run = (dt) => { let x = [14, 0.2, 0.3, 0]; for (let t = 0; t < 600; t += dt) x = rk4(x, [20, 0.5], dt, {}); return x; };
  const a = run(1), b = run(0.25);
  const worst = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  add('Time-step convergence', 'RK4 Δt = 1 s vs 0.25 s over 10 min', `max difference ${worst.toExponential(1)}`,
      worst < 1e-6);
}

// 11 · the closed loop reaches a set-point in the steep region
{
  const p = new Neutralizer();
  p.setSP('pH', 8.5); p.advance(2400);
  add('Closed loop', 'PI on pH, set-point 8.5, 40 min', `pH = ${p.pHnow.toFixed(2)}, h = ${p.x[0].toFixed(1)} cm`,
      Math.abs(p.pHnow - 8.5) < 0.25 && Math.abs(p.x[0] - p.sp.h) < 1.0);
}

// 12 · the level interlock fires
{
  const p = new Neutralizer();
  p.setMode('manual'); p.man = [LIM.q3[1], LIM.v[0]];     // maximum base, valve nearly shut
  for (let i = 0; i < 400 && !p.tripped; i++) p.advance(10);
  add('Level interlock', 'maximum base flow with the outlet valve at 5 %',
      p.tripped ? `tripped at h = ${p.x[0].toFixed(1)} cm` : `no trip, h = ${p.x[0].toFixed(1)} cm`, p.tripped === true);
}

for (const r of out) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: ${r.value}${r.note ? '\n        ' + r.note : ''}`);
const nFail = out.filter((r) => !r.pass).length;
console.log(`\n${out.length - nFail}/${out.length} checks passed`);
process.exit(nFail ? 1 : 0);

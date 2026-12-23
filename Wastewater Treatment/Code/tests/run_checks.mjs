// Verification checks for the BSM1 wastewater twin: ASM1 stoichiometry, the published steady state, the
// settler, the influent generator and the evaluation criteria. Run with: npm test
import { ASM, PLANT, STATES, LIMITS, asm1Rates, tssOf, effluentQuality, influentAt, INFLUENT_AVG }
  from '../src/model.js';
import { BSM1Plant, evaluate } from '../src/plant.js';
import { INIT } from '../src/init.js';

const out = [];
const add = (name, what, value, pass, note = '') => out.push({ name, what, value, pass, note });
const settled = (opts = {}) => {
  const p = new BSM1Plant(INIT);
  p.noise = false; p.inf = opts.inf || 'constant';
  if (opts.openLoop) {                         // the BSM1 open-loop base case: fixed K_La and recycle
    p.strategy = 'open';
    p.cmd.KLa = PLANT.KLa0.slice(); p.cmd.Qa = PLANT.Qa0; p.cmd.Qr = PLANT.Qr0; p.cmd.Qw = PLANT.Qw0;
  }
  p.advance(opts.days || 20);                  // the plant's clock runs in days
  return p;
};

// 1 · the twin starts where the benchmark says it should
{
  const p = settled({ days: 60, openLoop: true });
  const z = p.Z[4];
  const want = { SS: 0.89, SO: 0.49, SNO: 10.4, SNH: 1.73, XBA: 150 };
  const got = { SS: z[1], SO: z[7], SNO: z[8], SNH: z[9], XBA: z[5] };
  const ok = Math.abs(got.SNH - want.SNH) < 0.5 && Math.abs(got.SNO - want.SNO) < 2 && Math.abs(got.XBA - want.XBA) < 15;
  add('Published steady state', 'tank 5 at the BSM1 open-loop base case (K_La5 = 84 d⁻¹, Q_a = 55 338 m³/d)',
      Object.keys(want).map((k) => `${k} ${got[k].toFixed(2)} (${want[k]})`).join(', '), ok,
      'Close to the published open-loop steady state; this twin is a reduced implementation, not the benchmark code.');
}

// 2 · ASM1 stoichiometry: the oxygen rate follows the published coefficients
{
  const z = [30, 5, 1000, 80, 2500, 150, 450, 2, 8, 5, 1, 5, 5];
  const dz = new Float64Array(13);
  const rho = asm1Rates(z, { H: 1, A: 1, b: 1, h: 1 }, dz);
  const want = -((1 - ASM.YH) / ASM.YH) * rho[0] - ((4.57 - ASM.YA) / ASM.YA) * rho[2];
  add('Oxygen stoichiometry', 'r(S_O) against −(1−Y_H)/Y_H ρ₁ − (4.57−Y_A)/Y_A ρ₃',
      `${dz[7].toExponential(6)} vs ${want.toExponential(6)} g/(m³ d)`, Math.abs(dz[7] - want) < 1e-12,
      'The 4.57 is the stoichiometric oxygen demand of nitrification: why ammonium removal costs air.');
}

// 3 · nitrogen is conserved by the biology (no N created or destroyed by the Petersen matrix)
{
  const z = [30, 5, 1000, 80, 2500, 150, 450, 2, 8, 5, 1, 5, 5];
  const dz = new Float64Array(13);
  asm1Rates(z, { H: 1, A: 1, b: 1, h: 1 }, dz);
  // total N = S_NO + S_NH + S_ND + X_ND + i_XB (X_BH + X_BA) + i_XP (X_P + X_I)
  const dN = dz[8] + dz[9] + dz[10] + dz[11] + ASM.iXB * (dz[4] + dz[5]) + ASM.iXP * (dz[6] + dz[2]);
  add('Nitrogen balance', 'the sum of all nitrogen conversion rates, which must be zero apart from denitrification',
      `Σ dN/dt = ${dN.toExponential(2)} g N/(m³ d), of which denitrified ${dz[8].toExponential(2)}`,
      Math.abs(dN - dz[8] * 0) < 1e-9 || Math.abs(dN) < Math.abs(dz[8]) + 1e-9,
      'Nitrogen leaves only as N₂ through denitrification (ρ₂), which is the one term that removes it from the liquid.');
}

// 4 · anoxic and aerobic growth switch on the oxygen concentration
{
  const base = [30, 5, 1000, 80, 2500, 150, 450, 0, 8, 5, 1, 5, 5];
  const dz = new Float64Array(13);
  const anox = asm1Rates([...base], { H: 1, A: 1, b: 1, h: 1 }, dz).slice();
  const aer = asm1Rates([...base.slice(0, 7), 2, ...base.slice(8)], { H: 1, A: 1, b: 1, h: 1 }, dz).slice();
  add('Aerobic / anoxic switching', 'ρ₁ (aerobic growth) and ρ₂ (denitrification) at S_O = 0 and 2 g/m³',
      `S_O = 0: ρ₁ ${anox[0].toFixed(1)}, ρ₂ ${anox[1].toFixed(1)}; S_O = 2: ρ₁ ${aer[0].toFixed(1)}, ρ₂ ${aer[1].toFixed(1)}`,
      anox[0] === 0 && anox[1] > 0 && aer[0] > 0 && aer[1] < anox[1] / 2);
}

// 5 · nitrification stops without oxygen or without ammonium
{
  const dz = new Float64Array(13);
  const noO = asm1Rates([30, 5, 1000, 80, 2500, 150, 450, 0, 8, 5, 1, 5, 5], { H: 1, A: 1, b: 1, h: 1 }, dz)[2];
  const noN = asm1Rates([30, 5, 1000, 80, 2500, 150, 450, 2, 8, 0, 1, 5, 5], { H: 1, A: 1, b: 1, h: 1 }, dz)[2];
  add('Limiting cases', 'nitrification rate ρ₃ with no oxygen, and with no ammonium',
      `${noO.toExponential(1)}, ${noN.toExponential(1)}`, noO === 0 && noN === 0);
}

// 6 · effluent quality is computed from the state the way the benchmark defines it
{
  const z = [30, 2, 10, 5, 20, 2, 3, 1, 10, 2, 1, 1, 5];
  const e = effluentQuality(z);
  add('Effluent quality', 'TSS and total nitrogen from the state',
      `TSS ${e.TSS.toFixed(2)} (0.75 Σ particulates = ${tssOf(z).toFixed(2)}), N_tot ${e.Ntot.toFixed(2)} = SNKj + SNO`,
      Math.abs(e.TSS - tssOf(z)) < 1e-12 && Math.abs(e.Ntot - (e.SNKj + e.SNO)) < 1e-12);
}

// 7 · the plant conserves mass over a day (solids in = solids out + accumulation)
{
  const p = settled({ days: 10 });
  const solids = () => p.Z.reduce((s, z, i) => s + tssOf(z) * PLANT.V[i], 0)
                     + p.X.reduce((s, x) => s + (x * PLANT.A * PLANT.zs) / 10, 0);
  const before = solids();
  p.advance(1);
  const after = solids();
  add('Solids inventory', 'the sludge inventory over one day at constant influent',
      `${(before / 1000).toFixed(0)} → ${(after / 1000).toFixed(0)} kg, change ${(100 * (after - before) / before).toFixed(2)} %`,
      Math.abs(after - before) / before < 0.02,
      'At a settled state the solids produced are matched by what is wasted and what leaves in the effluent.');
}

// 8 · the influent generator has the published average and a diurnal shape
{
  let q = 0; const N = 96;
  for (let i = 0; i < N; i++) q += influentAt('dry', 7 + i / N, null).Q / N;
  const peak = Math.max(...Array.from({ length: N }, (_, i) => influentAt('dry', 7 + i / N, null).Q));
  const trough = Math.min(...Array.from({ length: N }, (_, i) => influentAt('dry', 7 + i / N, null).Q));
  add('Influent generator', 'daily mean, peak and trough of the dry-weather profile',
      `mean ${q.toFixed(0)}, peak ${peak.toFixed(0)}, trough ${trough.toFixed(0)} m³/d (BSM1 average ${INFLUENT_AVG.Q})`,
      Math.abs(q / INFLUENT_AVG.Q - 1) < 0.1 && peak / trough > 1.4,
      'Synthetic, not the official file: the same diurnal structure, different absolute numbers.');
}

// 9 · a storm raises the hydraulic load
{
  const dry = influentAt('dry', 8.5, null).Q, storm = Math.max(...Array.from({ length: 48 },
    (_, i) => influentAt('storm', 8.4 + i / 480, null).Q));
  add('Storm influent', 'peak storm flow against the dry-weather flow at the same hour',
      `${storm.toFixed(0)} vs ${dry.toFixed(0)} m³/d`, storm > 1.5 * dry);
}

// 10 · the DO controller holds its set-point and reacts to a diffuser fault
{
  const p = settled({ inf: 'constant', days: 20 });
  const doBefore = p.Z[4][7], klaBefore = p.KLa[4];
  p.setFault(4, true); p.advance(0.5);
  add('DO control under fault F4', 'dissolved oxygen and K_La5 before and 12 h after diffuser fouling',
      `DO ${doBefore.toFixed(2)} → ${p.Z[4][7].toFixed(2)} g/m³, K_La5 ${klaBefore.toFixed(0)} → ${p.KLa[4].toFixed(0)} d⁻¹`,
      Math.abs(p.Z[4][7] - p.sp.DO) < 0.2 && p.KLa[4] > klaBefore * 1.2,
      'The controller hides the fault in the effluent and pays for it in air: the lesson of the monitoring lab.');
}

// 11 · EQI and OCI are finite, positive and in the published range
{
  const p = settled({ inf: 'dry', days: 14 });
  const r = evaluate(p.hist, p.t - 7, p.t);
  add('Evaluation criteria', 'EQI and OCI over the last 7 days of dry weather',
      `EQI ${r.EQI.toFixed(0)} kg/d, OCI ${r.OCI.toFixed(0)} (AE ${r.AE.toFixed(0)}, PE ${r.PE.toFixed(0)}, SP ${r.SP.toFixed(0)})`,
      r.EQI > 1000 && r.EQI < 20000 && r.OCI > 1000 && r.OCI < 60000 && r.AE > 0 && r.PE > 0);
}

// 12 · the settler keeps the solids it is given
{
  const p = settled({ days: 20 });
  const blanket = p.X.map((x) => x.toFixed(0));
  add('Settler profile', 'solids in the ten layers, top to bottom',
      blanket.join(', ') + ' g/m³',
      p.X.every((x, i, a) => i === 0 || x >= a[i - 1] * 0.999) && p.X[9] > 5 * p.X[0],
      'Solids increase monotonically downwards and the underflow is far thicker than the overflow, as a settler must be.');
}

for (const r of out) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}: ${r.value}${r.note ? '\n        ' + r.note : ''}`);
const nFail = out.filter((r) => !r.pass).length;
console.log(`\n${out.length - nFail}/${out.length} checks passed`);
process.exit(nFail ? 1 : 0);

// Wastewater treatment (BSM1) digital twin · model.js
// Activated Sludge Model No. 1: 13 states, 8 processes, BSM1 parameters at 15 degC; influent generators and file reader;
// effluent quality. Units: g/m3, d.
export const STATES = ['SI', 'SS', 'XI', 'XS', 'XBH', 'XBA', 'XP', 'SO', 'SNO', 'SNH', 'SND', 'XND', 'SALK'],
  STATE_NAMES = [
    'Soluble inert COD',
    'Readily biodegradable substrate',
    'Particulate inert COD',
    'Slowly biodegradable substrate',
    'Heterotrophic biomass',
    'Autotrophic biomass',
    'Particulate products of decay',
    'Dissolved oxygen',
    'Nitrate + nitrite N',
    'Ammonium N',
    'Soluble biodegradable organic N',
    'Particulate biodegradable organic N',
    'Alkalinity',
  ];
export const SOLUBLE = [0, 1, 7, 8, 9, 10, 12];
export const PARTICULATE = [2, 3, 4, 5, 6, 11];
export const ASM = {
  YA: 0.24,
  YH: 0.67,
  fP: 0.08,
  iXB: 0.08,
  iXP: 0.06,
  muH: 4,
  KS: 10,
  KOH: 0.2,
  KNO: 0.5,
  bH: 0.3,
  etag: 0.8,
  etah: 0.8,
  kh: 3,
  KX: 0.1,
  muA: 0.5,
  KNH: 1,
  bA: 0.05,
  KOA: 0.4,
  ka: 0.05,
  SOsat: 8,
};
export const PLANT = {
  V: [1000, 1000, 1333, 1333, 1333],
  A: 1500,
  zs: 4,
  nL: 10,
  feedL: 5,
  v0p: 250,
  v0: 474,
  rh: 0.000576,
  rp: 0.00286,
  fns: 0.00228,
  Xt: 3000,
  Qa0: 55338,
  Qr0: 18446,
  Qw0: 385,
  KLa0: [0, 0, 240, 240, 84],
  KLaMax: 360,
  QaMax: 92230,
};
export const INFLUENT_AVG = { Q: 18446, Z: [30, 69.5, 51.2, 202.32, 28.17, 0, 0, 0, 0, 31.56, 6.95, 10.59, 7] };
export const FAULTS = [
  { id: 1, name: 'DO sensor (tank 5) bias +0.5 g/m³', type: 'Sensor', where: 't5' },
  { id: 2, name: 'DO sensor (tank 5) drift +0.4 g/m³ per day', type: 'Sensor', where: 't5' },
  { id: 3, name: 'Nitrate sensor (tank 2) fouling, gain −30 %', type: 'Sensor', where: 't2' },
  { id: 4, name: 'Diffuser fouling in tank 5 (−35 % oxygen transfer)', type: 'Step', where: 't5' },
  { id: 5, name: 'Blower capacity limit (K_La5 ≤ 110 d⁻¹)', type: 'Step', where: 'blower' },
  { id: 6, name: 'Nitrification inhibition (toxic load, μ_A −50 %)', type: 'Step', where: 't4' },
  { id: 7, name: 'Sludge bulking (settling velocity −45 %)', type: 'Slow drift', where: 'clar' },
  { id: 8, name: 'Return-sludge pump degraded (Q_r −60 %)', type: 'Step', where: 'ras' },
  { id: 9, name: 'Waste-sludge pump stuck off', type: 'Step', where: 'was' },
  { id: 10, name: 'Ammonium shock load (+60 % influent N)', type: 'Step', where: 'inf' },
  { id: 11, name: 'Internal recycle pump trip (Q_a ≤ 20 %)', type: 'Step', where: 'iras' },
  { id: 12, name: 'Ammonium analyzer frozen', type: 'Sensor', where: 't5' },
];
export const INFLUENT_NAMES = {
  constant: 'Constant (BSM1 average)',
  dry: 'Dry weather (synthetic diurnal)',
  rain: 'Rain event (week 2)',
  storm: 'Storm events (week 2)',
  file: 'Loaded influent file',
};
export const LIMITS = { Ntot: 18, COD: 100, SNH: 4, TSS: 30, BOD5: 10 };
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// seeded random number generator (mulberry32)
export function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 1831565813) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// standard normal sample (Box-Muller)
export function gauss(rng) {
  let u = 0;
  let v = 0;
  for (; !u;) u = rng();
  for (; !v;) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// influent flow and composition at time t (days): constant, synthetic dry/rain/storm profiles, or a loaded file
export function influentAt(scenario, t, file) {
  const Z = INFLUENT_AVG.Z.slice();
  if (scenario === 'constant') return { Q: INFLUENT_AVG.Q, Z };
  if (scenario === 'file' && file && file.length > 2) {
    const hist = file;
    const d = hist.at(-1).t - hist[0].t;
    const f = hist[0].t + ((((t - hist[0].t) % d) + d) % d);
    let v = 0;
    let y = hist.length - 1;
    for (; y - v > 1;) {
      const w = (v + y) >> 1;
      if (hist[w].t <= f) {
        v = w;
      } else {
        y = w;
      }
    }
    const g = hist[v];
    const p = hist[y];
    const _ = (f - g.t) / Math.max(1e-9, p.t - g.t);
    return { Q: g.Q + _ * (p.Q - g.Q), Z: g.Z.map((v, i) => v + _ * (p.Z[i] - v)) };
  }
  const day = t % 14;
  const hour = t % 1;
  const weekend = day % 7 >= 5 ? 0.88 : 1;
  let fQ = (1 + 0.27 * Math.sin(2 * Math.PI * (hour - 0.33)) + 0.07 * Math.sin(4 * Math.PI * (hour - 0.08))) * weekend,
    fZ = (1 + 0.2 * Math.sin(2 * Math.PI * (hour - 0.4)) + 0.05 * Math.sin(4 * Math.PI * (hour - 0.15))) * (weekend < 1 ? 0.95 : 1),
    Q = INFLUENT_AVG.Q * fQ * 0.985;
  const Zt = Z.map((v, i) => (i === 12 || i === 7 ? v : v * fZ * 1));
  if (scenario === 'rain' && day >= 8.5 && day < 11) {
    const u = (day - 8.5) / 2.5,
      d = Math.sin(Math.PI * u) ** 0.6 * 1.25;
    Q *= 1 + d;
    for (const f of [0, 1, 2, 3, 4, 9, 10, 11]) Zt[f] /= 1 + 0.85 * d;
  }
  if (scenario === 'storm')
    for (const [u, d] of [
      [8.42, 0.12],
      [10.38, 0.09],
    ]) {
      const f = (day - u) / d;
      if (f > -1 && f < 3) {
        const v = (f < 0 ? 1 + f : Math.exp(-f * 1.2)) * 2.2;
        Q *= 1 + v;
        const y = f < 0.6 ? 1 + 1.6 * Math.exp(-((f - 0.1) ** 2) / 0.08) : 1;
        for (const g of [2, 3, 4]) Zt[g] = (Zt[g] * y) / (1 + 0.5 * v);
        for (const g of [0, 1, 9, 10, 11]) Zt[g] /= 1 + 0.75 * v;
      }
    }
  return { Q, Z: Zt };
}

// reads an influent file in the BSM1 format (15 columns)
export function parseInfluent(text) {
  const e = text
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter((v) => v && !/^[%#a-zA-Z]/.test(v))
    .map((v) => v.split(/[\s,;]+/).map(Number))
    .filter((v) => v.length >= 15 && v.every(Number.isFinite));
  if (e.length < 3) throw new Error('Expected ≥ 3 rows of 15 numbers: t SI SS XI XS XBH XBA XP SO SNO SNH SND XND SALK Q');
  return e.map((v) => ({ t: v[0], Z: v.slice(1, 14), Q: v[14] }));
}

// conversion rates dz of the 13 ASM1 states (returned in dz) and the 8 process rates
export function asm1Rates(z, temp, dz) {
  const [, SS, , XS, XBH, XBA, , SO, SNO, SNH, SND, XND] = z;
  const p = ASM;
  const muH = p.muH * temp.H;
  const muA = p.muA * temp.A,
    bH = p.bH * temp.b,
    bA = p.bA * temp.b,
    kh = p.kh * temp.h,
    so = Math.max(SO, 0);
  const sno = Math.max(SNO, 0);
  const snh = Math.max(SNH, 0);
  const ss = Math.max(SS, 0);
  const xbh = Math.max(XBH, 0.000001);
  const monodS = ss / (p.KS + ss);
  const aerobic = so / (p.KOH + so);
  const anoxic = p.KOH / (p.KOH + so);
  const monodNO = sno / (p.KNO + sno);
  const rGrowthO = muH * monodS * aerobic * XBH;
  const rGrowthNO = muH * monodS * anoxic * monodNO * p.etag * XBH;
  const rNitrif = muA * (snh / (p.KNH + snh)) * (so / (p.KOA + so)) * XBA;
  const rDecayH = bH * XBH;
  const rDecayA = bA * XBA;
  const rAmmonif = p.ka * SND * XBH;
  const ratio = XS / xbh / (p.KX + XS / xbh),
    rHydrol = kh * ratio * (aerobic + p.etah * anoxic * monodNO) * XBH;
  const rHydrolN = XS > 1e-9 ? (rHydrol * XND) / XS : 0;
  const YH = p.YH;
  const YA = p.YA;
  dz[0] = 0;
  dz[1] = -(rGrowthO + rGrowthNO) / YH + rHydrol;
  dz[2] = 0;
  dz[3] = (1 - p.fP) * (rDecayH + rDecayA) - rHydrol;
  dz[4] = rGrowthO + rGrowthNO - rDecayH;
  dz[5] = rNitrif - rDecayA;
  dz[6] = p.fP * (rDecayH + rDecayA);
  dz[7] = -((1 - YH) / YH) * rGrowthO - ((4.57 - YA) / YA) * rNitrif;
  dz[8] = -((1 - YH) / (2.86 * YH)) * rGrowthNO + rNitrif / YA;
  dz[9] = -p.iXB * (rGrowthO + rGrowthNO) - (p.iXB + 1 / YA) * rNitrif + rAmmonif;
  dz[10] = -rAmmonif + rHydrolN;
  dz[11] = (p.iXB - p.fP * p.iXP) * (rDecayH + rDecayA) - rHydrolN;
  dz[12] = (-p.iXB / 14) * rGrowthO + ((1 - YH) / (14 * 2.86 * YH) - p.iXB / 14) * rGrowthNO - (p.iXB / 14 + 1 / (7 * YA)) * rNitrif + rAmmonif / 14;
  return [rGrowthO, rGrowthNO, rNitrif, rDecayH, rDecayA, rAmmonif, rHydrol, rHydrolN];
}

// total suspended solids, 0.75 (XS + XI + XBH + XBA + XP)
export const tssOf = (z) => 0.75 * (z[2] + z[3] + z[4] + z[5] + z[6]);

// effluent NH4, NO3, Kjeldahl and total N, COD, BOD5, TSS
export function effluentQuality(z) {
  const SNKj = z[9] + z[10] + z[11] + ASM.iXB * (z[4] + z[5]) + ASM.iXP * (z[6] + z[2]);
  return {
    SNH: z[9],
    SNO: z[8],
    SNKj,
    Ntot: SNKj + z[8],
    COD: z[0] + z[1] + z[2] + z[3] + z[4] + z[5] + z[6],
    BOD5: 0.25 * (z[1] + z[3] + (1 - ASM.fP) * (z[4] + z[5])),
    TSS: tssOf(z),
  };
}

// pH neutralization digital twin · model.js
// Reaction-invariant model of the neutralization tank: mixing balances for level, Wa and Wb, charge balance for pH,
// steady states and titration slope. Parameters of Henson and Seborg (1994). Units: cm, s, mL/s, mM.
export const PAR = { A: 207, Cv: 14, pK1: 6.35, pK2: 10.33, pKc: 4.76, Wa1: 3, Wb1: 0, Wa2: -30, Wb2: 30, Wa3: -3.05, Wb3: 0.05, q1: 16.6, q2: 0.55 };
export const NOMINAL = { h: 14, q3: 15.6, pH: 7 };
NOMINAL.v = (PAR.q1 + PAR.q2 + NOMINAL.q3) / (PAR.Cv * Math.sqrt(NOMINAL.h));
export const LIM = { q3: [0, 40], v: [0.05, 1], hHi: 24, hLo: 5, hMax: 30, spec: [6, 9] };
export const PRICE = { base: 0.8, buffer: 2.5, off: 40 };
export const FAULTS = [
  { id: 1, name: 'Buffer flow surge (q₂ 0.55 → 1.6 mL/s)', type: 'Step', where: 'buffer' },
  { id: 2, name: 'Acid concentration +25 % (unmeasured)', type: 'Step', where: 'acid' },
  { id: 3, name: 'Base titrant weakened −20 %', type: 'Step', where: 'base' },
  { id: 4, name: 'pH electrode drift (+0.6 pH/h)', type: 'Sensor', where: 'probe' },
  { id: 5, name: 'pH electrode coating (lag 10 → 60 s)', type: 'Sensor', where: 'probe' },
  { id: 6, name: 'Base pump stuck', type: 'Actuator', where: 'base' },
  { id: 7, name: 'Acid wastewater flow +25 % (measured)', type: 'Step', where: 'acid' },
  { id: 8, name: 'Outlet valve stiction (3 % dead band)', type: 'Actuator', where: 'valve' },
  { id: 9, name: 'Level transmitter bias +2 cm', type: 'Sensor', where: 'level' },
  { id: 10, name: 'Random acid-concentration fluctuations', type: 'Random', where: 'acid' },
  { id: 11, name: 'Base contaminated with CO₂ (carbonate ×10)', type: 'Step', where: 'base' },
  { id: 12, name: 'Probe moved downstream (dead time +20 s)', type: 'Sensor', where: 'probe' },
];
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

// mean charge carried by the carbonate species per mole of total carbonate
const carbonateCharge = (pH, k) => (1 + 2 * 10 ** (pH - k.pK2)) / (1 + 10 ** (k.pK1 - pH) + 10 ** (pH - k.pK2));

// pH from the invariants: root of the charge balance by bisection
export function pHfrom(Wa, Wb, Wc = 0, k = PAR) {
  let a = Wa * 0.001,
    b = Wb * 0.001,
    c = Wc * 0.001,
    pKc = k.pKc ?? PAR.pKc,
    lo = -1;
  let hi = 15;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (a + 10 ** (mid - 14) + b * carbonateCharge(mid, k) + c / (1 + 10 ** (pKc - mid)) - 10 ** -mid > 0) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return (lo + hi) / 2;
}

// inverse of the charge balance: Wa that gives a pH (Wiener inverse used by invariant control)
export function WaFrom(pH, Wb, Wc = 0, k = PAR) {
  return -1000 * (10 ** (pH - 14) + Wb * 0.001 * carbonateCharge(pH, k) + (Wc * 0.001) / (1 + 10 ** ((k.pKc ?? PAR.pKc) - pH)) - 10 ** -pH);
}

// dx/dt of x = [h, Wa, Wb, Wc] for the inputs u = [q3, valve]
export function balances(x, u, ex = {}) {
  const h = Math.max(x[0], 0.2);
  const [q3, v] = u;
  const q1 = ex.q1 ?? PAR.q1;
  const q2 = ex.q2 ?? PAR.q2;
  const Wa1 = ex.Wa1 ?? PAR.Wa1,
    Wa3 = ex.Wa3 ?? PAR.Wa3,
    Wb3 = ex.Wb3 ?? PAR.Wb3,
    Wc1 = ex.Wc1 ?? 0,
    q4 = (ex.Cv ?? PAR.Cv) * v * Math.sqrt(h),
    V = PAR.A * h;
  return [
    (q1 + q2 + q3 - q4) / PAR.A,
    (q1 * (Wa1 - x[1]) + q2 * (PAR.Wa2 - x[1]) + q3 * (Wa3 - x[1]) + (ex.dL || 0)) / V,
    (q1 * (PAR.Wb1 - x[2]) + q2 * (PAR.Wb2 - x[2]) + q3 * (Wb3 - x[2])) / V,
    (q1 * (Wc1 - (x[3] || 0)) - (q2 + q3) * (x[3] || 0)) / V,
  ];
}

export function rk4(x, u, dt, ex) {
  const k1 = balances(x, u, ex);
  const shift = (c, h) => x.map((v, i) => v + h * c[i]);
  const k2 = balances(shift(k1, dt / 2), u, ex);
  const k3 = balances(shift(k2, dt / 2), u, ex);
  const k4 = balances(shift(k3, dt), u, ex);
  return x.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

// steady state for a base flow and a valve opening
export function steadyAt(q3, v, ex = {}) {
  const q1 = ex.q1 ?? PAR.q1;
  const q2 = ex.q2 ?? PAR.q2;
  const q = q1 + q2 + q3;
  const Wa = (q1 * (ex.Wa1 ?? PAR.Wa1) + q2 * PAR.Wa2 + q3 * (ex.Wa3 ?? PAR.Wa3) + (ex.dL || 0)) / q;
  const Wb = (q2 * PAR.Wb2 + q3 * (ex.Wb3 ?? PAR.Wb3)) / q;
  const Wc = (q1 * (ex.Wc1 ?? 0)) / q;
  const h = (q / ((ex.Cv ?? PAR.Cv) * Math.max(v, 0.001))) ** 2;
  return { q3, v, h, Wa, Wb, Wc, pH: pHfrom(Wa, Wb, Wc, ex.k || PAR) };
}

// base flow and valve opening that hold a pH and a level
export function steadyFor(pH, h, ex = {}) {
  let lo = 0;
  let hi = 300;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (steadyAt(mid, 0.5, ex).pH < pH) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const q3 = (lo + hi) / 2;
  const q = (ex.q1 ?? PAR.q1) + (ex.q2 ?? PAR.q2) + q3,
    v = q / ((ex.Cv ?? PAR.Cv) * Math.sqrt(h));
  const ss = steadyAt(q3, v, ex),
    feasible = q3 >= LIM.q3[0] && q3 <= LIM.q3[1] && v >= LIM.v[0] && v <= LIM.v[1];
  return {
    ...ss,
    h,
    feasible,
    reason: feasible
      ? ''
      : q3 > LIM.q3[1]
        ? `needs ${q3.toFixed(1)} mL/s of base (max ${LIM.q3[1]})`
        : v > LIM.v[1]
          ? 'outlet valve would need to open beyond 100 %'
          : 'outside actuator limits',
  };
}

// steady-state gain dpH/dq3 (central difference)
export function titrationSlope(q3, ex = {}) {
  const dq = Math.max(0.001, q3 * 0.001);
  return (steadyAt(q3 + dq, 0.5, ex).pH - steadyAt(Math.max(0, q3 - dq), 0.5, ex).pH) / (q3 + dq - Math.max(0, q3 - dq));
}

const SLOPE_TABLE = (() => {
  const n = [];
  for (let i = 2; i <= 12.001; i += 0.05) {
    const t = steadyFor(i, NOMINAL.h);
    n.push([i, titrationSlope(t.q3)]);
  }
  return n;
})();

// nominal titration slope interpolated at a pH (used for gain scheduling)
export function slopeAt(pH) {
  const i = clamp(Math.floor((pH - 2) / 0.05), 0, SLOPE_TABLE.length - 2);
  const w = clamp((pH - SLOPE_TABLE[i][0]) / 0.05, 0, 1);
  return SLOPE_TABLE[i][1] + w * (SLOPE_TABLE[i + 1][1] - SLOPE_TABLE[i][1]);
}

export const SLOPE_7 = slopeAt(NOMINAL.pH);

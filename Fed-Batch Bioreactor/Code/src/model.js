// Fed-batch penicillin digital twin · model.js
// Reduced-order penicillin fermentation: growth, substrate and product kinetics (PenSim forms), oxygen transfer with
// quasi-steady DO, fed-batch balances, heat and pH. Units: g/L, h, L/h, m3, degC. Parameters chosen for IndPenSim-like behaviour.
export const PAR = {
  mu: 0.1,
  Ks: 0.2,
  KoX: 5,
  kd: 0.0015,
  qp: 0.018,
  Kp: 0.002,
  KI: 0.5,
  KoP: 15,
  Kpaa: 0.2,
  PAAtox: 5,
  Yxs: 0.45,
  Yps: 0.9,
  ms: 0.014,
  Yxo: 1.1,
  Ypo: 0.6,
  mo: 0.02,
  kh: 0.002,
  Ypaa: 0.42,
  Sf: 600,
  Cpaa: 530,
  kLa0: 120,
  Cs0: 0.27,
  Hox: 0.46,
  UA: 600000,
  Tcw: 10,
  Tfeed: 15,
  kA: 0.01,
  kB: 2.1,
  V0: 58,
  Vdis: 95,
  Vmax: 100,
  Tsp: 25,
  pHsp: 6.5,
};
export const LIM = {
  Fs: [0, 250],
  Fpaa: [0, 40],
  Fg: [20, 90],
  N: [60, 120],
  Pg: [0.3, 1.2],
  Fc: [0, 150000],
  Fb: [0, 80],
  Fa: [0, 30],
  DOcrit: 20,
  tEnd: 230,
};
export const PRICE = { pen: 45, sugar: 0.55, paa: 3, power: 0.12, cool: 0.0004 },
  RECIPE = {
    Fs: [
      [0, 8],
      [10, 20],
      [20, 45],
      [30, 80],
      [40, 120],
      [55, 120],
      [70, 100],
      [230, 115],
    ],
    Fpaa: [
      [0, 1],
      [40, 5],
      [100, 10],
      [230, 11],
    ],
    Fg: [
      [0, 30],
      [30, 45],
      [60, 65],
      [230, 75],
    ],
    N: [
      [0, 100],
      [230, 100],
    ],
    Pg: [
      [0, 0.6],
      [40, 0.9],
      [230, 0.9],
    ],
  };

// piecewise-linear recipe profile
export const interpolate = (profile, t) => {
  if (t <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) {
    if (t <= profile[i][0])
      return profile[i - 1][1] + ((profile[i][1] - profile[i - 1][1]) * (t - profile[i - 1][0])) / (profile[i][0] - profile[i - 1][0]);
  }
  return profile.at(-1)[1];
};
export const FAULTS = [
  { id: 1, name: 'Aeration blower degraded (air −40 %)', type: 'Step', where: 'air' },
  { id: 2, name: 'Vessel back-pressure lost (→ 0.2 bar g)', type: 'Step', where: 'vessel' },
  { id: 3, name: 'Sugar feed pump under-delivers (−25 %, meter reads setpoint)', type: 'Actuator', where: 'sugar' },
  { id: 4, name: 'Temperature sensor bias +1.5 °C', type: 'Sensor', where: 'vessel' },
  { id: 5, name: 'Cooling water warm (+7 °C)', type: 'Step', where: 'cooling' },
  { id: 6, name: 'pH probe drift (−0.2 per day)', type: 'Sensor', where: 'vessel' },
  { id: 7, name: 'DO probe fouling (slow, reads high)', type: 'Sensor', where: 'vessel' },
  { id: 8, name: 'Bacterial contamination', type: 'Process', where: 'vessel' },
  { id: 9, name: 'PAA feed line blocked', type: 'Actuator', where: 'paa' },
  { id: 10, name: 'Agitator motor derated (−30 % rpm)', type: 'Actuator', where: 'motor' },
  { id: 11, name: 'Culture degeneration (q_P −25 %)', type: 'Process', where: 'vessel' },
  { id: 12, name: 'Sugar feed made up too dilute (−15 %)', type: 'Step', where: 'sugar' },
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

// specific rates mu, qP, kd, sigma and the oxygen uptake rate; m holds multipliers, age the culture age
export function kinetics(X, S, Paa, T, pH, DO, m = {}, age = 0) {
  const fT = Math.exp(-0.5 * ((T - 25) / 4) ** 2);
  const fpH = Math.exp(-0.5 * ((pH - 6.5) / 0.6) ** 2);
  const s = Math.max(S, 0);
  const o2 = Math.max(DO, 0);
  const mu = ((((PAR.mu * (m.mu ?? 1) * s) / (PAR.Ks + s)) * o2) / (PAR.KoX + o2)) * fT * fpH;
  const KI = m.KI ?? PAR.KI,
    paa = Math.max(Paa, 0);
  const paaTox = m.paaTox ?? PAR.PAAtox,
    qp =
      ((((((PAR.qp * (m.qp ?? 1) * s) / (PAR.Kp + s + (s * s) / KI)) * o2) / (PAR.KoP + o2)) * paa) / (PAR.Kpaa + paa) / (1 + (paa / paaTox) ** 2)) *
      fT *
      fpH *
      (m.age ? Math.exp(-age / m.age) : 1);
  const kd = PAR.kd * Math.exp(0.15 * (T - 25)),
    sig = mu / PAR.Yxs + qp / PAR.Yps + PAR.ms,
    our = ((mu / PAR.Yxo + qp / PAR.Ypo + PAR.mo) * X * 1000) / 32;
  return { mu, qp, kd, sig, our };
}

// k_L a from agitation, aeration and biomass
function kLaOf(N, Fg, X, factor = 1) {
  return (PAR.kLa0 * factor * (N / 100) ** 1.5 * (Fg / 60) ** 0.4) / (1 + X / 45);
}

// DO that closes the oxygen balance kLa (C* - C) = OUR (bisection)
export function quasiSteadyDO(x, u, kin, age, ex) {
  const [X, S, , Paa, , T, pH, Xc] = x;
  const Cs = PAR.Cs0 * (1 + u.Pg);
  const kla = kLaOf(u.N, u.Fg, X, ex.kla ?? 1);
  const ourC = Xc > 0 ? (((0.6 * Xc * 0.08 * Math.max(S, 0)) / (0.01 + Math.max(S, 0))) * 1000) / 32 : 0;
  let lo = 0;
  let hi = (100 * (1 + u.Pg)) / 1;
  const surplus = (f) => kla * (Cs - (f / 100) * PAR.Cs0) - kinetics(X, S, Paa, T, pH, f, kin, age).our - ourC;
  if (surplus(0) <= 0) return { DO: 0, kla, Cs, ourC };
  for (let DO = 0; DO < 26; DO++) {
    const mid = (lo + hi) / 2;
    if (surplus(mid) > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return { DO: (lo + hi) / 2, kla, Cs, ourC };
}

// dx/dt of x = [X, S, P, PAA, V, T, pH, contaminant] and auxiliary rates
export function balances(x, u, age, ex = {}) {
  const [X, S, P, Paa, V, T, pH, Xc] = x;
  const kin = ex.k || {};
  const Sf = ex.Sf ?? PAR.Sf,
    o2 = quasiSteadyDO(x, u, kin, age, ex);
  const r = kinetics(X, S, Paa, T, pH, o2.DO, kin, age);
  const Fin = u.Fs + u.Fpaa + u.Fb + u.Fa + (u.Fw || 0);
  const litres = V * 1000;
  const dil = Fin / litres;
  const Fout = (u.Fdis || 0) + 0.02 * u.Fg,
    muC = Xc > 0 ? (0.08 * Math.max(S, 0)) / (0.01 + Math.max(S, 0)) : 0;
  const dX = (r.mu - r.kd) * X - dil * X,
    dS = -r.sig * X - (muC / 0.3) * Xc + (u.Fs * Sf) / litres - dil * S,
    dP = r.qp * X - PAR.kh * Math.exp(0.1 * (T - 25)) * P - dil * P,
    dPaa = (u.Fpaa * PAR.Cpaa) / litres - PAR.Ypaa * r.qp * X - dil * Paa,
    dV = (Fin - Fout) / 1000,
    our = r.our + o2.ourC;
  const Pag = (85 * (u.N / 100) ** 3) / (1 + X / 80);
  const Qgen = PAR.Hox * our * litres + Pag * 3600;
  const Tcw = ex.Tcw ?? PAR.Tcw,
    mcp = Math.max(u.Fc, 1) * 4.18;
  const Qc = mcp * (1 - Math.exp(-PAR.UA / mcp)) * (T - Tcw);
  const Qfeed = Fin * 4.18 * (T - PAR.Tfeed),
    dT = (Qgen - Qc - Qfeed) / (4.18 * litres),
    dpH = (PAR.kB * (u.Fb - u.Fa)) / V - PAR.kA * our - 4 * muC * Xc,
    dXc = (muC - dil) * Xc;
  return { d: [dX, dS, dP, dPaa, dV, dT, dpH, dXc], aux: { ...o2, ...r, our, cer: r.our * (0.95 + 1.5 * r.mu) + o2.ourC * 1.5, Pag, Qgen, Qc } };
}

export function rk4(x, u, dt, age, ex) {
  const k1 = balances(x, u, age, ex).d;
  const shift = (c, h) => x.map((v, i) => v + h * c[i]);
  const k2 = balances(shift(k1, dt / 2), u, age + dt / 2, ex).d;
  const k3 = balances(shift(k2, dt / 2), u, age + dt / 2, ex).d;
  const k4 = balances(shift(k3, dt), u, age + dt, ex).d;
  return x.map((v, i) => {
    const d = v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    return i === 6 ? clamp(d, 2, 11) : Math.max(0, d);
  });
}

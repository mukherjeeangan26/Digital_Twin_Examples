// Van de Vusse reactor digital twin · model.js
// Van de Vusse kinetics in a jacketed CSTR: Arrhenius rates, material and energy balances, closed-form steady states,
// maximum of c_B, linearisation. Parameters of Chen et al. (1995). Units: mol/L, degC, h, kJ.
import { matMul, inverse } from './linalg.js';

export const PAR = {
  k10: 1287000000000,
  k20: 1287000000000,
  k30: 9043000000,
  E1: 9758.3,
  E2: 9758.3,
  E3: 8560,
  dH: [4.2, -11, -41.85],
  rho: 0.9342,
  cp: 3.01,
  kw: 4032,
  AR: 0.215,
  VR: 10,
  mK: 5,
  cpK: 2,
  cA0: 5.1,
  T0: 104.9,
};
export const LIM = { D: [3, 35], QK: [-9000, 0], Tmax: 140, Ttrip: 150 };
export const PRICE = { B: 20, A: 3, Q: 0.01 };
export const NOMINAL = { cA: 2.14, cB: 1.09, T: 114.2, TK: 112.9, D: 14.19, QK: -1113.5 };
export const FAULTS = [
  { id: 1, name: 'Jacket fouling (k_w −35 %)', type: 'Step', where: 'jacket' },
  { id: 2, name: 'Kinetic drift: k₁ −25 % over 3 h (inhibitor)', type: 'Slow drift', where: 'reactor' },
  { id: 3, name: 'Feed concentration drop (c_A0 5.1 → 4.4 mol/L)', type: 'Step', where: 'feed' },
  { id: 4, name: 'Feed temperature +8 °C (pre-heater)', type: 'Step', where: 'feed' },
  { id: 5, name: 'Feed pump degraded (actual flow −15 %)', type: 'Step', where: 'pump' },
  { id: 6, name: 'Cooling capacity limit (Q̇_K ≥ −2500 kJ/h)', type: 'Step', where: 'thermostat' },
  { id: 7, name: 'Reactor temperature sensor bias +1.5 °C', type: 'Sensor', where: 'reactor' },
  { id: 8, name: 'c_B analyser drift (+0.2 mol/L per h)', type: 'Sensor', where: 'analyser' },
  { id: 9, name: 'Jacket temperature sensor frozen', type: 'Sensor', where: 'jacket' },
  { id: 10, name: 'Stirrer failure (heat transfer −60 %)', type: 'Step', where: 'reactor' },
  { id: 11, name: 'Random feed-concentration fluctuations', type: 'Random', where: 'feed' },
  { id: 12, name: 'Exothermic impurity in feed (+1500 kJ/h)', type: 'Step', where: 'feed' },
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

// rate constants (Arrhenius) and rates r1: A->B, r2: B->C, r3: 2A->D; kin holds multipliers and activation-energy shifts
export function rates(cA, cB, T, kin) {
  const TK = T + 273.15;
  const m = kin || { a1: 1, a2: 1, a3: 1, e1: 0, e2: 0, e3: 0 };
  const k1 = m.a1 * PAR.k10 * Math.exp(-(PAR.E1 + m.e1) / TK);
  const k2 = m.a2 * PAR.k20 * Math.exp(-(PAR.E2 + m.e2) / TK);
  const k3 = m.a3 * PAR.k30 * Math.exp(-(PAR.E3 + m.e3) / TK);
  return { k1, k2, k3, r1: k1 * cA, r2: k2 * cB, r3: k3 * cA * cA };
}

// dx/dt of x = [cA, cB, T, TK] for the inputs u = [D, QK]; ex holds feed and exchanger conditions
export function balances(x, u, ex = {}) {
  const [cA, cB, T, TK] = x;
  const [D, QK] = u;
  const cA0 = ex.cA0 ?? PAR.cA0,
    T0 = ex.T0 ?? PAR.T0,
    UA = PAR.kw * PAR.AR * (ex.kwf ?? 1);
  const r = rates(Math.max(cA, 0), Math.max(cB, 0), T, ex.kin);
  const rhoCp = PAR.rho * PAR.cp;
  return [
    D * (cA0 - cA) - r.r1 - r.r3,
    -D * cB + r.r1 - r.r2,
    D * (T0 - T) -
      (r.r1 * PAR.dH[0] + r.r2 * PAR.dH[1] + r.r3 * PAR.dH[2]) / rhoCp +
      (UA * (TK - T)) / (rhoCp * PAR.VR) +
      (ex.Qx || 0) / (rhoCp * PAR.VR),
    (QK + UA * (T - TK)) / (PAR.mK * PAR.cpK),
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

// closed-form steady state at dilution rate D and temperature T, with the jacket duty that it needs
export function steadyAt(D, T, ex = {}) {
  const cA0 = ex.cA0 ?? PAR.cA0,
    T0 = ex.T0 ?? PAR.T0,
    k = rates(1, 1, T, ex.kin);
  const cA = (-(D + k.k1) + Math.sqrt((D + k.k1) ** 2 + 4 * k.k3 * D * cA0)) / (2 * k.k3);
  const cB = (k.k1 * cA) / (D + k.k2);
  const rhoCp = PAR.rho * PAR.cp;
  const UA = PAR.kw * PAR.AR * (ex.kwf ?? 1);
  const dTdt = D * (T0 - T) - (k.k1 * cA * PAR.dH[0] + k.k2 * cB * PAR.dH[1] + k.k3 * cA * cA * PAR.dH[2]) / rhoCp + (ex.Qx || 0) / (rhoCp * PAR.VR),
    TK = T - (dTdt * rhoCp * PAR.VR) / UA;
  const QK = UA * (TK - T);
  return { cA, cB, T, TK, D, QK, feasible: D >= LIM.D[0] && D <= LIM.D[1] && QK >= LIM.QK[0] && QK <= LIM.QK[1] };
}

// dilution rate that maximises c_B at temperature T (ternary search)
export function cBmax(T, ex) {
  let lo = 0.5;
  let hi = 120;
  for (let i = 0; i < 80; i++) {
    const D1 = lo + (hi - lo) / 3;
    const D2 = hi - (hi - lo) / 3;
    if (steadyAt(D1, T, ex).cB < steadyAt(D2, T, ex).cB) {
      lo = D1;
    } else {
      hi = D2;
    }
  }
  const Dopt = (lo + hi) / 2;
  return { D: Dopt, cB: steadyAt(Dopt, T, ex).cB };
}

// steady state for a target c_B on the high or low branch (bisection)
export function steadyFor(cB, T, branch = 'high', ex) {
  const max = cBmax(T, ex);
  if (cB > max.cB)
    return {
      ...steadyAt(max.D, T, ex),
      feasible: false,
      reason: `c_B = ${cB.toFixed(3)} exceeds the maximum ${max.cB.toFixed(3)} mol/L reachable at ${T.toFixed(1)} \xB0C`,
    };
  let lo = branch === 'high' ? max.D : 0.05;
  let hi = branch === 'high' ? 400 : max.D;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (steadyAt(mid, T, ex).cB > cB == (branch === 'high')) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const ss = steadyAt((lo + hi) / 2, T, ex);
  return { ...ss, reason: ss.feasible ? '' : 'required inputs outside limits' };
}

export function jacobians(x, u, ex) {
  const f0 = balances(x, u, ex);
  const A = [];
  const B = [];
  for (let j = 0; j < 4; j++) {
    const eps = 0.00001 * Math.max(1, Math.abs(x[j]));
    const zp = x.slice();
    zp[j] += eps;
    const fp = balances(zp, u, ex);
    for (let i = 0; i < 4; i++) (A[i] = A[i] || [])[j] = (fp[i] - f0[i]) / eps;
  }
  for (let j = 0; j < 2; j++) {
    const eps = 0.00001 * Math.max(1, Math.abs(u[j]));
    const zp = u.slice();
    zp[j] += eps;
    const fp = balances(x, zp, ex);
    for (let i = 0; i < 4; i++) (B[i] = B[i] || [])[j] = (fp[i] - f0[i]) / eps;
  }
  return { A, B };
}

// steady-state gains and right-half-plane zero of D -> c_B
export function linearAnalysis(ss, ex) {
  const { A, B } = jacobians([ss.cA, ss.cB, ss.T, ss.TK], [ss.D, ss.QK], ex);
  const G0 = matMul(
    matMul(
      [
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ],
      inverse(A).map((s) => s.map((next) => -next)),
    ),
    B,
  );
  const gB = (c) => {
    const h = A.map((v, i) => v.map((v, j) => (i === j ? c : 0) - v));
    return matMul(
      matMul([[0, 1, 0, 0]], inverse(h)),
      B.map((v) => [v[0]]),
    )[0][0];
  };
  let zero = null;
  let prev = gB(0.01);
  for (let s = 0.5; s < 400; s *= 1.08) {
    const next = gB(s);
    if (Math.sign(next) !== Math.sign(prev)) {
      zero = s;
      break;
    }
    prev = next;
  }
  const unused = [];
  return { A, B, G0, zero, gD0: G0[0][0] };
}

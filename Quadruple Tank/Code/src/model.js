// Quadruple-tank digital twin · model.js
// Johansson's nonlinear mass balances, steady states, linearisation, zeros and relative gain.
// Parameters of Johansson (2000), IEEE Trans. Control Syst. Technol. 8(3), 456-465. Units: cm, s, V.
export const PAR = { A: [28, 32, 28, 32], a: [0.071, 0.057, 0.071, 0.057], g: 981, kc: 0.5, hmax: 20, vmax: 10 };
export const CONFIGS = {
  minus: { key: 'minus', name: 'P− · minimum phase', gam: [0.7, 0.6], k: [3.33, 3.35], v: [3, 3], h: [12.4, 12.7, 1.8, 1.4] },
  plus: { key: 'plus', name: 'P+ · non-minimum phase', gam: [0.43, 0.34], k: [3.14, 3.29], v: [3.15, 3.15], h: [12.6, 13, 4.8, 4.9] },
};
export const FAULTS = [
  { id: 1, name: 'Leak in tank 1', type: 'Step', where: 't1' },
  { id: 2, name: 'Partial clog, tank 3 outlet', type: 'Step', where: 't3' },
  { id: 3, name: 'Partial clog, tank 2 outlet', type: 'Step', where: 't2' },
  { id: 4, name: 'Pump 1 wear (−20 % flow)', type: 'Step', where: 'p1' },
  { id: 5, name: 'Pump 2 trip', type: 'Step', where: 'p2' },
  { id: 6, name: 'Valve 1 split drift', type: 'Slow drift', where: 'v1' },
  { id: 7, name: 'Level sensor 1 bias (+1.5 cm)', type: 'Sensor', where: 't1' },
  { id: 8, name: 'Level sensor 2 drift (+0.1 cm/min)', type: 'Sensor', where: 't2' },
  { id: 9, name: 'Level sensor 4 frozen', type: 'Sensor', where: 't4' },
  { id: 10, name: 'Inflow disturbance into tank 3', type: 'Step', where: 't3' },
  { id: 11, name: 'Random inflows into tanks 3 and 4', type: 'Random', where: 't4' },
  { id: 12, name: 'Measurement noise ×5', type: 'Sensor', where: 't1' },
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

// Torricelli outflow of tank i
function outflow(i, h, a = PAR.a) {
  return a[i] * Math.sqrt(2 * PAR.g * Math.max(h, 0));
}

// dh/dt of the four tanks: h levels, v pump voltages, gam valve splits, k pump constants, a outlet areas
export function balances(h, v, gam, k, a = PAR.a) {
  const q = h.map((v, j) => outflow(j, v, a));
  const A = PAR.A;
  return [
    (gam[0] * k[0] * v[0] + q[2] - q[0]) / A[0],
    (gam[1] * k[1] * v[1] + q[3] - q[1]) / A[1],
    ((1 - gam[1]) * k[1] * v[1] - q[2]) / A[2],
    ((1 - gam[0]) * k[0] * v[0] - q[3]) / A[3],
  ];
}

// steady state that holds the two lower-tank levels hSet: voltages, upper levels, feasibility
export function steadyFromLevels(hSet, gam, k, a = PAR.a) {
  const out = (f, d) => a[f] * Math.sqrt(2 * PAR.g * Math.max(d, 0));
  const B = [
    [gam[0] * k[0], (1 - gam[1]) * k[1]],
    [(1 - gam[0]) * k[0], gam[1] * k[1]],
  ];
  const det = B[0][0] * B[1][1] - B[0][1] * B[1][0];
  const q = [out(0, hSet[0]), out(1, hSet[1])];
  const v = [(q[0] * B[1][1] - B[0][1] * q[1]) / det, (B[0][0] * q[1] - B[1][0] * q[0]) / det];
  const h3 = (((1 - gam[1]) * k[1] * v[1]) / a[2]) ** 2 / (2 * PAR.g);
  const h4 = (((1 - gam[0]) * k[0] * v[0]) / a[3]) ** 2 / (2 * PAR.g);
  const feasible = v.every((v) => v >= 0 && v <= PAR.vmax) && h3 <= PAR.hmax && h4 <= PAR.hmax && hSet.every((v) => v > 0 && v <= PAR.hmax);
  return { v, h: [hSet[0], hSet[1], h3, h4], feasible };
}

// steady-state levels for given pump voltages
export function steadyFromVoltages(v, gam, k, a = PAR.a) {
  const level = (o, l) => (o / a[l]) ** 2 / (2 * PAR.g);
  const q3 = (1 - gam[1]) * k[1] * v[1];
  const q4 = (1 - gam[0]) * k[0] * v[0];
  return [level(gam[0] * k[0] * v[0] + q3, 0), level(gam[1] * k[1] * v[1] + q4, 1), level(q3, 2), level(q4, 3)];
}

// state space (Ac, Bc), time constants Tc, gain matrix G0, relative gain lam and zeros at the levels h0
export function linearize(h0, gam, k, a = PAR.a) {
  const A = PAR.A;
  const Tc = h0.map((v, i) => (A[i] / a[i]) * Math.sqrt((2 * Math.max(v, 0.05)) / PAR.g));
  const Ac = [
      [-1 / Tc[0], 0, A[2] / (A[0] * Tc[2]), 0],
      [0, -1 / Tc[1], 0, A[3] / (A[1] * Tc[3])],
      [0, 0, -1 / Tc[2], 0],
      [0, 0, 0, -1 / Tc[3]],
    ],
    Bc = [
      [(gam[0] * k[0]) / A[0], 0],
      [0, (gam[1] * k[1]) / A[1]],
      [0, ((1 - gam[1]) * k[1]) / A[2]],
      [((1 - gam[0]) * k[0]) / A[3], 0],
    ],
    c1 = (Tc[0] * k[0]) / A[0];
  const c2 = (Tc[1] * k[1]) / A[1];
  const G0 = [
      [gam[0] * c1, (1 - gam[1]) * c1],
      [(1 - gam[0]) * c2, gam[1] * c2],
    ],
    lam = (gam[0] * gam[1]) / (gam[0] + gam[1] - 1),
    eta = ((1 - gam[0]) * (1 - gam[1])) / (gam[0] * gam[1]),
    a2 = Tc[2] * Tc[3];
  const a1 = Tc[2] + Tc[3];
  const a0 = 1 - eta,
    disc = a1 * a1 - 4 * a2 * a0;
  const zeros = disc >= 0 ? [(-a1 + Math.sqrt(disc)) / (2 * a2), (-a1 - Math.sqrt(disc)) / (2 * a2)] : [-a1 / (2 * a2), -a1 / (2 * a2)];
  return { Ac, Bc, Tc, G0, c: [c1, c2], lam, zeros, rhpZero: Math.max(...zeros) > 0, h0 };
}

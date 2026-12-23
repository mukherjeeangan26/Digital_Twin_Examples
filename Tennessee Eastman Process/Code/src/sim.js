// Tennessee Eastman digital twin · sim.js
// Reduced-order dynamic model of the Tennessee Eastman process (Downs and Vogel, 1993): kinetics, flash, stripper,
// energy balances, pressure-driven flows, eleven PI loops in two structures, IDV 1-15, interlocks and alarms.
export const COMP = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const MW = [2, 25.4, 28, 32, 46, 48, 62, 76];
const RHO = [0, 0, 0, 299, 365, 328, 612, 617],
  VM = RHO.map((r, i) => (r ? MW[i] / r : 0));
let ANT = [null, null, null, [20.81, -1444, 259], [21.24, -2114, 266], [21.24, -2114, 266], [21.32, -2748, 233], [22.1, -3318, 250]],
  RG = 8.314;
export let KSCMH = 44.62;
let CPG = 0.033;
let CPL = 0.15;

// vapour pressure from the Antoine equation (kPa)
export function psat(i, T) {
  const a = ANT[i];
  return Math.exp(a[0] + a[1] / (T + a[2])) / 1000;
}

export const GEO = { VR: 36.8, VLRmin: 7, VLRmax: 22, VS: 99.1, VLSmin: 3, VLSmax: 10, VC: 9, VLCmin: 1, VLCmax: 7 };
export const K = {
  T0: 393.55,
  Vv0: 18.55,
  r1: 113.9,
  E1: 21439,
  pA0: 736,
  pC0: 535,
  pD0: 30,
  pE0: 479,
  r2: 95,
  E2: 9814,
  r3: 0.35,
  r4: 0.08,
  E3: 29944,
  dH: [130, 115, 100, 80],
  kM: 12,
  gam: 1,
  gamR: 0.974,
  lam: 30,
  CR: 60,
  UAR: 485,
  FcwR: 227,
  TcwR: 35,
  Cv7: 175.3,
  CS: 25,
  UAC: 397,
  FcwC: 400,
  TcwC: 40,
  Fc0: 1648,
  dPsh: 400,
  Wc0: 341.43,
  Cv9: 0.749,
  F10max: 66.04,
  F11max: 49.32,
  STmax: 485.4,
  lamS: 12.8,
  CSt: 10,
  NS: 4,
  F1max: 1.017,
  F2max: 5811,
  F3max: 8354,
  F4max: 15.25,
};
export const K_BASE = JSON.parse(JSON.stringify(K));
export const X1 = [0.9999, 0.0001, 0, 0, 0, 0, 0, 0],
  X2 = [0, 0.0001, 0, 0.9999, 0, 0, 0, 0],
  X3 = [0, 0, 0, 0, 0.9999, 0.0001, 0, 0],
  X4 = [0.485, 0.005, 0.51, 0, 0, 0, 0, 0],
  XMV = [
    { tag: 'XMV1', name: 'D feed', unit: 'kg/h', base: 63.053 },
    { tag: 'XMV2', name: 'E feed', unit: 'kg/h', base: 53.98 },
    { tag: 'XMV3', name: 'A feed', unit: 'kscmh', base: 24.644 },
    { tag: 'XMV4', name: 'A & C feed', unit: 'kscmh', base: 61.302 },
    { tag: 'XMV5', name: 'Compressor recycle valve', unit: '%', base: 22.21 },
    { tag: 'XMV6', name: 'Purge valve', unit: '%', base: 40.064 },
    { tag: 'XMV7', name: 'Separator liquid flow', unit: 'm³/h', base: 38.1 },
    { tag: 'XMV8', name: 'Stripper product flow', unit: 'm³/h', base: 46.534 },
    { tag: 'XMV9', name: 'Stripper steam valve', unit: '%', base: 47.446 },
    { tag: 'XMV10', name: 'Reactor cooling water', unit: '%', base: 41.106 },
    { tag: 'XMV11', name: 'Condenser cooling water', unit: '%', base: 18.114 },
    { tag: 'XMV12', name: 'Agitator speed', unit: '%', base: 50 },
  ];
export const IDV = [
  { id: 1, name: 'A/C feed ratio, B constant', type: 'Step', where: 'feed4' },
  { id: 2, name: 'B composition, A/C ratio constant', type: 'Step', where: 'feed4' },
  { id: 3, name: 'D feed temperature', type: 'Step', where: 'feedD' },
  { id: 4, name: 'Reactor cooling-water inlet temperature', type: 'Step', where: 'reactor' },
  { id: 5, name: 'Condenser cooling-water inlet temperature', type: 'Step', where: 'condenser' },
  { id: 6, name: 'A feed loss', type: 'Step', where: 'feedA' },
  { id: 7, name: 'C header pressure loss (reduced availability)', type: 'Step', where: 'feed4' },
  { id: 8, name: 'A, B, C feed composition', type: 'Random', where: 'feed4' },
  { id: 9, name: 'D feed temperature', type: 'Random', where: 'feedD' },
  { id: 10, name: 'C feed temperature', type: 'Random', where: 'feed4' },
  { id: 11, name: 'Reactor cooling-water inlet temperature', type: 'Random', where: 'reactor' },
  { id: 12, name: 'Condenser cooling-water inlet temperature', type: 'Random', where: 'condenser' },
  { id: 13, name: 'Reaction kinetics', type: 'Slow drift', where: 'reactor' },
  { id: 14, name: 'Reactor cooling-water valve', type: 'Sticking', where: 'reactor' },
  { id: 15, name: 'Condenser cooling-water valve', type: 'Sticking', where: 'condenser' },
];
export const MEAS = [
  ['XMEAS1', 'A feed (stream 1)', 'kscmh', 4, 'feeds'],
  ['XMEAS2', 'D feed (stream 2)', 'kg/h', 0, 'feeds'],
  ['XMEAS3', 'E feed (stream 3)', 'kg/h', 0, 'feeds'],
  ['XMEAS4', 'A & C feed (stream 4)', 'kscmh', 3, 'feeds'],
  ['XMEAS5', 'Recycle flow (stream 8)', 'kscmh', 2, 'compressor'],
  ['XMEAS6', 'Reactor feed rate (stream 6)', 'kscmh', 2, 'reactor'],
  ['XMEAS7', 'Reactor pressure', 'kPa', 1, 'reactor'],
  ['XMEAS8', 'Reactor level', '%', 1, 'reactor'],
  ['XMEAS9', 'Reactor temperature', '°C', 2, 'reactor'],
  ['XMEAS10', 'Purge rate (stream 9)', 'kscmh', 4, 'purge'],
  ['XMEAS11', 'Separator temperature', '°C', 2, 'separator'],
  ['XMEAS12', 'Separator level', '%', 1, 'separator'],
  ['XMEAS13', 'Separator pressure', 'kPa', 1, 'separator'],
  ['XMEAS14', 'Separator underflow (stream 10)', 'm³/h', 2, 'separator'],
  ['XMEAS15', 'Stripper level', '%', 1, 'stripper'],
  ['XMEAS16', 'Stripper pressure', 'kPa', 1, 'stripper'],
  ['XMEAS17', 'Stripper underflow (stream 11)', 'm³/h', 2, 'stripper'],
  ['XMEAS18', 'Stripper temperature', '°C', 2, 'stripper'],
  ['XMEAS19', 'Stripper steam flow', 'kg/h', 1, 'stripper'],
  ['XMEAS20', 'Compressor work', 'kW', 1, 'compressor'],
  ['XMEAS21', 'Reactor CW outlet temperature', '°C', 2, 'reactor'],
  ['XMEAS22', 'Condenser CW outlet temperature', '°C', 2, 'condenser'],
];
['A', 'B', 'C', 'D', 'E', 'F'].forEach((c, i) => MEAS.push([`XMEAS${23 + i}`, `Reactor feed ${c}`, 'mol %', 3, 'analyzer']));
['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((c, i) => MEAS.push([`XMEAS${29 + i}`, `Purge ${c}`, 'mol %', 3, 'analyzer']));
['D', 'E', 'F', 'G', 'H'].forEach((c, i) => MEAS.push([`XMEAS${37 + i}`, `Product ${c}`, 'mol %', 3, 'analyzer']));
const NOISE = [0.0012, 1, 1, 0.004, 0.02, 0.02, 0.4, 0.2, 0.01, 0.0005, 0.01, 0.2, 0.4, 0.03, 0.2, 0.4, 0.03, 0.01, 0.2, 0.15, 0.01, 0.01],
  sum = (a) => a.reduce((s, v) => s + v, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// standard normal sample (Box-Muller)
function gauss(rng) {
  let u = 0;
  let v = 0;
  for (; !u;) u = rng();
  for (; !v;) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// seeded random number generator (mulberry32)
function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 1831565813) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// isothermal Rachford-Rice flash; A, B and C are non-condensable
export function flash(f, T, t, gam) {
  const r = sum(f);
  if (r <= 1e-12) return { v: f.map(() => 0), l: f.map(() => 0), beta: 1 };
  const s = f.map((x) => x / r);
  const a = f.map((v, i) => (i < 3 ? 0x989680 : (gam * psat(i, T)) / t));
  const g = (b) => {
    let s2 = 0;
    for (let i = 0; i < 8; i++) s2 += (s[i] * (a[i] - 1)) / (1 + b * (a[i] - 1));
    return s2;
  };
  let beta;
  if (g(1) >= 0) {
    beta = 1;
  } else if (g(0) <= 0) {
    beta = 0;
  } else {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 44; k++) {
      const m = 0.5 * (lo + hi);
      if (g(m) > 0) {
        lo = m;
      } else {
        hi = m;
      }
    }
    beta = 0.5 * (lo + hi);
  }
  const c = s.map((v, i) => (r * (1 - beta) * v) / (1 + beta * (a[i] - 1)));
  return { v: f.map((v, i) => Math.max(0, v - c[i])), l: c, beta };
}

// fraction stripped in N equilibrium stages for a stripping factor S
export function kremser(i, e) {
  if (Math.abs(i - 1) < 0.000001) return e / (e + 1);
  const t = Math.pow(i, e + 1);
  return (t - i) / (t - 1);
}

export const CTRL_DEFS = [
  { tag: 'TC-101', name: 'Reactor temperature', pv: 8, sp: 120.4, mv: 9, kc: 8, ti: 0.1, dir: 1, unit: '°C', lo: 100, hi: 150 },
  { tag: 'PC-101', name: 'Reactor pressure', pv: 6, sp: 2705, mv: 3, kc: 0.06, ti: 0.5, dir: -1, unit: 'kPa', lo: 2500, hi: 2950 },
  { tag: 'LC-101', name: 'Reactor level', pv: 7, sp: 75, casc: 3, kc: 0.15, ti: 1.5, dir: -1, unit: '%', lo: 50, hi: 100, olo: 65, ohi: 95 },
  { tag: 'TC-102', name: 'Separator temperature', pv: 10, sp: 80.1, mv: 10, kc: 4, ti: 0.1, dir: 1, unit: '°C', lo: 65, hi: 95 },
  { tag: 'LC-102', name: 'Separator level', pv: 11, sp: 50, mv: 6, kc: 1.5, ti: 0.5, dir: 1, unit: '%', lo: 10, hi: 90 },
  { tag: 'LC-103', name: 'Stripper level', pv: 14, sp: 50, mv: 7, kc: 2, ti: 0.5, dir: 1, unit: '%', lo: 10, hi: 90 },
  { tag: 'TC-103', name: 'Stripper temperature', pv: 17, sp: 65.73, mv: 8, kc: 4, ti: 0.15, dir: -1, unit: '°C', lo: 40, hi: 90 },
  { tag: 'FC-111', name: 'Production rate (stream 11)', pv: 16, sp: 22.95, mv: 1, kc: 2, ti: 1, dir: -1, unit: 'm³/h', lo: 15, hi: 30 },
  { tag: 'AC-140', name: 'Product G (mol %)', pv: 39, sp: 53.72, mv: 0, kc: 1, ti: 1.5, dir: -1, unit: 'mol %', lo: 30, hi: 80 },
  { tag: 'AC-123', name: 'Reactor feed A (mol %)', pv: 22, sp: 32.19, mv: 2, kc: 3, ti: 1, dir: -1, unit: 'mol %', lo: 20, hi: 45 },
  { tag: 'AC-130', name: 'Purge B (mol %)', pv: 29, sp: 13.82, mv: 5, kc: 3, ti: 2, dir: 1, unit: 'mol %', lo: 5, hi: 30 },
];
export class Plant {
  constructor(init) {
    this.init = init || null;
    this.reset();
  }
  reset() {
    this.t = 0;
    this.rng = mulberry(12345);
    const init = this.init;
    if (init) {
      Object.assign(this, JSON.parse(JSON.stringify(init.state)));
    } else {
      const t = [0.272, 0.114, 0.198, 0.011, 0.177, 0.0215, 0.119, 0.082],
        n = (2705 * 18.55) / (RG * 393.55);
      this.ng = t.map((y) => y * n);
      const r = [0, 0, 0, 0.001, 0.06, 0.01, 0.43, 0.499];
      this.nl = r.map((x) => x * 161);
      this.TR = 120.4;
      const s = [0.3296, 0.1382, 0.2398, 0.0126, 0.1858, 0.0226, 0.0484, 0.023];
      this.sg = s.map((y) => (y * 2634 * 92.6) / (RG * 353.25));
      const a = [0, 0, 0, 0.002, 0.13, 0.016, 0.47, 0.382];
      this.sl = a.map((x) => x * 58);
      this.TS = 80.1;
      const o = [0, 0, 0, 0.0002, 0.0084, 0.001, 0.537, 0.4535];
      this.cl = o.map((x) => x * 37);
      this.TC = 65.73;
      this.valve = XMV.map((m) => m.base);
    }
    this.cmd = this.valve.slice();
    this.ctrl = CTRL_DEFS.map((d) => ({ ...d, mode: 'AUTO', out: d.casc != null ? CTRL_DEFS[d.casc].sp : this.valve[d.mv], e1: null }));
    if (init && init.ctrl)
      init.ctrl.forEach((c, k) => {
        this.ctrl[k].sp = c.sp;
        this.ctrl[k].out = c.out;
      });
    this.idv = new Array(16).fill(false);
    this.deg = { cat: 1, foul: 1, cfoul: 1, catRate: 0, foulRate: 0 };
    this.structure = 'A';
    this.softPV = NaN;
    this.hooks = this.hooks || [];
    this.ctrl.forEach((k) => {
      k.iae = 0;
      k.useSoft = false;
      k.disabled = false;
    });
    this.dist = { ou: new Array(8).fill(0), kin: 1, kinT: 0 };
    this.anFeed = null;
    this.anPurge = null;
    this.anProd = null;
    this.anPend = {};
    this.tripped = null;
    this.events = [];
    this.hist = [];
    this.histT = -1000000000;
    this.alarmState = {};
    this.compute();
    this.anFeed = this.c.feedAn.slice();
    this.anPurge = this.c.purgeAn.slice();
    this.anProd = this.c.prodAn.slice();
    this.anPend = { feed: this.anFeed.slice(), purge: this.anPurge.slice(), prod: this.anProd.slice() };
    this.measure(true);
    this.record(true);
  }
  log(msg, kind = 'info') {
    this.events.unshift({ t: this.t, msg, kind });
    if (this.events.length > 300) this.events.pop();
  }
  distVals() {
    const d = this.idv;
    const ou = this.dist.ou;
    const n = X4.slice();
    if (d[1]) {
      n[0] = 0.485 - 0.03;
      n[2] = 0.51 + 0.03;
    }
    if (d[2]) {
      n[1] = 0.005 + 0.004;
      n[0] -= 0.002;
      n[2] -= 0.002;
    }
    if (d[8]) {
      n[0] += 0.02 * ou[0];
      n[1] = Math.max(0, n[1] + 0.004 * ou[1]);
      n[2] = 1 - n[0] - n[1];
    }
    return {
      x4: n,
      TcwR: K.TcwR + (d[4] ? 5 : 0) + (d[11] ? 3 * ou[2] : 0),
      TcwC: K.TcwC + (d[5] ? 5 : 0) + (d[12] ? 3 * ou[3] : 0),
      TD: 45 + (d[3] ? 5 : 0) + (d[9] ? 3 * ou[4] : 0),
      T4: 45 + (d[10] ? 4 * ou[5] : 0),
      aLoss: d[6] ? 0 : 1,
      cAvail: d[7] ? 0.8 : 1,
      kin: this.dist.kin,
    };
  }
  compute() {
    const v = this.valve;
    const D = this.distVals();
    const c = {};
    c.D = D;
    const VLR = this.nl.reduce((s, n, i) => s + n * VM[i], 0);
    const VvR = Math.max(1, GEO.VR - VLR);
    const TRK = this.TR + 273.15;
    const o = sum(this.ng);
    const l = (o * RG * TRK) / VvR;
    const ng = this.ng.map((n) => n / o);
    const h = ng.map((y) => y * l);
    const VLS = this.sl.reduce((s, n, i) => s + n * VM[i], 0);
    const VvS = Math.max(1, GEO.VS - VLS);
    const TSK = this.TS + 273.15,
      v2 = sum(this.sg);
    const x = (v2 * RG * TSK) / VvS;
    const sg = this.sg.map((n) => n / v2);
    const VLC = this.cl.reduce((s, n, i) => s + n * VM[i], 0);
    Object.assign(c, { VLR, VvR, PR: l, yR: ng, pp: h, VLS, VvS, PS: x, yS: sg, VLC });
    const b = ((K.F1max * v[2]) / 100) * KSCMH * D.aLoss;
    const S = (K.F2max * v[0]) / 100 / MW[3];
    const w = (K.F3max * v[1]) / 100 / MW[4];
    const z = Math.min((K.F4max * v[3]) / 100, K.F4max * D.cAvail) * KSCMH;
    Object.assign(c, { F1: b, F2: S, F3: w, F4: z });
    const I = K.Cv7 * Math.sqrt(Math.max(0, l - x));
    const head = Math.max(0, l - x);
    const Fcomp = K.Fc0 * Math.max(0, 1 - head / K.dPsh);
    const R = Fcomp * (1 - (0.5 * v[4]) / 100);
    const E = K.Wc0 * (Fcomp / 1335.6) * (0.55 + (0.45 * head) / 71.3),
      G = ((K.Cv9 * v[5]) / 100) * Math.sqrt(Math.max(0, x - 101)),
      nSL = sum(this.sl),
      sl = this.sl.map((n) => n / Math.max(nSL, 1e-9));
    const vmS = sl.reduce((s, x, i) => s + x * VM[i], 0) || 0.11,
      Q10 = VLS > 0.05 ? (K.F10max * v[6]) / 100 : 0;
    const F10 = Q10 / vmS;
    const nCL = sum(this.cl);
    const cl = this.cl.map((n) => n / Math.max(nCL, 1e-9));
    const vmC = cl.reduce((s, x, i) => s + x * VM[i], 0) || 0.11,
      Q11 = VLC > 0.05 ? (K.F11max * v[7]) / 100 : 0;
    const F11 = Q11 / vmC;
    const steam = (K.STmax * v[8]) / 100,
      F5gas = D.x4.map((x) => x * z),
      te = l + 397 * Math.pow(Math.max(0.05, (z + 40) / (417.1 + 40)), 2);
    const me = z / Math.max(F10, 1),
      phi = sl.map((v, i) => (i < 3 ? 1 : kremser(((K.gam * psat(i, this.TC)) / te) * me, K.NS)));
    const F10v = sl.map((x) => x * F10);
    const strip = F10v.map((f, i) => phi[i] * f);
    const Oe = F5gas.map((g, i) => g + strip[i]);
    Object.assign(c, { F7: I, F8: R, F9: G, W: E, head, Fcomp, F10, Q10, F11, Q11, steam, F5: Oe, PC: te, phi, xS: sl, xC: cl, strip, F10v });
    const F6v = new Array(8).fill(0);
    for (let i = 0; i < 8; i++) F6v[i] = X1[i] * b + X2[i] * S + X3[i] * w + Oe[i] + sg[i] * R;
    c.F6v = F6v;
    c.F6 = sum(F6v);
    c.feedAn = F6v.map((f) => (100 * f) / c.F6);
    c.purgeAn = sg.map((y) => 100 * y);
    const xC5 = cl.slice(3);
    const et = sum(xC5) || 1;
    c.prodAn = xC5.map((x) => (100 * x) / et);
    const Trec = this.TS + 25 * (0.4 + (0.6 * head) / 71.3);
    c.Tfeed = (R * Trec + sum(Oe) * this.TC + b * 45 + S * D.TD + w * 45 + 0 * D.T4) / Math.max(c.F6, 1);
    c.Trec = Trec;
    const fn = (ye) => Math.exp(-ye * (1 / TRK - 1 / K.T0));
    const Yt = VvR / K.Vv0;
    const pos = (p, Me) => Math.max(0, p) / Me;
    const cat = this.deg.cat;
    const rt =
      K.r1 * cat * D.kin * Yt * fn(K.E1) * Math.pow(pos(h[0], K.pA0), 1.08) * Math.pow(pos(h[2], K.pC0), 0.311) * Math.pow(pos(h[3], K.pD0), 0.874);
    const Rt = K.r2 * cat * D.kin * Yt * fn(K.E2) * Math.pow(pos(h[0], K.pA0), 1.15) * Math.pow(pos(h[2], K.pC0), 0.37) * pos(h[4], K.pE0);
    const tt = K.r3 * cat * Yt * fn(K.E3) * pos(h[0], K.pA0) * pos(h[4], K.pE0);
    const D2 = K.r4 * cat * Yt * fn(K.E3) * pos(h[0], K.pA0) * pos(h[3], K.pD0);
    c.r = [rt, Rt, tt, D2];
    c.Qrxn = K.dH[0] * rt + K.dH[1] * Rt + K.dH[2] * tt + K.dH[3] * D2;
    const nLR = sum(this.nl);
    const K2 = new Array(8).fill(0);
    for (let i = 3; i < 8; i++) {
      const x = nLR > 0.000001 ? this.nl[i] / nLR : 0;
      K2[i] = K.kM * (h[i] - x * K.gamR * psat(i, this.TR));
      if (K2[i] < 0 && this.nl[i] <= 0.000001) K2[i] = 0;
    }
    c.N = K2;
    c.xR = this.nl.map((n) => n / Math.max(nLR, 1e-9));
    const agit = clamp(v[11], 0, 100) / 50,
      mcpR = (K.FcwR * 1000 * 0.00418 * v[9]) / 100;
    const UAR = this.deg.foul * K.UAR * Math.pow(Math.max(agit, 0.05), 0.3),
      ntuR = mcpR > 0.001 ? UAR / mcpR : 50,
      ToutR = this.TR - (this.TR - D.TcwR) * Math.exp(-ntuR);
    c.Qcw = mcpR * (ToutR - D.TcwR);
    c.TcwRout = mcpR > 0.001 ? ToutR : this.TR;
    c.mcpR = mcpR;
    c.FcwR = (K.FcwR * v[9]) / 100;
    const qe = ng.map((y) => y * I);
    const Tt = flash(qe, this.TS, x, K.gam);
    c.fl = Tt;
    c.f7 = qe;
    const mcpC = (K.FcwC * 1000 * 0.00418 * v[10]) / 100;
    const ntuC = mcpC > 0.001 ? (this.deg.cfoul * K.UAC) / mcpC : 50,
      ToutC = this.TS - (this.TS - D.TcwC) * Math.exp(-ntuC);
    c.Qcond = mcpC * (ToutC - D.TcwC);
    c.TcwCout = mcpC > 0.001 ? ToutC : this.TS;
    c.FcwC = (K.FcwC * v[10]) / 100;
    c.Lcond = sum(Tt.l);
    c.levR = (100 * (VLR - GEO.VLRmin)) / (GEO.VLRmax - GEO.VLRmin);
    c.levS = (100 * (VLS - GEO.VLSmin)) / (GEO.VLSmax - GEO.VLSmin);
    c.levC = (100 * (VLC - GEO.VLCmin)) / (GEO.VLCmax - GEO.VLCmin);
    c.prodG = c.prodAn[3];
    c.prodH = c.prodAn[4];
    c.prodKgh = (this.cl.reduce((s, n, i) => s + n * MW[i], 0) / Math.max(nCL, 1e-9)) * F11;
    this.c = c;
    return c;
  }
  deriv(dt) {
    const c = this.c;
    const D = c.D,
      r = sum(this.ng),
      s = [
        [-1, 0, -1, -1, 0, 0, 1, 0],
        [-1, 0, -1, 0, -1, 0, 0, 1],
        [-1, 0, 0, 0, -1, 1, 0, 0],
        [0, 0, 0, -3, 0, 2, 0, 0],
      ];
    for (let i = 0; i < 8; i++) {
      let g = c.F6v[i] - (c.F7 * this.ng[i]) / r - c.N[i];
      for (let k = 0; k < 4; k++) g += s[k][i] * c.r[k];
      this.ng[i] = Math.max(1e-9, this.ng[i] + dt * g);
      this.nl[i] = Math.max(0, this.nl[i] + dt * c.N[i]);
    }
    const Nnet = sum(c.N),
      dTR = (c.Qrxn - c.Qcw - c.F6 * CPG * (this.TR - c.Tfeed) + K.lam * Nnet) / K.CR,
      l = sum(this.sg),
      nSL = sum(this.sl),
      Fout = c.F8 + c.F9 + 0;
    for (let i = 0; i < 8; i++) {
      this.sg[i] = Math.max(1e-9, this.sg[i] + dt * (c.fl.v[i] - (Fout * this.sg[i]) / l));
      this.sl[i] = Math.max(0, this.sl[i] + dt * (c.fl.l[i] - (c.F10 * this.sl[i]) / Math.max(nSL, 1e-9)));
    }
    const dTS = (c.F7 * CPG * (this.TR - this.TS) + c.Lcond * K.lam - c.Qcond) / K.CS,
      nCL = sum(this.cl);
    for (let i = 0; i < 8; i++) {
      const inn = c.F10v[i] - c.strip[i];
      this.cl[i] = Math.max(0, this.cl[i] + dt * (inn - (c.F11 * this.cl[i]) / Math.max(nCL, 1e-9)));
    }
    const d = c.steam * 2,
      dTC = (c.F10 * CPL * (this.TS - this.TC) + c.F4 * CPG * (D.T4 - this.TC) + d - K.lamS * sum(c.strip.slice(3)) - 0.5 * (this.TC - 25)) / K.CSt;
    this.TR += dt * dTR;
    this.TS += dt * dTS;
    this.TC += dt * dTC;
  }
  measure(e) {
    const c = this.c;
    const valve = this.valve;
    const fn = (k) => (e ? 0 : NOISE[k] * gauss(this.rng) * 0.5),
      m = [
        c.F1 / KSCMH,
        c.F2 * MW[3],
        c.F3 * MW[4],
        c.F4 / KSCMH,
        c.F8 / KSCMH,
        c.F6 / KSCMH,
        c.PR,
        c.levR,
        this.TR,
        c.F9 / KSCMH,
        this.TS,
        c.levS,
        c.PS,
        c.Q10,
        c.levC,
        c.PC,
        c.Q11,
        this.TC,
        c.steam,
        c.W,
        c.TcwRout,
        c.TcwCout,
      ].map((x, k) => x + fn(k));
    for (let i = 0; i < 6; i++) m.push(this.anFeed[i]);
    for (let i = 0; i < 8; i++) m.push(this.anPurge[i]);
    for (let i = 0; i < 5; i++) m.push(this.anProd[i]);
    this.meas = m;
    return m;
  }
  analyzers(tPrev) {
    const cross = (n) => Math.floor(this.t / n) > Math.floor(tPrev / n);
    if (cross(0.1)) {
      this.anFeed = this.anPend.feed;
      this.anPend.feed = this.c.feedAn.slice();
      this.anPurge = this.anPend.purge;
      this.anPend.purge = this.c.purgeAn.slice();
    }
    if (cross(0.25)) {
      this.anProd = this.anPend.prod;
      this.anPend.prod = this.c.prodAn.slice();
    }
  }
  controllers(dt) {
    const m = this.meas;
    for (const k of this.ctrl) {
      if (k.mode !== 'AUTO' || k.disabled) {
        k.e1 = null;
        continue;
      }
      const e = (k.useSoft && Number.isFinite(this.softPV) ? this.softPV : m[k.pv]) - k.sp;
      k.iae += Math.abs(e) * dt;
      if (k.e1 === null) k.e1 = e;
      const lo = k.casc != null ? k.olo : 0,
        hi = k.casc != null ? k.ohi : 100;
      k.out = clamp(k.out + k.dir * k.kc * (e - k.e1 + (dt / k.ti) * e), lo, hi);
      k.e1 = e;
      if (k.casc != null) {
        this.ctrl[k.casc].sp = k.out;
      } else {
        this.cmd[k.mv] = k.out;
      }
    }
  }
  valves(dt) {
    for (let i = 0; i < 12; i++) {
      const tgt = clamp(this.cmd[i], 0, 100);
      if ((i === 9 && this.idv[14]) || (i === 10 && this.idv[15])) {
        if (Math.abs(tgt - this.valve[i]) > 2.5) this.valve[i] = tgt;
        continue;
      }
      const tau = 10 / 3600;
      this.valve[i] += (tgt - this.valve[i]) * Math.min(1, dt / tau);
    }
  }
  stepOU(dt) {
    const g = this.deg;
    if (g.catRate) g.cat = Math.max(0.3, g.cat - (g.catRate / 100) * dt);
    if (g.foulRate) g.foul = Math.max(0.3, g.foul - (g.foulRate / 100) * dt);
    const ou = this.dist.ou;
    let tau = 0.5;
    for (let i = 0; i < ou.length; i++) ou[i] += (-ou[i] * dt) / tau + Math.sqrt((2 * dt) / tau) * gauss(this.rng);
    if (this.idv[13]) {
      this.dist.kinT += dt;
      this.dist.kin = 1 - 0.04 * Math.sin((this.dist.kinT * 2 * Math.PI) / 6) - 0.02 * ou[6];
    } else {
      this.dist.kin += (1 - this.dist.kin) * Math.min(1, dt / 0.2);
    }
  }
  interlocks() {
    const c = this.c;
    const t = [
      [c.PR > 3000, 'Reactor pressure high (> 3000 kPa)'],
      [c.VLR > 24, 'Reactor level high (> 24 m³ liquid)'],
      [c.VLR < 2, 'Reactor level low (< 2 m³ liquid)'],
      [this.TR > 175, 'Reactor temperature high (> 175 °C)'],
      [c.VLS > 12, 'Separator level high (> 12 m³)'],
      [c.VLS < 1, 'Separator level low (< 1 m³)'],
      [c.VLC > 8, 'Stripper level high (> 8 m³)'],
      [c.VLC < 1, 'Stripper level low (< 1 m³)'],
    ];
    for (const [hit, why] of t) {
      if (hit) return ((this.tripped = why), this.log(`EMERGENCY SHUTDOWN — ${why}`, 'trip'), true);
    }
    return false;
  }
  alarms() {
    const m = this.meas;
    const A = [];
    const fn = (id) => !!this.alarmState[id];
    const chk = (id, cond, txt, sev) => {
      if (cond) A.push({ id, txt, sev });
    };
    const band = (id, v, lo, hi, h) => (fn(id) ? v > hi - h || v < lo + h : v > hi || v < lo);
    chk('PR', fn('PR') ? m[6] > 2870 : m[6] > 2895, `Reactor P ${m[6].toFixed(0)} kPa`, m[6] > 2950 ? 'bad' : 'warn');
    chk('TR', band('TR', m[8], 112, 128, 1), `Reactor T ${m[8].toFixed(1)} \xB0C`, m[8] > 140 ? 'bad' : 'warn');
    chk('LR', band('LR', m[7], 55, 90, 2), `Reactor level ${m[7].toFixed(0)} %`, 'warn');
    chk('LS', band('LS', m[11], 15, 85, 2), `Separator level ${m[11].toFixed(0)} %`, 'warn');
    chk('LC', band('LC', m[14], 15, 85, 2), `Stripper level ${m[14].toFixed(0)} %`, 'warn');
    chk('A', m[0] < 0.05, 'A feed lost', 'bad');
    chk('CW', this.valve[9] > 95, 'Reactor CW valve saturated', 'warn');
    chk('G', Math.abs(m[39] - this.ctrl[8].sp) > (fn('G') ? 3 : 4), `Product G ${m[39].toFixed(1)} %`, 'warn');
    if (this.tripped) A.unshift({ id: 'TRIP', txt: 'PLANT TRIPPED', sev: 'bad' });
    for (const a of A) {
      if (!this.alarmState[a.id]) this.log(`Alarm: ${a.txt}`, a.sev === 'bad' ? 'bad' : 'warn');
    }
    for (const id in this.alarmState) {
      if (!A.find((a) => a.id === id)) this.log(`Cleared: ${this.alarmState[id]}`, 'ok');
    }
    this.alarmState = Object.fromEntries(A.map((a) => [a.id, a.txt]));
    this.alarmList = A;
    return A;
  }
  record(force) {
    if (!force && this.t - this.histT < 20 / 3600) return;
    this.histT = this.t;
    const c = this.c;
    const m = this.meas;
    this.hist.push({ t: this.t, m: m.slice(), v: this.valve.slice(), r: c.r.slice(), Qcw: c.Qcw, Qcond: c.Qcond, ToG: c.prodG });
    if (this.hist.length > 9000) this.hist.splice(0, 1000);
  }
  step(dtSec) {
    if (this.tripped) return;
    const dt = dtSec / 3600;
    const tPrev = this.t;
    this.stepOU(dt);
    this.compute();
    this.deriv(dt);
    this.t += dt;
    this.compute();
    this.analyzers(tPrev);
    this.measure(false);
    this.controllers(dt);
    this.valves(dt);
    if (this.interlocks()) {
      this.alarms();
      this.record(true);
      return;
    }
    if (Math.floor(this.t * 360) > Math.floor(tPrev * 360)) this.alarms();
    for (const h of this.hooks) h(this, dt);
    this.record(false);
  }
  advance(seconds, h = 0.5) {
    const n = Math.max(1, Math.round(seconds / h));
    for (let k = 0; k < n && !this.tripped; k++) this.step(seconds / n);
  }
  setIDV(i, t) {
    this.idv[i] = t;
    this.log(`IDV(${i}) ${IDV[i - 1].name} — ${t ? 'ON' : 'off'}`, t ? 'warn' : 'info');
  }
  setSP(k, sp) {
    const c = this.ctrl[k];
    this.log(`${c.tag} set-point ${c.sp.toFixed(2)} → ${sp.toFixed(2)} ${c.unit}`, 'sp');
    c.sp = sp;
  }
  setMode(k, mode) {
    const c = this.ctrl[k];
    c.mode = mode;
    c.out = c.casc != null ? this.ctrl[c.casc].sp : this.cmd[c.mv];
    c.e1 = null;
    this.log(`${c.tag} → ${mode}`, 'sp');
  }
  setXMV(i, val) {
    const k = this.ctrl.findIndex((c) => c.mv === i && c.casc == null && c.mode === 'AUTO' && !c.disabled);
    if (k >= 0) this.setMode(k, 'MAN');
    this.cmd[i] = val;
    this.log(`${XMV[i].tag} ${XMV[i].name} → ${val.toFixed(1)} %`, 'sp');
  }
  clone() {
    const q = Object.create(Plant.prototype);
    for (const [k, v] of Object.entries(this)) {
      if (k === 'hooks') {
        q.hooks = [];
      } else {
        if (k === 'rng') {
          q.rng = mulberry((Math.random() * 1000000000) | 0);
        } else {
          if (k === 'hist' || k === 'events') {
            q[k] = [];
          } else {
            if (k === 'init') {
              q.init = v;
            } else {
              q[k] = structuredClone(v);
            }
          }
        }
      }
    }
    q.ctrl.forEach((c) => (c.useSoft = false));
    return q;
  }
  setStructure(name, quiet) {
    const byTag = (t) => this.ctrl.find((c) => c.tag === t);
    const PC101El = byTag('PC-101');
    const LC101El = byTag('LC-101');
    const FC111El = byTag('FC-111');
    const AC130El = byTag('AC-130');
    const D = Object.fromEntries(CTRL_DEFS.map((d) => [d.tag, d]));
    if (name === 'B') {
      Object.assign(PC101El, { mv: 5, dir: 1, kc: 0.25, ti: 0.4, casc: void 0 });
      Object.assign(LC101El, { mv: 1, dir: -1, kc: 0.8, ti: 1, casc: void 0 });
      Object.assign(FC111El, { mv: 3, dir: -1, kc: 1, ti: 1 });
      AC130El.disabled = true;
    } else {
      for (const k of [PC101El, LC101El, FC111El]) {
        const d = D[k.tag];
        Object.assign(k, { mv: d.mv, dir: d.dir, kc: d.kc, ti: d.ti, casc: d.casc, olo: d.olo, ohi: d.ohi });
      }
      AC130El.disabled = false;
    }
    for (const k of [PC101El, LC101El, FC111El, AC130El]) {
      k.e1 = null;
      k.out = k.casc != null ? this.ctrl[k.casc].sp : this.cmd[k.mv];
    }
    this.structure = name;
    if (!quiet)
      this.log(
        `Control structure → ${name === 'B' ? 'B (P&ID pairing: level→E feed, pressure→purge, rate→A&C)' : 'A (plant-wide: level→separator T, pressure→A&C, rate→E feed)'}`,
        'sp',
      );
  }
  snapshot() {
    const e = {};
    for (const k of ['ng', 'nl', 'TR', 'sg', 'sl', 'TS', 'cl', 'TC', 'valve']) e[k] = this[k];
    return { state: JSON.parse(JSON.stringify(e)), ctrl: this.ctrl.map((c) => ({ sp: c.sp, out: c.out })) };
  }
}

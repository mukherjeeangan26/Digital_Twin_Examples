// Tennessee Eastman digital twin · twin.js
// Digital-twin layer: online estimation of catalyst activity and coil fouling, and soft sensors for product G
// (mechanistic, data-driven and hybrid).
import { GEO, K, KSCMH } from './sim.js';

let NF = 8;
export const FEAT_NAMES = ['bias', 'D feed', 'E feed', 'A&C feed', 'Reactor T', 'Reactor P', 'Separator T', 'Reactor level'];

// recursive least squares with forgetting factor
class RLS {
  constructor(n, lam = 0.99) {
    this.n = n;
    this.lam = lam;
    this.reset();
  }
  reset() {
    this.th = new Array(this.n).fill(0);
    this.P = Array.from({ length: this.n }, (_, i) => Array.from({ length: this.n }, (_, j) => (i === j ? 50 : 0)));
    this.N = 0;
  }
  predict(x) {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.th[i] * x[i];
    return s;
  }
  update(x, y) {
    const n = this.n;
    const P = this.P;
    const s = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) s[i] += P[i][j] * x[j];
    let den = this.lam;
    for (let i = 0; i < n; i++) den += x[i] * s[i];
    const k = s.map((v) => v / den);
    const e = y - this.predict(x);
    for (let i = 0; i < n; i++) this.th[i] += k[i] * e;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) P[i][j] = (P[i][j] - k[i] * s[j]) / this.lam;
    for (let i = 0; i < n; i++) {
      if (P[i][i] > 10000) for (let j = 0; j < n; j++) P[i][j] *= 10000 / P[i][i];
    }
    this.N++;
  }
}

// one-hidden-layer tanh network trained with Adam
class MLP {
  constructor(nin, nh = 8, lr = 0.01) {
    this.nin = nin;
    this.nh = nh;
    this.lr = lr;
    this.reset();
  }
  reset() {
    let s = 7;
    const r = () => {
      s = (s * 16807) % 2147483647;
      return (s / 2147483647 - 0.5) * 0.6;
    };
    this.W1 = Array.from({ length: this.nh }, () => Array.from({ length: this.nin }, r));
    this.b1 = new Array(this.nh).fill(0);
    this.W2 = Array.from({ length: this.nh }, r);
    this.b2 = 0;
    this.m = null;
    this.v = null;
    this.t = 0;
    this.buf = [];
    this.N = 0;
    this.loss = NaN;
  }
  fwd(x) {
    const h = this.W1.map((w, i) => Math.tanh(w.reduce((s, v, j) => s + v * x[j], this.b1[i])));
    return { h, y: h.reduce((s, hi, i) => s + hi * this.W2[i], this.b2) };
  }
  predict(x) {
    return this.fwd(x).y;
  }
  params() {
    return [...this.W1.flat(), ...this.b1, ...this.W2, this.b2];
  }
  setParams(p) {
    let k = 0;
    for (const w of this.W1) for (let j = 0; j < this.nin; j++) w[j] = p[k++];
    for (let i = 0; i < this.nh; i++) this.b1[i] = p[k++];
    for (let i = 0; i < this.nh; i++) this.W2[i] = p[k++];
    this.b2 = p[k++];
  }
  update(x, y, epochs = 25) {
    this.buf.push([x, y]);
    if (this.buf.length > 240) this.buf.shift();
    this.N++;
    const p = this.params();
    if (!this.m) {
      this.m = p.map(() => 0);
      this.v = p.map(() => 0);
    }
    let s = 0;
    for (let i = 0; i < epochs; i++) {
      const g = p.map(() => 0);
      s = 0;
      const B = this.buf.length < 32 ? this.buf : Array.from({ length: 32 }, () => this.buf[(Math.random() * this.buf.length) | 0]);
      for (const [c, h] of B) {
        const { h: h2, y } = this.fwd(c);
        const e = y - h;
        s += e * e;
        let k = 0;
        for (let i = 0; i < this.nh; i++) {
          const g2 = e * this.W2[i] * (1 - h2[i] * h2[i]);
          for (let j = 0; j < this.nin; j++) g[k++] += g2 * c[j];
        }
        for (let i = 0; i < this.nh; i++) g[k++] += e * this.W2[i] * (1 - h2[i] * h2[i]);
        for (let i = 0; i < this.nh; i++) g[k++] += e * h2[i];
        g[k++] += e;
      }
      this.t++;
      for (let i = 0; i < p.length; i++) {
        const h = g[i] / B.length + 0.0001 * p[i];
        this.m[i] = 0.9 * this.m[i] + 0.1 * h;
        this.v[i] = 0.999 * this.v[i] + 0.001 * h * h;
        const u = this.m[i] / (1 - 0.9 ** this.t),
          f = this.v[i] / (1 - 0.999 ** this.t);
        p[i] -= (this.lr * u) / (Math.sqrt(f) + 1e-8);
      }
      this.setParams(p);
    }
    this.loss = s / Math.max(1, this.buf.length < 32 ? this.buf.length : 32);
  }
}

export class Twin {
  constructor(plant2) {
    this.opts = { model: 'rls', lam: 0.99, train: true, inferential: 'off', TcwAssumed: 35 };
    this.calibrate(plant2);
    this.reset();
  }
  calibrate(p) {
    const c = p.c;
    const m = p.meas;
    this.base = { FD: m[1] / 32, FE: m[2] / 46, FAC: m[3], TR: m[8], PR: m[6], TS: m[10], LR: m[7], G: c.prodAn[3] };
    this.etaE = c.r[1] / c.F3;
    this.gScale = c.prodAn[3] / ((100 * this.base.FD) / (this.base.FD + this.etaE * this.base.FE));
    this.corr = [0, 2, 3].map((i) => c.pp[i] / (c.yS[i] * c.PR));
    this.alphaRef = 1;
    this.alphaRef = this.alphaRaw(p) || 1;
  }
  reset() {
    this.rls = new RLS(NF, this.opts.lam);
    this.rlsR = new RLS(NF, this.opts.lam);
    this.mlp = new MLP(NF - 1);
    this.mlpR = new MLP(NF - 1);
    this.lag = { m1: this.base.G, m2: this.base.G, f: null };
    this.buf = [];
    this.hist = [];
    this.lastAn = null;
    this.acc = 0;
    this.histT = -1;
    this.alpha = 1;
    this.ua = 1;
    this.est = { mech: this.base.G, dd: this.base.G, hyb: this.base.G };
    this.samples = [];
  }
  setModel(kind) {
    this.opts.model = kind;
  }
  features(e) {
    const m = e.meas;
    const b = this.base;
    return [
      1,
      m[1] / 32 / b.FD - 1,
      m[2] / 46 / b.FE - 1,
      m[3] / b.FAC - 1,
      (m[8] - b.TR) / 2,
      (m[6] - b.PR) / 50,
      (m[10] - b.TS) / 3,
      (m[7] - b.LR) / 10,
    ];
  }
  mechSS(e) {
    const m = e.meas;
    const FD2 = m[1] / 32;
    const r = m[2] / 46;
    return (this.gScale * 100 * FD2) / Math.max(0.000001, FD2 + this.etaE * r);
  }
  alphaRaw(e) {
    const m = e.meas;
    const anPurge = e.anPurge;
    const r = m[6];
    const s = m[8] + 273.15,
      VLR = GEO.VLRmin + (m[7] / 100) * (GEO.VLRmax - GEO.VLRmin),
      o = (GEO.VR - VLR) / K.Vv0,
      l = (anPurge[0] / 100) * r * this.corr[0],
      c = (anPurge[2] / 100) * r * this.corr[1],
      h = (anPurge[3] / 100) * r * this.corr[2],
      r1m =
        K.r1 *
        o *
        Math.exp(-K.E1 * (1 / s - 1 / K.T0)) *
        Math.pow(l / K.pA0, 1.08) *
        Math.pow(c / K.pC0, 0.311) *
        Math.pow(Math.max(h, 0.01) / K.pD0, 0.874);
    return (m[1] / 32 - (m[9] * KSCMH * anPurge[3]) / 100) / r1m / (this.alphaRef || 1);
  }
  uaRaw(p) {
    const meas = p.meas;
    const n = meas[8];
    const r = meas[20],
      TcwAssumed = this.opts.TcwAssumed,
      mcp = (K.FcwR * 1000 * 0.00418 * p.valve[9]) / 100;
    const r2 = (n - r) / (n - TcwAssumed);
    if (!(r2 > 0.001 && r2 < 0.999) || mcp < 1) return NaN;
    const agit = Math.max(p.valve[11] / 50, 0.05) ** 0.3;
    return (mcp * -Math.log(r2)) / (K.UAR * agit);
  }
  step(p, dt) {
    this.acc += dt;
    if (this.acc < 1 / 120) return;
    const h = this.acc;
    this.acc = 0;
    const r = this.uaRaw(p);
    if (Number.isFinite(r)) this.ua += (r - this.ua) * Math.min(1, h / 0.15);
    const s = this.alphaRaw(p);
    if (Number.isFinite(s) && s > 0) this.alpha += (Math.min(2, s) - this.alpha) * Math.min(1, h / 0.6);
    const m = p.meas;
    let VLS = GEO.VLSmin + (m[11] / 100) * (GEO.VLSmax - GEO.VLSmin),
      VLC = GEO.VLCmin + (m[14] / 100) * (GEO.VLCmax - GEO.VLCmin),
      c = Math.max(0.05, VLS / Math.max(1, m[13])),
      h2 = Math.max(0.05, VLC / Math.max(1, m[16])),
      u = 0.6,
      f = this.mechSS(p);
    this.lag.m0 = this.lag.m0 ?? f;
    this.lag.m0 += (f - this.lag.m0) * Math.min(1, h / u);
    this.lag.m1 += (this.lag.m0 - this.lag.m1) * Math.min(1, h / c);
    this.lag.m2 += (this.lag.m1 - this.lag.m2) * Math.min(1, h / h2);
    const mech = this.lag.m2;
    const x = this.features(p);
    if (!this.lag.f) this.lag.f = x.slice();
    for (let i = 1; i < NF; i++) this.lag.f[i] += (x[i] - this.lag.f[i]) * Math.min(1, h / 0.5);
    const f2 = this.lag.f;
    for (this.buf.push({ t: p.t, f: f2.slice(), mech }); this.buf.length && this.buf[0].t < p.t - 1;) this.buf.shift();
    if (this.lastAn !== p.anProd) {
      const first = this.lastAn === null;
      this.lastAn = p.anProd;
      if (!first) {
        const w = p.anProd[3];
        let z = p.t - 0.25,
          rec = this.buf[0];
        for (const r of this.buf) {
          if (r.t <= z) rec = r;
        }
        if (rec && this.opts.train) {
          const L = (w - this.base.G) / 5;
          const B = (w - rec.mech) / 5;
          this.rls.update(rec.f, L);
          this.rlsR.update(rec.f, B);
          this.mlp.update(rec.f.slice(1), L);
          this.mlpR.update(rec.f.slice(1), B);
        }
        this.samples.push({ t: p.t - 0.25, y: p.anProd[3] });
        if (this.samples.length > 400) this.samples.shift();
      }
    }
    const useMLP = this.opts.model === 'mlp';
    const m2 = this.base.G + 5 * (useMLP ? this.mlp.predict(f2.slice(1)) : this.rls.predict(f2)),
      hyb = mech + 5 * (useMLP ? this.mlpR.predict(f2.slice(1)) : this.rlsR.predict(f2));
    this.est = { mech, dd: m2, hyb, truth: p.c.prodAn[3], an: p.anProd[3] };
    p.softPV = this.opts.inferential === 'off' ? NaN : this.est[this.opts.inferential];
    if (p.t - this.histT >= 1 / 60) {
      this.histT = p.t;
      this.hist.push({ t: p.t, ...this.est, alpha: this.alpha, alphaT: p.deg.cat, ua: this.ua, uaT: p.deg.foul });
      if (this.hist.length > 3000) this.hist.splice(0, 300);
    }
  }
  rmse(key, hours = 8, ref = 'truth') {
    let r = (this.hist.at(-1)?.t ?? 0) - hours,
      s = 0;
    let n = 0;
    for (const h of this.hist) {
      if (h.t >= r) {
        s += (h[key] - h[ref]) ** 2;
        n++;
      }
    }
    return n ? Math.sqrt(s / n) : NaN;
  }
  coeffs() {
    const r = this.opts.model === 'mlp' ? null : this.rlsR;
    return r ? FEAT_NAMES.map((n, i) => [n, r.th[i] * 5, this.rls.th[i] * 5]) : null;
  }
}

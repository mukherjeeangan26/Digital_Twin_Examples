// Quadruple-tank digital twin · labtools.js
// Numerical tools of the labs: FOPDT identification, neural network, PCA monitoring.
import { jacobiEig } from './linalg.js';

export const byId = (id) => document.getElementById(id);
export const fx = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
export const yieldNow = () => new Promise((r) => setTimeout(r, 0));
export const COLORS = ['#c5050c', '#282728', '#e08a1e', '#8e9297', '#9b0000'];

// first-order-plus-dead-time fit: grid search on (tau, theta), least squares for the gain K
export function fitFOPDT(ts, ys, tStep, du) {
  const pre = ys.filter((v, i) => ts[i] < tStep);
  const s = pre.reduce((s, v) => s + v, 0) / Math.max(1, pre.length);
  const post = ts.map((v, i) => [v - tStep, ys[i] - s]).filter((v) => v[0] >= 0);
  const tEnd = post.at(-1)[0];
  let best = null;
  for (let th = 0; th <= tEnd * 0.35; th += tEnd / 150)
    for (let i = 0; i < 55; i++) {
      const tau = tEnd * 0.01 * Math.pow(1.12, i);
      let sxy = 0;
      let sxx = 0;
      for (const [t, d] of post) {
        const f = t > th ? 1 - Math.exp(-(t - th) / tau) : 0;
        sxy += f * d;
        sxx += f * f;
      }
      const g = sxx > 0 ? sxy / sxx : 0;
      let sse = 0;
      for (const [t, d] of post) {
        const f = t > th ? 1 - Math.exp(-(t - th) / tau) : 0;
        sse += (d - g * f) ** 2;
      }
      if (!best || sse < best.sse) best = { sse, K: g / du, tau, th };
    }
  const c = post.reduce((s, [, d]) => s + d, 0) / post.length,
    sst = post.reduce((acc, [, f]) => acc + (f - c) ** 2, 0);
  best.r2 = 1 - best.sse / Math.max(sst, 1e-12);
  best.y0 = s;
  return best;
}

export const fopdtCurve = (fit, ts, tStep, du) =>
  ts.map((v) => [v, fit.y0 + (v - tStep > fit.th ? fit.K * du * (1 - Math.exp(-(v - tStep - fit.th) / fit.tau)) : 0)]);

// one-hidden-layer tanh network trained with Adam
export class MLP {
  constructor(length, length2, length3, r = 11) {
    let s = r;
    const fn = () => {
      s = (s * 16807) % 2147483647;
      return (s / 2147483647 - 0.5) * 0.8;
    };
    this.W1 = Array.from({ length: length2 }, () => Array.from({ length }, fn));
    this.b1 = new Array(length2).fill(0);
    this.W2 = Array.from({ length: length3 }, () => Array.from({ length: length2 }, fn));
    this.b2 = new Array(length3).fill(0);
    this.t = 0;
    this.m = null;
  }
  fwd(x) {
    const h = this.W1.map((w, i) => Math.tanh(w.reduce((s, v, j) => s + v * x[j], this.b1[i])));
    return { h, y: this.W2.map((v, i) => v.reduce((s, n, i) => s + n * h[i], this.b2[i])) };
  }
  flat() {
    return [...this.W1.flat(), ...this.b1, ...this.W2.flat(), ...this.b2];
  }
  set(p) {
    let k = 0;
    for (const w of this.W1) for (let j = 0; j < w.length; j++) w[j] = p[k++];
    for (let i = 0; i < this.b1.length; i++) this.b1[i] = p[k++];
    for (const w of this.W2) for (let j = 0; j < w.length; j++) w[j] = p[k++];
    for (let i = 0; i < this.b2.length; i++) this.b2[i] = p[k++];
  }
  trainBatch(e, t = 0.005) {
    const p = this.flat();
    if (!this.m) {
      this.m = p.map(() => 0);
      this.v = p.map(() => 0);
    }
    const r = p.map(() => 0);
    let s = 0;
    const length = this.b1.length;
    const length2 = this.W1[0].length,
      length3 = this.b2.length;
    for (const [c, h] of e) {
      const { h: h2, y } = this.fwd(c);
      const d = y.map((v, i) => v - h[i]);
      s += d.reduce((acc, v) => acc + v * v, 0);
      const v = h2.map((v, i) => d.reduce((acc, v, j) => acc + v * this.W2[j][i], 0) * (1 - v * v));
      let y2 = 0;
      for (let i = 0; i < length; i++) for (let j = 0; j < length2; j++) r[y2++] += v[i] * c[j];
      for (let i = 0; i < length; i++) r[y2++] += v[i];
      for (let i = 0; i < length3; i++) for (let j = 0; j < length; j++) r[y2++] += d[i] * h2[j];
      for (let i = 0; i < length3; i++) r[y2++] += d[i];
    }
    this.t++;
    for (let i = 0; i < p.length; i++) {
      const h = r[i] / e.length + 0.00001 * p[i];
      this.m[i] = 0.9 * this.m[i] + 0.1 * h;
      this.v[i] = 0.999 * this.v[i] + 0.001 * h * h;
      p[i] -= (t * (this.m[i] / (1 - 0.9 ** this.t))) / (Math.sqrt(this.v[i] / (1 - 0.999 ** this.t)) + 1e-8);
    }
    this.set(p);
    return s / e.length;
  }
}

// chi-square quantile (Wilson-Hilferty)
const chi2lim = (dof, z = 2.326) => dof * (1 - 2 / (9 * dof) + z * Math.sqrt(2 / (9 * dof))) ** 3;

// PCA model: components up to 90 % variance, T2 limit (Wilson-Hilferty) and Q limit (Jackson-Mudholkar), 99 %
export function pcaTrain(X) {
  const n = X.length;
  const m = X[0].length;
  const mu = new Array(m).fill(0);
  const va = new Array(m).fill(0);
  for (const p of X) p.forEach((v, i) => (mu[i] += v / n));
  for (const p of X) p.forEach((v, i) => (va[i] += (v - mu[i]) ** 2 / (n - 1)));
  const sd = va.map((v) => Math.sqrt(Math.max(v, 1e-8)));
  const Z = X.map((v) => v.map((v, i) => (v - mu[i]) / sd[i])),
    C = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => Z.reduce((acc, v) => acc + v[i] * v[j], 0) / (n - 1))),
    { val, vec } = jacobiEig(C);
  const tot = val.reduce((acc, v) => acc + Math.max(v, 0), 0);
  let k = 0;
  let cum = 0;
  for (; k < m - 1 && cum / tot < 0.9;) {
    cum += val[k];
    k++;
  }
  k = Math.max(1, k);
  const theta = [1, 2, 3].map((v) => val.slice(k).reduce((acc, v2) => acc + Math.max(v2, 1e-12) ** v, 0));
  const h0 = 1 - (2 * theta[0] * theta[2]) / (3 * theta[1] ** 2);
  const Qlim =
    theta[0] * Math.pow((2.326 * Math.sqrt(2 * theta[1] * h0 * h0)) / theta[0] + 1 + (theta[1] * h0 * (h0 - 1)) / (theta[0] * theta[0]), 1 / h0);
  return { mu, s: sd, val, vec, k, T2lim: chi2lim(k), Qlim, expl: cum / tot };
}

// Hotelling's T2, squared prediction error Q and contributions of one sample
export function pcaScore(pca, x) {
  const z = x.map((v, i) => (v - pca.mu[i]) / pca.s[i]);
  const m = z.length;
  const tPC = [];
  for (let i = 0; i < pca.k; i++) tPC.push(z.reduce((acc, v, j) => acc + v * pca.vec[j][i], 0));
  const zHat = z.map((v, i) => tPC.reduce((acc, v, j) => acc + v * pca.vec[i][j], 0)),
    e = z.map((v, i) => v - zHat[i]);
  return {
    T2: tPC.reduce((acc, v, i) => acc + (v * v) / Math.max(pca.val[i], 1e-9), 0),
    Q: e.reduce((acc, v) => acc + v * v, 0),
    cQ: e.map((y) => y * y),
    cT: z.map((v, i) => tPC.reduce((acc, v2, j) => acc + (v2 / Math.max(pca.val[j], 1e-9)) * pca.vec[i][j] * v, 0)),
  };
}

// Quadruple-tank digital twin · mpc.js
// Constrained linear MPC: condensed prediction, move blocking, FISTA solver, soft limit on the upper tanks,
// Kalman filter with output-disturbance states for offset-free tracking.
import { c2d, eye, zeros, kalmanGain, matMul, matVec } from './linalg.js';
import { PAR, clamp } from './model.js';

export class MPC {
  constructor(lin, v0, opt) {
    this.opt = { Ts: 3, N: 80, blocks: [1, 2, 3, 4, 6, 8, 10, 16, 30], q: [1, 1], r: 0.5, wz: 20, zmax: PAR.hmax - 1, ...opt };
    const { Ts, N, blocks } = this.opt;
    this.lin = lin;
    this.v0 = v0.slice();
    this.h0 = lin.h0.slice();
    const { Ad: C, Bd: Ad } = c2d(lin.Ac, lin.Bc, Ts);
    const Bd = eye(6);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) Bd[i][j] = C[i][j];
    const Aa = zeros(6, 2);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) Aa[i][j] = Ad[i][j];
    const Ca = [
      [1, 0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0, 1],
    ];
    this.Aa = Bd;
    this.Ba = Aa;
    this.Ca = Ca;
    this.L = kalmanGain(
      Bd,
      Ca,
      [
        [0.002, 0, 0, 0, 0, 0],
        [0, 0.002, 0, 0, 0, 0],
        [0, 0, 0.002, 0, 0, 0],
        [0, 0, 0, 0.002, 0, 0],
        [0, 0, 0, 0, 0.001, 0],
        [0, 0, 0, 0, 0, 0.001],
      ],
      [
        [0.01, 0],
        [0, 0.01],
      ],
    );
    const length = blocks.length;
    const d = 2 * length;
    const v = [];
    for (
      blocks.forEach((block, i) => {
        for (let j = 0; j < block; j++) v.push(i);
      });
      v.length < N;
    )
      v.push(length - 1);
    this.blkOf = v;
    this.nU = d;
    const y = [];
    const g = [];
    const p = zeros(2 * N, d);
    const _ = zeros(2 * N, d);
    let w = Bd;
    for (let i = 0; i < N; i++) {
      const k = matMul(Ca, w);
      y.push(...k);
      g.push(w[2].slice(), w[3].slice());
      w = matMul(Bd, w);
    }
    for (let i = 0; i < d; i++) {
      let k = i >> 1,
        D = i & 1,
        N2 = new Array(6).fill(0);
      for (let j = 0; j < N; j++) {
        const C = v[j] === k ? 1 : 0;
        N2 = matVec(Bd, N2).map((v, i) => v + Aa[i][D] * C);
        p[2 * j][i] = N2[0] + N2[4];
        p[2 * j + 1][i] = N2[1] + N2[5];
        _[2 * j][i] = N2[2];
        _[2 * j + 1][i] = N2[3];
      }
    }
    this.Oy = y;
    this.Oz = g;
    this.Gy = p;
    this.Gz = _;
    this.build();
    this.x = new Array(6).fill(0);
    this.U = new Array(d).fill(0);
    this.uPrev = [0, 0];
  }
  build() {
    const { q, r, wz } = this.opt;
    const nU = this.nU;
    const N = this.opt.N,
      Gy = this.Gy;
    const o = zeros(nU, nU);
    for (let i = 0; i < nU; i++)
      for (let j = 0; j < nU; j++) {
        let d = 0;
        for (let k = 0; k < 2 * N; k++) d += Gy[k][i] * q[k & 1] * Gy[k][j];
        o[i][j] = d;
      }
    for (let i = 0; i < nU; i++) {
      o[i][i] += 2 * r;
      if (i >= 2) {
        o[i][i - 2] -= r;
        o[i - 2][i] -= r;
      }
    }
    for (let u = nU - 2; u < nU; u++) o[u][u] -= r;
    this.H = o;
    let l = new Array(nU).fill(1);
    let den = 0;
    for (let i = 0; i < 60; i++) {
      const f = matVec(o, l);
      den = Math.hypot(...f);
      l = f.map((v) => v / den);
    }
    let h = 0;
    for (const u of this.Gz) {
      for (const f of u) h += f * f;
    }
    this.Lip = den + wz * h;
  }
  setWeights(q, r) {
    this.opt.q = q;
    this.opt.r = r;
    this.build();
  }
  step(y, ref) {
    const { N, wz, zmax, q, r } = this.opt;
    const m = this.nU;
    const xPred = matVec(this.Aa, this.x).map((v, i) => v + this.Ba[i][0] * this.uPrev[0] + this.Ba[i][1] * this.uPrev[1]);
    const yPred = matVec(this.Ca, xPred);
    const innov = [y[0] - this.h0[0] - yPred[0], y[1] - this.h0[1] - yPred[1]];
    this.x = xPred.map((v, i) => v + this.L[i][0] * innov[0] + this.L[i][1] * innov[1]);
    const yFree = matVec(this.Oy, this.x);
    const zFree = matVec(this.Oz, this.x);
    const refDev = [ref[0] - this.h0[0], ref[1] - this.h0[1]],
      zMax = [zmax - this.h0[2], zmax - this.h0[3]],
      grad = new Array(m).fill(0);
    for (let i = 0; i < m; i++) {
      let C = 0;
      for (let j = 0; j < 2 * N; j++) C += this.Gy[j][i] * q[j & 1] * (yFree[j] - refDev[j & 1]);
      grad[i] = C;
    }
    grad[0] -= r * this.uPrev[0];
    grad[1] -= r * this.uPrev[1];
    const lo = [-this.v0[0], -this.v0[1]],
      hi = [PAR.vmax - this.v0[0], PAR.vmax - this.v0[1]],
      fn = (O) => O.map((v, i) => clamp(v, lo[i & 1], hi[i & 1]));
    let U = fn(this.U.slice(2).concat(this.U.slice(-2)));
    let Uk = U.slice();
    let D = 1;
    const N2 = 1 / this.Lip;
    for (let i = 0; i < 250; i++) {
      const C = matVec(this.H, Uk).map((v, i) => v + grad[i]);
      const T = matVec(this.Gz, Uk);
      for (let i = 0; i < 2 * N; i++) {
        const L = T[i] + zFree[i] - zMax[i & 1];
        if (L > 0) for (let j = 0; j < m; j++) C[j] += wz * L * this.Gz[i][j];
      }
      const V = fn(Uk.map((v, i) => v - N2 * C[i]));
      const j = (1 + Math.sqrt(1 + 4 * D * D)) / 2;
      Uk = V.map((v, i) => v + ((D - 1) / j) * (v - U[i]));
      U = V;
      D = j;
    }
    this.U = U;
    this.uPrev = [U[0], U[1]];
    this.pred = {
      y: matVec(this.Gy, U).map((v, i) => v + yFree[i] + this.h0[i & 1]),
      z: matVec(this.Gz, U).map((v, i) => v + zFree[i] + this.h0[2 + (i & 1)]),
    };
    return [U[0] + this.v0[0], U[1] + this.v0[1]];
  }
}

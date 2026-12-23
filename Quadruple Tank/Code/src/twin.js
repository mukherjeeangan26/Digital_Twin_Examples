// Quadruple-tank digital twin · twin.js
// Digital-twin layer: extended Kalman filter (levels 3 and 4 from sensors 1 and 2) and parallel nominal model with residuals.
import { eye, matAdd, matMul, transpose, inverse } from './linalg.js';
import { balances, linearize, PAR } from './model.js';

export class Twin {
  constructor(plant) {
    this.thr = 1;
    this.reset(plant);
  }
  reset(plant) {
    this.xh = plant.h.slice();
    this.P = eye(4).map((v) => v.map((v) => v * 0.5));
    this.hm = plant.h.slice();
    this.res = [0, 0, 0, 0];
    this.rf = [0, 0, 0, 0];
    this.acc = 0;
    this.alarm = null;
  }
  resync(plant) {
    this.hm = plant.y.map((v) => Math.max(0, v));
    this.rf = [0, 0, 0, 0];
  }
  snap() {
    return { xh: this.xh.slice(), r: this.rf.slice() };
  }
  step(plant, dt) {
    this.acc += dt;
    if (this.acc < 1 - 1e-9) return;
    const F10 = this.acc;
    this.acc = 0;
    const gamSet = plant.gamSet;
    const k = plant.k;
    const v = plant.v;
    let o = 4;
    const l = F10 / o;
    let xh = this.xh.slice();
    for (let i = 0; i < o; i++) {
      const D = balances(xh, v, gamSet, k);
      xh = xh.map((v, i) => Math.max(0.01, v + l * D[i]));
    }
    const h = linearize(this.xh, gamSet, k),
      u = matAdd(
        eye(4),
        h.Ac.map((v) => v.map((y) => y * F10)),
      );
    let f = [
        [0.0002, 0, 0, 0],
        [0, 0.0002, 0, 0],
        [0, 0, 0.005, 0],
        [0, 0, 0, 0.005],
      ].map((v) => v.map((y) => y * F10)),
      d = matAdd(matMul(matMul(u, this.P), transpose(u)), f);
    const v2 = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
    ];
    const y = [
        [0.0025, 0],
        [0, 0.0025],
      ],
      g = matAdd(matMul(matMul(v2, d), transpose(v2)), y),
      p = matMul(matMul(d, transpose(v2)), inverse(g));
    const _ = [plant.y[0] - xh[0], plant.y[1] - xh[1]];
    xh = xh.map((v, i) => Math.max(0, v + p[i][0] * _[0] + p[i][1] * _[1]));
    d = matAdd(d, matMul(matMul(p, v2), d), -1);
    this.xh = xh;
    this.P = d;
    let hm = this.hm.slice();
    for (let i = 0; i < o; i++) {
      const D = balances(hm, v, gamSet, k);
      hm = hm.map((v, i) => Math.min(PAR.hmax, Math.max(0, v + l * D[i])));
    }
    this.hm = hm;
    this.res = plant.y.map((v, i) => v - hm[i]);
    this.rf = this.rf.map((v, i) => v + (this.res[i] - v) * Math.min(1, F10 / 15));
    const rf = this.rf.map((v, i) => (Math.abs(v) > this.thr ? i : -1)).filter((v) => v >= 0);
    this.alarm = rf.length ? `Model residual on tank ${rf.map((v) => v + 1).join(', ')}` : null;
  }
}

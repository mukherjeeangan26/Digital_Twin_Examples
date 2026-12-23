// Van de Vusse reactor digital twin · twin.js
// Digital-twin layer: parallel nominal model driven by the commanded inputs, and normalised residuals.
import { rk4 } from './model.js';

export const RESIDUALS = [
  ['Reactor T', 0.6],
  ['Jacket T', 0.6],
  ['c_B analyser', 0.04],
  ['EKF c_A0 offset', 0.15],
  ['EKF T₀ offset', 1.5],
];
export class Twin {
  constructor(plant) {
    this.thr = 1;
    this.reset(plant);
  }
  reset(plant) {
    this.x = plant.x.slice();
    this.rf = RESIDUALS.map(() => 0);
    this.acc = 0;
    this.alarm = null;
  }
  resync(plant) {
    this.x = [plant.ekf.x[0], plant.ekf.x[1], plant.meas.T, plant.meas.TK];
    this.rf = RESIDUALS.map(() => 0);
  }
  snap() {
    return { r: this.rf.slice(), x: this.x.slice() };
  }
  step(plant, dt) {
    this.acc += dt;
    if (this.acc < 10 / 3600 - 1e-12) return;
    const acc = this.acc;
    this.acc = 0;
    this.x = rk4(this.x, plant.u, acc, plant.exNom());
    this.x[0] = Math.max(0, this.x[0]);
    this.x[1] = Math.max(0, this.x[1]);
    const r = [plant.meas.T - this.x[2], plant.meas.TK - this.x[3], plant.an.cB - this.x[1], plant.ekf.x[4], plant.ekf.x[5]];
    this.rf = this.rf.map((v, i) => v + (r[i] / RESIDUALS[i][1] - v) * Math.min(1, acc / (6 / 60)));
    const rf = this.rf.map((v, i) => (Math.abs(v) > this.thr ? RESIDUALS[i][0] : null)).filter(Boolean);
    this.alarm = rf.length ? `Twin residual: ${rf.length > 1 ? rf.length + ' signals' : rf[0]}` : null;
  }
}

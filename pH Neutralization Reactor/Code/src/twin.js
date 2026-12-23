// pH neutralization digital twin · twin.js
// Digital-twin layer: parallel nominal model with nominal probe dynamics, and normalised residuals.
import { pHfrom, rk4, PAR } from './model.js';

export const RESIDUALS = [
  ['pH', 0.25],
  ['Level', 0.5],
  ['Outlet flow', 1],
  ['EKF acid load', 3],
];
export class Twin {
  constructor(plant) {
    this.thr = 1;
    this.reset(plant);
  }
  reset(plant) {
    this.x = [plant.x[0], plant.x[1], plant.x[2], 0];
    this.rf = RESIDUALS.map(() => 0);
    this.acc = 0;
    this.alarm = null;
    this.pH = pHfrom(this.x[1], this.x[2]);
    this.q = [];
  }
  resync(plant) {
    this.x = [plant.ekf.x[0], plant.ekf.x[1], plant.ekf.x[2], 0];
    this.rf = RESIDUALS.map(() => 0);
    this.q = [];
  }
  snap() {
    return { r: this.rf.slice(), pH: this.pH, h: this.x[0] };
  }
  step(plant, dt) {
    this.acc += dt;
    if (this.acc < 2 - 1e-9) return;
    const acc = this.acc;
    this.acc = 0;
    this.x = rk4(this.x, plant.u, acc, plant.exNom());
    this.x[0] = Math.max(0.2, this.x[0]);
    const r = pHfrom(this.x[1], Math.max(0, this.x[2]));
    for (this.q.push(r); this.q.length > 4;) this.q.shift();
    this.pH += (this.q[0] - this.pH) * Math.min(1, acc / 10);
    const r2 = [
      plant.meas.pH - this.pH,
      plant.meas.h - this.x[0],
      plant.meas.q4 - PAR.Cv * plant.u[1] * Math.sqrt(Math.max(0, plant.meas.h)),
      plant.ekf.x[3],
    ];
    this.rf = this.rf.map((v, i) => v + (r2[i] / RESIDUALS[i][1] - v) * Math.min(1, acc / 60));
    const rf = this.rf.map((v, i) => (Math.abs(v) > this.thr ? RESIDUALS[i][0] : null)).filter(Boolean);
    this.alarm = rf.length ? `Twin residual: ${rf.length > 1 ? rf.length + ' signals' : rf[0]}` : null;
  }
}

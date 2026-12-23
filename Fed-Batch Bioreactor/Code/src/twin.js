// Fed-batch penicillin digital twin · twin.js
// Digital-twin layer: parallel nominal model with metered inputs, re-anchored at every assay, and normalised residuals.
import { balances, rk4, PAR } from './model.js';

export const RESIDUALS = [
  ['DO', 20],
  ['OUR', 4],
  ['RQ (CER/OUR)', 0.06],
  ['Base demand', 4],
];
export class Twin {
  constructor(plant) {
    this.thr = 1;
    this.reset(plant);
  }
  reset(plant) {
    this.x = plant.x.slice();
    this.x[7] = 0;
    this.rf = RESIDUALS.map(() => 0);
    this.acc = 0;
    this.alarm = null;
    this.aux = balances(this.x, plant.u, plant.t, plant.exNom()).aux;
    this.offT = -1;
  }
  resync(plant) {
    this.x = [plant.ekf.x[0], plant.ram.S, plant.ekf.x[2], plant.ekf.x[3], plant.meas.V, plant.meas.T, plant.meas.pH, 0];
    this.rf = RESIDUALS.map(() => 0);
  }
  snap() {
    return { r: this.rf.slice(), DO: this.aux.DO, our: this.aux.our, X: this.x[0], P: this.x[2] };
  }
  step(plant, dt) {
    this.acc += dt;
    if (this.acc < 0.2 - 1e-9) return;
    const acc = this.acc;
    this.acc = 0;
    if (plant.off.t !== this.offT && plant.off.X != null) {
      this.offT = plant.off.t;
      this.x[0] = plant.off.X;
      this.x[2] = plant.off.P;
      this.x[3] = plant.off.PAA;
      this.x[1] = plant.ram.S;
    }
    const r = { ...plant.u };
    this.x[5] = plant.meas.T;
    this.x[6] = plant.meas.pH;
    this.x[4] = plant.meas.V;
    for (let i = 0; i < 5; i++) this.x = rk4(this.x, r, acc / 5, plant.t + (i * acc) / 5, plant.exNom());
    this.aux = balances(this.x, r, plant.t, plant.exNom()).aux;
    const meas = plant.meas;
    const a = meas.CER / Math.max(1, meas.OUR),
      o = this.aux.cer / Math.max(1, this.aux.our),
      r2 = [meas.DO - this.aux.DO, meas.OUR - this.aux.our, a - o, plant.u.Fb - plant.u.Fa - (PAR.kA * meas.OUR * meas.V) / PAR.kB];
    this.rf = this.rf.map((v, i) => v + (r2[i] / RESIDUALS[i][1] - v) * Math.min(1, acc / 2));
    const rf = this.rf.map((v, i) => (Math.abs(v) > this.thr ? RESIDUALS[i][0] : null)).filter(Boolean);
    this.alarm = plant.t > 15 && rf.length ? `Twin residual: ${rf.length > 1 ? rf.length + ' signals' : rf[0]}` : null;
  }
}

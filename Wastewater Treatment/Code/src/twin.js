// Wastewater treatment (BSM1) digital twin · twin.js
// Digital-twin layer: parallel nominal ASM1 plant at 15 degC, normalised residuals and soft sensors.
import { RESIDUALS } from './plant.js';

export class Twin {
  constructor(plant) {
    this.thr = 1;
    this.reset(plant);
  }
  reset(plant) {
    const t = plant.clone();
    t.ideal = true;
    t.noise = false;
    t.faults = t.faults.map(() => false);
    t.strategy = 'open';
    t.hooks = [];
    t.fs = { drift: 0, bulk: 0, frozen: null };
    this.m = t;
    this.acc = 0;
    this.rf = RESIDUALS.map(() => 0);
    this.alarm = null;
    t.compute();
  }
  resync(plant) {
    this.reset(plant);
  }
  snap() {
    return { r: this.rf.slice(), est: { ...this.m.eff } };
  }
  step(plant, dt) {
    this.acc += dt;
    if (this.acc < 1 / 288) return;
    const acc = this.acc;
    this.acc = 0;
    const m = this.m;
    m.inf = plant.inf;
    m.table = plant.table;
    m.cmd.KLa = plant.KLa.slice();
    m.cmd.Qa = plant.Qa;
    m.cmd.Qr = plant.Qr;
    m.cmd.Qw = plant.Qw;
    m.advance(acc);
    const meas = plant.meas;
    this.rf = RESIDUALS.map(([, o, l, c], i) => {
      const u = (o(meas) - l(m)) / c;
      return this.rf[i] + (u - this.rf[i]) * Math.min(1, acc / (30 / 1440));
    });
    const rf = this.rf.map((v, i) => (Math.abs(v) > this.thr ? RESIDUALS[i][0] : null)).filter(Boolean);
    this.alarm = rf.length ? `Twin residual: ${rf.join(', ')}` : null;
  }
}

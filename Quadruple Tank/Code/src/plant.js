// Quadruple-tank digital twin · plant.js
// The "real" rig: balances integrated with RK4, actuators, sensors, twelve faults, controllers, alarms and history.
import { inverse } from './linalg.js';
import { CONFIGS, mulberry, steadyFromLevels, FAULTS, linearize, PAR, gauss, clamp } from './model.js';
import { MPC } from './mpc.js';

export class Rig {
  constructor(e = 'minus') {
    this.hooks = [];
    this.reset(e);
  }
  reset(cfg = this.cfg || 'minus') {
    const t = CONFIGS[cfg];
    this.cfg = cfg;
    this.t = 0;
    this.rng = mulberry(4242);
    this.k = t.k.slice();
    this.gamSet = t.gam.slice();
    this.gam = t.gam.slice();
    this.r = [t.h[0], t.h[1]];
    const i = steadyFromLevels(this.r, this.gam, this.k);
    this.h = i.h.slice();
    this.v = i.v.slice();
    this.vman = i.v.slice();
    this.vcmd = i.v.slice();
    this.faults = new Array(FAULTS.length + 1).fill(false);
    this.fs = { drift: 0, gdrift: 0, frozen: null, ou: [0, 0] };
    this.nonideal = false;
    this.noise = 0.04;
    this.mode = 'pi';
    this.pairing = 'diag';
    this.pi = this.defaultPI('diag');
    this.dec = this.defaultDec();
    this.mpcOpt = { q: [1, 1], r: 0.5 };
    this.relin();
    this.mpc = null;
    this.y = this.h.slice();
    this.events = [];
    this.hist = [];
    this.histT = -1000000000;
    this.alarmState = {};
    this.alarmList = [];
    this.spill = [0, 0, 0, 0];
    this.ctlT = 0;
    this.mpcT = 0;
    this.bumpless();
    this.measure(true);
    this.record(true);
  }
  defaultDec() {
    return this.cfg === 'plus'
      ? [
          { kc: 0.3, ti: 200, I: 0 },
          { kc: 0.3, ti: 200, I: 0 },
        ]
      : [
          { kc: 1.2, ti: 50, I: 0 },
          { kc: 1.2, ti: 60, I: 0 },
        ];
  }
  defaultPI(e) {
    const t = this.cfg === 'plus';
    if (e === 'diag')
      return t
        ? [
            { kc: 1.5, ti: 110 },
            { kc: -0.12, ti: 220 },
          ].map((v) => ({ ...v, I: 0 }))
        : [
            { kc: 3, ti: 30 },
            { kc: 2.7, ti: 40 },
          ].map((v) => ({ ...v, I: 0 }));
    const lin = this.lin;
    const fn = (s, a, o) => {
      const tau = a + o / 2;
      const th = o / 2;
      const h = Math.max(th, 0.35 * tau);
      return { kc: +(tau / (s * (h + th))).toFixed(2), ti: +Math.min(tau, 4 * (h + th)).toFixed(0), I: 0 };
    };
    return [
      fn(lin.G0[0][1], Math.max(lin.Tc[0], lin.Tc[2]), Math.min(lin.Tc[0], lin.Tc[2])),
      fn(lin.G0[1][0], Math.max(lin.Tc[1], lin.Tc[3]), Math.min(lin.Tc[1], lin.Tc[3])),
    ];
  }
  relin() {
    const e = steadyFromLevels(this.r, this.gam, this.k);
    this.ss = e;
    this.lin = linearize(e.feasible ? e.h : this.h, this.gam, this.k);
  }
  log(msg, kind = 'info') {
    this.events.unshift({ t: this.t, msg, kind });
    if (this.events.length > 300) this.events.pop();
  }
  pairOf(e) {
    return this.pairing === 'diag' ? e : 1 - e;
  }
  bumpless() {
    for (let i = 0; i < 2; i++) {
      const t = this.pi[i];
      const i2 = this.v[this.pairOf(i)];
      t.I = t.kc ? ((i2 - this.vbias(i)) / t.kc - 0) * t.ti : 0;
      t.e1 = null;
    }
    this.dec.forEach((v) => (v.I = 0));
    if (this.mode === 'mpc') this.buildMPC();
  }
  vbias(e) {
    return this.ss.feasible ? this.ss.v[this.pairOf(e)] : this.v[this.pairOf(e)];
  }
  buildMPC() {
    const e = this.ss.feasible ? this.ss : { h: this.h, v: this.v };
    this.mpc = new MPC(linearize(e.h, this.gam, this.k), e.v, { ...this.mpcOpt });
    this.mpc.x = [this.h[0] - e.h[0], this.h[1] - e.h[1], this.h[2] - e.h[2], this.h[3] - e.h[3], 0, 0];
    this.mpc.uPrev = [this.v[0] - e.v[0], this.v[1] - e.v[1]];
    this.mpc.U = new Array(this.mpc.nU).fill(0).map((v, i) => this.mpc.uPrev[i & 1]);
  }
  deriv(e, t) {
    const faults = this.faults;
    const A = PAR.A;
    const g = PAR.g;
    const a = PAR.a.slice();
    if (faults[2]) a[2] *= 0.6;
    if (faults[3]) a[1] *= 0.7;
    const fn = (p) => (this.nonideal ? Math.pow(Math.max(p, 0.0001) / 12.5, 0.06) * (1 - 0.18 * Math.exp(-p / 0.8)) : 1),
      l = e.map((v, i) => a[i] * Math.sqrt(2 * g * Math.max(v, 0)) * fn(v));
    const fn2 = (p, _) => {
      let w = p * _;
      if (this.nonideal) w = (p * Math.max(0, _ - 0.25) * (1 - 0.035 * (_ - 3) - 0.004 * (_ - 3) ** 2)) / 0.9167;
      return Math.max(0, w);
    };
    const h = [faults[4] ? 0.8 : 1, faults[5] ? 0 : 1];
    const u = [fn2(this.k[0], t[0]) * h[0], fn2(this.k[1], t[1]) * h[1]];
    let gam = this.gam.slice();
    if (this.nonideal) gam = gam.map((v) => v + 0.04 * (0.5 - v));
    const d = faults[1] ? 0.02 * Math.sqrt(2 * g * Math.max(e[0], 0)) : 0;
    const v = [0, 0];
    if (faults[10]) v[0] += 1.5;
    if (faults[11]) {
      v[0] += Math.max(0, 1 * this.fs.ou[0] + 0.6);
      v[1] += Math.max(0, 1 * this.fs.ou[1] + 0.6);
    }
    const y = { qp: u, q: l, leak: d, din: v, in: [gam[0] * u[0], gam[1] * u[1], (1 - gam[1]) * u[1], (1 - gam[0]) * u[0]] };
    return {
      d: [(y.in[0] + l[2] - l[0] - d) / A[0], (y.in[1] + l[3] - l[1]) / A[1], (y.in[2] + v[0] - l[2]) / A[2], (y.in[3] + v[1] - l[3]) / A[3]],
      flows: y,
    };
  }
  integrate(e) {
    const v = this.v;
    const d = this.deriv(this.h, v).d;
    const fn = (c, h, u) => c.map((v, i) => Math.max(0, v + u * h[i]));
    const d2 = this.deriv(fn(this.h, d, e / 2), v).d;
    const d3 = this.deriv(fn(this.h, d2, e / 2), v).d;
    const d4 = this.deriv(fn(this.h, d3, e), v).d,
      h = this.h.map((v, i) => v + (e / 6) * (d[i] + 2 * d2[i] + 2 * d3[i] + d4[i]));
    for (let i = 0; i < 4; i++) {
      this.spill[i] = 0;
      if (h[i] > PAR.hmax) {
        this.spill[i] = ((h[i] - PAR.hmax) * PAR.A[i]) / e;
        h[i] = PAR.hmax;
      }
      if (h[i] < 0) h[i] = 0;
    }
    this.h = h;
  }
  measure(e) {
    const faults = this.faults;
    const i = e ? 0 : this.noise * (faults[12] ? 5 : 1),
      h = this.h.map((v) => v + i * gauss(this.rng));
    if (faults[7]) h[0] += 1.5;
    if (faults[8]) h[1] += this.fs.drift;
    if (faults[9]) {
      if (this.fs.frozen == null) this.fs.frozen = h[3];
      h[3] = this.fs.frozen;
    } else {
      this.fs.frozen = null;
    }
    this.y = h;
    return h;
  }
  control(mpcT) {
    const y = this.y;
    const r = this.r;
    if (this.mode === 'manual') {
      this.vcmd = this.vman.slice();
      return;
    }
    if (this.mode === 'pi') {
      for (let i = 0; i < 2; i++) {
        const s = this.pi[i];
        const a = r[i] - y[i];
        const o = this.pairOf(i),
          l = this.vbias(i) + s.kc * (a + s.I / s.ti);
        if (!(l > PAR.vmax || l < 0) || (l > PAR.vmax && s.kc * a < 0) || (l < 0 && s.kc * a > 0)) s.I += a * mpcT;
        this.vcmd[o] = clamp(this.vbias(i) + s.kc * (a + s.I / s.ti), 0, PAR.vmax);
      }
      return;
    }
    if (this.mode === 'decoupled') {
      const r2 = inverse(this.lin.G0);
      const s = [0, 0];
      for (let i = 0; i < 2; i++) {
        const h = this.dec[i];
        const u = r[i] - y[i];
        s[i] = h.kc * (u + h.I / h.ti);
      }
      const a = this.ss.feasible ? this.ss.v : this.v;
      const o = [a[0] + r2[0][0] * s[0] + r2[0][1] * s[1], a[1] + r2[1][0] * s[0] + r2[1][1] * s[1]];
      const l = o.some((v) => v > PAR.vmax || v < 0);
      for (let i = 0; i < 2; i++) {
        if (!l) this.dec[i].I += (r[i] - y[i]) * mpcT;
      }
      this.vcmd = o.map((v) => clamp(v, 0, PAR.vmax));
      return;
    }
    if (this.mode === 'mpc') {
      if (!this.mpc) this.buildMPC();
      this.mpcT += mpcT;
      if (this.mpcT + 1e-9 < this.mpc.opt.Ts) return;
      this.mpcT = 0;
      this.vcmd = this.mpc.step([y[0], y[1]], r).map((v) => clamp(v, 0, PAR.vmax));
    }
  }
  step(dt) {
    const faults = this.faults;
    const fs = this.fs;
    if (faults[8]) {
      fs.drift += (0.1 / 60) * dt;
    } else {
      fs.drift = 0;
    }
    if (faults[6]) {
      fs.gdrift = Math.min(0.15, fs.gdrift + (0.15 / 900) * dt);
    } else {
      fs.gdrift = Math.max(0, fs.gdrift - (0.15 / 120) * dt);
    }
    if (faults[11]) for (let i = 0; i < 2; i++) fs.ou[i] += (-fs.ou[i] * dt) / 40 + Math.sqrt((2 * dt) / 40) * gauss(this.rng);
    for (let i = 0; i < 2; i++) this.gam[i] += (this.gamSet[i] - (i === 0 ? fs.gdrift : 0) - this.gam[i]) * Math.min(1, dt / 3);
    for (let i = 0; i < 2; i++) this.v[i] += (this.vcmd[i] - this.v[i]) * Math.min(1, dt / 0.8);
    this.integrate(dt);
    this.t += dt;
    this.measure(false);
    this.ctlT += dt;
    if (this.ctlT >= 1 - 1e-9) {
      this.control(this.ctlT);
      this.ctlT = 0;
    }
    for (const h of this.hooks) h(this, dt);
    if (Math.floor(this.t / 5) > Math.floor((this.t - dt) / 5)) this.alarms();
    this.record(false);
  }
  advance(seconds, h = 0.25) {
    const n = Math.max(1, Math.round(seconds / h));
    for (let i = 0; i < n; i++) this.step(seconds / n);
  }
  flows() {
    return this.deriv(this.h, this.v).flows;
  }
  record(e) {
    if (!(!e && this.t - this.histT < 1)) {
      this.histT = this.t;
      this.hist.push({
        t: this.t,
        y: this.y.slice(),
        h: this.h.slice(),
        v: this.v.slice(),
        r: this.r.slice(),
        g: this.gam.slice(),
        x: this.twin ? this.twin.snap() : null,
      });
      if (this.hist.length > 16000) this.hist.splice(0, 2000);
    }
  }
  alarms() {
    const A = [];
    const fn = (id) => !!this.alarmState[id];
    for (let i = 0; i < 4; i++) {
      if (this.y[i] > (fn('H' + i) ? 18.8 : 19.3))
        A.push({ id: 'H' + i, txt: `Tank ${i + 1} overflow risk ${this.y[i].toFixed(1)} cm`, sev: this.h[i] >= PAR.hmax - 0.01 ? 'bad' : 'warn' });
    }
    for (let i = 0; i < 2; i++) {
      if (this.y[i] < (fn('L' + i) ? 1.5 : 1)) A.push({ id: 'L' + i, txt: `Tank ${i + 1} nearly empty`, sev: 'warn' });
    }
    for (let i = 0; i < 2; i++) {
      if (this.mode !== 'manual' && (this.vcmd[i] >= PAR.vmax - 0.000001 || this.vcmd[i] <= 0.000001))
        A.push({ id: 'S' + i, txt: `Pump ${i + 1} saturated`, sev: 'warn' });
    }
    for (let i = 0; i < 2; i++) {
      if (Math.abs(this.y[i] - this.r[i]) > (fn('E' + i) ? 1 : 1.5) && this.mode !== 'manual')
        A.push({ id: 'E' + i, txt: `Level ${i + 1} off set-point ${(this.y[i] - this.r[i]).toFixed(1)} cm`, sev: 'warn' });
    }
    if (this.twin && this.twin.alarm) A.push({ id: 'R', txt: this.twin.alarm, sev: 'bad' });
    for (const a of A) {
      if (!this.alarmState[a.id]) this.log(`Alarm: ${a.txt}`, a.sev === 'bad' ? 'bad' : 'warn');
    }
    for (const id in this.alarmState) {
      if (!A.find((a) => a.id === id)) this.log(`Cleared: ${this.alarmState[id]}`, 'ok');
    }
    this.alarmState = Object.fromEntries(A.map((a) => [a.id, a.txt]));
    this.alarmList = A;
  }
  setSP(e, t) {
    this.log(`Set-point h${e + 1} ${this.r[e].toFixed(2)} → ${t.toFixed(2)} cm`, 'sp');
    this.r[e] = t;
    this.relin();
    if (this.mode === 'mpc') this.buildMPC();
    if (!this.ss.feasible) this.log('Warning: these set-points need pump voltages outside 0–10 V or overflow an upper tank', 'warn');
  }
  setGamma(e, t) {
    this.log(`Valve ${e + 1} split γ${e + 1} ${this.gamSet[e].toFixed(2)} → ${t.toFixed(2)}`, 'sp');
    this.gamSet[e] = t;
    this.gam[e] = t;
    this.relin();
    this.bumpless();
  }
  setMode(mode) {
    this.log(
      `Control mode → ${{ manual: 'manual', pi: 'decentralized PI', decoupled: 'decoupled PI', mpc: 'model predictive control' }[mode]}`,
      'sp',
    );
    if (mode === 'manual') this.vman = this.v.slice();
    this.mode = mode;
    this.relin();
    this.bumpless();
  }
  setPairing(pairing) {
    this.pairing = pairing;
    this.pi = this.defaultPI(pairing);
    this.log(`PI pairing → ${pairing === 'diag' ? 'h1↔v1, h2↔v2' : 'h1↔v2, h2↔v1'} (tuning reset)`, 'sp');
    this.bumpless();
  }
  setConfig(cfg) {
    const t = CONFIGS[cfg];
    this.cfg = cfg;
    this.k = t.k.slice();
    this.gamSet = t.gam.slice();
    this.gam = t.gam.slice();
    this.r = [t.h[0], t.h[1]];
    this.relin();
    this.pi = this.defaultPI(this.pairing);
    this.dec = this.defaultDec();
    this.log(`Configuration → ${t.name} (γ1 = ${t.gam[0]}, γ2 = ${t.gam[1]})`, 'sp');
    this.bumpless();
  }
  setFault(e, t) {
    this.faults[e] = t;
    this.log(`F${e} ${FAULTS[e - 1].name} — ${t ? 'ON' : 'off'}`, t ? 'warn' : 'info');
  }
  clone() {
    const q = Object.create(Rig.prototype);
    for (const [t, i] of Object.entries(this)) {
      if (t === 'hooks') {
        q.hooks = [];
      } else {
        if (t === 'twin') {
          q.twin = null;
        } else {
          if (t === 'rng') {
            q.rng = mulberry((Math.random() * 1000000000) | 0);
          } else {
            if (t === 'hist' || t === 'events') {
              q[t] = [];
            } else {
              if (t === 'mpc') {
                q.mpc = null;
              } else {
                q[t] = structuredClone(i);
              }
            }
          }
        }
      }
    }
    if (this.mode === 'mpc' && this.mpc)
      q.mpc = Object.assign(Object.create(MPC.prototype), this.mpc, { x: this.mpc.x.slice(), U: this.mpc.U.slice(), uPrev: this.mpc.uPrev.slice() });
    return q;
  }
}

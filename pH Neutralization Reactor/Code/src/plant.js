// pH neutralization digital twin · plant.js
// The "real" tank: RK4, charge balance, probe delay and lag, actuators, twelve faults, five controllers, interlock, cost, history.
import { mulberry, steadyFor, NOMINAL, PAR, PRICE, FAULTS, pHfrom, gauss, clamp, LIM, SLOPE_7, slopeAt, WaFrom, rk4 } from './model.js';
import { ekfInit, ekfPredict, ekfUpdate } from './estimator.js';
import { solveNMPC } from './nmpc.js';

export class Neutralizer {
  constructor() {
    this.hooks = [];
    this.reset();
  }
  reset() {
    this.t = 0;
    this.rng = mulberry(17);
    const e = steadyFor(NOMINAL.pH, NOMINAL.h);
    this.x = [e.h, e.Wa, e.Wb, 0];
    this.u = [e.q3, e.v];
    this.man = this.u.slice();
    this.vAct = e.v;
    this.pump = e.q3;
    this.sp = { pH: NOMINAL.pH, h: NOMINAL.h };
    this.feed = { q1: PAR.q1, q2: PAR.q2 };
    this.mode = 'pi';
    this.pi = { pH: { kc: 0.6, ti: 60 }, h: { kc: 0.04, ti: 120 }, inv: { kc: 25, ti: 80 } };
    this.mpcOpt = { Ts: 8, N: 16, blocks: [1, 2, 3, 4, 6], q: [1, 0.2], r: 0.3, iters: 8 };
    this.nmpc = null;
    this.price = { ...PRICE };
    this.faults = new Array(FAULTS.length + 1).fill(false);
    this.fs = { drift: 0, ou: 0, stuck: null };
    this.truth = { pK1: PAR.pK1, pK2: PAR.pK2, Wc1: 0 };
    this.pHq = new Array(60).fill(e.pH);
    this.pHe = e.pH;
    this.ekf = ekfInit(this.x);
    this.tripped = false;
    this.events = [];
    this.hist = [];
    this.histT = -1000000000;
    this.alarmState = {};
    this.alarmList = [];
    this.mpcT = 1000000000;
    this.ePrev = null;
    this.acc = { t: 0, off: 0, offV: 0, cost: 0 };
    this.relin();
    this.meas = this.measure(true);
    this.record(true);
  }
  log(msg, kind = 'info') {
    this.events.unshift({ t: this.t, msg, kind });
    if (this.events.length > 300) this.events.pop();
  }
  exTrue() {
    const faults = this.faults;
    const t = this.feed.q1 * (faults[7] ? 1.25 : 1),
      i = faults[1] ? 1.6 : this.feed.q2,
      r = PAR.Wa1 * (faults[2] ? 1.25 : 1) * (faults[10] ? 1 + (this.fs.amp ?? 0.15) * this.fs.ou : 1);
    return {
      q1: t,
      q2: i,
      Wa1: r,
      Wa3: PAR.Wa3 * (faults[3] ? 0.8 : 1),
      Wb3: PAR.Wb3 * (faults[3] ? 0.8 : 1) * (faults[11] ? 10 : 1),
      Wc1: this.truth.Wc1,
      k: { pK1: this.truth.pK1, pK2: this.truth.pK2 },
    };
  }
  exNom() {
    return { q1: this.meas ? this.meas.q1 : this.feed.q1, q2: this.feed.q2 };
  }
  actual() {
    return [this.pump, this.vAct];
  }
  pHtrue() {
    const k = this.exTrue().k;
    return pHfrom(this.x[1], this.x[2], this.x[3], k);
  }
  relin() {
    this.ss = steadyFor(this.sp.pH, this.sp.h, this.exNom());
  }
  measure(e) {
    const faults = this.faults;
    const fn = (a) => (e ? 0 : a * gauss(this.rng));
    const r = this.actual();
    const s = this.exTrue();
    return {
      pH: this.pHe + fn(0.01) + (faults[4] ? this.fs.drift : 0),
      h: this.x[0] + fn(0.04) + (faults[9] ? 2 : 0),
      q3: r[0] * (1 + fn(0.005)),
      q4: PAR.Cv * r[1] * Math.sqrt(Math.max(this.x[0], 0)) * (1 + fn(0.01)),
      q1: s.q1 * (1 + fn(0.005)),
    };
  }
  bumpless() {
    this.ePrev = null;
    this.nmpc = this.mode === 'nmpc' ? { opt: { ...this.mpcOpt }, U: null } : null;
    this.mpcT = 1000000000;
  }
  control(mpcT) {
    const meas = this.meas;
    if (this.tripped) {
      this.u = [0, 1];
      return;
    }
    if (this.mode === 'manual') {
      this.u = this.man.slice();
      return;
    }
    const i = meas.h - this.sp.h;
    const ePrev = this.ePrev || { h: i, p: 0 };
    const h = this.pi.h;
    let a = this.u[1];
    if (this.mode !== 'nmpc') a = clamp(a + h.kc * (i - ePrev.h) + ((h.kc * mpcT) / h.ti) * i, LIM.v[0], LIM.v[1]);
    let o = this.u[0];
    let l = 0;
    if (this.mode === 'pi' || this.mode === 'gs') {
      l = this.sp.pH - meas.pH;
      const c = this.pi.pH.kc * (this.mode === 'gs' ? clamp(SLOPE_7 / Math.max(0.0001, slopeAt(clamp(meas.pH, 2, 12))), 0.05, 25) : 1);
      o = o + c * ((this.ePrev ? l - ePrev.p : 0) + (mpcT / this.pi.pH.ti) * l);
      this.kcEff = c;
    } else if (this.mode === 'inv') {
      const c = Math.max(0, this.ekf.x[2]);
      const h = WaFrom(meas.pH, c);
      const u = WaFrom(this.sp.pH, c);
      l = h - u;
      this.waM = h;
      this.waS = u;
      o = o + this.pi.inv.kc * ((this.ePrev ? l - ePrev.p : 0) + (mpcT / this.pi.inv.ti) * l);
    } else if (this.mode === 'nmpc' && ((this.mpcT += mpcT), this.mpcT >= this.mpcOpt.Ts - 1e-9)) {
      this.mpcT = 0;
      const c = { ...this.exNom(), dL: this.ekf.x[3] };
      const h = steadyFor(this.sp.pH, this.sp.h, c);
      this.nmpc.uref = h.q3;
      this.nmpc.waRef = h.Wa;
      [o, a] = solveNMPC(this.nmpc, this.ekf.x, [this.sp.pH, this.sp.h], this.u, c);
    }
    this.ePrev = { h: i, p: l };
    this.u = [clamp(o, LIM.q3[0], LIM.q3[1]), clamp(a, LIM.v[0], LIM.v[1])];
  }
  step(a) {
    const faults = this.faults;
    this.fs.drift = faults[4] ? this.fs.drift + (0.6 / 3600) * a : 0;
    if (faults[10]) {
      this.fs.ou += (-this.fs.ou * a) / 120 + Math.sqrt((2 * a) / 120) * gauss(this.rng);
    } else {
      this.fs.ou = 0;
    }
    if (faults[6]) {
      if (this.fs.stuck == null) this.fs.stuck = this.pump;
      this.pump = this.fs.stuck;
    } else {
      this.fs.stuck = null;
      this.pump += (this.u[0] - this.pump) * Math.min(1, a / 2);
    }
    if (faults[8]) {
      if (Math.abs(this.u[1] - this.vAct) > 0.03) this.vAct = this.u[1];
    } else {
      this.vAct += (this.u[1] - this.vAct) * Math.min(1, a / 3);
    }
    const i = this.exTrue(),
      r = this.actual();
    this.x = rk4(this.x, r, a, i);
    this.x[0] = clamp(this.x[0], 0.2, LIM.hMax);
    for (let i = 2; i < 4; i++) this.x[i] = Math.max(0, this.x[i]);
    const s = this.pHtrue();
    this.pHnow = s;
    this.pHq.push(s);
    const a2 = 6 + (faults[12] ? 20 : 0);
    for (; this.pHq.length > 40;) this.pHq.shift();
    const o = this.pHq[Math.max(0, this.pHq.length - 1 - Math.round(a2 / a))],
      l = faults[5] ? 60 : 10;
    this.pHe += (o - this.pHe) * Math.min(1, a / l);
    this.t += a;
    this.meas = this.measure(false);
    const c = this.exNom();
    ekfPredict(this.ekf, [this.meas.q3, this.u[1]], a, c);
    ekfUpdate(
      this.ekf,
      [this.meas.h, this.meas.pH],
      [
        [0.01, 0],
        [0, 0.04],
      ],
    );
    this.control(a);
    const h = PAR.Cv * r[1] * Math.sqrt(this.x[0]),
      u = s < LIM.spec[0] || s > LIM.spec[1];
    this.acc.t += a;
    this.acc.off += u ? a : 0;
    this.acc.offV += u ? h * a : 0;
    this.acc.cost += (this.costRate() * a) / 3600;
    if (!this.tripped && this.x[0] > 28) {
      this.tripped = true;
      this.log('INTERLOCK: tank level above 28 cm — base pump stopped, outlet fully open', 'trip');
    }
    for (const h of this.hooks) h(this, a);
    if (Math.floor(this.t / 2) > Math.floor((this.t - a) / 2)) this.alarms();
    this.record(false);
  }
  advance(seconds, h = 1) {
    const n = Math.max(1, Math.round(seconds / h));
    for (let i = 0; i < n; i++) this.step(seconds / n);
  }
  costRate() {
    const price = this.price || PRICE;
    const t = this.actual();
    const pHnow = this.pHnow ?? 7;
    const r = PAR.Cv * t[1] * Math.sqrt(this.x[0]);
    return (
      t[0] * 3.6 * price.base + this.exTrue().q2 * 3.6 * price.buffer + (pHnow < LIM.spec[0] || pHnow > LIM.spec[1] ? r * 0.0036 * price.off : 0)
    );
  }
  record(e) {
    if (!(!e && this.t - this.histT < 2)) {
      this.histT = this.t;
      this.hist.push({
        t: this.t,
        x: this.x.slice(),
        pH: this.pHnow ?? this.pHtrue(),
        u: this.actual(),
        uc: this.u.slice(),
        m: { ...this.meas },
        ekf: this.ekf.x.slice(),
        sp: { ...this.sp },
        cost: this.costRate(),
        Wa1: this.exTrue().Wa1,
        q2: this.exTrue().q2,
        res: this.twin ? this.twin.snap() : null,
      });
      if (this.hist.length > 30000) this.hist.splice(0, 4000);
    }
  }
  alarms() {
    const A = [];
    const fn = (id) => !!this.alarmState[id];
    const meas = this.meas;
    if (this.tripped) A.push({ id: 'TRIP', txt: 'INTERLOCK TRIPPED', sev: 'bad' });
    if (meas.pH < LIM.spec[0] + (fn('PL') ? 0.05 : 0) || meas.pH > LIM.spec[1] - (fn('PH') ? 0.05 : 0))
      A.push({ id: meas.pH < 7 ? 'PL' : 'PH', txt: `Discharge pH ${meas.pH.toFixed(2)} out of spec`, sev: 'bad' });
    if (meas.h > LIM.hHi - (fn('LH') ? 0.3 : 0)) A.push({ id: 'LH', txt: `Level high ${meas.h.toFixed(1)} cm`, sev: 'warn' });
    if (meas.h < LIM.hLo + (fn('LL') ? 0.3 : 0)) A.push({ id: 'LL', txt: `Level low ${meas.h.toFixed(1)} cm`, sev: 'warn' });
    if (this.mode !== 'manual' && (this.u[0] >= LIM.q3[1] - 0.000001 || this.u[0] <= 0.000001))
      A.push({ id: 'Q3', txt: 'Base pump saturated', sev: 'warn' });
    if (this.mode !== 'manual' && Math.abs(meas.pH - this.sp.pH) > (fn('DEV') ? 0.3 : 0.5))
      A.push({ id: 'DEV', txt: `pH off SP ${(meas.pH - this.sp.pH).toFixed(2)}`, sev: 'warn' });
    if (Math.abs(this.ekf.x[3]) > (fn('DL') ? 4 : 6))
      A.push({ id: 'DL', txt: `EKF acid load ${this.ekf.x[3] > 0 ? '+' : ''}${this.ekf.x[3].toFixed(1)}`, sev: 'warn' });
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
    this.log(`Set-point ${e === 'pH' ? 'pH' : 'level'} ${this.sp[e].toFixed(2)} → ${t.toFixed(2)}`, 'sp');
    this.sp[e] = t;
    this.relin();
    if (!this.ss.feasible) this.log(`Warning: set-point infeasible — ${this.ss.reason}`, 'warn');
  }
  setMode(mode) {
    this.log(`Controller → ${MODE_NAMES[mode]}`, 'sp');
    if (mode === 'manual') this.man = this.u.slice();
    this.mode = mode;
    this.relin();
    this.bumpless();
  }
  setFault(e, t) {
    this.faults[e] = t;
    this.log(`F${e} ${FAULTS[e - 1].name} — ${t ? 'ON' : 'off'}`, t ? 'warn' : 'info');
  }
  resetTrip() {
    this.tripped = false;
    this.log('Interlock reset by operator', 'ok');
    this.bumpless();
  }
  clone() {
    const q = Object.create(Neutralizer.prototype);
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
              q[t] = structuredClone(i);
            }
          }
        }
      }
    }
    return q;
  }
}

export const MODE_NAMES = { manual: 'Manual', pi: 'PI on pH', gs: 'Gain-scheduled PI', inv: 'Reaction-invariant PI', nmpc: 'Nonlinear MPC' };

// Van de Vusse reactor digital twin · plant.js
// The "real" reactor: RK4 integration, sensors, delayed HPLC analyser, twelve faults, controllers, interlock, margin, history.
import { mulberry, NOMINAL, PAR, PRICE, FAULTS, steadyFor, steadyAt, gauss, LIM, clamp, rk4, rates } from './model.js';
import { ekfInit, ekfPredict, ekfUpdate } from './estimator.js';
import { buildLMPC, solveLMPC, solveNMPC } from './mpc.js';

export class Reactor {
  constructor() {
    this.hooks = [];
    this.reset();
  }
  reset() {
    this.t = 0;
    this.rng = mulberry(31);
    this.x = [NOMINAL.cA, NOMINAL.cB, NOMINAL.T, NOMINAL.TK];
    this.xp = [1.6, 0.27];
    this.u = [NOMINAL.D, NOMINAL.QK];
    this.uc = this.u.slice();
    this.man = this.u.slice();
    this.sp = { cB: NOMINAL.cB, T: NOMINAL.T };
    this.branch = 'high';
    this.feed = { cA0: PAR.cA0, T0: PAR.T0 };
    this.mode = 'pi';
    this.cbSrc = 'ekf';
    this.price = { ...PRICE };
    this.pi = { T: { kc: 400, ti: 0.05, I: 0 }, cB: { kc: 40, ti: 0.15, I: 0 } };
    this.mpcOpt = { Ts: 20, N: 30, blocks: [1, 2, 3, 4, 6, 14], q: [1, 0.3], r: 0.4, iters: 10 };
    this.lmpc = null;
    this.nmpc = null;
    this.faults = new Array(FAULTS.length + 1).fill(false);
    this.fs = { k1: 1, drift: 0, frozen: null, ou: 0 };
    this.truth = { kin: null };
    this.ekf = ekfInit(this.x);
    this.an = { cB: NOMINAL.cB, cA: NOMINAL.cA, last: 0, pend: null };
    this.tripped = false;
    this.events = [];
    this.hist = [];
    this.histT = -1000000000;
    this.alarmState = {};
    this.alarmList = [];
    this.ctlT = 0;
    this.mpcT = 0;
    this.ssCache = null;
    this.relin();
    this.meas = this.measure(true);
    this.bumpless();
    this.record(true);
  }
  log(msg, kind = 'info') {
    this.events.unshift({ t: this.t, msg, kind });
    if (this.events.length > 300) this.events.pop();
  }
  exTrue() {
    const faults = this.faults;
    const t = this.feed.cA0 * (faults[3] ? 4.4 / 5.1 : 1) + (faults[11] ? 0.25 * this.fs.ou : 0),
      i = this.feed.T0 + (faults[4] ? 8 : 0),
      r = {
        a1: this.fs.k1 * (this.truth.kin?.a1 ?? 1),
        a2: this.truth.kin?.a2 ?? 1,
        a3: this.truth.kin?.a3 ?? 1,
        e1: this.truth.kin?.e1 ?? 0,
        e2: this.truth.kin?.e2 ?? 0,
        e3: this.truth.kin?.e3 ?? 0,
      };
    return { cA0: t, T0: i, kwf: (faults[1] ? 0.65 : 1) * (faults[10] ? 0.4 : 1), Qx: faults[12] ? 1500 : 0, kin: r };
  }
  exNom() {
    return { cA0: this.feed.cA0, T0: this.feed.T0 };
  }
  actual() {
    const faults = this.faults;
    return [this.u[0] * (faults[5] ? 0.85 : 1), Math.max(this.u[1], faults[6] ? -2500 : -1000000000)];
  }
  relin() {
    this.ss = steadyFor(this.sp.cB, this.sp.T, this.branch, this.exNom());
    if (this.mode === 'mpc')
      this.lmpc = buildLMPC(this.ss.feasible ? this.ss : steadyAt(this.u[0], this.sp.T, this.exNom()), this.mpcOpt, this.exNom());
  }
  measure(e) {
    const faults = this.faults;
    const fn = (a) => (e ? 0 : a * gauss(this.rng));
    let r = this.x[2] + fn(0.05) + (faults[7] ? 1.5 : 0),
      s = this.x[3] + fn(0.05);
    if (faults[9]) {
      if (this.fs.frozen == null) this.fs.frozen = s;
      s = this.fs.frozen;
    } else {
      this.fs.frozen = null;
    }
    return { T: r, TK: s, F: this.actual()[0] * PAR.VR * (1 + fn(0.005)), QK: this.actual()[1] };
  }
  analyser() {
    if (this.t - this.an.last >= 0.03333333333333333 - 1e-9) {
      if (this.an.pend) {
        this.an.cB = this.an.pend[0];
        this.an.cA = this.an.pend[1];
        this.an.new = true;
      }
      this.an.pend = [this.x[1] + 0.008 * gauss(this.rng) + (this.faults[8] ? this.fs.drift : 0), this.x[0] + 0.01 * gauss(this.rng)];
      this.an.last = this.t;
    }
  }
  bumpless() {
    const pi = this.pi;
    pi.T.I = 0;
    pi.cB.I = 0;
    pi.T.u0 = this.u[1];
    pi.cB.u0 = this.u[0];
    this.nmpc = this.mode === 'nmpc' ? { opt: { ...this.mpcOpt, N: 24, blocks: [1, 2, 3, 6, 12], Ts: 20 }, U: null } : null;
    this.mpcT = 1000000000;
  }
  cbMeas() {
    return this.cbSrc === 'ekf' ? this.ekf.x[1] : this.an.cB;
  }
  control(mpcT) {
    if (this.tripped) {
      this.u = [0, LIM.QK[0]];
      return;
    }
    const meas = this.meas;
    if (this.mode === 'manual') {
      this.u = this.man.slice();
      return;
    }
    if (this.mode === 'pi') {
      const s = this.pi.T;
      const a = this.sp.T - meas.T;
      const a2 = s.u0 + s.kc * (a + s.I / s.ti);
      const o = clamp(a2, LIM.QK[0], LIM.QK[1]);
      if (a2 === o) s.I += a * mpcT;
      const h = this.pi.cB;
      const u = this.sp.cB - this.cbMeas();
      const h2 = this.branch === 'high' ? -1 : 1,
        u2 = h.u0 + h2 * h.kc * (u + h.I / h.ti);
      const d = clamp(u2, LIM.D[0], LIM.D[1]);
      if (u2 === d) h.I += u * mpcT;
      this.u = [d, o];
      return;
    }
    this.mpcT += mpcT;
    if (this.mpcT < this.mpcOpt.Ts / 3600 - 1e-9) return;
    this.mpcT = 0;
    const x = this.ekf.x;
    if (this.mode === 'mpc') {
      if (!this.lmpc) this.relin();
      this.u = solveLMPC(this.lmpc, [x[0], x[1], x[2], x[3]], [this.sp.cB, this.sp.T], this.u, x[4]).map((v, i) =>
        clamp(v, i ? LIM.QK[0] : LIM.D[0], i ? LIM.QK[1] : LIM.D[1]),
      );
    }
    if (this.mode === 'nmpc') {
      if (!this.nmpc) this.bumpless();
      this.nmpc.uref = this.ss.D;
      this.nmpc.xref = [this.ss.cA, this.ss.cB];
      this.u = solveNMPC(this.nmpc, x, x[4], [this.sp.cB, this.sp.T], this.u, this.exNom());
    }
  }
  step(dt) {
    const faults = this.faults;
    this.fs.k1 = faults[2] ? Math.max(0.75, this.fs.k1 - (0.25 / 3) * dt) : Math.min(1, this.fs.k1 + dt / 0.5);
    this.fs.drift = faults[8] ? this.fs.drift + 0.2 * dt : 0;
    if (faults[11]) this.fs.ou += (-this.fs.ou * dt) / 0.3 + Math.sqrt((2 * dt) / 0.3) * gauss(this.rng);
    const i = this.exTrue();
    const r = this.actual();
    const s = Math.max(1, Math.round(dt * 3600));
    const a = dt / s;
    for (let j = 0; j < s; j++) {
      this.x = rk4(this.x, r, a, i);
      this.x[0] = Math.max(0, this.x[0]);
      this.x[1] = Math.max(0, this.x[1]);
    }
    const o = rates(this.x[0], this.x[1], this.x[2], i.kin);
    this.xp[0] += dt * (-r[0] * this.xp[0] + o.r2);
    this.xp[1] += dt * (-r[0] * this.xp[1] + 0.5 * o.r3);
    this.t += dt;
    this.meas = this.measure(false);
    this.analyser();
    ekfPredict(this.ekf, [this.meas.F / PAR.VR, this.meas.QK], dt, this.exNom());
    ekfUpdate(
      this.ekf,
      [this.meas.T, this.meas.TK],
      [2, 3],
      [
        [0.0025 * 4, 0],
        [0, 0.0025 * 4],
      ],
    );
    if (this.an.new) {
      ekfUpdate(this.ekf, [this.an.cB], [1], [[0.0001]]);
      this.an.new = false;
    }
    if (!this.tripped && this.x[2] > LIM.Ttrip) {
      this.tripped = true;
      this.log(`INTERLOCK: reactor temperature ${this.x[2].toFixed(1)} \xB0C > ${LIM.Ttrip} \xB0C — feed stopped, full cooling`, 'trip');
    }
    this.ctlT += dt;
    if (this.ctlT >= 5 / 3600 - 1e-12) {
      this.control(this.ctlT);
      this.ctlT = 0;
    }
    for (const h of this.hooks) h(this, dt);
    if (Math.floor(this.t * 360) > Math.floor((this.t - dt) * 360)) this.alarms();
    this.record(false);
  }
  advance(seconds, h = 1 / 3600) {
    const n = Math.max(1, Math.round(seconds / h));
    for (let i = 0; i < n; i++) this.step(seconds / n);
  }
  econ() {
    const e = this.actual()[0],
      t = e * PAR.VR;
    const price = this.price || PRICE;
    return { prod: t * this.x[1], profit: t * (this.x[1] * price.B - this.feed.cA0 * price.A) - Math.abs(this.actual()[1]) * price.Q };
  }
  record(e) {
    if (!(!e && this.t - this.histT < 10 / 3600)) {
      this.histT = this.t;
      this.hist.push({
        t: this.t,
        x: this.x.slice(),
        xp: this.xp.slice(),
        u: this.actual(),
        uc: this.u.slice(),
        m: { ...this.meas },
        an: this.an.cB,
        ekf: this.ekf.x.slice(),
        sp: { ...this.sp },
        ec: this.econ(),
        cA0: this.exTrue().cA0,
        T0: this.exTrue().T0,
        res: this.twin ? this.twin.snap() : null,
      });
      if (this.hist.length > 20000) this.hist.splice(0, 2500);
    }
  }
  alarms() {
    const A = [];
    const fn = (id) => !!this.alarmState[id];
    const meas = this.meas;
    if (this.tripped) A.push({ id: 'TRIP', txt: 'INTERLOCK TRIPPED', sev: 'bad' });
    if (meas.T > (fn('HT') ? LIM.Tmax - 1 : LIM.Tmax))
      A.push({ id: 'HT', txt: `Reactor T ${meas.T.toFixed(1)} \xB0C > ${LIM.Tmax}`, sev: meas.T > 145 ? 'bad' : 'warn' });
    if (this.u[1] <= LIM.QK[0] + 1 || (this.faults[6] && this.u[1] <= -2500)) A.push({ id: 'QK', txt: 'Cooling saturated', sev: 'warn' });
    if (this.mode !== 'manual' && Math.abs(this.cbMeas() - this.sp.cB) > (fn('CB') ? 0.04 : 0.06))
      A.push({ id: 'CB', txt: `c_B off SP ${(this.cbMeas() - this.sp.cB).toFixed(3)}`, sev: 'warn' });
    if (Math.abs(this.ekf.x[4]) > (fn('DA') ? 0.2 : 0.3)) A.push({ id: 'DA', txt: `EKF Δc_A0 ${this.ekf.x[4].toFixed(2)}`, sev: 'warn' });
    if (Math.abs(this.ekf.x[5]) > (fn('DQ') ? 2 : 3)) A.push({ id: 'DQ', txt: `EKF ΔT₀ ${this.ekf.x[5].toFixed(1)} K`, sev: 'warn' });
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
    this.log(`Set-point ${e === 'cB' ? 'c_B' : 'T'} ${this.sp[e].toFixed(3)} → ${t.toFixed(3)}`, 'sp');
    this.sp[e] = t;
    this.relin();
    if (!this.ss.feasible) this.log(`Warning: ${this.ss.reason}`, 'warn');
  }
  setMode(mode) {
    this.log(`Controller → ${{ manual: 'manual', pi: 'PI (T ← Q̇K, c_B ← D)', mpc: 'linear MPC', nmpc: 'nonlinear MPC' }[mode]}`, 'sp');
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
    const q = Object.create(Reactor.prototype);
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

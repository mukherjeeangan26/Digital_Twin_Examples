// Wastewater treatment (BSM1) digital twin · plant.js
// The "real" plant: five reactors, ten-layer Takacs settler, sensors, twelve faults, aeration and nitrate control,
// energy and sludge production, history; and the EQI/OCI evaluation.
import { mulberry, PLANT, FAULTS, clamp, tssOf, PARTICULATE, SOLUBLE, asm1Rates, ASM, influentAt, effluentQuality, gauss, LIMITS } from './model.js';

export class BSM1Plant {
  constructor(e) {
    this.hooks = [];
    this.initState = e || null;
    this.reset();
  }
  reset() {
    const initState = this.initState;
    this.t = 0;
    this.rng = mulberry(777);
    this.Z = initState
      ? initState.Z.map((v) => v.slice())
      : Array.from({ length: 5 }, (_, i) => [30, 2.8, 1149, 82, 2552, 148, 449, i < 2 ? 0.01 : 1, i < 2 ? 5 : 10, i < 2 ? 7 : 2, 1, 5, 5]);
    this.X = initState ? initState.X.slice() : [12, 18, 30, 70, 360, 360, 360, 360, 360, 6400];
    this.S = initState ? initState.S.map((v) => v.slice()) : Array.from({ length: 10 }, () => [30, 1, 0.5, 10, 2, 0.7, 4.5]);
    this.KLa = PLANT.KLa0.slice();
    this.Qa = PLANT.Qa0;
    this.Qr = PLANT.Qr0;
    this.Qw = PLANT.Qw0;
    this.cmd = { KLa: PLANT.KLa0.slice(), Qa: PLANT.Qa0, Qr: PLANT.Qr0, Qw: PLANT.Qw0 };
    if (initState && initState.KLa5 != null) {
      this.KLa[4] = this.cmd.KLa[4] = initState.KLa5;
      this.Qa = this.cmd.Qa = initState.Qa;
    }
    this.inf = 'dry';
    this.table = null;
    this.tempMode = 'const';
    this.T = 15;
    this.strategy = 'pi';
    this.sp = { DO: 2, NO: 1, NH: 1 };
    this.ctl = {
      DO: { kc: 25, ti: 0.002, tt: 0.001, I: 0 },
      NO: { kc: 10000, ti: 0.025, tt: 0.015, I: 0 },
      NH: { kc: 1.2, ti: 0.04, I: 0, lo: 0.4, hi: 3 },
    };
    this.faults = new Array(FAULTS.length + 1).fill(false);
    this.fs = { drift: 0, bulk: 0, frozen: null };
    this.noise = true;
    this.ctlT = 0;
    this.ideal = false;
    this.delay = { NO: [], NH: [], eff: [] };
    this.events = [];
    this.hist = [];
    this.histT = -1000000000;
    this.alarmState = {};
    this.alarmList = [];
    this.tmp = new Float64Array(13);
    this.compute();
    this.meas = this.measure(true);
    this.ctl.DO.I = 0;
    this.ctl.NO.I = 0;
    this.bumpless();
    this.record(true);
  }
  log(msg, kind = 'info') {
    this.events.unshift({ t: this.t, msg, kind });
    if (this.events.length > 300) this.events.pop();
  }
  tempFactors() {
    const T = this.T;
    return { H: Math.pow(1.072, T - 15), A: Math.pow(1.103, T - 15), b: Math.pow(1.04, T - 15), h: Math.pow(1.04, T - 15) };
  }
  actual() {
    const faults = this.faults;
    const KLa = this.KLa.slice();
    if (faults[4]) KLa[4] *= 0.65;
    return {
      KLa,
      Qa: faults[11] ? Math.min(this.Qa, 0.2 * PLANT.QaMax) : this.Qa,
      Qr: faults[8] ? this.Qr * 0.4 : this.Qr,
      Qw: faults[9] ? 0 : this.Qw,
    };
  }
  settleV(e, t) {
    const i = 1 - 0.45 * this.fs.bulk;
    return clamp(PLANT.v0 * i * (Math.exp(-PLANT.rh * (e - t)) - Math.exp(-PLANT.rp * (e - t))), 0, PLANT.v0p * i);
  }
  deriv(e, t, i) {
    const r = PLANT;
    const act = this.act;
    const infNow = this.infNow;
    const tfNow = this.tfNow,
      l = e.Z[4];
    const c = tssOf(l);
    const h = e.X[9],
      u = PARTICULATE.map((v) => (c > 0.000001 ? l[v] / c : 0)),
      d = new Array(13).fill(0);
    SOLUBLE.forEach((v, i) => (d[v] = e.S[9][i]));
    PARTICULATE.forEach((v, i) => (d[v] = u[i] * h));
    const f = infNow.Q + act.Qa + act.Qr;
    const arr = new Array(13);
    for (let i = 0; i < 13; i++) arr[i] = (infNow.Q * infNow.Z[i] + act.Qa * l[i] + act.Qr * d[i]) / f;
    const tmp = this.tmp;
    for (let i = 0; i < 5; i++) {
      const I = e.Z[i];
      const k = i === 0 ? arr : e.Z[i - 1],
        B = r.V[i];
      asm1Rates(I, tfNow, tmp);
      const H = t.Z[i];
      for (let i = 0; i < 13; i++) H[i] = (f * (k[i] - I[i])) / B + tmp[i];
      H[7] += act.KLa[i] * (ASM.SOsat - I[7]);
    }
    const g = infNow.Q + act.Qr;
    const p = act.Qr + act.Qw;
    const _ = g - p,
      w = r.zs / r.nL;
    const M = _ / r.A;
    const z = p / r.A;
    const feedL = r.feedL;
    const recs = e.X;
    const m = r.nL;
    const R = r.fns * c,
      T = recs.map((rec) => this.settleV(rec, R));
    const grad = new Array(m).fill(0);
    for (let i = 0; i < m - 1; i++) {
      if (i < feedL) {
        grad[i] = recs[i + 1] <= r.Xt ? T[i] * recs[i] : Math.min(T[i] * recs[i], T[i + 1] * recs[i + 1]);
      } else {
        grad[i] = Math.min(T[i] * recs[i], T[i + 1] * recs[i + 1]);
      }
    }
    for (let i = 0; i < m; i++) {
      let I;
      if (i < feedL) {
        I = (i === 0 ? 0 : grad[i - 1]) - grad[i] + M * (recs[i + 1] - recs[i]);
      } else {
        if (i === feedL) {
          I = (g * c) / r.A + grad[i - 1] - grad[i] - (M + z) * recs[i];
        } else {
          I = grad[i - 1] - (i === m - 1 ? 0 : grad[i]) + z * (recs[i - 1] - recs[i]);
        }
      }
      t.X[i] = I / w;
    }
    for (let i = 0; i < SOLUBLE.length; i++) {
      const I = l[SOLUBLE[i]];
      for (let j = 0; j < m; j++) {
        const S = e.S;
        let H;
        if (j < feedL) {
          H = M * (S[j + 1][i] - S[j][i]);
        } else {
          if (j === feedL) {
            H = (g * I) / r.A - (M + z) * S[j][i];
          } else {
            H = z * (S[j - 1][i] - S[j][i]);
          }
        }
        t.S[j][i] = H / w;
      }
    }
  }
  newState() {
    return {
      Z: Array.from({ length: 5 }, () => new Array(13).fill(0)),
      X: new Array(10).fill(0),
      S: Array.from({ length: 10 }, () => new Array(7).fill(0)),
    };
  }
  axpy(e, t, i, r) {
    for (let j = 0; j < 5; j++) for (let k = 0; k < 13; k++) r.Z[j][k] = e.Z[j][k] + i * t.Z[j][k];
    for (let j = 0; j < 10; j++) {
      r.X[j] = Math.max(0, e.X[j] + i * t.X[j]);
      for (let k = 0; k < 7; k++) r.S[j][k] = e.S[j][k] + i * t.S[j][k];
    }
    return r;
  }
  integrate(e) {
    if (!this._k) this._k = [this.newState(), this.newState(), this.newState(), this.newState(), this.newState()];
    const [t, i, r, s, a] = this._k;
    const o = { Z: this.Z, X: this.X, S: this.S };
    this.deriv(o, t);
    this.deriv(this.axpy(o, t, e / 2, a), i);
    this.deriv(this.axpy(o, i, e / 2, a), r);
    this.deriv(this.axpy(o, r, e, a), s);
    for (let j = 0; j < 5; j++)
      for (let k = 0; k < 13; k++) this.Z[j][k] = Math.max(0, this.Z[j][k] + (e / 6) * (t.Z[j][k] + 2 * i.Z[j][k] + 2 * r.Z[j][k] + s.Z[j][k]));
    for (let j = 0; j < 10; j++) {
      this.X[j] = Math.max(0, this.X[j] + (e / 6) * (t.X[j] + 2 * i.X[j] + 2 * r.X[j] + s.X[j]));
      for (let k = 0; k < 7; k++) this.S[j][k] = Math.max(0, this.S[j][k] + (e / 6) * (t.S[j][k] + 2 * i.S[j][k] + 2 * r.S[j][k] + s.S[j][k]));
    }
  }
  compute() {
    const e = influentAt(this.inf, this.t, this.table);
    if (this.faults[10] && !this.ideal) {
      e.Z = e.Z.slice();
      for (const c of [9, 10, 11]) e.Z[c] *= 1.6;
    }
    this.infNow = e;
    this.act = this.actual();
    this.tfNow = this.ideal
      ? this.thetaA
        ? { H: 1, A: Math.pow(this.thetaA, this.T - 15), b: 1, h: 1 }
        : { H: 1, A: 1, b: 1, h: 1 }
      : this.tempFactors();
    if (!this.ideal && this.faults[6]) this.tfNow = { ...this.tfNow, A: this.tfNow.A * 0.5 };
    const t = this.Z[4];
    const i = tssOf(t);
    const r = PARTICULATE.map((v) => (i > 0.000001 ? t[v] / i : 0));
    const s = new Array(13).fill(0);
    SOLUBLE.forEach((v, i) => (s[v] = this.S[0][i]));
    PARTICULATE.forEach((v, i) => (s[v] = r[i] * this.X[0]));
    const a = new Array(13).fill(0);
    SOLUBLE.forEach((v, i) => (a[v] = this.S[9][i]));
    PARTICULATE.forEach((v, i) => (a[v] = r[i] * this.X[9]));
    this.Ze = s;
    this.Zu = a;
    const o = e.Q + this.act.Qr;
    const l = this.act.Qr + this.act.Qw;
    this.flows = { Q0: e.Q, Qa: this.act.Qa, Qr: this.act.Qr, Qw: this.act.Qw, Q1: e.Q + this.act.Qa + this.act.Qr, Qf: o, Qu: l, Qe: o - l };
    this.eff = effluentQuality(s);
  }
  measure(e) {
    const faults = this.faults;
    const fn = (o) => (e || !this.noise ? 0 : o * gauss(this.rng));
    let r = this.Z[4][7] + fn(0.02);
    if (faults[1]) r += 0.5;
    if (faults[2]) r += this.fs.drift;
    let s = this.Z[1][8] * (faults[3] ? 0.7 : 1) + fn(0.03),
      a = this.Z[4][9] + fn(0.03);
    if (faults[12]) {
      if (this.fs.frozen == null) this.fs.frozen = a;
      a = this.fs.frozen;
    } else {
      this.fs.frozen = null;
    }
    return {
      DO: [0, 0, this.Z[2][7] + fn(0.02), this.Z[3][7] + fn(0.02), Math.max(0, r)],
      NO2: Math.max(0, s),
      NH5: Math.max(0, a),
      TSS5: tssOf(this.Z[4]) + fn(20),
      Q0: this.infNow.Q * (1 + fn(0.01)),
      effNH: this.eff.SNH + fn(0.03),
      effTSS: this.eff.TSS + fn(0.3),
      effNO: this.eff.SNO + fn(0.05),
    };
  }
  delayed(e, t, i) {
    const r = this.delay[e];
    for (r.push([this.t, t]); r.length > 2 && r[1][0] <= this.t - i;) r.shift();
    return r[0][1];
  }
  bumpless() {
    const ctl = this.ctl;
    ctl.DO.I = ((this.cmd.KLa[4] - 84) / ctl.DO.kc) * ctl.DO.ti;
    ctl.NO.I = ((this.cmd.Qa - PLANT.Qa0) / ctl.NO.kc) * ctl.NO.ti;
    if (this.strategy === 'abac') ctl.NH.I = ((this.sp.DO - 1.5) / ctl.NH.kc) * ctl.NH.ti;
  }
  control(e) {
    const meas = this.meas;
    const ctl = this.ctl;
    const strategy = this.strategy;
    if (strategy === 'open') {
      this.KLa = this.cmd.KLa.slice();
      this.Qa = this.cmd.Qa;
      this.Qr = this.cmd.Qr;
      this.Qw = this.cmd.Qw;
      return;
    }
    const s = this.delayed('NO', meas.NO2, 10 / 1440),
      a = this.delayed('NH', meas.NH5, 10 / 1440);
    if (strategy === 'abac') {
      const o = a - this.sp.NH;
      const l = 1.5 + ctl.NH.kc * (o + ctl.NH.I / ctl.NH.ti);
      const c = clamp(l, ctl.NH.lo, ctl.NH.hi);
      if (l === c || Math.sign(o) !== Math.sign(l - c)) ctl.NH.I += o * e;
      this.spDO = c;
    } else {
      this.spDO = this.sp.DO;
    }
    {
      const o = this.spDO - meas.DO[4];
      const l = 84 + ctl.DO.kc * (o + ctl.DO.I / ctl.DO.ti);
      const c = this.faults[5] ? 110 : PLANT.KLaMax,
        h = clamp(l, 0, c);
      ctl.DO.I += (o + ((h - l) * ctl.DO.ti) / (ctl.DO.kc * ctl.DO.tt)) * e;
      this.KLa[4] = h;
      this.cmd.KLa[4] = h;
    }
    {
      const o = this.sp.NO - s;
      const l = PLANT.Qa0 + ctl.NO.kc * (o + ctl.NO.I / ctl.NO.ti);
      const c = clamp(l, 0, PLANT.QaMax);
      ctl.NO.I += (o + ((c - l) * ctl.NO.ti) / (ctl.NO.kc * ctl.NO.tt)) * e;
      this.Qa = c;
      this.cmd.Qa = c;
    }
    this.KLa[2] = this.cmd.KLa[2];
    this.KLa[3] = this.cmd.KLa[3];
    this.Qr = this.cmd.Qr;
    this.Qw = this.cmd.Qw;
  }
  temperature() {
    return this.tempMode === 'const'
      ? 15
      : this.tempMode === 'cold'
        ? 11 + 0.6 * Math.sin(2 * Math.PI * ((this.t % 1) - 0.3))
        : 15 + 3.5 * Math.sin((2 * Math.PI * this.t) / 9) + 0.8 * Math.sin(2 * Math.PI * ((this.t % 1) - 0.3));
  }
  step(dt) {
    const faults = this.faults;
    if (faults[2]) {
      this.fs.drift += 0.4 * dt;
    } else {
      this.fs.drift = 0;
    }
    this.fs.bulk = faults[7] ? Math.min(1, this.fs.bulk + dt / 1.5) : Math.max(0, this.fs.bulk - dt / 1.5);
    this.T = this.ideal ? (this.Tdrv ?? 15) : this.temperature();
    this.compute();
    this.integrate(dt);
    this.t += dt;
    this.compute();
    this.meas = this.measure(false);
    this.ctlT += dt;
    if (this.ctlT >= 1 / 1440 - 1e-12) {
      this.control(this.ctlT);
      this.ctlT = 0;
    }
    for (const h of this.hooks) h(this, dt);
    if (Math.floor(this.t * 288) > Math.floor((this.t - dt) * 288)) this.alarms();
    this.record(false);
  }
  advance(seconds, h = 15 / 86400) {
    const n = Math.max(1, Math.round(seconds / h));
    for (let i = 0; i < n; i++) this.step(seconds / n);
  }
  energy() {
    const act = this.act;
    const V = PLANT.V;
    const i = (ASM.SOsat / (1.8 * 1000)) * act.KLa.reduce((acc, v, i) => acc + V[i] * v, 0),
      r = 0.004 * act.Qa + 0.008 * act.Qr + 0.05 * act.Qw,
      s = 24 * 0.005 * act.KLa.reduce((acc, v, i) => acc + (v < 20 ? V[i] : 0), 0);
    return { AE: i, PE: r, ME: s };
  }
  record(e) {
    if (!e && this.t - this.histT < 5 / 1440) return;
    this.histT = this.t;
    const eff = this.eff;
    const i = this.energy();
    const meas = this.meas,
      s = ((2 * eff.TSS + 1 * eff.COD + 30 * eff.SNKj + 10 * eff.SNO + 2 * eff.BOD5) * this.flows.Qe) / 1000,
      a = (tssOf(this.Zu) * this.flows.Qw) / 1000;
    this.hist.push({
      t: this.t,
      e: { ...eff },
      m: meas,
      Q0: this.infNow.Q,
      infNH: this.infNow.Z[9],
      KLa: this.act.KLa.slice(),
      Qa: this.act.Qa,
      Qr: this.act.Qr,
      Qw: this.act.Qw,
      SO: this.Z.map((v) => v[7]),
      SNO2: this.Z[1][8],
      SNH5: this.Z[4][9],
      TSS5: tssOf(this.Z[4]),
      T: this.T,
      spDO: this.spDO ?? this.sp.DO,
      EQrate: s,
      AE: i.AE,
      PE: i.PE,
      ME: i.ME,
      SPrate: a,
      blanket: this.blanket(),
      x: this.twin ? this.twin.snap() : null,
    });
    if (this.hist.length > 12000) this.hist.splice(0, 1500);
  }
  blanket() {
    let e = PLANT.zs / PLANT.nL,
      t = 0;
    for (let i = 0; i < 10; i++) {
      if (this.X[i] > 2500) {
        t = (10 - i) * e;
        break;
      }
    }
    return t;
  }
  alarms() {
    const A = [];
    const eff = this.eff;
    const fn = (id) => !!this.alarmState[id],
      fn2 = (id, a, o, l) => {
        if (a > (fn(id) ? 0.95 * o : o)) A.push({ id, txt: `${l} ${a.toFixed(1)} > ${o}`, sev: a > 1.3 * o ? 'bad' : 'warn' });
      };
    fn2('NH', eff.SNH, LIMITS.SNH, 'Effluent NH₄');
    fn2('N', eff.Ntot, LIMITS.Ntot, 'Effluent N_tot');
    fn2('TSS', eff.TSS, LIMITS.TSS, 'Effluent TSS');
    fn2('COD', eff.COD, LIMITS.COD, 'Effluent COD');
    fn2('BOD', eff.BOD5, LIMITS.BOD5, 'Effluent BOD₅');
    if (this.strategy !== 'open' && this.KLa[4] >= (this.faults[5] ? 110 : PLANT.KLaMax) - 0.5)
      A.push({ id: 'KL', txt: 'Aeration saturated (K_La5 at max)', sev: 'warn' });
    if (this.blanket() > 2.6)
      A.push({ id: 'BL', txt: `Sludge blanket high (${this.blanket().toFixed(1)} m)`, sev: this.blanket() > 3.2 ? 'bad' : 'warn' });
    if (this.meas.DO[4] < 0.3 && this.strategy !== 'open') A.push({ id: 'DO', txt: 'Low DO in tank 5', sev: 'warn' });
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
  setStrategy(strategy) {
    this.strategy = strategy;
    this.log(
      `Control strategy → ${{ open: 'open loop (fixed K_La, Q_a)', pi: 'BSM1 default (DO + nitrate PI)', abac: 'ammonium-based aeration control' }[strategy]}`,
      'sp',
    );
    if (strategy === 'open') {
      this.cmd.KLa = this.KLa.slice();
      this.cmd.Qa = this.Qa;
    }
    this.bumpless();
  }
  setFault(e, t) {
    this.faults[e] = t;
    this.log(`F${e} ${FAULTS[e - 1].name} — ${t ? 'ON' : 'off'}`, t ? 'warn' : 'info');
  }
  clone() {
    const q = Object.create(BSM1Plant.prototype);
    for (const [t, i] of Object.entries(this)) {
      if (t === 'hooks') {
        q.hooks = [];
      } else if (t === 'twin') {
        q.twin = null;
      } else {
        if (t === '_k') continue;
        if (t === 'rng') {
          q.rng = mulberry((Math.random() * 1000000000) | 0);
        } else {
          if (t === 'hist' || t === 'events') {
            q[t] = [];
          } else {
            if (t === 'table' || t === 'initState') {
              q[t] = i;
            } else {
              if (t === 'tmp') {
                q.tmp = new Float64Array(13);
              } else {
                q[t] = structuredClone(i);
              }
            }
          }
        }
      }
    }
    return q;
  }
  snapshot() {
    return { Z: this.Z.map((v) => v.slice()), X: this.X.slice(), S: this.S.map((v) => v.slice()), KLa5: this.KLa[4], Qa: this.Qa };
  }
}

// EQI, OCI and its components, and limit violations between t0 and t1
export function evaluate(hist, t0, t1) {
  const win = hist.filter((v) => v.t >= t0 - 1e-9 && v.t <= t1 + 1e-9);
  if (win.length < 3) return null;
  const T = win.at(-1).t - win[0].t;
  let eq = 0;
  let ae = 0;
  let pe = 0;
  let me = 0;
  let sp = 0;
  const viol = { Ntot: 0, COD: 0, SNH: 0, TSS: 0, BOD5: 0 };
  const mean = { SNH: 0, Ntot: 0, COD: 0, TSS: 0, BOD5: 0, SNO: 0 };
  for (let i = 1; i < win.length; i++) {
    const B = win[i - 1];
    const y = win[i].t - B.t;
    eq += B.EQrate * y;
    ae += B.AE * y;
    pe += B.PE * y;
    me += B.ME * y;
    sp += B.SPrate * y;
    for (const g in viol) {
      if (B.e[g] > LIMITS[g]) viol[g] += y;
    }
    for (const g in mean) mean[g] += B.e[g] * y;
  }
  const out = { T, EQI: eq / T, AE: ae / T, PE: pe / T, ME: me / T, SP: sp / T };
  out.OCI = out.AE + out.PE + 5 * out.SP + out.ME;
  for (const f in viol) viol[f] = (100 * viol[f]) / T;
  for (const f in mean) mean[f] /= T;
  out.viol = viol;
  out.mean = mean;
  return out;
}

export const RESIDUALS = [
  ['DO tank 5', (n) => n.DO[4], (n) => n.Z[4][7], 0.25],
  ['NO₃ tank 2', (n) => n.NO2, (n) => n.Z[1][8], 0.5],
  ['NH₄ tank 5', (n) => n.NH5, (n) => n.Z[4][9], 0.6],
  ['TSS tank 5', (n) => n.TSS5, (n) => 0.75 * (n.Z[4][2] + n.Z[4][3] + n.Z[4][4] + n.Z[4][5] + n.Z[4][6]), 150],
  ['Effluent NH₄', (n) => n.effNH, (n) => n.eff.SNH, 0.6],
  ['Effluent TSS', (n) => n.effTSS, (n) => n.eff.TSS, 2],
];

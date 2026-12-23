// Fed-batch penicillin digital twin · plant.js
// The "real" fermenter: RK4, recipe and feedback feeding strategies, temperature and pH loops, discharges, faults, margin, batch library.
import { kinetics, RECIPE, LIM, PRICE, mulberry, gauss, PAR, FAULTS, balances, interpolate, clamp, rk4 } from './model.js';
import { ekfInit, ekfPredict, ekfUpdate } from './estimator.js';

export const ourOutput = (meas) => (z) => [kinetics(z[0], z[1], z[3], meas.T, meas.pH, meas.DO, { mu: z[4], qp: z[5] }).our],
  MODE_NAMES = {
    recipe: 'Recipe (sequential batch control)',
    dostat: 'DO-stat sugar feeding',
    mu: 'Specific-growth-rate control (soft sensor)',
    sctrl: 'Sugar concentration control (at-line Raman)',
    opt: 'Optimized recipe (from Labs)',
  };
export class Fermenter {
  constructor(seed = 1) {
    this.hooks = [];
    this.batches = [];
    this.seed = seed;
    this.opts();
    this.newBatch(seed);
  }
  opts() {
    this.mode = 'recipe';
    this.recipe = structuredClone(RECIPE);
    this.scale = { Fs: 1, Fpaa: 1, Fg: 1, N: 1, Pg: 1 };
    this.tEnd = LIM.tEnd;
    this.sp = { T: 25, pH: 6.5, DO: 35, S: 0.03, PAA: 1.2, muX: 0.04, muP: 0.008, Xt: 25 };
    this.doGuard = true;
    this.paaCtl = false;
    this.pi = { T: { kc: 30000, ti: 0.5 }, pH: { kc: 60, ti: 0.4 }, DO: { kc: 1.2, ti: 4 }, S: { kc: 150, ti: 3 } };
    this.optRecipe = null;
    this.price = { ...PRICE };
    this.truth = { k: {} };
    this.var = true;
  }
  newBatch(e) {
    this.seed = e ?? this.seed + 1;
    const t = mulberry(this.seed * 7919),
      i = this.var ? 1 : 0;
    const fn = () => gauss(t);
    this.bv = {
      X0: 0.5 * (1 + 0.1 * fn() * i),
      S0: 1 * (1 + 0.1 * fn() * i),
      PAA0: 1.4 * (1 + 0.05 * fn() * i),
      mu: 1 + 0.04 * fn() * i,
      qp: 1 + 0.06 * fn() * i,
      Sf: 1 + 0.015 * fn() * i,
      kla: 1 + 0.05 * fn() * i,
      Tcw: PAR.Tcw + 0.8 * fn() * i,
    };
    this.rng = mulberry(this.seed * 104729 + 3);
    this.t = 0;
    this.done = false;
    this.x = [this.bv.X0, this.bv.S0, 0, this.bv.PAA0, PAR.V0, 25, 6.5, 0];
    this.u = { Fs: 8, Fpaa: 3, Fg: 30, N: 100, Pg: 0.6, Fc: 20000, Fb: 5, Fa: 0, Fw: 0, Fdis: 0 };
    this.ua = { ...this.u };
    this.faults = new Array(FAULTS.length + 1).fill(false);
    this.fs = { phd: 0, dom: 30 };
    this.ctl = { T: { I: 0 }, pH: { I: 0 }, DO: { I: 0 }, S: { I: 0 } };
    this.dis = { on: false, left: 0, n: 0 };
    this.acc = { Pharv: 0, sugar: 0, paa: 0, energy: 0, cool: 0, Vdis: 0 };
    this.ekf = ekfInit(this.x);
    this.ekfT = 0;
    this.off = { t: -1000000000, X: null, P: null, PAA: null };
    this.ram = { t: -1, S: this.bv.S0 };
    this.events = [];
    this.hist = [];
    this.histT = -1000000000;
    this.alarmState = {};
    this.alarmList = [];
    this.tripped = false;
    this.aux = balances(this.x, this.u, 0, this.exTrue()).aux;
    this.meas = this.measure(true);
    this.record(true);
  }
  log(msg, kind = 'info') {
    this.events.unshift({ t: this.t, msg, kind });
    if (this.events.length > 300) this.events.pop();
  }
  exTrue() {
    const faults = this.faults;
    const bv = this.bv;
    const k = this.truth.k || {};
    return {
      k: { mu: bv.mu * (k.mu ?? 1), qp: bv.qp * (faults[11] ? 0.75 : 1) * (k.qp ?? 1), age: k.age, KI: k.KI, paaTox: k.paaTox },
      Sf: PAR.Sf * bv.Sf * (faults[12] ? 0.85 : 1),
      Tcw: bv.Tcw + (faults[5] ? 7 : 0),
      kla: bv.kla,
    };
  }
  exNom() {
    return { k: {}, Sf: PAR.Sf, Tcw: PAR.Tcw, kla: 1 };
  }
  recipeAt(e, t) {
    const i = this.mode === 'opt' && this.optRecipe?.[e] ? this.optRecipe[e] : this.recipe[e];
    return interpolate(i, t) * (this.scale[e] ?? 1);
  }
  actual() {
    const faults = this.faults;
    const u = this.u;
    return {
      ...u,
      Fs: u.Fs * (faults[3] ? 0.75 : 1),
      Fpaa: faults[9] ? 0 : u.Fpaa,
      Fg: u.Fg * (faults[1] ? 0.6 : 1),
      N: u.N * (faults[10] ? 0.7 : 1),
      Pg: faults[2] ? 0.2 : u.Pg,
    };
  }
  measure(e) {
    const faults = this.faults;
    const fn = (a) => (e ? 0 : a * gauss(this.rng));
    const aux = this.aux;
    const s = this.actual(),
      x = this.x;
    const o = (s.Fg * 60) / 22.4;
    const l = (aux.our * x[4]) / 1000;
    const c = (aux.cer * x[4]) / 1000;
    const h = o - l + c;
    return {
      T: x[5] + fn(0.03) + (faults[4] ? 1.5 : 0),
      pH: x[6] + fn(0.01) + (faults[6] ? this.fs.phd : 0),
      DO: this.fs.dom + fn(0.4),
      V: x[4] + fn(0.05),
      O2: (100 * (0.2095 * o - l)) / h,
      CO2: (100 * (0.0004 * o + c)) / h,
      OUR: aux.our * (1 + fn(0.02)),
      CER: aux.cer * (1 + fn(0.02)),
      Fs: this.u.Fs,
      Fpaa: this.u.Fpaa,
      Fg: this.u.Fg,
      N: this.u.N,
      Pg: this.u.Pg,
    };
  }
  control(e) {
    const meas = this.meas;
    const t = this.t;
    const ctl = this.ctl;
    const pi = this.pi;
    const u = this.u;
    for (const c of ['Fpaa', 'Fg', 'N', 'Pg']) u[c] = this.recipeAt(c, t);
    if (this.paaCtl && t > 10) u.Fpaa = clamp(u.Fpaa * (1 + (1.5 * (this.sp.PAA - this.ekf.x[3])) / this.sp.PAA), LIM.Fpaa[0], LIM.Fpaa[1]);
    {
      const c = meas.T - this.sp.T;
      const T = pi.T;
      const u2 = T.kc * (c + ctl.T.I / T.ti);
      const d = clamp(10000 + u2, LIM.Fc[0], LIM.Fc[1]);
      if (d === 10000 + u2) ctl.T.I += c * e;
      u.Fc = d;
    }
    {
      const c = this.sp.pH - meas.pH;
      const pH = pi.pH;
      const u2 = pH.kc * (c + ctl.pH.I / pH.ti);
      if (u2 > -LIM.Fa[1] && u2 < LIM.Fb[1]) ctl.pH.I += c * e;
      u.Fb = clamp(u2, 0, LIM.Fb[1]);
      u.Fa = clamp(-u2 - 2, 0, LIM.Fa[1]);
    }
    const o = this.recipeAt('Fs', t);
    let l = o;
    if (this.mode === 'dostat' && t > 30) {
      const c = meas.DO - this.sp.DO;
      const DO = pi.DO;
      const u = o * (1 + (DO.kc * (c + ctl.DO.I / DO.ti)) / 100);
      const d = clamp(u, LIM.Fs[0], LIM.Fs[1]);
      if (d === u) ctl.DO.I += c * e;
      l = d;
    }
    if (this.mode === 'mu') {
      const x = this.ekf.x;
      const h = x[0] < this.sp.Xt && t < 80,
        u = h ? this.sp.muX : this.sp.muP,
        d = u / PAR.Yxs + 0.008 / PAR.Yps + PAR.ms;
      l = t < 15 ? o : clamp((d * x[0] * this.meas.V * 1000) / PAR.Sf, LIM.Fs[0], LIM.Fs[1]);
    }
    if (this.mode === 'sctrl' && t > 60) {
      const c = this.sp.S - this.ram.S;
      const S = pi.S;
      const u = o + S.kc * (c + ctl.S.I / S.ti);
      const d = clamp(u, LIM.Fs[0], LIM.Fs[1]);
      if (d === u) ctl.S.I += c * e;
      l = d;
    }
    if (this.doGuard && this.mode !== 'recipe' && this.mode !== 'opt' && meas.DO < LIM.DOcrit + 5) l *= Math.max(0.3, meas.DO / (LIM.DOcrit + 5));
    u.Fs = l;
    if (!this.dis.on && this.x[4] > PAR.Vdis) {
      this.dis = { on: true, left: 5, n: this.dis.n + 1 };
      this.log(`Broth discharge #${this.dis.n} started (5 m\xB3)`, 'info');
    }
    u.Fdis = this.dis.on ? 10000 : 0;
    if (this.ovr)
      for (const c in this.ovr) {
        if (this.ovr[c] != null) u[c] = this.ovr[c];
      }
  }
  step(dt) {
    if (this.done) return;
    const faults = this.faults;
    this.fs.phd = faults[6] ? this.fs.phd - (0.2 / 24) * dt : 0;
    if (faults[8] && this.x[7] <= 0) this.x[7] = 0.02;
    const i = this.exTrue();
    const r = this.actual();
    this.x = rk4(this.x, r, dt, this.t, i);
    const s = balances(this.x, r, this.t, i);
    this.aux = s.aux;
    if (this.dis.on) {
      const o = Math.min(this.dis.left, (r.Fdis / 1000) * dt);
      this.dis.left -= o;
      this.acc.Pharv += this.x[2] * o;
      this.acc.Vdis += o;
      if (this.dis.left <= 1e-9) this.dis.on = false;
    }
    const a = faults[7] ? 1 : 0.05;
    this.fs.dom += (this.aux.DO * (faults[7] ? 1.25 : 1) - this.fs.dom) * Math.min(1, dt / a);
    this.acc.sugar += ((r.Fs * i.Sf) / 1000) * dt;
    this.acc.paa += ((r.Fpaa * PAR.Cpaa) / 1000) * dt;
    this.acc.energy += (this.aux.Pag + 0.9 * r.Fg * (1 + r.Pg)) * dt;
    this.acc.cool += r.Fc * dt;
    this.t += dt;
    this.meas = this.measure(false);
    if (this.t - this.ram.t >= 0.2 - 1e-9) this.ram = { t: this.t, S: Math.max(0, this.x[1] + 0.015 * gauss(this.rng)) };
    if (this.t - this.off.t >= 12 - 1e-9) {
      this.off = {
        t: this.t,
        X: this.x[0] * (1 + 0.03 * gauss(this.rng)),
        P: this.x[2] * (1 + 0.02 * gauss(this.rng)) + 0.02 * gauss(this.rng),
        PAA: this.x[3] * (1 + 0.03 * gauss(this.rng)),
      };
      this.off.fresh = true;
    }
    this.ekfT += dt;
    if (!this.noEKF && this.ekfT >= 0.2 - 1e-9) {
      const o = { DO: this.meas.DO, T: this.meas.T, pH: this.meas.pH };
      const l = { Fs: this.u.Fs, Fpaa: this.u.Fpaa, Fin: this.u.Fs + this.u.Fpaa + this.u.Fb + this.u.Fa };
      ekfPredict(this.ekf, o, this.ekfT, this.meas.V, l);
      this.ekfT = 0;
      ekfUpdate(this.ekf, [this.meas.OUR], ourOutput(o), [[(0.03 * this.meas.OUR + 0.5) ** 2]]);
      if (this.off.fresh) {
        this.off.fresh = false;
        ekfUpdate(this.ekf, [this.off.X, this.off.P, this.off.PAA], (c) => [c[0], c[2], c[3]], [
          [(0.03 * this.off.X + 0.1) ** 2, 0, 0],
          [0, (0.02 * this.off.P + 0.05) ** 2, 0],
          [0, 0, (0.03 * this.off.PAA + 0.02) ** 2],
        ]);
      }
    }
    this.control(dt);
    for (const h of this.hooks) h(this, dt);
    if (Math.floor(this.t / 0.5) > Math.floor((this.t - dt) / 0.5)) this.alarms();
    this.record(false);
    if (this.t >= this.tEnd - 1e-9) this.harvest();
  }
  advance(seconds, h = 0.02) {
    const n = Math.max(1, Math.round(seconds / h));
    for (let i = 0; i < n && !this.done; i++) this.step(seconds / n);
  }
  econ() {
    const price = this.price;
    const acc = this.acc;
    const i = acc.Pharv + this.x[2] * this.x[4];
    const r = acc.sugar * price.sugar + acc.paa * price.paa + acc.energy * price.power + acc.cool * price.cool;
    return { Ptot: i, rev: i * price.pen, cost: r, profit: i * price.pen - r, yield: i / Math.max(1, acc.sugar), prod: i / Math.max(1, this.t) };
  }
  harvest() {
    if (this.done) return;
    this.done = true;
    const e = this.econ();
    this.log(
      `Batch ${this.seed} harvested at ${this.t.toFixed(0)} h: ${e.Ptot.toFixed(0)} kg penicillin, titer ${this.x[2].toFixed(1)} g/L, profit ${(e.profit / 1000).toFixed(1)} k€`,
      'ok',
    );
    this.batches.push(this.summary());
    if (this.batches.length > 60) this.batches.shift();
  }
  summary() {
    const e = this.econ();
    return {
      seed: this.seed,
      mode: this.mode,
      faults: this.faults.map((fault, i) => (fault ? i : 0)).filter(Boolean),
      tEnd: this.t,
      titer: this.x[2],
      ...e,
      traj: this.hist
        .filter((v, i) => i % 5 === 0)
        .map((v) => ({
          t: v.t,
          X: v.x[0],
          S: v.x[1],
          P: v.x[2],
          PAA: v.x[3],
          V: v.x[4],
          DO: v.m.DO,
          OUR: v.m.OUR,
          CER: v.m.CER,
          T: v.m.T,
          pH: v.m.pH,
          Fs: v.u.Fs,
          Fc: v.u.Fc,
          Fb: v.u.Fb,
          off: v.off,
        })),
    };
  }
  record(e) {
    if (!e && this.t - this.histT < 0.2 - 1e-9) return;
    this.histT = this.t;
    const t = this.off.t > this.t - 0.21 && this.off.X != null ? { X: this.off.X, P: this.off.P, PAA: this.off.PAA } : null;
    this.hist.push({
      t: this.t,
      x: this.x.slice(),
      DO: this.aux.DO,
      our: this.aux.our,
      mu: this.aux.mu,
      qp: this.aux.qp,
      u: this.actual(),
      uc: { ...this.u },
      m: { ...this.meas },
      ekf: this.ekf.x.slice(),
      ram: this.ram.S,
      off: t,
      ec: this.econ().Ptot,
      res: this.twin ? this.twin.snap() : null,
    });
  }
  alarms() {
    const A = [];
    const fn = (id) => !!this.alarmState[id];
    const meas = this.meas;
    if (meas.DO < LIM.DOcrit + (fn('DO') ? 2 : 0)) A.push({ id: 'DO', txt: `DO low ${meas.DO.toFixed(0)} %`, sev: meas.DO < 10 ? 'bad' : 'warn' });
    if (Math.abs(meas.T - this.sp.T) > (fn('T') ? 0.6 : 1)) A.push({ id: 'T', txt: `Temperature ${meas.T.toFixed(1)} \xB0C`, sev: 'warn' });
    if (Math.abs(meas.pH - this.sp.pH) > (fn('PH') ? 0.1 : 0.15)) A.push({ id: 'PH', txt: `pH ${meas.pH.toFixed(2)}`, sev: 'warn' });
    if (this.u.Fc >= LIM.Fc[1] - 1) A.push({ id: 'FC', txt: 'Cooling at maximum', sev: 'warn' });
    if (this.x[4] > PAR.Vmax - 1) A.push({ id: 'V', txt: `Volume ${meas.V.toFixed(1)} m\xB3`, sev: 'bad' });
    if (this.x[3] > 2.5 || (this.t > 20 && this.x[3] < 0.2)) A.push({ id: 'PAA', txt: `PAA ${this.x[3].toFixed(2)} g/L`, sev: 'warn' });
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
  setMode(mode) {
    this.log(`Sugar feeding → ${MODE_NAMES[mode]}`, 'sp');
    this.mode = mode;
    this.ctl.DO.I = 0;
    this.ctl.S.I = 0;
  }
  setFault(e, t) {
    this.faults[e] = t;
    this.log(`F${e} ${FAULTS[e - 1].name} — ${t ? 'ON' : 'off'}`, t ? 'warn' : 'info');
  }
  clone() {
    const q = Object.create(Fermenter.prototype);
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
            if (t === 'hist' || t === 'events' || t === 'batches') {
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

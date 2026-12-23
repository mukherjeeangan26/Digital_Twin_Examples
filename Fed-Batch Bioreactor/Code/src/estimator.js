// Fed-batch penicillin digital twin · estimator.js
// EKF soft sensor on [X, S, P, PAA, theta_mu, theta_qP]: off-gas OUR every 0.2 h, laboratory assays every 12 h.
import { matAdd, matMul, transpose, inverse } from './linalg.js';
import { kinetics, PAR, clamp } from './model.js';

// finite-difference Jacobian
function numJac(f, x) {
  const f0 = f(x);
  const J = f0.map(() => new Array(x.length).fill(0));
  for (let j = 0; j < x.length; j++) {
    const h = 0.00001 * Math.max(1, Math.abs(x[j]));
    const xp = x.slice();
    xp[j] += h;
    const fp = f(xp);
    for (let i = 0; i < f0.length; i++) J[i][j] = (fp[i] - f0[i]) / h;
  }
  return { f0, J };
}

export function ekfInit(x0) {
  return { x: [x0[0], x0[1], x0[2], x0[3], 1, 1], P: [0.04, 0.05, 0.01, 0.05, 0.01, 0.02].map((v, i, i2) => i2.map((v2, j) => (i === j ? v : 0))) };
}

// nominal kinetics used inside the soft sensor
function softModel(z, meas, dt, V, feeds) {
  let [X, S, P, Paa] = z;
  const kin = { mu: z[4], qp: z[5] },
    litres = V * 1000;
  const dil = feeds.Fin / litres;
  const n = Math.max(4, Math.ceil(dt / 0.02));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const r = kinetics(X, S, Paa, meas.T, meas.pH, meas.DO, kin);
    X += h * ((r.mu - r.kd) * X - dil * X);
    S = Math.max(0, S + h * (-r.sig * X + (feeds.Fs * PAR.Sf) / litres - dil * S));
    P += h * (r.qp * X - PAR.kh * P - dil * P);
    Paa = Math.max(0, Paa + h * ((feeds.Fpaa * PAR.Cpaa) / litres - PAR.Ypaa * r.qp * X - dil * Paa));
  }
  return [X, S, P, Paa, z[4], z[5]];
}

export function ekfPredict(ekf, meas, dt, V, feeds) {
  const { f0, J: C } = numJac((l) => softModel(l, meas, dt, V, feeds), ekf.x);
  const qd = [0.02, 0.02, 0.002, 0.005, 0.0002, 0.0004];
  ekf.P = matAdd(
    matMul(matMul(C, ekf.P), transpose(C)),
    qd.map((v, i) => qd.map((v2, j) => (i === j ? v * dt : 0))),
  );
  ekf.x = f0.map((v, i) => (i < 4 ? Math.max(0, v) : clamp(v, 0.3, 2)));
}

export function ekfUpdate(ekf, y, g, R) {
  const { f0: h, J: C } = numJac(g, ekf.x);
  const S = matAdd(matMul(matMul(C, ekf.P), transpose(C)), R),
    K = matMul(matMul(ekf.P, transpose(C)), inverse(S));
  const innov = y.map((v, i) => v - h[i]);
  ekf.x = ekf.x.map((v, i) => v + K[i].reduce((s, n, i) => s + n * innov[i], 0)).map((v, i) => (i < 4 ? Math.max(0, v) : clamp(v, 0.3, 2)));
  ekf.P = matAdd(ekf.P, matMul(matMul(K, C), ekf.P), -1);
}

// Van de Vusse reactor digital twin · estimator.js
// Extended Kalman filter on [cA, cB, T, TK, d(cA0), d(T0)].
import { eye, matAdd, matMul, transpose, inverse } from './linalg.js';
import { PAR, rk4, jacobians } from './model.js';

export function ekfInit(x0) {
  return { x: [...x0, 0, 0], P: eye(6).map((v, i) => v.map((v) => v * (i < 2 ? 0.05 : i === 4 ? 0.1 : i === 5 ? 4 : 0.5))) };
}

// time update of the filter
export function ekfPredict(ekf, u, dt, ex) {
  const x = ekf.x.slice(0, 4);
  const exHat = { ...ex, cA0: (ex.cA0 ?? PAR.cA0) + ekf.x[4], T0: (ex.T0 ?? PAR.T0) + ekf.x[5] };
  const xNext = rk4(x, u, dt, exHat),
    { A, B } = jacobians(x, u, exHat);
  const F = eye(6);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) F[i][j] += A[i][j] * dt;
  F[0][4] = u[0] * dt;
  F[2][5] = u[0] * dt;
  const qd = [0.0002, 0.0002, 0.02, 0.02, 0.004, 0.1];
  const Q = qd.map((v, i) => qd.map((v2, j) => (i === j ? v * dt * 60 : 0)));
  ekf.P = matAdd(matMul(matMul(F, ekf.P), transpose(F)), Q);
  ekf.x = [...xNext.map((v, i) => (i < 2 ? Math.max(0, v) : v)), ekf.x[4], ekf.x[5]];
}

// measurement update for the states idx
export function ekfUpdate(ekf, y, idx, R) {
  const C = idx.map((v) => {
    const c = new Array(ekf.x.length).fill(0);
    c[v] = 1;
    return c;
  });
  const S = matAdd(matMul(matMul(C, ekf.P), transpose(C)), R),
    K = matMul(matMul(ekf.P, transpose(C)), inverse(S));
  const innov = idx.map((v, i) => y[i] - ekf.x[v]);
  ekf.x = ekf.x.map((v, i) => v + K[i].reduce((s, n, i) => s + n * innov[i], 0));
  ekf.P = matAdd(ekf.P, matMul(matMul(K, C), ekf.P), -1);
}

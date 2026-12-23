// pH neutralization digital twin · estimator.js
// Extended Kalman filter on [h, Wa, Wb, acid-load disturbance] from level and pH.
import { matAdd, matMul, transpose, inverse } from './linalg.js';
import { rk4, pHfrom, clamp } from './model.js';

// finite-difference Jacobian
function numJac(f, x, f0) {
  const J = f(x);
  const j = J.map(() => new Array(x.length).fill(0));
  for (let h = 0; h < x.length; h++) {
    const xp = 0.00001 * Math.max(1, Math.abs(x[h]));
    const fp = x.slice();
    fp[h] += xp;
    const i = f(fp);
    for (let i2 = 0; i2 < J.length; i2++) j[i2][h] = (i[i2] - J[i2]) / xp;
  }
  return { f0: J, J: j };
}

export function ekfInit(x0) {
  return {
    x: [x0[0], x0[1], x0[2], 0],
    P: [
      [0.5, 0, 0, 0],
      [0, 0.05, 0, 0],
      [0, 0, 0.05, 0],
      [0, 0, 0, 4],
    ],
  };
}

export function ekfPredict(ekf, u, dt, ex) {
  const f = (x) => {
      const x2 = rk4([x[0], x[1], x[2], 0], u, dt, { ...ex, dL: (ex.dL || 0) + x[3] });
      return [x2[0], x2[1], x2[2], x[3]];
    },
    { f0, J } = numJac(f, ekf.x);
  const Q = [
    [0.0001, 0, 0, 0],
    [0, 0.0002, 0, 0],
    [0, 0, 0.00005, 0],
    [0, 0, 0, 0.02],
  ].map((z) => z.map((xn) => xn * dt));
  ekf.P = matAdd(matMul(matMul(J, ekf.P), transpose(J)), Q);
  ekf.x = f0;
}

export function ekfUpdate(ekf, y, R) {
  const g = (c) => [c[0], pHfrom(c[1], Math.max(0, c[2]))],
    { f0, J: C } = numJac(g, ekf.x);
  const S = matAdd(matMul(matMul(C, ekf.P), transpose(C)), R),
    K = matMul(matMul(ekf.P, transpose(C)), inverse(S));
  const innov = [y[0] - f0[0], clamp(y[1] - f0[1], -1.5, 1.5)];
  ekf.x = ekf.x.map((z, i) => z + K[i][0] * innov[0] + K[i][1] * innov[1]);
  ekf.x[2] = Math.max(0, ekf.x[2]);
  ekf.P = matAdd(ekf.P, matMul(matMul(K, C), ekf.P), -1);
  ekf.inn = innov;
}

// Van de Vusse reactor digital twin · mpc.js
// Linear MPC (condensed QP, accelerated projected gradient) and nonlinear MPC (single shooting, move blocking,
// projected gradient with backtracking, terminal cost on cA).
import { c2d, matMul } from './linalg.js';
import { jacobians, LIM, clamp, PAR, rk4 } from './model.js';

const U_SCALE = [30, 8000];
const Y_SCALE = [0.2, 5];

// prediction matrices and Hessian of the linear MPC at a steady state
export function buildLMPC(ss, opt, ex) {
  const i = opt.Ts / 3600,
    N = opt.N;
  const blocks = opt.blocks;
  const { A, B } = jacobians([ss.cA, ss.cB, ss.T, ss.TK], [ss.D, ss.QK], ex);
  const l = B.map((v, i) => [...v, i === 0 ? ss.D : 0]),
    { Ad, Bd: R } = c2d(A, l, i);
  const u = R.map((v) => [v[0], v[1]]);
  const d = R.map((v) => v[2]),
    v = [];
  for (
    blocks.forEach((block, i) => {
      for (let j = 0; j < block; j++) v.push(i);
    });
    v.length < N;
  )
    v.push(blocks.length - 1);
  const v2 = 2 * blocks.length;
  const y = [];
  const p = Array.from({ length: 2 * N }, () => new Array(v2).fill(0));
  let p2 = Ad;
  for (let i = 0; i < N; i++) {
    y.push(
      p2[1].map((v) => v / Y_SCALE[0]),
      p2[2].map((v) => v / Y_SCALE[1]),
    );
    p2 = matMul(Ad, p2);
  }
  for (let i = 0; i < v2; i++) {
    const A = i >> 1,
      S = i & 1;
    let k = [0, 0, 0, 0];
    for (let j = 0; j < N; j++) {
      const V = v[j] === A ? U_SCALE[S] : 0;
      k = k.map((v, i) => Ad[i].reduce((s, n, i) => s + n * k[i], 0) + u[i][S] * V);
      p[2 * j][i] = k[1] / Y_SCALE[0];
      p[2 * j + 1][i] = k[2] / Y_SCALE[1];
    }
  }
  const q = opt.q,
    r = opt.r;
  const M = Array.from({ length: v2 }, (_, i) =>
    Array.from({ length: v2 }, (_, j) => {
      let d = 0;
      for (let k = 0; k < 2 * N; k++) d += p[k][i] * q[k & 1] * p[k][j];
      return d;
    }),
  );
  for (let i = 0; i < v2; i++) {
    M[i][i] += 2 * r;
    if (i >= 2) {
      M[i][i - 2] -= r;
      M[i - 2][i] -= r;
    }
  }
  for (let u = v2 - 2; u < v2; u++) M[u][u] -= r;
  let U = new Array(v2).fill(1);
  let den = 1;
  for (let i = 0; i < 50; i++) {
    const f = U.map((v, i) => M[i].reduce((s, n, i) => s + n * U[i], 0));
    den = Math.hypot(...f);
    U = f.map((v) => v / den);
  }
  const L = [];
  {
    let P = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) {
      P = P.map((v, i) => Ad[i].reduce((s, n, i) => s + n * P[i], 0) + d[i]);
      L.push(P[1] / Y_SCALE[0], P[2] / Y_SCALE[1]);
    }
  }
  return { ss: { ...ss }, Ad, Bd: u, Oy: y, G: p, H: M, L: den, nU: v2, N, Fw: L, U: new Array(v2).fill(0), opt: { ...opt } };
}

// one move of the linear MPC
export function solveLMPC(mpc, x, sp, uPrev, dcA0 = 0) {
  const ss = mpc.ss;
  const v = [x[0] - ss.cA, x[1] - ss.cB, x[2] - ss.T, x[3] - ss.TK],
    m = mpc.nU;
  const N = mpc.N,
    q = mpc.opt.q,
    r = mpc.opt.r;
  const yFree = mpc.Oy.map((row, i) => row.reduce((s, x, i) => s + x * v[i], 0) + mpc.Fw[i] * dcA0);
  const refDev = [(sp[0] - ss.cB) / Y_SCALE[0], (sp[1] - ss.T) / Y_SCALE[1]],
    f = [(uPrev[0] - ss.D) / U_SCALE[0], (uPrev[1] - ss.QK) / U_SCALE[1]];
  const grad = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    let L = 0;
    for (let j = 0; j < 2 * N; j++) L += mpc.G[j][i] * q[j & 1] * (yFree[j] - refDev[j & 1]);
    grad[i] = L;
  }
  grad[0] -= r * f[0];
  grad[1] -= r * f[1];
  const lo = [(LIM.D[0] - ss.D) / U_SCALE[0], (LIM.QK[0] - ss.QK) / U_SCALE[1]],
    hi = [(LIM.D[1] - ss.D) / U_SCALE[0], (LIM.QK[1] - ss.QK) / U_SCALE[1]],
    fn = (I) => I.map((v, i) => clamp(v, lo[i & 1], hi[i & 1]));
  let v2 = fn(mpc.U.slice(2).concat(mpc.U.slice(-2)));
  let T = v2.slice();
  let D = 1;
  const U = 1 / mpc.L;
  for (let i = 0; i < 200; i++) {
    const C = T.map((v, i) => mpc.H[i].reduce((s, n, i) => s + n * T[i], 0) + grad[i]),
      P = fn(T.map((v, i) => v - U * C[i]));
    const j = (1 + Math.sqrt(1 + 4 * D * D)) / 2;
    T = P.map((v, i) => v + ((D - 1) / j) * (v - v2[i]));
    v2 = P;
    D = j;
  }
  mpc.U = v2;
  mpc.pred = mpc.G.map((row, i) => (row.reduce((s, x, i) => s + x * v2[i], 0) + yFree[i]) * Y_SCALE[i & 1] + (i & 1 ? ss.T : ss.cB));
  return [ss.D + v2[0] * U_SCALE[0], ss.QK + v2[1] * U_SCALE[1]];
}

// one move of the nonlinear MPC
export function solveNMPC(mpc, xHat, dcA0, sp, uPrev, ex) {
  const { N, blocks, Ts, q, r } = mpc.opt;
  const u = Ts / 3600,
    length = blocks.length;
  const v = [];
  for (
    blocks.forEach((block, i) => {
      for (let j = 0; j < block; j++) v.push(i);
    });
    v.length < N;
  )
    v.push(length - 1);
  const v2 = { ...ex, cA0: (ex.cA0 ?? PAR.cA0) + dcA0, T0: (ex.T0 ?? PAR.T0) + (xHat[5] || 0) },
    lo = [LIM.D[0] / U_SCALE[0], LIM.QK[0] / U_SCALE[1]],
    hi = [LIM.D[1] / U_SCALE[0], LIM.QK[1] / U_SCALE[1]],
    p = [uPrev[0] / U_SCALE[0], uPrev[1] / U_SCALE[1]];
  const fn = (L, P) => {
    let A = xHat.slice(0, 4);
    let S = 0;
    const k = P ? [] : null;
    for (let i = 0; i < N; i++) {
      const V = v[i];
      A = rk4(A, [L[2 * V] * U_SCALE[0], L[2 * V + 1] * U_SCALE[1]], u, v2);
      S +=
        q[0] * ((A[1] - sp[0]) / Y_SCALE[0]) ** 2 + q[1] * ((A[2] - sp[1]) / Y_SCALE[1]) ** 2 + (A[2] > LIM.Tmax ? 50 * (A[2] - LIM.Tmax) ** 2 : 0);
      if (k) k.push(A[1], A[2]);
    }
    if (mpc.xref) S += (mpc.opt.wx ?? 3) * ((A[0] - mpc.xref[0]) / 0.5) ** 2;
    for (let i = 0; i < length; i++)
      for (let j = 0; j < 2; j++) {
        const Q = i ? L[2 * (i - 1) + j] : p[j];
        S += r * (L[2 * i + j] - Q) ** 2;
      }
    if (mpc.uref != null) for (let i = 0; i < length; i++) S += (mpc.opt.wu ?? 0.5) * (L[2 * i] - mpc.uref / U_SCALE[0]) ** 2;
    if (k) mpc.pred = k;
    return S;
  };
  const fn2 = (L) => L.map((v, i) => clamp(v, lo[i & 1], hi[i & 1]));
  let M = fn2(
    mpc.U && mpc.U.length === 2 * length
      ? mpc.U.slice(2).concat(mpc.U.slice(-2))
      : new Array(2 * length).fill(0).map((v, i) => (i & 1 || mpc.uref == null ? p[i & 1] : mpc.uref / U_SCALE[0])),
  );
  let U = fn(M);
  let step = mpc.step || 0.3;
  for (let i = 0; i < mpc.opt.iters; i++) {
    const P = M.map((v, i) => {
      const V = M.slice();
      V[i] += 0.0001;
      return (fn(V) - U) / 0.0001;
    });
    let dist = Math.hypot(...P) || 1,
      S = false;
    for (let i = 0; i < 6; i++) {
      const z = fn2(M.map((v, i) => v - (step * P[i]) / dist));
      const V = fn(z);
      if (V < U) {
        M = z;
        U = V;
        step = Math.min(1, step * 1.6);
        S = true;
        break;
      }
      step *= 0.4;
    }
    if (!S && step < 0.0001) break;
  }
  mpc.step = Math.max(step, 0.02);
  mpc.U = M;
  mpc.cost = U;
  fn(M, true);
  return [M[0] * U_SCALE[0], M[1] * U_SCALE[1]];
}

// pH neutralization digital twin · nmpc.js
// Nonlinear MPC: single shooting with the invariant model, move blocking, projected gradient with backtracking.
import { LIM, rk4, pHfrom, PAR, clamp } from './model.js';

const U_SCALE = [20, 0.5];

// one move of the nonlinear MPC
export function solveNMPC(mpc, xHat, sp, uPrev, ex) {
  const { N, blocks, Ts: u, q, r } = mpc.opt;
  const length = blocks.length;
  const v = [];
  for (
    blocks.forEach((block, i) => {
      for (let j = 0; j < block; j++) v.push(i);
    });
    v.length < N;
  )
    v.push(length - 1);
  const lo = [LIM.q3[0] / U_SCALE[0], LIM.v[0] / U_SCALE[1]],
    hi = [LIM.q3[1] / U_SCALE[0], LIM.v[1] / U_SCALE[1]],
    p = [uPrev[0] / U_SCALE[0], uPrev[1] / U_SCALE[1]];
  const fn = (S, H) => {
    let A = [xHat[0], xHat[1], xHat[2], 0];
    let U = 0;
    const B = H ? [] : null;
    for (let i = 0; i < N; i++) {
      const T = v[i];
      A = rk4(A, [S[2 * T] * U_SCALE[0], S[2 * T + 1] * U_SCALE[1]], u, ex);
      const w = pHfrom(A[1], Math.max(0, A[2]), 0, ex.k || PAR);
      U += q[0] * ((w - sp[0]) / 0.5) ** 2 + q[1] * ((A[0] - sp[1]) / 2) ** 2;
      if (B) B.push(w, A[0]);
    }
    if (mpc.waRef != null) U += (mpc.opt.wx ?? 2) * ((A[1] - mpc.waRef) / 0.3) ** 2;
    for (let i = 0; i < length; i++)
      for (let j = 0; j < 2; j++) {
        const Q = i ? S[2 * (i - 1) + j] : p[j];
        U += r * (S[2 * i + j] - Q) ** 2;
      }
    if (B) mpc.pred = B;
    return U;
  };
  const fn2 = (S) => S.map((v, i) => clamp(v, lo[i & 1], hi[i & 1]));
  let p2 = fn2(
    mpc.U && mpc.U.length === 2 * length
      ? mpc.U.slice(2).concat(mpc.U.slice(-2))
      : new Array(2 * length).fill(0).map((v, i) => (i & 1 || mpc.uref == null ? p[i & 1] : mpc.uref / U_SCALE[0])),
  );
  let b = fn(p2);
  let step = mpc.step || 0.2;
  for (let i = 0; i < mpc.opt.iters; i++) {
    const P = p2.map((v, i) => {
      const T = p2.slice();
      T[i] += 0.0001;
      return (fn(T) - b) / 0.0001;
    });
    let dist = Math.hypot(...P) || 1,
      U = false;
    for (let i = 0; i < 6; i++) {
      const E = fn2(p2.map((v, i) => v - (step * P[i]) / dist));
      const T = fn(E);
      if (T < b) {
        p2 = E;
        b = T;
        step = Math.min(1, step * 1.6);
        U = true;
        break;
      }
      step *= 0.4;
    }
    if (!U && step < 0.0001) break;
  }
  mpc.step = Math.max(step, 0.01);
  mpc.U = p2;
  mpc.cost = b;
  fn(p2, true);
  return [p2[0] * U_SCALE[0], p2[1] * U_SCALE[1]];
}

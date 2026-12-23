// Quadruple-tank digital twin · linalg.js
// Small dense linear algebra used by the estimator, the controllers and the labs.

// rows x cols matrix of zeros
export const zeros = (rows, cols) => Array.from({ length: rows }, () => new Array(cols).fill(0));
export const eye = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_v, j) => (i === j ? 1 : 0)));
export const transpose = (M) => M[0].map((_, j) => M.map((row) => row[j]));
export function matMul(A, B) {
  const n = A.length;
  const m = B[0].length;
  const p = B.length,
    C = zeros(n, m);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < p; k++) {
      const aik = A[i][k];
      if (aik) for (let j = 0; j < m; j++) C[i][j] += aik * B[k][j];
    }
  return C;
}

export const matVec = (M, v) => M.map((row) => row.reduce((s, x, j) => s + x * v[j], 0));
export const matAdd = (A, B, s = 1) => A.map((row, i) => row.map((x, j) => x + s * B[i][j]));
const matScale = (M, s) => M.map((row) => row.map((x) => x * s));
export function inverse(A) {
  const n = A.length;
  const M = A.map((c, piv) => [...c, ...eye(n)[piv]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) {
      if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    }
    [M[c], M[piv]] = [M[piv], M[c]];
    const p = M[c][c];
    if (Math.abs(p) < 1e-14) throw new Error('singular');
    for (let r = 0; r < 2 * n; r++) M[c][r] /= p;
    for (let r = 0; r < n; r++) {
      if (r !== c) {
        const f = M[r][c];
        if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
      }
    }
  }
  return M.map((c) => c.slice(n));
}

// matrix exponential by scaling and squaring
function expm(A) {
  const n = A.length;
  const norm = Math.max(...A.map((v) => v.reduce((acc, v) => acc + Math.abs(v), 0))),
    sq = Math.max(0, Math.ceil(Math.log2(norm + 1e-16)) + 1);
  let X = matScale(A, 1 / 2 ** sq),
    E = eye(n);
  let T = eye(n);
  for (let i = 1; i <= 14; i++) {
    T = matScale(matMul(T, X), 1 / i);
    E = matAdd(E, T);
  }
  for (let i = 0; i < sq; i++) E = matMul(E, E);
  return E;
}

// zero-order-hold discretisation of (A, B) with sample time Ts
export function c2d(A, B, Ts) {
  const n = A.length;
  const m = B[0].length;
  const M = zeros(n + m, n + m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) M[i][j] = A[i][j] * Ts;
    for (let j = 0; j < m; j++) M[i][n + j] = B[i][j] * Ts;
  }
  const E = expm(M);
  return { Ad: E.slice(0, n).map((v) => v.slice(0, n)), Bd: E.slice(0, n).map((v) => v.slice(n)) };
}

// eigenvalues and eigenvectors of a symmetric matrix (cyclic Jacobi), sorted in decreasing order
export function jacobiEig(A) {
  const n = A.length;
  const M = A.map((v) => v.slice());
  const V = eye(n);
  for (let i = 0; i < 60; i++) {
    let a = 0;
    for (let i = 0; i < n; i++) for (let l = i + 1; l < n; l++) a += M[i][l] ** 2;
    if (a < 1e-20) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(M[p][q]) < 1e-15) continue;
        const th = (M[q][q] - M[p][p]) / (2 * M[p][q]);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = M[k][p];
          const akq = M[k][q];
          M[k][p] = c * akp - s * akq;
          M[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const akp = M[p][k];
          const akq = M[q][k];
          M[p][k] = c * akp - s * akq;
          M[q][k] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const akp = V[k][p];
          const akq = V[k][q];
          V[k][p] = c * akp - s * akq;
          V[k][q] = s * akp + c * akq;
        }
      }
  }
  const r = [...Array(n).keys()].sort((p, q) => M[q][q] - M[p][p]);
  return { val: r.map((v) => M[v][v]), vec: V.map((v) => r.map((v2) => v[v2])) };
}

// steady-state Kalman gain by iterating the Riccati recursion
export function kalmanGain(A, C, Q, R, iters = 400) {
  let P = eye(A.length);
  let K = null;
  for (let i = 0; i < iters; i++) {
    const S = matAdd(matMul(matMul(C, P), transpose(C)), R),
      Kk = matMul(matMul(P, transpose(C)), inverse(S));
    const Pp = matAdd(P, matMul(matMul(Kk, C), P), -1);
    P = matAdd(matMul(matMul(A, Pp), transpose(A)), Q);
    K = Kk;
  }
  return K;
}

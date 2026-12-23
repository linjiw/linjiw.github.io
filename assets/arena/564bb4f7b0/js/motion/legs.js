const LIM = [[-2.53, 2.87], [-0.5236, 2.9671], [-2.75, 2.75], [0.02, 2.87], [-0.87, 0.52], [-0.26, 0.26]];
const J = new Float64Array(36), A = new Float64Array(36), e = new Float64Array(6), y = new Float64Array(6);
const RW = 0.16;
export function solveLeg(sk, q, leg, t, right, iters = 6) {
  const chain = sk.legs[leg], P = sk.P, Q = sk.Q, foot = chain[5];
  let err = 0;
  for (let it = 0; ; it++) {
    for (let i = 0; i < 6; i++) sk.link(chain[i], q);
    const f = 3 * foot, g = 4 * foot, w = Q[g], a = Q[g + 1], b = Q[g + 2], c = Q[g + 3];
    e[0] = t[0] - P[f]; e[1] = t[1] - P[f + 1]; e[2] = t[2] - P[f + 2];
    let dw = t[3] * w + t[4] * a + t[5] * b + t[6] * c; const s = dw < 0 ? -2 : 2;
    e[3] = RW * s * (-t[3] * a + t[4] * w - t[5] * c + t[6] * b); e[4] = RW * s * (-t[3] * b + t[4] * c + t[5] * w - t[6] * a); e[5] = RW * s * (-t[3] * c - t[4] * b + t[5] * a + t[6] * w);
    err = Math.hypot(e[0], e[1], e[2]);
    if (it >= iters || (err < 2e-4 && Math.abs(e[3]) + Math.abs(e[4]) + Math.abs(e[5]) < 1e-3)) return err;
    for (let i = 0; i < 6; i++) {
      const l = chain[i], k = sk.axis[l], h = 4 * l, qw = Q[h], x = Q[h + 1], yy = Q[h + 2], z = Q[h + 3]; let ax, ay, az;
      if (k === 0) { ax = 1 - 2 * (yy * yy + z * z); ay = 2 * (x * yy + qw * z); az = 2 * (x * z - qw * yy); }
      else if (k === 1) { ax = 2 * (x * yy - qw * z); ay = 1 - 2 * (x * x + z * z); az = 2 * (yy * z + qw * x); }
      else { ax = 2 * (x * z + qw * yy); ay = 2 * (yy * z - qw * x); az = 1 - 2 * (x * x + yy * yy); }
      const dx = P[f] - P[3 * l], dy = P[f + 1] - P[3 * l + 1], dz = P[f + 2] - P[3 * l + 2];
      J[i] = ay * dz - az * dy; J[6 + i] = az * dx - ax * dz; J[12 + i] = ax * dy - ay * dx; J[18 + i] = RW * ax; J[24 + i] = RW * ay; J[30 + i] = RW * az;
      const v = q[sk.adr[l]], lo = i === 1 && right ? -LIM[1][1] : LIM[i][0], hi = i === 1 && right ? -LIM[1][0] : LIM[i][1];
      if (v <= lo + 1e-6 || v >= hi - 1e-6) { let g2 = 0; for (let r = 0; r < 6; r++) g2 += J[6 * r + i] * e[r]; if ((v <= lo + 1e-6) === g2 < 0) for (let r = 0; r < 6; r++) J[6 * r + i] = 0; }
    }
    const lam = 4e-4 + 0.02 * err * err;
    for (let r = 0; r < 6; r++) for (let c2 = 0; c2 <= r; c2++) { let v = r === c2 ? lam : 0; for (let k = 0; k < 6; k++) v += J[6 * r + k] * J[6 * c2 + k]; A[6 * r + c2] = v; }
    for (let r = 0; r < 6; r++) for (let c2 = 0; c2 <= r; c2++) { let v = A[6 * r + c2]; for (let k = 0; k < c2; k++) v -= A[6 * r + k] * A[6 * c2 + k]; A[6 * r + c2] = r === c2 ? Math.sqrt(Math.max(v, 1e-12)) : v / A[6 * c2 + c2]; }
    for (let r = 0; r < 6; r++) { let v = e[r]; for (let k = 0; k < r; k++) v -= A[6 * r + k] * y[k]; y[r] = v / A[7 * r]; }
    for (let r = 5; r >= 0; r--) { let v = y[r]; for (let k = r + 1; k < 6; k++) v -= A[6 * k + r] * y[k]; y[r] = v / A[7 * r]; }
    for (let i = 0; i < 6; i++) {
      let v = 0; for (let k = 0; k < 6; k++) v += J[6 * k + i] * y[k];
      const lo = i === 1 && right ? -LIM[1][1] : LIM[i][0], hi = i === 1 && right ? -LIM[1][0] : LIM[i][1], n = q[sk.adr[chain[i]]] + (v > 0.5 ? 0.5 : v < -0.5 ? -0.5 : v);
      q[sk.adr[chain[i]]] = n < lo ? lo : n > hi ? hi : n;
    }
  }
}

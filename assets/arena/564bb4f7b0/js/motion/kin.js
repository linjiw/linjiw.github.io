export class Skeleton {
  constructor(bodies) {
    const n = this.n = bodies.length;
    this.parent = Int32Array.from(bodies, (b) => b.parent);
    this.adr = Int32Array.from(bodies, (b) => b.joint.adr);
    this.axis = Int32Array.from(bodies, (b) => (b.joint.axis ? b.joint.axis.findIndex((v) => Math.abs(v) > 0.5) : -1));
    this.pos = Float64Array.from(bodies.flatMap((b) => b.pos));
    this.quat = Float64Array.from(bodies.flatMap((b) => b.quat));
    this.flat = Uint8Array.from(bodies, (b) => (b.quat[0] > 0.9999999 ? 1 : 0));
    this.P = new Float64Array(n * 3);
    this.Q = new Float64Array(n * 4);
    this.legs = [this.chain(bodies, 'left_ankle_roll_link'), this.chain(bodies, 'right_ankle_roll_link')];
    this.feet = this.legs.map((c) => c[c.length - 1]);
  }
  chain(bodies, name) {
    const out = [];
    for (let i = bodies.findIndex((b) => b.name === name); i > 0; i = bodies[i].parent) out.unshift(i);
    return out;
  }
  root(q) {
    const P = this.P, Q = this.Q;
    P[0] = q[0]; P[1] = q[1]; P[2] = q[2]; Q[0] = q[3]; Q[1] = q[4]; Q[2] = q[5]; Q[3] = q[6];
  }
  link(i, q) {
    const P = this.P, Q = this.Q, p = this.parent[i], a = 4 * p, b = 4 * i, c = 3 * p, d = 3 * i;
    const w = Q[a], x = Q[a + 1], y = Q[a + 2], z = Q[a + 3], vx = this.pos[d], vy = this.pos[d + 1], vz = this.pos[d + 2];
    const cx = y * vz - z * vy + w * vx, cy = z * vx - x * vz + w * vy, cz = x * vy - y * vx + w * vz;
    P[d] = P[c] + vx + 2 * (y * cz - z * cy); P[d + 1] = P[c + 1] + vy + 2 * (z * cx - x * cz); P[d + 2] = P[c + 2] + vz + 2 * (x * cy - y * cx);
    let qw = w, qx = x, qy = y, qz = z;
    if (!this.flat[i]) {
      const e = this.quat[b], f = this.quat[b + 1], g = this.quat[b + 2], h = this.quat[b + 3];
      qw = w * e - x * f - y * g - z * h; qx = w * f + x * e + y * h - z * g; qy = w * g - x * h + y * e + z * f; qz = w * h + x * g - y * f + z * e;
    }
    const t = q[this.adr[i]] / 2, co = Math.cos(t), s = Math.sin(t), k = this.axis[i];
    if (k === 0) { Q[b] = qw * co - qx * s; Q[b + 1] = qx * co + qw * s; Q[b + 2] = qy * co + qz * s; Q[b + 3] = qz * co - qy * s; }
    else if (k === 1) { Q[b] = qw * co - qy * s; Q[b + 1] = qx * co - qz * s; Q[b + 2] = qy * co + qw * s; Q[b + 3] = qz * co + qx * s; }
    else { Q[b] = qw * co - qz * s; Q[b + 1] = qx * co + qy * s; Q[b + 2] = qy * co - qx * s; Q[b + 3] = qz * co + qw * s; }
  }
  forward(q) {
    this.root(q);
    for (let i = 1; i < this.n; i++) this.link(i, q);
    return this;
  }
  point(i, x, y, z, o, k = 0) {
    const Q = this.Q, a = 4 * i, w = Q[a], qx = Q[a + 1], qy = Q[a + 2], qz = Q[a + 3];
    const cx = qy * z - qz * y + w * x, cy = qz * x - qx * z + w * y, cz = qx * y - qy * x + w * z;
    o[k] = this.P[3 * i] + x + 2 * (qy * cz - qz * cy); o[k + 1] = this.P[3 * i + 1] + y + 2 * (qz * cx - qx * cz); o[k + 2] = this.P[3 * i + 2] + z + 2 * (qx * cy - qy * cx);
  }
}
export const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function eulerQuat(yaw, pitch, roll, o, k) {
  const a = Math.cos(yaw / 2), b = Math.sin(yaw / 2), c = Math.cos(pitch / 2), d = Math.sin(pitch / 2), e = Math.cos(roll / 2), f = Math.sin(roll / 2);
  o[k] = a * c * e + b * d * f; o[k + 1] = a * c * f - b * d * e; o[k + 2] = a * d * e + b * c * f; o[k + 3] = b * c * e - a * d * f;
}
export function footQuat(yaw, pitch, roll, o, k) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2), cr = Math.cos(roll / 2), sr = Math.sin(roll / 2), a = cy * cr, b = cy * sr, c = sy * sr, d = sy * cr;
  o[k] = a * cp - c * sp; o[k + 1] = b * cp - d * sp; o[k + 2] = a * sp + c * cp; o[k + 3] = b * sp + d * cp;
}

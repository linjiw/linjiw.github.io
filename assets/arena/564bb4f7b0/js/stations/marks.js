import * as THREE from '../../lib/three/three.module.min.js';
import { COLOR, ORDER, PathLine, printGeometry } from '../world/paper.js';
const lay = (stage, geometry, material, order) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; stage.scene.add(m); return m; };
export class Dashes {
  constructor(stage, max = 160) {
    const m = stage.printer.passing(stage.printer.path); m.uniforms.uTrim.value = 0;
    const line = this.line = new PathLine(m, max), ink = line.geometry.attributes.ink; for (let i = 0; i < ink.count; i++) ink.setXYZ(i, ...COLOR.ink);
    line.mesh.renderOrder = ORDER.print; stage.scene.add(line.mesh); this.stage = stage;
  }
  set(points) { this.line.set(points, points.map(() => 'duck')); this.stage.dirty = true; }
}
export class Print {
  constructor(stage, parts, { x = 0, y = 0, turn = 0 } = {}) { this.stage = stage; this.mesh = lay(stage, printGeometry({ print: parts }, stage.glyphs), stage.printer.passing(stage.printer.mark), ORDER.contact); this.mesh.position.set(x, y, 0); this.mesh.rotation.z = turn; this.at = -1; }
  show(alpha) { const a = +alpha; if (a === this.at) return; this.at = a; this.mesh.visible = a > 0; this.mesh.material.uniforms.uAlpha.value = a; this.stage.dirty = true; }
}
export class Shape {
  constructor(stage, color) {
    const g = new THREE.BufferGeometry(), n = new Float32Array(21), ink = new Float32Array(21); for (let i = 0; i < 7; i++) { n[3 * i + 2] = 1; ink.set(color, 3 * i); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(21), 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('ink', new THREE.BufferAttribute(ink, 3)); g.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6]);
    this.stage = stage; this.mesh = lay(stage, g, stage.printer.passing(stage.printer.mark), ORDER.path);
  }
  hide() { if (this.mesh.visible) { this.mesh.visible = false; this.stage.dirty = true; } }
  arrow([ax, ay], [bx, by], w, head = 0, wide = 0, alpha = 1) {
    const l = Math.hypot(bx - ax, by - ay) || 1e-6, dx = (bx - ax) / l, dy = (by - ay) / l, p = this.mesh.geometry.attributes.position, put = (i, a, b) => p.setXYZ(i, ax + dx * a - dy * b, ay + dy * a + dx * b, 0.004);
    put(0, 0, -w); put(1, l - head, -w); put(2, 0, w); put(3, l - head, w); put(4, l - head, -wide); put(5, l, 0); put(6, l - head, wide); p.needsUpdate = true;
    this.mesh.material.uniforms.uAlpha.value = alpha; this.mesh.visible = alpha > 0; this.stage.dirty = true;
  }
  bar(a, b, w, alpha = 1) { this.arrow(a, b, w, 0, 0, alpha); }
}
export { COLOR };

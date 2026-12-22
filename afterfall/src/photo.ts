// Photo mode: the world holds still, the camera comes loose.
//
// P (or the pause menu) to enter/leave. Mouse or drag to look, WASD / stick to
// move, R/F up and down, wheel or [ ] for the lens, 1-4 for a look, Enter to
// save the picture. The camera stays within a short leash of where you stood.
import * as THREE from "three";
import type { Input } from "./player";

const LOOKS = [
  { name: "As shot", css: "none" },
  { name: "Silver", css: "grayscale(1) contrast(1.25) brightness(0.95)" },
  { name: "Ember", css: "sepia(0.45) saturate(1.2) contrast(1.08) brightness(1.02)" },
  { name: "Cold", css: "saturate(0.55) hue-rotate(-12deg) contrast(1.12) brightness(0.92)" },
];
const LEASH = 12;

export class PhotoMode {
  active = false;
  /** set for one frame when a picture should be taken after the render */
  wantShot = false;
  private pos = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private fov = 60;
  private look = 0;
  private ui: HTMLElement;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ui = document.createElement("div");
    this.ui.id = "photo-ui";
    document.body.appendChild(this.ui);
    addEventListener(
      "wheel",
      (e) => {
        if (!this.active) return;
        this.fov = THREE.MathUtils.clamp(this.fov + Math.sign(e.deltaY) * 3, 18, 95);
        this.hint();
      },
      { passive: true },
    );
  }

  enter(camera: THREE.PerspectiveCamera, around: THREE.Vector3) {
    this.active = true;
    this.pos.copy(camera.position);
    this.origin.copy(around);
    const d = new THREE.Vector3();
    camera.getWorldDirection(d);
    this.yaw = Math.atan2(d.x, d.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(-d.y, -1, 1));
    this.fov = camera.fov;
    document.body.classList.add("photo");
    this.hint();
  }

  exit(camera: THREE.PerspectiveCamera) {
    this.active = false;
    document.body.classList.remove("photo");
    this.canvas.style.filter = "";
    camera.updateProjectionMatrix();
  }

  private hint() {
    this.ui.innerHTML =
      `<b>Photo</b><span>${LOOKS[this.look].name}</span><span>${Math.round(this.fov)}°</span>` +
      `<em>Look · WASD move · R/F up/down · wheel lens · 1-4 look · Enter save · P leave</em>`;
  }

  update(dt: number, input: Input, camera: THREE.PerspectiveCamera, ground: (x: number, z: number) => number) {
    this.yaw -= input.mdx * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.mdy * 0.0022, -1.4, 1.4);
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const v = new THREE.Vector3();
    if (input.down("KeyW")) v.add(fwd);
    if (input.down("KeyS")) v.sub(fwd);
    if (input.down("KeyD")) v.add(right);
    if (input.down("KeyA")) v.sub(right);
    if (input.moveX || input.moveY) v.addScaledVector(fwd, input.moveY).addScaledVector(right, input.moveX);
    if (input.down("KeyR")) v.y += 1;
    if (input.down("KeyF")) v.y -= 1;
    this.pos.addScaledVector(v, dt * 3.2);
    // the leash, and never under the ground
    const off = this.pos.clone().sub(this.origin);
    if (off.length() > LEASH) this.pos.copy(this.origin).add(off.setLength(LEASH));
    this.pos.y = Math.max(this.pos.y, ground(this.pos.x, this.pos.z) + 0.25);
    for (let i = 0; i < LOOKS.length; i++)
      if (input.tap(`Digit${i + 1}`)) {
        this.look = i;
        this.canvas.style.filter = LOOKS[i].css === "none" ? "" : LOOKS[i].css;
        this.hint();
      }
    if (input.tap("BracketLeft")) this.fov = Math.max(18, this.fov - 4);
    if (input.tap("BracketRight")) this.fov = Math.min(95, this.fov + 4);
    if (input.tap("BracketLeft") || input.tap("BracketRight")) this.hint();
    if (input.tap("Enter") || input.tap("NumpadEnter")) this.wantShot = true;

    camera.position.copy(this.pos);
    camera.lookAt(
      this.pos.x + Math.sin(this.yaw) * Math.cos(this.pitch),
      this.pos.y - Math.sin(this.pitch),
      this.pos.z + Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov += (this.fov - camera.fov) * Math.min(1, dt * 8);
      camera.updateProjectionMatrix();
    }
  }

  /** Right after a render: bake the look into the pixels and hand the file over. */
  capture() {
    this.wantShot = false;
    const src = this.canvas;
    const c = document.createElement("canvas");
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext("2d")!;
    g.filter = LOOKS[this.look].css;
    g.drawImage(src, 0, 0);
    const a = document.createElement("a");
    a.download = `afterfall-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
    // a shutter: the frame blinks
    this.ui.classList.add("snap");
    setTimeout(() => this.ui.classList.remove("snap"), 180);
  }
}

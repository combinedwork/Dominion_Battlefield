import * as THREE from 'three';

const LIFE = 1.9;
const MOST = 18;

/** Short words that rise from the field, such as money earned where it was earned. */
export class Floats {
  private layer = document.createElement('div');
  private live: { el: HTMLElement; at: THREE.Vector3; age: number }[] = [];

  constructor(container: HTMLElement) {
    this.layer.className = 'floats';
    this.layer.ariaHidden = 'true';
    container.append(this.layer);
  }

  add(text: string, kind: string, at: THREE.Vector3): void {
    if (this.live.length >= MOST) this.live.shift()!.el.remove();
    const el = document.createElement('span');
    el.textContent = text;
    el.className = kind;
    this.layer.append(el);
    this.live.push({ el, at, age: 0 });
  }

  update(dt: number, shown: boolean, project: (p: THREE.Vector3) => { x: number; y: number; z: number }): void {
    this.layer.hidden = !shown;
    this.live = this.live.filter((f) => {
      f.age += dt;
      const t = f.age / LIFE;
      if (t >= 1) {
        f.el.remove();
        return false;
      }
      const s = project(f.at);
      f.el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - 16 - t * 38).toFixed(1)}px) translateX(-50%)`;
      f.el.style.opacity = s.z > 1 ? '0' : String(Math.min(1, (1 - t) * 2.5));
      return true;
    });
  }

  clear(): void {
    for (const f of this.live) f.el.remove();
    this.live = [];
  }
}

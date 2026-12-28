import type { GameClient } from '../app/GameClient';
import type { SpaceRenderer } from '../scene/SpaceRenderer';

const DRAG_THRESHOLD = 5;
const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};

/** Translates mouse, trackpad and keyboard into camera moves and selection changes. */
export class InputController {
  private held = new Set<string>();
  private drag: { mode: 'select' | 'rotate' | 'pan'; x0: number; y0: number; x: number; y: number; moved: boolean } | null = null;
  private cursor: { x: number; y: number } | null = null;

  constructor(private client: GameClient, private view: SpaceRenderer) {
    const c = view.canvas;
    c.addEventListener('pointerdown', this.down);
    c.addEventListener('pointermove', this.move);
    c.addEventListener('pointerup', this.up);
    c.addEventListener('pointercancel', () => this.endDrag());
    c.addEventListener('pointerleave', () => {
      this.cursor = null;
      client.set('hovered', 0);
    });
    c.addEventListener('dblclick', (e) => {
      const id = view.picker.pick(e.offsetX, e.offsetY);
      if (id) client.events.emit('focus', { id });
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', this.key);
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.endDrag();
    });
  }

  /** Continuous movement and hover, once per frame. */
  update(dt: number): void {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const k = PAN_KEYS[code];
      if (!k) continue;
      x += k[0];
      y += k[1];
    }
    if (x || y) this.view.rig.pan(x * 900 * dt, y * 900 * dt, this.view.canvas.clientHeight);
    const turn = (this.held.has('KeyQ') ? 1 : 0) - (this.held.has('KeyE') ? 1 : 0);
    if (turn) this.view.rig.rotate(turn * 330 * dt, 0);

    if (this.cursor && !this.drag) {
      const id = this.view.picker.pick(this.cursor.x, this.cursor.y);
      this.client.set('hovered', id);
      this.view.canvas.style.cursor = id ? 'pointer' : 'default';
    }
  }

  private down = (e: PointerEvent): void => {
    // Focus leaves any HUD button so keyboard shortcuts act on the battlefield.
    (document.activeElement as HTMLElement | null)?.blur?.();
    const rotate = e.button === 2 || (e.button === 0 && (e.altKey || e.ctrlKey));
    const mode = e.button === 1 || (e.button === 2 && e.shiftKey) ? 'pan' : rotate ? 'rotate' : 'select';
    if (e.button === 1) e.preventDefault();
    this.drag = { mode, x0: e.offsetX, y0: e.offsetY, x: e.offsetX, y: e.offsetY, moved: false };
    this.view.canvas.setPointerCapture(e.pointerId);
  };

  private move = (e: PointerEvent): void => {
    this.cursor = { x: e.offsetX, y: e.offsetY };
    const d = this.drag;
    if (!d) return;
    const dx = e.offsetX - d.x;
    const dy = e.offsetY - d.y;
    d.x = e.offsetX;
    d.y = e.offsetY;
    if (Math.hypot(d.x - d.x0, d.y - d.y0) > DRAG_THRESHOLD) d.moved = true;
    if (d.mode === 'rotate') this.view.rig.rotate(dx, dy);
    else if (d.mode === 'pan') this.view.rig.pan(dx, dy, this.view.canvas.clientHeight);
    else if (d.moved) this.client.set('dragBox', { x0: d.x0, y0: d.y0, x1: d.x, y1: d.y });
  };

  private up = (e: PointerEvent): void => {
    const d = this.drag;
    this.endDrag();
    if (d?.mode !== 'select') return;
    if (d.moved) {
      this.client.select(this.view.picker.pickBox(d.x0, d.y0, e.offsetX, e.offsetY), e.shiftKey);
      return;
    }
    const id = this.view.picker.pick(e.offsetX, e.offsetY);
    if (id || !e.shiftKey) this.client.select(id ? [id] : [], e.shiftKey);
  };

  private endDrag(): void {
    this.drag = null;
    this.client.set('dragBox', null);
  }

  private wheel = (e: WheelEvent): void => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 32 : 1;
    // Trackpad pinches arrive as ctrl+wheel with small deltas.
    const delta = Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? 0.011 : 0.0016);
    this.view.rig.zoom(Math.exp(delta), this.view.picker.ray(e.offsetX, e.offsetY));
  };

  private key = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code in PAN_KEYS || e.code === 'KeyQ' || e.code === 'KeyE') {
      if (e.code.startsWith('Arrow')) e.preventDefault();
      this.held.add(e.code);
      return;
    }
    if (e.repeat) return;
    const { client } = this;
    switch (e.code) {
      case 'Digit1': return client.events.emit('view', { preset: 'system' });
      case 'Digit2': return client.events.emit('view', { preset: 'fleet' });
      case 'Digit3': return client.events.emit('view', { preset: 'flagship' });
      case 'KeyF': {
        const [id] = client.selection;
        if (id) client.events.emit('focus', { id });
        return;
      }
      case 'KeyP': return client.set('paused', !client.paused);
      case 'KeyH': return client.set('hudHidden', !client.hudHidden);
      case 'Escape': return client.hudHidden ? client.set('hudHidden', false) : client.select([]);
    }
  };
}

import type { GameClient } from '../app/GameClient';
import { PLAYER } from '../config/definitions';
import type { GroundRenderer } from '../scene/GroundRenderer';

const DRAG_THRESHOLD = 5;
const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};

/** Translates mouse, trackpad and keyboard into camera moves, selection and orders. */
export class InputController {
  private held = new Set<string>();
  private drag: { mode: 'select' | 'rotate' | 'pan'; x0: number; y0: number; x: number; y: number; moved: boolean; orders: boolean } | null = null;
  /** How far apart the fingers of a pinch were when last heard of, relative to its start. */
  private spread = 1;
  private pointer: { x: number; y: number } | null = null;

  constructor(private client: GameClient, private view: GroundRenderer) {
    const c = view.canvas;
    c.addEventListener('pointerdown', this.down);
    c.addEventListener('pointermove', this.move);
    c.addEventListener('pointerup', this.up);
    c.addEventListener('pointercancel', () => this.endDrag());
    c.addEventListener('pointerleave', () => {
      this.pointer = null;
      client.set('hovered', 0);
    });
    c.addEventListener('dblclick', this.twice);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', this.key);
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      // macOS never reports a key let go while Command is down, so the view would drift on forever.
      if (e.key === 'Meta') this.held.clear();
    });
    // A pinch over the HUD would otherwise zoom the whole page.
    window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(type, this.pinch as EventListener, { passive: false });
    window.addEventListener('blur', () => {
      this.held.clear();
      this.endDrag();
    });
  }

  /** Continuous movement and hover, once per frame. */
  update(dt: number): void {
    const { client, view } = this;
    if (client.screen !== 'play') {
      this.held.clear();
      return;
    }
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const k = PAN_KEYS[code];
      if (!k) continue;
      x += k[0];
      y += k[1];
    }
    if (x || y) view.rig.pan(x * 1000 * dt, y * 1000 * dt, view.canvas.clientHeight);
    const turn = (this.held.has('KeyQ') ? 1 : 0) - (this.held.has('KeyE') ? 1 : 0);
    if (turn) view.rig.rotate(turn * 330 * dt, 0);

    client.view = view.picker.footprint();
    view.cursor = this.pointer && client.mode.type === 'place' ? view.picker.ground(this.pointer.x, this.pointer.y) : null;
    if (this.pointer && !this.drag) {
      const id = client.mode.type === 'place' ? 0 : view.picker.pick(this.pointer.x, this.pointer.y);
      client.set('hovered', id);
      view.canvas.style.cursor = client.mode.type === 'attackMove' ? 'crosshair' : id ? 'pointer' : 'default';
    }
  }

  private down = (e: PointerEvent): void => {
    // Focus leaves any HUD button so keyboard shortcuts act on the battlefield.
    (document.activeElement as HTMLElement | null)?.blur?.();
    const rotate = e.button === 2 || (e.button === 0 && (e.altKey || e.ctrlKey));
    const mode = e.button === 1 || (e.button === 2 && e.shiftKey) ? 'pan' : rotate ? 'rotate' : 'select';
    if (e.button === 1) e.preventDefault();
    this.drag = { mode, x0: e.offsetX, y0: e.offsetY, x: e.offsetX, y: e.offsetY, moved: false, orders: e.button === 2 || (e.button === 0 && e.ctrlKey) };
    this.view.canvas.setPointerCapture(e.pointerId);
  };

  private move = (e: PointerEvent): void => {
    this.pointer = { x: e.offsetX, y: e.offsetY };
    const d = this.drag;
    if (!d) return;
    const dx = e.offsetX - d.x;
    const dy = e.offsetY - d.y;
    d.x = e.offsetX;
    d.y = e.offsetY;
    if (Math.hypot(d.x - d.x0, d.y - d.y0) > DRAG_THRESHOLD) d.moved = true;
    // Wait for a deliberate drag, so a right-click can also give an order.
    if (d.mode === 'rotate' && d.moved) this.view.rig.rotate(dx, dy);
    else if (d.mode === 'pan') this.view.rig.pan(dx, dy, this.view.canvas.clientHeight);
    else if (d.moved && this.client.mode.type === 'normal') this.client.set('dragBox', { x0: d.x0, y0: d.y0, x1: d.x, y1: d.y });
  };

  private up = (e: PointerEvent): void => {
    const d = this.drag;
    this.endDrag();
    const { client, view } = this;
    if (!d) return;
    if (d.orders) {
      if (d.moved) return;
      // The usual way out of placing or aiming.
      if (client.mode.type !== 'normal') client.set('mode', { type: 'normal' });
      else this.order(e.offsetX, e.offsetY);
      return;
    }
    if (d.mode !== 'select') return;
    if (client.mode.type === 'place') {
      const at = view.picker.ground(e.offsetX, e.offsetY);
      if (at) client.place(at, e.shiftKey);
      return;
    }
    if (client.mode.type === 'attackMove') return this.order(e.offsetX, e.offsetY);
    if (d.moved) {
      const own = view.picker.pickBox(d.x0, d.y0, e.offsetX, e.offsetY).filter((u) => u.owner === PLAYER);
      // Dragging over an army should not pull the harvesters out of the fields.
      const armed = own.filter((u) => u.def.weapon);
      client.select((armed.length ? armed : own).map((u) => u.id), e.shiftKey);
      return;
    }
    const id = view.picker.pick(e.offsetX, e.offsetY);
    if (id || !e.shiftKey) client.select(id ? [id] : [], e.shiftKey);
  };

  /** Double-click takes every unit of that kind in view. */
  private twice = (e: MouseEvent): void => {
    const { client, view } = this;
    const hit = client.world.entities.get(view.picker.pick(e.offsetX, e.offsetY));
    if (hit?.type !== 'unit' || hit.owner !== PLAYER) return;
    const { clientWidth: w, clientHeight: h } = view.canvas;
    client.select(view.picker.pickBox(0, 0, w, h).filter((u) => u.kind === hit.kind && u.owner === PLAYER).map((u) => u.id));
  };

  private order(x: number, y: number): void {
    const { client, view } = this;
    const id = view.picker.pick(x, y);
    const at = client.world.entities.get(id) ?? view.picker.ground(x, y);
    if (!at) return;
    const kind = client.order(at, id);
    if (kind) view.mark(at, kind === 'attack');
  }

  private endDrag(): void {
    this.drag = null;
    this.client.set('dragBox', null);
  }

  private wheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.client.screen !== 'play') return;
    const lines = e.deltaMode === 1 ? 32 : 1;
    // Trackpad pinches arrive as ctrl+wheel with small deltas.
    const delta = Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? 0.011 : 0.0016);
    const at = this.view.picker.ground(e.offsetX, e.offsetY);
    this.view.rig.zoom(Math.exp(delta), at && this.view.toWorld(at));
  };

  /** Safari reports trackpad pinches as gestures of its own, not as wheel turns. */
  private pinch = (e: UIEvent & { scale: number; clientX: number; clientY: number }): void => {
    e.preventDefault();
    const before = e.type === 'gesturestart' ? e.scale : this.spread;
    this.spread = e.scale;
    if (this.client.screen !== 'play' || e.target !== this.view.canvas || !(e.scale > 0) || !(before > 0)) return;
    const box = this.view.canvas.getBoundingClientRect();
    const at = this.view.picker.ground(e.clientX - box.left, e.clientY - box.top);
    this.view.rig.zoom(before / e.scale, at && this.view.toWorld(at));
  };

  private key = (e: KeyboardEvent): void => {
    if (e.code === 'KeyM' && !e.metaKey && !e.ctrlKey && !e.repeat) return this.client.setSound({ muted: !this.client.sound.muted });
    if (this.client.screen !== 'play') return;
    if (e.key === 'Meta') this.held.clear();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code in PAN_KEYS || e.code === 'KeyQ' || e.code === 'KeyE') {
      if (e.code.startsWith('Arrow')) e.preventDefault();
      this.held.add(e.code);
      return;
    }
    if (e.repeat) return;
    const { client } = this;
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) return e.shiftKey ? client.assignGroup(Number(digit[1])) : client.recallGroup(Number(digit[1]));
    switch (e.code) {
      case 'KeyG': return client.select(client.army().map((u) => u.id));
      case 'KeyJ': return client.select(client.wing().map((u) => u.id));
      case 'KeyB': return client.buyAmmo();
      case 'KeyT': return client.selectedUnits().length ? client.set('mode', { type: 'attackMove' }) : undefined;
      case 'KeyX': return client.stop();
      case 'KeyF': return client.focusSelection();
      case 'Space': {
        // Space would otherwise press whichever button was clicked last.
        e.preventDefault();
        const to = client.trouble();
        if (to) client.events.emit('focus', { x: to.x, y: to.y });
        return;
      }
      case 'KeyP': return client.set('paused', !client.paused);
      case 'KeyH': return client.set('hudHidden', !client.hudHidden);
      case 'Escape':
        if (client.hudHidden) client.set('hudHidden', false);
        else if (client.mode.type !== 'normal') client.set('mode', { type: 'normal' });
        else client.select([]);
    }
  };
}

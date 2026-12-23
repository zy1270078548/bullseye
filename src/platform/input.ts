import type { Viewport } from '../render/viewport';

export interface HitZoneRect {
  kind: 'rect';
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onTap?: () => void;
  onLongPress?: () => void;
  onHoldEnd?: () => void;
}

export interface HitZoneCircle {
  kind: 'circle';
  id: string;
  cx: number;
  cy: number;
  r: number;
  onTap?: () => void;
  onLongPress?: () => void;
  onHoldEnd?: () => void;
}

export type HitZone = HitZoneRect | HitZoneCircle;

export interface PointerLogicEvent {
  x: number;
  y: number;
  pointerId: number;
}

export interface InputCallbacks {
  onFirstGesture?: () => void;
  onTap?: (ev: PointerLogicEvent) => void;
}

const LONG_PRESS_MS = 180;
const DRAG_CANCEL_DIST = 20;

/**
 * Pointer-events input router: maps screen pointers to logical coordinates,
 * handles HUD button hit-testing (minimum 44pt), taps, and long presses.
 */
export class InputManager {
  private readonly target: HTMLElement;
  private readonly viewport: Viewport;
  private readonly callbacks: InputCallbacks;
  private zones: HitZone[] = [];
  private hasGesture = false;

  private activePointerId: number | null = null;
  private downX = 0;
  private downY = 0;
  private activeZone: HitZone | null = null;
  private longPressTimer: number | null = null;
  private longPressFired = false;

  constructor(target: HTMLElement, viewport: Viewport, callbacks: InputCallbacks = {}) {
    this.target = target;
    this.viewport = viewport;
    this.callbacks = callbacks;

    this.target.addEventListener('pointerdown', this.onPointerDown);
    this.target.addEventListener('pointermove', this.onPointerMove);
    this.target.addEventListener('pointerup', this.onPointerUp);
    this.target.addEventListener('pointercancel', this.onPointerCancel);
    this.target.addEventListener('touchend', this.onTouchEnd, { passive: false });
    this.target.addEventListener('contextmenu', this.onContextMenu);
  }

  setZones(zones: HitZone[]): void {
    this.zones = zones;
  }

  dispose(): void {
    this.clearLongPress();
    this.target.removeEventListener('pointerdown', this.onPointerDown);
    this.target.removeEventListener('pointermove', this.onPointerMove);
    this.target.removeEventListener('pointerup', this.onPointerUp);
    this.target.removeEventListener('pointercancel', this.onPointerCancel);
    this.target.removeEventListener('touchend', this.onTouchEnd);
    this.target.removeEventListener('contextmenu', this.onContextMenu);
  }

  private hitTest(x: number, y: number): HitZone | null {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]!;
      if (z.kind === 'rect') {
        if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
          return z;
        }
      } else {
        const dx = x - z.cx;
        const dy = y - z.cy;
        if (dx * dx + dy * dy <= z.r * z.r) {
          return z;
        }
      }
    }
    return null;
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  /** Prevent iOS Safari / mobile browsers from synthesizing a delayed ghost `click` after canvas taps. */
  private readonly onTouchEnd = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.hasGesture) {
      this.hasGesture = true;
      this.callbacks.onFirstGesture?.();
    }

    if (this.activePointerId !== null) return;
    const pt = this.viewport.clientToLogic(e.clientX, e.clientY);
    this.activePointerId = e.pointerId;
    this.downX = pt.x;
    this.downY = pt.y;
    this.longPressFired = false;
    this.activeZone = this.hitTest(pt.x, pt.y);

    if (this.activeZone?.onLongPress) {
      const zone = this.activeZone;
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        this.longPressFired = true;
        zone.onLongPress?.();
      }, LONG_PRESS_MS);
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    const pt = this.viewport.clientToLogic(e.clientX, e.clientY);
    const dx = pt.x - this.downX;
    const dy = pt.y - this.downY;
    if (dx * dx + dy * dy > DRAG_CANCEL_DIST * DRAG_CANCEL_DIST) {
      this.clearLongPress();
      if (this.longPressFired) {
        this.activeZone?.onHoldEnd?.();
      }
      this.activeZone = null;
      this.longPressFired = false;
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.clearLongPress();
    const pt = this.viewport.clientToLogic(e.clientX, e.clientY);
    const zone = this.activeZone;
    const wasLongPress = this.longPressFired;

    this.activePointerId = null;
    this.activeZone = null;
    this.longPressFired = false;

    if (wasLongPress) {
      zone?.onHoldEnd?.();
      return;
    }

    if (zone && this.hitTest(pt.x, pt.y)?.id === zone.id) {
      if (e.pointerType === 'touch') e.preventDefault();
      zone.onTap?.();
      return;
    }

    const dx = pt.x - this.downX;
    const dy = pt.y - this.downY;
    if (dx * dx + dy * dy <= DRAG_CANCEL_DIST * DRAG_CANCEL_DIST) {
      this.callbacks.onTap?.({ x: pt.x, y: pt.y, pointerId: e.pointerId });
    }
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.clearLongPress();
    if (this.longPressFired) {
      this.activeZone?.onHoldEnd?.();
    }
    this.activePointerId = null;
    this.activeZone = null;
    this.longPressFired = false;
  };
}

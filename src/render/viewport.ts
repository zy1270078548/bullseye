import {
  computeLayout,
  LOGIC_W,
  MAX_LOGIC_H,
  MIN_LOGIC_H,
  type Layout,
  type SafeAreaInsets,
} from '../config/layout';
import { clamp } from '../core/math';

export interface ViewportState {
  cssW: number;
  cssH: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  isLandscape: boolean;
  safeInsetsCss: SafeAreaInsets;
  layout: Layout;
}

export class Viewport {
  private readonly canvas: HTMLCanvasElement;
  private maxDpr: number;
  private lockedLayout: Layout | null = null;
  private probeEl: HTMLDivElement | null = null;
  private listeners: Array<(state: ViewportState) => void> = [];
  private state: ViewportState;

  private readonly handleResize = (): void => {
    this.update();
  };

  constructor(canvas: HTMLCanvasElement, maxDpr = 2.0) {
    this.canvas = canvas;
    this.maxDpr = maxDpr;
    this.probeEl = this.createSafeAreaProbe();
    this.state = this.compute();
    this.applyCanvasSize();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
  }

  get current(): ViewportState {
    return this.state;
  }

  setMaxDpr(maxDpr: number): void {
    if (this.maxDpr === maxDpr) return;
    this.maxDpr = maxDpr;
    this.update();
  }

  /**
   * Lock logical layout during active battle so screen rotation/resize only changes
   * render scale and never mutates simulation coordinates mid-run.
   */
  lockLayout(locked: boolean, layout = this.state.layout): void {
    this.lockedLayout = locked ? layout : null;
    if (!locked || layout !== this.state.layout) {
      this.update();
    }
  }

  onChange(listener: (state: ViewportState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx !== -1) this.listeners.splice(idx, 1);
    };
  }

  update(): ViewportState {
    this.state = this.compute();
    this.applyCanvasSize();
    for (let i = 0; i < this.listeners.length; i++) {
      this.listeners[i]!(this.state);
    }
    return this.state;
  }

  clientToLogic(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    return {
      x: (localX - this.state.offsetX) / this.state.scale,
      y: (localY - this.state.offsetY) / this.state.scale,
    };
  }

  applyRenderTransform(ctx: CanvasRenderingContext2D, fillColor: string): void {
    const { cssW, cssH, dpr, offsetX, offsetY, scale } = this.state;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = fillColor;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, offsetX * dpr, offsetY * dpr);
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    if (this.probeEl && this.probeEl.parentNode) {
      this.probeEl.parentNode.removeChild(this.probeEl);
    }
    this.probeEl = null;
    this.listeners.length = 0;
  }

  private createSafeAreaProbe(): HTMLDivElement {
    const el = document.createElement('div');
    el.style.position = 'fixed';
    el.style.visibility = 'hidden';
    el.style.pointerEvents = 'none';
    el.style.width = '0';
    el.style.height = '0';
    el.style.paddingTop = 'env(safe-area-inset-top, 0px)';
    el.style.paddingBottom = 'env(safe-area-inset-bottom, 0px)';
    el.style.paddingLeft = 'env(safe-area-inset-left, 0px)';
    el.style.paddingRight = 'env(safe-area-inset-right, 0px)';
    document.body.appendChild(el);
    return el;
  }

  private readSafeInsetsCss(): SafeAreaInsets {
    if (!this.probeEl) {
      return { top: 0, bottom: 0, left: 0, right: 0 };
    }
    const style = getComputedStyle(this.probeEl);
    return {
      top: parseFloat(style.paddingTop) || 0,
      bottom: parseFloat(style.paddingBottom) || 0,
      left: parseFloat(style.paddingLeft) || 0,
      right: parseFloat(style.paddingRight) || 0,
    };
  }

  private compute(): ViewportState {
    const vv = window.visualViewport;
    const cssW = Math.max(1, Math.round(vv?.width ?? window.innerWidth));
    const cssH = Math.max(1, Math.round(vv?.height ?? window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const safeInsetsCss = this.readSafeInsetsCss();

    const targetW = this.lockedLayout ? this.lockedLayout.W : LOGIC_W;
    const targetH = this.lockedLayout
      ? this.lockedLayout.H
      : Math.round(clamp(LOGIC_W * (cssH / cssW), MIN_LOGIC_H, MAX_LOGIC_H));

    const scale = Math.min(cssW / targetW, cssH / targetH);
    const offsetX = (cssW - targetW * scale) * 0.5;
    const offsetY = (cssH - targetH * scale) * 0.5;

    let layout: Layout;
    if (this.lockedLayout) {
      layout = this.lockedLayout;
    } else {
      // Subtract any natural vertical letterboxing margin from safe-area insets
      const effTopLogic = Math.max(0, safeInsetsCss.top - offsetY) / scale;
      const effBottomLogic = Math.max(0, safeInsetsCss.bottom - offsetY) / scale;
      const effLeftLogic = Math.max(0, safeInsetsCss.left - offsetX) / scale;
      const effRightLogic = Math.max(0, safeInsetsCss.right - offsetX) / scale;
      layout = computeLayout(cssW, cssH, {
        top: effTopLogic,
        bottom: effBottomLogic,
        left: effLeftLogic,
        right: effRightLogic,
      });
    }

    return {
      cssW,
      cssH,
      dpr,
      scale,
      offsetX,
      offsetY,
      isLandscape: cssW > cssH * 1.05,
      safeInsetsCss,
      layout,
    };
  }

  private applyCanvasSize(): void {
    const { cssW, cssH, dpr } = this.state;
    const targetPxW = Math.max(1, Math.round(cssW * dpr));
    const targetPxH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== targetPxW) this.canvas.width = targetPxW;
    if (this.canvas.height !== targetPxH) this.canvas.height = targetPxH;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
  }
}

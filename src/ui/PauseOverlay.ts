import type { WorldReadonlyView } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface PauseOverlayHandlers {
  onResume: () => void;
  onOpenBuild: () => void;
  onOpenCodex: () => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onToggleMute: () => boolean;
}

/**
 * Pause modal using the unified BuildPanel and pure pixel SVG icons.
 */
export class PauseOverlay {
  readonly el: HTMLDivElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly buildBtn: HTMLButtonElement;

  constructor(parent: HTMLElement, handlers: PauseOverlayHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.innerHTML = `
      <div class="modal-panel">
        <div class="ink-title"><span>已暂停</span></div>
        <div class="modal-btns">
          <button type="button" class="btn primary" data-action="resume">${pxIcon('play', 15)} 继续游戏</button>
          <button type="button" class="btn" data-action="build">${pxIcon('build', 15)} 当前构筑</button>
          <button type="button" class="btn" data-action="codex">${pxIcon('codex', 15)} 查看本关图鉴</button>
          <button type="button" class="btn" data-action="settings">${pxIcon('settings', 15)} 设置</button>
          <button type="button" class="btn" data-action="mute">${pxIcon('sound_on', 15)} 音效：开启</button>
          <button type="button" class="btn" data-action="restart">${pxIcon('retry', 15)} 重新开始</button>
          <button type="button" class="btn" data-action="menu">${pxIcon('home', 15)} 返回主菜单</button>
        </div>
      </div>
    `;

    this.muteBtn = this.el.querySelector('[data-action="mute"]') as HTMLButtonElement;
    this.buildBtn = this.el.querySelector('[data-action="build"]') as HTMLButtonElement;

    this.el.querySelector('[data-action="resume"]')?.addEventListener('click', handlers.onResume);
    this.buildBtn.addEventListener('click', handlers.onOpenBuild);
    this.el.querySelector('[data-action="codex"]')?.addEventListener('click', handlers.onOpenCodex);
    this.el.querySelector('[data-action="settings"]')?.addEventListener('click', handlers.onOpenSettings);
    this.el.querySelector('[data-action="restart"]')?.addEventListener('click', handlers.onRestart);
    this.el.querySelector('[data-action="menu"]')?.addEventListener('click', handlers.onMenu);
    this.muteBtn.addEventListener('click', () => {
      const muted = handlers.onToggleMute();
      this.renderMuteBtn(muted);
    });

    parent.appendChild(this.el);
  }

  private renderMuteBtn(muted: boolean): void {
    this.muteBtn.innerHTML = muted
      ? `${pxIcon('sound_off', 15)} 音效：已静音`
      : `${pxIcon('sound_on', 15)} 音效：开启`;
  }

  show(world: WorldReadonlyView, muted: boolean): void {
    this.renderMuteBtn(muted);
    const fusionTag = world.fusions.size > 0 ? ` · ${world.fusions.size}融合` : '';
    this.buildBtn.innerHTML = `${pxIcon('build', 15)} 当前构筑（${world.skills.length}技能${fusionTag}）`;
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

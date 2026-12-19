import { getTalentDef } from '../data/skills';
import type { WorldReadonlyView } from '../sim/types';

export interface PauseOverlayHandlers {
  onResume: () => void;
  onOpenCodex: () => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onToggleMute: () => boolean;
}

export class PauseOverlay {
  readonly el: HTMLDivElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly buildEl: HTMLDivElement;

  constructor(parent: HTMLElement, handlers: PauseOverlayHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.innerHTML = `
      <div class="modal-panel">
        <div class="ink-title"><span>已暂停</span></div>
        <div class="modal-btns">
          <button class="btn primary" data-action="resume">继续游戏</button>
          <button class="btn" data-action="codex">📖 查看本关图鉴</button>
          <button class="btn" data-action="settings">⚙ 设置</button>
          <button class="btn" data-action="mute">音效：开启</button>
          <button class="btn" data-action="restart">重新开始</button>
          <button class="btn" data-action="menu">返回主菜单</button>
        </div>
        <div class="build-strip">
          <div style="font-weight:900;margin-bottom:6px">当前构筑</div>
          <div class="build-strip-body"></div>
        </div>
      </div>
    `;

    this.muteBtn = this.el.querySelector('[data-action="mute"]') as HTMLButtonElement;
    this.buildEl = this.el.querySelector('.build-strip-body') as HTMLDivElement;

    this.el.querySelector('[data-action="resume"]')?.addEventListener('click', handlers.onResume);
    this.el.querySelector('[data-action="codex"]')?.addEventListener('click', handlers.onOpenCodex);
    this.el.querySelector('[data-action="settings"]')?.addEventListener('click', handlers.onOpenSettings);
    this.el.querySelector('[data-action="restart"]')?.addEventListener('click', handlers.onRestart);
    this.el.querySelector('[data-action="menu"]')?.addEventListener('click', handlers.onMenu);
    this.muteBtn.addEventListener('click', () => {
      const muted = handlers.onToggleMute();
      this.muteBtn.textContent = muted ? '音效：已静音' : '音效：开启';
    });

    parent.appendChild(this.el);
  }

  show(world: WorldReadonlyView, muted: boolean): void {
    this.muteBtn.textContent = muted ? '音效：已静音' : '音效：开启';
    this.buildEl.innerHTML = '';
    for (let i = 0; i < world.skills.length; i++) {
      const s = world.skills[i]!;
      const row = document.createElement('div');
      row.className = 'build-skill-row';
      let html = `<strong>${s.def.name}</strong>`;
      for (const [tid, stacks] of s.talents.entries()) {
        const tDef = getTalentDef(s.id, tid);
        const cls = tDef?.kind === 'evolution' ? 'build-chip evo' : 'build-chip';
        html += `<span class="${cls}">${tDef?.name ?? tid}${stacks > 1 ? ` ×${stacks}` : ''}</span>`;
      }
      if (s.talents.size === 0) html += '<span class="build-chip">基础</span>';
      row.innerHTML = html;
      this.buildEl.appendChild(row);
    }
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

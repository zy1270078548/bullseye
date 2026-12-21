import { ACHIEVEMENTS, formatAchievementReward } from '../data/achievements';
import type { SaveManager } from '../meta/save';
import { pxIcon } from './pixelIcons';

/**
 * Achievements modal overlay (Phase D sleek dark pixel style, zero emojis).
 */
export class AchievementsOverlay {
  readonly el: HTMLDivElement;
  private readonly countEl: HTMLSpanElement;
  private readonly listEl: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    private readonly save: SaveManager,
    onClose: () => void,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'overlay codex-overlay';
    this.el.style.zIndex = '34';
    this.el.innerHTML = `
      <div class="panel-box codex-panel">
        <div class="panel-header-row">
          <div class="ink-title small"><span>${pxIcon('trophy', 18)} 成就</span></div>
          <span class="currency-pill" data-role="count">0 / 12</span>
        </div>
        <div class="codex-list" data-role="list"></div>
        <button type="button" class="btn primary" data-action="close">返回</button>
      </div>
    `;

    this.countEl = this.el.querySelector('[data-role="count"]') as HTMLSpanElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;
    this.el.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.hide();
      onClose();
    });

    parent.appendChild(this.el);
  }

  show(): void {
    let unlockedCount = 0;
    this.listEl.innerHTML = '';

    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      const a = ACHIEVEMENTS[i]!;
      const done = this.save.hasAchievement(a.id);
      if (done) unlockedCount++;

      const card = document.createElement('div');
      card.className = `meta-card${done ? ' highlight' : ' locked'}`;
      card.innerHTML = `
        <div class="ach-icon">${pxIcon(done ? 'trophy' : 'lock', 22)}</div>
        <div class="meta-info">
          <div class="meta-title">
            <span>${a.name}</span>
            <span class="meta-lv-tag">${done ? '已达成' : '未解锁'}</span>
          </div>
          <div class="meta-desc">${a.desc}</div>
        </div>
        <div class="ach-reward">${formatAchievementReward(a)}</div>
      `;
      this.listEl.appendChild(card);
    }

    this.countEl.textContent = `${unlockedCount} / ${ACHIEVEMENTS.length}`;
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

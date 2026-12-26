import { ACHIEVEMENTS, formatAchievementReward } from '../data/achievements';
import { MAX_ASCENSION } from '../data/ascension';
import { MAX_CAMPAIGN_STAGE } from '../data/stages';
import type { SaveManager } from '../meta/save';
import { pxIcon } from './pixelIcons';

/**
 * Achievements modal overlay (Phase D sleek dark pixel style, zero emojis).
 */
export class AchievementsOverlay {
  readonly el: HTMLDivElement;
  private readonly countEl: HTMLSpanElement;
  private readonly progressEl: HTMLDivElement;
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
      <div class="panel-box codex-panel achievement-panel">
        <div class="panel-header-row">
          <div class="ink-title small"><span>${pxIcon('trophy', 18)} 成就</span></div>
          <span class="currency-pill" data-role="count"></span>
        </div>
        <div class="achievement-progress" data-role="progress"></div>
        <div class="codex-list" data-role="list"></div>
        <button type="button" class="btn primary" data-action="close">返回</button>
      </div>
    `;

    this.countEl = this.el.querySelector('[data-role="count"]') as HTMLSpanElement;
    this.progressEl = this.el.querySelector('[data-role="progress"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;
    this.el.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.hide();
      onClose();
    });

    parent.appendChild(this.el);
  }

  show(): void {
    let unlockedCount = 0;
    const { clearedStage, stars, endlessBest } = this.save.current.progress;
    const totalStars = Object.values(stars).reduce<number>((sum, n) => sum + n, 0);
    this.progressEl.innerHTML = `
      <span>战役 <b>${clearedStage}/${MAX_CAMPAIGN_STAGE}</b></span>
      <span>星级 <b>${totalStars}/${MAX_CAMPAIGN_STAGE * 3}</b></span>
      <span>苦难 <b>${this.save.getMaxBestAscensionCleared()}/${MAX_ASCENSION}</b></span>
      <span>无尽 <b>${endlessBest} 波</b></span>`;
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
          <div class="ach-reward">${formatAchievementReward(a)}</div>
        </div>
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

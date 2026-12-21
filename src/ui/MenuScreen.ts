import { getStageDef } from '../data/stages';
import { STRINGS } from '../data/strings.zh';
import type { SaveManager } from '../meta/save';
import { pxIcon } from './pixelIcons';

export interface MenuScreenHandlers {
  onResumeRun: () => void;
  onQuickStart: () => void;
  onOpenStages: () => void;
  onOpenSpellbook: () => void;
  onOpenTalents: () => void;
  onOpenGems: () => void;
  onOpenCodex: () => void;
  onOpenAchievements: () => void;
  onOpenSettings: () => void;
}

export class MenuScreen {
  readonly el: HTMLDivElement;
  private readonly currencyBar: HTMLDivElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly bookBtn: HTMLButtonElement;

  constructor(parent: HTMLElement, handlers: MenuScreenHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'overlay menu-overlay';
    this.el.innerHTML = `
      <div class="menu-box">
        <div class="menu-currency-bar" data-role="currency">
          <span class="cur-item">${pxIcon('coin', 16)} 0</span>
          <span class="cur-item">${pxIcon('gem', 16)} 0</span>
          <span class="cur-item">${pxIcon('sword', 16)} 战力 5</span>
        </div>
        <div class="ink-title"><span>${STRINGS.title}</span></div>
        <div class="menu-sub">像素暗黑塔防 · 肉鸽构筑 · 自动施法</div>
        <button type="button" class="btn primary" data-action="resume-run" style="display:none">继续上局</button>
        <button type="button" class="btn primary" data-action="quick-start">${pxIcon('play', 16)} 开始游戏 · 第1关</button>
        <div class="menu-grid-btns cols-4">
          <button type="button" class="btn small nav-tile" data-action="stages">${pxIcon('stage', 18)}<span>关卡</span></button>
          <button type="button" class="btn small nav-tile" data-action="spellbook">${pxIcon('book', 18)}<span>法术书</span></button>
          <button type="button" class="btn small nav-tile" data-action="talents">${pxIcon('talent', 18)}<span>天赋</span></button>
          <button type="button" class="btn small nav-tile" data-action="gems">${pxIcon('gem', 18)}<span>宝石</span></button>
        </div>
        <div class="menu-grid-btns cols-3">
          <button type="button" class="btn small" data-action="codex">${pxIcon('codex', 16)} 图鉴</button>
          <button type="button" class="btn small" data-action="achievements">${pxIcon('trophy', 16)} 成就</button>
          <button type="button" class="btn small" data-action="settings">${pxIcon('settings', 16)} 设置</button>
        </div>
        <div class="menu-tips">
          <div>13 技能 · 6 元素融合 · 28 符文宝石 · 30 关 · 10 阶苦难 + 无尽</div>
        </div>
        <div class="menu-footer">同人学习作品 · 零内购 · 离线可玩</div>
      </div>
    `;

    this.currencyBar = this.el.querySelector('[data-role="currency"]') as HTMLDivElement;
    this.resumeBtn = this.el.querySelector('[data-action="resume-run"]') as HTMLButtonElement;
    this.startBtn = this.el.querySelector('[data-action="quick-start"]') as HTMLButtonElement;
    this.bookBtn = this.el.querySelector('[data-action="spellbook"]') as HTMLButtonElement;

    this.resumeBtn.addEventListener('click', handlers.onResumeRun);
    this.startBtn.addEventListener('click', handlers.onQuickStart);
    this.el.querySelector('[data-action="stages"]')?.addEventListener('click', handlers.onOpenStages);
    this.bookBtn.addEventListener('click', handlers.onOpenSpellbook);
    this.el.querySelector('[data-action="talents"]')?.addEventListener('click', handlers.onOpenTalents);
    this.el.querySelector('[data-action="gems"]')?.addEventListener('click', handlers.onOpenGems);
    this.el.querySelector('[data-action="codex"]')?.addEventListener('click', handlers.onOpenCodex);
    this.el
      .querySelector('[data-action="achievements"]')
      ?.addEventListener('click', handlers.onOpenAchievements);
    this.el.querySelector('[data-action="settings"]')?.addEventListener('click', handlers.onOpenSettings);

    parent.appendChild(this.el);
  }

  show(currentStageId: number, save: SaveManager): void {
    const cur = save.current;
    const snap = save.getRunSnapshot();
    const power = save.getPlayerPower();
    this.currencyBar.innerHTML = `
      <span class="cur-item">${pxIcon('coin', 16)} ${cur.coins}</span>
      <span class="cur-item">${pxIcon('gem', 16)} ${cur.runestones}</span>
      <span class="cur-item">${pxIcon('sword', 16)} 战力 ${power}</span>
    `;

    const hasGift = save.hasFreeStage1SpellbookGift();
    this.bookBtn.innerHTML = `${pxIcon('book', 18)}<span>法术书</span>${hasGift ? `<span class="gift-dot">${pxIcon('gift', 12)}</span>` : ''}`;

    const st = getStageDef(currentStageId);
    if (snap) {
      const snapStage = getStageDef(snap.endless ? 0 : snap.stage);
      this.resumeBtn.innerHTML = `${pxIcon('play', 16)} 继续上局（${snapStage.shortName} · 第 ${snap.wave} 波）`;
      this.resumeBtn.style.display = 'inline-flex';
      this.startBtn.classList.remove('primary');
      this.startBtn.innerHTML = `开始新局 · ${st.shortName}`;
    } else {
      this.resumeBtn.style.display = 'none';
      this.startBtn.classList.add('primary');
      this.startBtn.innerHTML = `${pxIcon('play', 16)} 开始游戏 · ${st.name}`;
    }
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

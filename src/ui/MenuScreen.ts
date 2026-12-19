import { getStageDef } from '../data/stages';
import { STRINGS } from '../data/strings.zh';
import type { SaveManager } from '../meta/save';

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
          <span>🪙 0</span>
          <span>💎 0</span>
          <span>⚔ 战力 5</span>
        </div>
        <div class="ink-title"><span>${STRINGS.title}</span></div>
        <div class="menu-sub">黑白涂鸦 · 竖屏肉鸽塔防 · 自动施法</div>
        <button class="btn primary" data-action="resume-run" style="display:none">继续上局</button>
        <button class="btn primary" data-action="quick-start">开始游戏 · 第1关 翠绿草原</button>
        <div class="menu-grid-btns cols-4">
          <button class="btn small" data-action="stages">🗺 关卡</button>
          <button class="btn small" data-action="spellbook">📕 法术书</button>
          <button class="btn small" data-action="talents">⚡ 天赋</button>
          <button class="btn small" data-action="gems">💎 宝石</button>
        </div>
        <div class="menu-grid-btns cols-3">
          <button class="btn small" data-action="codex">📖 图鉴</button>
          <button class="btn small" data-action="achievements">🏆 成就</button>
          <button class="btn small" data-action="settings">⚙ 设置</button>
        </div>
        <div class="menu-tips">
          <div>· 战局结算获金币与符石，升级法术书解锁高阶词条与流派进化</div>
          <div>· 13 种技能 · 13 种怪 · 7 精英词缀 · 6 大 Boss · 10 关 + 无尽</div>
        </div>
        <div class="menu-footer">同人学习作品 · 仅供学习 · 不商用 · 离线可玩</div>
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
      <span>🪙 ${cur.coins}</span>
      <span>💎 ${cur.runestones}</span>
      <span>⚔ 战力 ${power}</span>
    `;

    this.bookBtn.textContent = save.hasFreeStage1SpellbookGift() ? '📕 法术书 🎁' : '📕 法术书';

    const st = getStageDef(currentStageId);
    if (snap) {
      const snapStage = getStageDef(snap.endless ? 0 : snap.stage);
      this.resumeBtn.textContent = `继续上局（${snapStage.shortName} · 第 ${snap.wave} 波）`;
      this.resumeBtn.style.display = 'inline-flex';
      this.startBtn.classList.remove('primary');
      this.startBtn.textContent = `开始新局 · ${st.shortName}`;
    } else {
      this.resumeBtn.style.display = 'none';
      this.startBtn.classList.add('primary');
      this.startBtn.textContent = `开始游戏 · ${st.name}`;
    }
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

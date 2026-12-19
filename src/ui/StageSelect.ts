import type { SaveManager } from '../meta/save';
import { getBossDef } from '../data/bosses';
import { getMonsterDef } from '../data/monsters';
import { CAMPAIGN_STAGES, ENDLESS_STAGE, getStageDef, RECOMMENDED_POWER } from '../data/stages';
import { THEME_PAPER } from '../render/palette';
import { getMonsterPortraitUrl } from '../render/spriteCache';
import type { StageDef } from '../sim/types';

export interface StageSelectHandlers {
  onStartStage: (stageId: number) => void;
  onOpenCodex: () => void;
  onBack: () => void;
}

function renderStars(stars: number): string {
  let out = '';
  for (let i = 1; i <= 3; i++) {
    out += `<span class="stage-star${i <= stars ? ' on' : ''}">★</span>`;
  }
  return out;
}

/**
 * Campaign Stages 1..10 + Endless Mode selector with monster lineup preview,
 * Boss counter tips, star ratings, and top-right Codex entry (04 §5 & §6).
 */
export class StageSelect {
  readonly el: HTMLDivElement;
  private readonly progress: SaveManager;
  private readonly handlers: StageSelectHandlers;
  private readonly listEl: HTMLDivElement;
  private readonly detailEl: HTMLDivElement;
  private selectedId = 1;

  constructor(parent: HTMLElement, progress: SaveManager, handlers: StageSelectHandlers) {
    this.progress = progress;
    this.handlers = handlers;

    this.el = document.createElement('div');
    this.el.className = 'overlay stage-overlay';
    this.el.innerHTML = `
      <div class="stage-shell">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="back">返回</button>
          <div class="sheet-title">选择关卡</div>
          <button type="button" class="btn small primary" data-action="codex">📖 图鉴</button>
        </div>
        <div class="stage-list" data-role="list"></div>
        <div class="stage-detail" data-role="detail"></div>
      </div>
    `;

    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;
    this.detailEl = this.el.querySelector('[data-role="detail"]') as HTMLDivElement;

    this.el.querySelector('[data-action="back"]')?.addEventListener('click', handlers.onBack);
    this.el.querySelector('[data-action="codex"]')?.addEventListener('click', handlers.onOpenCodex);

    this.listEl.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-stage-id]');
      if (!card) return;
      const id = Number(card.dataset.stageId);
      if (!this.progress.isStageUnlocked(id)) return;
      this.selectedId = id;
      this.render();
    });

    this.detailEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action="launch"]');
      if (!btn) return;
      this.handlers.onStartStage(this.selectedId);
    });

    parent.appendChild(this.el);
  }

  show(initialStageId?: number): void {
    if (initialStageId !== undefined && this.progress.isStageUnlocked(initialStageId)) {
      this.selectedId = initialStageId;
    }
    this.render();
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }

  private render(): void {
    const all: StageDef[] = [...CAMPAIGN_STAGES, ENDLESS_STAGE];
    this.listEl.innerHTML = all.map((st) => this.renderStageCard(st)).join('');
    this.renderDetail(getStageDef(this.selectedId));
  }

  private renderStageCard(st: StageDef): string {
    const unlocked = this.progress.isStageUnlocked(st.id);
    const active = st.id === this.selectedId;
    const isDark = st.theme === 'throne';
    const swatch = THEME_PAPER[st.theme];
    const recPower = RECOMMENDED_POWER[st.id] ?? 0;
    const myPower = this.progress.getPlayerPower();

    const bossLabel = st.endless
      ? '每 10 波轮换 Boss'
      : st.boss2Id
        ? `双BOSS：${getMonsterDef(st.bossId).name} + ${getMonsterDef(st.boss2Id).name}`
        : `BOSS：${getMonsterDef(st.bossId).name}`;

    const rightBadge = st.endless
      ? `<span class="stage-endless-best">最高 第${this.progress.getEndlessBestWave()}波</span>`
      : `<div class="stage-stars">${renderStars(this.progress.getStageStars(st.id))}</div>`;

    return `
      <div class="stage-card${active ? ' active' : ''}${unlocked ? '' : ' locked'}${st.endless ? ' endless' : ''}" data-stage-id="${st.id}">
        <div class="stage-swatch" style="background:${swatch};color:${isDark ? '#fff' : '#1a1a1a'}">
          ${st.endless ? '∞' : unlocked ? st.id : '🔒'}
        </div>
        <div class="stage-meta">
          <div class="stage-name-row">
            <strong>${st.name}</strong>
            ${rightBadge}
          </div>
          <div class="stage-sub-row">
            <span>${bossLabel}</span>
            <span>战力 ${myPower}/${recPower}</span>
          </div>
        </div>
      </div>
    `;
  }

  private renderDetail(st: StageDef): void {
    const poolIcons = st.monsterPool
      .slice(0, 8)
      .map((e) => {
        const def = getMonsterDef(e.id);
        return `<div class="roster-chip"><img src="${getMonsterPortraitUrl(e.id)}" alt="${def.name}" /><span>${def.name}</span></div>`;
      })
      .join('');

    const extraCount = Math.max(0, st.monsterPool.length - 8);
    const boss1 = getBossDef(st.bossId);
    const boss2 = st.boss2Id ? getBossDef(st.boss2Id) : undefined;

    let bossHtml = '';
    if (st.endless) {
      bossHtml = `
        <div class="boss-tip-box">
          <strong>无尽规则：</strong>波次无上限；每 10 波轮换 6 大 Boss；怪物血量按 1.12^(w/5) 指数成长。
        </div>
      `;
    } else {
      const b1Portrait = getMonsterPortraitUrl(st.bossId, true);
      const b2Html = boss2
        ? `<div class="boss-preview-row">
            <img src="${getMonsterPortraitUrl(boss2.id, true)}" alt="${boss2.name}" />
            <div><strong>${boss2.name}</strong> (×${st.boss2HpMul ?? st.bossHpMul} · +15s 登场)<div class="boss-tip-text">${boss2.tip}</div></div>
          </div>`
        : '';

      bossHtml = `
        <div class="boss-tip-box">
          <div class="boss-preview-row">
            <img src="${b1Portrait}" alt="${boss1?.name ?? st.bossId}" />
            <div><strong>${boss1?.name ?? st.bossId}</strong> (×${st.bossHpMul})<div class="boss-tip-text">${boss1?.tip ?? ''}</div></div>
          </div>
          ${b2Html}
        </div>
      `;
    }

    this.detailEl.innerHTML = `
      <div class="detail-head">
        <span>${st.name} · 血量 ×${st.hpMul} / 伤害 ×${st.dmgMul}</span>
        ${st.unlockNote ? `<span class="detail-unlock">${st.unlockNote}</span>` : ''}
      </div>
      <div class="roster-strip">
        ${poolIcons}
        ${extraCount > 0 ? `<div class="roster-more">+${extraCount}种</div>` : ''}
      </div>
      ${bossHtml}
      <button type="button" class="btn primary" style="width:100%" data-action="launch">
        开始挑战 · ${st.shortName}
      </button>
    `;
  }
}

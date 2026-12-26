import { ASCENSION_TIERS, computeAscensionModifiers } from '../data/ascension';
import { getBossDef } from '../data/bosses';
import { STAGE_MODIFIERS } from '../data/modifiers';
import { getMonsterDef } from '../data/monsters';
import {
  CAMPAIGN_STAGES,
  CHAPTERS,
  ENDLESS_STAGE,
  getRecommendedPower,
  getStageDef,
} from '../data/stages';
import { stageRunestones } from '../data/upgrades';
import type { SaveManager } from '../meta/save';
import { THEME_PAPER } from '../render/palette';
import { getMonsterPortraitUrl } from '../render/spriteCache';
import type { StageDef, StageModifierId } from '../sim/types';
import { pxIcon, type PixelIconName } from './pixelIcons';

export interface StageSelectHandlers {
  onStartStage: (stageId: number, ascension: number) => void;
  onOpenCodex: () => void;
  onBack: () => void;
}

const MODIFIER_ICONS: Readonly<Record<StageModifierId, PixelIconName>> = {
  air_raid: 'wing',
  iron_wall: 'shield',
  swift_march: 'bolt',
  twin_elites: 'crown',
  shielded_horde: 'gem',
  regen_mist: 'leaf',
  glass_cannon: 'sword',
  arcane_surge: 'sparkle',
  vanguard_rush: 'clock',
  boss_frenzy: 'flame',
};

function renderStars(stars: number): string {
  let out = '';
  for (let i = 1; i <= 3; i++) {
    out += pxIcon(i <= stars ? 'star' : 'star_off', 14);
  }
  return out;
}

/**
 * Campaign Stages 1..30 (5 Chapters) + Endless Mode selector with chapter filter tabs,
 * pixel SVG Stage Modifier badges, Ascension 0..10 stepper, monster lineup preview, and Boss tips.
 */
export class StageSelect {
  readonly el: HTMLDivElement;
  private readonly progress: SaveManager;
  private readonly handlers: StageSelectHandlers;
  private readonly tabsEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly detailEl: HTMLDivElement;
  private selectedId = 1;
  private selectedChapter: number | 'endless' = 1;
  private selectedAscension = 0;

  constructor(parent: HTMLElement, progress: SaveManager, handlers: StageSelectHandlers) {
    this.progress = progress;
    this.handlers = handlers;

    this.el = document.createElement('div');
    this.el.className = 'overlay stage-overlay';
    this.el.innerHTML = `
      <div class="stage-shell">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="back">${pxIcon('back', 14)} 返回</button>
          <div class="sheet-title">选择关卡</div>
          <button type="button" class="btn small primary" data-action="codex">${pxIcon('codex', 15)} 图鉴</button>
        </div>
        <div class="chapter-tabs" data-role="tabs"></div>
        <div class="stage-list" data-role="list"></div>
        <div class="stage-detail" data-role="detail"></div>
      </div>
    `;

    this.tabsEl = this.el.querySelector('[data-role="tabs"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;
    this.detailEl = this.el.querySelector('[data-role="detail"]') as HTMLDivElement;

    this.el.querySelector('[data-action="back"]')?.addEventListener('click', handlers.onBack);
    this.el.querySelector('[data-action="codex"]')?.addEventListener('click', handlers.onOpenCodex);

    this.tabsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-chapter]');
      if (!btn) return;
      const raw = btn.dataset.chapter;
      if (raw === 'endless') {
        this.selectedChapter = 'endless';
        if (this.progress.isStageUnlocked(0)) {
          this.selectedId = 0;
          this.selectedAscension = 0;
        }
      } else {
        const ch = Number(raw);
        this.selectedChapter = ch;
        const firstUnlocked = CAMPAIGN_STAGES.find(
          (s) => s.chapter === ch && this.progress.isStageUnlocked(s.id),
        );
        if (firstUnlocked) {
          this.selectedId = firstUnlocked.id;
        }
      }
      this.render();
    });

    this.listEl.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-stage-id]');
      if (!card) return;
      const id = Number(card.dataset.stageId);
      if (!this.progress.isStageUnlocked(id)) return;
      this.selectedId = id;
      if (id === 0) this.selectedAscension = 0;
      this.render();
    });

    this.detailEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const decBtn = target.closest<HTMLButtonElement>('[data-action="asc-dec"]');
      if (decBtn) {
        this.selectedAscension = Math.max(0, this.selectedAscension - 1);
        this.renderDetail(getStageDef(this.selectedId));
        return;
      }
      const incBtn = target.closest<HTMLButtonElement>('[data-action="asc-inc"]');
      if (incBtn) {
        const maxAsc = this.progress.getMaxAscensionUnlocked();
        this.selectedAscension = Math.min(maxAsc, this.selectedAscension + 1);
        this.renderDetail(getStageDef(this.selectedId));
        return;
      }
      const btn = target.closest<HTMLButtonElement>('[data-action="launch"]');
      if (!btn) return;
      const asc = this.selectedId === 0 ? 0 : this.selectedAscension;
      this.handlers.onStartStage(this.selectedId, asc);
    });

    parent.appendChild(this.el);
  }

  show(initialStageId?: number, initialAscension = 0): void {
    if (initialStageId !== undefined && this.progress.isStageUnlocked(initialStageId)) {
      this.selectedId = initialStageId;
    }
    const maxAsc = this.progress.getMaxAscensionUnlocked();
    this.selectedAscension =
      this.selectedId === 0 ? 0 : Math.max(0, Math.min(maxAsc, initialAscension));
    const st = getStageDef(this.selectedId);
    this.selectedChapter = st.endless ? 'endless' : (st.chapter ?? 1);
    this.render();
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }

  private render(): void {
    const tabHtml = CHAPTERS.map(
      (ch) =>
        `<button type="button" class="chapter-tab${this.selectedChapter === ch.id ? ' active' : ''}" data-chapter="${ch.id}">第${ch.id}章</button>`,
    ).join('');
    const endlessTab = `<button type="button" class="chapter-tab${this.selectedChapter === 'endless' ? ' active' : ''}" data-chapter="endless">无尽</button>`;
    this.tabsEl.innerHTML = tabHtml + endlessTab;

    const visibleStages: StageDef[] =
      this.selectedChapter === 'endless'
        ? [ENDLESS_STAGE]
        : CAMPAIGN_STAGES.filter((s) => (s.chapter ?? 1) === this.selectedChapter);

    this.listEl.innerHTML = visibleStages.map((st) => this.renderStageCard(st)).join('');
    this.renderDetail(getStageDef(this.selectedId));
  }

  private renderStageCard(st: StageDef): string {
    const unlocked = this.progress.isStageUnlocked(st.id);
    const active = st.id === this.selectedId;
    const swatch = THEME_PAPER[st.theme];
    const recPower = getRecommendedPower(st.id, 0);
    const myPower = this.progress.getPlayerPower();
    const bestAsc = st.endless ? 0 : this.progress.getStageBestAscension(st.id);

    const bossLabel = st.endless
      ? '每 10 波轮换 Boss'
      : st.boss2Id
        ? `双BOSS：${getMonsterDef(st.bossId).name} + ${getMonsterDef(st.boss2Id).name}`
        : `BOSS：${getMonsterDef(st.bossId).name}`;

    const modBadges = (st.modifiers ?? [])
      .map((mid) => {
        const m = STAGE_MODIFIERS[mid];
        return `<span class="mod-pill" title="${m.desc}">${pxIcon(MODIFIER_ICONS[mid], 12)} ${m.name}</span>`;
      })
      .join('');

    const rightBadge = st.endless
      ? `<span class="stage-endless-best">最高 第${this.progress.getEndlessBestWave()}波</span>`
      : `<div class="stage-stars">${bestAsc > 0 ? `<span class="asc-pill">苦难${bestAsc}</span>` : ''}${renderStars(this.progress.getStageStars(st.id))}</div>`;

    const swatchContent = st.endless ? '∞' : unlocked ? String(st.id) : pxIcon('lock', 18);

    return `
      <div class="stage-card${active ? ' active' : ''}${unlocked ? '' : ' locked'}${st.endless ? ' endless' : ''}" data-stage-id="${st.id}">
        <div class="stage-swatch" style="background:${swatch}">
          ${swatchContent}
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
          ${modBadges ? `<div class="mod-row">${modBadges}</div>` : ''}
        </div>
      </div>
    `;
  }

  private renderDetail(st: StageDef): void {
    const poolIcons = st.monsterPool
      .slice(0, 7)
      .map((e) => {
        const def = getMonsterDef(e.id);
        return `<div class="roster-chip"><img src="${getMonsterPortraitUrl(e.id)}" alt="${def.name}" /><span>${def.name}</span></div>`;
      })
      .join('');

    const extraCount = Math.max(0, st.monsterPool.length - 7);
    const boss1 = getBossDef(st.bossId);
    const boss2 = st.boss2Id ? getBossDef(st.boss2Id) : undefined;

    const modHtml =
      st.modifiers && st.modifiers.length > 0
        ? `<div class="detail-mods">${st.modifiers
            .map((mid) => {
              const m = STAGE_MODIFIERS[mid];
              return `<span class="mod-detail-chip">${pxIcon(MODIFIER_ICONS[mid], 13)} <strong>${m.name}</strong>：${m.desc}</span>`;
            })
            .join('')}</div>`
        : '';

    let ascHtml = '';
    const maxAsc = this.progress.getMaxAscensionUnlocked();
    if (!st.endless && maxAsc > 0) {
      const asc = Math.min(this.selectedAscension, maxAsc);
      this.selectedAscension = asc;
      const ascMods = computeAscensionModifiers(asc);
      const tierDef = asc > 0 ? ASCENSION_TIERS[asc - 1] : null;
      const recWithAsc = getRecommendedPower(st.id, asc);
      const myPwr = this.progress.getPlayerPower();
      const desc =
        asc === 0
          ? `标准难度（推荐战力 ${recWithAsc}，当前 ${myPwr}）`
          : `苦难 ${asc} · ${tierDef?.title ?? ''}（金币 ×${ascMods.coinMul.toFixed(2)}，符石 +${ascMods.repeatableRunestones + stageRunestones(st.id)}，推荐战力 ${recWithAsc}）`;
      ascHtml = `
        <div class="asc-bar">
          <div class="asc-controls">
            <span class="asc-label">${pxIcon('flame', 14)} 苦难阶级</span>
            <button type="button" class="btn small asc-step" data-action="asc-dec" ${asc <= 0 ? 'disabled' : ''}>-</button>
            <strong class="asc-val">${asc} / ${maxAsc}</strong>
            <button type="button" class="btn small asc-step" data-action="asc-inc" ${asc >= maxAsc ? 'disabled' : ''}>+</button>
          </div>
          <div class="asc-desc">${desc}</div>
        </div>
      `;
    }

    let bossHtml = '';
    if (st.endless) {
      bossHtml = `
        <div class="boss-tip-box">
          <strong>无尽规则</strong> 每 10 波轮换一位首领，结算时每满 10 波获得 1 符石。宝石品质随波次提高至第 100 波。
        </div>
      `;
    } else {
      const b1Portrait = getMonsterPortraitUrl(st.bossId, true);
      const b2Html = boss2
        ? `<div class="boss-preview-row">
            <img src="${getMonsterPortraitUrl(boss2.id, true)}" alt="${boss2.name}" />
            <div><strong>${boss2.name}</strong> (×${st.boss2HpMul ?? st.bossHpMul} · ${st.encounter?.bossGapSec ?? 15} 秒后登场)<div class="boss-tip-text">${boss2.tip}</div></div>
          </div>`
        : '';

      bossHtml = `
        <div class="boss-tip-box">
          ${st.encounter ? `<strong>第 ${st.encounter.waves.join('/')} 波 · ${st.encounter.name}</strong><div class="boss-tip-text">${st.encounter.tip}</div>` : ''}
          <div class="boss-preview-row">
            <img src="${b1Portrait}" alt="${boss1?.name ?? st.bossId}" />
            <div><strong>${boss1?.name ?? st.bossId}</strong> (×${st.bossHpMul})<div class="boss-tip-text">${boss1?.tip ?? ''}</div></div>
          </div>
          ${b2Html}
        </div>
      `;
    }

    const launchSuffix = !st.endless && this.selectedAscension > 0 ? ` · 苦难${this.selectedAscension}` : '';
    this.detailEl.innerHTML = `
      <div class="detail-head">
        <span>${st.name} · 血量 ×${st.hpMul} / 伤害 ×${st.dmgMul}</span>
        ${st.unlockNote ? `<span class="detail-unlock">${st.unlockNote}</span>` : ''}
      </div>
      ${modHtml}
      <div class="roster-strip">
        ${poolIcons}
        ${extraCount > 0 ? `<div class="roster-more">+${extraCount}种</div>` : ''}
      </div>
      ${bossHtml}
      ${ascHtml}
      <button type="button" class="btn primary" style="width:100%" data-action="launch">
        ${pxIcon('play', 15)} 开始挑战 · ${st.shortName}${launchSuffix}
      </button>
    `;
  }
}

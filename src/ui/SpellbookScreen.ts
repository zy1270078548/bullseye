import { ALL_SKILLS } from '../data/skills';
import {
  getSpellbookCdReduction,
  getSpellbookDmgBonus,
  getSpellbookUpgradeCost,
  SPELLBOOK_MAX_LEVEL,
} from '../data/upgrades';
import type { SaveManager } from '../meta/save';
import { getCachedIconDataUrl } from '../render/icons';
import type { SkillId } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface SpellbookScreenHandlers {
  onBack: () => void;
  onUpgraded: () => void;
}

export class SpellbookScreen {
  readonly el: HTMLDivElement;
  private readonly save: SaveManager;
  private readonly handlers: SpellbookScreenHandlers;
  private readonly currencyEl: HTMLDivElement;
  private readonly giftEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;

  constructor(parent: HTMLElement, save: SaveManager, handlers: SpellbookScreenHandlers) {
    this.save = save;
    this.handlers = handlers;

    this.el = document.createElement('div');
    this.el.className = 'overlay stage-overlay';
    this.el.innerHTML = `
      <div class="stage-shell">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="back">${pxIcon('back', 14)} 返回</button>
          <div class="sheet-title">法术书</div>
          <div class="currency-pill" data-role="currency">${pxIcon('coin', 15)} 0</div>
        </div>
        <div class="gift-banner" data-role="gift" style="display:none">
          ${pxIcon('gift', 15)} 第 1 关首通赠礼：任选 1 本 Lv.1 法术书免费升至 Lv.2
        </div>
        <div class="meta-hint">Lv.1~5 解锁局内词条阶位（T1~T5）；每级提供独立技能增伤（不被局内词条稀释），Lv.8 / 12 / 15 额外缩短该技能冷却。</div>
        <div class="meta-list" data-role="list"></div>
      </div>
    `;

    this.currencyEl = this.el.querySelector('[data-role="currency"]') as HTMLDivElement;
    this.giftEl = this.el.querySelector('[data-role="gift"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;

    this.el.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.hide();
      this.handlers.onBack();
    });

    this.listEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-upgrade-skill]');
      if (!btn || btn.disabled) return;
      const sid = btn.dataset.upgradeSkill as SkillId;
      if (this.save.upgradeSpellbook(sid)) {
        this.handlers.onUpgraded();
        this.render();
      }
    });

    parent.appendChild(this.el);
  }

  show(): void {
    this.render();
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }

  private render(): void {
    const cur = this.save.current;
    const hasGift = this.save.hasFreeStage1SpellbookGift();
    this.currencyEl.innerHTML = `${pxIcon('coin', 15)} ${cur.coins}`;
    this.giftEl.style.display = hasGift ? 'flex' : 'none';

    this.listEl.innerHTML = ALL_SKILLS.map((def) => {
      const lv = cur.spellbook[def.id] ?? 0;
      const iconUrl = getCachedIconDataUrl(def.icon, 128);

      if (lv <= 0) {
        return `
          <div class="meta-card locked">
            <img class="meta-icon" src="${iconUrl}" alt="${def.name}" />
            <div class="meta-info">
              <div class="meta-title">${def.name} <span class="meta-lv-tag">未解锁</span></div>
              <div class="meta-desc">通关第 ${def.unlockStage} 关后解锁入池</div>
            </div>
            <button type="button" class="btn small" disabled>${pxIcon('lock', 13)} 第${def.unlockStage}关</button>
          </div>
        `;
      }

      const dmgBonus = Math.round(getSpellbookDmgBonus(lv) * 100);
      const cdBonus = Math.round(getSpellbookCdReduction(lv) * 100);
      const tierCap = Math.min(5, lv);
      const nextMilestone =
        lv < 8
          ? ' · Lv.8 冷却-5%'
          : lv < 12
            ? ' · Lv.12 冷却-10%'
            : lv < 15
              ? ' · Lv.15 冷却-12%'
              : '';
      const isMax = lv >= SPELLBOOK_MAX_LEVEL;
      const freeNow = lv === 1 && hasGift;
      const cost = getSpellbookUpgradeCost(lv);
      const canAfford = freeNow || (cost !== null && cur.coins >= cost);

      const btnLabel = isMax
        ? '已满级'
        : freeNow
          ? `${pxIcon('gift', 13)} 免费升 Lv.2`
          : `${pxIcon('coin', 13)} ${cost}`;

      return `
        <div class="meta-card${freeNow ? ' highlight' : ''}">
          <img class="meta-icon" src="${iconUrl}" alt="${def.name}" />
          <div class="meta-info">
            <div class="meta-title">
              ${def.name}
              <span class="meta-lv-tag">Lv.${lv}/${SPELLBOOK_MAX_LEVEL}</span>
            </div>
            <div class="meta-desc">T1~T${tierCap} · 独立伤 +${dmgBonus}%${cdBonus > 0 ? ` · 冷却 -${cdBonus}%` : ''}${nextMilestone}</div>
          </div>
          <button
            type="button"
            class="btn small${canAfford && !isMax ? ' primary' : ''}"
            data-upgrade-skill="${def.id}"
            ${isMax || !canAfford ? 'disabled' : ''}
          >${btnLabel}</button>
        </div>
      `;
    }).join('');
  }
}

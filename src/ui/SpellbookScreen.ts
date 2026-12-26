import { generateTalentDesc } from '../data/descTemplates';
import { evolutionPaths } from '../data/evolutions';
import { FUSIONS } from '../data/fusions';
import { prerequisites, ROUTE_LABELS } from './routeGuide';
import { ALL_SKILLS, getSkillDef } from '../data/skills';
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
        <div class="meta-hint">Lv.4 可在战斗中进化，部分法术还有 Lv.5 强化卡。每级都能增伤，Lv.8、12、15 还能缩短冷却。</div>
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

    const opened = new Set(
      Array.from(this.listEl.querySelectorAll('details[open]'), (el) =>
        el.getAttribute('data-book'),
      ),
    );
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

      const paths = evolutionPaths(def);
      const pairs = FUSIONS.filter((f) => f.skills.includes(def.id)).map((f) => {
        const partner = getSkillDef(f.skills.find((id) => id !== def.id)!)!;
        return `与${partner.name}各强化 ${f.minTalentsEach} 次，可融合为「${f.name}」`;
      });
      const dmgBonus = Math.round(getSpellbookDmgBonus(lv) * 100);
      const cdBonus = Math.round(getSpellbookCdReduction(lv) * 100);
      const tierCap = Math.min(lv, Math.max(...def.talents.map((t) => t.tier)));
      const nextMilestone =
        lv < 8
          ? ' · Lv.8 冷却 -5%'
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
        <div class="meta-card book-card${freeNow ? ' highlight' : ''}">
          <img class="meta-icon" src="${iconUrl}" alt="${def.name}" />
          <div class="meta-info">
            <div class="meta-title">
              ${def.name}
              <span class="meta-lv-tag">Lv.${lv}/${SPELLBOOK_MAX_LEVEL}</span>
            </div>
            <div class="meta-desc">${tierCap === 1 ? '基础' : `T1~T${tierCap}`} · 伤害 +${dmgBonus}%${cdBonus > 0 ? ` · 冷却 -${cdBonus}%` : ''}${nextMilestone}</div>
          </div>
          <button
            type="button"
            class="btn small${canAfford && !isMax ? ' primary' : ''}"
            data-upgrade-skill="${def.id}"
            ${isMax || !canAfford ? 'disabled' : ''}
          >${btnLabel}</button>
          <details class="book-paths" data-book="${def.id}" ${opened.has(def.id) ? 'open' : ''}>
            <summary>进化路线${pairs.length ? '与融合' : ''} · ${paths.map((t) => t.name).join(' / ')}</summary>
            <div>法术书 Lv.${paths[0]!.tier}，本局选齐${prerequisites(def)
              .map((t) => t.name)
              .join('、')}，再从两条路线中选一条。</div>
            ${paths.map((t, i) => `<div><b>${t.name} · ${ROUTE_LABELS[def.id][i]![0]}</b><br>${generateTalentDesc(t).replace(/^进化：/, '')}</div>`).join('')}
            ${def.id === 'ice' ? '<div>搭配建议 · 冰锥减速、雷击引爆。后续可补冰霜新星与闪电链。</div>' : ''}
            ${def.id === 'fireball' ? '<div>搭配建议 · 火球术清地面，留一格给雷击或飓风对空。选炎爆术后还可学渗透。</div>' : ''}
            ${pairs.map((p) => `<div>${p}</div>`).join('')}
          </details>
        </div>
      `;
    }).join('');
  }
}

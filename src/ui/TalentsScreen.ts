import { META_TALENTS } from '../data/upgrades';
import type { SaveManager } from '../meta/save';
import type { MetaTalentId } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface TalentsScreenHandlers {
  onBack: () => void;
  onUpgraded: () => void;
}

export class TalentsScreen {
  readonly el: HTMLDivElement;
  private readonly save: SaveManager;
  private readonly handlers: TalentsScreenHandlers;
  private readonly currencyEl: HTMLDivElement;
  private readonly powerEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;

  constructor(parent: HTMLElement, save: SaveManager, handlers: TalentsScreenHandlers) {
    this.save = save;
    this.handlers = handlers;

    this.el = document.createElement('div');
    this.el.className = 'overlay stage-overlay';
    this.el.innerHTML = `
      <div class="stage-shell">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="back">${pxIcon('back', 14)} 返回</button>
          <div class="sheet-title">永久天赋</div>
          <div class="currency-pill" data-role="currency">${pxIcon('coin', 15)} 0</div>
        </div>
        <div class="meta-hint" data-role="power">当前总战力：0</div>
        <div class="meta-list" data-role="list"></div>
      </div>
    `;

    this.currencyEl = this.el.querySelector('[data-role="currency"]') as HTMLDivElement;
    this.powerEl = this.el.querySelector('[data-role="power"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;

    this.el.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.hide();
      this.handlers.onBack();
    });

    this.listEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-upgrade-talent]');
      if (!btn || btn.disabled) return;
      const tid = btn.dataset.upgradeTalent as MetaTalentId;
      if (this.save.upgradeTalent(tid)) {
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
    this.currencyEl.innerHTML = `${pxIcon('coin', 15)} ${cur.coins}`;
    this.powerEl.innerHTML = `${pxIcon('sword', 14)} 当前总战力：<strong>${this.save.getPlayerPower()}</strong>（法术书 + 天赋 + 宝石）`;

    this.listEl.innerHTML = META_TALENTS.map((def) => {
      const lv = cur.talents[def.id] ?? 0;
      const isMax = lv >= def.maxLevel;
      const cost = def.cost(lv);
      const canAfford = !isMax && cur.coins >= cost;
      const totalVal =
        def.unit === '%'
          ? `+${Math.round(lv * def.perLevel * 1000) / 10}%`
          : `+${lv * def.perLevel}${def.unit}`;
      const pct = Math.round((lv / def.maxLevel) * 100);

      return `
        <div class="meta-card">
          <div class="meta-info">
            <div class="meta-title">
              ${def.name}
              <span class="meta-lv-tag">Lv.${lv}/${def.maxLevel}</span>
            </div>
            <div class="meta-desc">${def.desc} · 当前 <strong>${totalVal}</strong></div>
            <div class="dmg-bar-track" style="height:7px;margin-top:4px">
              <div class="dmg-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
          <button
            type="button"
            class="btn small${canAfford ? ' primary' : ''}"
            data-upgrade-talent="${def.id}"
            ${isMax || !canAfford ? 'disabled' : ''}
          >${isMax ? '已满级' : `${pxIcon('coin', 13)} ${cost}`}</button>
        </div>
      `;
    }).join('');
  }
}

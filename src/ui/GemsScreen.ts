import { GEMS } from '../data/upgrades';
import type { SaveManager } from '../meta/save';
import type { GemId } from '../sim/types';

export interface GemsScreenHandlers {
  onBack: () => void;
  onChanged: () => void;
}

/**
 * Meta Gems screen (06 §4): unlock gems with Runestones (5 each, no RNG affixes)
 * and freely equip/swap up to 1~3 gem slots (initial 1, +1 Stage 5, +1 Stage 6).
 */
export class GemsScreen {
  readonly el: HTMLDivElement;
  private readonly save: SaveManager;
  private readonly handlers: GemsScreenHandlers;
  private readonly currencyEl: HTMLDivElement;
  private readonly slotsEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;

  constructor(parent: HTMLElement, save: SaveManager, handlers: GemsScreenHandlers) {
    this.save = save;
    this.handlers = handlers;

    this.el = document.createElement('div');
    this.el.className = 'overlay stage-overlay';
    this.el.innerHTML = `
      <div class="stage-shell">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="back">返回</button>
          <div class="sheet-title">符文宝石</div>
          <div class="currency-pill" data-role="currency">💎 0</div>
        </div>
        <div class="meta-hint" data-role="slots">已装备：0 / 1 槽（通关第 5、6 关各解锁 +1 宝石槽，可随时免费更换）</div>
        <div class="meta-list" data-role="list"></div>
      </div>
    `;

    this.currencyEl = this.el.querySelector('[data-role="currency"]') as HTMLDivElement;
    this.slotsEl = this.el.querySelector('[data-role="slots"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;

    this.el.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.hide();
      this.handlers.onBack();
    });

    this.listEl.addEventListener('click', (e) => {
      const unlockBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-unlock-gem]');
      if (unlockBtn && !unlockBtn.disabled) {
        const gid = unlockBtn.dataset.unlockGem as GemId;
        if (this.save.unlockGem(gid)) {
          this.handlers.onChanged();
          this.render();
        }
        return;
      }

      const equipBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-equip-gem]');
      if (equipBtn && !equipBtn.disabled) {
        const gid = equipBtn.dataset.equipGem as GemId;
        if (this.save.toggleEquipGem(gid)) {
          this.handlers.onChanged();
          this.render();
        }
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
    const maxSlots = this.save.getGemSlots();
    this.currencyEl.textContent = `💎 ${cur.runestones}`;
    this.slotsEl.textContent = `已装备：${cur.gems.equipped.length} / ${maxSlots} 槽（通关第 5、6 关各解锁 +1 槽，随时免费更换）`;

    this.listEl.innerHTML = GEMS.map((def) => {
      const owned = cur.gems.owned.includes(def.id);
      const equipped = cur.gems.equipped.includes(def.id);
      const canUnlockStage = this.save.isGemUnlockable(def.id);

      let actionHtml = '';
      if (owned) {
        const slotsFull = !equipped && cur.gems.equipped.length >= maxSlots;
        actionHtml = `
          <button
            type="button"
            class="btn small${equipped ? ' primary' : ''}"
            data-equip-gem="${def.id}"
            ${slotsFull ? 'disabled' : ''}
          >${equipped ? '✓ 已装备' : slotsFull ? '槽位已满' : '装备'}</button>
        `;
      } else if (!canUnlockStage) {
        actionHtml = `<button type="button" class="btn small" disabled>🔒 第${def.unlockStage}关</button>`;
      } else {
        const canBuy = cur.runestones >= def.costRunestones;
        actionHtml = `
          <button
            type="button"
            class="btn small${canBuy ? ' primary' : ''}"
            data-unlock-gem="${def.id}"
            ${canBuy ? '' : 'disabled'}
          >解锁 💎${def.costRunestones}</button>
        `;
      }

      return `
        <div class="meta-card${equipped ? ' highlight' : ''}${!owned && !canUnlockStage ? ' locked' : ''}">
          <div class="meta-info">
            <div class="meta-title">
              💎 ${def.name}
              <span class="meta-lv-tag">${def.badge}</span>
            </div>
            <div class="meta-desc">${def.desc}</div>
          </div>
          ${actionHtml}
        </div>
      `;
    }).join('');
  }
}

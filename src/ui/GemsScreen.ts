import { GEM_CRAFT_COUNT, GEM_RARITIES, GEM_RARITY_META, GEMS } from '../data/upgrades';
import type { GemPresetIndex, SaveManager } from '../meta/save';
import type { GemId, GemRarity } from '../sim/types';

export interface GemsScreenHandlers {
  onBack: () => void;
  onChanged: () => void;
}

/**
 * Meta Gems screen (06 §4 + Phase C):
 * - 3 Loadout Presets (方案 1/2/3)
 * - 28 Gems across 4 Rarities (普通 / 稀有 / 史诗 / 传说)
 * - 3-to-1 single crafting + one-click "一键合成"
 * - Direct Runestone craft (5 Runestones -> Rare copy) for deterministic unlock
 */
export class GemsScreen {
  readonly el: HTMLDivElement;
  private readonly save: SaveManager;
  private readonly handlers: GemsScreenHandlers;
  private readonly currencyEl: HTMLDivElement;
  private readonly toolbarEl: HTMLDivElement;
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
        <div class="gem-toolbar" data-role="toolbar"></div>
        <div class="meta-hint" data-role="slots">已装备：0 / 1 槽</div>
        <div class="meta-list" data-role="list"></div>
      </div>
    `;

    this.currencyEl = this.el.querySelector('[data-role="currency"]') as HTMLDivElement;
    this.toolbarEl = this.el.querySelector('[data-role="toolbar"]') as HTMLDivElement;
    this.slotsEl = this.el.querySelector('[data-role="slots"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;

    this.el.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.hide();
      this.handlers.onBack();
    });

    this.toolbarEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const presetBtn = target.closest<HTMLButtonElement>('[data-preset]');
      if (presetBtn) {
        const idx = Number(presetBtn.dataset.preset) as GemPresetIndex;
        this.save.setActivePreset(idx);
        this.handlers.onChanged();
        this.render();
        return;
      }
      const fuseAllBtn = target.closest<HTMLButtonElement>('[data-action="fuse-all"]');
      if (fuseAllBtn) {
        if (this.save.fuseAllLowGems() > 0) {
          this.handlers.onChanged();
          this.render();
        }
      }
    });

    this.listEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const unlockBtn = target.closest<HTMLButtonElement>('[data-unlock-gem]');
      if (unlockBtn && !unlockBtn.disabled) {
        const gid = unlockBtn.dataset.unlockGem as GemId;
        if (this.save.unlockGem(gid)) {
          this.handlers.onChanged();
          this.render();
        }
        return;
      }

      const fuseBtn = target.closest<HTMLButtonElement>('[data-fuse-gem]');
      if (fuseBtn && !fuseBtn.disabled) {
        const gid = fuseBtn.dataset.fuseGem as GemId;
        const rarity = fuseBtn.dataset.fuseRarity as GemRarity;
        if (this.save.fuseGem(gid, rarity)) {
          this.handlers.onChanged();
          this.render();
        }
        return;
      }

      const equipBtn = target.closest<HTMLButtonElement>('[data-equip-gem]');
      if (equipBtn && !equipBtn.disabled) {
        const gid = equipBtn.dataset.equipGem as GemId;
        const rarity = equipBtn.dataset.equipRarity as GemRarity | undefined;
        if (this.save.toggleEquipGem(gid, rarity)) {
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
    const activePreset = this.save.getActivePresetIndex();
    const activeEntries = this.save.getActiveGemEntries();

    this.currencyEl.textContent = `💎 ${cur.runestones}`;

    const hasAnyFuseable = cur.gems.bag.some(
      (b) => b.rarity !== 'legendary' && b.count >= GEM_CRAFT_COUNT,
    );
    this.toolbarEl.innerHTML = `
      <div class="preset-tabs">
        ${([0, 1, 2] as const)
          .map(
            (idx) =>
              `<button type="button" class="chapter-tab${activePreset === idx ? ' active' : ''}" data-preset="${idx}">方案 ${idx + 1}</button>`,
          )
          .join('')}
      </div>
      <button type="button" class="btn small${hasAnyFuseable ? ' primary' : ''}" data-action="fuse-all" ${hasAnyFuseable ? '' : 'disabled'}>✨ 一键3合1</button>
    `;

    this.slotsEl.textContent = `方案 ${activePreset + 1} 已装备：${activeEntries.length} / ${maxSlots} 槽（通关掉落宝石，同品质 3合1 升阶，随时免费切换）`;

    this.listEl.innerHTML = GEMS.map((def) => {
      const highestRarity = this.save.getHighestOwnedRarity(def.id);
      const owned = highestRarity !== null;
      const equippedRarity = this.save.getEquippedGemRarity(def.id);
      const equipped = equippedRarity !== null;
      const canUnlockStage = this.save.isGemUnlockable(def.id);

      // Show owned counts across rarities + find first fuseable rarity
      let fuseableRarity: GemRarity | null = null;
      const bagBadges: string[] = [];
      for (const r of GEM_RARITIES) {
        const cnt = this.save.getGemBagCount(def.id, r);
        if (cnt > 0) {
          const rm = GEM_RARITY_META[r];
          bagBadges.push(
            `<span class="gem-rarity-chip" style="background:${rm.bg};color:${rm.color};border-color:${rm.color}">${rm.label}×${cnt}</span>`,
          );
          if (!fuseableRarity && this.save.canFuseGem(def.id, r)) {
            fuseableRarity = r;
          }
        }
      }

      const actionButtons: string[] = [];
      if (fuseableRarity) {
        actionButtons.push(
          `<button type="button" class="btn small primary" data-fuse-gem="${def.id}" data-fuse-rarity="${fuseableRarity}">升阶</button>`,
        );
      }

      if (owned) {
        const slotsFull = !equipped && activeEntries.length >= maxSlots;
        const targetRarity = highestRarity;
        const canUpgradeEquipped = equipped && equippedRarity !== highestRarity;
        const label = canUpgradeEquipped
          ? `换${GEM_RARITY_META[highestRarity].label}`
          : equipped
            ? '✓ 已装备'
            : slotsFull
              ? '槽位已满'
              : '装备';
        actionButtons.push(`
          <button
            type="button"
            class="btn small${equipped || canUpgradeEquipped ? ' primary' : ''}"
            data-equip-gem="${def.id}"
            data-equip-rarity="${canUpgradeEquipped ? targetRarity : ''}"
            ${slotsFull ? 'disabled' : ''}
          >${label}</button>
        `);
      } else if (!canUnlockStage) {
        actionButtons.push(
          `<button type="button" class="btn small" disabled>🔒 第${def.unlockStage}关</button>`,
        );
      } else {
        const canBuy = cur.runestones >= def.costRunestones;
        actionButtons.push(`
          <button
            type="button"
            class="btn small${canBuy ? ' primary' : ''}"
            data-unlock-gem="${def.id}"
            ${canBuy ? '' : 'disabled'}
          >解锁 💎${def.costRunestones}</button>
        `);
      }

      return `
        <div class="meta-card${equipped ? ' highlight' : ''}${!owned && !canUnlockStage ? ' locked' : ''}">
          <div class="meta-info">
            <div class="meta-title">
              💎 ${def.name}
              <span class="meta-lv-tag">${def.badge}</span>
            </div>
            <div class="meta-desc">${def.desc}</div>
            ${bagBadges.length > 0 ? `<div class="gem-bag-row">${bagBadges.join('')}</div>` : ''}
          </div>
          <div class="gem-actions">${actionButtons.join('')}</div>
        </div>
      `;
    }).join('');
  }
}

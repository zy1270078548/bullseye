import {
  GEM_CRAFT_COUNT,
  GEM_FORGE_COST,
  GEM_RARITIES,
  GEM_RARITY_META,
  GEMS,
} from '../data/upgrades';
import type { GemPresetIndex, SaveManager } from '../meta/save';
import type { GemId, GemRarity } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface GemsScreenHandlers {
  onBack: () => void;
  onChanged: () => void;
}

const DARK_RARITY_STYLE: Readonly<Record<GemRarity, { fg: string; bg: string }>> = {
  common: { fg: '#cbd5e1', bg: 'rgba(148,163,184,0.16)' },
  rare: { fg: '#38bdf8', bg: 'rgba(56,189,248,0.18)' },
  epic: { fg: '#c084fc', bg: 'rgba(192,132,252,0.2)' },
  legendary: { fg: '#ffd166', bg: 'rgba(255,209,102,0.22)' },
};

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
          <button type="button" class="btn small" data-action="back">${pxIcon('back', 14)} 返回</button>
          <div class="sheet-title">符文宝石</div>
          <div class="currency-pill" data-role="currency">${pxIcon('gem', 15)} 0</div>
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

      const forgeBtn = target.closest<HTMLButtonElement>('[data-forge-gem]');
      if (forgeBtn && !forgeBtn.disabled) {
        const gid = forgeBtn.dataset.forgeGem as GemId;
        if (this.save.forgeGemCopy(gid)) {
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
        if (this.save.toggleEquipGem(gid, rarity || undefined)) {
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

    this.currencyEl.innerHTML = `${pxIcon('gem', 15)} ${cur.runestones}`;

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
      <button type="button" class="btn small${hasAnyFuseable ? ' primary' : ''}" data-action="fuse-all" ${hasAnyFuseable ? '' : 'disabled'}>${pxIcon('forge', 14)} 一键3合1</button>
    `;

    this.slotsEl.textContent = `方案 ${activePreset + 1} 已装备：${activeEntries.length} / ${maxSlots} 槽（第5/6/12/20关及苦难5解锁新槽，同品质3合1升阶，符石可定向锻造稀有胚子）`;

    this.listEl.innerHTML = GEMS.map((def) => {
      const highestRarity = this.save.getHighestOwnedRarity(def.id);
      const owned = highestRarity !== null;
      const equippedRarity = this.save.getEquippedGemRarity(def.id);
      const equipped = equippedRarity !== null;
      const canUnlockStage = this.save.isGemUnlockable(def.id);

      let fuseableRarity: GemRarity | null = null;
      const bagBadges: string[] = [];
      for (const r of GEM_RARITIES) {
        const cnt = this.save.getGemBagCount(def.id, r);
        if (cnt > 0) {
          const rm = GEM_RARITY_META[r];
          const ds = DARK_RARITY_STYLE[r];
          bagBadges.push(
            `<span class="gem-rarity-chip" style="background:${ds.bg};color:${ds.fg}">${rm.label}×${cnt}</span>`,
          );
          if (!fuseableRarity && this.save.canFuseGem(def.id, r)) {
            fuseableRarity = r;
          }
        }
      }

      const actionButtons: string[] = [];
      if (fuseableRarity) {
        actionButtons.push(
          `<button type="button" class="btn small primary" data-fuse-gem="${def.id}" data-fuse-rarity="${fuseableRarity}">${pxIcon('forge', 12)} 升阶</button>`,
        );
      }

      if (owned) {
        if (highestRarity !== 'legendary') {
          const canForge = cur.runestones >= GEM_FORGE_COST;
          actionButtons.push(`
            <button
              type="button"
              class="btn small"
              data-forge-gem="${def.id}"
              title="消耗 ${GEM_FORGE_COST} 符石定向锻造 1 颗稀有品质用于 3合1 升阶"
              ${canForge ? '' : 'disabled'}
            >锻造 ${pxIcon('gem', 12)}${GEM_FORGE_COST}</button>
          `);
        }
        const slotsFull = !equipped && activeEntries.length >= maxSlots;
        const targetRarity = highestRarity;
        const canUpgradeEquipped = equipped && equippedRarity !== highestRarity;
        const label = canUpgradeEquipped
          ? `换${GEM_RARITY_META[highestRarity].label}`
          : equipped
            ? `${pxIcon('check', 13)} 已装备`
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
          `<button type="button" class="btn small" disabled>${pxIcon('lock', 12)} 第${def.unlockStage}关</button>`,
        );
      } else {
        const canBuy = cur.runestones >= def.costRunestones;
        actionButtons.push(`
          <button
            type="button"
            class="btn small${canBuy ? ' primary' : ''}"
            data-unlock-gem="${def.id}"
            ${canBuy ? '' : 'disabled'}
          >解锁 ${pxIcon('gem', 12)}${def.costRunestones}</button>
        `);
      }

      return `
        <div class="meta-card${equipped ? ' highlight' : ''}${!owned && !canUnlockStage ? ' locked' : ''}">
          <div class="meta-info">
            <div class="meta-title">
              ${pxIcon('gem', 14)} ${def.name}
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

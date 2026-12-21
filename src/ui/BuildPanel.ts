import { PLAYER_BASE } from '../data/balance';
import { getFusionDef } from '../data/fusions';
import { getSkillEffectiveRange, getSkillRangeDef } from '../data/skillRanges';
import { getTalentDef } from '../data/skills';
import { getCachedIconDataUrl } from '../render/icons';
import type { WorldReadonlyView } from '../sim/types';
import { pxIcon } from './pixelIcons';

/**
 * Unified 5-skill horizontal swipe BuildPanel shared by the bottom-left HUD Build button
 * and the Pause Menu's Build button (zero emojis, pure pixel SVG icons).
 */
export class BuildPanel {
  readonly el: HTMLDivElement;
  private readonly fusionsEl: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly trackEl: HTMLDivElement;
  private readonly dotsEl: HTMLDivElement;
  private activeIdx = 0;

  constructor(parent: HTMLElement, onClose: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.style.zIndex = '38';
    this.el.innerHTML = `
      <div class="modal-panel build-modal">
        <div class="ink-title small"><span>当前构筑</span></div>
        <div class="build-fusions-bar" data-role="fusions"></div>
        <div class="build-slot-tabs" data-role="tabs"></div>
        <div class="build-carousel" data-role="track"></div>
        <div class="build-dots-row" data-role="dots"></div>
        <div class="build-swipe-hint">左右滑动查看 5 个技能槽</div>
        <button type="button" class="btn primary small" data-action="close">关闭</button>
      </div>
    `;

    this.fusionsEl = this.el.querySelector('[data-role="fusions"]') as HTMLDivElement;
    this.tabsEl = this.el.querySelector('[data-role="tabs"]') as HTMLDivElement;
    this.trackEl = this.el.querySelector('[data-role="track"]') as HTMLDivElement;
    this.dotsEl = this.el.querySelector('[data-role="dots"]') as HTMLDivElement;

    this.el.querySelector('[data-action="close"]')?.addEventListener('click', onClose);
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) onClose();
    });

    this.tabsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-slot-idx]');
      if (!btn) return;
      const idx = Number(btn.dataset.slotIdx);
      this.scrollToSlot(idx, true);
    });

    this.trackEl.addEventListener(
      'scroll',
      () => {
        const w = this.trackEl.clientWidth;
        if (w <= 0) return;
        const idx = Math.max(
          0,
          Math.min(PLAYER_BASE.maxSkills - 1, Math.round(this.trackEl.scrollLeft / w)),
        );
        if (idx !== this.activeIdx) {
          this.activeIdx = idx;
          this.syncActiveIndicators();
        }
      },
      { passive: true },
    );

    parent.appendChild(this.el);
  }

  private scrollToSlot(idx: number, smooth: boolean): void {
    this.activeIdx = Math.max(0, Math.min(PLAYER_BASE.maxSkills - 1, idx));
    const w = this.trackEl.clientWidth;
    if (w > 0) {
      this.trackEl.scrollTo({
        left: this.activeIdx * w,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
    this.syncActiveIndicators();
  }

  private syncActiveIndicators(): void {
    const tabs = this.tabsEl.querySelectorAll<HTMLElement>('[data-slot-idx]');
    tabs.forEach((t, i) => t.classList.toggle('active', i === this.activeIdx));
    const dots = this.dotsEl.querySelectorAll<HTMLElement>('.build-dot');
    dots.forEach((d, i) => d.classList.toggle('active', i === this.activeIdx));
  }

  show(world: WorldReadonlyView, initialSlot = 0): void {
    if (world.fusions.size > 0) {
      let fHtml = `<span class="build-fusion-label">${pxIcon('sparkle', 13)} 元素融合</span>`;
      for (const fid of world.fusions) {
        const def = getFusionDef(fid);
        fHtml += `<span class="build-chip evo">${def?.name ?? fid}</span>`;
      }
      this.fusionsEl.innerHTML = fHtml;
      this.fusionsEl.style.display = 'flex';
    } else {
      this.fusionsEl.innerHTML = '';
      this.fusionsEl.style.display = 'none';
    }

    let totalDmg = 0;
    for (const v of Object.values(world.stats.damageBySkill)) {
      totalDmg += v ?? 0;
    }

    let tabsHtml = '';
    let slidesHtml = '';
    let dotsHtml = '';

    for (let i = 0; i < PLAYER_BASE.maxSkills; i++) {
      const s = world.skills[i];
      dotsHtml += `<span class="build-dot${i === initialSlot ? ' active' : ''}${s ? ' filled' : ''}"></span>`;

      if (!s) {
        tabsHtml += `<button type="button" class="build-slot-tab empty${i === initialSlot ? ' active' : ''}" data-slot-idx="${i}">${pxIcon('plus', 16)}</button>`;
        slidesHtml += `
          <div class="build-slide">
            <div class="build-card-empty">
              <div class="build-empty-plus">${pxIcon('plus', 20)}</div>
              <strong>技能槽 ${i + 1} · 未学习</strong>
              <p>升级触发三选一时可学习新技能，凑齐 5 个技能后将专精强化词条与进化大招。</p>
            </div>
          </div>
        `;
        continue;
      }

      const iconUrl = getCachedIconDataUrl(s.def.icon, 64);
      const rDef = getSkillRangeDef(s.id);
      const rangePx = getSkillEffectiveRange(s);
      const airTag = s.def.canHitAir ? '可对空' : '仅地面';
      const dmg = world.stats.damageBySkill[s.id] ?? 0;
      const dmgTxt = dmg >= 10000 ? `${(dmg / 10000).toFixed(1)}万` : String(Math.round(dmg));
      const pct = totalDmg > 0 ? Math.round((dmg / totalDmg) * 100) : 0;

      tabsHtml += `
        <button type="button" class="build-slot-tab${s.evolved ? ' evo' : ''}${i === initialSlot ? ' active' : ''}" data-slot-idx="${i}">
          <img src="${iconUrl}" alt="${s.def.name}" />
          <span>${s.totalTalents + 1}</span>
        </button>
      `;

      let chips = '';
      if (s.talents.size === 0) {
        chips = '<span class="build-chip">尚未选择词条</span>';
      } else {
        for (const [tid, stacks] of s.talents.entries()) {
          const tDef = getTalentDef(s.id, tid);
          const cls = tDef?.kind === 'evolution' ? 'build-chip evo' : 'build-chip';
          chips += `<span class="${cls}">${tDef?.name ?? tid}${stacks > 1 ? ` ×${stacks}` : ''}</span>`;
        }
      }

      slidesHtml += `
        <div class="build-slide">
          <div class="build-detail-item build-slide-card">
            <div class="build-detail-head">
              <img src="${iconUrl}" alt="" />
              <div class="build-head-info">
                <div class="build-title-row">
                  <strong>${s.def.name}</strong>
                  ${s.evolved ? `<span class="build-evo-pill">${pxIcon('star', 11)} 已进化</span>` : ''}
                </div>
                <div class="build-range-row">
                  <span class="build-range-badge" style="color:${rDef.color}">
                    ${pxIcon('target', 12)} 射程 ${rangePx} · ${rDef.tierLabel}
                  </span>
                  <span class="build-air-badge">${pxIcon(s.def.canHitAir ? 'air' : 'ground', 12)} ${airTag}</span>
                </div>
              </div>
            </div>
            <div class="build-stat-strip">
              <div><span>冷却</span><strong>${s.finalCd.toFixed(2)}s</strong></div>
              <div><span>倍率</span><strong>${(s.stats.coef * s.skillAmp).toFixed(2)}×</strong></div>
              <div><span>累计伤害</span><strong>${dmgTxt} (${pct}%)</strong></div>
            </div>
            <div class="build-talents-box">
              <div class="build-talents-title">已选词条（${s.totalTalents}）</div>
              <div class="build-skill-row">${chips}</div>
            </div>
          </div>
        </div>
      `;
    }

    this.tabsEl.innerHTML = tabsHtml;
    this.trackEl.innerHTML = slidesHtml;
    this.dotsEl.innerHTML = dotsHtml;
    this.el.classList.add('show');

    const safeIdx = Math.max(0, Math.min(PLAYER_BASE.maxSkills - 1, initialSlot));
    this.activeIdx = safeIdx;
    window.requestAnimationFrame(() => {
      this.scrollToSlot(safeIdx, false);
    });
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

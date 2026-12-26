import { fusionHints, routeHint } from './routeGuide';
import { PLAYER_BASE } from '../data/balance';
import { getFusionDef } from '../data/fusions';
import { getSkillEffectiveRange, getSkillRangeDef } from '../data/skillRanges';
import { getTalentDef } from '../data/skills';
import { getCachedIconDataUrl } from '../render/icons';
import type { WorldReadonlyView } from '../sim/types';
import { pxIcon } from './pixelIcons';

/**
 * Single-click Quick Build Drawer anchored cleanly above the bottom battle skill dock
 * (also shared seamlessly by the Pause Menu with z-index 38).
 * Supports single-tap dismiss on backdrop/close, 5-skill icon tab switching, and touch/mouse horizontal swipe.
 */
export class BuildPanel {
  readonly el: HTMLDivElement;
  private readonly pausedPill: HTMLDivElement;
  private readonly fusionsEl: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly trackEl: HTMLDivElement;
  private readonly dotsEl: HTMLDivElement;
  private activeIdx = 0;
  private visible = false;
  private scrollRaf = 0;
  private openedAt = 0;

  constructor(parent: HTMLElement, onClose: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'overlay build-drawer-overlay';
    this.el.style.zIndex = '38';
    this.el.innerHTML = `
      <div class="build-paused-pill" data-role="paused-pill">战斗已暂停 · 点空白区域或再点「构筑」继续</div>
      <div class="build-drawer-panel">
        <div class="build-drawer-head">
          <div class="build-drawer-title-group">
            <span class="build-drawer-title">当前构筑</span>
            <div class="build-fusions-inline" data-role="fusions"></div>
          </div>
          <button type="button" class="build-close-x" data-action="close" aria-label="关闭">×</button>
        </div>
        <div class="build-slot-tabs" data-role="tabs"></div>
        <div class="build-carousel" data-role="track"></div>
        <div class="build-drawer-foot">
          <div class="build-dots-row" data-role="dots"></div>
          <span class="build-swipe-hint">左右滑动或点击上方图标切换</span>
        </div>
      </div>
    `;

    this.pausedPill = this.el.querySelector('[data-role="paused-pill"]') as HTMLDivElement;
    this.fusionsEl = this.el.querySelector('[data-role="fusions"]') as HTMLDivElement;
    this.tabsEl = this.el.querySelector('[data-role="tabs"]') as HTMLDivElement;
    this.trackEl = this.el.querySelector('[data-role="track"]') as HTMLDivElement;
    this.dotsEl = this.el.querySelector('[data-role="dots"]') as HTMLDivElement;

    this.el.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      if (performance.now() - this.openedAt < 260) return;
      onClose();
    });
    this.el.addEventListener('click', (e) => {
      // Ignore synthetic mobile ghost-clicks arriving right after canvas pointerup opens the drawer
      if (performance.now() - this.openedAt < 260) return;
      if (e.target === this.el || e.target === this.pausedPill) onClose();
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
        if (!this.visible) return;
        const w = this.trackEl.clientWidth;
        if (w <= 0) return;
        if (this.scrollRaf) return;
        this.scrollRaf = window.requestAnimationFrame(() => {
          this.scrollRaf = 0;
          const cw = this.trackEl.clientWidth;
          if (!this.visible || cw <= 0) return;
          const idx = Math.max(
            0,
            Math.min(PLAYER_BASE.maxSkills - 1, Math.round(this.trackEl.scrollLeft / cw)),
          );
          if (idx !== this.activeIdx) {
            this.activeIdx = idx;
            this.syncActiveIndicators();
          }
        });
      },
      { passive: true },
    );

    // Desktop mouse/pen drag support for 5-skill carousel
    let dragging = false;
    let startX = 0;
    let startLeft = 0;
    this.trackEl.addEventListener('dragstart', (e) => e.preventDefault());
    this.trackEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startLeft = this.trackEl.scrollLeft;
      this.trackEl.classList.add('is-dragging');
      this.trackEl.setPointerCapture(e.pointerId);
    });
    this.trackEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      e.preventDefault();
      this.trackEl.scrollLeft = startLeft - (e.clientX - startX);
    });
    const finishDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      this.trackEl.classList.remove('is-dragging');
      if (this.trackEl.hasPointerCapture(e.pointerId)) {
        this.trackEl.releasePointerCapture(e.pointerId);
      }
      const w = this.trackEl.clientWidth;
      if (w > 0) {
        const dx = e.clientX - startX;
        let next = Math.round(this.trackEl.scrollLeft / w);
        if (next === this.activeIdx) {
          if (dx < -36 && this.activeIdx < PLAYER_BASE.maxSkills - 1) next = this.activeIdx + 1;
          else if (dx > 36 && this.activeIdx > 0) next = this.activeIdx - 1;
        }
        this.scrollToSlot(next, true);
      }
    };
    this.trackEl.addEventListener('pointerup', finishDrag);
    this.trackEl.addEventListener('pointercancel', finishDrag);

    parent.appendChild(this.el);
  }

  private scrollToSlot(idx: number, smooth: boolean): void {
    this.activeIdx = Math.max(0, Math.min(PLAYER_BASE.maxSkills - 1, idx));
    const w = this.trackEl.clientWidth;
    if (w > 0) {
      if (smooth) {
        this.trackEl.scrollTo({ left: this.activeIdx * w, behavior: 'smooth' });
      } else {
        this.trackEl.scrollLeft = this.activeIdx * w;
      }
    }
    this.syncActiveIndicators();
  }

  private syncActiveIndicators(): void {
    const tabs = this.tabsEl.querySelectorAll<HTMLElement>('[data-slot-idx]');
    tabs.forEach((t, i) => t.classList.toggle('active', i === this.activeIdx));
    const dots = this.dotsEl.querySelectorAll<HTMLElement>('.build-dot');
    dots.forEach((d, i) => d.classList.toggle('active', i === this.activeIdx));
  }

  show(world: WorldReadonlyView, initialSlot = 0, fromPause = false): void {
    this.pausedPill.style.display = fromPause ? 'none' : 'inline-flex';
    this.el.classList.toggle('from-pause', fromPause);

    if (world.fusions.size > 0) {
      let fHtml = '';
      for (const fid of world.fusions) {
        const def = getFusionDef(fid);
        fHtml += `<span class="build-fusion-pill">${pxIcon('sparkle', 11)} ${def?.name ?? fid}</span>`;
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
        tabsHtml += `<button type="button" class="build-slot-tab empty${i === initialSlot ? ' active' : ''}" data-slot-idx="${i}">${pxIcon('plus', 15)}</button>`;
        slidesHtml += `
          <div class="build-slide">
            <div class="build-card-empty">
              <div class="build-empty-plus">${pxIcon('plus', 18)}</div>
              <strong>技能槽 ${i + 1} · 未学习</strong>
              <p>升级时选「学习」获得新技能。最多同时带 5 个，满槽后可继续强化、进化或融合。</p>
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
        <button type="button" class="build-slot-tab${s.evolved ? ' evo' : ''}${s.channeling ? ' channeling' : ''}${i === initialSlot ? ' active' : ''}" data-slot-idx="${i}">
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
                  ${s.evolved ? `<span class="build-evo-pill">${pxIcon('star', 10)} 已进化</span>` : ''}
                  ${s.channeling ? `<span class="build-active-pill">生效中</span>` : ''}
                </div>
                <div class="build-range-row">
                  <span class="build-range-badge" style="color:${rDef.color}">
                    ${pxIcon('target', 11)} 射程 ${rangePx} · ${rDef.tierLabel}
                  </span>
                  <span class="build-air-badge">${pxIcon(s.def.canHitAir ? 'air' : 'ground', 11)} ${airTag}</span>
                </div>
              </div>
            </div>
            <div class="build-stat-strip">
              <div><span>冷却</span><strong>${s.finalCd.toFixed(2)}s</strong></div>
              <div><span>倍率</span><strong>${(s.stats.coef * s.skillAmp).toFixed(2)}×</strong></div>
              <div><span>有效伤害</span><strong>${dmgTxt} (${pct}%)</strong></div>
            </div>
            <div class="path-next">${[routeHint(world, s), ...fusionHints(world, s)].join('<br>')}</div>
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
    this.openedAt = performance.now();
    this.visible = true;
    this.el.classList.add('show');

    const safeIdx = Math.max(0, Math.min(PLAYER_BASE.maxSkills - 1, initialSlot));
    this.activeIdx = safeIdx;
    this.scrollToSlot(safeIdx, false);
    window.requestAnimationFrame(() => {
      if (this.visible) {
        this.scrollToSlot(safeIdx, false);
      }
    });
  }

  hide(): void {
    this.visible = false;
    if (this.scrollRaf) {
      window.cancelAnimationFrame(this.scrollRaf);
      this.scrollRaf = 0;
    }
    this.el.classList.remove('show');
  }
}

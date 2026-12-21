import { OFFER_BALANCE } from '../data/balance';
import { getSkillRangeDef } from '../data/skillRanges';
import { getSkillDef, getTalentDef } from '../data/skills';
import { getCachedIconDataUrl } from '../render/icons';
import type { Offer, WorldReadonlyView } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface ChoiceOverlayHandlers {
  onChoose: (index: number) => void;
  onReroll: () => void;
}

const PICK_ANIM_MS = 180;

/**
 * Three-choice upgrade overlay (Phase D sleek dark pixel style):
 * Real CSS-pixel responsive cards, 350ms input lock, defense-tier & anti-air badges,
 * evolution gold & fusion mythic highlights, 180ms pick scale-pulse, and zero emojis.
 */
export class ChoiceOverlay {
  readonly el: HTMLDivElement;
  private readonly cardsEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly tutEl: HTMLDivElement;
  private readonly rerollBtn: HTMLButtonElement;
  private readonly stripBody: HTMLDivElement;
  private readonly stripToggle: HTMLDivElement;

  private unlockAtMs = 0;
  private unlockTimer: number | null = null;
  private enterTimer: number | null = null;
  private pickTimer: number | null = null;
  private collapsed = true;
  private confirmPick = false;
  private pendingConfirmIdx: number | null = null;
  private picking = false;

  constructor(
    parent: HTMLElement,
    private readonly handlers: ChoiceOverlayHandlers,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'overlay choice-overlay';
    this.el.innerHTML = `
      <div class="choice-rays"></div>
      <div class="choice-header">
        <div class="ink-title"><span>选择技能</span></div>
        <div class="choice-sub"></div>
        <div class="choice-tutorial-tip" style="display:none"></div>
      </div>
      <div class="cards-row"></div>
      <div class="choice-footer">
        <div class="choice-actions">
          <button type="button" class="btn small" data-action="reroll">${pxIcon('dice', 15)} 刷新</button>
        </div>
        <div class="build-strip">
          <div class="build-strip-toggle">
            <span>当前构筑</span>
            <span data-role="arrow">展开 ▾</span>
          </div>
          <div class="build-strip-body collapsed"></div>
        </div>
      </div>
    `;

    this.cardsEl = this.el.querySelector('.cards-row') as HTMLDivElement;
    this.subEl = this.el.querySelector('.choice-sub') as HTMLDivElement;
    this.tutEl = this.el.querySelector('.choice-tutorial-tip') as HTMLDivElement;
    this.rerollBtn = this.el.querySelector('[data-action="reroll"]') as HTMLButtonElement;

    this.tutEl.addEventListener('click', () => {
      this.tutEl.style.display = 'none';
    });
    this.stripBody = this.el.querySelector('.build-strip-body') as HTMLDivElement;
    this.stripToggle = this.el.querySelector('.build-strip-toggle') as HTMLDivElement;

    this.rerollBtn.addEventListener('click', () => {
      if (this.picking || performance.now() < this.unlockAtMs) return;
      this.handlers.onReroll();
    });

    this.stripToggle.addEventListener('click', () => {
      this.collapsed = !this.collapsed;
      this.stripBody.classList.toggle('collapsed', this.collapsed);
      const arrow = this.stripToggle.querySelector('[data-role="arrow"]');
      if (arrow) arrow.textContent = this.collapsed ? '展开 ▾' : '收起 ▴';
    });

    parent.appendChild(this.el);
  }

  setConfirmPick(enabled: boolean): void {
    this.confirmPick = enabled;
    this.pendingConfirmIdx = null;
  }

  show(world: WorldReadonlyView, offers: readonly Offer[], tutorialHint?: string): void {
    this.clearTimers();
    this.picking = false;
    this.pendingConfirmIdx = null;

    if (tutorialHint) {
      this.tutEl.innerHTML = `${pxIcon('info', 14)} ${tutorialHint}（点击关闭）`;
      this.tutEl.style.display = 'flex';
    } else {
      this.tutEl.style.display = 'none';
    }

    this.unlockAtMs = performance.now() + OFFER_BALANCE.inputLockMs;
    const pending = world.progression.pendingPicks;
    const hint = this.confirmPick ? '点选后再次点击确认' : '点击卡牌选择';
    this.subEl.textContent =
      pending > 1
        ? `Lv.${world.progression.level} · 还有 ${pending} 次选择`
        : `Lv.${world.progression.level} · ${hint}`;

    this.rerollBtn.innerHTML = `${pxIcon('dice', 15)} 刷新 ×${world.progression.rerolls}`;
    this.rerollBtn.disabled = world.progression.rerolls <= 0;

    this.el.classList.add('show');

    this.cardsEl.innerHTML = '';
    for (let i = 0; i < offers.length; i++) {
      const offer = offers[i]!;
      const card = document.createElement('button');
      card.type = 'button';
      const isFusion = offer.kind === 'fusion';
      card.className = `offer-card entering locked${isFusion ? ' fusion' : offer.isEvolution ? ' evo' : ''}`;
      card.style.animationDelay = `${20 + i * 65}ms`;

      const iconUrl = getCachedIconDataUrl(offer.icon, 128);
      const crossHtml = offer.crossSkillIcon
        ? `<div class="cross-badge"><img src="${getCachedIconDataUrl(offer.crossSkillIcon, 64)}" alt="" /></div>`
        : '';

      // Show concise range tier & anti-air metadata on skill learn cards
      let rangeMetaHtml = '';
      if (offer.kind === 'learn') {
        const sDef = getSkillDef(offer.skillId);
        const rDef = getSkillRangeDef(offer.skillId);
        if (sDef && rDef) {
          rangeMetaHtml = `
            <div class="card-range-meta">
              <span>${pxIcon('target', 11)} ${rDef.tierLabel}</span>
              <span>${pxIcon(sDef.canHitAir ? 'air' : 'ground', 11)} ${sDef.canHitAir ? '对空' : '地面'}</span>
            </div>
          `;
        }
      }

      card.innerHTML = `
        <div class="card-ribbon">${isFusion ? pxIcon('sparkle', 11) : ''} ${offer.ribbon}</div>
        <div class="card-icon-wrap">
          <img src="${iconUrl}" alt="" />
          ${crossHtml}
        </div>
        <div class="card-tag">${offer.tag}</div>
        <div class="card-title">${offer.title}</div>
        ${rangeMetaHtml}
        <div class="card-desc">${offer.desc}</div>
        <div class="card-confirm-badge">再次点击确认</div>
      `;

      const pickIdx = i;
      card.addEventListener('animationend', () => card.classList.remove('entering'), { once: true });
      card.addEventListener('click', () => this.handleCardClick(card, pickIdx));
      this.cardsEl.appendChild(card);
    }

    this.renderBuildStrip(world);

    this.unlockTimer = window.setTimeout(() => {
      this.unlockTimer = null;
      const cards = this.cardsEl.querySelectorAll('.offer-card');
      cards.forEach((c) => c.classList.remove('locked'));
    }, OFFER_BALANCE.inputLockMs);

    this.enterTimer = window.setTimeout(() => {
      this.enterTimer = null;
      const cards = this.cardsEl.querySelectorAll('.offer-card');
      cards.forEach((c) => c.classList.remove('entering'));
    }, 520);
  }

  hide(): void {
    this.clearTimers();
    this.picking = false;
    this.pendingConfirmIdx = null;
    this.el.classList.remove('show');
  }

  private handleCardClick(card: HTMLButtonElement, pickIdx: number): void {
    if (this.picking || performance.now() < this.unlockAtMs) return;

    if (this.confirmPick && this.pendingConfirmIdx !== pickIdx) {
      this.pendingConfirmIdx = pickIdx;
      const cards = this.cardsEl.querySelectorAll('.offer-card');
      cards.forEach((c, idx) => c.classList.toggle('confirming', idx === pickIdx));
      return;
    }

    this.picking = true;
    card.classList.remove('confirming');
    card.classList.add('picked');
    const siblings = this.cardsEl.querySelectorAll('.offer-card');
    siblings.forEach((c) => {
      if (c !== card) c.classList.add('dimmed');
    });

    this.pickTimer = window.setTimeout(() => {
      this.pickTimer = null;
      this.picking = false;
      this.handlers.onChoose(pickIdx);
    }, PICK_ANIM_MS);
  }

  private clearTimers(): void {
    if (this.unlockTimer !== null) {
      window.clearTimeout(this.unlockTimer);
      this.unlockTimer = null;
    }
    if (this.enterTimer !== null) {
      window.clearTimeout(this.enterTimer);
      this.enterTimer = null;
    }
    if (this.pickTimer !== null) {
      window.clearTimeout(this.pickTimer);
      this.pickTimer = null;
    }
  }

  private renderBuildStrip(world: WorldReadonlyView): void {
    this.stripBody.innerHTML = '';
    for (let i = 0; i < world.skills.length; i++) {
      const s = world.skills[i]!;
      const row = document.createElement('div');
      row.className = 'build-skill-row';
      let chips = `<strong>${s.def.name}</strong>`;
      if (s.talents.size === 0) {
        chips += `<span class="build-chip">基础</span>`;
      } else {
        for (const [tid, stacks] of s.talents.entries()) {
          const tDef = getTalentDef(s.id, tid);
          const cls = tDef?.kind === 'evolution' ? 'build-chip evo' : 'build-chip';
          const label = tDef ? tDef.name : tid;
          chips += `<span class="${cls}">${label}${stacks > 1 ? ` ×${stacks}` : ''}</span>`;
        }
      }
      row.innerHTML = chips;
      this.stripBody.appendChild(row);
    }
  }
}

import { wallBenefit } from '../data/battleEvents';
import { generateTalentDesc } from '../data/descTemplates';
import { evolutionPaths } from '../data/evolutions';
import { cardHint, fusionHints, routeHint, ROUTE_LABELS } from './routeGuide';
import { OFFER_BALANCE } from '../data/balance';
import { getSkillRangeDef } from '../data/skillRanges';
import { getSkillDef, getTalentDef } from '../data/skills';
import { getCachedIconDataUrl } from '../render/icons';
import type { Offer, WorldReadonlyView } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface ChoiceOverlayHandlers {
  onChoose: (index: number, route: 0 | 1) => void;
  onPreview: (index: number) => void;
  onReroll: () => void;
}

/**
 * Three-choice upgrade overlay (Phase D sleek dark pixel style):
 * Real CSS-pixel responsive cards, 350ms input lock, defense-tier & anti-air badges,
 * two-route previews, battle events and optional tap confirmation.
 */
export class ChoiceOverlay {
  readonly el: HTMLDivElement;
  private readonly cardsEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly tutEl: HTMLDivElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly rerollBtn: HTMLButtonElement;
  private readonly stripBody: HTMLDivElement;
  private readonly stripToggle: HTMLDivElement;

  private unlockAtMs = 0;
  private unlockTimer: number | null = null;
  private enterTimer: number | null = null;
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
          <button type="button" class="btn small" data-action="back-to-cards">${pxIcon('back', 15)} 返回三选一</button>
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

    this.backBtn = this.el.querySelector('[data-action="back-to-cards"]') as HTMLButtonElement;
    this.backBtn.addEventListener('click', () => this.handlers.onPreview(-1));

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
    this.el.scrollTop = 0;

    const idx = world.progression.previewIndex;
    const preview = offers[idx];
    const def = preview?.kind === 'talent' ? getSkillDef(preview.skillId) : undefined;
    const event = offers[0]?.kind === 'event';
    const cards: readonly Offer[] =
      def && preview?.kind === 'talent'
        ? evolutionPaths(def).map((t, i) => ({
            ...preview,
            title: t.name,
            desc: generateTalentDesc(t).replace(/^进化：/, ''),
            tag: ROUTE_LABELS[def.id][i]![0],
            ribbon: i === 0 ? '路线 A' : '路线 B',
          }))
        : offers;
    this.el.classList.toggle('route-choice', !!def);
    this.el.classList.toggle('event-choice', event);
    this.el.querySelector('.ink-title span')!.textContent = def
      ? def.name + '进化'
      : event
        ? cards[0]!.ribbon
        : '选择技能';
    this.backBtn.hidden = !def;
    this.rerollBtn.hidden = !!def || event;
    if (tutorialHint && !def && !event) {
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

    if (def) this.subEl.textContent = '本局只能选一条路线 · ' + hint;
    if (event) this.subEl.textContent = `第 ${world.wave.current} 波 · 任选一项，不消耗升级次数`;
    this.rerollBtn.innerHTML = `${pxIcon('dice', 15)} 刷新 ×${world.progression.rerolls}`;
    this.rerollBtn.disabled = world.progression.rerolls <= 0;

    this.el.classList.add('show');

    this.cardsEl.innerHTML = '';
    for (let i = 0; i < cards.length; i++) {
      const offer = cards[i]!;
      const entrance = !def && offer.kind === 'talent' && offer.isEvolution;
      const hintText = entrance ? '查看路线 ›' : def || event ? '' : cardHint(world, offer);
      const skill = entrance ? getSkillDef(offer.skillId) : undefined;
      let desc = skill
        ? evolutionPaths(skill)
            .map((t) => t.name)
            .join('<br>')
        : offer.desc;
      if (offer.kind === 'event' && (offer.eventId === 'ward' || offer.eventId === 'repair')) {
        const { hp, shield } = wallBenefit(world.wall, offer.eventId);
        const gains = [hp && `耐久 +${hp}`, shield && `护盾 +${shield}`].filter(Boolean);
        desc = gains.length
          ? `${desc}<br><b>本次${gains.join('，')}</b>`
          : '护盾已满，改为获得 1 次选卡刷新。';
      }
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
        <div class="card-ribbon">${isFusion ? pxIcon('sparkle', 11) : ''} ${event ? '旅途奇遇' : offer.ribbon}</div>
        <div class="card-icon-wrap">
          <img src="${iconUrl}" alt="" />
          ${crossHtml}
          ${def ? `<span class="route-mark">${pxIcon(ROUTE_LABELS[def.id][i]![1], 18)}</span>` : ''}
        </div>
        <div class="card-tag">${entrance ? '二选一' : offer.tag}</div>
        <div class="card-title">${entrance ? '选择进化' : offer.title}</div>
        ${rangeMetaHtml}
        <div class="card-desc">${desc}</div>
        ${hintText ? `<span class="path-hint">${hintText}</span>` : ''}
        <div class="card-confirm-badge">再次点击确认</div>
      `;

      const pickIdx = i;
      card.addEventListener('animationend', () => card.classList.remove('entering'), {
        once: true,
      });
      card.addEventListener('click', () => {
        if (this.picking || performance.now() < this.unlockAtMs) return;
        if (entrance) this.handlers.onPreview(pickIdx);
        else this.handleCardClick(pickIdx, def ? idx : -1);
      });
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

  private handleCardClick(pickIdx: number, previewIndex: number): void {
    if (this.confirmPick && this.pendingConfirmIdx !== pickIdx) {
      this.pendingConfirmIdx = pickIdx;
      const cards = this.cardsEl.querySelectorAll('.offer-card');
      cards.forEach((c, idx) => c.classList.toggle('confirming', idx === pickIdx));
      return;
    }

    // Commit on the tap, before another choice can replace this one.
    this.picking = true;
    if (previewIndex === -1) this.handlers.onChoose(pickIdx, 0);
    else this.handlers.onChoose(previewIndex, pickIdx === 0 ? 0 : 1);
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
      const hints = [routeHint(world, s), ...fusionHints(world, s)];
      row.innerHTML = chips + `<div class="path-next">${hints.join('<br>')}</div>`;
      this.stripBody.appendChild(row);
    }
  }
}

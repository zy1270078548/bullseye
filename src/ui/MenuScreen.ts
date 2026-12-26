import { ASCENSION_TIERS, computeAscensionModifiers } from '../data/ascension';
import { getBossDef } from '../data/bosses';
import { STAGE_MODIFIERS } from '../data/modifiers';
import { getMonsterDef } from '../data/monsters';
import {
  CAMPAIGN_STAGES,
  CHAPTERS,
  ENDLESS_STAGE,
  getRecommendedPower,
  getStageDef,
} from '../data/stages';
import { STRINGS } from '../data/strings.zh';
import { stageRunestones } from '../data/upgrades';
import type { SaveManager } from '../meta/save';
import type { StageTheme } from '../data/balance';
import { getMonsterPortraitUrl } from '../render/spriteCache';
import type { StageDef, StageModifierId } from '../sim/types';
import { pxIcon, type PixelIconName } from './pixelIcons';
import './chapters.css';

export interface MenuScreenHandlers {
  onResumeRun: () => void;
  onStartStage: (stageId: number, ascension: number) => void;
  onSelectStage: (stageId: number, ascension: number) => void;
  onOpenSpellbook: () => void;
  onOpenTalents: () => void;
  onOpenGems: () => void;
  onOpenCodex: () => void;
  onOpenAchievements: () => void;
  onOpenSettings: () => void;
}

const MODIFIER_ICONS: Readonly<Record<StageModifierId, PixelIconName>> = {
  air_raid: 'wing',
  iron_wall: 'shield',
  swift_march: 'bolt',
  twin_elites: 'crown',
  shielded_horde: 'gem',
  regen_mist: 'leaf',
  glass_cannon: 'sword',
  arcane_surge: 'sparkle',
  vanguard_rush: 'clock',
  boss_frenzy: 'flame',
};

interface ThemeAccentSpec {
  accent: string;
  glow: string;
  cardBg: string;
}

const THEME_ACCENTS: Readonly<Record<StageTheme, ThemeAccentSpec>> = {
  grass: {
    accent: '#4ade80',
    glow: 'rgba(34, 197, 94, 0.24)',
    cardBg: 'linear-gradient(160deg, #1b312a 0%, #161f30 58%, #131824 100%)',
  },
  sand: {
    accent: '#fbbf24',
    glow: 'rgba(245, 158, 11, 0.24)',
    cardBg: 'linear-gradient(160deg, #34261a 0%, #1f1c2b 58%, #131824 100%)',
  },
  forest: {
    accent: '#2dd4bf',
    glow: 'rgba(20, 184, 166, 0.24)',
    cardBg: 'linear-gradient(160deg, #152e31 0%, #171f32 58%, #131824 100%)',
  },
  swamp: {
    accent: '#a78bfa',
    glow: 'rgba(139, 92, 246, 0.26)',
    cardBg: 'linear-gradient(160deg, #241c3b 0%, #181f31 58%, #131824 100%)',
  },
  snow: {
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.26)',
    cardBg: 'linear-gradient(160deg, #172a44 0%, #181f33 58%, #131824 100%)',
  },
  lava: {
    accent: '#fb7185',
    glow: 'rgba(244, 63, 94, 0.28)',
    cardBg: 'linear-gradient(160deg, #3a1924 0%, #1f192c 58%, #131824 100%)',
  },
  sky: {
    accent: '#7dd3fc',
    glow: 'rgba(56, 189, 248, 0.28)',
    cardBg: 'linear-gradient(160deg, #16304c 0%, #172136 58%, #131824 100%)',
  },
  storm: {
    accent: '#c084fc',
    glow: 'rgba(168, 85, 247, 0.30)',
    cardBg: 'linear-gradient(160deg, #271b45 0%, #191d36 58%, #131824 100%)',
  },
  abyss: {
    accent: '#f472b6',
    glow: 'rgba(219, 39, 119, 0.28)',
    cardBg: 'linear-gradient(160deg, #351633 0%, #1c162d 58%, #131824 100%)',
  },
  throne: {
    accent: '#fcd34d',
    glow: 'rgba(245, 158, 11, 0.32)',
    cardBg: 'linear-gradient(160deg, #3c2614 0%, #24192b 58%, #131824 100%)',
  },
};

const ENDLESS_ACCENT: ThemeAccentSpec = {
  accent: '#e879f9',
  glow: 'rgba(192, 132, 252, 0.30)',
  cardBg: 'linear-gradient(160deg, #311847 0%, #1b1732 58%, #131824 100%)',
};

const ALL_HOME_STAGES: readonly StageDef[] = [...CAMPAIGN_STAGES, ENDLESS_STAGE];

function renderStars(stars: number): string {
  let out = '';
  for (let i = 1; i <= 3; i++) {
    out += pxIcon(i <= stars ? 'star' : 'star_off', 13);
  }
  return out;
}

function getStageThemeAccent(st: StageDef): ThemeAccentSpec {
  return st.endless ? ENDLESS_ACCENT : THEME_ACCENTS[st.theme];
}

function findStageIndex(stageId: number): number {
  const idx = ALL_HOME_STAGES.findIndex((s) => s.id === stageId);
  return idx >= 0 ? idx : 0;
}

/**
 * Unified Home Screen with direct thumb-swipe Stage Carousel (all 30 Campaign Stages + Endless),
 * chapter quick-jump strip, in-card Boss Intel overlay, inline Ascension stepper, and clean 4-tile Dock.
 * Uses CSS scroll-snap + dynamic offset measurement so alignment never breaks across screen sizes.
 */
export class MenuScreen {
  readonly el: HTMLDivElement;
  private readonly handlers: MenuScreenHandlers;
  private readonly glowEl: HTMLDivElement;
  private readonly currencyBar: HTMLDivElement;
  private readonly chapterStrip: HTMLDivElement;
  private readonly carouselEl: HTMLDivElement;
  private readonly dotsEl: HTMLDivElement;
  private readonly ascRow: HTMLDivElement;
  private readonly ascDescEl: HTMLSpanElement;
  private readonly ascValEl: HTMLSpanElement;
  private readonly ascDecBtn: HTMLButtonElement;
  private readonly ascIncBtn: HTMLButtonElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly bookBtn: HTMLButtonElement;

  private saveRef: SaveManager | null = null;
  private slideEls: HTMLDivElement[] = [];
  private selectedIdx = 0;
  private selectedAscension = 0;
  private intelOpenIdx = -1;
  private visible = false;
  private scrollRaf = 0;
  private programmaticScrollUntil = 0;
  private suppressNextClick = false;
  private resizeHandler: () => void;

  constructor(parent: HTMLElement, handlers: MenuScreenHandlers) {
    this.handlers = handlers;
    this.el = document.createElement('div');
    this.el.className = 'overlay menu-overlay';
    this.el.innerHTML = `
      <div class="home-bg-glow" data-role="glow"></div>
      <div class="home-shell">
        <div class="home-top-row">
          <div class="home-currency-pill" data-role="currency"></div>
          <div class="home-top-utils">
            <button type="button" class="home-icon-btn" data-action="achievements" aria-label="成就">${pxIcon('trophy', 17)}</button>
            <button type="button" class="home-icon-btn" data-action="settings" aria-label="设置">${pxIcon('settings', 17)}</button>
          </div>
        </div>

        <div class="home-brand">
          <div class="ink-title home-title"><span>${STRINGS.title}</span></div>
        </div>

        <div class="home-chapter-strip" data-role="chapters"></div>

        <div class="home-carousel-wrap">
          <div class="home-carousel" data-role="carousel"></div>
          <div class="home-carousel-foot">
            <div class="home-dots" data-role="dots"></div>
            <div class="home-swipe-hint">左右滑动选关 · 点「情报」看 Boss 弱点</div>
          </div>
        </div>

        <div class="home-bottom-stack">
          <div class="home-asc-bar" data-role="asc-row" style="display:none">
            <span class="home-asc-info">${pxIcon('flame', 14)} <span data-role="asc-desc">苦难 0 · 标准难度</span></span>
            <div class="home-asc-ctrl">
              <button type="button" class="home-asc-step" data-action="asc-dec">-</button>
              <span class="home-asc-val" data-role="asc-val">0</span>
              <button type="button" class="home-asc-step" data-action="asc-inc">+</button>
            </div>
          </div>

          <button type="button" class="btn home-resume-btn" data-action="resume-run" style="display:none"></button>
          <button type="button" class="btn primary home-start-btn" data-action="start-stage"></button>

          <div class="home-dock">
            <button type="button" class="btn small nav-tile" data-action="spellbook">${pxIcon('book', 18)}<span>法术书</span></button>
            <button type="button" class="btn small nav-tile" data-action="talents">${pxIcon('talent', 18)}<span>天赋</span></button>
            <button type="button" class="btn small nav-tile" data-action="gems">${pxIcon('gem', 18)}<span>宝石</span></button>
            <button type="button" class="btn small nav-tile" data-action="codex">${pxIcon('codex', 18)}<span>图鉴</span></button>
          </div>
        </div>
      </div>
    `;

    this.glowEl = this.el.querySelector('[data-role="glow"]') as HTMLDivElement;
    this.currencyBar = this.el.querySelector('[data-role="currency"]') as HTMLDivElement;
    this.chapterStrip = this.el.querySelector('[data-role="chapters"]') as HTMLDivElement;
    this.carouselEl = this.el.querySelector('[data-role="carousel"]') as HTMLDivElement;
    this.dotsEl = this.el.querySelector('[data-role="dots"]') as HTMLDivElement;
    this.ascRow = this.el.querySelector('[data-role="asc-row"]') as HTMLDivElement;
    this.ascDescEl = this.el.querySelector('[data-role="asc-desc"]') as HTMLSpanElement;
    this.ascValEl = this.el.querySelector('[data-role="asc-val"]') as HTMLSpanElement;
    this.ascDecBtn = this.el.querySelector('[data-action="asc-dec"]') as HTMLButtonElement;
    this.ascIncBtn = this.el.querySelector('[data-action="asc-inc"]') as HTMLButtonElement;
    this.resumeBtn = this.el.querySelector('[data-action="resume-run"]') as HTMLButtonElement;
    this.startBtn = this.el.querySelector('[data-action="start-stage"]') as HTMLButtonElement;
    this.bookBtn = this.el.querySelector('[data-action="spellbook"]') as HTMLButtonElement;

    this.bindEvents();

    this.resizeHandler = () => {
      if (this.visible && this.carouselEl.clientWidth > 0) {
        this.scrollToIndex(this.selectedIdx, false);
      }
    };
    window.addEventListener('resize', this.resizeHandler);
    parent.appendChild(this.el);
  }

  private bindEvents(): void {
    this.resumeBtn.addEventListener('click', () => this.handlers.onResumeRun());
    this.startBtn.addEventListener('click', () => {
      const st = ALL_HOME_STAGES[this.selectedIdx];
      if (!st || !this.saveRef || !this.saveRef.isStageUnlocked(st.id)) return;
      const asc = st.endless ? 0 : this.selectedAscension;
      this.handlers.onStartStage(st.id, asc);
    });

    this.bookBtn.addEventListener('click', () => this.handlers.onOpenSpellbook());
    this.el.querySelector('[data-action="talents"]')?.addEventListener('click', () => this.handlers.onOpenTalents());
    this.el.querySelector('[data-action="gems"]')?.addEventListener('click', () => this.handlers.onOpenGems());
    this.el.querySelector('[data-action="codex"]')?.addEventListener('click', () => this.handlers.onOpenCodex());
    this.el
      .querySelector('[data-action="achievements"]')
      ?.addEventListener('click', () => this.handlers.onOpenAchievements());
    this.el
      .querySelector('[data-action="settings"]')
      ?.addEventListener('click', () => this.handlers.onOpenSettings());

    this.ascDecBtn.addEventListener('click', () => {
      this.selectedAscension = Math.max(0, this.selectedAscension - 1);
      this.syncActiveUi(true);
    });
    this.ascIncBtn.addEventListener('click', () => {
      const maxAsc = this.saveRef?.getMaxAscensionUnlocked() ?? 0;
      this.selectedAscension = Math.min(maxAsc, this.selectedAscension + 1);
      this.syncActiveUi(true);
    });

    // Chapter quick-jump tabs
    this.chapterStrip.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-chapter]');
      if (!btn) return;
      const raw = btn.dataset.chapter;
      let targetIdx = -1;
      if (raw === 'endless') {
        targetIdx = ALL_HOME_STAGES.length - 1;
      } else {
        const ch = Number(raw);
        // Prefer highest unlocked stage inside that chapter; fallback to first stage of chapter for preview
        if (this.saveRef) {
          for (let i = ALL_HOME_STAGES.length - 1; i >= 0; i--) {
            const s = ALL_HOME_STAGES[i]!;
            if (!s.endless && s.chapter === ch && this.saveRef.isStageUnlocked(s.id)) {
              targetIdx = i;
              break;
            }
          }
        }
        if (targetIdx < 0) {
          targetIdx = ALL_HOME_STAGES.findIndex((s) => !s.endless && s.chapter === ch);
        }
      }
      if (targetIdx >= 0) {
        this.intelOpenIdx = -1;
        this.selectedIdx = targetIdx;
        this.scrollToIndex(targetIdx, true);
        this.syncActiveUi(true);
      }
    });

    // Carousel click delegation: Intel open/close OR tap peeking neighbor card to center it
    this.carouselEl.addEventListener('click', (e) => {
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        return;
      }
      const target = e.target as HTMLElement;
      const closeBtn = target.closest<HTMLElement>('[data-intel-close]');
      if (closeBtn) {
        this.intelOpenIdx = -1;
        this.syncIntelSheets();
        return;
      }
      const openBtn = target.closest<HTMLElement>('[data-intel-open]');
      if (openBtn) {
        const idx = Number(openBtn.dataset.intelOpen);
        if (idx === this.selectedIdx) {
          this.intelOpenIdx = this.intelOpenIdx === idx ? -1 : idx;
          this.syncIntelSheets();
        } else {
          this.intelOpenIdx = -1;
          this.selectedIdx = idx;
          this.scrollToIndex(idx, true);
          this.syncActiveUi(true);
        }
        return;
      }
      const slide = target.closest<HTMLElement>('[data-slide-idx]');
      if (slide) {
        const idx = Number(slide.dataset.slideIdx);
        if (idx !== this.selectedIdx) {
          this.intelOpenIdx = -1;
          this.selectedIdx = idx;
          this.scrollToIndex(idx, true);
          this.syncActiveUi(true);
        }
      }
    });

    // Native scroll-snap sync (rAF-throttled, guarded against hidden/0-width layout!)
    this.carouselEl.addEventListener(
      'scroll',
      () => {
        if (!this.visible || this.carouselEl.clientWidth <= 0) return;
        if (performance.now() < this.programmaticScrollUntil) return;
        if (this.scrollRaf) return;
        this.scrollRaf = window.requestAnimationFrame(() => {
          this.scrollRaf = 0;
          if (!this.visible || this.carouselEl.clientWidth <= 0) return;
          const nearest = this.findNearestCenteredIndex();
          if (nearest !== this.selectedIdx) {
            this.selectedIdx = nearest;
            this.intelOpenIdx = -1;
            this.syncActiveUi(true);
          }
        });
      },
      { passive: true },
    );

    // Any real touch/wheel immediately takes back scroll ownership from programmatic chapter jump
    const cancelProgrammatic = (): void => {
      this.programmaticScrollUntil = 0;
    };
    this.carouselEl.addEventListener('touchstart', cancelProgrammatic, { passive: true });
    this.carouselEl.addEventListener('wheel', cancelProgrammatic, { passive: true });

    // Desktop mouse/pen click-and-drag support (touch devices use pure native iOS/Android inertia scroll!)
    let mouseDragging = false;
    let dragStartX = 0;
    let dragStartScroll = 0;
    let dragMoved = false;

    this.carouselEl.addEventListener('dragstart', (e) => e.preventDefault());

    this.carouselEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, .home-intel-sheet')) return;
      this.programmaticScrollUntil = 0;
      mouseDragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartScroll = this.carouselEl.scrollLeft;
      this.carouselEl.classList.add('is-dragging');
      this.carouselEl.setPointerCapture(e.pointerId);
    });

    this.carouselEl.addEventListener('pointermove', (e) => {
      if (!mouseDragging) return;
      const dx = e.clientX - dragStartX;
      if (Math.abs(dx) > 6) dragMoved = true;
      if (dragMoved) {
        e.preventDefault();
        this.carouselEl.scrollLeft = dragStartScroll - dx;
      }
    });

    const endMouseDrag = (e: PointerEvent) => {
      if (!mouseDragging) return;
      mouseDragging = false;
      this.carouselEl.classList.remove('is-dragging');
      if (this.carouselEl.hasPointerCapture(e.pointerId)) {
        this.carouselEl.releasePointerCapture(e.pointerId);
      }
      if (dragMoved) {
        this.suppressNextClick = true;
        window.setTimeout(() => {
          this.suppressNextClick = false;
        }, 60);
        const dx = e.clientX - dragStartX;
        let next = this.findNearestCenteredIndex();
        if (next === this.selectedIdx) {
          if (dx < -44 && this.selectedIdx < ALL_HOME_STAGES.length - 1) next = this.selectedIdx + 1;
          else if (dx > 44 && this.selectedIdx > 0) next = this.selectedIdx - 1;
        }
        this.selectedIdx = next;
        this.intelOpenIdx = -1;
        this.scrollToIndex(next, true);
        this.syncActiveUi(true);
      }
    };
    this.carouselEl.addEventListener('pointerup', endMouseDrag);
    this.carouselEl.addEventListener('pointercancel', endMouseDrag);
  }

  private findNearestCenteredIndex(): number {
    if (this.slideEls.length === 0) return 0;
    const center = this.carouselEl.scrollLeft + this.carouselEl.clientWidth * 0.5;
    let bestIdx = this.selectedIdx;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.slideEls.length; i++) {
      const s = this.slideEls[i]!;
      const sCenter = s.offsetLeft + s.offsetWidth * 0.5;
      const d = Math.abs(sCenter - center);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private scrollToIndex(idx: number, smooth: boolean): void {
    const safeIdx = Math.max(0, Math.min(this.slideEls.length - 1, idx));
    const slide = this.slideEls[safeIdx];
    if (!slide || this.carouselEl.clientWidth <= 0) return;
    const targetLeft = Math.max(
      0,
      slide.offsetLeft + slide.offsetWidth * 0.5 - this.carouselEl.clientWidth * 0.5,
    );
    const distCards = Math.abs(targetLeft - this.carouselEl.scrollLeft) / Math.max(1, slide.offsetWidth);
    const lockMs = smooth ? Math.min(900, 320 + Math.round(distCards * 40)) : 120;
    this.programmaticScrollUntil = performance.now() + lockMs;
    if (smooth) {
      this.carouselEl.scrollTo({ left: targetLeft, behavior: 'smooth' });
    } else {
      this.carouselEl.scrollLeft = targetLeft;
    }
  }

  private buildCarouselCards(save: SaveManager): void {
    const myPower = save.getPlayerPower();
    this.carouselEl.innerHTML = '';
    this.slideEls = [];

    for (let i = 0; i < ALL_HOME_STAGES.length; i++) {
      const st = ALL_HOME_STAGES[i]!;
      const unlocked = save.isStageUnlocked(st.id);
      const themeSpec = getStageThemeAccent(st);
      const recPower = getRecommendedPower(st.id, 0);
      const powerOk = myPower >= recPower;
      const boss1 = getBossDef(st.bossId);
      const boss2 = st.boss2Id ? getBossDef(st.boss2Id) : undefined;
      const bossName = st.endless
        ? '六大领主轮换'
        : boss2
          ? `${boss1?.name ?? st.bossId} + ${boss2.name}`
          : boss1?.name ?? getMonsterDef(st.bossId).name;

      const starsHtml = st.endless
        ? `<span class="home-endless-badge">最高 第${save.getEndlessBestWave()}波</span>`
        : `<div class="home-stars">${
            save.getStageBestAscension(st.id) > 0
              ? `<span class="asc-pill">苦难${save.getStageBestAscension(st.id)}</span>`
              : ''
          }${renderStars(save.getStageStars(st.id))}</div>`;

      const modsHtml = (st.modifiers ?? [])
        .map((mid) => {
          const m = STAGE_MODIFIERS[mid];
          return `<span class="home-mod-pill">${pxIcon(MODIFIER_ICONS[mid], 11)} ${m.name}</span>`;
        })
        .join('');

      const rosterHtml = st.monsterPool
        .map((e) => {
          const def = getMonsterDef(e.id);
          return `<div class="home-intel-mob"><img src="${getMonsterPortraitUrl(e.id)}" alt="${def.name}" loading="lazy" /><span>${def.name}</span></div>`;
        })
        .join('');

      const encounter = st.encounter;
      const encounterLabel = encounter
        ? `第 ${encounter.waves.join('/')} 波 · ${encounter.name}`
        : '';
      const bossTips = st.endless
        ? '<div class="home-intel-tip">每 10 波轮换一位首领，结算时每满 10 波获得 1 符石。宝石数量最多 3 颗，品质随波次提高至第 100 波。</div>'
        : `<div class="home-intel-tip"><strong>${boss1!.name}</strong>${boss1!.tip}</div>
          ${boss2 ? `<div class="home-intel-tip"><strong>${boss2.name} · ${encounter?.bossGapSec ?? 15} 秒后登场</strong>${boss2.tip}</div>` : ''}`;
      const modifierTips = (st.modifiers ?? []).map((id) => {
        const mod = STAGE_MODIFIERS[id];
        return `<div class="home-intel-tip"><strong>${mod.name}</strong>${mod.desc}</div>`;
      }).join('');

      const unlockHint = st.endless
        ? unlocked
          ? '每 10 波获得 1 符石'
          : '通关第 10 关解锁无尽模式'
        : unlocked
          ? st.unlockNote ?? `共 ${st.waves} 波 · 血量 ×${st.hpMul}`
          : `通关第 ${Math.max(1, st.id - 1)} 关解锁`;

      const bossPortrait = getMonsterPortraitUrl(st.bossId, true);
      const chapterLabel = st.endless ? '无尽试炼 · 永夜防线' : st.chapterName;

      const slide = document.createElement('div');
      slide.className = 'home-stage-slide';
      slide.dataset.slideIdx = String(i);
      slide.innerHTML = `
        <div class="home-stage-card${unlocked ? '' : ' is-locked'}" style="background:${themeSpec.cardBg}">
          <div class="home-card-head">
            <span class="home-card-ch" style="color:${themeSpec.accent}">${chapterLabel}</span>
            ${starsHtml}
          </div>

          <div class="home-card-center">
            <div class="home-boss-frame">
              <div class="home-boss-halo" style="background:radial-gradient(circle, ${themeSpec.accent}, transparent 72%)"></div>
              <img class="home-boss-img" src="${bossPortrait}" alt="${bossName}" loading="lazy" />
            </div>
            <div class="home-stage-title">${st.name}</div>
            <div class="home-stage-sub">
              <span>领主：${bossName}</span>
              <span class="${powerOk ? 'pwr-ok' : 'pwr-warn'}" data-power-readout="${i}">战力 ${myPower}/${recPower}</span>
            </div>
            ${modsHtml ? `<div class="home-card-mods">${modsHtml}</div>` : ''}
          </div>

          <div class="home-card-foot">
            <span class="home-card-note">${unlocked && encounter ? encounterLabel : unlockHint}</span>
            <button type="button" class="home-intel-btn" data-intel-open="${i}">${pxIcon('info', 12)} 情报</button>
          </div>

          <div class="home-intel-sheet" data-intel-sheet="${i}">
            <div class="home-intel-top">
              <span style="color:${themeSpec.accent}">${st.shortName} · 战场情报</span>
              <button type="button" class="home-intel-close" data-intel-close="${i}" aria-label="关闭情报">×</button>
            </div>
            <div class="home-intel-body">
              ${encounter ? `<div class="home-intel-tip encounter"><strong>${encounterLabel}</strong>${encounter.tip}</div>` : ''}
              ${bossTips}
              ${modifierTips}
              <div class="home-intel-tip" data-asc-intel hidden></div>
              <div class="home-intel-label">普通敌人 · 基础生命 ×${st.hpMul} · 攻击 ×${st.dmgMul}</div>
              <div class="home-intel-roster">${rosterHtml}</div>
              ${stageRunestones(st.id) ? `<div class="home-intel-unlock">每次通关额外获得 ${stageRunestones(st.id)} 符石</div>` : ''}
            </div>
            ${st.unlockNote ? `<div class="home-intel-unlock">${st.unlockNote}</div>` : ''}
          </div>

          ${
            !unlocked
              ? `<div class="home-lock-veil">
                  <div class="home-lock-icon">${pxIcon('lock', 26)}</div>
                  <div class="home-lock-title">未解锁</div>
                  <div class="home-lock-sub">${unlockHint}</div>
                </div>`
              : ''
          }
        </div>
      `;

      this.carouselEl.appendChild(slide);
      this.slideEls.push(slide);
    }
  }

  private renderChapterTabs(activeStage: StageDef): void {
    const activeKey = activeStage.endless ? 'endless' : String(activeStage.chapter);
    let html = CHAPTERS.map(
      (ch) =>
        `<button type="button" class="home-ch-pill${activeKey === String(ch.id) ? ' active' : ''}" data-chapter="${ch.id}">第${ch.id}章</button>`,
    ).join('');
    html += `<button type="button" class="home-ch-pill${activeKey === 'endless' ? ' active' : ''}" data-chapter="endless">无尽</button>`;
    this.chapterStrip.innerHTML = html;

    const activePill = this.chapterStrip.querySelector<HTMLElement>('.home-ch-pill.active');
    if (activePill && typeof activePill.scrollIntoView === 'function') {
      activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }

  private renderChapterDots(activeStage: StageDef): void {
    // Show concise dots for stages inside the current chapter (max 6 dots -> clean & never crowded!)
    if (activeStage.endless) {
      this.dotsEl.innerHTML = `<span class="home-dot active" style="background:${ENDLESS_ACCENT.accent}"></span>`;
      return;
    }
    const accent = getStageThemeAccent(activeStage).accent;
    const chStages = CAMPAIGN_STAGES.filter((s) => s.chapter === activeStage.chapter);
    this.dotsEl.innerHTML = chStages
      .map((s) => {
        const isCur = s.id === activeStage.id;
        return `<span class="home-dot${isCur ? ' active' : ''}" style="${isCur ? `background:${accent}` : ''}"></span>`;
      })
      .join('');
  }

  private syncIntelSheets(): void {
    for (let i = 0; i < this.slideEls.length; i++) {
      const sheet = this.slideEls[i]!.querySelector<HTMLElement>('[data-intel-sheet]');
      if (sheet) {
        sheet.classList.toggle('open', i === this.intelOpenIdx);
        sheet.inert = i !== this.intelOpenIdx;
      }
    }
  }

  private syncActiveUi(notifyApp: boolean): void {
    const st = ALL_HOME_STAGES[this.selectedIdx] ?? ALL_HOME_STAGES[0]!;
    const save = this.saveRef;
    if (!save) return;

    const unlocked = save.isStageUnlocked(st.id);
    const themeSpec = getStageThemeAccent(st);

    // Highlight centered slide
    for (let i = 0; i < this.slideEls.length; i++) {
      this.slideEls[i]!.classList.toggle('is-active', i === this.selectedIdx);
    }

    // Update ambient radial glow
    this.glowEl.style.background = `radial-gradient(circle at 50% 24%, ${themeSpec.glow}, transparent 60%)`;

    this.renderChapterTabs(st);
    this.renderChapterDots(st);
    this.syncIntelSheets();

    // Inline Ascension bar (only for unlocked campaign stages when Ascension >= 1 is unlocked)
    const maxAsc = save.getMaxAscensionUnlocked();
    if (!st.endless && unlocked && maxAsc > 0) {
      this.selectedAscension = Math.max(0, Math.min(maxAsc, this.selectedAscension));
      const asc = this.selectedAscension;
      const ascMods = computeAscensionModifiers(asc);
      this.ascValEl.textContent = String(asc);
      this.ascDescEl.textContent =
        asc === 0
          ? '苦难 0 · 标准难度'
          : `苦难 ${asc} · 金币 ×${ascMods.coinMul.toFixed(2)} · 符石 +${ascMods.repeatableRunestones + stageRunestones(st.id)}`;
      const details = this.slideEls[this.selectedIdx]!.querySelector<HTMLElement>('[data-asc-intel]')!;
      details.hidden = asc === 0;
      details.innerHTML = `<strong>苦难 ${asc} · 累计规则</strong>` +
        ASCENSION_TIERS.slice(0, asc).map((tier) => `${tier.level}. ${tier.desc}`).join('<br>');
      this.ascDecBtn.disabled = asc <= 0;
      this.ascIncBtn.disabled = asc >= maxAsc;
      this.ascRow.style.display = 'flex';
    } else {
      this.ascRow.style.display = 'none';
    }

    // Dynamically refresh active slide's Recommended Power to include current Ascension level
    const activeSlide = this.slideEls[this.selectedIdx];
    const pwrEl = activeSlide?.querySelector<HTMLElement>('[data-power-readout]');
    if (pwrEl) {
      const myPower = save.getPlayerPower();
      const effAsc = st.endless || !unlocked ? 0 : this.selectedAscension;
      const recPower = getRecommendedPower(st.id, effAsc);
      pwrEl.textContent = `战力 ${myPower}/${recPower}`;
      pwrEl.className = myPower >= recPower ? 'pwr-ok' : 'pwr-warn';
    }

    // Resume strip + Start CTA
    const snap = save.getRunSnapshot();
    const ascSuffix = !st.endless && this.selectedAscension > 0 ? ` · 苦难${this.selectedAscension}` : '';
    if (snap) {
      const snapStage = getStageDef(snap.endless ? 0 : snap.stage);
      this.resumeBtn.innerHTML = `<span>${pxIcon('play', 14)} 继续上局 · ${snapStage.shortName} 第 ${snap.wave} 波</span><span class="home-resume-tag">继续</span>`;
      this.resumeBtn.style.display = 'flex';
    } else {
      this.resumeBtn.style.display = 'none';
    }

    if (!unlocked) {
      this.startBtn.disabled = true;
      this.startBtn.classList.remove('primary');
      const reqText = st.endless ? '通关第 10 关解锁无尽' : `通关第 ${Math.max(1, st.id - 1)} 关解锁`;
      this.startBtn.innerHTML = `${pxIcon('lock', 15)} 未解锁 · ${reqText}`;
    } else {
      this.startBtn.disabled = false;
      this.startBtn.classList.add('primary');
      const prefix = snap ? '开始新局' : '开始挑战';
      this.startBtn.innerHTML = `${pxIcon('play', 16)} ${prefix} · ${st.shortName}${ascSuffix}`;
    }

    if (notifyApp) {
      this.handlers.onSelectStage(st.id, st.endless ? 0 : this.selectedAscension);
    }
  }

  show(currentStageId: number, save: SaveManager, currentAscension = 0): void {
    this.saveRef = save;
    this.intelOpenIdx = -1;
    const cur = save.current;
    const power = save.getPlayerPower();

    this.currencyBar.innerHTML = `
      <span class="cur-item">${pxIcon('coin', 15)} ${cur.coins}</span>
      <span class="home-cur-sep">|</span>
      <span class="cur-item">${pxIcon('gem', 15)} ${cur.runestones}</span>
      <span class="home-cur-sep">|</span>
      <span class="cur-item">${pxIcon('sword', 15)} 战力 ${power}</span>
    `;

    const hasGift = save.hasFreeStage1SpellbookGift();
    this.bookBtn.innerHTML = `${pxIcon('book', 18)}<span>法术书</span>${hasGift ? `<span class="gift-dot">${pxIcon('gift', 11)}</span>` : ''}`;

    this.selectedIdx = findStageIndex(currentStageId);
    const maxAsc = save.getMaxAscensionUnlocked();
    this.selectedAscension = Math.max(0, Math.min(maxAsc, currentAscension));

    this.buildCarouselCards(save);
    this.visible = true;
    this.el.classList.add('show');
    this.syncActiveUi(false);

    // Align carousel synchronously after display:flex takes effect, plus 1 rAF settle check
    this.scrollToIndex(this.selectedIdx, false);
    window.requestAnimationFrame(() => {
      if (this.visible) {
        this.scrollToIndex(this.selectedIdx, false);
      }
    });
  }

  hide(): void {
    this.visible = false;
    this.intelOpenIdx = -1;
    if (this.scrollRaf) {
      window.cancelAnimationFrame(this.scrollRaf);
      this.scrollRaf = 0;
    }
    this.el.classList.remove('show');
  }

  dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
  }
}

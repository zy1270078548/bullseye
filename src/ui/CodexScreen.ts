import type { SaveManager } from '../meta/save';
import { getBossDef } from '../data/bosses';
import { BOSS_IDS, getMonsterDef, REGULAR_MONSTER_IDS } from '../data/monsters';
import { getStageDef } from '../data/stages';
import { getMonsterPortraitUrl } from '../render/spriteCache';
import type { Element, MonsterDef, MonsterId } from '../sim/types';
import { pxIcon } from './pixelIcons';

type CodexTab = 'stage' | 'regular' | 'boss';

const ELEMENT_LABEL: Record<Element, string> = {
  arcane: '奥术',
  fire: '火',
  ice: '冰',
  lightning: '雷',
  wind: '风',
  physical: '物',
  light: '光',
};

const TRAIT_SUMMARY: Partial<Record<MonsterId, string>> = {
  slime: '最常见的基础史莱姆，成群结队进攻。',
  big: '体型厚重的肉盾史莱姆，击退抗性更高。',
  bat: '飞行单位，横向正弦摆动前进；仅能被对空技能命中。',
  red: '血量低于 50% 后狂暴，移速 ×1.5。',
  splitter: '死亡时分裂为 2 只半血小史莱姆。',
  archer: '远程单位，在城墙前 260 处停下持续射箭。',
  bomber: '极速贴墙自爆（150 伤）；被击杀时会爆炸重创 70 范围内友军（30% 最大生命）！',
  armor: '厚重铁盔：弹道伤害减少 70%，免疫击退。',
  shaman: '每 3 秒为 150 范围内怪物回复 6% 最大生命。',
  horn: '号角光环：150 范围内所有怪物移速 +30%。',
  ghost: '每 4 秒向前闪现 90，闪现后 0.5 秒半透明且免疫弹道。',
  golem: '极高血量与质量，每 3 秒回复 1% 生命，硬控时长减半。',
  drake: '飞行 + 远程吐冰息，冰免疫、弱火。',
};

function hpRating(hp: number, isBoss: boolean): number {
  if (isBoss) {
    if (hp >= 200000) return 5;
    if (hp >= 160000) return 4;
    if (hp >= 130000) return 3;
    if (hp >= 100000) return 2;
    return 1;
  }
  if (hp >= 1500) return 5;
  if (hp >= 700) return 4;
  if (hp >= 380) return 3;
  if (hp >= 220) return 2;
  return 1;
}

function speedRating(spd: number): number {
  if (spd >= 70) return 5;
  if (spd >= 42) return 4;
  if (spd >= 32) return 3;
  if (spd >= 22) return 2;
  return 1;
}

function renderDots(n: number): string {
  let out = '';
  for (let i = 1; i <= 5; i++) {
    out += `<span class="codex-dot${i <= n ? ' on' : ''}"></span>`;
  }
  return out;
}

function renderResistBadges(def: MonsterDef): string {
  const badges: string[] = [];
  if (def.flying) badges.push('<span class="codex-badge air">飞行</span>');
  if (def.range > 0) badges.push(`<span class="codex-badge ranged">远程 ${def.range}</span>`);
  if (def.id === 'earth_lord') {
    badges.push('<span class="codex-badge imm">拦截弹道</span>');
  } else if (def.projectileReduction && def.projectileReduction > 0) {
    badges.push(
      `<span class="codex-badge res">弹道-${Math.round(def.projectileReduction * 100)}%</span>`,
    );
  }

  if (def.resist) {
    for (const [el, mul] of Object.entries(def.resist)) {
      const label = ELEMENT_LABEL[el as Element] ?? el;
      if (mul === undefined) continue;
      if (mul < 0) badges.push(`<span class="codex-badge heal">${label}·回血</span>`);
      else if (mul === 0) badges.push(`<span class="codex-badge imm">${label}·免</span>`);
      else if (mul < 1) badges.push(`<span class="codex-badge res">${label}·抗</span>`);
      else if (mul > 1) badges.push(`<span class="codex-badge weak">${label}·弱</span>`);
    }
  }
  return badges.join('');
}

/**
 * Monster & Boss Codex overlay (04 §6): accessible from Menu, StageSelect, and PauseOverlay.
 */
export class CodexScreen {
  readonly el: HTMLDivElement;
  private readonly progress: SaveManager;
  private readonly tabsEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly onClose: () => void;

  private activeTab: CodexTab = 'regular';
  private stageFilterId: number | null = null;

  constructor(parent: HTMLElement, progress: SaveManager, onClose: () => void) {
    this.progress = progress;
    this.onClose = onClose;

    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay codex-overlay';
    this.el.style.zIndex = '36';
    this.el.innerHTML = `
      <div class="modal-panel codex-panel">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="close">${pxIcon('back', 14)} 返回</button>
          <div class="sheet-title">怪物图鉴</div>
          <div style="width:68px"></div>
        </div>
        <div class="codex-tabs" data-role="tabs"></div>
        <div class="codex-list" data-role="list"></div>
      </div>
    `;

    this.tabsEl = this.el.querySelector('[data-role="tabs"]') as HTMLDivElement;
    this.listEl = this.el.querySelector('[data-role="list"]') as HTMLDivElement;

    this.el.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.hide();
      this.onClose();
    });

    this.tabsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
      if (!btn) return;
      this.activeTab = btn.dataset.tab as CodexTab;
      this.render();
    });

    parent.appendChild(this.el);
  }

  show(stageFilterId: number | null = null): void {
    this.stageFilterId = stageFilterId;
    this.activeTab = stageFilterId !== null ? 'stage' : 'regular';
    this.render();
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }

  private render(): void {
    const tabs: Array<{ id: CodexTab; label: string }> = [];
    if (this.stageFilterId !== null) {
      tabs.push({ id: 'stage', label: '本关阵容' });
    }
    tabs.push({ id: 'regular', label: `普通怪物 (${REGULAR_MONSTER_IDS.length})` });
    tabs.push({ id: 'boss', label: `Boss (${BOSS_IDS.length})` });

    this.tabsEl.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" class="codex-tab${t.id === this.activeTab ? ' active' : ''}" data-tab="${t.id}">${t.label}</button>`,
      )
      .join('');

    let ids: MonsterId[] = [];
    if (this.activeTab === 'stage' && this.stageFilterId !== null) {
      const st = getStageDef(this.stageFilterId);
      const seen = new Set<MonsterId>();
      if (!st.endless) {
        ids.push(st.bossId);
        seen.add(st.bossId);
        if (st.boss2Id && !seen.has(st.boss2Id)) {
          ids.push(st.boss2Id);
          seen.add(st.boss2Id);
        }
      } else {
        for (const b of BOSS_IDS) {
          ids.push(b);
          seen.add(b);
        }
      }
      for (const entry of st.monsterPool) {
        if (!seen.has(entry.id)) {
          ids.push(entry.id);
          seen.add(entry.id);
        }
      }
    } else if (this.activeTab === 'boss') {
      ids = [...BOSS_IDS];
    } else {
      ids = [...REGULAR_MONSTER_IDS];
    }

    this.listEl.innerHTML = ids.map((id) => this.renderEntry(id)).join('');
  }

  private renderEntry(id: MonsterId): string {
    const def = getMonsterDef(id);
    const bossDef = getBossDef(id);
    const isBoss = Boolean(bossDef || def.rank === 'boss');
    const seen = this.progress.isMonsterSeen(id);

    if (!seen) {
      return `
        <div class="codex-card locked">
          <div class="codex-portrait-box">?</div>
          <div class="codex-info">
            <div class="codex-name">？？？</div>
            <div class="codex-desc">遭遇该怪物后解锁图鉴条目。</div>
          </div>
        </div>
      `;
    }

    const portrait = getMonsterPortraitUrl(id, isBoss);
    const hpLvl = hpRating(def.hp, isBoss);
    const spdLvl = speedRating(def.speed);
    const badges = renderResistBadges(def);
    const summary = bossDef ? bossDef.tip : (TRAIT_SUMMARY[id] ?? '');

    return `
      <div class="codex-card${isBoss ? ' boss' : ''}">
        <div class="codex-portrait-box">
          <img src="${portrait}" alt="${def.name}" />
        </div>
        <div class="codex-info">
          <div class="codex-head">
            <span class="codex-name">${isBoss ? `${pxIcon('crown', 14)} ` : ''}${def.name}</span>
            <span class="codex-hp-num">基础HP ${def.hp}</span>
          </div>
          <div class="codex-bars">
            <div class="codex-bar-item"><span>生命</span>${renderDots(hpLvl)}</div>
            <div class="codex-bar-item"><span>速度</span>${renderDots(spdLvl)}</div>
          </div>
          ${badges ? `<div class="codex-badges">${badges}</div>` : ''}
          <div class="codex-desc">${isBoss ? `<strong>克制思路：</strong>${summary}` : summary}</div>
        </div>
      </div>
    `;
  }
}

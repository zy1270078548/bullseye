import { getSkillDef } from '../data/skills';
import { MAX_CAMPAIGN_STAGE } from '../data/stages';
import {
  GEM_RARITY_META,
  getGemDef,
  type RunRewardBreakdown,
} from '../data/upgrades';
import type { SkillId, WorldReadonlyView } from '../sim/types';
import { pxIcon } from './pixelIcons';

export interface ResultOverlayHandlers {
  onNextStage: () => void;
  onRetry: () => void;
  onMenu: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m < 10 ? '0' : ''}${m}:${r < 10 ? '0' : ''}${r}`;
}

function formatDmg(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return String(Math.round(n));
}

export class ResultOverlay {
  readonly el: HTMLDivElement;
  private readonly titleSpan: HTMLSpanElement;
  private readonly starsEl: HTMLDivElement;
  private readonly rewardEl: HTMLDivElement;
  private readonly statsEl: HTMLDivElement;
  private readonly chartEl: HTMLDivElement;
  private readonly nextBtn: HTMLButtonElement;

  constructor(parent: HTMLElement, handlers: ResultOverlayHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.innerHTML = `
      <div class="modal-panel result-panel">
        <div class="ink-title small"><span data-role="title">守城成功</span></div>
        <div class="stars-row" data-role="stars"></div>
        <div class="result-scroll">
          <div class="reward-box" data-role="reward"></div>
          <div class="stat-grid" data-role="stats"></div>
          <div class="dmg-chart" data-role="chart"></div>
        </div>
        <div class="modal-btns result-btns">
          <button type="button" class="btn primary" data-action="next" style="display:none">下一关</button>
          <div class="result-btn-row">
            <button type="button" class="btn small primary" data-action="retry">${pxIcon('retry', 14)} 再来一次</button>
            <button type="button" class="btn small" data-action="menu">${pxIcon('home', 14)} 主菜单</button>
          </div>
        </div>
      </div>
    `;

    this.titleSpan = this.el.querySelector('[data-role="title"]') as HTMLSpanElement;
    this.starsEl = this.el.querySelector('[data-role="stars"]') as HTMLDivElement;
    this.rewardEl = this.el.querySelector('[data-role="reward"]') as HTMLDivElement;
    this.statsEl = this.el.querySelector('[data-role="stats"]') as HTMLDivElement;
    this.chartEl = this.el.querySelector('[data-role="chart"]') as HTMLDivElement;
    this.nextBtn = this.el.querySelector('[data-action="next"]') as HTMLButtonElement;

    this.nextBtn.addEventListener('click', handlers.onNextStage);
    this.el.querySelector('[data-action="retry"]')?.addEventListener('click', handlers.onRetry);
    this.el.querySelector('[data-action="menu"]')?.addEventListener('click', handlers.onMenu);

    parent.appendChild(this.el);
  }

  show(
    world: WorldReadonlyView,
    won: boolean,
    stars: number,
    endlessBestWave = 0,
    reward?: RunRewardBreakdown,
  ): void {
    const isEndless = Boolean(world.stage.endless);
    const ascSuffix = !isEndless && world.ascension > 0 ? ` · 苦难${world.ascension}` : '';
    this.titleSpan.textContent = isEndless
      ? '无尽结算'
      : won
        ? `守城成功${ascSuffix}`
        : `城墙失守${ascSuffix}`;

    this.starsEl.innerHTML =
      !isEndless && won
        ? [1, 2, 3].map((i) => pxIcon(i <= stars ? 'star' : 'star_off', 26)).join('')
        : isEndless
          ? `<span class="endless-best-label">历史最高：第 ${Math.max(endlessBestWave, world.wave.current)} 波</span>`
          : '';

    if (reward) {
      const notes: string[] = [];
      if (reward.unlockedSkills.length > 0) {
        const names = reward.unlockedSkills.map((id) => getSkillDef(id)?.name ?? id).join('、');
        notes.push(`${pxIcon('sparkle', 13)} 新解锁技能：${names}`);
      }
      if (reward.stage1FreeGift) {
        notes.push(`${pxIcon('gift', 13)} 首通第 1 关赠礼：前往「法术书」免费升 1 本至 Lv.2`);
      }
      if (reward.unlockedGemSlot) {
        notes.push(`${pxIcon('gem', 13)} 解锁 1 个新宝石槽`);
      }
      if (reward.gemDrops && reward.gemDrops.length > 0) {
        const dropText = reward.gemDrops
          .map((d) => {
            const gName = getGemDef(d.id)?.name ?? d.id;
            const rMeta = GEM_RARITY_META[d.rarity];
            return `[${rMeta.label}]${gName}`;
          })
          .join('、');
        notes.push(`${pxIcon('gem', 13)} 掉落宝石：${dropText}`);
      }
      this.rewardEl.style.display = 'flex';
      this.rewardEl.innerHTML = `
        <div class="reward-main">
          <span class="cur-item">${pxIcon('coin', 15)} +${reward.coins} 金币${reward.firstClearDouble ? ' <em class="first-clear-pill">首通×2</em>' : ''}</span>
          ${reward.runestones > 0 ? `<span class="cur-item">${pxIcon('gem', 15)} +${reward.runestones} 符石</span>` : ''}
        </div>
        ${notes.map((n) => `<div class="reward-note">${n}</div>`).join('')}
      `;
    } else {
      this.rewardEl.style.display = 'none';
    }

    const hasNext = won && !isEndless && world.stage.id >= 1 && world.stage.id < MAX_CAMPAIGN_STAGE;
    this.nextBtn.style.display = hasNext ? 'inline-flex' : 'none';
    const retryBtn = this.el.querySelector('[data-action="retry"]') as HTMLButtonElement | null;
    if (retryBtn) {
      retryBtn.classList.toggle('primary', !hasNext);
    }
    if (hasNext) {
      this.nextBtn.innerHTML = `${pxIcon('play', 15)} 挑战第 ${world.stage.id + 1} 关`;
    }

    const wallPct = world.wall.max > 0 ? Math.round((world.wall.hp / world.wall.max) * 100) : 0;
    const waveStr = isEndless
      ? `无尽 第${world.wave.current}波`
      : `${world.wave.current}/${world.wave.total}`;

    this.statsEl.innerHTML = `
      <div class="stat-cell"><span>到达波次</span><strong>${waveStr}</strong></div>
      <div class="stat-cell"><span>击杀数量</span><strong>${world.stats.kills}</strong></div>
      <div class="stat-cell"><span>本局用时</span><strong>${formatTime(world.time)}</strong></div>
      <div class="stat-cell"><span>等级 / 城墙</span><strong>Lv.${world.progression.level} · ${wallPct}%</strong></div>
    `;

    const entries: Array<{ id: SkillId; name: string; dmg: number }> = [];
    let totalDmg = 0;
    for (const [k, v] of Object.entries(world.stats.damageBySkill)) {
      const dmg = v ?? 0;
      if (dmg <= 0) continue;
      const id = k as SkillId;
      totalDmg += dmg;
      entries.push({ id, name: getSkillDef(id)?.name ?? id, dmg });
    }
    entries.sort((a, b) => b.dmg - a.dmg);

    if (entries.length === 0) {
      this.chartEl.innerHTML = '<div class="dmg-chart-title">技能伤害占比 · 暂无伤害记录</div>';
    } else {
      const rows = entries
        .map((e) => {
          const pct = totalDmg > 0 ? Math.round((e.dmg / totalDmg) * 100) : 0;
          return `
            <div class="dmg-bar-row">
              <div class="dmg-bar-head">
                <span>${e.name}</span>
                <span>${formatDmg(e.dmg)} (${pct}%)</span>
              </div>
              <div class="dmg-bar-track">
                <div class="dmg-bar-fill" style="width:${pct}%"></div>
              </div>
            </div>
          `;
        })
        .join('');
      this.chartEl.innerHTML = `<div class="dmg-chart-title">技能伤害占比</div>${rows}`;
    }

    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

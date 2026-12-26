import type { BattleController } from '../app/BattleController';
import { BOSS_IDS, getMonsterDef, REGULAR_MONSTER_IDS } from '../data/monsters';
import { ALL_SKILLS, getSkillDef } from '../data/skills';
import type { MonsterId, SkillId } from '../sim/types';
import {
  cheatAddTalent,
  cheatClearMonsters,
  cheatEquipEvolvedSkill,
  cheatHealWall,
  cheatJumpWave,
  cheatLearnSkill,
  cheatSkipWave,
  cheatSpawn,
  cheatStressTest,
  cheatTriggerLevelUp,
} from './cheats';

export function isDebugEnabled(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

/**
 * Mobile-friendly `?debug=1` developer overlay showing live FPS, sim step ms,
 * entity counts, and quick controls for all 14 skills, 13 monsters, 6 Bosses, waves, godMode, 3x speed.
 */
export class DebugPanel {
  readonly el: HTMLDivElement;
  private readonly pillBtn: HTMLButtonElement;
  private readonly drawer: HTMLDivElement;
  private readonly skillSel: HTMLSelectElement;
  private readonly talentSel: HTMLSelectElement;
  private readonly monsterSel: HTMLSelectElement;
  private readonly bossSel: HTMLSelectElement;
  private readonly godBtn: HTMLButtonElement;
  private readonly mobGodBtn: HTMLButtonElement;
  private readonly speed3Btn: HTMLButtonElement;

  private battle: BattleController | null = null;
  private getQualityLabel: () => string = () => '高';
  private onGrantMeta?: () => void;
  private onUnlockAllMeta?: () => void;
  private onOpenSoundboard?: () => void;
  private open = false;
  private lastRefreshMs = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'debug-root';
    this.el.innerHTML = `
      <button type="button" class="debug-pill" data-role="pill">DBG</button>
      <div class="debug-drawer" data-role="drawer">
        <div class="debug-sec-title">局外养成 & 音效调试</div>
        <div class="debug-row">
          <button type="button" class="debug-btn" data-act="grant_meta">+1万金/+20石</button>
          <button type="button" class="debug-btn" data-act="unlock_all">全解锁/满书</button>
          <button type="button" class="debug-btn" data-act="sfx_board">音效试听台</button>
        </div>

        <div class="debug-sec-title">技能与进化测试</div>
        <div class="debug-row">
          <select class="debug-select" data-role="skill"></select>
          <button type="button" class="debug-btn" data-act="learn">+学习</button>
          <select class="debug-select" aria-label="进化路线" data-role="route"><option value="0">A</option><option value="1">B</option></select>
          <button type="button" class="debug-btn" data-act="evo_solo">★单测进化</button>
          <button type="button" class="debug-btn" data-act="evo_add">+加进化</button>
        </div>
        <div class="debug-row">
          <select class="debug-select" data-role="talent"></select>
          <button type="button" class="debug-btn" data-act="talent">+1词条</button>
        </div>

        <div class="debug-sec-title">刷怪 (13种常规怪 + 精英)</div>
        <div class="debug-row">
          <select class="debug-select" data-role="monster"></select>
          <button type="button" class="debug-btn" data-act="sp_m1">+1</button>
          <button type="button" class="debug-btn" data-act="sp_m5">+5</button>
          <button type="button" class="debug-btn" data-act="sp_elite">+精英</button>
        </div>

        <div class="debug-sec-title">刷 Boss (全部 6 个)</div>
        <div class="debug-row">
          <select class="debug-select" data-role="boss"></select>
          <button type="button" class="debug-btn" data-act="sp_boss">+Boss</button>
        </div>

        <div class="debug-sec-title">波次 / 升级 / 状态</div>
        <div class="debug-row">
          <button type="button" class="debug-btn" data-act="lvlup">立即升级</button>
          <button type="button" class="debug-btn" data-act="next_wave">跳波</button>
          <button type="button" class="debug-btn" data-act="w5">第5波</button>
          <button type="button" class="debug-btn" data-act="w10">第10波</button>
          <button type="button" class="debug-btn" data-act="w20">第20波</button>
        </div>
        <div class="debug-row">
          <button type="button" class="debug-btn" data-act="god">城墙无敌:关</button>
          <button type="button" class="debug-btn" data-act="mob_god">怪无敌:关</button>
          <button type="button" class="debug-btn" data-act="spd3">3×加速</button>
          <button type="button" class="debug-btn" data-act="heal">满血</button>
          <button type="button" class="debug-btn" data-act="clear">清怪</button>
          <button type="button" class="debug-btn" data-act="stress">300怪压测</button>
        </div>
      </div>
    `;

    this.pillBtn = this.el.querySelector('[data-role="pill"]') as HTMLButtonElement;
    this.drawer = this.el.querySelector('[data-role="drawer"]') as HTMLDivElement;
    this.skillSel = this.el.querySelector('[data-role="skill"]') as HTMLSelectElement;
    this.talentSel = this.el.querySelector('[data-role="talent"]') as HTMLSelectElement;
    this.monsterSel = this.el.querySelector('[data-role="monster"]') as HTMLSelectElement;
    this.bossSel = this.el.querySelector('[data-role="boss"]') as HTMLSelectElement;
    this.godBtn = this.el.querySelector('[data-act="god"]') as HTMLButtonElement;
    this.mobGodBtn = this.el.querySelector('[data-act="mob_god"]') as HTMLButtonElement;
    this.speed3Btn = this.el.querySelector('[data-act="spd3"]') as HTMLButtonElement;

    for (const s of ALL_SKILLS) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      this.skillSel.appendChild(opt);
    }
    this.populateTalents();
    this.skillSel.addEventListener('change', () => this.populateTalents());

    for (const mid of REGULAR_MONSTER_IDS) {
      const opt = document.createElement('option');
      opt.value = mid;
      opt.textContent = getMonsterDef(mid).name;
      this.monsterSel.appendChild(opt);
    }
    for (const bid of BOSS_IDS) {
      const opt = document.createElement('option');
      opt.value = bid;
      opt.textContent = getMonsterDef(bid).name;
      this.bossSel.appendChild(opt);
    }

    this.pillBtn.addEventListener('click', () => {
      this.open = !this.open;
      this.drawer.classList.toggle('open', this.open);
    });

    this.drawer.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'grant_meta') {
        this.onGrantMeta?.();
        return;
      }
      if (act === 'unlock_all') {
        this.onUnlockAllMeta?.();
        if (this.battle) this.battle.world.devUnlockAll = true;
        return;
      }
      if (act === 'sfx_board') {
        this.onOpenSoundboard?.();
        return;
      }
      if (!this.battle) return;
      const w = this.battle.world;
      const sid = this.skillSel.value as SkillId;
      const tid = this.talentSel.value;
      const route = this.el.querySelector<HTMLSelectElement>('[data-role="route"]')!.selectedIndex === 0 ? 0 : 1;
      const mid = this.monsterSel.value as MonsterId;
      const bid = this.bossSel.value as MonsterId;

      if (act === 'learn') cheatLearnSkill(w, sid);
      else if (act === 'evo_solo') cheatEquipEvolvedSkill(w, sid, true, route);
      else if (act === 'evo_add') cheatEquipEvolvedSkill(w, sid, false, route);
      else if (act === 'talent') cheatAddTalent(w, sid, tid);
      else if (act === 'sp_m1') cheatSpawn(w, mid, 1);
      else if (act === 'sp_m5') cheatSpawn(w, mid, 5);
      else if (act === 'sp_elite') cheatSpawn(w, mid, 1, { elite: true });
      else if (act === 'sp_boss') cheatSpawn(w, bid, 1, { boss: true });
      else if (act === 'lvlup') cheatTriggerLevelUp(w);
      else if (act === 'next_wave') cheatSkipWave(w);
      else if (act === 'w5') cheatJumpWave(w, 5);
      else if (act === 'w10') cheatJumpWave(w, 10);
      else if (act === 'w20') cheatJumpWave(w, 20);
      else if (act === 'heal') cheatHealWall(w);
      else if (act === 'clear') cheatClearMonsters(w);
      else if (act === 'stress') {
        cheatStressTest(w);
        this.syncToggleButtons();
      } else if (act === 'god') {
        w.setGodMode(!w.godMode);
        this.syncToggleButtons();
      } else if (act === 'mob_god') {
        w.setMonsterGodMode(!w.monsterGodMode);
        this.syncToggleButtons();
      } else if (act === 'spd3') {
        this.battle.setSpeed(this.battle.speed === 3 ? 1 : 3);
        this.syncToggleButtons();
      }
    });

    parent.appendChild(this.el);
  }

  setBattle(battle: BattleController | null): void {
    this.battle = battle;
    this.syncToggleButtons();
  }

  setQualityLabelProvider(fn: () => string): void {
    this.getQualityLabel = fn;
  }

  setMetaCallbacks(
    onGrantMeta: () => void,
    onUnlockAllMeta: () => void,
    onOpenSoundboard?: () => void,
  ): void {
    this.onGrantMeta = onGrantMeta;
    this.onUnlockAllMeta = onUnlockAllMeta;
    this.onOpenSoundboard = onOpenSoundboard;
  }

  update(nowMs: number): void {
    if (nowMs - this.lastRefreshMs < 250) return;
    this.lastRefreshMs = nowMs;

    if (!this.battle) {
      this.pillBtn.textContent = 'DBG · 菜单';
      return;
    }

    const { fps, simStepMs } = this.battle.perf;
    const w = this.battle.world;
    this.pillBtn.textContent = `${fps}fps | ${simStepMs.toFixed(2)}ms | ${w.monsters.length}怪/${w.projectiles.length}弹 | ${this.getQualityLabel()}`;
    this.syncToggleButtons();
  }

  private populateTalents(): void {
    const def = getSkillDef(this.skillSel.value as SkillId);
    this.talentSel.innerHTML = '';
    if (!def) return;
    for (const t of def.talents) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.name} (T${t.tier})`;
      this.talentSel.appendChild(opt);
    }
  }

  private syncToggleButtons(): void {
    const god = this.battle?.world.godMode ?? false;
    this.godBtn.textContent = god ? '城墙无敌:开' : '城墙无敌:关';
    this.godBtn.classList.toggle('active', god);

    const mobGod = this.battle?.world.monsterGodMode ?? false;
    this.mobGodBtn.textContent = mobGod ? '怪无敌:开' : '怪无敌:关';
    this.mobGodBtn.classList.toggle('active', mobGod);

    const spd3 = this.battle?.speed === 3;
    this.speed3Btn.classList.toggle('active', spd3);
  }
}

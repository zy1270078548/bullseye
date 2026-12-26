import { PLAYER_BASE } from '../data/balance';
import { evolutionPaths } from '../data/evolutions';
import { FUSIONS } from '../data/fusions';
import { getSkillDef } from '../data/skills';
import type {
  Offer,
  SkillDef,
  SkillId,
  SkillInstanceView,
  TalentDef,
  WorldReadonlyView,
} from '../sim/types';
import type { PixelIconName } from './pixelIcons';

type RouteLabel = [role: string, icon: PixelIconName];
export const ROUTE_LABELS: Record<SkillId, [RouteLabel, RouteLabel]> = {
  missile: [
    ['密集弹幕', 'sparkle'],
    ['贯穿重击', 'target'],
  ],
  fireball: [
    ['穿透连爆', 'bolt'],
    ['持续灼烧', 'flame'],
  ],
  ice: [
    ['多列冻结', 'wing'],
    ['叠冰引爆', 'sparkle'],
  ],
  thunder: [
    ['精英猎杀', 'target'],
    ['雷区拦截', 'bolt'],
  ],
  log: [
    ['往返清线', 'retry'],
    ['近墙防守', 'shield'],
  ],
  pulse: [
    ['全屏斩击', 'sword'],
    ['叠加易伤', 'flame'],
  ],
  focus: [
    ['单体蓄能', 'target'],
    ['连续转火', 'bolt'],
  ],
  nova: [
    ['深度冻结', 'star'],
    ['持续减速', 'clock'],
  ],
  chain: [
    ['分叉扩散', 'sparkle'],
    ['回流集火', 'retry'],
  ],
  meteor: [
    ['密集轰炸', 'flame'],
    ['中心重击', 'ground'],
  ],
  tornado: [
    ['分裂游走', 'wing'],
    ['定点控场', 'target'],
  ],
  grenade: [
    ['延时爆破', 'clock'],
    ['近墙设伏', 'shield'],
  ],
  hurricane: [
    ['侧翼清场', 'wing'],
    ['回旋穿透', 'retry'],
  ],
  ball: [
    ['聚怪引爆', 'target'],
    ['电网封锁', 'bolt'],
  ],
};

// Each route shares its prerequisite chain. List prerequisites before their dependants.
export function prerequisites(def: SkillDef): TalentDef[] {
  const ordered = new Set<TalentDef>();
  function collect(t: TalentDef) {
    for (const id of t.requires?.talents ?? []) {
      const step = def.talents.find((item) => item.id === id)!;
      collect(step);
      ordered.add(step);
    }
  }
  collect(evolutionPaths(def)[0]!);
  return [...ordered];
}

export function routeHint(world: WorldReadonlyView, s: SkillInstanceView): string {
  const paths = evolutionPaths(s.def);
  const chosen = paths.find((t) => s.talents.has(t.id));
  if (chosen) return `已进化 · ${chosen.name}`;
  const tier = paths[0]!.tier;
  if (!world.devUnlockAll && (world.spellbookLevel.get(s.id) ?? 1) < tier) {
    return `法术书升至 Lv.${tier} 后可进化`;
  }
  const missing = prerequisites(s.def).filter((t) => !s.talents.has(t.id));
  return missing.length
    ? `进化还缺 · ${missing.map((t) => t.name).join('、')}`
    : '条件已齐 · 等待进化卡';
}

export function fusionHints(world: WorldReadonlyView, s: SkillInstanceView): string[] {
  const lines: string[] = [];
  for (const f of FUSIONS) {
    if (!f.skills.includes(s.id) || world.fusions.has(f.id)) continue;
    const otherId = f.skills.find((id) => id !== s.id)!;
    const other = world.skills.find((item) => item.id === otherId);
    const def = getSkillDef(otherId)!;
    const steps: string[] = [];
    const locked = !world.devUnlockAll && !world.unlockedSkills.has(otherId);
    const full = world.skills.length === PLAYER_BASE.maxSkills;
    if (!other) {
      if (locked) {
        steps.push(`通关第 ${def.unlockStage} 关解锁${def.name}`);
      } else if (full) {
        steps.push(`下局留一个技能槽给${def.name}`);
      } else steps.push(`学习${def.name}`);
    }
    if (other || (!locked && !full)) {
      if (s.totalTalents < f.minTalentsEach) steps.push(`强化${s.def.name}`);
      if ((other?.totalTalents ?? 0) < f.minTalentsEach) steps.push(`强化${def.name}`);
    }
    lines.push(`${f.name} · ${steps.join('、') || '条件已齐，等待融合卡'}`);
  }
  return lines;
}

export function cardHint(world: WorldReadonlyView, offer: Offer): string {
  if (offer.kind !== 'learn' && offer.kind !== 'talent') return '';
  const id = offer.skillId;
  if (offer.kind === 'learn') {
    if (getSkillDef(id)!.canHitAir && !world.skills.some((s) => s.def.canHitAir)) return '补齐对空';
    const bosses = [world.stage.bossId, world.stage.boss2Id];
    if (
      !world.stage.endless &&
      bosses.includes('earth_lord') &&
      (id === 'pulse' || id === 'focus' || id === 'hurricane')
    )
      return '绕过岩甲';
    if (
      !world.stage.endless &&
      bosses.includes('ice_knight') &&
      (id === 'thunder' || id === 'pulse' || id === 'focus' || id === 'hurricane')
    )
      return '迎击冰骑';
  }
  if (offer.kind === 'learn' && world.stageId === 1 && world.wave.current <= 4) {
    if (id === 'ice') return '减速并对空';
    if (id === 'fireball') return '清理怪群';
    if (id === 'thunder') return '对空爆发';
    if (id === 'log') return '推退地面怪';
  }
  const inst = world.skills.find((s) => s.id === id);
  for (const f of FUSIONS) {
    if (!f.skills.includes(id) || world.fusions.has(f.id)) continue;
    const partner = world.skills.find((s) => s.id !== id && f.skills.includes(s.id));
    if (partner && offer.kind === 'learn') return `可与${partner.def.name}融合`;
    if (partner && inst && !inst.totalTalents && offer.kind === 'talent') {
      return partner.totalTalents ? `可解锁${f.name}` : '融合前置';
    }
  }
  if (
    inst &&
    offer.kind === 'talent' &&
    !inst.evolved &&
    !inst.talents.has(offer.talentId) &&
    (world.devUnlockAll ||
      (world.spellbookLevel.get(id) ?? 1) >= evolutionPaths(inst.def)[0]!.tier) &&
    prerequisites(inst.def).some((t) => t.id === offer.talentId)
  )
    return '进化前置';
  return '';
}

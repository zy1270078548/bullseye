import { CHAPTERS } from './stages';
import { SPELLBOOK_MAX_LEVEL } from './upgrades';

export interface AchievementSnapshot {
  clearedStage: number;
  maxStars: number;
  totalStars: number;
  bestAscension: number;
  endlessBest: number;
  totalKills: number;
  totalWins: number;
  seenMonsterCount: number;
  maxSpellbookLevel: number;
  ownedGemCount: number;
  playerPower: number;
  unlockedIds: ReadonlySet<string>;
  hasEvolvedInRun?: boolean;
}

export interface AchievementDef {
  id: string;
  icon: string;
  name: string;
  desc: string;
  rewardCoins: number;
  rewardRunestones: number;
  check: (s: AchievementSnapshot) => boolean;
}

// Keep previous IDs so imported saves retain their already-claimed milestones.
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'first_win',
    icon: 'trophy',
    name: '初露锋芒',
    desc: '首次通关任意战役关卡',
    rewardCoins: 200,
    rewardRunestones: 0,
    check: (s) => s.clearedStage >= 1 || s.totalWins >= 1,
  },
  {
    id: 'three_star',
    icon: 'star',
    name: '铜墙铁壁',
    desc: '任意战役通关时，城墙剩余耐久至少 70%，获得 3 星',
    rewardCoins: 300,
    rewardRunestones: 1,
    check: (s) => s.maxStars >= 3,
  },
  {
    id: 'first_evo',
    icon: 'spark',
    name: '流派觉醒',
    desc: '单局内成功完成任意 1 个技能进化',
    rewardCoins: 250,
    rewardRunestones: 1,
    check: (s) => Boolean(s.hasEvolvedInRun),
  },
  {
    id: 'clear_5',
    icon: 'frost',
    name: '极寒远征',
    desc: '击败冰晶骑士，通关第 5 关 · 极寒雪原',
    rewardCoins: 500,
    rewardRunestones: 2,
    check: (s) => s.clearedStage >= 5,
  },
  {
    id: 'clear_10',
    icon: 'crown',
    name: '前哨守卫',
    desc: '通关第 10 关 · 暗影前哨，解锁无尽模式',
    rewardCoins: 1000,
    rewardRunestones: 5,
    check: (s) => s.clearedStage >= 10,
  },
  {
    id: 'endless_20',
    icon: 'endless',
    name: '永夜守望',
    desc: '无尽模式推进至第 20 波或更高',
    rewardCoins: 800,
    rewardRunestones: 3,
    check: (s) => s.endlessBest >= 20,
  },
  {
    id: 'kills_500',
    icon: 'skull',
    name: '百战法师',
    desc: '累计击杀 500 只怪物',
    rewardCoins: 300,
    rewardRunestones: 0,
    check: (s) => s.totalKills >= 500,
  },
  {
    id: 'kills_3000',
    icon: 'flame',
    name: '千斩大魔导',
    desc: '累计击杀 3000 只怪物',
    rewardCoins: 800,
    rewardRunestones: 2,
    check: (s) => s.totalKills >= 3000,
  },
  {
    id: 'spellbook_max',
    icon: 'book',
    name: '奥秘典籍',
    desc: '任意一本法术书达到 Lv.5，开放全部词条阶位',
    rewardCoins: 400,
    rewardRunestones: 2,
    check: (s) => s.maxSpellbookLevel >= 5,
  },
  {
    id: 'gem_collector',
    icon: 'gem',
    name: '符文匠人',
    desc: '解锁至少 3 颗宝石',
    rewardCoins: 400,
    rewardRunestones: 2,
    check: (s) => s.ownedGemCount >= 3,
  },
  {
    id: 'codex_half',
    icon: 'codex',
    name: '怪物学者',
    desc: '在怪物图鉴中记录至少 10 种怪物',
    rewardCoins: 300,
    rewardRunestones: 1,
    check: (s) => s.seenMonsterCount >= 10,
  },
  {
    id: 'power_50',
    icon: 'sword',
    name: '魔导宗师',
    desc: '局外综合战力达到 50 或以上',
    rewardCoins: 600,
    rewardRunestones: 2,
    check: (s) => s.playerPower >= 50,
  },
  ...CHAPTERS.map((chapter) => ({
    id: `chapter_${chapter.id}`,
    icon: 'crown',
    name: chapter.name,
    desc: `完成第 ${chapter.stageEnd} 关，通关本章`,
    rewardCoins: 500 * chapter.id,
    rewardRunestones: chapter.id + 1,
    check: (s: AchievementSnapshot) => s.clearedStage >= chapter.stageEnd,
  })),
  {
    id: 'spellbook_15',
    icon: 'book',
    name: '法术精通',
    desc: `任意一本法术书升至满级 Lv.${SPELLBOOK_MAX_LEVEL}`,
    rewardCoins: 1800,
    rewardRunestones: 4,
    check: (s) => s.maxSpellbookLevel >= SPELLBOOK_MAX_LEVEL,
  },
  ...[30, 60, 90].map((stars, i) => ({
    id: `stars_${stars}`,
    icon: 'star',
    name: ['群星初现', '星光连缀', '星穹圆满'][i]!,
    desc: `战役累计获得 ${stars} 星，每关取最高星级`,
    rewardCoins: stars * 30,
    rewardRunestones: stars / 10,
    check: (s: AchievementSnapshot) => s.totalStars >= stars,
  })),
  ...[1, 5, 10].map((tier, i) => ({
    id: `ascension_${tier}`,
    icon: 'flame',
    name: ['踏入苦难', '试炼过半', '深渊极限'][i]!,
    desc: `在苦难 ${tier} 或更高难度通关任意战役`,
    rewardCoins: 400 * tier,
    rewardRunestones: tier,
    check: (s: AchievementSnapshot) => s.bestAscension >= tier,
  })),
  ...[40, 60, 100].map((wave, i) => ({
    id: `endless_${wave}`,
    icon: 'endless',
    name: ['夜幕防线', '长夜不息', '百波不倒'][i]!,
    desc: `无尽模式推进至第 ${wave} 波或更高`,
    rewardCoins: 40 * wave,
    rewardRunestones: wave / 10,
    check: (s: AchievementSnapshot) => s.endlessBest >= wave,
  })),
];

export function evaluateNewAchievements(snapshot: AchievementSnapshot): AchievementDef[] {
  const newlyUnlocked: AchievementDef[] = [];
  for (let i = 0; i < ACHIEVEMENTS.length; i++) {
    const def = ACHIEVEMENTS[i]!;
    if (snapshot.unlockedIds.has(def.id)) continue;
    if (def.check(snapshot)) {
      newlyUnlocked.push(def);
    }
  }
  return newlyUnlocked;
}

export function formatAchievementReward(def: AchievementDef): string {
  const parts: string[] = [];
  if (def.rewardCoins > 0) parts.push(`+${def.rewardCoins} 金币`);
  if (def.rewardRunestones > 0) parts.push(`+${def.rewardRunestones} 符石`);
  return parts.join(' ');
}

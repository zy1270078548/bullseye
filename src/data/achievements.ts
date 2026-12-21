export interface AchievementSnapshot {
  clearedStage: number;
  maxStars: number;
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

/**
 * 12 gameplay & meta-progression achievements (M6-3).
 */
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
    desc: '任意关卡以满血城墙达成 3 星通关',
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
    name: '深渊征服者',
    desc: '击败深渊双王，通关第 10 关 · 深渊王座',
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
    desc: '将任意一本法术书升级至满级 Lv.5',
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

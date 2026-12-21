import { writeFileSync } from 'node:fs';
import { ALL_SKILLS, getSkillDef } from '../src/data/skills';
import { MAX_CAMPAIGN_STAGE } from '../src/data/stages';
import {
  GEMS,
  getMetaTalentDef,
  getSpellbookUpgradeCost,
  INITIAL_UNLOCKED_SKILLS,
  META_TALENTS,
  STAGE_UNLOCK_SKILLS,
} from '../src/data/upgrades';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import type { GemId, MetaTalentId, Offer, SkillId, WorldMetaLoadout } from '../src/sim/types';

type Policy =
  | 'random'
  | 'greedy'
  | 'all-builds'
  | 'build:arcane'
  | 'build:ice'
  | 'build:thunder'
  | 'build:wind'
  | 'build:fire'
  | 'build:laser';

type MetaMode = 'none' | 'stage' | 'max';
type OutputFormat = 'text' | 'md' | 'csv';

interface BuildPreset {
  name: string;
  skills: readonly SkillId[];
  gems: readonly GemId[];
}

const BUILD_PRESETS: Record<string, BuildPreset> = {
  arcane: {
    name: '奥弹流',
    skills: ['missile', 'fireball', 'ice', 'focus'],
    gems: ['first_strike', 'last_stand', 'multicast_gem'],
  },
  ice: {
    name: '冰控流',
    skills: ['missile', 'ice', 'nova', 'log', 'tornado'],
    gems: ['frost_heart', 'winter', 'last_stand'],
  },
  thunder: {
    name: '雷电流',
    skills: ['missile', 'thunder', 'chain', 'tornado'],
    gems: ['thunder_resonance', 'last_stand', 'first_strike'],
  },
  wind: {
    name: '双风流',
    skills: ['missile', 'tornado', 'hurricane', 'nova'],
    gems: ['volt_cloak', 'last_stand', 'first_strike'],
  },
  fire: {
    name: '火焰流',
    skills: ['missile', 'fireball', 'meteor', 'log', 'grenade'],
    gems: ['ember', 'last_stand', 'first_strike'],
  },
  laser: {
    name: '激光流',
    skills: ['pulse', 'focus', 'missile'],
    gems: ['last_stand', 'first_strike', 'fortress'],
  },
};

const ALL_BUILD_POLICIES: readonly Policy[] = [
  'build:arcane',
  'build:ice',
  'build:thunder',
  'build:wind',
  'build:fire',
  'build:laser',
];

interface CliOpts {
  stages: number[];
  seeds: number;
  policy: Policy;
  meta: MetaMode;
  ascension: number;
  metaSim: boolean;
  metaMaxStage: number;
  format: OutputFormat;
  outPath: string | null;
}

function parseStageRange(raw: string): number[] {
  if (raw === 'all') {
    const list: number[] = [];
    for (let s = 1; s <= MAX_CAMPAIGN_STAGE; s++) list.push(s);
    return list;
  }
  if (raw.includes('-')) {
    const [aStr, bStr] = raw.split('-');
    const a = Math.max(1, Math.min(MAX_CAMPAIGN_STAGE, Number(aStr) || 1));
    const b = Math.max(a, Math.min(MAX_CAMPAIGN_STAGE, Number(bStr) || a));
    const list: number[] = [];
    for (let s = a; s <= b; s++) list.push(s);
    return list;
  }
  return [Math.max(0, Math.min(MAX_CAMPAIGN_STAGE, Number(raw) || 1))];
}

function parseArgs(argv: string[]): CliOpts {
  let stages = [1];
  let seeds = 100;
  let policy: Policy = 'greedy';
  let meta: MetaMode = 'stage';
  let ascension = 0;
  let metaSim = false;
  let metaMaxStage = 10;
  let format: OutputFormat = 'text';
  let outPath: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--stage' && argv[i + 1]) stages = parseStageRange(argv[++i]!);
    else if (a === '--seeds' && argv[i + 1]) seeds = Math.max(1, Number(argv[++i]) || 100);
    else if (a === '--policy' && argv[i + 1]) policy = argv[++i]! as Policy;
    else if (a === '--meta' && argv[i + 1]) meta = argv[++i]! as MetaMode;
    else if (a === '--ascension' && argv[i + 1]) ascension = Math.max(0, Math.min(10, Number(argv[++i]) || 0));
    else if (a === '--meta-sim') metaSim = true;
    else if (a === '--max-stage' && argv[i + 1])
      metaMaxStage = Math.max(1, Math.min(MAX_CAMPAIGN_STAGE, Number(argv[++i]) || 10));
    else if (a === '--format' && argv[i + 1]) format = argv[++i]! as OutputFormat;
    else if (a === '--out' && argv[i + 1]) outPath = argv[++i]!;
  }
  return { stages, seeds, policy, meta, ascension, metaSim, metaMaxStage, format, outPath };
}

/**
 * Builds a realistic stage-appropriate meta loadout matching 04 §5 recommended power & 06 unlocks.
 */
function buildMetaForStage(stage: number, mode: MetaMode, policy: Policy): WorldMetaLoadout {
  const spellbook: Partial<Record<SkillId, number>> = {};
  const talents: Partial<Record<MetaTalentId, number>> = {};
  let gems: GemId[] = [];

  if (mode === 'none') {
    for (const s of INITIAL_UNLOCKED_SKILLS) spellbook[s] = 1;
    return { spellbook, talents, gems };
  }

  if (mode === 'max') {
    for (const s of ALL_SKILLS) spellbook[s.id] = 5;
    for (const t of META_TALENTS) talents[t.id] = t.maxLevel;
    const preset = policy.startsWith('build:') ? BUILD_PRESETS[policy.slice(6)] : undefined;
    gems = preset ? [...preset.gems] : ['first_strike', 'last_stand', 'multicast_gem'];
    const rarity = stage >= 20 ? 'legendary' : stage >= 11 ? 'epic' : 'rare';
    return {
      spellbook,
      talents,
      gems,
      gemEntries: gems.map((id) => ({ id, rarity })),
    };
  }

  // mode === 'stage': realistic progression for attempting `stage` (having cleared stage-1)
  const cleared = Math.max(0, stage - 1);
  const unlocked = new Set<SkillId>(INITIAL_UNLOCKED_SKILLS);
  for (let st = 1; st <= cleared; st++) {
    const list = STAGE_UNLOCK_SKILLS[st];
    if (list) for (const s of list) unlocked.add(s);
  }
  // If simulating a specific named build on Stage 5+, ensure its core skills are unlocked
  const preset = policy.startsWith('build:') ? BUILD_PRESETS[policy.slice(6)] : undefined;
  if (preset && stage >= 4) {
    for (const s of preset.skills) unlocked.add(s);
  }

  const bookLv = Math.min(5, Math.max(1, Math.ceil((stage + 1) / 2)));
  for (const s of unlocked) {
    spellbook[s] = preset?.skills.includes(s) ? Math.min(5, bookLv + 1) : bookLv;
  }

  // Talent scaling proportional to stage (Stage 1 -> Lv0, Stage 5 -> ~Lv8, Stage 10+ -> max)
  const prog = Math.min(1, Math.max(0, stage - 1) / 9);
  talents.atk = Math.round(prog * 20);
  talents.wallHp = Math.round(prog * 18);
  talents.critRate = Math.round(prog * 15);
  talents.critDmg = Math.round(prog * 15);
  talents.cdr = Math.round(prog * 10);
  talents.wallRegen = Math.round(prog * 10);
  talents.reroll = stage >= 6 ? 2 : stage >= 3 ? 1 : 0;
  talents.xpGain = Math.round(prog * 10);

  const slots = cleared >= 6 ? 3 : cleared >= 5 ? 2 : 1;
  const candidateGems: GemId[] = preset
    ? [...preset.gems]
    : ['last_stand', 'first_strike', 'fortress'];
  gems = candidateGems
    .filter((gid) => {
      const gDef = GEMS.find((g) => g.id === gid);
      return gDef && gDef.unlockStage <= cleared;
    })
    .slice(0, slots);

  return { spellbook, talents, gems };
}

function scoreOffer(o: Offer, policy: Policy, preset?: BuildPreset): number {
  if (o.kind === 'fallback') return 1;
  if (o.kind === 'fusion') return 180;
  if (o.kind === 'learn') {
    if (preset) return preset.skills.includes(o.skillId) ? 110 : -35;
    return 48;
  }
  const def = getSkillDef(o.skillId);
  const recIdx = def ? def.recommended.indexOf(o.talentId) : -1;
  const recScore = recIdx >= 0 ? 45 - recIdx * 2.5 : 5;
  let score: number;
  if (o.isEvolution) score = 165;
  else if (o.talentKind === 'negative') score = -60;
  else if (o.talentKind === 'cross') score = 80 + recScore;
  else score = 35 + recScore;

  if (preset) {
    score += preset.skills.includes(o.skillId) ? 45 : -15;
  }
  return score;
}

function chooseOfferIdx(
  offers: readonly Offer[],
  policy: Policy,
  pickIdx: number,
  seed: number,
): { idx: number; bestScore: number } {
  if (policy === 'random') {
    return { idx: (seed * 31 + pickIdx * 17) % offers.length, bestScore: 50 };
  }
  const preset = policy.startsWith('build:') ? BUILD_PRESETS[policy.slice(6)] : undefined;
  let bestIdx = 0;
  let bestScore = -1e9;
  for (let i = 0; i < offers.length; i++) {
    const sc = scoreOffer(offers[i]!, policy, preset);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  }
  return { idx: bestIdx, bestScore };
}

interface SimSummary {
  stage: number;
  policy: string;
  seeds: number;
  wins: number;
  winRate: number;
  avgWave: number;
  avgLv: number;
  avgWallPct: number;
  avgWinWallPct: number;
  waveBuckets: Record<string, number>;
  lvTimeline: Record<number, number>;
  dmgShare: Array<{ id: SkillId; pct: number }>;
  elapsedMs: number;
}

function runSingleBatch(
  stage: number,
  seeds: number,
  policy: Policy,
  metaMode: MetaMode,
  ascension = 0,
): SimSummary {
  const t0 = performance.now();
  const meta = buildMetaForStage(stage, metaMode, policy);
  const maxSteps = 60 * 60 * 14;

  let wins = 0;
  let sumWave = 0;
  let sumLv = 0;
  let sumWallPct = 0;
  let sumWinWallPct = 0;
  const waveBuckets: Record<string, number> = {
    '1-5': 0,
    '6-10': 0,
    '11-15': 0,
    '16-19': 0,
    '20-L': 0,
    '20-W': 0,
  };
  const timelineMarks = [1, 5, 10, 15, 20];
  const lvSumAt: Record<number, number> = { 1: 0, 5: 0, 10: 0, 15: 0, 20: 0 };
  const lvCntAt: Record<number, number> = { 1: 0, 5: 0, 10: 0, 15: 0, 20: 0 };
  const dmgBySkill = new Map<SkillId, number>();
  let totalDmg = 0;

  for (let s = 1; s <= seeds; s++) {
    const w = createBattleWorld({
      seed: s * 9973 + stage * 131,
      stageId: stage,
      ascension,
      devUnlockAll: false,
      meta,
    });
    let pickCount = 0;
    let lastRecordedWave = 0;

    for (let step = 0; step < maxSteps; step++) {
      if (w.wave.current > lastRecordedWave) {
        lastRecordedWave = w.wave.current;
        if (timelineMarks.includes(lastRecordedWave)) {
          lvSumAt[lastRecordedWave]! += w.progression.level;
          lvCntAt[lastRecordedWave]! += 1;
        }
      }

      if (w.state === 'choosing' && w.progression.offers) {
        let pick = chooseOfferIdx(w.progression.offers, policy, pickCount, s);
        if (policy !== 'random' && pick.bestScore < 20 && w.progression.rerolls > 0) {
          w.reroll();
          if (w.progression.offers) {
            pick = chooseOfferIdx(w.progression.offers, policy, pickCount, s + 7);
          }
        }
        pickCount++;
        w.chooseOffer(pick.idx);
        continue;
      }
      if (w.state !== 'playing') break;
      w.step(1 / 60);
    }

    const won = w.state === 'won';
    const wv = w.wave.current;
    const wallPct = w.wall.max > 0 ? (w.wall.hp / w.wall.max) * 100 : 0;

    if (won) {
      wins++;
      sumWinWallPct += wallPct;
      waveBuckets['20-W']!++;
    } else if (wv <= 5) waveBuckets['1-5']!++;
    else if (wv <= 10) waveBuckets['6-10']!++;
    else if (wv <= 15) waveBuckets['11-15']!++;
    else if (wv <= 19) waveBuckets['16-19']!++;
    else waveBuckets['20-L']!++;

    sumWave += wv;
    sumLv += w.progression.level;
    sumWallPct += wallPct;

    for (const [k, v] of Object.entries(w.stats.damageBySkill)) {
      const id = k as SkillId;
      const val = v ?? 0;
      dmgBySkill.set(id, (dmgBySkill.get(id) ?? 0) + val);
      totalDmg += val;
    }
  }

  const lvTimeline: Record<number, number> = {};
  for (const m of timelineMarks) {
    lvTimeline[m] = lvCntAt[m]! > 0 ? Math.round((lvSumAt[m]! / lvCntAt[m]!) * 10) / 10 : 0;
  }

  const dmgShare = [...dmgBySkill.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, val]) => ({
      id,
      pct: totalDmg > 0 ? Math.round((val / totalDmg) * 1000) / 10 : 0,
    }));

  return {
    stage,
    policy,
    seeds,
    wins,
    winRate: (wins / seeds) * 100,
    avgWave: sumWave / seeds,
    avgLv: sumLv / seeds,
    avgWallPct: sumWallPct / seeds,
    avgWinWallPct: wins > 0 ? sumWinWallPct / wins : 0,
    waveBuckets,
    lvTimeline,
    dmgShare,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

/**
 * Simulates a brand-new SaveManager player progressing Stage 1 -> metaMaxStage (07 M5 acceptance).
 * Spends earned coins on Spellbooks & Talents and Runestones on Gems between runs.
 */
function runMetaProgressionSim(players: number, maxStage: number): string {
  const runsPerStage: number[][] = Array.from({ length: maxStage + 1 }, () => []);
  const powerAtClear: number[][] = Array.from({ length: maxStage + 1 }, () => []);
  const maxSteps = 60 * 60 * 14;

  const spendMetaSmart = (sm: SaveManager, targetStage: number): void => {
    // 1. Spend free Stage 1 gift on missile (or thunder)
    if (sm.hasFreeStage1SpellbookGift()) {
      sm.upgradeSpellbook('missile');
    }

    // 2. Unlock & equip best available gems with runestones
    const gemPriority: readonly GemId[] = [
      'last_stand',
      'first_strike',
      'fortress',
      'thunder_resonance',
      'ember',
      'multicast_gem',
      'winter',
    ];
    for (const gid of gemPriority) {
      if (sm.current.gems.equipped.length >= sm.getGemSlots()) break;
      if (!sm.current.gems.owned.includes(gid) && sm.isGemUnlockable(gid)) {
        sm.unlockGem(gid);
      }
    }

    // 3. Spend coins balancing core Spellbooks (missile, thunder, fireball, meteor, focus, ice) + ATK/Wall/Crit/CDR talents
    const coreBooks: readonly SkillId[] = [
      'missile',
      'thunder',
      'fireball',
      'ice',
      'meteor',
      'focus',
      'chain',
      'grenade',
    ];
    const talentOrder: readonly MetaTalentId[] = [
      'atk',
      'wallHp',
      'critRate',
      'critDmg',
      'cdr',
      'wallRegen',
      'xpGain',
      'reroll',
    ];

    let bought = true;
    let guard = 0;
    while (bought && guard < 40) {
      bought = false;
      guard++;

      // Upgrade core spellbooks up to target tier
      const desiredBookLv = Math.min(5, Math.max(2, Math.ceil((targetStage + 1) / 2)));
      for (const sid of coreBooks) {
        const curLv = sm.current.spellbook[sid] ?? 0;
        if (curLv >= 1 && curLv < desiredBookLv) {
          const cost = getSpellbookUpgradeCost(curLv);
          if (cost !== null && sm.current.coins >= cost) {
            if (sm.upgradeSpellbook(sid)) {
              bought = true;
              break;
            }
          }
        }
      }
      if (bought) continue;

      // Buy cheapest high-value talent
      let bestT: MetaTalentId | null = null;
      let bestCost = Infinity;
      for (const tid of talentOrder) {
        const def = getMetaTalentDef(tid);
        const lv = sm.current.talents[tid] ?? 0;
        if (lv >= def.maxLevel) continue;
        const c = def.cost(lv);
        // Weight ATK & Wall slightly cheaper in priority
        const eff = tid === 'atk' || tid === 'wallHp' ? c * 0.72 : c;
        if (sm.current.coins >= c && eff < bestCost) {
          bestCost = eff;
          bestT = tid;
        }
      }
      if (bestT && sm.upgradeTalent(bestT)) {
        bought = true;
      }
    }
  };

  for (let p = 1; p <= players; p++) {
    const sm = new SaveManager(new MemoryStorageBackend());
    sm.devUnlockOverride = false;
    let runSeq = 0;

    for (let st = 1; st <= maxStage; st++) {
      let attempts = 0;
      const maxAttempts = 25;
      while (attempts < maxAttempts) {
        attempts++;
        runSeq++;
        spendMetaSmart(sm, st);

        const cur = sm.current;
        const w = createBattleWorld({
          seed: p * 100003 + runSeq * 997 + st,
          stageId: st,
          devUnlockAll: false,
          meta: {
            spellbook: { ...cur.spellbook },
            talents: { ...cur.talents },
            gems: [...cur.gems.equipped],
          },
        });

        let pickCount = 0;
        for (let step = 0; step < maxSteps; step++) {
          if (w.state === 'choosing' && w.progression.offers) {
            let pick = chooseOfferIdx(w.progression.offers, 'greedy', pickCount, runSeq);
            if (pick.bestScore < 20 && w.progression.rerolls > 0) {
              w.reroll();
              if (w.progression.offers) {
                pick = chooseOfferIdx(w.progression.offers, 'greedy', pickCount, runSeq + 13);
              }
            }
            pickCount++;
            w.chooseOffer(pick.idx);
            continue;
          }
          if (w.state !== 'playing') break;
          w.step(1 / 60);
        }

        const won = w.state === 'won';
        const wallRatio = w.wall.max > 0 ? w.wall.hp / w.wall.max : 0;
        const stars = won ? (wallRatio >= 0.7 ? 3 : wallRatio >= 0.3 ? 2 : 1) : 0;

        sm.settleRun({
          stageId: st,
          endless: false,
          won,
          wave: w.wave.current,
          kills: w.stats.kills,
          stars,
          durationSec: w.time,
        });

        if (won) {
          runsPerStage[st]!.push(attempts);
          powerAtClear[st]!.push(sm.getPlayerPower());
          break;
        }
      }
      if (runsPerStage[st]!.length < p) {
        runsPerStage[st]!.push(maxAttempts);
        powerAtClear[st]!.push(sm.getPlayerPower());
      }
    }
  }

  const lines: string[] = [
    `# Meta Progression Simulation (Fresh Save, ${players} players, Stage 1-${maxStage})`,
    '',
    '| Stage | Avg Attempts to Clear | Min | Max | Avg Power @ Clear |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  for (let st = 1; st <= maxStage; st++) {
    const arr = runsPerStage[st]!;
    const pwr = powerAtClear[st]!;
    const avg = arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    const avgPwr = pwr.reduce((a, b) => a + b, 0) / Math.max(1, pwr.length);
    lines.push(
      `| Stage ${st} | ${avg.toFixed(2)} | ${min} | ${max} | ${avgPwr.toFixed(1)} |`,
    );
  }
  return lines.join('\n');
}

function formatResults(rows: readonly SimSummary[], format: OutputFormat): string {
  if (format === 'csv') {
    const header =
      'stage,policy,seeds,winRate,avgWave,avgLv,avgWallPct,avgWinWallPct,lvW1,lvW5,lvW10,lvW15,lvW20,topSkill,topSkillPct';
    const body = rows.map((r) => {
      const top = r.dmgShare[0];
      return [
        r.stage,
        r.policy,
        r.seeds,
        r.winRate.toFixed(1),
        r.avgWave.toFixed(1),
        r.avgLv.toFixed(1),
        r.avgWallPct.toFixed(1),
        r.avgWinWallPct.toFixed(1),
        r.lvTimeline[1] ?? 0,
        r.lvTimeline[5] ?? 0,
        r.lvTimeline[10] ?? 0,
        r.lvTimeline[15] ?? 0,
        r.lvTimeline[20] ?? 0,
        top?.id ?? '',
        top?.pct ?? 0,
      ].join(',');
    });
    return [header, ...body].join('\n');
  }

  if (format === 'md') {
    const lines = [
      '| Stage | Policy | Seeds | Win Rate | Avg Wave | Avg Lv | Wall% (Win) | Lv@W1/W10/W20 | Top 3 Skills |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ];
    for (const r of rows) {
      const top3 = r.dmgShare
        .slice(0, 3)
        .map((d) => `${d.id} ${d.pct}%`)
        .join(', ');
      lines.push(
        `| S${r.stage} | ${r.policy} | ${r.seeds} | **${r.winRate.toFixed(1)}%** | ${r.avgWave.toFixed(1)} | ${r.avgLv.toFixed(1)} | ${r.avgWallPct.toFixed(0)}% (${r.avgWinWallPct.toFixed(0)}%) | ${r.lvTimeline[1]}/${r.lvTimeline[10]}/${r.lvTimeline[20]} | ${top3} |`,
      );
    }
    return lines.join('\n');
  }

  // Human-readable text
  const out: string[] = [];
  for (const r of rows) {
    out.push(`\n=== Bullseye Balance Sim ===`);
    out.push(
      `Stage: ${r.stage} | Policy: ${r.policy} | Seeds: ${r.seeds} | Elapsed: ${r.elapsedMs}ms`,
    );
    out.push(
      `Win Rate: ${r.winRate.toFixed(1)}% (${r.wins}/${r.seeds}) | Avg Wave: ${r.avgWave.toFixed(1)} | Avg Lv: ${r.avgLv.toFixed(1)} | Avg Wall: ${r.avgWallPct.toFixed(1)}% (Win: ${r.avgWinWallPct.toFixed(1)}%)`,
    );
    out.push(
      `Wave Dist: W1-5=${r.waveBuckets['1-5']} W6-10=${r.waveBuckets['6-10']} W11-15=${r.waveBuckets['11-15']} W16-19=${r.waveBuckets['16-19']} W20-L=${r.waveBuckets['20-L']} W20-W=${r.waveBuckets['20-W']}`,
    );
    out.push(
      `Lv Timeline: W1=${r.lvTimeline[1]} -> W5=${r.lvTimeline[5]} -> W10=${r.lvTimeline[10]} -> W15=${r.lvTimeline[15]} -> W20=${r.lvTimeline[20]}`,
    );
    out.push(`Damage Share by Skill:`);
    for (const d of r.dmgShare) {
      out.push(`  - ${d.id.padEnd(10)} ${d.pct.toFixed(1).padStart(5)}%`);
    }
  }
  return out.join('\n');
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.metaSim) {
    const report = runMetaProgressionSim(opts.seeds, opts.metaMaxStage);
    console.log(report);
    if (opts.outPath) writeFileSync(opts.outPath, report + '\n', 'utf8');
    return;
  }

  const policies: readonly Policy[] =
    opts.policy === 'all-builds' ? ALL_BUILD_POLICIES : [opts.policy];
  const results: SimSummary[] = [];

  for (const stage of opts.stages) {
    for (const pol of policies) {
      results.push(runSingleBatch(stage, opts.seeds, pol, opts.meta, opts.ascension));
    }
  }

  const output = formatResults(results, opts.format);
  console.log(output);
  if (opts.outPath) {
    writeFileSync(opts.outPath, output + '\n', 'utf8');
  }
}

main();

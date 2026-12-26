import { writeFileSync } from 'node:fs';
import { Rng } from '../src/core/rng';
import { getSkillDef } from '../src/data/skills';
import { MAX_CAMPAIGN_STAGE } from '../src/data/stages';
import {
  getMetaTalentDef,
  getSpellbookUpgradeCost,
  SPELLBOOK_MAX_LEVEL,
} from '../src/data/upgrades';
import {
  ALL_BUILD_POLICIES,
  BUILD_PRESETS,
  GEM_PRIORITY,
  buildMetaForStage,
  type Policy,
  type MetaMode,
} from './simLoadout';
import { MemoryStorageBackend, SaveManager } from '../src/meta/save';
import { createBattleWorld } from '../src/sim/createBattleWorld';
import type { MetaTalentId, Offer, SkillId } from '../src/sim/types';

type OutputFormat = 'text' | 'md' | 'csv';
type Route = 'a' | 'b' | 'auto';

interface CliOpts {
  stages: number[];
  seeds: number;
  policy: Policy;
  route: Route;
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
  let metaMaxStage = MAX_CAMPAIGN_STAGE;
  let route: Route = 'auto';
  let format: OutputFormat = 'text';
  let outPath: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--stage' && argv[i + 1]) stages = parseStageRange(argv[++i]!);
    else if (a === '--seeds' && argv[i + 1]) seeds = Math.max(1, Number(argv[++i]) || 100);
    else if (a === '--route' && argv[i + 1]) route = argv[++i]! as Route;
    else if (a === '--policy' && argv[i + 1]) policy = argv[++i]! as Policy;
    else if (a === '--meta' && argv[i + 1]) meta = argv[++i]! as MetaMode;
    else if (a === '--ascension' && argv[i + 1])
      ascension = Math.max(0, Math.min(10, Number(argv[++i]) || 0));
    else if (a === '--meta-sim') metaSim = true;
    else if (a === '--max-stage' && argv[i + 1])
      metaMaxStage = Math.max(1, Math.min(MAX_CAMPAIGN_STAGE, Number(argv[++i]) || 10));
    else if (a === '--format' && argv[i + 1]) format = argv[++i]! as OutputFormat;
    else if (a === '--out' && argv[i + 1]) outPath = argv[++i]!;
  }
  if (!['a', 'b', 'auto'].includes(route)) throw new Error('--route a | b | auto');
  if (
    ![
      'greedy',
      'random',
      'all-builds',
      ...Object.keys(BUILD_PRESETS).map((id) => 'build:' + id),
    ].includes(policy)
  )
    throw new Error('Unknown policy');
  if (!['none', 'stage', 'max'].includes(meta)) throw new Error('--meta none | stage | max');
  return { stages, seeds, policy, route, meta, ascension, metaSim, metaMaxStage, format, outPath };
}

function makeChoice(
  w: ReturnType<typeof createBattleWorld>,
  policy: Policy,
  route: Route,
  rng: Rng,
) {
  const preset = BUILD_PRESETS[policy.slice(6)];
  const offers = w.progression.offers!;
  const lowWall = w.wall.hp < w.wall.max * 0.55;
  const scores = offers.map((o: Offer) => {
    if (policy === 'random') return rng.next();
    if (o.kind === 'event') {
      if (o.eventId === 'insight') return 100;
      return (o.eventId === 'repair' || o.eventId === 'ward') === lowWall ? 80 : 40;
    }
    if (o.kind === 'fallback') return 1;
    if (o.kind === 'fusion') return 240;
    if (o.kind === 'learn') {
      if (!preset) return w.skills.length < 3 ? 95 : 50;
      return preset.skills.includes(o.skillId) ? 115 - preset.skills.indexOf(o.skillId) : 5;
    }
    if (o.isEvolution) return 220;
    if (o.talentKind === 'negative') return -1;
    const ix = getSkillDef(o.skillId)!.recommended.indexOf(o.talentId);
    const base = preset && !preset.skills.includes(o.skillId) ? 25 : 55;
    return base + (ix >= 0 ? 30 - ix * 2 : 0) + (o.talentKind === 'cross' ? 6 : 0);
  });
  const best = Math.max(...scores);
  if (policy !== 'random' && best < 30 && w.reroll()) return;
  const idx = scores.indexOf(best);
  const branchB = route === 'auto' ? offers[idx]!.isEvolution && rng.next() < 0.5 : route === 'b';
  w.chooseOffer(idx, branchB ? 1 : 0);
}

interface SimSummary {
  stage: number;
  policy: string;
  seeds: number;
  wins: number;
  timeouts: number;
  evolutions: number;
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
  route: Route,
  ascension = 0,
): SimSummary {
  const t0 = performance.now();
  const meta = buildMetaForStage(stage, metaMode, policy, ascension);
  const maxSteps = 60 * 60 * 14;

  let wins = 0;
  let timeouts = 0;
  let evolutions = 0;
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
    const rng = new Rng(w.seed).fork('player');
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
        makeChoice(w, policy, route, rng);
        continue;
      }
      if (w.state !== 'playing') break;
      w.step(1 / 60);
    }

    if (w.state !== 'won' && w.state !== 'lost') {
      timeouts++;
      continue;
    }
    evolutions += w.skills.filter((sk) => sk.evolved).length;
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

  const completed = Math.max(1, seeds - timeouts);
  return {
    stage,
    policy: `${policy}/${route}/${metaMode}/+${ascension}`,
    timeouts,
    evolutions,
    seeds,
    wins,
    winRate: (wins / completed) * 100,
    avgWave: sumWave / completed,
    avgLv: sumLv / completed,
    avgWallPct: sumWallPct / completed,
    avgWinWallPct: wins > 0 ? sumWinWallPct / wins : 0,
    waveBuckets,
    lvTimeline,
    dmgShare,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

/**
 * Simulates a fresh campaign with real unlocks, purchases, drops and rewards.
 * Spends earned coins on Spellbooks & Talents and Runestones on Gems between runs.
 */
function runMetaProgressionSim(
  players: number,
  maxStage: number,
  route: Route,
  policy: Policy,
): string {
  const reached = Array<number>(maxStage + 1).fill(0);
  let timeouts = 0;
  const runsPerStage: number[][] = Array.from({ length: maxStage + 1 }, () => []);
  const powerAtClear: number[][] = Array.from({ length: maxStage + 1 }, () => []);
  const maxSteps = 60 * 60 * 14;

  const spendMetaSmart = (sm: SaveManager, targetStage: number): void => {
    // 1. Spend free Stage 1 gift on missile (or thunder)
    if (sm.hasFreeStage1SpellbookGift()) {
      sm.upgradeSpellbook('missile');
    }

    // 2. Unlock & equip best available gems with runestones
    sm.fuseAllLowGems();
    const priority = [
      ...new Set([
        ...(BUILD_PRESETS[policy.slice(6)]?.gems ?? []),
        ...GEM_PRIORITY,
        ...sm.current.gems.owned,
      ]),
    ];
    for (const id of sm.current.gems.equipped) sm.toggleEquipGem(id);
    for (const id of priority) {
      if (sm.current.gems.equipped.length >= sm.getGemSlots()) break;
      const rarity = sm.getHighestOwnedRarity(id);
      if (rarity) sm.toggleEquipGem(id, rarity);
      else if (sm.isGemUnlockable(id)) sm.unlockGem(id);
    }

    // 3. Spend coins balancing core Spellbooks (missile, thunder, fireball, meteor, focus, ice) + ATK/Wall/Crit/CDR talents
    const coreBooks: readonly SkillId[] = BUILD_PRESETS[policy.slice(6)]?.skills ?? [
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
      'wallArmor',
      'critRate',
      'critDmg',
      'cdr',
      'wallRegen',
      'xpGain',
      'reroll',
    ];

    // Spend by weighted cost so expensive books cannot starve global upgrades.
    const goal = Math.min(SPELLBOOK_MAX_LEVEL, Math.max(4, Math.ceil(targetStage / 2)));
    while (sm.current.coins > 0) {
      let buy: (() => boolean) | undefined;
      let bestCost = Infinity;
      for (const tid of talentOrder) {
        const def = getMetaTalentDef(tid);
        const lv = sm.current.talents[tid] ?? 0;
        if (lv >= def.maxLevel) continue;
        const c = def.cost(lv);
        const eff = c * (tid === 'atk' ? 0.36 : tid === 'wallHp' || tid === 'xpGain' ? 0.65 : 1);
        if (sm.current.coins >= c && eff < bestCost) {
          bestCost = eff;
          buy = () => sm.upgradeTalent(tid);
        }
      }
      for (const sid of coreBooks) {
        const lv = sm.current.spellbook[sid] ?? 0;
        const cost = getSpellbookUpgradeCost(lv);
        if (lv >= goal || cost === null || sm.current.coins < cost) continue;
        const eff = cost * (sid === coreBooks[0] && lv < 4 ? 0.25 : lv < 5 ? 0.7 : 1);
        if (eff < bestCost) {
          bestCost = eff;
          buy = () => sm.upgradeSpellbook(sid);
        }
      }
      if (!buy || !buy()) break;
    }
  };

  for (let p = 1; p <= players; p++) {
    const sm = new SaveManager(new MemoryStorageBackend());
    sm.devUnlockOverride = false;
    let runSeq = 0;
    const drops = new Rng(p).fork('drops');

    for (let st = 1; st <= maxStage; st++) {
      reached[st]!++;
      let cleared = false;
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
            gemEntries: sm.getActiveGemEntries(),
          },
        });

        const rng = new Rng(w.seed).fork('player');
        w.events.on('kill', (ev) => sm.markMonsterSeen(ev.defId));
        w.events.on('bossIntro', () => {
          for (const m of w.monsters) if (m.rank === 'boss') sm.markMonsterSeen(m.defId);
        });
        let stars = 0;
        w.events.on('runEnd', (ev) => {
          stars = ev.stars;
        });
        for (let step = 0; step < maxSteps; step++) {
          if (w.state === 'choosing') makeChoice(w, policy, route, rng);
          else if (w.state === 'playing') w.step(1 / 60);
          else break;
        }
        if (w.state !== 'won' && w.state !== 'lost') {
          timeouts++;
          break;
        }
        const won = w.state === 'won';
        sm.settleRun({
          stageId: st,
          endless: false,
          won,
          wave: w.wave.current,
          kills: w.stats.kills,
          stars,
          durationSec: w.time,
          rand: () => drops.next(),
        });

        sm.checkAchievements(w.skills.some((sk) => sk.evolved));
        if (won) {
          cleared = true;
          runsPerStage[st]!.push(attempts);
          powerAtClear[st]!.push(sm.getPlayerPower());
          break;
        }
      }
      if (!cleared) break;
    }
  }

  const lines: string[] = [
    `# Meta Progression Simulation (Fresh Save, ${players} players, Stage 1-${maxStage}, ${policy}/${route}, timeouts ${timeouts})`,
    '',
    '| Stage | Clears / Reached | Avg Attempts to Clear | Min | Max | Avg Power @ Clear |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (let st = 1; st <= maxStage; st++) {
    const arr = runsPerStage[st]!;
    if (!arr.length) {
      lines.push(`| Stage ${st} | 0 / ${reached[st]} | - | - | - | - |`);
      break;
    }
    const pwr = powerAtClear[st]!;
    const avg = arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    const avgPwr = pwr.reduce((a, b) => a + b, 0) / Math.max(1, pwr.length);
    lines.push(
      `| Stage ${st} | ${arr.length} / ${reached[st]} | ${avg.toFixed(2)} | ${min} | ${max} | ${avgPwr.toFixed(1)} |`,
    );
  }
  return lines.join('\n');
}

function formatResults(rows: readonly SimSummary[], format: OutputFormat): string {
  if (format === 'csv') {
    const header =
      'stage,policy,seeds,wins,timeouts,evolutions,winRate,avgWave,avgLv,avgWallPct,avgWinWallPct,lvW1,lvW5,lvW10,lvW15,lvW20,topSkill,topSkillPct';
    const body = rows.map((r) => {
      const top = r.dmgShare[0];
      return [
        r.stage,
        r.policy,
        r.seeds,
        r.wins,
        r.timeouts,
        r.evolutions,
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
      '| Stage | Policy | Seeds / Timeouts / Evolutions | Win Rate | Avg Wave | Avg Lv | Wall% (Win) | Lv@W1/W10/W20 | Top 3 Skills |',
      '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ];
    for (const r of rows) {
      const top3 = r.dmgShare
        .slice(0, 3)
        .map((d) => `${d.id} ${d.pct}%`)
        .join(', ');
      lines.push(
        `| S${r.stage} | ${r.policy} | ${r.seeds} / ${r.timeouts} / ${r.evolutions} | **${r.winRate.toFixed(1)}%** | ${r.avgWave.toFixed(1)} | ${r.avgLv.toFixed(1)} | ${r.avgWallPct.toFixed(0)}% (${r.avgWinWallPct.toFixed(0)}%) | ${r.lvTimeline[1]}/${r.lvTimeline[10]}/${r.lvTimeline[20]} | ${top3} |`,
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
      `Win Rate: ${r.winRate.toFixed(1)}% (${r.wins}/${r.seeds - r.timeouts}) | Timeouts: ${r.timeouts} | Evolutions: ${r.evolutions} | Avg Wave: ${r.avgWave.toFixed(1)} | Avg Lv: ${r.avgLv.toFixed(1)} | Avg Wall: ${r.avgWallPct.toFixed(1)}% (Win: ${r.avgWinWallPct.toFixed(1)}%)`,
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
  if (opts.metaSim && (opts.policy === 'all-builds' || opts.ascension)) {
    throw new Error('--meta-sim runs one player policy on normal campaign difficulty');
  }

  if (opts.metaSim) {
    const report = runMetaProgressionSim(opts.seeds, opts.metaMaxStage, opts.route, opts.policy);
    console.log(report);
    if (opts.outPath) writeFileSync(opts.outPath, report + '\n', 'utf8');
    return;
  }

  const policies: readonly Policy[] =
    opts.policy === 'all-builds' ? ALL_BUILD_POLICIES : [opts.policy];
  const results: SimSummary[] = [];

  for (const stage of opts.stages) {
    for (const pol of policies) {
      results.push(runSingleBatch(stage, opts.seeds, pol, opts.meta, opts.route, opts.ascension));
    }
  }

  const output = formatResults(results, opts.format);
  console.log(output);
  if (opts.outPath) {
    writeFileSync(opts.outPath, output + '\n', 'utf8');
  }
}

main();

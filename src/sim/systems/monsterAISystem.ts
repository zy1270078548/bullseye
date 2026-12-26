import { dist2 } from '../../core/math';
import { WAVE_BALANCE } from '../../data/balance';
import { getBossDef } from '../../data/bosses';
import { getMonsterDef } from '../../data/monsters';
import type { BossTimelineAction, DamageEvent, DamageResult, Monster } from '../types';
import type { World } from '../World';
import { applyDamage } from './damageSystem';
import { spawnEnemyProjectile } from './wallSystem';
import { spawnMonster } from './spawnSystem';
import { applyVuln, isHardCCed } from './statusSystem';

function executeBossAction(world: World, boss: Monster, act: BossTimelineAction): void {
  switch (act.action) {
    case 'summon': {
      if (!act.monsterId) return;
      const count = act.count ?? 2;
      for (let i = 0; i < count; i++) {
        if (world.monsters.length >= WAVE_BALANCE.maxMonstersOnScreen) break;
        const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
        const sx = boss.x + frac * Math.min(200, count * 36);
        const sy = Math.max(world.layout.SPAWN_Y, boss.y - 16 + (i % 2) * 14);
        spawnMonster(world, act.monsterId, sx, sy, { waveNum: world.wave.current });
      }
      break;
    }
    case 'leap': {
      boss.chargeT = act.chargeSec ?? 1.0;
      boss.leapDist = act.distance ?? 80;
      break;
    }
    case 'wind_shield': {
      boss.tempProjRed = 0.8;
      boss.tempProjRedT = act.duration ?? 3.0;
      break;
    }
    case 'ice_armor': {
      const sh = Math.max(1, Math.round(boss.maxHp * (act.shieldPct ?? 0.08)));
      boss.shield = Math.max(boss.shield, sh);
      boss.maxShield = Math.max(boss.maxShield, boss.shield);
      break;
    }
    case 'earthquake': {
      const bonus = 1 + (act.speedBonus ?? 0.3);
      const dur = act.duration ?? 3.0;
      world.events.emit('shake', { amount: 8 });
      const list = world.monsters;
      for (let i = 0; i < list.length; i++) {
        const ally = list[i]!;
        if (!ally.alive) continue;
        if (ally.speedAuraMul < bonus) ally.speedAuraMul = bonus;
        if (ally.speedAuraT < dur) ally.speedAuraT = dur;
      }
      break;
    }
    case 'spit_acid': {
      const damage = Math.max(1, Math.round((act.damage ?? 120) * world.stage.dmgMul * world.ascensionMods.dmgMul));
      spawnEnemyProjectile(world, 'acid', boss.x, boss.y + boss.r * 0.4, 0.55, damage, boss.defId);
      boss.lungeT = 0.16;
      break;
    }
  }
}

// These encounters change the bosses already on the field. The phase lives in the wave
// so resuming mid-window cannot summon another escort or extend a damage bonus.
function updateChapterBosses(world: World): void {
  const { stage, wave, monsters } = world;
  let earth: Monster | undefined;
  let partner: Monster | undefined;
  let airCover = false;
  let wardBroken = false;
  for (const m of monsters) {
    if (!m.alive) continue;
    if (m.flying) airCover = true;
    if (m.rank !== 'boss') continue;
    if (m.defId === 'earth_lord') earth = m;
    else partner = m;
    if (stage.id === 12 && m.maxShield > 0 && m.shield === 0) {
      m.maxShield = 0;
      wardBroken = true;
    }
  }

  if (stage.id === 12) {
    if (!wardBroken) return;
    for (const m of monsters) {
      if (m.rank === 'boss') applyVuln(m, 'ward_break', 0.35, 5);
    }
    wave.bannerText = '共鸣护盾消散';
    wave.bannerSub = '场上首领易伤 35% · 持续 5 秒';
    wave.bannerT = 1.35;
    return;
  }

  // 0 = armored, 1 = Earth Lord exposed, 2 = its partner exposed.
  let phase: number;
  if (stage.id === 6) {
    phase = earth && earth.age % 12 >= 7 ? 1 : 0;
  } else if (stage.id === 24) {
    if (!earth) return;
    phase = airCover ? 0 : 1;
  } else {
    if (wave.bossSpawnedCount < 2) return;
    const elapsed = wave.elapsed - 0.8 - stage.encounter!.bossGapSec!;
    phase = Math.floor((elapsed + 1e-6) / 8) % 2 === 0 ? 1 : 2;
  }
  if (wave.chapterPhase === phase) return;
  wave.chapterPhase = phase;
  if (earth) {
    earth.interceptProjectile = phase !== 1;
    earth.resist.lightning = phase === 1 ? 1 : 0;
  }

  if (stage.id === 6 || stage.id === 24) {
    if (phase === 0) return;
    wave.bannerText = '岩甲解除';
    wave.bannerSub = stage.id === 6 ? '弹道、雷伤生效 · 持续 5 秒' : '空中已清场 · 弹道、雷伤生效';
  } else {
    const exposed = phase === 1 ? earth : partner;
    if (stage.id === 18) {
      const leader = phase === 1 ? partner : earth;
      if (leader) {
        executeBossAction(world, leader, {
          every: 0, action: 'summon', monsterId: phase === 1 ? 'bomber' : 'pebble', count: 3,
        });
      }
      if (!leader && !exposed) return;
      wave.bannerText = leader ? (phase === 1 ? '炸弹虫突袭' : '碎石兵推进') : '炉心破绽';
      wave.bannerSub = exposed ? `${exposed.name}易伤 35% · 持续 8 秒` : '优先消灭增援';
    } else {
      if (partner) {
        partner.flying = phase !== 2;
        partner.resist.ice = phase === 2 ? 1 : 0;
      }
      if (!exposed) return;
      wave.bannerText = phase === 1 ? '大地领主卸甲' : '冰晶骑士落地';
      wave.bannerSub = phase === 1 ? '弹道、雷伤生效 · 易伤 35%' : '地面、冰伤生效 · 易伤 35%';
    }
    if (exposed) applyVuln(exposed, 'duel', 0.35, 8);
  }
  wave.bannerT = 1.35;
}

/**
 * Evaluates all monster behavioral traits and Boss timelines each tick:
 * enrageAtHalf, healPulse (shaman), speedAura (horn), blink (ghost), elite frenzy,
 * Boss P2 enrage, leap charge, and data-driven Boss timelines.
 */
export function updateMonsterAISystem(world: World, dt: number): void {
  const monsters = world.monsters;
  const count = monsters.length;

  for (let i = 0; i < count; i++) {
    const m = monsters[i]!;
    if (!m.alive) continue;

    // Enrage at <50% HP (red slime + frenzy elite)
    if (!m.enraged && m.hp < m.maxHp * 0.5) {
      if (m.defId === 'red') {
        m.enraged = true;
      } else if (m.rank === 'elite') {
        for (let a = 0; a < m.affixes.length; a++) {
          if (m.affixes[a] === 'frenzy') {
            m.enraged = true;
            m.wallDmg *= 2;
            m.baseSpeed *= 1.3;
            break;
          }
        }
      }
    }

    // Boss P2 transition (<= 50% HP, or 65% under boss_frenzy / Ascension 6+)
    const bossDef = m.rank === 'boss' ? getBossDef(m.defId) : undefined;
    const p2Ratio = world.hasStageModifier('boss_frenzy')
      ? Math.max(0.65, world.ascensionMods.bossEnrageThreshold)
      : world.ascensionMods.bossEnrageThreshold;
    if (bossDef && m.bossPhase === 1 && m.hp <= m.maxHp * p2Ratio) {
      m.bossPhase = 2;
      m.enraged = true;
      if (bossDef.p2SpeedMul && bossDef.p2SpeedMul !== 1) {
        m.baseSpeed *= bossDef.p2SpeedMul;
      }
      for (let t = 0; t < bossDef.timeline.length; t++) {
        const act = bossDef.timeline[t]!;
        if (act.phase === 2 && t < m.bossTimers.length) {
          m.bossTimers[t] = act.firstAt ?? act.every;
        }
      }
      world.events.emit('bossPhase', {
        name: m.name,
        monsterId: m.id,
        phase: 2,
        x: m.x,
        y: m.y,
      });
    }

    if (isHardCCed(m)) continue;

    // Boss leap charge countdown
    if (m.chargeT > 0) {
      m.chargeT -= dt;
      if (m.chargeT <= 1e-6) {
        m.chargeT = 0;
        const stopY = world.layout.WALL_Y - m.r * WAVE_BALANCE.wallStopRadiusFactor;
        m.y = Math.min(stopY, m.y + m.leapDist);
        m.prevY = m.y;
        m.leapDist = 0;
        world.events.emit('shake', { amount: 8 });
      }
      continue;
    }

    // Boss timeline driver
    if (bossDef) {
      for (let t = 0; t < bossDef.timeline.length; t++) {
        const act = bossDef.timeline[t]!;
        // Chapter 3 moves the rock summons to the alternating boss turns.
        if (world.stage.id === 18 && act.action === 'summon') continue;
        if (act.phase !== undefined && act.phase !== m.bossPhase) continue;
        const left = (m.bossTimers[t] ?? act.every) - dt;
        if (left > 1e-6) {
          m.bossTimers[t] = left;
          continue;
        }
        if (act.action === 'spit_acid') {
          const range = act.distance ?? 180;
          if (m.y < world.layout.WALL_Y - range) {
            m.bossTimers[t] = 0;
            continue;
          }
        }
        m.bossTimers[t] = act.every;
        executeBossAction(world, m, act);
      }
    }

    // Movement hasn't rebuilt the grid yet. Include newly spawned and split allies as well.
    if (m.defId === 'shaman' || m.defId === 'horn') {
      if (m.defId === 'shaman') {
        m.traitTimer -= dt;
        if (m.traitTimer > 1e-6) continue;
        m.traitTimer = 3;
      }
      for (let j = 0; j < monsters.length; j++) {
        const ally = monsters[j]!;
        if (!ally.alive || dist2(m.x, m.y, ally.x, ally.y) > (150 + ally.r) ** 2) continue;
        if (m.defId === 'horn') {
          ally.speedAuraMul = Math.max(ally.speedAuraMul, 1.3);
          ally.speedAuraT = Math.max(ally.speedAuraT, 0.2);
        } else if (ally.hp < ally.maxHp) {
          const heal = Math.max(1, Math.round(ally.maxHp * 0.06));
          ally.hp = Math.min(ally.maxHp, ally.hp + heal);
          world.events.emit('heal', {
            targetId: ally.id,
            x: ally.x,
            y: ally.y,
            amount: heal,
          });
        }
      }
    }

    // Ghost blink: every 4s teleport forward +90 toward wall and enter 0.5s projectile-immune phase
    if (m.defId === 'ghost' && !m.atWall) {
      m.traitTimer -= dt;
      if (m.traitTimer <= 1e-6) {
        m.traitTimer = 4.0;
        const stopY = world.layout.WALL_Y - m.r * WAVE_BALANCE.wallStopRadiusFactor;
        m.y = Math.min(stopY, m.y + 90);
        m.prevY = m.y;
        m.phaseT = 0.5;
      }
    }
  }
  if (world.wave.bossSpawned && world.stage.encounter?.waves.includes(world.wave.current)) {
    updateChapterBosses(world);
  }
}

/**
 * Handles Boss reactive hooks on receiving non-DoT damage:
 * - Demon Slime: unshielded hits count toward the phase-specific threshold.
 * - Water Lord: lightning damage splashes 30% to other enemies within 120px
 */
export function handleBossOnDamageHit(
  world: World,
  target: Monster,
  ev: DamageEvent,
  res: DamageResult,
): void {
  if (!res.hit || !target.alive || target.rank !== 'boss') return;
  const bossDef = getBossDef(target.defId);
  if (!bossDef) return;

  if (bossDef.hitShieldThreshold) {
    // Only count hits toward next shield while previous temporary shield is not active
    if (target.shield <= 0) {
      target.hitCount++;
      const threshold =
        target.bossPhase === 2 ? bossDef.hitShieldThreshold[1] : bossDef.hitShieldThreshold[0];
      if (target.hitCount >= threshold) {
        target.hitCount = 0;
        const sh = Math.max(1, Math.round(target.maxHp * (bossDef.hitShieldPct ?? 0.05)));
        target.shield = Math.max(target.shield, sh);
        target.maxShield = Math.max(target.maxShield, target.shield);
        target.tempShieldT = bossDef.hitShieldDur ?? 4.0;
      }
    }
  }

  if (
    bossDef.lightningSplashRange &&
    bossDef.lightningSplashPct &&
    ev.element === 'lightning' &&
    res.dealt > 0
  ) {
    const splashDmg = res.dealt * bossDef.lightningSplashPct;
    const localBuf: Monster[] = [];
    const near = world.monsterGrid.queryCircle(
      target.x,
      target.y,
      bossDef.lightningSplashRange,
      localBuf,
      true,
    );
    const snap: Monster[] = [];
    for (let i = 0; i < near.length; i++) {
      const ally = near[i]!;
      if (ally.alive && ally.id !== target.id) snap.push(ally);
    }
    const denom = Math.max(1, world.player.atk * (1 + world.player.globalDmgPct));
    const nextDepth = (ev.depth ?? 0) + 1;

    for (let i = 0; i < snap.length; i++) {
      const ally = snap[i]!;
      if (!ally.alive) continue;
      const elemMul = ally.resist.lightning ?? 1;
      if (elemMul <= 0) continue;
      world.events.emit('lightning', {
        x1: target.x,
        y1: target.y,
        x2: ally.x,
        y2: ally.y,
        isSkyBolt: false,
      });
      applyDamage(world, ally, {
        skillId: ev.skillId,
        source: 'water_lord.lightningSplash',
        element: 'lightning',
        delivery: 'instant',
        canHitAir: true,
        isDot: true,
        isPrimary: false,
        coef: splashDmg / (denom * elemMul),
        skillAmp: 1,
        depth: nextDepth,
      });
    }
  }
}

/**
 * Handles monster on-death traits:
 * - splitter: 2 slimes at 50% HP
 * - bomber: 30% maxHp blast to neighbors within 70px
 * - elite 'split' affix: 3 regular copies of template
 * - slime_king Boss: splits into 2 slime_prince (10% maxHp each, r=45, rank='boss')
 */
export function handleMonsterTraitsOnKill(world: World, dead: Monster, ev: DamageEvent): void {
  const depth = ev.depth ?? 0;

  // Slime King splits into 2 Slime Princes (victory only after all princes die)
  if (dead.defId === 'slime_king') {
    const bossDef = getBossDef('slime_king');
    const count = bossDef?.splitPrinceCount ?? 2;
    const hpPct = bossDef?.splitPrinceHpPct ?? 0.1;
    const princeHp = Math.max(1, Math.round(dead.maxHp * hpPct));
    for (let i = 0; i < count; i++) {
      const offset = count === 2 ? (i === 0 ? -46 : 46) : (i - (count - 1) * 0.5) * 46;
      spawnMonster(world, 'slime_prince', dead.x + offset, dead.y, {
        boss: true,
        hpOverride: princeHp,
        suppressBossIntro: true,
      });
    }
  }

  // Splitter slime -> 2 small slimes at 50% HP
  if (dead.defId === 'splitter') {
    const slimeDef = getMonsterDef('slime');
    const waveGrowth = world.stage.endless
      ? Math.pow(1.12, Math.max(1, world.wave.current) / 5)
      : 1 + WAVE_BALANCE.hpGrowthPerWave * Math.max(0, world.wave.current - 1);
    const childHp = Math.max(1, Math.round(slimeDef.hp * world.stage.hpMul * waveGrowth * 0.5));
    for (const dx of [-18, 18]) {
      spawnMonster(world, 'slime', dead.x + dx, dead.y, { hpOverride: childHp });
    }
  }

  // Bomber bug killed by player -> explodes radius 70, dealing 30% of each nearby monster's maxHp
  if (dead.defId === 'bomber') {
    world.events.emit('explosion', {
      x: dead.x,
      y: dead.y,
      r: 70,
      element: 'fire',
      skillId: ev.skillId,
    });
    const queryBuf: Monster[] = [];
    const hits = world.monsterGrid.queryCircle(dead.x, dead.y, 70, queryBuf, true);
    const snap: Monster[] = [];
    for (let i = 0; i < hits.length; i++) {
      const m = hits[i]!;
      if (m.alive && m.id !== dead.id) snap.push(m);
    }
    const denom = Math.max(1, world.player.atk * (1 + world.player.globalDmgPct));
    for (let i = 0; i < snap.length; i++) {
      const m = snap[i]!;
      if (!m.alive) continue;
      const desired = m.maxHp * 0.3;
      const elemMul = m.resist.physical ?? 1;
      const coef = elemMul > 0 ? desired / (denom * elemMul) : desired / denom;
      applyDamage(world, m, {
        skillId: ev.skillId,
        source: 'bomber.deathBlast',
        element: 'physical',
        delivery: 'instant',
        canHitAir: true,
        isDot: true,
        isPrimary: false,
        coef,
        skillAmp: 1,
        depth: depth + 1,
      });
    }
  }

  // Elite 'split' affix -> 3 regular template monsters
  if (dead.rank === 'elite') {
    for (let i = 0; i < dead.affixes.length; i++) {
      if (dead.affixes[i] === 'split') {
        for (const dx of [-26, 0, 26]) {
          spawnMonster(world, dead.defId, dead.x + dx, dead.y - 8, {
            elite: false,
            waveNum: world.wave.current,
          });
        }
        break;
      }
    }
  }
}

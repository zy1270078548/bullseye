import { WAVE_BALANCE } from '../../data/balance';
import { getBossDef } from '../../data/bosses';
import { getMonsterDef } from '../../data/monsters';
import type { BossTimelineAction, DamageEvent, DamageResult, Monster } from '../types';
import type { World } from '../World';
import { applyDamage } from './damageSystem';
import { spawnMonster } from './spawnSystem';
import { isHardCCed } from './statusSystem';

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
      const ep = world.acquireEnemyProjectile();
      ep.kind = 'acid';
      ep.startX = boss.x;
      ep.startY = boss.y + boss.r * 0.4;
      ep.x = ep.startX;
      ep.y = ep.startY;
      ep.prevX = ep.startX;
      ep.prevY = ep.startY;
      ep.destX = boss.x;
      ep.destY = world.layout.WALL_Y;
      ep.elapsed = 0;
      ep.flightTime = 0.55;
      ep.damage = Math.max(1, Math.round((act.damage ?? 120) * world.stage.dmgMul));
      boss.lungeT = 0.16;
      break;
    }
  }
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

    // Shaman healPulse: every 3s heal monsters within 150 for 6% maxHp
    if (m.defId === 'shaman') {
      m.traitTimer -= dt;
      if (m.traitTimer <= 1e-6) {
        m.traitTimer = 3.0;
        const allies = world.monsterGrid.queryCircle(m.x, m.y, 150, world.scratchMonstersB, true);
        for (let j = 0; j < allies.length; j++) {
          const ally = allies[j]!;
          if (!ally.alive || ally.hp >= ally.maxHp) continue;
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

    // Horn goblin speedAura: continuously refresh +30% speed buff within 150 (0.2s duration)
    if (m.defId === 'horn') {
      const allies = world.monsterGrid.queryCircle(m.x, m.y, 150, world.scratchMonstersB, true);
      for (let j = 0; j < allies.length; j++) {
        const ally = allies[j]!;
        if (!ally.alive) continue;
        if (ally.speedAuraMul < 1.3) ally.speedAuraMul = 1.3;
        if (ally.speedAuraT < 0.2) ally.speedAuraT = 0.2;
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
}

/**
 * Handles Boss reactive hooks on receiving non-DoT damage:
 * - Demon Slime: every 15 hits (P2: 10 hits) gains 5% maxHp shield for 4s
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

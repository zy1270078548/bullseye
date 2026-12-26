import { BATTLE_EVENTS, EVENT_EFFECTS, wallBenefit } from '../../data/battleEvents';
import { evolutionPaths } from '../../data/evolutions';
import { OFFER_BALANCE, PLAYER_BASE, SKILL_SCHEDULE } from '../../data/balance';
import { generateFallbackDesc, generateTalentDesc } from '../../data/descTemplates';
import { FUSIONS, type FusionDef } from '../../data/fusions';
import { ALL_SKILLS, getSkillDef } from '../../data/skills';
import { FALLBACK_TALENTS, getFallbackTalent } from '../../data/talentsGlobal';
import type {
  FallbackTalentDef,
  IconId,
  Offer,
  Requires,
  SkillDef,
  SkillId,
  TalentDef,
} from '../types';
import type { World } from '../World';

interface Candidate {
  key: string;
  skillId: SkillId | null;
  weight: number;
  isOwnedTalent: boolean;
  isNewEvoGuarantee: boolean;
  offer: Offer;
}

export function isSkillUnlocked(world: World, skillId: SkillId): boolean {
  if (world.devUnlockAll) return true;
  return world.unlockedSkills.has(skillId);
}

export function isTierUnlocked(world: World, skillId: SkillId, tier: number): boolean {
  if (world.devUnlockAll) return true;
  const bookLv = world.spellbookLevel.get(skillId) ?? 1;
  return bookLv >= tier;
}

export function meetsRequires(world: World, skillId: SkillId, req?: Requires): boolean {
  if (!req) return true;

  if (req.talents && req.talents.length > 0) {
    const inst = world.getSkill(skillId);
    if (!inst) return false;
    for (let i = 0; i < req.talents.length; i++) {
      if (!inst.hasTalent(req.talents[i]!)) return false;
    }
  }

  if (req.skills && req.skills.length > 0) {
    for (let i = 0; i < req.skills.length; i++) {
      if (!world.getSkill(req.skills[i]!)) return false;
    }
  }

  if (req.otherTalents && req.otherTalents.length > 0) {
    for (let i = 0; i < req.otherTalents.length; i++) {
      const ot = req.otherTalents[i]!;
      const other = world.getSkill(ot.skill);
      if (!other || !other.hasTalent(ot.talent)) return false;
    }
  }

  if (req.anyOf && req.anyOf.length > 0) {
    let anyMet = false;
    for (let i = 0; i < req.anyOf.length; i++) {
      if (meetsRequires(world, skillId, req.anyOf[i])) {
        anyMet = true;
        break;
      }
    }
    if (!anyMet) return false;
  }

  return true;
}

function getCrossSkillIcon(req?: Requires): IconId | undefined {
  if (!req) return undefined;
  if (req.skills && req.skills.length > 0) return req.skills[0]!;
  if (req.otherTalents && req.otherTalents.length > 0) return req.otherTalents[0]!.skill;
  if (req.anyOf) {
    for (let i = 0; i < req.anyOf.length; i++) {
      const found = getCrossSkillIcon(req.anyOf[i]);
      if (found) return found;
    }
  }
  return undefined;
}

export function offerHistoryKey(offer: Offer): string {
  if (offer.kind === 'event') return `event:${offer.eventId}`;
  if (offer.kind === 'learn') return `learn:${offer.skillId}`;
  if (offer.kind === 'talent') return `${offer.skillId}:${offer.talentId}`;
  if (offer.kind === 'fusion') return `fusion:${offer.fusionId}`;
  return `fallback:${offer.fallbackId}`;
}

function buildLearnOffer(def: SkillDef): Offer {
  return {
    kind: 'learn',
    skillId: def.id,
    icon: def.icon,
    title: def.name,
    ribbon: `学习 ${def.name}`,
    tag: '新技能',
    desc: def.desc,
    isEvolution: false,
  };
}

function buildTalentOffer(def: SkillDef, t: TalentDef, nextStack: number): Offer {
  const maxStacks = t.maxStacks ?? 1;
  const isEvo = t.kind === 'evolution';
  const tag = isEvo
    ? '进化'
    : t.kind === 'cross'
      ? '联动'
      : maxStacks > 1
        ? `Lv.${nextStack}/${maxStacks}`
        : '强化';
  return {
    kind: 'talent',
    skillId: def.id,
    talentId: t.id,
    talentKind: t.kind,
    icon: def.icon,
    title: t.name,
    ribbon: `${isEvo ? '进化' : '强化'} ${def.name}`,
    tag,
    desc: generateTalentDesc(t),
    isEvolution: isEvo,
    crossSkillIcon: t.kind === 'cross' ? getCrossSkillIcon(t.requires) : undefined,
  };
}

function fusionOffer(f: FusionDef): Offer {
  return {
    kind: 'fusion',
    fusionId: f.id,
    skills: f.skills,
    icon: `fusion_${f.id}`,
    crossSkillIcon: f.skills[1],
    title: f.name,
    ribbon: f.skills.map((id) => getSkillDef(id)!.name).join(' × '),
    tag: '元素融合',
    desc: f.desc,
    isEvolution: true,
  };
}

function fallbackOffer(fb: FallbackTalentDef): Offer {
  return {
    kind: 'fallback', fallbackId: fb.id, icon: fb.icon, title: fb.name,
    ribbon: '通用强化', tag: '通用', desc: generateFallbackDesc(fb), isEvolution: false,
  };
}

// Rebuild a saved card from trusted definitions, without drawing or consuming a guarantee.
export function restoreOffer(world: World, key: string): Offer | undefined {
  const [kind, id] = key.split(':');
  if (kind === 'event') return BATTLE_EVENTS.flat().find((e) => e.eventId === id);
  if (kind === 'fusion') {
    const f = FUSIONS.find((item) => item.id === id);
    return f && fusionOffer(f);
  }
  if (kind === 'fallback') {
    const f = FALLBACK_TALENTS.find((item) => item.id === id);
    return f && fallbackOffer(f);
  }
  if (kind === 'learn') {
    const def = ALL_SKILLS.find((s) => s.id === id);
    return def && buildLearnOffer(def);
  }
  const inst = world.skills.find((s) => s.id === kind);
  const t = inst?.def.talents.find((item) => item.id === id);
  if (inst && t) return buildTalentOffer(inst.def, t, inst.getTalentStacks(t.id) + 1);
  return undefined;
}

/**
 * Generates 3 roguelike upgrade cards according to all rules in 02 §11:
 * weights, prerequisites, exclusions, max 2 per skill, relevance guarantee,
 * evolution first-eligibility guarantee, anti-drought weight decay, and fallback fill.
 */
export function generateOffers(world: World): Offer[] {
  const candidates: Candidate[] = [];
  const W = OFFER_BALANCE.weights;

  // 1. Learn new skills (only if skill bar < 5)
  if (world.skills.length < PLAYER_BASE.maxSkills) {
    const earlyBoost =
      world.skills.length <= W.earlyLearnMaxSkills &&
      Math.max(1, world.wave.current) <= W.earlyLearnMaxWave
        ? W.earlyLearnMul
        : 1;

    for (let i = 0; i < ALL_SKILLS.length; i++) {
      const def = ALL_SKILLS[i]!;
      if (world.getSkill(def.id)) continue;
      if (!isSkillUnlocked(world, def.id)) continue;
      const key = `learn:${def.id}`;
      const droughtMul =
        (world.offerSeenWithoutPick.get(key) ?? 0) >= OFFER_BALANCE.droughtThreshold
          ? OFFER_BALANCE.droughtWeightMul
          : 1;
      candidates.push({
        key,
        skillId: def.id,
        weight: W.learn * earlyBoost * droughtMul,
        isOwnedTalent: false,
        isNewEvoGuarantee: false,
        offer: buildLearnOffer(def),
      });
    }
  }

  // 2. Talents for owned skills
  for (let sIdx = 0; sIdx < world.skills.length; sIdx++) {
    const inst = world.skills[sIdx]!;
    const def = inst.def;

    // Only the first route represents the shared opportunity in the card pool.
    const entrance = def.talents.find((t) => t.kind === 'evolution');
    for (let tIdx = 0; tIdx < def.talents.length; tIdx++) {
      const t = def.talents[tIdx]!;
      if (t.kind === 'evolution' && (inst.evolved || t !== entrance)) continue;
      const curStacks = inst.getTalentStacks(t.id);
      const maxStacks = t.maxStacks ?? 1;
      if (curStacks >= maxStacks) continue;
      if (!isTierUnlocked(world, def.id, t.tier)) continue;
      if (!meetsRequires(world, def.id, t.requires)) continue;

      // Exclusion check
      if (t.excludes && t.excludes.length > 0) {
        let excluded = false;
        for (let e = 0; e < t.excludes.length; e++) {
          if (inst.hasTalent(t.excludes[e]!)) {
            excluded = true;
            break;
          }
        }
        if (excluded) continue;
      }

      const key = `${def.id}:${t.id}`;
      const baseWeight =
        t.kind === 'evolution'
          ? W.evolution
          : t.kind === 'cross'
            ? W.cross
            : t.kind === 'negative'
              ? W.negative
              : W.normal;
      const droughtMul =
        (world.offerSeenWithoutPick.get(key) ?? 0) >= OFFER_BALANCE.droughtThreshold
          ? OFFER_BALANCE.droughtWeightMul
          : 1;

      const isNewEvoGuarantee = t.kind === 'evolution' && !world.evoGuaranteedShown.has(key);

      candidates.push({
        key,
        skillId: def.id,
        weight: baseWeight * droughtMul,
        isOwnedTalent: true,
        isNewEvoGuarantee,
        offer: buildTalentOffer(def, t, curStacks + 1),
      });
    }
  }

  // 3. Dual-Skill Element Fusions (Phase A-2): guaranteed first time both skills meet minTalentsEach
  for (let fIdx = 0; fIdx < FUSIONS.length; fIdx++) {
    const f = FUSIONS[fIdx]!;
    if (world.hasFusion(f.id)) continue;
    const sA = world.getSkill(f.skills[0]);
    const sB = world.getSkill(f.skills[1]);
    if (!sA || !sB) continue;
    if (sA.totalTalents < f.minTalentsEach || sB.totalTalents < f.minTalentsEach) continue;
    const key = `fusion:${f.id}`;
    const isNewEvoGuarantee = !world.evoGuaranteedShown.has(key);
    candidates.push({
      key,
      skillId: null,
      weight: W.evolution,
      isOwnedTalent: true,
      isNewEvoGuarantee,
      offer: fusionOffer(f),
    });
  }

  const chosen: Candidate[] = [];
  const skillCounts = new Map<SkillId, number>();

  const canPick = (c: Candidate): boolean => {
    if (c.skillId === null) return true;
    return (skillCounts.get(c.skillId) ?? 0) < OFFER_BALANCE.maxPerSkill;
  };

  const accept = (c: Candidate): void => {
    chosen.push(c);
    if (c.skillId !== null) {
      skillCounts.set(c.skillId, (skillCounts.get(c.skillId) ?? 0) + 1);
    }
    const idx = candidates.indexOf(c);
    if (idx !== -1) candidates.splice(idx, 1);
  };

  // Rule 3: Evolution first-time guarantee
  for (let i = 0; i < candidates.length && chosen.length < OFFER_BALANCE.choicesPerPick; i++) {
    const c = candidates[i]!;
    if (c.isNewEvoGuarantee && canPick(c)) {
      world.evoGuaranteedShown.add(c.key);
      accept(c);
      break;
    }
  }

  // Ground-only starters still need a way to answer the first flying wave.
  if (world.skills.length > 0 && world.skills.length < PLAYER_BASE.maxSkills &&
      !world.skills.some((s) => s.def.canHitAir)) {
    const antiAir = candidates.filter((c) => c.offer.kind === 'learn' && getSkillDef(c.offer.skillId)!.canHitAir);
    const option = world.rng.offer.pick(antiAir);
    if (option) accept(option);
  }

  // Rule 1: Weighted draw without replacement, max 2 per skill
  while (chosen.length < OFFER_BALANCE.choicesPerPick && candidates.length > 0) {
    const eligible: Candidate[] = [];
    const weights: number[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i]!;
      if (canPick(c)) {
        eligible.push(c);
        weights.push(c.weight);
      }
    }
    if (eligible.length === 0) break;
    const picked = world.rng.offer.weighted(eligible, weights);
    if (!picked) break;
    accept(picked);
  }

  // Rule 2: Relevance guarantee (if >=2 owned skills, at least 1 card must be a talent for an owned skill)
  if (world.skills.length >= 2 && chosen.length > 0) {
    const hasOwned = chosen.some((c) => c.isOwnedTalent);
    if (!hasOwned) {
      const ownedPool: Candidate[] = [];
      const ownedWeights: number[] = [];
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i]!;
        if (c.isOwnedTalent) {
          ownedPool.push(c);
          ownedWeights.push(c.weight);
        }
      }
      if (ownedPool.length > 0) {
        const replacement = world.rng.offer.weighted(ownedPool, ownedWeights);
        if (replacement) {
          chosen[chosen.length - 1] = replacement;
        }
      }
    }
  }

  const offers: Offer[] = chosen.map((c) => c.offer);

  // Fallback cards when candidate pool < 3
  if (offers.length < OFFER_BALANCE.choicesPerPick) {
    for (let i = 0; i < FALLBACK_TALENTS.length && offers.length < OFFER_BALANCE.choicesPerPick; i++) {
      const fb = FALLBACK_TALENTS[i]!;
      offers.push(fallbackOffer(fb));
    }
  }

  return offers;
}

/**
 * Applies a chosen offer to World and updates anti-drought tracking across shown offers.
 */
export function applyOffer(world: World, chosenOffer: Offer, route: 0 | 1 = 0): void {
  if (chosenOffer.kind === 'event') {
    switch (chosenOffer.eventId) {
      case 'ward':
      case 'repair': {
        const { hp, shield } = wallBenefit(world.wall, chosenOffer.eventId);
        world.wall.hp += hp;
        world.wall.shield += shield;
        if (!hp && !shield) world.progression.rerolls++;
        break;
      }
      case 'overload':
        world.overdriveT = Math.max(world.overdriveT, EVENT_EFFECTS.speedSeconds);
        for (const skill of world.skills) {
          if (!skill.channeling) skill.cdLeft = skill.retryTimer = 0;
        }
        break;
      case 'study':
        world.player.globalDmgPct += EVENT_EFFECTS.damagePct;
        break;
      case 'focus':
        world.progression.rerolls += EVENT_EFFECTS.rerolls;
        break;
      case 'insight':
        world.progression.pendingPicks++;
        break;
    }
    return;
  }
  const chosenKey = offerHistoryKey(chosenOffer);
  const shown = world.progression.offers;

  if (shown) {
    for (let i = 0; i < shown.length; i++) {
      const k = offerHistoryKey(shown[i]!);
      if (k === chosenKey) {
        world.offerSeenWithoutPick.delete(k);
      } else {
        world.offerSeenWithoutPick.set(k, (world.offerSeenWithoutPick.get(k) ?? 0) + 1);
      }
    }
  }

  if (chosenOffer.kind === 'learn') {
    const def = getSkillDef(chosenOffer.skillId);
    if (def) {
      world.learnSkill(def, SKILL_SCHEDULE.newSkillInitialCd);
    }
    return;
  }

  if (chosenOffer.kind === 'talent') {
    const talent = chosenOffer.isEvolution
      ? evolutionPaths(getSkillDef(chosenOffer.skillId)!)[route]!.id
      : chosenOffer.talentId;
    world.addSkillTalent(chosenOffer.skillId, talent);
    return;
  }

  if (chosenOffer.kind === 'fusion') {
    world.unlockFusion(chosenOffer.fusionId);
    return;
  }

  // Fallback cards
  const fb = getFallbackTalent(chosenOffer.fallbackId);
  if (!fb) return;

  if (fb.id === 'wall_repair') {
    const heal = Math.round(world.wall.max * fb.value);
    world.wall.hp = Math.min(world.wall.max, world.wall.hp + heal);
  } else if (fb.id === 'wall_fortify') {
    const gain = Math.round(world.wall.max * fb.value);
    world.wall.max += gain;
    world.wall.hp += gain;
  } else if (fb.id === 'arcane_study') {
    world.player.globalDmgPct += fb.value;
  }
}

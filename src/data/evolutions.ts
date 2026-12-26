import type { SkillDef } from '../sim/types';

// Keep route order identical in the card, simulator and debug panel.
export function evolutionPaths(def: SkillDef) {
  return def.talents.filter((t) => t.kind === 'evolution');
}

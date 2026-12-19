import type { FallbackTalentDef, TalentDef } from '../sim/types';

function formatNum(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 100) / 100);
}

function formatPct(v: number): string {
  return formatNum(Math.round(v * 1000) / 10);
}

/**
 * Populates a TalentDef's `descTpl` automatically from its `effects` and `params` (02 §11.3).
 * Guarantees card descriptions can never drift from actual numeric data.
 */
export function generateTalentDesc(talent: TalentDef): string {
  const vars: Record<string, string> = {};

  for (let i = 0; i < talent.effects.length; i++) {
    const eff = talent.effects[i]!;
    const key = eff.tplKey ?? eff.stat;

    if (eff.stat === 'dmgPct') {
      vars[key] = formatPct(eff.value);
      vars[`${key}Pct`] = formatPct(eff.value);
      continue;
    }

    if (eff.op === 'mul') {
      vars[`${key}Mul`] = formatNum(eff.value);
      vars[`${key}MulPct`] = formatPct(eff.value);
      vars[`${key}GainPct`] = formatPct(eff.value - 1);
      vars[key] = formatNum(eff.value);
    } else {
      vars[key] = formatNum(eff.value);
      vars[`${key}Pct`] = formatPct(eff.value);
    }
  }

  if (talent.params) {
    for (const [k, v] of Object.entries(talent.params)) {
      vars[k] = formatNum(v);
      vars[`${k}Pct`] = formatPct(v);
    }
  }

  return talent.descTpl.replace(/\{(\w+)\}/g, (_match, k: string) => vars[k] ?? `{${k}}`);
}

export function generateFallbackDesc(def: FallbackTalentDef): string {
  const vars: Record<string, string> = {
    value: formatNum(def.value),
    valuePct: formatPct(def.value),
  };
  return def.descTpl.replace(/\{(\w+)\}/g, (_match, k: string) => vars[k] ?? `{${k}}`);
}

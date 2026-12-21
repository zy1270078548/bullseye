/**
 * Crisp 16x16 pixel-grid SVG UI icon library (zero Unicode emojis, zero runtime deps).
 * Uses `shape-rendering="crispEdges"` so every icon aligns with the modern dark pixel-art aesthetic.
 */
export type PixelIconName =
  | 'coin'
  | 'gem'
  | 'sword'
  | 'stage'
  | 'book'
  | 'talent'
  | 'codex'
  | 'trophy'
  | 'settings'
  | 'star'
  | 'star_off'
  | 'flame'
  | 'shield'
  | 'skull'
  | 'dice'
  | 'lock'
  | 'back'
  | 'target'
  | 'air'
  | 'ground'
  | 'build'
  | 'sparkle'
  | 'check'
  | 'plus'
  | 'gift'
  | 'crown'
  | 'bolt'
  | 'leaf'
  | 'clock'
  | 'wing'
  | 'forge'
  | 'sound_on'
  | 'sound_off'
  | 'play'
  | 'retry'
  | 'home'
  | 'info';

const ICON_PATHS: Readonly<Record<PixelIconName, string>> = {
  coin: `
    <rect x="4" y="2" width="8" height="12" fill="#f59e0b"/>
    <rect x="2" y="4" width="12" height="8" fill="#f59e0b"/>
    <rect x="4" y="3" width="8" height="10" fill="#ffd166"/>
    <rect x="3" y="4" width="10" height="8" fill="#ffd166"/>
    <rect x="6" y="5" width="4" height="6" fill="#d97706"/>
    <rect x="7" y="6" width="2" height="4" fill="#fef08a"/>
    <rect x="4" y="4" width="2" height="2" fill="#fffbeb"/>
  `,
  gem: `
    <rect x="5" y="2" width="6" height="2" fill="#67e8f9"/>
    <rect x="3" y="4" width="10" height="3" fill="#22d3ee"/>
    <rect x="4" y="7" width="8" height="3" fill="#06b6d4"/>
    <rect x="6" y="10" width="4" height="2" fill="#0891b2"/>
    <rect x="7" y="12" width="2" height="2" fill="#0e7490"/>
    <rect x="5" y="4" width="3" height="2" fill="#cffafe"/>
    <rect x="9" y="5" width="2" height="2" fill="#a5f3fc"/>
  `,
  sword: `
    <rect x="11" y="2" width="3" height="3" fill="#e2e8f0"/>
    <rect x="9" y="4" width="3" height="3" fill="#cbd5e1"/>
    <rect x="7" y="6" width="3" height="3" fill="#94a3b8"/>
    <rect x="10" y="3" width="2" height="2" fill="#ffffff"/>
    <rect x="4" y="8" width="5" height="2" fill="#ffd166"/>
    <rect x="6" y="10" width="2" height="2" fill="#ffd166"/>
    <rect x="3" y="11" width="3" height="3" fill="#b45309"/>
    <rect x="2" y="12" width="2" height="2" fill="#f59e0b"/>
  `,
  stage: `
    <rect x="2" y="3" width="12" height="10" fill="#475569"/>
    <rect x="3" y="4" width="10" height="8" fill="#334155"/>
    <rect x="4" y="5" width="3" height="3" fill="#34d399"/>
    <rect x="7" y="7" width="3" height="2" fill="#fbbf24"/>
    <rect x="10" y="5" width="2" height="4" fill="#f87171"/>
    <rect x="4" y="10" width="8" height="1" fill="#94a3b8"/>
  `,
  book: `
    <rect x="3" y="2" width="10" height="12" fill="#991b1b"/>
    <rect x="4" y="3" width="8" height="10" fill="#dc2626"/>
    <rect x="3" y="2" width="2" height="12" fill="#7f1d1d"/>
    <rect x="6" y="4" width="5" height="2" fill="#ffd166"/>
    <rect x="7" y="7" width="3" height="3" fill="#fef08a"/>
    <rect x="4" y="12" width="8" height="1" fill="#f8fafc"/>
  `,
  talent: `
    <rect x="8" y="1" width="4" height="2" fill="#ffd166"/>
    <rect x="6" y="3" width="5" height="2" fill="#fbbf24"/>
    <rect x="4" y="5" width="6" height="2" fill="#ffd166"/>
    <rect x="5" y="7" width="7" height="2" fill="#f59e0b"/>
    <rect x="7" y="9" width="4" height="2" fill="#fbbf24"/>
    <rect x="5" y="11" width="4" height="2" fill="#ffd166"/>
    <rect x="4" y="13" width="3" height="2" fill="#fef08a"/>
  `,
  codex: `
    <rect x="2" y="3" width="12" height="10" fill="#1e3a8a"/>
    <rect x="3" y="4" width="4" height="8" fill="#dbeafe"/>
    <rect x="9" y="4" width="4" height="8" fill="#bfdbfe"/>
    <rect x="7" y="4" width="2" height="8" fill="#60a5fa"/>
    <rect x="4" y="6" width="2" height="1" fill="#1e40af"/>
    <rect x="4" y="8" width="2" height="1" fill="#1e40af"/>
    <rect x="10" y="6" width="2" height="1" fill="#1e40af"/>
    <rect x="10" y="8" width="2" height="1" fill="#1e40af"/>
  `,
  trophy: `
    <rect x="4" y="2" width="8" height="6" fill="#ffd166"/>
    <rect x="2" y="3" width="2" height="3" fill="#f59e0b"/>
    <rect x="12" y="3" width="2" height="3" fill="#f59e0b"/>
    <rect x="5" y="3" width="2" height="3" fill="#fef08a"/>
    <rect x="6" y="8" width="4" height="2" fill="#f59e0b"/>
    <rect x="7" y="10" width="2" height="2" fill="#d97706"/>
    <rect x="4" y="12" width="8" height="2" fill="#b45309"/>
  `,
  settings: `
    <rect x="6" y="2" width="4" height="2" fill="#94a3b8"/>
    <rect x="6" y="12" width="4" height="2" fill="#94a3b8"/>
    <rect x="2" y="6" width="2" height="4" fill="#94a3b8"/>
    <rect x="12" y="6" width="2" height="4" fill="#94a3b8"/>
    <rect x="4" y="4" width="8" height="8" fill="#cbd5e1"/>
    <rect x="6" y="6" width="4" height="4" fill="#1e293b"/>
  `,
  star: `
    <rect x="7" y="1" width="2" height="3" fill="#ffd166"/>
    <rect x="2" y="5" width="12" height="2" fill="#ffd166"/>
    <rect x="4" y="7" width="8" height="3" fill="#f59e0b"/>
    <rect x="3" y="10" width="4" height="2" fill="#f59e0b"/>
    <rect x="9" y="10" width="4" height="2" fill="#f59e0b"/>
    <rect x="2" y="12" width="3" height="2" fill="#d97706"/>
    <rect x="11" y="12" width="3" height="2" fill="#d97706"/>
    <rect x="6" y="5" width="4" height="3" fill="#fef08a"/>
  `,
  star_off: `
    <rect x="7" y="1" width="2" height="3" fill="#475569"/>
    <rect x="2" y="5" width="12" height="2" fill="#475569"/>
    <rect x="4" y="7" width="8" height="3" fill="#334155"/>
    <rect x="3" y="10" width="4" height="2" fill="#334155"/>
    <rect x="9" y="10" width="4" height="2" fill="#334155"/>
    <rect x="2" y="12" width="3" height="2" fill="#1e293b"/>
    <rect x="11" y="12" width="3" height="2" fill="#1e293b"/>
  `,
  flame: `
    <rect x="7" y="1" width="2" height="3" fill="#fb923c"/>
    <rect x="5" y="4" width="6" height="3" fill="#f97316"/>
    <rect x="3" y="7" width="10" height="5" fill="#ea580c"/>
    <rect x="5" y="12" width="6" height="2" fill="#dc2626"/>
    <rect x="6" y="7" width="4" height="4" fill="#fde047"/>
    <rect x="7" y="9" width="2" height="3" fill="#fffbeb"/>
  `,
  shield: `
    <rect x="3" y="2" width="10" height="6" fill="#38bdf8"/>
    <rect x="4" y="8" width="8" height="3" fill="#0284c7"/>
    <rect x="6" y="11" width="4" height="2" fill="#0369a1"/>
    <rect x="7" y="13" width="2" height="1" fill="#075985"/>
    <rect x="5" y="4" width="3" height="4" fill="#bae6fd"/>
  `,
  skull: `
    <rect x="4" y="2" width="8" height="7" fill="#e2e8f0"/>
    <rect x="3" y="4" width="10" height="4" fill="#f8fafc"/>
    <rect x="5" y="9" width="6" height="3" fill="#cbd5e1"/>
    <rect x="5" y="5" width="2" height="2" fill="#0f172a"/>
    <rect x="9" y="5" width="2" height="2" fill="#0f172a"/>
    <rect x="6" y="11" width="1" height="2" fill="#0f172a"/>
    <rect x="9" y="11" width="1" height="2" fill="#0f172a"/>
  `,
  dice: `
    <rect x="2" y="2" width="12" height="12" fill="#e2e8f0"/>
    <rect x="3" y="3" width="10" height="10" fill="#f8fafc"/>
    <rect x="4" y="4" width="2" height="2" fill="#1e293b"/>
    <rect x="10" y="4" width="2" height="2" fill="#1e293b"/>
    <rect x="7" y="7" width="2" height="2" fill="#ef4444"/>
    <rect x="4" y="10" width="2" height="2" fill="#1e293b"/>
    <rect x="10" y="10" width="2" height="2" fill="#1e293b"/>
  `,
  lock: `
    <rect x="5" y="2" width="6" height="2" fill="#94a3b8"/>
    <rect x="4" y="4" width="2" height="3" fill="#94a3b8"/>
    <rect x="10" y="4" width="2" height="3" fill="#94a3b8"/>
    <rect x="3" y="7" width="10" height="7" fill="#64748b"/>
    <rect x="4" y="8" width="8" height="5" fill="#475569"/>
    <rect x="7" y="9" width="2" height="3" fill="#0f172a"/>
  `,
  back: `
    <rect x="7" y="3" width="2" height="2" fill="currentColor"/>
    <rect x="5" y="5" width="2" height="2" fill="currentColor"/>
    <rect x="3" y="7" width="10" height="2" fill="currentColor"/>
    <rect x="5" y="9" width="2" height="2" fill="currentColor"/>
    <rect x="7" y="11" width="2" height="2" fill="currentColor"/>
  `,
  target: `
    <rect x="5" y="2" width="6" height="2" fill="#38bdf8"/>
    <rect x="5" y="12" width="6" height="2" fill="#38bdf8"/>
    <rect x="2" y="5" width="2" height="6" fill="#38bdf8"/>
    <rect x="12" y="5" width="2" height="6" fill="#38bdf8"/>
    <rect x="7" y="1" width="2" height="4" fill="#bae6fd"/>
    <rect x="7" y="11" width="2" height="4" fill="#bae6fd"/>
    <rect x="1" y="7" width="4" height="2" fill="#bae6fd"/>
    <rect x="11" y="7" width="4" height="2" fill="#bae6fd"/>
    <rect x="7" y="7" width="2" height="2" fill="#ffd166"/>
  `,
  air: `
    <rect x="2" y="5" width="5" height="2" fill="#7dd3fc"/>
    <rect x="9" y="5" width="5" height="2" fill="#7dd3fc"/>
    <rect x="4" y="7" width="8" height="2" fill="#38bdf8"/>
    <rect x="6" y="9" width="4" height="2" fill="#0284c7"/>
    <rect x="7" y="4" width="2" height="3" fill="#e0f2fe"/>
  `,
  ground: `
    <rect x="2" y="10" width="12" height="3" fill="#a16207"/>
    <rect x="2" y="8" width="12" height="2" fill="#4ade80"/>
    <rect x="4" y="6" width="2" height="2" fill="#22c55e"/>
    <rect x="10" y="6" width="2" height="2" fill="#22c55e"/>
  `,
  build: `
    <rect x="3" y="3" width="6" height="4" fill="#cbd5e1"/>
    <rect x="4" y="4" width="4" height="2" fill="#f8fafc"/>
    <rect x="8" y="6" width="2" height="2" fill="#b45309"/>
    <rect x="9" y="8" width="2" height="2" fill="#d97706"/>
    <rect x="10" y="10" width="3" height="3" fill="#b45309"/>
  `,
  sparkle: `
    <rect x="7" y="1" width="2" height="14" fill="#ffd166"/>
    <rect x="1" y="7" width="14" height="2" fill="#ffd166"/>
    <rect x="5" y="5" width="6" height="6" fill="#fef08a"/>
    <rect x="7" y="7" width="2" height="2" fill="#ffffff"/>
  `,
  check: `
    <rect x="2" y="8" width="2" height="2" fill="#4ade80"/>
    <rect x="4" y="10" width="2" height="2" fill="#4ade80"/>
    <rect x="6" y="10" width="2" height="2" fill="#22c55e"/>
    <rect x="8" y="8" width="2" height="2" fill="#22c55e"/>
    <rect x="10" y="6" width="2" height="2" fill="#4ade80"/>
    <rect x="12" y="4" width="2" height="2" fill="#86efac"/>
  `,
  plus: `
    <rect x="7" y="3" width="2" height="10" fill="currentColor"/>
    <rect x="3" y="7" width="10" height="2" fill="currentColor"/>
  `,
  gift: `
    <rect x="3" y="5" width="10" height="9" fill="#ef4444"/>
    <rect x="2" y="4" width="12" height="3" fill="#f87171"/>
    <rect x="7" y="4" width="2" height="10" fill="#ffd166"/>
    <rect x="3" y="8" width="10" height="2" fill="#ffd166"/>
    <rect x="4" y="2" width="3" height="2" fill="#fef08a"/>
    <rect x="9" y="2" width="3" height="2" fill="#fef08a"/>
  `,
  crown: `
    <rect x="2" y="5" width="2" height="7" fill="#ffd166"/>
    <rect x="12" y="5" width="2" height="7" fill="#ffd166"/>
    <rect x="7" y="3" width="2" height="9" fill="#ffd166"/>
    <rect x="2" y="9" width="12" height="3" fill="#f59e0b"/>
    <rect x="4" y="7" width="8" height="2" fill="#ffd166"/>
    <rect x="7" y="10" width="2" height="1" fill="#ef4444"/>
  `,
  bolt: `
    <rect x="8" y="1" width="4" height="3" fill="#c084fc"/>
    <rect x="5" y="4" width="5" height="3" fill="#a855f7"/>
    <rect x="6" y="7" width="6" height="3" fill="#e9d5ff"/>
    <rect x="4" y="10" width="5" height="3" fill="#a855f7"/>
    <rect x="3" y="13" width="3" height="2" fill="#c084fc"/>
  `,
  leaf: `
    <rect x="7" y="2" width="6" height="4" fill="#4ade80"/>
    <rect x="4" y="5" width="7" height="5" fill="#22c55e"/>
    <rect x="3" y="9" width="5" height="3" fill="#16a34a"/>
    <rect x="2" y="12" width="3" height="2" fill="#15803d"/>
    <rect x="6" y="6" width="3" height="2" fill="#bbf7d0"/>
  `,
  clock: `
    <rect x="4" y="2" width="8" height="12" fill="#94a3b8"/>
    <rect x="2" y="4" width="12" height="8" fill="#94a3b8"/>
    <rect x="4" y="4" width="8" height="8" fill="#1e293b"/>
    <rect x="7" y="5" width="2" height="4" fill="#ffd166"/>
    <rect x="7" y="8" width="4" height="2" fill="#38bdf8"/>
  `,
  wing: `
    <rect x="2" y="4" width="5" height="3" fill="#a78bfa"/>
    <rect x="9" y="4" width="5" height="3" fill="#a78bfa"/>
    <rect x="4" y="7" width="8" height="3" fill="#7c3aed"/>
    <rect x="6" y="10" width="4" height="2" fill="#c4b5fd"/>
  `,
  forge: `
    <rect x="4" y="3" width="8" height="3" fill="#c084fc"/>
    <rect x="6" y="6" width="4" height="2" fill="#ffd166"/>
    <rect x="2" y="8" width="12" height="3" fill="#94a3b8"/>
    <rect x="4" y="11" width="8" height="3" fill="#64748b"/>
    <rect x="7" y="2" width="2" height="2" fill="#ffffff"/>
  `,
  sound_on: `
    <rect x="2" y="6" width="3" height="4" fill="#cbd5e1"/>
    <rect x="5" y="4" width="3" height="8" fill="#f8fafc"/>
    <rect x="10" y="5" width="2" height="6" fill="#38bdf8"/>
    <rect x="13" y="3" width="2" height="10" fill="#7dd3fc"/>
  `,
  sound_off: `
    <rect x="2" y="6" width="3" height="4" fill="#64748b"/>
    <rect x="5" y="4" width="3" height="8" fill="#94a3b8"/>
    <rect x="10" y="5" width="2" height="2" fill="#ef4444"/>
    <rect x="12" y="7" width="2" height="2" fill="#ef4444"/>
    <rect x="10" y="9" width="2" height="2" fill="#ef4444"/>
    <rect x="14" y="5" width="2" height="2" fill="#ef4444"/>
    <rect x="14" y="9" width="2" height="2" fill="#ef4444"/>
  `,
  play: `
    <rect x="4" y="2" width="2" height="12" fill="currentColor"/>
    <rect x="6" y="4" width="3" height="8" fill="currentColor"/>
    <rect x="9" y="6" width="3" height="4" fill="currentColor"/>
    <rect x="12" y="7" width="2" height="2" fill="currentColor"/>
  `,
  retry: `
    <rect x="5" y="2" width="6" height="2" fill="currentColor"/>
    <rect x="3" y="4" width="2" height="8" fill="currentColor"/>
    <rect x="5" y="12" width="6" height="2" fill="currentColor"/>
    <rect x="11" y="4" width="2" height="3" fill="currentColor"/>
    <rect x="9" y="6" width="5" height="2" fill="currentColor"/>
  `,
  home: `
    <rect x="7" y="2" width="2" height="2" fill="currentColor"/>
    <rect x="5" y="4" width="6" height="2" fill="currentColor"/>
    <rect x="3" y="6" width="10" height="2" fill="currentColor"/>
    <rect x="4" y="8" width="8" height="6" fill="currentColor"/>
    <rect x="7" y="10" width="2" height="4" fill="#1e293b"/>
  `,
  info: `
    <rect x="4" y="2" width="8" height="12" fill="#38bdf8"/>
    <rect x="2" y="4" width="12" height="8" fill="#38bdf8"/>
    <rect x="7" y="4" width="2" height="2" fill="#0f172a"/>
    <rect x="7" y="7" width="2" height="5" fill="#0f172a"/>
  `,
};

/**
 * Returns an inline pixel-crisp SVG string for DOM UI components.
 */
export function pxIcon(name: PixelIconName, size = 16, extraClass = ''): string {
  const cls = extraClass ? `px-ico ${extraClass}` : 'px-ico';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

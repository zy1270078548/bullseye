import { clamp, TAU } from '../../core/math';
import { PLAYER_BASE } from '../../data/balance';
import { getSkillEffectiveRange, getSkillRangeDef } from '../../data/skillRanges';
import { STRINGS } from '../../data/strings.zh';
import type { HitZone } from '../../platform/input';
import type { SkillInstanceView, WorldReadonlyView } from '../../sim/types';
import { drawShieldIcon, FONT_STACK, roundedRect } from '../doodle';
import { getCachedIconCanvas } from '../icons';
import { PALETTE } from '../palette';

export interface HudHitHandlers {
  onPause: () => void;
  onToggleSpeed: () => void;
  onOpenBuild: () => void;
  onSkillTap: (skillIndex: number) => void;
  onSkillHoldStart: (skillIndex: number) => void;
  onSkillHoldEnd: () => void;
}

const BUILD_BTN_CX = 60;
const BUILD_BTN_SIZE = 54;
const SKILL_SLOT_SIZE = 54;
const SKILL_SLOT_RADIUS = 27;
const SKILL_SLOT_FIRST_X = 144;
const SKILL_SLOT_SPACING = 84;

function formatTimer(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export function buildBattleHitZones(
  world: WorldReadonlyView,
  handlers: HudHitHandlers,
): HitZone[] {
  const layout = world.layout;
  const zones: HitZone[] = [];

  zones.push({
    kind: 'rect',
    id: 'hud_pause',
    x: 12,
    y: layout.HUD_TOP,
    w: 56,
    h: 52,
    onTap: handlers.onPause,
  });

  zones.push({
    kind: 'rect',
    id: 'hud_speed',
    x: layout.W - 84,
    y: layout.WIZARD_Y - 24,
    w: 70,
    h: 46,
    onTap: handlers.onToggleSpeed,
  });

  zones.push({
    kind: 'rect',
    id: 'hud_build',
    x: 10,
    y: layout.SKILLBAR_Y - 40,
    w: 94,
    h: 82,
    onTap: handlers.onOpenBuild,
  });

  for (let i = 0; i < PLAYER_BASE.maxSkills; i++) {
    const sx = SKILL_SLOT_FIRST_X + i * SKILL_SLOT_SPACING;
    const idx = i;
    zones.push({
      kind: 'circle',
      id: `hud_skill_${i}`,
      cx: sx,
      cy: layout.SKILLBAR_Y,
      r: SKILL_SLOT_RADIUS + 6,
      onTap: () => handlers.onSkillTap(idx),
      onLongPress: () => handlers.onSkillHoldStart(idx),
      onHoldEnd: () => handlers.onSkillHoldEnd(),
    });
  }

  return zones;
}

/**
 * Draws a crisp 12x12 pixel skull icon at (x, y) for the top HUD kill counter (zero emojis).
 */
function drawPixelSkull(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const p = 2;
  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(x - p * 2, y - p * 3, p * 4, p * 4);
  ctx.fillRect(x - p * 3, y - p * 2, p * 6, p * 2);
  ctx.fillRect(x - p * 1.5, y + p, p * 3, p * 1.5);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(x - p * 2, y - p, p, p);
  ctx.fillRect(x + p, y - p, p, p);
}

/**
 * Draws a crisp pixel arcane scroll emblem inside the leftmost Build dock button.
 */
function drawPixelBuildScroll(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const p = 2;
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(cx - p * 5, cy - p * 6, p * 10, p * 11);
  ctx.fillStyle = '#9333ea';
  ctx.fillRect(cx - p * 4, cy - p * 5, p * 8, p * 9);
  ctx.fillStyle = '#c084fc';
  ctx.fillRect(cx - p * 3, cy - p * 4, p * 6, p * 7);
  // Crisp rune lines on scroll
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(cx - p * 2, cy - p * 3, p * 4, p);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - p * 2, cy - p, p * 4, p);
  ctx.fillRect(cx - p * 2, cy + p, p * 3, p);
}

/**
 * Draws the live battlefield attack range preview when holding/tapping a bottom skill icon.
 */
export function drawSkillRangePreview(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  skillIndex: number,
  renderTime: number,
  alpha = 1,
): void {
  const skill = world.skills[skillIndex];
  if (!skill || alpha <= 0.01) return;

  const layout = world.layout;
  const rDef = getSkillRangeDef(skill.id);
  const rangePx = getSkillEffectiveRange(skill);
  const topY = Math.max(layout.SPAWN_Y + 8, layout.WALL_Y - rangePx);

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  if (rDef.shape === 'ellipse') {
    const cx = layout.NOVA_X;
    const cy = layout.NOVA_Y;
    const rx = rangePx;
    const ry = rangePx * 0.75;

    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, TAU);
    ctx.lineTo(cx + rx, layout.WALL_Y);
    ctx.lineTo(cx - rx, layout.WALL_Y);
    ctx.closePath();
    ctx.fillStyle = `${rDef.color}2e`;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, TAU);
    ctx.strokeStyle = rDef.color;
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 6]);
    ctx.lineDashOffset = -renderTime * 28;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    const left = layout.FIELD_LEFT;
    const right = layout.FIELD_RIGHT;
    const w = right - left;
    const h = Math.max(10, layout.WALL_Y - topY);

    const grad = ctx.createLinearGradient(0, topY, 0, layout.WALL_Y);
    grad.addColorStop(0, `${rDef.color}38`);
    grad.addColorStop(1, `${rDef.color}0a`);
    ctx.fillStyle = grad;
    ctx.fillRect(left, topY, w, h);

    if (rDef.shape === 'band') {
      ctx.strokeStyle = `${rDef.color}66`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(left + 2, topY);
      ctx.lineTo(left + 2, layout.WALL_Y);
      ctx.moveTo(right - 2, topY);
      ctx.lineTo(right - 2, layout.WALL_Y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = rDef.color;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 6]);
    ctx.lineDashOffset = -renderTime * 30;
    ctx.beginPath();
    if (rDef.shape === 'arc') {
      const sag = Math.min(24, rangePx * 0.045);
      ctx.moveTo(left, topY + sag);
      ctx.quadraticCurveTo(layout.W * 0.5, topY - sag * 0.6, right, topY + sag);
    } else {
      ctx.moveTo(left, topY);
      ctx.lineTo(right, topY);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const airTag = skill.def.canHitAir ? '可对空' : '仅地面';
  const label = `${skill.def.name} · 射程 ${rangePx} · ${rDef.tierLabel} · ${airTag}`;
  ctx.font = `900 13.5px ${FONT_STACK}`;
  const textW = ctx.measureText(label).width;
  const pillW = Math.min(layout.W - 36, textW + 24);
  const pillH = 28;
  const pillX = (layout.W - pillW) * 0.5;
  const pillY = clamp(
    rDef.shape === 'ellipse' ? layout.NOVA_Y - rangePx * 0.75 - 36 : topY - 36,
    layout.HUD_TOP + 76,
    layout.WALL_Y - 46,
  );

  ctx.fillStyle = 'rgba(15, 20, 32, 0.92)';
  roundedRect(ctx, pillX, pillY, pillW, pillH, 6);
  ctx.fill();
  ctx.strokeStyle = rDef.color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = PALETTE.white;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, layout.W * 0.5, pillY + pillH * 0.5 + 0.5);

  ctx.restore();
}

/**
 * Renders the sleek modern dark indie pixel-art HUD matching our approved concept:
 * translucent dark slate top bar, glowing gold pixel XP bar, clean Boss HP bars,
 * speed pill, and dark bottom pixel dock with Build button + 5 square-rounded pixel skill slots.
 */
export function drawHudLayer(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  speed: 1 | 2 | 3,
  levelUpFlashT: number,
  isLandscape: boolean,
  previewSkillIndex = -1,
  renderTime = 0,
  buildPanelOpen = false,
): void {
  const layout = world.layout;
  const hudY = layout.HUD_TOP;
  const barW = layout.W - 24;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Sleek dark translucent top HUD header (combines status row + gold XP bar inside one clean dock)
  ctx.fillStyle = 'rgba(20, 26, 40, 0.9)';
  roundedRect(ctx, 12, hudY, barW, 66, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(14, hudY + 1, barW - 4, 2);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(12, hudY + 64, barW, 3);

  // Pause icon button
  ctx.fillStyle = PALETTE.surface;
  roundedRect(ctx, 20, hudY + 8, 34, 32, 6);
  ctx.fill();
  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(30, hudY + 15, 4, 18);
  ctx.fillRect(39, hudY + 15, 4, 18);

  // Wave, pixel skull kills, timer, stage short name
  ctx.textBaseline = 'middle';
  ctx.font = `900 15px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.gold;
  const waveText =
    world.wave.total > 0
      ? `波次 ${Math.max(1, world.wave.current)}/${world.wave.total}`
      : `无尽 ${Math.max(1, world.wave.current)}`;
  ctx.fillText(waveText, 64, hudY + 24);

  drawPixelSkull(ctx, 208, hudY + 24);
  ctx.fillStyle = PALETTE.white;
  ctx.fillText(`${world.stats.kills}`, 220, hudY + 24);

  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `800 14px ${FONT_STACK}`;
  ctx.fillText(formatTimer(world.time), 356, hudY + 24);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `800 13.5px ${FONT_STACK}`;
  const stageTag =
    world.ascension > 0 && !world.stage.endless
      ? `${world.stage.shortName} · 苦难${world.ascension}`
      : world.stage.shortName;
  ctx.fillText(stageTag, layout.W - 22, hudY + 24);

  // 2. Thin glowing gold pixel XP bar neatly integrated inside top header
  const expY = hudY + 47;
  const expX = 20;
  const expW = barW - 76;
  const expRatio =
    world.progression.xpNeed > 0
      ? clamp(world.progression.xp / world.progression.xpNeed, 0, 1)
      : 0;

  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(expX - 2, expY - 2, expW + 4, 13);
  ctx.fillStyle = '#111622';
  ctx.fillRect(expX, expY, expW, 9);

  if (expRatio > 0) {
    const fillW = Math.max(4, Math.round(expW * expRatio));
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(expX, expY, fillW, 9);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(expX, expY, fillW, 3);
  }

  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 12.5px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(`Lv.${world.progression.level}`, layout.W - 22, expY + 5);

  // Live Supply Crate Overdrive buff badge so players clearly see 15s CD boost in action
  if (world.overdriveT > 0) {
    const pulse = 0.85 + 0.15 * Math.sin(renderTime * 10);
    const pillW = 204;
    const pillH = 24;
    const pillX = Math.round((layout.W - pillW) * 0.5);
    const pillY = hudY + 72;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(20, 26, 40, 0.92)';
    roundedRect(ctx, pillX, pillY, pillW, pillH, 6);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.font = `900 12px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`奥术过载 ${world.overdriveT.toFixed(1)}s · 冷却×1.6`, layout.W * 0.5, pillY + pillH * 0.5 + 0.5);
    ctx.restore();
  }

  // 3. Boss HP Bars (up to 2 stacked)
  let bossSlot = 0;
  for (let i = 0; i < world.monsters.length && bossSlot < 2; i++) {
    const boss = world.monsters[i]!;
    if (!boss.alive || boss.rank !== 'boss') continue;
    const bw = 340;
    const bh = 20;
    const bx = Math.round((layout.W - bw) * 0.5);
    const by = hudY + 76 + bossSlot * (bh + 6);
    const ratio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;

    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = '#18131d';
    ctx.fillRect(bx, by, bw, bh);

    if (ratio > 0) {
      const fw = Math.max(4, Math.round(bw * ratio));
      ctx.fillStyle = boss.bossPhase === 2 ? '#dc2626' : '#ef4444';
      ctx.fillRect(bx, by, fw, bh);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(bx, by, fw, 3);
    }

    if (boss.shield > 0 && boss.maxHp > 0) {
      const sw = Math.max(4, Math.round(bw * clamp(boss.shield / boss.maxHp, 0, 1)));
      ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.fillRect(bx, by, sw, bh);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(bx, by, sw, 3);
      drawShieldIcon(ctx, bx - 15, by + bh * 0.5, 10);
    }

    // Enrage threshold tick
    const enrageX = bx + Math.round(bw * 0.5);
    ctx.fillStyle = PALETTE.ink;
    ctx.fillRect(enrageX, by, 2, bh);

    ctx.font = `900 12.5px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineJoin = 'round';
    const phaseTag = boss.bossPhase === 2 ? ' [狂暴]' : '';
    const shieldTag = boss.shield > 0 ? ` [+${Math.ceil(boss.shield)}]` : '';
    const bTxt = `BOSS ${boss.name}${phaseTag}  ${Math.ceil(boss.hp)}/${Math.ceil(boss.maxHp)}${shieldTag}`;
    ctx.strokeText(bTxt, layout.W * 0.5, by + bh * 0.5 + 0.5);
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(bTxt, layout.W * 0.5, by + bh * 0.5 + 0.5);
    bossSlot++;
  }

  // 4. Speed toggle pill [1× / 2×] right of wizard
  const spX = layout.W - 80;
  const spY = layout.WIZARD_Y - 18;
  const spW = 62;
  const spH = 38;
  ctx.fillStyle = PALETTE.ink;
  roundedRect(ctx, spX, spY + 3, spW, spH, 7);
  ctx.fill();
  ctx.fillStyle = speed > 1 ? PALETTE.gold : PALETTE.surface;
  roundedRect(ctx, spX, spY, spW, spH, 7);
  ctx.fill();
  ctx.fillStyle = speed > 1 ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.08)';
  ctx.fillRect(spX + 3, spY + 1, spW - 6, 2);

  ctx.fillStyle = speed > 1 ? '#141926' : PALETTE.white;
  ctx.font = `900 17px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${speed}×`, spX + spW * 0.5, spY + spH * 0.5 + 1);

  // 5. Sleek dark pixel bottom dock housing Build button + 5 square-rounded pixel skill slots
  const dockX = 16;
  const dockW = layout.W - 32;
  const dockH = 72;
  const dockY = Math.round(layout.SKILLBAR_Y - dockH * 0.5);
  ctx.fillStyle = 'rgba(18, 24, 37, 0.94)';
  roundedRect(ctx, dockX, dockY, dockW, dockH, 10);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(dockX + 4, dockY + 1, dockW - 8, 2);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(dockX + 2, dockY + dockH - 2, dockW - 4, 3);

  // Leftmost single-click Quick Build button (clear pixel scroll + "构筑" label + top-right count badge)
  {
    const bx = Math.round(BUILD_BTN_CX - BUILD_BTN_SIZE * 0.5);
    const by = Math.round(layout.SKILLBAR_Y - BUILD_BTN_SIZE * 0.5);
    const hasFusion = world.fusions.size > 0;
    ctx.save();
    ctx.fillStyle = PALETTE.ink;
    roundedRect(ctx, bx, by + 3, BUILD_BTN_SIZE, BUILD_BTN_SIZE, 8);
    ctx.fill();
    ctx.fillStyle = buildPanelOpen ? '#4c1d95' : hasFusion ? '#34224f' : '#25213d';
    roundedRect(ctx, bx, by, BUILD_BTN_SIZE, BUILD_BTN_SIZE, 8);
    ctx.fill();

    if (buildPanelOpen) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    } else if (hasFusion) {
      const glow = 0.65 + 0.35 * Math.sin(renderTime * 4.5);
      ctx.strokeStyle = `rgba(192, 132, 252, ${glow.toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    drawPixelBuildScroll(ctx, BUILD_BTN_CX, layout.SKILLBAR_Y - 7);

    // Clear "构筑" label right beneath icon so players instantly recognize single-tap Build button
    ctx.fillStyle = '#f3e8ff';
    ctx.font = `900 11.5px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('构筑', BUILD_BTN_CX, by + BUILD_BTN_SIZE - 9);

    // Compact top-right skill count pill (e.g. 4/5)
    ctx.fillStyle = PALETTE.ink;
    roundedRect(ctx, bx + BUILD_BTN_SIZE - 22, by - 5, 25, 15, 4);
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 10px ${FONT_STACK}`;
    ctx.fillText(
      `${world.skills.length}/${PLAYER_BASE.maxSkills}`,
      bx + BUILD_BTN_SIZE - 9.5,
      by + 3,
    );
    ctx.restore();
  }

  // 5 Skill slots (square-rounded pixel frames matching our concept art!)
  for (let i = 0; i < PLAYER_BASE.maxSkills; i++) {
    const sx = SKILL_SLOT_FIRST_X + i * SKILL_SLOT_SPACING;
    const sy = layout.SKILLBAR_Y;
    const half = SKILL_SLOT_SIZE * 0.5;
    const x0 = Math.round(sx - half);
    const y0 = Math.round(sy - half);
    const skill: SkillInstanceView | undefined = world.skills[i];
    const isPreviewing = i === previewSkillIndex && Boolean(skill);

    if (!skill) {
      ctx.save();
      ctx.fillStyle = 'rgba(13, 17, 27, 0.72)';
      roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.fillRect(sx - 6, sy - 1.5, 12, 3);
      ctx.fillRect(sx - 1.5, sy - 6, 3, 12);
      ctx.restore();
      continue;
    }

    ctx.save();
    if (isPreviewing) {
      ctx.translate(sx, sy - 4);
      ctx.scale(1.08, 1.08);
      ctx.translate(-sx, -sy);
    }

    // Slot drop shadow + frame fill
    ctx.fillStyle = PALETTE.ink;
    roundedRect(ctx, x0, y0 + 3, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
    ctx.fill();
    ctx.fillStyle = '#151c2c';
    roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
    ctx.fill();

    // Draw crisp pixel icon clipped inside rounded square
    ctx.save();
    roundedRect(ctx, x0 + 2, y0 + 2, SKILL_SLOT_SIZE - 4, SKILL_SLOT_SIZE - 4, 6);
    ctx.clip();
    const iconCanvas = getCachedIconCanvas(skill.def.icon, 64);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(iconCanvas, x0 + 2, y0 + 2, SKILL_SLOT_SIZE - 4, SKILL_SLOT_SIZE - 4);

    // Cooldown curtain overlay (or live pulsing top energy bar while channeling / active on field)
    if (skill.channeling) {
      const pulseBar = 0.55 + 0.45 * Math.sin(renderTime * 10);
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.22 * pulseBar).toFixed(2)})`;
      ctx.fillRect(x0 + 2, y0 + 2, SKILL_SLOT_SIZE - 4, SKILL_SLOT_SIZE - 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x0 + 2, y0 + 2, SKILL_SLOT_SIZE - 4, 4);
    } else if (skill.cdLeft > 0 && skill.finalCd > 0) {
      const frac = clamp(skill.cdLeft / skill.finalCd, 0, 1);
      const maskH = Math.round((SKILL_SLOT_SIZE - 4) * frac);
      ctx.fillStyle = 'rgba(10, 14, 24, 0.62)';
      ctx.fillRect(x0 + 2, y0 + 2 + (SKILL_SLOT_SIZE - 4 - maskH), SKILL_SLOT_SIZE - 4, maskH);
    }
    ctx.restore();

    // Active / Standby / Evolved slot frame indicator
    const isStandby = !skill.channeling && skill.cdLeft <= 0;
    if (isPreviewing) {
      ctx.strokeStyle = getSkillRangeDef(skill.id).color;
      ctx.lineWidth = 3;
      roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
      ctx.stroke();
    } else if (skill.channeling) {
      const activeGlow = 0.65 + 0.35 * Math.sin(renderTime * 9);
      ctx.strokeStyle = `rgba(56, 189, 248, ${activeGlow.toFixed(2)})`;
      ctx.lineWidth = 2.8;
      roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
      ctx.stroke();
    } else if (skill.evolved) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.6;
      roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
      ctx.stroke();
    } else if (isStandby) {
      const pulse = 0.28 + 0.32 * Math.sin(renderTime * 5.5);
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#384664';
      ctx.lineWidth = 2;
      roundedRect(ctx, x0, y0, SKILL_SLOT_SIZE, SKILL_SLOT_SIZE, 8);
      ctx.stroke();
    }

    // Compact talent level badge on bottom-right
    const bx = x0 + SKILL_SLOT_SIZE - 16;
    const by = y0 + SKILL_SLOT_SIZE - 15;
    ctx.fillStyle = skill.evolved ? PALETTE.gold : PALETTE.ink;
    roundedRect(ctx, bx, by, 17, 16, 4);
    ctx.fill();
    ctx.fillStyle = skill.evolved ? '#141926' : PALETTE.white;
    ctx.font = `900 10.5px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(skill.totalTalents + 1), bx + 8.5, by + 8.5);

    ctx.restore();
  }

  // 6. Wave banner
  if (world.wave.bannerT > 0 && world.wave.bannerText) {
    const alpha = clamp(world.wave.bannerT / 0.35, 0, 1);
    const cy = layout.WALL_Y - 430;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(15, 20, 32, 0.9)';
    roundedRect(ctx, 88, cy - 28, layout.W - 176, world.wave.bannerSub ? 64 : 50, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(92, cy - 28, layout.W - 184, 3);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 26px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(world.wave.bannerText, layout.W * 0.5, cy - (world.wave.bannerSub ? 6 : 0));

    if (world.wave.bannerSub) {
      ctx.font = `800 13.5px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(world.wave.bannerSub, layout.W * 0.5, cy + 19);
    }
    ctx.restore();
  }

  // 7. Upgrade banner
  if (levelUpFlashT > 0) {
    const k = clamp(levelUpFlashT / 0.65, 0, 1);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.font = `900 32px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineJoin = 'round';
    const uy = layout.WALL_Y - 120 - (1 - k) * 35;
    ctx.strokeText('升级！', layout.W * 0.5, uy);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('升级！', layout.W * 0.5, uy);
    ctx.restore();
  }

  // 8. Landscape hint
  if (isLandscape) {
    const hw = 152;
    const hh = 28;
    ctx.fillStyle = 'rgba(15, 20, 32, 0.88)';
    roundedRect(ctx, (layout.W - hw) * 0.5, hudY + 78, hw, hh, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.orientationHint, layout.W * 0.5, hudY + 78 + hh * 0.5);
  }

  ctx.restore();
}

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
const BUILD_BTN_SIZE = 52;
const SKILL_SLOT_RADIUS = 26;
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

  // Pause button (top-left of HUD bar, >= 46x46 logical px)
  zones.push({
    kind: 'rect',
    id: 'hud_pause',
    x: 12,
    y: layout.HUD_TOP,
    w: 56,
    h: 52,
    onTap: handlers.onPause,
  });

  // 2x Speed toggle pill (right of wizard, 70x46 logical px)
  zones.push({
    kind: 'rect',
    id: 'hud_speed',
    x: layout.W - 84,
    y: layout.WIZARD_Y - 24,
    w: 70,
    h: 46,
    onTap: handlers.onToggleSpeed,
  });

  // Leftmost Build Panel button on skill bar
  zones.push({
    kind: 'rect',
    id: 'hud_build',
    x: BUILD_BTN_CX - BUILD_BTN_SIZE * 0.5 - 4,
    y: layout.SKILLBAR_Y - BUILD_BTN_SIZE * 0.5 - 4,
    w: BUILD_BTN_SIZE + 8,
    h: BUILD_BTN_SIZE + 8,
    onTap: handlers.onOpenBuild,
  });

  // 5 Skill slots (long-press holds range preview; quick tap flashes range briefly)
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
    ctx.fillStyle = `${rDef.color}24`;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, TAU);
    ctx.strokeStyle = rDef.color;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -renderTime * 28;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    const left = layout.FIELD_LEFT;
    const right = layout.FIELD_RIGHT;
    const w = right - left;
    const h = Math.max(10, layout.WALL_Y - topY);

    // Translucent defense zone fill
    const grad = ctx.createLinearGradient(0, topY, 0, layout.WALL_Y);
    grad.addColorStop(0, `${rDef.color}2e`);
    grad.addColorStop(1, `${rDef.color}0a`);
    ctx.fillStyle = grad;
    ctx.fillRect(left, topY, w, h);

    // Vertical guide rails for column/band skills
    if (rDef.shape === 'band') {
      ctx.strokeStyle = `${rDef.color}55`;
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

    // Main range frontier line (gentle arc for 'arc' skills, straight defense line for 'band')
    ctx.strokeStyle = rDef.color;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([12, 7]);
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

  // Floating range pill label
  const airTag = skill.def.canHitAir ? '可对空' : '仅地面';
  const label = `${skill.def.name} · 射程 ${rangePx} · ${rDef.tierLabel} · ${airTag}`;
  ctx.font = `900 13.5px ${FONT_STACK}`;
  const textW = ctx.measureText(label).width;
  const pillW = Math.min(layout.W - 36, textW + 26);
  const pillH = 30;
  const pillX = (layout.W - pillW) * 0.5;
  const pillY = clamp(
    rDef.shape === 'ellipse' ? layout.NOVA_Y - rangePx * 0.75 - 38 : topY - 38,
    layout.HUD_TOP + 76,
    layout.WALL_Y - 46,
  );

  ctx.fillStyle = 'rgba(26,26,26,0.9)';
  ctx.strokeStyle = rDef.color;
  ctx.lineWidth = 2.4;
  roundedRect(ctx, pillX, pillY, pillW, pillH, 15);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PALETTE.white;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, layout.W * 0.5, pillY + pillH * 0.5 + 0.5);

  ctx.restore();
}

/**
 * Renders the unshaken battle HUD (05 §7): top status bar, gold XP bar, Boss HP bar,
 * 2x speed pill, 5 circular skill slots with CD sweep, and wave/level-up banners.
 */
export function drawHudLayer(
  ctx: CanvasRenderingContext2D,
  world: WorldReadonlyView,
  speed: 1 | 2 | 3,
  levelUpFlashT: number,
  isLandscape: boolean,
  previewSkillIndex = -1,
): void {
  const layout = world.layout;
  const hudY = layout.HUD_TOP;
  const barW = layout.W - 24;

  ctx.save();

  // 1. Top dark status strip (height 50)
  ctx.fillStyle = PALETTE.hud;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  roundedRect(ctx, 12, hudY, barW, 50, 12);
  ctx.fill();
  ctx.stroke();

  // Pause icon button [⏸]
  ctx.fillStyle = PALETTE.white;
  roundedRect(ctx, 20, hudY + 8, 36, 34, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(31, hudY + 16, 4.5, 18);
  ctx.fillRect(40.5, hudY + 16, 4.5, 18);

  // Kills, Wave, Timer, Stage name
  ctx.textBaseline = 'middle';
  ctx.font = `900 16px ${FONT_STACK}`;
  ctx.fillStyle = PALETTE.white;
  ctx.textAlign = 'left';
  ctx.fillText(`☠ ${world.stats.kills}`, 68, hudY + 25.5);

  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  const waveText =
    world.wave.total > 0
      ? `波次 ${Math.max(1, world.wave.current)}/${world.wave.total}`
      : `无尽 第${Math.max(1, world.wave.current)}波`;
  ctx.fillText(waveText, 246, hudY + 25.5);

  ctx.fillStyle = '#e4e4e4';
  ctx.font = `800 15px ${FONT_STACK}`;
  ctx.fillText(formatTimer(world.time), 368, hudY + 25.5);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cfcfcf';
  ctx.font = `800 14px ${FONT_STACK}`;
  ctx.fillText(world.stage.shortName, layout.W - 24, hudY + 25.5);

  // 2. Gold EXP bar directly below top bar
  const expY = hudY + 55;
  const expW = barW - 62;
  const expRatio =
    world.progression.xpNeed > 0
      ? clamp(world.progression.xp / world.progression.xpNeed, 0, 1)
      : 0;

  ctx.fillStyle = PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.2;
  roundedRect(ctx, 12, expY, expW, 11, 5.5);
  ctx.fill();
  ctx.stroke();

  if (expRatio > 0) {
    ctx.fillStyle = PALETTE.gold;
    roundedRect(ctx, 14, expY + 2, Math.max(4, (expW - 4) * expRatio), 7, 3.5);
    ctx.fill();
  }

  ctx.fillStyle = PALETTE.ink;
  ctx.font = `900 13px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(`Lv.${world.progression.level}`, layout.W - 14, expY + 6);

  // 3. Boss HP Bars (supports Dual Bosses & Slime Princes, up to 2 stacked bars, zero alloc)
  let bossSlot = 0;
  for (let i = 0; i < world.monsters.length && bossSlot < 2; i++) {
    const boss = world.monsters[i]!;
    if (!boss.alive || boss.rank !== 'boss') continue;
    const bw = 340;
    const bh = 20;
    const bx = (layout.W - bw) * 0.5;
    const by = expY + 18 + bossSlot * (bh + 6);
    const ratio = boss.maxHp > 0 ? clamp(boss.hp / boss.maxHp, 0, 1) : 0;

    ctx.fillStyle = PALETTE.white;
    ctx.strokeStyle = boss.bossPhase === 2 ? PALETTE.hurt : PALETTE.ink;
    ctx.lineWidth = boss.bossPhase === 2 ? 3.2 : 2.6;
    roundedRect(ctx, bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    if (ratio > 0) {
      ctx.fillStyle = boss.bossPhase === 2 ? '#c01828' : PALETTE.hurt;
      roundedRect(ctx, bx + 2, by + 2, Math.max(4, (bw - 4) * ratio), bh - 4, 6);
      ctx.fill();
    }

    if (boss.shield > 0 && boss.maxHp > 0) {
      const shRatio = clamp(boss.shield / boss.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(108,210,255,0.92)';
      roundedRect(ctx, bx + 2, by + 2, Math.max(4, (bw - 4) * shRatio), bh - 4, 6);
      ctx.fill();
      drawShieldIcon(ctx, bx - 15, by + bh * 0.5, 10.5);
    }

    // 50% enrage threshold tick mark
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.5, by + 2);
    ctx.lineTo(bx + bw * 0.5, by + bh - 2);
    ctx.stroke();

    ctx.font = `900 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineJoin = 'round';
    const phaseTag = boss.bossPhase === 2 ? ' [狂暴]' : '';
    const shieldTag = boss.shield > 0 ? `  [护盾 ${Math.ceil(boss.shield)}]` : '';
    const bTxt = `BOSS ${boss.name}${phaseTag}  ${Math.ceil(boss.hp)}/${Math.ceil(boss.maxHp)}${shieldTag}`;
    ctx.strokeText(bTxt, layout.W * 0.5, by + bh * 0.5 + 0.5);
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(bTxt, layout.W * 0.5, by + bh * 0.5 + 0.5);
    bossSlot++;
  }

  // 4. Speed toggle pill [1× / 2×] right of wizard
  const spX = layout.W - 82;
  const spY = layout.WIZARD_Y - 20;
  const spW = 64;
  const spH = 40;
  ctx.fillStyle = speed > 1 ? PALETTE.gold : PALETTE.white;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.8;
  roundedRect(ctx, spX, spY + 3, spW, spH, 12);
  ctx.fillStyle = PALETTE.ink;
  ctx.fill();
  ctx.fillStyle = speed > 1 ? PALETTE.gold : PALETTE.white;
  roundedRect(ctx, spX, spY, spW, spH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PALETTE.ink;
  ctx.font = `900 18px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${speed}×`, spX + spW * 0.5, spY + spH * 0.5 + 1);

  // 5. Leftmost Build button + Five circular skill slots at bottom
  {
    const bx = BUILD_BTN_CX - BUILD_BTN_SIZE * 0.5;
    const by = layout.SKILLBAR_Y - BUILD_BTN_SIZE * 0.5;
    ctx.save();
    // Hard ink shadow
    ctx.fillStyle = PALETTE.ink;
    roundedRect(ctx, bx, by + 3, BUILD_BTN_SIZE, BUILD_BTN_SIZE, 13);
    ctx.fill();
    // Paper button face
    ctx.fillStyle = world.fusions.size > 0 ? '#fff6cc' : PALETTE.white;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.8;
    roundedRect(ctx, bx, by, BUILD_BTN_SIZE, BUILD_BTN_SIZE, 13);
    ctx.fill();
    ctx.stroke();

    // Mini list icon + label
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `900 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('构筑', BUILD_BTN_CX, layout.SKILLBAR_Y - 7);
    ctx.font = `800 11.5px ${FONT_STACK}`;
    ctx.fillStyle = '#555';
    ctx.fillText(`${world.skills.length}/${PLAYER_BASE.maxSkills}`, BUILD_BTN_CX, layout.SKILLBAR_Y + 11);
    ctx.restore();
  }

  for (let i = 0; i < PLAYER_BASE.maxSkills; i++) {
    const sx = SKILL_SLOT_FIRST_X + i * SKILL_SLOT_SPACING;
    const sy = layout.SKILLBAR_Y;
    const skill: SkillInstanceView | undefined = world.skills[i];
    const isPreviewing = i === previewSkillIndex && Boolean(skill);

    if (!skill) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, SKILL_SLOT_RADIUS, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(26,26,26,0.4)';
      ctx.font = `900 22px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', sx, sy + 1);
      ctx.restore();
      continue;
    }

    // Owned skill slot
    ctx.save();
    if (isPreviewing) {
      ctx.translate(sx, sy - 4);
      ctx.scale(1.09, 1.09);
      ctx.translate(-sx, -sy);
    }
    ctx.beginPath();
    ctx.arc(sx, sy, SKILL_SLOT_RADIUS, 0, TAU);
    ctx.fillStyle = skill.evolved ? '#fff6cc' : PALETTE.white;
    ctx.fill();

    // Cached icon clipped inside circle
    const iconCanvas = getCachedIconCanvas(skill.def.icon, 64);
    const drawSz = SKILL_SLOT_RADIUS * 1.55;
    ctx.drawImage(iconCanvas, sx - drawSz * 0.5, sy - drawSz * 0.5, drawSz, drawSz);

    // Clockwise cooldown pie overlay
    if (skill.cdLeft > 0 && skill.finalCd > 0) {
      const frac = clamp(skill.cdLeft / skill.finalCd, 0, 1);
      ctx.fillStyle = 'rgba(26,26,26,0.48)';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, SKILL_SLOT_RADIUS - 1, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * frac);
      ctx.closePath();
      ctx.fill();
    }

    // Active range preview ring or evolution gold halo
    if (isPreviewing) {
      ctx.strokeStyle = getSkillRangeDef(skill.id).color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sx, sy, SKILL_SLOT_RADIUS + 3, 0, TAU);
      ctx.stroke();
    } else if (skill.evolved) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(sx, sy, SKILL_SLOT_RADIUS + 2, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, SKILL_SLOT_RADIUS, 0, TAU);
    ctx.stroke();

    // Talent stack count badge on bottom-right
    const badgeX = sx + SKILL_SLOT_RADIUS * 0.72;
    const badgeY = sy + SKILL_SLOT_RADIUS * 0.68;
    ctx.fillStyle = skill.evolved ? PALETTE.gold : PALETTE.hud;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 10, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = skill.evolved ? PALETTE.ink : PALETTE.white;
    ctx.font = `900 11px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(skill.totalTalents + 1), badgeX, badgeY + 0.5);
    ctx.restore();
  }

  // 6. Wave banner
  if (world.wave.bannerT > 0 && world.wave.bannerText) {
    const alpha = clamp(world.wave.bannerT / 0.35, 0, 1);
    const cy = layout.WALL_Y - 430;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(26,26,26,0.88)';
    roundedRect(ctx, 85, cy - 28, layout.W - 170, world.wave.bannerSub ? 66 : 52, 26);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 28px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(world.wave.bannerText, layout.W * 0.5, cy - (world.wave.bannerSub ? 6 : 0));

    if (world.wave.bannerSub) {
      ctx.font = `800 14px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(world.wave.bannerSub, layout.W * 0.5, cy + 20);
    }
    ctx.restore();
  }

  // 7. Upgrade banner
  if (levelUpFlashT > 0) {
    const k = clamp(levelUpFlashT / 0.65, 0, 1);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.font = `900 34px ${FONT_STACK}`;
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
    ctx.fillStyle = 'rgba(38,38,38,0.82)';
    roundedRect(ctx, (layout.W - hw) * 0.5, expY + 48, hw, hh, 14);
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(STRINGS.orientationHint, layout.W * 0.5, expY + 48 + hh * 0.5);
  }

  ctx.restore();
}

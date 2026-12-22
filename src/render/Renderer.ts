import { QUALITY_CONFIG, type ResolvedQuality } from '../config/quality';
import type { StageTheme } from '../data/balance';
import type { WorldReadonlyView } from '../sim/types';
import { drawGroundAreasLayer, drawTopAreasLayer } from './layers/areas';
import { BackgroundLayer } from './layers/background';
import { DecalLayer } from './layers/decal';
import { FxLayer } from './layers/fx';
import { drawHudLayer, drawSkillRangePreview } from './layers/hud';
import { MonstersLayer } from './layers/monsters';
import { drawProjectilesLayer } from './layers/projectiles';
import { WallLayer } from './layers/wall';
import { drawWizard } from './layers/wizard';
import { clearIconCanvasCache, preloadSkillIcons } from './icons';
import { THEME_PAPER } from './palette';
import { onSpriteAssetLoaded, preloadGameSprites } from './spriteAssets';
import { SpriteCache } from './spriteCache';
import type { Viewport } from './viewport';

/**
 * Full Canvas 2D battle renderer following 05 §2 layer order:
 * background -> decals -> ground areas & air shadows -> wall -> ground monsters -> air monsters ->
 * projectiles -> top FX -> damage numbers (NumberAtlas) -> wizard -> health bars -> HUD -> post-FX.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly viewport: Viewport;
  private readonly background = new BackgroundLayer();
  private readonly decals = new DecalLayer();
  private readonly wall = new WallLayer();
  private readonly monsters = new MonstersLayer();
  readonly sprites = new SpriteCache();
  readonly fx = new FxLayer();

  private decalUnsub: (() => void) | null = null;
  private currentQuality: ResolvedQuality = 'high';

  constructor(canvas: HTMLCanvasElement, viewport: Viewport) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D rendering context');
    }
    this.ctx = ctx;
    this.viewport = viewport;
    preloadSkillIcons();
    preloadGameSprites();
    onSpriteAssetLoaded(() => {
      this.sprites.clear();
    });
  }

  get quality(): ResolvedQuality {
    return this.currentQuality;
  }

  applyQuality(quality: ResolvedQuality): void {
    this.currentQuality = quality;
    const cfg = QUALITY_CONFIG[quality];
    this.viewport.setMaxDpr(cfg.maxDpr);
    this.fx.setMaxParticles(cfg.maxParticles);
    this.fx.enablePostFx = cfg.enablePostFx;
    this.decals.enabled = cfg.enableDecals;
    if (!cfg.enableDecals) this.decals.clear();
    this.monsters.enableShadow = cfg.enableShadow;
  }

  bindWorld(world: WorldReadonlyView): void {
    this.unbindWorld();
    this.fx.bindWorld(world);
    this.decalUnsub = world.events.on('kill', (ev) => {
      this.decals.stampKill(ev.x, ev.y, ev.r, world.layout, world.stage.theme);
    });
  }

  unbindWorld(): void {
    if (this.decalUnsub) {
      this.decalUnsub();
      this.decalUnsub = null;
    }
    this.decals.clear();
    this.fx.unbind();
    this.fx.clear();
  }

  /**
   * Releases all offscreen GPU canvas caches so mobile browsers (iOS Safari / Android Chrome)
   * rebuild them cleanly after tab switches, bfcache restores, or navigation from other pages.
   */
  invalidateCaches(): void {
    this.sprites.clear();
    this.background.clear();
    this.wall.clear();
    this.decals.clear();
    this.fx.invalidateCaches();
    clearIconCanvasCache();
  }

  updateFx(dt: number): void {
    this.fx.update(dt);
    this.decals.update(dt);
  }

  drawMenuBackdrop(time: number, theme: StageTheme = 'grass'): void {
    const { layout } = this.viewport.current;
    this.viewport.applyRenderTransform(this.ctx, THEME_PAPER[theme]);
    this.background.draw(this.ctx, layout, theme);
    this.wall.draw(this.ctx, layout, 1000, 1000, 0);
    drawWizard(this.ctx, layout, time, 0);
  }

  drawBattle(
    world: WorldReadonlyView,
    alpha: number,
    renderTime: number,
    speed: 1 | 2 | 3,
    previewSkillIndex = -1,
    previewAlpha = 0,
    buildPanelOpen = false,
  ): void {
    const { dpr, isLandscape } = this.viewport.current;
    const layout = world.layout;
    const theme = world.stage.theme;

    this.sprites.setDpr(dpr);
    this.viewport.applyRenderTransform(this.ctx, THEME_PAPER[theme]);

    // Prepare y-sorted ground & flying monster buffers once (zero alloc)
    this.monsters.prepare(world);

    const shake = this.fx.getShakeOffset();

    // World space layers 1..12 (with screen shake)
    this.ctx.save();
    if (shake.x !== 0 || shake.y !== 0) {
      this.ctx.translate(shake.x, shake.y);
    }

    // 1. Background
    this.background.draw(this.ctx, layout, theme);

    // 2. Ink-splatter decals (faded once per second, off on low quality)
    this.decals.draw(this.ctx, layout);

    // 3. Ground areas & flying shadows
    drawGroundAreasLayer(this.ctx, world, renderTime);
    this.monsters.drawAirShadows(this.ctx, alpha);

    // 4. Ground monsters (y-sorted, offscreen sprite cache) — rendered behind foreground battlements
    this.monsters.drawGround(this.ctx, this.sprites, renderTime, alpha);

    // 5. Stone battlement wall + wall HP & shield bar (foreground over ground monsters!)
    this.wall.draw(this.ctx, layout, world.wall.hp, world.wall.max, world.wall.hitT, world.wall.shield);

    // 7. Flying monsters (hover above the battlements)
    this.monsters.drawAir(this.ctx, this.sprites, renderTime, alpha);

    // 8. Projectiles
    drawProjectilesLayer(this.ctx, world, renderTime, alpha);

    // 9. Top effects (area beams/vortices/chains + explosions, ink bursts, level-up beam)
    drawTopAreasLayer(this.ctx, world, renderTime);
    this.fx.drawTopEffects(this.ctx);

    // 10. Merged damage numbers (pre-rendered NumberAtlas)
    this.fx.drawDamageNumbers(this.ctx);

    // 11. Wizard + rotating arcane circles
    drawWizard(this.ctx, layout, renderTime, world.castAnimT);

    // 12. Overhead monster HP bars & elite affix tags
    this.monsters.drawHealthBars(this.ctx, alpha);

    this.ctx.restore();

    // 13. Live skill attack range preview (on hold / tap of bottom skill slot)
    if (previewSkillIndex >= 0 && previewAlpha > 0.01) {
      drawSkillRangePreview(this.ctx, world, previewSkillIndex, renderTime, previewAlpha);
    }

    // 14. Unshaken HUD
    drawHudLayer(
      this.ctx,
      world,
      speed,
      this.fx.levelUpFlashT,
      isLandscape,
      previewAlpha > 0.01 ? previewSkillIndex : -1,
      renderTime,
      buildPanelOpen,
    );

    // 14. Screen post-FX (wall hit red edge & low-HP heartbeat pulse)
    const wallRatio = world.wall.max > 0 ? world.wall.hp / world.wall.max : 0;
    this.fx.drawPostFx(this.ctx, layout.W, layout.H, wallRatio, renderTime);
  }
}

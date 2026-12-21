import { QUALITY_CONFIG } from '../config/quality';
import { formatAchievementReward } from '../data/achievements';
import { getStageDef, MAX_CAMPAIGN_STAGE } from '../data/stages';
import { DebugPanel, isDebugEnabled } from '../debug/DebugPanel';
import { SaveManager } from '../meta/save';
import { AudioManager, mapCastSfx, mapExplosionSfx, mapHitSfx } from '../platform/audio';
import { BgmPlayer } from '../platform/bgm';
import { HapticsManager } from '../platform/haptics';
import { InputManager } from '../platform/input';
import { LifecycleManager } from '../platform/lifecycle';
import { Renderer } from '../render/Renderer';
import { buildBattleHitZones } from '../render/layers/hud';
import { Viewport } from '../render/viewport';
import { createBattleWorld } from '../sim/createBattleWorld';
import { exportRunSnapshot, restoreWorldFromSnapshot } from '../sim/snapshot';
import type { World } from '../sim/World';
import { AchievementsOverlay } from '../ui/AchievementsOverlay';
import { BuildPanel } from '../ui/BuildPanel';
import { ChoiceOverlay } from '../ui/ChoiceOverlay';
import { CodexScreen } from '../ui/CodexScreen';
import { ConfirmModal } from '../ui/ConfirmModal';
import { GemsScreen } from '../ui/GemsScreen';
import { MenuScreen } from '../ui/MenuScreen';
import { PauseOverlay } from '../ui/PauseOverlay';
import { ResultOverlay } from '../ui/ResultOverlay';
import { SettingsOverlay } from '../ui/SettingsOverlay';
import { isSoundboardEnabled, SfxSoundboard } from '../ui/SfxSoundboard';
import { SpellbookScreen } from '../ui/SpellbookScreen';
import { StageSelect } from '../ui/StageSelect';
import { TalentsScreen } from '../ui/TalentsScreen';
import { ToastBanner } from '../ui/ToastBanner';
import { BattleController } from './BattleController';
import { QualityGovernor } from './perfMonitor';
import type { GameSettings } from './settingsStore';

type AppScene = 'menu' | 'stages' | 'battle' | 'result';

/**
 * Top-level scene state machine: Menu <-> StageSelect -> Battle -> Result (+ Codex, Settings, ConfirmModal).
 * Connects pure World(sim) <-> BattleController <-> Renderer <-> DOM UI <-> Platform services.
 */
export class App {
  readonly viewport: Viewport;
  readonly renderer: Renderer;
  readonly audio: AudioManager;
  readonly bgm: BgmPlayer;
  readonly haptics: HapticsManager;
  readonly lifecycle: LifecycleManager;
  readonly save: SaveManager;
  readonly input: InputManager;
  readonly qualityGovernor: QualityGovernor;

  private readonly uiRoot: HTMLElement;
  private readonly menuScreen: MenuScreen;
  private readonly stageSelect: StageSelect;
  private readonly spellbookScreen: SpellbookScreen;
  private readonly talentsScreen: TalentsScreen;
  private readonly gemsScreen: GemsScreen;
  private readonly codexScreen: CodexScreen;
  private readonly achievementsOverlay: AchievementsOverlay;
  private readonly settingsOverlay: SettingsOverlay;
  private readonly confirmModal: ConfirmModal;
  private readonly choiceOverlay: ChoiceOverlay;
  private readonly buildPanel: BuildPanel;
  private readonly pauseOverlay: PauseOverlay;
  private readonly resultOverlay: ResultOverlay;
  private readonly toastBanner: ToastBanner;
  private readonly sfxSoundboard: SfxSoundboard;
  private debugPanel: DebugPanel | null;

  private scene: AppScene = 'menu';
  private battle: BattleController | null = null;
  private currentStageId = 1;
  private currentAscension = 0;
  private buildPanelOpen = false;
  private buildOpenedFromPause = false;
  private rangePreviewSkillIdx = -1;
  private rangePreviewHolding = false;
  private rangePreviewTimer = 0;
  private worldUnsubs: Array<() => void> = [];

  private rafId = 0;
  private lastMs = 0;
  private renderTime = 0;
  private fpsCap: 60 | 30 = 60;
  private lowHpHeartbeatAcc = 0;
  private resultDelayTimer: number | null = null;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.uiRoot = uiRoot;
    this.viewport = new Viewport(canvas, QUALITY_CONFIG.high.maxDpr);
    this.renderer = new Renderer(canvas, this.viewport);
    this.audio = new AudioManager();
    this.bgm = new BgmPlayer(this.audio);
    this.haptics = new HapticsManager();
    this.save = new SaveManager();
    this.currentStageId = this.getRecommendedHomeStage();

    this.qualityGovernor = new QualityGovernor(this.save.current.settings.quality, (q) => {
      this.renderer.applyQuality(q);
    });

    this.confirmModal = new ConfirmModal(uiRoot);

    this.menuScreen = new MenuScreen(uiRoot, {
      onResumeRun: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.resumeFromSnapshot();
      },
      onQuickStart: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.requestStartNewBattle(this.currentStageId, this.currentAscension);
      },
      onOpenStages: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.enterStageSelect();
      },
      onOpenSpellbook: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.menuScreen.hide();
        this.spellbookScreen.show();
      },
      onOpenTalents: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.menuScreen.hide();
        this.talentsScreen.show();
      },
      onOpenGems: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.menuScreen.hide();
        this.gemsScreen.show();
      },
      onOpenCodex: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.codexScreen.show(null);
      },
      onOpenAchievements: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.achievementsOverlay.show();
      },
      onOpenSettings: () => {
        this.audio.unlock();
        this.audio.play('select');
        this.settingsOverlay.show(this.save.current.settings);
      },
    });

    this.stageSelect = new StageSelect(uiRoot, this.save, {
      onStartStage: (stageId, ascension) => {
        this.audio.unlock();
        this.audio.play('select');
        this.currentAscension = stageId === 0 ? 0 : ascension;
        this.requestStartNewBattle(stageId, this.currentAscension);
      },
      onOpenCodex: () => {
        this.audio.play('select');
        this.codexScreen.show(null);
      },
      onBack: () => {
        this.audio.play('select');
        this.enterMenu();
      },
    });

    this.codexScreen = new CodexScreen(uiRoot, this.save, () => {
      this.audio.play('select');
    });

    this.achievementsOverlay = new AchievementsOverlay(uiRoot, this.save, () => {
      this.audio.play('select');
    });

    this.spellbookScreen = new SpellbookScreen(uiRoot, this.save, {
      onBack: () => {
        this.audio.play('select');
        this.menuScreen.show(this.currentStageId, this.save);
      },
      onUpgraded: () => {
        this.audio.play('levelup');
        this.haptics.tap();
        this.evaluateAndNotifyAchievements(false);
      },
    });

    this.talentsScreen = new TalentsScreen(uiRoot, this.save, {
      onBack: () => {
        this.audio.play('select');
        this.menuScreen.show(this.currentStageId, this.save);
      },
      onUpgraded: () => {
        this.audio.play('select');
        this.haptics.tap();
        this.evaluateAndNotifyAchievements(false);
      },
    });

    this.gemsScreen = new GemsScreen(uiRoot, this.save, {
      onBack: () => {
        this.audio.play('select');
        this.menuScreen.show(this.currentStageId, this.save);
      },
      onChanged: () => {
        this.audio.play('select');
        this.haptics.tap();
        this.evaluateAndNotifyAchievements(false);
      },
    });

    this.settingsOverlay = new SettingsOverlay(uiRoot, {
      onChange: (patch) => {
        const updated = this.save.updateSettings(patch);
        this.applySettings(updated);
      },
      onExportSave: () => this.save.exportBase64(),
      onImportSave: (b64) => {
        const res = this.save.importBase64(b64);
        if (res.ok) {
          this.currentStageId = this.getRecommendedHomeStage();
          this.applySettings(this.save.current.settings);
          this.settingsOverlay.show(this.save.current.settings);
          if (this.scene === 'menu') {
            this.menuScreen.show(this.currentStageId, this.save);
          }
        }
        return res;
      },
      onRequestResetProgress: () => {
        this.confirmModal.open(
          '重置全部存档？',
          '将清除金币、符石、法术书、天赋、宝石、关卡星级与续局快照，确定要重置吗？',
          '确定重置',
          () => {
            this.save.resetAll();
            this.currentStageId = 1;
            this.applySettings(this.save.current.settings);
            this.settingsOverlay.hide();
            if (this.scene === 'menu') {
              this.menuScreen.show(this.currentStageId, this.save);
            } else if (this.scene === 'stages') {
              this.stageSelect.show(this.currentStageId);
            }
          },
        );
      },
      onUnlockDebug: () => {
        this.ensureDebugPanel();
      },
      onClose: () => {
        this.audio.play('select');
      },
    });

    this.choiceOverlay = new ChoiceOverlay(uiRoot, {
      onChoose: (idx) => {
        if (!this.battle) return;
        this.audio.play('select');
        this.haptics.tap();
        const w = this.battle.world;
        if (w.stage.id === 1 && !w.stage.endless && !this.save.getTutorialFlag('firstPick')) {
          this.save.setTutorialFlag('firstPick', true);
        }
        const ok = this.battle.chooseOffer(idx);
        if (ok) {
          this.saveCurrentRunSnapshot();
          const hasEvo = w.skills.some((s) => s.evolved);
          if (hasEvo) {
            this.evaluateAndNotifyAchievements(true);
          }
          if (w.state !== 'choosing') {
            this.choiceOverlay.hide();
          }
        }
      },
      onReroll: () => {
        if (!this.battle) return;
        this.audio.play('select');
        this.battle.reroll();
        this.saveCurrentRunSnapshot();
      },
    });

    this.buildPanel = new BuildPanel(uiRoot, () => this.closeBuildPanel());

    this.pauseOverlay = new PauseOverlay(uiRoot, {
      onResume: () => {
        this.audio.play('select');
        this.resumeBattle();
      },
      onOpenBuild: () => {
        this.audio.play('select');
        this.openBuildPanel(true);
      },
      onOpenCodex: () => {
        this.audio.play('select');
        this.codexScreen.show(this.currentStageId);
      },
      onOpenSettings: () => {
        this.audio.play('select');
        this.settingsOverlay.show(this.save.current.settings);
      },
      onRestart: () => {
        this.audio.play('select');
        this.save.clearRunSnapshot();
        this.startBattle(this.currentStageId, this.currentAscension);
      },
      onMenu: () => {
        this.audio.play('select');
        this.saveCurrentRunSnapshot();
        this.enterMenu();
      },
      onToggleMute: () => {
        const next = !this.audio.isMuted;
        this.audio.setMuted(next);
        return next;
      },
    });

    this.resultOverlay = new ResultOverlay(uiRoot, {
      onNextStage: () => {
        this.audio.play('select');
        const played = this.battle?.world.stage.id ?? Math.max(1, this.currentStageId - 1);
        const next = Math.min(MAX_CAMPAIGN_STAGE, played + 1);
        this.currentAscension = 0;
        this.startBattle(next, 0);
      },
      onRetry: () => {
        this.audio.play('select');
        const played = this.battle?.world.stage.id ?? this.currentStageId;
        const asc = this.battle?.world.ascension ?? this.currentAscension;
        this.startBattle(played, asc);
      },
      onMenu: () => {
        this.audio.play('select');
        this.enterMenu();
      },
    });

    this.toastBanner = new ToastBanner(uiRoot);
    this.sfxSoundboard = new SfxSoundboard(uiRoot, this.audio);
    if (isSoundboardEnabled()) {
      this.sfxSoundboard.show();
    }

    this.debugPanel = isDebugEnabled() ? this.createDebugPanel() : null;

    this.input = new InputManager(canvas, this.viewport, {
      onFirstGesture: () => {
        this.audio.unlock();
        if ((this.scene === 'menu' || this.scene === 'stages') && this.bgm.currentMode === 'stopped') {
          this.bgm.start('menu');
        }
      },
    });

    // Also unlock audio & kick off menu BGM on the very first DOM button tap (since #ui overlays canvas)
    const onFirstDomGesture = (): void => {
      this.audio.unlock();
      if ((this.scene === 'menu' || this.scene === 'stages') && this.bgm.currentMode === 'stopped') {
        this.bgm.start('menu');
      }
      uiRoot.removeEventListener('pointerdown', onFirstDomGesture, true);
    };
    uiRoot.addEventListener('pointerdown', onFirstDomGesture, true);

    this.lifecycle = new LifecycleManager({
      onBackground: () => {
        this.bgm.pause();
        this.audio.suspendForBackground();
        this.saveCurrentRunSnapshot();
        if (this.scene === 'battle' && this.battle && this.battle.world.state === 'playing') {
          this.pauseBattle();
        }
      },
      onForeground: () => {
        this.lastMs = performance.now();
        this.renderer.invalidateCaches();
        this.viewport.update();
        this.audio.resumeFromBackground();
        if (this.scene === 'menu' || this.scene === 'stages') {
          this.bgm.resume();
        }
      },
      onPageHide: () => {
        this.bgm.pause();
        this.audio.suspendForBackground();
        this.saveCurrentRunSnapshot();
      },
    });

    // Apply persisted settings before entering Menu
    this.applySettings(this.save.current.settings);
    this.enterMenu();
  }

  private createDebugPanel(): DebugPanel {
    const panel = new DebugPanel(this.uiRoot);
    panel.setQualityLabelProvider(() =>
      this.qualityGovernor.currentQuality === 'high' ? '高画质' : '低画质',
    );
    panel.setMetaCallbacks(
      () => {
        this.save.debugGrantCurrency(10000, 20);
        if (this.scene === 'menu') this.menuScreen.show(this.currentStageId, this.save);
      },
      () => {
        this.save.debugUnlockAllMeta();
        if (this.scene === 'menu') this.menuScreen.show(this.currentStageId, this.save);
        if (this.scene === 'stages') this.stageSelect.show(this.currentStageId);
      },
      () => {
        this.sfxSoundboard.show();
      },
    );
    if (this.battle) panel.setBattle(this.battle);
    return panel;
  }

  private ensureDebugPanel(): void {
    if (!this.debugPanel) {
      this.debugPanel = this.createDebugPanel();
    }
  }

  private applySettings(s: Readonly<GameSettings>): void {
    this.audio.setSfxVolume(s.sfxVol);
    this.audio.setMusicVolume(s.musicVol);
    this.haptics.enabled = s.haptics;
    this.renderer.fx.screenShakeEnabled = s.screenShake;
    this.renderer.fx.showDamageNumbers = s.damageNumbers;
    this.choiceOverlay.setConfirmPick(s.confirmPick);
    this.fpsCap = s.fpsCap;

    const resolved = this.qualityGovernor.setPreset(s.quality);
    this.renderer.applyQuality(resolved);
  }

  start(): void {
    this.lastMs = performance.now();
    const frame = (nowMs: number): void => {
      const elapsedMs = nowMs - this.lastMs;
      if (this.fpsCap === 30 && elapsedMs < 31) {
        this.rafId = window.requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(Math.max(0, elapsedMs / 1000), 0.1);
      this.lastMs = nowMs;
      this.renderTime += dt;

      if (this.scene === 'menu' || this.scene === 'stages' || !this.battle) {
        const theme = getStageDef(this.currentStageId).theme;
        this.renderer.drawMenuBackdrop(this.renderTime, theme);
      } else {
        const w = this.battle.world;
        if (w.state === 'playing' && this.fpsCap === 60) {
          this.qualityGovernor.recordFrame(elapsedMs);
        }
        const { alpha } = this.battle.update(dt, nowMs);
        if (w.state === 'playing') {
          this.renderer.updateFx(dt);
          // Low-wall (<25% HP) rhythmic heartbeat audio feedback (05 §6)
          const wallRatio = w.wall.max > 0 ? w.wall.hp / w.wall.max : 1;
          if (wallRatio > 0 && wallRatio < 0.25) {
            this.lowHpHeartbeatAcc += dt;
            if (this.lowHpHeartbeatAcc >= 1.05) {
              this.lowHpHeartbeatAcc = 0;
              this.audio.play('heartbeat');
            }
          } else {
            this.lowHpHeartbeatAcc = 0;
          }
        }
        if (this.rangePreviewTimer > 0 && !this.rangePreviewHolding) {
          this.rangePreviewTimer = Math.max(0, this.rangePreviewTimer - dt);
          if (this.rangePreviewTimer <= 0) {
            this.rangePreviewSkillIdx = -1;
          }
        }
        const previewAlpha = this.rangePreviewHolding
          ? 1
          : Math.min(1, this.rangePreviewTimer / 0.35);
        this.renderer.drawBattle(
          w,
          alpha,
          this.renderTime,
          this.battle.speed,
          this.rangePreviewSkillIdx,
          previewAlpha,
        );
      }

      this.debugPanel?.update(nowMs);
      this.rafId = window.requestAnimationFrame(frame);
    };
    this.rafId = window.requestAnimationFrame(frame);
  }

  enterMenu(): void {
    this.teardownBattle();
    this.scene = 'menu';
    this.viewport.lockLayout(false);
    this.input.setZones([]);
    this.stageSelect.hide();
    this.spellbookScreen.hide();
    this.talentsScreen.hide();
    this.gemsScreen.hide();
    this.codexScreen.hide();
    this.achievementsOverlay.hide();
    this.settingsOverlay.hide();
    this.confirmModal.hide();
    this.choiceOverlay.hide();
    this.pauseOverlay.hide();
    this.buildPanel.hide();
    this.resultOverlay.hide();
    this.menuScreen.show(this.currentStageId, this.save);
    if (this.audio.isUnlocked) {
      this.bgm.start('menu');
    }
    void this.lifecycle.setWakeLock(false);
  }

  enterStageSelect(): void {
    this.teardownBattle();
    this.scene = 'stages';
    this.viewport.lockLayout(false);
    this.input.setZones([]);
    this.menuScreen.hide();
    this.codexScreen.hide();
    this.achievementsOverlay.hide();
    this.settingsOverlay.hide();
    this.confirmModal.hide();
    this.choiceOverlay.hide();
    this.pauseOverlay.hide();
    this.buildPanel.hide();
    this.resultOverlay.hide();
    this.stageSelect.show(this.currentStageId, this.currentAscension);
    void this.lifecycle.setWakeLock(false);
  }

  private requestStartNewBattle(stageId: number, ascension = 0): void {
    const snap = this.save.getRunSnapshot();
    if (!snap) {
      this.startBattle(stageId, ascension);
      return;
    }
    const snapStage = getStageDef(snap.endless ? 0 : snap.stage);
    this.confirmModal.open(
      '覆盖未完成战局？',
      `当前存在未完成的进度（${snapStage.shortName} · 第 ${snap.wave} 波），开始新局将覆盖该续局快照，确定继续吗？`,
      '覆盖并开始',
      () => {
        this.save.clearRunSnapshot();
        this.startBattle(stageId, ascension);
      },
    );
  }

  private getRecommendedHomeStage(): number {
    return Math.min(MAX_CAMPAIGN_STAGE, Math.max(1, this.save.current.progress.clearedStage + 1));
  }

  private resumeFromSnapshot(): void {
    const snap = this.save.getRunSnapshot();
    if (!snap) {
      this.startBattle(this.currentStageId, this.currentAscension);
      return;
    }
    this.teardownBattle();
    this.currentStageId = snap.endless ? 0 : snap.stage;
    this.currentAscension = snap.endless ? 0 : (snap.ascension ?? 0);
    this.viewport.lockLayout(false);
    this.viewport.update();
    this.viewport.lockLayout(true);
    this.renderer.invalidateCaches();
    this.lastMs = performance.now();
    const layout = this.viewport.current.layout;
    const world = restoreWorldFromSnapshot(snap, layout, this.save.devUnlockOverride);
    this.attachBattleWorld(world);
    this.saveCurrentRunSnapshot();
  }

  startBattle(stageId: number, ascension = 0): void {
    this.teardownBattle();
    this.currentStageId = stageId;
    this.currentAscension = stageId === 0 ? 0 : ascension;
    this.viewport.lockLayout(false);
    this.viewport.update();
    this.viewport.lockLayout(true);
    this.renderer.invalidateCaches();
    this.lastMs = performance.now();
    const layout = this.viewport.current.layout;
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const cur = this.save.current;
    const gemEntries = this.save.getActiveGemEntries();
    const world = createBattleWorld({
      seed,
      stageId,
      ascension: this.currentAscension,
      endless: stageId === 0,
      layout,
      devUnlockAll: this.save.devUnlockOverride,
      meta: {
        spellbook: { ...cur.spellbook },
        talents: { ...cur.talents },
        gems: gemEntries.map((e) => e.id),
        gemEntries,
      },
    });
    this.attachBattleWorld(world);
  }

  private attachBattleWorld(world: World): void {
    this.scene = 'battle';
    this.lowHpHeartbeatAcc = 0;
    const controller = new BattleController(world);
    this.battle = controller;

    this.renderer.bindWorld(world);
    this.debugPanel?.setBattle(controller);

    this.worldUnsubs.push(
      world.events.on('waveStart', (ev) => {
        this.saveCurrentRunSnapshot();
        // Stage 1 Wave 3 first-time flying enemy tutorial bubble (04 §5.3)
        if (
          world.stage.id === 1 &&
          !world.stage.endless &&
          ev.wave === 3 &&
          !this.save.getTutorialFlag('flyingHint')
        ) {
          this.save.setTutorialFlag('flyingHint', true);
          this.toastBanner.push({
            kind: 'tutorial',
            title: '飞行怪来袭！',
            body: '滚木 / 火球 / 榴弹打不到飞行怪，记得搭配飞弹、冰锥、雷击或激光！',
          });
        }
        // Return BGM to normal tempo on non-boss endless waves
        if (world.stage.endless && ev.wave % 10 !== 0) {
          this.bgm.setMode('normal');
        }
      }),
      world.events.on('cast', (ev) => {
        this.audio.play(mapCastSfx(ev.skillId));
      }),
      world.events.on('hit', (ev) => {
        if (!ev.isDot) {
          this.audio.play(mapHitSfx(ev.skillId, ev.element));
        }
        if (ev.isCrit || ev.isBig) {
          this.audio.play('crit');
        }
      }),
      world.events.on('immune', (ev) => {
        if (ev.reason === 'damage') {
          this.audio.play('immune');
        }
      }),
      world.events.on('intercept', () => {
        this.audio.play('immune');
      }),
      world.events.on('lightning', (ev) => this.audio.play(ev.isSkyBolt ? 'zap' : 'chain')),
      world.events.on('explosion', (ev) =>
        this.audio.play(mapExplosionSfx(ev.skillId, ev.element)),
      ),
      world.events.on('kill', (ev) => {
        this.audio.play(ev.rank !== 'normal' ? 'kill_big' : 'kill');
        this.save.markMonsterSeen(ev.defId);
      }),
      world.events.on('wallHit', (ev) => {
        if (ev.damage > 0) {
          this.audio.play('hurt');
          this.haptics.wallHit();
        }
      }),
      world.events.on('levelUp', () => {
        this.audio.play('levelup');
        this.haptics.levelUp();
      }),
      world.events.on('crateOpened', (ev) => {
        this.audio.play('levelup');
        this.haptics.levelUp();
        this.toastBanner.push({
          kind: 'achievement',
          title: `战地补给箱 · ${ev.name}`,
          body: ev.desc,
          durationMs: 3200,
        });
      }),
      world.events.on('fusionUnlocked', (ev) => {
        this.audio.play('levelup');
        this.haptics.bossIntro();
        this.toastBanner.push({
          kind: 'achievement',
          title: `元素融合觉醒：${ev.name}`,
          body: '双技能融合大招已激活！',
          durationMs: 3500,
        });
      }),
      world.events.on('bossIntro', (ev) => {
        this.audio.play('boss');
        this.haptics.bossIntro();
        this.bgm.setMode('boss');
        const boss = world.getMonsterById(ev.monsterId);
        if (boss) this.save.markMonsterSeen(boss.defId);
      }),
      world.events.on('bossPhase', () => {
        this.audio.play('boss');
        this.haptics.bossIntro();
      }),
      world.events.on('offersReady', (ev) => {
        this.buildPanel.hide();
        this.buildPanelOpen = false;
        const firstTut =
          world.stage.id === 1 &&
          !world.stage.endless &&
          !this.save.getTutorialFlag('firstPick')
            ? '新手提示：点击卡牌学习新技能或强化已有技能'
            : undefined;
        this.choiceOverlay.show(world, ev.offers, firstTut);
      }),
      world.events.on('runEnd', (ev) => {
        this.scene = 'result';
        this.bgm.stop();
        this.choiceOverlay.hide();
        this.pauseOverlay.hide();
        this.buildPanel.hide();
        this.codexScreen.hide();
        this.achievementsOverlay.hide();
        this.settingsOverlay.hide();
        this.audio.play(ev.won ? 'win' : 'lose');
        void this.lifecycle.setWakeLock(false);

        const reward = this.save.settleRun({
          stageId: world.stage.id,
          endless: Boolean(world.stage.endless),
          won: ev.won,
          wave: ev.wave,
          kills: world.stats.kills,
          stars: ev.stars,
          durationSec: world.time,
          ascension: world.ascension,
        });

        // Automatically advance home screen CTA to the next campaign stage upon victory
        if (ev.won && !world.stage.endless && world.stage.id >= 1 && world.stage.id < MAX_CAMPAIGN_STAGE) {
          this.currentStageId = world.stage.id + 1;
          this.currentAscension = 0;
        }

        this.evaluateAndNotifyAchievements(world.skills.some((s) => s.evolved));

        const bestEndless = this.save.getEndlessBestWave();
        this.resultDelayTimer = window.setTimeout(() => {
          this.resultDelayTimer = null;
          if (this.battle?.world === world) {
            this.resultOverlay.show(world, ev.won, ev.stars, bestEndless, reward);
          }
        }, 550);
      }),
    );

    // Wire HUD hit zones (Pause, 2x Speed, Leftmost Build button, 5 Skill slots with range preview)
    this.input.setZones(
      buildBattleHitZones(world, {
        onPause: () => {
          if (world.state === 'playing') {
            this.audio.play('select');
            this.clearRangePreview();
            this.pauseBattle();
          }
        },
        onToggleSpeed: () => {
          if (world.state === 'playing') {
            this.audio.play('select');
            controller.toggleSpeed();
          }
        },
        onOpenBuild: () => {
          if (world.state === 'playing') {
            this.audio.play('select');
            this.clearRangePreview();
            this.openBuildPanel(false);
          }
        },
        onSkillTap: (idx) => {
          if (world.state === 'playing' && world.skills[idx]) {
            this.audio.play('select');
            this.rangePreviewSkillIdx = idx;
            this.rangePreviewHolding = false;
            this.rangePreviewTimer = 1.6;
          }
        },
        onSkillHoldStart: (idx) => {
          if (world.state === 'playing' && world.skills[idx]) {
            this.haptics.tap();
            this.rangePreviewSkillIdx = idx;
            this.rangePreviewHolding = true;
            this.rangePreviewTimer = 0.25;
          }
        },
        onSkillHoldEnd: () => {
          this.rangePreviewHolding = false;
          this.rangePreviewTimer = 0;
          this.rangePreviewSkillIdx = -1;
        },
      }),
    );

    this.menuScreen.hide();
    this.stageSelect.hide();
    this.spellbookScreen.hide();
    this.talentsScreen.hide();
    this.gemsScreen.hide();
    this.codexScreen.hide();
    this.achievementsOverlay.hide();
    this.settingsOverlay.hide();
    this.confirmModal.hide();
    this.choiceOverlay.hide();
    this.pauseOverlay.hide();
    this.buildPanel.hide();
    this.resultOverlay.hide();
    const isBossStart = world.stage.endless
      ? world.wave.current > 0 && world.wave.current % 10 === 0
      : world.wave.current >= world.stage.waves;
    this.bgm.start(isBossStart ? 'boss' : 'normal');
    void this.lifecycle.setWakeLock(true);
  }

  private evaluateAndNotifyAchievements(hasEvolvedInRun: boolean): void {
    const newly = this.save.checkAchievements(hasEvolvedInRun);
    if (newly.length === 0) return;
    for (let i = 0; i < newly.length; i++) {
      const a = newly[i]!;
      this.toastBanner.push({
        kind: 'achievement',
        title: `成就解锁：${a.name}`,
        body: `${a.desc}（${formatAchievementReward(a)}）`,
      });
    }
  }

  private saveCurrentRunSnapshot(): void {
    if (!this.battle || this.scene !== 'battle') return;
    const w = this.battle.world;
    if (w.state === 'won' || w.state === 'lost') return;
    if (w.wave.current <= 0 || w.skills.length === 0) return;
    const snap = exportRunSnapshot(w, Date.now());
    this.save.saveRunSnapshot(snap);
  }

  private pauseBattle(): void {
    if (!this.battle || this.battle.world.state !== 'playing') return;
    this.bgm.pause();
    this.battle.setPaused(true);
    this.pauseOverlay.show(this.battle.world, this.audio.isMuted);
    void this.lifecycle.setWakeLock(false);
  }

  private resumeBattle(): void {
    if (!this.battle) return;
    this.codexScreen.hide();
    this.settingsOverlay.hide();
    this.pauseOverlay.hide();
    this.battle.setPaused(false);
    this.bgm.resume();
    this.lastMs = performance.now();
    void this.lifecycle.setWakeLock(true);
  }

  private clearRangePreview(): void {
    this.rangePreviewSkillIdx = -1;
    this.rangePreviewHolding = false;
    this.rangePreviewTimer = 0;
  }

  private openBuildPanel(fromPause = false): void {
    if (!this.battle) return;
    if (!fromPause && this.battle.world.state !== 'playing') return;
    this.buildPanelOpen = true;
    this.buildOpenedFromPause = fromPause;
    if (!fromPause) {
      this.bgm.pause();
      this.battle.setPaused(true);
    }
    this.buildPanel.show(this.battle.world, 0);
  }

  private closeBuildPanel(): void {
    if (!this.buildPanelOpen) return;
    const fromPause = this.buildOpenedFromPause;
    this.buildPanelOpen = false;
    this.buildOpenedFromPause = false;
    this.buildPanel.hide();
    if (!fromPause && this.battle && this.battle.world.state === 'paused') {
      this.battle.setPaused(false);
      this.bgm.resume();
      this.lastMs = performance.now();
    }
  }

  private teardownBattle(): void {
    this.bgm.stop();
    if (this.resultDelayTimer !== null) {
      window.clearTimeout(this.resultDelayTimer);
      this.resultDelayTimer = null;
    }
    for (let i = 0; i < this.worldUnsubs.length; i++) {
      this.worldUnsubs[i]!();
    }
    this.worldUnsubs.length = 0;
    this.renderer.unbindWorld();
    this.debugPanel?.setBattle(null);
    this.battle = null;
    this.buildPanelOpen = false;
  }

  dispose(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.teardownBattle();
    this.input.dispose();
    this.lifecycle.dispose();
    this.viewport.dispose();
  }
}

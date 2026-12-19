import type { GameSettings } from '../app/settingsStore';
import type { QualityPreset } from '../config/quality';

export interface SettingsOverlayHandlers {
  onChange: (patch: Partial<GameSettings>) => void;
  onExportSave: () => string;
  onImportSave: (base64: string) => { ok: true } | { ok: false; error: string };
  onRequestResetProgress: () => void;
  onUnlockDebug: () => void;
  onClose: () => void;
}

const APP_VERSION = 'v0.5.0 (M5)';

/**
 * Full mobile Settings modal (05 §8 & 06 §5):
 * SFX/Music sliders, Haptics, Screen Shake, Damage Numbers, Quality (Auto/High/Low),
 * FPS Cap (60/30), Confirm-Pick toggle, Reset Progress, and 7-tap version debug unlock.
 */
export class SettingsOverlay {
  readonly el: HTMLDivElement;
  private readonly handlers: SettingsOverlayHandlers;
  private readonly sfxInput: HTMLInputElement;
  private readonly sfxValEl: HTMLSpanElement;
  private readonly musicInput: HTMLInputElement;
  private readonly musicValEl: HTMLSpanElement;
  private readonly hapticsBtn: HTMLButtonElement;
  private readonly shakeBtn: HTMLButtonElement;
  private readonly dmgNumBtn: HTMLButtonElement;
  private readonly confirmPickBtn: HTMLButtonElement;
  private readonly qualityBtns: NodeListOf<HTMLButtonElement>;
  private readonly fpsBtns: NodeListOf<HTMLButtonElement>;
  private readonly versionEl: HTMLDivElement;

  private versionTapCount = 0;
  private lastVersionTapMs = 0;

  constructor(parent: HTMLElement, handlers: SettingsOverlayHandlers) {
    this.handlers = handlers;

    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.style.zIndex = '35';
    this.el.innerHTML = `
      <div class="modal-panel settings-panel">
        <div class="sheet-top">
          <button type="button" class="btn small" data-action="close">返回</button>
          <div class="sheet-title">设置</div>
          <div style="width:68px"></div>
        </div>

        <div class="settings-list">
          <div class="setting-row">
            <div class="setting-label">音效音量 <span data-role="sfx-val">80%</span></div>
            <input type="range" min="0" max="100" step="5" value="80" class="setting-slider" data-role="sfx" />
          </div>

          <div class="setting-row">
            <div class="setting-label">音乐音量 <span data-role="music-val">40%</span></div>
            <input type="range" min="0" max="100" step="5" value="40" class="setting-slider" data-role="music" />
            <div class="setting-hint">注：iPhone 侧边静音键开启时会自动静音网页音效</div>
          </div>

          <div class="setting-row toggle-row">
            <span class="setting-label">震动反馈（安卓支持）</span>
            <button type="button" class="toggle-pill" data-role="haptics">开</button>
          </div>

          <div class="setting-row toggle-row">
            <span class="setting-label">屏幕震动</span>
            <button type="button" class="toggle-pill" data-role="shake">开</button>
          </div>

          <div class="setting-row toggle-row">
            <span class="setting-label">伤害数字显示</span>
            <button type="button" class="toggle-pill" data-role="dmgNum">开</button>
          </div>

          <div class="setting-row toggle-row">
            <span class="setting-label">选卡二次确认（防误触）</span>
            <button type="button" class="toggle-pill" data-role="confirmPick">关</button>
          </div>

          <div class="setting-row">
            <div class="setting-label">画面质量</div>
            <div class="seg-group">
              <button type="button" class="seg-btn" data-quality="auto">自动</button>
              <button type="button" class="seg-btn" data-quality="high">高画质</button>
              <button type="button" class="seg-btn" data-quality="low">低画质</button>
            </div>
          </div>

          <div class="setting-row">
            <div class="setting-label">帧率上限</div>
            <div class="seg-group">
              <button type="button" class="seg-btn" data-fps="60">60 FPS</button>
              <button type="button" class="seg-btn" data-fps="30">30 FPS（省电）</button>
            </div>
          </div>

          <div class="setting-row">
            <div class="setting-label">存档备份（导出 / 导入 Base64）</div>
            <div class="seg-group">
              <button type="button" class="seg-btn" data-action="export-save">导出存档</button>
              <button type="button" class="seg-btn" data-action="import-save">导入存档</button>
            </div>
            <textarea class="save-io-box" data-role="save-io" rows="2" placeholder="点击“导出存档”生成备份码，或粘贴备份码后点“导入存档”"></textarea>
            <div class="setting-hint" data-role="save-status">iOS 长时间不打开 PWA 可能清理缓存，建议定期导出备份</div>
          </div>

          <div class="setting-row" style="padding-top:4px">
            <button type="button" class="btn small danger-btn" data-action="reset">重置全部存档与进度</button>
          </div>
        </div>

        <div class="settings-version" data-role="version">正中靶心 · ${APP_VERSION}</div>
      </div>
    `;

    this.sfxInput = this.el.querySelector('[data-role="sfx"]') as HTMLInputElement;
    this.sfxValEl = this.el.querySelector('[data-role="sfx-val"]') as HTMLSpanElement;
    this.musicInput = this.el.querySelector('[data-role="music"]') as HTMLInputElement;
    this.musicValEl = this.el.querySelector('[data-role="music-val"]') as HTMLSpanElement;
    this.hapticsBtn = this.el.querySelector('[data-role="haptics"]') as HTMLButtonElement;
    this.shakeBtn = this.el.querySelector('[data-role="shake"]') as HTMLButtonElement;
    this.dmgNumBtn = this.el.querySelector('[data-role="dmgNum"]') as HTMLButtonElement;
    this.confirmPickBtn = this.el.querySelector('[data-role="confirmPick"]') as HTMLButtonElement;
    this.qualityBtns = this.el.querySelectorAll<HTMLButtonElement>('[data-quality]');
    this.fpsBtns = this.el.querySelectorAll<HTMLButtonElement>('[data-fps]');
    this.versionEl = this.el.querySelector('[data-role="version"]') as HTMLDivElement;

    this.el.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.hide();
      this.handlers.onClose();
    });

    this.sfxInput.addEventListener('input', () => {
      const pct = Number(this.sfxInput.value);
      this.sfxValEl.textContent = `${pct}%`;
      this.handlers.onChange({ sfxVol: pct / 100 });
    });

    this.musicInput.addEventListener('input', () => {
      const pct = Number(this.musicInput.value);
      this.musicValEl.textContent = `${pct}%`;
      this.handlers.onChange({ musicVol: pct / 100 });
    });

    this.hapticsBtn.addEventListener('click', () => {
      const next = !this.hapticsBtn.classList.contains('on');
      this.setToggle(this.hapticsBtn, next);
      this.handlers.onChange({ haptics: next });
    });

    this.shakeBtn.addEventListener('click', () => {
      const next = !this.shakeBtn.classList.contains('on');
      this.setToggle(this.shakeBtn, next);
      this.handlers.onChange({ screenShake: next });
    });

    this.dmgNumBtn.addEventListener('click', () => {
      const next = !this.dmgNumBtn.classList.contains('on');
      this.setToggle(this.dmgNumBtn, next);
      this.handlers.onChange({ damageNumbers: next });
    });

    this.confirmPickBtn.addEventListener('click', () => {
      const next = !this.confirmPickBtn.classList.contains('on');
      this.setToggle(this.confirmPickBtn, next);
      this.handlers.onChange({ confirmPick: next });
    });

    this.qualityBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.quality as QualityPreset;
        this.highlightQuality(q);
        this.handlers.onChange({ quality: q });
      });
    });

    this.fpsBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const cap = Number(btn.dataset.fps) === 30 ? 30 : 60;
        this.highlightFps(cap);
        this.handlers.onChange({ fpsCap: cap });
      });
    });

    const saveIoBox = this.el.querySelector('[data-role="save-io"]') as HTMLTextAreaElement;
    const saveStatusEl = this.el.querySelector('[data-role="save-status"]') as HTMLDivElement;

    this.el.querySelector('[data-action="export-save"]')?.addEventListener('click', () => {
      const b64 = this.handlers.onExportSave();
      saveIoBox.value = b64;
      saveIoBox.select();
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard
          .writeText(b64)
          .then(() => {
            saveStatusEl.textContent = '✓ 已导出并复制到剪贴板！';
          })
          .catch(() => {
            saveStatusEl.textContent = '✓ 已生成存档码，请长按上方文本框复制';
          });
      } else {
        saveStatusEl.textContent = '✓ 已生成存档码，请长按上方文本框复制';
      }
    });

    this.el.querySelector('[data-action="import-save"]')?.addEventListener('click', () => {
      const text = saveIoBox.value.trim();
      if (!text) {
        saveStatusEl.textContent = '请先在上方粘贴 Base64 存档码';
        return;
      }
      const res = this.handlers.onImportSave(text);
      if (res.ok) {
        saveStatusEl.textContent = '✓ 存档导入成功！已生效。';
      } else {
        saveStatusEl.textContent = `✗ 导入失败：${res.error}`;
      }
    });

    this.el.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      this.handlers.onRequestResetProgress();
    });

    // Tap version 7 times to unlock debug panel (06 §6)
    this.versionEl.addEventListener('click', () => {
      const now = performance.now();
      if (now - this.lastVersionTapMs > 1800) {
        this.versionTapCount = 0;
      }
      this.lastVersionTapMs = now;
      this.versionTapCount++;
      if (this.versionTapCount >= 7) {
        this.versionTapCount = 0;
        this.versionEl.textContent = `正中靶心 · ${APP_VERSION} · 调试面板已开启`;
        this.handlers.onUnlockDebug();
      }
    });

    parent.appendChild(this.el);
  }

  show(settings: Readonly<GameSettings>): void {
    const sfxPct = Math.round(settings.sfxVol * 100);
    const musPct = Math.round(settings.musicVol * 100);
    this.sfxInput.value = String(sfxPct);
    this.sfxValEl.textContent = `${sfxPct}%`;
    this.musicInput.value = String(musPct);
    this.musicValEl.textContent = `${musPct}%`;

    this.setToggle(this.hapticsBtn, settings.haptics);
    this.setToggle(this.shakeBtn, settings.screenShake);
    this.setToggle(this.dmgNumBtn, settings.damageNumbers);
    this.setToggle(this.confirmPickBtn, settings.confirmPick);
    this.highlightQuality(settings.quality);
    this.highlightFps(settings.fpsCap);

    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }

  private setToggle(btn: HTMLButtonElement, on: boolean): void {
    btn.classList.toggle('on', on);
    btn.textContent = on ? '开' : '关';
  }

  private highlightQuality(q: QualityPreset): void {
    this.qualityBtns.forEach((b) => b.classList.toggle('active', b.dataset.quality === q));
  }

  private highlightFps(cap: 60 | 30): void {
    this.fpsBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.fps) === cap));
  }
}

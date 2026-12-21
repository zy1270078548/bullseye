import type { AudioManager, SfxName } from '../platform/audio';

export function isSoundboardEnabled(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('sfx') === '1';
  } catch {
    return false;
  }
}

interface SfxItem {
  name: SfxName;
  label: string;
  tag: string;
  accent: string;
}

const SFX_GROUPS: { title: string; items: SfxItem[] }[] = [
  {
    title: '技能施放 (12)',
    items: [
      { name: 'nova', label: '冰霜新星', tag: '欻咔嚓', accent: '#38bdf8' },
      { name: 'zap', label: '天雷落雷', tag: '滋啦轰', accent: '#facc15' },
      { name: 'wind', label: '龙卷风', tag: '呼——呜', accent: '#34d399' },
      { name: 'hurricane', label: '飓风术', tag: '呼唰!', accent: '#2dd4bf' },
      { name: 'ice', label: '冰锥术', tag: '嗖咔!', accent: '#67e8f9' },
      { name: 'chain', label: '连锁闪电', tag: '噼滋!', accent: '#fde047' },
      { name: 'fire', label: '火球/陨石', tag: '呼噗!', accent: '#fb923c' },
      { name: 'boom', label: '重型爆炸', tag: '轰嘭!', accent: '#f97316' },
      { name: 'laser', label: '脉冲激光', tag: '滋——!', accent: '#c084fc' },
      { name: 'focus', label: '聚焦激光', tag: '嗡滋', accent: '#a855f7' },
      { name: 'log', label: '滚木', tag: '咚隆!', accent: '#d97706' },
      { name: 'shoot', label: '奥术飞弹', tag: '咻!', accent: '#e879f9' },
    ],
  },
  {
    title: '怪物受击 & 反馈 (9)',
    items: [
      { name: 'hit_ice', label: '冰系命中', tag: '咔欻!', accent: '#38bdf8' },
      { name: 'hit_elec', label: '雷电命中', tag: '滋啦!', accent: '#facc15' },
      { name: 'hit_wind', label: '龙卷风命中', tag: '呼唰!', accent: '#34d399' },
      { name: 'hit_fire', label: '火焰命中', tag: '噗哧!', accent: '#fb923c' },
      { name: 'hit_arcane', label: '奥术命中', tag: '噗!', accent: '#e879f9' },
      { name: 'hit_laser', label: '激光命中', tag: '滋哧!', accent: '#c084fc' },
      { name: 'hit_log', label: '滚木碾压', tag: '咚!', accent: '#d97706' },
      { name: 'crit', label: '暴击叠加', tag: '重破!', accent: '#fbbf24' },
      { name: 'immune', label: '免疫弹反', tag: '闷挡', accent: '#94a3b8' },
    ],
  },
  {
    title: '击杀 & 系统 (6)',
    items: [
      { name: 'kill', label: '击杀小怪', tag: '脆爆', accent: '#f87171' },
      { name: 'kill_big', label: '击杀精英', tag: '重爆', accent: '#ef4444' },
      { name: 'hurt', label: '城墙受击', tag: '闷震', accent: '#fb7185' },
      { name: 'boss', label: 'Boss 登场', tag: '嘶吼', accent: '#f43f5e' },
      { name: 'levelup', label: '升级/觉醒', tag: '清铃', accent: '#60a5fa' },
      { name: 'select', label: 'UI 点击', tag: '清脆', accent: '#cbd5e1' },
    ],
  },
];

/**
 * Mobile-friendly SFX audition board (`?sfx=1` or from `?debug=1`),
 * letting the user test all 27 real CC0 samples & a live combat mix combo directly on phone speakers.
 */
export class SfxSoundboard {
  readonly el: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;
  private comboTimers: number[] = [];

  constructor(
    parent: HTMLElement,
    private readonly audio: AudioManager,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'overlay';
    this.el.style.zIndex = '60';
    this.el.style.alignItems = 'flex-start';
    this.el.style.overflowY = 'auto';
    this.el.style.padding = 'max(14px, env(safe-area-inset-top)) 12px max(18px, env(safe-area-inset-bottom))';

    const card = document.createElement('div');
    card.style.cssText =
      'width:100%;max-width:440px;margin:0 auto;background:#111625;border-radius:14px;padding:14px 12px 16px;box-shadow:0 18px 44px rgba(0,0,0,.65);color:#eef2ff;';

    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;';
    header.innerHTML = `
      <div>
        <div style="font-size:16px;font-weight:800;letter-spacing:.3px;">真采样音效试听台 (CC0)</div>
        <div data-role="status" style="font-size:11px;color:#94a3b8;margin-top:2px;">点任意按钮解锁音频并试听 27 条真实采样</div>
      </div>
      <button type="button" data-act="close" style="background:#1e263b;color:#cbd5e1;border:none;border-radius:8px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer;">关闭</button>
    `;
    card.appendChild(header);
    this.statusEl = header.querySelector('[data-role="status"]') as HTMLDivElement;

    const comboBtn = document.createElement('button');
    comboBtn.type = 'button';
    comboBtn.dataset.act = 'combo';
    comboBtn.textContent = '一键试听：实战连招混音（冰晶+天雷+龙卷+暴击）';
    comboBtn.style.cssText =
      'width:100%;margin-bottom:12px;padding:11px 12px;border:none;border-radius:10px;background:linear-gradient(90deg,#0284c7,#7c3aed);color:#fff;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 4px 16px rgba(56,189,248,.28);';
    card.appendChild(comboBtn);

    for (const group of SFX_GROUPS) {
      const title = document.createElement('div');
      title.textContent = group.title;
      title.style.cssText =
        'font-size:12px;font-weight:700;color:#94a3b8;margin:10px 0 6px;letter-spacing:.4px;';
      card.appendChild(title);

      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:7px;';
      for (const item of group.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.sfx = item.name;
        btn.style.cssText =
          `display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 4px;border:none;border-radius:9px;background:#1a2236;color:#f1f5f9;cursor:pointer;box-shadow:inset 0 -2px 0 ${item.accent}66;transition:transform .08s,background .08s;`;
        btn.innerHTML = `<span style="font-size:12px;font-weight:700;line-height:1.2;">${item.label}</span><span style="font-size:10px;color:${item.accent};opacity:.95;">${item.tag}</span>`;
        grid.appendChild(btn);
      }
      card.appendChild(grid);
    }

    card.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!btn) return;
      if (btn.dataset.act === 'close') {
        this.hide();
        return;
      }
      if (btn.dataset.act === 'combo') {
        void this.playComboDemo();
        return;
      }
      const sfx = btn.dataset.sfx as SfxName | undefined;
      if (sfx) {
        btn.style.transform = 'scale(0.94)';
        btn.style.background = '#283454';
        window.setTimeout(() => {
          btn.style.transform = '';
          btn.style.background = '#1a2236';
        }, 120);
        void this.playAudition(sfx);
      }
    });

    this.el.appendChild(card);
    parent.appendChild(this.el);
  }

  show(): void {
    this.el.classList.add('active');
    this.refreshStatus();
  }

  hide(): void {
    this.clearComboTimers();
    this.el.classList.remove('active');
  }

  private async ensureReady(): Promise<void> {
    this.audio.unlock();
    if (this.audio.loadedSampleCount < this.audio.totalSampleCount) {
      this.statusEl.textContent = '正在解码真实采样...';
      await this.audio.preloadSamples();
    }
    this.refreshStatus();
  }

  private async playAudition(name: SfxName): Promise<void> {
    await this.ensureReady();
    this.audio.play(name, { bypassThrottle: true });
  }

  private async playComboDemo(): Promise<void> {
    this.clearComboTimers();
    await this.ensureReady();
    const seq: [number, SfxName][] = [
      [0, 'nova'],
      [110, 'hit_ice'],
      [260, 'zap'],
      [340, 'hit_elec'],
      [420, 'crit'],
      [580, 'wind'],
      [720, 'hit_wind'],
      [880, 'hit_wind'],
      [1040, 'fire'],
      [1200, 'boom'],
      [1260, 'crit'],
      [1360, 'kill_big'],
    ];
    for (const [ms, name] of seq) {
      const id = window.setTimeout(() => {
        this.audio.play(name, { bypassThrottle: true });
      }, ms);
      this.comboTimers.push(id);
    }
  }

  private refreshStatus(): void {
    const loaded = this.audio.loadedSampleCount;
    const total = this.audio.totalSampleCount;
    this.statusEl.textContent =
      loaded >= total
        ? `已就绪：${loaded}/${total} 条 CC0 真实采样（无电子滴丢）`
        : `点击任意按钮解锁 · 已加载 ${loaded}/${total} 条真实采样`;
  }

  private clearComboTimers(): void {
    for (const id of this.comboTimers) {
      window.clearTimeout(id);
    }
    this.comboTimers = [];
  }
}

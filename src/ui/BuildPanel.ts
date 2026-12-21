import { getFusionDef } from '../data/fusions';
import { getTalentDef } from '../data/skills';
import { getCachedIconDataUrl } from '../render/icons';
import type { WorldReadonlyView } from '../sim/types';

export class BuildPanel {
  readonly el: HTMLDivElement;
  private readonly listEl: HTMLDivElement;

  constructor(parent: HTMLElement, onClose: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.innerHTML = `
      <div class="modal-panel">
        <div class="ink-title"><span>当前构筑</span></div>
        <div class="build-detail-list"></div>
        <button class="btn primary small" data-action="close">关闭</button>
      </div>
    `;

    this.listEl = this.el.querySelector('.build-detail-list') as HTMLDivElement;
    this.el.querySelector('[data-action="close"]')?.addEventListener('click', onClose);
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) onClose();
    });

    parent.appendChild(this.el);
  }

  show(world: WorldReadonlyView): void {
    this.listEl.innerHTML = '';

    if (world.fusions.size > 0) {
      const fItem = document.createElement('div');
      fItem.className = 'build-detail-item';
      let fHtml = '<strong>✨ 已激活元素融合</strong><div class="build-skill-row">';
      for (const fid of world.fusions) {
        const def = getFusionDef(fid);
        fHtml += `<span class="build-chip evo">${def?.name ?? fid}</span>`;
      }
      fHtml += '</div>';
      fItem.innerHTML = fHtml;
      this.listEl.appendChild(fItem);
    }

    for (let i = 0; i < world.skills.length; i++) {
      const s = world.skills[i]!;
      const item = document.createElement('div');
      item.className = 'build-detail-item';

      const iconUrl = getCachedIconDataUrl(s.def.icon, 64);
      const dmg = world.stats.damageBySkill[s.id] ?? 0;
      const dmgTxt = dmg >= 10000 ? `${(dmg / 10000).toFixed(1)}万` : String(Math.round(dmg));
      const statLine = `冷却 ${s.finalCd.toFixed(2)}s · 系数 ${(s.stats.coef * s.skillAmp).toFixed(2)} · 累计伤害 ${dmgTxt}`;

      let chips = '';
      if (s.talents.size === 0) {
        chips = '<span class="build-chip">尚未选择词条</span>';
      } else {
        for (const [tid, stacks] of s.talents.entries()) {
          const tDef = getTalentDef(s.id, tid);
          const cls = tDef?.kind === 'evolution' ? 'build-chip evo' : 'build-chip';
          chips += `<span class="${cls}">${tDef?.name ?? tid}${stacks > 1 ? ` ×${stacks}` : ''}</span>`;
        }
      }

      item.innerHTML = `
        <div class="build-detail-head">
          <img src="${iconUrl}" alt="" />
          <div>
            <strong>${s.def.name}${s.evolved ? ' ★已进化' : ''}</strong>
            <div class="build-detail-meta">${statLine}</div>
          </div>
        </div>
        <div class="build-skill-row">${chips}</div>
      `;
      this.listEl.appendChild(item);
    }
    this.el.classList.add('show');
  }

  hide(): void {
    this.el.classList.remove('show');
  }
}

/**
 * Reusable doodle confirmation modal (safe on iOS standalone PWA where window.confirm can fail).
 */
export class ConfirmModal {
  readonly el: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly okBtn: HTMLButtonElement;
  private onConfirm: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'overlay modal-overlay';
    this.el.style.zIndex = '45';
    this.el.innerHTML = `
      <div class="modal-panel" style="max-width:340px">
        <div class="sheet-title" data-role="title">确认操作</div>
        <div data-role="body" style="font-size:14px;line-height:1.55;text-align:center;font-weight:700"></div>
        <div style="display:flex;gap:10px;width:100%;justify-content:center">
          <button type="button" class="btn small" data-action="cancel">取消</button>
          <button type="button" class="btn small primary" data-action="ok">确认</button>
        </div>
      </div>
    `;

    this.titleEl = this.el.querySelector('[data-role="title"]') as HTMLDivElement;
    this.bodyEl = this.el.querySelector('[data-role="body"]') as HTMLDivElement;
    this.okBtn = this.el.querySelector('[data-action="ok"]') as HTMLButtonElement;

    this.el.querySelector('[data-action="cancel"]')?.addEventListener('click', () => this.hide());
    this.okBtn.addEventListener('click', () => {
      const cb = this.onConfirm;
      this.hide();
      cb?.();
    });

    parent.appendChild(this.el);
  }

  open(title: string, message: string, okText: string, onConfirm: () => void): void {
    this.titleEl.textContent = title;
    this.bodyEl.textContent = message;
    this.okBtn.textContent = okText;
    this.onConfirm = onConfirm;
    this.el.classList.add('show');
  }

  hide(): void {
    this.onConfirm = null;
    this.el.classList.remove('show');
  }
}

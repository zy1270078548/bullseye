import { registerSW } from 'virtual:pwa-register';

export interface PwaUpdateHandle {
  showPrompt: (onRefresh: () => void) => void;
  hidePrompt: () => void;
}

/**
 * Creates a doodle-styled toast banner shown when a new PWA Service Worker is ready.
 */
export function createPwaUpdateBanner(parent: HTMLElement): PwaUpdateHandle {
  const el = document.createElement('div');
  el.className = 'pwa-toast';
  el.innerHTML = `
    <span class="pwa-toast-text">发现新版本，点击刷新体验最新内容</span>
    <div class="pwa-toast-actions">
      <button type="button" class="btn small primary" data-act="refresh">立即刷新</button>
      <button type="button" class="btn small" data-act="dismiss">稍后</button>
    </div>
  `;

  let refreshCb: (() => void) | null = null;
  el.querySelector('[data-act="refresh"]')?.addEventListener('click', () => {
    refreshCb?.();
  });
  el.querySelector('[data-act="dismiss"]')?.addEventListener('click', () => {
    el.classList.remove('show');
  });

  parent.appendChild(el);

  return {
    showPrompt(onRefresh: () => void): void {
      refreshCb = onRefresh;
      el.classList.add('show');
    },
    hidePrompt(): void {
      el.classList.remove('show');
    },
  };
}

/**
 * Registers the generated Workbox Service Worker for offline play and prompts on updates (01 §6.7).
 */
export function initPwa(uiRoot: HTMLElement): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const banner = createPwaUpdateBanner(uiRoot);
  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh(): void {
        banner.showPrompt(() => {
          void updateSW(true);
        });
      },
      onOfflineReady(): void {
        // Offline cache is ready; no intrusive banner needed.
      },
    });
  } catch {
    // Ignore registration errors in insecure HTTP LAN dev sessions.
  }
}

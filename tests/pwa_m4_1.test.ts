import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import manifestRaw from '../public/manifest.webmanifest?raw';
import deployWorkflow from '../.github/workflows/deploy.yml?raw';

describe('M4-1 PWA Manifest, Meta Tags & Deploy Workflow', () => {
  it('validates manifest.webmanifest fields and icons for iOS & Android PWA installation', () => {
    const manifest = JSON.parse(manifestRaw) as {
      display: string;
      orientation: string;
      background_color: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.display).toBe('standalone');
    expect(manifest.orientation).toBe('portrait');
    expect(manifest.background_color).toBe('#141926');
    expect(manifest.theme_color).toBe('#141926');
    expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('includes iOS standalone, safe-area viewport-fit=cover, and manifest tags in index.html', () => {
    expect(indexHtml).toContain('viewport-fit=cover');
    expect(indexHtml).toContain('apple-mobile-web-app-capable');
    expect(indexHtml).toContain('apple-mobile-web-app-status-bar-style');
    expect(indexHtml).toContain('apple-touch-icon');
    expect(indexHtml).toContain('manifest.webmanifest');
  });

  it('includes GitHub Pages auto-deploy workflow on push to main', () => {
    expect(deployWorkflow).toContain('branches: [main]');
    expect(deployWorkflow).toContain('npm run build');
    expect(deployWorkflow).toContain('actions/deploy-pages');
  });
});

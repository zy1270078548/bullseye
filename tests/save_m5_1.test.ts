import { describe, expect, it } from 'vitest';
import {
  MemoryStorageBackend,
  SAVE_BACKUP_KEY,
  SAVE_STORAGE_KEY,
  SaveManager,
} from '../src/meta/save';

describe('M5-1 Full Save System (Migration, Backup Recovery, Base64 Export/Import)', () => {
  it('initializes fresh save with 5 starter spellbooks at Lv1 and others locked at Lv0', () => {
    const backend = new MemoryStorageBackend();
    const sm = new SaveManager(backend);
    const s = sm.current;

    expect(s.version).toBe(2);
    expect(s.coins).toBe(0);
    expect(s.runestones).toBe(0);
    expect(s.spellbook.missile).toBe(1);
    expect(s.spellbook.fireball).toBe(1);
    expect(s.spellbook.ice).toBe(1);
    expect(s.spellbook.thunder).toBe(1);
    expect(s.spellbook.log).toBe(1);
    expect(s.spellbook.nova).toBe(0);
    expect(s.spellbook.meteor).toBe(0);
    expect(s.talents.atk).toBe(0);
  });

  it('writes .bak backup before overwriting and automatically recovers when primary save is corrupted', () => {
    const backend = new MemoryStorageBackend();
    const sm = new SaveManager(backend);
    sm.debugGrantCurrency(500, 10);
    sm.settleRun({
      stageId: 1,
      endless: false,
      won: true,
      wave: 20,
      kills: 200,
      stars: 3,
      durationSec: 300,
    });
    // Flush once more so .bak contains the settled save
    sm.flush();
    expect(backend.getItem(SAVE_BACKUP_KEY)).toBeTruthy();

    // Corrupt primary save
    backend.setItem(SAVE_STORAGE_KEY, '{corrupted_json!!!');

    const recovered = new SaveManager(backend);
    expect(recovered.recoveredFromBackup).toBe(true);
    expect(recovered.current.progress.clearedStage).toBe(1);
    expect(recovered.current.progress.stars[1]).toBe(3);
    expect(recovered.current.coins).toBeGreaterThanOrEqual(500);
  });

  it('migrates version 0 saves to version 1 without data loss', () => {
    const backend = new MemoryStorageBackend();
    backend.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        version: 0,
        coins: 1234,
        runestones: 7,
        progress: { clearedStage: 2, stars: { 1: 3, 2: 2 }, endlessBest: 12, seenMonsters: ['slime'] },
      }),
    );

    const sm = new SaveManager(backend);
    expect(sm.current.version).toBe(2);
    expect(sm.current.coins).toBe(1234);
    expect(sm.current.runestones).toBe(7);
    expect(sm.current.progress.clearedStage).toBe(2);
    expect(sm.current.progress.maxAscensionUnlocked).toBe(1);
    // Stage 1 & 2 cleared automatically unlocks nova/grenade/chain/tornado to >= Lv1
    expect(sm.current.spellbook.nova).toBeGreaterThanOrEqual(1);
    expect(sm.current.spellbook.chain).toBeGreaterThanOrEqual(1);
  });

  it('migrates version 1 saves to version 2 converting owned/equipped gems into Rare bag items & preset 0', () => {
    const backend = new MemoryStorageBackend();
    backend.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        coins: 888,
        runestones: 12,
        progress: {
          clearedStage: 6,
          stars: { 1: 3, 6: 2 },
          endlessBest: 0,
          seenMonsters: ['slime'],
          tutorialFlags: {},
          achievements: [],
        },
        gems: {
          owned: ['first_strike', 'last_stand'],
          equipped: ['first_strike', 'last_stand'],
        },
      }),
    );

    const sm = new SaveManager(backend);
    expect(sm.current.version).toBe(2);
    expect(sm.current.coins).toBe(888);
    expect(sm.current.progress.maxAscensionUnlocked).toBe(1);
    expect(sm.getGemBagCount('first_strike', 'rare')).toBe(1);
    expect(sm.getGemBagCount('last_stand', 'rare')).toBe(1);
    expect(sm.getActiveGemEntries()).toEqual([
      { id: 'first_strike', rarity: 'rare' },
      { id: 'last_stand', rarity: 'rare' },
    ]);
  });

  it('exports and imports Base64 save strings cleanly and rejects invalid strings', () => {
    const srcBackend = new MemoryStorageBackend();
    const src = new SaveManager(srcBackend);
    src.debugGrantCurrency(2500, 15);
    src.upgradeSpellbook('missile');
    src.upgradeTalent('atk');
    src.markMonsterSeen('slime_king');

    const b64 = src.exportBase64();
    expect(b64.length).toBeGreaterThan(20);

    const dstBackend = new MemoryStorageBackend();
    const dst = new SaveManager(dstBackend);
    expect(dst.importBase64('not_valid_base64!!!').ok).toBe(false);

    const okRes = dst.importBase64(b64);
    expect(okRes.ok).toBe(true);
    expect(dst.current.coins).toBe(src.current.coins);
    expect(dst.current.spellbook.missile).toBe(2);
    expect(dst.current.talents.atk).toBe(1);
    expect(dst.current.progress.seenMonsters).toContain('slime_king');
  });
});

import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '../src/save/backup';
import { encodeBlob } from '../src/save/codec';
import { saveKeyFor } from '../src/save/profiles';
import { createSaveStore, type BlobStore } from '../src/save/saveStore';
import { defaultSave, migrateSave } from '../src/save/types';

/**
 * Regression guard: every frozen save in tests/fixtures/saves (exactly as stored on a device) must keep loading with
 * NOTHING lost. Never edit or delete a fixture; add a new one when the save shape changes.
 */
const raws = import.meta.glob('./fixtures/saves/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const entries = Object.entries(raws).map(([path, text]) => [path.split('/').pop()!, text] as const);
const files = entries.map(([name]) => name);

function memory(): BlobStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get(key) {
      return data.get(key);
    },
    async set(key, value) {
      data.set(key, value);
    },
  };
}

/** What a load must give: the fixture itself, with newer fields that it lacks filled from the defaults. */
function expectedFor(fixture: Record<string, unknown>) {
  return { ...defaultSave(), ...fixture };
}

describe('frozen saves keep loading', () => {
  it('has fixtures for at least 0.0.020 and 0.0.028', () => {
    expect(files).toContain('save-0.0.020.json');
    expect(files).toContain('save-0.0.028.json');
  });

  for (const [file, text] of entries) {
    const fixture = JSON.parse(text) as Record<string, unknown>;
    const expected = expectedFor(fixture);

    describe(file, () => {
      it('migrateSave keeps every field and fills newer ones with defaults', () => {
        const save = migrateSave(fixture);
        expect(save).toEqual(expected);
        expect(save!.board).not.toBeNull();
      });

      it('loads through the real save store', async () => {
        const mem = memory();
        const store = createSaveStore(mem, memory(), () => undefined);
        await store.loadProfiles();
        const player = (await store.addPlayer('earth'))!;
        mem.data.set(saveKeyFor(player.id), encodeBlob(fixture));
        const loaded = await store.select(player.id);
        expect(loaded).toEqual(expected);
        expect(loaded!.board).not.toBeNull();
      });

      it('loads through the backup restore path', async () => {
        const player = { id: 'p3', face: 'fire' as const, color: '#fbc02d' };
        const parsed = parseBackup(buildBackup(player, fixture as never, '2026-12-20'));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.backup.save).toEqual(expected);
        const store = createSaveStore(memory(), memory(), () => undefined);
        await store.loadProfiles();
        expect(await store.restorePlayer(parsed.backup)).toEqual(expected);
        const again = await store.select('p3');
        expect(again).toEqual(expected);
        expect(again!.board).not.toBeNull();
      });
    });
  }
});

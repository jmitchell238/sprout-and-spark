import { describe, expect, it } from 'vitest';

const files = import.meta.glob('../src/sim/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('src/sim stays pure', () => {
  it('finds the sim files', () => {
    expect(Object.keys(files).length).toBeGreaterThan(0);
  });
  for (const [path, source] of Object.entries(files)) {
    it(`${path} has no Phaser, DOM, clock or Math.random`, () => {
      const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(text).not.toMatch(/from ['"]phaser['"]/);
      expect(text).not.toMatch(/from ['"][^'"]*\/(save|render)\/|idb-keyval/);
      expect(text).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|\bwindow\b|\bdocument\b|localStorage/);
    });
  }
});

const saveFiles = import.meta.glob('../src/save/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('src/save keeps its key prefix in one place', () => {
  for (const [path, source] of Object.entries(saveFiles)) {
    it(`${path} does not hard-code the prefix text`, () => {
      if (path.endsWith('/keys.ts')) return;
      const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(text).not.toMatch(/['"`]sprout-and-spark/);
    });
  }
});

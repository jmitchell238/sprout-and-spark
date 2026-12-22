import { describe, expect, it } from 'vitest';
import { buildLogText, deviceShortName, logFileName, shareTextFile } from '../src/platform/logShare';

const file = { fileName: 'a.txt', subject: 's', content: 'c' };

describe('log share', () => {
  it('names the file by version and local time', () => {
    expect(logFileName('0.0.048', new Date(2026, 11, 22, 14, 3))).toBe('sprout-and-spark-log-0.0.048-2026-12-22-1403.txt');
    expect(deviceShortName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('iPad');
  });
  it('holds only the header, play log and events', () => {
    const text = buildLogText({ version: '0.0.048' }, ['player 1 total 5 s'], ['line one']);
    expect(text).toBe('Sprout & Spark log\nversion: 0.0.048\n== PLAY LOG ==\nplayer 1 total 5 s\n== EVENTS (1) ==\nline one\n');
  });
  it('uses the share sheet, in the same turn as the tap', async () => {
    let called = false;
    const result = shareTextFile({ makeFile: () => 'f', share: async () => void (called = true) }, file);
    expect(called).toBe(true);
    await expect(result).resolves.toBe('shared');
  });
  it('falls back to download, then copy; closing the sheet is not a failure', async () => {
    const got: string[] = [];
    const download = (c: string) => void got.push(c);
    await expect(shareTextFile({ makeFile: () => 'f', share: async () => undefined, canShare: () => false, download }, file)).resolves.toBe('downloaded');
    await expect(shareTextFile({ copy: async (t) => void got.push(t) }, file)).resolves.toBe('copied');
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    await expect(shareTextFile({ makeFile: () => 'f', share: () => Promise.reject(abort), download }, file)).resolves.toBe('cancelled');
    await expect(shareTextFile({}, file)).resolves.toBe('failed');
    expect(got).toEqual(['c', 'c']);
  });
});

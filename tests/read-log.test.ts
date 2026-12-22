import { describe, expect, it } from 'vitest';
import { format, summarize } from '../tools/read-log.mjs';

const text = `Sprout & Spark log
version: 0.0.048
== PLAY LOG ==
player 1 total 4320 s
player 1 day 2026-12-22 1800 s
player 1 milestone champion:fire at 900 s on 2026-12-22 (Champion Spark)
player 1 milestone fight:5 before-the-log on 2026-12-22 (Fight level 5)
player 1 milestone giant:thumpadon at 100 s on 2026-12-22 (Thumpadon)
== EVENTS (5) ==
=== launch 1 === 2026-12-22T10:00:00.000Z
+5ms 2026-12-22T10:00:00.000Z INFO [start] launch {"version":"0.0.048"}
+9ms 2026-12-22T10:00:01.000Z ERROR [error] boom
+10ms 2026-12-22T10:00:02.000Z INFO [frames] Board {"seconds":20,"fps":59,"worstMs":120,"over50":3}
+11ms 2026-12-22T10:00:03.000Z INFO [frames] Title {"seconds":4,"fps":60,"worstMs":20,"over50":0}
`;

describe('read-log', () => {
  it('summarises launches, errors, slow scenes, play time and milestones in order', () => {
    const s = summarize(text);
    expect(s.launches).toEqual([{ n: 1, time: '2026-12-22T10:00:00.000Z', errors: 1, warnings: 0 }]);
    expect(s.slow.map((x) => x.scene)).toEqual(['Board']);
    expect(s.players['player 1']!.total).toBe(4320);
    expect(s.players['player 1']!.days).toEqual({ '2026-12-22': 1800 });
    expect(s.players['player 1']!.milestones.map((m) => m.label)).toEqual(['Fight level 5', 'Thumpadon', 'Champion Spark']);
    const out = format(s);
    expect(out).toContain('boom');
    expect(out).toContain('before the log');
  });
});

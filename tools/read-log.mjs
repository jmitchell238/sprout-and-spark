// Summarize a Sprout & Spark log (the .txt from "Share log" on the grown-up screen). No dependencies.
//   node tools/read-log.mjs path/to/sprout-and-spark-log-....txt
// Prints: launches, errors and warnings, slow scenes, play time per day and milestones in the order they happened.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LINE = /^\+(\d+)ms (\S+) (INFO|WARN|ERROR) \[([^\]]*)\] (.*)$/;
const LAUNCH = /^=== launch (\d+) ===\s*(\S*)/;
const TOTAL = /^(player \d) total (\d+) s$/;
const DAY = /^(player \d) day (\S+) (\d+) s$/;
const MILESTONE = /^(player \d) milestone (\S+) (?:at (\d+) s|(before-the-log|by-grown-up-tools)) on (\S+) \((.*)\)$/;

/** Turn the whole file text into a summary object (also used by the tests). */
export function summarize(text) {
  const launches = [];
  const issues = [];
  const slow = [];
  const players = {};
  const player = (name) => (players[name] ??= { total: 0, days: {}, milestones: [] });
  let launch = null;
  let m;
  for (const raw of text.split(/\r?\n/)) {
    if ((m = TOTAL.exec(raw))) player(m[1]).total = Number(m[2]);
    else if ((m = DAY.exec(raw))) player(m[1]).days[m[2]] = Number(m[3]);
    else if ((m = MILESTONE.exec(raw))) {
      player(m[1]).milestones.push({ id: m[2], at: m[3] === undefined ? null : Number(m[3]), how: m[4] ?? null, date: m[5], label: m[6] });
    } else if ((m = LAUNCH.exec(raw))) {
      launch = { n: Number(m[1]), time: m[2], errors: 0, warnings: 0 };
      launches.push(launch);
    } else if ((m = LINE.exec(raw))) {
      const [, , time, level, cat, msg] = m;
      if (level !== 'INFO') {
        issues.push({ launch: launch?.n, level, cat, msg, time });
        if (launch) launch[level === 'ERROR' ? 'errors' : 'warnings'] += 1;
      }
      const visit = cat === 'frames' ? /^(\S+) (\{.*\})$/.exec(msg) : null;
      if (visit) {
        try {
          const data = JSON.parse(visit[2]);
          if (data.over50 > 0 || data.fps < 45) slow.push({ launch: launch?.n, time, scene: visit[1], ...data });
        } catch {
          // a cut-off line
        }
      }
    }
  }
  for (const p of Object.values(players)) p.milestones.sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
  return { launches, issues, slow, players };
}

const minutes = (seconds) => {
  const min = Math.floor(seconds / 60);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
};

export function format(summary) {
  const out = [`Launches: ${summary.launches.length}`];
  for (const l of summary.launches) out.push(`  launch ${l.n} at ${l.time}: ${l.errors} errors, ${l.warnings} warnings`);
  out.push('', `Errors and warnings (${summary.issues.length}):`);
  const seen = new Map();
  for (const i of summary.issues) {
    const key = `${i.level} [${i.cat}] ${i.msg}`;
    const found = seen.get(key);
    if (found) found.count += 1;
    else seen.set(key, { count: 1, launch: i.launch, time: i.time, key });
  }
  for (const s of [...seen.values()].slice(0, 40)) out.push(`  x${s.count} launch ${s.launch} ${s.time} ${s.key}`.slice(0, 260));
  out.push('', `Slow scene visits, worst first (${summary.slow.length}):`);
  for (const s of [...summary.slow].sort((a, b) => b.worstMs - a.worstMs).slice(0, 20)) {
    out.push(`  launch ${s.launch} ${s.time} ${s.scene}: worst ${s.worstMs} ms, ${s.over50} over 50 ms, ${s.fps} fps, ${s.seconds} s`);
  }
  for (const [name, p] of Object.entries(summary.players)) {
    out.push('', `${name}: ${minutes(p.total)} played`);
    for (const [day, seconds] of Object.entries(p.days)) out.push(`  ${day}  ${minutes(seconds)}`);
    out.push('  milestones:');
    for (const x of p.milestones) {
      const when = x.at !== null ? `after ${minutes(x.at)}` : x.how === 'before-the-log' ? 'before the log' : 'grown-up tools';
      out.push(`    ${when.padEnd(18)} ${x.date}  ${x.label}`);
    }
  }
  return out.join('\n');
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) {
  const path = process.argv[2];
  if (!path) {
    console.error('usage: node tools/read-log.mjs <log.txt>');
    process.exit(2);
  }
  console.log(format(summarize(readFileSync(path, 'utf8'))));
}

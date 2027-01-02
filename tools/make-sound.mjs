// Make the sound effects and music with ElevenLabs. See tools/SOUND.md.
//   node tools/make-sound.mjs --dry            list everything (no key needed)
//   node tools/make-sound.mjs                  make every clip that is missing
//   node tools/make-sound.mjs --force          redo every clip
//   node tools/make-sound.mjs --only merge     redo one id
// Items marked "external": true in data/sounds.json are hand-placed files (CC0 music); they are never generated or overwritten, only listed in the manifest.
// Needs env ELEVENLABS_API_KEY (never put it in a file).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'audio');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const force = args.includes('--force');
const onlyAt = args.indexOf('--only');
const only = onlyAt >= 0 ? args[onlyAt + 1] : null;
if (onlyAt >= 0 && !only) fail('--only needs an id, e.g. --only merge');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const data = JSON.parse(readFileSync(join(root, 'data', 'sounds.json'), 'utf-8'));
const items = [
  ...data.sfx.map((s) => ({ kind: 'sfx', file: `sfx/${s.id}.mp3`, ...s })),
  ...data.music.map((m) => ({ kind: 'music', file: `music/${m.id}.mp3`, ...m })),
];
let todo = items;
if (only) {
  todo = items.filter((i) => i.id === only);
  if (todo.length === 0) fail(`"${only}" is not an id. Run with --dry to see them.`);
}

if (dry) {
  for (const i of items) console.log(`${i.file}\t${i.kind === 'sfx' ? i.duration + 's' : i.lengthMs / 1000 + 's'}\t${i.prompt}`);
  console.log(`\n${items.length} clips (dry run: nothing was sent).`);
  process.exit(0);
}

// The key is only needed when something has to be made; without it the manifest can still be rewritten.
const key = process.env.ELEVENLABS_API_KEY;

mkdirSync(join(outDir, 'sfx'), { recursive: true });
mkdirSync(join(outDir, 'music'), { recursive: true });

async function request(item) {
  if (item.kind === 'sfx') {
    return fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: `${item.prompt}. ${data.style}`,
        duration_seconds: item.duration,
        prompt_influence: item.influence ?? 0.5,
      }),
    });
  }
  return fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ prompt: item.prompt, music_length_ms: item.lengthMs, force_instrumental: true }),
  });
}

let made = 0;
const failed = [];
for (const item of todo) {
  const path = join(outDir, item.file);
  if (!force && !only && existsSync(path)) continue;
  if (item.external) {
    console.log(`skip ${item.file}: external (CC0 file, see CREDITS.md); never regenerated.`);
    continue;
  }
  if (!key) fail('Set ELEVENLABS_API_KEY first (see tools/SOUND.md). Use --dry to list the clips without it.');
  const response = await request(item);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400);
    console.error(`FAILED ${item.file}: HTTP ${response.status} ${detail}`);
    failed.push(item.id);
    if (response.status === 401 || response.status === 402 || response.status === 429) break;
    continue;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  writeFileSync(path, bytes);
  made++;
  console.log(`made ${item.file}  ${bytes.length} bytes  (character-cost header: ${response.headers.get('character-cost') ?? 'n/a'})`);
}

// The manifest lists every clip whose file exists, with its playing level.
const manifest = { sfx: {}, music: {} };
for (const i of items) {
  if (!existsSync(join(outDir, i.file))) continue;
  const variants = (i.variants ?? []).filter((v) => existsSync(join(outDir, v.file)));
  manifest[i.kind][i.id] = { file: i.file, gain: i.gain ?? 1, bytes: statSync(join(outDir, i.file)).size, ...(variants.length ? { variants } : {}) };
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`\nMade ${made} clips. Manifest has ${Object.keys(manifest.sfx).length + Object.keys(manifest.music).length} of ${items.length}.`);
if (failed.length > 0) fail(`${failed.length} clip(s) failed (${failed.join(', ')}); run again to retry them.`);

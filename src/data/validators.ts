import { allArtKeys, ART_PROPS } from '../render/artKey';
import type { GameData } from './schema';
import { worldDef, worldView } from './worlds';

const pairKey = (a: string, b: string): string => [a, b].sort().join('+');

/** Cross-file checks the schemas cannot do. Returns a list of problems; empty means the data is consistent. */
export function crossCheck(data: GameData): string[] {
  const problems = checkWorld(data);
  const worldIds = new Set<string>();
  data.worlds.forEach((world, i) => {
    if (worldIds.has(world.id)) problems.push(`duplicate world id ${world.id}`);
    worldIds.add(world.id);
    for (const e of world.elements) if (!data.full.elements.elements.some((x) => x.id === e)) problems.push(`world ${world.id}: unknown element ${e}`);
    if (new Set(world.elements).size !== world.elements.length) problems.push(`world ${world.id}: an element is listed twice`);
    if (i + 1 !== data.world) problems.push(...checkWorld(worldView(data, i + 1)).map((p) => `world ${world.id}: ${p}`));
  });
  return [...problems, ...checkFull(data), ...checkJournal(data)];
}

/** What no single world's view would show: references to things that do not exist, and content no world has. */
function checkFull(data: GameData): string[] {
  const problems: string[] = [];
  const { elements, creatures, mixes, secret } = data.full;
  const elementIds = new Set(elements.elements.map((e) => e.id));
  const hybridIds = new Set(creatures.hybrids.map((h) => h.id));
  const ids = new Set<string>();
  for (const c of [...creatures.creatures, ...creatures.hybrids, ...secret.forms, secret.finale]) {
    if (ids.has(c.id)) problems.push(`duplicate creature id ${c.id}`);
    ids.add(c.id);
  }
  for (const c of creatures.creatures) if (!elementIds.has(c.element)) problems.push(`creature ${c.id} has unknown element ${c.element}`);
  for (const e of elementIds) if (!data.worlds.some((w) => w.elements.includes(e))) problems.push(`element ${e} is in no world`);
  for (const m of mixes.mixes) {
    if (!elementIds.has(m.a) || !elementIds.has(m.b)) problems.push(`mix ${m.a}+${m.b} uses an unknown element`);
    if (!hybridIds.has(m.result)) problems.push(`mix ${m.a}+${m.b} makes unknown hybrid ${m.result}`);
  }
  for (const h of hybridIds) if (!mixes.mixes.some((m) => m.result === h && data.worlds.some((w) => w.elements.includes(m.a) && w.elements.includes(m.b)))) problems.push(`hybrid ${h} is made in no world`);
  for (const f of secret.forms) for (const parent of [f.a, f.b]) if (!elementIds.has(parent) && !hybridIds.has(parent)) problems.push(`secret form ${f.id} has unknown parent ${parent}`);
  for (const e of Object.keys(data.full.eggs.elementWeights)) if (!elementIds.has(e)) problems.push(`egg weight for unknown element ${e}`);
  return problems;
}

/** Journal: one entry for every creature picture and nothing else; element and giant names match their own files. */
function checkJournal(data: GameData): string[] {
  const problems: string[] = [];
  const { creatures, secret, full } = data;
  const { entries } = data.journal;
  const written = new Set(Object.keys(entries));
  const pictures = new Set(allArtKeys().filter((k) => !(ART_PROPS as readonly string[]).includes(k)));
  for (const key of pictures) if (!written.has(key)) problems.push(`no journal entry for ${key}`);
  for (const key of written) if (!pictures.has(key)) problems.push(`unknown journal entry ${key}`);
  const named = new Set([...creatures.creatures, ...secret.forms, secret.finale, ...full.creatures.creatures, ...full.secret.forms]);
  for (const c of named) {
    const entry = entries[c.id];
    if (entry && entry.name !== c.name) problems.push(`journal name of ${c.id} is "${entry.name}", expected "${c.name}"`);
  }
  return problems;
}

/** One world's view on its own. */
function checkWorld(data: GameData): string[] {
  const problems: string[] = [];
  const { elements, creatures, mixes, eggs, board, fights, secret } = data;
  const elementIds = new Set(elements.elements.map((e) => e.id));
  const maxLevel = elements.maxLevel;

  // Strength wheel: every element beats exactly one other, and every element is beaten by exactly one.
  const beaten = new Map<string, number>();
  for (const e of elements.elements) {
    if (!elementIds.has(e.beats)) problems.push(`element ${e.id} beats unknown element ${e.beats}`);
    if (e.beats === e.id) problems.push(`element ${e.id} beats itself`);
    beaten.set(e.beats, (beaten.get(e.beats) ?? 0) + 1);
  }
  for (const id of elementIds) if (beaten.get(id) !== 1) problems.push(`element ${id} is beaten by ${beaten.get(id) ?? 0} elements, expected 1`);

  // Creatures: every element has every level 1..maxLevel, ids unique, power doubles.
  const ids = new Set<string>();
  for (const c of [...creatures.creatures, ...creatures.hybrids]) {
    if (ids.has(c.id)) problems.push(`duplicate creature id ${c.id}`);
    ids.add(c.id);
  }
  for (const e of elementIds) {
    for (let level = 1; level <= maxLevel; level++) {
      const found = creatures.creatures.filter((c) => c.element === e && c.level === level);
      if (found.length !== 1) {
        problems.push(`element ${e} level ${level}: expected 1 creature, found ${found.length}`);
        continue;
      }
      const expected = elements.powerPerLevel ** (level - 1);
      if (found[0]!.power !== expected) problems.push(`${found[0]!.id} power ${found[0]!.power}, expected ${expected}`);
    }
  }
  for (const c of creatures.creatures) if (!elementIds.has(c.element)) problems.push(`creature ${c.id} has unknown element ${c.element}`);

  // Hybrids and mixes line up, every pair of different elements has exactly one mix.
  const hybridIds = new Set(creatures.hybrids.map((h) => h.id));
  for (const h of creatures.hybrids) {
    if (h.element !== 'hybrid') problems.push(`hybrid ${h.id} must have element 'hybrid'`);
    if (!h.parents) problems.push(`hybrid ${h.id} has no parents`);
  }
  const seenPairs = new Set<string>();
  const usedResults = new Set<string>();
  for (const m of mixes.mixes) {
    if (!elementIds.has(m.a) || !elementIds.has(m.b)) problems.push(`mix ${m.a}+${m.b} uses an unknown element`);
    if (m.a === m.b) problems.push(`mix ${m.a}+${m.b} mixes an element with itself`);
    if (!hybridIds.has(m.result)) problems.push(`mix ${m.a}+${m.b} makes unknown hybrid ${m.result}`);
    const key = pairKey(m.a, m.b);
    if (seenPairs.has(key)) problems.push(`mix ${key} listed twice`);
    seenPairs.add(key);
    usedResults.add(m.result);
    const hybrid = creatures.hybrids.find((h) => h.id === m.result);
    if (hybrid?.parents && pairKey(hybrid.parents[0], hybrid.parents[1]) !== key) problems.push(`hybrid ${m.result} parents do not match its mix`);
  }
  const ids2 = [...elementIds];
  for (let i = 0; i < ids2.length; i++) for (let j = i + 1; j < ids2.length; j++) if (!seenPairs.has(pairKey(ids2[i]!, ids2[j]!))) problems.push(`no mix for ${ids2[i]}+${ids2[j]}`);
  for (const h of hybridIds) if (!usedResults.has(h)) problems.push(`hybrid ${h} is not the result of any mix`);

  // Secret monsters: their own ids, known champion parents, each champion kind used once.
  for (const s of [...secret.forms, secret.finale]) {
    if (ids.has(s.id)) problems.push(`duplicate creature id ${s.id}`);
    ids.add(s.id);
  }
  const championParents = new Set<string>([...elementIds, ...hybridIds]);
  const secretPairs = new Set<string>();
  const usedChampions = new Set<string>();
  for (const f of secret.forms) {
    const key = pairKey(f.a, f.b);
    if (secretPairs.has(key)) problems.push(`secret pair ${key} listed twice`);
    secretPairs.add(key);
    for (const parent of [f.a, f.b]) {
      if (!championParents.has(parent)) problems.push(`secret form ${f.id} has unknown parent ${parent}`);
      if (usedChampions.has(parent)) problems.push(`secret form ${f.id}: champion ${parent} is used twice`);
      usedChampions.add(parent);
    }
  }
  // A world with no unlock giant of its own yet leans on the first world's.
  if (worldDef(data).unlockGiant !== null && !secret.forms.some((f) => f.id === secret.unlock)) problems.push(`secret unlock ${secret.unlock} is not a form: the unlock giant cannot be made in this world`);

  // Giant bosses live on the endless levels only (their strength is worked out from the endless curve).
  if (secret.bosses.from <= fights.fights.length) problems.push(`giant bosses must start after the ${fights.fights.length} hand-made fights`);

  // Friends arrive one after another, and the big request's thresholds are real levels.
  const { merges, big } = data.requests;
  if (merges.some((n, i) => i > 0 && n < merges[i - 1]!)) problems.push('friends arrive out of order');
  if (big.championFrom > maxLevel) problems.push(`requests ask champions from level ${big.championFrom}, above max ${maxLevel}`);

  // Eggs.
  for (const e of Object.keys(eggs.elementWeights)) if (!elementIds.has(e)) problems.push(`egg weight for unknown element ${e}`);
  if (![...elementIds].some((e) => (eggs.elementWeights[e] ?? 0) > 0)) problems.push('no element can hatch from an egg');

  // Board growth goes up and never shrinks.
  let cols = board.start.cols;
  let rows = board.start.rows;
  let lastAt = 0;
  for (const g of board.growth) {
    if (g.atFightLevel <= lastAt) problems.push(`board growth at ${g.atFightLevel} is out of order`);
    if (g.cols < cols || g.rows < rows) problems.push(`board shrinks at fight level ${g.atFightLevel}`);
    cols = g.cols;
    rows = g.rows;
    lastAt = g.atFightLevel;
  }

  // Fights: 1..N in order, enemies exist, a boss every 10 (and only then).
  fights.fights.forEach((f, i) => {
    if (f.level !== i + 1) problems.push(`fight at index ${i} has level ${f.level}, expected ${i + 1}`);
    if (f.boss !== (f.level % 10 === 0)) problems.push(`fight ${f.level}: boss flag should be ${f.level % 10 === 0}`);
    // Board against board: one enemy per cell of the player's board at that fight level.
    let size = { cols: board.start.cols, rows: board.start.rows };
    for (const g of board.growth) if (f.level >= g.atFightLevel) size = { cols: g.cols, rows: g.rows };
    if (f.enemies.length !== size.cols * size.rows) problems.push(`fight ${f.level}: ${f.enemies.length} enemies, expected ${size.cols * size.rows} (one per board cell)`);
    const bossCount = f.enemies.filter((en) => en.boss === true).length;
    if (bossCount > 1) problems.push(`fight ${f.level}: ${bossCount} boss enemies, expected at most 1`);
    if (f.boss && bossCount !== 1) problems.push(`fight ${f.level}: a boss fight needs exactly one boss enemy`);
    if (!f.boss && bossCount > 0) problems.push(`fight ${f.level}: has a boss enemy but is not a boss fight`);
    for (const en of f.enemies) {
      if (!elementIds.has(en.element)) problems.push(`fight ${f.level}: unknown enemy element ${en.element}`);
      if (en.level > maxLevel) problems.push(`fight ${f.level}: enemy level ${en.level} above max ${maxLevel}`);
    }
  });
  if (fights.fights.length < 30) problems.push(`only ${fights.fights.length} hand-made fights, expected at least 30`);
  if (fights.endless.repeatLast > fights.fights.length) problems.push('endless.repeatLast is longer than the fight list');

  return problems;
}

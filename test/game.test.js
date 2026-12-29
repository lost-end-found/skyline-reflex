import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, entryButtons, nextRank } from '../src/game.js';
import { makeLeaderboard, sanitize } from '../src/leaderboard.js';
import * as C from '../src/config.js';
import { dailyLabel, dailySeed, dailyStorageKey } from '../src/daily.js';

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

function run(game, seconds, everyFrame) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    game.update(dt);
    if (everyFrame) everyFrame();
  }
}

// A perfect bot: clicks every cloud and sun as soon as it appears, never storms.
function perfectBot(game) {
  return () => {
    if (game.state.mode !== 'play') return;
    const t = game.state.targets.find((x) => x.kind !== 'storm');
    if (t) game.press(t.x, t.y);
  };
}

function playRound(game, bot) {
  game.press(640, 360); // attract -> countdown
  assert.equal(game.state.mode, 'countdown');
  run(game, C.COUNTDOWN_SECONDS + 0.05);
  assert.equal(game.state.mode, 'play');
  run(game, C.ROUND_SECONDS + 0.1, bot);
  assert.equal(game.state.mode, 'results');
}

test('a full round runs and ends on the results screen', () => {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed: 1, leaderboard: lb });
  playRound(game, perfectBot(game));
  const st = game.stats();
  assert.ok(st.hits > 60, `expected many hits, got ${st.hits}`);
  assert.equal(st.accuracy, 100);
  assert.equal(st.storms, 0);
  assert.ok(st.score > 5000, `score ${st.score}`);
});

test('the same seed replays the same round', () => {
  const a = createGame({ seed: 42, leaderboard: makeLeaderboard(memoryStorage()) });
  const b = createGame({ seed: 42, leaderboard: makeLeaderboard(memoryStorage()) });
  playRound(a, perfectBot(a));
  playRound(b, perfectBot(b));
  assert.deepEqual(a.stats(), b.stats());
});

test('clicking empty sky is a miss and breaks the streak', () => {
  const game = createGame({ seed: 3, leaderboard: makeLeaderboard(memoryStorage()) });
  game.press(0, 0);
  run(game, C.COUNTDOWN_SECONDS + 0.05);
  run(game, 0.5, perfectBot(game));
  assert.ok(game.state.round.streak > 0);
  game.press(5, C.HEIGHT - 5);
  assert.equal(game.state.round.streak, 0);
  assert.equal(game.state.round.misses, 1);
});

test('hitting a storm costs points and never takes the score below zero', () => {
  const game = createGame({ seed: 5, leaderboard: makeLeaderboard(memoryStorage()) });
  game.press(0, 0);
  run(game, C.COUNTDOWN_SECONDS + 0.05);
  game.state.targets.push({ id: 999, kind: 'storm', x: 600, y: 400, r: 40, vx: 0, vy: 0, age: 0, life: 5 });
  game.press(600, 400);
  assert.equal(game.state.round.storms, 1);
  assert.equal(game.state.round.score, 0);
});

test('high score goes to initials entry, saves, then resets cleanly for the next player', () => {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed: 7, leaderboard: lb });
  playRound(game, perfectBot(game));
  game.press(640, 360); // locked for the first 1.5 s
  assert.equal(game.state.mode, 'results');
  run(game, 1.6);
  game.press(640, 360);
  assert.equal(game.state.mode, 'entry');
  const btn = (id) => entryButtons().find((b) => b.id === id);
  for (const id of ['A', 'C', 'E', 'X']) game.press(btn(id).x + 5, btn(id).y + 5); // 4th letter ignored
  assert.equal(game.state.entry.letters, 'ACE');
  game.press(btn('OK').x + 5, btn('OK').y + 5);
  assert.equal(game.state.mode, 'board');
  assert.equal(lb.list()[0].name, 'ACE');
  run(game, C.BOARD_SECONDS + 0.1);
  assert.equal(game.state.mode, 'attract');
  assert.equal(game.state.round, null);
  assert.equal(game.state.targets.length, 0);
  assert.equal(game.state.entry.letters, '');
});

test('an idle player is moved on: results, entry auto-save, back to attract', () => {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed: 9, leaderboard: lb });
  playRound(game, perfectBot(game));
  run(game, C.RESULTS_IDLE_SECONDS + 0.1);
  assert.equal(game.state.mode, 'entry');
  run(game, C.ENTRY_IDLE_SECONDS + 0.1);
  assert.equal(game.state.mode, 'board');
  assert.equal(lb.list()[0].name, '---');
  run(game, C.BOARD_SECONDS + 0.1);
  assert.equal(game.state.mode, 'attract');
});

test('a zero score skips initials and returns to attract', () => {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed: 11, leaderboard: lb });
  playRound(game, () => {});
  run(game, 1.6);
  game.press(1, 1);
  assert.equal(game.state.mode, 'attract');
  assert.equal(lb.list().length, 0);
});

test('100 rounds back to back stay stable (booth soak test)', () => {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed: 13, leaderboard: lb });
  for (let i = 0; i < 100; i++) {
    playRound(game, perfectBot(game));
    run(game, C.RESULTS_IDLE_SECONDS + C.ENTRY_IDLE_SECONDS + C.BOARD_SECONDS + 1);
    assert.equal(game.state.mode, 'attract');
    assert.ok(game.state.particles.length < 200);
  }
  assert.equal(lb.list().length, C.LEADERBOARD_SIZE);
  const scores = lb.list().map((e) => e.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
});

test('leaderboard survives a reload and rejects junk', () => {
  const store = memoryStorage();
  makeLeaderboard(store).add('zz!9', 1234);
  const again = makeLeaderboard(store);
  assert.equal(again.list()[0].name, 'ZZ9');
  store.setItem(C.STORAGE_KEY, '{not json');
  assert.deepEqual(makeLeaderboard(store).list(), []);
  assert.equal(sanitize(''), '---');
});

test('staff shortcut clears the leaderboard only after confirmation', () => {
  const lb = makeLeaderboard(memoryStorage());
  lb.add('AAA', 500);
  const game = createGame({ seed: 1, leaderboard: lb });
  game.key('Y');
  assert.equal(lb.list().length, 1);
  game.key('L', { shift: true, alt: true });
  game.key('y');
  assert.equal(lb.list().length, 0);
});

test('keyboard Enter and Backspace work on the initials screen', () => {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed: 7, leaderboard: lb });
  playRound(game, perfectBot(game));
  run(game, 1.6);
  game.key('Enter');
  assert.equal(game.state.mode, 'entry');
  for (const k of ['l', 'r', 'x', 'Backspace', 'y']) game.key(k);
  assert.equal(game.state.entry.letters, 'LRY');
  game.key('Enter');
  assert.equal(game.state.mode, 'board');
  assert.equal(lb.list()[0].name, 'LRY');
});

// Regression tests for the bugs found in the Astra and Neon design review.

function inPlay(seed) {
  const game = createGame({ seed, leaderboard: makeLeaderboard(memoryStorage()) });
  game.press(0, 0);
  run(game, C.COUNTDOWN_SECONDS + 0.05);
  game.state.targets = [];
  return game;
}

test('a press on a cloud beats a newer storm that overlaps it', () => {
  const game = inPlay(21);
  game.state.targets.push({ id: 901, kind: 'cloud', x: 734, y: 517, r: 30, vx: 0, vy: 0, age: 0, life: 9 });
  game.state.targets.push({ id: 902, kind: 'storm', x: 733.6, y: 552.4, r: 30, vx: 0, vy: 0, age: 0, life: 9 });
  game.press(734, 517);
  assert.equal(game.state.round.hits, 1);
  assert.equal(game.state.round.storms, 0);
});

test('a storm only counts inside its drawn edge', () => {
  const game = inPlay(22);
  game.state.targets.push({ id: 903, kind: 'storm', x: 600, y: 400, r: 30, vx: 0, vy: 0, age: 0, life: 9 });
  game.press(600 + 33, 400); // outside the 30 px storm, inside the old 6 px allowance
  assert.equal(game.state.round.storms, 0);
  assert.equal(game.state.round.misses, 1);
  game.press(600 + 28, 400);
  assert.equal(game.state.round.storms, 1);
});

test('a storm at zero points shows no deduction it did not take', () => {
  const game = inPlay(23);
  game.state.targets.push({ id: 904, kind: 'storm', x: 600, y: 400, r: 30, vx: 0, vy: 0, age: 0, life: 9 });
  game.press(600, 400);
  assert.equal(game.state.round.score, 0);
  assert.equal(game.state.floaters.at(-1).text, 'STORM');
});

test('play effects do not carry over onto the results screen', () => {
  const game = inPlay(24);
  run(game, C.ROUND_SECONDS - 0.2);
  game.press(5, C.HEIGHT - 5); // a late miss
  assert.ok(game.state.floaters.length > 0);
  run(game, 0.3);
  assert.equal(game.state.mode, 'results');
  assert.equal(game.state.floaters.length, 0);
  assert.equal(game.state.particles.length, 0);
});

test('slow frames still give a 60 second round', () => {
  const game = createGame({ seed: 2, leaderboard: makeLeaderboard(memoryStorage()) });
  game.press(0, 0);
  for (let i = 0; i < 640; i++) game.update(0.1); // 64 s at 10 fps
  assert.equal(game.state.mode, 'results');
});

test('a hidden tab pauses the round instead of skipping it', () => {
  const game = inPlay(25);
  const before = game.state.round.time;
  game.update(30);
  assert.ok(game.state.round.time - before <= 1.0001);
});

function toEntry(seed) {
  const lb = makeLeaderboard(memoryStorage());
  const game = createGame({ seed, leaderboard: lb });
  playRound(game, perfectBot(game));
  run(game, 1.6);
  game.key('Enter');
  assert.equal(game.state.mode, 'entry');
  return { game, lb };
}

test('M types a letter on the initials screen instead of muting', () => {
  const { game } = toEntry(26);
  for (const k of ['m', 'a', 'x']) game.key(k);
  assert.equal(game.state.entry.letters, 'MAX');
  assert.equal(game.state.sound, true);
});

test('Escape leaves the initials screen', () => {
  const { game } = toEntry(27);
  game.key('Escape');
  assert.equal(game.state.mode, 'attract');
  assert.equal(game.state.attractView, 'title');
});

test('an empty SAVE does not hold off the initials auto-save', () => {
  const { game } = toEntry(28);
  run(game, C.ENTRY_IDLE_SECONDS - 1);
  game.key('Enter'); // nothing typed: ignored
  game.key('Backspace'); // nothing to delete: ignored
  run(game, 1.1);
  assert.equal(game.state.mode, 'board');
});

test('"Click to play again" on the board starts a round, after a short lock', () => {
  const { game } = toEntry(29);
  game.key('a');
  game.key('Enter');
  assert.equal(game.state.mode, 'board');
  game.press(640, 360); // second tap of a double tap on SAVE
  assert.equal(game.state.mode, 'board');
  run(game, 0.4);
  game.press(640, 360);
  assert.equal(game.state.mode, 'countdown');
  assert.equal(game.state.lastRank, -1);
});

test('the board times out to the title screen, not another board', () => {
  const { game } = toEntry(30);
  game.key('a');
  game.key('Enter');
  run(game, C.BOARD_SECONDS + 0.1);
  assert.equal(game.state.mode, 'attract');
  assert.equal(game.state.attractView, 'title');
});

test('particles slow down the same way at 60 and 144 Hz', () => {
  const travel = (hz) => {
    const game = inPlay(31);
    game.state.particles.push({ x: 0, y: 0, vx: 300, vy: 0, age: 0, life: 10 });
    for (let i = 0; i < hz / 2; i++) game.update(1 / hz);
    return game.state.particles.find((p) => p.life === 10).x;
  };
  const a = travel(60);
  const b = travel(144);
  assert.ok(Math.abs(a - b) / a < 0.05, `60 Hz ${a.toFixed(1)} vs 144 Hz ${b.toFixed(1)}`);
});

// Booth-flow changes from the redesign.

test('a target is already waiting when the round starts', () => {
  const game = createGame({ seed: 40, leaderboard: makeLeaderboard(memoryStorage()) });
  game.press(0, 0);
  run(game, C.COUNTDOWN_SECONDS + 0.02);
  assert.equal(game.state.mode, 'play');
  assert.equal(game.state.targets.length, 1);
});

test('the title stays up while the board is empty', () => {
  const game = createGame({ seed: 41, leaderboard: makeLeaderboard(memoryStorage()) });
  run(game, C.ATTRACT_SWAP_SECONDS * 3);
  assert.equal(game.state.attractView, 'title');
});

test('the title and board alternate once the board has a score', () => {
  const lb = makeLeaderboard(memoryStorage());
  lb.add('AAA', 500);
  const game = createGame({ seed: 42, leaderboard: lb });
  run(game, C.ATTRACT_SWAP_SECONDS + 0.1);
  assert.equal(game.state.attractView, 'board');
  run(game, C.ATTRACT_SWAP_SECONDS + 0.1);
  assert.equal(game.state.attractView, 'title');
});

test('a walk-away player is cleared in 90 seconds', () => {
  assert.equal(C.COUNTDOWN_SECONDS + C.ROUND_SECONDS + C.RESULTS_IDLE_SECONDS + C.ENTRY_IDLE_SECONDS + C.BOARD_SECONDS, 90);
  const game = createGame({ seed: 43, leaderboard: makeLeaderboard(memoryStorage()) });
  const bot = perfectBot(game);
  game.press(0, 0);
  run(game, 89.5, bot);
  assert.equal(game.state.mode, 'board');
  run(game, 1);
  assert.equal(game.state.mode, 'attract');
});

test('typing a letter restarts the initials timer', () => {
  const { game } = toEntry(44);
  run(game, C.ENTRY_IDLE_SECONDS - 1);
  game.key('a');
  run(game, C.ENTRY_IDLE_SECONDS - 1);
  assert.equal(game.state.mode, 'entry');
});

test('results know the place a score would take and the next rank', () => {
  const lb = makeLeaderboard(memoryStorage());
  for (const [n, sc] of [['AAA', 9000], ['BBB', 5000], ['CCC', 5000]]) lb.add(n, sc);
  assert.equal(lb.placeFor(9500), 0);
  assert.equal(lb.placeFor(5000), 3); // ties go below earlier scores
  assert.equal(lb.placeFor(0), -1);
  assert.deepEqual(nextRank(7729), { title: 'CLOUD HOPPER', points: 271 });
  assert.equal(nextRank(40000), null);
});

// Daily challenge: one seed per UTC day, and its own board.

function firstTarget(game) {
  game.press(0, 0);
  run(game, C.COUNTDOWN_SECONDS + 0.02);
  const t = game.state.targets[0];
  game.key('Escape');
  return { kind: t.kind, x: t.x, y: t.y };
}

test('daily seed and label come from the UTC date', () => {
  assert.equal(dailySeed(new Date('2026-12-16T08:00:00Z')), 20261216);
  assert.equal(dailyLabel(new Date('2026-12-16T08:00:00Z')), '16 DEC');
  assert.equal(dailySeed(new Date('2026-12-16T23:30:00-05:00')), 20261217); // already 17 Dec in UTC
  assert.equal(dailyStorageKey(20261216), 'skyline-reflex.leaderboard.v1.daily.20261216');
  assert.equal(createGame({ seed: 1 }).state.daily, null);
});

test('the daily seed is the same all day and changes the next day', () => {
  let clock = new Date('2026-12-16T08:00:00Z');
  const game = createGame({ daily: true, now: () => clock });
  assert.equal(game.state.daily.seed, 20261216);
  assert.equal(game.state.daily.label, '16 DEC');
  const morning = firstTarget(game);
  clock = new Date('2026-12-16T23:59:58Z');
  assert.deepEqual(firstTarget(game), morning);
  clock = new Date('2026-12-17T00:00:01Z');
  const nextDay = firstTarget(game);
  assert.equal(game.state.daily.seed, 20261217);
  assert.equal(game.state.daily.label, '17 DEC');
  assert.notDeepEqual(nextDay, morning);
});

test('two daily rounds on the same day play out identically', () => {
  const early = createGame({ daily: true, now: () => new Date('2026-12-16T08:00:00Z') });
  playRound(early, perfectBot(early));
  const late = createGame({ daily: true, now: () => new Date('2026-12-16T20:00:00Z') });
  playRound(late, perfectBot(late));
  assert.deepEqual(early.stats(), late.stats());
});

test('a round that crosses midnight UTC keeps the day it started on', () => {
  let clock = new Date('2026-12-16T23:59:50Z');
  const game = createGame({ daily: true, now: () => clock });
  game.press(0, 0);
  run(game, C.COUNTDOWN_SECONDS + 0.05);
  clock = new Date('2026-12-17T00:00:05Z');
  run(game, 2);
  assert.equal(game.state.mode, 'play');
  assert.equal(game.state.daily.seed, 20261216);
});

test('the daily board is separate from the normal board and from other days', () => {
  const store = memoryStorage();
  let clock = new Date('2026-12-16T08:00:00Z');
  const normal = makeLeaderboard(store);
  normal.add('NRM', 9000);
  let game = null;
  const daily = makeLeaderboard(store, () => (game ? dailyStorageKey(game.state.daily.seed) : C.STORAGE_KEY));
  game = createGame({ daily: true, now: () => clock, leaderboard: daily });
  playRound(game, perfectBot(game));
  run(game, 1.6);
  game.key('Enter');
  for (const k of ['D', 'L', 'Y']) game.key(k);
  game.key('Enter');
  assert.equal(game.state.mode, 'board');
  assert.deepEqual(daily.list().map((e) => e.name), ['DLY']);
  assert.deepEqual(makeLeaderboard(store).list().map((e) => e.name), ['NRM']);
  clock = new Date('2026-12-17T08:00:00Z');
  run(game, C.BOARD_SECONDS + 0.1);
  assert.equal(game.state.mode, 'attract');
  assert.deepEqual(daily.list(), []);
  assert.deepEqual(makeLeaderboard(store, dailyStorageKey(20261216)).list().map((e) => e.name), ['DLY']);
});

test('players of different speeds get the same daily targets, in the same order', () => {
  const targets = (framesBetweenShots) => {
    const game = createGame({ daily: true, now: () => new Date('2026-12-16T08:00:00Z') });
    const phases = C.PHASES.map(() => new Map());
    let frame = 0;
    const seen = new Set();
    playRound(game, () => {
      if (game.state.mode !== 'play') return;
      for (const t of game.state.targets) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        phases[game.state.round.phaseIndex].set(t.id, [t.kind, t.x, t.y, t.vx, t.vy]);
      }
      const target = game.state.targets.find((t) => t.kind !== 'storm');
      if (++frame % framesBetweenShots === 0 && target) game.press(target.x, target.y);
    });
    return phases.map((p) => [...p.values()]);
  };
  const fast = targets(15);
  const slow = targets(50);
  C.PHASES.forEach((phase, i) => {
    const shared = Math.min(fast[i].length, slow[i].length); // a faster player can see a few more
    assert.ok(shared > 20, `${phase.name}: ${shared} targets`);
    assert.deepEqual(fast[i].slice(0, shared), slow[i].slice(0, shared), phase.name);
  });
});

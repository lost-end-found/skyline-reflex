import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, entryButtons } from '../src/game.js';
import { makeLeaderboard, sanitize } from '../src/leaderboard.js';
import * as C from '../src/config.js';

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

// Game rules and state machine. No drawing and no DOM here, so it runs in Node tests too.
import * as C from './config.js';
import { makeRng } from './rng.js';

export const MODES = ['attract', 'countdown', 'play', 'results', 'entry', 'board'];

const RESULTS_LOCK_SECONDS = 1.5; // ignore taps right after the round so a late click doesn't skip the score

// Layout of the on-screen initials keyboard, shared with the renderer for drawing and hit tests.
export function entryButtons() {
  const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const cols = 9;
  const size = 74;
  const gap = 12;
  const gridW = cols * size + (cols - 1) * gap;
  const left = (C.WIDTH - gridW) / 2;
  const top = 330;
  const buttons = keys.map((k, i) => ({
    id: k,
    label: k,
    x: left + (i % cols) * (size + gap),
    y: top + Math.floor(i / cols) * (size + gap),
    w: size,
    h: size,
  }));
  const row = top + 3 * (size + gap);
  // Letters fill rows 0-2; DEL and SAVE sit on row 3.
  buttons.push({ id: 'DEL', label: 'DEL', x: left, y: row, w: size * 2 + gap, h: size });
  buttons.push({ id: 'OK', label: 'SAVE', x: left + gridW - (size * 3 + gap * 2), y: row, w: size * 3 + gap * 2, h: size });
  return buttons;
}

export const SOUND_BUTTON = { x: C.WIDTH - 76, y: 16, w: 56, h: 40 };

export function createGame({ seed, leaderboard, onEvent = () => {} } = {}) {
  let rng = makeRng(seed ?? Date.now());
  const s = {
    mode: 'attract',
    t: 0, // seconds in the current mode
    clock: 0, // seconds since load, for ambient animation
    attractView: 'title',
    round: null,
    targets: [],
    particles: [],
    floaters: [],
    shake: 0,
    entry: { letters: '' },
    lastRank: -1,
    lastName: '',
    sound: true,
    pendingClear: 0,
    nextId: 1,
  };

  function setMode(mode) {
    s.mode = mode;
    s.t = 0;
    onEvent('mode', mode);
  }

  function newRound() {
    return {
      time: 0,
      score: 0,
      hits: 0,
      misses: 0,
      expired: 0,
      storms: 0,
      suns: 0,
      streak: 0,
      bestStreak: 0,
      reactions: [],
      spawnTimer: 0.3,
      phaseIndex: 0,
    };
  }

  // Full reset between players: nothing from the last round survives.
  function resetForNextPlayer() {
    s.round = null;
    s.targets = [];
    s.particles = [];
    s.floaters = [];
    s.shake = 0;
    s.entry.letters = '';
  }

  function start() {
    resetForNextPlayer();
    s.round = newRound();
    setMode('countdown');
  }

  function phaseAt(time) {
    let index = 0;
    for (let i = 0; i < C.PHASES.length; i++) if (time >= C.PHASES[i].from) index = i;
    return index;
  }

  function spawn(phase) {
    const roll = rng();
    let kind = 'cloud';
    if (roll < C.SUN_CHANCE) kind = 'sun';
    else if (roll < C.SUN_CHANCE + phase.stormChance) kind = 'storm';
    const r = kind === 'sun' ? phase.radius * 0.8 : phase.radius;
    let x = 0;
    let y = 0;
    // Try a few spots so new targets don't sit on top of old ones.
    for (let attempt = 0; attempt < 12; attempt++) {
      x = C.SPAWN_MARGIN + r + rng() * (C.WIDTH - 2 * (C.SPAWN_MARGIN + r));
      y = C.HUD_HEIGHT + C.SPAWN_MARGIN + r + rng() * (C.HEIGHT - C.HUD_HEIGHT - 2 * (C.SPAWN_MARGIN + r));
      if (s.targets.every((t) => Math.hypot(t.x - x, t.y - y) > t.r + r + 24)) break;
    }
    const angle = rng() * Math.PI * 2;
    const speed = phase.speed * (0.6 + rng() * 0.8);
    s.targets.push({
      id: s.nextId++,
      kind,
      x,
      y,
      r,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: kind === 'sun' ? phase.lifetime * 0.8 : phase.lifetime,
    });
  }

  function multiplier() {
    return Math.min(C.MAX_MULTIPLIER, 1 + 0.5 * Math.floor(s.round.streak / C.STREAK_STEP));
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const v = 120 + rng() * 260;
      s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.5 + rng() * 0.3, color });
    }
  }

  function floater(x, y, text, color) {
    s.floaters.push({ x, y, text, color, age: 0, life: 0.9 });
  }

  function hitTest(x, y) {
    // Newest target on top; a small allowance makes edges feel fair.
    for (let i = s.targets.length - 1; i >= 0; i--) {
      const t = s.targets[i];
      if (Math.hypot(t.x - x, t.y - y) <= t.r + 6) return i;
    }
    return -1;
  }

  function pressPlay(x, y) {
    const r = s.round;
    const i = hitTest(x, y);
    if (i < 0) {
      r.misses++;
      r.streak = 0;
      floater(x, y, 'MISS', '#9fb6d9');
      onEvent('miss');
      return;
    }
    const t = s.targets[i];
    s.targets.splice(i, 1);
    if (t.kind === 'storm') {
      r.storms++;
      r.streak = 0;
      r.score = Math.max(0, r.score + C.POINTS_STORM);
      s.shake = 0.35;
      burst(t.x, t.y, '#7a6cff', 14);
      floater(t.x, t.y, `${C.POINTS_STORM}`, '#ff6b8b');
      onEvent('storm');
      return;
    }
    const mult = multiplier();
    let points;
    if (t.kind === 'sun') {
      r.suns++;
      points = Math.round(C.POINTS_SUN * mult);
      burst(t.x, t.y, '#ffd23f', 22);
      onEvent('sun');
    } else {
      const speedBonus = C.POINTS_SPEED_MAX * Math.max(0, 1 - t.age / t.life);
      points = Math.round((C.POINTS_HIT + speedBonus) * mult);
      burst(t.x, t.y, '#ffffff', 12);
      onEvent('hit', { streak: r.streak + 1 });
    }
    r.hits++;
    r.reactions.push(t.age * 1000);
    r.streak++;
    r.bestStreak = Math.max(r.bestStreak, r.streak);
    r.score += points;
    floater(t.x, t.y, `+${points}`, t.kind === 'sun' ? '#ffd23f' : '#ffffff');
    if (r.streak % C.STREAK_STEP === 0 && multiplier() > mult) {
      floater(C.WIDTH / 2, C.HUD_HEIGHT + 40, `x${multiplier()} STREAK`, '#ffd23f');
      onEvent('streak', { multiplier: multiplier() });
    }
  }

  function updatePlay(dt) {
    const r = s.round;
    r.time += dt;
    if (r.time >= C.ROUND_SECONDS) {
      s.targets = [];
      setMode('results');
      onEvent('end', stats());
      return;
    }
    const index = phaseAt(r.time);
    if (index !== r.phaseIndex) {
      r.phaseIndex = index;
      floater(C.WIDTH / 2, C.HEIGHT / 2, C.PHASES[index].name, '#ffd23f');
      onEvent('phase', C.PHASES[index].name);
    }
    const phase = C.PHASES[index];

    for (let i = s.targets.length - 1; i >= 0; i--) {
      const t = s.targets[i];
      t.age += dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      // Bounce inside the play area.
      if (t.x < t.r || t.x > C.WIDTH - t.r) {
        t.vx *= -1;
        t.x = Math.min(Math.max(t.x, t.r), C.WIDTH - t.r);
      }
      if (t.y < C.HUD_HEIGHT + t.r || t.y > C.HEIGHT - t.r) {
        t.vy *= -1;
        t.y = Math.min(Math.max(t.y, C.HUD_HEIGHT + t.r), C.HEIGHT - t.r);
      }
      if (t.age >= t.life) {
        s.targets.splice(i, 1);
        if (t.kind === 'cloud') {
          r.expired++;
          r.streak = 0;
          onEvent('expire');
        }
      }
    }

    r.spawnTimer -= dt;
    if (r.spawnTimer <= 0 && s.targets.length < phase.maxTargets) {
      spawn(phase);
      r.spawnTimer = phase.spawnEvery * (0.7 + rng() * 0.6);
    }
  }

  function stats() {
    const r = s.round;
    if (!r) return null;
    const attempts = r.hits + r.misses + r.storms;
    const avg = r.reactions.length ? r.reactions.reduce((a, b) => a + b, 0) / r.reactions.length : 0;
    return {
      score: r.score,
      hits: r.hits,
      misses: r.misses,
      expired: r.expired,
      storms: r.storms,
      suns: r.suns,
      bestStreak: r.bestStreak,
      accuracy: attempts ? Math.round((r.hits / attempts) * 100) : 0,
      reactionMs: Math.round(avg),
      rank: rankTitle(r.score),
    };
  }

  function saveEntry() {
    const st = stats();
    const name = s.entry.letters || '---';
    s.lastName = name;
    s.lastRank = leaderboard ? leaderboard.add(name, st.score, st) : -1;
    setMode('board');
    onEvent('saved', { rank: s.lastRank });
  }

  function afterResults() {
    const st = stats();
    if (leaderboard && leaderboard.qualifies(st.score)) {
      s.entry.letters = '';
      setMode('entry');
    } else {
      s.lastRank = -1;
      toAttract();
    }
  }

  function toAttract() {
    resetForNextPlayer();
    s.attractView = 'board';
    setMode('attract');
  }

  function pressEntry(x, y) {
    const b = entryButtons().find((btn) => x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h);
    if (!b) return;
    entryKey(b.id);
  }

  function entryKey(id) {
    s.t = 0; // any input resets the idle timer
    if (id === 'DEL') {
      s.entry.letters = s.entry.letters.slice(0, -1);
      onEvent('key');
    } else if (id === 'OK') {
      if (s.entry.letters.length > 0) saveEntry();
    } else if (/^[A-Z]$/.test(id) && s.entry.letters.length < 3) {
      s.entry.letters += id;
      onEvent('key');
    }
  }

  function inside(btn, x, y) {
    return x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
  }

  return {
    state: s,
    stats,
    entryButtons,

    // Pointer press, in game coordinates (1280x720).
    press(x, y) {
      switch (s.mode) {
        case 'attract':
          if (inside(SOUND_BUTTON, x, y)) {
            s.sound = !s.sound;
            onEvent('sound', s.sound);
            return;
          }
          start();
          return;
        case 'countdown':
          return;
        case 'play':
          pressPlay(x, y);
          return;
        case 'results':
          if (s.t >= RESULTS_LOCK_SECONDS) afterResults();
          return;
        case 'entry':
          pressEntry(x, y);
          return;
        case 'board':
          toAttract();
          return;
      }
    },

    key(k, { shift = false, alt = false } = {}) {
      const upper = k.toUpperCase(); // 'Enter' -> 'ENTER', 'a' -> 'A'
      // Staff-only: Shift+Alt+L then Y clears the leaderboard (e.g. at the start of an event day).
      if (shift && alt && upper === 'L') {
        s.pendingClear = 5;
        return;
      }
      if (s.pendingClear > 0 && upper === 'Y') {
        leaderboard && leaderboard.clear();
        s.pendingClear = 0;
        onEvent('cleared');
        return;
      }
      if (upper === 'M') {
        s.sound = !s.sound;
        onEvent('sound', s.sound);
        return;
      }
      if (s.mode === 'entry') {
        if (upper === 'BACKSPACE') entryKey('DEL');
        else if (upper === 'ENTER') entryKey('OK');
        else if (/^[A-Z]$/.test(upper)) entryKey(upper);
        return;
      }
      if (upper === ' ' || upper === 'ENTER') {
        if (s.mode === 'attract') start();
        else if (s.mode === 'results' && s.t >= RESULTS_LOCK_SECONDS) afterResults();
        else if (s.mode === 'board') toAttract();
      }
      if (upper === 'ESCAPE' && s.mode !== 'attract') toAttract();
    },

    update(dt) {
      dt = Math.min(dt, 0.05); // a stalled tab must not skip half a round
      s.t += dt;
      s.clock += dt;
      s.shake = Math.max(0, s.shake - dt);
      if (s.pendingClear > 0) s.pendingClear = Math.max(0, s.pendingClear - dt);

      for (let i = s.particles.length - 1; i >= 0; i--) {
        const p = s.particles[i];
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
        if (p.age >= p.life) s.particles.splice(i, 1);
      }
      for (let i = s.floaters.length - 1; i >= 0; i--) {
        const f = s.floaters[i];
        f.age += dt;
        f.y -= 50 * dt;
        if (f.age >= f.life) s.floaters.splice(i, 1);
      }

      switch (s.mode) {
        case 'attract':
          if (s.t >= C.ATTRACT_SWAP_SECONDS) {
            s.attractView = s.attractView === 'title' ? 'board' : 'title';
            s.t = 0;
          }
          break;
        case 'countdown':
          if (s.t >= C.COUNTDOWN_SECONDS) {
            setMode('play');
            onEvent('go');
          }
          break;
        case 'play':
          updatePlay(dt);
          break;
        case 'results':
          if (s.t >= C.RESULTS_IDLE_SECONDS) afterResults();
          break;
        case 'entry':
          if (s.t >= C.ENTRY_IDLE_SECONDS) saveEntry();
          break;
        case 'board':
          if (s.t >= C.BOARD_SECONDS) toAttract();
          break;
      }
    },

    // Test hooks
    reseed(seed) {
      rng = makeRng(seed);
    },
    start,
  };
}

export function rankTitle(score) {
  if (score >= 38000) return 'SKY LEGEND';
  if (score >= 30000) return 'STORM CHASER';
  if (score >= 22000) return 'JET STREAM';
  if (score >= 15000) return 'HIGH FLYER';
  if (score >= 8000) return 'CLOUD HOPPER';
  return 'FIRST FLIGHT';
}

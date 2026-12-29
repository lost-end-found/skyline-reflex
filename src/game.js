// Game rules and state machine. No drawing and no DOM here, so it runs in Node tests too.
import * as C from './config.js';
import { makeRng } from './rng.js';
import { dailyLabel, dailySeed } from './daily.js';

export const MODES = ['attract', 'countdown', 'play', 'results', 'entry', 'board'];

const RESULTS_LOCK_SECONDS = 1.5; // ignore taps right after the round so a late click doesn't skip the score
const BOARD_LOCK_SECONDS = 0.35; // a double tap on SAVE must not skip straight past the board
const MAX_STEP = 0.05; // longest single simulation step, in seconds
const MAX_CATCH_UP = 1; // a hidden tab pauses the game instead of skipping ahead
export const BANNER_SECONDS = 1.8; // phase banner

// Layout of the on-screen initials keyboard, shared with the renderer for drawing and hit tests.
export function entryButtons() {
  // A full 3 x 9 grid: A-Z plus DEL in the last slot, with SAVE centred below.
  const keys = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'DEL'];
  const cols = 9;
  const size = 72;
  const gap = 12;
  const gridW = cols * size + (cols - 1) * gap;
  const left = (C.WIDTH - gridW) / 2;
  const top = 312;
  const buttons = keys.map((k, i) => ({
    id: k,
    label: k,
    x: left + (i % cols) * (size + gap),
    y: top + Math.floor(i / cols) * (size + gap),
    w: size,
    h: size,
  }));
  buttons.push({ id: 'OK', label: 'SAVE INITIALS', x: C.WIDTH / 2 - 170, y: 582, w: 340, h: 60 });
  return buttons;
}

export const SOUND_BUTTON = { x: 1094, y: 24, w: 150, h: 54 };

export function createGame({ seed, leaderboard, onEvent = () => {}, daily = false, now = () => new Date() } = {}) {
  let rng = makeRng(seed ?? Date.now());
  let dailyPlan = null; // daily mode: per phase, its own random stream and the last spots used
  const s = {
    mode: 'attract',
    t: 0, // seconds in the current mode
    clock: 0, // seconds since load, for ambient animation
    attractView: 'title',
    round: null,
    targets: [],
    particles: [],
    floaters: [],
    rings: [], // expanding or collapsing circles: hits, misses, expired clouds
    shake: 0,
    flash: 0, // red edge flash after a storm hit
    banner: null, // phase banner { phase, age }
    multBump: 0, // the multiplier badge pops when it goes up
    recoil: 0, // the crosshair opens briefly on every press
    entry: { letters: '' },
    lastRank: -1,
    lastName: '',
    sound: true,
    pendingClear: 0,
    nextId: 1,
    daily: null, // { seed, label } in daily mode, else null
  };

  function setMode(mode) {
    s.mode = mode;
    s.t = 0;
    onEvent('mode', mode);
  }

  // Today's UTC date becomes the round seed. Only called while idle, so a round keeps its day.
  function refreshDaily() {
    const today = now();
    s.daily = { seed: dailySeed(today), label: dailyLabel(today) };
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
    s.rings = [];
    s.shake = 0;
    s.flash = 0;
    s.banner = null;
    s.multBump = 0;
    s.entry.letters = '';
    s.lastRank = -1;
    s.lastName = '';
  }

  function start() {
    if (daily) {
      refreshDaily();
      rng = makeRng(s.daily.seed);
      // Targets draw only from these, never from `rng`: hit effects use that one, and they differ per player.
      dailyPlan = C.PHASES.map((_, i) => ({ rng: makeRng(s.daily.seed * 10 + i), spots: [] }));
    }
    resetForNextPlayer();
    s.round = newRound();
    setMode('countdown');
  }

  function phaseAt(time) {
    let index = 0;
    for (let i = 0; i < C.PHASES.length; i++) if (time >= C.PHASES[i].from) index = i;
    return index;
  }

  // Adds a target. Returns the random stream it used, for the wait before the next one.
  function spawn(phase) {
    const plan = dailyPlan && dailyPlan[C.PHASES.indexOf(phase)];
    const rand = plan ? plan.rng : rng;
    const taken = plan ? plan.spots : s.targets; // what is still on screen depends on the player
    const roll = rand();
    let kind = 'cloud';
    if (roll < C.SUN_CHANCE) kind = 'sun';
    else if (roll < C.SUN_CHANCE + phase.stormChance) kind = 'storm';
    const r = kind === 'sun' ? phase.radius * 0.8 : phase.radius;
    let x = 0;
    let y = 0;
    // Try a few spots so new targets don't sit on top of old ones.
    for (let attempt = 0; attempt < 12; attempt++) {
      x = C.SPAWN_MARGIN + r + rand() * (C.WIDTH - 2 * (C.SPAWN_MARGIN + r));
      y = C.HUD_HEIGHT + C.SPAWN_MARGIN + r + rand() * (C.HEIGHT - C.HUD_HEIGHT - 2 * (C.SPAWN_MARGIN + r));
      if (taken.every((t) => Math.hypot(t.x - x, t.y - y) > t.r + r + 24)) break;
    }
    const angle = rand() * Math.PI * 2;
    const speed = phase.speed * (0.6 + rand() * 0.8);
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
    if (plan) plan.spots = [...plan.spots, { x, y, r }].slice(-phase.maxTargets);
    return rand;
  }

  function multiplier() {
    return Math.min(C.MAX_MULTIPLIER, 1 + 0.5 * Math.floor(s.round.streak / C.STREAK_STEP));
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const v = 140 + rng() * 280;
      s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.38 + rng() * 0.24, color, size: 4 + rng() * 4 });
    }
  }

  function ring(x, y, from, to, color, life) {
    s.rings.push({ x, y, from, to, color, age: 0, life });
  }

  function floater(x, y, text, color) {
    s.floaters.push({ x, y, text, color, age: 0, life: 0.85 });
  }

  function hitTest(x, y) {
    // Clouds and suns win over storms, with a small allowance so edges feel fair.
    // A storm only counts inside its drawn edge, so a fair shot is never penalised.
    for (let i = s.targets.length - 1; i >= 0; i--) {
      const t = s.targets[i];
      if (t.kind !== 'storm' && Math.hypot(t.x - x, t.y - y) <= t.r + 6) return i;
    }
    for (let i = s.targets.length - 1; i >= 0; i--) {
      const t = s.targets[i];
      if (t.kind === 'storm' && Math.hypot(t.x - x, t.y - y) <= t.r) return i;
    }
    return -1;
  }

  function pressPlay(x, y) {
    const r = s.round;
    const i = hitTest(x, y);
    if (i < 0) {
      r.misses++;
      r.streak = 0;
      ring(x, y, 8, 28, '#94B4DF', 0.2);
      floater(x, y, 'MISS', '#94B4DF');
      onEvent('miss');
      return;
    }
    const t = s.targets[i];
    s.targets.splice(i, 1);
    if (t.kind === 'storm') {
      r.storms++;
      r.streak = 0;
      const before = r.score;
      r.score = Math.max(0, r.score + C.POINTS_STORM);
      s.shake = 0.5;
      s.flash = 0.32;
      burst(t.x, t.y, '#FF3B5C', 18);
      floater(t.x, t.y, before > r.score ? `-${before - r.score}` : 'STORM', '#FF4D6D');
      onEvent('storm');
      return;
    }
    const mult = multiplier();
    let points;
    if (t.kind === 'sun') {
      r.suns++;
      points = Math.round(C.POINTS_SUN * mult);
      burst(t.x, t.y, '#FFD75C', 24);
      ring(t.x, t.y, 16, 78, '#FFD75C', 0.24);
      onEvent('sun');
    } else {
      const speedBonus = C.POINTS_SPEED_MAX * Math.max(0, 1 - t.age / t.life);
      points = Math.round((C.POINTS_HIT + speedBonus) * mult);
      burst(t.x, t.y, '#94EBFF', 14);
      ring(t.x, t.y, 16, 78, '#FBFCFF', 0.24);
      onEvent('hit', { streak: r.streak + 1 });
    }
    r.hits++;
    r.reactions.push(t.age * 1000);
    r.streak++;
    r.bestStreak = Math.max(r.bestStreak, r.streak);
    r.score += points;
    floater(t.x, t.y, `+${points}`, t.kind === 'sun' ? '#FFD75C' : '#FBFCFF');
    if (r.streak % C.STREAK_STEP === 0 && multiplier() > mult) {
      s.multBump = 0.24;
      onEvent('streak', { multiplier: multiplier() });
    }
  }

  function updatePlay(dt) {
    const r = s.round;
    r.time += dt;
    if (r.time >= C.ROUND_SECONDS) {
      s.targets = [];
      s.particles = [];
      s.floaters = [];
      s.rings = [];
      s.shake = 0;
      s.flash = 0;
      s.banner = null;
      setMode('results');
      onEvent('end', stats());
      return;
    }
    const index = phaseAt(r.time);
    if (index !== r.phaseIndex) {
      r.phaseIndex = index;
      s.banner = { phase: index, age: 0 };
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
          ring(t.x, t.y, t.r + 6, 4, '#F59E0B', 0.25);
          if (r.streak > 0) floater(t.x, t.y, 'TOO SLOW', '#F59E0B');
          r.streak = 0;
          onEvent('expire');
        }
      }
    }

    r.spawnTimer -= dt;
    if (r.spawnTimer <= 0 && s.targets.length < phase.maxTargets) {
      const rand = spawn(phase);
      r.spawnTimer = phase.spawnEvery * (0.7 + rand() * 0.6);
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
      next: nextRank(r.score),
      place: leaderboard ? leaderboard.placeFor(r.score) : -1,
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
      toAttract('board');
    }
  }

  function toAttract(view = 'title') {
    resetForNextPlayer();
    s.attractView = view === 'board' && hasScores() ? 'board' : 'title';
    setMode('attract');
  }

  function pressEntry(x, y) {
    const b = entryButtons().find((btn) => x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h);
    if (!b) return;
    entryKey(b.id);
  }

  function entryKey(id) {
    // Only an accepted edit resets the idle timer, so tapping an empty SAVE can't hold the booth.
    if (id === 'DEL' && s.entry.letters.length > 0) {
      s.entry.letters = s.entry.letters.slice(0, -1);
      s.t = 0;
      onEvent('key');
    } else if (id === 'OK') {
      if (s.entry.letters.length > 0) saveEntry();
    } else if (/^[A-Z]$/.test(id) && s.entry.letters.length < 3) {
      s.entry.letters += id;
      s.t = 0;
      onEvent('key');
    }
  }

  function hasScores() {
    return !!leaderboard && leaderboard.list().length > 0;
  }

  function inside(btn, x, y) {
    return x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
  }

  if (daily) refreshDaily();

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
          s.recoil = 1;
          pressPlay(x, y);
          return;
        case 'results':
          if (s.t >= RESULTS_LOCK_SECONDS) afterResults();
          return;
        case 'entry':
          pressEntry(x, y);
          return;
        case 'board':
          if (s.t >= BOARD_LOCK_SECONDS) start(); // "Click to play again"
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
      if (upper === 'ESCAPE') {
        if (s.mode !== 'attract') toAttract();
        return;
      }
      // Initials come before the mute key, so players called MAX can type their M.
      if (s.mode === 'entry') {
        if (upper === 'BACKSPACE') entryKey('DEL');
        else if (upper === 'ENTER') entryKey('OK');
        else if (/^[A-Z]$/.test(upper)) entryKey(upper);
        return;
      }
      if (upper === 'M') {
        s.sound = !s.sound;
        onEvent('sound', s.sound);
        return;
      }
      if (upper === ' ' || upper === 'ENTER') {
        if (s.mode === 'attract') start();
        else if (s.mode === 'results' && s.t >= RESULTS_LOCK_SECONDS) afterResults();
        else if (s.mode === 'board' && s.t >= BOARD_LOCK_SECONDS) start();
      }
    },

    // Slow frames are played out in short steps, so the round lasts 60 real seconds at any frame rate.
    update(elapsed) {
      let left = Math.min(Math.max(0, elapsed), MAX_CATCH_UP);
      while (left > 1e-9) {
        const dt = Math.min(left, MAX_STEP);
        step(dt);
        left -= dt;
      }
    },

    // Test hooks
    reseed(seed) {
      rng = makeRng(seed);
    },
    start,
  };

  function step(dt) {
    s.t += dt;
    s.clock += dt;
    s.shake = Math.max(0, s.shake - dt);
    s.flash = Math.max(0, s.flash - dt);
    s.multBump = Math.max(0, s.multBump - dt);
    s.recoil = Math.max(0, s.recoil - dt * 8);
    if (s.banner && (s.banner.age += dt) >= BANNER_SECONDS) s.banner = null;
    for (let i = s.rings.length - 1; i >= 0; i--) {
      if ((s.rings[i].age += dt) >= s.rings[i].life) s.rings.splice(i, 1);
    }
    if (s.pendingClear > 0) s.pendingClear = Math.max(0, s.pendingClear - dt);

    for (let i = s.particles.length - 1; i >= 0; i--) {
      const p = s.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.pow(0.92, dt * 60); // same slowdown at 60 or 144 Hz
      p.vx *= drag;
      p.vy *= drag;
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
        if (daily) refreshDaily();
        if (s.t >= C.ATTRACT_SWAP_SECONDS) {
          // An empty board never hides the title and rules.
          s.attractView = s.attractView === 'title' && hasScores() ? 'board' : 'title';
          s.t = 0;
        }
        break;
      case 'countdown':
        if (s.t >= C.COUNTDOWN_SECONDS) {
          setMode('play');
          // A target is waiting on GO, so the first quick click is not a miss.
          spawn(C.PHASES[0]);
          s.round.spawnTimer = C.PHASES[0].spawnEvery;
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
  }
}

const RANKS = [
  [38000, 'SKY LEGEND'],
  [30000, 'STORM CHASER'],
  [22000, 'JET STREAM'],
  [15000, 'HIGH FLYER'],
  [8000, 'CLOUD HOPPER'],
  [0, 'FIRST FLIGHT'],
];

export function rankTitle(score) {
  return RANKS.find(([min]) => score >= min)[1];
}

// The next rank up and the points still needed, or null at the top.
export function nextRank(score) {
  const above = RANKS.filter(([min]) => min > score).at(-1);
  return above ? { title: above[1], points: above[0] - score } : null;
}

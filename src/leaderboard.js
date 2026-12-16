import { LEADERBOARD_SIZE, STORAGE_KEY } from './config.js';

// Local, offline leaderboard. Works with no network: it lives in the browser's storage.
// `storage` is injectable so tests can run in Node.
// `key` is a string or a function, so a booth left running over midnight reads the new day's board.
export function makeLeaderboard(storage = globalThis.localStorage, key = STORAGE_KEY) {
  const keyOf = typeof key === 'function' ? key : () => key;
  let current = keyOf();
  let entries = load();

  function sync() {
    const next = keyOf();
    if (next !== current) {
      current = next;
      entries = load();
    }
  }

  function load() {
    try {
      const raw = storage && storage.getItem(current);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(valid).slice(0, LEADERBOARD_SIZE) : [];
    } catch {
      return [];
    }
  }

  function valid(e) {
    return e && typeof e.name === 'string' && Number.isFinite(e.score);
  }

  function save() {
    try {
      storage && storage.setItem(current, JSON.stringify(entries));
    } catch {
      // Storage full or blocked (private mode): keep the board in memory for this session.
    }
  }

  return {
    list() {
      sync();
      return entries.slice();
    },
    qualifies(score) {
      sync();
      if (score <= 0) return false;
      return entries.length < LEADERBOARD_SIZE || score > entries[entries.length - 1].score;
    },
    // The 0-based place a score would take (ties go below earlier scores), or -1 if it would not place.
    placeFor(score) {
      if (!this.qualifies(score)) return -1;
      return entries.filter((e) => e.score >= score).length;
    },
    // Returns the 0-based rank of the new entry, or -1 if it did not place.
    add(name, score, stats = {}) {
      const entry = {
        name: sanitize(name),
        score: Math.round(score),
        accuracy: stats.accuracy ?? null,
        reactionMs: stats.reactionMs ?? null,
        at: Date.now(),
      };
      sync();
      entries.push(entry);
      // Higher score first; on a tie the earlier score keeps its place.
      entries.sort((a, b) => b.score - a.score || a.at - b.at);
      entries = entries.slice(0, LEADERBOARD_SIZE);
      save();
      return entries.indexOf(entry);
    },
    clear() {
      sync();
      entries = [];
      save();
    },
  };
}

export function sanitize(name) {
  const clean = String(name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return clean.padEnd(3, '-');
}

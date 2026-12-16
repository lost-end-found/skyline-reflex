// Tuning for one round. Everything a booth operator might want to change lives here.
export const WIDTH = 1280;
export const HEIGHT = 720;

export const ROUND_SECONDS = 60;
export const COUNTDOWN_SECONDS = 3;

// The round has three phases that get harder.
export const PHASES = [
  { name: 'DRIFT', from: 0, lifetime: 1.7, radius: 46, maxTargets: 3, spawnEvery: 0.55, speed: 0, stormChance: 0.0 },
  { name: 'GUST', from: 20, lifetime: 1.4, radius: 38, maxTargets: 4, spawnEvery: 0.45, speed: 90, stormChance: 0.12 },
  { name: 'STORM', from: 40, lifetime: 1.15, radius: 30, maxTargets: 5, spawnEvery: 0.38, speed: 150, stormChance: 0.2 },
];

export const SUN_CHANCE = 0.04; // golden bonus target
export const POINTS_HIT = 100;
export const POINTS_SPEED_MAX = 150; // extra points for a fast hit
export const POINTS_SUN = 500;
export const POINTS_STORM = -250;
export const STREAK_STEP = 8; // every 8 hits in a row adds x0.5
export const MAX_MULTIPLIER = 2.5;

// Booth flow
// Unattended, a walk-away player is cleared in 3 + 60 + 7 + 14 + 6 = 90 seconds.
export const RESULTS_IDLE_SECONDS = 7; // results screen moves on after this
export const ENTRY_IDLE_SECONDS = 14; // initials auto-save this long after the last accepted key
export const BOARD_SECONDS = 6; // leaderboard shown after saving
export const ATTRACT_SWAP_SECONDS = 6; // title <-> leaderboard while idle, once the board has a score

export const LEADERBOARD_SIZE = 10;
export const STORAGE_KEY = 'skyline-reflex.leaderboard.v1';

// Spawn area keeps targets clear of the HUD bar at the top.
export const SPAWN_MARGIN = 70;
export const HUD_HEIGHT = 68;

// Browser entry point: canvas sizing, input, sound and the frame loop.
import * as C from './config.js';
import { createGame } from './game.js';
import { makeLeaderboard } from './leaderboard.js';
import { makeRenderer } from './render.js';
import { makeAudio } from './audio.js';
import { dailyStorageKey } from './daily.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = makeAudio();
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) : undefined;
const daily = params.has('daily');
let game = null; // created below; the daily board key reads its current seed
const leaderboard = makeLeaderboard(globalThis.localStorage, () =>
  daily && game ? dailyStorageKey(game.state.daily.seed) : C.STORAGE_KEY,
);

game = createGame({
  seed,
  daily,
  leaderboard,
  onEvent(name, data) {
    if (name === 'sound') audio.setEnabled(data);
    else audio.play(name, data);
  },
});
const draw = makeRenderer(ctx);
const pointer = { x: null, y: null }; // mouse only: touch players get no crosshair

// Fit 1280x720 into the window, letterboxed, sharp on high-DPI screens.
let scale = 1;
function resize() {
  const dpr = window.devicePixelRatio || 1;
  scale = Math.min(window.innerWidth / C.WIDTH, window.innerHeight / C.HEIGHT);
  const cssW = Math.floor(C.WIDTH * scale);
  const cssH = Math.floor(C.HEIGHT * scale);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.floor(cssW * dpr);
  canvas.height = Math.floor(cssH * dpr);
  ctx.setTransform(canvas.width / C.WIDTH, 0, 0, canvas.height / C.HEIGHT, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function toGame(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * C.WIDTH,
    y: ((e.clientY - rect.top) / rect.height) * C.HEIGHT,
  };
}

// pointerdown, not click: it fires on press, which is what a reaction game should measure.
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (e.pointerType === 'mouse' && e.button !== 0) return; // right or middle click is not a shot
  audio.unlock();
  const p = toGame(e);
  if (e.pointerType === 'mouse') {
    pointer.x = p.x;
    pointer.y = p.y;
  } else {
    pointer.x = pointer.y = null;
  }
  game.press(p.x, p.y);
});
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const p = toGame(e);
  pointer.x = p.x;
  pointer.y = p.y;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (e.repeat) return; // a held key is one press
  if (e.key === 'f' || e.key === 'F') {
    if (!e.shiftKey && !e.altKey && game.state.mode !== 'entry') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
      return;
    }
  }
  if ([' ', 'Enter', 'Backspace'].includes(e.key)) e.preventDefault();
  audio.unlock();
  // On a Mac, Option changes the character (Shift+Option+L types Ò), so read the physical key.
  const key = e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key;
  game.key(key, { shift: e.shiftKey, alt: e.altKey });
});

// Countdown beeps
let lastCount = null;
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000;
  last = now;
  game.update(dt);
  const s = game.state;
  const cursor = s.mode === 'play' || s.mode === 'countdown' ? 'none' : 'default';
  if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  if (s.mode === 'countdown') {
    const n = Math.ceil(C.COUNTDOWN_SECONDS - s.t);
    if (n !== lastCount) {
      lastCount = n;
      audio.play('count');
    }
  } else lastCount = null;
  draw(s, game, leaderboard, pointer);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for automated tests and for staff debugging in the console.
window.skyline = { game, leaderboard };

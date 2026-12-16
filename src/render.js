// Draws the game state onto a 1280x720 canvas. Reads state, never changes it.
import * as C from './config.js';
import { entryButtons, SOUND_BUTTON } from './game.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const BLUE_TOP = '#041a45';
const BLUE_BOTTOM = '#0a5ad6';
const GOLD = '#ffd23f';
const WHITE = '#ffffff';
const MUTED = '#a9c3ec';

// Background clouds drift slowly in every mode. Fixed layout so it costs nothing to make.
const BACKDROP = Array.from({ length: 9 }, (_, i) => ({
  x: (i * 173) % C.WIDTH,
  y: 120 + ((i * 97) % 520),
  s: 0.6 + ((i * 37) % 10) / 12,
  v: 8 + ((i * 13) % 14),
}));

export function makeRenderer(ctx) {
  function font(size, weight = 800) {
    return `${weight} ${size}px ${FONT}`;
  }

  function text(str, x, y, { size = 32, color = WHITE, align = 'center', weight = 800, alpha = 1 } = {}) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function puff(x, y, scale, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, 70 * scale, 26 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 34 * scale, y - 10 * scale, 34 * scale, 24 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 22 * scale, y - 20 * scale, 40 * scale, 30 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function background(clock) {
    const g = ctx.createLinearGradient(0, 0, 0, C.HEIGHT);
    g.addColorStop(0, BLUE_TOP);
    g.addColorStop(1, BLUE_BOTTOM);
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, C.WIDTH + 40, C.HEIGHT + 40); // overfilled so a screen shake never shows old pixels
    for (const c of BACKDROP) {
      const x = ((c.x + clock * c.v) % (C.WIDTH + 300)) - 150;
      puff(x, c.y, c.s, WHITE, 0.07);
    }
  }

  function target(t) {
    const remaining = Math.max(0, 1 - t.age / t.life);
    const pop = Math.min(1, t.age / 0.12); // quick grow-in
    const r = t.r * (0.6 + 0.4 * pop);
    ctx.save();
    ctx.translate(t.x, t.y);

    if (t.kind === 'storm') {
      ctx.fillStyle = '#2b2350';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8b7bff';
      ctx.lineWidth = 4;
      ctx.stroke();
      // Lightning bolt: tells players not to click.
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(r * 0.15, -r * 0.7);
      ctx.lineTo(-r * 0.35, r * 0.1);
      ctx.lineTo(0, r * 0.1);
      ctx.lineTo(-r * 0.15, r * 0.7);
      ctx.lineTo(r * 0.38, -r * 0.12);
      ctx.lineTo(r * 0.02, -r * 0.12);
      ctx.closePath();
      ctx.fill();
    } else if (t.kind === 'sun') {
      // Rays stay inside the hit area, and only they spin, not the timer ring.
      ctx.save();
      ctx.rotate(t.age * 3);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff4c2';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Timer ring: shrinks as the target is about to vanish.
    if (t.kind !== 'storm') {
      ctx.strokeStyle = remaining < 0.3 ? '#ff6b8b' : t.kind === 'sun' ? '#fff4c2' : GOLD;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, -Math.PI / 2, -Math.PI / 2 + remaining * Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function effects(s) {
    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
    for (const f of s.floaters) {
      text(f.text, f.x, f.y, { size: 30, color: f.color, alpha: Math.max(0, 1 - f.age / f.life) });
    }
  }

  function hud(s, game) {
    const r = s.round;
    ctx.fillStyle = 'rgba(2,10,30,0.55)';
    ctx.fillRect(0, 0, C.WIDTH, C.HUD_HEIGHT);
    text(String(r.score).padStart(5, '0'), 28, 32, { size: 36, align: 'left' });
    text('SCORE', 160, 34, { size: 16, align: 'left', color: MUTED });

    // Time bar
    const left = Math.max(0, C.ROUND_SECONDS - r.time);
    const barW = 420;
    const bx = (C.WIDTH - barW) / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(bx, 24, barW, 16);
    ctx.fillStyle = left < 10 ? '#ff6b8b' : GOLD;
    ctx.fillRect(bx, 24, barW * (left / C.ROUND_SECONDS), 16);
    text(`${Math.ceil(left)}s`, bx + barW + 36, 32, { size: 24 });
    text(C.PHASES[r.phaseIndex].name, bx - 60, 32, { size: 20, color: MUTED });

    const mult = Math.min(C.MAX_MULTIPLIER, 1 + 0.5 * Math.floor(r.streak / C.STREAK_STEP));
    text(`x${mult}`, C.WIDTH - 28, 32, { size: 36, align: 'right', color: mult > 1 ? GOLD : WHITE });
    text(`STREAK ${r.streak}`, C.WIDTH - 130, 34, { size: 16, align: 'right', color: MUTED });
  }

  function crosshair(x, y) {
    if (x == null) return;
    ctx.save();
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(x + dx * 6, y + dy * 6);
      ctx.lineTo(x + dx * 20, y + dy * 20);
    }
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    ctx.restore();
  }

  function logo(y, clock) {
    text('SKYLINE', C.WIDTH / 2, y, { size: 110 });
    text('REFLEX', C.WIDTH / 2, y + 100, { size: 110, color: GOLD });
    const bob = Math.sin(clock * 3) * 6;
    puff(C.WIDTH / 2 + 330, y - 40 + bob, 0.9, WHITE, 0.9);
  }

  function boardTable(list, top, highlight) {
    text('TOP PILOTS', C.WIDTH / 2, top, { size: 40, color: GOLD });
    if (!list.length) {
      text('No scores yet. Be the first!', C.WIDTH / 2, top + 90, { size: 28, color: MUTED, weight: 600 });
      return;
    }
    list.forEach((e, i) => {
      const y = top + 62 + i * 44;
      const hot = i === highlight;
      if (hot) {
        ctx.fillStyle = 'rgba(255,210,63,0.18)';
        ctx.fillRect(C.WIDTH / 2 - 330, y - 20, 660, 40);
      }
      const color = hot ? GOLD : WHITE;
      text(`${i + 1}.`, C.WIDTH / 2 - 270, y, { size: 28, align: 'right', color });
      text(e.name, C.WIDTH / 2 - 230, y, { size: 28, align: 'left', color });
      text(String(e.score), C.WIDTH / 2 + 90, y, { size: 28, align: 'right', color });
      const extra = e.accuracy != null ? `${e.accuracy}%  ${e.reactionMs}ms` : '';
      text(extra, C.WIDTH / 2 + 310, y, { size: 20, align: 'right', color: MUTED, weight: 600 });
    });
  }

  function soundButton(on) {
    const b = SOUND_BUTTON;
    ctx.strokeStyle = MUTED;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    text(on ? 'SND' : 'OFF', b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 16, color: on ? WHITE : MUTED });
  }

  function attract(s, game, leaderboard) {
    if (s.attractView === 'board') {
      boardTable(leaderboard.list(), 90, -1);
    } else {
      logo(200, s.clock);
      text('Click the clouds. Dodge the storms. Grab the sun.', C.WIDTH / 2, 440, { size: 30, weight: 600, color: MUTED });
      legend(520);
    }
    const blink = Math.floor(s.clock * 2) % 2 === 0;
    text('CLICK ANYWHERE TO PLAY', C.WIDTH / 2, 665, { size: 36, color: GOLD, alpha: blink ? 1 : 0.35 });
    soundButton(s.sound);
  }

  function legend(y) {
    const items = [
      { kind: 'cloud', label: '+100 to +250', x: C.WIDTH / 2 - 300 },
      { kind: 'sun', label: '+500 bonus', x: C.WIDTH / 2 },
      { kind: 'storm', label: '-250, avoid', x: C.WIDTH / 2 + 300 },
    ];
    for (const it of items) {
      target({ kind: it.kind, x: it.x - 80, y, r: 26, age: 0.5, life: 1e9 });
      text(it.label, it.x - 40, y, { size: 24, align: 'left', weight: 700 });
    }
  }

  function countdown(s) {
    const n = Math.ceil(C.COUNTDOWN_SECONDS - s.t);
    const frac = s.t % 1;
    text(String(Math.max(1, n)), C.WIDTH / 2, C.HEIGHT / 2, { size: 220 - frac * 60, color: GOLD, alpha: 1 - frac * 0.6 });
    text('60 seconds. Clicks only.', C.WIDTH / 2, C.HEIGHT / 2 + 170, { size: 30, weight: 600, color: MUTED });
  }

  function results(s, game) {
    const st = game.stats();
    text('TIME!', C.WIDTH / 2, 90, { size: 54, color: GOLD });
    text(String(st.score), C.WIDTH / 2, 200, { size: 130 });
    text(st.rank, C.WIDTH / 2, 295, { size: 36, color: GOLD });
    const cells = [
      ['ACCURACY', `${st.accuracy}%`],
      ['AVG REACTION', st.reactionMs ? `${st.reactionMs} ms` : '-'],
      ['BEST STREAK', String(st.bestStreak)],
      ['STORMS HIT', String(st.storms)],
    ];
    cells.forEach(([label, value], i) => {
      const x = C.WIDTH / 2 + (i - 1.5) * 270;
      text(value, x, 420, { size: 48 });
      text(label, x, 470, { size: 18, color: MUTED });
    });
    if (s.t >= 1.5) {
      const blink = Math.floor(s.clock * 2) % 2 === 0;
      text('CLICK TO CONTINUE', C.WIDTH / 2, 640, { size: 30, color: GOLD, alpha: blink ? 1 : 0.4 });
    }
  }

  function entry(s, game) {
    const st = game.stats();
    text('NEW HIGH SCORE!', C.WIDTH / 2, 80, { size: 54, color: GOLD });
    text(`${st.score} points. Enter your initials.`, C.WIDTH / 2, 150, { size: 28, weight: 600, color: MUTED });
    for (let i = 0; i < 3; i++) {
      const x = C.WIDTH / 2 + (i - 1) * 110;
      const ch = s.entry.letters[i] || '';
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x - 45, 190, 90, 100);
      if (i === s.entry.letters.length) {
        ctx.fillStyle = GOLD;
        ctx.fillRect(x - 45, 284, 90, 6);
      }
      text(ch, x, 242, { size: 72 });
    }
    for (const b of entryButtons()) {
      const disabled = b.id === 'OK' && !s.entry.letters.length;
      ctx.fillStyle = b.id === 'OK' ? (disabled ? 'rgba(255,210,63,0.25)' : GOLD) : 'rgba(255,255,255,0.14)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2, { size: b.label.length > 1 ? 28 : 34, color: b.id === 'OK' ? '#041a45' : WHITE });
    }
    const left = Math.ceil(C.ENTRY_IDLE_SECONDS - s.t);
    if (left <= 10) text(`Saving in ${left}...`, C.WIDTH / 2, 700, { size: 20, color: MUTED, weight: 600 });
  }

  return function draw(s, game, leaderboard, pointer) {
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * 16 * s.shake, (Math.random() - 0.5) * 16 * s.shake);
    background(s.clock);

    switch (s.mode) {
      case 'attract':
        attract(s, game, leaderboard);
        break;
      case 'countdown':
        countdown(s);
        break;
      case 'play':
        for (const t of s.targets) target(t);
        hud(s, game);
        break;
      case 'results':
        results(s, game);
        break;
      case 'entry':
        entry(s, game);
        break;
      case 'board':
        boardTable(leaderboard.list(), 90, s.lastRank);
        text('Click to play again', C.WIDTH / 2, 665, { size: 28, color: GOLD, weight: 700 });
        break;
    }
    effects(s);
    if (s.pendingClear > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(0, C.HEIGHT / 2 - 60, C.WIDTH, 120);
      text('STAFF: press Y to clear the leaderboard', C.WIDTH / 2, C.HEIGHT / 2, { size: 32, color: GOLD });
    }
    ctx.restore();
    if (s.mode === 'play' || s.mode === 'countdown') crosshair(pointer.x, pointer.y);
  };
}

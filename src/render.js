// Draws the game state onto a 1280x720 canvas. Reads state, never changes it.
// Two looks: the bright skyline for the title and countdown, a dark broadcast style for play and after.
import * as C from './config.js';
import { entryButtons, SOUND_BUTTON, BANNER_SECONDS } from './game.js';

const TAU = Math.PI * 2;

// Fonts: system faces only, so the booth works offline.
const FACE = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const DISPLAY = '"Bahnschrift", "DIN Alternate", "SF Pro Display", "Segoe UI", system-ui, sans-serif';
const MONO = '"SF Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, Consolas, monospace';

// Skyline palette (title, countdown, targets).
const INK = '#071C42';
const SKY = '#124888';
const ICE = '#94EBFF';
const WHITE = '#FBFCFF';
const SOFT = '#C4E5FF';
const SUN = '#FFD75C';
const CORAL = '#FF927F';
const NIGHT = '#211D44';

// Broadcast palette (play, results, initials, board).
const TEXT = '#F8FAFC';
const MUTED = '#B6CEF0';
const LABEL = '#94B4DF';
const GOLD = '#FFD43B';
const ON_GOLD = '#061329';
const CYAN = '#7DD3FC';
const RED = '#FF4D6D';
const GREEN = '#4ADE80';
const PANEL = 'rgba(7, 17, 36, 0.78)';
const PANEL_EDGE = 'rgba(125, 211, 252, 0.22)';

// Each phase darkens and tints the sky; the wind speeds up.
const PHASE_SKY = [
  { top: '#050E1F', bot: '#12356B', far: '#0A2147', near: '#051024', wind: 30 },
  { top: '#060D24', bot: '#173275', far: '#0C1C45', near: '#061028', wind: 95 },
  { top: '#090A1C', bot: '#221E52', far: '#131236', near: '#07081A', wind: 190 },
];
const PHASE_COLOR = [CYAN, GOLD, RED];
const PHASE_SUB = ['', 'MOVING TARGETS · STORMS APPEAR', 'FASTER · SMALLER · MORE STORMS'];
const FAR_B = [[0,56,64],[52,48,88],[96,64,54],[156,42,102],[194,72,68],[262,54,114],[312,80,72],[388,48,94],[432,62,58],[490,52,108],[538,70,76],[604,44,118],[644,74,66],[714,58,96],[768,66,78],[830,48,110],[874,76,66],[946,54,90],[996,62,104],[1054,74,68],[1124,52,94],[1172,64,74],[1232,56,82]];
const NEAR_B = [[0,74,38],[68,56,56],[120,92,32],[208,62,64],[266,86,44],[348,58,52],[402,96,34],[494,68,60],[558,84,42],[638,54,68],[688,90,36],[774,64,58],[834,88,40],[918,56,62],[970,94,34],[1060,66,54],[1122,84,42],[1202,82,50]];
const STREAKS = Array.from({ length: 18 }, (_, i) => ({ x: (i * 179) % C.WIDTH, y: C.HUD_HEIGHT + 30 + ((i * 61) % 520), len: 65 + (i % 4) * 35, mult: 0.7 + (i % 5) * 0.25 }));

// Wordmark lettering on an 80 x 100 grid: original shapes, drawn as paths.
const GLYPH = {
  S: 'M80 0H14L0 15V48L13 61H53V76H0V100H65L80 85V52L67 39H27V24H80Z',
  K: 'M0 0H27V37L51 0H82L48 48L82 100H50L27 62V100H0Z',
  Y: 'M-4 0H26L41 34L56 0H85L54 59V100H27V59Z',
  L: 'M0 0H27V76H74V100H0Z',
  I: 'M0 0H27V100H0Z',
  N: 'M0 0H26L54 49V0H80V100H55L26 51V100H0Z',
  E: 'M0 0H77V23H27V39H68V60H27V77H77V100H0Z',
  R: 'M0 0H65L80 15V52L66 65L84 100H53L39 68H27V100H0ZM27 23V46H53V23Z',
  F: 'M0 0H77V24H27V41H68V64H27V100H0Z',
  X: 'M-2 0H28L42 28L57 0H87L58 49L88 100H57L42 71L27 100H-4L26 49Z',
};
const GLYPH_W = { I: 27, K: 86, Y: 85, L: 74, E: 80, X: 84 };
const PATHS = {};
const path = (d) => (PATHS[d] ??= new Path2D(d));

const BOARD_BUTTON = { x: C.WIDTH / 2 - 190, y: 616, w: 380, h: 56 };
const RESULTS_LOCK = 1.5; // matches the game's input lock on the results screen

function mix(a, b, k) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`;
}

function makeLayer(draw) {
  // Static backdrops are drawn once at 2x and reused every frame.
  const w = C.WIDTH * 2;
  const h = C.HEIGHT * 2;
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = cv.getContext('2d');
  g.scale(2, 2);
  draw(g);
  return cv;
}

// The bright city at dusk (title) or a faded strip of it (countdown).
function drawSkyline(g, quiet) {
  const rect = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const fill = (d, color) => { g.fillStyle = color; g.fill(path(d)); };
  const line = (d, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.stroke(path(d)); };
  const grad = g.createLinearGradient(0, 0, 0, C.HEIGHT);
  const stops = quiet ? [[0, INK], [1, SKY]] : [[0, '#091E52'], [0.47, '#165FA8'], [0.71, '#519EDD'], [0.86, '#FFB47D'], [1, '#FF906C']];
  for (const [p, c] of stops) grad.addColorStop(p, c);
  rect(0, 0, C.WIDTH, C.HEIGHT, grad);
  if (!quiet) {
    for (let i = 0; i < 58; i++) dot((i * 683) % 1280, 20 + ((i * 173) % 305), i % 4 ? 0.95 : 1.65, '#CCEBFF70');
    for (const [x, y, s] of [[-100, 260, 1], [1030, 215, 0.92], [880, 341, 0.52], [62, 330, 0.49]]) {
      g.save(); g.translate(x, y); g.scale(s, s);
      fill('M0 0 L32 -10 L142 -10 Q153 -42 196 -34 Q237 -109 309 -51 Q352 -65 378 -20 L475 -9 L513 0Z', '#B8EBFF24');
      g.restore();
    }
    line('M-50 296 Q214 230 335 97 M910 292 Q1130 235 1320 40', '#94EBFF5C', 3);
    line('M-50 306 Q214 240 335 97 M910 300 Q1130 243 1320 40', '#94EBFF38', 1.5);
  }
  g.save();
  if (quiet) { g.globalAlpha = 0.19; g.translate(0, 720); g.scale(1, 0.32); g.translate(0, -720); }
  // Three layers of towers with a valley in the middle for the start button.
  for (let layer = 0; layer < 3; layer++) {
    const col = ['#4174AE', '#1B4684', INK][layer];
    for (let i = 0, x = -30; x < 1280; i++) {
      const w = 26 + ((i * 43 + layer * 19) % 51);
      const edge = Math.pow(Math.abs(x + w / 2 - 640) / 640, 3);
      const y = Math.round(575 + layer * 44 - ((i * 59 + layer * 17) % 56) - edge * (92 + ((i * 71) % 190)));
      rect(x, y, w + 1, 720 - y, col);
      if (i % 4 === 0) { rect(x + w * 0.2, y - 15, w * 0.6, 16, col); rect(x + w * 0.4, y - 48, 3, 39, col); }
      if (i % 4 === 1) fill(`M${x} ${y}l${w} -30v31h-${w}Z`, col);
      if (!quiet) {
        rect(x, y, w * 0.18, 720 - y, '#6EBCFF2D');
        for (let a = 7; a < w - 4; a += 10) {
          for (let b = 10; b < 710 - y; b += 13) {
            if ((a + b * 17 + i * 71) % 9 < 3) rect(x + a, y + b, 4, 6, (a + b) % 5 ? '#A5E6FF65' : '#FFD995CF');
          }
        }
      }
      x += w;
    }
  }
  if (!quiet) {
    g.save(); g.translate(1168, 300);
    fill('M-4 0H4L8 58H20L23 86H29V178H-29V86H-23L-20 58H-8Z', INK);
    rect(-2, -41, 4, 48, INK); dot(0, -41, 4, CORAL);
    for (let k = -17; k <= 17; k += 8) rect(k, 92, 3, 73, '#599ED3');
    rect(-18, 66, 36, 6, SUN); rect(-18, 76, 36, 3, ICE);
    g.restore();
  }
  g.restore();
}

export function makeRenderer(ctx) {
  let titleLayer = null;
  let quietLayer = null;

  function text(str, x, y, { size = 32, color = TEXT, align = 'center', weight = 800, alpha = 1, family = FACE, tracking = 0, shadow = false, max } = {}) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking}px`;
    if (shadow) {
      ctx.shadowColor = 'rgba(4, 12, 28, 0.85)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
    }
    ctx.fillText(str, x, y, max);
    ctx.restore();
  }

  function rounded(x, y, w, h, r, fill, stroke, lineWidth = 1.5) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }

  function inside(b, p) {
    return p.x != null && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
  }

  // ── Skyline look: title and countdown ─────────────────────────

  function wordmark() {
    const word = (str, y, width) => {
      const widths = [...str].map((k) => (GLYPH_W[k] || 80) + 9);
      const total = widths.reduce((a, b) => a + b) - 9;
      for (const [dy, color] of [[9, INK], [5, '#78BDF4'], [0, WHITE]]) {
        ctx.save();
        ctx.translate(640, y + dy);
        ctx.transform(width / total, 0, -0.19, 1, 10 - width / 2, 0);
        ctx.fillStyle = color;
        [...str].forEach((k, i) => { ctx.fill(path(GLYPH[k])); ctx.translate(widths[i], 0); });
        ctx.restore();
      }
    };
    word('SKYLINE', 57, 628);
    word('REFLEX', 171, 565);
    ctx.fillStyle = SUN;
    for (const sign of [-1, 1]) {
      ctx.save(); ctx.translate(640, 0); ctx.scale(sign, 1);
      ctx.fill(path('M310 190L481 190L306 208Z M304 217H424L300 232Z M298 242H369L295 253Z'));
      ctx.restore();
    }
  }

  // Slanted yellow start button.
  function startButton(label, x, y, w, h, size) {
    ctx.save();
    ctx.translate(x - w / 2, y - h / 2);
    const d = path(`M16 0H${w}L${w - 16} ${h}H0Z`);
    ctx.translate(0, 6); ctx.fillStyle = '#B77827'; ctx.fill(d);
    ctx.translate(0, -6); ctx.fillStyle = SUN; ctx.fill(d);
    ctx.restore();
    text(label, x, y - 1, { size, color: INK, weight: 850, max: w - 42 });
  }

  function soundButton(on) {
    const b = SOUND_BUTTON;
    ctx.strokeStyle = SOFT;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = WHITE;
    ctx.fill(path('M1110 45H1118L1128 37V65L1118 57H1110Z'));
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 3;
    ctx.stroke(path(on ? 'M1134 43Q1143 51 1134 59' : 'M1133 43L1143 59M1143 43L1133 59'));
    text(on ? 'Sound' : 'Muted', 1150, 51, { size: 23, weight: 700, align: 'left', color: on ? WHITE : SOFT });
  }

  // The three targets and what they do: the only instructions a player gets.
  function rules(y) {
    const items = [[183, 'cloud', 'Hit clouds', '+100 to +250', ICE], [546, 'sun', 'Grab suns', '+500', SUN], [859, 'storm', 'Avoid storms', '−250', CORAL]];
    for (const [x, kind, name, value, color] of items) {
      target({ kind, x, y, r: kind === 'storm' ? 47 : 41, age: 1, life: Infinity });
      text(name, x + 67, y - 17, { size: 31, align: 'left', color: WHITE });
      text(value, x + 67, y + 21, { size: 27, align: 'left', color });
    }
  }

  function title(daily) {
    titleLayer ??= makeLayer((g) => drawSkyline(g, false));
    ctx.drawImage(titleLayer, 0, 0, C.WIDTH, C.HEIGHT);
    wordmark();
    if (daily) text(`DAILY CHALLENGE · ${daily.label}`, 640, 302, { size: 28, color: SUN, tracking: 3 });
    text('60 seconds to beat the board', 640, daily ? 344 : 330, { size: 34, color: WHITE });
    ctx.fillStyle = '#071C42EC';
    ctx.fillRect(117, 383, 1046, 124);
    rules(445);
    startButton('Click or tap to play', 640, 632, 540, 84, 38);
  }

  function countdown(s) {
    quietLayer ??= makeLayer((g) => drawSkyline(g, true));
    ctx.drawImage(quietLayer, 0, 0, C.WIDTH, C.HEIGHT);
    const n = Math.max(1, Math.ceil(C.COUNTDOWN_SECONDS - s.t));
    const beat = s.t % 1;
    const scale = beat < 0.14 ? 1.06 - (beat / 0.14) * 0.06 : 1;
    text('Get ready', 640, 105, { size: 42, color: SOFT });
    ctx.save();
    ctx.translate(640, 279);
    ctx.scale(scale, scale);
    text(String(n), 0, 0, { size: 238, color: SUN });
    ctx.restore();
    text('Clouds start out still', 640, 444, { size: 36, color: WHITE });
    ctx.fillStyle = '#071C42CC';
    ctx.fillRect(117, 520, 1046, 124);
    rules(582);
  }

  // ── Targets: one shape each, readable without colour ──────────

  function target(t) {
    const left = Math.max(0, 1 - t.age / t.life);
    const pop = Math.min(1, t.age / 0.12);
    const grow = 0.55 + 0.45 * (1 - Math.pow(1 - pop, 3));
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.scale(grow, grow);
    if (t.kind === 'storm') {
      // Drawn to exactly its hit edge (t.r): what you see is what costs you.
      const k = t.r / 99;
      ctx.scale(k, k);
      const oct = path('M-39 -92H39L92 -39V39L39 92H-39L-92 39V-39Z');
      ctx.fillStyle = NIGHT; ctx.fill(oct);
      ctx.strokeStyle = CORAL; ctx.lineWidth = 14; ctx.stroke(oct);
      ctx.fillStyle = WHITE; ctx.fill(path('M4 -68H48L14 -10H46L-28 70L-12 14H-47Z'));
      ctx.restore();
      return;
    }
    const R = t.r + 6; // the hit area; the life arc runs along its edge
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = t.kind === 'sun' ? SUN : ICE;
    ctx.lineWidth = left < 0.3 ? 7 : 5; // thickens when it is about to go
    ctx.beginPath();
    ctx.arc(0, 0, R - ctx.lineWidth / 2, -Math.PI / 2, -Math.PI / 2 + TAU * left);
    ctx.stroke();
    const k = (R - 7) / 100;
    ctx.scale(k, k);
    if (t.kind === 'sun') {
      ctx.save();
      ctx.rotate(t.age * 1.5);
      ctx.fillStyle = SUN;
      for (let j = 0; j < 8; j++) { ctx.rotate(TAU / 8); ctx.fill(path('M-14 -65L0 -98L14 -65Z')); }
      ctx.restore();
      ctx.fillStyle = SUN;
      ctx.beginPath(); ctx.arc(0, 0, 57, 0, TAU); ctx.fill();
      ctx.fillStyle = '#FFF5C6';
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = WHITE;
      ctx.fill(path('M-51 50A36 36 0 0 1 -47 -22A46 46 0 0 1 42 -32A41 41 0 0 1 48 50Z'));
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // ── Broadcast look: play ──────────────────────────────────────

  function city(far, near) {
    ctx.fillStyle = far;
    for (const [x, w, h] of FAR_B) ctx.fillRect(x, C.HEIGHT - h, w, h + 20);
    ctx.fillStyle = near;
    for (const [x, w, h] of NEAR_B) ctx.fillRect(x, C.HEIGHT - h, w, h + 20);
  }

  function playSky(r, clock) {
    const i = r.phaseIndex;
    const k = i === 0 ? 1 : Math.min(1, (r.time - C.PHASES[i].from) / 1.5); // 1.5 s shift between phases
    const a = PHASE_SKY[Math.max(0, i - 1)];
    const b = PHASE_SKY[i];
    const g = ctx.createLinearGradient(0, 0, 0, C.HEIGHT);
    g.addColorStop(0, mix(a.top, b.top, k));
    g.addColorStop(1, mix(a.bot, b.bot, k));
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, C.WIDTH + 40, C.HEIGHT + 40); // overfilled for the storm shake
    const wind = a.wind + (b.wind - a.wind) * k;
    ctx.lineWidth = i === 2 ? 2 : 1.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = i === 2 ? 'rgba(196, 181, 253, 0.09)' : 'rgba(186, 224, 255, 0.065)';
    ctx.beginPath();
    for (const st of STREAKS) {
      const x = ((st.x + clock * wind * st.mult) % (C.WIDTH + 240)) - 120;
      ctx.moveTo(x, st.y);
      ctx.lineTo(x + st.len, st.y + (i === 2 ? 12 : 0));
    }
    ctx.stroke();
    city(mix(a.far, b.far, k), mix(a.near, b.near, k));
  }

  function effects(s) {
    for (const r of s.rings) {
      const k = r.age / r.life;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(1, r.from + (r.to - r.from) * (1 - Math.pow(1 - k, 3))), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (const p of s.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size, -2, p.size * 2, 4);
      ctx.restore();
    }
    for (const f of s.floaters) {
      const k = f.age / f.life;
      const sc = k < 0.12 ? 0.8 + (k / 0.12) * 0.35 : 1;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(sc, sc);
      text(f.text, 0, 0, { size: 30, weight: 900, family: MONO, color: f.color, alpha: Math.max(0, 1 - k * k), shadow: true });
      ctx.restore();
    }
  }

  function hud(s) {
    const r = s.round;
    ctx.fillStyle = 'rgba(5, 11, 24, 0.86)';
    ctx.fillRect(0, 0, C.WIDTH, C.HUD_HEIGHT);
    ctx.fillStyle = 'rgba(125, 211, 252, 0.2)';
    ctx.fillRect(0, C.HUD_HEIGHT - 1, C.WIDTH, 1);

    text('SCORE', 28, 17, { size: 12, family: DISPLAY, color: LABEL, align: 'left', tracking: 2 });
    text(r.score.toLocaleString('en-US'), 28, 44, { size: 32, family: MONO, align: 'left' });

    // Phase badge, time bar with ticks at the phase changes, seconds left.
    const barW = 420;
    const bx = (C.WIDTH - barW) / 2;
    const left = Math.max(0, C.ROUND_SECONDS - r.time);
    const urgent = left <= 10;
    const pc = PHASE_COLOR[r.phaseIndex];
    rounded(bx - 116, 18, 98, 32, 8, 'rgba(255, 255, 255, 0.07)', pc);
    text(C.PHASES[r.phaseIndex].name, bx - 67, 35, { size: 15, family: DISPLAY, color: pc, tracking: 1.5 });
    rounded(bx, 27, barW, 14, 7, 'rgba(255, 255, 255, 0.14)');
    rounded(bx, 27, Math.max(10, barW * (left / C.ROUND_SECONDS)), 14, 7, urgent ? RED : GOLD);
    ctx.fillStyle = '#050B18';
    for (const p of C.PHASES.slice(1)) ctx.fillRect(bx + barW * (1 - p.from / C.ROUND_SECONDS) - 1, 27, 2, 14);
    text(`${Math.ceil(left)}s`, bx + barW + 20, 35, { size: urgent ? 34 : 30, family: MONO, color: urgent ? RED : TEXT, align: 'left' });

    // Multiplier badge, and the streak with pips counting to the next step.
    const mult = Math.min(C.MAX_MULTIPLIER, 1 + 0.5 * Math.floor(r.streak / C.STREAK_STEP));
    const hot = mult > 1;
    const bump = s.multBump > 0 ? 1 + 0.16 * Math.sin(Math.PI * (1 - s.multBump / 0.24)) : 1;
    ctx.save();
    ctx.translate(C.WIDTH - 72, 34);
    ctx.scale(bump, bump);
    rounded(-44, -21, 88, 42, 10, hot ? 'rgba(255, 212, 59, 0.16)' : 'rgba(255, 255, 255, 0.08)', hot ? GOLD : 'rgba(182, 206, 240, 0.3)');
    text(`×${mult}`, 0, 1, { size: 28, weight: 900, family: MONO, color: hot ? GOLD : TEXT });
    ctx.restore();
    const sx = C.WIDTH - 134;
    text(`STREAK ${r.streak}`, sx, 21, { size: 14, family: MONO, color: MUTED, align: 'right' });
    const pips = mult >= C.MAX_MULTIPLIER ? C.STREAK_STEP : r.streak % C.STREAK_STEP;
    const px = sx - (C.STREAK_STEP * 15 - 4);
    for (let i = 0; i < C.STREAK_STEP; i++) rounded(px + i * 15, 38, 11, 8, 2, i < pips ? GOLD : 'rgba(255, 255, 255, 0.16)');
  }

  function banner(s) {
    if (!s.banner) return;
    const p = s.banner.age / BANNER_SECONDS;
    const alpha = p < 0.15 ? p / 0.15 : p > 0.75 ? (1 - p) / 0.25 : 1;
    const i = s.banner.phase;
    const color = i === 2 ? RED : GOLD;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    rounded(C.WIDTH / 2 - 280, 92, 560, 72, 14, 'rgba(5, 11, 24, 0.86)', color, 2);
    text(`PHASE ${i + 1} · ${C.PHASES[i].name}`, C.WIDTH / 2, 118, { size: 26, weight: 900, family: DISPLAY, color, tracking: 4 });
    text(PHASE_SUB[i], C.WIDTH / 2, 146, { size: 15, weight: 700, color: MUTED, tracking: 1.5 });
    ctx.restore();
  }

  function goFlash(s) {
    if (s.t >= 0.45) return;
    const k = s.t / 0.45;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 6 * (1 - k) + 1;
    ctx.beginPath();
    ctx.arc(C.WIDTH / 2, C.HEIGHT / 2, 60 + 240 * (1 - Math.pow(1 - k, 3)), 0, TAU);
    ctx.stroke();
    ctx.restore();
    text('GO!', C.WIDTH / 2, C.HEIGHT / 2, { size: 148, weight: 900, family: DISPLAY, color: GOLD, alpha: 1 - k, shadow: true });
  }

  function vignette(s) {
    if (s.flash <= 0) return;
    const g = ctx.createRadialGradient(C.WIDTH / 2, C.HEIGHT / 2, 260, C.WIDTH / 2, C.HEIGHT / 2, 740);
    g.addColorStop(0, 'rgba(255, 59, 92, 0)');
    g.addColorStop(1, `rgba(255, 59, 92, ${Math.min(0.37, s.flash * 1.15)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, C.HUD_HEIGHT, C.WIDTH, C.HEIGHT - C.HUD_HEIGHT);
  }

  function play(s) {
    // Only the playfield shakes; the HUD stays put so the score is always readable.
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * 22 * s.shake, (Math.random() - 0.5) * 22 * s.shake);
    playSky(s.round, s.clock);
    for (const t of s.targets) target(t);
    effects(s);
    ctx.restore();
    vignette(s);
    goFlash(s);
    banner(s);
    hud(s);
  }

  function crosshair(x, y, recoil) {
    if (x == null) return;
    const spread = 12 + recoil * 10;
    const shape = () => {
      ctx.beginPath();
      ctx.arc(x, y, spread, 0, TAU);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(x + dx * (spread - 5), y + dy * (spread - 5));
        ctx.lineTo(x + dx * (spread + 8), y + dy * (spread + 8));
      }
    };
    ctx.save();
    ctx.strokeStyle = 'rgba(4, 12, 28, 0.85)'; // dark casing keeps it visible over white clouds
    ctx.lineWidth = 4.5;
    shape(); ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    shape(); ctx.stroke();
    ctx.fillStyle = '#040C1C';
    ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(x, y, 1.8, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ── Broadcast look: results, initials, board ──────────────────

  function stillSky() {
    const g = ctx.createLinearGradient(0, 0, 0, C.HEIGHT);
    g.addColorStop(0, '#050E1F');
    g.addColorStop(0.6, '#0B2249');
    g.addColorStop(1, '#12356B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, C.WIDTH, C.HEIGHT);
    city('#091E40', '#051024');
  }

  function pillButton(b, label, pointer, { size = 24, alpha = 1 } = {}) {
    ctx.save();
    ctx.globalAlpha = alpha;
    rounded(b.x, b.y, b.w, b.h, b.h / 2, inside(b, pointer) ? '#FFE066' : GOLD);
    text(label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size, weight: 900, family: DISPLAY, color: ON_GOLD, tracking: 2 });
    ctx.restore();
  }

  function idleBar(y, left, total, label) {
    const w = 260;
    rounded(C.WIDTH / 2 - w / 2, y, w, 5, 3, 'rgba(255, 255, 255, 0.14)');
    if (left > 0) rounded(C.WIDTH / 2 - w / 2, y, w * (left / total), 5, 3, CYAN);
    if (label) text(label, C.WIDTH / 2, y + 22, { size: 14, weight: 600, color: LABEL });
  }

  function results(s, game, leaderboard, pointer) {
    const st = game.stats();
    stillSky();
    const glow = ctx.createRadialGradient(C.WIDTH / 2, 190, 20, C.WIDTH / 2, 190, 420);
    glow.addColorStop(0, 'rgba(255, 212, 59, 0.11)');
    glow.addColorStop(1, 'rgba(255, 212, 59, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, C.WIDTH, C.HEIGHT);

    text("TIME'S UP", C.WIDTH / 2, 68, { size: 22, family: DISPLAY, color: LABEL, tracking: 5 });
    text(st.score.toLocaleString('en-US'), C.WIDTH / 2, 162, { size: 128, weight: 900, family: MONO });
    rounded(C.WIDTH / 2 - 146, 240, 292, 46, 23, 'rgba(255, 212, 59, 0.16)', GOLD, 2);
    text(st.rank, C.WIDTH / 2, 264, { size: 24, weight: 900, family: DISPLAY, color: GOLD, tracking: 3 });
    const hook = st.next ? `${st.next.points.toLocaleString('en-US')} PTS TO ${st.next.title}` : 'TOP RANK REACHED';
    text(hook, C.WIDTH / 2, 310, { size: 16, weight: 700, family: MONO, color: CYAN, tracking: 1 });

    const tiles = [
      ['ACCURACY', `${st.accuracy}%`, CYAN],
      ['AVG REACTION', st.reactionMs ? `${st.reactionMs} ms` : '–', TEXT],
      ['BEST STREAK', String(st.bestStreak), GOLD],
      ['STORMS HIT', String(st.storms), st.storms ? RED : GREEN],
    ];
    const w = 224;
    const x0 = (C.WIDTH - (4 * w + 3 * 22)) / 2;
    tiles.forEach(([label, value, color], i) => {
      const x = x0 + i * (w + 22);
      rounded(x, 362, w, 116, 14, PANEL, PANEL_EDGE);
      text(value, x + w / 2, 410, { size: 42, family: MONO, color });
      text(label, x + w / 2, 450, { size: 14, family: DISPLAY, color: LABEL, tracking: 1.5 });
    });

    if (st.place >= 0) {
      const callout = st.place === 0 ? 'NEW #1 ON THE BOARD!' : `TOP 10 QUALIFIER — RANK #${st.place + 1} TODAY!`;
      text(callout, C.WIDTH / 2, 534, { size: 22, family: DISPLAY, color: GOLD, tracking: 2 });
    }
    // The button says where a click goes, and is only lit once clicks count.
    const ready = s.t >= RESULTS_LOCK;
    const label = st.place >= 0 ? 'ENTER INITIALS' : leaderboard.list().length ? 'SEE THE LEADERBOARD' : 'CONTINUE';
    pillButton({ x: C.WIDTH / 2 - 210, y: 568, w: 420, h: 62 }, label, ready ? pointer : {}, { alpha: ready ? 1 : 0.3 });
    const left = Math.max(0, C.RESULTS_IDLE_SECONDS - s.t);
    idleBar(658, left, C.RESULTS_IDLE_SECONDS, `Moving on in ${Math.ceil(left)}s`);
  }

  function entry(s, game, pointer) {
    const st = game.stats();
    stillSky();
    const head = st.place === 0 ? 'NEW #1 RECORD!' : st.place > 0 ? `YOU PLACED #${st.place + 1}!` : 'NEW HIGH SCORE!';
    text(head, C.WIDTH / 2, 62, { size: 46, weight: 900, family: DISPLAY, color: GOLD, tracking: 4 });
    text(`${st.score.toLocaleString('en-US')} POINTS · ENTER YOUR INITIALS`, C.WIDTH / 2, 112, { size: 20, weight: 700, family: MONO, color: MUTED, tracking: 1.5 });

    for (let i = 0; i < 3; i++) {
      const x = C.WIDTH / 2 + (i - 1) * 116;
      const active = i === s.entry.letters.length;
      rounded(x - 46, 152, 92, 108, 12, active ? 'rgba(255, 212, 59, 0.12)' : PANEL, active ? GOLD : 'rgba(125, 211, 252, 0.28)', active ? 2.5 : 1.5);
      if (active && Math.sin(s.clock * 6) > 0) rounded(x - 26, 242, 52, 5, 3, GOLD);
      text(s.entry.letters[i] || '', x, 208, { size: 68, weight: 900, family: MONO });
    }

    for (const b of entryButtons()) {
      const hover = inside(b, pointer);
      if (b.id === 'OK') {
        const off = !s.entry.letters.length;
        rounded(b.x, b.y, b.w, b.h, 30, off ? 'rgba(15, 32, 64, 0.85)' : hover ? '#FFE066' : GOLD, off ? 'rgba(148, 180, 223, 0.25)' : GOLD, 2);
        text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 24, weight: 900, family: DISPLAY, color: off ? '#7E96B8' : ON_GOLD, tracking: 2 });
      } else if (b.id === 'DEL') {
        rounded(b.x, b.y, b.w, b.h, 10, hover ? 'rgba(255, 77, 109, 0.30)' : 'rgba(255, 77, 109, 0.16)', hover ? RED : 'rgba(255, 77, 109, 0.5)');
        text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 20, family: DISPLAY, color: '#FFE4E8', tracking: 1 });
      } else {
        rounded(b.x, b.y, b.w, b.h, 10, hover ? 'rgba(56, 189, 248, 0.26)' : PANEL, hover ? CYAN : 'rgba(125, 211, 252, 0.24)', hover ? 2 : 1.5);
        text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 30, family: MONO });
      }
    }
    const left = Math.max(1, Math.ceil(C.ENTRY_IDLE_SECONDS - s.t));
    text(`Keyboard or tap · Saves by itself in ${left}s`, C.WIDTH / 2, 676, { size: 16, weight: 700, color: LABEL });
  }

  function board(list, highlight, s, pointer, afterSave) {
    stillSky();
    text('TOP PILOTS', C.WIDTH / 2, 64, { size: 48, weight: 900, family: DISPLAY, color: GOLD, tracking: 5 });
    const px = 210;
    const py = 104;
    const pw = 860;
    rounded(px, py, pw, 492, 16, 'rgba(7, 17, 36, 0.80)', PANEL_EDGE);
    if (!list.length) {
      text('No scores yet today. Be the first!', C.WIDTH / 2, py + 240, { size: 28, weight: 700 });
    } else {
      const hy = py + 26;
      const head = { size: 13, family: DISPLAY, color: LABEL, tracking: 1.5 };
      text('RANK', px + 56, hy, head);
      text('PILOT', px + 130, hy, { ...head, align: 'left' });
      text('SCORE', px + 490, hy, { ...head, align: 'right' });
      text('ACCURACY', px + 660, hy, { ...head, align: 'right' });
      text('AVG RT', px + 820, hy, { ...head, align: 'right' });
      ctx.fillStyle = 'rgba(125, 211, 252, 0.16)';
      ctx.fillRect(px + 20, py + 44, pw - 40, 1);
      const medals = [GOLD, '#CBD5E1', '#E59555'];
      list.forEach((e, i) => {
        const y = py + 68 + i * 43;
        const hot = i === highlight;
        if (hot) rounded(px + 14, y - 19, pw - 28, 38, 8, 'rgba(255, 212, 59, 0.18)', 'rgba(255, 212, 59, 0.65)');
        else if (i % 2 === 1) rounded(px + 14, y - 19, pw - 28, 38, 6, 'rgba(255, 255, 255, 0.035)');
        if (i < 3) {
          rounded(px + 34, y - 13, 44, 26, 6, medals[i]);
          text(`#${i + 1}`, px + 56, y + 1, { size: 16, weight: 900, family: MONO, color: ON_GOLD });
        } else {
          text(`#${i + 1}`, px + 56, y + 1, { size: 18, weight: 700, family: MONO, color: LABEL });
        }
        const color = hot ? GOLD : TEXT;
        text(e.name, px + 130, y + 1, { size: 24, family: MONO, color, align: 'left', tracking: 3 });
        if (hot) {
          rounded(px + 206, y - 11, 56, 22, 11, GOLD);
          text('YOU', px + 234, y + 1, { size: 12, weight: 900, color: ON_GOLD });
        }
        text(e.score.toLocaleString('en-US'), px + 490, y + 1, { size: 24, family: MONO, color, align: 'right' });
        const stat = { size: 20, weight: 700, family: MONO, align: 'right' };
        text(e.accuracy != null ? `${e.accuracy}%` : '–', px + 660, y + 1, { ...stat, color: hot ? '#FFF3BF' : MUTED });
        text(e.reactionMs ? `${e.reactionMs} ms` : '–', px + 820, y + 1, { ...stat, color: hot ? '#FFF3BF' : LABEL });
      });
    }
    if (afterSave) {
      pillButton(BOARD_BUTTON, 'CLICK TO PLAY AGAIN', pointer, { size: 22 });
      idleBar(688, Math.max(0, C.BOARD_SECONDS - s.t), C.BOARD_SECONDS);
    } else {
      pillButton(BOARD_BUTTON, 'CLICK ANYWHERE TO PLAY', pointer, { size: 22 });
    }
  }

  return function draw(s, game, leaderboard, pointer) {
    switch (s.mode) {
      case 'attract':
        if (s.attractView === 'board') board(leaderboard.list(), -1, s, pointer, false);
        else title(s.daily);
        soundButton(s.sound);
        break;
      case 'countdown':
        countdown(s);
        break;
      case 'play':
        play(s);
        break;
      case 'results':
        results(s, game, leaderboard, pointer);
        break;
      case 'entry':
        entry(s, game, pointer);
        break;
      case 'board':
        board(leaderboard.list(), s.lastRank, s, pointer, true);
        break;
    }
    if (s.pendingClear > 0) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(0, C.HEIGHT / 2 - 60, C.WIDTH, 120);
      text('STAFF: press Y to clear the leaderboard', C.WIDTH / 2, C.HEIGHT / 2, { size: 32, color: GOLD });
    }
    if (s.mode === 'play' || s.mode === 'countdown') crosshair(pointer.x, pointer.y, s.recoil);
  };
}

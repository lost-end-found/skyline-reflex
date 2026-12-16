// Tiny synthesized sound effects. No audio files, so the game works offline.
export function makeAudio() {
  let ctx = null;
  let enabled = true;

  function ensure() {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, duration, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const start = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), start + duration);
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(ac.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  return {
    unlock: ensure, // browsers only allow sound after a user gesture
    setEnabled(on) {
      enabled = on;
    },
    play(name, data) {
      switch (name) {
        case 'hit': {
          const step = Math.min((data && data.streak) || 1, 12);
          tone(520 + step * 30, 0.09, { type: 'triangle' });
          break;
        }
        case 'sun':
          tone(660, 0.1, { type: 'triangle' });
          tone(880, 0.1, { type: 'triangle', delay: 0.08 });
          tone(1320, 0.16, { type: 'triangle', delay: 0.16 });
          break;
        case 'storm':
          tone(140, 0.3, { type: 'sawtooth', gain: 0.1, slide: -60 });
          break;
        case 'miss':
          tone(220, 0.06, { type: 'square', gain: 0.04 });
          break;
        case 'streak':
          tone(784, 0.08, { type: 'square', gain: 0.06 });
          tone(1046, 0.12, { type: 'square', gain: 0.06, delay: 0.07 });
          break;
        case 'count':
          tone(440, 0.12, { type: 'square', gain: 0.06 });
          break;
        case 'go':
          tone(880, 0.25, { type: 'square', gain: 0.07 });
          break;
        case 'end':
          tone(660, 0.15, { type: 'triangle' });
          tone(494, 0.15, { type: 'triangle', delay: 0.15 });
          tone(392, 0.3, { type: 'triangle', delay: 0.3 });
          break;
        case 'expire': // a cloud got away and the streak is gone
          tone(280, 0.09, { type: 'triangle', gain: 0.05, slide: -100 });
          break;
        case 'phase':
          tone(330, 0.1, { type: 'triangle' });
          tone(440, 0.1, { type: 'triangle', delay: 0.09 });
          tone(660, 0.18, { type: 'triangle', delay: 0.18 });
          break;
        case 'cleared':
          tone(880, 0.06, { type: 'square', gain: 0.05 });
          tone(880, 0.06, { type: 'square', gain: 0.05, delay: 0.1 });
          break;
        case 'key':
          tone(600, 0.04, { type: 'square', gain: 0.04 });
          break;
        case 'saved':
          tone(523, 0.1, { type: 'triangle' });
          tone(784, 0.2, { type: 'triangle', delay: 0.1 });
          break;
      }
    },
  };
}

export function createSoundEngine() {
  let ctx = null;
  let unlocked = false;

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      return ctx;
    } catch {
      return null;
    }
  }

  function unlock() {
    const audio = ensureContext();
    if (!audio) return;
    unlocked = true;
    if (audio.state === 'suspended') {
      audio.resume().catch(() => {});
    }
  }

  function playTone(freq, endFreq, duration, type = 'sine', gainLevel = 0.08, delay = 0) {
    if (!unlocked) return;
    const audio = ensureContext();
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function play(name) {
    if (!unlocked) return;
    if (name === 'scan') {
      playTone(620, 880, 0.09, 'sine', 0.05);
    } else if (name === 'discovery') {
      playTone(523.25, 523.25, 0.14, 'triangle', 0.08, 0);
      playTone(659.25, 659.25, 0.14, 'triangle', 0.08, 0.08);
      playTone(783.99, 1046.5, 0.24, 'sine', 0.09, 0.16);
    } else if (name === 'harvest') {
      playTone(420, 560, 0.08, 'triangle', 0.055, 0);
      playTone(560, 740, 0.09, 'sine', 0.05, 0.06);
    } else if (name === 'dock') {
      playTone(210, 120, 0.14, 'square', 0.06, 0);
      playTone(320, 440, 0.14, 'triangle', 0.05, 0.09);
    } else if (name === 'alarm') {
      playTone(480, 310, 0.16, 'sawtooth', 0.06, 0);
      playTone(460, 290, 0.16, 'sawtooth', 0.05, 0.14);
    } else if (name === 'explosion') {
      playTone(150, 38, 0.42, 'sawtooth', 0.11, 0);
      playTone(95, 28, 0.45, 'square', 0.07, 0.03);
    } else if (name === 'blaster') {
      playTone(760, 240, 0.09, 'sawtooth', 0.045, 0);
    }
  }

  return {
    unlock,
    play,
  };
}

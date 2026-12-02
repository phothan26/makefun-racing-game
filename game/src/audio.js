// audio.js — every sound is synthesised with WebAudio: an engine hum whose
// pitch follows the speed, a tyre squeal when the car slides, a soft chime
// at each checkpoint, a scrape when the car kisses a barrier, and a short
// fanfare arpeggio at the finish. No audio files, and nothing here may ever
// block play: if audio is unavailable the game stays silent and drives on.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let squealOsc = null;
  let squealGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: a sawtooth through a low-pass, quiet enough to sit under
      // everything else.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      // Squeal: a high sine that fades in only while the tyres slide.
      squealOsc = ctx.createOscillator();
      squealOsc.type = 'sine';
      squealOsc.frequency.value = 920;
      squealGain = ctx.createGain();
      squealGain.gain.value = 0;
      squealOsc.connect(squealGain).connect(ctx.destination);
      squealOsc.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function blip(freq, at, dur, vol, type) {
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  return {
    get muted() {
      return muted;
    },
    // Called on the first user gesture; browsers need one before sound.
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (squealGain) squealGain.gain.value = 0;
      return muted;
    },
    // Called every frame while racing: speedNorm 0..1, sliding true when
    // the tyres are slipping.
    engine(speedNorm, sliding) {
      if (muted || !ensure()) return;
      const now = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + speedNorm * 165, now, 0.08);
      engineFilter.frequency.setTargetAtTime(380 + speedNorm * 900, now, 0.1);
      engineGain.gain.setTargetAtTime(0.045 + speedNorm * 0.05, now, 0.1);
      const target = sliding ? 0.035 : 0;
      squealGain.gain.setTargetAtTime(target, now, 0.06);
      if (sliding) squealOsc.frequency.setTargetAtTime(820 + speedNorm * 260, now, 0.05);
    },
    silence() {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (engineGain) engineGain.gain.setTargetAtTime(0, now, 0.05);
      if (squealGain) squealGain.gain.setTargetAtTime(0, now, 0.05);
    },
    checkpoint() {
      if (muted || !ensure()) return;
      blip(880, ctx.currentTime, 0.22, 0.12);
      blip(1318, ctx.currentTime + 0.07, 0.28, 0.09);
    },
    scrape() {
      if (muted || !ensure()) return;
      // A short burst of filtered noise: a buffer of static through a
      // band-pass, gone in a tenth of a second.
      const len = Math.floor(ctx.sampleRate * 0.09);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // White noise from a throwaway local generator: the game's seeded
      // random is for the world, not for a sound burst.
      let s = 123456789;
      for (let i = 0; i < len; i += 1) {
        s = (Math.imul(s, 1103515245) + 12345) | 0;
        data[i] = ((s >>> 0) / 4294967296) * 2 - 1;
        data[i] *= 1 - i / len;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2600;
      const gain = ctx.createGain();
      gain.gain.value = 0.16;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
    },
    fanfare() {
      if (muted || !ensure()) return;
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        blip(freq, ctx.currentTime + i * 0.11, 0.32, 0.14, 'triangle');
      });
    },
    countdownBeep(final) {
      if (muted || !ensure()) return;
      blip(final ? 1046.5 : 440, ctx.currentTime, final ? 0.4 : 0.18, 0.12, 'square');
    },
  };
}

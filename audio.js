// Синтезатор уютного мурчания котика через Web Audio API (работает офлайн, не требует внешних mp3)
window.CatPurrAudio = (() => {
  let ctx = null;
  let isPlaying = false;

  function playPurr(durationSec = 2.8) {
    if (isPlaying) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    isPlaying = true;
    const now = ctx.currentTime;

    // Основная низкая вибрация мурлыканья (~26 Гц + гармоника 52 Гц)
    const oscLow = ctx.createOscillator();
    oscLow.type = 'sawtooth';
    oscLow.frequency.setValueAtTime(26, now);

    // Фильтр низких частот для мягкости
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, now);

    // Дыхательная модуляция (вдох-выдох мурчания)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(1.15, now);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0.11, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.16, now + 0.25);
    masterGain.gain.setValueAtTime(0.16, now + durationSec - 0.5);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    // Мягкий розовый шум, чтобы звук походил на настоящее кошачье урчание
    const bufferSize = Math.floor(ctx.sampleRate * durationSec);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      output[i] = (b0 + b1 + b2) * 0.25;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(110, now);
    noiseFilter.Q.setValueAtTime(1.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.14, now);

    lfo.connect(lfoGain);
    lfoGain.connect(masterGain.gain);

    oscLow.connect(filter);
    filter.connect(masterGain);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterGain);

    masterGain.connect(ctx.destination);

    oscLow.start(now);
    lfo.start(now);
    noise.start(now);

    oscLow.stop(now + durationSec + 0.05);
    lfo.stop(now + durationSec + 0.05);
    noise.stop(now + durationSec + 0.05);

    setTimeout(() => {
      isPlaying = false;
    }, durationSec * 1000);
  }

  return { playPurr };
})();

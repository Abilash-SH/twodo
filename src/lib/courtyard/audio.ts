/** Original, locally synthesised sounds. No assets, network, storage or autoplay. */
export interface WorldAudio {
  enable(on: boolean): boolean; active(on: boolean): void;
  step(metres: number, run: boolean, water: number): void; destroy(): void;
}
export function createWorldAudio(unavailable: () => void = () => {}): WorldAudio {
  let ctx: AudioContext | null = null, master: GainNode | null = null, waterGain: GainNode | null = null;
  let foot: AudioBuffer | null = null, requested = false, foreground = true, dead = false, travelled = 0, generation = 0;
  const loops: AudioScheduledSourceNode[] = [], transient = new Map<AudioBufferSourceNode, () => void>();
  const nodes: AudioNode[] = [];
  // Stable original noise; no microphone, downloads or reusable third-party recording.
  function noise(seconds: number): AudioBuffer {
    const buffer = ctx!.createBuffer(1, Math.ceil(ctx!.sampleRate * seconds), ctx!.sampleRate), data = buffer.getChannelData(0);
    let seed = 48271;
    for (let i = 0; i < data.length; i++) { seed = seed * 16807 % 2147483647; data[i] = (seed / 2147483647 * 2 - 1); }
    return buffer;
  }
  function initialise(): boolean {
    if (ctx) return true;
    const Constructor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Constructor) return false;
    try {
      ctx = new Constructor(); master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination); nodes.push(master);
      foot = noise(.12);
      for (const [cutoff, gain] of [[360, .055], [1400, .025]]) {
        const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), volume = ctx.createGain();
        source.buffer = noise(3); source.loop = true; filter.type = 'lowpass'; filter.frequency.value = cutoff; volume.gain.value = gain;
        source.connect(filter); filter.connect(volume); volume.connect(master); loops.push(source); nodes.push(source, filter, volume); source.start();
        const modulation = ctx.createOscillator(), depth = ctx.createGain();
        modulation.frequency.value = cutoff === 360 ? .09 : .17; depth.gain.value = cutoff === 360 ? .014 : .008;
        modulation.connect(depth); depth.connect(volume.gain); loops.push(modulation); nodes.push(modulation, depth); modulation.start();
        if (cutoff === 1400) waterGain = volume;
      }
      return true;
    } catch { dispose(); return false; }
  }
  function silence() {
    travelled = 0;
    if (ctx && master) master.gain.setValueAtTime(0, ctx.currentTime);
    for (const [source, release] of transient) { try { source.stop(); } catch {} release(); }
    transient.clear();
  }
  function apply(unlock = false) {
    if (!ctx || dead) return;
    const current = ++generation;
    if (!requested || !foreground) silence();
    // enable's tap resumes even while its menu is closing: iOS needs that user gesture.
    const operation = unlock || (requested && foreground) ? ctx.resume() : ctx.suspend();
    void operation.then(() => {
      if (dead || !ctx || current !== generation) return;
      if (!requested || !foreground) { silence(); void ctx.suspend().catch(() => {}); }
      else master?.gain.setValueAtTime(.28, ctx.currentTime);
    }).catch(() => { if (!dead && current === generation) { requested = false; silence(); unavailable(); } });
  }
  function dispose() {
    generation++; silence();
    for (const source of loops) { try { source.stop(); } catch {} }
    for (const node of nodes) node.disconnect();
    loops.length = nodes.length = 0; foot = null; master = waterGain = null;
    const old = ctx; ctx = null; if (old) void old.close().catch(() => {});
  }
  return {
    enable(on) { if (dead) return false; requested = on; if (on && !initialise()) { requested = false; return false; } apply(on); return requested; },
    active(on) { if (foreground === on || dead) return; foreground = on; apply(); },
    step(metres, run, water) {
      if (!requested || !foreground || dead || !ctx || ctx.state !== 'running' || !master || !foot) return;
      if (waterGain) waterGain.gain.setTargetAtTime(.025 + Math.max(0, Math.min(1, water)) * .075, ctx.currentTime, .5);
      if (!Number.isFinite(metres) || metres <= 0 || metres > 1.2) { travelled = 0; return; }
      travelled += metres;
      if (travelled < (run ? 1.35 : .9)) return;
      travelled %= run ? 1.35 : .9;
      const source = ctx.createBufferSource(), envelope = ctx.createGain(), filter = ctx.createBiquadFilter(), now = ctx.currentTime;
      source.buffer = foot; source.playbackRate.value = run ? 1.15 : .9;
      filter.type = 'lowpass'; filter.frequency.value = run ? 650 : 430;
      envelope.gain.setValueAtTime(.001, now); envelope.gain.linearRampToValueAtTime(run ? .75 : .5, now + .008); envelope.gain.exponentialRampToValueAtTime(.001, now + .11);
      source.connect(filter); filter.connect(envelope); envelope.connect(master);
      let released = false;
      const release = () => { if (released) return; released = true; transient.delete(source); source.disconnect(); filter.disconnect(); envelope.disconnect(); };
      transient.set(source, release); source.onended = release;
      source.start(); source.stop(now + .13);
    },
    destroy() { if (dead) return; dead = true; requested = false; dispose(); },
  };
}

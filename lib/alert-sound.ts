"use client";

// Hangos értesítési hang Web Audio-val (nincs külön hangfájl).
// A böngészők csak felhasználói interakció (kattintás, billentyű) után engedik a hanglejátszást,
// ezért egy közös AudioContext-et használunk, amelyet az első interakció "felold".

type AudioWindow = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (ctx) return ctx;
  const AudioCtx = window.AudioContext || (window as AudioWindow).webkitAudioContext;
  if (!AudioCtx) return null;
  ctx = new AudioCtx();
  // Kompresszor + erős fő hangerő: hangos, de nem torzul szét.
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 6;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.002;
  compressor.release.value = 0.15;
  master = ctx.createGain();
  master.gain.value = 1;
  master.connect(compressor);
  compressor.connect(ctx.destination);
  return ctx;
}

/** Felhasználói interakcióból hívandó: engedélyezi a hanglejátszást ezen a lapon. */
export function unlockAlertAudio(): void {
  const c = getContext();
  if (c && c.state !== "running") void c.resume().catch(() => {});
}

export function isAlertAudioReady(): boolean {
  return !!ctx && ctx.state === "running";
}

function beep(c: AudioContext, out: GainNode, freq: number, start: number, length: number) {
  // Harang/csengettyű jellegű hang: tiszta alaphang + lágy felhangok, gyors kezdés, hosszú, szépen lecsengő farok.
  const partials: Array<[number, number]> = [[1, 0.9], [2, 0.3], [3, 0.12], [4.2, 0.05]];
  for (const [mult, level] of partials) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * mult, start);
    const dur = length / Math.sqrt(mult);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }
}

/**
 * Hangos, kellemes, de jól hallható csengő (egyszer lejátszva).
 * Visszaadja, hogy sikerült-e lejátszani (zárolt hangnál false).
 */
export async function playAlertSound(single = false): Promise<boolean> {
  const c = getContext();
  if (!c || !master) return false;
  if (c.state !== "running") {
    // Zárolt (még nem volt interakció) lapon a resume nem teljesül — ne várjunk rá a végtelenségig.
    await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
    if (!isAlertAudioReady()) return false;
  }
  const t = c.currentTime + 0.03;
  if (single) {
    beep(c, master, 1318.5, t, 0.9);
    return true;
  }
  // Emelkedő, kellemes háromhangú csengő (E5 – G#5 – B5, majd magas E6 záróhang).
  const notes: Array<[number, number, number]> = [
    [659.25, 0, 1.1],
    [830.6, 0.16, 1.1],
    [987.77, 0.32, 1.2],
    [1318.5, 0.52, 1.8],
  ];
  for (const [freq, offset, len] of notes) beep(c, master, freq, t + offset, len);
  return true;
}

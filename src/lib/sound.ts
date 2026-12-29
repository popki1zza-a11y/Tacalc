export const MONEY_RECEIVED_TEXT = 'Money received!';
export const PRO_PLAYER_TEXT = 'Wah Wah! Pro Player!';
export const LAKH_BYE_TEXT = 'Is equal to the bye.';
export const SECRET_VOICE_111 = 'नीचे गाले जाके!';
export const SECRET_VOICE_66 = 'ओए, कोटा जाना राइट पे!';
export const SPECIAL_1_PLUS_1_TEXT = 'Hi Saksham!';
export const SPECIAL_0_PLUS_1_TEXT = 'अरे सक्षम, जा से लीची, तू लीची है, तू लीची रहेगा';
export const SPECIAL_5_PLUS_1_TEXT = 'अरे ओ गौतम, जा अपनी रेड लाइट पे वरना तुझे चला दूंगा।';

export const SHERU_AUDIO_URL =
  '/assets/aistudio/vidssave.com_Sheru_Bhai_Ringtone___Arban_Tadban_Velliyan_Trilliyan__HD_Bass____Viral_Attitude_BGM_2026_128KBPS_9268e99c.mp3';

let audioCtx: AudioContext | null = null;
let sheruAudio: HTMLAudioElement | null = null;

function getSheruAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!sheruAudio) {
    sheruAudio = new Audio(SHERU_AUDIO_URL);
    sheruAudio.preload = 'auto';
  }
  return sheruAudio;
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    audioCtx = new AudioCtx({ latencyHint: 'interactive' });
  }
  return audioCtx;
}

export function unlockAudio(): void {
  const ctx = getContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume();
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
  }
  getSheruAudio();
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore blocked vibration
    }
  }
}

export function stopAllAudio(): void {
  if (sheruAudio) {
    try {
      sheruAudio.onended = null;
      sheruAudio.onerror = null;
      sheruAudio.pause();
      sheruAudio.currentTime = 0;
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function pickVoice(style: 'bollywood' | 'hype' | 'hindi'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const maleHint = (v: SpeechSynthesisVoice) =>
    /male|prabhat|hemant|rishi|daniel|david|alex|fred|mark/i.test(v.name);

  if (style === 'hindi') {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'hi-in' && maleHint(v)) ||
      voices.find((v) => v.lang.toLowerCase() === 'hi-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
      null
    );
  }

  if (style === 'bollywood') {
    return (
      voices.find((v) => v.lang.toLowerCase() === 'en-in' && maleHint(v)) ||
      voices.find((v) => v.lang.toLowerCase() === 'hi-in' && maleHint(v)) ||
      voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
      voices.find((v) => maleHint(v) && v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }

  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase() === 'hi-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    null
  );
}

function speakSequence(
  items: Array<{ text: string; style: 'bollywood' | 'hype' | 'hindi'; rate: number; pitch: number }>,
  voiceMuted: boolean,
  onDone?: () => void
): void {
  if (voiceMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.();
    return;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    items.forEach((item, idx) => {
      const utt = new SpeechSynthesisUtterance(item.text);
      const voice = pickVoice(item.style);
      if (voice) {
        utt.voice = voice;
        utt.lang = voice.lang;
      } else {
        utt.lang = item.style === 'hindi' ? 'hi-IN' : 'en-IN';
      }
      utt.rate = item.rate;
      utt.pitch = item.pitch;
      utt.volume = 1;

      if (idx === items.length - 1 && onDone) {
        utt.onend = () => onDone();
        utt.onerror = () => onDone();
      }
      synth.speak(utt);
    });
  } catch {
    onDone?.();
  }
}

/**
 * Plays the user's uploaded Sheru Bhai MP3 recording once.
 */
export function playSheruClip(
  voiceMuted: boolean,
  options?: { volume?: number; onEnded?: () => void }
): void {
  if (voiceMuted) {
    options?.onEnded?.();
    return;
  }
  const el = getSheruAudio();
  if (!el) {
    options?.onEnded?.();
    return;
  }
  try {
    el.pause();
    el.currentTime = 0;
    el.volume = options?.volume ?? 1;
    el.onended = () => options?.onEnded?.();
    el.onerror = () => options?.onEnded?.();
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => options?.onEnded?.());
    }
  } catch {
    options?.onEnded?.();
  }
}

/**
 * Tactile esports key click.
 */
export function playKeyTap(muted: boolean, isOperator = false): void {
  triggerHaptic(isOperator ? 11 : 7);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isOperator ? 420 : 280, now);
  osc.frequency.exponentialRampToValueAtTime(isOperator ? 180 : 120, now + 0.028);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.08, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.032);
}

/**
 * Cash-drop chime for > 99 ("Money received!").
 */
export function playMoneySfx(muted: boolean): void {
  triggerHaptic([24, 30, 40]);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime + 0.005;
  [880, 1174.66, 1567.98].forEach((freq, i) => {
    const t = now + i * 0.065;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  });
}

/**
 * Victory arpeggio fanfare for >= 100 ("Wah Wah! Pro Player!").
 */
export function playProFanfareSfx(muted: boolean): void {
  triggerHaptic([28, 25, 28, 25, 60]);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime + 0.005;
  const notes = [
    { f: 523.25, t: 0, d: 0.16, type: 'triangle' as OscillatorType },
    { f: 659.25, t: 0.075, d: 0.16, type: 'triangle' as OscillatorType },
    { f: 783.99, t: 0.15, d: 0.18, type: 'triangle' as OscillatorType },
    { f: 1046.5, t: 0.23, d: 0.42, type: 'sawtooth' as OscillatorType },
  ];

  notes.forEach((n) => {
    const start = now + n.t;
    const osc = ctx.createOscillator();
    osc.type = n.type;
    osc.frequency.setValueAtTime(n.f, start);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(n.type === 'sawtooth' ? 2200 : 4000, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(n.type === 'sawtooth' ? 0.14 : 0.2, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, start + n.d);
    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + n.d + 0.03);
  });
}

/**
 * Result crossed 99: dramatic "Money received!"
 */
export function triggerMoneyMilestone(voiceMuted: boolean, sfxMuted: boolean): void {
  playMoneySfx(sfxMuted);
  speakSequence(
    [{ text: MONEY_RECEIVED_TEXT, style: 'bollywood', rate: 0.88, pitch: 0.72 }],
    voiceMuted
  );
}

/**
 * Result reached 100 or above: "Wah Wah! Pro Player!"
 * (When jumping directly from <= 99, plays "Money received!" first.)
 */
export function triggerProMilestone(
  voiceMuted: boolean,
  sfxMuted: boolean,
  includeMoneyFirst: boolean
): void {
  playProFanfareSfx(sfxMuted);
  const queue: Array<{ text: string; style: 'bollywood' | 'hype' | 'hindi'; rate: number; pitch: number }> = [];
  if (includeMoneyFirst) {
    queue.push({ text: MONEY_RECEIVED_TEXT, style: 'bollywood', rate: 0.9, pitch: 0.72 });
  }
  queue.push({ text: PRO_PLAYER_TEXT, style: 'hype', rate: 1.05, pitch: 1.08 });
  speakSequence(queue, voiceMuted);
}

/**
 * Result reached ₹1,00,000: fanfare and say "Is equal to the bye."
 */
export function triggerLakhMilestone(voiceMuted: boolean, sfxMuted: boolean): void {
  playProFanfareSfx(sfxMuted);
  if (voiceMuted) return;
  speakSequence([{ text: LAKH_BYE_TEXT, style: 'bollywood', rate: 0.95, pitch: 0.92 }], voiceMuted);
}

/**
 * Special 0 + 1 = trigger: exact Hindi phrase requested by user.
 */
export function triggerZeroPlusOneVoice(voiceMuted: boolean, sfxMuted: boolean): void {
  playMoneySfx(sfxMuted);
  if (voiceMuted) return;
  speakSequence(
    [{ text: SPECIAL_0_PLUS_1_TEXT, style: 'hindi', rate: 0.98, pitch: 1.03 }],
    voiceMuted
  );
}

/**
 * Special 5 + 1 = trigger: exact Hindi phrase requested by Sheru Bhai.
 */
export function triggerFivePlusOneVoice(voiceMuted: boolean, sfxMuted: boolean): void {
  playMoneySfx(sfxMuted);
  if (voiceMuted) return;
  speakSequence(
    [{ text: SPECIAL_5_PLUS_1_TEXT, style: 'hindi', rate: 0.98, pitch: 1.0 }],
    voiceMuted
  );
}

let lastPointSpeakAt = 0;

/**
 * Announces points collected inside the 3D game (e.g., "10 पॉइंट रिसीव्ड!").
 */
export function announceGamePointReceived(
  amount: number,
  voiceMuted: boolean,
  force = false
): void {
  if (voiceMuted || !Number.isFinite(amount) || amount <= 0) return;
  const now = Date.now();
  if (!force && amount < 50 && now - lastPointSpeakAt < 1800) return;
  lastPointSpeakAt = now;
  speakSequence(
    [{ text: `${Math.floor(amount)} पॉइंट रिसीव्ड!`, style: 'hindi', rate: 1.08, pitch: 1.04 }],
    voiceMuted
  );
}

/**
 * When returning from the game to the calculator: loudly speaks the total points
 * collected during that game session (without Sheru Bhai MP3).
 */
export function announceReturnedGamePoints(
  points: number,
  voiceMuted: boolean,
  sfxMuted: boolean
): void {
  playProFanfareSfx(sfxMuted);
  if (voiceMuted || !Number.isFinite(points) || points <= 0) return;
  const text = `${Math.floor(points)} पॉइंट कलेक्ट किए! You collected ${Math.floor(points)} points!`;
  speakSequence(
    [{ text, style: 'hindi', rate: 0.98, pitch: 1.04 }],
    voiceMuted
  );
}

/**
 * Special 1 + 1 = trigger: speak "Hi Saksham!" (Sheru Bhai MP3 only plays with 1 + 1 and 0).
 */
export function triggerOnePlusOneVoice(voiceMuted: boolean, sfxMuted: boolean): void {
  playMoneySfx(sfxMuted);
  if (voiceMuted) return;
  speakSequence(
    [{ text: SPECIAL_1_PLUS_1_TEXT, style: 'hindi', rate: 0.98, pitch: 1.02 }],
    voiceMuted
  );
}

/**
 * Hidden voice combos (111= and 66).
 */
export function triggerSecretVoice(text: string, voiceMuted: boolean, sfxMuted: boolean): void {
  triggerHaptic([18, 22, 34]);
  if (!sfxMuted) {
    const ctx = getContext();
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime + 0.005;
      [660, 880, 1320].forEach((freq, i) => {
        const t = now + i * 0.05;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.14, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.18);
      });
    }
  }
  speakSequence([{ text, style: 'hindi', rate: 1.0, pitch: 1.05 }], voiceMuted);
}

/**
 * Coin collection sound scaled by reward value.
 */
export function playCoinSfx(muted: boolean, amount: number): void {
  triggerHaptic(amount >= 100 ? [18, 22, 30] : 8);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime + 0.002;
  if (amount >= 100) {
    const base = amount >= 200 ? 783.99 : amount >= 120 ? 698.46 : 587.33;
    [base, base * 1.25, base * 1.5, base * 2].forEach((freq, i) => {
      const t = now + i * 0.048;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
    return;
  }

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1046.5, now);
  osc.frequency.setValueAtTime(1567.98, now + 0.05);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.14, now + 0.005);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.18);
}

/**
 * Plays golden reward chime for the +200 point game arrow button (without Sheru Bhai MP3).
 */
export function playSecretRewardSfx(sfxMuted: boolean, _voiceMuted: boolean): void {
  triggerHaptic([35, 25, 35, 25, 70]);
  if (!sfxMuted) {
    playCoinSfx(false, 200);
  }
}

export function playJumpSfx(muted: boolean): void {
  triggerHaptic(10);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(210, now);
  osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.11, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.18);
}

export function playSlideSfx(muted: boolean): void {
  triggerHaptic(10);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(320, now);
  osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.11, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.16);
}

export function playCrashSfx(muted: boolean): void {
  triggerHaptic([45, 30, 80]);
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.34);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(600, now);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.24, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
  osc.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.4);
}

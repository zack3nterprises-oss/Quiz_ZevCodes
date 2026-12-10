"use client";

export type BgmMode = "none" | "waiting" | "question";

const MUTE_STORAGE_KEY = "zev_quiz_muted";

/**
 * Lightweight, zero-asset Web Audio API music & sound effects engine for Zev++ Quiz.
 * Generates upbeat Waiting Room BGM, per-question energetic quiz grooves (4 themes),
 * countdown ticks, join chimes, submit pops, reveal chords, and victory fanfare.
 */
class QuizSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmTimer: number | null = null;
  private currentMode: BgmMode = "none";
  private currentQuestionIndex = 0;
  private step = 0;
  private muted = false;
  private initializedFromStorage = false;

  private ensureStorageLoaded() {
    if (this.initializedFromStorage || typeof window === "undefined") return;
    this.initializedFromStorage = true;
    try {
      this.muted = window.sessionStorage.getItem(MUTE_STORAGE_KEY) === "1";
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    this.ensureStorageLoaded();
    return this.muted;
  }

  public setMuted(nextMuted: boolean): void {
    this.ensureStorageLoaded();
    this.muted = nextMuted;
    try {
      window.sessionStorage.setItem(MUTE_STORAGE_KEY, nextMuted ? "1" : "0");
    } catch {
      // Ignore storage errors
    }

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        nextMuted ? 0 : 0.35,
        this.ctx.currentTime,
        0.04
      );
    }

    if (nextMuted) {
      this.stopBgmLoop();
    } else if (this.currentMode !== "none") {
      this.unlock();
      this.startBgmLoop();
    }
  }

  public unlock(): boolean {
    if (typeof window === "undefined") return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted() ? 0 : 0.35;
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx.state === "running";
  }

  private playTone(
    freq: number,
    durationSec: number,
    options: {
      type?: OscillatorType;
      gain?: number;
      delaySec?: number;
      endFreq?: number;
    } = {}
  ) {
    if (this.isMuted()) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== "running") return;

    const now = this.ctx.currentTime + (options.delaySec ?? 0);
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = options.type ?? "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (options.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFreq),
        now + durationSec
      );
    }

    const peak = options.gain ?? 0.16;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public setBgm(mode: BgmMode, questionIndex = 0) {
    const modeChanged =
      this.currentMode !== mode ||
      (mode === "question" && this.currentQuestionIndex !== questionIndex);

    this.currentMode = mode;
    this.currentQuestionIndex = questionIndex;

    if (mode === "none" || this.isMuted()) {
      this.stopBgmLoop();
      return;
    }

    if (modeChanged || this.bgmTimer === null) {
      this.step = 0;
      this.stopBgmLoop();
      this.startBgmLoop();
    }
  }

  private stopBgmLoop() {
    if (this.bgmTimer !== null && typeof window !== "undefined") {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private startBgmLoop() {
    if (typeof window === "undefined" || this.isMuted()) return;
    if (this.currentMode === "none") return;

    if (this.currentMode === "waiting") {
      // Chill warm arpeggio loop (~110 BPM eighth notes = 270ms)
      const lobbyNotes = [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 392.0];
      const tick = () => {
        if (this.isMuted() || this.currentMode !== "waiting") return;
        const note = lobbyNotes[this.step % lobbyNotes.length];
        this.playTone(note, 0.24, { type: "sine", gain: 0.08 });
        if (this.step % 4 === 0) {
          this.playTone(130.81, 0.45, { type: "triangle", gain: 0.07 });
        }
        this.step += 1;
      };
      tick();
      this.bgmTimer = window.setInterval(tick, 280);
      return;
    }

    // 4 distinct upbeat quiz-show themes so each question sounds fresh
    const themes = [
      {
        bass: [130.81, 130.81, 155.56, 174.61],
        lead: [261.63, 311.13, 392.0, 466.16, 523.25, 466.16, 392.0, 311.13],
        intervalMs: 185,
      },
      {
        bass: [146.83, 146.83, 174.61, 196.0],
        lead: [293.66, 349.23, 440.0, 523.25, 587.33, 523.25, 440.0, 349.23],
        intervalMs: 175,
      },
      {
        bass: [164.81, 164.81, 196.0, 220.0],
        lead: [329.63, 392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 392.0],
        intervalMs: 180,
      },
      {
        bass: [174.61, 174.61, 207.65, 233.08],
        lead: [349.23, 415.3, 523.25, 622.25, 698.46, 622.25, 523.25, 415.3],
        intervalMs: 170,
      },
    ];

    const theme = themes[Math.abs(this.currentQuestionIndex) % themes.length];
    const tick = () => {
      if (this.isMuted() || this.currentMode !== "question") return;
      const idx = this.step % 8;
      // Energetic lead pulse
      this.playTone(theme.lead[idx], 0.14, { type: "triangle", gain: 0.085 });
      // Punchy bass on beats 0, 2, 4, 6
      if (idx % 2 === 0) {
        const bassFreq = theme.bass[(idx / 2) % theme.bass.length];
        this.playTone(bassFreq, 0.16, { type: "sawtooth", gain: 0.045 });
      }
      this.step += 1;
    };
    tick();
    this.bgmTimer = window.setInterval(tick, theme.intervalMs);
  }

  public playJoinChime() {
    this.playTone(523.25, 0.12, { type: "sine", gain: 0.14 });
    this.playTone(659.25, 0.18, { type: "sine", gain: 0.14, delaySec: 0.08 });
  }

  public playQuestionStart() {
    this.playTone(392.0, 0.11, { type: "triangle", gain: 0.16 });
    this.playTone(523.25, 0.12, { type: "triangle", gain: 0.16, delaySec: 0.08 });
    this.playTone(659.25, 0.22, { type: "triangle", gain: 0.18, delaySec: 0.16 });
  }

  public playSubmitPop() {
    this.playTone(587.33, 0.09, { type: "sine", gain: 0.16 });
    this.playTone(880.0, 0.15, { type: "sine", gain: 0.14, delaySec: 0.06 });
  }

  public playCountdownTick() {
    this.playTone(987.77, 0.05, { type: "square", gain: 0.05 });
  }

  public playRevealResult(isCorrect: boolean | null) {
    if (isCorrect === true) {
      this.playTone(523.25, 0.14, { type: "triangle", gain: 0.18 });
      this.playTone(659.25, 0.14, { type: "triangle", gain: 0.18, delaySec: 0.08 });
      this.playTone(783.99, 0.26, { type: "triangle", gain: 0.2, delaySec: 0.16 });
    } else if (isCorrect === false) {
      this.playTone(246.94, 0.18, { type: "sawtooth", gain: 0.09 });
      this.playTone(196.0, 0.26, { type: "sawtooth", gain: 0.09, delaySec: 0.12 });
    } else {
      // Neutral teacher reveal chime
      this.playTone(440.0, 0.14, { type: "sine", gain: 0.15 });
      this.playTone(587.33, 0.22, { type: "sine", gain: 0.15, delaySec: 0.09 });
    }
  }

  public playVictoryFanfare() {
    this.playTone(523.25, 0.14, { type: "triangle", gain: 0.18 });
    this.playTone(659.25, 0.14, { type: "triangle", gain: 0.18, delaySec: 0.1 });
    this.playTone(783.99, 0.14, { type: "triangle", gain: 0.18, delaySec: 0.2 });
    this.playTone(1046.5, 0.42, { type: "triangle", gain: 0.22, delaySec: 0.3 });
  }
}

export const quizSoundEngine = new QuizSoundEngine();

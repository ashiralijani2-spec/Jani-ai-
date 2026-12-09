class WebSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(val: boolean) {
    this.enabled = val;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + durationSec * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playWakeChime() {
    this.playTone(520, 780, 0.09, 'sawtooth', 0.14, 0);
    this.playTone(980, 1320, 0.12, 'triangle', 0.16, 0.08);
  }

  playClickTick() {
    this.playTone(1350, 620, 0.032, 'square', 0.08, 0);
  }

  playScanSweep() {
    this.playTone(340, 1480, 0.18, 'sawtooth', 0.1, 0);
    this.playTone(1480, 640, 0.09, 'triangle', 0.08, 0.17);
  }

  playCommandConfirm() {
    this.playTone(660, 680, 0.06, 'triangle', 0.12, 0);
    this.playTone(990, 1180, 0.1, 'sawtooth', 0.11, 0.06);
  }

  playAlertTone() {
    this.playTone(420, 260, 0.1, 'sawtooth', 0.15, 0);
    this.playTone(420, 220, 0.12, 'sawtooth', 0.15, 0.12);
  }
}

export const webSoundEngine = new WebSoundEngine();

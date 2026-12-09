"use strict";

/* ============================================================================
 * PROJECT G1593: GONDOLA THEODOLITE
 * Object-Oriented HTML5 Canvas Strategy Puzzle Game
 * Classes:
 *   AudioManager, WindSystem, CableSystem, Gondola, Theodolite,
 *   MirrorPanel, MirrorSwitch, TargetEndpoint, LaserBeam, LaserSystem,
 *   PlayerController, LevelManager, HUD, GameManager
 * ============================================================================ */

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
const SAVE_STORAGE_KEY = "g1593_gondola_theodolite_save_v1";

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

function normalizeDeg360(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

function normalizeDeg180(deg) {
  let d = normalizeDeg360(deg);
  if (d > 180) d -= 360;
  return d;
}

function shortestAngleDiff(current, target) {
  return normalizeDeg180(target - current);
}

/* ============================================================================
 * 1. AudioManager
 * Synthesizes procedural SFX & ambient alpine wind/pad with mute/volume controls
 * ============================================================================ */
class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.muted = false;
    this.masterVol = 0.75;
    this.sfxVol = 0.85;
    this.ambientVol = 0.55;
    this.initialized = false;
    this.lastTickTime = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this._setupAmbientWind();
      this._applyVolumes();
      this.initialized = true;
    } catch (_) {
      this.initialized = false;
    }
  }

  _setupAmbientWind() {
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 1.8;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.08;

    noise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientGain);
    noise.start();

    // Subtle harmonic mountain drone
    const osc = this.ctx.createOscillator();
    const droneGain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 110;
    droneGain.gain.value = 0.028;
    osc.connect(droneGain);
    droneGain.connect(this.ambientGain);
    osc.start();
  }

  _applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.03);
    this.ambientGain.gain.setTargetAtTime(this.ambientVol, now, 0.05);
  }

  setMuted(muted) {
    this.muted = muted;
    this._applyVolumes();
  }

  setVolumes({ master, sfx, ambient }) {
    if (typeof master === "number") this.masterVol = clamp(master, 0, 1);
    if (typeof sfx === "number") this.sfxVol = clamp(sfx, 0, 1);
    if (typeof ambient === "number") this.ambientVol = clamp(ambient, 0, 1);
    this._applyVolumes();
  }

  updateWindAudio(strength) {
    if (!this.initialized || !this.windFilter || !this.windGain) return;
    const now = this.ctx.currentTime;
    const targetFreq = 240 + strength * 680;
    const targetGain = 0.04 + strength * 0.22;
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.15);
    this.windGain.gain.setTargetAtTime(targetGain, now, 0.15);
  }

  _playTone(freq, duration, type = "sine", gainVal = 0.2, freqEnd = null) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.init();
    this._playTone(760, 0.055, "triangle", 0.16, 480);
  }

  playTheodoliteMove() {
    const now = performance.now();
    if (now - this.lastTickTime < 75) return;
    this.lastTickTime = now;
    this._playTone(420, 0.028, "square", 0.045, 360);
  }

  playSwitch() {
    this.init();
    this._playTone(260, 0.06, "sawtooth", 0.16, 180);
    setTimeout(() => this._playTone(620, 0.08, "triangle", 0.18, 840), 40);
  }

  playMirrorRotate() {
    this._playTone(240, 0.2, "sine", 0.13, 390);
  }

  playLaserFire() {
    this._playTone(540, 0.14, "sawtooth", 0.14, 880);
  }

  playTargetLock() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      setTimeout(() => this._playTone(f, 0.18, "triangle", 0.18), idx * 65);
    });
  }

  playError() {
    this._playTone(210, 0.16, "sawtooth", 0.16, 140);
  }

  playCableCreak() {
    this._playTone(135, 0.25, "triangle", 0.08, 98);
  }

  playLevelComplete() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
      setTimeout(() => this._playTone(f, 0.28, "triangle", 0.2), idx * 85);
    });
  }

  playGameOver() {
    [392.0, 349.23, 311.13, 246.94].forEach((f, idx) => {
      setTimeout(() => this._playTone(f, 0.28, "sawtooth", 0.15), idx * 120);
    });
  }
}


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

/* ============================================================================
 * 2. WindSystem
 * Simulates crosswinds, reversing gusts, calm lock windows, and atmospheric particles
 * ============================================================================ */
class WindSystem {
  constructor(config = {}) {
    this.baseStrength = config.baseStrength ?? 0;
    this.gustAmplitude = config.gustAmplitude ?? 0;
    this.gustSpeed = config.gustSpeed ?? 0.75;
    this.canReverse = config.canReverse ?? false;
    this.stormy = config.stormy ?? false;

    this.time = 0;
    this.direction = config.direction ?? 1; // +1 right, -1 left
    this.strength = this.baseStrength; // 0 .. 1
    this.speedMs = 0;
    this.particles = [];
    this.lightningAlpha = 0;
    this.nextLightning = 4.5;

    for (let i = 0; i < 48; i++) {
      this.particles.push(this._makeParticle(true));
    }
  }

  _makeParticle(randomX = false) {
    return {
      x: randomX ? Math.random() * LOGICAL_WIDTH : this.direction > 0 ? -40 : LOGICAL_WIDTH + 40,
      y: 70 + Math.random() * (LOGICAL_HEIGHT - 160),
      len: 18 + Math.random() * 44,
      speed: 90 + Math.random() * 240,
      alpha: 0.08 + Math.random() * 0.22,
      vy: (Math.random() - 0.5) * 18
    };
  }

  update(dt) {
    this.time += dt;
    if (this.baseStrength === 0 && this.gustAmplitude === 0) {
      this.strength = 0;
      this.speedMs = 0;
    } else {
      const wave = Math.sin(this.time * this.gustSpeed) * 0.5 + 0.5;
      const ripple = Math.sin(this.time * this.gustSpeed * 2.3 + 1.1) * 0.14;
      this.strength = clamp(this.baseStrength + this.gustAmplitude * wave + ripple * this.gustAmplitude, 0.04, 1.0);
      this.speedMs = +(this.strength * 22.5).toFixed(1);
      if (this.canReverse) {
        const dirWave = Math.sin(this.time * 0.28);
        this.direction = dirWave >= 0 ? 1 : -1;
      }
    }

    const windVel = (60 + this.strength * 560) * this.direction;
    for (const p of this.particles) {
      p.x += (windVel + p.speed * this.direction * 0.35) * dt;
      p.y += (p.vy + this.strength * 14 * Math.sin(this.time + p.x * 0.01)) * dt;
      if (this.direction > 0 && p.x > LOGICAL_WIDTH + 60) {
        Object.assign(p, this._makeParticle(false));
      } else if (this.direction < 0 && p.x < -60) {
        Object.assign(p, this._makeParticle(false));
      }
      if (p.y < 40 || p.y > LOGICAL_HEIGHT - 40) {
        p.y = 80 + Math.random() * (LOGICAL_HEIGHT - 180);
      }
    }

    if (this.stormy) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.lightningAlpha = 0.48;
        this.nextLightning = 4.0 + Math.random() * 6.5;
      }
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 1.9);
    }
  }

  isCalmWindow() {
    return this.strength < 0.42;
  }

  getCategoryLabel() {
    if (this.strength < 0.12) return "CALM";
    if (this.strength < 0.42) return "FAVORABLE";
    if (this.strength < 0.7) return "MODERATE GUST";
    return "STRONG CROSSWIND";
  }

  draw(ctx) {
    if (this.lightningAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(205, 228, 255, ${this.lightningAlpha})`;
      ctx.fillRect(-300, -100, LOGICAL_WIDTH + 600, LOGICAL_HEIGHT + 200);
      ctx.restore();
    }

    const visAlpha = 0.15 + this.strength * 0.75;
    ctx.save();
    for (const p of this.particles) {
      ctx.strokeStyle = this.stormy
        ? `rgba(195, 224, 248, ${p.alpha * visAlpha * 1.3})`
        : `rgba(225, 240, 255, ${p.alpha * visAlpha})`;
      ctx.lineWidth = this.stormy ? 1.5 : 1.15;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      const streak = p.len * (0.4 + this.strength * 1.45) * this.direction;
      ctx.lineTo(p.x + streak, p.y + (this.stormy ? 8 : 2));
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ============================================================================
 * 3. CableSystem
 * Aerial tramway steel towers, catenary track cables, bullwheels & wind sway
 * ============================================================================ */
class CableSystem {
  constructor(config) {
    this.x1 = config.x1;
    this.y1 = config.y1;
    this.x2 = config.x2;
    this.y2 = config.y2;
    this.sag = config.sag ?? 34;
    this.isBackground = config.isBackground ?? false;
    this.drawTowers = config.drawTowers ?? true;
    this.swayPhase = Math.random() * Math.PI * 2;
    this.swayOffset = 0;
  }

  update(dt, windSystem) {
    const speed = 1.8 + windSystem.strength * 3.4;
    this.swayPhase += dt * speed;
    const amp = (this.isBackground ? 4 : 11) * windSystem.strength;
    this.swayOffset = Math.sin(this.swayPhase) * amp;
  }

  getPointAt(t) {
    const x = this.x1 + (this.x2 - this.x1) * t;
    const baseLineY = this.y1 + (this.y2 - this.y1) * t;
    const parabola = 4 * t * (1 - t);
    const y = baseLineY + (this.sag + this.swayOffset) * parabola;
    const dx = this.x2 - this.x1;
    const dy = (this.y2 - this.y1) + (this.sag + this.swayOffset) * 4 * (1 - 2 * t);
    const slopeAngle = Math.atan2(dy, dx);
    return { x, y, slopeAngle };
  }

  _drawTower(ctx, tx, ty) {
    const bottomY = LOGICAL_HEIGHT + 40;
    const wTop = 18;
    const wBot = 46;
    ctx.save();
    ctx.strokeStyle = this.isBackground ? "rgba(62, 86, 110, 0.55)" : "#4d667d";
    ctx.lineWidth = this.isBackground ? 1.5 : 2.6;

    // Main legs
    ctx.beginPath();
    ctx.moveTo(tx - wTop * 0.5, ty);
    ctx.lineTo(tx - wBot * 0.5, bottomY);
    ctx.moveTo(tx + wTop * 0.5, ty);
    ctx.lineTo(tx + wBot * 0.5, bottomY);
    ctx.stroke();

    // Truss cross-bracing
    ctx.lineWidth = this.isBackground ? 1 : 1.5;
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const f1 = i / steps;
      const f2 = (i + 1) / steps;
      const yA = ty + (bottomY - ty) * f1;
      const yB = ty + (bottomY - ty) * f2;
      const hwA = (wTop + (wBot - wTop) * f1) * 0.5;
      const hwB = (wTop + (wBot - wTop) * f2) * 0.5;
      ctx.beginPath();
      ctx.moveTo(tx - hwA, yA);
      ctx.lineTo(tx + hwB, yB);
      ctx.moveTo(tx + hwA, yA);
      ctx.lineTo(tx - hwB, yB);
      ctx.moveTo(tx - hwA, yA);
      ctx.lineTo(tx + hwA, yA);
      ctx.stroke();
    }

    // Crossbar & sheave bullwheel
    ctx.fillStyle = this.isBackground ? "rgba(70, 96, 122, 0.7)" : "#6e869e";
    ctx.fillRect(tx - 16, ty - 6, 32, 8);
    ctx.beginPath();
    ctx.arc(tx, ty - 2, this.isBackground ? 5 : 8, 0, Math.PI * 2);
    ctx.fillStyle = "#c99636";
    ctx.fill();
    ctx.strokeStyle = "#1d2b38";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  draw(ctx) {
    if (this.drawTowers) {
      this._drawTower(ctx, this.x1, this.y1);
      this._drawTower(ctx, this.x2, this.y2);
    }

    ctx.save();
    // Main carrier cable
    ctx.strokeStyle = this.isBackground ? "rgba(115, 146, 174, 0.45)" : "#95aec4";
    ctx.lineWidth = this.isBackground ? 1.5 : 3;
    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const pt = this.getPointAt(i / steps);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();

    // Secondary haulage cable slightly below
    if (!this.isBackground) {
      ctx.strokeStyle = "rgba(180, 206, 228, 0.45)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const pt = this.getPointAt(i / steps);
        if (i === 0) ctx.moveTo(pt.x, pt.y + 6);
        else ctx.lineTo(pt.x, pt.y + 6);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ============================================================================
 * 4. Gondola
 * Detailed suspended cable car; can be scenic background or laser-blocking obstacle
 * ============================================================================ */
class Gondola {
  constructor(cable, config = {}) {
    this.cable = cable;
    this.t = config.t ?? 0.25;
    this.speed = config.speed ?? 0.08;
    this.dir = config.dir ?? 1;
    this.tMin = config.tMin ?? 0.06;
    this.tMax = config.tMax ?? 0.94;
    this.isObstacle = config.isObstacle ?? false;
    this.scale = config.scale ?? (cable.isBackground ? 0.65 : 1.0);
    this.color = config.color ?? (this.isObstacle ? "#d66824" : "#b93d2b");
    this.swingAngle = 0;
    this.x = 0;
    this.y = 0;
    this.width = 48 * this.scale;
    this.height = 38 * this.scale;
    this._syncPosition(0);
  }

  _syncPosition(windStrength) {
    const pt = this.cable.getPointAt(this.t);
    this.anchorX = pt.x;
    this.anchorY = pt.y;
    const armLen = 30 * this.scale;
    const targetSwing = windStrength * 0.16 * Math.sin(performance.now() * 0.004 + this.t * 6);
    this.swingAngle += (targetSwing - this.swingAngle) * 0.1;
    this.x = pt.x + Math.sin(this.swingAngle) * armLen;
    this.y = pt.y + armLen + this.height * 0.5;
  }

  update(dt, windSystem) {
    this.t += this.speed * this.dir * dt;
    if (this.t >= this.tMax) {
      this.t = this.tMax;
      this.dir = -1;
    } else if (this.t <= this.tMin) {
      this.t = this.tMin;
      this.dir = 1;
    }
    this._syncPosition(windSystem.strength);
  }

  getBoundingBox() {
    return {
      x: this.x - this.width * 0.5,
      y: this.y - this.height * 0.5,
      w: this.width,
      h: this.height
    };
  }

  draw(ctx) {
    const s = this.scale;
    ctx.save();
    if (this.cable.isBackground) ctx.globalAlpha = 0.68;

    // Roller bogie on cable
    ctx.fillStyle = "#506579";
    ctx.fillRect(this.anchorX - 13 * s, this.anchorY - 5 * s, 26 * s, 8 * s);
    ctx.fillStyle = "#d9a944";
    ctx.beginPath();
    ctx.arc(this.anchorX - 7 * s, this.anchorY, 3 * s, 0, Math.PI * 2);
    ctx.arc(this.anchorX + 7 * s, this.anchorY, 3 * s, 0, Math.PI * 2);
    ctx.fill();

    // Hanger arm
    ctx.strokeStyle = "#8ea6bc";
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(this.anchorX, this.anchorY + 2 * s);
    ctx.lineTo(this.x, this.y - this.height * 0.5);
    ctx.stroke();

    // Cabin body
    ctx.translate(this.x, this.y);
    ctx.rotate(this.swingAngle * 0.6);

    const w = this.width;
    const h = this.height;
    const r = 7 * s;

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.roundRect(-w * 0.5 + 3, -h * 0.5 + 4, w, h, r);
    ctx.fill();

    // Hull gradient
    const grad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    grad.addColorStop(0, this.color);
    grad.addColorStop(1, "#5c1b12");
    ctx.fillStyle = grad;
    ctx.strokeStyle = this.isObstacle ? "#ffd166" : "#1c2733";
    ctx.lineWidth = (this.isObstacle ? 2.2 : 1.5) * s;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
    ctx.fill();
    ctx.stroke();

    // Illuminated windows
    ctx.fillStyle = "#ffe59a";
    ctx.fillRect(-w * 0.38, -h * 0.3, w * 0.32, h * 0.42);
    ctx.fillRect(w * 0.06, -h * 0.3, w * 0.32, h * 0.42);

    // Hazard stripe for obstacle gondolas
    if (this.isObstacle) {
      ctx.fillStyle = "#f7c948";
      ctx.fillRect(-w * 0.45, h * 0.22, w * 0.9, 5 * s);
      ctx.fillStyle = "#ff4d4d";
      ctx.beginPath();
      ctx.arc(0, -h * 0.5 - 3 * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ============================================================================
 * 5. Theodolite
 * Cable-sheave surveying instrument with rotation, fine-tune, sway & viaduct lock
 * ============================================================================ */
class Theodolite {
  constructor(config) {
    this.id = config.id;
    this.x = config.x;
    this.y = config.y;
    this.baseAngle = config.angle ?? 0; // degrees (-180..180)
    this.minAngle = config.minAngle ?? -85;
    this.maxAngle = config.maxAngle ?? 85;
    this.isCableMounted = config.isCableMounted ?? false;
    this.beamColor = config.beamColor ?? "#ff9c3b";

    this.swayAngle = 0;
    this.effectiveAngle = this.baseAngle;
    this.laserActive = true;
    this.locked = false;
    this.lockedAngle = null;
    this.lockedTargetId = null;
    this.onTargetReady = false;
    this.lastHitTargetId = null;
  }

  setAngle(deg) {
    if (this.locked) return;
    this.baseAngle = clamp(deg, this.minAngle, this.maxAngle);
  }

  adjustAngle(delta) {
    if (this.locked) return;
    this.baseAngle = clamp(this.baseAngle + delta, this.minAngle, this.maxAngle);
  }

  update(dt, time, windSystem) {
    if (this.locked) {
      this.swayAngle = 0;
      this.effectiveAngle = this.lockedAngle;
      return;
    }
    if (this.isCableMounted && windSystem.strength > 0.01) {
      const freq = 2.0 + windSystem.strength * 2.2;
      const maxSway = 5.4 * windSystem.strength;
      this.swayAngle =
        Math.sin(time * freq + this.x * 0.01) * maxSway +
        Math.sin(time * freq * 1.73) * (maxSway * 0.35);
    } else {
      this.swayAngle = 0;
    }
    this.effectiveAngle = this.baseAngle + this.swayAngle;
  }

  getEmitterOrigin() {
    const rad = degToRad(this.effectiveAngle);
    return {
      x: this.x + Math.cos(rad) * 26,
      y: this.y + Math.sin(rad) * 26
    };
  }

  draw(ctx, isSelected, showGuides) {
    ctx.save();

    // Concrete cliff pad or cable-sheave suspension frame
    if (this.isCableMounted) {
      ctx.strokeStyle = "#8ca5bc";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(this.x - 18, this.y - 36);
      ctx.lineTo(this.x - 18, this.y + 14);
      ctx.moveTo(this.x + 18, this.y - 36);
      ctx.lineTo(this.x + 18, this.y + 14);
      ctx.stroke();

      ctx.fillStyle = "#2b3e50";
      ctx.strokeStyle = "#6c869e";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(this.x - 24, this.y + 10, 48, 12, 4);
      ctx.fill();
      ctx.stroke();
    } else {
      // Tripod legs
      ctx.strokeStyle = "#7c94ab";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(this.x - 5, this.y + 10);
      ctx.lineTo(this.x - 20, this.y + 42);
      ctx.moveTo(this.x + 5, this.y + 10);
      ctx.lineTo(this.x + 20, this.y + 42);
      ctx.moveTo(this.x, this.y + 10);
      ctx.lineTo(this.x, this.y + 44);
      ctx.stroke();
    }

    // Selection or Locked halo
    if (isSelected || this.locked) {
      ctx.beginPath();
      ctx.arc(this.x, this.y, 33, 0, Math.PI * 2);
      ctx.strokeStyle = this.locked
        ? "rgba(52, 245, 163, 0.78)"
        : "rgba(228, 180, 79, 0.85)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Protractor degree guide arc
    if (showGuides && isSelected && !this.locked) {
      ctx.beginPath();
      ctx.arc(this.x, this.y, 48, degToRad(this.minAngle), degToRad(this.maxAngle));
      ctx.strokeStyle = "rgba(76, 212, 255, 0.25)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Azimuth yoke base
    ctx.fillStyle = "#32475c";
    ctx.strokeStyle = "#95adc2";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(this.x, this.y + 4, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating optical telescope barrel
    ctx.translate(this.x, this.y);
    ctx.rotate(degToRad(this.effectiveAngle));

    const barrelGrad = ctx.createLinearGradient(-16, -9, 26, 9);
    barrelGrad.addColorStop(0, "#9e701c");
    barrelGrad.addColorStop(0.5, "#f0c762");
    barrelGrad.addColorStop(1, "#b48124");
    ctx.fillStyle = barrelGrad;
    ctx.strokeStyle = "#261c0b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-16, -7.5, 40, 15, 3);
    ctx.fill();
    ctx.stroke();

    // Objective lens collar & laser aperture
    ctx.fillStyle = "#1d2c3b";
    ctx.fillRect(19, -9, 8, 18);
    ctx.fillStyle = this.locked ? "#34f5a3" : this.onTargetReady ? "#57ffba" : "#5ae1ff";
    ctx.beginPath();
    ctx.arc(26, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Label tag
    ctx.save();
    ctx.font = "700 11px Consolas, monospace";
    ctx.fillStyle = this.locked ? "#34f5a3" : "#e4b44f";
    ctx.textAlign = "center";
    ctx.fillText(this.id, this.x, this.y - 26);
    ctx.restore();
  }
}

/* ============================================================================
 * 6. MirrorPanel
 * Rotating reflective optical mirror panel (rotates strictly in 45-deg steps)
 * ============================================================================ */
class MirrorPanel {
  constructor(config) {
    this.id = config.id;
    this.x = config.x;
    this.y = config.y;
    this.length = config.length ?? 72;
    this.angleDeg = normalizeDeg360(config.angleDeg ?? 135); // facing normal angle
    this.displayAngle = this.angleDeg;
    this.fixed = config.fixed ?? false;
    this.hitThisFrame = false;
    this.hitPoint = null;
  }

  rotate45() {
    if (this.fixed) return;
    this.angleDeg = normalizeDeg360(this.angleDeg + 45);
  }

  update(dt) {
    const diff = shortestAngleDiff(this.displayAngle, this.angleDeg);
    if (Math.abs(diff) < 0.25) {
      this.displayAngle = this.angleDeg;
    } else {
      this.displayAngle = normalizeDeg360(this.displayAngle + diff * Math.min(1, dt * 14));
    }
    this.hitThisFrame = false;
    this.hitPoint = null;
  }

  getNormal() {
    const rad = degToRad(this.displayAngle);
    return { x: Math.cos(rad), y: Math.sin(rad) };
  }

  getSegment() {
    const n = this.getNormal();
    const tx = -n.y;
    const ty = n.x;
    const half = this.length * 0.5;
    return {
      x1: this.x - tx * half,
      y1: this.y - ty * half,
      x2: this.x + tx * half,
      y2: this.y + ty * half,
      nx: n.x,
      ny: n.y
    };
  }

  draw(ctx, isSelected) {
    ctx.save();
    ctx.translate(this.x, this.y);

    // Outer gimbal frame
    ctx.beginPath();
    ctx.arc(0, 0, this.length * 0.56, 0, Math.PI * 2);
    ctx.strokeStyle = isSelected ? "rgba(228, 180, 79, 0.85)" : "rgba(116, 148, 178, 0.32)";
    ctx.lineWidth = isSelected ? 2.2 : 1.3;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rotate to normal direction
    ctx.rotate(degToRad(this.displayAngle));

    const half = this.length * 0.5;

    // Insulated dark steel backplate (non-reflective side, negative local X)
    ctx.fillStyle = "#263544";
    ctx.strokeStyle = "#5c738a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-7, -half, 7, this.length, 2);
    ctx.fill();
    ctx.stroke();

    // Beveled reflective glass front face (positive local X)
    const mirrorGrad = ctx.createLinearGradient(0, -half, 5, half);
    mirrorGrad.addColorStop(0, "#d9fbff");
    mirrorGrad.addColorStop(0.5, "#6ae3ff");
    mirrorGrad.addColorStop(1, "#bff7ff");
    ctx.fillStyle = mirrorGrad;
    ctx.fillRect(0, -half + 2, 5, this.length - 4);

    // Facing normal indicator arrow
    ctx.strokeStyle = this.hitThisFrame ? "#34f5a3" : "rgba(140, 232, 255, 0.72)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(18, 0);
    ctx.lineTo(13, -4);
    ctx.moveTo(18, 0);
    ctx.lineTo(13, 4);
    ctx.stroke();

    ctx.restore();

    // Hit flare
    if (this.hitThisFrame && this.hitPoint) {
      ctx.save();
      const g = ctx.createRadialGradient(
        this.hitPoint.x,
        this.hitPoint.y,
        1,
        this.hitPoint.x,
        this.hitPoint.y,
        18
      );
      g.addColorStop(0, "rgba(255, 255, 255, 0.95)");
      g.addColorStop(0.45, "rgba(80, 240, 255, 0.55)");
      g.addColorStop(1, "rgba(80, 240, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(this.hitPoint.x, this.hitPoint.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Angle & ID badge
    ctx.save();
    ctx.font = "700 11px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(10, 20, 32, 0.85)";
    ctx.beginPath();
    ctx.roundRect(this.x - 32, this.y - this.length * 0.5 - 24, 64, 17, 5);
    ctx.fill();
    ctx.fillStyle = this.fixed ? "#9cb3c9" : "#4cd4ff";
    ctx.fillText(`${this.id} ${Math.round(this.angleDeg)}°`, this.x, this.y - this.length * 0.5 - 12);
    ctx.restore();
  }
}

/* ============================================================================
 * 7. MirrorSwitch
 * Mechanical switch connected to a MirrorPanel; rotates mirror by 45 degrees
 * ============================================================================ */
class MirrorSwitch {
  constructor(config, mirror) {
    this.id = config.id;
    this.x = config.x;
    this.y = config.y;
    this.mirror = mirror;
    this.toggled = false;
    this.pulse = 0;
  }

  activate() {
    this.toggled = !this.toggled;
    this.pulse = 1;
    this.mirror.rotate45();
  }

  update(dt) {
    this.pulse = Math.max(0, this.pulse - dt * 3);
  }

  containsPoint(px, py) {
    return Math.hypot(px - this.x, py - this.y) <= 22;
  }

  draw(ctx, isSelected) {
    ctx.save();
    // Power conduit connecting switch to its mirror
    ctx.strokeStyle = this.pulse > 0 ? "#34f5a3" : "rgba(228, 180, 79, 0.42)";
    ctx.lineWidth = this.pulse > 0 ? 3 : 1.8;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.mirror.x, this.mirror.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Switch box
    ctx.translate(this.x, this.y);
    ctx.fillStyle = "#18293b";
    ctx.strokeStyle = isSelected ? "#f6d584" : "#7e9bb6";
    ctx.lineWidth = isSelected ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.roundRect(-16, -14, 32, 28, 6);
    ctx.fill();
    ctx.stroke();

    // Lever arm
    ctx.strokeStyle = "#e4b44f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(this.toggled ? 8 : -8, -8);
    ctx.stroke();

    ctx.fillStyle = this.pulse > 0 ? "#34f5a3" : "#ffae3d";
    ctx.beginPath();
    ctx.arc(this.toggled ? 8 : -8, -8, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.font = "700 10px Consolas, monospace";
    ctx.fillStyle = "#dce8f5";
    ctx.textAlign = "center";
    ctx.fillText(this.id, 0, 24);
    ctx.restore();
  }
}

/* ============================================================================
 * 8. TargetEndpoint
 * Laser receiver beacon or pass-through optical relay gate
 * ============================================================================ */
class TargetEndpoint {
  constructor(config) {
    this.id = config.id;
    this.x = config.x;
    this.y = config.y;
    this.radius = config.radius ?? 22;
    this.isRelayGate = config.isRelayGate ?? false;
    this.lit = false;
    this.locked = false;
    this.litByTheoId = null;
    this.pulseTime = 0;
  }

  resetFrame() {
    this.lit = false;
    this.litByTheoId = null;
  }

  update(dt) {
    this.pulseTime += dt;
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);

    const active = this.lit || this.locked;
    const glowColor = this.locked
      ? "rgba(52, 245, 163, 0.55)"
      : this.lit
      ? "rgba(80, 255, 175, 0.42)"
      : "rgba(255, 92, 92, 0.24)";

    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, this.radius * 1.9);
    grad.addColorStop(0, glowColor);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Outer steel ring
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.isRelayGate ? "rgba(12, 28, 42, 0.45)" : "#152536";
    ctx.fill();
    ctx.strokeStyle = this.locked ? "#34f5a3" : this.lit ? "#63ffba" : "#ff6b6b";
    ctx.lineWidth = this.locked ? 3.5 : 2.5;
    ctx.stroke();

    // Inner core
    ctx.beginPath();
    ctx.arc(0, 0, this.radius * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = this.locked ? "#34f5a3" : this.lit ? "#8effcb" : "#4a242c";
    ctx.fill();

    // Pulse ring when ready to lock
    if (this.lit && !this.locked) {
      const pulseR = this.radius + 4 + ((this.pulseTime * 22) % 14);
      ctx.beginPath();
      ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(52, 245, 163, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.font = "700 11px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = active ? "#34f5a3" : "#ff9b9b";
    ctx.fillText(this.isRelayGate ? `${this.id} (RELAY)` : this.id, 0, -this.radius - 9);
    ctx.restore();
  }
}

/* ============================================================================
 * 9. LaserBeam & 10. LaserSystem
 * Exact 2D ray-tracing across mirrors, obstacles, obstacle gondolas & targets
 * ============================================================================ */
class LaserBeam {
  constructor(theoId, segments, hitTargetId, locked, isCleanOnTarget) {
    this.theoId = theoId;
    this.segments = segments; // Array of {x1, y1, x2, y2}
    this.hitTargetId = hitTargetId;
    this.locked = locked;
    this.isCleanOnTarget = isCleanOnTarget;
    this.endSparks = null;
  }

  draw(ctx, time) {
    if (!this.segments.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const mainColor = this.locked
      ? "#34f5a3"
      : this.isCleanOnTarget
      ? "#4dffb0"
      : "#ff783d";

    const bloomColor = this.locked
      ? "rgba(52, 245, 163, 0.34)"
      : this.isCleanOnTarget
      ? "rgba(77, 255, 176, 0.28)"
      : "rgba(255, 110, 50, 0.26)";

    // Pass 1: Atmospheric outer bloom
    ctx.strokeStyle = bloomColor;
    ctx.lineWidth = this.locked ? 13 : 10;
    ctx.beginPath();
    for (const seg of this.segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Pass 2: Colored core
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = this.locked ? 4.4 : 3.2;
    ctx.stroke();

    // Pass 3: White-hot center core
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = this.locked ? 1.8 : 1.25;
    ctx.stroke();

    // Animated directional viaduct pulses
    ctx.strokeStyle = this.locked ? "#d8ffef" : "#ffe0b2";
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 22]);
    ctx.lineDashOffset = -time * (this.locked ? 95 : 65);
    ctx.stroke();
    ctx.setLineDash([]);

    // End impact spark
    if (this.endSparks) {
      const { x, y } = this.endSparks;
      ctx.fillStyle = this.isCleanOnTarget ? "#7effc6" : "#ffae4d";
      for (let i = 0; i < 4; i++) {
        const a = time * 8 + i * 1.57;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

class LaserSystem {
  constructor() {
    this.beams = [];
    this.maxBounces = 12;
  }

  _raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-7) return null;
    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t > 0.5 && u >= 0 && u <= 1) {
      return { t, x: ox + dx * t, y: oy + dy * t };
    }
    return null;
  }

  _rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t1 = (-b - sqrtD) * 0.5;
    const t2 = (-b + sqrtD) * 0.5;
    const t = t1 > 0.5 ? t1 : t2 > 0.5 ? t2 : -1;
    if (t <= 0.5) return null;
    return { t, x: ox + dx * t, y: oy + dy * t };
  }

  _rayRectIntersect(ox, oy, dx, dy, rect) {
    const edges = [
      [rect.x, rect.y, rect.x + rect.w, rect.y],
      [rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + rect.h],
      [rect.x + rect.w, rect.y + rect.h, rect.x, rect.y + rect.h],
      [rect.x, rect.y + rect.h, rect.x, rect.y]
    ];
    let best = null;
    for (const [x1, y1, x2, y2] of edges) {
      const hit = this._raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2);
      if (hit && (!best || hit.t < best.t)) {
        best = hit;
      }
    }
    return best;
  }

  traceAll(theodolites, mirrors, targets, obstacles, obstacleGondolas) {
    this.beams = [];
    for (const t of targets) {
      t.resetFrame();
    }

    for (const theo of theodolites) {
      theo.onTargetReady = false;
      theo.lastHitTargetId = null;

      if (!theo.laserActive) continue;

      let origin = theo.getEmitterOrigin();
      let rad = degToRad(theo.effectiveAngle);
      let dx = Math.cos(rad);
      let dy = Math.sin(rad);

      const segments = [];
      let hitTargetId = null;
      let isCleanOnTarget = false;
      let endSparks = null;

      for (let bounce = 0; bounce <= this.maxBounces; bounce++) {
        let best = null;

        // 1. Check mirrors
        for (const m of mirrors) {
          const seg = m.getSegment();
          const hit = this._raySegmentIntersect(origin.x, origin.y, dx, dy, seg.x1, seg.y1, seg.x2, seg.y2);
          if (hit && (!best || hit.t < best.t)) {
            best = { type: "mirror", t: hit.t, x: hit.x, y: hit.y, mirror: m, seg };
          }
        }

        // 2. Check non-relay targets
        for (const tgt of targets) {
          if (tgt.isRelayGate) continue;
          const hit = this._rayCircleIntersect(origin.x, origin.y, dx, dy, tgt.x, tgt.y, tgt.radius);
          if (hit && (!best || hit.t < best.t)) {
            best = { type: "target", t: hit.t, x: hit.x, y: hit.y, target: tgt };
          }
        }

        // 3. Check rock/cliff obstacles
        for (const obs of obstacles) {
          const hit = this._rayRectIntersect(origin.x, origin.y, dx, dy, obs);
          if (hit && (!best || hit.t < best.t)) {
            best = { type: "obstacle", t: hit.t, x: hit.x, y: hit.y };
          }
        }

        // 4. Check foreground obstacle gondolas
        for (const g of obstacleGondolas) {
          const hit = this._rayRectIntersect(origin.x, origin.y, dx, dy, g.getBoundingBox());
          if (hit && (!best || hit.t < best.t)) {
            best = { type: "gondola", t: hit.t, x: hit.x, y: hit.y };
          }
        }

        const segEndX = best ? best.x : origin.x + dx * 1800;
        const segEndY = best ? best.y : origin.y + dy * 1800;

        // Check pass-through relay gates along this segment
        for (const tgt of targets) {
          if (!tgt.isRelayGate) continue;
          const relayHit = this._rayCircleIntersect(origin.x, origin.y, dx, dy, tgt.x, tgt.y, tgt.radius);
          if (relayHit && (!best || relayHit.t < best.t)) {
            tgt.lit = true;
            tgt.litByTheoId = theo.id;
          }
        }

        segments.push({ x1: origin.x, y1: origin.y, x2: segEndX, y2: segEndY });

        if (!best) break;

        if (best.type === "target") {
          best.target.lit = true;
          best.target.litByTheoId = theo.id;
          hitTargetId = best.target.id;
          isCleanOnTarget = true;
          theo.onTargetReady = true;
          theo.lastHitTargetId = best.target.id;
          endSparks = { x: best.x, y: best.y };
          break;
        }

        if (best.type === "obstacle" || best.type === "gondola") {
          endSparks = { x: best.x, y: best.y };
          break;
        }

        if (best.type === "mirror") {
          best.mirror.hitThisFrame = true;
          best.mirror.hitPoint = { x: best.x, y: best.y };
          const dot = dx * best.seg.nx + dy * best.seg.ny;
          if (dot >= -0.02) {
            // Hit insulated backplate
            endSparks = { x: best.x, y: best.y };
            break;
          }
          const rx = dx - 2 * dot * best.seg.nx;
          const ry = dy - 2 * dot * best.seg.ny;
          const rLen = Math.hypot(rx, ry) || 1;
          dx = rx / rLen;
          dy = ry / rLen;
          origin = { x: best.x + dx * 0.8, y: best.y + dy * 0.8 };
        }
      }

      const beam = new LaserBeam(theo.id, segments, hitTargetId, theo.locked, isCleanOnTarget);
      beam.endSparks = endSparks;
      this.beams.push(beam);
    }
  }

  draw(ctx, time) {
    for (const b of this.beams) {
      b.draw(ctx, time);
    }
  }
}

/* ============================================================================
 * 11. PlayerController
 * Handles keyboard & mouse input mapped into logical canvas coordinates
 * ============================================================================ */
class PlayerController {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.dragging = false;
    this._bindEvents();
  }

  _toLogicalCoords(clientX, clientY) {
    const rect = this.game.canvas.getBoundingClientRect();
    const scaleX = this.game.canvas.width / rect.width;
    const scaleY = this.game.canvas.height / rect.height;
    const px = (clientX - rect.left) * scaleX;
    const py = (clientY - rect.top) * scaleY;
    const vt = this.game.viewTransform;
    return {
      x: (px - vt.offsetX) / vt.scale,
      y: (py - vt.offsetY) / vt.scale
    };
  }

  _bindEvents() {
    window.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        if (this.game.state === "playing") e.preventDefault();
      }
      this.keys.add(e.code);
      this.game.handleKeyDown(e.code);
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    this.game.canvas.addEventListener("mousedown", (e) => {
      if (this.game.state !== "playing") return;
      const pt = this._toLogicalCoords(e.clientX, e.clientY);
      const consumed = this.game.handleCanvasClick(pt.x, pt.y);
      if (!consumed) {
        this.dragging = true;
        this.game.aimSelectedToward(pt.x, pt.y);
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (!this.dragging || this.game.state !== "playing") return;
      const pt = this._toLogicalCoords(e.clientX, e.clientY);
      this.game.aimSelectedToward(pt.x, pt.y);
    });

    window.addEventListener("mouseup", () => {
      this.dragging = false;
    });
  }

  update(dt) {
    if (this.game.state !== "playing") return;
    const theo = this.game.getSelectedTheodolite();
    if (!theo || theo.locked) return;

    let delta = 0;
    const coarseSpeed = 24;
    const fineSpeed = 4.2;

    if (this.keys.has("ArrowUp") || this.keys.has("ArrowLeft")) delta -= coarseSpeed * dt;
    if (this.keys.has("ArrowDown") || this.keys.has("ArrowRight")) delta += coarseSpeed * dt;
    if (this.keys.has("KeyA")) delta -= fineSpeed * dt;
    if (this.keys.has("KeyD")) delta += fineSpeed * dt;

    if (delta !== 0) {
      theo.adjustAngle(delta);
      this.game.audio.playTheodoliteMove();
    }
  }
}

/* ============================================================================
 * 12. LevelManager
 * Defines all 10 playable levels & handles localStorage campaign persistence
 * ============================================================================ */
class LevelManager {
  constructor() {
    this.levels = this._buildLevels();
    this.progress = this._loadProgress();
  }

  _defaultProgress() {
    return {
      unlockedUpTo: 1,
      results: {} // levelNum -> { stars, score, bestTime }
    };
  }

  _loadProgress() {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return this._defaultProgress();
      const parsed = JSON.parse(raw);
      return {
        unlockedUpTo: clamp(parsed.unlockedUpTo || 1, 1, 10),
        results: parsed.results || {}
      };
    } catch (_) {
      return this._defaultProgress();
    }
  }

  saveProgress() {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.progress));
    } catch (_) {}
  }

  resetProgress() {
    this.progress = this._defaultProgress();
    this.saveProgress();
  }

  recordCompletion(levelNum, stars, score, elapsedTime) {
    const prev = this.progress.results[levelNum];
    this.progress.results[levelNum] = {
      stars: Math.max(stars, prev?.stars || 0),
      score: Math.max(score, prev?.score || 0),
      bestTime: prev ? Math.min(elapsedTime, prev.bestTime) : elapsedTime
    };
    if (levelNum >= this.progress.unlockedUpTo && levelNum < 10) {
      this.progress.unlockedUpTo = levelNum + 1;
    }
    this.saveProgress();
  }

  getLevel(num) {
    return this.levels.find((l) => l.num === num) || this.levels[0];
  }

  _buildLevels() {
    return [
      // LEVEL 1 – THE FIRST SIGHT
      {
        num: 1,
        name: "THE FIRST SIGHT",
        difficulty: "Easy",
        palette: { skyTop: "#132946", skyMid: "#2c5b84", skyBot: "#d99e6e", sunX: 980, sunY: 165, ridgeFar: "#1e3752", ridgeNear: "#102133" },
        wind: { baseStrength: 0, gustAmplitude: 0, direction: 1 },
        timeLimit: 0,
        toleranceDeg: 4.5,
        hint: "Drag mouse or use ↑/↓ (A/D fine) to aim T1 at Mirror M1, then press SPACE to lock the viaduct.",
        cables: [
          { x1: 180, y1: 165, x2: 1120, y2: 155, sag: 40, isBackground: true, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 0, t: 0.3, speed: 0.04, dir: 1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 210, y: 460, angle: -22, minAngle: -75, maxAngle: 75, isCableMounted: false }
        ],
        mirrors: [
          { id: "M1", x: 660, y: 460, angleDeg: 225, fixed: true }
        ],
        switches: [],
        targets: [
          { id: "G1", x: 660, y: 175 }
        ],
        obstacles: [
          { x: 400, y: 95, w: 120, h: 255, label: "Granite Overhang" }
        ]
      },

      // LEVEL 2 – MIRROR ROTATION
      {
        num: 2,
        name: "MIRROR ROTATION",
        difficulty: "Easy",
        palette: { skyTop: "#0e2847", skyMid: "#265f94", skyBot: "#85badb", sunX: 280, sunY: 130, ridgeFar: "#1c3c5c", ridgeNear: "#0f2336" },
        wind: { baseStrength: 0, gustAmplitude: 0, direction: 1 },
        timeLimit: 0,
        toleranceDeg: 4.0,
        hint: "Click Switch SW-1 (or press E) twice to rotate M1 by 45° increments to 135°, then align T1 and press SPACE.",
        cables: [
          { x1: 150, y1: 145, x2: 1120, y2: 165, sag: 35, isBackground: true, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 0, t: 0.7, speed: 0.05, dir: -1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 210, y: 230, angle: 18, isCableMounted: false }
        ],
        mirrors: [
          { id: "M1", x: 660, y: 230, angleDeg: 45 }
        ],
        switches: [
          { id: "SW-1", x: 660, y: 318, mirrorId: "M1" }
        ],
        targets: [
          { id: "G1", x: 660, y: 535 }
        ],
        obstacles: [
          { x: 400, y: 345, w: 110, h: 320 },
          { x: 605, y: 65, w: 110, h: 85 }
        ]
      },

      // LEVEL 3 – THE WIND FACTOR
      {
        num: 3,
        name: "THE WIND FACTOR",
        difficulty: "Easy - Medium",
        palette: { skyTop: "#11243a", skyMid: "#34658c", skyBot: "#a5c8db", sunX: 840, sunY: 140, ridgeFar: "#203b57", ridgeNear: "#112436" },
        wind: { baseStrength: 0.14, gustAmplitude: 0.72, gustSpeed: 0.85, direction: 1 },
        timeLimit: 0,
        toleranceDeg: 3.0,
        hint: "T1 is cable-mounted and sways in gusts! Rotate M1 to 90°, aim T1 (-37.1°), wait for a FAVORABLE wind window, and press SPACE.",
        cables: [
          { x1: 220, y1: 448, x2: 1030, y2: 448, sag: 28, isBackground: false, drawTowers: true }
        ],
        gondolas: [
          { cableIdx: 0, t: 0.78, speed: 0.03, dir: -1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 220, y: 490, angle: -12, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 610, y: 195, angleDeg: 45 }
        ],
        switches: [
          { id: "SW-1", x: 610, y: 278, mirrorId: "M1" }
        ],
        targets: [
          { id: "G1", x: 1000, y: 490 }
        ],
        obstacles: [
          { x: 535, y: 345, w: 150, h: 320 }
        ]
      },

      // LEVEL 4 – DOUBLE MIRROR PATH
      {
        num: 4,
        name: "DOUBLE MIRROR PATH",
        difficulty: "Medium",
        palette: { skyTop: "#152538", skyMid: "#385b7d", skyBot: "#8ea8bd", sunX: 640, sunY: 150, ridgeFar: "#22374d", ridgeNear: "#12212e" },
        wind: { baseStrength: 0.18, gustAmplitude: 0.52, gustSpeed: 0.75, direction: -1 },
        timeLimit: 0,
        toleranceDeg: 2.8,
        hint: "Route the beam through both M1 (135°) and M2 (315°) under the canyon overhang during a calm wind break.",
        cables: [
          { x1: 200, y1: 168, x2: 1040, y2: 168, sag: 34, isBackground: false, drawTowers: true }
        ],
        gondolas: [],
        theodolites: [
          { id: "T1", x: 200, y: 210, angle: 20, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 600, y: 210, angleDeg: 45 },
          { id: "M2", x: 600, y: 520, angleDeg: 225 }
        ],
        switches: [
          { id: "SW-1", x: 515, y: 210, mirrorId: "M1" },
          { id: "SW-2", x: 515, y: 520, mirrorId: "M2" }
        ],
        targets: [
          { id: "G1", x: 1010, y: 520 }
        ],
        obstacles: [
          { x: 755, y: 85, w: 110, h: 345 },
          { x: 355, y: 330, w: 115, h: 340 }
        ]
      },

      // LEVEL 5 – SPLIT MOUNTAIN LANES
      {
        num: 5,
        name: "SPLIT MOUNTAIN LANES",
        difficulty: "Medium",
        palette: { skyTop: "#1a2847", skyMid: "#47608a", skyBot: "#d99068", sunX: 1040, sunY: 190, ridgeFar: "#273754", ridgeNear: "#142033" },
        wind: { baseStrength: 0.16, gustAmplitude: 0.56, gustSpeed: 0.85, direction: 1 },
        timeLimit: 0,
        toleranceDeg: 2.6,
        hint: "Align both upper (T1 → M1 → G1) and lower (T2 → M2 → G2) lanes. Click T1/T2 or press TAB to switch instruments.",
        cables: [
          { x1: 200, y1: 208, x2: 1060, y2: 208, sag: 28, isBackground: false, drawTowers: true },
          { x1: 200, y1: 493, x2: 1060, y2: 493, sag: 32, isBackground: false, drawTowers: false },
          { x1: 140, y1: 140, x2: 1140, y2: 145, sag: 38, isBackground: true, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 2, t: 0.25, speed: 0.055, dir: 1, isObstacle: false },
          { cableIdx: 2, t: 0.75, speed: 0.055, dir: -1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 200, y: 250, angle: 8, isCableMounted: true },
          { id: "T2", x: 200, y: 535, angle: -18, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 530, y: 150, angleDeg: 45 },
          { id: "M2", x: 650, y: 535, angleDeg: 180 }
        ],
        switches: [
          { id: "SW-1", x: 530, y: 230, mirrorId: "M1" },
          { id: "SW-2", x: 740, y: 535, mirrorId: "M2" }
        ],
        targets: [
          { id: "G1", x: 860, y: 250 },
          { id: "G2", x: 650, y: 360 }
        ],
        obstacles: [
          { x: 465, y: 270, w: 120, h: 115 }
        ]
      },

      // LEVEL 6 – THE ROTATING RELAY
      {
        num: 6,
        name: "THE ROTATING RELAY",
        difficulty: "Medium",
        palette: { skyTop: "#1c1f3d", skyMid: "#52436e", skyBot: "#cc7a63", sunX: 230, sunY: 180, ridgeFar: "#2a2747", ridgeNear: "#17172b" },
        wind: { baseStrength: 0.2, gustAmplitude: 0.68, gustSpeed: 0.95, direction: 1 },
        timeLimit: 0,
        toleranceDeg: 2.4,
        hint: "Sequence all 3 mirrors (M1: 225°, M2: 45°, M3: 135°) so one beam energizes Relay Ring G1 and reaches G2!",
        cables: [
          { x1: 195, y1: 463, x2: 1050, y2: 463, sag: 34, isBackground: false, drawTowers: true }
        ],
        gondolas: [
          { cableIdx: 0, t: 0.55, speed: 0.04, dir: 1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 195, y: 505, angle: -24, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 470, y: 505, angleDeg: 180 },
          { id: "M2", x: 470, y: 190, angleDeg: 0 },
          { id: "M3", x: 910, y: 190, angleDeg: 45 }
        ],
        switches: [
          { id: "SW-1", x: 385, y: 505, mirrorId: "M1" },
          { id: "SW-2", x: 385, y: 190, mirrorId: "M2" },
          { id: "SW-3", x: 995, y: 190, mirrorId: "M3" }
        ],
        targets: [
          { id: "G1", x: 690, y: 190, isRelayGate: true },
          { id: "G2", x: 910, y: 505 }
        ],
        obstacles: [
          { x: 565, y: 275, w: 235, h: 360 }
        ]
      },

      // LEVEL 7 – HIGH ALTITUDE CHALLENGE
      {
        num: 7,
        name: "HIGH ALTITUDE CHALLENGE",
        difficulty: "Medium - Hard",
        palette: { skyTop: "#09182b", skyMid: "#1e4568", skyBot: "#73a7c4", sunX: 900, sunY: 130, ridgeFar: "#17314a", ridgeNear: "#0b1a29" },
        wind: { baseStrength: 0.22, gustAmplitude: 0.74, gustSpeed: 1.05, direction: -1 },
        timeLimit: 0,
        toleranceDeg: 2.1,
        stabilityRisk: true,
        hint: "Watch Cable Stability! Avoid locking during strong gusts. Route T1 (0°) through M1 & M2, and aim T2 (-26.6°) via M3 (90°).",
        cables: [
          { x1: 190, y1: 258, x2: 1050, y2: 258, sag: 30, isBackground: false, drawTowers: true },
          { x1: 220, y1: 498, x2: 1050, y2: 498, sag: 34, isBackground: false, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 0, t: 0.65, speed: 0.05, dir: -1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 190, y: 300, angle: 16, isCableMounted: true },
          { id: "T2", x: 220, y: 540, angle: -5, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 490, y: 300, angleDeg: 180 },
          { id: "M2", x: 490, y: 160, angleDeg: 315 },
          { id: "M3", x: 580, y: 360, angleDeg: 0 }
        ],
        switches: [
          { id: "SW-1", x: 410, y: 300, mirrorId: "M1" },
          { id: "SW-2", x: 410, y: 160, mirrorId: "M2" },
          { id: "SW-3", x: 580, y: 440, mirrorId: "M3" }
        ],
        targets: [
          { id: "G1", x: 980, y: 160 },
          { id: "G2", x: 940, y: 540 }
        ],
        obstacles: [
          { x: 640, y: 205, w: 120, h: 120 }
        ]
      },

      // LEVEL 8 – THE DUAL-TARGET TRIAL
      {
        num: 8,
        name: "THE DUAL-TARGET TRIAL",
        difficulty: "Hard",
        palette: { skyTop: "#111629", skyMid: "#2a3b5c", skyBot: "#6b7d99", sunX: 640, sunY: 135, ridgeFar: "#1c263b", ridgeNear: "#0d1421" },
        wind: { baseStrength: 0.24, gustAmplitude: 0.72, gustSpeed: 1.12, direction: 1 },
        timeLimit: 0,
        toleranceDeg: 1.8,
        stabilityRisk: true,
        hint: "Four mirrors, crossing paths, tight tolerance! Set M1(135°)→M2(315°) for G1, and M3(225°)→M4(45°) for G2.",
        cables: [
          { x1: 185, y1: 153, x2: 1060, y2: 153, sag: 28, isBackground: false, drawTowers: true },
          { x1: 185, y1: 343, x2: 1060, y2: 343, sag: 32, isBackground: false, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 0, t: 0.4, speed: 0.05, dir: 1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 185, y: 195, angle: 18, isCableMounted: true },
          { id: "T2", x: 185, y: 385, angle: -20, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 430, y: 195, angleDeg: 90 },
          { id: "M2", x: 430, y: 520, angleDeg: 270 },
          { id: "M3", x: 720, y: 385, angleDeg: 135 },
          { id: "M4", x: 720, y: 175, angleDeg: 0 }
        ],
        switches: [
          { id: "SW-1", x: 350, y: 195, mirrorId: "M1" },
          { id: "SW-2", x: 350, y: 520, mirrorId: "M2" },
          { id: "SW-3", x: 800, y: 385, mirrorId: "M3" },
          { id: "SW-4", x: 800, y: 175, mirrorId: "M4" }
        ],
        targets: [
          { id: "G1", x: 1015, y: 520 },
          { id: "G2", x: 1015, y: 175 }
        ],
        obstacles: [
          { x: 560, y: 230, w: 80, h: 105 },
          { x: 560, y: 420, w: 80, h: 65 },
          { x: 855, y: 245, w: 75, h: 195 }
        ]
      },

      // LEVEL 9 – THE STORM APPROACH
      {
        num: 9,
        name: "THE STORM APPROACH",
        difficulty: "Very Hard",
        palette: { skyTop: "#0a0f1a", skyMid: "#1e2c3d", skyBot: "#45586b", sunX: 400, sunY: 140, ridgeFar: "#151f2b", ridgeNear: "#0a1017" },
        wind: { baseStrength: 0.25, gustAmplitude: 0.75, gustSpeed: 1.2, canReverse: true, stormy: true },
        timeLimit: 150,
        toleranceDeg: 1.8,
        stabilityRisk: true,
        hint: "STORM ALERT! The hazard gondola blocks vertical beams as it passes. Time your SPACE locks between gondola crossings and wind gusts!",
        cables: [
          { x1: 185, y1: 148, x2: 1060, y2: 148, sag: 28, isBackground: false, drawTowers: true },
          { x1: 310, y1: 306, x2: 960, y2: 306, sag: 12, isBackground: false, drawTowers: false },
          { x1: 185, y1: 508, x2: 1060, y2: 508, sag: 32, isBackground: false, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 1, t: 0.2, speed: 0.14, dir: 1, tMin: 0.1, tMax: 0.9, isObstacle: true }
        ],
        theodolites: [
          { id: "T1", x: 185, y: 190, angle: 15, isCableMounted: true },
          { id: "T2", x: 185, y: 550, angle: -16, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 510, y: 190, angleDeg: 45 },
          { id: "M2", x: 510, y: 480, angleDeg: 225 },
          { id: "M3", x: 780, y: 550, angleDeg: 135 },
          { id: "M4", x: 780, y: 200, angleDeg: 315 }
        ],
        switches: [
          { id: "SW-1", x: 430, y: 190, mirrorId: "M1" },
          { id: "SW-2", x: 430, y: 480, mirrorId: "M2" },
          { id: "SW-3", x: 860, y: 550, mirrorId: "M3" },
          { id: "SW-4", x: 860, y: 200, mirrorId: "M4" }
        ],
        targets: [
          { id: "G1", x: 1020, y: 480 },
          { id: "G2", x: 1020, y: 200 }
        ],
        obstacles: [
          { x: 615, y: 230, w: 65, h: 70 },
          { x: 615, y: 380, w: 65, h: 70 }
        ]
      },

      // LEVEL 10 – THE GRAND GONDOLA FINALE
      {
        num: 10,
        name: "THE GRAND GONDOLA FINALE",
        difficulty: "Expert",
        palette: { skyTop: "#0e1529", skyMid: "#2c3d63", skyBot: "#c77d56", sunX: 980, sunY: 165, ridgeFar: "#1a253d", ridgeNear: "#0c1321" },
        wind: { baseStrength: 0.24, gustAmplitude: 0.76, gustSpeed: 1.25, canReverse: true, stormy: false },
        timeLimit: 210,
        toleranceDeg: 1.7,
        stabilityRisk: true,
        hint: "GRAND FINALE: Establish all 3 viaducts via 6 rotating mirrors while dodging 2 hazard gondolas and reversing crosswinds!",
        cables: [
          { x1: 175, y1: 128, x2: 1080, y2: 128, sag: 24, isBackground: false, drawTowers: true },
          { x1: 290, y1: 218, x2: 710, y2: 218, sag: 10, isBackground: false, drawTowers: false },
          { x1: 175, y1: 363, x2: 1080, y2: 363, sag: 26, isBackground: false, drawTowers: false },
          { x1: 600, y1: 472, x2: 960, y2: 472, sag: 10, isBackground: false, drawTowers: false },
          { x1: 175, y1: 523, x2: 1080, y2: 523, sag: 26, isBackground: false, drawTowers: false }
        ],
        gondolas: [
          { cableIdx: 1, t: 0.2, speed: 0.16, dir: 1, tMin: 0.08, tMax: 0.92, isObstacle: true },
          { cableIdx: 3, t: 0.8, speed: 0.17, dir: -1, tMin: 0.08, tMax: 0.92, isObstacle: true },
          { cableIdx: 0, t: 0.5, speed: 0.04, dir: 1, isObstacle: false }
        ],
        theodolites: [
          { id: "T1", x: 175, y: 170, angle: 14, isCableMounted: true },
          { id: "T2", x: 175, y: 405, angle: -18, isCableMounted: true },
          { id: "T3", x: 175, y: 565, angle: -12, isCableMounted: true }
        ],
        mirrors: [
          { id: "M1", x: 420, y: 170, angleDeg: 45 },
          { id: "M2", x: 420, y: 320, angleDeg: 270 },
          { id: "M3", x: 585, y: 405, angleDeg: 135 },
          { id: "M4", x: 585, y: 185, angleDeg: 315 },
          { id: "M5", x: 755, y: 565, angleDeg: 180 },
          { id: "M6", x: 755, y: 455, angleDeg: 0 }
        ],
        switches: [
          { id: "SW-1", x: 345, y: 170, mirrorId: "M1" },
          { id: "SW-2", x: 345, y: 320, mirrorId: "M2" },
          { id: "SW-3", x: 505, y: 405, mirrorId: "M3" },
          { id: "SW-4", x: 665, y: 185, mirrorId: "M4" },
          { id: "SW-5", x: 835, y: 565, mirrorId: "M5" },
          { id: "SW-6", x: 835, y: 455, mirrorId: "M6" }
        ],
        targets: [
          { id: "G1", x: 1055, y: 320 },
          { id: "G2", x: 1055, y: 185 },
          { id: "G3", x: 1055, y: 455 }
        ],
        obstacles: [
          { x: 485, y: 225, w: 55, h: 65 },
          { x: 880, y: 220, w: 65, h: 75 },
          { x: 880, y: 355, w: 65, h: 75 }
        ]
      }
    ];
  }
}

/* ============================================================================
 * 13. HUD
 * Updates the heads-up display elements and connects interactive HUD buttons
 * ============================================================================ */
class HUD {
  constructor(game) {
    this.game = game;
    this.elOverlay = document.getElementById("hud-overlay");
    this.elLevelTitle = document.getElementById("hud-level-title");
    this.elDiffBadge = document.getElementById("hud-diff-badge");
    this.elGuideBanner = document.getElementById("hud-guide-banner");
    this.elGuideText = document.getElementById("hud-guide-text");

    this.elTheoSelector = document.getElementById("hud-theo-selector");
    this.elSightAngle = document.getElementById("hud-sight-angle");
    this.elSwayOffset = document.getElementById("hud-sway-offset");
    this.elTheoStatus = document.getElementById("hud-theo-status");
    this.elLockBtn = document.getElementById("hud-btn-lock");

    this.elTargetsList = document.getElementById("hud-targets-list");
    this.elMirrorCount = document.getElementById("hud-mirror-count");
    this.elMirrorsList = document.getElementById("hud-mirrors-list");
    this.elChecklist = document.getElementById("hud-checklist");

    this.elWindCompass = document.getElementById("hud-wind-compass");
    this.elWindArrow = document.getElementById("hud-wind-arrow");
    this.elWindReadout = document.getElementById("hud-wind-readout");
    this.elStabilityVal = document.getElementById("hud-stability-val");
    this.elStabilityBar = document.getElementById("hud-stability-bar");
    this.elProgressVal = document.getElementById("hud-progress-val");
    this.elProgressBar = document.getElementById("hud-progress-bar");
    this.elTimerLabel = document.getElementById("hud-timer-label");
    this.elTimerVal = document.getElementById("hud-timer-val");

    this._lastSig = "";
    this._bindButtons();
  }

  _bindButtons() {
    document.querySelectorAll(".nudge-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = parseFloat(btn.dataset.delta);
        const theo = this.game.getSelectedTheodolite();
        if (theo && !theo.locked) {
          theo.adjustAngle(delta);
          this.game.audio.playClick();
        }
      });
    });

    this.elLockBtn.addEventListener("click", () => {
      this.game.confirmSelectedAlignment();
    });

    document.getElementById("hud-btn-restart").addEventListener("click", () => {
      this.game.audio.playClick();
      this.game.restartLevel();
    });

    document.getElementById("hud-btn-pause").addEventListener("click", () => {
      this.game.audio.playClick();
      this.game.togglePause();
    });

    document.getElementById("hud-btn-help").addEventListener("click", () => {
      this.game.audio.playClick();
      this.game.openTutorial(true);
    });

    document.getElementById("hud-btn-sound").addEventListener("click", () => {
      this.game.toggleMute();
    });
  }

  show(visible) {
    this.elOverlay.classList.toggle("active", visible);
  }

  setupLevel(levelCfg, theodolites, mirrors, switches, targets) {
    this.elLevelTitle.textContent = `LVL ${String(levelCfg.num).padStart(2, "0")} — ${levelCfg.name}`;
    this.elDiffBadge.textContent = levelCfg.difficulty.toUpperCase();
    this.elGuideText.textContent = levelCfg.hint;
    this.elGuideBanner.classList.remove("locked-ready");
    this.elMirrorCount.textContent = `${mirrors.length}`;
    this._lastSig = "";
    this.update(levelCfg, theodolites, mirrors, switches, targets);
  }

  update(levelCfg, theodolites, mirrors, switches, targets) {
    const theo = this.game.getSelectedTheodolite();
    if (theo) {
      this.elSightAngle.textContent = `${theo.effectiveAngle.toFixed(1)}°`;
      this.elSwayOffset.textContent = `${theo.swayAngle >= 0 ? "+" : ""}${theo.swayAngle.toFixed(1)}°`;

      if (theo.locked) {
        this.elTheoStatus.textContent = "LOCKED";
        this.elTheoStatus.className = "status-pill locked";
        this.elLockBtn.classList.remove("ready-pulse");
        this.elLockBtn.querySelector("span").textContent = "🔓 UNLOCK VIADUCT";
      } else if (theo.onTargetReady) {
        this.elTheoStatus.textContent = "LOCK READY";
        this.elTheoStatus.className = "status-pill ready";
        this.elLockBtn.classList.add("ready-pulse");
        this.elLockBtn.querySelector("span").textContent = "◎ LOCK VIADUCT";
      } else {
        this.elTheoStatus.textContent = "AIMING";
        this.elTheoStatus.className = "status-pill";
        this.elLockBtn.classList.remove("ready-pulse");
        this.elLockBtn.querySelector("span").textContent = "◎ LOCK VIADUCT";
      }
    }

    // Dynamic contextual banner
    const anyReady = theodolites.some((t) => t.onTargetReady && !t.locked);
    if (anyReady) {
      if (this.game.wind.strength >= 0.48) {
        this.elGuideText.textContent = "On target — wait for wind gust to calm before pressing SPACE!";
        this.elGuideBanner.classList.remove("locked-ready");
      } else {
        this.elGuideText.textContent = "VIADUCT ALIGNED! Press SPACE (or Lock button) to confirm connection!";
        this.elGuideBanner.classList.add("locked-ready");
      }
    } else {
      this.elGuideText.textContent = levelCfg.hint;
      this.elGuideBanner.classList.remove("locked-ready");
    }

    // Wind, stability, timer, progress
    const w = this.game.wind;
    this.elWindArrow.textContent = w.direction >= 0 ? "➔" : "⬅";
    this.elWindReadout.textContent = `${w.speedMs.toFixed(1)} m/s · ${w.getCategoryLabel()}`;

    const stab = Math.round(this.game.stability);
    this.elStabilityVal.textContent = `${stab}%`;
    this.elStabilityBar.style.width = `${stab}%`;
    this.elStabilityBar.className = `meter-fill${stab < 35 ? " danger" : stab < 65 ? " warn" : ""}`;

    const lockedCount = targets.filter((t) => t.locked).length;
    this.elProgressVal.textContent = `${lockedCount} / ${targets.length}`;
    this.elProgressBar.style.width = `${(lockedCount / Math.max(1, targets.length)) * 100}%`;

    if (levelCfg.timeLimit > 0) {
      const rem = Math.max(0, Math.ceil(levelCfg.timeLimit - this.game.elapsedTime));
      this.elTimerLabel.textContent = "REMAINING";
      this.elTimerVal.textContent = this._formatTime(rem);
      this.elTimerVal.classList.toggle("urgent", rem <= 25);
    } else {
      this.elTimerLabel.textContent = "ELAPSED";
      this.elTimerVal.textContent = this._formatTime(Math.floor(this.game.elapsedTime));
      this.elTimerVal.classList.remove("urgent");
    }

    // Rebuild dynamic lists only when state signature changes
    const sig = [
      this.game.selectedTheoIdx,
      this.game.selectedSwitchIdx,
      theodolites.map((t) => `${t.locked ? 1 : 0}`).join(","),
      targets.map((t) => `${t.lit ? 1 : 0}${t.locked ? 1 : 0}`).join(","),
      mirrors.map((m) => Math.round(m.angleDeg)).join(",")
    ].join("|");

    if (sig !== this._lastSig) {
      this._lastSig = sig;
      this._rebuildDynamicLists(theodolites, mirrors, switches, targets);
    }
  }

  _rebuildDynamicLists(theodolites, mirrors, switches, targets) {
    this.elTheoSelector.innerHTML = "";
    theodolites.forEach((t, idx) => {
      const btn = document.createElement("button");
      btn.className = `theo-pill${idx === this.game.selectedTheoIdx ? " active" : ""}${t.locked ? " locked" : ""}`;
      btn.textContent = t.locked ? `${t.id} ✓` : t.id;
      btn.addEventListener("click", () => {
        this.game.selectedTheoIdx = idx;
        this.game.audio.playClick();
      });
      this.elTheoSelector.appendChild(btn);
    });

    this.elTargetsList.innerHTML = "";
    targets.forEach((tgt) => {
      const row = document.createElement("div");
      row.className = "target-row";
      const cls = tgt.locked ? "locked" : tgt.lit ? "lit" : "";
      const txt = tgt.locked ? "LOCKED" : tgt.lit ? "LIT" : "OFFLINE";
      row.innerHTML = `<span><span class="target-dot ${cls}"></span>${tgt.id}${tgt.isRelayGate ? " Relay" : ""}</span><span class="mono">${txt}</span>`;
      this.elTargetsList.appendChild(row);
    });

    this.elMirrorsList.innerHTML = "";
    if (switches.length === 0) {
      const m = mirrors[0];
      if (m) {
        const div = document.createElement("div");
        div.className = "target-row";
        div.innerHTML = `<span>${m.id} (Fixed)</span><span class="mono">${Math.round(m.angleDeg)}°</span>`;
        this.elMirrorsList.appendChild(div);
      }
    } else {
      switches.forEach((sw, idx) => {
        const btn = document.createElement("button");
        btn.className = `mirror-btn${idx === this.game.selectedSwitchIdx ? " selected" : ""}`;
        btn.innerHTML = `<span>${sw.id} → ${sw.mirror.id}</span><span class="m-angle">${Math.round(sw.mirror.angleDeg)}° (+45°)</span>`;
        btn.addEventListener("click", () => {
          this.game.activateSwitch(idx);
        });
        this.elMirrorsList.appendChild(btn);
      });
    }

    const lockedCount = targets.filter((t) => t.locked).length;
    this.elChecklist.innerHTML = "";
    const items = [
      { ok: mirrors.some((m) => m.hitThisFrame) || lockedCount > 0, text: "Align beam onto mirror path" },
      { ok: targets.some((t) => t.lit || t.locked), text: "Illuminate target receptor" },
      { ok: lockedCount === targets.length, text: `Lock all viaducts (${lockedCount}/${targets.length})` }
    ];
    items.forEach((item) => {
      const li = document.createElement("li");
      if (item.ok) li.className = "done";
      li.textContent = `${item.ok ? "✓" : "○"} ${item.text}`;
      this.elChecklist.appendChild(li);
    });
  }

  _formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
}

/* ============================================================================
 * 14. GameManager
 * Coordinates game loop, rendering, physics, tutorial demos, menus & progression
 * ============================================================================ */
class GameManager {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.audio = new AudioManager();
    this.levelManager = new LevelManager();
    this.hud = new HUD(this);
    this.laserSystem = new LaserSystem();

    this.state = "menu"; // menu, levels, tutorial, settings, credits, playing, paused, win, victory, gameover
    this.returnScreen = "menu";
    this.showGuides = true;
    this.viewTransform = { scale: 1, offsetX: 0, offsetY: 0 };

    this.currentLevelNum = 1;
    this.currentLevelCfg = null;
    this.wind = new WindSystem({ baseStrength: 0.18, gustAmplitude: 0.35 });
    this.cables = [];
    this.gondolas = [];
    this.theodolites = [];
    this.mirrors = [];
    this.switches = [];
    this.targets = [];
    this.obstacles = [];

    this.selectedTheoIdx = 0;
    this.selectedSwitchIdx = 0;
    this.elapsedTime = 0;
    this.switchOps = 0;
    this.stability = 100;
    this.windPenaltyCount = 0;
    this.globalTime = 0;
    this.fireworks = [];

    this.tutorialStep = 0;
    this.tutDemoAngle = -16;
    this.tutDemoMirrorAngle = 180;
    this.tutDemoWindTime = 0;

    this.controller = new PlayerController(this);
    this._setupMenuBackdrop();
    this._bindUI();
    this._resize();
    window.addEventListener("resize", () => this._resize());
    this._refreshMenuSummary();

    this.lastTs = performance.now();
    requestAnimationFrame((ts) => this._loop(ts));
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);

    const scaleX = this.canvas.width / LOGICAL_WIDTH;
    const scaleY = this.canvas.height / LOGICAL_HEIGHT;
    const scale = Math.min(scaleX, scaleY);
    this.viewTransform = {
      scale,
      offsetX: (this.canvas.width - LOGICAL_WIDTH * scale) * 0.5,
      offsetY: (this.canvas.height - LOGICAL_HEIGHT * scale) * 0.5
    };
  }

  _setupMenuBackdrop() {
    this.menuPalette = this.levelManager.getLevel(1).palette;
    const c1 = new CableSystem({ x1: 120, y1: 230, x2: 1180, y2: 175, sag: 52, isBackground: false, drawTowers: true });
    const c2 = new CableSystem({ x1: 80, y1: 350, x2: 1210, y2: 390, sag: 42, isBackground: true, drawTowers: false });
    this.menuCables = [c1, c2];
    this.menuGondolas = [
      new Gondola(c1, { t: 0.28, speed: 0.045, dir: 1 }),
      new Gondola(c1, { t: 0.72, speed: 0.045, dir: -1, color: "#2d6a9f" }),
      new Gondola(c2, { t: 0.5, speed: 0.032, dir: 1 })
    ];
  }

  _bindUI() {
    document.getElementById("btn-start-game").addEventListener("click", () => {
      this.audio.playClick();
      const targetLvl = this.levelManager.progress.unlockedUpTo || 1;
      this.startLevel(targetLvl);
    });

    document.getElementById("btn-level-select").addEventListener("click", () => {
      this.audio.playClick();
      this.openLevelSelect();
    });

    document.getElementById("btn-levels-back").addEventListener("click", () => {
      this.audio.playClick();
      this.showScreen("menu");
    });

    document.getElementById("btn-how-to-play").addEventListener("click", () => {
      this.audio.playClick();
      this.openTutorial(false);
    });

    document.getElementById("btn-settings").addEventListener("click", () => {
      this.audio.playClick();
      this.returnScreen = "menu";
      this.showScreen("settings");
    });

    document.getElementById("btn-settings-close").addEventListener("click", () => {
      this.audio.playClick();
      this.showScreen(this.returnScreen);
    });

    document.getElementById("btn-credits").addEventListener("click", () => {
      this.audio.playClick();
      this.showScreen("credits");
    });

    document.getElementById("btn-credits-close").addEventListener("click", () => {
      this.audio.playClick();
      this.showScreen("menu");
    });

    document.getElementById("btn-menu-sound").addEventListener("click", () => {
      this.toggleMute();
    });

    // Settings controls
    document.getElementById("btn-set-mute").addEventListener("click", () => this.toggleMute());
    document.getElementById("range-master-vol").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      document.getElementById("val-master-vol").textContent = `${v}%`;
      this.audio.setVolumes({ master: v / 100 });
    });
    document.getElementById("range-sfx-vol").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      document.getElementById("val-sfx-vol").textContent = `${v}%`;
      this.audio.setVolumes({ sfx: v / 100 });
    });
    document.getElementById("range-amb-vol").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      document.getElementById("val-amb-vol").textContent = `${v}%`;
      this.audio.setVolumes({ ambient: v / 100 });
    });
    document.getElementById("btn-set-guides").addEventListener("click", (e) => {
      this.audio.playClick();
      this.showGuides = !this.showGuides;
      e.target.textContent = `GUIDES: ${this.showGuides ? "ON" : "OFF"}`;
    });
    document.getElementById("btn-reset-progress").addEventListener("click", () => {
      this.audio.playClick();
      this.levelManager.resetProgress();
      this._refreshMenuSummary();
      document.getElementById("btn-reset-progress").textContent = "RESET DONE ✓";
      setTimeout(() => {
        document.getElementById("btn-reset-progress").textContent = "RESET SAVE";
      }, 1500);
    });

    // Tutorial navigation
    document.getElementById("btn-tut-prev").addEventListener("click", () => {
      this.audio.playClick();
      this.setTutorialStep(this.tutorialStep - 1);
    });
    document.getElementById("btn-tut-next").addEventListener("click", () => {
      this.audio.playClick();
      this.setTutorialStep(this.tutorialStep + 1);
    });
    document.getElementById("btn-tutorial-skip").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(this.levelManager.progress.unlockedUpTo || 1);
    });
    document.getElementById("btn-tut-play").addEventListener("click", () => {
      this.audio.playClick();
      this.startLevel(this.levelManager.progress.unlockedUpTo || 1);
    });
    document.getElementById("btn-tutorial-close").addEventListener("click", () => {
      this.audio.playClick();
      this.showScreen(this.returnScreen);
    });

    // Pause menu
    document.getElementById("btn-pause-resume").addEventListener("click", () => {
      this.audio.playClick();
      this.togglePause();
    });
    document.getElementById("btn-pause-restart").addEventListener("click", () => {
      this.audio.playClick();
      this.restartLevel();
    });
    document.getElementById("btn-pause-help").addEventListener("click", () => {
      this.audio.playClick();
      this.openTutorial(true);
    });
    document.getElementById("btn-pause-settings").addEventListener("click", () => {
      this.audio.playClick();
      this.returnScreen = "paused";
      this.showScreen("settings");
    });
    document.getElementById("btn-pause-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.returnToMenu();
    });

    // Win / Victory / Game Over
    document.getElementById("btn-win-replay").addEventListener("click", () => {
      this.audio.playClick();
      this.restartLevel();
    });
    document.getElementById("btn-win-levels").addEventListener("click", () => {
      this.audio.playClick();
      this.openLevelSelect();
    });
    document.getElementById("btn-win-next").addEventListener("click", () => {
      this.audio.playClick();
      if (this.currentLevelNum < 10) {
        this.startLevel(this.currentLevelNum + 1);
      } else {
        this.showScreen("victory");
      }
    });

    document.getElementById("btn-victory-levels").addEventListener("click", () => {
      this.audio.playClick();
      this.openLevelSelect();
    });
    document.getElementById("btn-victory-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.returnToMenu();
    });

    document.getElementById("btn-gameover-retry").addEventListener("click", () => {
      this.audio.playClick();
      this.restartLevel();
    });
    document.getElementById("btn-gameover-menu").addEventListener("click", () => {
      this.audio.playClick();
      this.returnToMenu();
    });
  }

  toggleMute() {
    this.audio.init();
    this.audio.setMuted(!this.audio.muted);
    const label = this.audio.muted ? "OFF" : "ON";
    const icon = this.audio.muted ? "🔇" : "🔊";
    document.getElementById("menu-sound-label").textContent = label;
    document.getElementById("menu-sound-icon").textContent = icon;
    document.getElementById("btn-set-mute").textContent = `SOUND: ${label}`;
    document.getElementById("hud-btn-sound").textContent = icon;
  }

  showScreen(screenName) {
    const map = {
      menu: "screen-menu",
      levels: "screen-levels",
      tutorial: "screen-tutorial",
      settings: "screen-settings",
      credits: "screen-credits",
      paused: "screen-pause",
      win: "screen-win",
      victory: "screen-victory",
      gameover: "screen-gameover"
    };

    Object.values(map).forEach((id) => {
      document.getElementById(id).classList.remove("active");
    });

    if (map[screenName]) {
      document.getElementById(map[screenName]).classList.add("active");
    }

    const inPlayOverlay = ["playing", "paused", "win", "gameover"].includes(screenName);
    this.hud.show(inPlayOverlay);
    this.state = screenName;
  }

  _refreshMenuSummary() {
    const p = this.levelManager.progress;
    const completed = Object.keys(p.results).length;
    let stars = 0;
    let score = 0;
    Object.values(p.results).forEach((r) => {
      stars += r.stars || 0;
      score += r.score || 0;
    });
    document.getElementById("menu-progress-val").textContent = `${completed} / 10`;
    document.getElementById("menu-stars-val").textContent = `${stars} / 30 ★`;
    document.getElementById("menu-score-val").textContent = score.toLocaleString();
    const nextLvl = p.unlockedUpTo || 1;
    document.getElementById("btn-start-sub").textContent =
      completed > 0 ? `Continue Level ${nextLvl}` : "Begin Level 1";
  }

  openLevelSelect() {
    const grid = document.getElementById("levels-grid");
    grid.innerHTML = "";
    const p = this.levelManager.progress;

    this.levelManager.levels.forEach((lvl) => {
      const unlocked = lvl.num <= p.unlockedUpTo;
      const res = p.results[lvl.num];
      const card = document.createElement("button");
      card.className = `level-card${unlocked ? "" : " locked"}${res ? " completed" : ""}`;
      const starStr = res ? "★".repeat(res.stars) + "☆".repeat(3 - res.stars) : "☆☆☆";
      const statusBadge = res ? `<span class="lc-status done">✓ DONE</span>` : unlocked ? `<span class="lc-status">OPEN</span>` : `<span class="lc-status">🔒 LOCKED</span>`;

      card.innerHTML = `
        <div class="lc-top">
          <span class="lc-num">SECTOR ${String(lvl.num).padStart(2, "0")}</span>
          ${statusBadge}
        </div>
        <div class="lc-name">${lvl.name}</div>
        <div class="lc-diff">Difficulty: ${lvl.difficulty}</div>
        <div class="lc-stars">${starStr}</div>
        <div class="lc-meta">
          <span>${res ? `Best: ${res.score}` : "Not Cleared"}</span>
          <span>${res ? `${Math.round(res.bestTime)}s` : "--"}</span>
        </div>
      `;
      if (unlocked) {
        card.addEventListener("click", () => {
          this.audio.playClick();
          this.startLevel(lvl.num);
        });
      }
      grid.appendChild(card);
    });
    this.showScreen("levels");
  }

  openTutorial(fromPause) {
    this.returnScreen = fromPause ? "paused" : "menu";
    this._buildTutorialTabs();
    this.setTutorialStep(0);
    this.showScreen("tutorial");
  }

  _getTutorialPages() {
    return [
      {
        tab: "A. Objective",
        title: "A. Game Objective",
        html: `
          <h3>A. Constructing Alpine Laser Viaducts</h3>
          <p>High above perilous mountain chasms, your mission as Chief Surveyor is to connect aerial tramway stations with straight optical laser viaducts.</p>
          <ul>
            <li>Aim one or more <strong>Cable-Sheave Theodolites</strong> toward suspended mirror panels.</li>
            <li>Route reflected laser beams into every designated <strong>Target Endpoint</strong>.</li>
            <li>Manage crosswinds and moving gondola hazards across 10 escalating mountain sectors.</li>
          </ul>`
      },
      {
        tab: "B. Theodolite",
        title: "B. Understanding the Theodolite",
        html: `
          <h3>B. Cable-Sheave Theodolite Controls</h3>
          <p>The brass theodolite is your primary laser emitter and transit sight.</p>
          <ul>
            <li><strong>Mouse Drag:</strong> Click and drag anywhere in the chasm to point the optical scope toward your cursor.</li>
            <li><strong>Horizontal &amp; Vertical Sight:</strong> Use <code>↑ / ↓</code> and <code>← / →</code> to sweep the telescope angle.</li>
            <li><strong>Fine Calibration:</strong> Hold <code>A / D</code> or use HUD <code>±0.5°</code> buttons for pinpoint precision.</li>
            <li><strong>Confirm Alignment:</strong> Press <code>SPACE</code> when the beam turns emerald green on target.</li>
          </ul>`,
        demo: "theodolite"
      },
      {
        tab: "C. Laser Beams",
        title: "C. Understanding Laser Beams",
        html: `
          <h3>C. Laser Ray-Tracing &amp; Viaduct Feedback</h3>
          <p>Laser beams travel in straight lines across the gorge and bounce optically off reflective surfaces.</p>
          <ul>
            <li><strong style="color:#ff944d">Amber / Orange Beam:</strong> Unaligned, hitting granite cliffs, hitting a mirror's dark backplate, or blocked by a hazard gondola.</li>
            <li><strong style="color:#34f5a3">Emerald Green Beam:</strong> Cleanly hitting a Target Endpoint! Press <code>SPACE</code> to lock that viaduct permanently.</li>
            <li>In multi-lane levels, press <code>TAB</code> or click a theodolite on canvas/HUD to switch instruments.</li>
          </ul>`,
        demo: "laser"
      },
      {
        tab: "D. Mirror Panels",
        title: "D. Mirror Panel Mechanics (45° Steps)",
        html: `
          <h3>D. Rotating Mirror Panels &amp; Switches</h3>
          <p>Mirror panels reflect incoming laser beams using true angle-of-incidence optics.</p>
          <ul>
            <li>Each mirror has a gleaming <strong>cyan glass front</strong> and an insulated <strong>steel backplate</strong> (non-reflective).</li>
            <li>Every activation of a connected <strong>Mirror Switch</strong> rotates its mirror by <strong>exactly 45°</strong>.</li>
            <li>Click a switch directly on canvas, click it in the right HUD panel, or press <code>E</code> to step the selected mirror +45°.</li>
            <li>Plan multi-mirror sequences so beams route cleanly around canyon overhangs!</li>
          </ul>`,
        demo: "mirror"
      },
      {
        tab: "E. Crosswind Sway",
        title: "E. Crosswind Cable Sway",
        html: `
          <h3>E. Managing Crosswinds &amp; Cable Sway</h3>
          <p>Starting in Level 3, theodolites mounted on suspended cable-sheaves sway naturally during mountain gusts.</p>
          <ul>
            <li>Watch the <strong>Bottom Wind Telemetry</strong> for wind direction, m/s speed, and gust state.</li>
            <li>During strong gusts, the beam oscillates off-target.</li>
            <li><strong>Pro Tip:</strong> Wait for a <em>FAVORABLE / CALM</em> wind window when the beam stabilizes onto the target, then press <code>SPACE</code> to lock!</li>
            <li>In Level 7+, attempting to lock during violent gusts reduces Cable Stability.</li>
          </ul>`,
        demo: "wind"
      },
      {
        tab: "F. Win & Lose",
        title: "F. Winning and Losing Conditions",
        html: `
          <h3>F. Sector Completion &amp; Failure</h3>
          <ul>
            <li><strong>Winning:</strong> Energize and lock every Target Endpoint in the sector. You earn 1–3 Stars based on time, switch efficiency, and wind management!</li>
            <li><strong>Losing:</strong> Failing to beat the storm countdown (Levels 9–10) or allowing Cable Stability to hit 0% aborts the survey.</li>
            <li><strong>Quick Reset:</strong> Press <code>R</code> or click <strong>Restart</strong> at any moment to reset the current sector cleanly.</li>
          </ul>`
      },
      {
        tab: "G. Controls",
        title: "G. Controls Reference",
        html: `
          <h3>G. Keyboard &amp; Mouse Controls</h3>
          <div class="controls-grid">
            <div class="ctrl-item"><kbd>←</kbd> <kbd>→</kbd> <span>Rotate / adjust theodolite</span></div>
            <div class="ctrl-item"><kbd>↑</kbd> <kbd>↓</kbd> <span>Adjust sight vertically</span></div>
            <div class="ctrl-item"><kbd>A</kbd> <kbd>D</kbd> <span>Fine-tune rotation (±0.1°)</span></div>
            <div class="ctrl-item"><kbd>SPACE</kbd> <span>Activate / lock laser alignment</span></div>
            <div class="ctrl-item"><kbd>E</kbd> <span>Toggle selected mirror switch (+45°)</span></div>
            <div class="ctrl-item"><kbd>TAB</kbd> <span>Switch active theodolite</span></div>
            <div class="ctrl-item"><kbd>Click</kbd> <span>Select instruments &amp; switches</span></div>
            <div class="ctrl-item"><kbd>Drag</kbd> <span>Aim theodolite sight directly</span></div>
            <div class="ctrl-item"><kbd>R</kbd> <span>Restart current level</span></div>
            <div class="ctrl-item"><kbd>P</kbd> / <kbd>ESC</kbd> <span>Pause / Return to menu</span></div>
          </div>`
      }
    ];
  }

  _buildTutorialTabs() {
    const pages = this._getTutorialPages();
    const tabsEl = document.getElementById("tutorial-tabs");
    const dotsEl = document.getElementById("tut-dots");
    tabsEl.innerHTML = "";
    dotsEl.innerHTML = "";
    pages.forEach((p, idx) => {
      const btn = document.createElement("button");
      btn.className = "tut-tab";
      btn.textContent = p.tab;
      btn.addEventListener("click", () => {
        this.audio.playClick();
        this.setTutorialStep(idx);
      });
      tabsEl.appendChild(btn);

      const dot = document.createElement("div");
      dot.className = "tut-dot";
      dot.addEventListener("click", () => this.setTutorialStep(idx));
      dotsEl.appendChild(dot);
    });
  }

  setTutorialStep(step) {
    const pages = this._getTutorialPages();
    this.tutorialStep = clamp(step, 0, pages.length - 1);
    const page = pages[this.tutorialStep];

    document.getElementById("tutorial-content").innerHTML = page.html;
    document.querySelectorAll(".tut-tab").forEach((el, i) => el.classList.toggle("active", i === this.tutorialStep));
    document.querySelectorAll(".tut-dot").forEach((el, i) => el.classList.toggle("active", i === this.tutorialStep));

    document.getElementById("btn-tut-prev").disabled = this.tutorialStep === 0;
    document.getElementById("btn-tut-next").style.display = this.tutorialStep === pages.length - 1 ? "none" : "inline-flex";

    const ctrlBox = document.getElementById("tutorial-demo-controls");
    ctrlBox.innerHTML = "";
    if (page.demo === "theodolite") {
      ctrlBox.innerHTML = `
        <button class="btn btn-sm btn-secondary" id="demo-aim-up">↑ Aim Up</button>
        <button class="btn btn-sm btn-secondary" id="demo-aim-down">↓ Aim Down</button>
        <button class="btn btn-sm btn-primary" id="demo-aim-snap">Snap to Target</button>
      `;
      document.getElementById("demo-aim-up").onclick = () => (this.tutDemoAngle -= 6);
      document.getElementById("demo-aim-down").onclick = () => (this.tutDemoAngle += 6);
      document.getElementById("demo-aim-snap").onclick = () => (this.tutDemoAngle = 0);
    } else if (page.demo === "mirror") {
      ctrlBox.innerHTML = `
        <button class="btn btn-sm btn-primary" id="demo-rot-45">Toggle Switch (+45°)</button>
        <span class="mono" id="demo-m-angle" style="align-self:center;color:#4cd4ff;">Angle: ${this.tutDemoMirrorAngle}°</span>
      `;
      document.getElementById("demo-rot-45").onclick = () => {
        this.audio.playSwitch();
        this.tutDemoMirrorAngle = normalizeDeg360(this.tutDemoMirrorAngle + 45);
        document.getElementById("demo-m-angle").textContent = `Angle: ${this.tutDemoMirrorAngle}°`;
      };
    }
  }

  _drawTutorialDemo(dt) {
    const canvas = document.getElementById("tutorial-demo-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background sky
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#0b1a2c");
    g.addColorStop(1, "#1e3d59");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Mountain silhouette
    ctx.fillStyle = "#102132";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, 210);
    ctx.lineTo(120, 140);
    ctx.lineTo(240, 200);
    ctx.lineTo(350, 125);
    ctx.lineTo(w, 195);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    this.tutDemoWindTime += dt;
    const page = this._getTutorialPages()[this.tutorialStep];
    const mode = page.demo || "laser";

    const tx = 75;
    const ty = 175;
    let aim = mode === "theodolite" ? this.tutDemoAngle : 0;
    if (mode === "wind") {
      const gust = Math.sin(this.tutDemoWindTime * 1.4) * 0.5 + 0.5;
      aim = Math.sin(this.tutDemoWindTime * 4.5) * (gust * 12);
      ctx.fillStyle = gust < 0.4 ? "#34f5a3" : "#ffae3d";
      ctx.font = "700 12px Consolas, monospace";
      ctx.fillText(gust < 0.4 ? "WIND: CALM — LOCK NOW!" : "WIND: GUST SWAYING CABLE", 16, 26);
    }

    const mx = 235;
    const my = 175;
    const mAng = mode === "mirror" ? this.tutDemoMirrorAngle : 225;

    // Trace demo laser
    const rad = degToRad(aim);
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const nRad = degToRad(mAng);
    const nx = Math.cos(nRad);
    const ny = Math.sin(nRad);

    // Check hit on mirror at (mx, my)
    let hitMirror = Math.abs(aim) < 10;
    let endX = tx + dx * 380;
    let endY = ty + dy * 380;
    let refl = null;
    let hitTarget = false;

    if (hitMirror) {
      endX = mx;
      endY = my + dy * (mx - tx);
      const dot = dx * nx + dy * ny;
      if (dot < -0.05) {
        const rx = dx - 2 * dot * nx;
        const ry = dy - 2 * dot * ny;
        refl = { x: endX + rx * 220, y: endY + ry * 220 };
        if (Math.abs(rx) < 0.12 && ry < -0.9) hitTarget = true;
      }
    }

    // Target at (235, 58)
    ctx.beginPath();
    ctx.arc(235, 58, 16, 0, Math.PI * 2);
    ctx.fillStyle = hitTarget ? "#34f5a3" : "#2e1a22";
    ctx.fill();
    ctx.strokeStyle = hitTarget ? "#a6ffdb" : "#ff6b6b";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Beam
    ctx.strokeStyle = hitTarget ? "#34f5a3" : "#ff8c42";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(endX, endY);
    if (refl) ctx.lineTo(refl.x, refl.y);
    ctx.stroke();

    // Mirror
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(nRad);
    ctx.fillStyle = "#2b3b4a";
    ctx.fillRect(-5, -28, 5, 56);
    ctx.fillStyle = "#74ecff";
    ctx.fillRect(0, -28, 4, 56);
    ctx.restore();

    // Theodolite
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(rad);
    ctx.fillStyle = "#e4b44f";
    ctx.fillRect(-10, -6, 28, 12);
    ctx.restore();
  }

  startLevel(levelNum) {
    this.audio.init();
    this.currentLevelNum = levelNum;
    const cfg = this.levelManager.getLevel(levelNum);
    this.currentLevelCfg = cfg;

    this.wind = new WindSystem(cfg.wind);
    this.cables = cfg.cables.map((c) => new CableSystem(c));
    this.gondolas = cfg.gondolas.map((g) => new Gondola(this.cables[g.cableIdx], g));
    this.theodolites = cfg.theodolites.map((t) => new Theodolite(t));
    this.mirrors = cfg.mirrors.map((m) => new MirrorPanel(m));
    this.switches = cfg.switches.map((s) => {
      const m = this.mirrors.find((mir) => mir.id === s.mirrorId);
      return new MirrorSwitch(s, m);
    });
    const targetRadius = clamp(Math.round((cfg.toleranceDeg || 3) * 6), 14, 26);
    this.targets = cfg.targets.map((t) => new TargetEndpoint({ ...t, radius: t.radius ?? targetRadius }));
    this.obstacles = cfg.obstacles || [];

    this.selectedTheoIdx = 0;
    this.selectedSwitchIdx = 0;
    this.elapsedTime = 0;
    this.switchOps = 0;
    this.stability = 100;
    this.windPenaltyCount = 0;
    this.fireworks = [];

    this.hud.setupLevel(cfg, this.theodolites, this.mirrors, this.switches, this.targets);
    this.showScreen("playing");
  }

  restartLevel() {
    this.startLevel(this.currentLevelNum);
  }

  returnToMenu() {
    this._refreshMenuSummary();
    this.showScreen("menu");
  }

  togglePause() {
    if (this.state === "playing") {
      this.showScreen("paused");
    } else if (this.state === "paused") {
      this.showScreen("playing");
    }
  }

  getSelectedTheodolite() {
    return this.theodolites[this.selectedTheoIdx] || null;
  }

  aimSelectedToward(lx, ly) {
    const theo = this.getSelectedTheodolite();
    if (!theo || theo.locked) return;
    const dist = Math.hypot(lx - theo.x, ly - theo.y);
    if (dist < 14) return;
    const angle = radToDeg(Math.atan2(ly - theo.y, lx - theo.x));
    theo.setAngle(angle);
  }

  activateSwitch(idx) {
    const sw = this.switches[idx];
    if (!sw) return;
    this.selectedSwitchIdx = idx;
    sw.activate();
    this.switchOps++;
    this.audio.playSwitch();
    this.audio.playMirrorRotate();
  }

  handleCanvasClick(lx, ly) {
    // 1. Check Mirror Switches
    for (let i = 0; i < this.switches.length; i++) {
      if (this.switches[i].containsPoint(lx, ly)) {
        this.activateSwitch(i);
        return true;
      }
    }

    // 2. Check Theodolites
    for (let i = 0; i < this.theodolites.length; i++) {
      const t = this.theodolites[i];
      if (Math.hypot(lx - t.x, ly - t.y) <= 34) {
        this.selectedTheoIdx = i;
        this.audio.playClick();
        return true;
      }
    }

    // 3. Check Mirrors (select linked switch)
    for (let i = 0; i < this.mirrors.length; i++) {
      const m = this.mirrors[i];
      if (Math.hypot(lx - m.x, ly - m.y) <= 40) {
        const swIdx = this.switches.findIndex((s) => s.mirror === m);
        if (swIdx >= 0) {
          this.selectedSwitchIdx = swIdx;
          this.audio.playClick();
        }
        return true;
      }
    }
    return false;
  }

  handleKeyDown(code) {
    if (code === "Escape") {
      if (this.state === "playing" || this.state === "paused") {
        this.returnToMenu();
      } else if (["levels", "tutorial", "settings", "credits"].includes(this.state)) {
        this.showScreen(this.returnScreen === "paused" ? "paused" : "menu");
      }
      return;
    }

    if (code === "KeyP" && (this.state === "playing" || this.state === "paused")) {
      this.togglePause();
      return;
    }

    if (this.state !== "playing") return;

    if (code === "KeyR") {
      this.restartLevel();
    } else if (code === "Space") {
      this.confirmSelectedAlignment();
    } else if (code === "KeyE") {
      if (this.switches.length > 0) {
        this.activateSwitch(this.selectedSwitchIdx);
      }
    } else if (code === "Tab") {
      if (this.theodolites.length > 1) {
        this.selectedTheoIdx = (this.selectedTheoIdx + 1) % this.theodolites.length;
        this.audio.playClick();
      }
    } else if (code.startsWith("Digit")) {
      const n = parseInt(code.replace("Digit", ""), 10) - 1;
      if (n >= 0 && n < this.switches.length) {
        this.activateSwitch(n);
      }
    }
  }

  confirmSelectedAlignment() {
    const theo = this.getSelectedTheodolite();
    if (!theo) return;

    if (theo.locked) {
      // Unlock to allow re-aiming
      const prevTgt = this.targets.find((t) => t.id === theo.lockedTargetId);
      if (prevTgt) prevTgt.locked = false;
      theo.locked = false;
      theo.lockedAngle = null;
      theo.lockedTargetId = null;
      this.audio.playClick();
      return;
    }

    if (!theo.laserActive) {
      theo.laserActive = true;
      this.audio.playLaserFire();
      return;
    }

    // Check if wind is too violent on stabilityRisk levels
    if (this.currentLevelCfg.stabilityRisk && this.wind.strength > 0.62) {
      this.stability = Math.max(0, this.stability - 22);
      this.windPenaltyCount++;
      this.audio.playError();
      this.audio.playCableCreak();
      if (this.stability <= 0) {
        this._triggerGameOver("Crosswind gust overloaded cable stability during alignment lock.");
      }
      return;
    }

    // Check if hitting target cleanly
    if (theo.onTargetReady && theo.lastHitTargetId) {
      const tgt = this.targets.find((t) => t.id === theo.lastHitTargetId);
      if (tgt && !tgt.locked) {
        theo.locked = true;
        theo.lockedAngle = theo.effectiveAngle;
        theo.lockedTargetId = tgt.id;
        tgt.locked = true;

        // Also lock any relay gates lit by this same theodolite
        this.targets.forEach((other) => {
          if (other.isRelayGate && other.litByTheoId === theo.id) {
            other.locked = true;
          }
        });

        this.stability = Math.min(100, this.stability + 8);
        this.audio.playTargetLock();

        // Auto-advance selection to next unlocked theodolite
        const nextUnlocked = this.theodolites.findIndex((t) => !t.locked);
        if (nextUnlocked >= 0) this.selectedTheoIdx = nextUnlocked;

        // Check level win
        if (this.targets.every((t) => t.locked)) {
          this._triggerLevelWin();
        }
      }
    } else {
      this.audio.playError();
      if (this.currentLevelCfg.stabilityRisk) {
        this.stability = Math.max(0, this.stability - 10);
        if (this.stability <= 0) {
          this._triggerGameOver("Repeated misaligned locks depleted instrument stability.");
        }
      }
    }
  }

  _triggerLevelWin() {
    this.audio.playLevelComplete();
    const baseScore = 1000 * this.currentLevelNum;
    const timeBonus = Math.max(0, Math.round((160 - this.elapsedTime) * 8));
    const switchBonus = Math.max(0, 450 - this.switchOps * 25);
    const windBonus = Math.round(this.stability * 6);
    const totalScore = baseScore + timeBonus + switchBonus + windBonus;

    let stars = 1;
    if (this.stability >= 70 && this.elapsedTime < (this.currentLevelCfg.timeLimit || 180)) stars = 2;
    if (this.stability >= 88 && this.windPenaltyCount === 0 && this.elapsedTime < 110) stars = 3;

    this.levelManager.recordCompletion(this.currentLevelNum, stars, totalScore, this.elapsedTime);

    if (this.currentLevelNum === 10) {
      this._spawnFireworks();
      this._showVictoryModal();
      return;
    }

    document.getElementById("win-sector-label").textContent = `SECTOR ${String(this.currentLevelNum).padStart(2, "0")} SECURED`;
    document.getElementById("win-title").textContent = `${this.currentLevelCfg.name} COMPLETE`;
    document.getElementById("win-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
    document.getElementById("win-breakdown").innerHTML = `
      <div class="score-row"><span>Completion Time</span><span class="mono">${this.elapsedTime.toFixed(1)}s</span></div>
      <div class="score-row"><span>Mirror Switch Operations</span><span class="mono">${this.switchOps}</span></div>
      <div class="score-row"><span>Cable Stability &amp; Wind Bonus</span><span class="mono">+${windBonus}</span></div>
      <div class="score-row"><span>Efficiency &amp; Speed Bonus</span><span class="mono">+${timeBonus + switchBonus}</span></div>
      <div class="score-row total"><span>TOTAL SECTOR SCORE</span><span class="mono">${totalScore.toLocaleString()}</span></div>
    `;
    this.showScreen("win");
  }

  _showVictoryModal() {
    let totalStars = 0;
    let totalScore = 0;
    Object.values(this.levelManager.progress.results).forEach((r) => {
      totalStars += r.stars || 0;
      totalScore += r.score || 0;
    });
    document.getElementById("victory-stars").textContent = `${totalStars} / 30 ★`;
    document.getElementById("victory-summary").innerHTML = `
      <div class="score-row"><span>Sectors Completed</span><span class="mono">10 / 10</span></div>
      <div class="score-row"><span>Final Sector Time</span><span class="mono">${this.elapsedTime.toFixed(1)}s</span></div>
      <div class="score-row total"><span>CUMULATIVE CAMPAIGN SCORE</span><span class="mono">${totalScore.toLocaleString()}</span></div>
    `;
    this.showScreen("victory");
  }

  _spawnFireworks() {
    for (let i = 0; i < 6; i++) {
      this.fireworks.push({
        x: 200 + Math.random() * 880,
        y: 120 + Math.random() * 240,
        r: 4,
        maxR: 70 + Math.random() * 40,
        color: ["#34f5a3", "#e4b44f", "#4cd4ff", "#ff8b60"][i % 4],
        alpha: 1
      });
    }
  }

  _triggerGameOver(reason) {
    this.audio.playGameOver();
    document.getElementById("gameover-reason").textContent = reason;
    this.showScreen("gameover");
  }

  _loop(ts) {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.globalTime += dt;

    this._update(dt);
    this._render();

    if (this.state === "tutorial") {
      this._drawTutorialDemo(dt);
    }

    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    if (this.state === "playing") {
      this.elapsedTime += dt;
      this.controller.update(dt);
      this.wind.update(dt);
      this.audio.updateWindAudio(this.wind.strength);

      for (const c of this.cables) c.update(dt, this.wind);
      for (const g of this.gondolas) g.update(dt, this.wind);
      for (const t of this.theodolites) t.update(dt, this.globalTime, this.wind);
      for (const m of this.mirrors) m.update(dt);
      for (const s of this.switches) s.update(dt);
      for (const tgt of this.targets) tgt.update(dt);

      const obstacleGondolas = this.gondolas.filter((g) => g.isObstacle);
      this.laserSystem.traceAll(this.theodolites, this.mirrors, this.targets, this.obstacles, obstacleGondolas);

      if (this.currentLevelCfg.timeLimit > 0 && this.elapsedTime >= this.currentLevelCfg.timeLimit) {
        this._triggerGameOver("Time limit expired before all storm viaducts were locked.");
      }

      this.hud.update(this.currentLevelCfg, this.theodolites, this.mirrors, this.switches, this.targets);
    } else if (this.state === "victory") {
      this.wind.update(dt);
      for (const f of this.fireworks) {
        f.r += dt * 75;
        f.alpha -= dt * 0.65;
        if (f.alpha <= 0) {
          f.x = 180 + Math.random() * 920;
          f.y = 100 + Math.random() * 260;
          f.r = 4;
          f.alpha = 1;
        }
      }
    } else {
      // Animate menu backdrop
      this.wind.update(dt);
      this.audio.updateWindAudio(this.state === "menu" ? 0.12 : 0.05);
      for (const c of this.menuCables) c.update(dt, this.wind);
      for (const g of this.menuGondolas) g.update(dt, this.wind);
    }
  }

  _drawEnvironment(ctx, palette) {
    // Full-viewport sky gradient
    const sky = ctx.createLinearGradient(0, -140, 0, LOGICAL_HEIGHT + 120);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(0.55, palette.skyMid);
    sky.addColorStop(1, palette.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(-400, -200, LOGICAL_WIDTH + 800, LOGICAL_HEIGHT + 400);

    // Sun / moon atmospheric glow
    const sunGrad = ctx.createRadialGradient(palette.sunX, palette.sunY, 6, palette.sunX, palette.sunY, 180);
    sunGrad.addColorStop(0, "rgba(255, 236, 179, 0.85)");
    sunGrad.addColorStop(0.25, "rgba(255, 200, 120, 0.25)");
    sunGrad.addColorStop(1, "rgba(255, 180, 90, 0)");
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(palette.sunX, palette.sunY, 180, 0, Math.PI * 2);
    ctx.fill();

    // Drifting alpine clouds
    ctx.fillStyle = "rgba(225, 238, 250, 0.09)";
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 290 + this.globalTime * (6 + i * 1.5)) % (LOGICAL_WIDTH + 400)) - 200;
      const cy = 95 + (i % 3) * 58;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 110 + (i % 2) * 45, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Far snow-capped mountain range
    ctx.fillStyle = palette.ridgeFar;
    ctx.beginPath();
    ctx.moveTo(-400, LOGICAL_HEIGHT + 200);
    ctx.lineTo(-400, 420);
    ctx.lineTo(-80, 290);
    ctx.lineTo(140, 390);
    ctx.lineTo(360, 210);
    ctx.lineTo(540, 345);
    ctx.lineTo(750, 185);
    ctx.lineTo(950, 330);
    ctx.lineTo(1160, 205);
    ctx.lineTo(1480, 340);
    ctx.lineTo(1680, 270);
    ctx.lineTo(1680, LOGICAL_HEIGHT + 200);
    ctx.closePath();
    ctx.fill();

    // Snow caps on far peaks
    ctx.fillStyle = "rgba(220, 236, 250, 0.28)";
    [
      [360, 210, 48],
      [750, 185, 58],
      [1160, 205, 52]
    ].forEach(([px, py, size]) => {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - size, py + size * 0.78);
      ctx.lineTo(px - size * 0.25, py + size * 0.56);
      ctx.lineTo(px + size * 0.15, py + size * 0.7);
      ctx.lineTo(px + size, py + size * 0.8);
      ctx.closePath();
      ctx.fill();
    });

    // Mid-ground jagged ridge & valley fog
    ctx.fillStyle = palette.ridgeNear;
    ctx.beginPath();
    ctx.moveTo(-400, LOGICAL_HEIGHT + 200);
    ctx.lineTo(-400, 500);
    ctx.lineTo(120, 415);
    ctx.lineTo(310, 530);
    ctx.lineTo(520, 465);
    ctx.lineTo(680, 585);
    ctx.lineTo(890, 435);
    ctx.lineTo(1090, 520);
    ctx.lineTo(1680, 410);
    ctx.lineTo(1680, LOGICAL_HEIGHT + 200);
    ctx.closePath();
    ctx.fill();

    // Deep chasm mist gradient
    const mist = ctx.createLinearGradient(0, 470, 0, LOGICAL_HEIGHT + 40);
    mist.addColorStop(0, "rgba(180, 212, 238, 0)");
    mist.addColorStop(1, "rgba(14, 28, 43, 0.72)");
    ctx.fillStyle = mist;
    ctx.fillRect(-400, 470, LOGICAL_WIDTH + 800, 320);

    // Foreground left & right station cliff ledges
    const cliffGrad = ctx.createLinearGradient(0, 140, 0, LOGICAL_HEIGHT);
    cliffGrad.addColorStop(0, "#233445");
    cliffGrad.addColorStop(1, "#0b141e");
    ctx.fillStyle = cliffGrad;

    // Left cliff flank
    ctx.beginPath();
    ctx.moveTo(-400, 110);
    ctx.lineTo(145, 130);
    ctx.lineTo(165, 290);
    ctx.lineTo(148, 460);
    ctx.lineTo(180, 620);
    ctx.lineTo(135, LOGICAL_HEIGHT + 100);
    ctx.lineTo(-400, LOGICAL_HEIGHT + 100);
    ctx.closePath();
    ctx.fill();

    // Right cliff flank
    ctx.beginPath();
    ctx.moveTo(1680, 110);
    ctx.lineTo(1115, 130);
    ctx.lineTo(1090, 320);
    ctx.lineTo(1110, 510);
    ctx.lineTo(1075, LOGICAL_HEIGHT + 100);
    ctx.lineTo(1680, LOGICAL_HEIGHT + 100);
    ctx.closePath();
    ctx.fill();
  }

  _drawObstacles(ctx) {
    for (const obs of this.obstacles) {
      ctx.save();
      const grad = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.w, obs.y + obs.h);
      grad.addColorStop(0, "#35495c");
      grad.addColorStop(0.5, "#213140");
      grad.addColorStop(1, "#111c26");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#5c768f";
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(obs.x + 8, obs.y);
      ctx.lineTo(obs.x + obs.w - 10, obs.y + 4);
      ctx.lineTo(obs.x + obs.w, obs.y + obs.h * 0.4);
      ctx.lineTo(obs.x + obs.w - 6, obs.y + obs.h);
      ctx.lineTo(obs.x + 12, obs.y + obs.h - 4);
      ctx.lineTo(obs.x, obs.y + obs.h * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rock strata lines
      ctx.strokeStyle = "rgba(180, 206, 228, 0.14)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(obs.x + 12, obs.y + obs.h * 0.3);
      ctx.lineTo(obs.x + obs.w - 12, obs.y + obs.h * 0.36);
      ctx.moveTo(obs.x + 10, obs.y + obs.h * 0.65);
      ctx.lineTo(obs.x + obs.w - 14, obs.y + obs.h * 0.7);
      ctx.stroke();
      ctx.restore();
    }
  }

  _render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.save();
    ctx.translate(this.viewTransform.offsetX, this.viewTransform.offsetY);
    ctx.scale(this.viewTransform.scale, this.viewTransform.scale);

    const inGameplay = ["playing", "paused", "win", "victory", "gameover"].includes(this.state) && this.currentLevelCfg;
    const palette = inGameplay ? this.currentLevelCfg.palette : this.menuPalette;

    this._drawEnvironment(ctx, palette);

    if (inGameplay) {
      // Background cables & gondolas
      this.cables.filter((c) => c.isBackground).forEach((c) => c.draw(ctx));
      this.gondolas.filter((g) => g.cable.isBackground).forEach((g) => g.draw(ctx));

      // Foreground cables
      this.cables.filter((c) => !c.isBackground).forEach((c) => c.draw(ctx));

      // Rock obstacles
      this._drawObstacles(ctx);

      // Switches, Mirrors, Targets
      this.switches.forEach((sw, idx) => sw.draw(ctx, idx === this.selectedSwitchIdx));
      this.mirrors.forEach((m) => {
        const linkedSw = this.switches[this.selectedSwitchIdx]?.mirror === m;
        m.draw(ctx, linkedSw);
      });
      this.targets.forEach((tgt) => tgt.draw(ctx));

      // Foreground gondolas
      this.gondolas.filter((g) => !g.cable.isBackground).forEach((g) => g.draw(ctx));

      // Theodolites & Laser beams
      this.laserSystem.draw(ctx, this.globalTime);
      this.theodolites.forEach((t, idx) => t.draw(ctx, idx === this.selectedTheoIdx, this.showGuides));

      // Wind streaks & weather
      this.wind.draw(ctx);

      // Victory fireworks
      if (this.state === "victory") {
        for (const f of this.fireworks) {
          ctx.save();
          ctx.strokeStyle = f.color;
          ctx.globalAlpha = Math.max(0, f.alpha);
          ctx.lineWidth = 2.5;
          for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(ang) * (f.r * 0.4), f.y + Math.sin(ang) * (f.r * 0.4));
            ctx.lineTo(f.x + Math.cos(ang) * f.r, f.y + Math.sin(ang) * f.r);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    } else {
      // Animated Main Menu Scene
      this.menuCables.forEach((c) => c.draw(ctx));
      this.menuGondolas.forEach((g) => g.draw(ctx));
      this.wind.draw(ctx);
    }

    ctx.restore();
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.GondolaGame = new GameManager();
});

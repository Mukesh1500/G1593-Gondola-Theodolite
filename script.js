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


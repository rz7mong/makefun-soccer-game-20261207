// ball.js — ball physics, passing and shooting.
// Height is modelled as z >= 0: a rising shot's sprite stays sharp while its
// ground shadow shrinks (shadowScale falls with z) and drops 18–24px below it.

import { clamp, dist, range } from './random.js';
import { PITCH, TEAMS, opponentsOf } from './teams.js';

export const BALL_RADIUS = 10; // 9–11px so it stays readable in thumbnails

export function makeBall() {
  return {
    x: PITCH.cx,
    y: PITCH.cy,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null, // player object, or null while loose
    lastTouch: null, // 'SEN' | 'TAN'
    trail: [], // {x, y} recent positions for the tapering motion trail
    powerRing: 0, // fading shot-power ring at the shooter's feet (0..1)
    powerRingX: 0,
    powerRingY: 0,
    shotBy: null,
    lofted: false,
    noCapture: null, // player who just passed/shot: may not instantly recapture
    noCaptureT: 0,
  };
}

// Rising-shot arc: flat speed 560–980 px/s by charge, vertical 145–330 px/s,
// gravity 780 px/s^2. Returns the velocity triple + expected flight time.
export function computeRisingShotArc(fromX, fromY, targetX, targetY, power) {
  const d = Math.max(40, dist(fromX, fromY, targetX, targetY));
  const speed = 560 + 420 * power;
  const vz = 145 + 185 * power;
  const flight = d / speed;
  return {
    vx: ((targetX - fromX) / d) * speed,
    vy: ((targetY - fromY) / d) * speed,
    vz,
    flight,
  };
}

function clearestLaneMate(state, passer, mates) {
  // The teammate whose pass lane is least blocked by opponents.
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    if (m === passer) continue;
    let clearance = Infinity;
    for (const o of opponentsOf(state, passer.team)) {
      const dx = m.x - passer.x;
      const dy = m.y - passer.y;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((o.x - passer.x) * dx + (o.y - passer.y) * dy) / len2;
      t = clamp(t, 0, 1);
      const px = passer.x + dx * t;
      const py = passer.y + dy * t;
      clearance = Math.min(clearance, dist(o.x, o.y, px, py));
    }
    const score = clearance - dist(passer.x, passer.y, m.x, m.y) * 0.15;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Pass to the best teammate in the aim direction: the ball travels (never
// teleports), leading a running mate by up to 68px into open space.
export function passToTeammate(state, passer, aimX, aimY, opts) {
  const rng = state.rng;
  const mates = state.players.filter((p) => p.team === passer.team && p !== passer && p.role !== 'GK');
  const aimLen = Math.max(1, dist(passer.x, passer.y, aimX, aimY));
  const ax = (aimX - passer.x) / aimLen;
  const ay = (aimY - passer.y) / aimLen;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const d = dist(passer.x, passer.y, m.x, m.y);
    const dot = ((m.x - passer.x) * ax + (m.y - passer.y) * ay) / Math.max(1, d);
    if (dot < 0.2) continue; // must be roughly in the aim direction
    let clearance = Infinity;
    for (const o of opponentsOf(state, passer.team)) {
      const dx = m.x - passer.x;
      const dy = m.y - passer.y;
      const len2 = dx * dx + dy * dy || 1;
      let t = clamp(((o.x - passer.x) * dx + (o.y - passer.y) * dy) / len2, 0, 1);
      clearance = Math.min(clearance, dist(o.x, o.y, passer.x + dx * t, passer.y + dy * t));
    }
    const score = dot * 2 - d / 600 + Math.min(clearance, 120) / 240;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  if (!best) best = clearestLaneMate(state, passer, mates) || mates[0];
  if (!best) return null;
  const mateSpeed = Math.hypot(best.vx, best.vy);
  const d = dist(passer.x, passer.y, best.x, best.y);
  const speed = clamp(450 + d * 0.55, 450, 720);
  const flight = d / speed;
  // Lead into space: a running mate gets up to 68px ahead of their run;
  // a still mate gets a static 14px lead toward the attack.
  let lead = 14;
  if (mateSpeed > 30) {
    lead = clamp(mateSpeed * flight * 0.92, 12, 68);
  }
  const lx = best.x + (mateSpeed > 30 ? (best.vx / mateSpeed) * lead : TEAMS[passer.team].attackDir * lead);
  const ly = best.y + (mateSpeed > 30 ? (best.vy / mateSpeed) * lead : 0);
  const td = Math.max(1, dist(passer.x, passer.y, lx, ly));
  const ball = state.ball;
  ball.owner = null;
  passer.dir = Math.atan2(ly - passer.y, lx - passer.x); // face the pass
  ball.x = passer.x + Math.cos(passer.dir) * 14;
  ball.y = passer.y + Math.sin(passer.dir) * 14;
  ball.z = 0;
  ball.vx = ((lx - ball.x) / td) * speed;
  ball.vy = ((ly - ball.y) / td) * speed;
  ball.vz = opts && opts.lofted ? 190 : 0;
  ball.lofted = !!(opts && opts.lofted);
  ball.noCapture = passer; // the passer may not recapture their own pass
  ball.noCaptureT = 0.3;
  ball.lastTouch = passer.team;
  ball.trail = [];
  ball.shotBy = null;
  passer.dust = 0.25;
  state.passTarget = best;
  state.passLaneT = 0.9;
  state.stats.passes[passer.team]++;
  return best;
}

// Shoot at the opposing goal. Hold C = more power + higher ball;
// a quick tap = a placed shot (minimum power 0.25). aimBias steers the
// shot: -1 = top corner, +1 = bottom corner, 0 = central with spread.
// Holding Up/Down while releasing C aims for the corner — the skill way
// to beat a keeper who reads central shots.
export function shootAtGoal(state, shooter, power, aimSpread, aimBias) {
  const rng = state.rng;
  const team = TEAMS[shooter.team];
  const goalX = team.goalX;
  const spread = aimSpread === undefined ? 26 : aimSpread;
  let targetY;
  if (aimBias === -1) targetY = PITCH.cy - PITCH.goalHalf + 16;
  else if (aimBias === 1) targetY = PITCH.cy + PITCH.goalHalf - 16;
  else targetY = PITCH.cy + range(rng, -spread, spread) * (power > 0.7 ? 1.4 : 1);
  targetY += range(rng, -8, 8);
  targetY = clamp(targetY, PITCH.cy - PITCH.goalHalf + 8, PITCH.cy + PITCH.goalHalf - 8);
  const arc = computeRisingShotArc(shooter.x, shooter.y, goalX, targetY, power);
  const ball = state.ball;
  ball.owner = null;
  shooter.dir = Math.atan2(targetY - shooter.y, goalX - shooter.x);
  ball.x = shooter.x + Math.cos(shooter.dir) * 14;
  ball.y = shooter.y + Math.sin(shooter.dir) * 14;
  ball.z = 2;
  ball.vx = arc.vx;
  ball.vy = arc.vy;
  ball.vz = arc.vz;
  ball.noCapture = shooter;
  ball.noCaptureT = 0.3;
  ball.lastTouch = shooter.team;
  ball.trail = [];
  ball.shotBy = shooter;
  ball.powerRing = 1;
  ball.powerRingX = shooter.x;
  ball.powerRingY = shooter.y;
  shooter.dust = 0.3;
  state.stats.shots[shooter.team]++;
  state.crowd.ripple = 1;
  return arc;
}

export function updateBall(state, dt) {
  const ball = state.ball;
  if (ball.noCaptureT > 0) {
    ball.noCaptureT -= dt;
    if (ball.noCaptureT <= 0) ball.noCapture = null;
  }
  if (ball.owner) {
    // The ball rides with its owner, slightly ahead in the facing direction.
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.dir) * 13;
    ball.y = o.y + Math.sin(o.dir) * 13;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    return;
  }
  // Loose ball: friction + gravity on z, trail while fast.
  const damp = Math.exp(-1.35 * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 780 * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 240) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }
  if (speed < 18 && ball.z === 0) {
    ball.vx = 0;
    ball.vy = 0;
  }
  if (ball.powerRing > 0) ball.powerRing = Math.max(0, ball.powerRing - dt * 1.4);
}

export function shadowScale(ball) {
  // The ground shadow shrinks to 0.5x as the ball rises.
  return Math.max(0.5, 1 - ball.z / 220);
}

export function shadowOffsetY(ball) {
  // The shadow drops 18–24px below the ball at full rise.
  return 8 + Math.min(1, ball.z / 120) * 16;
}

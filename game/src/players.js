// players.js — player movement, stamina, tackling, keeper dives and AI.
// Human controls the outfield player nearest the ball (auto-switch).
// The keeper is always AI.

import { clamp, dist, range } from './random.js';
import { PITCH, TEAMS, goalkeeperOf, opponentsOf, teamOf } from './teams.js';
import { passToTeammate, shootAtGoal } from './ball.js';

export const BASE_SPEED = 205;
export const SPRINT_MULT = 1.45;
export const PRESS_SPEED = 196; // DESIGN-tested: just below a sprinting human (297), just above a dribbling carrier (184.5) — pressing feels real but a sprint or a pass beats it
export const GK_SPEED = 185;
export const DIVE_SPEED = 350;
export const TACKLE_SPEED = 410;

// Stamina (max 100): drains 28/s sprinting, regens 24/s idle, 14/s walking.
// After hitting 0, sprint only unlocks again at 15 (hysteresis).
// Stamina keeps updating even while stunned — never skip this call.
export function sprintStamina(p, dt, wantsSprint) {
  const sprinting = wantsSprint && !p.sprintLock && p.stamina > 0 && p.state === 'normal';
  if (sprinting) {
    p.stamina = Math.max(0, p.stamina - 28 * dt);
    if (p.stamina <= 0) p.sprintLock = true;
  } else if (p.moving) {
    p.stamina = Math.min(100, p.stamina + 14 * dt);
  } else {
    p.stamina = Math.min(100, p.stamina + 24 * dt);
  }
  if (p.sprintLock && p.stamina >= 15) p.sprintLock = false;
  p.sprinting = sprinting;
  return sprinting;
}

function speedOf(p, withBall) {
  let s = BASE_SPEED * (p.sprinting ? SPRINT_MULT : 1);
  if (withBall) s *= 0.9;
  if (p.stamina < 25) s *= 0.8; // tired players run slower
  return s;
}

function moveToward(p, tx, ty, speed, dt) {
  const d = dist(p.x, p.y, tx, ty);
  if (d < 2) {
    p.moving = false;
    return true;
  }
  const vx = ((tx - p.x) / d) * speed;
  const vy = ((ty - p.y) / d) * speed;
  p.x = clamp(p.x + vx * dt, PITCH.left + 12, PITCH.right - 12);
  p.y = clamp(p.y + vy * dt, PITCH.top + 12, PITCH.bottom - 12);
  p.dir = Math.atan2(vy, vx);
  p.vx = vx;
  p.vy = vy;
  p.moving = true;
  p.animPhase += dt * (p.sprinting ? 16 : 10);
  return d < 6;
}

// The nearest outfield teammate closes down the ball carrier, cutting the
// angle tight. Visually distinct from a tackle: a press is a tight closing
// angle, a tackle is a lunging slide.
export function pressBallCarrier(state, presser, dt) {
  const ball = state.ball;
  const carrier = ball.owner;
  if (!carrier || carrier.team === presser.team) return;
  // Aim slightly ahead of the carrier to cut the angle, not at their heels.
  const leadX = carrier.x + carrier.vx * 0.18;
  const leadY = carrier.y + carrier.vy * 0.18;
  moveToward(presser, leadX, leadY, PRESS_SPEED, dt);
}

// Keeper dive: after a 0.16s reaction delay the keeper dives toward the
// predicted intercept point — and stops EXACTLY there (clamped to the dive
// target), never overshooting past the post.
export function diveGoalkeeper(state, gk, targetY) {
  gk.state = 'diving';
  gk.stateT = 0;
  gk.diveFromY = gk.y;
  gk.diveTargetY = clamp(targetY, PITCH.cy - PITCH.goalHalf - 6, PITCH.cy + PITCH.goalHalf + 6);
}

export function updateGoalkeeper(state, gk, dt) {
  const ball = state.ball;
  const team = TEAMS[gk.team];
  const lineX = team.ownGoalX + (team.ownGoalX < 640 ? 34 : -34);
  if (gk.state === 'diving') {
    gk.stateT += dt;
    // Dive at 350 px/s: the duration scales with distance (0.42s max),
    // so a short dive to a near-post shot is fast instead of a slow
    // fixed-duration drift that never arrives in time.
    const total = Math.min(0.42, Math.max(0.1, Math.abs(gk.diveTargetY - gk.diveFromY) / DIVE_SPEED));
    const t = Math.min(1, gk.stateT / total);
    // Ease to the target and clamp: the dive ends exactly at diveTargetY.
    gk.y = gk.diveFromY + (gk.diveTargetY - gk.diveFromY) * (t * t * (3 - 2 * t));
    gk.x = lineX;
    if (t >= 1) {
      gk.state = 'recovering';
      gk.stateT = 0;
    }
    return;
  }
  if (gk.state === 'recovering') {
    gk.stateT += dt;
    if (gk.stateT > 0.34) {
      gk.state = 'normal';
      gk.stateT = 0;
    }
    return;
  }
  // Normal positioning: on the line between ball and goal centre.
  const ty = clamp(ball.y, PITCH.cy - 70, PITCH.cy + 70);
  moveToward(gk, lineX, ty, GK_SPEED, dt);
  // A shot at this goal: react after 0.16s, then dive at the intercept.
  // "Towards" means the ball's velocity heads for this goal line — a shot
  // approaches from upfield, so position alone would read it backwards.
  if (ball.owner === null && ball.shotBy && ball.shotBy.team !== gk.team) {
    const toGoal = team.ownGoalX - ball.x;
    const towards = toGoal * ball.vx > 0;
    if (towards && Math.abs(ball.vx) > 200) {
      if (gk.diveDelay === undefined) gk.diveDelay = 0.16;
      gk.diveDelay -= dt;
      if (gk.diveDelay <= 0) {
        const flight = Math.abs(team.ownGoalX - ball.x) / Math.max(1, Math.abs(ball.vx));
        const interceptY = ball.y + ball.vy * flight;
        diveGoalkeeper(state, gk, interceptY);
        gk.diveDelay = undefined;
      }
    } else {
      gk.diveDelay = undefined;
    }
  }
}

// Keeper catch during a dive: radius 26px, max catch height 68px.
export function keeperCatchCheck(state, gk) {
  const ball = state.ball;
  if (gk.state !== 'diving' || ball.owner) return false;
  if (dist(gk.x, gk.y, ball.x, ball.y) < 26 && ball.z < 68) {
    ball.owner = gk;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.z = 0;
    ball.shotBy = null;
    ball.trail = [];
    gk.state = 'normal';
    gk.receiveT = 0;
    return true;
  }
  return false;
}

// Spread teammates across passing lanes: each position has a different home
// anchor plus a dynamic support offset driven by the ball, so mates never
// bunch up next to the carrier.
export function updateTeammateSpacing(state, p, dt) {
  const ball = state.ball;
  const team = TEAMS[p.team];
  const spread = p.role === 'DF' ? 0.35 : p.role === 'MF' ? 0.75 : 1.0;
  const pushX = (ball.x - PITCH.cx) * 0.22 * spread;
  const pushY = (ball.y - PITCH.cy) * 0.3 * spread;
  const laneShift = p.num % 2 === 0 ? -46 : 46;
  const tx = clamp(p.homeX + pushX + team.attackDir * 30 * spread, PITCH.left + 20, PITCH.right - 20);
  const ty = clamp(p.homeY + pushY + laneShift * 0.45, PITCH.top + 20, PITCH.bottom - 20);
  moveToward(p, tx, ty, BASE_SPEED * 0.8, dt);
}

function nearestOpponentTo(state, team, x, y) {
  let best = null;
  let bd = Infinity;
  for (const o of opponentsOf(state, team)) {
    const d = dist(x, y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

// AI teammate behaviour: open up space in attack, mark / take over the press
// in defence. If the human-controlled player is beaten (behind the ball or
// more than 140px away), the nearest AI teammate takes over the press.
export function updateTeammateAI(state, p, dt) {
  const ball = state.ball;
  const myTeamHasBall = ball.owner && ball.owner.team === p.team;
  const active = state.active;
  // Loose ball: the intended receiver moves to meet the pass, and the
  // nearest AI teammate chases the loose ball — otherwise keeper
  // distributions and through balls are just handed to the opposition.
  if (!ball.owner) {
    if (state.passTarget === p) {
      moveToward(p, ball.x, ball.y, BASE_SPEED, dt);
      return;
    }
    let nearest = null;
    let nd = Infinity;
    for (const m of teamOf(state, p.team)) {
      if (m === active || m.role === 'GK') continue;
      const d = dist(m.x, m.y, ball.x, ball.y);
      if (d < nd) {
        nd = d;
        nearest = m;
      }
    }
    if (nearest === p) {
      moveToward(p, ball.x, ball.y, BASE_SPEED, dt);
      return;
    }
  }
  if (myTeamHasBall) {
    updateTeammateSpacing(state, p, dt);
    return;
  }
  // Defending: who presses?
  const carrier = ball.owner;
  let shouldPress = false;
  if (carrier && carrier.team !== p.team) {
    const activeBeaten =
      !active || active === p || dist(active.x, active.y, ball.x, ball.y) > 140 || active.x > ball.x + 10 ||
      (state.activeIdleT || 0) > 1.0; // human idle: AI takes over the press
    if (activeBeaten) {
      // Nearest AI teammate takes over.
      let nearest = null;
      let nd = Infinity;
      for (const m of teamOf(state, p.team)) {
        if (m === active || m.role === 'GK') continue;
        const d = dist(m.x, m.y, ball.x, ball.y);
        if (d < nd) {
          nd = d;
          nearest = m;
        }
      }
      shouldPress = nearest === p;
    } else {
      shouldPress = false;
    }
  }
  if (shouldPress && carrier) {
    pressBallCarrier(state, p, dt);
    // AI tackle: low rate so it feels fair, never a machine.
    p.tackleCooldown -= dt;
    if (dist(p.x, p.y, ball.x, ball.y) < 30 && p.tackleCooldown <= 0 && state.rng() < 0.035) {
      tryTackle(state, p);
      p.tackleCooldown = 0.58;
    }
    return;
  }
  // Otherwise mark the nearest opponent or drift back to the home anchor.
  const mark = nearestOpponentTo(state, p.team, p.homeX, p.homeY);
  if (mark && dist(p.x, p.y, mark.x, mark.y) > 90) {
    moveToward(p, mark.x + (p.homeX - mark.x) * 0.25, mark.y + (p.homeY - mark.y) * 0.25, BASE_SPEED * 0.85, dt);
  } else {
    updateTeammateSpacing(state, p, dt);
  }
}

// AI opponent (Rovers) behaviour.
export function updateOpponentAI(state, p, dt) {
  const ball = state.ball;
  const rng = state.rng;
  p.aiShootCooldown -= dt;
  p.aiPassCooldown -= dt;
  if (ball.owner === p) {
    // Carrying: dribble toward the Senja goal, pass if pressed, shoot in range.
    const goalX = TEAMS[p.team].goalX;
    const dGoal = dist(p.x, p.y, goalX, PITCH.cy);
    const nearest = nearestOpponentTo(state, p.team, p.x, p.y);
    const pressed = nearest && dist(p.x, p.y, nearest.x, nearest.y) < 48;
    // A carrier holds the ball briefly after receiving — no instant
    // pass carousel: pass only when pressed and settled (0.8s).
    if (pressed && p.aiPassCooldown <= 0 && p.receiveT > 0.8) {
      passToTeammate(state, p, p.x + TEAMS[p.team].attackDir * 200, p.y + range(rng, -120, 120));
      p.aiPassCooldown = 2.0;
      return;
    }
    // AI may only shoot 0.55s after receiving the ball — no instant shots.
    // Range 260px (not 320): the carrier must work closer, giving the
    // press time to arrive; cooldown 3.0s between AI shots.
    if (dGoal < 260 && p.receiveT > 0.55 && p.aiShootCooldown <= 0) {
      const power = clamp(0.45 + (260 - dGoal) / 500, 0.45, 0.95);
      shootAtGoal(state, p, power, 34); // AI aim gets an angle spread
      p.aiShootCooldown = 3.0;
      return;
    }
    const tx = goalX + (p.role === 'FW' ? 0 : 0);
    const ty = PITCH.cy + (p.y - PITCH.cy) * 0.4;
    moveToward(p, tx, ty, BASE_SPEED * 0.9, dt);
    return;
  }
  if (ball.owner && ball.owner.team !== p.team) {
    // Defending: nearest Rover presses the carrier, the rest mark.
    let nearest = null;
    let nd = Infinity;
    for (const m of teamOf(state, p.team)) {
      if (m.role === 'GK') continue;
      const d = dist(m.x, m.y, ball.x, ball.y);
      if (d < nd) {
        nd = d;
        nearest = m;
      }
    }
    if (nearest === p) {
      pressBallCarrier(state, p, dt);
      p.tackleCooldown -= dt;
      if (dist(p.x, p.y, ball.x, ball.y) < 30 && p.tackleCooldown <= 0 && rng() < 0.035) {
        tryTackle(state, p);
        p.tackleCooldown = 0.58;
      }
    } else {
      const mark = nearestOpponentTo(state, p.team, p.homeX, p.homeY);
      if (mark) moveToward(p, mark.x * 0.3 + p.homeX * 0.7, mark.y * 0.3 + p.homeY * 0.7, BASE_SPEED * 0.8, dt);
      else updateTeammateSpacing(state, p, dt);
    }
    return;
  }
  // Loose ball: the intended receiver moves to meet the pass; otherwise
  // the nearest Rover chases it.
  if (!ball.owner) {
    if (state.passTarget === p) {
      moveToward(p, ball.x, ball.y, BASE_SPEED, dt);
      return;
    }
    let nearest = null;
    let nd = Infinity;
    for (const m of teamOf(state, p.team)) {
      if (m.role === 'GK') continue;
      const d = dist(m.x, m.y, ball.x, ball.y);
      if (d < nd) {
        nd = d;
        nearest = m;
      }
    }
    if (nearest === p) moveToward(p, ball.x, ball.y, BASE_SPEED, dt);
    else updateTeammateSpacing(state, p, dt);
  }
}

// Tackle lunge: 410 px/s for 0.24s toward the ball. A well-timed tackle wins
// the ball; a late one leaves the tackler stumbling (risk vs reward).
export function tryTackle(state, p) {
  if (p.tackleCooldown > 0 || p.state !== 'normal') return;
  p.state = 'tackle';
  p.stateT = 0;
  p.tackleCooldown = 0.58;
  const ball = state.ball;
  const a = ball.owner ? Math.atan2(ball.y - p.y, ball.x - p.x) : p.dir;
  p.dir = a;
  p.vx = Math.cos(a) * TACKLE_SPEED;
  p.vy = Math.sin(a) * TACKLE_SPEED;
}

export function updateTackle(state, p, dt) {
  if (p.state === 'tackle') {
    p.stateT += dt;
    p.x = clamp(p.x + p.vx * dt, PITCH.left + 12, PITCH.right - 12);
    p.y = clamp(p.y + p.vy * dt, PITCH.top + 12, PITCH.bottom - 12);
    p.dust = Math.max(p.dust, 0.15);
    const ball = state.ball;
    if (ball.owner && ball.owner.team !== p.team && dist(p.x, p.y, ball.x, ball.y) < 26) {
      // Clean tackle: win the ball, stun the carrier briefly.
      const carrier = ball.owner;
      carrier.state = 'stunned';
      carrier.stateT = 0;
      ball.owner = p;
      ball.lastTouch = p.team;
      p.receiveT = 0;
      p.state = 'normal';
      p.stateT = 0;
      return;
    }
    if (p.stateT >= 0.24) {
      // Missed: stumble, then recover — the risk half of risk vs reward.
      p.state = 'stunned';
      p.stateT = 0;
    }
    return;
  }
  if (p.state === 'stunned') {
    p.stateT += dt;
    if (p.stateT > 0.5) {
      p.state = 'normal';
      p.stateT = 0;
    }
  }
}

// Keeper distribution: when the keeper holds the ball, opposing forwards
// must retreat outside the penalty box, and the keeper picks the teammate
// with the clearest lane (lofted if the lane is still tight).
export function keeperDistribution(state, gk, dt) {
  const ball = state.ball;
  if (ball.owner !== gk) return;
  gk.stateT += dt;
  // Force opposing forwards out of the penalty box.
  const boxX = TEAMS[gk.team].ownGoalX;
  const boxInner = boxX < 640 ? boxX + 150 : boxX - 150;
  for (const o of opponentsOf(state, gk.team)) {
    if (o.role !== 'FW') continue;
    const inside = boxX < 640 ? o.x < boxInner + 20 : o.x > boxInner - 20;
    if (inside && Math.abs(o.y - PITCH.cy) < 160) {
      const tx = boxX < 640 ? boxInner + 90 : boxInner - 90;
      moveToward(o, tx, o.y < PITCH.cy ? 200 : 560, BASE_SPEED, dt);
    }
  }
  if (gk.stateT > 0.8) {
    const mates = teamOf(state, gk.team).filter((m) => m.role !== 'GK');
    let best = null;
    let bestClear = -Infinity;
    for (const m of mates) {
      let clearance = Infinity;
      for (const o of opponentsOf(state, gk.team)) {
        const dx = m.x - gk.x;
        const dy = m.y - gk.y;
        const len2 = dx * dx + dy * dy || 1;
        const t = clamp(((o.x - gk.x) * dx + (o.y - gk.y) * dy) / len2, 0, 1);
        clearance = Math.min(clearance, dist(o.x, o.y, gk.x + dx * t, gk.y + dy * t));
      }
      if (clearance > bestClear) {
        bestClear = clearance;
        best = m;
      }
    }
    if (best) {
      passToTeammate(state, gk, best.x, best.y, { lofted: bestClear < 70 });
      gk.stateT = 0;
    }
  }
}

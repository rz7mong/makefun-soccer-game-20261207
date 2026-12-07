// main.js — bootstrap, fixed-step game loop, state machine
// (title / play / goal / fulltime / pause), human control and ball capture.

import { makeRng, clamp, dist } from './random.js';
import { PITCH, goalkeeperOf, makePlayers, teamOf } from './teams.js';
import { createCrowd, updateCrowd } from './crowd.js';
import { makeBall, passToTeammate, shootAtGoal, updateBall } from './ball.js';
import {
  BASE_SPEED,
  keeperCatchCheck,
  keeperDistribution,
  sprintStamina,
  tryTackle,
  updateGoalkeeper,
  updateOpponentAI,
  updateTackle,
  updateTeammateAI,
} from './players.js';
import {
  checkGoalLine,
  kickoffReset,
  updateGoalPause,
  updateMatchClock,
} from './match.js';
import { attachInput, consumePressed, createInput, endFrame, moveVector } from './input.js';
import { render } from './render.js';
import { createShotState } from './shots.js';
import {
  isMuted,
  playClap,
  playClick,
  playKick,
  playWhistle,
  setMuted,
} from './audio.js';

export function createState(seed) {
  const rng = makeRng(seed);
  const players = makePlayers();
  const state = {
    phase: 'title',
    clock: 0,
    half: 1,
    halfNoted: false,
    scoreSen: 0,
    scoreTan: 0,
    stats: {
      shots: { SEN: 0, TAN: 0 },
      passes: { SEN: 0, TAN: 0 },
      poss: { SEN: 0, TAN: 0 },
    },
    players,
    ball: makeBall(),
    active: teamOf({ players }, 'SEN').find((p) => p.role === 'MF'),
    crowd: createCrowd(rng),
    banner: { kind: null, text: '', sub: '', t: 0 },
    goalPauseT: 0,
    lastScorer: null,
    winnerText: '',
    passTarget: null,
    passFrom: null,
    passLaneT: 0,
    paused: false,
    muted: false,
    activeIdleT: 0, // how long the human has stood still while the opponent carries
    rng,
    time: 0,
  };
  kickoffReset(state, 'SEN');
  state.phase = 'title';
  return state;
}

function nearestOutfieldToBall(state, team) {
  let best = null;
  let bd = Infinity;
  for (const p of teamOf(state, team)) {
    if (p.role === 'GK') continue;
    const d = dist(p.x, p.y, state.ball.x, state.ball.y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

// Auto-switch: the human always controls the outfield player nearest the
// ball; when a teammate owns it, the owner is controlled.
function updateActivePlayer(state) {
  const ball = state.ball;
  if (ball.owner && ball.owner.team === 'SEN' && ball.owner.role !== 'GK') {
    state.active = ball.owner;
    return;
  }
  state.active = nearestOutfieldToBall(state, 'SEN');
}

function tryCaptureBall(state) {
  const ball = state.ball;
  if (ball.owner || ball.z > 28) return;
  for (const p of state.players) {
    if (p.state === 'diving') continue;
    // A passer/shooter cannot instantly recapture their own ball.
    if (ball.noCaptureT > 0 && p === ball.noCapture) continue;
    if (dist(p.x, p.y, ball.x, ball.y) < 20) {
      ball.owner = p;
      ball.lastTouch = p.team;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.z = 0;
      ball.trail = [];
      ball.shotBy = null;
      p.receiveT = 0;
      if (p.team === 'SEN' && p.role !== 'GK') state.active = p;
      break;
    }
  }
}

function updateHuman(state, input, dt) {
  const p = state.active;
  if (!p) return;
  const ball = state.ball;
  const hasBall = ball.owner === p;
  const mv = moveVector(input); // also steers the shot: Up/Down = corner aim
  // Charge latch: pressing C just before gaining the ball starts the charge
  // the moment possession arrives.
  if (consumePressed(input, 'c')) {
    if (hasBall) {
      p.charging = true;
      p.charge = 0;
    } else {
      p.chargeLatched = true;
    }
  }
  if (hasBall && p.chargeLatched && !p.charging) {
    p.charging = true;
    p.charge = 0;
    p.chargeLatched = false;
  }
  if (!input.keys.has('c') && p.charging) {
    p.charging = false;
    if (hasBall) {
      // Aim with the movement keys: Up = top corner, Down = bottom corner.
      const aimBias = mv.y < 0 ? -1 : mv.y > 0 ? 1 : 0;
      shootAtGoal(state, p, 0.25 + 0.75 * p.charge, undefined, aimBias);
      playKick(0.25 + 0.75 * p.charge);
      const gk = goalkeeperOf(state, 'TAN');
      if (gk && gk.state === 'normal') {
        // Read the shot line immediately; the dive itself starts after the
        // 0.16s reaction delay inside updateGoalkeeper.
        gk.diveDelay = 0.16;
      }
    }
    p.charge = 0;
  }
  if (p.charging && hasBall) {
    p.charge = Math.min(1, p.charge + dt / 0.75);
  }
  const wantsSprint = input.keys.has('Shift');
  const sprinting = sprintStamina(p, dt, wantsSprint);
  // Winding up a shot slows the player down — so holding Up/Down to aim
  // for a corner only drifts them ~55px during the charge, not ~140px.
  const chargeSlow = p.charging && hasBall ? 0.4 : 1;
  const speed = BASE_SPEED * (sprinting ? 1.45 : 1) * (hasBall ? 0.9 : 1) * (p.stamina < 25 ? 0.8 : 1) * chargeSlow;
  if (mv.x !== 0 || mv.y !== 0) {
    p.x = clamp(p.x + mv.x * speed * dt, PITCH.left + 12, PITCH.right - 12);
    p.y = clamp(p.y + mv.y * speed * dt, PITCH.top + 12, PITCH.bottom - 12);
    p.dir = Math.atan2(mv.y, mv.x);
    p.vx = mv.x * speed;
    p.vy = mv.y * speed;
    p.moving = true;
    p.animPhase += dt * (sprinting ? 16 : 10);
  } else {
    p.moving = false;
    p.vx = 0;
    p.vy = 0;
  }
  // Pass: X, or a click on the pitch (pass toward the cursor).
  if (consumePressed(input, 'x') && hasBall) {
    const aimX = p.x + Math.cos(p.dir) * 200;
    const aimY = p.y + Math.sin(p.dir) * 200;
    state.passFrom = p;
    passToTeammate(state, p, aimX, aimY);
    playKick(0.5);
  }
  if (input.clicked && state.phase === 'play' && hasBall) {
    if (input.clickY > PITCH.top && input.clickY < PITCH.bottom && input.clickX > PITCH.left && input.clickX < PITCH.right) {
      state.passFrom = p;
      passToTeammate(state, p, input.clickX, input.clickY);
      playKick(0.5);
    }
  }
  // Tackle: Z.
  if (consumePressed(input, 'z') && !hasBall) {
    tryTackle(state, p);
  }
}

function updatePlayers(state, input, dt) {
  const ball = state.ball;
  for (const p of state.players) {
    p.receiveT += dt;
    if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
    if (p.dust > 0) p.dust = Math.max(0, p.dust - dt);
    // Stamina updates for EVERY player, every frame — including stunned
    // players and the keeper. (A stunned player must not freeze stamina.)
    if (p !== state.active) sprintStamina(p, dt, false);
    updateTackle(state, p, dt);
    if (p.state === 'stunned' || p.state === 'tackle') continue;
    if (p.role === 'GK') {
      updateGoalkeeper(state, p, dt);
      if (keeperCatchCheck(state, p)) {
        playClap();
        state.crowd.ripple = 1;
      }
      keeperDistribution(state, p, dt);
      continue;
    }
    if (p.team === 'SEN') {
      if (p === state.active) continue; // human-controlled, updated above
      updateTeammateAI(state, p, dt);
    } else {
      updateOpponentAI(state, p, dt);
    }
  }
  if (state.passLaneT > 0) state.passLaneT -= dt;
  if (state.passLaneT <= 0) state.passTarget = null;
  // Possession stat: who holds the ball, in seconds.
  if (ball.owner) state.stats.poss[ball.owner.team] += dt;
}

function update(state, input, dt) {
  state.time += dt;
  updateCrowd(state.crowd, dt, state.time);
  if (state.phase === 'goal') {
    updateGoalPause(state, dt);
    updateBall(state, dt);
    // Keep the ball inside the net during the celebration, not rolling
    // through the goal into the stands: once behind the line it stops.
    if (state.ball.x < PITCH.left - 4 || state.ball.x > PITCH.right + 4) {
      state.ball.vx = 0;
      state.ball.vy = 0;
    }
    if (state.ball.x < PITCH.left - PITCH.goalDepth) {
      state.ball.x = PITCH.left - PITCH.goalDepth;
    }
    if (state.ball.x > PITCH.right + PITCH.goalDepth) {
      state.ball.x = PITCH.right + PITCH.goalDepth;
    }
    return;
  }
  if (state.phase !== 'play') return;
  updateMatchClock(state, dt);
  if (state.phase !== 'play') return; // full time may have fired
  updateActivePlayer(state);
  updateHuman(state, input, dt);
  // Idle detection: if the human stands still while the opponent carries the
  // ball, the AI press-takeover rule (players.js) kicks in after 1 second.
  const mv = moveVector(input);
  const oppHas = state.ball.owner && state.ball.owner.team === 'TAN';
  if (oppHas && mv.x === 0 && mv.y === 0) state.activeIdleT += dt;
  else state.activeIdleT = 0;
  updatePlayers(state, input, dt);
  updateBall(state, dt);
  tryCaptureBall(state);
  checkGoalLine(state);
}

function handleMetaKeys(state, input) {
  if (consumePressed(input, 'm')) {
    state.muted = !isMuted();
    setMuted(state.muted);
  }
  if (state.phase === 'title') {
    if (consumePressed(input, 'Enter') || consumePressed(input, ' ') || input.clicked) {
      kickoffReset(state, 'SEN');
      playWhistle('kickoff');
      playClick();
    }
    return;
  }
  if (state.phase === 'fulltime') {
    if (consumePressed(input, 'r') || input.clicked) {
      state.scoreSen = 0;
      state.scoreTan = 0;
      state.clock = 0;
      state.half = 1;
      state.halfNoted = false;
      state.stats = {
        shots: { SEN: 0, TAN: 0 },
        passes: { SEN: 0, TAN: 0 },
        poss: { SEN: 0, TAN: 0 },
      };
      kickoffReset(state, 'SEN');
      playWhistle('kickoff');
    }
    return;
  }
  if (state.phase === 'play') {
    if (consumePressed(input, 'Escape') || consumePressed(input, 'p')) {
      state.paused = !state.paused;
    }
  }
}

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = parseInt(params.get('seed') || '1', 10) || 1;
  const input = createInput();
  attachInput(input, canvas, () => {});
  if (shot) {
    // Screenshot mode: render one deterministic scene, then stop.
    const shotState = createShotState(shot, seed);
    render(ctx, shotState, 1.2);
    document.title = `Derby Senja — shot ${shot}`;
    window.__derby = { state: shotState, shot, seed };
    return;
  }
  const state = createState(seed);
  window.__derby = {
    state,
    input,
    setClock(seconds) {
      state.clock = seconds;
    },
  };
  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    handleMetaKeys(state, input);
    if (!state.paused) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 5) {
        update(state, input, STEP);
        acc -= STEP;
        n++;
      }
      if (n === 5) acc = 0;
    }
    render(ctx, state, state.time);
    endFrame(input);
  }
  requestAnimationFrame(frame);
}

boot();

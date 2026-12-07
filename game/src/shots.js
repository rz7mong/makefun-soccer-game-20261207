// shots.js — deterministic ?shot= scenes for the four screenshots.
// Each scene is a fixed, seeded state rendered with the same render() the
// live game uses, so the screenshots show the real game, not a mock-up.
//   1-start: mid-match live build-up, SEN 1–0 TAN, 34:12, through-pass in flight
//   2-play:  mid-pass, passing lane + chevron, stamina arc ~35%, defender lunging
//   3-shot:  rising shot past the diving keeper, shadow 0.5x below the ball
//   4-end:   full time, SEN 2–1 TAN, winner banner + stats strip, confetti

import { makeRng } from './random.js';
import { PITCH, TEAMS, makePlayers } from './teams.js';
import { createCrowd, celebrateGoal, triggerCrowdReaction } from './crowd.js';
import { makeBall } from './ball.js';

function baseState(seed) {
  const rng = makeRng(seed);
  const players = makePlayers();
  const state = {
    phase: 'play',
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
    active: null,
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
    rng,
    time: 0,
  };
  return state;
}

function byNum(state, team, num) {
  return state.players.find((p) => p.team === team && p.num === num);
}

function place(state, team, num, x, y, dir) {
  const p = byNum(state, team, num);
  p.x = x;
  p.y = y;
  p.dir = dir === undefined ? (TEAMS[team].attackDir === 1 ? 0 : Math.PI) : dir;
  return p;
}

function formationSpread(state) {
  // Nudge every outfield player slightly off their anchor so the 1-2-1
  // reads as a live shape, not a diagram.
  const rng = state.rng;
  for (const p of state.players) {
    if (p.role === 'GK') continue;
    p.x = p.homeX + (rng() - 0.5) * 70;
    p.y = p.homeY + (rng() - 0.5) * 60;
  }
}

export function createShotState(kind, seed) {
  const state = baseState(seed);
  if (kind === 'start') {
    state.clock = 34 * 60 + 12;
    state.scoreSen = 1;
    state.scoreTan = 0;
    state.stats = {
      shots: { SEN: 4, TAN: 2 },
      passes: { SEN: 18, TAN: 11 },
      poss: { SEN: 62, TAN: 38 },
    };
    formationSpread(state);
    // Mid-match build-up: the gold midfielder has just released a through
    // pass; the ball travels with a tapering trail toward the advancing
    // gold forward, a blue defender closing in to press.
    const mf = place(state, 'SEN', 8, 520, 330, 0.3);
    const fw = place(state, 'SEN', 9, 800, 300, 0);
    place(state, 'SEN', 2, 330, 240, 0);
    place(state, 'SEN', 3, 330, 510, 0);
    place(state, 'TAN', 8, 700, 420, Math.PI);
    place(state, 'TAN', 9, 500, 470, Math.PI);
    place(state, 'TAN', 2, 930, 250, Math.PI);
    place(state, 'TAN', 3, 930, 510, Math.PI);
    const b = state.ball;
    b.x = 660;
    b.y = 316;
    b.z = 0;
    b.vx = 520;
    b.vy = -14;
    b.trail = [];
    for (let i = 12; i >= 1; i--) {
      b.trail.push({ x: 660 - i * 11, y: 316 + i * 0.3 });
    }
    b.lastTouch = 'SEN';
    state.active = fw;
    fw.stamina = 62;
    state.passTarget = fw;
    state.passFrom = mf;
    state.passLaneT = 0.9;
    state.crowd.excite = 0.35;
  } else if (kind === 'play') {
    state.clock = 18 * 60 + 24;
    state.scoreSen = 0;
    state.scoreTan = 0;
    state.stats = {
      shots: { SEN: 2, TAN: 1 },
      passes: { SEN: 9, TAN: 7 },
      poss: { SEN: 55, TAN: 45 },
    };
    formationSpread(state);
    // Mid-pass: ball trail toward the advancing gold teammate, dashed
    // passing lane + chevron on the receiver, active-player stamina ~35%
    // (amber arc), blue defender lunging with a dust puff.
    const mf = place(state, 'SEN', 8, 470, 430, -0.4);
    const fw = place(state, 'SEN', 9, 730, 350, 0);
    place(state, 'SEN', 2, 340, 250, 0);
    place(state, 'SEN', 3, 340, 520, 0);
    const presser = place(state, 'TAN', 2, 560, 470, Math.PI + 0.5);
    place(state, 'TAN', 8, 660, 250, Math.PI);
    place(state, 'TAN', 9, 480, 300, Math.PI);
    place(state, 'TAN', 3, 940, 500, Math.PI);
    const b = state.ball;
    b.x = 600;
    b.y = 392;
    b.z = 0;
    b.vx = 480;
    b.vy = -60;
    b.trail = [];
    for (let i = 10; i >= 1; i--) {
      b.trail.push({ x: 600 - i * 10, y: 392 + i * 1.2 });
    }
    b.lastTouch = 'SEN';
    state.active = mf;
    mf.stamina = 35;
    mf.sprinting = true;
    state.passTarget = fw;
    state.passFrom = mf;
    state.passLaneT = 1;
    presser.state = 'tackle';
    presser.stateT = 0.1;
    presser.dust = 0.3;
    presser.dir = Math.atan2(b.y - presser.y, b.x - presser.x);
    state.crowd.excite = 0.3;
  } else if (kind === 'shot') {
    state.clock = 67 * 60 + 48;
    state.half = 2;
    state.halfNoted = true;
    state.scoreSen = 1;
    state.scoreTan = 0;
    state.stats = {
      shots: { SEN: 7, TAN: 3 },
      passes: { SEN: 26, TAN: 19 },
      poss: { SEN: 57, TAN: 43 },
    };
    formationSpread(state);
    // Rising shot at the right goal: the ball is in the air past the diving
    // keeper near the top post, shadow 0.5x 20px below, power ring fading at
    // the shooter's feet, net rippling, crowd behind the goal jumping.
    const fw = place(state, 'SEN', 9, 980, 420, -0.25);
    place(state, 'SEN', 8, 760, 480, 0);
    place(state, 'SEN', 2, 420, 260, 0);
    place(state, 'SEN', 3, 420, 520, 0);
    place(state, 'TAN', 2, 1010, 300, Math.PI);
    place(state, 'TAN', 3, 1010, 540, Math.PI);
    place(state, 'TAN', 8, 880, 380, Math.PI);
    place(state, 'TAN', 9, 560, 300, Math.PI);
    const gk = byNum(state, 'TAN', 1);
    gk.x = 1136;
    gk.y = 352;
    gk.state = 'diving';
    gk.stateT = 0.3;
    gk.diveFromY = 380;
    gk.diveTargetY = 340;
    const b = state.ball;
    b.x = 1120;
    b.y = 330;
    b.z = 60;
    b.vx = 620;
    b.vy = -70;
    b.vz = 120;
    b.trail = [];
    for (let i = 12; i >= 1; i--) {
      b.trail.push({ x: 1120 - i * 9, y: 330 + i * 1.1 });
    }
    b.lastTouch = 'SEN';
    b.powerRing = 0.85;
    b.powerRingX = fw.x;
    b.powerRingY = fw.y;
    b.shotBy = fw;
    state.active = fw;
    fw.stamina = 48;
    state.crowd.excite = 0.9;
    state.crowd.ripple = 0.9;
    triggerCrowdReaction(state.crowd, 0.9);
  } else if (kind === 'end') {
    state.phase = 'fulltime';
    state.clock = 5400;
    state.half = 2;
    state.halfNoted = true;
    state.scoreSen = 2;
    state.scoreTan = 1;
    state.stats = {
      shots: { SEN: 7, TAN: 4 },
      passes: { SEN: 26, TAN: 19 },
      poss: { SEN: 57, TAN: 43 },
    };
    state.winnerText = 'SENJA UNITED WINS 2–1!';
    formationSpread(state);
    place(state, 'SEN', 9, 700, 330, 0);
    place(state, 'TAN', 9, 560, 430, Math.PI);
    const b = state.ball;
    b.x = PITCH.cx;
    b.y = PITCH.cy;
    b.z = 0;
    b.lastTouch = 'SEN';
    const mf = byNum(state, 'SEN', 8);
    state.active = mf;
    mf.stamina = 41;
    state.banner = { kind: 'fulltime', text: '', sub: '', t: 0 };
    celebrateGoal(state.crowd, 'SEN', state.rng);
    state.crowd.excite = 0.8;
  }
  return state;
}

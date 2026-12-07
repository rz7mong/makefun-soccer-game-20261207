// match.js — match clock, score, kickoff, goals, restarts, full time.
// Clock counts UP 00:00 → 90:00; 2 real minutes = 90 match minutes
// (1 real second ≈ 45 match seconds). The clock advances only from the
// accumulated fixed timestep, never from the wall clock.

import { clamp, dist } from './random.js';
import { PITCH, TEAMS, goalkeeperOf, teamOf } from './teams.js';
import { playCheer, playHorn, playWhistle } from './audio.js';
import { celebrateGoal, triggerCrowdReaction } from './crowd.js';

export const MATCH_SECONDS = 5400; // 90:00
export const HALF_SECONDS = 2700; // 45:00

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function halfLabel(state) {
  if (state.phase === 'fulltime') return 'FULL TIME';
  return state.clock < HALF_SECONDS ? '1ST HALF' : '2ND HALF';
}

// The clock advances with the fixed-step accumulator.
export function updateMatchClock(state, dt) {
  if (state.phase !== 'play') return;
  state.clock += dt * 45;
  if (state.clock >= HALF_SECONDS && !state.halfNoted) {
    state.halfNoted = true;
    state.half = 2;
  }
  if (state.clock >= MATCH_SECONDS) {
    state.clock = MATCH_SECONDS;
    whistleFullTime(state);
  }
}

export function kickoffReset(state, kickingTeam) {
  for (const p of state.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.dir = TEAMS[p.team].attackDir === 1 ? 0 : Math.PI;
    p.state = 'normal';
    p.stateT = 0;
    p.charge = 0;
    p.charging = false;
    p.chargeLatched = false;
    p.stamina = Math.min(100, p.stamina + 25);
  }
  const ball = state.ball;
  ball.x = PITCH.cx;
  ball.y = PITCH.cy;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.trail = [];
  ball.shotBy = null;
  const kicker = teamOf(state, kickingTeam).find((p) => p.role === 'FW');
  ball.owner = kicker;
  ball.lastTouch = kickingTeam;
  if (kicker) {
    kicker.receiveT = 0;
    kicker.x = PITCH.cx - TEAMS[kickingTeam].attackDir * 24;
    kicker.y = PITCH.cy;
  }
  state.active = teamOf(state, 'SEN').find((p) => p.role === 'MF');
  state.banner = { kind: null, text: '', sub: '', t: 0 };
  state.goalPauseT = 0;
  state.phase = 'play';
}

// Goal check runs on BOTH branches: a loose ball crossing the line counts,
// and so does dribbling the ball over the line while carrying it.
export function checkGoalLine(state) {
  const ball = state.ball;
  if (state.phase !== 'play') return;
  const inMouth = Math.abs(ball.y - PITCH.cy) < PITCH.goalHalf;
  if (ball.x < PITCH.left && inMouth) {
    onGoal(state, 'TAN'); // Rovers attack the left goal
    return;
  }
  if (ball.x > PITCH.right && inMouth) {
    onGoal(state, 'SEN');
    return;
  }
  // Behind the goal but outside the mouth: goal kick or corner.
  if (ball.x < PITCH.left - 4 || ball.x > PITCH.right + 4) {
    const behindRight = ball.x > PITCH.right;
    const attacking = behindRight ? 'SEN' : 'TAN';
    const defending = behindRight ? 'TAN' : 'SEN';
    if (ball.lastTouch === attacking) {
      // Attacker touched it last: goal kick for the defence.
      const gk = goalkeeperOf(state, defending);
      ball.owner = gk;
      ball.lastTouch = defending;
      ball.x = gk.x + (defending === 'SEN' ? 60 : -60);
      ball.y = PITCH.cy + (ball.y < PITCH.cy ? -40 : 40);
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.z = 0;
      ball.trail = [];
      gk.stateT = 0;
      gk.receiveT = 0;
    } else {
      // Defender touched it last: corner for the attack.
      const taker = teamOf(state, attacking).find((p) => p.role === 'MF');
      ball.owner = taker;
      ball.lastTouch = attacking;
      ball.x = behindRight ? PITCH.right - 30 : PITCH.left + 30;
      ball.y = ball.y < PITCH.cy ? PITCH.top + 24 : PITCH.bottom - 24;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.z = 0;
      ball.trail = [];
      if (taker) taker.receiveT = 0;
    }
    return;
  }
  // Out over the touchline: throw-in to the team that did NOT touch it last.
  if (ball.y < PITCH.top - 2 || ball.y > PITCH.bottom + 2) {
    const team = ball.lastTouch === 'SEN' ? 'TAN' : 'SEN';
    let nearest = null;
    let nd = Infinity;
    for (const p of teamOf(state, team)) {
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, clamp(ball.y, PITCH.top, PITCH.bottom));
      if (d < nd) {
        nd = d;
        nearest = p;
      }
    }
    if (nearest) {
      nearest.x = clamp(ball.x, PITCH.left + 30, PITCH.right - 30);
      nearest.y = ball.y < PITCH.top ? PITCH.top + 14 : PITCH.bottom - 14;
      ball.owner = nearest;
      ball.lastTouch = team;
      ball.x = nearest.x;
      ball.y = nearest.y;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.z = 0;
      ball.trail = [];
      nearest.receiveT = 0;
    }
  }
}

function onGoal(state, scoringTeam) {
  const team = TEAMS[scoringTeam];
  if (scoringTeam === 'SEN') state.scoreSen++;
  else state.scoreTan++;
  const scorer = state.ball.lastTouch === scoringTeam && state.ball.shotBy ? state.ball.shotBy : null;
  state.phase = 'goal';
  state.goalPauseT = 2.4;
  state.banner = {
    kind: 'goal',
    text: 'GOOOL!',
    sub: scorer ? `${scorer.name} scores for ${team.name}!` : `${team.name} scores!`,
    t: 2.4,
  };
  state.lastScorer = scoringTeam;
  celebrateGoal(state.crowd, scoringTeam, state.rng);
  playCheer(true);
  playHorn();
  playWhistle('goal');
  triggerCrowdReaction(state.crowd, 1);
}

export function updateGoalPause(state, dt) {
  if (state.phase !== 'goal') return;
  state.goalPauseT -= dt;
  state.banner.t = Math.max(0, state.goalPauseT);
  if (state.goalPauseT <= 0) {
    // The conceding team kicks off again.
    kickoffReset(state, state.lastScorer === 'SEN' ? 'TAN' : 'SEN');
    playWhistle('kickoff');
  }
}

export function whistleFullTime(state) {
  state.phase = 'fulltime';
  state.banner = { kind: 'fulltime', text: '', sub: '', t: 0 };
  const s = state.scoreSen;
  const t = state.scoreTan;
  if (s > t) state.winnerText = `SENJA UNITED WINS ${s}–${t}!`;
  else if (t > s) state.winnerText = `TANJUNG ROVERS WIN ${t}–${s}!`;
  else state.winnerText = `DRAW ${s}–${t}`;
  playWhistle('fulltime');
  playCheer(true);
  celebrateGoal(state.crowd, s >= t ? 'SEN' : 'TAN', state.rng);
}

export function possessionPct(state) {
  const s = state.stats.poss.SEN;
  const t = state.stats.poss.TAN;
  const total = s + t;
  if (total <= 0) return 50;
  return Math.round((s / total) * 100);
}

export function statsStrip(state) {
  const s = state.stats;
  return `SHOTS ${s.shots.SEN}–${s.shots.TAN} · PASSES ${s.passes.SEN}–${s.passes.TAN} · POSSESSION ${possessionPct(state)}%`;
}

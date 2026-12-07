// teams.js — team data, kit colours, formations, pitch geometry.
// Senja United (gold) attacks right; Tanjung Rovers (blue) attacks left.
// One direction all match: no side swap at half time.

export const PITCH = {
  left: 110,
  right: 1170,
  top: 115,
  bottom: 645,
  cx: 640,
  cy: 380,
  goalHalf: 55, // goal mouth half-height; mouth is y 325..435
  goalDepth: 26,
};

export const TEAMS = {
  SEN: {
    code: 'SEN',
    name: 'Senja United',
    short: 'Senja',
    main: '#facc15',
    dark: '#eab308',
    trim: '#1e293b', // dark navy trim on gold, instant separation in thumbnails
    keeper: '#e0218a', // magenta keeper, clearly unlike either outfield kit
    keeperName: 'Magenta',
    attackDir: 1, // attacks the right goal
    goalX: 1170,
    ownGoalX: 110,
  },
  TAN: {
    code: 'TAN',
    name: 'Tanjung Rovers',
    short: 'Rovers',
    main: '#2563eb',
    dark: '#38bdf8',
    trim: '#ffffff', // white trim on vivid blue
    keeper: '#f97316', // bright orange keeper
    keeperName: 'Orange',
    attackDir: -1, // attacks the left goal
    goalX: 110,
    ownGoalX: 1170,
  },
};

// Formation 1-2-1 (keeper, 2 defenders, 1 midfielder, 1 forward), 5v5.
// Home anchors: one per position, so teammates spread across passing lanes.
export function formationAnchors(teamCode) {
  const t = TEAMS[teamCode];
  const s = t.attackDir; // 1 = Senja (left to right), -1 = Rovers (mirrored)
  const mx = (x) => (s === 1 ? x : 1280 - x);
  return [
    { role: 'GK', num: 1, name: teamCode === 'SEN' ? 'Raka' : 'Gilang', x: mx(152), y: 380 },
    { role: 'DF', num: 2, name: teamCode === 'SEN' ? 'Bima' : 'Rian', x: mx(360), y: 258 },
    { role: 'DF', num: 3, name: teamCode === 'SEN' ? 'Arka' : 'Yoga', x: mx(360), y: 502 },
    { role: 'MF', num: 8, name: teamCode === 'SEN' ? 'Danu' : 'Putra', x: mx(560), y: 380 },
    { role: 'FW', num: 9, name: teamCode === 'SEN' ? 'Fajar' : 'Agus', x: mx(760), y: 380 },
  ];
}

export function makePlayers() {
  const players = [];
  for (const code of ['SEN', 'TAN']) {
    for (const a of formationAnchors(code)) {
      players.push({
        team: code,
        role: a.role,
        num: a.num,
        name: a.name,
        x: a.x,
        y: a.y,
        homeX: a.x,
        homeY: a.y,
        vx: 0,
        vy: 0,
        dir: TEAMS[code].attackDir === 1 ? 0 : Math.PI,
        stamina: 100,
        sprintLock: false,
        state: 'normal', // normal | tackle | stunned | diving | recovering
        stateT: 0,
        diveTargetY: 0,
        diveFromY: 0,
        animPhase: 0,
        moving: false,
        sprinting: false,
        charge: 0,
        charging: false,
        chargeLatched: false,
        tackleCooldown: 0,
        aiShootCooldown: 0,
        aiPassCooldown: 0,
        receiveT: 0, // time since this player received the ball (AI shoot delay)
        pressTarget: null,
        dust: 0, // dust-puff timer at the feet (tackle / pass release)
      });
    }
  }
  return players;
}

export function teamOf(state, code) {
  return state.players.filter((p) => p.team === code);
}

export function opponentsOf(state, code) {
  return state.players.filter((p) => p.team !== code);
}

export function goalkeeperOf(state, code) {
  return state.players.find((p) => p.team === code && p.role === 'GK');
}

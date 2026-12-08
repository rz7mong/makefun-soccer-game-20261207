# Derby Senja — Best Soccer Game

[![Best Soccer Game](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/rz7mong/makefun-soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/rz7mong/makefun-soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

A 2D top-down soccer game for the [Best Soccer Game](https://make.fun/bounty/best-soccer-game-20261207-1600)
competition on make.fun. **Senja United** (gold) vs **Tanjung Rovers** (blue),
5-a-side, fully offline from static files. One match lasts about 2.5 minutes:
2 real minutes = 90 match minutes, then the full-time whistle and the winner screen.

## How to play

- **Move:** WASD / arrow keys
- **Pass:** X (or click on the pitch to pass toward the cursor)
- **Shoot:** C — hold for more power, release to shoot; hold ↑/↓ while
  shooting to aim for the top/bottom corner
- **Tackle:** Z (a mistimed tackle leaves you stumbling)
- **Sprint:** Shift (drains stamina; tired players run slower)
- **Pause:** Esc / P · **Mute:** M · **Play again:** R (on the full-time screen)

You control the outfield player nearest the ball (auto-switch). Teammates open
up space and ask for the ball; opponents press, mark and shoot; both keepers
dive at shots. Through balls lead a running teammate into space, rising shots
lift the ball off the ground (watch the shadow shrink and drop below it),
and a goal brings the "GOOOL!" banner, crowd cheers, confetti and a restart
from kick-off. Throw-ins, corners and goal kicks are all in.

## Run it locally

```sh
node serve.ts            # http://127.0.0.1:8080/game/index.html
```

## Hand in

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

## License

SPDX-License-Identifier: MIT — see [LICENSE](LICENSE).

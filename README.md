# Token Launch Radar
[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/baobao-zhang-1/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/baobao-zhang-1/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)
A program and dashboard that ranks pre-token protocols by implied launch value, with a farm plan for each. Built for the make.fun bounty "Build the best token launch radar": https://make.fun/bounty/token-radar-01
## How it works
Run `main.ts` (Node 22) on the sealed DefiLlama snapshot. It writes a ranked board of 198 protocols (all 40 watchlist protocols covered), an offline dashboard, and a dossier. Rank 1 is Steakhouse Financial.
## Files
- `main.ts` — entry program
- `lib/model.ts` — ranking model
- `dashboard/` — offline dashboard (index.html, app.js, app.css)
- `vendor/makefun-board.ts` — dossier builder from the make.fun kit
- `screenshots/` — board, detail, and filtered views

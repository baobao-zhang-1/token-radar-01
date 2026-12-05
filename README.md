# Token Launch Radar
[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/baobao-zhang-1/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/baobao-zhang-1/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

Which pre-token protocol is worth farming next — and what exactly do you do about it? This radar answers that question with a ranked board, an implied dollar value for each launch, and a concrete farm plan per protocol. It was built for the make.fun bounty "Build the best token launch radar": https://make.fun/bounty/token-radar-01

## What it does

The program reads a frozen snapshot of every protocol DefiLlama tracks and scores the ones that still record no token. Wrapped, staked, bridged and restaked products of a token that already trades are filtered out, so the board never ranks a derivative of something you could already buy. Each surviving protocol gets an implied launch value from its TVL, recent growth, age, chain breadth and category, then a seven-step farm plan with an estimated cost and time budget.

The current board holds 198 protocols. All 40 watchlist protocols are covered, and the top of the board is Steakhouse Financial at an implied value of about $598M.

## Running it

You need Node.js 22 or later. From the repository root:

```sh
node main.ts --input <path to snapshot.json> --output <output dir>
```

The run writes `board.json` (the ranked board), the dashboard data, a copy of the dashboard itself, the screenshots, and `dossier.json`. Running it twice produces byte-identical output, and the dashboard renders with no network access at all.

## Layout

- `main.ts` — the entry program: reads the snapshot, scores the protocols, writes the board, the dashboard data and the dossier
- `lib/model.ts` — the scoring model: eligibility filtering, implied-value formula and farm-plan generation
- `dashboard/` — the offline dashboard (`index.html`, `app.js`, `app.css`): the full board, a detail view per protocol and category filters
- `vendor/makefun-board.ts` — the dossier builder shipped with the make.fun kit, kept byte for byte
- `screenshots/` — the board view, the detail view and the filtered view

## Notes

The implied values are this entry's own estimates, not prices and not promises. A protocol is listed as having no token recorded because the snapshot records none for it, which is not proof that no token exists. Farm plans are guidance for research, not financial advice.

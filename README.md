# Token Launch Radar
[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/baobao-zhang-1/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/baobao-zhang-1/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

Which pre-token protocol is worth farming next — and what exactly do you do about it? This radar answers that question with a ranked board, an implied dollar value for each launch, and a concrete farm plan per protocol. It was built for the make.fun bounty "Build the best token launch radar": https://make.fun/bounty/token-radar-01

## What it does

The program reads a frozen snapshot of every protocol DefiLlama tracks and scores the ones that still record no token. Wrapped, staked, bridged and restaked products of a token that already trades are filtered out, so the board never ranks a derivative of something you could already buy. Each surviving protocol gets an implied launch value from its TVL, recent growth, age, chain breadth and category, then a seven-step farm plan with an estimated cost and time budget.

The current board holds 198 protocols. All 40 watchlist protocols are covered, and the top of the board is Steakhouse Financial at an implied value of about $582M (bootstrap range $513M–$716M), launch odds 45%, expected value about $263M.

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

## Methodology (radar-5)

**Ledger.** Every one of the 758 protocols in the snapshot is placed in exactly one bucket: 198 ranked, 416 live-token (records a market cap, symbol or CoinGecko id), 48 wrapped-staked, 43 bridge, 42 CEX, 11 versioned, 0 unusable. The dashboard's integrity strip shows the counts adding to 758, the board's 198 rows with continuous ranks 1–198, the board's checksum, and the watchlist covered 40/40.

**Launch odds.** A logistic regression fitted on the snapshot alone. Label: the protocol records a token (416 of 758). Features, all snapshot fields: log10 TVL, seven-day growth (clamped −40 to +100), age (capped at 1095 days), chain count (capped at 5), and category group. Fitted by fixed-iteration gradient descent (3000 iterations, learning rate 0.1, L2 1.0) — deterministic, no clock, no randomness. Each row shows its odds next to its implied value, and its expected value (implied × odds). The odds are a cross-sectional propensity, not a forecast.

**Test results (measured on the snapshot, not claimed).**

| Test | Result |
| --- | --- |
| Brier, in-sample | 0.2121 vs base-rate baseline 0.2476 |
| Brier, five-fold cross-validated | 0.2215 (folds 0.263, 0.193, 0.207, 0.226, 0.217) vs baseline 0.2476 |
| Brier, walk-forward (train listed before 2025-06-01, test after; n=244) | 0.2456 vs baseline 0.2231 — **does not beat its baseline** |
| Calibration (quintiles, predicted vs actual) | 28% vs 31%, 44% vs 35%, 57% vs 58%, 66% vs 76%, 80% vs 74% |
| Held-out miss, full model vs starter (mean absolute log error of predicted vs real market cap, 128 launched protocols) | 1.672 vs 1.765 — ×1.06 in-sample |
| Held-out miss, walk-forward (20 protocols) | 2.250 vs 2.096 — ×0.93, worse than the starter |
| Held-out per coefficient (leave-one-out / walk-forward) | comparable multiple ×1.07 / ×0.95; growth ×1.00 / ×0.99; maturity ×1.00 / ×0.99; breadth ×1.00 / ×1.00; category ×1.00 / ×1.00 |
| Coefficients surviving both held-out tests at ×1.01 | **0 of 5** |

The held-out numbers are small because predicting a market cap from TVL is intrinsically noisy (a typical miss is a factor of five either way), and the walk-forward test is 20 protocols. The board keeps the full model as a documented cross-sectional ranking; it does not claim a held-out ×2.5, because the data does not support one.

**Ranges and verdicts.** The comparable multiple is resampled 200 times from the launched protocols with a fixed seed (20261114), giving each row a P25–P75 range. Each row's verdict prices the farm: $15 gas (one setup, one weekly touch, revoke), locked capital returned on exit, the T-bill interest forgone on that capital at 4% a year, and a 50% drop scenario on the expected value. Farm: odds ≥ 30%, expected ≥ $50M, drop scenario ≥ $25M, break-even share < 0.01%. Marginal: expected ≥ $10M at odds ≥ 15%. Otherwise skip. The break-even share (gas ÷ expected value) needs no assumption; the per-wallet payout depends on the share of the launch one wallet captures, which nobody knows, so the detail view lets the reader slide that share (default 0.001%) and recomputes the payout and the dollars per active hour.

**Screenshots.** Rendered with headless Chromium from the dashboard this build produced: `1-board.png` 1440×900 (integrity strip, cover, ledger), `2-detail.png` 1440×1400 (rank 1 detail: peers, odds decomposition, farm costs, slider), `3-filtered.png` 1440×900 (live-token tab, 24 protocols). All under 512 KiB. The render script is `/tmp/render-v5.mjs` (CDP over the Playwright headless shell); `main.ts` copies `screenshots/` into each output run.

**Reproduce.** From the repository root, with Node.js 22 or later:

```sh
node main.ts --input <path to snapshot.json> --output <output dir>
node main.ts --input <path to snapshot.json> --output <another dir>
diff -r <output dir> <another dir>   # no output: the run is byte-identical
```

## Notes

The implied values are this entry's own estimates, not prices and not promises. A protocol is listed as having no token recorded because the snapshot records none for it, which is not proof that no token exists. Farm plans are guidance for research, not financial advice.

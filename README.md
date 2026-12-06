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
| Brier, walk-forward (expanding window, min 100 dated protocols, test the next 50; 11 windows, n=545) | 0.2250 vs baseline 0.2481 — **beats its baseline** (the old single split before/after 2025-06-01 gave 0.2456 vs 0.2231 and did not) |
| Calibration (quintiles, predicted vs actual) | 28% vs 31%, 44% vs 35%, 57% vs 58%, 66% vs 76%, 80% vs 74% |
| Held-out miss, median absolute log error (MedALE), leave-one-out multiples, 128 launched protocols | Full model 1.624 vs starter (TVL × 0.22) 1.563 — ×0.96, 95% out-of-bag bootstrap interval ×0.85–×1.35; vs category-median baseline (derived multiple only) 1.534 — ×0.94, interval ×0.88–×1.11. Both intervals include 1. |
| Held-out miss, Winsorized mean (top 1% capped) | Full 1.817 vs starter 1.745 (×0.96) and vs category-median 1.812 (×1.00) |
| Held-out miss, walk-forward stress test (expanding window, min 40, test next 10; 6 windows, n=55) | Pooled full 1.691 vs starter 1.521 (×0.90) and vs category-median 1.593 (×0.94); window misses run 0.667 to 2.061 |
| Held-out MedALE by category (full vs starter) | Lending 1.386 vs 1.557; Dexs 1.684 vs 1.881; Liquid Staking 1.096 vs 1.857; Yield 1.620 vs 1.514; CEX 1.337 vs 1.267; RWA 1.062 vs 0.633; Canonical Bridge 1.488 vs 1.721; Basis Trading 0.919 vs 1.513; Bridge 2.477 vs 1.720 — the full model beats the starter in five of nine categories |
| Held-out per coefficient (leave-one-out ×, 95% interval, walk-forward ×) | comparable multiple ×1.01, [0.85, 1.34], ×0.96; growth ×0.96, [0.94, 1.07], ×0.89; maturity ×0.99, [0.88, 1.15], ×0.98; breadth ×0.97, [0.92, 1.07], ×1.00; category ×0.98, [0.95, 1.05], ×1.03 |
| Coefficients surviving (95% interval entirely above 1) | **0 of 5** |

The held-out numbers say the factors add nothing on the typical protocol: predicting a market cap from TVL is intrinsically noisy (a typical miss is a factor of five either way), and with 128 launched protocols no coefficient's interval clears 1. The board keeps the full model as a documented cross-sectional ranking; it does not claim a held-out ×2.5, because the data does not support one. A multiplier is only quoted with its baseline: ×0.96 is against the starter (TVL × 0.22), ×0.94 is against the category-median baseline — a top entry's "×4.36" is against the starter, not against a fitted median, and the two are not the same claim.

**Why the median, and why the old number moved.** Market-cap-to-TVL is a multi-tail distribution: on this snapshot the median ratio is 0.20, the mean is 5.04 (25× the median), the largest ratio is 400, and the ten largest ratios are 90% of the sum of all ratios. A mean error is decided by a handful of huge protocols, so the primary metric is now the median absolute log error, with a top-1% Winsorized mean alongside it. The old ×1.06 was also flattered by a leak: each protocol's own ratio sat inside the median it was scored against. With leave-one-out multiples the full-model miss is 1.624; with the protocol's own ratio left in it is 1.314 — about 19% lower. The bootstrap intervals are out-of-bag for the same reason: each resample's multiplier is measured only on the protocols that resample never drew.

**What the check cannot prove.** The TVL and the market cap come from the same snapshot date, so the held-out check is a cross-sectional fit check, not a forecast of launch-day value. The snapshot carries no launch-day prices, so the current market cap stands in as the token-issuance value proxy — an approximation, stated as such on the page and here. The odds model has the same same-time structure: its label is the protocol's current token status and its features are current snapshot fields, so the odds are a cross-sectional propensity, never a forecast.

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

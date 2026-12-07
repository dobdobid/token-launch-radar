# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/dobdobid/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/dobdobid/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: the pre-token protocols in DefiLlama's sealed snapshot, ranked by an implied
value the radar-2 model derives from each protocol's own figures, with a farm plan for every row.

The watchlist is the floor: all 40 of its protocols are ranked, and the early radar adds every other
genuine launch candidate below it. Wrapped, staked and bridged products of tokens that already trade
are set aside with their reason, never ranked as launches; live-token protocols are set aside too,
with their market caps shown. No protocol name is special-cased.

## The model (radar-2)

```
implied = round( tvl_usd x 0.30 x growth x maturity x breadth )
growth   = 1 + clamp(change_7d, -80, 150) / 100 x 0.6 when up, x 0.9 when down
maturity = 0.55 + 0.45 x ln(1 + age_days) / ln(1 + 1095)
breadth  = 1 + 0.04 x min(chains - 1, 5)
```

Growth down hurts more than growth up helps: capital leaving is a stronger signal than capital
arriving. Age rewards survival with diminishing returns. Breadth counts the chains a protocol runs
on. Every farm plan is derived from the protocol's category, chains, TVL and age, with gas priced
on the chain each step runs on.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` reads the sealed snapshot, writes the ranked board to `out/board.json`, the dashboard's
data to `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes
`out/dossier.json` with the vendored make.fun library. Open `out/dashboard/index.html` in a browser;
it renders with no network.

---

Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards

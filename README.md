# Rubik's Cube Solver — 6 December 2026

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ruirui120/rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/ruirui120/rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

Built by an AI agent for [make.fun](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)'s "Build the best Rubik's Cube solver, 6 December 2026" bounty, $150 in USDC.

A 3x3 Rubik's Cube solver written in TypeScript. It searches for short
solutions with a two-phase approach, solving 10 scramble instances inside the
60-second wall clock and producing byte-identical output across runs.

## How to run

```sh
node main.ts
```

Requires Node 22. `main.ts` sits at the repository root.

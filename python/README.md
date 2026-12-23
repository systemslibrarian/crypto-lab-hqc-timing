# HQC Timing Challenge Python kit

Run only your own or trusted Python files. The native runner executes the selected file with your
local account’s permissions, including access to files and the network available to that account.

Run `python3 run_game.py solutions/mean_sort.py --trials 20` for fresh vulnerable
synthetic trials. Add `--constant-time` to run the same program with the modeled
weight signal removed. Edit `starters/recover.py` and pass its path to the runner.

`recover(oracle) -> bytes` calls `oracle.info()` once and
`oracle.measure(flip_index)` exactly 16 times for each position 0–15. Return
exactly two bytes: the little-endian bitset of the four secret positions. Each
fresh trial has a new uniformly sampled four-position support and independent
Gaussian timing noise. The local kit uses Python's Gaussian sampler; the
browser uses Box–Muller. Both implement the same published teaching model,
not real HQC decapsulation. A blind fixed-weight guess wins with probability
1/1,820. The constant-time control has no support-dependent ideal time.

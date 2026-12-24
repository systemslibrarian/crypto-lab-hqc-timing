# crypto-lab-hqc-timing

## What It Is

An interactive demonstration of the timing side-channel that has repeatedly threatened HQC (Hamming Quasi-Cyclic), the code-based key-encapsulation mechanism NIST selected for standardisation in 2025. A post-quantum scheme can rest on a hard mathematical problem and still leak its secret key through *how long its decoder runs*. The browser uses a conceptual model inspired by the published correlation between decoder runtime and error weight. It uses synthetic timing and tiny parameters, without the real HQC ciphertext construction, BCH decoder or blockwise recovery. Constant-time mode removes the weight-dependent term while measurement noise can still vary the sampled bars.

## When to Use It

- **Teaching side-channel attacks on PQC** — show that "post-quantum secure" math does not imply a secure implementation.
- **Explaining constant-time programming** — demonstrate concretely why secret-dependent timing is exploitable and how flattening it defends.
- **Filling the code-based attack gap** — a companion to lattice side-channel demos, covering the code-based family (HQC/BIKE/McEliece).
- **Motivating implementation review** — illustrate why the compiled binary, not just the source, must be checked for constant-time behaviour.
- **Do NOT treat this as a real HQC break** — it is a teaching simulation with an abstract timing model and tiny parameters.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-hqc-timing](https://systemslibrarian.github.io/crypto-lab-hqc-timing/)**

Set the secret error weight, the measurement noise, and how many timed queries to average per position, then run the timing-oracle attack. The chart shows the mean decode time for each codeword position; positions that fall below the threshold line are guessed as secret-error positions (green when correct, red when wrong). The recovery panel compares the recovered support against the true secret and reports the bit accuracy and query count. Toggle the constant-time defense and re-run: every position has the same ideal time, while noise can still vary the measured bars and observed bit scores. The result reports whether the statistical threshold was crossed without treating either outcome as proof. Full toy-key recovery requires all 32 bits, not a rounded percentage. Editing the weight, noise, query count or defense clears the preceding result and cancels a scheduled run. The predictions update immediately; run the model again to produce new observed values.

A live **distinguisher panel** sits above the results and updates as you drag the sliders — before you even run. It draws the two decode-time distributions the attack must separate (a bit-flip that *removes* a secret error decodes faster; one that *adds* an error decodes slower) at both a single-query width and the averaged width, and reports the closed-form statistics: the signal gap, the per-query noise σ, the standard error σ⁄√N after averaging, the separation `z = t·√N ⁄ σ`, and the resulting expected wrong-bit count. For independent samples in this Gaussian model, four times as many samples halve the mean’s standard error at fixed per-query noise. Doubling the per-query noise requires four times as many samples to keep the same separation; halving it requires one-quarter as many. The formula uses the ideal midpoint threshold. The simulator instead estimates that threshold from the observed minimum and maximum means. At z = 3 the ideal model still assigns about 0.135% error per bit. The no-signal control sets the model’s gap to zero by construction. It does not measure whether a real decoder is constant-time. The ideal symmetric reference gives 50% error. This is separate from accuracy that can arise from class imbalance. With five error positions out of 32, labeling every position clean already gives 27 correct labels without any timing measurements. Below the lab, a timeline walks through four real HQC timing leaks (2020 BCH decoder, 2022 rejection sampling, 2024 division instruction, 2026 compiler-induced), followed by a do/don't guide to closing the channel.

The timing panel’s Gaussian prediction uses unclipped measurements and the ideal midpoint. The simulation clips measurement times at zero and estimates its threshold from the observed means. At zero noise, two distinct ideal times are perfectly separable. With the constant-time control enabled, both ideal times are equal and the timing measurement cannot distinguish them, even at zero noise.

**Copy** in the timing model confirms which seed was copied. If clipboard access is unavailable, select and copy the displayed seed. Record the model settings alongside the seed to reproduce a run.

## Statistical testing exercise

The **[Evidence lab](https://systemslibrarian.github.io/crypto-lab-hqc-timing/#statistical-testing)** teaches false alarms, missed detections and planned multiple comparisons. Predict a change, adjust effect size δ/σ, samples per group, significance level and number of tests, then compare analytic predictions with 2,000 seeded all-null families and a separate 2,000 single comparisons at the chosen effect. Repeating the same settings and seed reproduces the counts. At zero effect, the single-test rejection probability equals the per-test significance level. Optional Bonferroni correction makes the false-alarm/power tradeoff visible. Changing any setting retires previous simulation results.

Extreme predictions are displayed as bounds, so a run with zero misses is distinguishable from an impossible miss. This is a separate two-sided Gaussian z-test model with known common variance, independent observations and equal group sizes. The all-null family false-alarm probability assumes independent comparisons; Bonferroni's union bound remains valid under dependence if the individual tests are valid. Power is for one comparison with the specified effect, not full-key recovery or detection of every leaking point. The simulation samples standardized statistics, not hardware traces. It does not calibrate the timing simulator's clipped-noise diagnostic, implement FDR control, or reproduce Welch/MI tests. Repeated peeking or optional stopping needs a separate sequential analysis.

Source: Mather, Oswald, Bandenburg and Wójcik, [Does My Device Leak Information? An a priori Statistical Power Analysis of Leakage Detection Tests](https://doi.org/10.1007/978-3-642-42033-7_25) (2013), §§3.1–3.2. This simplified exercise illustrates those distinctions, not the paper's full evaluation.

Regression cases use the timing lab's own seed derivation: seed 174, weight 5, noise 3, 10 queries/position and constant-time mode yields z ≈ 4.021, a possible null false alarm; seed 5 with the Borderline preset yields 31/32 correct bits, which must remain partial recovery. These are synthetic engine checks, not HQC vulnerabilities.

## Python Challenge

The [Challenge](https://systemslibrarian.github.io/crypto-lab-hqc-timing/#challenge) at the end of the page runs a student's Python program, once per game, against the lab's own decoder model (`decode` in `src/engine.ts`).

- **What the program receives.** An `oracle` with two methods. `info()` returns the public numbers: 16 positions, 4 of them secret, noise σ = 8, 16 samples per position, 256 measurements, the bit order, and whether the constant-time control is on. `measure(i)` flips the bit at position `i`, runs the decoder once and returns one noisy time.
- **What it returns.** `def recover(oracle) -> bytes:` returns two bytes that mark four positions: bit `i` (little-endian) is 1 for position `i`.
- **How a game is won.** The program called `info()` once, took all 16 samples of all 16 positions, and marked exactly the four secret positions. Three out of four is a loss. A wrong input, a 17th sample of one position, a second `info()` call, an answer in the wrong format, an error or a game longer than 4 seconds stops the batch and never counts as a win. Every game draws its positions and its noise with `crypto.getRandomValues`. The seeded generator of the timing lab is not used here: 256 samples are enough to find a 32-bit seed by trying them all.
- **Predicted results.** A flip at a secret position leaves 3 errors (ideal time 44), any other flip leaves 5 (ideal time 60). The worked program averages the 16 samples of each position, which reduces the noise to 2 units, and takes the four lowest averages. It is expected to miss fewer than one game in a million. A program that uses one sample per position wins about one game in four. A blind guess wins with probability 1/1,820.
- **The control.** A second exercise plays the same game with the ideal time fixed at 84 for every flip. The times do not depend on the secret, so every program that follows the rules wins with probability 1/1,820. The unit tests allow at most 3 wins in 200 seeded control games. This is a control in the model, not proof that a real program runs in constant time, and the Challenge is not an attack on real HQC.
- **The kit.** `python/` (downloadable from the panel as `hqc-timing-python-kit.zip`) has the starter, the worked program, `run_game.py` and its own tests. The student's program runs in a separate Python process that sees only `info` and `measure`. The page and the kit read their words from `python/fixtures/messages.json`, and both test suites play the 55 games in `python/fixtures/decisions.json`.

Run only your own or trusted Python files. The native runner executes the selected file with your
local account’s permissions, including access to files and the network available to that account.

The Further reading section starts with the original HQC paper and a SAC 2019 timing attack on its BCH decoder, then maps checked sources to the timing model, statistical exercise, distinct real implementation leaks and Challenge. The 2020 study's reported historical HQC-128-1 result used 5,441 decoding requests and about 93% success in its studied setup; these figures are not the browser game's query count or success estimate.

## What Can Go Wrong

- **Decoder runtime that scales with error weight** — the original 2020 attack exploited exactly this; the BCH decoder finished faster when fewer errors were present, leaking the secret support.
- **Leaks that survive a constant-time decoder** — the 2022 rejection-sampling attack showed that fixing the decoder is not enough if the re-encryption step still branches on secret data.
- **Variable-time CPU instructions** — the 2024 "Divide and Surrender" attack used a division instruction whose timing depended on its operands; the fix was manual Barrett reduction. The paper’s DIV-SMT experiment required co-location on the same physical core on the tested vulnerable platform.
- **Compiler-reintroduced leaks** — [Dong and Guo (CRYPTO 2026), §§4 and 7](https://doi.org/10.1007/978-3-032-35398-6_8) found secret-dependent control flow in specific Clang 14 and 15 builds of the August 2025 AVX2-optimized HQC decoder. The experiment used a co-located adversary with shared-library access. Later tested compiler versions removed that particular path and still emitted other secret-dependent branches. Recheck the compiled binary for each compiler, optimization configuration, and target you support.
- **"Fast enough" thinking** — sub-microsecond timing differences are measurable when an attacker can make thousands of queries, so approximate constant time is not constant time.

## Real-World Usage

- **HQC standardisation** — NIST selected HQC in 2025 as a code-based KEM, providing algorithmic diversity alongside lattice-based ML-KEM; its implementation security is now under intense scrutiny.
- **Constant-time decoding** — the 2020 study evaluated a constant-time BCH decoder for the weight-dependent signal it observed. Check the full decapsulation path in each compiled build, including decoding and re-encryption.
- **Barrett reduction** — the 2024 HQC report discusses replacing variable-time division. Verify that the compiled instructions and memory accesses are independent of secrets on the target.
- **Binary-level constant-time verification** — tooling and CI checks that inspect compiled output for secret-dependent branches, motivated by the 2026 compiler-induced leak.
- **Chosen-ciphertext hardening (FO transform)** — Fujisaki–Okamoto variants can yield chosen-ciphertext security under their stated assumptions and models. The proof does not cover timing leakage from the implementation. Re-encryption must be checked alongside decoding. See [Hofheinz, Hövelmanns and Kiltz, TCC 2017](https://doi.org/10.1007/978-3-319-70500-2_12).

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-hqc-timing
cd crypto-lab-hqc-timing
npm install
npm run dev
```

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original HQC paper.** Aguilar Melchor, Blazy, Deneuville, Gaborit and Zémor, “Efficient Encryption From Random Quasi-Cyclic Codes,” IEEE Transactions on Information Theory 64(5) (2018). [doi:10.1109/tit.2018.2804444](https://doi.org/10.1109/tit.2018.2804444). Introduces HQC, encryption based on decoding random quasi-cyclic codes in the Hamming metric, with an IND-CPA security proof and an analysis of decryption failures: the scheme whose implementations the timing leaks on this page target.
- **Timing attack on HQC’s BCH decoder.** Paiva and Terada, “A Timing Attack on the HQC Encryption Scheme,” Selected Areas in Cryptography – SAC 2019, Springer LNCS (2020). [doi:10.1007/978-3-030-38471-5_22](https://doi.org/10.1007/978-3-030-38471-5_22). A timing attack on HQC aimed at the decryption time of its BCH decoder; read it beside the 2020 study, since both concern the decoder timing that the weight-dependent timing model abstracts.
- **Weight-dependent timing model, Challenge.** Wafo-Tapa et al., “A practicable timing attack against HQC and its countermeasure,” Advances in Mathematics of Communications (2020). [doi:10.3934/amc.2020126](https://doi.org/10.3934/amc.2020126). Weight-dependent timing model: Documents the historical BCH decoder timing signal; this lab models the weight relationship with synthetic times. Challenge: Motivates the chosen-bit-flip, weight-dependent timing recovery game; the game is an abstract model, not an HQC implementation.
- **Leakage testing and power, Challenge.** Mather, Oswald, Bandenburg and Wójcik, “Does My Device Leak Information? An a priori Statistical Power Analysis of Leakage Detection Tests,” IACR ePrint 2013/298. [Official source (no DOI)](https://eprint.iacr.org/2013/298). Leakage testing and power: Frames false alarms, missed detections and planned statistical power in leakage testing. Challenge: Supports reporting sampled success with uncertainty and a separate constant-time control.
- **Distinct implementation leaks.** Guo et al., “Don’t Reject This: Key-Recovery Timing Attacks Due to Rejection-Sampling in HQC and BIKE,” TCHES 2022. [doi:10.46586/tches.v2022.i3.223-263](https://doi.org/10.46586/tches.v2022.i3.223-263). Distinct implementation leaks: Shows a distinct rejection-sampling leak after decoder hardening.
- **Distinct implementation leaks.** Schröder et al., “Divide and Surrender: Exploiting Variable Division Instruction Timing in HQC Key Recovery,” USENIX Security 2024. [Official source (no DOI)](https://www.usenix.org/conference/usenixsecurity24/presentation/schr%C3%B6der). Distinct implementation leaks: Shows the variable-division instruction leak in a specific optimized implementation.
- **Distinct implementation leaks.** Dong and Guo, “Breaking Optimized HQC,” CRYPTO 2026. [doi:10.1007/978-3-032-35398-6_8](https://doi.org/10.1007/978-3-032-35398-6_8). Distinct implementation leaks: Shows why compiler output and target build matter for timing review.

<!-- END GENERATED FURTHER READING -->

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [HQC Timing Break](https://systemslibrarian.github.io/crypto-lab-hqc-timing-break/)
- [HQC Vault](https://systemslibrarian.github.io/crypto-lab-hqc-vault/)
- [KyberSlash](https://systemslibrarian.github.io/crypto-lab-kyberslash/)
- [Syndrome Drain](https://systemslibrarian.github.io/crypto-lab-syndrome-drain/)
- [Timing Oracle](https://systemslibrarian.github.io/crypto-lab-timing-oracle/)

<!-- END GENERATED RELATED DEMOS -->

The page and these two lists share `src/reading.json` and `src/related.json`. Run `npm run reading:write` after editing either; the build runs `npm run reading:check` first. [The verification record](docs/doi-verification.json) holds the bibliographic metadata of each DOI.

## Tech

Vite + TypeScript, zero runtime dependencies. `src/engine.ts` implements the timing simulation, the timing-oracle attack, and the closed-form distinguisher analysis (`analyzeDistinguisher`, a normal-CDF model for an ideal midpoint threshold); `src/data.ts` holds the attack timeline and defenses; `src/ui.ts` is the interactive lab, including the live SVG distribution panel. Dark mode follows your OS preference on first load and is toggleable + persisted. The UI is mobile-first (44 px tap targets, fluid type, stacking layout), keyboard-accessible (skip link, visible focus rings, ARIA labels on every region), and respects `prefers-reduced-motion`, `forced-colors`, and print.

```bash
npm install
npm run dev       # local dev server
npm run build     # type-check + production build to dist/
npm test          # vitest unit tests (engine: erf/normalCdf KATs, distinguisher-vs-attack agreement, constant-time collapse)
                  # + the Python kit's tests + 21 deliberate mistakes in the Challenge game, each caught by a unit test
npm run test:a11y # axe-core WCAG A/AA gate (dark + light)
```

The unit tests compare the ideal-midpoint prediction with the simulator’s measured counts, check known normal-CDF values, and verify that the no-signal model has zero separation. The simulator uses a different threshold, so its counts can differ from the ideal prediction. GitHub Pages deployment runs on every push to `main` via `.github/workflows/deploy.yml`, gated on `npm test` (unit) → `npm run build` → `npm run test:a11y` (accessibility) → upload → deploy.

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

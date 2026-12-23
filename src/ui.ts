import { recoveryVerdict } from './verdict';
import { renderStatistics } from './statistics-ui';
// ui.ts — HQC timing side-channel lab UI.
import {
	makeSecret,
	timingAttack,
	decode,
	createRng,
	randomSeed,
	formatSeed,
	analyzeDistinguisher,
	SIGNAL_GAP,
	DECISION_MARGIN,
	type SimParams,
	type Distinguisher,
	type AttackResult,
} from './engine.ts';
import { TIMELINE, DEFENSES, FACTS, PRESETS, CONTROL_RANGES, type Preset } from './data.ts';
import { mountHqcChallenge } from './student-challenge.ts';

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
	html?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (html !== undefined) node.innerHTML = html;
	return node;
}

let announceTimer: number | null = null;
function announce(message: string): void {
	const live = document.getElementById('live-status');
	if (!live) return;
	if (announceTimer !== null) {
		window.clearTimeout(announceTimer);
		announceTimer = null;
	}
	live.textContent = '';
	announceTimer = window.setTimeout(() => {
		live.textContent = message;
		announceTimer = null;
	}, 50);
}

function renderHero(): HTMLElement {
	const hero = el('div', 'hero-panel');
	hero.innerHTML = `
    <button id="theme-toggle" class="theme-toggle" type="button" aria-label="Switch to light mode" aria-pressed="true">
      <span aria-hidden="true">\u{1F319}</span>
    </button>
    <header class="cl-hero">
      <div class="cl-hero-main">
        <h1 class="cl-hero-title">HQC Timing Leak</h1>
        <p class="cl-hero-sub">Code-based KEM · Timing side-channel</p>
        <p class="cl-hero-desc">Explore how averaging can reveal a weight-dependent signal in synthetic decoder timings. Compare the model with the weight-dependent timing term removed.</p>
      </div>
      <aside class="cl-hero-why" aria-label="Why it matters">
        <span class="cl-hero-why-label">WHY IT MATTERS</span>
        <p class="cl-hero-why-text">Quantum computers exist today. Fault tolerance controls errors. Q-Day here also requires enough capacity and speed to compromise a real key exchange. HQC aims to protect key exchange even then. An implementation can still leak through timing on an ordinary computer. A 2020 study demonstrated this in the historical HQC-128-1 implementation.</p>
      </aside>
    </header>
    <details class="why-details">
      <summary><span class="why-summary-text">Which parts come from real HQC research?</span></summary>
      <p>
        Wafo-Tapa et al. (2020) linked BCH decoder runtime to error weight in a historical
        HQC implementation. The figures below are from that study. Later work found further leaks in
        rejection sampling (2022), a division instruction (2024), and compiler-rewritten
        constant-time code (2026).
      </p>
      <p>
        The <em>decoder here is not</em>. To make the side-channel visible without shipping a
        full HQC implementation, this lab models decode time as
        <code>BASE + weight · TIME_PER_ERROR + Gaussian noise</code> — an abstraction, not a
        BCH decoder. The model illustrates the weight–timing relationship that inspired the exercise.
        It omits the published attack’s HQC ciphertext construction and blockwise recovery. The times are synthetic.
      </p>
    </details>
    <aside class="hero-metric-card" aria-label="HQC at a glance">
      <p class="hero-metric-label">${FACTS.scheme}</p>
      <dl class="hero-stats">
        <div class="hero-stat-row"><dt>Status</dt><dd>${FACTS.status}</dd></div>
        <div class="hero-stat-row"><dt>2020 HQC-128-1</dt><dd>${FACTS.realQueries} requests</dd></div>
        <div class="hero-stat-row"><dt>Success</dt><dd>${FACTS.realSuccess}</dd></div>
        <div class="hero-stat-row"><dt>Time</dt><dd>${FACTS.realTime}</dd></div>
      </dl>
      <p class="hero-metric-note">Math can be secure while the implementation leaks.</p>
    </aside>
  `;
	return hero;
}

function renderChallengeCallout(): HTMLElement {
	const callout = el('div', 'challenge-callout');
	callout.innerHTML = '<a href="#challenge">🎯 Challenge — write your own attack in Python and measure it →</a>';
	return callout;
}

// --- the distinguisher: the statistics behind the attack ------------------
// Draws the two decode-time distributions (flip removes an error vs adds one)
// at both a single-query width (sigma) and the averaged width (sigma/sqrt(N)),
// so you can see averaging pull two overlapping bells apart. Live, closed-form,
// and independent of the sampling run — it updates on every slider input.

const DIST_W = 460;
const DIST_H = 190;
const DIST_PAD_X = 14;
const DIST_PAD_TOP = 16;
const DIST_BASE = DIST_H - 26; // y of the baseline

// Unit-peak Gaussian as an SVG path, clipped to the plot box.
function gaussPath(
	mu: number,
	sigma: number,
	lo: number,
	hi: number,
	close: boolean,
): string {
	const span = hi - lo || 1;
	const s = Math.max(sigma, span / 260); // keep near-zero-noise spikes drawable
	const steps = 120;
	const pts: string[] = [];
	for (let i = 0; i <= steps; i++) {
		const x = lo + (span * i) / steps;
		const y = Math.exp(-0.5 * ((x - mu) / s) ** 2); // 0..1, unit peak
		const px = DIST_PAD_X + ((x - lo) / span) * (DIST_W - 2 * DIST_PAD_X);
		const py = DIST_BASE - y * (DIST_BASE - DIST_PAD_TOP);
		pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
	}
	const line = 'M' + pts.map((p, i) => (i === 0 ? p : 'L' + p)).join(' ');
	if (!close) return line;
	const x0 = DIST_PAD_X;
	const x1 = DIST_W - DIST_PAD_X;
	return `${line} L${x1.toFixed(1)},${DIST_BASE} L${x0.toFixed(1)},${DIST_BASE} Z`;
}

function xToPx(x: number, lo: number, hi: number): number {
	const span = hi - lo || 1;
	return DIST_PAD_X + ((x - lo) / span) * (DIST_W - 2 * DIST_PAD_X);
}

function distinguisherSvg(d: Distinguisher): string {
	// Plot window: wide enough to show the single-query spread of both bells.
	const pad = Math.max(3 * d.sigmaQuery, d.gap * 0.35, 6);
	const lo = Math.min(d.muError, d.muClean) - pad;
	const hi = Math.max(d.muError, d.muClean) + pad;

	const thrPx = xToPx(d.threshold, lo, hi);
	const errPx = xToPx(d.muError, lo, hi);
	const cleanPx = xToPx(d.muClean, lo, hi);

	// Averaged (bold, filled) — the distribution of the per-position mean.
	const errMean = gaussPath(d.muError, d.sigmaMean, lo, hi, true);
	const cleanMean = gaussPath(d.muClean, d.sigmaMean, lo, hi, true);
	// Single query (faint outline) — one raw measurement, for contrast.
	const errOne = gaussPath(d.muError, d.sigmaQuery, lo, hi, false);
	const cleanOne = gaussPath(d.muClean, d.sigmaQuery, lo, hi, false);

	const sameCenter = Math.abs(d.muError - d.muClean) < 0.001;
	const description = d.sigmaQuery === 0
		? sameCenter
			? 'Both classes have the same decode time in the noiseless model.'
			: 'The classes have two distinct decode times in the noiseless model.'
		: sameCenter
			? 'The decode-time distributions of the two classes coincide.'
			: 'Two decode-time distributions and the ideal midpoint between them.';

	return `
    <svg class="dist-svg" viewBox="0 0 ${DIST_W} ${DIST_H}" role="img"
         aria-label="${description}" preserveAspectRatio="none">
      <title>${description}</title>
      <line class="dist-baseline" x1="${DIST_PAD_X}" y1="${DIST_BASE}" x2="${DIST_W - DIST_PAD_X}" y2="${DIST_BASE}" />
      <path class="dist-one dist-one--err" d="${errOne}" />
      ${sameCenter ? '' : `<path class="dist-one dist-one--clean" d="${cleanOne}" />`}
      <path class="dist-fill dist-fill--err" d="${errMean}" />
      <path class="dist-fill dist-fill--clean" d="${cleanMean}" />
      ${sameCenter ? '' : `<line class="dist-threshold" x1="${thrPx.toFixed(1)}" y1="${DIST_PAD_TOP - 4}" x2="${thrPx.toFixed(1)}" y2="${DIST_BASE}" />`}
      <g class="dist-labels" aria-hidden="true">
        <text x="${errPx.toFixed(1)}" y="${DIST_BASE + 16}" text-anchor="middle" class="dist-tag dist-tag--err">removes error</text>
        ${sameCenter ? '' : `<text x="${cleanPx.toFixed(1)}" y="${DIST_BASE + 16}" text-anchor="middle" class="dist-tag dist-tag--clean">adds error</text>`}
      </g>
    </svg>`;
}

function distinguisherMarkup(d: Distinguisher, weight: number, size: number): string {
	const fmt = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '∞');
	const zText = d.constantTime ? 'No separation' : Number.isFinite(d.z) ? d.z.toFixed(1) + 'σ' : 'Distinct exact times';
	const errPct =
		d.sigmaQuery === 0 && !d.constantTime ? '0.0%' :
			d.perBitError >= 0.005 ? (d.perBitError * 100).toFixed(1) + '%' : '<0.5%';
	const expWrong = d.expectedWrong;
	const noSignal = `The two timing distributions coincide. Timing adds no information about which positions are errors. The ideal symmetric prediction is 50% error. With ${weight} error positions, labeling every position clean still matches ${size - weight} of ${size} bits without any timing measurements.`;
	const signalMath = `The two class means sit a fixed <span class="mono-inline">gap = 2·t = ${SIGNAL_GAP}</span> apart
        (<span class="mono-inline">t</span> = time per extra error). The threshold is midway, so the
        <span class="mono-inline">margin = t = ${DECISION_MARGIN}</span>.`;
	const math = d.constantTime
		? `The class means coincide. ${d.sigmaQuery === 0
			? 'Both signal and noise are zero, so their ratio is undefined.'
			: 'The midpoint margin and standardized separation are both zero.'}
        The ideal symmetric reference assigns 50% error.`
		: `${signalMath} ${d.sigmaQuery === 0
			? 'At zero noise the ideal midpoint separates the two exact times, giving zero classification errors.'
			: `Averaging <span class="mono-inline">N</span> queries reduces the noise on each position's mean
        from <span class="mono-inline">σ</span> to <span class="mono-inline">σ⁄√N</span>. With the ideal
        midpoint, the error probability is the Gaussian tail beyond the threshold:`}`;
	const verdict = d.constantTime
		? noSignal
		: d.z === Infinity
			? 'In the noiseless teaching model the two classes have distinct predicted times.'
			: d.z >= 4
				? 'The averaged distributions have little overlap, so the ideal model predicts few classification errors.'
				: d.z >= 2
					? 'The bells still overlap. Under the model, averaging more independent queries or reducing noise lowers the expected error rate.'
					: 'Heavy overlap: the averaged means still cross the threshold often, so recovery is unreliable. This is what too few queries (or too much noise) looks like.';

	return `
    <div class="panel-header">
      <h3 id="dist-heading">Why averaging works: the distinguisher</h3>
      <span class="vs-chip ${d.constantTime ? 'vs-chip--stark' : d.z >= 3 ? 'vs-chip--snark' : 'vs-chip--tie'}" role="status">${
				d.constantTime ? 'No signal' : Number.isFinite(d.z) ? `z = ${d.z.toFixed(1)}σ` : 'Trivial'
			}</span>
    </div>
    <p class="panel-copy">
      Each position is one of two cases: the flip either <strong>removes</strong> a secret error
      or <strong>adds</strong> one. ${d.constantTime ? 'Both have the same ideal time with the control enabled.' : 'Removing an error gives the lower ideal time.'}
      ${d.sigmaQuery === 0 ? 'Each class has one exact time. The chart marks those times with narrow peaks.' : `A single
      query is the wide faint outline; averaging <span class="mono-inline">${d.trials}</span> queries
      is the bold curve, narrower by a factor of <span class="mono-inline">√${d.trials}</span>.`}
    </p>
    <figure class="dist-figure">
      ${distinguisherSvg(d)}
      <figcaption class="dist-caption">
        <span class="dist-key"><span class="dist-key-swatch dist-key-swatch--err"></span>Flip a secret position</span>
        <span class="dist-key"><span class="dist-key-swatch dist-key-swatch--clean"></span>Flip a clean position</span>
        ${d.constantTime ? '' : '<span class="dist-key"><span class="dist-key-swatch dist-key-swatch--thr"></span>Ideal midpoint</span>'}
        ${d.sigmaQuery === 0 ? '' : '<span class="dist-key dist-key--muted">Faint = one query · Bold = averaged</span>'}
      </figcaption>
    </figure>
    <dl class="dist-stats" aria-label="Distinguisher statistics">
      <div class="dist-stat">
        <dt>Signal gap</dt>
        <dd><span class="dist-stat-val">${d.gap.toFixed(0)}</span><span class="dist-stat-unit">time units</span></dd>
      </div>
      <div class="dist-stat">
        <dt>Noise σ (per query)</dt>
        <dd><span class="dist-stat-val">${fmt(d.sigmaQuery)}</span></dd>
      </div>
      <div class="dist-stat">
        <dt>σ ⁄ √N (averaged)</dt>
        <dd><span class="dist-stat-val">${fmt(d.sigmaMean)}</span></dd>
      </div>
      <div class="dist-stat">
        <dt>Separation z</dt>
        <dd><span class="dist-stat-val">${zText}</span></dd>
      </div>
      <div class="dist-stat">
        <dt>Ideal error / position</dt>
        <dd><span class="dist-stat-val">${errPct}</span></dd>
      </div>
      <div class="dist-stat dist-stat--wide">
        <dt>Ideal expected wrong bits</dt>
        <dd><span class="dist-stat-val">${expWrong < 0.05 ? '≈0' : expWrong.toFixed(1)}</span><span class="dist-stat-unit">of ${size}</span></dd>
      </div>
    </dl>
    <p class="panel-copy dist-verdict">${verdict}</p>
    <details class="dist-math">
      <summary>The math</summary>
      <p>${math}</p>
      ${!d.constantTime && d.sigmaQuery > 0 ? '<p class="dist-formula">P(wrong bit) = Φ(−z), &nbsp; z = margin ⁄ (σ⁄√N) = t·√N ⁄ σ</p>' : ''}
      <p>
        At fixed per-query noise, four times as many independent samples halve the standard error of the mean.
        Doubling the per-query noise requires four times as many samples to keep the same separation.
        Halving the per-query noise requires one-quarter as many.
      </p>
      <p>
        The no-signal control sets <span class="mono-inline">gap = 0</span> by construction in this model.
        These synthetic data
        cannot establish that a real decoder is constant-time.
      </p>
      <p>
        The formula assumes an ideal midpoint threshold and Gaussian noise without clipping. The simulator
        clips each time at zero and estimates its threshold from the observed minimum and maximum means.
        At <span class="mono-inline">z = 3</span>, the ideal model
        still predicts about 0.135% error per bit. Individual runs can still miss bits.
      </p>
    </details>
    ${d.constantTime ? '' : `<p class="sr-only">Signal gap ${d.gap.toFixed(0)} time units, per-query noise ${fmt(d.sigmaQuery)}, averaged over ${d.trials} queries gives standard error ${fmt(d.sigmaMean)}, a separation of ${zText}, so the ideal model expects about ${expWrong.toFixed(1)} of ${size} bits wrong.</p>`}`;
}

// --- the interactive attack lab -------------------------------------------
function renderLab(): HTMLElement {
	const section = el('section', 'lab-section');
	section.setAttribute('aria-labelledby', 'playground-heading');
	section.id = 'lab';
	section.innerHTML = `
    <div class="section-heading-row">
      <div>
        <p class="section-kicker">Live attack</p>
        <h2 id="playground-heading" tabindex="-1">Timing Oracle Lab</h2>
        <p class="section-footnote">
          In this model, changing one of 32 positions either <em>removes</em> an error (lower
          ideal time) or <em>adds</em> one (higher ideal time). Averaging independent measurements
          reduces the standard error of the mean. The distinguisher predicts classification error under an ideal threshold;
          the simulator can still make mistakes.
        </p>
      </div>
    </div>

    <div class="preset-row" role="group" aria-label="Preset scenarios">
      <span class="preset-label">Start here:</span>
      ${PRESETS.map(
				(p) => `
        <button type="button" class="preset-chip" data-preset="${p.id}" aria-label="${p.label}: ${p.desc}">
          <span class="preset-chip-title">${p.label}</span>
          <span class="preset-chip-desc">${p.desc}</span>
        </button>`,
			).join('')}
    </div>

    <ol class="how-steps" aria-label="How the attack works">
      <li class="how-step">
        <span class="how-step-num" aria-hidden="true">1</span>
        <div>
          <h3>Inject</h3>
          <p>Flip a single bit at position <span class="mono-inline">i</span> of a chosen ciphertext.</p>
        </div>
      </li>
      <li class="how-step">
        <span class="how-step-num" aria-hidden="true">2</span>
        <div>
          <h3>Measure</h3>
          <p>Compare mean decode times. Averaging independent measurements makes the mean less variable. Each measurement still has the same noise.</p>
        </div>
      </li>
      <li class="how-step">
        <span class="how-step-num" aria-hidden="true">3</span>
        <div>
          <h3>Threshold</h3>
          <p>Bars below the threshold are guessed as secret-error positions.</p>
        </div>
      </li>
    </ol>

    <form class="control-bar" id="lab-controls" aria-label="Attack simulation controls" onsubmit="return false">
      <div class="control-group">
        <label for="weight">Secret error weight
          <span class="control-help">how many bits are in the secret support</span>
        </label>
        <div class="slider-row">
          <input id="weight" name="weight" type="range" min="${CONTROL_RANGES.weight.min}" max="${CONTROL_RANGES.weight.max}" value="5" aria-describedby="weight-val-desc" />
          <output id="weight-val" class="mono-inline" for="weight" aria-live="off">5</output>
        </div>
        <span id="weight-val-desc" class="sr-only">Number of secret error positions out of 32</span>
      </div>

      <div class="control-group">
        <label for="noise">Measurement noise
          <span class="control-help">standard deviation in time units</span>
        </label>
        <div class="slider-row">
          <input id="noise" name="noise" type="range" min="${CONTROL_RANGES.noise.min}" max="${CONTROL_RANGES.noise.max}" value="3" step="1" aria-describedby="noise-val-desc" />
          <output id="noise-val" class="mono-inline" for="noise" aria-live="off">3</output>
        </div>
        <span id="noise-val-desc" class="sr-only">Higher noise makes the timing signal harder to detect</span>
      </div>

      <div class="control-group">
        <label for="trials">Queries per position
          <span class="control-help">more trials average out noise</span>
        </label>
        <div class="slider-row">
          <input id="trials" name="trials" type="range" min="${CONTROL_RANGES.trials.min}" max="${CONTROL_RANGES.trials.max}" value="120" step="${CONTROL_RANGES.trials.step}" aria-describedby="trials-val-desc" />
          <output id="trials-val" class="mono-inline" for="trials" aria-live="off">120</output>
        </div>
        <span id="trials-val-desc" class="sr-only">Number of timed decode queries averaged per position</span>
      </div>

      <div class="control-group control-group--toggle">
        <label class="toggle-wrap" for="ct">
          <input id="ct" name="ct" type="checkbox" />
          <span class="toggle-text">
            <span class="toggle-title">Constant-time defense</span>
            <span class="control-help">remove the model’s weight-dependent timing term</span>
          </span>
        </label>
        <label class="toggle-wrap" for="compare">
          <input id="compare" name="compare" type="checkbox" />
          <span class="toggle-text">
            <span class="toggle-title">Side-by-side</span>
            <span class="control-help">render vulnerable and defended on the same secret</span>
          </span>
        </label>
      </div>

      <div class="seed-row" role="group" aria-label="Run reproducibility">
        <span class="seed-label">Seed</span>
        <span id="seed-value" class="seed-value" aria-live="polite">—</span>
        <button id="seed-lock" type="button" class="seed-button" aria-pressed="false" aria-label="Lock seed so the same secret is reused on each run">
          <span class="seed-icon" aria-hidden="true">🔓</span>
          <span class="seed-button-text">Lock</span>
        </button>
        <button id="seed-copy" type="button" class="seed-button" aria-label="Copy seed to clipboard">
          <span class="seed-icon" aria-hidden="true">⧉</span>
          <span class="seed-button-text">Copy</span>
        </button>
        <span id="seed-copy-status" class="seed-copy-status" role="status" aria-atomic="true"></span>
      </div>

      <div class="control-group control-group--actions">
        <button id="reroll" class="ghost-button" type="button" aria-label="New secret: generate a new random secret and re-run">
          <span aria-hidden="true">↻</span>
          <span>New secret</span>
        </button>
        <button id="run" class="action-button" type="submit">
          <span aria-hidden="true">▶</span>
          <span>Run timing attack</span>
        </button>
      </div>
    </form>

    <section id="distinguisher" class="panel-card panel-card--dist" aria-labelledby="dist-heading"></section>

    <div id="lab-results" class="lab-results" aria-live="off"></div>
  `;

	const $ = (id: string) => section.querySelector('#' + id) as HTMLElement;
	const weight = $('weight') as HTMLInputElement;
	const noise = $('noise') as HTMLInputElement;
	const trials = $('trials') as HTMLInputElement;
	const ct = $('ct') as HTMLInputElement;
	const compare = $('compare') as HTMLInputElement;
	const runBtn = $('run') as HTMLButtonElement;
	const rerollBtn = $('reroll') as HTMLButtonElement;
	const seedLockBtn = $('seed-lock') as HTMLButtonElement;
	const seedCopyBtn = $('seed-copy') as HTMLButtonElement;
	const seedCopyStatus = $('seed-copy-status');
	const seedValue = $('seed-value');
	const labResults = $('lab-results');
	const form = $('lab-controls') as HTMLFormElement;

	const N = 32;

	const distinguisherEl = $('distinguisher');

	function refreshDistinguisher(): void {
		const params: SimParams = {
			n: N,
			noise: parseFloat(noise.value),
			// In side-by-side mode the vulnerable decoder is the interesting one to analyse.
			constantTime: compare.checked ? false : ct.checked,
		};
		const currentWeight = parseInt(weight.value, 10);
		const d = analyzeDistinguisher(params, currentWeight, parseInt(trials.value, 10));
		distinguisherEl.innerHTML = distinguisherMarkup(d, currentWeight, N);
	}

	let runTimer: number | undefined;

	function setRunning(running: boolean): void {
		runBtn.disabled = running;
		runBtn.classList.toggle('is-running', running);
		if (running) runBtn.setAttribute('aria-busy', 'true');
		else runBtn.removeAttribute('aria-busy');
	}

	function retireResult(message: string): void {
		window.clearTimeout(runTimer);
		runTimer = undefined;
		setRunning(false);
		const note = el('p', 'section-footnote');
		note.textContent = message;
		labResults.replaceChildren(note);
		announce(message);
	}

	function settingsChanged(): void {
		for (const preset of section.querySelectorAll('.preset-chip[aria-pressed="true"]')) {
			preset.classList.remove('is-active');
			preset.setAttribute('aria-pressed', 'false');
		}
		retireResult('Settings changed. Run the timing model for these settings.');
	}

	const sync = () => {
		$('weight-val').textContent = weight.value;
		$('noise-val').textContent = noise.value;
		$('trials-val').textContent = trials.value;
		refreshDistinguisher();
	};
	[weight, noise, trials].forEach((input) => input.addEventListener('input', () => {
		sync();
		settingsChanged();
	}));

	let currentSeed = randomSeed();
	let seedLocked = false;
	let copyRequest = 0;

	function refreshSeedChip(): void {
		seedValue.textContent = formatSeed(currentSeed);
		seedLockBtn.setAttribute('aria-pressed', seedLocked ? 'true' : 'false');
		seedLockBtn.classList.toggle('is-locked', seedLocked);
		const icon = seedLockBtn.querySelector('.seed-icon');
		const text = seedLockBtn.querySelector('.seed-button-text');
		if (icon) icon.textContent = seedLocked ? '🔒' : '🔓';
		if (text) text.textContent = seedLocked ? 'Locked' : 'Lock';
		seedLockBtn.setAttribute(
			'aria-label',
			seedLocked ? 'Unlock seed and randomize on next run' : 'Lock seed so the same secret is reused on each run',
		);
	}

	function reflectCompareMode(): void {
		const inCompare = compare.checked;
		ct.disabled = inCompare;
		ct.parentElement?.classList.toggle('is-disabled', inCompare);
		labResults.classList.toggle('lab-results--compare', inCompare);
		labResults.classList.toggle('lab-results--single', !inCompare);
	}

	function bars(res: AttackResult): string {
		const max = Math.max(...res.perPosition.map((p) => p.meanTime), res.threshold) * 1.08;
		return res.perPosition
			.map((p) => {
				const h = Math.max(2, (p.meanTime / max) * 100);
				const cls = p.guessedBit === 1 ? (p.correct ? 'bar--hit' : 'bar--miss') : 'bar--clean';
				// Bars are decorative: the chart already carries an sr-only summary
				// (#chart-summary-*) describing every position for assistive tech, so
				// each bar is role="presentation" with no ARIA attrs (aria-label is
				// prohibited on presentation). title stays as a sighted-hover tooltip.
				return `<div class="bar ${cls}" style="--bar-height:${h}%" role="presentation" title="pos ${p.position}: ${p.meanTime.toFixed(1)} → ${p.guessedBit}${p.correct ? ' ✓' : ' ✗'}"></div>`;
			})
			.join('');
	}

	function chartMarkup(res: AttackResult, params: SimParams, idSuffix: string): string {
		const max = Math.max(...res.perPosition.map((p) => p.meanTime), res.threshold) * 1.08;
		const thrPct = (res.threshold / max) * 100;
		const ticks = Array.from({ length: N }, (_, i) =>
			i % 4 === 0
				? `<span class="chart-tick" aria-hidden="true">${i}</span>`
				: '<span class="chart-tick chart-tick--blank" aria-hidden="true"></span>',
		).join('');
		const summary = params.constantTime
			? `The model removes the secret-dependent timing term; noise can still vary the bars. ${res.bitsCorrect} of ${N} bits guessed correctly in this run.`
			: `${res.bitsCorrect} of ${N} bits recovered. Bars below the timing threshold are guessed as secret-error positions.`;
		const footnote = params.constantTime
			? 'Constant-time model: the ideal time is identical at every position. Observed means can differ through noise.'
			: 'Vulnerable: error positions decode faster, dropping below the threshold.';
		return `
      <div class="timing-chart">
        <div class="chart-area">
          <div class="threshold-line" style="bottom:${thrPct}%"><span>threshold</span></div>
          ${bars(res)}
        </div>
        <div class="chart-axis" aria-hidden="true">${ticks}</div>
        <p class="section-footnote">${footnote}</p>
        <p id="chart-summary-${idSuffix}" class="sr-only">${summary}</p>
      </div>
    `;
	}

	function recoveryMarkup(res: AttackResult, secret: Uint8Array, params: SimParams): string {
		const recovered = Array.from(res.recovered);
		const truth = Array.from(secret);
		const cells = recovered
			.map((b, i) => {
				const ok = b === truth[i];
				const cls = `bit ${b ? 'bit--set' : ''} ${ok ? '' : 'bit--wrong'}`.trim();
				const label = `Position ${i}: recovered ${b}${ok ? '' : ' (wrong)'}`;
				return `<span class="${cls}" role="listitem" aria-label="${label}">${b}</span>`;
			})
			.join('');
		const truthCells = truth
			.map((b, i) => `<span class="bit ${b ? 'bit--set' : ''}" role="listitem" aria-label="Position ${i}: actual ${b}">${b}</span>`)
			.join('');
		const recoveredSupport: number[] = [];
		const actualSupport: number[] = [];
		let tp = 0;
		let fp = 0;
		let fn = 0;
		for (let i = 0; i < N; i++) {
			const r = recovered[i] === 1;
			const t = truth[i] === 1;
			if (r) recoveredSupport.push(i);
			if (t) actualSupport.push(i);
			if (r && t) tp++;
			else if (r && !t) fp++;
			else if (!r && t) fn++;
		}
		const fmtSet = (a: number[]) => (a.length ? `{${a.join(', ')}}` : '{ }');
		const pct = (res.accuracy * 100).toFixed(0);

		const verdict = recoveryVerdict(res, params.constantTime);
		return `
      <dl class="support-summary" aria-label="Support set comparison">
        <div class="support-row">
          <dt>Recovered</dt>
          <dd class="mono-block-inline">${fmtSet(recoveredSupport)}</dd>
        </div>
        <div class="support-row">
          <dt>Actual</dt>
          <dd class="mono-block-inline">${fmtSet(actualSupport)}</dd>
        </div>
      </dl>
      <ul class="confusion-row" aria-label="Confusion counts">
        <li class="confusion-cell confusion-cell--tp"><span class="confusion-val">${tp}</span><span class="confusion-label">true positive</span></li>
        <li class="confusion-cell confusion-cell--fp"><span class="confusion-val">${fp}</span><span class="confusion-label">false positive</span></li>
        <li class="confusion-cell confusion-cell--fn"><span class="confusion-val">${fn}</span><span class="confusion-label">false negative</span></li>
      </ul>
      <details class="bit-details">
        <summary>Show bit-by-bit comparison</summary>
        <p class="hero-metric-label hero-metric-label--spaced">Recovered support</p>
        <div class="bit-row" role="list" aria-label="Recovered secret support bit row">${cells}</div>
        <p class="hero-metric-label hero-metric-label--spaced">Actual secret</p>
        <div class="bit-row" role="list" aria-label="Actual secret support bit row">${truthCells}</div>
      </details>
      <p class="recovery-stat"><strong>${res.bitsCorrect}/${N}</strong> bits correct · ${pct}%</p>
      <p class="recovery-stat">${res.totalQueries.toLocaleString()} timed queries</p>
      <p class="panel-copy">${verdict.text}</p>
      <p class="panel-copy">The gap diagnostic groups measurements using the true support for scoring, not for attacker guesses. <a href="#statistical-testing">Explore false alarms and missed detections.</a></p>
    `;
	}

	function chipFor(res: AttackResult, params: SimParams): { cls: string; text: string } {
		const v = recoveryVerdict(res, params.constantTime);
		return { cls: `vs-chip ${v.kind === 'alarm' || v.kind === 'full' ? 'vs-chip--snark' : 'vs-chip--tie'}`, text: v.chip };
	}

	function renderSingleResult(secret: Uint8Array, res: AttackResult, params: SimParams): void {
		const chip = chipFor(res, params);
		labResults.innerHTML = `
      <div class="result-column">
        <div class="panel-card panel-card--wide">
          <div class="panel-header">
            <h3 id="chart-heading">Per-position mean decode time</h3>
            <span class="${chip.cls}" role="status">${chip.text}</span>
          </div>
          <p class="panel-copy">Bars below the threshold line are guessed as secret-error positions.</p>
          <ul class="chart-legend" aria-label="Chart legend">
            <li><span class="legend-swatch legend-swatch--hit" aria-hidden="true"></span>Correct error guess</li>
            <li><span class="legend-swatch legend-swatch--miss" aria-hidden="true"></span>Wrong guess</li>
            <li><span class="legend-swatch legend-swatch--clean" aria-hidden="true"></span>Guessed clean</li>
            <li><span class="legend-swatch legend-swatch--thr" aria-hidden="true"></span>Threshold</li>
          </ul>
          ${chartMarkup(res, params, 'single')}
        </div>
        <div class="panel-card">
          <h3>Recovery</h3>
          <div class="recovery-out">${recoveryMarkup(res, secret, params)}</div>
        </div>
      </div>
    `;
		announce(`Attack complete. ${res.bitsCorrect} of ${N} bits correct. ${recoveryVerdict(res, params.constantTime).text}`);
	}

	function renderCompareResult(
		secret: Uint8Array,
		vulnRes: AttackResult,
		safeRes: AttackResult,
		vulnParams: SimParams,
		safeParams: SimParams,
	): void {
		const vulnChip = chipFor(vulnRes, vulnParams);
		const safeChip = chipFor(safeRes, safeParams);
		labResults.innerHTML = `
      <div class="result-column">
        <div class="panel-card">
          <div class="panel-header">
            <h3>Vulnerable decoder</h3>
            <span class="${vulnChip.cls}" role="status">${vulnChip.text}</span>
          </div>
          ${chartMarkup(vulnRes, vulnParams, 'vuln')}
        </div>
        <div class="panel-card">
          <h3>Vulnerable recovery</h3>
          <div class="recovery-out">${recoveryMarkup(vulnRes, secret, vulnParams)}</div>
        </div>
      </div>
      <div class="result-column">
        <div class="panel-card">
          <div class="panel-header">
            <h3>Constant-time decoder</h3>
            <span class="${safeChip.cls}" role="status">${safeChip.text}</span>
          </div>
          ${chartMarkup(safeRes, safeParams, 'safe')}
        </div>
        <div class="panel-card">
          <h3>Defended recovery</h3>
          <div class="recovery-out">${recoveryMarkup(safeRes, secret, safeParams)}</div>
        </div>
      </div>
    `;
		const vp = (vulnRes.accuracy * 100).toFixed(0);
		const sp = (safeRes.accuracy * 100).toFixed(0);
		announce(
			`Side-by-side complete. Vulnerable: ${vulnRes.bitsCorrect} of ${N} bits, ${vp}%, measured timing gap ${vulnRes.observedGap.toFixed(1)} time units. Constant-time: ${safeRes.bitsCorrect} of ${N} bits, ${sp}%, measured timing gap ${safeRes.observedGap.toFixed(1)} time units.`,
		);
	}

	function run(forceNewSeed = false): void {
		retireResult('Running the timing model for these settings…');
		if (forceNewSeed || !seedLocked) {
			currentSeed = randomSeed();
			copyRequest++;
			seedCopyStatus.textContent = '';
		}
		refreshSeedChip();
		refreshDistinguisher();

		const seed = currentSeed;
		const w = Number(weight.value);
		const noiseVal = Number(noise.value);
		const trialsVal = Number(trials.value);
		const sideBySide = compare.checked;
		const constantTime = ct.checked;

		setRunning(true);
		runTimer = window.setTimeout(() => {
			runTimer = undefined;
			try {
				const secret = makeSecret(N, w, createRng(seed));
				const noiseSeed = (seed ^ 0xa5a5a5a5) >>> 0;

				if (sideBySide) {
					// Use a fresh RNG per side, both seeded identically -> identical noise sequence.
					const vulnParams: SimParams = {
						n: N,
						noise: noiseVal,
						constantTime: false,
						rng: createRng(noiseSeed),
					};
					const safeParams: SimParams = {
						n: N,
						noise: noiseVal,
						constantTime: true,
						rng: createRng(noiseSeed),
					};
					const vulnRes = timingAttack(secret, vulnParams, trialsVal);
					const safeRes = timingAttack(secret, safeParams, trialsVal);
					renderCompareResult(secret, vulnRes, safeRes, vulnParams, safeParams);
				} else {
					const params: SimParams = {
						n: N,
						noise: noiseVal,
						constantTime,
						rng: createRng(noiseSeed),
					};
					const res = timingAttack(secret, params, trialsVal);
					renderSingleResult(secret, res, params);
				}
			} finally {
				setRunning(false);
			}
		}, 0);
	}

	form.addEventListener('submit', (e) => {
		e.preventDefault();
		run();
	});
	rerollBtn.addEventListener('click', () => run(true));
	ct.addEventListener('change', () => {
		refreshDistinguisher();
		settingsChanged();
	});
	compare.addEventListener('change', () => {
		reflectCompareMode();
		run();
	});
	seedLockBtn.addEventListener('click', () => {
		seedLocked = !seedLocked;
		refreshSeedChip();
	});
	seedCopyBtn.addEventListener('click', async () => {
		const request = ++copyRequest;
		const text = formatSeed(currentSeed);
		seedCopyStatus.textContent = '';
		try {
			await navigator.clipboard.writeText(text);
			if (request === copyRequest) seedCopyStatus.textContent = `Copied seed ${text}.`;
		} catch {
			if (request === copyRequest) {
				seedCopyStatus.textContent = 'Clipboard unavailable. Select and copy the displayed seed.';
			}
		}
	});

	function applyPreset(p: Preset): void {
		weight.value = String(p.weight);
		noise.value = String(p.noise);
		trials.value = String(p.trials);
		ct.checked = p.constantTime;
		sync();
		section.querySelectorAll<HTMLButtonElement>('.preset-chip').forEach((b) => {
			const isActive = b.dataset['preset'] === p.id;
			b.classList.toggle('is-active', isActive);
			b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
		});
		run();
	}
	section.querySelectorAll<HTMLButtonElement>('.preset-chip').forEach((btn) => {
		btn.addEventListener('click', () => {
			const id = btn.dataset['preset'];
			const preset = PRESETS.find((p) => p.id === id);
			if (preset) applyPreset(preset);
		});
	});

	refreshSeedChip();
	reflectCompareMode();
	refreshDistinguisher();
	queueMicrotask(() => applyPreset(PRESETS[0]!));

	void decode; // exported for console experimentation
	return section;
}

// --- timeline of real attacks ---------------------------------------------
function renderTimeline(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'history';
	section.setAttribute('aria-labelledby', 'timeline-heading');
	const items = TIMELINE.map((t) => {
		const cite = t.source
			? `<p class="attack-source"><a href="${t.source.url}" rel="noopener" target="_blank">${t.source.label} <span aria-hidden="true">↗</span></a></p>`
			: '';
		return `
    <article class="attack-step">
      <div class="attack-year" aria-hidden="true">${t.year}</div>
      <div class="attack-body">
        <div class="panel-header">
          <h3><span class="sr-only">${t.year}: </span>${t.title}</h3>
          <span class="vs-chip vs-chip--tie">${t.leak}</span>
        </div>
        <p class="panel-copy">${t.body}</p>
        ${cite}
      </div>
    </article>`;
	}).join('');
	section.innerHTML = `
    <div class="section-heading-row">
      <div>
        <p class="section-kicker">Real history</p>
        <h2 id="timeline-heading">Four Leaks, One Scheme</h2>
        <p class="section-footnote">These reports concern different implementations and attack conditions. A fix for one timing leak leaves the rest of the implementation to be checked.</p>
      </div>
    </div>
    <div class="attack-flow">${items}</div>
  `;
	return section;
}

// --- defenses --------------------------------------------------------------
function renderDefenses(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'defenses';
	section.setAttribute('aria-labelledby', 'defenses-heading');
	const good = DEFENSES.filter((d) => d.good)
		.map((d) => `<li><strong>${d.title}.</strong> ${d.body}</li>`)
		.join('');
	const bad = DEFENSES.filter((d) => !d.good)
		.map((d) => `<li><strong>${d.title}.</strong> ${d.body}</li>`)
		.join('');
	section.innerHTML = `
    <div class="section-heading-row">
      <div>
        <p class="section-kicker">Mitigation</p>
        <h2 id="defenses-heading">Closing the Channel</h2>
      </div>
    </div>
    <div class="reuse-grid">
      <div class="panel-card">
        <h3 id="defenses-do"><span class="sr-only">Recommended: </span>Do</h3>
        <ul class="trait-list trait-list--good" aria-labelledby="defenses-do">${good}</ul>
      </div>
      <div class="panel-card">
        <h3 id="defenses-dont"><span class="sr-only">Avoid: </span>Don’t</h3>
        <ul class="trait-list trait-list--bad" aria-labelledby="defenses-dont">${bad}</ul>
      </div>
    </div>
    <div class="warning-banner" role="note">
      <span class="warning-icon" aria-hidden="true">⚠️</span>
      <span>The constant-time control removes the modeled decoder signal. For an HQC deployment, check the full decapsulation path in the compiled build, including decoding and re-encryption.</span>
    </div>
    <p class="section-footnote section-footnote--scope">
      The Gaussian timing model is inspired by the historical link between error weight and decoder time.
      It omits real HQC ciphertext construction, BCH decoding, and the published blockwise recovery procedure.
    </p>
  `;
	return section;
}

/** The exhibits in page order, for the strip under the hero: each section's own heading. The Challenge is last. */
const EXHIBITS: readonly { id: string; title: string }[] = [
	{ id: 'lab', title: 'Timing Oracle Lab' },
	{ id: 'statistical-testing', title: 'When a timing test gets it wrong' },
	{ id: 'history', title: 'Four Leaks, One Scheme' },
	{ id: 'defenses', title: 'Closing the Channel' },
	{ id: 'challenge', title: 'Challenge' },
];

function renderStrip(): HTMLElement {
	const nav = el('nav', 'exhibit-strip');
	nav.setAttribute('aria-label', 'Exhibits');
	nav.innerHTML = `
    <ol role="list">${EXHIBITS.map(
		(x, i) => `
      <li><a class="exhibit-strip-item" href="#${x.id}"><span class="exhibit-strip-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span> ${x.title}</a></li>`,
	).join('')}
    </ol>
  `;
	return nav;
}

/**
 * Underline the strip cell of the exhibit being read: the last exhibit whose top has
 * scrolled above a line near the top of the window, or the first exhibit before that.
 */
function followStrip(nav: HTMLElement): void {
	const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a.exhibit-strip-item'));
	const targets = EXHIBITS.map((x) => document.getElementById(x.id));
	let queued = false;
	const update = (): void => {
		queued = false;
		const line = Math.max(100, window.innerHeight * 0.3);
		let current = 0;
		targets.forEach((target, i) => {
			if (target && target.getBoundingClientRect().top <= line) current = i;
		});
		links.forEach((link, i) => {
			if (i === current) link.setAttribute('aria-current', 'true');
			else link.removeAttribute('aria-current');
		});
	};
	const queue = (): void => {
		if (queued) return;
		queued = true;
		window.requestAnimationFrame(update);
	};
	window.addEventListener('scroll', queue, { passive: true });
	window.addEventListener('resize', queue);
	update();
}

export function mountApp(root: HTMLDivElement): void {
	const shell = el('div', 'page-shell');
	// The lab content needs a `main` landmark (there is none in index.html), and
	// nesting the .cl-hero <header> inside it also stops that header claiming a
	// second `banner` landmark alongside the shared .cl-topbar. Further reading,
	// Related demos and the footer follow #app in index.html, in the same column,
	// so the footer's contentinfo landmark stays top level.
	const main = el('main', 'page-main');
	main.id = 'main-content';
	const strip = renderStrip();
	main.append(renderHero(), renderChallengeCallout(), strip, renderLab(), renderStatistics(), renderTimeline(), renderDefenses());
	const challenge = el('section', 'lab-section');
	challenge.id = 'challenge';
	challenge.setAttribute('aria-label', 'Challenge');
	main.append(challenge);
	mountHqcChallenge(challenge);
	shell.append(main);
	root.appendChild(shell);
	followStrip(strip);
}

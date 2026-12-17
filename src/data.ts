// data.ts — narrative content for the HQC timing side-channel lab.

export interface TimelineEntry {
	year: string;
	title: string;
	leak: string;
	body: string;
	source?: { label: string; url: string };
}

// Real, documented HQC/BIKE timing side-channels, in rough chronological order.
export const TIMELINE: TimelineEntry[] = [
	{
		year: '2020',
		title: 'BCH decoder weight leak',
		leak: 'Measured BCH decoding time varied with error weight',
		body: 'Wafo-Tapa et al. measured how BCH decoder runtime varied with error weight in the historical HQC-128-1 implementation. The paper reports under a minute on its desktop test system, roughly 6,000 decoding requests and about 93% success. These figures describe the studied setup. The authors tested a constant-time BCH countermeasure for this decoder leak.',
		source: {
			label: 'Wafo-Tapa et al. (2020), Advances in Mathematics of Communications',
			url: 'https://doi.org/10.3934/amc.2020126',
		},
	},
	{
		year: '2022',
		title: 'Rejection-sampling leak',
		leak: 'Re-encryption sampling timing',
		body: 'Guo et al. (“Don’t Reject This”) found that even with a constant-time decoder, the rejection-sampling routine in the deterministic re-encryption step of decapsulation leaks secret-dependent timing in both HQC and BIKE — a structurally different key-recovery path.',
		source: {
			label: 'Guo et al., “Don’t Reject This” (TCHES 2022)',
			url: 'https://doi.org/10.46586/tches.v2022.i3.223-263',
		},
	},
	{
		year: '2024',
		title: 'Division-instruction timing',
		leak: 'Variable-time division',
		body: 'Schröder et al. (“Divide and Surrender”, USENIX) studied a variable-time division instruction in vector sampling in the optimized HQC Round 4 implementation. Their DIV-SMT experiment required co-location on the same physical core and was evaluated on AMD Zen 2. The designers replaced division with manually implemented Barrett reductions.',
		source: {
			label: 'Schröder et al., “Divide and Surrender” (USENIX 2024)',
			url: 'https://www.usenix.org/conference/usenixsecurity24/presentation/schr%C3%B6der',
		},
	},
	{
		year: '2026',
		title: 'Compiler-induced leak',
		leak: 'Optimizer breaks constant-time',
		body: 'Dong and Guo observed secret-dependent control flow in specific Clang 14 and 15 builds of the August 2025 AVX2-optimized HQC Reed–Muller decoder. Their experiment used a co-located adversary with access to the shared library. This finding applies to the evaluated builds. Later tested compiler versions removed that particular path and still emitted other secret-dependent branches. Recheck the compiled binary for each supported build.',
		source: {
			label: 'Dong and Guo, “Breaking Optimized HQC” (CRYPTO 2026)',
			url: 'https://doi.org/10.1007/978-3-032-35398-6_8',
		},
	},
];

export interface DefenseItem {
	title: string;
	body: string;
	good: boolean;
}

export const DEFENSES: DefenseItem[] = [
	{ good: true, title: 'Constant-time decoding', body: 'Keep control flow, memory access, and instruction timing independent of secret data. The public input length may still determine how much work is required.' },
	{ good: true, title: 'Constant-time arithmetic', body: 'Use arithmetic with execution time independent of secrets. Barrett reduction can replace variable-time division. Check the emitted instructions and memory accesses for the supported build.' },
	{ good: true, title: 'Verify the binary, not just the source', body: 'Check the compiled output for secret-dependent control flow, memory access, and instruction timing. Repeat the checks for each supported compiler, optimization setting, and target platform.' },
	{ good: false, title: 'Early-exit on success', body: 'Returning as soon as decoding succeeds leaks how much work was needed — exactly the weight signal this lab exploits.' },
	{ good: false, title: 'Data-dependent table lookups', body: 'Indexing memory by secret values leaks through the cache, even when wall-clock time looks flat.' },
	{ good: false, title: '“It’s fast enough” constant-time', body: 'Approximately constant time is not constant time. Sub-microsecond differences are measurable over many queries.' },
];

export interface Preset {
	id: string;
	label: string;
	desc: string;
	weight: number;
	noise: number;
	trials: number;
	constantTime: boolean;
}

export const PRESETS: Preset[] = [
	{
		id: 'easy',
		label: 'Easy break',
		desc: 'Low noise, many samples. The toy model typically classifies all 32 positions correctly.',
		weight: 5,
		noise: 1,
		trials: 200,
		constantTime: false,
	},
	{
		id: 'borderline',
		label: 'Borderline',
		desc: 'Mid noise. Usually partial recovery — a lucky run still finishes.',
		weight: 5,
		// Calibrated so the advertised outcome actually happens: over 300 runs
		// this averages 26 of 32 bits (range 16-32), and the distinguisher calls
		// a leak in about 91% of them. Earlier values (noise 6, 80 trials) left
		// roughly 24 sigma between the two classes and recovered 32/32 every
		// single time, so "partial" was unreachable.
		noise: 50,
		trials: 80,
		constantTime: false,
	},
	{
		id: 'defended',
		label: 'Defense holds',
		desc: 'Same setup, constant-time on. The signal disappears.',
		weight: 5,
		noise: 1,
		trials: 200,
		constantTime: true,
	},
	{
		id: 'noisy',
		label: 'Too noisy',
		desc: 'Heavy noise, few queries. Individual results vary. A non-detection cannot establish that the signal is absent.',
		weight: 5,
		// Over 300 runs this averages 16.3 of 32 bits — chance is 16 — never
		// reaches full recovery, and the distinguisher measured no leak in any
		// run. Earlier values (noise 12, 30 trials) recovered 32/32 every time,
		// so the preset promising failure demonstrated a total break.
		noise: 120,
		trials: 20,
		constantTime: false,
	},
];

export const FACTS = {
	scheme: 'HQC (Hamming Quasi-Cyclic)',
	status: 'NIST-selected code-based KEM (2025)',
	family: 'Code-based',
	realQueries: 'about 6,000',
	realSuccess: '~93%',
	realTime: 'under a minute',
};

/**
 * The ranges the sliders expose. Presets are written through these controls, so
 * a preset value outside a range is silently clamped by the browser and the
 * page quietly does something other than what the preset promises — which is
 * exactly how the recalibrated noise values (50 and 120) ended up pinned at the
 * old max of 12. ui.ts renders its inputs from these, and a unit test asserts
 * every preset fits, so the two cannot drift apart again.
 */
export const CONTROL_RANGES = {
	weight: { min: 2, max: 10 },
	noise: { min: 0, max: 150 },
	trials: { min: 10, max: 400, step: 10 },
} as const;

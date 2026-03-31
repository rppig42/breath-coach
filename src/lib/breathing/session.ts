export type BreathPhase = 'inhale' | 'hold' | 'exhale';

export type BreathPreset = {
	id: string;
	name: string;
	description: string;
	pattern: {
		inhale: number;
		hold: number;
		exhale: number;
	};
};

export type SessionConfig = {
	presetId: string;
	durationMinutes: number;
	soundEnabled: boolean;
	vibrateEnabled: boolean;
};

export type SessionSnapshot = {
	phase: BreathPhase;
	phaseLabel: string;
	phaseDurationMs: number;
	phaseRemainingMs: number;
	totalRemainingMs: number;
	progressInPhase: number;
	completedCycles: number;
	isRunning: boolean;
	isFinished: boolean;
	nextPhase: BreathPhase;
};

const PHASE_ORDER: BreathPhase[] = ['inhale', 'hold', 'exhale'];

export const BREATH_PRESETS: BreathPreset[] = [
	{
		id: 'box',
		name: '方块呼吸',
		description: '均匀四拍，帮助稳定节奏与注意力。',
		pattern: { inhale: 4, hold: 4, exhale: 4 }
	},
	{
		id: 'calm-478',
		name: '4-7-8 放松',
		description: '更长呼气，更适合晚间放松与平复情绪。',
		pattern: { inhale: 4, hold: 7, exhale: 8 }
	},
	{
		id: 'soft-365',
		name: '舒缓 3-6-5',
		description: '更容易上手，适合日常短时练习。',
		pattern: { inhale: 3, hold: 6, exhale: 5 }
	}
];

export const DEFAULT_SESSION_CONFIG: SessionConfig = {
	presetId: BREATH_PRESETS[0].id,
	durationMinutes: 3,
	soundEnabled: true,
	vibrateEnabled: true
};

export function getPresetById(id: string): BreathPreset {
	return BREATH_PRESETS.find((preset) => preset.id === id) ?? BREATH_PRESETS[0];
}

export function getPhaseLabel(phase: BreathPhase): string {
	switch (phase) {
		case 'inhale':
			return '吸气';
		case 'hold':
			return '屏息';
		case 'exhale':
			return '呼气';
	}
}

export function getPhaseDurationMs(preset: BreathPreset, phase: BreathPhase): number {
	return preset.pattern[phase] * 1000;
}

export function getCycleDurationMs(preset: BreathPreset): number {
	return PHASE_ORDER.reduce((total, phase) => total + getPhaseDurationMs(preset, phase), 0);
}

export function clampDurationMinutes(input: number): number {
	if (!Number.isFinite(input)) return DEFAULT_SESSION_CONFIG.durationMinutes;
	return Math.min(15, Math.max(1, Math.round(input)));
}

export function sanitizeSessionConfig(input?: Partial<SessionConfig> | null): SessionConfig {
	const preset = getPresetById(input?.presetId ?? DEFAULT_SESSION_CONFIG.presetId);

	return {
		presetId: preset.id,
		durationMinutes: clampDurationMinutes(input?.durationMinutes ?? DEFAULT_SESSION_CONFIG.durationMinutes),
		soundEnabled: input?.soundEnabled ?? DEFAULT_SESSION_CONFIG.soundEnabled,
		vibrateEnabled: input?.vibrateEnabled ?? DEFAULT_SESSION_CONFIG.vibrateEnabled
	};
}

export function createInitialSnapshot(config: SessionConfig): SessionSnapshot {
	const preset = getPresetById(config.presetId);
	const requestedDurationMs = config.durationMinutes * 60 * 1000;
	const totalRemainingMs =
		Math.ceil(requestedDurationMs / getCycleDurationMs(preset)) * getCycleDurationMs(preset);
	const phase = PHASE_ORDER[0];
	const phaseDurationMs = getPhaseDurationMs(preset, phase);

	return {
		phase,
		phaseLabel: getPhaseLabel(phase),
		phaseDurationMs,
		phaseRemainingMs: phaseDurationMs,
		totalRemainingMs,
		progressInPhase: 0,
		completedCycles: 0,
		isRunning: false,
		isFinished: false,
		nextPhase: PHASE_ORDER[1]
	};
}

export function createSessionEngine(config: SessionConfig) {
	const preset = getPresetById(config.presetId);
	const cycleDurationMs = getCycleDurationMs(preset);
	const requestedDurationMs = config.durationMinutes * 60 * 1000;
	const totalDurationMs = Math.ceil(requestedDurationMs / cycleDurationMs) * cycleDurationMs;

	let elapsedMs = 0;

	function getSnapshot(isRunning: boolean): SessionSnapshot {
		const boundedElapsedMs = Math.min(elapsedMs, totalDurationMs);
		const totalRemainingMs = Math.max(0, totalDurationMs - boundedElapsedMs);
		const isFinished = totalRemainingMs === 0;

		if (isFinished) {
			return {
				phase: 'exhale',
				phaseLabel: getPhaseLabel('exhale'),
				phaseDurationMs: getPhaseDurationMs(preset, 'exhale'),
				phaseRemainingMs: 0,
				totalRemainingMs: 0,
				progressInPhase: 1,
				completedCycles: Math.floor(totalDurationMs / cycleDurationMs),
				isRunning: false,
				isFinished: true,
				nextPhase: 'inhale'
			};
		}

		const cycleElapsedMs = boundedElapsedMs % cycleDurationMs;
		let offsetMs = cycleElapsedMs;
		let phase: BreathPhase = 'inhale';

		for (const currentPhase of PHASE_ORDER) {
			const duration = getPhaseDurationMs(preset, currentPhase);
			if (offsetMs < duration) {
				phase = currentPhase;
				break;
			}

			offsetMs -= duration;
		}

		const phaseDurationMs = getPhaseDurationMs(preset, phase);
		const progressInPhase = Math.min(1, offsetMs / phaseDurationMs);
		const phaseRemainingMs = Math.max(0, phaseDurationMs - offsetMs);
		const phaseIndex = PHASE_ORDER.indexOf(phase);
		const nextPhase = PHASE_ORDER[(phaseIndex + 1) % PHASE_ORDER.length];

		return {
			phase,
			phaseLabel: getPhaseLabel(phase),
			phaseDurationMs,
			phaseRemainingMs,
			totalRemainingMs,
			progressInPhase,
			completedCycles: Math.floor(boundedElapsedMs / cycleDurationMs),
			isRunning,
			isFinished: false,
			nextPhase
		};
	}

	return {
		preset,
		totalDurationMs,
		tick(deltaMs: number, isRunning = true) {
			if (deltaMs > 0) {
				elapsedMs = Math.min(totalDurationMs, elapsedMs + deltaMs);
			}

			return getSnapshot(isRunning);
		},
		reset() {
			elapsedMs = 0;
			return getSnapshot(false);
		},
		snapshot(isRunning = false) {
			return getSnapshot(isRunning);
		}
	};
}

export function formatClock(totalMs: number): string {
	const totalSeconds = Math.ceil(totalMs / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;

	return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

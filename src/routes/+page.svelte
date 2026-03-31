<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		BREATH_PRESETS,
		createSessionEngine,
		formatClock,
		getPresetById,
		type SessionConfig
	} from '$lib/breathing/session';
	import { loadPreferences, savePreferences } from '$lib/storage/preferences';

	type PhaseTheme = {
		accent: string;
		accentSoft: string;
		glow: string;
		surface: string;
	};

	const durationOptions = [1, 3, 5, 10];
	const initialConfig = loadPreferences();
	const phaseThemes = {
		inhale: {
			accent: '#73e0dd',
			accentSoft: 'rgba(115, 224, 221, 0.24)',
			glow: 'rgba(115, 224, 221, 0.46)',
			surface: 'rgba(28, 103, 118, 0.24)'
		},
		hold: {
			accent: '#f8cd6b',
			accentSoft: 'rgba(248, 205, 107, 0.24)',
			glow: 'rgba(248, 205, 107, 0.42)',
			surface: 'rgba(113, 90, 34, 0.24)'
		},
		exhale: {
			accent: '#9db4ff',
			accentSoft: 'rgba(157, 180, 255, 0.24)',
			glow: 'rgba(157, 180, 255, 0.44)',
			surface: 'rgba(48, 70, 139, 0.24)'
		}
	};

	let sessionConfig = $state<SessionConfig>(initialConfig);
	let engine = createSessionEngine(initialConfig);
	let snapshot = $state(engine.snapshot(false));
	let isRunning = $state(false);
	let vibrateAvailable = $state(false);

	let frameId: number | null = null;
	let lastTickAt = 0;
	let previousPhase: 'inhale' | 'hold' | 'exhale' = 'inhale';
	let audioContext: AudioContext | null = null;

	const selectedPreset = $derived(getPresetById(sessionConfig.presetId));
	const totalDurationLabel = $derived(formatClock(snapshot.totalRemainingMs));
	const phaseRemainingLabel = $derived(formatClock(snapshot.phaseRemainingMs));
	const actionLabel = $derived(
		snapshot.isFinished ? '再来一轮' : isRunning ? '暂停训练' : '开始训练'
	);
	const phaseTheme = $derived(phaseThemes[snapshot.phase]);
	const phaseProgress = $derived(Math.round(snapshot.progressInPhase * 100));
	const totalProgress = $derived.by(() => {
		const totalMs = sessionConfig.durationMinutes * 60 * 1000;
		if (totalMs <= 0) return 0;
		return Math.max(0, Math.min(100, Math.round(((totalMs - snapshot.totalRemainingMs) / totalMs) * 100)));
	});
	const circleScale = $derived.by(() => {
		if (snapshot.phase === 'inhale') {
			return 0.74 + snapshot.progressInPhase * 0.28;
		}

		if (snapshot.phase === 'hold') {
			return 1.02 - snapshot.progressInPhase * 0.02;
		}

		return 1.02 - snapshot.progressInPhase * 0.32;
	});
	const phaseIndicatorLabel = $derived.by(() => {
		if (snapshot.isFinished) return '训练完成';
		if (snapshot.phase === 'inhale') return '向内吸入，胸腔缓慢打开';
		if (snapshot.phase === 'hold') return '停留片刻，保持轻松稳定';
		return '慢慢呼出，肩颈继续放松';
	});

	onMount(() => {
		sessionConfig = loadPreferences();
		vibrateAvailable =
			typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
		rebuildEngine();
	});

	onDestroy(() => {
		stopLoop();
		if (audioContext && audioContext.state !== 'closed') {
			void audioContext.close();
		}
	});

	function rebuildEngine() {
		engine = createSessionEngine(sessionConfig);
		snapshot = engine.reset();
		previousPhase = snapshot.phase;
		lastTickAt = 0;
	}

	function persistPreferences() {
		savePreferences(sessionConfig);
	}

	function updatePreset(presetId: string) {
		sessionConfig = { ...sessionConfig, presetId };
		persistPreferences();
		rebuildEngine();
	}

	function updateDuration(durationMinutes: number) {
		sessionConfig = { ...sessionConfig, durationMinutes };
		persistPreferences();
		rebuildEngine();
	}

	function updateSoundEnabled(soundEnabled: boolean) {
		sessionConfig = { ...sessionConfig, soundEnabled };
		persistPreferences();
	}

	function updateVibrateEnabled(vibrateEnabled: boolean) {
		sessionConfig = { ...sessionConfig, vibrateEnabled };
		persistPreferences();

		if (!vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
			navigator.vibrate(0);
		}
	}

	function startSession() {
		if (snapshot.isFinished) {
			rebuildEngine();
		}

		if (isRunning) return;

		isRunning = true;
		lastTickAt = 0;
		playPhaseCue();
		playPhaseVibration();
		frameId = requestAnimationFrame(stepSession);
	}

	function pauseSession() {
		isRunning = false;
		stopLoop();
		snapshot = engine.snapshot(false);
	}

	function resetSession() {
		isRunning = false;
		stopLoop();
		snapshot = engine.reset();
		previousPhase = snapshot.phase;
	}

	function toggleSession() {
		if (isRunning) {
			pauseSession();
			return;
		}

		startSession();
	}

	function stopLoop() {
		if (frameId !== null) {
			cancelAnimationFrame(frameId);
			frameId = null;
		}
	}

	function stepSession(timestamp: number) {
		if (!isRunning) return;

		const deltaMs = lastTickAt === 0 ? 0 : timestamp - lastTickAt;
		lastTickAt = timestamp;

		snapshot = engine.tick(deltaMs, true);

		if (snapshot.phase !== previousPhase) {
			previousPhase = snapshot.phase;
			playPhaseCue();
			playPhaseVibration();
		}

		if (snapshot.isFinished) {
			completeSession();
			return;
		}

		frameId = requestAnimationFrame(stepSession);
	}

	function completeSession() {
		isRunning = false;
		stopLoop();
		snapshot = engine.snapshot(false);
	}

	function playPhaseCue() {
		if (!sessionConfig.soundEnabled || typeof window === 'undefined') return;

		audioContext ??= new window.AudioContext();
		const oscillator = audioContext.createOscillator();
		const gainNode = audioContext.createGain();

		oscillator.type = 'sine';
		oscillator.frequency.value = snapshot.phase === 'inhale' ? 440 : snapshot.phase === 'hold' ? 392 : 330;
		gainNode.gain.value = 0.0001;
		gainNode.gain.exponentialRampToValueAtTime(0.05, audioContext.currentTime + 0.01);
		gainNode.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.24);

		oscillator.connect(gainNode);
		gainNode.connect(audioContext.destination);
		oscillator.start();
		oscillator.stop(audioContext.currentTime + 0.25);
	}

	function playPhaseVibration() {
		if (
			!sessionConfig.vibrateEnabled ||
			typeof navigator === 'undefined' ||
			typeof navigator.vibrate !== 'function'
		) {
			return;
		}

		const pattern =
			snapshot.phase === 'inhale'
				? [40, 30, 80]
				: snapshot.phase === 'hold'
					? [120]
					: [80, 35, 40];

		navigator.vibrate(pattern);
	}

</script>

<svelte:head>
	<title>Breath Coach | 呼吸训练</title>
</svelte:head>

<div class="shell">
	<section class="hero">
		<div class="session-card">
			<div
				class="timer-ring"
				data-phase={snapshot.phase}
				style:--ring-scale={circleScale}
				style:--phase-progress={`${phaseProgress}%`}
				style:--total-progress={`${totalProgress}%`}
				style:--phase-accent={phaseTheme.accent}
				style:--phase-accent-soft={phaseTheme.accentSoft}
				style:--phase-glow={phaseTheme.glow}
				style:--phase-surface={phaseTheme.surface}
			>
				<div class="ring-aura"></div>
				<div class="ring-ripple"></div>
				<div class="ring-progress"></div>
				<div class="ring-core">
					<p class="phase">{snapshot.phaseLabel}</p>
					<strong>{phaseRemainingLabel}</strong>
					<div class="phase-bar" aria-hidden="true">
						<span style:width={`${phaseProgress}%`}></span>
					</div>
					<small class="phase-caption">{phaseIndicatorLabel}</small>
					<span>剩余 {totalDurationLabel}</span>
				</div>
			</div>

			<div class="session-meta">
				<div>
					<span>当前方案</span>
					<strong>{selectedPreset.name}</strong>
				</div>
				<div>
					<span>下一步</span>
					<strong>{snapshot.isFinished ? '已完成' : snapshot.nextPhase === 'inhale' ? '吸气' : snapshot.nextPhase === 'hold' ? '屏息' : '呼气'}</strong>
				</div>
				<div>
					<span>完成轮次</span>
					<strong>{snapshot.completedCycles}</strong>
				</div>
			</div>

			<div class="phase-status">
				<span class={['phase-pill', snapshot.phase]}>{snapshot.isFinished ? '完成' : snapshot.phaseLabel}</span>
				<span>跟随圆环节奏，保持自然呼吸。</span>
			</div>

			<div class="session-actions">
				<button class="primary" type="button" onclick={toggleSession}>{actionLabel}</button>
				<button class="secondary" type="button" onclick={resetSession}>重置</button>
			</div>
		</div>
	</section>

	<section class="grid">
		<div class="panel">
			<h2>训练设置</h2>
			<p>先选一个你现在最容易跟上的节奏。训练开始后将锁定设置，避免中途打断。</p>

			<div class="preset-list">
				{#each BREATH_PRESETS as preset (preset.id)}
					<button
						type="button"
						class={['preset', { active: preset.id === sessionConfig.presetId }]}
						onclick={() => updatePreset(preset.id)}
						disabled={isRunning}
					>
						<strong>{preset.name}</strong>
						<span>{preset.pattern.inhale}-{preset.pattern.hold}-{preset.pattern.exhale}</span>
						<small>{preset.description}</small>
					</button>
				{/each}
			</div>

			<div class="settings-row">
				<label for="duration">训练时长</label>
				<select
					id="duration"
					value={sessionConfig.durationMinutes}
					onchange={(event) => updateDuration(Number((event.currentTarget as HTMLSelectElement).value))}
					disabled={isRunning}
				>
					{#each durationOptions as option (option)}
						<option value={option}>{option} 分钟</option>
					{/each}
				</select>
			</div>

			<label class="sound-toggle">
				<input
					type="checkbox"
					checked={sessionConfig.soundEnabled}
					onchange={(event) => updateSoundEnabled((event.currentTarget as HTMLInputElement).checked)}
				/>
				<span>切换阶段时播放提示音</span>
			</label>

			<label class="sound-toggle">
				<input
					type="checkbox"
					checked={sessionConfig.vibrateEnabled}
					onchange={(event) => updateVibrateEnabled((event.currentTarget as HTMLInputElement).checked)}
					disabled={!vibrateAvailable}
				/>
				<span>{vibrateAvailable ? '切换阶段时触发振动反馈' : '当前设备不支持振动反馈'}</span>
			</label>
		</div>
	</section>
</div>

<style>
	:global(html) {
		color-scheme: dark;
	}

	.shell {
		max-width: 1120px;
		margin: 0 auto;
		padding: 2rem 1.25rem 4rem;
	}

	.hero {
		margin-bottom: 1.5rem;
	}

	.panel,
	.session-card {
		border: 1px solid rgba(155, 208, 255, 0.14);
		border-radius: 1.5rem;
		background: rgba(7, 17, 31, 0.72);
		backdrop-filter: blur(18px);
		box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
	}

	h2,
	p {
		margin-top: 0;
	}

	h2 {
		font-size: 1.1rem;
		margin-bottom: 0.5rem;
	}

	.panel p,
	.session-meta span,
	.preset small {
		color: rgba(232, 241, 255, 0.78);
		line-height: 1.6;
	}

	.session-card {
		max-width: 560px;
		margin: 0 auto;
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		justify-content: space-between;
	}

	.timer-ring {
		--ring-scale: 0.76;
		--phase-progress: 0%;
		--total-progress: 0%;
		--phase-accent: #73e0dd;
		--phase-accent-soft: rgba(115, 224, 221, 0.24);
		--phase-glow: rgba(115, 224, 221, 0.46);
		--phase-surface: rgba(28, 103, 118, 0.24);
		position: relative;
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		max-width: 360px;
		width: 100%;
		margin: 0 auto;
	}

	.ring-aura,
	.ring-ripple,
	.ring-progress,
	.ring-core {
		border-radius: 999px;
	}

	.ring-aura,
	.ring-ripple,
	.ring-progress {
		position: absolute;
		inset: 0;
	}

	.ring-aura {
		background:
			radial-gradient(circle, var(--phase-glow), rgba(90, 166, 255, 0.08) 56%, transparent 72%),
			linear-gradient(180deg, var(--phase-accent-soft), rgba(6, 15, 30, 0.05));
		transform: scale(var(--ring-scale));
		transition:
			transform 900ms cubic-bezier(0.22, 1, 0.36, 1),
			background 280ms ease;
		filter: blur(6px);
		animation: auraPulse 3200ms ease-in-out infinite;
	}

	.ring-ripple {
		inset: 6%;
		border: 1px solid color-mix(in srgb, var(--phase-accent) 45%, transparent);
		opacity: 0.55;
		transform: scale(calc(var(--ring-scale) * 0.92));
		transition:
			transform 900ms cubic-bezier(0.22, 1, 0.36, 1),
			border-color 280ms ease;
		animation: ripplePulse 2800ms ease-out infinite;
	}

	.ring-progress {
		background:
			conic-gradient(rgba(255, 255, 255, 0.12) var(--total-progress), rgba(255, 255, 255, 0.03) 0),
			radial-gradient(circle at center, transparent 62%, rgba(255, 255, 255, 0.04) 63%, transparent 64%),
			conic-gradient(var(--phase-accent) var(--phase-progress), rgba(255, 255, 255, 0.06) 0);
		mask: radial-gradient(circle, transparent 58%, #000 59%, #000 68%, transparent 69%);
		opacity: 0.95;
		transition: background 180ms linear;
	}

	.ring-core {
		position: relative;
		width: 72%;
		height: 72%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		background:
			radial-gradient(circle at top, rgba(255, 255, 255, 0.16), transparent 46%),
			linear-gradient(180deg, color-mix(in srgb, var(--phase-surface) 72%, rgba(16, 35, 63, 0.94)), rgba(7, 17, 31, 0.98));
		border: 1px solid color-mix(in srgb, var(--phase-accent) 28%, rgba(255, 255, 255, 0.08));
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.07),
			0 0 0 1px rgba(255, 255, 255, 0.02),
			0 20px 40px rgba(2, 7, 16, 0.28);
		text-align: center;
		transition:
			border-color 220ms ease,
			background 280ms ease,
			box-shadow 280ms ease;
	}

	.phase {
		margin-bottom: 0;
		color: var(--phase-accent);
		letter-spacing: 0.16em;
		text-transform: uppercase;
		font-size: 0.84rem;
	}

	.ring-core strong {
		font-size: clamp(2rem, 6vw, 3.2rem);
	}

	.phase-bar {
		width: min(78%, 220px);
		height: 0.4rem;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.08);
		overflow: hidden;
	}

	.phase-bar span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, color-mix(in srgb, var(--phase-accent) 76%, #fff), var(--phase-accent));
		box-shadow: 0 0 16px color-mix(in srgb, var(--phase-accent) 50%, transparent);
		transition: width 140ms linear;
	}

	.phase-caption {
		display: block;
		max-width: 15rem;
		line-height: 1.45;
		color: rgba(232, 241, 255, 0.72);
	}

	.session-meta {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.75rem;
	}

	.session-meta div {
		padding: 0.95rem 1rem;
		border-radius: 1rem;
		background: rgba(255, 255, 255, 0.04);
	}

	.session-meta strong,
	.preset strong {
		display: block;
		margin-top: 0.35rem;
		font-size: 1rem;
		color: #f6fbff;
	}

	.session-actions {
		display: flex;
		gap: 0.75rem;
	}

	.phase-status {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.85rem 1rem;
		border-radius: 1rem;
		background: rgba(255, 255, 255, 0.04);
		color: rgba(232, 241, 255, 0.78);
	}

	.phase-pill {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.4rem 0.8rem;
		border-radius: 999px;
		font-size: 0.8rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		background: rgba(255, 255, 255, 0.08);
		color: #f6fbff;
	}

	.phase-pill.inhale {
		background: rgba(115, 224, 221, 0.18);
		color: #9ef3ef;
	}

	.phase-pill.hold {
		background: rgba(248, 205, 107, 0.18);
		color: #ffe39a;
	}

	.phase-pill.exhale {
		background: rgba(157, 180, 255, 0.18);
		color: #c6d4ff;
	}

	button,
	select {
		border: 0;
		border-radius: 999px;
	}

	button {
		cursor: pointer;
		transition:
			transform 140ms ease,
			opacity 140ms ease,
			background 140ms ease;
	}

	button:hover {
		transform: translateY(-1px);
	}

	button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
		transform: none;
	}

	.primary,
	.secondary,
	select {
		padding: 0.95rem 1.1rem;
	}

	.primary {
		flex: 1;
		background: linear-gradient(135deg, #9bd0ff, #73e0dd);
		color: #08203a;
		font-weight: 700;
	}

	.secondary {
		background: rgba(255, 255, 255, 0.08);
		color: #f4f8ff;
	}

	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.5rem;
		max-width: 560px;
		margin: 0 auto 1.5rem;
	}

	.panel {
		padding: 1.5rem;
	}

	.preset-list {
		display: grid;
		gap: 0.75rem;
		margin-top: 1.25rem;
	}

	.preset {
		display: grid;
		gap: 0.2rem;
		padding: 1rem 1.1rem;
		text-align: left;
		border-radius: 1.1rem;
		border: 1px solid transparent;
		background: rgba(255, 255, 255, 0.04);
		color: inherit;
	}

	.preset.active {
		border-color: rgba(115, 224, 221, 0.58);
		background: rgba(53, 118, 176, 0.22);
	}

	.preset span {
		color: #9bd0ff;
		font-weight: 600;
	}

	.settings-row,
	.sound-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-top: 1.25rem;
	}

	select {
		min-width: 128px;
		background: rgba(255, 255, 255, 0.08);
		color: inherit;
	}

	.sound-toggle {
		justify-content: flex-start;
	}

	.sound-toggle input {
		width: 1rem;
		height: 1rem;
	}

	@keyframes auraPulse {
		0%,
		100% {
			opacity: 0.8;
			filter: blur(6px);
		}

		50% {
			opacity: 1;
			filter: blur(10px);
		}
	}

	@keyframes ripplePulse {
		0% {
			opacity: 0.6;
		}

		70% {
			opacity: 0.2;
		}

		100% {
			opacity: 0;
			transform: scale(calc(var(--ring-scale) * 1.06));
		}
	}

	@media (max-width: 640px) {
		.shell {
			padding: 1rem 1rem 4rem;
		}

		.panel,
		.session-card {
			padding: 1.15rem;
		}

		.session-meta,
		.session-actions,
		.settings-row,
		.phase-status {
			grid-template-columns: 1fr;
			flex-direction: column;
			align-items: stretch;
		}
	}
</style>

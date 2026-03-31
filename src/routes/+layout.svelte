<script lang="ts">
	import { onMount } from 'svelte';
	import { registerSW } from 'virtual:pwa-register';

	let { children } = $props();

	let offlineReady = $state(false);
	let showOfflineToast = $state(false);

	onMount(() => {
		const updateSW = registerSW({
			immediate: true,
			onOfflineReady() {
				offlineReady = true;
				showOfflineToast = true;
			}
		});

		return () => {
			void updateSW;
		};
	});
</script>

<svelte:head>
	<title>Breath Coach</title>
	<meta name="description" content="通过节奏化呼吸训练帮助自己更快平复情绪。" />
	<link rel="icon" href="/icons/icon-breath.svg" />
	<link rel="apple-touch-icon" href="/icons/icon-breath.svg" />
</svelte:head>

{@render children()}

{#if offlineReady && showOfflineToast}
	<div class="offline-toast" role="status" aria-live="polite">
		<span>已缓存到设备，离线也能继续练习。</span>
		<button type="button" onclick={() => (showOfflineToast = false)}>知道了</button>
	</div>
{/if}

<style>
	:global(body) {
		margin: 0;
		font-family:
			'Inter',
			'PingFang SC',
			'Hiragino Sans GB',
			'Microsoft YaHei',
			system-ui,
			sans-serif;
		background:
			radial-gradient(circle at top, rgba(71, 126, 198, 0.35), transparent 38%),
			linear-gradient(180deg, #08111f 0%, #07111f 100%);
		color: #f4f8ff;
	}

	:global(button),
	:global(select),
	:global(input) {
		font: inherit;
	}

	.offline-toast {
		position: fixed;
		right: 1rem;
		bottom: 1rem;
		z-index: 30;
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 0.85rem 1rem;
		border: 1px solid rgba(155, 208, 255, 0.24);
		border-radius: 1rem;
		background: rgba(6, 15, 30, 0.9);
		backdrop-filter: blur(18px);
		box-shadow: 0 1rem 3rem rgba(0, 0, 0, 0.22);
	}

	.offline-toast button {
		padding: 0.45rem 0.8rem;
		border: 0;
		border-radius: 999px;
		background: #9bd0ff;
		color: #0b1e35;
		cursor: pointer;
	}

	@media (max-width: 640px) {
		.offline-toast {
			left: 1rem;
			right: 1rem;
			bottom: 1rem;
			justify-content: space-between;
		}
	}
</style>

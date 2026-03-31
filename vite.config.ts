import { sveltekit } from '@sveltejs/kit/vite';
import { SvelteKitPWA } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit(),
		SvelteKitPWA({
			registerType: 'autoUpdate',
			includeAssets: ['icons/icon-breath.svg', 'icons/icon-maskable.svg'],
			manifest: {
				name: 'Breath Coach',
				short_name: 'Breath Coach',
				description: '一个帮助用户通过呼吸训练平复情绪的离线可用 PWA。',
				theme_color: '#10233f',
				background_color: '#07111f',
				display: 'standalone',
				orientation: 'portrait',
				start_url: '/',
				scope: '/',
				lang: 'zh-CN',
				icons: [
					{
						src: '/icons/icon-breath.svg',
						sizes: 'any',
						type: 'image/svg+xml',
						purpose: 'any'
					},
					{
						src: '/icons/icon-maskable.svg',
						sizes: 'any',
						type: 'image/svg+xml',
						purpose: 'maskable'
					}
				]
			},
			workbox: {
				globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
				navigateFallback: '/200.html',
				runtimeCaching: [
					{
						urlPattern: ({ request, sameOrigin }) =>
							sameOrigin && request.mode === 'navigate',
						handler: 'NetworkFirst',
						options: {
							cacheName: 'pages',
							cacheableResponse: {
								statuses: [200]
							}
						}
					},
					{
						urlPattern: ({ request, sameOrigin }) =>
							sameOrigin &&
							['style', 'script', 'font', 'image'].includes(request.destination),
						handler: 'CacheFirst',
						options: {
							cacheName: 'static-assets',
							expiration: {
								maxEntries: 64,
								maxAgeSeconds: 60 * 60 * 24 * 30
							},
							cacheableResponse: {
								statuses: [0, 200]
							}
						}
					}
				]
			}
		})
	]
});

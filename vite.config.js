import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';

export default {
	build: {
		// Schriften nie als data:-URL einbetten, die CSP erlaubt Schriften nur von der Werkbank selbst
		assetsInlineLimit: (datei) => (/\.(woff2?|ttf|otf)$/.test(datei) ? false : undefined)
	},
	plugins: [
		sveltekit({
			adapter: adapter(),
			// Content-Security-Policy: der Browser lädt nur Skripte von der Werkbank selbst.
			// Zweite Verteidigungslinie, falls jemals irgendwo Fremd-Code eingeschleust würde.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'https://cdn.discordapp.com'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'frame-ancestors': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'object-src': ['none']
				}
			}
		})
	]
};

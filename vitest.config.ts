import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
	// Vitest 5 runs on Vite 8, which compiles with oxc and reads "jsx": "preserve" from Astro's
	// tsconfig, so .tsx components reached the tests uncompiled. Tests that render components
	// set React as a global and expect classic React.createElement output, as under Vitest 2.
	oxc: {
		jsx: { runtime: 'classic' },
	},
	test: {
		environment: 'node',
		include: ['tests/**/*.test.ts'],
		exclude: ['tests/e2e/**'],
		// Pins Date (only Date — real timers keep running) so no fixture ages against the wall
		// clock. See tests/setup/pinnedClock.ts.
		setupFiles: ['tests/setup/pinnedClock.ts'],
	},
	resolve: {
		alias: {
			'@': path.resolve(__dirname, 'src'),
		},
	},
});

const isDev = process.env.NODE_ENV === 'development';

module.exports = {
	plugins: [
		require('@tailwindcss/postcss')({
			// Enable development optimizations
			dev: isDev,
			// Use faster configuration in development
			config: isDev ? './tailwind.dev.config.cjs' : './tailwind.config.cjs',
			// Cache CSS processing in development
			cache: isDev ? { 
				dir: 'node_modules/.cache/tailwindcss-v4',
				expireAfter: 24 * 60 * 60 * 1000 // 24 hours
			} : false,
			// Optimize for faster scanning
			watch: isDev ? {
				// Only watch specific directories
				include: ['src/renderer/**/*.{ts,tsx}'],
				exclude: ['node_modules/**', 'dist/**', '**/*.d.ts']
			} : undefined,
		}),
		require('autoprefixer'),
	],
};

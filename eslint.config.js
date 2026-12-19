import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/sim must not access browser globals.' },
        { name: 'document', message: 'src/sim must not access DOM.' },
        { name: 'navigator', message: 'src/sim must not access navigator.' },
        { name: 'performance', message: 'src/sim must use tick/dt, not performance.now().' },
        { name: 'localStorage', message: 'src/sim must not access storage.' },
        { name: 'sessionStorage', message: 'src/sim must not access storage.' },
        { name: 'requestAnimationFrame', message: 'src/sim must not schedule browser frames.' },
        { name: 'cancelAnimationFrame', message: 'src/sim must not cancel browser frames.' },
        { name: 'HTMLCanvasElement', message: 'src/sim must not touch Canvas.' },
        { name: 'OffscreenCanvas', message: 'src/sim must not touch Canvas.' },
        { name: 'CanvasRenderingContext2D', message: 'src/sim must not touch Canvas.' },
        { name: 'AudioContext', message: 'src/sim must not touch WebAudio.' },
        { name: 'globalThis', message: 'Avoid globalThis in src/sim to preserve purity.' },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use world.rng instead of Math.random() in src/sim.',
        },
        {
          object: 'performance',
          property: 'now',
          message: 'Use tick/time from World instead of performance.now() in src/sim.',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'Use tick/time from World instead of Date.now() in src/sim.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/render/*',
                '**/render',
                '**/ui/*',
                '**/ui',
                '**/platform/*',
                '**/platform',
                '**/app/*',
                '**/app',
                '**/meta/*',
                '**/meta',
                '**/debug/*',
                '**/debug',
              ],
              message: 'src/sim may only depend on src/core, src/data, src/config, and src/sim.',
            },
          ],
        },
      ],
    },
  },
);

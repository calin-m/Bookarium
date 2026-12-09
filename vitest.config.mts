import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import os from 'os';
import path from 'path';

const PURE_NODE_LIB_SUITES = [
  'accolades-engine',
  'annotation-cloud-sync',
  'api-utils',
  'auth-credentials-actions',
  'auth-payload-utils',
  'book-metadata',
  'book-sorting',
  'book-tags',
  'bookshelf-outbox',
  'bounded-lru',
  'content-advisory',
  'copyright-engine',
  'country-resolver',
  'csp',
  'fellow-marginalia-sync',
  'fellowship-cloud-sync',
  'gutenberg-parser',
  'in-book-search',
  'notebook-sorting',
  'og-card-renderer',
  'password',
  'public-profile-queries',
  'r2-client',
  'rate-limiter',
  'reader-annotator',
  'reader-cloud-sync',
  'reading-analytics',
  'redirect-sanitizer',
  'server-data-cache',
  'server-rsc-nav',
  'session-device-parser',
  'smart-search',
  'speech-utils',
  'sync-primitives',
  'utils',
];

const PURE_NODE_CONFIG_SUITES = [
  'accolades-config',
  'annotation-tokens',
  'api-endpoints',
  'catalog-filters',
  'featured-books',
  'library-tokens',
  'literary-quotes',
  'reader-config',
  'reader-themes',
  'routes',
  'spine-styles',
  'translation-languages',
  'views.config',
];

const PURE_NODE_CATALOG_SUITES = [
  'catalog-mappers',
  'curated-fallback',
  'query-parser',
  'supabase-query-builder',
];

const NODE_TEST_INCLUDE = [
  'scripts/**/*.test.ts',
  'src/app/api/**/*.test.ts',
  'src/app/auth/callback/**/*.test.ts',
  'src/app/covers/**/*.test.ts',
  'src/app/og/**/*.test.ts',
  'src/app/{manifest,robots,sitemap}.test.ts',
  'src/app/read/[id]/reader-layout-utils.test.ts',
  'src/app/u/[username]/profile-layout-utils.test.ts',
  'src/components/motion/motion-config.test.ts',
  ...PURE_NODE_CONFIG_SUITES.map((name) => `src/config/${name}.test.ts`),
  'src/lib/adapters/**/*.test.ts',
  ...PURE_NODE_CATALOG_SUITES.map((name) => `src/lib/catalog/${name}.test.ts`),
  'src/lib/gutenberg/**/*.test.ts',
  'src/lib/supabase/**/*.test.ts',
  ...PURE_NODE_LIB_SUITES.map((name) => `src/lib/${name}.test.ts`),
  'src/proxy.test.ts',
];

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    maxWorkers: process.env.CI ? 4 : Math.min(8, Math.max(1, os.availableParallelism())),
    testTimeout: 15000,
    hookTimeout: 15000,
    alias: {
      '@': path.resolve(process.cwd(), './src'),
    },
    css: false,
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'json', 'json-summary', 'html'],
      thresholds: {
        lines: 95,
        functions: 92,
        branches: 85,
        statements: 95,
      },
      exclude: [
        'node_modules/**',
        '.next/**',
        'scripts/**',
        'src/mocks/**',
        'src/test/**',
        'src/types/**',
        'src/lib/gutenberg/types.ts',
        'src/lib/gutenberg-parser.ts',
        'src/lib/gutenberg/index.ts',
        '**/*.css',
        '**/*.d.ts',
        'next.config.ts',
        'postcss.config.mjs',
        'tailwind.config.ts',
        'eslint.config.mjs',
        'public/**',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          setupFiles: ['./src/test/setup-node.ts'],
          include: NODE_TEST_INCLUDE,
          exclude: [...configDefaults.exclude],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...NODE_TEST_INCLUDE],
        },
      },
    ],
  },
});

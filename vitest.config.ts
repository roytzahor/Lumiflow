import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Mirror the tsconfig "@/*" -> "./*" path alias so unit tests can import modules
// that use the project's `@/` convention (e.g. lib files importing other lib files).
const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: root }],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      // `yarn test:coverage` — measures how much of the pure business logic in lib/ is tested.
      // Server-only modules (Prisma, NextAuth, Gemini) are covered by Cypress E2E instead.
      provider: 'v8',
      include: ['lib/**/*.ts'],
      exclude: [
        'lib/server/**',
        'lib/prisma.ts',
        'lib/gemini-client.ts',
        'lib/get-cached-server-session.ts',
        'lib/server-user.ts',
        'lib/server-log.ts',
        'lib/onboarding.ts',
        'lib/types.ts',
      ],
      reporter: ['text-summary', 'text', 'html'],
      reportsDirectory: 'coverage',
      // Fails `yarn test:coverage` (and CI) if lib/ coverage drops below today's level.
      thresholds: { lines: 85, branches: 75 },
    },
  },
});

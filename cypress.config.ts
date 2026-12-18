import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  // CI (`cypress run`) retries a failed test once so a single timing blip doesn't turn main red.
  // A retried pass is still reported in the run output, so real flakes stay visible.
  // Interactive `cypress open` never retries, so failures show up immediately while iterating.
  retries: { runMode: 1, openMode: 0 },
  e2e: {
    baseUrl: 'http://localhost:3000',
    supportFile: 'cypress/support/e2e.ts',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    setupNodeEvents(on) {
      // TEMP debug (PR #5): print browser-side diagnostics to the CI log.
      on('task', {
        log(message: string) {
          console.log(`[cy-debug] ${message}`);
          return null;
        },
      });
    },
  },
});

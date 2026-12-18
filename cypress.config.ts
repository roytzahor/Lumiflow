import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  e2e: {
    baseUrl: 'http://localhost:3000',
    supportFile: 'cypress/support/e2e.ts',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    setupNodeEvents(on) {
      // TEMP debug (couple redesign PR): print browser-side diagnostics to the CI log.
      on('task', {
        log(message: string) {
          console.log(`[cy-debug] ${message}`);
          return null;
        },
      });
    },
  },
});

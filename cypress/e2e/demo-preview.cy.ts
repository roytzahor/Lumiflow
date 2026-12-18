import { signInWithCredentialsApi } from '../support/lumiflow-helpers';

// Guards the local preview path (`yarn preview:local`, docs/LOCAL_PREVIEW.md):
// the demo couple from `node scripts/seed-demo-data.js --demo-user` can sign in and sees
// seeded data. CI seeds the demo couple before running Cypress.
describe('Demo preview data', () => {
  Cypress.on('uncaught:exception', (err) => {
    if (err.message.includes('NEXT_REDIRECT')) return false;
    return true;
  });

  it('signs in as the demo user and lands on a dashboard with seeded data', () => {
    signInWithCredentialsApi('demo@lumiflow.test', 'lumiflow-demo');
    cy.visit('/');
    cy.url({ timeout: 20000 }).should('eq', `${Cypress.config('baseUrl')}/`);
    // Greeting uses the seeded display name; the shared account from the seed is in the scope header.
    cy.contains('דניאל (דמו)', { timeout: 20000 }).should('be.visible');
    cy.contains('ניהול בית משותף', { timeout: 20000 }).should('exist');
  });

  it('shows seeded transactions in History', () => {
    signInWithCredentialsApi('demo@lumiflow.test', 'lumiflow-demo');
    cy.visit('/history');
    cy.contains('[DEMO]', { timeout: 20000 }).should('exist');
  });

  it('lets the partner sign in and see the shared account', () => {
    signInWithCredentialsApi('partner@lumiflow.test', 'lumiflow-demo');
    cy.visit('/');
    cy.contains('ניהול בית משותף', { timeout: 20000 }).should('exist');
  });
});

/** Sign up and complete the welcome wizard (profile step, then "solo" mode) to reach the dashboard root. */
export function signUpThroughWelcome(email: string, password: string) {
  cy.visit('/auth/signup');
  cy.get('[data-testid="signup-email"]').type(email);
  cy.get('[data-testid="signup-password"]').type(password);
  cy.get('[data-testid="signup-submit"]').click({ force: true });
  cy.url({ timeout: 30000 }).should('include', '/welcome');
  cy.get('[data-testid="welcome-continue"]', { timeout: 20000 }).should('be.visible').click({ force: true });
  // Profile step advances to the solo/couple mode-choice step (still on /welcome, not a navigation).
  cy.get('[data-testid="welcome-mode-solo"]', { timeout: 20000 }).should('be.visible').click({ force: true });
  cy.url({ timeout: 20000 }).should('eq', `${Cypress.config('baseUrl')}/`);
}

/**
 * Open the Quick Add sheet via the FAB and wait for it to be usable.
 * The FAB is visible before React hydration attaches its handler, so the first click can be
 * swallowed right after signup/navigation; retry once after a grace period.
 */
export function openQuickAddSheet(triggerTestId: 'fab-add-button' | 'sidebar-add-button' = 'fab-add-button') {
  cy.get(`[data-testid="${triggerTestId}"]`, { timeout: 20000 }).should('exist');

  // Under full-suite load the first click(s) can be swallowed (pre-hydration) or the sheet's
  // open roundtrip (?quickAdd=1 push → RSC → effect) can outlast one grace period. Retry the
  // click until the sheet dialog is actually mounted, up to 4 attempts.
  const clickUntilOpen = (attempt: number) => {
    cy.get(`[data-testid="${triggerTestId}"]`).click({ force: true });
    cy.wait(1000);
    cy.get('body').then(($body) => {
      if ($body.find('[data-testid="quickadd-sheet-dialog"]').length === 0 && attempt < 4) {
        clickUntilOpen(attempt + 1);
      }
    });
  };
  clickUntilOpen(1);

  cy.get('[data-testid="quickadd-amount"]', { timeout: 15000 }).should('be.visible');
}

/** Set the monthly income (budget) from Settings — unlocks the budget-gated dashboard/insights surfaces (S7-5/S7-9). */
export function setMonthlyIncomeFromSettings(amount: string) {
  cy.visit('/settings');
  cy.get('[data-testid="settings-budget-income"]', { timeout: 20000 })
    .clear()
    .type(amount)
    .should('have.value', amount);
  cy.get('[data-testid="settings-budget-save"]').click({ force: true });
  cy.contains('תקציב עודכן', { timeout: 20000 }).should('be.visible');
}

/** Set the default account’s monthly contribution from Settings (replaces old onboarding income step). */
export function setMonthlyContributionFromSettings(amount: string) {
  cy.get('[data-testid="bottom-nav-settings"]', { timeout: 20000 }).should('be.visible').click({ force: true });
  cy.url({ timeout: 30000 }).should('include', '/settings');
  cy.get('button[aria-label^="עריכת חשבון"]').first().click({ force: true });
  cy.get('[data-testid="account-popup-monthly-contribution"]', { timeout: 15000 })
    .clear()
    .type(amount)
    .should('have.value', amount);
  cy.contains('button', 'שמירת שינויים').click({ force: true });
  // Wait for server action + close; visiting too early leaves contribution unset (stale dashboard).
  cy.get('[aria-labelledby="account-popup-title"]', { timeout: 30000 }).should('not.exist');
  cy.visit(`${Cypress.config('baseUrl')}/?account=all`);
}

/**
 * Open the "add account" popup on Settings after a full page load (cy.visit).
 * The server-rendered button is visible before React hydration attaches its onClick, so a
 * click right after the visit can be swallowed (same trap as openQuickAddSheet). Retry the
 * click until the account popup dialog is actually mounted, up to 4 attempts.
 */
export function openAddAccountPopupFromSettings() {
  cy.get('[data-testid="settings-add-account"]', { timeout: 20000 }).should('exist');

  const clickUntilOpen = (attempt: number) => {
    cy.get('[data-testid="settings-add-account"]').click({ force: true });
    cy.wait(1000);
    cy.get('body').then(($body) => {
      if ($body.find('[aria-labelledby="account-popup-title"]').length === 0 && attempt < 4) {
        clickUntilOpen(attempt + 1);
      }
    });
  };
  clickUntilOpen(1);

  cy.get('[aria-labelledby="account-popup-title"]', { timeout: 15000 }).should('be.visible');
}

/**
 * Signs in through NextAuth's credentials endpoint with cy.request (no UI), so the test does
 * not depend on the sign-in form being hydrated. The session cookie is kept for cy.visit.
 */
export function signInWithCredentialsApi(email: string, password: string) {
  const baseUrl = Cypress.config('baseUrl');
  cy.request(`${baseUrl}/api/auth/csrf`).then(({ body }: { body: { csrfToken: string } }) => {
    cy.request({
      method: 'POST',
      url: `${baseUrl}/api/auth/callback/credentials`,
      form: true,
      body: { csrfToken: body.csrfToken, email, password, json: 'true' },
    });
  });
  cy.getCookie('next-auth.session-token').should('exist');
}

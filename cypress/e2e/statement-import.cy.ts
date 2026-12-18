import { signUpThroughWelcome } from '../support/lumiflow-helpers';

// A small credit-card export in the Max layout: title rows, Hebrew headers, a refund and a total row.
const STATEMENT_CSV = [
  'פירוט עסקאות',
  '',
  'תאריך עסקה,שם בית העסק,סוג עסקה,סכום חיוב,הערות',
  '01-12-2026,שופרסל דיל,רגילה,250.40,',
  '03-12-2026,NETFLIX.COM,הוראת קבע,54.90,',
  '12-12-2026,זארה,זיכוי,-100.00,',
  ',סה"כ,,205.30,',
].join('\n');

function uploadStatement() {
  // The file input's onChange is attached at hydration; retry until the result renders.
  const attempt = (n: number) => {
    cy.get('[data-testid="statement-file-input"]').selectFile(
      { contents: Cypress.Buffer.from(STATEMENT_CSV), fileName: 'max.csv', mimeType: 'text/csv' },
      { force: true },
    );
    cy.wait(1500);
    cy.get('body').then(($body) => {
      if ($body.find('[data-testid="statement-summary"]').length === 0 && n < 4) attempt(n + 1);
    });
  };
  attempt(1);
  cy.get('[data-testid="statement-summary"]', { timeout: 20000 }).should('be.visible');
}

describe('Statement import', () => {
  Cypress.on('uncaught:exception', (err) => !err.message.includes('NEXT_REDIRECT'));

  it('finds missing expenses, adds them, and reports all logged on re-upload', () => {
    signUpThroughWelcome(`import+${Date.now()}@lumiflow.local`, 'Password123!');

    cy.visit('/import');
    uploadStatement();
    cy.get('[data-testid="statement-missing-row"]').should('have.length', 2);
    cy.contains('[data-testid="statement-missing-row"]', 'NETFLIX.COM').should('contain.text', 'הוראת קבע');
    cy.get('[data-testid="statement-import-submit"]').click({ force: true });
    cy.contains('נוספו 2 הוצאות', { timeout: 20000 }).should('be.visible');

    cy.visit('/import');
    uploadStatement();
    cy.contains('כל ההוצאות בדוח כבר רשומות').should('be.visible');
  });
});

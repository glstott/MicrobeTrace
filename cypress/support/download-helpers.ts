/** Clear a previous result before triggering its replacement. readFile can then
 * only succeed on a newly saved download, including across renderers/retries. */
export function prepareDownload(fileName: string): Cypress.Chainable<null> {
  return cy.task<null>('download:clear', fileName);
}

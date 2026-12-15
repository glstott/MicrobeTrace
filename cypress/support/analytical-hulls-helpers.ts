import { prepareDownload } from './download-helpers';

const panel = '[data-testid="hull-inspector"]';
const manager = '[data-testid="cohort-manager"]';

/** Field menus keep native field values while rendering searchable PrimeNG options. */
export const hullField = (id: string, value: string) => {
  cy.get('#' + id).then(control => {
    if (control.attr('aria-expanded') !== 'true') cy.wrap(control).click({ scrollBehavior: 'center' });
  });
  return cy.get('#' + id).should('have.attr', 'aria-expanded', 'true')
    .invoke('attr', 'aria-controls').should('be.a', 'string').then(listId => {
      return cy.get('#' + listId).find('[role="option"]').filter((_, option) => value
        ? option.textContent.trim() === value
        : ['Not configured', 'Choose a field', 'Choose a date field', 'Do not assess sequences'].includes(option.textContent.trim()))
        .should('have.length', 1).click();
    });
};

export const hullTask = (task: 'results' | 'groups' | 'cohorts' | 'configuration') => cy.get('body').then(body => {
  if (body.find(panel + ' details.action-menu[open]').length) cy.get(panel).trigger('keydown', { key: 'Escape', force: true });
  const button = body.find('#hull-task-' + task);
  if (button.length && body.find('.lm_tab[title="Analytical Groups"].lm_active').length) {
    return button.attr('aria-selected') === 'true' ? cy.wrap(button) : cy.wrap(button).scrollIntoView().click();
  }
  cy.get('[data-testid="app-analysis-menu-button"]').click();
  cy.get('[data-testid="app-analysis-menu-analytical-groups"]').click();
  return cy.get('#hull-task-' + task).click();
}).then(() => {
  cy.get('#hull-task-' + task).should('have.attr', 'aria-selected', 'true');
  return cy.get('#hull-view-' + task).should('be.visible');
});
export const openHullWorkspace = (task: 'results' | 'groups' | 'cohorts' | 'configuration' = 'groups') => {
  cy.get('[data-testid="app-analysis-menu-button"]').click();
  cy.get('[data-testid="app-analysis-menu-analytical-groups"]').click();
  cy.get(panel).should('be.visible');
  return hullTask(task);
};
export const leaveHullWorkspace = () => cy.get('.lm_tab').then(tabs => {
  const label = tabs.filter('[title="2D Network"]').length ? '2D Network' : 'Files';
  return cy.get('.lm_tab[title="' + label + '"] .lm_title').click();
});

export const waitForHullNetwork = () => cy.get('.lm_tab[title="2D Network"]', { timeout: 60000 })
  .then(() => cy.get('.lm_tab').then(tabs => {
    const returnToWorkspace = tabs.filter('[title="Analytical Groups"].lm_active').length > 0;
    if (!tabs.filter('[title="2D Network"]').hasClass('lm_active')) cy.get('.lm_tab[title="2D Network"] .lm_title').click();
    cy.window().should((win: any) => {
      const view = win.commonService.visuals.twoD;
      expect(view?.isRendererReady(), 'network renderer ready').to.equal(true);
      expect(view.rerenderOnActive, 'deferred render applied').to.equal(false);
      expect(win.commonService.session.network.rendering, 'render complete').to.equal(false);
    });
    if (returnToWorkspace) cy.get('.lm_tab[title="Analytical Groups"] .lm_title').click();
  }));
export const hullResults = () => hullTask('results');

const expand = (label: string) => cy.get(panel).contains('p-accordion-header', new RegExp('^' + label + '$')).then(header => {
  if (header.attr('aria-expanded') !== 'true') cy.wrap(header).click();
});

export const hullGroups = () => {
  hullTask('groups');
  cy.get('#hull-view-groups').then(view => {
    const back = view.find('button').filter((_, element) => element.textContent.trim() === 'Back to groups' && !element.closest('[hidden]'));
    if (back.length) cy.wrap(back).scrollIntoView().click();
  });
  return expand('Group by');
};

export const hullComparison = () => {
  hullTask('groups');
  return cy.get('#hull-view-groups').then(view => {
    if (!view.find('button').filter((_, element) => element.textContent.trim() === 'Back to groups' && !element.closest('[hidden]')).length)
      cy.wrap(view).contains('button', /^Compare \(\d+\)$/).click();
  });
};

export const hullConfiguration = (section?: string) => {
  hullTask('configuration');
  if (section) expand(section);
};

export const cohortLibrary = () => {
  hullTask('cohorts');
  return cy.get(manager).then(view => {
    const back = view.find('button').filter((_, element) => element.textContent.trim() === 'Back to cohorts' && !element.closest('[hidden]'));
    if (back.length) cy.wrap(back).scrollIntoView().click();
  });
};

export const cohortCreate = (method: 'dates' | 'selection' | 'group' | 'empty' = 'selection') => {
  cohortLibrary(); cy.get(manager).contains('button', /^Create cohort$/).click();
  return cy.get('#cohort-creation-method').select(method);
};
export const cohortCreateFromDates = () => cohortCreate('dates');
export const cohortImport = () => { cohortLibrary(); return cy.get(manager).contains('button', /^Import cohorts$/).click(); };
export const cohortEdit = (id: string) => {
  cohortLibrary(); cy.get('#cohort-library-search').clear().type(id, { delay: 0 });
  return cy.get(manager).find('[data-cohort-id]').filter((_, row) => row.getAttribute('data-cohort-id') === id).contains('button', /^Edit$/).click();
};
export const hullAction = (action: string | RegExp) => {
  hullGroups();
  cy.get('[data-testid="hull-details"]').then(details => {
    const secondary = details.find('details.action-menu').filter((_, menu) => [...menu.querySelectorAll('button')].some(button =>
      typeof action === 'string' ? button.textContent.includes(action) : action.test(button.textContent.trim())));
    if (secondary.length && !secondary.prop('open')) cy.wrap(secondary).find('summary').click();
  });
  return cy.get('[data-testid="hull-details"]').contains('button', action);
};

export const hullExport = (format: 'JSON' | 'CSV' | 'member CSV', scope: 'group' | 'all groups' | 'comparison' = 'group') => {
  prepareDownload(format === 'member CSV' ? 'analytical-group-members.csv' : 'analytical-groups.' + format.toLowerCase());
  if (scope === 'comparison') hullComparison(); else hullGroups();
  const selector = scope === 'group' ? '[data-testid="hull-details"]' : scope === 'comparison' ? '[aria-label="Group comparison"]' : '#hull-view-groups';
  cy.get(selector).contains('summary', 'Export ' + scope).then(summary => {
    if (!summary.parent().prop('open')) cy.wrap(summary).click();
  });
  return cy.get(selector).find('[aria-label="Export ' + scope + '"]').contains('button', 'Export ' + format).click();
};

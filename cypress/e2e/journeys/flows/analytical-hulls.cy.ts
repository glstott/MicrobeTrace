/// <reference types="cypress" />
import { hullField, openHullWorkspace, leaveHullWorkspace, revealHullControl, waitForHullNetwork as ready, hullResults, hullGroups, hullComparison, hullConfiguration, cohortCreate, cohortImport, cohortEdit, cohortLibrary, hullAction, hullExport } from '../../../support/analytical-hulls-helpers';
import { saveSessionFromFileMenu, waitForProcessingDialogToClear } from '../../../support/journey-helpers';
import { dragTwoDNodeBy, getTwoDNodeSnapshots } from '../../../support/twod-renderer-harness';

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical hulls — ' + renderer, () => {
    const panel = '[data-testid="hull-inspector"]';
    const openGroups = () => {
      openHullWorkspace();
      cy.get(panel).should('have.attr', 'aria-label', 'Analytical Hulls');
      cy.get(panel).find('h2').should('have.text', 'Analytical Hulls');
      hullGroups();
      revealHullControl(cy.get('#hull-view-groups').contains('p-accordion-header', /^Group by$/)).should('be.visible');
    };
    const configuration = '[data-testid="hull-configuration"]';
    const preview = '[data-testid="hull-configuration-preview"]';
    const configureMissingness = () => {
      hullConfiguration();
      hullConfiguration('Missingness');
      cy.get(configuration).contains('label', /^Exposure$/).find('input').check();
      cy.get('[data-testid="hull-missingness-preview"]').should('contain.text', 'Exposure: 2/4 missing')
        .and('contain.text', '50%');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups();
      cy.get('[data-testid="hull-overview"]').contains('button', 'Show missing records').click();
      cy.get('[data-testid="hull-member-filter"]').should('contain.text', 'Missing Exposure');
      cy.get('#hull-members-heading').should('be.focused');
    };
    const setCaseFilter = (value: string) => cy.window().then((win: any) => {
      win.commonService.setNetworkSubsetFilterState({
        node: { enabled: true, field: 'Case ID', operator: 'equals', value },
        link: { enabled: false, field: 'None', operator: 'contains', value: '' },
      });
    });
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([
        { name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' },
        { name: 'Analytical_Hull_Distances.csv', datatype: 'link', field1: 'source', field2: 'target', field3: 'distance' },
      ]);
      cy.get('#launch', { timeout: 20000 }).should('not.be.disabled').click({ force: true });
      waitForProcessingDialogToClear(); ready();
      openGroups();
      cohortImport();
      cy.get('#cohort-file').selectFile({
        contents: Cypress.Buffer.from('cohort_id,cohort_name,member_id\nstudy,Study,A\nstudy,Study,B\nstudy,Study,C\nstudy,Study,D\nfollow,Follow-up,B\nfollow,Follow-up,C\nmissing,Missing references,unknown\n'),
        fileName: 'cohorts.csv', mimeType: 'text/csv',
      }, { force: true });
      revealHullControl(cy.get(panel).contains('Preview: cohorts.csv')).should('be.visible');
      cy.get(panel).contains('button', 'Apply cohort import').click(); ready();
      hullGroups();
      cy.get('[data-testid="hull-search"]').clear().type('Study');
      cy.get(panel).contains('.group-row button', 'Study').click();
      cy.get('[data-testid="hull-details"]').as('details');
    });
    it('updates the setup summary immediately while keeping the selected date unapplied until confirmation', () => {
      hullConfiguration('Dates');
      cy.window().then((win: any) => {
        const applied = win.commonService.visuals.microbeTrace.hulls.state.config.dateField;
        const selected = applied === 'Date' ? '' : 'Date';
        hullField('hull-date-field', selected);
        cy.get('[data-testid="hull-setup-status"]').should('contain.text', 'Draft setup')
          .and('contain.text', 'Dates: ' + (selected || 'No date field chosen'));
        cy.window().should((current: any) => expect(current.commonService.visuals.microbeTrace.hulls.state.config.dateField).to.equal(applied));
        cy.get(panel).contains('button', 'Discard changes').click();
        cy.get('[data-testid="hull-setup-status"]').should('contain.text', 'Applied setup')
          .and('contain.text', 'Dates: ' + (applied || 'No date field chosen'));
        hullField('hull-date-field', selected);
        cy.get('[data-testid="hull-apply-configuration"]').click();
        cy.get('[data-testid="hull-setup-status"]').should('contain.text', 'Applied setup')
          .and('contain.text', 'Dates: ' + (selected || 'No date field chosen'));
      });
    });
    it('creates, renames, merges and deletes local cohorts while keeping original IDs and undo', () => {
      const manager = '[data-testid="cohort-manager"]', editor = '[data-testid="cohort-editor"]';
      hullAction('Select included').click();
      cohortCreate();
      cy.get(manager).contains('.form-group', 'New cohort name').find('input').type('My selection');
      cy.get(manager).contains('button', 'Create from selection').click();
      let id: string;
      cy.get(editor).contains('.form-group', 'Cohort name').find('input').clear().type('Renamed cohort');
      cy.get(editor).contains('.form-group', 'Original member IDs').find('textarea').clear().type('A\nunknown');
      cy.get(editor).should('contain.text', '2 unique IDs: 1 loaded, 1 included, 1 unresolved');
      cy.get(editor).contains('button', 'Save cohort changes').click();
      cy.get(editor).invoke('attr', 'data-cohort-id').then(value => { id = String(value); });
      cy.get(editor).contains('.form-group', 'Merge members from').find('select').select('follow');
      cy.get(editor).contains('button', 'Merge members into draft').click();
      cy.get(editor).should('contain.text', '4 unique IDs');
      cy.get(editor).contains('button', 'Save cohort changes').click();
      cy.window().should((win: any) => {
        const cohorts = win.commonService.session.state.analyticalHulls.cohorts;
        expect(cohorts.find(cohort => cohort.id === id).nodeIds).to.have.members(['A', 'B', 'C', 'unknown']);
        expect(cohorts.find(cohort => cohort.id === 'follow').nodeIds).to.have.members(['B', 'C']);
      });
      cy.get(editor).contains('button', 'Delete cohort').click();
      cy.window().should((win: any) => expect(win.commonService.session.state.analyticalHulls.cohorts.some(cohort => cohort.id === id)).to.equal(false));
      cy.get(manager).contains('button', 'Undo last cohort change').click();
      cy.window().should((win: any) => {
        expect(win.commonService.session.state.analyticalHulls.cohorts.find(cohort => cohort.id === id).name).to.equal('Renamed cohort');
        expect(win.commonService.session.data.nodes.length).to.equal(4);
      });
    });
    it('keeps independent drafts across switching and copying, with explicit save and discard', () => {
      const manager = '[data-testid="cohort-manager"]', editor = '[data-testid="cohort-editor"]';
      cohortCreate();
      cohortEdit('study');
      cy.get('#cohort-name').clear().type('Study draft');
      cy.get('#cohort-member-ids').clear().type('A\nC');
      cohortEdit('follow');
      cy.get('#cohort-member-format').select('json');
      cy.get('#cohort-member-ids').clear().type('["B",');
      cohortEdit('study');
      cy.get('#cohort-name').should('have.value', 'Study draft');
      cy.get('#cohort-member-ids').should('have.value', 'A\nC');
      cy.get('[data-testid="cohort-draft-status"]').should('contain.text', '2 unsaved cohort drafts');
      cohortCreate('group');
      cy.get(manager).contains('button', 'Copy inspected group').click();
      cohortEdit('study');
      cy.get('#cohort-name').should('have.value', 'Study draft');
      cohortEdit('follow');
      cy.get('#cohort-member-format').should('have.value', 'json');
      cy.get('#cohort-member-ids').should('have.value', '["B",');
      cy.get(editor).contains('button', 'Save cohort changes').should('be.disabled');
      cy.get(editor).contains('button', 'Discard cohort draft').click();
      cohortEdit('study');
      cy.window().then((win: any) => expect(win.commonService.visuals.twoD.hulls.state.cohorts.find(cohort => cohort.id === 'study').name).to.equal('Study'));
      cy.get(editor).contains('button', 'Save cohort changes').click();
      cy.get('[data-testid="cohort-draft-status"]').should('not.exist');
      cy.window().then((win: any) => {
        const saved = win.commonService.visuals.twoD.hulls.state.cohorts.find(cohort => cohort.id === 'study');
        expect(saved.name).to.equal('Study draft'); expect(saved.nodeIds).to.deep.equal(['A', 'C']);
      });
    });
    it('retains conflicting edits and saves a draft as a separate cohort', () => {
      const manager = '[data-testid="cohort-manager"]', editor = '[data-testid="cohort-editor"]';
      cohortCreate();
      cohortEdit('study');
      cy.get('#cohort-name').clear().type('Retained draft');
      cy.get('#cohort-member-ids').clear().type('A\nC');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.twoD.hulls, original = hulls.state.cohorts.find(cohort => cohort.id === 'study');
        hulls.updateLocalCohort({ ...original, name: 'External change', nodeIds: ['B'] }, original);
      });
      cy.get(editor).should('contain.text', 'Your draft is retained');
      cy.get(editor).contains('button', 'Save cohort changes').should('be.disabled');
      cy.get(editor).contains('button', 'Save draft as new cohort').click();
      cy.window().then((win: any) => {
        const cohorts = win.commonService.visuals.twoD.hulls.state.cohorts;
        expect(cohorts.find(cohort => cohort.id === 'study').name).to.equal('External change');
        expect(cohorts.find(cohort => cohort.name === 'Retained draft').nodeIds).to.deep.equal(['A', 'C']);
      });
      cy.get('[data-testid="cohort-draft-status"]').should('not.exist');
    });
    it('previews exact-ID import changes and unresolved members, and rejects invalid files transactionally', () => {
      const manager = '[data-testid="cohort-manager"]', imported = '[data-testid="cohort-import-preview"]';
      const upload = (data: string, name: string) => { cohortImport(); return cy.get(manager).find('input[type=file]').selectFile({
        contents: Cypress.Buffer.from(data), fileName: name, mimeType: 'application/json',
      }, { force: true }); };
      upload(JSON.stringify({ cohorts: [{ id: 'study', name: 'Updated study', nodeIds: ['A', 'unloaded'] }] }), 'update.json');
      cy.get(imported).should('contain.text', '0 added; 1 updated; 0 removed').and('contain.text', '1/2 original IDs loaded; 1 unresolved');
      cy.get(imported).contains('.form-group', 'Import action').find('select').select('replace');
      cy.get(imported).should('contain.text', '2 removed');
      cy.get(manager).contains('button', 'Apply cohort import').click();
      cy.window().should((win: any) => expect(win.commonService.session.state.analyticalHulls.cohorts.length).to.equal(1));
      cy.get(manager).contains('button', 'Undo last cohort change').click();
      upload(JSON.stringify([{ id: '', name: '', nodeIds: [null] }, { id: 'good', name: 'Good', nodeIds: ['B'] }]), 'invalid.json');
      cy.get(manager).should('contain.text', '3 import issues').and('contain.text', 'No cohorts were changed');
      cy.get(imported).should('not.exist');
      cy.window().should((win: any) => expect(win.commonService.session.state.analyticalHulls.cohorts.length).to.equal(3));
    });
    it('resets affected-member drilldowns when inspection changes through the renderer callback', () => {
      configureMissingness();
      hullGroups();
      cy.get('@details').find('.members').should('contain.text', 'C').and('contain.text', 'D');
      hullGroups();
      cy.get('@details').contains('.form-group', 'Find member ID').find('input').type('C');
      leaveHullWorkspace();
      cy.window().then((win: any) => {
        const view = win.commonService.visuals.twoD;
        view.inspectAnalyticalGroup(view.hulls.groups.find(g => g.label === 'Follow-up').id);
      });
      hullGroups();
      cy.get('@details').find('h3').should('contain.text', 'Follow-up');
      hullGroups();
      cy.get('@details').contains('.form-group', 'Find member ID').find('input').should('have.value', '');
      hullAction('Show all included members').should('not.exist');
      hullGroups();
      cy.get('@details').find('.members').should('contain.text', 'B').and('contain.text', 'C').and('not.contain.text', 'D');
    });
    it('clears an affected-member drilldown when the analytical filter changes', () => {
      configureMissingness();
      hullAction('Show all included members').should('exist');
      setCaseFilter('C1'); ready();
      cy.get('[data-testid="hull-scope-details"]').should('contain.text', '2 included / 4 loaded').and('contain.text', 'Case ID equals C1');
      hullAction('Show all included members').should('not.exist');
      hullGroups();
      cy.get('@details').find('.members').should('contain.text', 'A').and('contain.text', 'B').and('not.contain.text', 'C').and('not.contain.text', 'D');
    });
    it('allows clearing a saved collapse after filtering out every member', () => {
      hullAction(/^\s*Collapse\s*$/).click(); ready();
      setCaseFilter('absent'); ready();
      hullGroups();
      cy.get('@details').should('contain.text', '0 included records');
      hullAction(/^\s*Expand\s*$/).should('not.be.disabled').click();
      hullAction(/^\s*Collapse\s*$/).should('be.disabled');
      cy.window().should((win: any) => expect(win.commonService.visuals.twoD.hulls.state.collapsed).to.deep.equal([]));
      cy.window().then((win: any) => win.commonService.clearNetworkSubsetFilter()); ready();
      hullAction(/^\s*Collapse\s*$/).should('not.be.disabled');
      cy.window().should((win: any) => expect(getTwoDNodeSnapshots(win).length).to.equal(4));
    });
    it('previews mapping, date, location and distance coverage before applying changes globally', () => {
      cy.get('[data-testid="hull-scope-details"]').should('contain.text', '4 included / 4 loaded').and('contain.text', 'Threshold')
        .and('contain.text', 'Relationship sources').and('contain.text', 'Growth window').and('contain.text', 'Surveillance baseline');
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', 'Included size').and('contain.text', 'Complete-pair median');
      hullConfiguration();
      hullConfiguration('Counting and identity');
      cy.get(configuration).contains('.form-group', 'Counting unit').find('select').select('cases');
      cy.get(preview).should('contain.text', 'Choose an ID field for cases');
      cy.get('[data-testid="hull-apply-configuration"]').should('be.disabled');
      hullConfiguration('Counting and identity');
      hullField('hull-entity-id-field', 'Case ID');
      hullConfiguration('Dates');
      hullField('hull-date-field', 'Date');
      hullConfiguration('Geography');
      hullField('hull-location-field', 'Location');
      hullConfiguration('Growth and surveillance');
      cy.get(configuration).contains('.form-group', 'Growth reference date').find('input').type('2026-01-10').blur();
      hullConfiguration('Growth and surveillance');
      cy.get(configuration).contains('.form-group', 'Lookback (calendar days)').find('input').clear().type('14').blur();
      hullConfiguration('Growth and surveillance');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        hulls.addBaseline({ id: 'baseline-one', name: 'Baseline one', capturedAt: '2026-01-01T00:00:00Z',
          datasetId: hulls.state.datasetId, recordIds: ['A', 'B'] });
      });
      cy.get('#hull-baseline-id').select('baseline-one');
      cy.get(preview).should('contain.text', '4/4 records have a usable cases mapping').and('contain.text', '2 distinct cases')
        .and('contain.text', '2/4 exact; 1 missing; 1 uninterpreted').and('contain.text', '4/4 usable').and('contain.text', '6/6 comparable pairs');
      cy.window().should((win: any) => expect(win.commonService.session.state.analyticalHulls.config.unit).to.equal('records'));
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', 'cases');
      cy.get('[data-testid="hull-scope-details"]').should('contain.text', '14 calendar days; reference: 2026-01-10').and('contain.text', 'Baseline one');
      if (renderer === 'sigma') {
        cy.get(panel).contains('button', 'Scope details').click();
        cy.get('[data-testid="hull-scope-details"]').scrollIntoView().screenshot('analytical-groups-current-scope');
        hullGroups();
        cy.get('[data-testid="hull-overview"]').scrollIntoView().screenshot('analytical-groups-overview');
      }
      cy.window().should((win: any) => expect(win.commonService.session.state.analyticalHulls.config.unit).to.equal('cases'));
      hullConfiguration('Counting and identity');
      cy.get(configuration).contains('.form-group', 'Counting unit').find('select').select('records');
      cy.get(configuration).contains('button', 'Discard changes').click();
      hullConfiguration('Counting and identity');
      cy.get(configuration).contains('.form-group', 'Counting unit').find('select').should('have.value', 'cases');
    });
    it('recovers valid saved settings and cohorts while retaining a damaged original', () => {
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.twoD.hulls;
        const damaged = JSON.parse(JSON.stringify(hulls.state));
        damaged.config.lookbackDays = 14;
        damaged.cohorts.push({ id: 'damaged', name: 'Damaged', nodeIds: null });
        win.commonService.session.state.analyticalHulls = damaged; hulls.sync(); hulls.changes.next();
      });
      revealHullControl(cy.get('[data-testid="hull-recovery"]')).should('be.visible').and('contain.text', 'Valid settings and cohorts were kept');
      cy.get('[data-testid="hull-scope-details"]').should('contain.text', '14 calendar days');
      cohortLibrary();
      cy.get('[aria-label="Saved cohorts"] tbody tr').should('have.length', 3);
      cy.writeFile(Cypress.config('downloadsFolder') + '/analytical-hulls-recovery.json', {});
      cy.get('[data-testid="hull-recovery"]').contains('button', 'Download recovery data').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-hulls-recovery.json').should((capture: any) => {
        expect(capture).to.have.property('savedStates');
        expect(capture.savedStates[0].originalState.config.lookbackDays).to.equal(14);
        expect(capture.savedStates[0].originalState.cohorts[3]).to.deep.equal({ id: 'damaged', name: 'Damaged', nodeIds: null });
      });
      const name = 'analytical-recovery-' + renderer + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      leaveHullWorkspace(); saveSessionFromFileMenu(name);
      cy.readFile(path, 'utf8').should(text => {
        const capture = JSON.parse(String(text));
        expect(capture.session.state.analyticalHulls.recovery).to.have.length(1);
      });
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.get('#fileDropRef', { timeout: 15000 }).selectFile(path, { force: true });
      waitForProcessingDialogToClear(); ready(); openGroups();
      revealHullControl(cy.get('[data-testid="hull-recovery"]')).should('be.visible');
      cohortLibrary();
      cy.get('[aria-label="Saved cohorts"] tbody tr').should('have.length', 3);
    });
    it('preserves an unsupported saved version without applying its cohort definitions', () => {
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.twoD.hulls;
        const unsupported = { ...JSON.parse(JSON.stringify(hulls.state)), version: 99, futureData: { keep: ['exactly', 0, false] } };
        win.commonService.session.state.analyticalHulls = unsupported; hulls.sync(); hulls.changes.next();
        expect(hulls.state.cohorts).to.have.length(0);
        expect(hulls.state.recovery[0].originalState).to.deep.equal(unsupported);
      });
      revealHullControl(cy.get('[data-testid="hull-recovery"]')).should('be.visible').and('contain.text', 'unsupported version');
      cy.writeFile(Cypress.config('downloadsFolder') + '/analytical-hulls-recovery.json', {});
      cy.get('[data-testid="hull-recovery"]').contains('button', 'Download recovery data').click();
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-hulls-recovery.json').should((capture: any) => {
        expect(capture).to.have.property('savedStates');
        expect(capture.savedStates[0].kind).to.equal('unsupported-version');
        expect(capture.savedStates[0].originalState.version).to.equal(99);
        expect(capture.savedStates[0].originalState.futureData).to.deep.equal({ keep: ['exactly', 0, false] });
      });
    });
    it('uses automatic UTC date interpretation without a timezone selector', () => {
      cy.window().then((win: any) => {
        const dates = { A: '2026-01-01T23:30:00', B: '2026-01-01T23:45:00+02:00', C: '2026-01-01', D: '2026-01' };
        win.commonService.session.data.nodes.forEach(node => node.Date = dates[node._id]);
        win.commonService.visuals.twoD.hulls.configure();
      });
      hullConfiguration();
      hullConfiguration('Dates');
      hullField('hull-date-field', 'Date');
      hullConfiguration('Dates');
      cy.get('[data-testid="hull-date-policy"] button').focus();
      cy.get('.p-tooltip[role="tooltip"]').should('be.visible').and('contain.text', 'without a timezone use UTC automatically');
      cy.get('[data-testid="hull-date-policy"] button').blur();
      cy.get(preview).should('contain.text', '3/4 exact').and('contain.text', 'without a timezone uses UTC automatically');
      hullConfiguration('Growth and surveillance');
      cy.get(configuration).contains('button', 'Use latest exact loaded date: 2026-01-01').click();
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', '2026-01-01 — 2026-01-01T23:30:00.000Z');
      cy.writeFile(Cypress.config('downloadsFolder') + '/analytical-hulls.json', {});
      hullExport('JSON');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-hulls.json').should((capture: any) => {
        expect(capture).to.have.property('groups');
        expect(capture.groups[0].summary.metrics.dates.dateInterpretation)
          .to.deep.equal({ policy: 'calendar-utc-v2', dateOnlyRecords: 1, assumedUtcRecords: 1 });
      });
    });
    it('matches the SNP picker to SNPs source annotations without converting distances', () => {
      hullConfiguration();
      hullConfiguration('Genetic distances');
      cy.get('#hull-distance-metric').select('TN93');
      cy.get(preview).should('contain.text', '0/6 comparable pairs');
      hullConfiguration('Genetic distances');
      cy.get('#hull-distance-metric').select('SNP');
      cy.get(preview).should('contain.text', '6/6 comparable pairs').and('contain.text', '6 pairs have source metric annotations');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', '2.5');
      hullConfiguration('Genetic distances');
      cy.get('#hull-declare-unannotated-distances').should('not.exist');
    });
    it('uses the selected metric for unannotated distances without a declaration', () => {
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.links.forEach(link => { delete link.distanceMetric; delete link._investigationDistanceMetric; });
        common.visuals.twoD.hulls.configure();
      });
      hullConfiguration();
      cy.get(preview).should('contain.text', '6/6 comparable pairs').and('contain.text', '6 use the selected metric');
      cy.get('#hull-declare-unannotated-distances').should('not.exist');
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', '2.5').and('not.contain.text', 'user-declared');
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.twoD.hulls;
        const saved = JSON.parse(JSON.stringify(hulls.state));
        expect(saved.config).not.to.have.property('unannotatedDistanceDeclaration');
        win.commonService.session.state.analyticalHulls = saved; hulls.sync(); hulls.changes.next();
      });
      hullConfiguration();
      cy.get(preview).should('contain.text', '6/6 comparable pairs');
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', '2.5');
    });
    it('validates a custom metric separately from units and preserves it through session state', () => {
      hullConfiguration();
      hullConfiguration('Genetic distances');
      cy.get(configuration).contains('.form-group', 'Genetic metric').find('select').select('custom');
      hullConfiguration('Genetic distances');
      cy.get(configuration).contains('.form-group', 'Exact metric name').find('input').type('study-metric').blur();
      cy.get(preview).should('contain.text', 'Enter units for the custom genetic metric');
      cy.get('[data-testid="hull-apply-configuration"]').should('be.disabled');
      hullConfiguration('Genetic distances');
      cy.get(configuration).contains('.form-group', 'Custom distance units').find('input').type('study differences').blur();
      cy.get('[data-testid="hull-apply-configuration"]').should('not.be.disabled').click();
      cy.window().should((win: any) => {
        const config = win.commonService.session.state.analyticalHulls.config;
        expect(config.distanceMetric).to.equal('study-metric'); expect(config.distanceUnits).to.equal('study differences');
      });
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', 'study differences');
      hullConfiguration('Genetic distances');
      cy.get(configuration).contains('.form-group', 'Genetic metric').find('select').select('TN93');
      cy.get(configuration).should('contain.text', 'Distance units: TN93 substitutions/site');
      cy.get(configuration).contains('label', 'Custom distance units').should('not.exist');
    });
    it('applies guided configuration and linked selection with 2D closed, then restores its overview', () => {
      leaveHullWorkspace();
      cy.get('[data-testid="app-view-menu-button"]').click();
      cy.get('[data-testid="app-view-menu-table"]').click();
      cy.get('.lm_tab[title="2D Network"] .lm_title').click();
      cy.get('.lm_tab[title="2D Network"] > .lm_close_tab').click({ force: true });
      cy.get('TwoDComponent').should('not.exist');
      openGroups();
      hullConfiguration();
      hullConfiguration('Counting and identity');
      cy.get(configuration).contains('.form-group', 'Counting unit').find('select').select('cases');
      hullConfiguration('Counting and identity');
      hullField('hull-entity-id-field', 'Case ID');
      cy.get('[data-testid="hull-apply-configuration"]').click();
      hullAction('Select included').click();
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', 'cases');
      cy.window().should((win: any) => {
        expect(win.commonService.session.data.nodes.filter(node => node.selected).length).to.equal(4);
      });
      // Table refreshes its row selection on activation, including with 2D closed.
      leaveHullWorkspace();
      cy.get('.lm_tab[title="Table"] .lm_title').click();
      cy.get('.table-wrapper').should('be.visible');
      cy.window().should((win: any) => {
        expect(win.commonService.visuals.tableComp.SelectedTableData.dataSelection.length).to.equal(4);
      });
      cy.get('[data-testid="app-view-menu-button"]').click();
      cy.get('[data-testid="app-view-menu-2d-network"]').click(); ready();
      openGroups();
      hullGroups();
      cy.get('[data-testid="hull-overview"]').should('contain.text', 'cases');
      hullConfiguration('Counting and identity');
      cy.get(configuration).contains('.form-group', 'Counting unit').find('select').should('have.value', 'cases');
    });
    it('uses original members for selection, collapse, expansion and scientific summaries', () => {
      hullGroups();
      cy.get('@details').should('contain.text', '4 included');
      hullGroups();
      cy.get('@details').contains('dt', 'Complete-pair median').next('dd').should('contain.text', '2.5');
      hullGroups();
      cy.get('@details').contains('dt', 'QC assessment').next('dd').should('contain.text', 'checks with findings');
      cy.window().should((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        const quality = hulls.summary(hulls.inspectedId).metrics.qc;
        expect(quality.value).to.equal(0); expect(quality.assessed).to.equal(2);
        expect(quality.status).to.equal('partial');
      });
      hullAction('Select included').click();
      leaveHullWorkspace();
      cy.window().then((win: any) => {
        const view = win.commonService.visuals.twoD;
        const snapshot = { camera: view.getRendererViewState(), positions: Object.fromEntries(
          view.hulls.groups.find(g => g.label === 'Study').includedIds.map(id => [id, view.nodePositions.get(id)])) };
        cy.wrap(snapshot).as('beforeCollapse');
      });
      hullAction('Collapse').click(); ready();
      cy.window().should((win: any) => {
        const view = win.commonService.visuals.twoD;
        expect(win.commonService.session.data.nodes.filter(n => n.selected).map(n => n._id).sort()).to.deep.equal(['A', 'B', 'C', 'D']);
        expect(renderer === 'sigma' ? view.sigmaSummary.residentNodeCount : view.cy.nodes(':visible').filter(n => !n.isParent()).length).to.equal(1);
      });
      hullGroups();
      cy.get('@details').should('contain.text', '4 included; 4 selected');
      hullGroups();
      cy.get('@details').contains('dt', 'Complete-pair median').next('dd').should('contain.text', '2.5');
      hullAction('Expand').click(); ready();
      leaveHullWorkspace();
      cy.get('@beforeCollapse').then((before: any) => cy.window().should((win: any) => {
        const view = win.commonService.visuals.twoD;
        const camera = view.getRendererViewState();
        expect(camera.centerX).to.be.closeTo(before.camera.centerX, .01);
        expect(camera.centerY).to.be.closeTo(before.camera.centerY, .01);
        Object.entries(before.positions).forEach(([id, p]: [string, any]) => {
          expect(view.nodePositions.get(id).x).to.be.closeTo(p.x, .01);
          expect(view.nodePositions.get(id).y).to.be.closeTo(p.y, .01);
        });
      }));
      leaveHullWorkspace();
      cy.get('TwoDComponent app-analytical-hull-inspector').should('not.exist');
      cy.get('[data-testid="analytical-groups-button"]').should('not.exist');
    });
    it('blocks overlapping collapse, supports comparison and explicit layout locks', () => {
      hullAction('Collapse').click(); ready();
      hullGroups();
      cy.get('[data-testid="hull-search"]').clear();
      cy.get('[data-testid="hull-search"]').should('have.value', '').type('Follow-up').should('have.value', 'Follow-up');
      cy.get(panel).contains('.group-row button', 'Follow-up').click();
      hullAction('Collapse').click();
      cy.get(panel).should('contain.text', 'overlapping group');
      hullAction(/^Compare$/).click();
      hullGroups();
      cy.get('[data-testid="hull-search"]').clear();
      cy.get('[data-testid="hull-search"]').should('have.value', '').type('Study').should('have.value', 'Study');
      cy.get(panel).contains('.group-row button', 'Study').click();
      hullAction(/^Compare$/).click();
      cy.get(panel).contains('2 in comparison').should('exist');
      cy.get(panel).find('.comparison').should(viewport => {
        const element = viewport[0];
        const columns = [...element.querySelectorAll<HTMLElement>('.compare-column')];
        expect(columns, 'both comparison groups render').to.have.length(2);
        const first = columns[0].getBoundingClientRect(), second = columns[1].getBoundingClientRect();
        expect(Math.abs(first.top - second.top), 'comparison groups line up horizontally').to.be.lessThan(1);
        expect(second.left, 'second group follows the first').to.be.at.least(first.right - 1);
        expect(element.scrollHeight, 'comparison needs no nested vertical scroll').to.be.at.most(element.clientHeight + 1);
        columns.forEach(column => expect(column.scrollHeight, 'every metric fits in its column')
          .to.be.at.most(column.clientHeight + 1));
      });
      hullAction('Lock layout').click();
      hullAction('Unlock layout').should('have.attr', 'aria-pressed', 'true').click();
      hullAction('Lock layout').should('have.attr', 'aria-pressed', 'false');
    });
    it('translates original members together when a collapsed aggregate is dragged and expanded', () => {
      let positions: Map<string, { x: number; y: number }>, delta: { x: number; y: number };
      cy.window().then((win: any) => { positions = new Map(getTwoDNodeSnapshots(win).map(n => [n.id, { x: n.x, y: n.y }])); });
      hullAction('Collapse').click(); ready();
      leaveHullWorkspace();
      cy.window().then((win: any) => {
        const aggregate = getTwoDNodeSnapshots(win).find(n => n.id.startsWith('hull-aggregate:'))!;
        if (renderer === 'cytoscape-canvas') {
          // Analytical aggregates use the hull overlay's pointer handler,
          // rather than Cytoscape's ordinary node-drag shortcut.
          const view = win.commonService.visuals.twoD;
          const host = win.document.querySelector('#cy');
          const bounds = host.getBoundingClientRect();
          const point = view.cy.getElementById(aggregate.id).renderedPosition();
          const pointer = { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
          const start = { clientX: bounds.left + point.x, clientY: bounds.top + point.y };
          const end = { clientX: start.clientX + 45, clientY: start.clientY + 30 };
          host.dispatchEvent(new win.PointerEvent('pointerdown', { ...pointer, ...start, buttons: 1 }));
          win.dispatchEvent(new win.PointerEvent('pointermove', { ...pointer, ...end, buttons: 1 }));
          win.dispatchEvent(new win.PointerEvent('pointerup', { ...pointer, ...end, buttons: 0 }));
        }
        const after = renderer === 'cytoscape-canvas'
          ? getTwoDNodeSnapshots(win).find(n => n.id === aggregate.id)!
          : dragTwoDNodeBy(win, aggregate.id, 45, 30);
        delta = { x: after.x - aggregate.x, y: after.y - aggregate.y };
        expect(Math.hypot(delta.x, delta.y)).to.be.greaterThan(0);
      });
      hullAction('Expand').click(); ready();
      cy.window().should((win: any) => getTwoDNodeSnapshots(win).forEach(n => {
        expect(n.x, n.id + ' translated x').to.be.closeTo(positions.get(n.id)!.x + delta.x, .01);
        expect(n.y, n.id + ' translated y').to.be.closeTo(positions.get(n.id)!.y + delta.y, .01);
      }));
    });
    it('gives group collapse precedence and restores the underlying distance collapse on expansion', () => {
      leaveHullWorkspace();
      cy.window().then(async (win: any) => {
        const view = win.commonService.visuals.twoD;
        view.widgets['link-sort-variable'] = 'distance';
        view.widgets['network-node-collapse-threshold'] = 0;
        view.setNodeCollapseEnabled(true, false);
        await view._rerender(false);
        expect(getTwoDNodeSnapshots(win).length).to.equal(3);
      });
      openGroups();
      hullAction('Collapse').click(); ready();
      cy.window().should((win: any) => {
        const nodes = getTwoDNodeSnapshots(win);
        expect(nodes.length).to.equal(1);
        expect(nodes[0].raw.rendererGroupAggregate).to.equal(true);
        expect(nodes[0].raw.collapsedMemberIds).to.have.members(['A', 'B', 'C', 'D']);
        expect(nodes[0].raw.internalRelationshipIds.length).to.equal(6);
      });
      hullAction('Expand').click(); ready();
      cy.window().should((win: any) => expect(getTwoDNodeSnapshots(win).length).to.equal(3));
      hullGroups();
      cy.get('@details').should('contain.text', '4 included');
      hullGroups();
      cy.get('@details').contains('dt', 'Complete-pair median').next('dd').should('contain.text', '2.5');
    });
    it('keeps layout-locked originals in place through layout modes and grouped forces', () => {
      let positions: Map<string, { x: number; y: number }>;
      cy.window().then((win: any) => { positions = new Map(getTwoDNodeSnapshots(win).map(n => [n.id, { x: n.x, y: n.y }])); });
      hullAction('Lock layout').click();
      leaveHullWorkspace();
      cy.get('[data-testid=twod-recalculate-layout-button]').click(); ready();
      openGroups();
      const unchanged = (win: any) => getTwoDNodeSnapshots(win).forEach(n => {
        expect(n.x, n.id + ' locked x').to.be.closeTo(positions.get(n.id)!.x, .01);
        expect(n.y, n.id + ' locked y').to.be.closeTo(positions.get(n.id)!.y, .01);
      });
      cy.window().should(unchanged);
      leaveHullWorkspace();
      cy.window().then(async (win: any) => {
        const view = win.commonService.visuals.twoD;
        await view.onNetworkLayoutChange('order-by-size');
        unchanged(win);
        await view.onNetworkLayoutChange('force-directed');
        unchanged(win);
        // Exercise the compatibility renderer's compound-group force path too.
        if (renderer === 'cytoscape-canvas') {
          await view.hulls.setGrouping('Category');
          win.commonService.session.style.widgets['polygons-show'] = true;
          await view.ensurePolygon(false);
          await view.gatherGroups();
          unchanged(win);
        }
        view.widgets['link-sort-variable'] = 'distance';
        view.widgets['network-node-collapse-threshold'] = 0;
        view.setNodeCollapseEnabled(true, false);
        await view._rerender(false);
        const collapsed = getTwoDNodeSnapshots(win);
        expect(collapsed.length).to.equal(3);
        positions = new Map(collapsed.map(n => [n.id, { x: n.x, y: n.y }]));
        await view.onNetworkLayoutChange('order-by-size');
        unchanged(win);
      });
      hullAction('Unlock layout').click();
    });
    it('exports scope, definitions, original IDs and unavailable assessment reasons', () => {
      const started = Date.now();
      hullExport('JSON');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-hulls.json', { timeout: 15000 }).should((capture: any) => {
        expect(new Date(capture.exportedAt).getTime()).to.be.at.least(started);
        expect(capture.version).to.equal(1);
        expect(capture.groups[0].includedIds).to.have.members(['A', 'B', 'C', 'D']);
        expect(capture.groups[0].summary.metrics.distance.value).to.equal(2.5);
        const quality = capture.groups[0].summary.metrics.qc;
        expect(quality.status).to.equal('partial');
        expect(quality.parameters.policy).to.equal('loaded-data-quality-v1');
        expect(quality.breakdown.find((row: any) => row.label === 'Unassessed distance pairs').value).to.equal(0);
        expect(quality.breakdown.find((row: any) => row.label === 'Sequence checks').status).to.equal('not-assessed');
        expect(capture.configuration.referenceDate).to.equal('');
        expect(capture.scope).to.have.property('threshold');
      });
      cy.writeFile(Cypress.config('downloadsFolder') + '/analytical-hull-members.csv', '');
      hullExport('member CSV');
      cy.readFile(Cypress.config('downloadsFolder') + '/analytical-hull-members.csv').should(text => {
        const rows = String(text).split(/\r?\n/);
        expect(rows[0]).to.contain('member_id');
        expect(rows.length).to.equal(5);
        ['A', 'B', 'C', 'D'].forEach(id => expect(text).to.contain(',' + id + ',true,true,'));
      });
    });
    it('restores standalone cohort, configuration, comparison and presentation choices from a session', () => {
      hullAction('Lock layout').click();
      hullAction(/^Compare$/).click();
      hullAction('Collapse').click(); ready();
      const name = 'analytical-hull-roundtrip-' + renderer + '-' + Date.now();
      const path = Cypress.config('downloadsFolder') + '/' + name + '.microbetrace';
      leaveHullWorkspace();
      saveSessionFromFileMenu(name);
      cy.readFile(path, 'utf8').then(text => {
        const saved = JSON.parse(String(text));
        const state = saved.session.state.analyticalHulls;
        expect(state.cohorts.length).to.equal(3);
        expect(state.collapsed.length).to.equal(1);
        expect(state.locked.length).to.equal(1);
        expect(state.compared.length).to.equal(1);
        cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
        cy.get('#fileDropRef', { timeout: 15000 }).selectFile(path, { force: true });
        waitForProcessingDialogToClear(); ready();
        cy.window().should((win: any) => {
          const restored = win.commonService.visuals.twoD.hulls;
          expect(restored.state.datasetId).to.equal(state.datasetId);
          expect(restored.state.collapsed).to.deep.equal(state.collapsed);
          expect(restored.state.locked).to.deep.equal(state.locked);
          expect(restored.state.compared).to.deep.equal(state.compared);
          expect(restored.groups.find(g => g.label === 'Study').includedIds).to.have.members(['A', 'B', 'C', 'D']);
        });
      });
    });
  });
});

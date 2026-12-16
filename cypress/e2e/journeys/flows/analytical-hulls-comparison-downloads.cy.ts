/// <reference types="cypress" />
import { hullField, hullGroups, hullResults, openHullWorkspace } from '../../../support/analytical-hulls-helpers';
import { prepareDownload } from '../../../support/download-helpers';
import { waitForProcessingDialogToClear } from '../../../support/journey-helpers';

const parseCsv: (text: string, options: { header: true; skipEmptyLines: true }) => {
  data: Record<string, string>[]; errors: unknown[];
} = require('papaparse').parse;
const panel = '[data-testid="hull-extended-comparisons"]';
const svgFile = 'analytical-groups-metadata.svg';
const quotedName = 'Left, "North"';
const picker = (label: string) => cy.get(panel).contains('label', new RegExp('^' + label)).find('select');
const display = (mode: 'tables' | 'visualizations') => cy.get('[data-testid="hull-results-' + mode + '"]')
  .click().should('have.attr', 'aria-pressed', 'true');
const population = (reference: 'remaining' | 'group') => {
  picker('Reference population').select(reference);
  if (reference === 'group') picker('Reference group').select('Right');
};
const plotSection = (index: number) => cy.get(panel).find('.plots > section').eq(index);
const selected = () => cy.window().should((win: any) =>
  expect(win.commonService.visuals.microbeTrace.hulls.selectedOriginalIds()).to.deep.equal(['D']));
const hide = (ids: string[]) => cy.window().then((win: any) => {
  const common = win.commonService;
  common.session.data.nodes.forEach((node: any) => node.visible = !ids.includes(String(node._id ?? node.id)));
  common.visuals.microbeTrace.hulls.configure();
});
function svgDownload(index: number, title: string, check: (svg: Element, metadata: any) => void): void {
  // Both populations deliberately use the same filename. Clear it before each click
  // so a previous population's download can never satisfy the next assertion.
  prepareDownload(svgFile);
  plotSection(index).find('button[aria-label="Download ' + title + ' plot as SVG"]').click();
  cy.readFile(Cypress.config('downloadsFolder') + '/' + svgFile, 'utf8').then(text => {
    const doc = new DOMParser().parseFromString(String(text), 'image/svg+xml');
    expect(doc.querySelector('parsererror'), 'well-formed downloaded SVG').to.equal(null);
    const svg = doc.documentElement, description = svg.querySelector('desc')!.textContent!;
    expect(svg.namespaceURI).to.equal('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('role')).to.equal('img'); expect(svg.getAttribute('aria-label')).to.equal(title);
    expect(svg.querySelectorAll('[role="button"], [tabindex], [data-plot-hit], [data-plot-focus]')).to.have.length(0);
    expect(description).to.contain(title);
    const metadata = JSON.parse(description.slice(description.lastIndexOf('\n') + 1));
    check(svg, metadata);
  });
}
function csvDownload(kind: 'pairs' | 'unique', check: (rows: Record<string, string>[]) => void): void {
  const file = 'analytical-groups-overlap-' + kind + '.csv'; prepareDownload(file);
  cy.get(panel).contains('button', kind === 'unique' ? /^Unique records CSV$/ : /^Overlap CSV$/).click();
  cy.readFile(Cypress.config('downloadsFolder') + '/' + file, 'utf8').then(text => {
    const parsed = parseCsv(String(text), { header: true, skipEmptyLines: true });
    expect(parsed.errors).to.deep.equal([]); check(parsed.data);
  });
}
function scope(svg: Element, metadata: any, label: string, ids: string[], groupId: string): void {
  expect(svg.querySelector('text[y="43"]')!.textContent).to.equal(label + ' · ' + ids.length + ' included original records');
  expect(metadata).to.include({ analysis: 'reference', group: label, groupId, includedOriginalRecords: ids.length,
    populationUnit: 'included original records' });
  expect(metadata.configuration).to.include({ unit: 'cases' }); expect(metadata.configuration.idFields.cases).to.equal('Case ID');
  expect(metadata.revision).to.be.a('string').and.not.equal(''); expect(metadata.scope).to.be.an('object');
}
function csvContext(row: Record<string, string>, ids: string[], populationSize: number): void {
  expect(row).to.include({ unit: 'original records', total: String(populationSize), export_scope: 'table' });
  const context = JSON.parse(row.context);
  expect(context).to.include({ analysis: 'overlaps', populationUnit: 'included original records' });
  expect(context.comparedGroups).to.deep.equal(ids); expect(context.configuration.unit).to.equal('cases');
  expect(context.configuration.idFields.cases).to.equal('Case ID'); expect(context.scope).to.be.an('object');
  expect(context.revision).to.be.a('string').and.not.equal(''); expect(Date.parse(row.captured_at)).to.be.finite;
}

(['sigma', 'cytoscape-canvas'] as const).forEach(renderer => {
  describe('Analytical Groups comparison downloads — ' + renderer, () => {
    let ids: string[];
    beforeEach(() => {
      cy.visit('/?renderer=' + renderer + '&skipEula=1&skipDemoSession=1');
      cy.loadFiles([{ name: 'Analytical_Hull_Nodes.csv', datatype: 'node', field1: 'id' }]);
      cy.get('#launch').should('not.be.disabled').click(); waitForProcessingDialogToClear();
      openHullWorkspace(); hullGroups(); cy.get('#hull-group-by').select('Category');
      cy.get('.lm_tab[title="2D Network"] .lm_close_tab').click();
      cy.window().then((win: any) => {
        const common = win.commonService, hulls = common.visuals.microbeTrace.hulls;
        common.session.data.nodes.forEach((node: any) => node.Measure = ({ A: -4, B: 0, C: 4, D: 8 } as any)[node._id ?? node.id]);
        common.session.data.nodeFields.push('Measure');
        hulls.state.config.unit = 'cases'; hulls.state.config.idFields.cases = 'Case ID';
        const definitions: [string, string[]][] = [['Left', ['A', 'B', 'C']], ['Right', ['B', 'C']], ['Third', ['C']]];
        ids = definitions.map(([name, members]) => hulls.localCohortGroupId(hulls.createLocalCohort(name, members)));
        hulls.state.compared = [...ids]; hulls.configure(); hulls.selectRecords(['D']);
        expect(hulls.context.includedIds.size).to.equal(4);
      });
      hullResults(); cy.get('#hull-results-scope').select('comparison'); cy.get('#hull-comparison-analysis').select('reference');
      hullField('hull-comparison-metadata-field', 'Location'); cy.get('#hull-comparison-metadata-kind').select('categorical');
      display('visualizations');
    });

    it('downloads categorical SVGs with each population caption, exact scope and record denominators, including an empty remainder', () => {
      (['remaining', 'group'] as const).forEach(reference => {
        population(reference);
        [0, 1].forEach(index => svgDownload(index, 'Location composition', (svg, metadata) => {
          const referenceIds = reference === 'remaining' ? ['D'] : ['B', 'C'];
          scope(svg, metadata, index ? reference === 'remaining' ? 'Remaining included records' : 'Right' : 'Left',
            index ? referenceIds : ['A', 'B', 'C'], index ? reference === 'group' ? ids[1] : '' : ids[0]);
          expect(metadata).to.include({ referenceMode: reference, metadataField: 'Location', metadataKind: 'categorical' });
          expect(metadata.targetOriginalIds).to.deep.equal(['A', 'B', 'C']); expect(metadata.referenceOriginalIds).to.deep.equal(referenceIds);
          expect(metadata.axisMaximum).to.equal(2); if (index) expect(metadata.population).to.equal('reference');
          expect([...svg.querySelectorAll('.row-label title')].map(item => item.textContent)).to.deep.equal(['X', 'Y']);
          expect([...svg.querySelectorAll('.bar-value')].map(item => Number(item.getAttribute('width'))))
            .to.deep.equal(index ? reference === 'remaining' ? [0, 182.5] : [182.5, 182.5] : [365, 182.5]);
        }));
      });
      let allId: string;
      cy.window().then((win: any) => {
        const hulls = win.commonService.visuals.microbeTrace.hulls;
        allId = hulls.groups.find((group: any) => group.source === 'metadata' && group.label === 'G').id;
        hulls.toggleCompare(allId);
      });
      picker('Target group').select('G'); population('remaining');
      cy.get(panel).should('contain.text', '4 target / 0 reference originals');
      plotSection(1).find('svg, button[aria-label$="plot as SVG"]').should('not.exist');
      svgDownload(0, 'Location composition', (svg, metadata) => {
        scope(svg, metadata, 'G', ['A', 'B', 'C', 'D'], allId); expect(metadata.referenceOriginalIds).to.deep.equal([]);
      }); selected();
    });

    it('downloads numeric SVGs with distinct population captions, quartiles and shared axes for either reference', () => {
      hullField('hull-comparison-metadata-field', 'Measure'); cy.get('#hull-comparison-metadata-kind').select('numeric');
      (['remaining', 'group'] as const).forEach(reference => {
        population(reference);
        [0, 1].forEach(index => svgDownload(index, 'Measure distribution', (svg, metadata) => {
          const referenceIds = reference === 'remaining' ? ['D'] : ['B', 'C'], maximum = reference === 'remaining' ? 8 : 4;
          scope(svg, metadata, index ? reference === 'remaining' ? 'Remaining included records' : 'Right' : 'Left',
            index ? referenceIds : ['A', 'B', 'C'], index ? reference === 'group' ? ids[1] : '' : ids[0]);
          expect(metadata).to.include({ referenceMode: reference, metadataField: 'Measure', metadataKind: 'numeric', axisMaximum: maximum });
          expect(metadata.targetOriginalIds).to.deep.equal(['A', 'B', 'C']); expect(metadata.referenceOriginalIds).to.deep.equal(referenceIds);
          expect([...svg.querySelectorAll('text[y="143"]')].map(item => item.textContent)).to.deep.equal(['-4', String(maximum)]);
          const median = index ? reference === 'remaining' ? 8 : 2 : 0;
          const quartiles = index ? reference === 'remaining' ? [8, 8] : [1, 3] : [-2, 2];
          const range = svg.querySelector('[data-box-range]')!;
          expect(Number(range.getAttribute('x'))).to.be.closeTo(60 + 550 * (quartiles[0] + 4) / (maximum + 4), 1e-8);
          expect(Number(range.getAttribute('width'))).to.be.closeTo(550 * (quartiles[1] - quartiles[0]) / (maximum + 4), 1e-8);
          expect(svg.querySelector('text[y="174"]')!.textContent).to.equal('Median: ' + median);
          expect(Number(svg.querySelector('[data-box-median]')!.getAttribute('x1'))).to.be.closeTo(60 + 550 * (median + 4) / (maximum + 4), 1e-8);
          expect(svg.querySelector('g[role="img"]')!.getAttribute('aria-label')).to.contain('Median: ' + median);
        }));
      }); selected();
    });

    it('downloads only the visible category page with filtered original-record captions and percentage scale', () => {
      cy.window().then((win: any) => {
        const common = win.commonService;
        common.session.data.nodes.forEach((node: any) => node.Many = Array.from({ length: 25 }, (_, i) => 'Category ' + String(i + 1).padStart(2, '0')));
        common.session.data.nodeFields.push('Many'); common.visuals.microbeTrace.hulls.configure();
      });
      hide(['C']); hullField('hull-comparison-metadata-field', 'Many'); cy.get('#hull-comparison-values').select('percentages');
      (['remaining', 'group'] as const).forEach(reference => {
        population(reference); cy.get(panel).contains('button', /^Next rows$/).click();
        cy.get(panel).find('nav[aria-label="Additional comparison pages"]').should('contain.text', 'Page 2 of 3');
        [0, 1].forEach(index => svgDownload(index, 'Many composition', (svg, metadata) => {
          scope(svg, metadata, index ? reference === 'remaining' ? 'Remaining included records' : 'Right' : 'Left',
            index ? reference === 'remaining' ? ['D'] : ['B'] : ['A', 'B'], index ? reference === 'group' ? ids[1] : '' : ids[0]);
          expect(metadata).to.include({ referenceMode: reference, chartCategoryPage: 2, valueMode: 'percentages', axisMaximum: 100 });
          expect(metadata.targetOriginalIds).to.deep.equal(['A', 'B']); expect(metadata.referenceOriginalIds).to.deep.equal(reference === 'remaining' ? ['D'] : ['B']);
          expect([...svg.querySelectorAll('.row-label title')].map(item => item.textContent))
            .to.deep.equal(Array.from({ length: 12 }, (_, i) => 'Category ' + (i + 13)));
          expect([...svg.querySelectorAll('.bar-value')].map(item => Number(item.getAttribute('width')))).to.deep.equal(Array(12).fill(365));
        }));
      }); selected();
    });

    (['tables', 'visualizations'] as const).forEach(mode => {
      const prepareOverlaps = () => {
        cy.window().then((win: any) => {
          const hulls = win.commonService.visuals.microbeTrace.hulls;
          hulls.state.cohorts.find((cohort: any) => cohort.name === 'Left').name = quotedName;
          hulls.state.cohorts.find((cohort: any) => cohort.name === 'Right').nodeIds = ['B', 'D']; hulls.configure();
        });
        cy.get('#hull-comparison-analysis').select('overlaps'); display(mode);
        cy.get('#hull-results-search').type('Right');
        cy.get(mode === 'tables' ? '[data-testid="hull-results-overview"] tbody tr' : '[data-testid="hull-result-sizes"] svg .row-label')
          .should('have.length', 1).and('contain.text', 'Right');
      };

      it('downloads every unique-record row with CSV quoting, zero counts and filtered or empty denominators — ' + mode, () => {
        prepareOverlaps();
        const check = (members: string[][], total: number) => (rows: Record<string, string>[]) => {
          expect(rows).to.have.length(3);
          rows.forEach((row, index) => {
            csvContext(row, ids, total);
            expect(row).to.include({ label: [quotedName, 'Right', 'Third'][index], count: String(members[index].length),
              union_count: String(total), intersection_type: 'exact combination', jaccard_percentage: '' });
            expect(JSON.parse(row.included_group_ids)).to.deep.equal([ids[index]]);
            expect(JSON.parse(row.excluded_group_ids)).to.deep.equal(ids.filter((_, other) => other !== index));
            expect(JSON.parse(row.original_ids)).to.deep.equal(members[index]);
            if (total) {
              expect(row.percentage).not.to.equal(''); expect(Number(row.percentage)).to.be.closeTo(100 * members[index].length / total, 1e-9);
              if (!members[index].length) expect(row.result).to.equal('0%');
            }
            else expect(row).to.include({ percentage: '', result: 'Unavailable' });
          });
        };
        csvDownload('unique', check([['A'], ['D'], []], 4));
        picker('Overlap analysis').select('combinations'); csvDownload('unique', check([['A'], ['D'], []], 4));
        hide(['A']); cy.get(panel).should('contain.text', '3 included originals.');
        csvDownload('unique', check([[], ['D'], []], 3));
        hide(['A', 'B', 'C', 'D']); cy.get(panel).should('contain.text', '0 included originals.');
        csvDownload('unique', check([[], [], []], 0)); selected();
      });

      it('downloads inclusive pairwise rows with exact memberships, unions, Jaccard shares and empty-group coverage — ' + mode, () => {
        prepareOverlaps();
        const pairs = [[0], [0, 1], [0, 2], [1], [1, 2], [2]];
        const check = (members: string[][], unions: number[], total: number) => (rows: Record<string, string>[]) => {
          expect(rows).to.have.length(6);
          rows.forEach((row, index) => {
            csvContext(row, ids, total);
            expect(row).to.include({ label: pairs[index].map(i => [quotedName, 'Right', 'Third'][i]).join(' ∩ '),
              count: String(members[index].length), union_count: String(unions[index]), intersection_type: 'pairwise inclusive' });
            expect(JSON.parse(row.included_group_ids)).to.deep.equal(pairs[index].map(i => ids[i]));
            expect(JSON.parse(row.excluded_group_ids)).to.deep.equal([]); expect(JSON.parse(row.original_ids)).to.deep.equal(members[index]);
            expect(row.percentage).not.to.equal(''); expect(Number(row.percentage)).to.be.closeTo(100 * members[index].length / total, 1e-9);
            if (unions[index]) {
              expect(row.jaccard_percentage).not.to.equal(''); expect(Number(row.jaccard_percentage)).to.be.closeTo(100 * members[index].length / unions[index], 1e-9);
            }
            else expect(row.jaccard_percentage).to.equal('');
          });
        };
        csvDownload('pairs', check([['A', 'B', 'C'], ['B'], ['C'], ['B', 'D'], [], ['C']], [3, 4, 3, 2, 3, 1], 4));
        hide(['C']); cy.get(panel).should('contain.text', '3 included originals.');
        csvDownload('pairs', check([['A', 'B'], ['B'], [], ['B', 'D'], [], []], [2, 3, 2, 2, 2, 0], 3)); selected();
      });
    });
  });
});

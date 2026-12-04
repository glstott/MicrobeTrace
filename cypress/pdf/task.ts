/// <reference types="cypress" />
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

export type PdfReportExpectations = {
  title: string; language: 'en'; figureCount: number;
  text: string[]; literals: string[]; headings: string[];
};

export function registerPdfTasks(on: Cypress.PluginEvents, config: Cypress.PluginConfigOptions): void {
  on('task', {
    'pdf:validateReport'({ filePath, expected }: { filePath: string; expected: PdfReportExpectations }) {
      const downloads = fs.realpathSync(path.resolve(config.projectRoot, config.downloadsFolder));
      const pdf = fs.realpathSync(path.resolve(config.projectRoot, filePath));
      const relative = path.relative(downloads, pdf);
      if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative) || path.extname(pdf) !== '.pdf') {
        throw new Error('PDF validation accepts only downloaded PDF artifacts.');
      }
      const output = `${pdf}.validation.json`, expectedFile = `${pdf}.expected.json`;
      fs.writeFileSync(expectedFile, JSON.stringify(expected, null, 2));
      const python = process.env.PDF_VALIDATION_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
      const command = spawnSync(python, [path.join(config.projectRoot, 'scripts/pdf-validation/validate_report.py'), pdf,
        '--expected', expectedFile, '--output', output], {
        cwd: config.projectRoot, encoding: 'utf8', timeout: 180000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, windowsHide: true,
      });
      fs.writeFileSync(`${pdf}.validation.log`, `${command.stdout || ''}\n${command.stderr || ''}\n${command.error?.message || ''}`);
      if (command.error || command.status !== 0) throw new Error(`Downloaded PDF validation failed. Inspect ${output} and ${pdf}.validation.log. Install prerequisites if unavailable; checks cannot be skipped.`);
      const result = JSON.parse(fs.readFileSync(output, 'utf8'));
      if (result.passed !== true || result.structure?.passed !== true || result.verapdf?.passed !== true) {
        throw new Error(`Downloaded PDF validation did not pass both validators: ${output}`);
      }
      return { passed: true, pages: result.structure.pages, tags: result.structure.tags,
        pdfUaRules: result.verapdf.passedRules, sha256: result.sha256, reportPath: output };
    },
  });
}

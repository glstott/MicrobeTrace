import type { PluginConfigOptions, PluginEvents } from 'cypress';
import fs from 'node:fs';
import path from 'node:path';

export function registerDownloadTasks(on: PluginEvents, config: PluginConfigOptions): void {
  on('task', {
    'download:clear'(fileName: string) {
      // Only remove a named download within this run's configured directory.
      if (!fileName || fileName !== path.basename(fileName) || fileName.includes('\\') || fileName === '.' || fileName === '..') {
        throw new Error('Expected a download filename without a directory.');
      }
      fs.rmSync(path.join(config.downloadsFolder, fileName), { force: true });
      return null;
    },
  });
}

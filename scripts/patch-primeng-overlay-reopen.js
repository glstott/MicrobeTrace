const fs = require('node:fs');
const path = require('node:path');

// PrimeNG 22.1.1 can finish a previous leave animation after a Select has
// reopened. Its cleanup then hides the new opening and removes its listeners.
// Keep the shared overlay alive when visibility has changed back to true.
const original = `    onOverlayAfterLeave(event) {
        this.hide(this.overlayEl(), true);`;
const replacement = `    onOverlayAfterLeave(event) {
        // A previous close must not dismiss a subsequently reopened overlay.
        if (this.visible()) {
            return;
        }
        this.hide(this.overlayEl(), true);`;

function patchOverlaySource(source) {
  if (source.includes(replacement)) return source;
  if (source.split(original).length !== 2) {
    throw new Error('PrimeNG overlay lifecycle changed; review the rapid-reopen compatibility patch.');
  }
  return source.replace(original, replacement);
}

if (require.main === module) {
  const target = path.join(__dirname, '..', 'node_modules', 'primeng', 'fesm2022', 'primeng-overlay.mjs');
  const source = fs.readFileSync(target, 'utf8');
  const patched = patchOverlaySource(source);
  if (patched !== source) fs.writeFileSync(target, patched, 'utf8');
  console.log('Applied PrimeNG overlay rapid-reopen compatibility patch.');
}

module.exports = { patchOverlaySource };

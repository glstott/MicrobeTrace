const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { patchOverlaySource } = require('./patch-primeng-overlay-reopen');

// Exercise the installed lifecycle callback, including the original cleanup,
// so the compatibility check also detects upstream changes on reinstall.
const installed = fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'primeng', 'fesm2022', 'primeng-overlay.mjs'), 'utf8');
const original = installed.replace(/        \/\/ A previous close must not dismiss a subsequently reopened overlay\.\n        if \(this\.visible\(\)\) {\n            return;\n        }\n/, '');

function lifecycle(source, visible) {
  const method = source.match(/    onOverlayAfterLeave\(event\) {[\s\S]*?\n    }/)[0];
  const calls = [];
  const overlay = { visible: () => visible, overlayEl: () => 'current-overlay',
    hide: () => calls.push('hide'), container: { set: () => calls.push('container') },
    unbindListeners: () => calls.push('listeners'), appendOverlay: () => calls.push('append'),
    modalVisible: { set: () => calls.push('modal') }, cd: { markForCheck: () => calls.push('change') },
    handleEvents: name => calls.push(name) };
  const callback = vm.runInNewContext(`({ ${method} }).onOverlayAfterLeave`, {
    ZIndexUtils: { clear: () => calls.push('z-index') },
  });
  callback.call(overlay, { element: 'previous-close' });
  return calls;
}

test('a stale leave callback preserves a reopened overlay and its listeners', () => {
  assert.ok(lifecycle(original, true).includes('hide'), 'unpatched runtime reproduces dismissal');
  assert.deepEqual(lifecycle(patchOverlaySource(original), true), []);
});

test('a completed close still cleans up and emits its normal lifecycle event', () => {
  const expected = ['hide', 'container', 'listeners', 'append', 'z-index', 'modal', 'change', 'onAfterLeave'];
  assert.deepEqual(lifecycle(patchOverlaySource(original), false), expected);
});

test('the compatibility patch is idempotent and rejects an unknown runtime', () => {
  const patched = patchOverlaySource(original);
  assert.equal(patchOverlaySource(patched), patched);
  assert.throws(() => patchOverlaySource('changed upstream'), /review the rapid-reopen/);
});

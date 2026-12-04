const { test } = require('node:test');
const assert = require('node:assert/strict');
const { selectCypressBrowser } = require('./cypress-browser-selection');
const browsers = '1. Chrome\n  - Name: chrome\n2. Edge\n  - Name: edge';

test('automatic and Chrome selections prefer installed Chrome', () => {
  assert.equal(selectCypressBrowser(browsers), 'chrome');
  assert.equal(selectCypressBrowser(browsers, 'chrome'), 'chrome');
});
test('missing Chrome falls back to Electron rather than reporting a test failure', () => {
  assert.equal(selectCypressBrowser('Name: edge'), 'electron');
  assert.equal(selectCypressBrowser('', 'chrome'), 'electron');
});
test('explicit Edge coverage runs Edge and never silently substitutes another browser', () => {
  assert.equal(selectCypressBrowser(browsers, 'edge'), 'edge');
  assert.throws(() => selectCypressBrowser('Name: chrome', 'edge'), /preflight did not find Edge/);
});
test('explicit Electron and invalid selections are handled predictably', () => {
  assert.equal(selectCypressBrowser(browsers, 'electron'), 'electron');
  assert.throws(() => selectCypressBrowser(browsers, 'typo'), /Unknown/);
});

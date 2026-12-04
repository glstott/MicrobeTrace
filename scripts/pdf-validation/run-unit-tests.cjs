const { spawnSync } = require('node:child_process');
const python = process.env.PDF_VALIDATION_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const result = spawnSync(python, ['-m', 'unittest', 'discover', '-s', __dirname, '-p', 'test_*.py', '-v'], {
  stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, windowsHide: true,
});
if (result.error) console.error(`Cannot run PDF-validator unit checks: ${result.error.message}`);
process.exitCode = result.status ?? 1;

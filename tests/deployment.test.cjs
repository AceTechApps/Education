const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');

test('GitHub Pages export serves all four real pages and assets without development files', t => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'qarah-export-test-'));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const pages = ['index.html', 'student.html', 'educator.html', 'admin.html', 'manus-routes.json'];
  for (const file of pages) fs.copyFileSync(path.join(ROOT, file), path.join(workspace, file));
  fs.cpSync(path.join(ROOT, 'assets'), path.join(workspace, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(workspace, '.env'), 'PRIVATE_TEST_FIXTURE=not-for-export\n');
  fs.writeFileSync(path.join(workspace, 'package.json'), '{}\n');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { cwd: workspace });
  const output = path.join(workspace, 'dist');
  assert.deepEqual(fs.readdirSync(output).sort(), ['.nojekyll', 'assets', ...pages].sort());
  assert.equal(fs.readFileSync(path.join(output, '.nojekyll'), 'utf8'), '');
  for (const file of pages) {
    assert.deepEqual(fs.readFileSync(path.join(output, file)), fs.readFileSync(path.join(ROOT, file)));
  }
  for (const file of ['state.js', 'styles.css', 'fonts.css', 'logo.jpg', 'qarah-roundabout.png']) {
    assert.deepEqual(fs.readFileSync(path.join(output, 'assets', file)), fs.readFileSync(path.join(ROOT, 'assets', file)));
  }
  const routes = JSON.parse(fs.readFileSync(path.join(output, 'manus-routes.json'), 'utf8')).routes;
  assert.equal(routes.length, 12);
  assert.ok(routes.some(route => route.path === '/student.html#recorded'));
  for (const page of pages.filter(file => file.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(output, page), 'utf8');
    assert.ok(html.includes('dir="rtl"'));
    assert.ok(!/(?:src|href)="\/(?!\/)/.test(html), 'Page and asset URLs must retain the GitHub Pages project prefix');
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');

test('home role cards use distinct inline icons instead of letter badges and preserve Arabic role links', t => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const headings = { student: 'حساب الطالب / المتعلم', educator: 'حساب المربي / المعلم', admin: 'لوحة الإدارة (Admin)' };
  const paths = [];
  for (const [role, heading] of Object.entries(headings)) {
    const card = doc.querySelector(`a[href="${role}.html"]`);
    assert.ok(card);
    assert.equal(card.querySelector('h3').textContent, heading);
    const icon = card.querySelector(`svg[data-role-icon="${role}"]`);
    assert.ok(icon);
    assert.equal(icon.getAttribute('aria-hidden'), 'true');
    assert.equal(icon.getAttribute('focusable'), 'false');
    assert.equal(icon.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(icon.getAttribute('width'), '28');
    assert.equal(icon.getAttribute('height'), '28');
    assert.equal(icon.getAttribute('stroke'), 'currentColor');
    assert.ok(icon.querySelectorAll('path').length >= 2);
    assert.equal(icon.parentElement.textContent.trim(), '', 'Old standalone Arabic letter badge must be removed');
    assert.ok(icon.parentElement.classList.contains('w-12'));
    assert.ok(!icon.querySelector('image, script, foreignObject'));
    paths.push([...icon.querySelectorAll('path')].map(p => p.getAttribute('d')).join(' '));
  }
  assert.equal(doc.querySelectorAll('[data-role-icon]').length, 3);
  assert.equal(new Set(paths).size, 3);
});

test('the distributed Lucide icons include their source and ISC permission notice', () => {
  const license = fs.readFileSync(path.join(root, 'assets/lucide-license.txt'), 'utf8');
  assert.match(license, /Copyright \(c\) 2026 Lucide Icons and Contributors/);
  assert.match(license, /Permission to use, copy, modify, and\/or distribute/);
  assert.match(license, /https:\/\/github.com\/lucide-icons\/lucide/);
});

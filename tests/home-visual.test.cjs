const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
test('home displays the supplied Qarah artwork without cropping and preserves role access', () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  const doc = dom.window.document;
  const image = doc.querySelector('#qarah-hero img');
  assert.ok(image, 'Qarah artwork is visible in the home hero');
  assert.equal(image.getAttribute('src'), 'assets/qarah-roundabout.png');
  assert.equal(image.width, 1448);
  assert.equal(image.height, 1086);
  assert.ok(image.alt.length > 20);
  assert.ok(image.classList.contains('h-auto'));
  assert.ok(!image.classList.contains('object-cover'));
  assert.equal(image.getAttribute('loading'), 'eager');
  assert.ok(fs.statSync(path.join(root, image.getAttribute('src'))).size > 0);
  assert.ok(doc.querySelector('#role-selection'));
  assert.equal(doc.querySelector('#qarah-hero a').getAttribute('href'), '#role-selection');
  for (const role of ['student', 'educator', 'admin']) assert.ok(doc.querySelector(`a[href="${role}.html"]`));
  dom.window.close();
});

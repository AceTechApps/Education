'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'qarah_channels_v1';
const PAGES = ['index', 'student', 'educator', 'admin'];
const SECTIONS = {
  student: ['channels', 'favorites', 'live'],
  educator: ['profile', 'live', 'upload'],
  admin: ['moderation', 'channels', 'oversight'],
};
const plain = value => JSON.parse(JSON.stringify(value));

// Every test owns its map. No browser profile, filesystem state, or production
// storage is used. Sharing a map models same-origin pages; storage events are
// dispatched explicitly because a native browser does not emit them on the writer.
function storageFor(map) {
  return {
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(key) { return map.get(String(key)) ?? null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
  };
}

function openPage(t, page, { map = new Map(), hash = '', storage } = {}) {
  const alerts = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, `${page}.html`), 'utf8'), {
    runScripts: 'outside-only',
    url: `https://academy.test/${page}.html${hash}`,
    virtualConsole,
  });
  t.after(() => {
    dom.window.close();
    assert.deepEqual(errors.map(error => error.message), [], `${page}: unexpected JSDOM script errors`);
  });
  const w = dom.window;
  Object.defineProperty(w, 'localStorage', {
    configurable: true,
    value: storage || storageFor(map),
  });
  w.alert = message => alerts.push(String(message));
  // The outside-only fixture never downloads or automatically runs resources.
  // Execute the shared source first, then the actual inline scripts in DOM order.
  w.eval(fs.readFileSync(path.join(ROOT, 'assets/state.js'), 'utf8'));
  for (const script of w.document.querySelectorAll('script:not([src])')) w.eval(script.textContent);
  return { dom, w, map, alerts, errors };
}

function el(page, id) {
  const element = page.w.document.getElementById(id);
  assert.ok(element, `Expected #${id}`);
  return element;
}
function state(page) { return plain(page.w.loadState()); }
function stored(page) { return JSON.parse(page.map.get(KEY)); }
function input(page, id, value) {
  const element = el(page, id);
  element.value = value;
  element.dispatchEvent(new page.w.Event('input', { bubbles: true }));
  return element;
}
function handler(page, element, attribute = 'onclick') {
  const source = element.getAttribute(attribute);
  assert.ok(source, `Expected ${attribute} on control`);
  page.w.eval(source);
}
function select(page, id, value) {
  const element = el(page, id);
  element.value = value;
  assert.equal(element.value, value, `Expected ${value} option in #${id}`);
  handler(page, element, 'onchange');
}
function submit(page, functionName, inputId) {
  const form = el(page, inputId).form;
  assert.ok(form, `Expected form containing #${inputId}`);
  const event = new page.w.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  page.w[functionName](event);
  assert.equal(event.defaultPrevented, true);
}
function notify(page, source, key = KEY) {
  page.w.dispatchEvent(new page.w.StorageEvent('storage', {
    key,
    newValue: page.map.get(KEY) ?? null,
    url: source ? source.w.location.href : 'https://academy.test/student.html',
  }));
}
function channelCard(page, id) {
  const channel = state(page).channels.find(channel => channel.id === id);
  assert.ok(channel, `Expected channel ${id}`);
  const card = [...el(page, 'channelsGrid').children].find(child => child.querySelector('h3')?.textContent === channel.name);
  assert.ok(card, `Expected visible card for ${id}`);
  return card;
}
function counts(page, id) {
  const values = [...channelCard(page, id).querySelectorAll('strong')].map(node => Number(node.textContent));
  assert.equal(values.length, 2, 'Channel card should expose approved and registration counts');
  return { approved: values[0], registered: values[1] };
}
function channelButton(page, id, functionName, type) {
  const button = [...channelCard(page, id).querySelectorAll('button[onclick]')].find(button => {
    const source = button.getAttribute('onclick');
    return source.startsWith(`${functionName}(`) && (!type || source.includes(`'${type}'`));
  });
  assert.ok(button, `Expected ${functionName} ${type || ''} control`);
  return button;
}
function createChannel(page, overrides = {}) {
  const values = { chName: 'قناة العلوم الجديدة', chSubject: 'العلوم الجديدة', chEducator: 'مربي العلوم', chExp: '7 سنوات خبرة', ...overrides };
  for (const [id, value] of Object.entries(values)) input(page, id, value);
  submit(page, 'createChannel', 'chName');
}
function submitVideo(page, title = 'درس مسجل جديد', duration = '15 د') {
  input(page, 'vidTitle', title);
  input(page, 'vidDuration', duration);
  submit(page, 'submitVideo', 'vidTitle');
}
function assertSection(page, role, active) {
  for (const section of SECTIONS[role]) {
    assert.equal(el(page, `page-${section}`).classList.contains('hidden'), section !== active, `${role}: visibility of ${section}`);
  }
  assert.equal(page.w.location.hash, `#${active}`);
}
function assertNoInjectedMarkup(root) {
  assert.equal(root.querySelector('img, script, iframe, svg, [onerror], [onload]'), null, 'User text must not create executable markup');
}

// Navigation, directionality, assets and demo boundary.
test('home presents the three real role links and a nonempty review footer', t => {
  const page = openPage(t, 'index');
  const links = [...page.w.document.querySelectorAll('main a[href$=".html"]')];
  assert.deepEqual(links.map(link => link.getAttribute('href')).sort(), ['admin.html', 'educator.html', 'student.html']);
  for (const link of links) assert.ok(link.textContent.trim());
  assert.ok(page.w.document.querySelector('footer')?.textContent.trim());
});
for (const name of PAGES) {
  test(`${name}: Arabic RTL, local existing assets, and visible demo context`, t => {
    const page = openPage(t, name);
    const document = page.w.document;
    assert.equal(document.documentElement.lang, 'ar');
    assert.equal(document.documentElement.dir, 'rtl');
    const references = [...document.querySelectorAll('link[href], script[src], img[src]')];
    assert.ok(references.some(node => node.getAttribute('href') === 'assets/styles.css'));
    assert.ok(references.some(node => node.getAttribute('src') === 'assets/logo.jpg'));
    for (const node of references) {
      const reference = node.getAttribute('href') || node.getAttribute('src');
      assert.ok(reference.startsWith('assets/'), `Expected bundled asset: ${reference}`);
      const resolved = new URL(reference, page.w.location.href);
      assert.equal(resolved.origin, 'https://academy.test');
      assert.ok(fs.statSync(path.join(ROOT, resolved.pathname)).isFile(), `Missing local asset ${reference}`);
    }
    assert.ok(document.querySelector('[role="note"]')?.textContent.trim());
    assert.equal(document.querySelector('script[src*="cdn"], link[href*="cdn"]'), null);
    if (name !== 'index') assert.ok(document.querySelector('a[href="index.html"]'));
  });
}

for (const type of ['channels', 'subjects', 'educators']) {
  test(`student favorites: ${type} toggle persists and updates the visible favorites`, t => {
    const page = openPage(t, 'student');
    const channel = state(page).channels.find(channel => channel.id === 'ch-math');
    const value = { channels: channel.id, subjects: channel.subject, educators: channel.educatorId }[type];
    const container = { channels: 'favChannels', subjects: 'favSubjects', educators: 'favEducators' }[type];
    const visibleText = { channels: channel.name, subjects: channel.subject, educators: channel.educatorName }[type];
    const before = state(page);
    const beforeClass = channelButton(page, channel.id, 'toggleFav', type).className;
    handler(page, channelButton(page, channel.id, 'toggleFav', type));
    assert.ok(stored(page).favorites[type].includes(value));
    assert.ok(el(page, container).textContent.includes(visibleText));
    assert.notEqual(channelButton(page, channel.id, 'toggleFav', type).className, beforeClass);
    handler(page, channelButton(page, channel.id, 'toggleFav', type));
    assert.deepEqual(state(page), before);
    assert.ok(!el(page, container).textContent.includes(visibleText));
  });
}

test('following toggles persist with immediate button feedback and survive a second student page', t => {
  const page = openPage(t, 'student');
  const before = state(page);
  const buttonBefore = channelButton(page, 'ch-math', 'toggleFollow').textContent;
  handler(page, channelButton(page, 'ch-math', 'toggleFollow'));
  assert.ok(stored(page).followedChannels.includes('ch-math'));
  assert.notEqual(channelButton(page, 'ch-math', 'toggleFollow').textContent, buttonBefore);
  const reopened = openPage(t, 'student', { map: page.map });
  assert.ok(state(reopened).followedChannels.includes('ch-math'));
  assert.equal(channelButton(reopened, 'ch-math', 'toggleFollow').textContent, channelButton(page, 'ch-math', 'toggleFollow').textContent);
  handler(reopened, channelButton(reopened, 'ch-math', 'toggleFollow'));
  assert.deepEqual(state(reopened), before);
});

test('registration changes only the selected channel count and visible controls', t => {
  const page = openPage(t, 'student');
  const before = state(page);
  const channel = before.channels.find(channel => channel.id === 'ch-math');
  const buttonBefore = channelButton(page, channel.id, 'toggleEnrollLive').textContent;
  handler(page, channelButton(page, channel.id, 'toggleEnrollLive'));
  const after = stored(page);
  assert.ok(after.enrolledLive.includes(channel.id));
  assert.equal(after.channels.find(item => item.id === channel.id).registeredCount, channel.registeredCount + 1);
  assert.equal(counts(page, channel.id).registered, channel.registeredCount + 1);
  assert.notEqual(channelButton(page, channel.id, 'toggleEnrollLive').textContent, buttonBefore);
  assert.deepEqual(after.channels.filter(item => item.id !== channel.id), before.channels.filter(item => item.id !== channel.id));
  handler(page, channelButton(page, channel.id, 'toggleEnrollLive'));
  assert.deepEqual(state(page), before);
});

test('repeated registration, follow and favorite pairs do not drift or duplicate entries', t => {
  const page = openPage(t, 'student');
  const before = state(page);
  for (let cycle = 0; cycle < 12; cycle++) {
    for (const id of ['ch-ai', 'ch-math']) {
      page.w.toggleEnrollLive(id);
      assert.equal(state(page).enrolledLive.filter(value => value === id).length <= 1, true);
      assert.ok(state(page).channels.every(channel => channel.registeredCount >= 0));
      page.w.toggleEnrollLive(id);
      page.w.toggleFollow(id); page.w.toggleFollow(id);
      page.w.toggleFav('channels', id); page.w.toggleFav('channels', id);
    }
    assert.deepEqual(state(page), before, `State drift after toggle cycle ${cycle}`);
  }
  page.w.renderAll();
  for (const channel of before.channels) assert.equal(counts(page, channel.id).registered, channel.registeredCount);
});

test('unregistering a zero-count channel never creates a negative count', t => {
  const page = openPage(t, 'student');
  const initial = state(page);
  initial.channels.find(channel => channel.id === 'ch-ai').registeredCount = 0;
  page.w.saveState(initial);
  page.w.toggleEnrollLive('ch-ai');
  assert.equal(state(page).channels.find(channel => channel.id === 'ch-ai').registeredCount, 0);
  page.w.toggleEnrollLive('ch-ai');
  assert.equal(state(page).channels.find(channel => channel.id === 'ch-ai').registeredCount, 1);
  page.w.toggleEnrollLive('ch-ai');
  assert.equal(state(page).channels.find(channel => channel.id === 'ch-ai').registeredCount, 0);
});

test('unknown channel IDs and unsupported favorite types do not mutate saved state', t => {
  const page = openPage(t, 'student');
  const before = state(page);
  page.w.toggleFollow('not-a-channel');
  page.w.toggleEnrollLive('not-a-channel');
  page.w.toggleFav('not-a-favorite-type', 'ch-ai');
  assert.deepEqual(state(page), before);
});

test('admin channel creation is trimmed, unique, inactive, and preserved across role navigation', t => {
  const admin = openPage(t, 'admin');
  const before = state(admin);
  createChannel(admin, { chName: '  قناة اختبار  ', chSubject: '  علوم جديدة  ', chEducator: '  مربي جديد  ', chExp: '  9 سنوات  ' });
  const after = stored(admin);
  assert.equal(after.channels.length, before.channels.length + 1);
  const channel = after.channels.at(-1);
  assert.equal(channel.name, 'قناة اختبار');
  assert.equal(channel.subject, 'علوم جديدة');
  assert.equal(channel.educatorName, 'مربي جديد');
  assert.equal(channel.exp, '9 سنوات');
  assert.equal(channel.live, false);
  assert.equal(channel.registeredCount, 0);
  assert.ok(channel.id && !before.channels.some(item => item.id === channel.id));
  assert.ok(channel.educatorId && !before.channels.some(item => item.educatorId === channel.educatorId));
  assert.ok(el(admin, 'adminChannelsList').textContent.includes(channel.name));
  assert.equal(el(admin, 'chName').value, '');
  const student = openPage(t, 'student', { map: admin.map });
  assert.equal(counts(student, channel.id).approved, 0);
  assert.equal(counts(student, channel.id).registered, 0);
  assert.deepEqual(state(student).videos, before.videos);
  assert.deepEqual(state(student).favorites, before.favorites);
});

for (const field of ['chName', 'chSubject', 'chEducator', 'chExp']) {
  test(`admin rejects whitespace-only ${field} with feedback and no record`, t => {
    const page = openPage(t, 'admin');
    const before = state(page);
    createChannel(page, { [field]: ' \t\n ' });
    assert.deepEqual(state(page), before);
    assert.equal(page.alerts.length, 1);
    assert.ok(page.alerts[0].trim());
    assert.ok(el(page, 'chName').value, 'Invalid forms must not reset silently');
  });
}

test('admin-created subjects appear dynamically and preserve an already selected student filter', t => {
  const map = new Map();
  const student = openPage(t, 'student', { map });
  const admin = openPage(t, 'admin', { map });
  const oldSubject = state(student).channels[0].subject;
  select(student, 'subjectFilter', oldSubject);
  createChannel(admin, { chSubject: 'الفلك التطبيقي' });
  const added = state(admin).channels.at(-1);
  notify(student, admin);
  assert.equal(el(student, 'subjectFilter').value, oldSubject);
  assert.ok([...el(student, 'subjectFilter').options].some(option => option.value === added.subject));
  select(student, 'subjectFilter', added.subject);
  assert.equal(el(student, 'channelsGrid').children.length, 1);
  assert.ok(channelCard(student, added.id).textContent.includes(added.name));
});

test('educator profile and EXP edits update the selected educator and video uploader only', t => {
  const educator = openPage(t, 'educator');
  const before = state(educator);
  const channel = before.channels[0];
  input(educator, 'edName', '  د. مربي محدّث  ');
  input(educator, 'edExp', '  20 سنة خبرة  ');
  input(educator, 'edBio', '  نبذة تدريس محدّثة  ');
  educator.w.saveProfile();
  const after = stored(educator);
  assert.equal(after.channels[0].educatorName, 'د. مربي محدّث');
  assert.equal(after.channels[0].exp, '20 سنة خبرة');
  assert.equal(after.channels[0].bio, 'نبذة تدريس محدّثة');
  assert.equal(el(educator, 'profileSaved').classList.contains('hidden'), false);
  assert.deepEqual(after.channels.filter(item => item.educatorId !== channel.educatorId), before.channels.filter(item => item.educatorId !== channel.educatorId));
  for (const video of after.videos) {
    const original = before.videos.find(item => item.id === video.id);
    assert.equal(video.uploader, video.channelId === channel.id ? 'د. مربي محدّث' : original.uploader);
  }
  const student = openPage(t, 'student', { map: educator.map });
  assert.ok(channelCard(student, channel.id).textContent.includes('20 سنة خبرة'));
  assert.ok(channelCard(student, channel.id).textContent.includes('د. مربي محدّث'));
  const reopened = openPage(t, 'educator', { map: educator.map });
  assert.equal(el(reopened, 'edExp').value, '20 سنة خبرة');
});

for (const field of ['edName', 'edExp']) {
  test(`educator rejects whitespace-only ${field} visibly without overwriting the profile`, t => {
    const page = openPage(t, 'educator');
    const before = state(page);
    input(page, field, ' \t ');
    page.w.saveProfile();
    assert.deepEqual(state(page), before);
    assert.equal(page.alerts.length, 1);
    assert.ok(page.alerts[0].trim());
  });
}

test('educator unsaved edits survive section rendering but changing channels hydrates the selected profile', t => {
  const page = openPage(t, 'educator');
  const before = state(page);
  input(page, 'edName', 'مسودة اسم غير محفوظة');
  input(page, 'edExp', 'مسودة خبرة غير محفوظة');
  input(page, 'edBio', 'مسودة نبذة');
  input(page, 'liveTopicInput', 'مسودة عنوان حصة');
  page.w.showPage('live');
  page.w.showPage('profile');
  assert.equal(el(page, 'edName').value, 'مسودة اسم غير محفوظة');
  assert.equal(el(page, 'edExp').value, 'مسودة خبرة غير محفوظة');
  assert.equal(el(page, 'edBio').value, 'مسودة نبذة');
  assert.equal(el(page, 'liveTopicInput').value, 'مسودة عنوان حصة');
  assert.deepEqual(state(page), before);
  select(page, 'educatorChannelSelect', 'ch-math');
  const selected = before.channels.find(channel => channel.id === 'ch-math');
  assert.equal(el(page, 'edName').value, selected.educatorName);
  assert.equal(el(page, 'edExp').value, selected.exp);
  assert.equal(el(page, 'edBio').value, selected.bio);
  assert.equal(el(page, 'liveTopicInput').value, selected.liveTopic);
});

test('selecting another educator scopes profile, registration display and video list to that channel', t => {
  const page = openPage(t, 'educator');
  const before = state(page);
  for (const channel of before.channels) {
    select(page, 'educatorChannelSelect', channel.id);
    assert.equal(el(page, 'edName').value, channel.educatorName);
    assert.equal(el(page, 'edExp').value, channel.exp);
    assert.ok(el(page, 'registeredStudentsBox').textContent.includes(channel.name));
    assert.ok(el(page, 'registeredStudentsBox').textContent.includes(String(channel.registeredCount)));
    const titles = [...el(page, 'myVideosList').children].map(card => card.querySelector('.font-bold').textContent);
    assert.deepEqual(titles, before.videos.filter(video => video.channelId === channel.id).map(video => video.title));
  }
  input(page, 'edName', 'مربي القناة الثالثة');
  page.w.saveProfile();
  assert.deepEqual(state(page).channels.slice(0, 2), before.channels.slice(0, 2));
  assert.equal(state(page).channels[2].educatorName, 'مربي القناة الثالثة');
});

test('educator live topic and status changes are scoped to the selected channel', t => {
  const page = openPage(t, 'educator');
  const before = state(page);
  select(page, 'educatorChannelSelect', 'ch-math');
  const buttonBefore = el(page, 'liveToggleBtn').textContent;
  page.w.toggleLiveStatus();
  assert.equal(state(page).channels.find(channel => channel.id === 'ch-math').live, true);
  assert.notEqual(el(page, 'liveToggleBtn').textContent, buttonBefore);
  input(page, 'liveTopicInput', '  حصة جبر جديدة  ');
  page.w.updateTopic();
  assert.equal(state(page).channels.find(channel => channel.id === 'ch-math').liveTopic, 'حصة جبر جديدة');
  assert.deepEqual(state(page).channels.filter(channel => channel.id !== 'ch-math'), before.channels.filter(channel => channel.id !== 'ch-math'));
  page.w.toggleLiveStatus();
  assert.equal(state(page).channels.find(channel => channel.id === 'ch-math').live, false);
});

test('educator whitespace-only live topic is rejected with visible feedback', t => {
  const page = openPage(t, 'educator');
  const before = state(page);
  input(page, 'liveTopicInput', ' \t ');
  page.w.updateTopic();
  assert.deepEqual(state(page), before);
  assert.equal(page.alerts.length, 1);
  assert.ok(page.alerts[0].trim());
});

test('video metadata submission creates a pending record on the selected channel and resets the form', t => {
  const page = openPage(t, 'educator');
  const before = state(page);
  select(page, 'educatorChannelSelect', 'ch-math');
  const quality = el(page, 'vidQuality').options[1].value;
  el(page, 'vidQuality').value = quality;
  submitVideo(page, '  درس كسور للمراجعة  ', '  11 د  ');
  const after = stored(page);
  assert.equal(after.videos.length, before.videos.length + 1);
  const added = after.videos[0];
  assert.equal(added.channelId, 'ch-math');
  assert.equal(added.title, 'درس كسور للمراجعة');
  assert.equal(added.duration, '11 د');
  assert.equal(added.quality, quality);
  assert.equal(added.status, 'pending');
  assert.equal(added.uploader, before.channels.find(channel => channel.id === 'ch-math').educatorName);
  assert.ok(added.id && !before.videos.some(video => video.id === added.id));
  assert.deepEqual(after.channels, before.channels);
  assert.deepEqual(after.videos.slice(1), before.videos);
  assert.equal(el(page, 'vidTitle').value, '');
  assert.equal(el(page, 'vidDuration').value, '');
  assert.ok(el(page, 'myVideosList').textContent.includes(added.title));
  const student = openPage(t, 'student', { map: page.map });
  assert.equal(counts(student, added.channelId).approved, before.videos.filter(video => video.channelId === added.channelId && video.status === 'approved').length);
  assert.ok(!channelCard(student, added.channelId).textContent.includes(added.title));
});

for (const field of ['vidTitle', 'vidDuration']) {
  test(`video metadata rejects whitespace-only ${field} with feedback and no record`, t => {
    const page = openPage(t, 'educator');
    const before = state(page);
    input(page, 'vidTitle', field === 'vidTitle' ? ' \t ' : 'عنوان صالح');
    input(page, 'vidDuration', field === 'vidDuration' ? ' \t ' : '12 د');
    submit(page, 'submitVideo', 'vidTitle');
    assert.deepEqual(state(page), before);
    assert.equal(page.alerts.length, 1);
    assert.ok(page.alerts[0].trim());
    assert.notEqual(el(page, 'vidTitle').value, '');
  });
}

test('admin approval and rejection refresh student approved counts and educator status', t => {
  const map = new Map();
  const student = openPage(t, 'student', { map });
  const educator = openPage(t, 'educator', { map });
  const admin = openPage(t, 'admin', { map });
  submitVideo(educator, 'سجل مراجعة قابل للاعتماد');
  const added = state(educator).videos[0];
  const baseline = counts(student, added.channelId).approved;
  notify(admin, educator);
  const row = [...el(admin, 'moderationList').children].find(row => row.textContent.includes(added.title));
  assert.ok(row);
  handler(admin, [...row.querySelectorAll('button')].find(button => button.getAttribute('onclick').includes("'approved'")));
  notify(student, admin); notify(educator, admin);
  assert.equal(stored(admin).videos.find(video => video.id === added.id).status, 'approved');
  assert.equal(counts(student, added.channelId).approved, baseline + 1);
  assert.ok(channelCard(student, added.channelId).textContent.includes(added.title));
  const approvedClass = el(educator, 'myVideosList').children[0].querySelector('span').className;
  const refreshedRow = [...el(admin, 'moderationList').children].find(row => row.textContent.includes(added.title));
  handler(admin, [...refreshedRow.querySelectorAll('button')].find(button => button.getAttribute('onclick').includes("'rejected'")));
  notify(student, admin); notify(educator, admin);
  assert.equal(stored(admin).videos.find(video => video.id === added.id).status, 'rejected');
  assert.equal(counts(student, added.channelId).approved, baseline);
  assert.ok(!channelCard(student, added.channelId).textContent.includes(added.title));
  assert.notEqual(el(educator, 'myVideosList').children[0].querySelector('span').className, approvedClass);
});

test('invalid administrative video status or unknown video cannot change approved records', t => {
  const page = openPage(t, 'admin');
  const before = state(page);
  page.w.setVidStatus(before.videos[0].id, 'unrecognized-status');
  page.w.setVidStatus('missing-video', 'approved');
  assert.deepEqual(state(page), before);
});

// Chat is local, and acceptance depends on the selected channel, enrollment and
// active status even when a caller bypasses a disabled control.
test('live chat selects an enrolled active channel and escapes submitted text', t => {
  const page = openPage(t, 'student');
  page.w.openLive('ch-ai');
  assertSection(page, 'student', 'live');
  assert.equal(el(page, 'liveChannelSelect').value, 'ch-ai');
  assert.equal(el(page, 'chatInput').disabled, false);
  const before = state(page);
  const message = '<img src=x onerror="window.chatInjected=true"> & "سؤال"';
  input(page, 'chatInput', `  ${message}  `);
  submit(page, 'sendMsg', 'chatInput');
  const after = stored(page);
  assert.equal(after.liveMessages.length, before.liveMessages.length + 1);
  assert.equal(after.liveMessages.at(-1).channelId, 'ch-ai');
  assert.equal(after.liveMessages.at(-1).text, message);
  assert.ok(after.liveMessages.at(-1).sender);
  assert.equal(el(page, 'chatInput').value, '');
  assert.ok(el(page, 'chatBox').textContent.includes(message));
  assertNoInjectedMarkup(el(page, 'chatBox'));
  assert.equal(page.w.chatInjected, undefined);
});

test('live chat switches between enrolled channels without leaking messages or topics', t => {
  const page = openPage(t, 'student');
  page.w.toggleEnrollLive('ch-ped');
  page.w.openLive('ch-ai');
  input(page, 'chatInput', 'سؤال خاص بالقناة الأولى');
  submit(page, 'sendMsg', 'chatInput');
  select(page, 'liveChannelSelect', 'ch-ped');
  const selected = state(page).channels.find(channel => channel.id === 'ch-ped');
  assert.equal(el(page, 'liveChannelLabel').textContent, selected.name);
  assert.equal(el(page, 'liveTopicText').textContent, selected.liveTopic);
  assert.ok(!el(page, 'chatBox').textContent.includes('سؤال خاص بالقناة الأولى'));
  input(page, 'chatInput', 'سؤال خاص بالقناة الثانية');
  submit(page, 'sendMsg', 'chatInput');
  assert.equal(state(page).liveMessages.at(-1).channelId, 'ch-ped');
  select(page, 'liveChannelSelect', 'ch-ai');
  assert.ok(el(page, 'chatBox').textContent.includes('سؤال خاص بالقناة الأولى'));
  assert.ok(!el(page, 'chatBox').textContent.includes('سؤال خاص بالقناة الثانية'));
});

test('live chat without enrollment disables controls and cannot submit', t => {
  const seed = openPage(t, 'student');
  const data = state(seed);
  data.enrolledLive = [];
  const page = openPage(t, 'student', { map: new Map([[KEY, JSON.stringify(data)]]) });
  assert.equal(el(page, 'liveChannelSelect').options.length, 0);
  assert.equal(el(page, 'chatInput').disabled, true);
  assert.equal(el(page, 'chatInput').form.querySelector('button').disabled, true);
  for (const message of data.liveMessages) assert.ok(!el(page, 'chatBox').textContent.includes(message.text));
  input(page, 'chatInput', 'سؤال غير مسجل');
  submit(page, 'sendMsg', 'chatInput');
  assert.deepEqual(state(page), data);
});

test('live chat for an inactive enrolled channel cannot submit, including direct function calls', t => {
  const page = openPage(t, 'student');
  page.w.toggleEnrollLive('ch-math');
  page.w.openLive('ch-math');
  const before = state(page);
  assert.equal(el(page, 'chatInput').disabled, true);
  assert.equal(el(page, 'chatInput').form.querySelector('button').disabled, true);
  input(page, 'chatInput', 'سؤال لحصة متوقفة');
  submit(page, 'sendMsg', 'chatInput');
  assert.deepEqual(state(page), before);
});

test('forging an active but unenrolled channel selection cannot bypass chat enrollment', t => {
  const page = openPage(t, 'student');
  const before = state(page);
  assert.ok(!before.enrolledLive.includes('ch-ped'));
  const option = page.w.document.createElement('option');
  option.value = 'ch-ped'; option.textContent = 'قناة غير مسجل بها';
  el(page, 'liveChannelSelect').append(option);
  el(page, 'liveChannelSelect').value = 'ch-ped';
  input(page, 'chatInput', 'محاولة تجاوز التسجيل');
  submit(page, 'sendMsg', 'chatInput');
  assert.deepEqual(state(page), before);
});

test('whitespace-only chat does not create a message', t => {
  const page = openPage(t, 'student');
  const before = state(page);
  input(page, 'chatInput', ' \t ');
  submit(page, 'sendMsg', 'chatInput');
  assert.deepEqual(state(page), before);
});

test('storage events refresh other opened roles and enforce updated live chat gating', t => {
  const map = new Map();
  const student = openPage(t, 'student', { map });
  const educator = openPage(t, 'educator', { map });
  const admin = openPage(t, 'admin', { map });
  const channel = state(student).channels[0];
  student.w.toggleEnrollLive('ch-ai');
  notify(educator, student); notify(admin, student);
  assert.ok(el(educator, 'registeredStudentsBox').textContent.includes(String(channel.registeredCount - 1)));
  const oversight = [...el(admin, 'oversightList').children].find(card => card.textContent.includes(channel.name));
  assert.equal(Number(oversight.querySelector('strong').textContent), channel.registeredCount - 1);
  student.w.toggleEnrollLive('ch-ai'); student.w.openLive('ch-ai');
  educator.w.toggleLiveStatus();
  notify(student, educator); notify(admin, educator);
  assert.equal(el(student, 'chatInput').disabled, true);
  const before = state(student);
  input(student, 'chatInput', 'سؤال بعد إيقاف الحصة');
  submit(student, 'sendMsg', 'chatInput');
  assert.deepEqual(state(student), before);
  educator.w.toggleLiveStatus();
  notify(student, educator);
  assert.equal(el(student, 'chatInput').disabled, false);
});

test('storage refresh hydrates pristine educator fields without discarding dirty local edits', t => {
  const map = new Map();
  const first = openPage(t, 'educator', { map });
  const other = openPage(t, 'educator', { map });
  input(first, 'edBio', 'نبذة محلية لم تحفظ');
  input(other, 'edName', 'اسم من صفحة أخرى');
  input(other, 'edExp', '30 سنة خبرة');
  other.w.saveProfile();
  notify(first, other);
  assert.equal(el(first, 'edName').value, 'اسم من صفحة أخرى');
  assert.equal(el(first, 'edExp').value, '30 سنة خبرة');
  assert.equal(el(first, 'edBio').value, 'نبذة محلية لم تحفظ');
});

test('read-modify-write across stale role pages preserves prior independent mutations', t => {
  const map = new Map();
  const student = openPage(t, 'student', { map });
  const educator = openPage(t, 'educator', { map });
  const admin = openPage(t, 'admin', { map });
  const before = state(student);
  student.w.toggleFav('channels', 'ch-math');
  student.w.toggleFollow('ch-math');
  student.w.toggleEnrollLive('ch-math');
  createChannel(admin);
  input(educator, 'edName', 'اسم محفوظ بعد تغييرات الإدارة');
  educator.w.saveProfile();
  const after = state(student);
  assert.ok(after.favorites.channels.includes('ch-math'));
  assert.ok(after.followedChannels.includes('ch-math'));
  assert.ok(after.enrolledLive.includes('ch-math'));
  assert.equal(after.channels.length, before.channels.length + 1);
  assert.equal(after.channels[0].educatorName, 'اسم محفوظ بعد تغييرات الإدارة');
  assert.deepEqual(after.liveMessages, before.liveMessages);
  assert.deepEqual(after.videos.map(video => video.id), before.videos.map(video => video.id));
});

test('unrelated storage keys do not refresh a role; the academy key and clear events do', t => {
  const map = new Map();
  const student = openPage(t, 'student', { map });
  const admin = openPage(t, 'admin', { map });
  const baseline = el(student, 'channelsGrid').children.length;
  createChannel(admin);
  notify(student, admin, 'unrelated-key');
  assert.equal(el(student, 'channelsGrid').children.length, baseline);
  notify(student, admin);
  assert.equal(el(student, 'channelsGrid').children.length, baseline + 1);
  createChannel(admin, { chName: 'قناة ثانية' });
  notify(student, admin, null);
  assert.equal(el(student, 'channelsGrid').children.length, baseline + 2);
});

test('pageshow refreshes already opened role data after another page changes storage', t => {
  const map = new Map();
  const student = openPage(t, 'student', { map });
  const admin = openPage(t, 'admin', { map });
  createChannel(admin);
  const channel = state(admin).channels.at(-1);
  student.w.dispatchEvent(new student.w.Event('pageshow'));
  assert.ok(channelCard(student, channel.id));
});

test('channel, subject, profile and approved video text remain escaped across all roles', t => {
  const map = new Map();
  const admin = openPage(t, 'admin', { map });
  const payload = '<img src=x onerror="window.injected=true"> & "نص" \'خاص\'';
  createChannel(admin, { chName: payload, chSubject: payload, chEducator: payload, chExp: payload });
  const channel = state(admin).channels.at(-1);
  assert.ok(el(admin, 'adminChannelsList').textContent.includes(payload));
  assertNoInjectedMarkup(el(admin, 'adminChannelsList'));
  assertNoInjectedMarkup(el(admin, 'oversightList'));
  const student = openPage(t, 'student', { map });
  const subjectOption = [...el(student, 'subjectFilter').options].find(option => option.value === payload);
  assert.ok(subjectOption);
  assert.equal(subjectOption.textContent, payload);
  assert.ok(channelCard(student, channel.id).textContent.includes(payload));
  assertNoInjectedMarkup(el(student, 'channelsGrid'));
  handler(student, channelButton(student, channel.id, 'toggleFav', 'subjects'));
  assert.ok(state(student).favorites.subjects.includes(payload));
  assert.ok(el(student, 'favSubjects').textContent.includes(payload));
  assertNoInjectedMarkup(el(student, 'favSubjects'));
  const educator = openPage(t, 'educator', { map });
  select(educator, 'educatorChannelSelect', channel.id);
  assert.equal(el(educator, 'edName').value, payload);
  input(educator, 'edBio', payload); educator.w.saveProfile();
  submitVideo(educator, payload, payload);
  const video = state(educator).videos[0];
  assertNoInjectedMarkup(el(educator, 'myVideosList'));
  notify(admin, educator);
  assertNoInjectedMarkup(el(admin, 'moderationList'));
  admin.w.setVidStatus(video.id, 'approved');
  notify(student, admin);
  assert.ok(channelCard(student, channel.id).textContent.includes(payload));
  assert.equal(counts(student, channel.id).approved, 1);
  assertNoInjectedMarkup(el(student, 'channelsGrid'));
  for (const page of [admin, student, educator]) assert.equal(page.w.injected, undefined);
});

for (const [role, sections] of Object.entries(SECTIONS)) {
  test(`${role}: all sections are hash-addressable and invalid hashes restore the fallback`, t => {
    for (const section of sections) {
      const page = openPage(t, role, { hash: `#${section}` });
      assertSection(page, role, section);
      const next = sections[(sections.indexOf(section) + 1) % sections.length];
      page.w.history.replaceState(null, '', `#${next}`);
      page.w.dispatchEvent(new page.w.HashChangeEvent('hashchange'));
      assertSection(page, role, next);
      page.w.showPage(section);
      assertSection(page, role, section);
      page.w.history.replaceState(null, '', '#not-a-section');
      page.w.dispatchEvent(new page.w.HashChangeEvent('hashchange'));
      assertSection(page, role, sections[0]);
    }
  });
}

// Malformed storage exercises real normalization/fallback rather than replacing
// production state helpers with mocks.
for (const raw of ['{malformed-json', 'null', '[]', '{"channels":{},"videos":[]}']) {
  for (const role of ['student', 'educator', 'admin']) {
    test(`${role}: malformed state ${raw} recovers to a usable default view`, t => {
      const page = openPage(t, role, { map: new Map([[KEY, raw]]) });
      const data = state(page);
      assert.ok(data.channels.length > 0);
      assert.ok(data.videos.length > 0);
      assertSection(page, role, SECTIONS[role][0]);
      if (role === 'student') assert.equal(el(page, 'channelsGrid').children.length, data.channels.length);
      if (role === 'educator') assert.equal(el(page, 'edName').value, data.channels[0].educatorName);
      if (role === 'admin') assert.equal(el(page, 'adminChannelsList').children.length, data.channels.length);
    });
  }
}

test('legacy valid state is preserved while missing or malformed optional collections normalize', t => {
  const seed = openPage(t, 'student');
  const original = state(seed);
  const data = plain(original);
  data.channels[0].name = 'قناة محفوظة قبل الاستيراد';
  data.channels[0].registeredCount = '17';
  data.channels[1].registeredCount = -8;
  data.channels.push(null, { id: 123, name: 'invalid record' });
  data.videos.push(null, { id: 123 });
  data.favorites = { channels: [data.channels[0].id], subjects: 'not-an-array' };
  data.enrolledLive = 'not-an-array';
  data.liveMessages = null;
  delete data.followedChannels;
  const page = openPage(t, 'student', { map: new Map([[KEY, JSON.stringify(data)]]) });
  const normalized = state(page);
  assert.equal(normalized.channels[0].name, data.channels[0].name);
  assert.equal(normalized.channels[0].registeredCount, 17);
  assert.equal(normalized.channels[1].registeredCount, 0);
  assert.equal(normalized.channels.length, original.channels.length);
  assert.deepEqual(normalized.videos, original.videos);
  assert.deepEqual(normalized.favorites, { channels: [data.channels[0].id], subjects: [], educators: [] });
  assert.deepEqual(normalized.enrolledLive, []);
  assert.deepEqual(normalized.liveMessages, []);
  assert.deepEqual(normalized.followedChannels, []);
  assert.equal(counts(page, normalized.channels[0].id).registered, 17);
  page.w.toggleFollow(normalized.channels[0].id);
  assert.equal(stored(page).channels[0].name, data.channels[0].name);
  assert.deepEqual(stored(page).videos, original.videos);
});

test('valid empty state renders usable role sections without fabricating sample records', t => {
  const empty = { channels: [], videos: [], favorites: {}, enrolledLive: [], liveMessages: [] };
  for (const role of ['student', 'educator', 'admin']) {
    const page = openPage(t, role, { map: new Map([[KEY, JSON.stringify(empty)]]) });
    assert.deepEqual(state(page).channels, []);
    assert.deepEqual(state(page).videos, []);
    assertSection(page, role, SECTIONS[role][0]);
    if (role === 'student') assert.equal(el(page, 'chatInput').disabled, true);
    if (role === 'educator') {
      assert.equal(el(page, 'educatorChannelSelect').options.length, 0);
      page.w.saveProfile(); page.w.toggleLiveStatus();
      assert.deepEqual(state(page).channels, []);
    }
  }
});

test('corrupting storage after successful load uses the last valid in-page state', t => {
  const page = openPage(t, 'student');
  page.w.toggleFollow('ch-math');
  const valid = state(page);
  page.map.set(KEY, '{corrupt-after-load');
  page.w.renderAll();
  assert.deepEqual(state(page), valid);
  assert.equal(el(page, 'channelsGrid').children.length, valid.channels.length);
  page.w.toggleFav('channels', 'ch-math');
  assert.ok(stored(page).followedChannels.includes('ch-math'));
  assert.ok(stored(page).favorites.channels.includes('ch-math'));
});

test('unavailable browser storage stays usable in memory and reports failed persistence', t => {
  const unavailable = {
    getItem() { throw new Error('storage blocked'); },
    setItem() { throw new Error('storage blocked'); },
  };
  const page = openPage(t, 'student', { storage: unavailable });
  const before = state(page);
  page.w.toggleFollow('ch-math');
  page.w.renderAll();
  assert.ok(state(page).followedChannels.includes('ch-math'));
  assert.equal(page.alerts.length, 1);
  assert.ok(page.alerts[0].trim());
  assert.deepEqual(state(page).channels, before.channels);
  assert.equal(el(page, 'channelsGrid').children.length, before.channels.length);
});

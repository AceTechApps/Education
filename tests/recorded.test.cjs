'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'qarah_channels_v1';
const VIDEO_ID = 'TestVideo01';
// These are synthetic URL strings, not supplied course footage. outside-only
// JSDOM does not load resources; these tests never fetch a URL or write real data.
const MP4 = 'https://media.example.test/lessons/alpha.mp4';
const WEBM = 'https://media.example.test/lessons/beta.webm';
const YOUTUBE = `https://www.youtube.com/watch?v=${VIDEO_ID}`;
const YOUTUBE_EMBED = `https://www.youtube-nocookie.com/embed/${VIDEO_ID}`;
const VIMEO = 'https://vimeo.com/123456789';
const VIMEO_EMBED = 'https://player.vimeo.com/video/123456789';
const plain = value => JSON.parse(JSON.stringify(value));

// Same isolated shared-map storage model as academy.test.cjs. A storage event
// is dispatched explicitly to the other page, never automatically to the writer.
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

function openPage(t, name, { map = new Map(), hash = '' } = {}) {
  const alerts = [];
  const errors = [];
  const mediaCalls = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, `${name}.html`), 'utf8'), {
    runScripts: 'outside-only',
    url: `https://academy.test/${name}.html${hash}`,
    virtualConsole,
  });
  const w = dom.window;
  Object.defineProperty(w, 'localStorage', { configurable: true, value: storageFor(map) });
  w.alert = message => alerts.push(String(message));
  // JSDOM cannot decode media and its native pause/load methods only emit
  // "not implemented" errors. Instrument those browser capabilities, not the
  // application's cleanup implementation, so observable teardown is testable.
  for (const method of ['pause', 'load']) {
    w.HTMLMediaElement.prototype[method] = function () {
      mediaCalls.push({ method, element: this });
    };
  }
  t.after(() => {
    dom.window.close();
    assert.deepEqual(errors.map(error => error.message), [], `${name}: unexpected JSDOM script errors`);
  });
  w.eval(fs.readFileSync(path.join(ROOT, 'assets/state.js'), 'utf8'));
  for (const script of w.document.querySelectorAll('script:not([src])')) w.eval(script.textContent);
  return { dom, w, map, alerts, errors, mediaCalls };
}

function el(page, id) {
  const element = page.w.document.getElementById(id);
  assert.ok(element, `Expected #${id}`);
  return element;
}
function state(page) { return plain(page.w.loadState()); }
function stored(map) { return JSON.parse(map.get(KEY)); }
function mapFor(data) { return new Map([[KEY, JSON.stringify(data)]]); }
function runHandler(page, element, attribute = 'onclick') {
  const code = element.getAttribute(attribute);
  assert.ok(code, `Expected ${attribute} on control`);
  page.w.eval(code);
}
function input(page, id, value) {
  const element = el(page, id);
  element.value = value;
  element.dispatchEvent(new page.w.Event('input', { bubbles: true }));
  // outside-only intentionally does not compile inline HTML event attributes.
  if (element.hasAttribute('oninput')) runHandler(page, element, 'oninput');
  return element;
}
function select(page, id, value) {
  const element = el(page, id);
  element.value = value;
  assert.equal(element.value, value, `Expected ${value} option in #${id}`);
  runHandler(page, element, 'onchange');
}
function submitVideo(page, { title = '  درس مسجل للاختبار  ', duration = '  17 د  ', source = '' } = {}) {
  input(page, 'vidTitle', title);
  input(page, 'vidDuration', duration);
  input(page, 'vidSourceUrl', source);
  const form = el(page, 'vidTitle').form;
  assert.ok(form);
  const event = new page.w.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  page.w.submitVideo(event);
  assert.equal(event.defaultPrevented, true);
}
function notify(page, writer, key = KEY) {
  page.w.dispatchEvent(new page.w.StorageEvent('storage', {
    key,
    newValue: page.map.get(KEY) ?? null,
    url: writer.w.location.href,
  }));
}
function titles(page) {
  return [...el(page, 'recordedVideosGrid').querySelectorAll('article h3')].map(node => node.textContent);
}
function recordedCard(page, title) {
  const card = [...el(page, 'recordedVideosGrid').querySelectorAll('article')]
    .find(node => node.querySelector('h3')?.textContent === title);
  assert.ok(card, `Expected recorded card: ${title}`);
  return card;
}
function player(page) { return el(page, 'recordedPlayer').querySelector('video, iframe'); }
function assertNoPlayer(page) {
  assert.equal(player(page), null, 'No video or iframe may remain mounted');
  assert.equal(el(page, 'recordedPlayerPanel').classList.contains('hidden'), true);
}
function assertStopped(page, media) {
  assert.equal(media.isConnected, false, 'Old media must be removed from the page');
  const remainingSource = media.getAttribute('src');
  assert.ok(!remainingSource || (media.tagName === 'IFRAME' && remainingSource === 'about:blank'),
    'Old media source must be cleared or neutralized, not merely detached');
  assert.equal(media.querySelector('source[src]'), null);
  if (media.tagName === 'VIDEO') {
    assert.ok(page.mediaCalls.some(call => call.method === 'pause' && call.element === media),
      'A playing native video must be paused during teardown');
  }
}
function assertRecordedSection(page) {
  assert.equal(page.w.location.hash, '#recorded');
  for (const section of ['channels', 'recorded', 'favorites', 'live']) {
    assert.equal(el(page, `page-${section}`).classList.contains('hidden'), section !== 'recorded');
  }
}

function defaultState() {
  const map = new Map();
  const dom = new JSDOM('', { runScripts: 'outside-only', url: 'https://academy.test/fixture.html' });
  Object.defineProperty(dom.window, 'localStorage', { value: storageFor(map) });
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'assets/state.js'), 'utf8'));
  const data = plain(dom.window.loadState());
  dom.window.close();
  return data;
}
function recordingState() {
  const data = defaultState();
  data.enrolledLive = [];
  data.followedChannels = [];
  data.favorites = { channels: [], subjects: [], educators: [] };
  for (const channel of data.channels) channel.live = false;
  const metadata = { duration: '18 د', quality: '720p', uploader: 'مربي الاختبار' };
  data.videos = [
    { ...metadata, id: 'rec-mp4', channelId: 'ch-ai', title: 'مراجعة الذكاء ALPHA', status: 'approved', sourceUrl: MP4 },
    { ...metadata, id: 'rec-math', channelId: 'ch-math', title: 'شرح الكسور BETA', status: 'approved', sourceUrl: WEBM },
    { ...metadata, id: 'rec-youtube', channelId: 'ch-ai', title: 'درس YouTube GAMMA', status: 'approved', sourceUrl: YOUTUBE },
    { ...metadata, id: 'rec-vimeo', channelId: 'ch-ped', title: 'درس Vimeo DELTA', status: 'approved', sourceUrl: VIMEO },
    { ...metadata, id: 'rec-legacy', channelId: 'ch-ped', title: 'سجل قديم بلا مصدر', status: 'approved' },
    { ...metadata, id: 'rec-pending', channelId: 'ch-ai', title: 'درس قيد المراجعة محجوب', status: 'pending', sourceUrl: MP4 },
    { ...metadata, id: 'rec-rejected', channelId: 'ch-math', title: 'درس مرفوض محجوب', status: 'rejected', sourceUrl: MP4 },
    { ...metadata, id: 'rec-orphan', channelId: 'deleted-channel', title: 'درس قناة محذوفة محجوب', status: 'approved', sourceUrl: MP4 },
  ];
  return data;
}

// Navigation, independent access, and the approval/source gates.
test('Recorded tab is hash-addressable and exposes labelled filter/search/player/status controls', t => {
  const page = openPage(t, 'student', { hash: '#recorded' });
  assertRecordedSection(page);
  assert.ok(el(page, 'nav-recorded').textContent.includes('المسجلة'));
  for (const id of ['recordedChannelFilter', 'recordedSearch', 'recordedPlayer']) {
    assert.ok(el(page, id).getAttribute('aria-label')?.trim(), `${id} needs an accessible label`);
  }
  assert.equal(el(page, 'recordedFeedback').getAttribute('role'), 'status');
  page.w.showPage('channels');
  runHandler(page, el(page, 'nav-recorded'));
  assertRecordedSection(page);
  page.w.history.replaceState(null, '', '#favorites');
  page.w.dispatchEvent(new page.w.HashChangeEvent('hashchange'));
  page.w.history.replaceState(null, '', '#recorded');
  page.w.dispatchEvent(new page.w.HashChangeEvent('hashchange'));
  assertRecordedSection(page);
});

test('approved recordings can play with no live enrollment, active channels, favorites, or following', t => {
  const data = recordingState();
  const map = mapFor(data);
  const page = openPage(t, 'student', { map });
  const before = map.get(KEY);
  assert.equal(el(page, 'chatInput').disabled, true);
  assert.equal(page.w.openRecordedVideo('rec-mp4'), true);
  assertRecordedSection(page);
  assert.equal(player(page).tagName, 'VIDEO');
  assert.equal(el(page, 'recordedPlayerPanel').classList.contains('hidden'), false);
  assert.equal(map.get(KEY), before, 'Recorded access must not enroll/follow/favorite or mutate state');
});

test('channel-card recorded links select that channel and clear the previous title search', t => {
  const page = openPage(t, 'student', { map: mapFor(recordingState()) });
  input(page, 'recordedSearch', 'no-match');
  const channel = state(page).channels.find(item => item.id === 'ch-math');
  const card = [...el(page, 'channelsGrid').children].find(node => node.querySelector('h3')?.textContent === channel.name);
  assert.ok(card);
  const link = [...card.querySelectorAll('button[onclick]')]
    .find(button => button.getAttribute('onclick').startsWith('openChannelRecordings('));
  assert.ok(link, 'Every channel card needs a separate recorded-lessons control');
  assert.equal(link.disabled, false);
  runHandler(page, link);
  assertRecordedSection(page);
  assert.equal(el(page, 'recordedChannelFilter').value, channel.id);
  assert.equal(el(page, 'recordedSearch').value, '');
  assert.deepEqual(titles(page), ['شرح الكسور BETA']);
});

test('approvedVideos and student listings exclude pending, rejected, and orphan-channel records', t => {
  const data = recordingState();
  const page = openPage(t, 'student', { map: mapFor(data), hash: '#recorded' });
  const approved = data.videos.filter(video => video.status === 'approved' && data.channels.some(channel => channel.id === video.channelId));
  assert.deepEqual(plain(page.w.approvedVideos(state(page))).map(video => video.id), approved.map(video => video.id));
  assert.deepEqual(titles(page), approved.map(video => video.title));
  assert.match(el(page, 'recordedCount').textContent, /^5\s/);
  for (const id of ['rec-pending', 'rec-rejected', 'rec-orphan']) {
    const title = data.videos.find(video => video.id === id).title;
    assert.equal(el(page, 'channelsGrid').textContent.includes(title), false);
    assert.equal(el(page, 'recordedVideosGrid').textContent.includes(title), false);
  }
});

for (const id of ['rec-pending', 'rec-rejected', 'rec-orphan', 'rec-legacy', 'not-a-video']) {
  test(`programmatic playback cannot bypass approval/channel/source gates: ${id}`, t => {
    const page = openPage(t, 'student', { map: mapFor(recordingState()), hash: '#recorded' });
    const before = page.map.get(KEY);
    assert.equal(page.w.openRecordedVideo(id), false);
    assertNoPlayer(page);
    assert.ok(el(page, 'recordedFeedback').textContent.trim(), 'An unavailable recording needs honest feedback');
    assert.equal(page.map.get(KEY), before);
  });
}

test('legacy approved metadata has an honest disabled state in both student lists, without invented footage', t => {
  const data = defaultState();
  assert.ok(data.videos.every(video => !video.sourceUrl), 'The supplied legacy seed must not be assigned substitute footage');
  const map = mapFor(data);
  const before = map.get(KEY);
  const page = openPage(t, 'student', { map, hash: '#recorded' });
  const approved = data.videos.filter(video => video.status === 'approved');
  assert.deepEqual(titles(page), approved.map(video => video.title));
  for (const video of approved) {
    const card = recordedCard(page, video.title);
    assert.equal(card.querySelector('button').disabled, true);
    assert.match(card.textContent, /بانتظار.*رابط/);
    const channelButton = [...el(page, 'channelsGrid').querySelectorAll('button')]
      .find(button => button.textContent.includes(video.title));
    assert.ok(channelButton);
    assert.equal(channelButton.disabled, true);
    assert.equal(page.w.openRecordedVideo(video.id), false);
  }
  assertNoPlayer(page);
  assert.equal(page.w.document.querySelector('video, iframe'), null);
  assert.equal(map.get(KEY), before, 'Rendering may not add URLs to old records');
});

for (const scenario of ['no videos', 'no channels or videos', 'only unapproved videos']) {
  test(`valid empty Recorded state remains empty rather than restoring sample lessons: ${scenario}`, t => {
    const data = recordingState();
    data.videos = scenario === 'only unapproved videos' ? data.videos.filter(video => video.status !== 'approved') : [];
    if (scenario === 'no channels or videos') data.channels = [];
    const page = openPage(t, 'student', { map: mapFor(data), hash: '#recorded' });
    assert.deepEqual(titles(page), []);
    assert.match(el(page, 'recordedVideosGrid').textContent, /لا توجد دروس معتمدة/);
    assert.match(el(page, 'recordedCount').textContent, /^0\s/);
    assert.deepEqual(state(page), data);
    assertNoPlayer(page);
  });
}

// Native/embed player behavior is asserted from DOM, not helper internals.
test('MP4 uses a native controls-enabled inline player with the exact safe src and no autoplay', t => {
  const page = openPage(t, 'student', { map: mapFor(recordingState()) });
  const card = recordedCard(page, 'مراجعة الذكاء ALPHA');
  runHandler(page, card.querySelector('button'));
  const media = player(page);
  assert.equal(media.tagName, 'VIDEO');
  assert.equal(media.getAttribute('src'), MP4);
  assert.equal(media.controls, true);
  assert.equal(media.hasAttribute('controls'), true);
  assert.equal(media.autoplay, false);
  assert.equal(media.hasAttribute('autoplay'), false);
  assert.equal(media.preload, 'metadata');
  assert.equal(media.hasAttribute('playsinline'), true);
  assert.equal(el(page, 'recordedPlayer').querySelector('iframe'), null);
  assert.equal(el(page, 'recordedPlayerTitle').textContent, 'مراجعة الذكاء ALPHA');
  assert.ok(el(page, 'recordedPlayerMeta').textContent.includes('18 د'));
  assert.equal(el(page, 'recordedFeedback').textContent, '');
});

for (const [id, destination] of [['rec-youtube', YOUTUBE_EMBED], ['rec-vimeo', VIMEO_EMBED]]) {
  test(`${id}: recognized provider becomes a non-autoplay embedded player`, t => {
    const page = openPage(t, 'student', { map: mapFor(recordingState()) });
    assert.equal(page.w.openRecordedVideo(id), true);
    const media = player(page);
    assert.equal(media.tagName, 'IFRAME');
    assert.equal(media.getAttribute('src'), destination);
    assert.equal(media.title, state(page).videos.find(video => video.id === id).title);
    assert.equal(media.hasAttribute('allowfullscreen'), true);
    assert.equal(media.referrerPolicy, 'strict-origin-when-cross-origin');
    assert.equal(media.allow.includes('autoplay'), false);
    assert.notEqual(new URL(media.src).searchParams.get('autoplay'), '1');
    assert.equal(el(page, 'recordedPlayer').querySelector('video'), null);
  });
}

test('native media errors give useful Arabic feedback without claiming playback or mutating metadata', t => {
  const page = openPage(t, 'student', { map: mapFor(recordingState()) });
  const before = page.map.get(KEY);
  page.w.openRecordedVideo('rec-mp4');
  const media = player(page);
  media.dispatchEvent(new page.w.Event('error'));
  const message = el(page, 'recordedPlayer').querySelector('p');
  assert.ok(message);
  assert.match(message.textContent, /تعذر تشغيل الفيديو/);
  assert.match(message.textContent, /الرابط|المصدر/);
  media.dispatchEvent(new page.w.Event('error'));
  assert.equal(el(page, 'recordedPlayer').querySelectorAll('p').length, 1);
  assert.equal(page.map.get(KEY), before);
});

test('renderRecorded/renderAll, filtering, and same-source metadata refresh retain the existing media DOM node', t => {
  const map = mapFor(recordingState());
  const page = openPage(t, 'student', { map });
  const admin = openPage(t, 'admin', { map });
  page.w.openRecordedVideo('rec-mp4');
  const media = player(page);
  media.currentTime = 23;
  page.w.renderRecorded();
  page.w.renderAll();
  select(page, 'recordedChannelFilter', 'ch-math');
  input(page, 'recordedSearch', 'BETA');
  assert.equal(player(page), media);
  assert.equal(media.currentTime, 23);
  const updated = state(admin);
  updated.videos.find(video => video.id === 'rec-mp4').title = 'عنوان محدّث لنفس التسجيل';
  admin.w.saveState(updated);
  notify(page, admin);
  assert.equal(player(page), media, 'An unrelated render must not restart a playing recording');
  assert.equal(media.currentTime, 23);
  assert.equal(el(page, 'recordedPlayerTitle').textContent, 'عنوان محدّث لنفس التسجيل');
  assert.equal(page.mediaCalls.filter(call => call.element === media).length, 0);
});

for (const id of ['rec-mp4', 'rec-youtube']) {
  test(`closing ${id} removes playback and clears its source`, t => {
    const page = openPage(t, 'student', { map: mapFor(recordingState()) });
    page.w.openRecordedVideo(id);
    const media = player(page);
    const close = el(page, 'recordedPlayerPanel').querySelector('button');
    runHandler(page, close);
    assertNoPlayer(page);
    assertStopped(page, media);
    page.w.renderRecorded();
    assertNoPlayer(page);
  });
}

test('navigating away stops native recorded playback and does not remount it on return', t => {
  const page = openPage(t, 'student', { map: mapFor(recordingState()) });
  page.w.openRecordedVideo('rec-mp4');
  const media = player(page);
  page.w.showPage('live');
  assertNoPlayer(page);
  assertStopped(page, media);
  page.w.showPage('recorded');
  assertNoPlayer(page);
});

for (const status of ['rejected', 'pending']) {
  test(`storage refresh removes and stops active playback when administration changes approval to ${status}`, t => {
    const map = mapFor(recordingState());
    const student = openPage(t, 'student', { map });
    const admin = openPage(t, 'admin', { map });
    student.w.openRecordedVideo('rec-mp4');
    const media = player(student);
    if (status === 'rejected') admin.w.setVidStatus('rec-mp4', status);
    else {
      // Model another authorized tab writing a pending moderation state; the
      // current admin UI intentionally exposes only approve/reject controls.
      const updated = state(admin);
      updated.videos.find(video => video.id === 'rec-mp4').status = status;
      admin.w.saveState(updated);
    }
    notify(student, admin);
    assertNoPlayer(student);
    assert.equal(titles(student).includes('مراجعة الذكاء ALPHA'), false);
    assert.equal(student.w.openRecordedVideo('rec-mp4'), false);
    assert.ok(el(student, 'recordedFeedback').textContent.trim());
    assertStopped(student, media);
  });
}

test('a deleted channel invalidates its already-open approved recording on storage refresh', t => {
  const map = mapFor(recordingState());
  const student = openPage(t, 'student', { map });
  const admin = openPage(t, 'admin', { map });
  student.w.openRecordedVideo('rec-youtube');
  const media = player(student);
  const updated = state(admin);
  updated.channels = updated.channels.filter(channel => channel.id !== 'ch-ai');
  admin.w.saveState(updated);
  notify(student, admin);
  assertNoPlayer(student);
  assert.equal(titles(student).includes('درس YouTube GAMMA'), false);
  assertStopped(student, media);
});

// Filtering is independent of the live-channel selection and approval gate.
test('channel filter and trimmed case-insensitive title search compose and update approved counts', t => {
  const page = openPage(t, 'student', { map: mapFor(recordingState()), hash: '#recorded' });
  select(page, 'recordedChannelFilter', 'ch-ai');
  assert.deepEqual(titles(page), ['مراجعة الذكاء ALPHA', 'درس YouTube GAMMA']);
  assert.match(el(page, 'recordedCount').textContent, /^2\s/);
  input(page, 'recordedSearch', '  aLpHa  ');
  assert.deepEqual(titles(page), ['مراجعة الذكاء ALPHA']);
  assert.match(el(page, 'recordedCount').textContent, /^1\s/);
  input(page, 'recordedSearch', 'الكسور');
  assert.deepEqual(titles(page), []);
  assert.match(el(page, 'recordedVideosGrid').textContent, /لا توجد دروس معتمدة مطابقة/);
  select(page, 'recordedChannelFilter', 'all');
  assert.deepEqual(titles(page), ['شرح الكسور BETA']);
  input(page, 'recordedSearch', 'مربي الاختبار');
  assert.deepEqual(titles(page), [], 'Search is for the title, not uploader metadata');
  input(page, 'recordedSearch', '');
  assert.equal(titles(page).length, 5);
});

test('storage refresh preserves an existing Recorded channel filter/search and adds new channel options', t => {
  const map = mapFor(recordingState());
  const student = openPage(t, 'student', { map, hash: '#recorded' });
  const admin = openPage(t, 'admin', { map });
  select(student, 'recordedChannelFilter', 'ch-math');
  input(student, 'recordedSearch', 'BETA');
  const updated = state(admin);
  updated.channels.push({ ...updated.channels[0], id: 'ch-new', name: 'قناة جديدة للاختبار' });
  admin.w.saveState(updated);
  notify(student, admin);
  assert.equal(el(student, 'recordedChannelFilter').value, 'ch-math');
  assert.equal(el(student, 'recordedSearch').value, 'BETA');
  assert.ok([...el(student, 'recordedChannelFilter').options].some(option => option.value === 'ch-new'));
  assert.deepEqual(titles(student), ['شرح الكسور BETA']);
});

const acceptedSources = [
  ['trimmed HTTPS MP4', `  ${MP4}  `, 'video', MP4, MP4],
  ['HTTPS WebM', WEBM, 'video', WEBM, WEBM],
  ['HTTPS OGV with query/hash', 'https://media.example.test/course/clip.OGV?version=1#chapter', 'video', 'https://media.example.test/course/clip.OGV?version=1#chapter', 'https://media.example.test/course/clip.OGV?version=1#chapter'],
  ['bundled relative media', 'assets/recordings/lesson.mp4', 'video', 'assets/recordings/lesson.mp4', 'assets/recordings/lesson.mp4'],
  ['bundled root-relative media', '/assets/recordings/lesson.webm', 'video', '/assets/recordings/lesson.webm', '/assets/recordings/lesson.webm'],
  ['YouTube watch', YOUTUBE, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['mobile YouTube watch', `https://m.youtube.com/watch?v=${VIDEO_ID}&t=12`, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['YouTube short link', `https://youtu.be/${VIDEO_ID}?t=12`, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['YouTube shorts', `https://www.youtube.com/shorts/${VIDEO_ID}`, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['YouTube live', `https://www.youtube.com/live/${VIDEO_ID}`, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['YouTube embed', `https://www.youtube.com/embed/${VIDEO_ID}?autoplay=1`, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['YouTube nocookie embed', `${YOUTUBE_EMBED}?autoplay=1`, 'youtube', YOUTUBE_EMBED, YOUTUBE],
  ['Vimeo numeric source', VIMEO, 'vimeo', VIMEO_EMBED, VIMEO],
  ['Vimeo embedded source', `${VIMEO_EMBED}?autoplay=1`, 'vimeo', VIMEO_EMBED, VIMEO],
];

test('safe direct/provider sources are normalized by the real shared parser', async t => {
  const page = openPage(t, 'student');
  const before = page.map.get(KEY);
  for (const [name, raw, type, url, sourceUrl] of acceptedSources) {
    await t.test(name, () => {
      assert.deepEqual(plain(page.w.parseVideoSource(raw)), { type, url, sourceUrl });
      assert.deepEqual(plain(page.w.parseVideoSource(sourceUrl)), { type, url, sourceUrl }, 'Normalization must be idempotent');
    });
  }
  assert.equal(page.map.get(KEY), before, 'Parsing is pure');
});

const rejectedSources = [
  ['empty', ''], ['whitespace', '  \t  '], ['null', null], ['missing', undefined],
  ['javascript protocol', 'javascript:alert(1)'],
  ['data protocol', 'data:video/mp4;base64,AAAA'],
  ['blob protocol', 'blob:https://academy.test/123'],
  ['file protocol', 'file:///tmp/lesson.mp4'],
  ['HTTP direct media', 'http://media.example.test/lesson.mp4'],
  ['FTP direct media', 'ftp://media.example.test/lesson.mp4'],
  ['protocol-relative external URL', '//media.example.test/lesson.mp4'],
  ['credentials on direct media', 'https://user:secret@media.example.test/lesson.mp4'],
  ['credentials on YouTube', `https://user:secret@www.youtube.com/watch?v=${VIDEO_ID}`],
  ['credentials on Vimeo', 'https://user:secret@vimeo.com/123456789'],
  ['arbitrary external webpage', 'https://media.example.test/course'],
  ['unrecognized iframe webpage', 'https://embed.example.test/player.html?id=123'],
  ['deceptive provider hostname', `https://youtube.com.attacker.test/watch?v=${VIDEO_ID}`],
  ['YouTube missing ID', 'https://www.youtube.com/watch'],
  ['YouTube short ID', 'https://youtu.be/short'],
  ['YouTube overlong ID', 'https://youtu.be/TestVideo01extra'],
  ['YouTube malformed ID', 'https://www.youtube.com/embed/invalid!id?x=1'],
  ['YouTube encoded malformed ID', 'https://www.youtube.com/watch?v=TestVideo%2F1'],
  ['unsupported YouTube channel URL', 'https://www.youtube.com/channel/not-a-video'],
  ['unsupported YouTube media-looking URL', 'https://www.youtube.com/not-a-video.mp4'],
  ['unsupported nocookie media-looking URL', 'https://www.youtube-nocookie.com/not-a-video.mp4'],
  ['Vimeo missing ID', 'https://vimeo.com/'],
  ['Vimeo nonnumeric ID', 'https://vimeo.com/not-a-number'],
  ['Vimeo overlong ID', 'https://player.vimeo.com/video/1234567890123'],
  ['relative media outside assets', 'recordings/lesson.mp4'],
  ['root path outside assets', '/recordings/lesson.mp4'],
  ['asset traversal', 'assets/../private/lesson.mp4'],
  ['root asset traversal', '/assets/../../lesson.mp4'],
  ['encoded asset traversal', 'assets/%2e%2e/private/lesson.mp4'],
  ['encoded asset slash', 'assets/recordings%2flesson.mp4'],
  ['backslash path', 'assets\\recordings\\lesson.mp4'],
  ['unsupported asset extension', 'assets/recordings/lesson.html'],
  ['embedded control character', 'https://media.example.test/les\nson.mp4'],
  ['malformed hostname', 'https://%/lesson.mp4'],
  ['malformed port', 'https://media.example.test:invalid/lesson.mp4'],
];

test('unsafe protocols, credentials, malformed provider IDs, internal paths and unknown URLs are rejected', async t => {
  const page = openPage(t, 'student');
  const before = page.map.get(KEY);
  for (const [name, raw] of rejectedSources) {
    await t.test(name, () => assert.equal(page.w.parseVideoSource(raw), null, `Must reject ${String(raw)}`));
  }
  assert.equal(page.map.get(KEY), before);
});

test('an unsafe stored source is disabled and never mounted even when the record is approved', t => {
  const data = recordingState();
  data.videos.find(video => video.id === 'rec-mp4').sourceUrl = 'javascript:window.recordedInjected=true';
  const page = openPage(t, 'student', { map: mapFor(data), hash: '#recorded' });
  assert.equal(recordedCard(page, 'مراجعة الذكاء ALPHA').querySelector('button').disabled, true);
  assert.equal(page.w.openRecordedVideo('rec-mp4'), false);
  assertNoPlayer(page);
  assert.equal(page.w.recordedInjected, undefined);
});

test('recorded titles and metadata are escaped rather than becoming markup or handlers', t => {
  const data = recordingState();
  const payload = '<img src=x onerror="window.recordedInjected=true"> & "درس"';
  data.videos.find(video => video.id === 'rec-mp4').title = payload;
  data.videos.find(video => video.id === 'rec-mp4').uploader = payload;
  const page = openPage(t, 'student', { map: mapFor(data), hash: '#recorded' });
  assert.ok(recordedCard(page, payload).textContent.includes(payload));
  assert.equal(el(page, 'recordedVideosGrid').querySelector('img, script, iframe, svg, [onerror]'), null);
  page.w.openRecordedVideo('rec-mp4');
  assert.equal(el(page, 'recordedPlayerTitle').textContent, payload);
  assert.equal(el(page, 'recordedPlayerTitle').querySelector('*'), null);
  assert.equal(page.w.recordedInjected, undefined);
});

// Educator submission keeps source optional and uses the same validator.
for (const [name, source, normalized] of [
  ['no optional source', '', ''],
  ['trimmed MP4', `  ${MP4}  `, MP4],
  ['YouTube nocookie', `${YOUTUBE_EMBED}?autoplay=1`, YOUTUBE],
  ['Vimeo embed', `${VIMEO_EMBED}?autoplay=1`, VIMEO],
]) {
  test(`educator submission accepts ${name}, normalizes it and remains pending until approved`, t => {
    const map = mapFor(recordingState());
    const educator = openPage(t, 'educator', { map });
    const before = state(educator);
    assert.equal(el(educator, 'vidSourceUrl').required, false);
    select(educator, 'educatorChannelSelect', 'ch-math');
    const quality = el(educator, 'vidQuality').options[1].value;
    el(educator, 'vidQuality').value = quality;
    submitVideo(educator, { source });
    const after = stored(map);
    const added = after.videos[0];
    assert.equal(after.videos.length, before.videos.length + 1);
    assert.equal(added.title, 'درس مسجل للاختبار');
    assert.equal(added.duration, '17 د');
    assert.equal(added.channelId, 'ch-math');
    assert.equal(added.quality, quality);
    assert.equal(added.sourceUrl, normalized);
    assert.equal(added.status, 'pending');
    assert.equal(added.uploader, before.channels.find(channel => channel.id === 'ch-math').educatorName);
    assert.ok(added.id && !before.videos.some(video => video.id === added.id));
    assert.deepEqual(after.videos.slice(1), before.videos);
    assert.deepEqual(after.channels, before.channels);
    assert.deepEqual(after.favorites, before.favorites);
    assert.deepEqual(after.enrolledLive, before.enrolledLive);
    for (const id of ['vidTitle', 'vidDuration', 'vidSourceUrl']) assert.equal(el(educator, id).value, '');
    const student = openPage(t, 'student', { map, hash: '#recorded' });
    assert.equal(titles(student).includes(added.title), false);
    assert.equal(student.w.openRecordedVideo(added.id), false);
    assertNoPlayer(student);
  });
}

for (const source of ['javascript:alert(1)', 'https://user:secret@media.example.test/lesson.mp4', 'https://www.youtube.com/watch?v=bad', 'https://unrecognized.example.test/player']) {
  test(`invalid educator source has visible feedback and does not mutate any stored data: ${source}`, t => {
    const page = openPage(t, 'educator', { map: mapFor(recordingState()) });
    const before = page.map.get(KEY);
    submitVideo(page, { source });
    assert.equal(page.map.get(KEY), before);
    assert.equal(page.alerts.length, 1);
    assert.ok(page.alerts[0].trim());
    assert.equal(el(page, 'vidTitle').value.trim(), 'درس مسجل للاختبار');
    assert.equal(el(page, 'vidSourceUrl').value, source);
  });
}

// Administration can attach/remove a source on a legacy record without changing
// approval, other metadata, saved extensions, favorites or live registrations.
test('admin attaches a normalized safe source to a legacy approved record and student storage refresh enables playback', t => {
  const data = recordingState();
  data.customRootMetadata = { preserved: true };
  data.videos.find(video => video.id === 'rec-legacy').customMetadata = { preserved: ['old', 7] };
  const map = mapFor(data);
  const student = openPage(t, 'student', { map, hash: '#recorded' });
  const admin = openPage(t, 'admin', { map });
  const before = state(admin);
  assert.equal(recordedCard(student, 'سجل قديم بلا مصدر').querySelector('button').disabled, true);
  const sourceInput = input(admin, 'video-source-rec-legacy', `  ${YOUTUBE_EMBED}?autoplay=1  `);
  const row = sourceInput.closest('#moderationList > div');
  assert.ok(row);
  const save = [...row.querySelectorAll('button[onclick]')]
    .find(button => button.getAttribute('onclick').startsWith('saveAdminVideoSource('));
  assert.ok(save);
  runHandler(admin, save);
  const expected = plain(before);
  expected.videos.find(video => video.id === 'rec-legacy').sourceUrl = YOUTUBE;
  assert.deepEqual(stored(map), expected, 'Source editing must preserve every unrelated field');
  assert.equal(el(admin, 'video-source-rec-legacy').value, YOUTUBE);
  notify(student, admin);
  assert.equal(recordedCard(student, 'سجل قديم بلا مصدر').querySelector('button').disabled, false);
  assert.equal(student.w.openRecordedVideo('rec-legacy'), true);
  assert.equal(player(student).getAttribute('src'), YOUTUBE_EMBED);
  admin.w.previewAdminVideo('rec-legacy');
  assert.equal(el(admin, 'adminVideoPreview').classList.contains('hidden'), false);
  assert.equal(el(admin, 'adminVideoPreview').querySelector('iframe').getAttribute('src'), YOUTUBE_EMBED);
});

test('admin removes a source without deleting legacy metadata and student refresh stops the active video', t => {
  const data = recordingState();
  data.videos.find(video => video.id === 'rec-legacy').sourceUrl = MP4;
  const map = mapFor(data);
  const student = openPage(t, 'student', { map, hash: '#recorded' });
  const admin = openPage(t, 'admin', { map });
  const before = state(admin);
  student.w.openRecordedVideo('rec-legacy');
  const media = player(student);
  input(admin, 'video-source-rec-legacy', '   ');
  assert.equal(admin.w.saveAdminVideoSource('rec-legacy'), true);
  const expected = plain(before);
  expected.videos.find(video => video.id === 'rec-legacy').sourceUrl = '';
  assert.deepEqual(stored(map), expected);
  notify(student, admin);
  assert.equal(recordedCard(student, 'سجل قديم بلا مصدر').querySelector('button').disabled, true);
  assertNoPlayer(student);
  assert.ok(el(student, 'recordedFeedback').textContent.trim());
  assertStopped(student, media);
});

test('admin source replacement refreshes the existing player to the new validated source', t => {
  const map = mapFor(recordingState());
  const student = openPage(t, 'student', { map });
  const admin = openPage(t, 'admin', { map });
  student.w.openRecordedVideo('rec-mp4');
  const previous = player(student);
  input(admin, 'video-source-rec-mp4', VIMEO_EMBED);
  assert.equal(admin.w.saveAdminVideoSource('rec-mp4'), true);
  notify(student, admin);
  assert.equal(player(student).tagName, 'IFRAME');
  assert.equal(player(student).getAttribute('src'), VIMEO_EMBED);
  assert.equal(el(student, 'recordedPlayerPanel').classList.contains('hidden'), false);
  assertStopped(student, previous);
});

for (const source of ['data:video/mp4;base64,AAAA', 'http://media.example.test/lesson.mp4', 'https://user:secret@media.example.test/lesson.mp4', 'https://vimeo.com/not-numeric', 'https://unrecognized.example.test/embed']) {
  test(`invalid admin source is rejected without changing old source or metadata: ${source}`, t => {
    const map = mapFor(recordingState());
    const admin = openPage(t, 'admin', { map });
    const before = map.get(KEY);
    input(admin, 'video-source-rec-mp4', source);
    assert.equal(admin.w.saveAdminVideoSource('rec-mp4'), false);
    assert.equal(map.get(KEY), before);
    assert.equal(admin.alerts.length, 1);
    assert.ok(admin.alerts[0].trim());
    assert.equal(el(admin, 'video-source-rec-mp4').value, source);
  });
}

test('unknown administrative video source ID cannot mutate state or throw', t => {
  const page = openPage(t, 'admin', { map: mapFor(recordingState()) });
  const before = page.map.get(KEY);
  assert.equal(page.w.saveAdminVideoSource('missing-video'), false);
  assert.equal(page.map.get(KEY), before);
});

test('old saved videos and unrelated favorites/registrations/extensions survive all Recorded renders and reopening', t => {
  const data = defaultState();
  data.favorites = { channels: ['ch-math'], subjects: ['الرياضيات'], educators: ['ed-2'] };
  data.enrolledLive = ['ch-math'];
  data.followedChannels = ['ch-ped'];
  data.oldMetadata = { imported: 'keep' };
  data.videos[0].oldMetadata = { chapter: 2 };
  const map = mapFor(data);
  const before = map.get(KEY);
  const student = openPage(t, 'student', { map, hash: '#recorded' });
  student.w.renderRecorded();
  student.w.renderAll();
  student.w.openChannelRecordings('ch-math');
  student.w.closeRecordedVideo();
  const educator = openPage(t, 'educator', { map });
  educator.w.renderEducator();
  const admin = openPage(t, 'admin', { map });
  admin.w.renderAdmin();
  const reopened = openPage(t, 'student', { map, hash: '#recorded' });
  assert.deepEqual(state(reopened), data);
  assert.equal(map.get(KEY), before);
  assert.equal(recordedCard(reopened, data.videos[0].title).querySelector('button').disabled, true);
});

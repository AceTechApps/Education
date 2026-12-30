const CHANNELS_KEY = 'qarah_channels_v1'; // Preserve the original local backup, never overwrite it.
let memoryState = { channels: [], videos: [], favorites: { channels: [], subjects: [], educators: [] }, enrolledLive: [], followedChannels: [], liveMessages: [], users: [], roleRequests: [] };
function cloneState(value) { return JSON.parse(JSON.stringify(value)); }
function normalizeState(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.channels) || !Array.isArray(value.videos)) throw new Error('لم ترسل الخدمة بيانات أكاديمية صالحة.');
  const st = cloneState(value);
  st.favorites = st.favorites && typeof st.favorites === 'object' ? st.favorites : {};
  for (const type of ['channels', 'subjects', 'educators']) if (!Array.isArray(st.favorites[type])) st.favorites[type] = [];
  for (const key of ['enrolledLive', 'liveMessages', 'followedChannels', 'users', 'roleRequests']) if (!Array.isArray(st[key])) st[key] = [];
  st.channels = st.channels.filter(c => c && typeof c.id === 'string').map(c => ({ ...c, registeredCount: Math.max(0, Number(c.registeredCount) || 0) }));
  st.videos = st.videos.filter(v => v && typeof v.id === 'string');
  return st;
}
function loadState() { return cloneState(memoryState); } // Rendering only; no browser-authoritative reads/writes.
function setAcademySnapshot(st) { memoryState = normalizeState(st); }
function clearAcademySnapshot() { memoryState = normalizeState({ channels: [], videos: [] }); }
function escapeHtml(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
function handlerValue(value) { return encodeURIComponent(String(value)).replace(/'/g, '%27'); }
function makeId(prefix) { return prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)); }
async function toggleFav(type, id) {
  if (!['channels', 'subjects', 'educators'].includes(type)) return false;
  const st = loadState();
  return AcademyAPI.action('/api/preferences', { method: 'PUT', body: { kind: 'favorite', type, id, enabled: !st.favorites[type].includes(id) } });
}
async function toggleFollow(id) {
  const st = loadState(); if (!st.channels.some(c => c.id === id)) return false;
  return AcademyAPI.action('/api/preferences', { method: 'PUT', body: { kind: 'follow', id, enabled: !st.followedChannels.includes(id) } });
}
async function toggleEnrollLive(id) {
  const st = loadState(); if (!st.channels.some(c => c.id === id)) return false;
  return AcademyAPI.action('/api/preferences', { method: 'PUT', body: { kind: 'registration', id, enabled: !st.enrolledLive.includes(id) } });
}
function setupNavigation(pages, fallback, render) {
  const view = document.body.dataset.role;
  function restore() { if (!AcademyAPI.isReady()) return; const p = location.hash.slice(1); showPage(pages.includes(p) ? p : fallback); }
  window.addEventListener('hashchange', () => { restore(); AcademyAPI.refresh(); });
  AcademyAPI.init(view, () => { const p = location.hash.slice(1); showPage(pages.includes(p) ? p : fallback, false); });
}
function exportLegacyBackup() {
  try {
    const raw = localStorage.getItem(CHANNELS_KEY);
    if (!raw) { AcademyAPI.feedback('لا توجد بيانات قديمة محفوظة في هذا المتصفح. لا يمكن استرجاع بيانات متصفح آخر.'); return false; }
    // Export the exact local contents, even if malformed; never modify the original key.
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'qarah-local-backup.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); AcademyAPI.feedback('تم تصدير نسخة محلية فقط؛ لم تُستورد بيانات أو صلاحيات إلى الخادم.', true); return true;
  } catch { AcademyAPI.feedback('تعذر قراءة النسخة القديمة من هذا المتصفح.'); return false; }
}
async function importLegacyPreferences() {
  if (!AcademyAPI.isReady()) { AcademyAPI.feedback('سجّل الدخول أولاً لاستيراد تفضيلاتك إلى حسابك الحالي.'); return false; }
  try {
    const raw = localStorage.getItem(CHANNELS_KEY); if (!raw) throw new Error('لا توجد تفضيلات قديمة في هذا المتصفح.');
    const legacy = JSON.parse(raw);
    const strings = arr => Array.isArray(arr) ? arr.filter(x => typeof x === 'string').slice(0, 500) : [];
    const preferences = { favorites: { channels: strings(legacy?.favorites?.channels), subjects: strings(legacy?.favorites?.subjects), educators: strings(legacy?.favorites?.educators) }, followedChannels: strings(legacy?.followedChannels), enrolledLive: strings(legacy?.enrolledLive) };
    if (!confirm('استيراد مفضلتك ومتابعاتك وتسجيلاتك إلى حسابك الحالي فقط؟ يتحقق الخادم من المراجع الموجودة، ولا تُستورد قنوات أو فيديوهات أو أدوار أو اعتمادات.')) return false;
    return await AcademyAPI.action('/api/preferences/import', { method: 'POST', body: preferences }, 'تم التحقق من تفضيلاتك واستيراد المراجع المسموح بها إلى حسابك. بقيت النسخة المحلية دون تغيير.');
  } catch (error) { AcademyAPI.feedback('تعذر استيراد التفضيلات: ' + error.message); return false; }
}
function safePublicHttps(raw) {
  if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw)) return null;
  let u; try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host) || /(^|\.)(localhost|local|internal|lan|home)$/.test(host) || (u.port && u.port !== '443')) return null;
  return u;
}
function parseVideoSource(value) {
  const raw = String(value || '').trim();
  if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw)) return null;
  if (/^(?:\/?assets\/)/.test(raw)) {
    if (raw.includes('..') || /%2e|%2f|%5c/i.test(raw) || !/\.(mp4|webm|ogv)(?:[?#]|$)/i.test(raw)) return null;
    return { type: 'video', url: raw, sourceUrl: raw };
  }
  const u = safePublicHttps(raw); if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  let id;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else if (/^\/(embed|shorts|live)\//.test(u.pathname)) id = u.pathname.split('/')[2];
  }
  if (id != null) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    return { type: 'youtube', url: 'https://www.youtube-nocookie.com/embed/' + id, sourceUrl: 'https://www.youtube.com/watch?v=' + id };
  }
  if (['youtu.be', 'youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) return null;
  if (['vimeo.com', 'player.vimeo.com'].includes(host)) {
    id = u.pathname.split('/').filter(Boolean).pop();
    if (!/^\d{1,12}$/.test(id || '')) return null;
    return { type: 'vimeo', url: 'https://player.vimeo.com/video/' + id, sourceUrl: 'https://vimeo.com/' + id };
  }
  if (!/\.(mp4|webm|ogv)$/i.test(u.pathname)) return null;
  return { type: 'video', url: u.href, sourceUrl: u.href };
}
function approvedVideos(st) { return st.videos.filter(v => v.status === 'approved' && st.channels.some(c => c.id === v.channelId)); }
function hasVideoSource(v) { return !!(v.hasUpload || v.uploadId || parseVideoSource(v.sourceUrl)); }
// Signed extensionless playback is accepted only inside the authenticated endpoint flow below.
(() => {
  const players = new Map();
  let playbackEpoch = 0;
  function fingerprint(v) { return JSON.stringify([v.status, v.sourceUrl || '', v.uploadId || '', !!v.hasUpload, v.sourceRevision || '']); }
  function clear(container) {
    if (!container) return;
    playbackEpoch++; players.delete(container);
    for (const media of container.querySelectorAll('video')) {
      media.pause(); media.removeAttribute('src');
      for (const source of media.querySelectorAll('source')) source.removeAttribute('src');
      media.load();
    }
    for (const frame of container.querySelectorAll('iframe')) frame.src = 'about:blank';
    container.replaceChildren(); container.dataset.mediaKey = '';
  }
  function mount(container, video, source) {
    if (!source) { clear(container); return false; }
    const key = video.id + ':' + source.url;
    if (container.dataset.mediaKey === key && container.firstElementChild) return true;
    clear(container); container.dataset.mediaKey = key;
    let element;
    if (source.type === 'video') {
      element = document.createElement('video'); element.controls = true; element.preload = 'metadata'; element.setAttribute('playsinline', '');
      element.className = 'block w-full aspect-video rounded-xl bg-black';
      element.addEventListener('error', () => {
        if (container.querySelector('p')) return;
        const message = document.createElement('p'); message.className = 'p-3 text-sm text-amber-200';
        message.textContent = 'تعذر تشغيل الفيديو. يرجى التحقق من توفر الملف لدى المصدر أو إعادة فتح التسجيل لتجديد الإذن.'; container.append(message);
      });
    } else {
      element = document.createElement('iframe'); element.title = video.title || 'مشغل الدرس المسجل'; element.className = 'block w-full aspect-video rounded-xl border-0 bg-black';
      element.allow = 'fullscreen; picture-in-picture; encrypted-media'; element.setAttribute('allowfullscreen', ''); element.referrerPolicy = 'strict-origin-when-cross-origin';
    }
    element.src = source.url; container.append(element); return true;
  }
  window.clearRecordedMedia = clear;
  window.mountRecordedMedia = (container, video) => mount(container, video, parseVideoSource(video.sourceUrl));
  window.stopAcademyPlayers = () => {
    playbackEpoch++;
    for (const container of document.querySelectorAll('#recordedPlayer, #educatorVideoPreview, #adminVideoPreview')) clear(container);
    for (const panel of document.querySelectorAll('#recordedPlayerPanel, #educatorVideoPreview, #adminVideoPreview')) panel.classList.add('hidden');
  };
  window.syncAcademyPlayers = st => {
    for (const [container, record] of players) {
      const video = st.videos.find(v => v.id === record.id && st.channels.some(c => c.id === v.channelId));
      if (!video || !hasVideoSource(video) || fingerprint(video) !== record.fingerprint) {
        clear(container); container.classList.add('hidden');
        if (container.id === 'recordedPlayer') document.getElementById('recordedPlayerPanel').classList.add('hidden');
        AcademyAPI.feedback('تغيرت حالة التسجيل أو مصدره، أو سُحبت صلاحية الوصول إليه. أعد فتحه للتحقق من الإذن.');
      }
    }
  };
  window.requestVideoPlayback = async (container, video) => {
    if (!AcademyAPI.isReady() || !hasVideoSource(video)) return false;
    const epoch = ++playbackEpoch;
    try {
      const response = await AcademyAPI.json('/api/videos/' + encodeURIComponent(video.id) + '/playback');
      if (epoch !== playbackEpoch || !AcademyAPI.isReady()) return false;
      let source = parseVideoSource(response.sourceUrl);
      if (!source) {
        const url = safePublicHttps(String(response.sourceUrl || ''));
        // Only an uploaded recording may use an extensionless signed HTTPS video URL.
        if (url && (video.hasUpload || video.uploadId)) source = { type: 'video', url: url.href, sourceUrl: url.href };
      }
      if (!source) throw new Error('لم ترسل الخدمة مصدراً آمناً قابلاً للتشغيل.');
      const mounted = mount(container, video, source);
      if (mounted) { players.set(container, { id: video.id, fingerprint: fingerprint(video) }); container.classList.remove('hidden'); }
      return mounted;
    } catch (error) { if (epoch === playbackEpoch) { clear(container); AcademyAPI.feedback(error.message); } return false; }
  };
})();

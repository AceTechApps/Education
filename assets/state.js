const CHANNELS_KEY = 'qarah_channels_v1';
  const DEFAULT_STATE = {
    channels: [
      { id: 'ch-ai', name: 'قناة الذكاء الاصطناعي التربوي', subject: 'الذكاء الاصطناعي', educatorId: 'ed-1', educatorName: 'د. سامر الحسن', exp: '11 سنة خبرة • دكتوراه في تقنيات التعليم', bio: 'متخصص في دمج الذكاء الاصطناعي التوليدي في تحضير الدروس وتصميم الاختبارات التفاعلية للمدارس.', live: true, liveTopic: 'بث مباشر: بناء اختبارات ذكية خلال 5 دقائق', registeredCount: 42, rating: '4.9' },
      { id: 'ch-math', name: 'قناة الرياضيات التفاعلية', subject: 'الرياضيات', educatorId: 'ed-2', educatorName: 'أ. ريم المحمود', exp: '8 سنوات خبرة • مشرفة مناهج القلمون', bio: 'تبسيط المفاهيم الجبرية والهندسية عبر شروحات مرئية قصيرة تناسب الإنترنت الضعيف.', live: false, liveTopic: 'الجلسة القادمة: الخميس 18:00', registeredCount: 58, rating: '4.8' },
      { id: 'ch-ped', name: 'قناة طرائق التدريس وإدارة الصف', subject: 'طرائق التدريس', educatorId: 'ed-3', educatorName: 'أ. محمود الخطيب', exp: '14 سنة خبرة • مدرب معتمد', bio: 'استراتيجيات التعلم النشط، إدارة الصفوف الكبيرة، وتفعيل المشاركة الصفية.', live: true, liveTopic: 'بث مباشر: إدارة الصف بدون توتر', registeredCount: 31, rating: '4.9' }
    ],
    videos: [
      { id: 'v1', channelId: 'ch-ai', title: 'مقدمة في هندسة الأوامر للمعلمين', duration: '12 د', quality: '240p / PDF', status: 'approved', uploader: 'د. سامر الحسن' },
      { id: 'v2', channelId: 'ch-math', title: 'تبسيط الكسور عبر النماذج البصرية', duration: '9 د', quality: '240p / صوت', status: 'approved', uploader: 'أ. ريم المحمود' },
      { id: 'v3', channelId: 'ch-ped', title: 'تصميم أنشطة المجموعات الصغيرة', duration: '14 د', quality: '240p / PDF', status: 'pending', uploader: 'أ. محمود الخطيب' }
    ],
    favorites: {
      channels: ['ch-ai'],
      subjects: ['الذكاء الاصطناعي'],
      educators: ['ed-1']
    },
    enrolledLive: ['ch-ai'],
    liveMessages: [
      { channelId: 'ch-ai', sender: 'أ. ريم المحمود', text: 'هل يمكن تطبيق هذا النموذج على مادة العلوم؟', time: '04:20' },
      { channelId: 'ch-ai', sender: 'د. سامر الحسن', text: 'نعم بالتأكيد، سنعرض مثالاً عملياً بعد دقيقتين.', time: '04:22' }
    ]
  };


  let memoryState = null;
  function cloneState(value) { return JSON.parse(JSON.stringify(value)); }
  function normalizeState(st) {
    if (!st || typeof st !== 'object' || !Array.isArray(st.channels) || !Array.isArray(st.videos)) st = cloneState(DEFAULT_STATE);
    st.favorites = st.favorites && typeof st.favorites === 'object' ? st.favorites : {};
    for (const type of ['channels', 'subjects', 'educators']) if (!Array.isArray(st.favorites[type])) st.favorites[type] = [];
    for (const key of ['enrolledLive', 'liveMessages', 'followedChannels']) if (!Array.isArray(st[key])) st[key] = [];
    st.channels = st.channels.filter(c => c && typeof c.id === 'string').map(c => ({...c, registeredCount: Math.max(0, Number(c.registeredCount) || 0)}));
    st.videos = st.videos.filter(v => v && typeof v.id === 'string');
    return st;
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(CHANNELS_KEY);
      const st = normalizeState(raw ? JSON.parse(raw) : cloneState(DEFAULT_STATE));
      memoryState = cloneState(st);
      if (!raw) localStorage.setItem(CHANNELS_KEY, JSON.stringify(st));
      return st;
    } catch (e) { return normalizeState(cloneState(memoryState || DEFAULT_STATE)); }
  }
  function saveState(st) {
    memoryState = normalizeState(cloneState(st));
    try { localStorage.setItem(CHANNELS_KEY, JSON.stringify(memoryState)); return true; }
    catch (e) { alert('تعذر الحفظ الدائم في هذا المتصفح. التغييرات مؤقتة حتى إغلاق الصفحة.'); return false; }
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function handlerValue(value) { return encodeURIComponent(String(value)).replace(/'/g, '%27'); }
  function makeId(prefix) { return prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)); }
  function toggleFav(type, id) {
    const st = loadState();
    if (!['channels', 'subjects', 'educators'].includes(type)) return st;
    const arr = st.favorites[type]; const idx = arr.indexOf(id);
    if (idx >= 0) arr.splice(idx, 1); else arr.push(id);
    saveState(st); return st;
  }
  function toggleFollow(channelId) {
    const st = loadState();
    if (!st.channels.some(c => c.id === channelId)) return st;
    const idx = st.followedChannels.indexOf(channelId);
    if (idx >= 0) st.followedChannels.splice(idx, 1); else st.followedChannels.push(channelId);
    saveState(st); return st;
  }
  function toggleEnrollLive(channelId) {
    const st = loadState(); const ch = st.channels.find(c => c.id === channelId);
    if (!ch) return st;
    const idx = st.enrolledLive.indexOf(channelId);
    if (idx >= 0) { st.enrolledLive.splice(idx, 1); ch.registeredCount = Math.max(0, ch.registeredCount - 1); }
    else { st.enrolledLive.push(channelId); ch.registeredCount += 1; }
    saveState(st); return st;
  }

  function setupNavigation(pages, fallback, render) {
    function restore() { const p = location.hash.slice(1); showPage(pages.includes(p) ? p : fallback); }
    window.addEventListener('hashchange', restore);
    window.addEventListener('storage', event => { if (event.key === CHANNELS_KEY || event.key === null) render(); });
    window.addEventListener('pageshow', render);
    restore();
  }

  function parseVideoSource(value) {
    const raw = String(value || '').trim();
    if (!raw || /[\u0000-\u001f\u007f\\]/.test(raw)) return null;
    if (/^(?:\/?assets\/)/.test(raw)) {
      if (raw.includes('..') || /%2e|%2f|%5c/i.test(raw) || !/\.(mp4|webm|ogv)(?:[?#]|$)/i.test(raw)) return null;
      return { type: 'video', url: raw, sourceUrl: raw };
    }
    let u; try { u = new URL(raw); } catch (e) { return null; }
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    let id;
    if (host === 'youtu.be') id = u.pathname.split('/')[1];
    else if (['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)) {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else if (/^\/(embed|shorts|live)\//.test(u.pathname)) id = u.pathname.split('/')[2];
    }
    if (id != null) {
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
      return { type: 'youtube', url: 'https://www.youtube-nocookie.com/embed/' + id, sourceUrl: 'https://www.youtube.com/watch?v=' + id };
    }
    if (['youtu.be','youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)) return null;
    if (['vimeo.com','player.vimeo.com'].includes(host)) {
      id = u.pathname.split('/').filter(Boolean).pop();
      if (!/^\d{1,12}$/.test(id || '')) return null;
      return { type: 'vimeo', url: 'https://player.vimeo.com/video/' + id, sourceUrl: 'https://vimeo.com/' + id };
    }
    if (!/\.(mp4|webm|ogv)$/i.test(u.pathname)) return null;
    return { type: 'video', url: u.href, sourceUrl: u.href };
  }
  function approvedVideos(st) {
    return st.videos.filter(v => v.status === 'approved' && st.channels.some(c => c.id === v.channelId));
  }
  function clearRecordedMedia(container) {
    for (const media of container.querySelectorAll('video')) {
      media.pause();
      media.removeAttribute('src');
      for (const source of media.querySelectorAll('source')) source.removeAttribute('src');
      media.load();
    }
    for (const frame of container.querySelectorAll('iframe')) frame.src = 'about:blank';
    container.replaceChildren(); container.dataset.mediaKey = '';
  }
  function mountRecordedMedia(container, video) {
    const source = parseVideoSource(video.sourceUrl);
    if (!source) { clearRecordedMedia(container); return false; }
    const key = video.id + ':' + source.url;
    if (container.dataset.mediaKey === key && container.firstElementChild) return true;
    clearRecordedMedia(container); container.dataset.mediaKey = key;
    let element;
    if (source.type === 'video') {
      element = document.createElement('video'); element.controls = true;
      element.preload = 'metadata'; element.setAttribute('playsinline', '');
      element.className = 'block w-full aspect-video rounded-xl bg-black';
      element.addEventListener('error', () => {
        const message = document.createElement('p'); message.className = 'p-3 text-sm text-amber-200';
        message.textContent = 'تعذر تشغيل الفيديو. يرجى التحقق من الرابط أو توفر الملف لدى المصدر.';
        if (!container.querySelector('p')) container.append(message);
      });
    } else {
      element = document.createElement('iframe'); element.title = video.title || 'مشغل الدرس المسجل';
      element.className = 'block w-full aspect-video rounded-xl border-0 bg-black';
      element.allow = 'fullscreen; picture-in-picture; encrypted-media';
      element.setAttribute('allowfullscreen', ''); element.referrerPolicy = 'strict-origin-when-cross-origin';
    }
    element.src = source.url;
    container.append(element); return true;
  }

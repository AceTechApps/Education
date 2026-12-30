/* Academy-only browser session; no credentials or client-selected authority. */
(() => {
  'use strict';
  const TOKEN_KEY = 'qarah_academy_session_token_v1';
  const USER_KEY = 'qarah_academy_session_user_v1';
  const PKCE_KEY = 'qarah_academy_pkce_verifier_v1';
  const ROLES = ['student', 'educator', 'admin'];
  let currentUser = null;
  let ready = false;
  let roleView = null;
  let refreshJob = null;
  let generation = 0;
  let renderPage = () => {};
  function base() {
    const value = String(window.QARAH_API_BASE || '').replace(/\/$/, '');
    if (value && new URL(value).protocol !== 'https:') throw new Error('عنوان خدمة الأكاديمية غير صالح.');
    return value;
  }
  function sessionToken() { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } }
  function clearSession() {
    for (const key of [TOKEN_KEY, USER_KEY, PKCE_KEY]) { try { sessionStorage.removeItem(key); } catch {} }
    currentUser = null; ready = false;
  }
  function persistSession(token, user) {
    if (typeof token !== 'string' || !token || !user || !ROLES.includes(user.role)) throw new Error('استجابة تسجيل الدخول غير صالحة.');
    try { sessionStorage.setItem(TOKEN_KEY, token); sessionStorage.setItem(USER_KEY, JSON.stringify(user)); }
    catch { clearSession(); throw new Error('يرجى السماح بتخزين جلسة الأكاديمية في هذا التبويب لإكمال الدخول.'); }
    // Cached user is for session continuity only. /auth/me alone confirms access.
    currentUser = null; ready = false;
  }
  async function json(path, { method = 'GET', body, signal } = {}) {
    if (!/^\/api\//.test(path)) throw new Error('مسار API غير صالح.');
    const headers = { Accept: 'application/json' };
    const token = sessionToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const response = await fetch(base() + path, { method, headers, credentials: 'include', cache: 'no-store', signal: controller.signal, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      let data; try { data = await response.json(); } catch { throw new Error('استجابة الخدمة غير صالحة.'); }
      if (!response.ok) {
        const error = new Error(typeof data.error === 'string' ? data.error : 'تعذر إكمال الطلب.');
        error.status = response.status; error.code = data.code;
        if (response.status === 401 || (response.status === 403 && path.startsWith('/api/state'))) {
          if (response.status === 401) clearSession();
          deny(error.message);
        }
        throw error;
      }
      return data;
    } catch (error) {
      if (error.status || error.message === 'استجابة الخدمة غير صالحة.') throw error;
      throw new Error('تعذر الاتصال بخدمة الأكاديمية. لم يتم حفظ أي تغيير محلي. يرجى إعادة المحاولة.');
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
  }
  function feedback(message, success = false) {
    const node = document.getElementById('academyFeedback');
    if (node) { node.textContent = message; node.dataset.success = String(success); }
  }
  function renderIdentity() {
    const status = document.getElementById('authStatus');
    if (status) status.textContent = currentUser ? currentUser.name + ' — ' + ({ student: 'طالب', educator: 'مربي', admin: 'مدير' }[currentUser.role]) : 'لم يتم تأكيد تسجيل الدخول';
    const logout = document.getElementById('authLogout'); if (logout) logout.hidden = !currentUser;
    const loginButton = document.getElementById('authLogin'); if (loginButton) loginButton.hidden = !!currentUser;
  }
  function deny(message) {
    generation++; ready = false;
    window.stopAcademyPlayers?.(); window.clearAcademySnapshot?.();
    const content = document.getElementById('protectedContent'); if (content) content.hidden = true;
    const gate = document.getElementById('authGate'); if (gate) gate.hidden = false;
    const text = document.getElementById('authGateMessage'); if (text) text.textContent = message || 'سجّل الدخول بحسابك للوصول إلى هذه الواجهة. رابط الواجهة لا يمنح صلاحيات.';
    const request = document.getElementById('requestEducatorAccess'); if (request) request.hidden = !(currentUser && roleView === 'educator' && currentUser.role === 'student');
    renderIdentity();
  }
  function permits(user, view) { return !!user && (view === 'student' || (view === 'educator' && ['educator', 'admin'].includes(user.role)) || (view === 'admin' && user.role === 'admin')); }
  async function refresh({ identityOnly = false } = {}) {
    if (refreshJob) return refreshJob;
    const epoch = generation;
    refreshJob = (async () => {
      try {
        const result = await json('/api/auth/me');
        if (epoch !== generation) return false;
        if (!result.user || !ROLES.includes(result.user.role)) throw new Error('تعذر تأكيد هوية الحساب.');
        currentUser = result.user; renderIdentity();
        if (identityOnly || !roleView) return true;
        if (!permits(currentUser, roleView)) {
          deny(roleView === 'admin' ? 'هذه الواجهة للإدارة المعتمدة فقط. لا يمكن عرض بياناتها لهذا الحساب.' : 'حسابك طالب حالياً. يمكنك طلب اعتماد الوصول كمربي من الإدارة.'); return false;
        }
        const resultState = await json('/api/state?view=' + roleView);
        if (epoch !== generation) return false;
        window.setAcademySnapshot(resultState.state);
        ready = true;
        document.getElementById('protectedContent').hidden = false;
        document.getElementById('authGate').hidden = true;
        renderPage(); return true;
      } catch (error) { deny(error.status === 401 ? 'سجّل الدخول بحساب الأكاديمية أولاً.' : error.message); return false; }
      finally { refreshJob = null; }
    })();
    return refreshJob;
  }
  async function action(path, options, success = 'تم حفظ التغيير في حسابك. يمكنك رؤيته من الأجهزة الأخرى بعد تسجيل الدخول.') {
    if (!ready || !currentUser) { feedback('يجب تأكيد تسجيل الدخول والصلاحية أولاً.'); return false; }
    try {
      const result = await json(path, options);
      // A polling request may have started before the mutation. Wait for it,
      // then obtain a new server snapshot rather than repainting stale success.
      if (refreshJob) await refreshJob;
      const reloaded = await refresh();
      if (!reloaded) { feedback('استجاب الخادم للطلب، لكن تعذر تحديث العرض. أعد المحاولة للتحقق من الحالة.'); return false; }
      feedback(success, true); return result;
    } catch (error) { feedback(error.message); return false; }
  }
  function base64url(bytes) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  async function login(returnTo = roleView || 'student') {
    try {
      if (!ROLES.includes(returnTo)) returnTo = 'student';
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
      sessionStorage.setItem(PKCE_KEY, verifier);
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const params = new URLSearchParams({ frontendOrigin: window.location.origin, returnTo, challenge });
      window.location.assign(base() + '/api/auth/login?' + params.toString());
    } catch { feedback('تعذر بدء تسجيل الدخول الآمن. يرجى السماح بتخزين الجلسة واستخدام اتصال HTTPS.'); }
  }
  async function exchange() {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const code = fragment.get('code'); const role = ROLES.includes(fragment.get('returnTo')) ? fragment.get('returnTo') : 'student';
    // Remove the one-use code before network activity, including on errors.
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const verifier = sessionStorage.getItem(PKCE_KEY);
      if (!code || !verifier) throw new Error('طلب الدخول منتهي أو بدأ من تبويب آخر. ابدأ الدخول من هذا التبويب من جديد.');
      const result = await json('/api/auth/exchange', { method: 'POST', body: { code, verifier } });
      persistSession(result.token, result.user); sessionStorage.removeItem(PKCE_KEY);
      location.replace(role + '.html');
    } catch (error) { try { sessionStorage.removeItem(PKCE_KEY); } catch {} feedback(error.message); }
  }
  async function logout() {
    generation++; ready = false; window.stopAcademyPlayers?.();
    const content = document.getElementById('protectedContent'); if (content) content.hidden = true;
    try { await json('/api/auth/logout', { method: 'POST' }); clearSession(); deny('تم تسجيل الخروج وإبطال جلسة الحساب.'); feedback('تم تسجيل الخروج.', true); }
    catch (error) { deny('تعذر تأكيد إبطال الجلسة. أعد محاولة تسجيل الخروج.'); feedback(error.message); }
    renderIdentity();
  }
  async function requestEducator() {
    if (!currentUser) return;
    try { await json('/api/role-requests', { method: 'POST' }); feedback('تم إرسال طلب اعتماد المربي إلى الإدارة.', true); }
    catch (error) { feedback(error.message); }
  }
  function init(view, render) {
    roleView = view; renderPage = render; deny('جارٍ تأكيد الهوية والصلاحيات من خدمة الأكاديمية…');
    refresh();
    const visibleRefresh = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', visibleRefresh); window.addEventListener('pageshow', visibleRefresh);
    document.addEventListener('visibilitychange', visibleRefresh);
    window.addEventListener('pagehide', () => { generation++; ready = false; window.stopAcademyPlayers?.(); });
    setInterval(visibleRefresh, 20000);
  }
  window.AcademyAPI = { json, action, login, exchange, logout, refresh, init, requestEducator, feedback, isReady: () => ready, user: () => currentUser, permits, sessionToken, TOKEN_KEY, USER_KEY, PKCE_KEY };
})();

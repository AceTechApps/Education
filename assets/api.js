/* Academy-only native browser session; no passwords or client-selected authority. */
(() => {
  'use strict';
  const TOKEN_KEY = 'qarah_academy_session_token_v1';
  const OBSOLETE_KEYS = ['qarah_academy_session_user_v1', 'qarah_academy_pkce_verifier_v1'];
  const ROLES = ['student', 'educator', 'admin'];
  const ACCOUNT_ENDPOINTS = ['/api/auth/login', '/api/auth/register', '/api/auth/activate', '/api/auth/reset-password'];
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
  function removeObsoleteSession() {
    for (const key of OBSOLETE_KEYS) {
      try { sessionStorage.removeItem(key); } catch {}
      try { if (localStorage.getItem(key) !== null) localStorage.removeItem(key); } catch {}
    }
    // Native Bearer credentials belong only in this tab's session storage.
    try { if (localStorage.getItem(TOKEN_KEY) !== null) localStorage.removeItem(TOKEN_KEY); } catch {}
  }
  function opaqueToken(token) { return typeof token === 'string' && token.length > 0 && token.length <= 4096 && !/\s/.test(token) && !/^[^.]+\.[^.]+\.[^.]+$/.test(token); }
  function sessionToken() {
    try {
      const token = sessionStorage.getItem(TOKEN_KEY) || '';
      if (token && !opaqueToken(token)) { sessionStorage.removeItem(TOKEN_KEY); return ''; }
      return token;
    } catch { return ''; }
  }
  function clearSession() {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
    removeObsoleteSession();
    currentUser = null; ready = false;
  }
  function validUser(user) { return !!user && typeof user.id === 'string' && typeof user.name === 'string' && ROLES.includes(user.role); }
  function persistSession(token, user) {
    if (!opaqueToken(token) || !validUser(user)) throw new Error('استجابة تسجيل الدخول غير صالحة.');
    try { sessionStorage.setItem(TOKEN_KEY, token); }
    catch { clearSession(); throw new Error('يرجى السماح بتخزين جلسة الأكاديمية في هذا التبويب لإكمال الدخول.'); }
    removeObsoleteSession();
    // Only /auth/me confirms the current account and role. No cached user is stored.
    currentUser = null; ready = false;
  }
  async function json(path, { method = 'GET', body, signal } = {}) {
    if (typeof path !== 'string' || !/^\/api\//.test(path) || /[#\\]/.test(path)) throw new Error('مسار API غير صالح.');
    const resolved = new URL(path, window.location.origin);
    if (!resolved.pathname.startsWith('/api/') || resolved.origin !== window.location.origin) throw new Error('مسار API غير صالح.');
    const headers = { Accept: 'application/json' };
    const token = sessionToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) controller.abort();
    try {
      const response = await fetch(base() + path, { method, headers, credentials: 'include', cache: 'no-store', signal: controller.signal, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      let data; try { data = await response.json(); } catch { throw new Error('استجابة الخدمة غير صالحة.'); }
      if (!response.ok) {
        const error = new Error(typeof data.error === 'string' ? data.error : 'تعذر إكمال الطلب.');
        error.status = response.status; error.code = data.code;
        // A wrong password is not evidence that an existing account session is invalid.
        const accountAttempt = ACCOUNT_ENDPOINTS.includes(resolved.pathname);
        if (!accountAttempt && (response.status === 401 || (response.status === 403 && path.startsWith('/api/state')))) {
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
    window.stopAcademyPlayers?.(); window.clearAcademySnapshot?.(); window.clearAcademyRecovery?.();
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
        if (!validUser(result.user)) throw new Error('تعذر تأكيد هوية الحساب.');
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
  function login(returnTo = roleView || 'student') {
    const target = 'auth.html?returnTo=' + (ROLES.includes(returnTo) ? returnTo : 'student');
    window.location.assign(target);
    return target;
  }
  function accountError(error, path) {
    let message;
    if (error.status === 429) message = 'محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.';
    else if (error.status === 401 && path === '/api/auth/login') message = 'اسم المستخدم أو كلمة المرور غير صحيحة. حاول مرة أخرى.';
    else if (error.status === 401 && path === '/api/auth/me') message = 'تعذر تأكيد جلسة الحساب. سجّل الدخول من جديد.';
    else if (error.status === 409) message = 'اسم المستخدم مستخدم بالفعل. اختر اسماً آخر أو سجّل الدخول بحسابك.';
    else if ((error.status === 400 || error.status === 410) && ['/api/auth/activate', '/api/auth/reset-password'].includes(path)) message = 'رابط إعداد الحساب أو استعادة الدخول غير صالح أو منتهي. تواصل مع الإدارة للحصول على رابط جديد.';
    else if (/[\u0600-\u06ff]/.test(error.message)) message = error.message;
    else message = 'تعذر إكمال طلب الحساب. تحقق من البيانات ثم أعد المحاولة أو تواصل مع الإدارة.';
    const result = new Error(message); result.status = error.status; result.code = error.code; return result;
  }
  function validateCredentials(username, password) {
    if (typeof username !== 'string' || !/^[A-Za-z0-9_.]{3,30}$/.test(username)) throw new Error('اسم المستخدم من 3 إلى 30 حرفاً لاتينياً أو رقماً، ويمكن استخدام النقطة والشرطة السفلية.');
    validatePassword(password);
  }
  function validatePassword(password) {
    if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new Error('كلمة المرور من 12 إلى 128 حرفاً.');
  }
  async function nativeAccount(path, body) {
    let requestPath = path;
    try {
      const result = await json(path, { method: 'POST', body });
      persistSession(result.token, result.user);
      deny('جارٍ تأكيد هوية الحساب من الأكاديمية…');
      requestPath = '/api/auth/me';
      const confirmed = await json('/api/auth/me');
      if (!validUser(confirmed.user) || confirmed.user.id !== result.user.id) {
        clearSession(); deny('تعذر تأكيد هوية الحساب.'); throw new Error('تعذر تأكيد هوية الحساب. أعد تسجيل الدخول.');
      }
      currentUser = confirmed.user; renderIdentity();
      return { token: result.token, user: confirmed.user };
    } catch (error) { throw accountError(error, requestPath); }
  }
  function signIn({ username, password }) {
    validateCredentials(username, password);
    return nativeAccount('/api/auth/login', { username, password });
  }
  function register({ name, username, password }) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('يرجى إدخال الاسم الكامل.');
    validateCredentials(username, password);
    return nativeAccount('/api/auth/register', { name: name.trim(), username, password });
  }
  function activate({ code, username, password }) {
    if (typeof code !== 'string' || !code) throw new Error('رابط إعداد الحساب غير صالح. تواصل مع الإدارة.');
    validateCredentials(username, password);
    return nativeAccount('/api/auth/activate', { code, username, password });
  }
  async function resetPassword({ token, password }) {
    if (typeof token !== 'string' || !token) throw new Error('رابط استعادة الدخول غير صالح. تواصل مع الإدارة.');
    validatePassword(password);
    try {
      const result = await json('/api/auth/reset-password', { method: 'POST', body: { token, password } });
      clearSession(); deny('تم تغيير كلمة المرور وإبطال الجلسات السابقة. سجّل الدخول من جديد.'); return result;
    } catch (error) { throw accountError(error, '/api/auth/reset-password'); }
  }
  async function loginRecovery(userId) {
    if (!ready || currentUser?.role !== 'admin') throw new Error('يجب تأكيد حساب الإدارة وصلاحيته أولاً.');
    if (typeof userId !== 'string' || !userId) throw new Error('اختر حساباً من قائمة مستخدمي الأكاديمية.');
    return json('/api/users/' + encodeURIComponent(userId) + '/login-recovery', { method: 'POST' });
  }
  async function logout() {
    generation++; ready = false; window.stopAcademyPlayers?.(); window.clearAcademyRecovery?.();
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
    window.addEventListener('pagehide', () => { generation++; ready = false; window.stopAcademyPlayers?.(); window.clearAcademyRecovery?.(); });
    setInterval(visibleRefresh, 20000);
  }
  removeObsoleteSession(); sessionToken();
  window.AcademyAPI = { json, action, login, signIn, register, activate, resetPassword, loginRecovery, logout, refresh, init, requestEducator, feedback, isReady: () => ready, user: () => currentUser, permits, sessionToken, TOKEN_KEY };
})();

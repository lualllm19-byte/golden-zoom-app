'use strict';
// Shared helpers (window.GZ, also used by dash.js) and the public pages.
const GZ = (() => {
  const D = document, L = D.body.dataset.lang === 'ar' ? 'ar' : 'en', ar = L === 'ar';
  const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
  const T = (en, arabic) => (ar ? arabic : en);
  const ERR = {
    invalid_credentials: ['Email or password is not correct.', 'البريد أو كلمة المرور غير صحيحة.'], locked: ['Too many attempts. Wait 15 minutes, then try again.', 'محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجدداً.'],
    email_not_verified: ['Confirm your email first. We sent you a link. Look in Spam too.', 'أكّد بريدك أولاً. أرسلنا لك رابطاً. ابحث أيضاً في الرسائل غير المرغوبة.'], account_pending: ['Your account is waiting for the Admin to approve it.', 'حسابك بانتظار موافقة المدير.'], account_suspended: ['This account is suspended. Contact Golden Zoom.', 'هذا الحساب موقوف. تواصل مع جولدن زوم.'],
    rate_limited: ['Too many requests. Wait a little, then try again.', 'طلبات كثيرة. انتظر قليلاً ثم حاول مجدداً.'], password_too_short: ['Use at least 10 characters for the password.', 'استخدم 10 أحرف على الأقل لكلمة المرور.'], password_too_common: ['That password is too easy to guess. Choose another.', 'كلمة المرور سهلة التخمين. اختر غيرها.'],
    password_has_email: ['The password must not contain your email name.', 'يجب ألا تحتوي كلمة المرور على اسم بريدك.'], invalid_email: ['Enter a valid email address.', 'أدخل بريداً إلكترونياً صحيحاً.'], invalid_name: ['Enter your full name.', 'أدخل اسمك الكامل.'], invalid_phone: ['Enter a valid phone number.', 'أدخل رقم هاتف صحيحاً.'],
    invalid_token: ['This link has expired or was already used. Ask for a new one.', 'انتهت صلاحية الرابط أو استُخدم من قبل. اطلب رابطاً جديداً.'], invalid_code: ['That code is not correct. Check the time on your phone and try again.', 'الرمز غير صحيح. تحقق من الوقت في هاتفك وحاول مجدداً.'], forbidden: ['Your role does not allow this.', 'دورك لا يسمح بهذا الإجراء.'],
    invalid_setup_code: ['The setup code is not correct.', 'رمز الإعداد غير صحيح.'], setup_closed: ['Setup is closed. Set a new code in your hosting settings.', 'الإعداد مغلق. ضع رمزاً جديداً في إعدادات الاستضافة.'], signup_closed: ['New accounts are closed at the moment.', 'إنشاء الحسابات مغلق حالياً.'], exists: ['That email already has an account.', 'هذا البريد لديه حساب بالفعل.'],
    invalid_image: ['Use a JPG, PNG or WebP image.', 'استخدم صورة JPG أو PNG أو WebP.'], image_too_large: ['The image is too large. The limit is 1.5 MB.', 'الصورة كبيرة جداً. الحد 1.5 ميغابايت.'], already_rated: ['You already rated this.', 'لقد قيّمت هذا من قبل.'], own_post: ['You cannot rate your own work.', 'لا يمكنك تقييم عملك.'], invalid_message: ['Write a message first.', 'اكتب رسالة أولاً.'],
    offline: ['No connection. Check your internet and try again.', 'لا يوجد اتصال. تحقق من الإنترنت وحاول مجدداً.'], generic: ['Something went wrong. Try again.', 'حدث خطأ. حاول مجدداً.'],
  };
  const error = (e) => (ERR[e.code] || ERR.generic)[ar ? 1 : 0];
  // Builds elements. Text from people is only ever added as text, never as HTML.
  const h = (tag, props, ...kids) => {
    const e = D.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'value') e.value = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : D.createTextNode(String(c)));
    return e;
  };
  const S = { me: null, csrf: '' };
  async function api(path, method = 'GET', body) {
    const opt = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (method !== 'GET') { opt.headers['Content-Type'] = 'application/json'; opt.headers['X-CSRF-Token'] = S.csrf; opt.body = JSON.stringify(body || {}); }
    let r, j = null;
    try { r = await fetch(`/api${path}`, opt); } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
    try { j = await r.json(); } catch { /* empty answer */ }
    if (!r.ok) throw Object.assign(new Error((j && j.error) || 'generic'), { code: (j && j.error) || 'generic', status: r.status });
    return j;
  }
  const loadMe = async () => { try { const j = await api('/me'); S.me = j.user; S.csrf = j.csrf || ''; } catch { S.me = null; } return S.me; };
  const say = (el, text, ok) => { el.textContent = text; el.className = `msg ${ok ? 'ok' : 'err'}`; };
  // Runs a form: one submit at a time, errors shown next to the button.
  const onSubmit = (form, out, fn) => form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const b = $('[type=submit]', form); b.disabled = true; out.textContent = '';
    try { await fn(); } catch (e) { if (!e.shown) say(out, error(e), false); } finally { b.disabled = false; }
  });
  const go = (p) => { location.href = `/${L}/${p}`; };
  const date = (s) => new Date(s * 1000).toLocaleDateString(ar ? 'ar' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const showButtons = (root = D) => $$('[data-show]', root).forEach((b) => b.addEventListener('click', () => { const i = D.getElementById(b.dataset.show), on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? T('Hide', 'إخفاء') : T('Show', 'إظهار'); }));
  return { D, L, ar, $, $$, T, h, S, api, loadMe, say, error, onSubmit, go, date, showButtons };
})();

if (document.body.dataset.page !== 'dashboard') (async () => {
  const { D, L, ar, $, $$, T, h, S, api, loadMe, say, onSubmit, go, showButtons } = GZ;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } } };
  const menu = $('.menu'); menu?.addEventListener('click', () => menu.setAttribute('aria-expanded', String($('.top').classList.toggle('open'))));
  showButtons();

  /* consent, then visit counting without cookies or addresses */
  let consent = null; try { consent = JSON.parse(store.get('gz_consent')); } catch { /* none */ }
  const count = () => { if (consent && consent.a && !location.pathname.includes('/app/')) navigator.sendBeacon?.('/api/e', new Blob([JSON.stringify({ p: location.pathname, r: D.referrer, l: L })], { type: 'application/json' })); };
  function askConsent() {
    $('.ck')?.remove();
    const choose = (a) => { consent = { v: 1, a }; store.set('gz_consent', JSON.stringify(consent)); $('.ck').remove(); count(); };
    D.body.append(h('div', { class: 'ck', role: 'region', 'aria-label': T('Cookie settings', 'إعدادات الكوكيز') }, h('p', { text: T('We use one cookie to keep you signed in. May we also count visits? No names or addresses are stored.', 'نستخدم ملف كوكيز واحداً لإبقائك مسجلاً. هل تسمح لنا أيضاً بعدّ الزيارات؟ لا نحفظ أسماء ولا عناوين.') }),
      h('div', {}, h('button', { class: 'btn', type: 'button', text: T('Allow counting', 'السماح بالعد'), onclick: () => choose(1) }), h('button', { class: 'btn', type: 'button', text: T('Do not count', 'عدم السماح'), onclick: () => choose(0) }))));
  }
  $('#cks')?.addEventListener('click', askConsent);
  if (!consent) askConsent(); else count();

  /* prices: from the database, in local currency only when the rate is reliable */
  let SET = null, Q = null;
  const money = (n, cur) => { const step = n >= 1e5 ? 100 : n >= 1e3 ? 10 : n >= 100 ? 1 : 0.01, v = Math.round(n / step) * step; return new Intl.NumberFormat(ar ? 'ar' : 'en', { style: 'currency', currency: cur, currencyDisplay: cur === 'USD' ? 'narrowSymbol' : 'code', minimumFractionDigits: 0, maximumFractionDigits: v % 1 ? 2 : 0 }).format(v); };
  function paint() {
    if (!SET) return;
    const local = Q && Q.mode === 'local';
    const show = (p) => { const usd = p.cur === 'USD' ? p.amt : p.amt / ((Q && Q.sar) || 3.75); return local ? [money(usd * Q.rate, Q.currency), `≈ ${money(usd, 'USD')}`] : [money(p.amt, p.cur), p.cur === 'USD' ? '' : `≈ ${money(usd, 'USD')}`]; };
    $$('[data-price]').forEach((el) => { const p = SET.prices[el.dataset.price]; if (!p) return; const [a, b] = show(p); el.textContent = a; const eq = $(`[data-eq="${el.dataset.price}"]`, el.closest('th,.price,.item') || D); if (eq) eq.textContent = b; });
    $$('[data-from]').forEach((el) => { const p = SET.prices[el.dataset.from]; if (p) el.textContent = `${T('from', 'من')} ${show(p)[0]}`; });
    if ($('#ratesrc')) $('#ratesrc').hidden = !local;
  }
  const price = async (cur) => { try { Q = await api(`/pricing${cur ? `?cur=${cur}` : ''}`); } catch { Q = null; } paint(); };

  const utm = () => { const q = new URLSearchParams(location.search), s = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) => q.get(k) || '').filter(Boolean).join('/'); try { if (s) sessionStorage.setItem('gz_utm', s.slice(0, 200)); return sessionStorage.getItem('gz_utm') || ''; } catch { return s.slice(0, 200); } };
  const need = (box, out) => { if (box.checked) return; say(out, T('Tick the box to agree first.', 'ضع علامة الموافقة أولاً.'), false); throw Object.assign(new Error('consent'), { shown: true }); };
  const val = (id) => $(id).value;

  const pages = {
    async home() { const { reviews } = await api('/reviews'); if (!reviews.length) return; $('#quotes').hidden = false; reviews.filter((r) => r.body).slice(0, 6).forEach((r) => $('#rl').append(h('blockquote', {}, r.body, h('footer', { text: `${r.author}, ${r.rating}/5` })))); if (!$('#rl').children.length) $('#quotes').hidden = true; },
    packages() {
      const sel = h('select', { id: 'curpick' }, ['', 'USD', 'SAR', 'KES', 'UGX', 'ETB', 'EGP', 'AED', 'EUR', 'GBP', 'CAD', 'AUD'].map((c) => h('option', { value: c, text: c || T('Automatic', 'تلقائي') }))); sel.addEventListener('change', () => price(sel.value));
      $('#cur').append(h('label', { for: 'curpick', text: T('Show prices in', 'اعرض الأسعار بعملة') }), sel); $('#cur').className = 'narrow';
    },
    async explore() {
      const feed = $('#feed'); let cat = '';
      const load = async () => {
        const { posts } = await api(`/posts${cat ? `?cat=${cat}` : ''}`); feed.replaceChildren();
        if (!posts.length) feed.append(h('p', { class: 'soft', text: T('No projects here yet.', 'لا توجد مشاريع هنا بعد.') }));
        posts.forEach((p) => { const note = h('small', { class: 'soft', text: p.n ? `${p.rating} (${p.n})` : T('Not rated yet', 'لا تقييم بعد') });
          feed.append(h('article', {}, p.img ? h('img', { src: p.img, alt: p.title, loading: 'lazy' }) : null, h('h3', { text: p.title }), h('div', { class: 'soft', text: `${T('by', 'بواسطة')} ${p.author}` }), p.descr ? h('p', { text: p.descr }) : null,
            h('div', { class: 'stars' }, [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: n <= Math.round(p.rating) ? 'on' : '', 'aria-label': `${n} / 5`, text: '★', onclick: async () => { if (!S.me) return go('app/login/'); try { await api(`/posts/${p.id}/rate`, 'POST', { v: n }); load(); } catch (e) { note.textContent = GZ.error(e); } } })), ' ', note))); });
      };
      $$('#xp button').forEach((b) => b.addEventListener('click', () => { cat = b.dataset.f; $$('#xp button').forEach((x) => x.classList.toggle('on', x === b)); load(); }));
      if (S.me && S.me.role !== 'client') $('#xnote').hidden = true;
      await load();
    },
    team() { onSubmit($('#jf'), $('#jr'), async () => { need($('#jk'), $('#jr')); await api('/leads', 'POST', { type: 'join', name: val('#jn'), email: val('#je'), phone: val('#jp'), service: val('#js'), msg: val('#jm'), utm: utm(), website: val('#jw') }); $('#jf').reset(); say($('#jr'), T('Thank you. We read every message and will reply if there is a fit.', 'شكراً لك. نقرأ كل الرسائل وسنردّ إذا وُجدت فرصة مناسبة.'), true); }); },
    start() {
      const q = new URLSearchParams(location.search).get('service'); if (q && [...$('#ss').options].some((o) => o.value === q)) $('#ss').value = q;
      if (S.me) { $('#sn').value = S.me.name; $('#se').value = S.me.email; $('#sp').value = S.me.phone || ''; }
      onSubmit($('#sf'), $('#sr'), async () => {
        need($('#sk'), $('#sr'));
        if (S.me) { const o = await api('/orders', 'POST', { service: val('#ss'), brief: val('#sm'), utm: utm() }); return go(`app/dashboard/#orders/${o.id}`); }
        await api('/leads', 'POST', { type: 'project', name: val('#sn'), email: val('#se'), phone: val('#sp'), service: val('#ss'), msg: val('#sm'), utm: utm(), website: val('#sw') });
        $('#sf').reset(); say($('#sr'), T('Request sent. We will reply within 48 hours.', 'تم إرسال الطلب. سنردّ خلال 48 ساعة.'), true);
      });
    },
    login() {
      if (S.me) return go('app/dashboard/');
      const show = (id) => { $$('.gate form').forEach((f) => { f.hidden = f.id !== id; }); $(`#${id} input`).focus({ preventScroll: true }); };
      $$('[data-go]').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));
      if (location.hash === '#new') { show('up'); $('#rk1').value = 'developer'; }
      if (SET && !SET.signup) $$('[data-go=up]').forEach((b) => { b.parentNode.hidden = true; });
      if (SET && !SET.mail) { $('#fh').textContent = T('Automatic emails are not set up yet. Contact Golden Zoom and we will send you a link to choose a new password.', 'الرسائل التلقائية غير مفعّلة بعد. تواصل مع جولدن زوم وسنرسل لك رابطاً لاختيار كلمة مرور جديدة.'); [...$('#fg').children].forEach((c) => { if (!c.matches('h1,#fh,.swap')) c.hidden = true; }); }
      onSubmit($('#in'), $('#lm'), async () => {
        try { await api('/auth/login', 'POST', { email: val('#le'), password: val('#lp'), code: val('#lc') }); go('app/dashboard/'); }
        catch (e) { if (e.code !== 'code_required') throw e; $('#lcw').hidden = false; $('#lc').focus(); say($('#lm'), T('Enter your verification code to finish.', 'أدخل رمز التحقق للمتابعة.'), true); }
      });
      onSubmit($('#up'), $('#rm'), async () => {
        need($('#rk'), $('#rm'));
        const body = { kind: val('#rk1'), name: val('#rn'), email: val('#re'), phone: val('#rp'), password: val('#rw') }, j = await api('/auth/register', 'POST', body);
        if (j.confirm) { $('#up').reset(); return say($('#rm'), T('Almost done. Open the link we sent to your email. If you do not see it, look in Spam.', 'اقتربنا. افتح الرابط الذي أرسلناه إلى بريدك. إن لم تجده فابحث في الرسائل غير المرغوبة.'), true); }
        try { await api('/auth/login', 'POST', body); go('app/dashboard/'); } catch { show('in'); $('#le').value = body.email; say($('#lm'), T('If you already had an account, sign in with your old password.', 'إن كان لديك حساب من قبل فسجّل الدخول بكلمة المرور القديمة.'), true); }
      });
      onSubmit($('#fg'), $('#fm'), async () => { await api('/auth/forgot', 'POST', { email: val('#fe') }); say($('#fm'), T('If that email has an account, the link is on its way.', 'إن كان لهذا البريد حساب فالرابط في الطريق إليه.'), true); });
    },
    async verify() { await api('/auth/verify', 'POST', { token: new URLSearchParams(location.search).get('t') }).then(() => say($('#vm'), T('Email confirmed. You can sign in now.', 'تم تأكيد البريد. يمكنك تسجيل الدخول الآن.'), true), (e) => say($('#vm'), GZ.error(e), false)); },
    reset() { onSubmit($('#rf'), $('#rm'), async () => { await api('/auth/reset', 'POST', { token: new URLSearchParams(location.search).get('t'), password: val('#np') }); say($('#rm'), T('Password saved. Taking you to sign in.', 'تم حفظ كلمة المرور. جارٍ نقلك إلى تسجيل الدخول.'), true); setTimeout(() => go('app/login/'), 1200); }); },
    async setup() {
      const { open } = await api('/auth/setup'); if (!open) { $('#su').hidden = true; $('#shut').hidden = false; return; }
      onSubmit($('#su'), $('#um'), async () => { const body = { code: val('#uc'), name: val('#un'), email: val('#ue'), password: val('#uw') }; await api('/auth/setup', 'POST', body); await api('/auth/login', 'POST', body); go('app/dashboard/#account'); });
    },
  };

  /* examples: "See more examples" opens the rest of the group; a picture opens large, with the whole group one press away */
  $$('.more').forEach((b) => { b.onclick = () => {
    const box = b.closest('.ex').querySelector('.shots'), open = box.classList.toggle('all');
    b.textContent = open ? T('Show fewer', 'عرض أقل') : T('See more examples', 'شاهد المزيد من الأمثلة'); b.setAttribute('aria-expanded', open);
    if (!open) box.closest('.ex').scrollIntoView({ block: 'start' });
  }; });
  D.addEventListener('click', (e) => {
    const a = e.target.closest?.('a.zoom'); if (!a || e.ctrlKey || e.metaKey || !window.HTMLDialogElement) return; // without a script the link opens the file
    e.preventDefault();
    const all = [...a.closest('.shots').querySelectorAll('a.zoom')]; let n = all.indexOf(a);
    const d = D.createElement('dialog'), i = new Image(), p = D.createElement('p'), bar = D.createElement('div');
    const show = (k) => { n = (k + all.length) % all.length; const x = all[n]; i.src = x.href; i.alt = $('img', x).alt; p.textContent = `${$('b', x.parentNode).textContent} (${n + 1}/${all.length})`; };
    const btn = (t, c, f) => { const b = D.createElement('button'); b.type = 'button'; b.className = c; b.textContent = t; b.onclick = f; bar.append(b); };
    btn(T('Previous', 'السابق'), 'btn line', () => show(n - 1)); btn(T('Close', 'إغلاق'), 'btn', () => d.close()); btn(T('Next', 'التالي'), 'btn line', () => show(n + 1));
    d.className = 'view'; d.setAttribute('aria-label', T('Examples', 'أمثلة')); d.append(i, p, bar); D.body.append(d); show(n);
    d.addEventListener('close', () => { d.remove(); a.focus(); }); d.addEventListener('click', (x) => { if (x.target === d) d.close(); });
    d.addEventListener('keydown', (x) => { const s = D.dir === 'rtl' ? -1 : 1; if (x.key === 'ArrowRight') show(n + s); if (x.key === 'ArrowLeft') show(n - s); });
    d.showModal();
  });

  await loadMe();
  if (S.me && $('#sin')) { $('#sin').textContent = T('Dashboard', 'لوحة العمل'); $('#sin').href = `/${L}/app/dashboard/`; }
  try { SET = await api('/settings'); } catch { /* the page keeps its built-in prices */ }
  if ($('[data-price],[data-from]')) price();
  try { await pages[D.body.dataset.page]?.(); } catch (e) { console.error(e); }
})();

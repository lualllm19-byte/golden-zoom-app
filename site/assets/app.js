'use strict';
(() => {
  const D = document, B = D.body, L = B.dataset.lang === 'ar' ? 'ar' : 'en', PAGE = B.dataset.page;
  const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

  /* ---------- text (English, Arabic) ---------- */
  const M = {
    invalid_credentials: ['Email or password is not correct.', 'البريد أو كلمة المرور غير صحيحة.'], locked: ['Too many attempts. Try again later.', 'محاولات كثيرة. حاول لاحقاً.'],
    email_not_verified: ['Please confirm your email first. Check your inbox.', 'يرجى تأكيد بريدك أولاً. تحقق من صندوق الوارد.'], account_pending: ['Your account is waiting for approval.', 'حسابك بانتظار الموافقة.'],
    account_suspended: ['This account is suspended.', 'هذا الحساب موقوف.'], rate_limited: ['Too many requests. Please wait a moment.', 'طلبات كثيرة. انتظر قليلاً.'],
    password_too_short: ['Use at least 10 characters.', 'استخدم 10 أحرف على الأقل.'], password_too_common: ['That password is too easy to guess.', 'كلمة المرور سهلة التخمين.'],
    password_has_email: ['The password must not contain your email name.', 'يجب ألا تحتوي كلمة المرور على اسم بريدك.'], invalid_email: ['Please enter a valid email.', 'يرجى إدخال بريد صحيح.'],
    invalid_name: ['Please enter your name.', 'يرجى إدخال اسمك.'], invalid_token: ['This link is not valid or has expired.', 'هذا الرابط غير صالح أو منتهي.'],
    forbidden: ['You do not have permission for this.', 'ليست لديك صلاحية لهذا الإجراء.'], '2fa_required': ['Turn on two-factor authentication first (My account).', 'فعّل المصادقة الثنائية أولاً (حسابي).'],
    mail_not_configured: ['Email is not set up yet. Please try later.', 'البريد غير مُعدّ بعد. حاول لاحقاً.'], invalid_image: ['Use a JPG, PNG or WebP image.', 'استخدم صورة JPG أو PNG أو WebP.'],
    image_too_large: ['The image is too large (max 1.5 MB).', 'الصورة كبيرة جداً (الحد 1.5 ميغابايت).'], already_rated: ['You already rated this.', 'لقد قيّمت هذا مسبقاً.'], own_post: ['You cannot rate your own work.', 'لا يمكنك تقييم عملك.'],
    exists: ['That email already has an account.', 'هذا البريد لديه حساب بالفعل.'], generic: ['Something went wrong. Please try again.', 'حدث خطأ. حاول مرة أخرى.'], saved: ['Saved.', 'تم الحفظ.'],
    sent: ['Thank you! We will reply soon.', 'شكراً! سنردّ قريباً.'], reg_ok: ['Almost done. Check your email to confirm your account.', 'اقتربنا. تحقق من بريدك لتأكيد حسابك.'], reset_sent: ['If the email has an account, a reset link is on its way.', 'إذا كان للبريد حساب فسيصله رابط إعادة التعيين.'],
    verified: ['Email confirmed. You can sign in now.', 'تم تأكيد البريد. يمكنك تسجيل الدخول.'], pw_saved: ['Password saved. You can sign in.', 'تم حفظ كلمة المرور. يمكنك تسجيل الدخول.'], review_sent: ['Thanks! Your review will appear after it is checked.', 'شكراً! سيظهر تقييمك بعد مراجعته.'],
    post_live: ['Published.', 'تم النشر.'], post_pending: ['Thanks! Your post will appear after review.', 'شكراً! سيظهر منشورك بعد المراجعة.'], pick_rating: ['Please choose a star rating.', 'يرجى اختيار تقييم بالنجوم.'], need_consent: ['Please agree to continue.', 'يرجى الموافقة للمتابعة.'],
    ssp: ['Estimates are not shown for this currency because its exchange rate is unstable. Prices are in US dollars.', 'لا تُعرض تقديرات لهذه العملة لأن سعر صرفها غير مستقر. الأسعار بالدولار الأمريكي.'],
    order_ok: ['Request received. Your reference is', 'تم استلام طلبك. رقمك المرجعي'], deleted: ['Your account was deleted.', 'تم حذف حسابك.'], confirm_del: ['Type your password to delete', 'اكتب كلمة المرور للحذف'],
    ck_title: ['Cookies', 'ملفات الكوكيز'], ck_text: ['We use cookies to run the site and to understand how it is used. You choose what to allow.', 'نستخدم الكوكيز لتشغيل الموقع ولفهم كيفية استخدامه. أنت تختار ما تسمح به.'],
    ck_nec: ['Necessary only', 'الضرورية فقط'], ck_cus: ['Customize', 'تخصيص'], ck_all: ['Accept all', 'قبول الكل'], ck_save: ['Save choices', 'حفظ الخيارات'], ck_n: ['Necessary', 'ضرورية'], ck_a: ['Analytics', 'تحليلات'],
  };
  const t = (k) => (M[k] ? M[k][L === 'ar' ? 1 : 0] : k);
  const SVC = { logo_start: ['Logo Start', 'بداية الشعار'], brand_social: ['Brand + Social', 'الهوية + التواصل'], full_site: ['Full Brand + Site', 'هوية كاملة + موقع'], social_design: ['Social media design', 'تصميم التواصل'], menus_flyers: ['Menus & flyers', 'قوائم ومطبوعات'], website: ['Business website', 'موقع أعمال'], online_store: ['Online store', 'متجر إلكتروني'], mobile_app: ['Mobile app', 'تطبيق جوال'], dashboard: ['Dashboard', 'لوحة تحكم'], photography: ['Photography', 'تصوير'], event_coverage: ['Event coverage', 'تغطية فعاليات'], university: ['University application help', 'مساعدة التقديم للجامعات'], lottery: ['Diversity Visa Lottery', 'قرعة التأشيرة المتنوعة'], other: ['Other', 'أخرى'] };
  const STAT = { new: ['New', 'جديد'], in_progress: ['In progress', 'قيد التنفيذ'], draft_sent: ['Draft sent', 'أُرسلت المسودة'], submitted: ['Submitted', 'تم التقديم'], in_review: ['In review', 'قيد المراجعة'], delayed: ['Delayed', 'متأخر'], delivered: ['Delivered', 'تم التسليم'], cancelled: ['Cancelled', 'ملغى'] };
  const ROLE = { client: ['Client', 'عميل'], developer: ['Developer', 'مطوّر'], employee: ['Employee', 'موظف'], admin: ['Admin', 'مدير'], master: ['Master Admin', 'المدير العام'] };
  const pick = (map, k) => (map[k] ? map[k][L === 'ar' ? 1 : 0] : k);
  const U = { Search: ['Search', 'بحث'], Actions: ['Actions', 'الإجراءات'], Name: ['Name', 'الاسم'], Role: ['Role', 'الدور'], Status: ['Status', 'الحالة'], Email: ['Email', 'البريد'], Order: ['Order', 'الطلب'], Service: ['Service', 'الخدمة'], Date: ['Date', 'التاريخ'], Amount: ['Amount', 'المبلغ'], Client: ['Client', 'العميل'], Approve: ['Approve', 'موافقة'], Upgrade: ['Upgrade', 'ترقية'], Suspend: ['Suspend', 'إيقاف'], Activate: ['Activate', 'تفعيل'], Delete: ['Delete', 'حذف'], Confirm: ['Confirm delete', 'تأكيد الحذف'], Print: ['Print', 'طباعة'], Hide: ['Hide', 'إخفاء'], Live: ['Live', 'منشور'], Pending: ['Pending', 'معلّق'], Active: ['Active', 'نشط'], Suspended: ['Suspended', 'موقوف'], Type: ['Type', 'النوع'], Message: ['Message', 'الرسالة'], When: ['When', 'الوقت'], Action: ['Action', 'الإجراء'], Who: ['Who', 'من'], Target: ['Target', 'الهدف'], none: ['Nothing here yet.', 'لا يوجد شيء بعد.'], Print_orders: ['Orders', 'الطلبات'] };
  const u = (k) => pick(U, k);

  /* ---------- tiny DOM + API helpers (user text is only ever set as text) ---------- */
  const h = (tag, props, ...kids) => {
    const e = D.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'dataset') Object.assign(e.dataset, v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : D.createTextNode(String(c)));
    return e;
  };
  const clear = (e) => { e.replaceChildren(); return e; };
  let CSRF = '', ME = null;
  async function api(path, { method = 'GET', body } = {}) {
    const opt = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    if (method !== 'GET') opt.headers['X-CSRF-Token'] = CSRF;
    let r; try { r = await fetch(`/api${path}`, opt); } catch { throw Object.assign(new Error('network'), { code: 'generic' }); }
    let j = null; try { j = await r.json(); } catch { /* empty body */ }
    if (!r.ok) throw Object.assign(new Error((j && j.error) || 'generic'), { code: (j && j.error) || 'generic', status: r.status, data: j });
    return j;
  }
  const say = (el, text, ok) => { if (!el) return; el.textContent = text; el.className = `msg ${ok ? 'ok' : 'err'}`; };
  const fail = (el, e) => say(el, t(e.code) === e.code ? t('generic') : t(e.code), false);
  const fdate = (s) => new Date(s * 1000).toLocaleDateString(L === 'ar' ? 'ar' : 'en', { year: 'numeric', month: 'short', day: 'numeric' });
  const go = (p) => { location.href = `/${L}/${p}`; };
  const utm = () => { const p = new URLSearchParams(location.search), s = ['utm_source', 'utm_medium', 'utm_campaign'].map((k) => p.get(k) || '').filter(Boolean).join('/'); if (s) sessionStorage.setItem('gz_utm', s.slice(0, 200)); return sessionStorage.getItem('gz_utm') || ''; };
  function table(el, cols, rows) {
    clear(el);
    el.append(h('thead', {}, h('tr', {}, cols.map((c) => h('th', { text: c })))));
    if (!rows.length) { el.append(h('tbody', {}, h('tr', {}, h('td', { colspan: cols.length, text: u('none') })))); return; }
    el.append(h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c))))));
  }
  const pill = (txt, cls) => h('span', { class: `sp ${cls}`, text: txt });
  const sCls = (s) => (['delivered', 'active', 'live'].includes(s) ? 'pg' : ['delayed', 'suspended', 'cancelled'].includes(s) ? 'pc' : ['pending', 'submitted', 'draft_sent', 'new'].includes(s) ? 'pa' : 'pb');
  function printDoc(title, node) {
    const pa = h('div', { id: 'pa' }, h('h1', { text: 'Golden Zoom' }), h('h2', { text: title }), node, h('p', { class: 'mut', text: '© 2026 Golden Zoom, South Sudan. All rights reserved.' }));
    D.body.append(pa); B.classList.add('printing');
    setTimeout(() => { try { window.print(); } finally { B.classList.remove('printing'); pa.remove(); } }, 60);
  }

  /* ---------- session, navigation state ---------- */
  async function loadMe() {
    try { const j = await api('/me'); ME = j.user; CSRF = j.csrf || ''; } catch { ME = null; }
    if (ME) B.dataset.role = ME.role; else B.removeAttribute('data-role');
    const sin = $('#sin'), sout = $('#sout');
    if (sin) sin.hidden = !!ME;
    if (sout) { sout.hidden = !ME; if (ME) $('#who', sout).textContent = pick(ROLE, ME.role); sout.onclick = async () => { try { await api('/auth/logout', { method: 'POST', body: {} }); } catch { /* already gone */ } go(''); }; }
    return ME;
  }
  const staff = () => ME && ['admin', 'master'].includes(ME.role);

  /* ---------- consent + first-party analytics (no cookies, no raw IP) ---------- */
  let consent = null; try { consent = JSON.parse(ls.get('gz_consent') || 'null'); } catch { consent = null; }
  function beacon() {
    if (!consent || !consent.a || location.pathname.includes('/app/')) return;
    try { navigator.sendBeacon('/api/e', new Blob([JSON.stringify({ p: location.pathname, r: D.referrer, l: L })], { type: 'application/json' })); } catch { /* ignore */ }
  }
  function saveConsent(a) { consent = { v: 1, a: a ? 1 : 0 }; ls.set('gz_consent', JSON.stringify(consent)); $('#ckb')?.remove(); B.classList.remove('cookie-open'); if (a) beacon(); }
  function showConsent(open) {
    $('#ckb')?.remove();
    const an = h('input', { type: 'checkbox', id: 'ckan' }); an.checked = !!(consent && consent.a);
    const panel = h('div', { class: 'ckc', hidden: !open }, h('label', {}, h('input', { type: 'checkbox', checked: true, disabled: true }), h('span', { text: t('ck_n') })), h('label', {}, an, h('span', { text: t('ck_a') })), h('button', { class: 'btn', type: 'button', text: t('ck_save'), onclick: () => saveConsent(an.checked) }));
    const box = h('div', { class: 'ckb gl', id: 'ckb', role: 'dialog', 'aria-label': t('ck_title') }, h('b', { text: t('ck_title') }), h('p', { text: t('ck_text') }),
      h('div', {}, h('button', { class: 'btn', type: 'button', text: t('ck_nec'), onclick: () => saveConsent(false) }), h('button', { class: 'btn o', type: 'button', text: t('ck_cus'), onclick: () => { panel.hidden = !panel.hidden; } }), h('button', { class: 'btn', type: 'button', text: t('ck_all'), onclick: () => saveConsent(true) })), panel);
    B.append(box); B.classList.add('cookie-open');
  }
  $('#cks')?.addEventListener('click', () => showConsent(true));
  if (!consent) showConsent(false); else beacon();

  /* ---------- prices in the visitor's currency (only when the rate is fresh and reliable) ---------- */
  const nf = (n, cur) => { const step = n >= 1e5 ? 100 : n >= 1e3 ? 10 : 1; const v = n >= 100 ? Math.round(n / step) * step : Math.round(n * 100) / 100; return new Intl.NumberFormat(L === 'ar' ? 'ar' : 'en', { style: 'currency', currency: cur, currencyDisplay: cur === 'USD' ? 'symbol' : 'code', maximumFractionDigits: v >= 100 ? 0 : 2 }).format(v); };
  let SET = null, QUOTE = null;
  function paint() {
    if (!SET || !QUOTE) return;
    $$('[data-price]').forEach((el) => {
      const p = SET.prices[el.dataset.price]; if (!p) return;
      const usd = p.cur === 'USD' ? p.amt : p.amt / QUOTE.sar;
      const local = QUOTE.mode === 'local';
      el.textContent = local ? nf(usd * QUOTE.rate, QUOTE.currency) : nf(usd, 'USD');
      const eq = $(`[data-eq="${el.dataset.price}"]`);
      if (eq) eq.textContent = local ? `≈ ${nf(usd, 'USD')}` : (p.cur === 'SAR' ? `${p.amt.toLocaleString('en')} SAR` : '');
    });
    const src = $('#ratesrc'); if (src) src.hidden = QUOTE.mode !== 'local';
    const note = $('#curnote'); if (note) { note.dataset.base = note.dataset.base || note.textContent; note.textContent = note.dataset.base + (QUOTE.reason === 'unreliable' ? ` ${t('ssp')}` : ''); }
  }
  async function loadPrices(cur) {
    try { QUOTE = await api(`/pricing${cur ? `?cur=${cur}` : ''}`); paint(); } catch { /* keep static prices */ }
  }
  function currencyPicker() {
    const box = $('.pk3'); if (!box) return;
    const list = ['', 'USD', 'SAR', 'KES', 'UGX', 'ETB', 'EGP', 'AED', 'EUR', 'GBP', 'CAD', 'AUD', 'SSP'];
    const sel = h('select', { id: 'curpick', 'aria-label': L === 'ar' ? 'العملة' : 'Currency' }, list.map((c) => h('option', { value: c, text: c || (L === 'ar' ? 'تلقائي (حسب موقعك)' : 'Automatic (your location)') })));
    sel.addEventListener('change', () => loadPrices(sel.value));
    box.before(h('div', { class: 'cpick' }, h('label', { for: 'curpick', text: L === 'ar' ? 'العملة: ' : 'Currency: ' }), sel));
  }

  /* ---------- site settings, effects ---------- */
  const fxMode = () => ls.get('gz_fx') || ((innerWidth >= 900 && (navigator.deviceMemory || 8) >= 4 && (navigator.hardwareConcurrency || 4) >= 4 && !(navigator.connection && navigator.connection.saveData)) ? 'full' : 'light');
  function effects() {
    if (!SET || !SET.fx || reduced) return;
    const mode = fxMode(); if (mode === 'off') return;
    const aura = h('div', { id: 'aura', 'aria-hidden': 'true' }); B.append(aura);
    let ax = 0, ay = 0, tx = 0, ty = 0, last = 0, on = false, nRip = 0, lastRip = 0, cur = null, raf = 0;
    const loop = () => { if (Date.now() - last > 2500) { on = false; aura.style.opacity = 0; return; } ax += (tx - ax) * 0.16; ay += (ty - ay) * 0.16; aura.style.transform = `translate(${ax - 140}px,${ay - 140}px)`; requestAnimationFrame(loop); };
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      tx = e.clientX; ty = e.clientY; last = Date.now();
      if (!on) { on = true; ax = tx; ay = ty; aura.style.opacity = 1; requestAnimationFrame(loop); }
      if (Date.now() - lastRip > 140 && nRip < 6) ripple(e.clientX, e.clientY, 0.6);
      const c = e.target.closest ? e.target.closest('.tilt') : null;
      if (cur && cur !== c) { cur.style.transform = ''; cur = null; }
      if (c && !raf) { cur = c; raf = requestAnimationFrame(() => { raf = 0; const b = c.getBoundingClientRect(), x = (tx - b.left) / b.width, y = (ty - b.top) / b.height; c.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 9}deg) rotateY(${(x - 0.5) * 11}deg) translateY(-3px)`; c.style.setProperty('--mx', `${x * 100}%`); c.style.setProperty('--my', `${y * 100}%`); }); }
    }, { passive: true });
    addEventListener('pointerdown', (e) => ripple(e.clientX, e.clientY, 1), { passive: true });
    function ripple(x, y, s) { lastRip = Date.now(); nRip++; const r = h('i', { class: 'rp' }); r.style.left = `${x}px`; r.style.top = `${y}px`; r.style.opacity = s; r.addEventListener('animationend', () => { r.remove(); nRip--; }); B.append(r); }
    $$('.pk,.tile,.cols>div,.cd>div,.steps>div').forEach((e) => e.classList.add('tilt'));
    if (mode === 'full') {
      const go3d = () => { const s = h('script', { src: B.dataset.fx, defer: true }); s.addEventListener('load', () => window.GZFX && window.GZFX.start()); D.head.append(s); };
      ('requestIdleCallback' in window) ? requestIdleCallback(go3d, { timeout: 3000 }) : setTimeout(go3d, 1500);
    }
  }
  function fxToggle() {
    const row = $('footer .copy:last-of-type'); if (!row || !SET || !SET.fx) return;
    const names = { full: ['Effects: Full', 'التأثيرات: كاملة'], light: ['Effects: Light', 'التأثيرات: خفيفة'], off: ['Effects: Off', 'التأثيرات: متوقفة'] };
    const b = h('button', { class: 'lnk', type: 'button' }); const set = () => { b.textContent = pick(names, fxMode()); }; set();
    b.addEventListener('click', () => { ls.set('gz_fx', { full: 'light', light: 'off', off: 'full' }[fxMode()]); location.reload(); });
    row.append(b);
  }

  /* ---------- chatbot (rules, no external service, no data sent anywhere) ---------- */
  function chat() {
    if (!SET || !SET.chat) return;
    const KB = {
      greet: ['Hello! I can help with prices, the Visa Lottery, scholarships and services. What do you need?', 'مرحباً! أستطيع مساعدتك في الأسعار وقرعة التأشيرة والمنح والخدمات. ماذا تحتاج؟'],
      price: ['Logo Start is 350 SAR, Brand + Social is 700 SAR and Full Brand + Site is 1,200 SAR. You get a free draft within 48 hours. See the Packages page for your local currency.', 'باقة بداية الشعار 350 ريال، والهوية + التواصل 700 ريال، والهوية الكاملة + الموقع 1,200 ريال. تحصل على مسودة مجانية خلال 48 ساعة. شاهد صفحة الباقات لعملتك المحلية.'],
      lottery: ['The Diversity Visa Lottery costs $5 in total: $1 is the official US registration fee and $4 is our system and service. Only the US State Department announces dates and selects winners; we cannot influence the result.', 'قرعة التأشيرة المتنوعة تكلّف 5$ إجمالاً: 1$ رسوم التسجيل الرسمية الأمريكية و4$ لنظامنا وخدمتنا. وزارة الخارجية الأمريكية وحدها تعلن المواعيد وتختار الفائزين ولا نستطيع التأثير في النتيجة.'],
      school: ['We help with self-funded and fully funded university applications for $30 per student. We cannot guarantee admission or funding.', 'نساعدك في التقديم للجامعات (ذاتية التمويل وممولة بالكامل) مقابل 30$ لكل طالب. لا نستطيع ضمان القبول أو التمويل.'],
      services: ['We offer design, software, photo and video, and application services. Open the Services page to see them all.', 'نقدّم خدمات التصميم والبرمجيات والتصوير والفيديو والتقديمات. افتح صفحة الخدمات لرؤيتها كلها.'],
      time: ['You get a free draft within 48 hours, and the full project in about one week.', 'تحصل على مسودة مجانية خلال 48 ساعة، والمشروع كاملاً خلال أسبوع تقريباً.'],
      pay: ['You pay on delivery: part on approval and part when the final files arrive. Card payments are being prepared.', 'الدفع عند التسليم: جزء عند الموافقة وجزء عند استلام الملفات النهائية. الدفع بالبطاقة قيد التجهيز.'],
      contact: ['Use the Start a project page and send your details. A team member will reply.', 'استخدم صفحة «ابدأ مشروعك» وأرسل بياناتك وسيردّ عليك أحد الفريق.'],
      team: ['We are developers, IT and network engineers, security, data and cloud engineers and more. Visit the Team page to join us.', 'نحن مطورون ومهندسو تقنية وشبكات وأمن وبيانات وحوسبة سحابية وغيرهم. زر صفحة الفريق للانضمام إلينا.'],
      lang: ['The site works in English and Arabic.', 'الموقع يعمل بالإنجليزية والعربية.'],
      thanks: ['You are welcome!', 'على الرحب والسعة!'],
      fall: ['I am not sure about that yet. I can help with prices, the Visa Lottery, scholarships and services.', 'لست متأكداً من ذلك بعد. أستطيع مساعدتك في الأسعار وقرعة التأشيرة والمنح والخدمات.'],
    };
    const IN = [[/lotter|visa|green ?card|\bdv\b|قرعة|تأشير|لوتري|هجرة/i, 'lottery'], [/scholar|universit|study|منح|جامع|دراس/i, 'school'], [/price|cost|package|how much|سعر|أسعار|اسعار|باقة|باقات|كم/i, 'price'], [/draft|how long|time|deliver|مسود|مدة|وقت|تسليم/i, 'time'], [/pay|stripe|card|دفع|مدفوع|بطاق/i, 'pay'], [/contact|human|person|whatsapp|call|تواصل|واتساب|موظف|شخص/i, 'contact'], [/team|join|career|engineer|job|فريق|وظيف|مهندس|انضم/i, 'team'], [/arabic|english|language|عربي|عربى|انجليزي|لغة/i, 'lang'], [/service|logo|website|app|design|photo|video|خدمات|خدمة|شعار|موقع|تطبيق|تصميم|تصوير/i, 'services'], [/thank|شكر/i, 'thanks'], [/^(hi|hello|hey|salam)|مرحب|السلام|اهلا|أهلا/i, 'greet']];
    const CQ = [['Prices', 'الأسعار', 'price'], ['Visa Lottery', 'قرعة التأشيرة', 'lottery'], ['Scholarship', 'المنحة الدراسية', 'school'], ['Services', 'الخدمات', 'services'], ['Talk to a person', 'التحدث مع شخص', 'contact']];
    const li = L === 'ar' ? 1 : 0;
    const log = h('div', { class: 'cm', 'aria-live': 'polite' }), input = h('input', { placeholder: li ? 'اكتب سؤالك…' : 'Type your question…', maxlength: 200, autocomplete: 'off', 'aria-label': li ? 'سؤالك' : 'Your question' });
    const msg = (cls, text) => { const m = h('div', { class: `m ${cls}`, text }); log.append(m); log.scrollTop = 1e9; return m; };
    const ask = (q, key) => { msg('u', q); const tp = msg('t b', '•••'); setTimeout(() => { tp.remove(); let k = key; if (!k) for (const [re, n] of IN) if (re.test(q)) { k = n; break; } const ar = /[\u0600-\u06FF]/.test(q) || li; msg('b', KB[k || 'fall'][ar ? 1 : 0]); }, 450); };
    const send = () => { const v = input.value.trim(); if (v) { input.value = ''; ask(v.slice(0, 200)); } };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
    const win = h('div', { class: 'chatwin gl', role: 'dialog', 'aria-label': 'Golden Zoom Assistant', hidden: true },
      h('div', { class: 'ch' }, h('div', {}, h('b', { text: li ? 'مساعد جولدن زوم' : 'Golden Zoom Assistant' }), h('small', { text: li ? 'يردّ فوراً' : 'Replies instantly' })), h('button', { type: 'button', 'aria-label': li ? 'إغلاق' : 'Close', text: '×', onclick: () => { win.hidden = true; } })),
      log, h('div', { class: 'cq' }, CQ.map((c) => h('button', { type: 'button', text: c[li], onclick: () => ask(c[li], c[2]) }))), h('div', { class: 'ci' }, input, h('button', { type: 'button', 'aria-label': li ? 'إرسال' : 'Send', text: '➤', onclick: send })));
    const fab = h('button', { class: 'chatfab', type: 'button', 'aria-label': li ? 'محادثة' : 'Chat', onclick: () => { win.hidden = !win.hidden; if (!win.hidden && !log.children.length) msg('b', KB.greet[li]); } });
    fab.append(svgIcon());
    B.append(fab, win);
  }
  function svgIcon() { const s = D.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); for (const d of ['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', 'M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01']) { const p = D.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); } return s; }

  /* ---------- stars ---------- */
  function stars(box, val, onRate) { clear(box); for (let i = 1; i <= 5; i++) box.append(h('button', { type: 'button', class: i <= val ? 'on' : '', 'aria-label': `${i} / 5`, text: '★', onclick: () => onRate(i) })); }
  const starTxt = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

  /* ---------- pages ---------- */
  const pages = {};
  pages.home = async () => {
    const list = $('#rl'), empty = $('#rempty'); let rv = 0;
    try { const { reviews } = await api('/reviews'); clear(list); reviews.forEach((r) => list.append(h('div', { class: 'rv' }, h('span', { class: 'ys', text: starTxt(r.rating) }), ' ', h('b', { text: r.author }), r.body ? h('p', { text: r.body }) : null))); empty.hidden = reviews.length > 0; } catch { /* leave empty state */ }
    const draw = () => stars($('#rs'), rv, (n) => { rv = n; draw(); }); draw();
    $('#rnote').hidden = !!ME;
    $('#rb').addEventListener('click', async () => {
      if (!ME) return go('app/login/'); if (!rv) return say($('#rmsg'), t('pick_rating'), false);
      try { await api('/reviews', { method: 'POST', body: { rating: rv, body: $('#rt').value } }); say($('#rmsg'), t('review_sent'), true); $('#rt').value = ''; rv = 0; draw(); } catch (e) { fail($('#rmsg'), e); }
    });
  };
  pages.packages = () => currencyPicker();
  pages.explore = async () => {
    const CLS = { dev: 's', it: 'd', photo: 'p', eng: 'a' }, CAT = { dev: ['Developer', 'مطوّر'], it: ['IT engineer', 'مهندس تقنية'], photo: ['Photographer', 'مصوّر'], eng: ['Engineer', 'مهندس'] };
    let cat = new URLSearchParams(location.search).get('cat') || '';
    const feed = $('#feed');
    async function load() {
      let posts = []; try { posts = (await api(`/posts${cat ? `?cat=${encodeURIComponent(cat)}` : ''}`)).posts; } catch { /* empty */ }
      clear(feed); if (!posts.length) feed.append(h('p', { class: 'mut', text: u('none') }));
      posts.forEach((p) => {
        const th = h('div', { class: 'th' }); if (p.img) th.style.backgroundImage = `url("${p.img}")`;
        const st = h('span', { class: 'stars' }); stars(st, Math.round(p.rating), async (n) => { if (!ME) return go('app/login/'); try { await api(`/posts/${p.id}/rate`, { method: 'POST', body: { v: n } }); load(); } catch (e) { alert(t(e.code)); } });
        feed.append(h('div', { class: `fc gl tilt ${CLS[p.cat] || 's'}` }, th, h('div', { class: 'fb' }, h('h3', { text: p.title }), h('small', { text: `${L === 'ar' ? 'بواسطة' : 'by'} ${p.author}` }), p.descr ? h('p', { class: 'mut', text: p.descr }) : null, h('div', { class: 'fr' }, h('span', { class: 'tag', text: pick(CAT, p.cat) })), h('div', { class: 'fr' }, st, p.n ? h('b', { text: p.rating.toFixed(1) }) : null, h('small', { text: p.n ? `(${p.n})` : (L === 'ar' ? 'لا تقييمات بعد' : 'No ratings yet') })))));
      });
    }
    $$('#xp button').forEach((b) => { b.classList.toggle('on', b.dataset.f === cat); b.addEventListener('click', () => { cat = b.dataset.f; $$('#xp button').forEach((x) => x.classList.toggle('on', x === b)); load(); }); });
    const can = ME && ME.role !== 'client'; $('#xform').hidden = !can; $('#xnote').hidden = !!can;
    $('#xf').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const m = $('#xm'), f = $('#xi').files[0]; let img;
      try {
        if (f) { if (f.size > 1.5 * 1024 * 1024) throw Object.assign(new Error('x'), { code: 'image_too_large' }); img = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
        const j = await api('/posts', { method: 'POST', body: { title: $('#xt').value, cat: $('#xc').value, descr: $('#xd').value, img } });
        say(m, t(j.status === 'live' ? 'post_live' : 'post_pending'), true); $('#xf').reset(); load();
      } catch (e) { fail(m, e); }
    });
    load();
  };
  function leadForm(formId, outId, type, ids) {
    const f = $(formId); if (!f) return;
    const q = new URLSearchParams(location.search).get('service'); if (q && $(ids.service) && [...$(ids.service).options].some((o) => o.value === q)) $(ids.service).value = q;
    if (ME) { if (ids.name && !$(ids.name).value) $(ids.name).value = ME.name; if (ids.email && !$(ids.email).value) $(ids.email).value = ME.email; }
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const out = $(outId);
      if (!$(ids.agree).checked) return say(out, t('need_consent'), false);
      try {
        await api('/leads', { method: 'POST', body: { type, name: $(ids.name).value, email: $(ids.email).value, phone: $(ids.phone).value, country: $(ids.country).value, service: ids.service ? $(ids.service).value : $(ids.disc).value, msg: $(ids.msg).value, utm: utm(), website: $(ids.hp).value } });
        let extra = ''; if (type === 'project' && ME) { const o = await api('/orders', { method: 'POST', body: { service: $(ids.service).value, brief: $(ids.msg).value, utm: utm() } }); extra = ` ${t('order_ok')} ${o.ref}`; }
        say(out, t('sent') + extra, true); f.reset();
      } catch (e) { fail(out, e); }
    });
  }
  pages.team = () => leadForm('#jf', '#jr', 'join', { name: '#jn', email: '#je', phone: '#jp', country: '#jc', disc: '#js', msg: '#jm', hp: '#jw', agree: '#jk' });
  pages.start = () => leadForm('#sf', '#sr', 'project', { name: '#sn', email: '#se', phone: '#sp', country: '#sc', service: '#ss', msg: '#sm', hp: '#sw', agree: '#sk' });

  pages.login = () => {
    const show = (id) => $$('.lp').forEach((p) => p.classList.toggle('on', p.id === id));
    $$('#lt button').forEach((b) => b.addEventListener('click', () => { $$('#lt button').forEach((x) => x.classList.toggle('on', x === b)); show(b.dataset.t); }));
    $('#lf').addEventListener('click', () => show('fg'));
    let kind = 'client'; $$('#ur button').forEach((b) => b.addEventListener('click', () => { kind = b.dataset.k; $$('#ur button').forEach((x) => x.classList.toggle('on', x === b)); }));
    $('#in').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const m = $('#lm');
      try { const j = await api('/auth/login', { method: 'POST', body: { email: $('#le').value, password: $('#lp').value, code: $('#lc').value } }); CSRF = j.csrf; go(['admin', 'master'].includes(j.user.role) ? (j.user.needs2fa ? 'app/account/' : 'app/analytics/') : 'app/account/'); }
      catch (e) { if (e.code === 'code_required') { $('#lcw').hidden = false; $('#lc').focus(); say(m, L === 'ar' ? 'أدخل رمز التحقق.' : 'Enter your verification code.', false); } else fail(m, e); }
    });
    $('#up').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const m = $('#rm'); if (!$('#rk').checked) return say(m, t('need_consent'), false);
      try { await api('/auth/register', { method: 'POST', body: { kind, name: $('#rn').value, email: $('#re').value, phone: $('#rp').value, country: $('#rc').value, password: $('#rw').value } }); say(m, t('reg_ok'), true); ev.target.reset(); } catch (e) { fail(m, e); }
    });
    $('#fg').addEventListener('submit', async (ev) => { ev.preventDefault(); try { await api('/auth/forgot', { method: 'POST', body: { email: $('#fe').value } }); say($('#fm'), t('reset_sent'), true); } catch (e) { fail($('#fm'), e); } });
    if (ME) go(staff() ? 'app/analytics/' : 'app/account/');
  };
  pages.verify = async () => { const tok = new URLSearchParams(location.search).get('t'); try { await api('/auth/verify', { method: 'POST', body: { token: tok } }); say($('#vm'), t('verified'), true); } catch (e) { fail($('#vm'), e); } };
  pages.reset = () => { const tok = new URLSearchParams(location.search).get('t'); $('#rf').addEventListener('submit', async (ev) => { ev.preventDefault(); try { await api('/auth/reset', { method: 'POST', body: { token: tok, password: $('#np').value } }); say($('#rm'), t('pw_saved'), true); setTimeout(() => go('app/login/'), 1500); } catch (e) { fail($('#rm'), e); } }); };

  pages.account = async () => {
    if (!ME) return go('app/login/');
    $('#ap').textContent = `${ME.name} · ${pick(ROLE, ME.role)} · ${ME.email}`;
    async function orders() { try { const { orders: o } = await api('/orders'); table($('#ot'), [u('Order'), u('Service'), u('Status'), u('Date'), ''], o.map((r) => [r.ref, pick(SVC, r.service), pill(pick(STAT, r.status), sCls(r.status)), fdate(r.created), h('button', { class: 'gb', type: 'button', text: u('Print'), onclick: () => printDoc(`${L === 'ar' ? 'إيصال' : 'Receipt'} ${r.ref}`, h('p', { text: `${pick(SVC, r.service)} · ${pick(STAT, r.status)} · ${fdate(r.created)}` })) })])); } catch { /* ignore */ } }
    orders();
    $('#of').addEventListener('submit', async (ev) => { ev.preventDefault(); try { const j = await api('/orders', { method: 'POST', body: { service: $('#os').value, brief: $('#ob').value, utm: utm() } }); say($('#om'), `${t('order_ok')} ${j.ref}`, true); $('#ob').value = ''; orders(); } catch (e) { fail($('#om'), e); } });
    $('#pf').addEventListener('submit', async (ev) => { ev.preventDefault(); try { await api('/me/password', { method: 'POST', body: { current: $('#pc').value, next: $('#pn').value } }); say($('#pm'), t('saved'), true); ev.target.reset(); } catch (e) { fail($('#pm'), e); } });
    // two-factor
    const tf = $('#tf'), tb = $('#tb'); tf.hidden = false;
    const mfa = () => {
      clear(tb);
      if (ME.totp_on) { $('#tm').textContent = L === 'ar' ? 'المصادقة الثنائية مفعّلة.' : 'Two-factor authentication is on.'; return; }
      $('#tm').textContent = ME.needs2fa ? (L === 'ar' ? 'مطلوب لحسابك. فعّلها للمتابعة.' : 'Required for your role. Turn it on to continue.') : (L === 'ar' ? 'أضف طبقة حماية إضافية.' : 'Add an extra layer of protection.');
      tb.append(h('button', { class: 'gb', type: 'button', text: L === 'ar' ? 'إعداد' : 'Set up', onclick: async (e) => {
        try {
          const s = await api('/me/2fa/setup', { method: 'POST', body: {} }); const code = h('input', { inputmode: 'numeric', maxlength: 6, placeholder: '123456', 'aria-label': '6-digit code' }); const out = h('p', { class: 'msg', role: 'status' });
          e.target.replaceWith(h('div', {}, h('p', { class: 'mut', text: L === 'ar' ? 'أضف هذا المفتاح إلى تطبيق المصادقة ثم اكتب الرمز:' : 'Add this key to your authenticator app, then type the code:' }), h('p', {}, h('code', { text: s.secret })), h('p', {}, h('a', { href: s.uri, text: L === 'ar' ? 'فتح في تطبيق المصادقة' : 'Open in authenticator app' })), code,
            h('button', { class: 'gb', type: 'button', text: L === 'ar' ? 'تفعيل' : 'Turn on', onclick: async () => { try { const j = await api('/me/2fa/enable', { method: 'POST', body: { code: code.value } }); ME.totp_on = true; ME.needs2fa = false; clear(tb); tb.append(h('p', { class: 'msg ok', text: L === 'ar' ? 'تم التفعيل. احفظ رموز الاسترداد (تظهر مرة واحدة):' : 'Turned on. Save these recovery codes (shown once):' }), h('pre', { text: j.recovery.join('\n') })); $('#tm').textContent = ''; } catch (er) { fail(out, er); } } }), out));
        } catch (er) { say($('#tm'), t(er.code), false); }
      } }));
    }; mfa();
    $('#ex').addEventListener('click', async () => { try { const j = await api('/me/export'); const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' })), download: 'golden-zoom-data.json' }); D.body.append(a); a.click(); a.remove(); } catch (e) { fail($('#dm'), e); } });
    $('#dl').addEventListener('click', (e) => {
      const pw = h('input', { type: 'password', placeholder: t('confirm_del'), autocomplete: 'current-password' });
      e.target.replaceWith(pw, h('button', { class: 'gb red', type: 'button', text: u('Confirm'), onclick: async () => { try { await api('/me', { method: 'DELETE', body: { password: pw.value } }); alert(t('deleted')); go(''); } catch (er) { fail($('#dm'), er); } } }));
    });
  };

  /* ---------- admin: analytics ---------- */
  const SV = (tag, a, txt) => { const e = D.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a || {})) e.setAttribute(k, v); if (txt != null) e.textContent = txt; return e; };
  const COL = ['#7b9cff', '#ff7b6f', '#3ccf86', '#F2B824', '#a78bfa', '#9aa8ba'];
  function barList(el, rows, fmt = (r) => r.n) { clear(el); if (!rows.length) { el.append(h('p', { class: 'mut', text: u('none') })); return; } const max = Math.max(...rows.map((r) => r.n), 1); rows.forEach((r, i) => { const fill = h('i'); fill.style.width = `${Math.max(4, (r.n / max) * 100)}%`; fill.style.background = COL[i % COL.length]; el.append(h('div', { class: 'bl' }, h('div', {}, h('span', { text: r.label }), h('b', { text: fmt(r) })), h('div', { class: 'tk' }, fill))); }); }
  function area(svg, labels, vals, color) {
    clear(svg); const W = 520, H = svg.viewBox.baseVal.height, pl = 30, pb = 26, pt = 10, w = W - pl - 8, ht = H - pb - pt, mx = Math.max(...vals, 1);
    [0, 0.5, 1].forEach((f) => { const y = pt + ht - f * ht; svg.append(SV('line', { x1: pl, x2: W - 8, y1: y, y2: y, stroke: '#243247', 'stroke-dasharray': '4 4' }), SV('text', { x: pl - 6, y: y + 4, 'text-anchor': 'end', fill: '#9aa8ba', 'font-size': 11 }, Math.round(mx * f))); });
    if (!vals.length) return;
    const pts = vals.map((v, i) => [pl + (vals.length === 1 ? w / 2 : (i * w) / (vals.length - 1)), pt + ht - (v / mx) * ht]);
    svg.append(SV('path', { d: `M${pts.map((p) => p.join(',')).join('L')}L${pts[pts.length - 1][0]},${pt + ht}L${pts[0][0]},${pt + ht}Z`, fill: color, opacity: 0.18 }), SV('path', { d: `M${pts.map((p) => p.join(',')).join('L')}`, fill: 'none', stroke: color, 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    pts.forEach((p, i) => { svg.append(SV('circle', { cx: p[0], cy: p[1], r: 4, fill: '#14213a', stroke: color, 'stroke-width': 2.5 })); if (i % Math.ceil(vals.length / 7) === 0) svg.append(SV('text', { x: p[0], y: H - 8, 'text-anchor': 'middle', fill: '#9aa8ba', 'font-size': 11 }, labels[i])); });
  }
  pages.analytics = async () => {
    if (!staff()) return go('app/login/'); if (ME.needs2fa) return go('app/account/');
    $('#vas').textContent = pick(ROLE, ME.role); $('#dash').dataset.r = ME.role === 'master' ? 'm' : 'a';
    let s; try { s = await api('/admin/stats'); } catch (e) { return say($('#an'), t(e.code), false); }
    const total = (a) => a.reduce((x, r) => x + r.n, 0), act = s.ordersByStatus.filter((r) => !['delivered', 'cancelled'].includes(r.status));
    const kpi = (l, v, bad) => h('div', { class: 'k' }, h('span', { text: l }), h('b', { class: bad ? 'bad' : '', text: v }));
    $('#kp').append(...[s.revenue30 !== undefined ? kpi(L === 'ar' ? 'إيرادات 30 يوماً (USD)' : 'Revenue, 30 days (USD)', Math.round(s.revenue30).toLocaleString('en')) : null, kpi(L === 'ar' ? 'طلبات نشطة' : 'Active orders', total(act)), kpi(L === 'ar' ? 'طلبات متأخرة' : 'Delayed orders', s.delayed.length, s.delayed.length > 0), kpi(L === 'ar' ? 'عملاء جدد (30 يوماً)' : 'New clients (30 days)', s.newClients), kpi(L === 'ar' ? 'طلبات واردة (30 يوماً)' : 'Requests (30 days)', s.leads), kpi(L === 'ar' ? 'زيارات (14 يوماً)' : 'Visits (14 days)', total(s.visits))].filter(Boolean));
    area($('#c1'), s.visits.map((r) => r.day.slice(5)), s.visits.map((r) => r.n), COL[0]);
    barList($('#c2'), s.ordersByStatus.map((r) => ({ label: pick(STAT, r.status), n: r.n })));
    barList($('#c3'), s.countries.map((r) => ({ label: r.country, n: r.n })));
    const dl = $('#c4'); clear(dl); if (!s.delayed.length) dl.append(h('p', { class: 'mut', text: u('none') })); s.delayed.forEach((d) => dl.append(h('div', { class: 'dl' }, h('b', { text: d.ref }), h('span', { text: pick(SVC, d.service) }), pill(`${d.days} ${L === 'ar' ? 'يوم' : 'd'}`, 'pc'))));
    barList($('#c5'), s.pages.map((r) => ({ label: r.path, n: r.n }))); barList($('#c6'), s.referrers.map((r) => ({ label: r.ref, n: r.n })));
    const tm = $('#c7'); clear(tm); if (!s.team.length) tm.append(h('p', { class: 'mut', text: u('none') })); s.team.forEach((m) => tm.append(h('div', { class: 'dev' }, h('span', { class: 'av', text: m.name.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase() }), h('div', {}, h('b', { text: m.name }), h('small', { text: `${pick(ROLE, m.role)} · ${m.posts} ${L === 'ar' ? 'أعمال' : 'works'}` })), h('i', { class: 'rt', text: m.rating ? `★ ${m.rating}` : '–' }))));
    area($('#c8'), s.ordersWeek.map((r) => r.day.slice(5)), s.ordersWeek.map((r) => r.n), COL[2]);
  };

  /* ---------- admin: console ---------- */
  pages.console = async () => {
    if (!staff()) return go('app/login/'); if (ME.needs2fa) return go('app/account/');
    const master = ME.role === 'master'; $('#vas').textContent = pick(ROLE, ME.role); $('#cns').dataset.r = master ? 'm' : 'a';
    const act = async (fn, out) => { try { await fn(); if (out) say(out, t('saved'), true); await all(); } catch (e) { fail(out || $('#um'), e); } };
    const btn = (label, fn, { red, lock } = {}) => h('button', { class: `gb${red ? ' red' : ''}${lock ? ' lock' : ''}`, type: 'button', disabled: !!lock, title: lock ? (L === 'ar' ? 'للمدير العام فقط' : 'Master Admin only') : '', text: label, onclick: fn });
    let confirmId = '';
    const del = (key, label, fn, lock) => btn(confirmId === key ? u('Confirm') : label, () => { if (confirmId === key) { confirmId = ''; fn(); } else { confirmId = key; all(); } }, { red: true, lock });
    async function users() { const { users: us } = await api('/admin/users'); table($('#ut'), [u('Name'), u('Email'), u('Role'), u('Status'), u('Actions')], us.map((x) => {
      const isStaff = ['admin', 'master'].includes(x.role), own = x.id === ME.id, off = own || x.role === 'master';
      return [x.name, x.email, pick(ROLE, x.role), pill(u(x.status[0].toUpperCase() + x.status.slice(1)), sCls(x.status)), h('span', {}, off ? '' : [
        x.status === 'pending' ? btn(u('Approve'), () => act(() => api(`/admin/users/${x.id}`, { method: 'PATCH', body: { action: 'approve' } })), { lock: !master }) : null,
        ['client', 'developer', 'employee'].includes(x.role) ? btn(u('Upgrade'), () => act(() => api(`/admin/users/${x.id}`, { method: 'PATCH', body: { action: 'upgrade' } })), { lock: x.role === 'employee' && !master }) : null,
        x.status !== 'pending' ? btn(x.status === 'suspended' ? u('Activate') : u('Suspend'), () => act(() => api(`/admin/users/${x.id}`, { method: 'PATCH', body: { action: x.status === 'suspended' ? 'activate' : 'suspend' } })), { lock: isStaff && !master }) : null,
        del(`u${x.id}`, u('Delete'), () => act(() => api(`/admin/users/${x.id}`, { method: 'DELETE' })), !master)])];
    })); }
    const OPT = Object.keys(STAT);
    async function orders() { const { orders: os } = await api('/orders'); table($('#ot'), [u('Order'), u('Client'), u('Service'), u('Status'), u('Amount'), u('Actions')], os.map((o) => {
      const sel = h('select', { 'aria-label': u('Status') }, OPT.map((k) => h('option', { value: k, text: pick(STAT, k), selected: k === o.status }))); sel.addEventListener('change', () => act(() => api(`/orders/${o.id}`, { method: 'PATCH', body: { status: sel.value } })));
      return [o.ref, o.client || '–', pick(SVC, o.service), sel, o.amount_usd == null ? '–' : `$${o.amount_usd}`, h('span', {}, btn(u('Print'), () => printDoc(`${L === 'ar' ? 'فاتورة' : 'Invoice'} ${o.ref}`, h('p', { text: `${pick(SVC, o.service)} · ${pick(STAT, o.status)} · ${o.amount_usd == null ? '' : `$${o.amount_usd}`}` }))), del(`o${o.id}`, u('Delete'), () => act(() => api(`/orders/${o.id}`, { method: 'DELETE' })), !master))];
    })); $('#pl').onclick = () => printDoc(u('Print_orders'), h('table', { border: 1, cellpadding: 6 }, os.map((o) => h('tr', {}, h('td', { text: o.ref }), h('td', { text: pick(SVC, o.service) }), h('td', { text: pick(STAT, o.status) }))))); }
    async function content() {
      const { posts } = await api('/admin/posts'); const px = clear($('#px')); if (!posts.length) px.append(h('p', { class: 'mut', text: u('none') }));
      posts.forEach((p) => px.append(h('div', { class: 'mr' }, h('span', {}, p.title, h('small', { text: p.author })), pill(p.status === 'live' ? u('Live') : u('Pending'), sCls(p.status)), h('span', {}, p.status !== 'live' ? btn(u('Approve'), () => act(() => api(`/admin/posts/${p.id}`, { method: 'PATCH', body: { action: 'approve' } }))) : btn(u('Hide'), () => act(() => api(`/admin/posts/${p.id}`, { method: 'PATCH', body: { action: 'hide' } }))), del(`p${p.id}`, u('Delete'), () => act(() => api(`/admin/posts/${p.id}`, { method: 'DELETE' })))))));
      const { reviews } = await api('/admin/reviews'); const pr = clear($('#pr')); if (!reviews.length) pr.append(h('p', { class: 'mut', text: u('none') }));
      reviews.forEach((r) => pr.append(h('div', { class: 'mr' }, h('span', {}, `${starTxt(r.rating)} ${r.author}`, h('small', { text: r.body || '' })), pill(r.status === 'live' ? u('Live') : u('Pending'), sCls(r.status)), h('span', {}, r.status !== 'live' ? btn(u('Approve'), () => act(() => api(`/admin/reviews/${r.id}`, { method: 'PATCH', body: { action: 'approve' } }))) : btn(u('Hide'), () => act(() => api(`/admin/reviews/${r.id}`, { method: 'PATCH', body: { action: 'hide' } })))))));
    }
    async function leads() { const { leads: ls2 } = await api('/admin/leads'); table($('#lt2'), [u('Type'), u('Name'), u('Email'), u('Service'), u('Message'), u('Status')], ls2.map((l) => { const sel = h('select', {}, ['new', 'contacted', 'closed'].map((k) => h('option', { value: k, text: k, selected: k === l.status }))); sel.addEventListener('change', () => act(() => api(`/admin/leads/${l.id}`, { method: 'PATCH', body: { status: sel.value } }))); return [l.type, l.name, l.email, l.service || '', (l.msg || '').slice(0, 120), sel]; })); }
    let CUR = null;
    async function settings() {
      CUR = await api('/settings'); const ft = clear($('#ft'));
      [['fx', L === 'ar' ? 'التأثيرات ثلاثية الأبعاد والحركة' : '3D and motion effects'], ['chat', L === 'ar' ? 'المساعد الذكي' : 'Chatbot']].forEach(([k, label]) => { const cb = h('input', { type: 'checkbox' }); cb.checked = !!CUR[k]; cb.addEventListener('change', () => act(() => api('/admin/settings', { method: 'PATCH', body: { [k]: cb.checked } }), $('#fm'))); ft.append(h('label', { class: 'sw2' }, h('span', { text: label }), cb, h('i'))); });
      ft.append(h('p', { class: 'mut', text: L === 'ar' ? 'يُطبَّق على كل الزوار فوراً. شريط الكوكيز يبقى دائماً لأسباب قانونية.' : 'Applies to every visitor immediately. The cookie notice always stays on for legal reasons.' }));
      const pt = clear($('#pt')); Object.entries(CUR.prices).forEach(([k, p]) => pt.append(h('div', { class: 'pr2' }, h('span', { text: k }), h('input', { type: 'number', min: 0, max: 100000, step: 'any', value: p.amt, dataset: { k }, 'aria-label': k }), h('small', { text: p.cur }))));
    }
    $('#ps').onclick = () => act(() => { const prices = {}; $$('#pt input').forEach((i) => { prices[i.dataset.k] = { amt: Number(i.value), cur: CUR.prices[i.dataset.k].cur }; }); return api('/admin/settings', { method: 'PATCH', body: { prices } }); }, $('#pm'));
    async function audit() { if (!master) return; const { audit: a } = await api('/admin/audit'); table($('#au'), [u('When'), u('Who'), u('Action'), u('Target')], a.map((r) => [new Date(r.ts * 1000).toLocaleString(L === 'ar' ? 'ar' : 'en'), r.actor, r.action, r.target || ''])); }
    $('#uf').addEventListener('submit', (ev) => { ev.preventDefault(); act(async () => { await api('/admin/users', { method: 'POST', body: { name: $('#un').value, email: $('#ue').value, kind: 'employee' } }); ev.target.reset(); }, $('#um')); });
    async function all() { await Promise.all([users(), orders(), content(), leads(), settings(), audit()]).catch((e) => say($('#um'), t(e.code), false)); }
    await all();
  };

  /* ---------- start ---------- */
  (async () => {
    utm();
    await loadMe();
    const [s] = await Promise.allSettled([api('/settings'), loadPrices()]);
    SET = s.status === 'fulfilled' ? s.value : { fx: false, chat: false, prices: {} };
    paint(); effects(); fxToggle(); chat();
    if (pages[PAGE]) { try { await pages[PAGE](); } catch (e) { console.error(e); } }
  })();
})();

'use strict';
// One dashboard for everyone. The server decides what each role may read or change; this file only decides what to show.
(async () => {
  const { D, L, ar, $, T, h, S, api, loadMe, say, error, onSubmit, go, date, showButtons } = GZ;
  if (!(await loadMe())) return go('app/login/');
  const me = S.me, master = me.role === 'master', admin = master || me.role === 'admin', worker = me.role === 'employee';
  const main = $('#main');

  const ROLE = { client: T('Client', 'عميل'), developer: T('Developer', 'مطوّر'), employee: T('Employee', 'موظف'), admin: T('Sub-admin', 'مدير مساعد'), master: T('Admin', 'المدير') };
  const STATUS = { new: ['y', T('New', 'جديد')], in_progress: ['k', T('In progress', 'قيد التنفيذ')], draft_sent: ['k', T('Draft sent', 'أُرسلت المسودة')], submitted: ['k', T('Submitted', 'تم التقديم')], in_review: ['k', T('In review', 'قيد المراجعة')], delayed: ['r', T('Delayed', 'متأخر')], delivered: ['g', T('Delivered', 'تم التسليم')], cancelled: ['', T('Cancelled', 'ملغى')] };
  const STATE = { active: ['g', T('Active', 'نشط')], pending: ['y', T('Waiting for approval', 'بانتظار الموافقة')], suspended: ['r', T('Suspended', 'موقوف')], live: ['g', T('Published', 'منشور')], contacted: ['k', T('Contacted', 'تم التواصل')], closed: ['', T('Closed', 'مغلق')], new: ['y', T('New', 'جديد')] };
  const SVC = { logo_start: ['Logo Start', 'بداية الشعار'], brand_social: ['Brand + Social', 'الهوية + التواصل'], full_site: ['Full Brand + Site', 'هوية كاملة + موقع'], social_design: ['Social media design', 'تصميم التواصل'], menus_flyers: ['Books, catalogues and menus', 'كتب وكتالوجات وقوائم'], website: ['Business website', 'موقع أعمال'], online_store: ['Online store', 'متجر إلكتروني'], mobile_app: ['Mobile app', 'تطبيق جوال'], dashboard: ['Dashboard', 'لوحة تحكم'], photography: ['Products and food photography', 'تصوير المنتجات والطعام'], event_coverage: ['Events and venues photography', 'تصوير الفعاليات والأماكن'], university: ['University application', 'التقديم للجامعات'], lottery: ['Diversity Visa registration', 'تسجيل قرعة التأشيرة'], other: ['Something else', 'شيء آخر'] };
  const svc = (k) => (SVC[k] ? SVC[k][ar ? 1 : 0] : k), st = (map, k) => h('span', { class: `st ${(map[k] || [''])[0]}`, text: (map[k] || ['', k])[1] });
  const nf = (n) => new Intl.NumberFormat(ar ? 'ar' : 'en').format(n), usd = (n) => (n === null || n === undefined ? T('Not set', 'غير محدد') : `$${nf(n)}`);
  const none = (en, a) => h('p', { class: 'soft', text: T(en, a) });
  const btn = (text, onclick, line) => h('button', { type: 'button', class: `btn small${line ? ' line' : ''}`, text, onclick });
  const sure = (en, a) => window.confirm(T(en, a));
  const head = (title, ...side) => h('div', { class: 'headrow' }, h('h1', { text: title }), side);
  const table = (cols, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', text: c })))), h('tbody', {}, rows)));
  const row = (cells, open) => h('tr', open ? { class: 'go', tabindex: 0, onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); } } : {}, cells.map((c) => h('td', {}, c)));
  const field = (id, label, el) => { el.id = id; return [h('label', { for: id, text: label }), el]; };
  const select = (opts, value, on) => { const s = h('select', {}, opts.map(([v, t]) => h('option', { value: v, text: t, selected: String(v) === String(value) }))); if (on) s.addEventListener('change', () => on(s.value)); return s; };
  const out = h('p', { class: 'msg', role: 'status' }); // one message line, moved into every screen
  const act = async (fn, done) => { try { await fn(); if (done) await done(); say(out, T('Saved.', 'تم الحفظ.'), true); } catch (e) { say(out, error(e), false); } };
  const filter = (box, rows) => { const i = h('input', { type: 'search', placeholder: T('Search', 'بحث'), 'aria-label': T('Search', 'بحث') }); i.addEventListener('input', () => { const q = i.value.toLowerCase(); rows.forEach((r) => { r.hidden = !r.textContent.toLowerCase().includes(q); }); }); return i; };

  /* ---------- screens ---------- */
  const ordersTable = (orders) => {
    if (!orders.length) return none(worker ? 'No orders are assigned to you yet.' : 'No orders yet.', worker ? 'لا توجد طلبات مسندة إليك بعد.' : 'لا توجد طلبات بعد.');
    const cols = [T('Order', 'الطلب'), ...(admin || worker ? [T('Client', 'العميل')] : []), T('Service', 'الخدمة'), T('Status', 'الحالة'), ...(admin ? [T('Assigned to', 'مسند إلى'), T('Amount', 'المبلغ')] : []), T('Updated', 'آخر تحديث')];
    return table(cols, orders.map((o) => row([h('b', { class: 'num', text: o.ref }), ...(admin || worker ? [o.client || T('Deleted account', 'حساب محذوف')] : []), svc(o.service), st(STATUS, o.status), ...(admin ? [o.assignee || h('span', { class: 'soft', text: T('Nobody', 'لا أحد') }), h('span', { class: 'num', text: usd(o.amount_usd) })] : []), h('span', { class: 'num', text: date(o.updated) })], () => { location.hash = `orders/${o.id}`; })));
  };
  const bars = (rows) => { if (!rows.length) return none('No data yet.', 'لا توجد بيانات بعد.'); const max = Math.max(...rows.map((r) => r[1])); return h('div', { class: 'bars' }, rows.map(([label, n]) => { const i = h('i'); i.style.width = `${Math.max(2, (n / max) * 100)}%`; return h('div', {}, h('span', { text: label }), i, h('b', { class: 'num', text: nf(n) })); })); };
  function visitsChart(rows) {
    const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10)), v = days.map((d) => (rows.find((r) => r.day === d) || { n: 0 }).n), max = Math.max(...v, 1), W = 640, H = 190;
    const el = (t, a, text) => { const e = D.createElementNS('http://www.w3.org/2000/svg', t); Object.entries(a).forEach(([k, x]) => e.setAttribute(k, x)); if (text !== undefined) e.textContent = text; return e; };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': T('Visits per day, last 14 days', 'الزيارات اليومية، آخر 14 يوماً') });
    v.forEach((n, i) => { const w = W / 14, bh = (n / max) * 130; svg.append(el('rect', { x: i * w + 4, y: 154 - bh, width: w - 8, height: Math.max(bh, 1), fill: i === 13 ? '#d3a637' : '#1b1b1a' })); if (n) svg.append(el('text', { x: i * w + w / 2, y: 148 - bh, 'text-anchor': 'middle' }, n)); if (i % 2) svg.append(el('text', { x: i * w + w / 2, y: 176, 'text-anchor': 'middle' }, `${Number(days[i].slice(8))}/${Number(days[i].slice(5, 7))}`)); });
    return svg;
  }

  const screens = {
    async overview() {
      if (!admin) {
        const { orders } = await api('/orders'), open = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
        const first = me.name.split(' ')[0];
        return [head(T(`Hello, ${first}`, `مرحباً ${first}`), worker ? null : h('a', { class: 'btn', href: `/${L}/start/`, text: T('New request', 'طلب جديد') })),
          h('h2', { text: worker ? T('Your open work', 'أعمالك المفتوحة') : T('Your open orders', 'طلباتك المفتوحة') }), ordersTable(open),
          !worker && orders.some((o) => o.status === 'delivered') ? reviewForm() : null];
      }
      const [s, { orders }, { leads }] = await Promise.all([api('/admin/stats'), api('/orders'), api('/admin/leads')]);
      const n = (label, v, bad) => h('div', { class: bad ? 'bad' : '' }, h('b', { text: v }), label);
      const active = s.ordersByStatus.filter((r) => !['delivered', 'cancelled'].includes(r.status)).reduce((a, r) => a + r.n, 0), fresh = leads.filter((l) => l.status === 'new');
      const todo = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status) && (!o.assigned_to || o.status === 'delayed'));
      return [head(T('Overview', 'نظرة عامة')),
        h('div', { class: 'nums' }, n(T('active orders', 'طلبات نشطة'), nf(active)), n(T('delayed', 'متأخرة'), nf(s.delayed.length), s.delayed.length > 0), n(T('new requests', 'طلبات تواصل جديدة'), nf(fresh.length)), n(T('new clients, 30 days', 'عملاء جدد، 30 يوماً'), nf(s.newClients)), s.revenue30 !== undefined ? n(T('delivered value, 30 days', 'قيمة المسلَّم، 30 يوماً'), `$${nf(Math.round(s.revenue30))}`) : null),
        h('h2', { text: T('Orders that need you', 'طلبات تحتاج إليك') }), todo.length ? ordersTable(todo.slice(0, 8)) : none('Every open order has someone working on it.', 'كل طلب مفتوح لديه من يعمل عليه.'),
        h('div', { class: 'pair' }, h('div', {}, h('h2', { text: T('Visits, last 14 days', 'الزيارات، آخر 14 يوماً') }), visitsChart(s.visits), h('p', { class: 'hint', text: T('Only visitors who allowed counting.', 'فقط من سمحوا بالعد.') })), h('div', {}, h('h2', { text: T('Orders by status', 'الطلبات حسب الحالة') }), bars(s.ordersByStatus.map((r) => [(STATUS[r.status] || ['', r.status])[1], r.n])), h('h2', { text: T('Top countries', 'أكثر الدول') }), bars(s.countries.slice(0, 5).map((r) => [r.country === 'ZZ' ? T('Unknown', 'غير معروف') : new Intl.DisplayNames([L], { type: 'region' }).of(r.country), r.n]))))];
    },

    async orders(id) {
      if (id) return order(id);
      const { orders } = await api('/orders'), t = ordersTable(orders);
      return [head(worker ? T('My work', 'أعمالي') : admin ? T('Orders', 'الطلبات') : T('My orders', 'طلباتي'), orders.length ? filter(t, [...t.querySelectorAll('tbody tr')]) : null, !admin && !worker ? h('a', { class: 'btn', href: `/${L}/start/`, text: T('New request', 'طلب جديد') }) : null), t];
    },

    async requests() {
      const { leads } = await api('/admin/leads'), TYPE = { project: T('Project', 'مشروع'), join: T('Wants to work with us', 'يريد العمل معنا'), contact: T('Question', 'سؤال') };
      const rows = leads.map((l) => row([[h('b', { text: l.name }), h('br'), h('a', { href: `mailto:${l.email}`, text: l.email }), l.phone ? [h('br'), h('a', { href: `tel:${l.phone}`, dir: 'ltr', text: l.phone })] : null], [TYPE[l.type], h('br'), h('span', { class: 'soft', text: svc(l.service) })], l.msg || '', h('span', { class: 'num', text: date(l.created) }), select(['new', 'contacted', 'closed'].map((k) => [k, STATE[k][1]]), l.status, (v) => act(() => api(`/admin/leads/${l.id}`, 'PATCH', { status: v })))]));
      return [head(T('Requests', 'طلبات التواصل'), rows.length ? filter(null, rows) : null), rows.length ? table([T('From', 'من'), T('About', 'بخصوص'), T('Message', 'الرسالة'), T('Received', 'التاريخ'), T('Status', 'الحالة')], rows) : none('Messages from the website forms will appear here.', 'ستظهر هنا رسائل نماذج الموقع.')];
    },

    async people() {
      const { users } = await api('/admin/users'), box = h('div');
      const linkBox = (link, name) => { const i = h('input', { readonly: true, value: link, dir: 'ltr', 'aria-label': T('Link', 'الرابط') }); box.replaceChildren(h('div', { class: 'linkbox' }, h('b', { text: T(`Send this link to ${name}`, `أرسل هذا الرابط إلى ${name}`) }), h('p', { class: 'hint', text: T('They use it to choose their own password. It works once, for 3 days. Send it only to them.', 'يستخدمه لاختيار كلمة مروره بنفسه. يعمل مرة واحدة ولمدة 3 أيام. أرسله إليه فقط.') }), i, h('p', {}, btn(T('Copy link', 'نسخ الرابط'), async (e) => { i.select(); try { await navigator.clipboard.writeText(link); } catch { D.execCommand('copy'); } e.target.textContent = T('Copied', 'تم النسخ'); })))); box.scrollIntoView({ block: 'center' }); };
      const change = (u, body, q) => (!q || sure(...q)) && act(async () => { const j = await api(`/admin/users/${u.id}`, 'PATCH', body); await open(); if (j.link) { S.link = [j.link, u.name]; await open(); } });
      const rows = users.map((u) => {
        const locked = u.id === me.id || u.role === 'master' || (!master && u.role === 'admin');
        return row([[h('b', { text: u.name }), h('br'), h('span', { class: 'soft', text: u.email })],
          master && !locked ? select(['client', 'developer', 'employee', 'admin'].map((r) => [r, ROLE[r]]), u.role, (v) => (sure(`Change ${u.name} to ${ROLE[v]}? They will need to sign in again.`, `تغيير دور ${u.name} إلى ${ROLE[v]}؟ سيحتاج إلى تسجيل الدخول من جديد.`) ? change(u, { action: 'role', role: v }) : open())) : ROLE[u.role],
          st(STATE, u.status), h('span', { class: 'num', text: u.last_login ? date(u.last_login) : T('Never', 'أبداً') }),
          locked ? (u.id === me.id ? T('You', 'أنت') : '') : [
            u.status === 'pending' && master ? btn(T('Approve', 'موافقة'), () => change(u, { action: 'approve' })) : null,
            u.status === 'active' && master ? btn(T('New password link', 'رابط كلمة مرور جديدة'), () => change(u, { action: 'reset' }), 1) : null,
            u.status === 'active' ? btn(T('Suspend', 'إيقاف'), () => change(u, { action: 'suspend' }, [`Suspend ${u.name}? They will be signed out now.`, `إيقاف ${u.name}؟ سيتم تسجيل خروجه الآن.`]), 1) : null,
            u.status === 'suspended' ? btn(T('Activate', 'تفعيل'), () => change(u, { action: 'activate' }), 1) : null,
            master ? btn(T('Delete', 'حذف'), () => sure(`Delete ${u.name}? Their posts and reviews are deleted too. This cannot be undone.`, `حذف ${u.name}؟ ستُحذف منشوراته وتقييماته أيضاً. لا يمكن التراجع.`) && act(() => api(`/admin/users/${u.id}`, 'DELETE'), open), 1) : null]]);
      });
      if (S.link) { const l = S.link; S.link = null; setTimeout(() => linkBox(...l)); }
      const nm = h('input', { maxlength: 80, required: true, autocomplete: 'off' }), em = h('input', { type: 'email', maxlength: 254, required: true, autocomplete: 'off' }), rl = select(['employee', ...(master ? ['admin'] : []), 'client', 'developer'].map((r) => [r, ROLE[r]]), 'employee'), ms = h('p', { class: 'msg', role: 'status' });
      const f = h('form', { class: 'narrow', novalidate: true, hidden: true }, field('pn', T('Full name', 'الاسم الكامل'), nm), field('pe', T('Email', 'البريد الإلكتروني'), em), field('pr', T('Role', 'الدور'), rl),
        h('p', { class: 'hint', text: master ? T('Sub-admins manage orders, clients and content. Employees see only orders you assign to them.', 'المدير المساعد يدير الطلبات والعملاء والمحتوى. الموظف يرى فقط الطلبات المسندة إليه.') : T('The Admin must approve new employees and developers.', 'يجب أن يوافق المدير على الموظفين والمطورين الجدد.') }), h('button', { class: 'btn', type: 'submit', text: T('Add person', 'إضافة شخص') }), ms);
      onSubmit(f, ms, async () => { const j = await api('/admin/users', 'POST', { name: nm.value, email: em.value, role: rl.value }); if (j.link) S.link = [j.link, j.user.name]; await open(); });
      return [head(T('People', 'الأشخاص'), filter(null, rows), h('button', { class: 'btn', type: 'button', text: T('Add person', 'إضافة شخص'), onclick: () => { f.hidden = !f.hidden; if (!f.hidden) nm.focus(); } })), f, box, table([T('Name', 'الاسم'), T('Role', 'الدور'), T('Status', 'الحالة'), T('Last sign-in', 'آخر دخول'), ''], rows)];
    },

    async content() {
      const [{ posts }, { reviews }] = await Promise.all([api('/admin/posts'), api('/admin/reviews')]);
      const toggle = (kind, x) => btn(x.status === 'live' ? T('Hide', 'إخفاء') : T('Publish', 'نشر'), () => act(() => api(`/admin/${kind}/${x.id}`, 'PATCH', { action: x.status === 'live' ? 'hide' : 'approve' }), open), x.status === 'live');
      return [head(T('Content', 'المحتوى')), h('h2', { text: T('Reviews', 'التقييمات') }), reviews.length ? table([T('From', 'من'), T('Rating', 'التقييم'), T('Review', 'النص'), T('Status', 'الحالة'), ''], reviews.map((r) => row([r.author, `${r.rating}/5`, r.body || '', st(STATE, r.status), toggle('reviews', r)]))) : none('No reviews yet.', 'لا توجد تقييمات بعد.'),
        h('h2', { text: T('Posts in Explore', 'منشورات استكشف') }), posts.length ? table([T('Post', 'المنشور'), T('By', 'بواسطة'), T('Status', 'الحالة'), ''], posts.map((p) => row([[p.img ? h('img', { src: p.img, alt: '', width: 120 }) : null, h('b', { text: p.title }), p.descr ? h('div', { class: 'soft', text: p.descr }) : null], p.author, st(STATE, p.status), [toggle('posts', p), btn(T('Delete', 'حذف'), () => sure('Delete this post? This cannot be undone.', 'حذف هذا المنشور؟ لا يمكن التراجع.') && act(() => api(`/admin/posts/${p.id}`, 'DELETE'), open), 1)]]))) : none('No posts yet.', 'لا توجد منشورات بعد.')];
    },

    async posts() {
      const { posts } = await api('/me/posts'), ti = h('input', { maxlength: 100, required: true }), ca = select([['dev', T('Developer', 'مطوّر')], ['it', T('IT engineer', 'مهندس تقنية')], ['photo', T('Photographer', 'مصوّر')], ['eng', T('Other engineer', 'مهندس آخر')]], 'dev'), im = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }), de = h('textarea', { rows: 3, maxlength: 600 }), ms = h('p', { class: 'msg', role: 'status' });
      const f = h('form', { class: 'narrow', novalidate: true }, field('xt', T('Project title', 'عنوان المشروع'), ti), field('xc', T('Category', 'الفئة'), ca), field('xi', T('Image (JPG, PNG or WebP, up to 1.5 MB)', 'صورة (JPG أو PNG أو WebP حتى 1.5 ميغابايت)'), im), field('xd', T('Short description', 'وصف قصير'), de), h('button', { class: 'btn', type: 'submit', text: T('Share project', 'مشاركة المشروع') }), ms);
      onSubmit(f, ms, async () => { const file = im.files[0]; if (file && file.size > 1.5 * 1024 * 1024) throw Object.assign(new Error('size'), { code: 'image_too_large' }); const img = file && await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); }); await api('/posts', 'POST', { title: ti.value, cat: ca.value, descr: de.value, img }); await open(); });
      return [head(T('My projects', 'مشاريعي')), posts.length ? table([T('Project', 'المشروع'), T('Status', 'الحالة'), T('Ratings', 'التقييمات'), T('Shared', 'التاريخ')], posts.map((p) => row([p.title, st(STATE, p.status), p.rn ? `${(p.rsum / p.rn).toFixed(1)} (${p.rn})` : '0', date(p.created)]))) : none('Share your first project below.', 'شارك مشروعك الأول أدناه.'), h('h2', { text: T('Share a project', 'مشاركة مشروع') }), f];
    },

    async settings() {
      const s = await api('/settings'), NAME = { logo: 'Logo Start', brand: 'Brand + Social', full: 'Full Brand + Site', lottery: T('Diversity Visa registration', 'تسجيل قرعة التأشيرة'), univ: T('University application', 'التقديم للجامعات') };
      const signup = h('input', { type: 'checkbox' }); signup.checked = s.signup; signup.addEventListener('change', () => act(() => api('/admin/settings', 'PATCH', { signup: signup.checked })));
      const parts = [head(T('Settings', 'الإعدادات')), h('label', { class: 'check' }, signup, h('span', { text: T('Let visitors create accounts', 'السماح للزوار بإنشاء حسابات') })), h('p', { class: 'hint', text: s.mail ? T('Email is connected: confirmations and password links are sent automatically.', 'البريد متصل: تُرسل رسائل التأكيد وروابط كلمات المرور تلقائياً.') : T('Email is not connected. New accounts work without confirmation, and you copy password links from People.', 'البريد غير متصل. تعمل الحسابات الجديدة دون تأكيد، وتنسخ روابط كلمات المرور من صفحة الأشخاص.') })];
      if (!master) return parts;
      const inputs = Object.entries(s.prices).map(([k, p]) => [k, p, h('input', { type: 'number', min: 0, max: 100000, step: 'any', value: p.amt })]), ms = h('p', { class: 'msg', role: 'status' });
      const f = h('form', { class: 'narrow', novalidate: true }, inputs.map(([k, p, i]) => field(`price-${k}`, `${NAME[k] || k} (${p.cur})`, i)), h('button', { class: 'btn', type: 'submit', text: T('Save prices', 'حفظ الأسعار') }), ms);
      onSubmit(f, ms, async () => { await api('/admin/settings', 'PATCH', { prices: Object.fromEntries(inputs.map(([k, p, i]) => [k, { amt: Number(i.value), cur: p.cur }])) }); say(ms, T('Prices saved. The website shows them now.', 'تم حفظ الأسعار وهي ظاهرة الآن في الموقع.'), true); });
      return [...parts, h('h2', { text: T('Prices', 'الأسعار') }), f];
    },

    async log() {
      const { audit } = await api('/admin/audit'), rows = audit.map((a) => row([h('span', { class: 'num', text: new Date(a.ts * 1000).toLocaleString(ar ? 'ar' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) }), a.who || a.actor, a.action.replace(/_/g, ' '), a.target || '']));
      return [head(T('Activity log', 'سجل النشاط'), filter(null, rows)), h('p', { class: 'soft', text: T('Sign-ins and every change made by staff. The last 200 entries.', 'عمليات الدخول وكل تغيير أجراه الفريق. آخر 200 سجل.') }), table([T('When', 'الوقت'), T('Who', 'من'), T('What', 'ماذا'), T('Record', 'السجل')], rows)];
    },

    async account() {
      const { sessions } = await api('/me/sessions'), box = h('div'), cur = h('input', { type: 'password', autocomplete: 'current-password', required: true }), nw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 10, required: true }), ms = h('p', { class: 'msg', role: 'status' });
      const f = h('form', { class: 'narrow', novalidate: true }, field('pc', T('Current password', 'كلمة المرور الحالية'), cur), field('pw', T('New password, at least 10 characters', 'كلمة المرور الجديدة، 10 أحرف على الأقل'), nw), h('button', { class: 'btn', type: 'submit', text: T('Change password', 'تغيير كلمة المرور') }), ms);
      onSubmit(f, ms, async () => { await api('/me/password', 'POST', { current: cur.value, next: nw.value }); f.reset(); say(ms, T('Password changed. Other devices were signed out.', 'تم تغيير كلمة المرور وتسجيل خروج الأجهزة الأخرى.'), true); });
      twoFactor(box);
      const pw = h('input', { type: 'password', autocomplete: 'current-password' }), dm = h('p', { class: 'msg', role: 'status' });
      return [head(T('My account', 'حسابي')), h('p', { text: `${me.name}, ${me.email}` }), h('h2', { text: T('Two-step sign-in', 'الدخول بخطوتين') }), box,
        h('h2', { text: T('Password', 'كلمة المرور') }), f,
        h('h2', { text: T('Signed-in devices', 'الأجهزة المسجلة') }), table([T('Device', 'الجهاز'), T('Last used', 'آخر استخدام')], sessions.map((s) => row([s.device + (s.current ? ` (${T('this one', 'هذا الجهاز')})` : ''), date(s.last_seen)]))), sessions.length > 1 ? h('p', {}, btn(T('Sign out all other devices', 'تسجيل خروج كل الأجهزة الأخرى'), () => act(() => api('/me/sessions', 'DELETE'), open), 1)) : null,
        h('h2', { text: T('Your data', 'بياناتك') }), h('p', {}, btn(T('Download my data', 'تنزيل بياناتي'), () => act(async () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(await api('/me/export'), null, 2)], { type: 'application/json' })), download: 'golden-zoom-data.json' }); a.click(); }), 1)),
        admin ? null : h('div', { class: 'narrow' }, field('dp', T('To delete your account, type your password', 'لحذف حسابك اكتب كلمة المرور'), pw), h('p', {}, btn(T('Delete my account', 'حذف حسابي'), async () => { if (!sure('Delete your account? This cannot be undone.', 'حذف حسابك؟ لا يمكن التراجع.')) return; try { await api('/me', 'DELETE', { password: pw.value }); go(''); } catch (e) { say(dm, error(e), false); } }, 1)), dm)];
    },
  };

  function twoFactor(box) {
    if (me.totp_on) { box.append(h('p', {}, st({ on: ['g', T('On', 'مفعّل')] }, 'on'), T('. You type a code from your phone when you sign in.', '. تكتب رمزاً من هاتفك عند تسجيل الدخول.'))); return; }
    box.append(h('p', { text: me.needs2fa ? T('Admins must turn this on before anything else opens. You need a free app such as Google Authenticator.', 'يجب على المديرين تفعيله قبل فتح أي شيء آخر. تحتاج إلى تطبيق مجاني مثل Google Authenticator.') : T('Protects your account even if someone learns your password.', 'يحمي حسابك حتى لو عرف أحدهم كلمة مرورك.') }), h('button', { class: 'btn', type: 'button', text: T('Turn on', 'تفعيل'), onclick: async () => {
      try {
        const s = await api('/me/2fa/setup', 'POST'), n = s.qr.length + 8, NS = 'http://www.w3.org/2000/svg', svg = D.createElementNS(NS, 'svg'), p = D.createElementNS(NS, 'path');
        svg.setAttribute('viewBox', `0 0 ${n} ${n}`); svg.setAttribute('class', 'qr'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', T('QR code for your authenticator app', 'رمز QR لتطبيق المصادقة')); svg.setAttribute('shape-rendering', 'crispEdges');
        p.setAttribute('d', s.qr.flatMap((r, y) => [...r].map((c, x) => (c === '1' ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')); svg.append(p);
        const code = h('input', { inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', required: true }), ms = h('p', { class: 'msg', role: 'status' });
        const f = h('form', { class: 'narrow', novalidate: true }, h('ol', {}, h('li', { text: T('Open your authenticator app and scan this code.', 'افتح تطبيق المصادقة وامسح هذا الرمز.') }), h('li', { text: T('Type the 6 digits it shows.', 'اكتب الأرقام الستة التي تظهر.') })), svg,
          h('p', { class: 'hint' }, T('On this phone? ', 'على نفس الهاتف؟ '), h('a', { href: s.uri, text: T('Open the app', 'افتح التطبيق') }), T(', or type this key: ', '، أو اكتب هذا المفتاح: '), h('code', { dir: 'ltr', text: s.secret.match(/.{1,4}/g).join(' ') })), field('tc', T('6-digit code', 'الرمز المكوّن من 6 أرقام'), code), h('button', { class: 'btn', type: 'submit', text: T('Confirm', 'تأكيد') }), ms);
        onSubmit(f, ms, async () => { const j = await api('/me/2fa/enable', 'POST', { code: code.value.replace(/\s/g, '') }); me.totp_on = true; me.needs2fa = false;
          box.replaceChildren(h('div', { class: 'linkbox' }, h('b', { text: T('Two-step sign-in is on. Save these recovery codes now.', 'تم تفعيل الدخول بخطوتين. احفظ رموز الاسترداد الآن.') }), h('p', { class: 'hint', text: T('If you lose your phone, each code signs you in once. They are not shown again.', 'إن فقدت هاتفك، يُدخلك كل رمز مرة واحدة. لن تظهر مرة أخرى.') }), h('div', { class: 'codes', dir: 'ltr' }, j.recovery.map((c) => h('div', { text: c }))), h('p', {}, h('button', { class: 'btn', type: 'button', text: T('I saved them', 'حفظتها'), onclick: () => { location.hash = 'overview'; draw(); } })))); });
        box.replaceChildren(f); code.focus();
      } catch (e) { box.append(h('p', { class: 'msg err', text: error(e) })); }
    } }));
  }

  function reviewForm() {
    const r = select([5, 4, 3, 2, 1].map((n) => [n, `${n}/5`]), 5), t = h('textarea', { rows: 3, maxlength: 600 }), ms = h('p', { class: 'msg', role: 'status' }), f = h('form', { class: 'narrow', novalidate: true }, field('rr', T('Rating', 'التقييم'), r), field('rt', T('A few words (optional)', 'كلمات قليلة (اختياري)'), t), h('button', { class: 'btn', type: 'submit', text: T('Send review', 'إرسال التقييم') }), ms);
    onSubmit(f, ms, async () => { await api('/reviews', 'POST', { rating: Number(r.value), body: t.value }); f.reset(); say(ms, T('Thank you. It appears on the website after we check it.', 'شكراً لك. سيظهر في الموقع بعد مراجعته.'), true); });
    return [h('h2', { text: T('How did we do?', 'كيف كان عملنا؟') }), f];
  }

  async function order(id) {
    const { order: o, notes, staff } = await api(`/orders/${Number(id)}`), patch = (body) => act(() => api(`/orders/${o.id}`, 'PATCH', body), open);
    const info = (label, v) => [h('label', { text: label }), v];
    const side = h('div', {}, h('h2', { text: T('Details', 'التفاصيل') }));
    if (staff) side.append(...field('os', T('Status', 'الحالة'), select(Object.entries(STATUS).map(([k, v]) => [k, v[1]]), o.status, (v) => patch({ status: v })))); else side.append(...info(T('Status', 'الحالة'), st(STATUS, o.status)));
    if (admin) {
      const team = (await api('/admin/users')).users.filter((u) => ['employee', 'admin', 'master'].includes(u.role) && u.status === 'active');
      side.append(...field('oa', T('Assigned to', 'مسند إلى'), select([['', T('Nobody', 'لا أحد')], ...team.map((u) => [u.id, `${u.name} (${ROLE[u.role]})`])], o.assigned_to || '', (v) => patch({ assigned_to: v ? Number(v) : null }))));
      const amt = h('input', { type: 'number', min: 0, step: 'any', value: o.amount_usd ?? '' }); amt.addEventListener('change', () => patch({ amount_usd: amt.value === '' ? null : Number(amt.value) }));
      side.append(...field('om', T('Amount (USD)', 'المبلغ (دولار)'), amt), ...info(T('Client', 'العميل'), o.client ? h('span', {}, `${o.client}, `, h('a', { href: `mailto:${o.client_email}`, text: o.client_email })) : T('Deleted account', 'حساب محذوف')));
    } else if (staff) side.append(...info(T('Client', 'العميل'), o.client || T('Deleted account', 'حساب محذوف')));
    side.append(...info(T('Ordered', 'تاريخ الطلب'), date(o.created)), h('p', { class: 'noprint' }, btn(T('Print', 'طباعة'), () => window.print(), 1), master ? btn(T('Delete order', 'حذف الطلب'), () => sure(`Delete order ${o.ref} and its messages? This cannot be undone.`, `حذف الطلب ${o.ref} ورسائله؟ لا يمكن التراجع.`) && act(async () => { await api(`/orders/${o.id}`, 'DELETE'); location.hash = 'orders'; }), 1) : null));
    const body = h('textarea', { rows: 3, maxlength: 2000, required: true }), internal = h('input', { type: 'checkbox' }), ms = h('p', { class: 'msg', role: 'status' });
    const f = h('form', { class: 'noprint', novalidate: true }, field('nb', T('Write a message', 'اكتب رسالة'), body), staff ? h('label', { class: 'check' }, internal, h('span', { text: T('Team only (the client will not see it)', 'للفريق فقط (لن يراها العميل)') })) : null, h('button', { class: 'btn', type: 'submit', text: T('Send', 'إرسال') }), ms);
    onSubmit(f, ms, async () => { await api(`/orders/${o.id}/notes`, 'POST', { body: body.value, internal: internal.checked }); await open(); });
    return [h('p', { class: 'noprint' }, h('a', { href: '#orders', text: T('All orders', 'كل الطلبات') })), head(`${o.ref}: ${svc(o.service)}`), h('div', { class: 'pair' }, h('div', {}, h('h2', { text: T('Request', 'الطلب') }), h('p', { text: o.brief || T('No description was given.', 'لم يُكتب وصف.') }), h('h2', { text: T('Messages', 'الرسائل') }), notes.length ? notes.map((n) => h('div', { class: `note${n.internal ? ' int' : ''}` }, h('b', { text: n.author }), ' ', h('small', { text: `${n.staff ? 'Golden Zoom, ' : ''}${date(n.created)}${n.internal ? T(', team only', '، للفريق فقط') : ''}` }), h('p', { text: n.body }))) : none('No messages yet.', 'لا توجد رسائل بعد.'), f), side)];
  }

  /* ---------- navigation ---------- */
  const NAV = [['overview', T('Overview', 'نظرة عامة'), 1], ['orders', worker ? T('My work', 'أعمالي') : admin ? T('Orders', 'الطلبات') : T('My orders', 'طلباتي'), 1], ['requests', T('Requests', 'طلبات التواصل'), admin], ['people', T('People', 'الأشخاص'), admin], ['content', T('Content', 'المحتوى'), admin], ['posts', T('My projects', 'مشاريعي'), me.role === 'developer' || worker], ['settings', T('Settings', 'الإعدادات'), admin], ['log', T('Activity log', 'سجل النشاط'), master], ['account', T('My account', 'حسابي'), 1]].filter((x) => x[2]);
  function draw() {
    const at = location.hash.slice(1).split('/')[0] || 'overview', other = ar ? 'en' : 'ar';
    $('#nv').replaceChildren(...NAV.filter(([k]) => !me.needs2fa || k === 'account').map(([k, label]) => h('a', { href: `#${k}`, class: k === at || (me.needs2fa && k === 'account') ? 'on' : '', text: label })));
    $('#me').replaceChildren(h('strong', { text: me.name }), h('span', { text: ROLE[me.role] }), h('div', {}, h('a', { class: 'link', href: `/${other}/app/dashboard/${location.hash}`, text: ar ? 'English' : 'العربية' }), h('button', { class: 'link', type: 'button', text: T('Sign out', 'تسجيل الخروج'), onclick: async () => { try { await api('/auth/logout', 'POST'); } catch { /* already signed out */ } go('app/login/'); } })));
  }
  let turn = 0;
  async function open() {
    const mine = ++turn, [k, id] = (me.needs2fa ? 'account' : location.hash.slice(1) || 'overview').split('/'), name = NAV.some((x) => x[0] === k) ? k : 'overview';
    draw();
    try { const parts = await screens[name](id); if (mine !== turn) return; out.textContent = ''; main.replaceChildren(...parts.flat(3).filter(Boolean)); main.firstElementChild.after(out); showButtons(main); }
    catch (e) { if (mine !== turn) return; if (e.status === 401) return go('app/login/'); if (!e.code) console.error(e); main.replaceChildren(h('h1', { text: e.status === 404 ? T('Not found', 'غير موجود') : T('This did not load', 'تعذّر التحميل') }), h('p', { text: e.status === 404 ? T('It may have been deleted, or it is not assigned to you.', 'ربما حُذف أو أنه غير مسند إليك.') : error(e) }), h('p', {}, btn(T('Try again', 'حاول مجدداً'), open))); }
  }
  addEventListener('hashchange', () => { scrollTo(0, 0); open(); });
  await open();
})();

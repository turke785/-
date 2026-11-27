// واجهة ملتقى: تتصل بالخادم عبر /api وتستقبل التحديثات لحظياً
const ICON = {
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm0 2a7 7 0 1 1-3.6 13l-.3-.2-2.4.6.6-2.3-.2-.3A7 7 0 0 1 12 5Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  gmb: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>',
  ai: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9z"/></svg>',
};
const CH = { wa: 'واتساب', mail: 'البريد', gmb: 'تقييمات قوقل' };
const STATUS = { open: 'مفتوحة', pending: 'بانتظار العميل', done: 'تم الرد' };
const MSG_ST = { sending: 'جاري الإرسال…', sent: '✓ أُرسلت', delivered: '✓✓ وصلت', read: '✓✓ قُرئت', failed: '⚠ فشل الإرسال' };

const state = { me: null, ch: 'all', st: 'active', q: '', sel: null, conv: null, msgs: [], list: [], users: [], templates: [], mode: {}, drafts: {}, view: 'inbox' };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ar = n => Number(n || 0).toLocaleString('ar-SA');
const initials = n => String(n || '؟').replace(/^(م|د|أ)\.\s*/, '').replace(/^\+/, '').split(/\s+/).slice(0, 2).map(w => (w.replace(/^ال(?=..)/, '')[0] || '')).join(' ');
const stars = r => '★'.repeat(r || 0) + '<i>' + '★'.repeat(5 - (r || 0)) + '</i>';

// ---------- أدوات ----------
async function api(path, opts = {}) {
  const r = await fetch('/api' + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (r.status === 401) { location.href = '/login.html'; throw new Error('401'); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 403 && d.redirect) { location.href = d.redirect; throw new Error('redirect'); }
  if (!r.ok) throw new Error(d.error || 'حدث خطأ غير متوقع');
  return d;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('show'), 2600); }
const toDate = s => new Date(String(s).replace(' ', 'T') + 'Z');
const fmt = (d, o) => d.toLocaleString('ar-SA-u-ca-gregory', o);
function shortTime(s) {
  if (!s) return '';
  const d = toDate(s), n = new Date();
  if (d.toDateString() === n.toDateString()) return fmt(d, { hour: 'numeric', minute: '2-digit' });
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'أمس';
  return fmt(d, { day: 'numeric', month: 'short' });
}
const fullTime = s => s ? fmt(toDate(s), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('تم النسخ'); } catch { toast('انسخ النص يدوياً'); } }

// ---------- البيانات ----------
async function loadList() {
  const p = new URLSearchParams();
  if (state.ch !== 'all') p.set('channel', state.ch);
  p.set('status', state.st);
  if (state.q) p.set('q', state.q);
  state.list = await api('/conversations?' + p);
  renderList();
}
async function loadStats() {
  const s = await api('/stats');
  state.stats = s;
  const frt = s.firstResponseMin == null ? '—' : s.firstResponseMin < 60 ? ar(Math.round(s.firstResponseMin)) + ' د' : ar(Math.round(s.firstResponseMin / 60)) + ' س';
  $('#kpis').innerHTML = `<div class="kpi"><span>مفتوحة</span><b>${ar(s.open)}</b></div>
    <div class="kpi"><span>غير مسندة</span><b>${ar(s.unassigned)}</b></div>
    <div class="kpi"><span>متوسط أول رد</span><b>${frt}</b></div>
    <div class="kpi"><span>تقييم قوقل</span><b>${s.avgRating ? Number(s.avgRating).toLocaleString('ar-SA', { maximumFractionDigits: 1 }) + ' ★' : '—'}</b></div>`;
  renderFilters();
}
async function loadConv(id, { scroll = true } = {}) {
  const d = await api('/conversations/' + id);
  if (state.sel !== id) return;
  state.conv = d.conversation; state.msgs = d.messages;
  renderThreadHead(); renderMsgs(scroll); renderDetails();
  if (!document.querySelector('#reply')) renderComposer();
}

// ---------- القائمة ----------
function renderFilters() {
  const by = state.stats?.byChannel || {};
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  $('#chans').innerHTML = ['all', 'wa', 'mail', 'gmb'].map(k => `<button class="chip" data-ch="${k}" aria-pressed="${state.ch === k}">
    ${k === 'all' ? 'الكل' : `<span class="ch ${k}" style="border:0;width:16px;height:16px">${ICON[k]}</span>${CH[k]}`}<span class="n">${ar(k === 'all' ? total : by[k] || 0)}</span></button>`).join('');
  $('#statusbar').innerHTML = [['active', 'تحتاج متابعة'], ['open', 'مفتوحة'], ['pending', 'بانتظار العميل'], ['done', 'تم الرد'], ['all', 'الكل']]
    .map(([k, l]) => `<button data-st="${k}" aria-pressed="${state.st === k}">${l}</button>`).join('');
}
function renderList() {
  $('#convs').innerHTML = state.list.length ? state.list.map(c => `
    <button class="conv ${c.unread ? 'unread' : ''}" data-id="${c.id}" aria-current="${state.sel === c.id}">
      <span class="av">${esc(initials(c.name))}<span class="ch ${c.channel}">${ICON[c.channel]}</span></span>
      <span class="nm">${esc(c.name || c.handle)}</span><span class="tm">${shortTime(c.last_message_at)}</span>
      <span class="pv">${esc(((c.subject ? c.subject + ' — ' : '') + (c.preview || '')).replace(/\s+/g, ' '))}</span>
      <span class="meta">${c.rating ? `<span class="stars">${stars(c.rating)}</span>` : ''}<span class="pill ${c.status}">${STATUS[c.status]}</span>${c.simulated ? '<span class="simbadge">تجريبية</span>' : ''}${c.assignee_name ? `<span class="tag">${esc(c.assignee_name)}</span>` : ''}${c.tags.map(t => `<span class="tag ${t === 'عاجل' ? 'hot' : ''}">${esc(t)}</span>`).join('')}</span>
    </button>`).join('')
    : `<div class="empty">ما فيه محادثات هنا.<br>${['owner','admin'].includes(state.me?.role) ? 'اربط قناة أو جرّب «محاكاة رسالة» من صفحة القنوات.' : ''}</div>`;
}

// ---------- المحادثة ----------
function renderThreadHead() {
  const c = state.conv;
  if (!c) { $('#th-head').innerHTML = ''; return; }
  $('#th-head').innerHTML = `
    <button class="back" id="back">رجوع</button>
    <div class="th-title"><b>${esc(c.subject || c.name)}</b><small><span class="ch ${c.channel}" style="border:0">${ICON[c.channel]}</span>${CH[c.channel]} · <span class="ltr">${esc(c.subject ? c.name : c.handle)}</span>${c.simulated ? ' <span class="simbadge">محادثة تجريبية، الرد لا يُرسل فعلياً</span>' : ''}</small></div>
    <div class="th-actions">
      <select class="sel" id="assign" aria-label="إسناد إلى"><option value="">غير مسند</option>${state.users.map(u => `<option value="${u.id}" ${u.id === c.assignee_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
      <select class="sel" id="status" aria-label="الحالة">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
    </div>`;
}
function stLine(m) {
  if (m.direction !== 'out') return '';
  return `<span class="st ${m.status}">${MSG_ST[m.status] || ''}</span>${m.error ? `<span class="errline">${esc(m.error)}</span>` : ''}`;
}
function renderMsgs(scroll = true) {
  const c = state.conv, box = $('#msgs');
  if (!c) { box.innerHTML = '<div class="empty" style="margin:auto">اختر محادثة من القائمة للرد عليها</div>'; return; }
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  let html = '';
  for (const m of state.msgs) {
    const by = m.author_name ? ' · ' + esc(m.author_name) : '';
    if (m.direction === 'note') { html += `<div class="msg note"><b>ملاحظة داخلية</b>\n${esc(m.body)}<span class="by">${fullTime(m.created_at)}${by}</span></div>`; continue; }
    if (c.channel === 'gmb') {
      if (m.direction === 'in') html += `<div class="review"><div class="rh"><b>${esc(c.name)}</b><span class="stars">${stars(c.rating)}</span></div><div style="white-space:pre-wrap">${esc(m.body)}</div><div class="bz">${esc(c.location || c.handle || '')} · ${fullTime(m.created_at)}</div></div>`;
      else html += `<div class="ownerreply"><small>رد المالك · ${fullTime(m.created_at)}${by} ${stLine(m)}</small>${esc(m.body)}</div>`;
    } else if (c.channel === 'mail') {
      html += `<div class="msg mailmsg ${m.direction === 'in' ? 'them' : 'us'} ${m.status === 'failed' ? 'failedmsg' : ''}"><div class="mailhd"><span>${m.direction === 'in' ? esc(c.name) + ' &lt;' + esc(c.handle) + '&gt;' : 'فريقنا' + by}</span><span>${fullTime(m.created_at)} ${stLine(m)}</span></div>${esc(m.body)}</div>`;
    } else {
      html += `<div class="msg ${m.direction === 'in' ? 'them' : 'us'} ${m.status === 'failed' ? 'failedmsg' : ''}">${esc(m.body)}<span class="by">${fullTime(m.created_at)}${by} ${stLine(m)}</span></div>`;
    }
  }
  box.innerHTML = html || '<div class="empty">لا توجد رسائل</div>';
  if (scroll || atBottom) box.scrollTop = box.scrollHeight;
}
function renderComposer() {
  const c = state.conv, el = $('#composer');
  if (!c) { el.innerHTML = ''; return; }
  const mode = state.mode[c.id] || 'reply';
  const expired = c.channel === 'wa' && !c.windowOpen && !c.simulated;
  const hint = mode === 'note' ? '<span class="hint">تظهر لفريقك فقط</span>'
    : c.channel === 'wa' ? `<span class="hint ${expired ? 'warn' : ''}">${expired ? 'انتهت نافذة الـ٢٤ ساعة: يُرسل القالب المعتمد بدل النص' : 'نافذة الرد الحر مفتوحة'}</span>`
    : c.channel === 'gmb' ? '<span class="hint warn">ردك يظهر للعامة تحت التقييم</span>' : '<span class="hint">يُرسل من بريد الشركة</span>';
  const tpls = state.templates.filter(t => t.channel === c.channel || t.channel === 'all');
  const draft = state.drafts[c.id] || '';
  el.innerHTML = `<div class="composer ${mode === 'note' ? 'notemode' : ''}">
    <div class="ctabs" role="group" aria-label="نوع الرد">
      <button data-mode="reply" aria-pressed="${mode === 'reply'}">${c.channel === 'gmb' ? 'رد علني' : 'رد للعميل'}</button>
      <button data-mode="note" aria-pressed="${mode === 'note'}">ملاحظة داخلية</button>${hint}
    </div>
    ${c.channel === 'mail' && mode === 'reply' ? `<div class="field"><label for="subj">الموضوع</label><input id="subj" value="Re: ${esc(c.subject || '')}"></div><div class="field"><label for="cc">نسخة</label><input id="cc" class="ltr" placeholder="name@example.com"></div>` : ''}
    <textarea id="reply" placeholder="${mode === 'note' ? 'اكتب ملاحظة لزملائك…' : 'اكتب ردك هنا… (Ctrl + Enter للإرسال)'}">${esc(draft)}</textarea>
    ${mode === 'reply' && tpls.length ? `<div class="tpls"><span style="font-size:12px;color:var(--muted)">ردود جاهزة:</span>${tpls.map(t => `<button data-tpl="${t.id}">${esc(t.title)}</button>`).join('')}</div>` : ''}
    <div class="crow">
      ${mode === 'reply' && state.me.aiEnabled ? `<button class="btn ai" id="ai">${ICON.ai}اقتراح رد</button>` : ''}
      ${c.channel === 'gmb' && mode === 'reply' ? `<span class="cnt" id="cnt">${ar(draft.length)} / ٤٠٩٦</span>` : ''}
      <span class="sp"></span>
      <button class="btn primary" id="send">${mode === 'note' ? 'حفظ الملاحظة' : c.channel === 'gmb' ? 'نشر الرد' : expired ? 'إرسال القالب' : 'إرسال عبر ' + CH[c.channel]}</button>
    </div></div>`;
}
function renderDetails() {
  const c = state.conv;
  if (!c) { $('#details').innerHTML = ''; return; }
  const extra = c.channel === 'wa' ? `<dt>نافذة الرد</dt><dd>${c.windowOpen ? 'مفتوحة' : 'منتهية'}</dd>`
    : c.channel === 'gmb' ? `<dt>الفرع</dt><dd>${esc(c.location || '')}</dd><dt>التقييم</dt><dd><span class="stars">${stars(c.rating)}</span></dd>` : '';
  $('#details').innerHTML = `<div class="det">
    <div class="who"><span class="av">${esc(initials(c.name))}</span><b>${esc(c.name)}</b><span>${esc(c.handle || '')}</span></div>
    <div><h4>بيانات المحادثة</h4><dl class="kv"><dt>القناة</dt><dd>${CH[c.channel]}</dd><dt>الحالة</dt><dd><span class="pill ${c.status}">${STATUS[c.status]}</span></dd><dt>المسؤول</dt><dd>${esc(c.assignee_name || 'غير مسند')}</dd>${extra}<dt>عدد الرسائل</dt><dd>${ar(state.msgs.length)}</dd></dl></div>
    <div><h4>الوسوم</h4><div class="chans">${c.tags.length ? c.tags.map((t, i) => `<span class="tag ${t === 'عاجل' ? 'hot' : ''}">${esc(t)} <button data-rmtag="${i}" aria-label="حذف الوسم">×</button></span>`).join('') : '<span style="color:var(--muted);font-size:13px">بدون وسوم</span>'}</div>
      <form class="tagadd" id="tagform"><input id="newtag" placeholder="وسم جديد (مثلاً: عاجل)" maxlength="30"><button class="btn" type="submit">إضافة</button></form></div>
  </div>`;
}

async function select(id) {
  state.sel = id; state.conv = null; state.msgs = [];
  $('#app').dataset.pane = 'thread';
  $('#composer').innerHTML = '';
  renderList();
  await loadConv(id);
  renderComposer();
  loadList(); loadStats();
}

async function send() {
  const c = state.conv, ta = $('#reply'), text = ta.value.trim();
  if (!text) { ta.focus(); toast('اكتب نص الرد أولاً'); return; }
  const note = (state.mode[c.id] || 'reply') === 'note';
  const btn = $('#send'); btn.disabled = true;
  try {
    const r = await api(`/conversations/${c.id}/reply`, { method: 'POST', body: { text, note, subject: $('#subj')?.value, cc: $('#cc')?.value } });
    state.drafts[c.id] = ''; ta.value = '';
    toast(note ? 'انحفظت الملاحظة' : r.simulated ? 'تم الحفظ (محادثة تجريبية لا تُرسل فعلياً)' : r.template ? `انرسل القالب «${r.template}»` : c.channel === 'gmb' ? 'انتشر ردك تحت التقييم' : 'انرسل الرد عبر ' + CH[c.channel]);
  } catch (e) { toast(e.message); }
  finally { btn.disabled = false; loadConv(c.id); }
}

// ---------- صفحة القنوات ----------
const FIELD_UI = {
  whatsapp: [['wa_phone_number_id', 'Phone Number ID', 'ltr'], ['wa_token', 'Access Token', 'ltr'], ['wa_app_secret', 'App Secret', 'ltr'], ['wa_template_name', 'اسم قالب معتمد لما بعد ٢٤ ساعة', 'ltr'], ['wa_template_lang', 'لغة القالب (ar أو en_US)', 'ltr']],
  email: [['imap_host', 'IMAP Host (مثل imap.gmail.com)', 'ltr'], ['imap_port', 'IMAP Port', 'ltr'], ['imap_user', 'اسم المستخدم (البريد)', 'ltr'], ['imap_pass', 'كلمة المرور / App Password', 'ltr'], ['imap_secure', 'IMAP SSL (true/false)', 'ltr'], ['smtp_host', 'SMTP Host (مثل smtp.gmail.com)', 'ltr'], ['smtp_port', 'SMTP Port', 'ltr'], ['smtp_secure', 'SMTP SSL (true/false)', 'ltr'], ['smtp_user', 'SMTP User (فاضي = نفس IMAP)', 'ltr'], ['smtp_pass', 'SMTP Password (فاضي = نفس IMAP)', 'ltr'], ['mail_from_name', 'اسم المرسل', ''], ['mail_from_address', 'بريد المرسل', 'ltr']],
  ai: [['business_info', 'معلومات عن نشاطك يستخدمها المساعد (الأسعار، أوقات الدوام، سياسة الاسترجاع، التوصيل…)', 'area']],
};
function fields(group, values, only) {
  return FIELD_UI[group].filter(([k]) => !only || only.includes(k)).map(([k, l, cls]) => cls === 'area'
    ? `<label>${l}<textarea name="${k}">${esc(values[k])}</textarea></label>`
    : `<label>${l}<input name="${k}" class="${cls}" value="${esc(values[k])}" autocomplete="off"></label>`).join('');
}
const statusDot = (ok, okText, offText, err) => err ? `<span class="bad-dot">${esc(err)}</span>` : ok ? `<span class="ok">${okText}</span>` : `<span class="off">${offText}</span>`;
const isAdmin = () => ['owner', 'admin'].includes(state.me.role);

async function renderConnect() {
  const d = await api('/channels');
  const admin = isAdmin();
  const [users, tpls] = await Promise.all([api('/users'), api('/templates')]);
  const w = d.whatsapp, g = d.google;
  const hashMsg = decodeURIComponent((location.hash.split('google=')[1] || ''));
  $('#connect-inner').innerHTML = `
    <div><h2>القنوات والإعدادات</h2><p class="lead">اربط قنوات ${esc(state.me.tenant.name)} مرة وحدة، وبعدها كل رسالة جديدة توصل للصندوق تلقائياً، وردك يرجع من نفس القناة.</p></div>
    ${hashMsg ? `<div class="banner ${hashMsg === 'ok' ? '' : 'bad'}">${hashMsg === 'ok' ? '✅ تم ربط حساب قوقل بنجاح، والتقييمات بتوصل خلال دقائق' : '⚠ ربط قوقل: ' + esc(hashMsg)}</div>` : ''}
    <div class="cards wide">
      <article class="card">
        <div class="hd"><div class="ic" style="background:var(--wa-weak);color:var(--wa)">${ICON.wa}</div><div><h3>واتساب للأعمال</h3>${statusDot(w.connected, 'متصل' + (w.display ? ' · <span class="ltr">' + esc(w.display) + '</span>' : ''), 'غير مربوط')}</div></div>
        ${w.connected ? `<div class="copyrow" style="font-size:13px"><span>${esc(w.name || 'رقمك')}</span><code>${esc(w.display || '')}</code></div>` : ''}
        ${admin ? `
          ${w.embeddedAvailable ? `<p style="margin:0;font-size:13px;color:var(--muted)">اضغط الزر، وسجّل بحساب فيسبوك، واختر نشاطك التجاري ورقم الواتساب (أو أضف رقم جديد). المنصة تكمل الباقي تلقائياً.</p>
            <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="wa-btn" id="wa-connect">${w.connected ? 'ربط رقم آخر' : 'ربط واتساب'}</button>${w.connected ? '<button class="btn" data-test="whatsapp">اختبار الاتصال</button><button class="btn" id="wa-disc">فصل</button>' : ''}<span class="res" id="wa-res"></span></div>
            <details class="help"><summary>قبل ما تربط</summary><ol>
              <li>الرقم لازم ما يكون مستخدم في تطبيق واتساب العادي، أو استخدم رقم جديد. (أرقام تطبيق واتساب للأعمال تقدر تنربط وتبقى شغالة في التطبيق كمان.)</li>
              <li>بعد الربط أضف وسيلة دفع في WhatsApp Manager عشان رسائل القوالب: business.facebook.com/wa/manage</li>
              <li>الرد خلال ٢٤ ساعة من آخر رسالة للعميل مجاني. بعدها تحتاج قالب معتمد.</li></ol></details>`
          : `<div class="banner warn">ربط واتساب بزر واحد غير مفعّل في المنصة بعد. تقدر تستخدم الربط اليدوي تحت.</div>`}
          <details class="help" ${!w.embeddedAvailable ? 'open' : ''}><summary>إعدادات متقدمة: قالب ما بعد ٢٤ ساعة والربط اليدوي</summary>
            <form class="form" data-group="whatsapp" style="margin-top:8px">${fields('whatsapp', w.manual, w.connected && w.mode === 'embedded' ? ['wa_template_name', 'wa_template_lang'] : null)}
              ${w.mode !== 'embedded' ? `<div class="copyrow"><span>Webhook URL</span><code>${esc(w.webhookUrl)}</code><button type="button" data-copy="${esc(w.webhookUrl)}">نسخ</button></div><div class="copyrow"><span>Verify Token</span><code>${esc(w.verifyToken || '')}</code><button type="button" data-copy="${esc(w.verifyToken || '')}">نسخ</button></div>` : ''}
              <div class="acts"><button class="btn primary" type="submit">حفظ</button><span class="res"></span></div></form></details>` : ''}
      </article>

      <article class="card">
        <div class="hd"><div class="ic" style="background:var(--mail-weak);color:var(--mail)">${ICON.mail}</div><div><h3>البريد الإلكتروني</h3>${statusDot(d.email.configured, 'متصل' + (d.email.lastCheck ? ' · آخر فحص ' + fullTime(d.email.lastCheck.replace('T', ' ').slice(0, 19)) : ''), 'غير مربوط', d.email.lastError)}</div></div>
        ${admin ? `<details class="help"><summary>وش أكتب هنا؟</summary><ol>
          <li><b>Gmail:</b> فعّل التحقق بخطوتين، ثم أنشئ App Password من myaccount.google.com/apppasswords واستخدمه ككلمة مرور. الخوادم: imap.gmail.com:993 و smtp.gmail.com:465.</li>
          <li><b>Outlook / Microsoft 365:</b> outlook.office365.com:993 و smtp.office365.com:587 مع SMTP SSL = false.</li>
          <li><b>بريد الاستضافة:</b> mail.نطاقك:993 و mail.نطاقك:465.</li></ol></details>
        <form class="form" data-group="email"><div class="row2">${fields('email', d.email.settings)}</div>
          <div class="acts"><button class="btn primary" type="submit">حفظ</button><button class="btn" type="button" data-test="email">اختبار الاتصال</button><button class="btn" type="button" data-sync="email">فحص الآن</button><span class="res"></span></div></form>` : ''}
      </article>

      <article class="card">
        <div class="hd"><div class="ic" style="background:var(--gmb-weak);color:var(--gmb)">${ICON.gmb}</div><div><h3>تقييمات قوقل</h3>${statusDot(g.connected, `متصل · ${ar(g.locations.length)} فرع`, 'غير مربوط', g.lastError)}</div></div>
        ${g.locations.length ? `<div class="list-simple">${g.locations.map((l, i) => `<div><span>${esc(l.title)}</span><span style="color:var(--muted)">${i < g.locationLimit ? esc(l.city) : 'خارج حد الباقة'}</span></div>`).join('')}</div>` : ''}
        ${admin ? (g.available ? `<p style="margin:0;font-size:13px;color:var(--muted)">سجّل بحساب قوقل اللي يملك أو يدير فروعك في Google Business Profile. باقتك تسمح بـ ${ar(g.locationLimit)} فرع.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><a class="btn primary" href="/oauth/google/start" style="text-decoration:none">${g.connected ? 'إعادة الربط' : 'ربط حساب قوقل'}</a>${g.connected ? '<button class="btn" data-sync="google">سحب التقييمات الآن</button><button class="btn" id="gdisc">فصل</button>' : ''}</div>`
          : '<div class="banner warn">ربط قوقل غير مفعّل في المنصة بعد.</div>') : ''}
      </article>

      <article class="card">
        <div class="hd"><div class="ic" style="background:var(--accent-weak);color:var(--accent)">${ICON.ai}</div><div><h3>اقتراح الرد بالذكاء الاصطناعي</h3>${statusDot(d.ai.enabled, 'مفعّل في باقتك', d.ai.available ? 'متاح في الباقة الاحترافية وأعلى' : 'غير متاح')}</div></div>
        ${admin && d.ai.enabled ? `<form class="form" data-group="ai">${fields('ai', d.ai.settings)}<div class="acts"><button class="btn primary" type="submit">حفظ</button><span class="res"></span></div></form>` : ''}
      </article>
    </div>

    ${admin ? `<div class="cards wide">
      <article class="card"><h3>الفريق <span style="color:var(--muted);font-size:13px;font-weight:400">(${ar(users.length)} من ${ar(state.me.limits.users)})</span></h3>
        <div class="list-simple">${users.map(u => `<div><span>${esc(u.name)} <span class="ltr" style="color:var(--muted);font-size:12px">${esc(u.email)}</span> ${u.role === 'owner' ? '<span class="tag">المالك</span>' : u.role === 'admin' ? '<span class="tag">مدير</span>' : ''}</span>${u.id !== state.me.id && u.role !== 'owner' ? `<button data-deluser="${u.id}">حذف</button>` : ''}</div>`).join('')}</div>
        ${users.length < state.me.limits.users ? `<form class="form" id="userform"><div class="row2"><label>الاسم<input name="name" required></label><label>البريد<input name="email" type="email" class="ltr" required></label>
          <label>كلمة المرور (٨ خانات+)<input name="password" type="password" class="ltr" minlength="8" required></label><label>الصلاحية<select name="role"><option value="agent">موظف</option><option value="admin">مدير</option></select></label></div>
          <div class="acts"><button class="btn primary" type="submit">إضافة موظف</button></div></form>` : `<div class="banner warn">وصلت حد باقتك. <button class="btn" data-view="billing">ترقية الباقة</button></div>`}</article>

      <article class="card"><h3>محاكاة رسالة واردة</h3>
        <p style="margin:0;font-size:13px;color:var(--muted)">جرّب الصندوق قبل الربط: أنشئ رسالة كأنها من عميل. الرد على المحادثات التجريبية ينحفظ وما ينرسل.</p>
        <form class="form" id="simform">
          <div class="row2"><label>القناة<select name="channel"><option value="wa">واتساب</option><option value="mail">البريد</option><option value="gmb">تقييم قوقل</option></select></label>
          <label>اسم العميل<input name="name" value="عميل تجريبي"></label>
          <label>الرقم / البريد / الفرع<input name="handle" placeholder="اختياري"></label>
          <label>عدد النجوم (للتقييم)<select name="rating">${[5, 4, 3, 2, 1].map(n => `<option>${n}</option>`).join('')}</select></label></div>
          <label>نص الرسالة<textarea name="text" required>السلام عليكم، متى يوصل طلبي؟</textarea></label>
          <div class="acts"><button class="btn primary" type="submit">إنشاء الرسالة</button></div></form></article>

      <article class="card"><h3>الردود الجاهزة</h3>
        <div class="list-simple">${tpls.map(t => `<div><span><span class="tag">${t.channel === 'all' ? 'الكل' : CH[t.channel]}</span> ${esc(t.title)}</span><button data-deltpl="${t.id}">حذف</button></div>`).join('')}</div>
        <form class="form" id="tplform"><div class="row2"><label>القناة<select name="channel"><option value="all">الكل</option><option value="wa">واتساب</option><option value="mail">البريد</option><option value="gmb">قوقل</option></select></label><label>العنوان<input name="title" required></label></div>
          <label>النص<textarea name="body" required></textarea></label><div class="acts"><button class="btn primary" type="submit">إضافة</button></div></form></article>

      <article class="card"><h3>حسابي</h3>
        <form class="form" id="pwform"><label>كلمة مرور جديدة<input name="password" type="password" class="ltr" minlength="8" required></label><div class="acts"><button class="btn primary" type="submit">تغيير كلمة المرور</button></div></form></article>
    </div>` : ''}`;
}

// ---------- ربط واتساب بزر واحد (Meta Embedded Signup) ----------
let fbReady = null, waSession = null, waCode = null;
function loadFb(appId, version) {
  if (fbReady) return fbReady;
  fbReady = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => { FB.init({ appId, autoLogAppEvents: true, xfbml: false, version }); resolve(); };
    const s = document.createElement('script');
    s.src = 'https://connect.facebook.net/en_US/sdk.js'; s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
    s.onerror = () => { fbReady = null; reject(new Error('تعذر تحميل نافذة فيسبوك. تأكد من الإنترنت أو أوقف مانع الإعلانات')); };
    document.head.appendChild(s);
  });
  return fbReady;
}
window.addEventListener('message', ev => {
  if (!String(ev.origin).endsWith('facebook.com')) return;
  try {
    const d = JSON.parse(ev.data);
    if (d.type !== 'WA_EMBEDDED_SIGNUP') return;
    if (String(d.event).startsWith('FINISH')) { waSession = d.data; finishWa(); }
    else if (d.event === 'CANCEL') waMsg('توقف الربط عند خطوة: ' + (d.data?.current_step || '—'), false);
    else if (d.event === 'ERROR') waMsg('خطأ من Meta: ' + (d.data?.error_message || ''), false);
  } catch {}
});
const waMsg = (t, ok) => { const r = $('#wa-res'); if (r) { r.textContent = t; r.className = 'res ' + (ok ? 'ok' : 'bad'); } else toast(t); };
async function finishWa() {
  if (!waSession || !waCode) return; // ننتظر وصول الاثنين: بيانات الرقم + الكود
  const body = { code: waCode, phone_number_id: waSession.phone_number_id, waba_id: waSession.waba_id };
  waSession = waCode = null;
  waMsg('جاري إكمال الربط…', true);
  try {
    const r = await api('/channels/whatsapp/embedded', { method: 'POST', body });
    toast('تم ربط واتساب ' + (r.display || ''));
    renderConnect();
  } catch (e) { waMsg(e.message, false); }
}
async function launchWa() {
  const d = await api('/channels');
  try { await loadFb(d.whatsapp.appId, d.whatsapp.graphVersion); } catch (e) { waMsg(e.message, false); return; }
  waSession = waCode = null;
  FB.login(resp => {
    if (resp.authResponse?.code) { waCode = resp.authResponse.code; finishWa(); }
    else waMsg('ما اكتمل الربط', false);
  }, { config_id: d.whatsapp.configId, response_type: 'code', override_default_response_type: true, extras: { setup: {} } });
}

// ---------- الاشتراك ----------
const STATUS_AR = { trial: 'فترة تجريبية', active: 'فعّال', renewing: 'جاري التجديد', past_due: 'فشل التجديد', canceled_until: 'ملغي، فعّال لين نهاية المدة', trial_ended: 'انتهت الفترة التجريبية', expired: 'منتهي', past_due_expired: 'متوقف لعدم السداد', canceled: 'ملغي', suspended: 'موقوف' };
const dateOnly = s => s ? fmt(toDate(s), { day: 'numeric', month: 'long', year: 'numeric' }) : '';
function renderBanner() {
  const m = state.me, a = m.access, b = $('#banner');
  let html = '', cls = '';
  const days = a.until ? Math.ceil((toDate(a.until) - new Date()) / 86400000) : 0;
  if (a.reason === 'trial') { html = `أنت في الفترة التجريبية، باقي ${ar(days)} يوم.`; if (days > 3) { b.hidden = true; return; } cls = 'warn'; }
  else if (a.reason === 'past_due') { html = `ما قدرنا نجدد اشتراكك. الخدمة شغالة لين ${dateOnly(a.until)}.${m.tenant.pendingPaymentUrl ? ` <a class="btn" href="${esc(m.tenant.pendingPaymentUrl)}">أكمل الدفع</a>` : ''}`; cls = 'warn'; }
  else if (!a.active) { html = `${STATUS_AR[a.reason] || 'الاشتراك غير فعّال'}. الرسائل الجديدة تنحفظ، لكن ما تقدر ترد لين تجدد.`; cls = 'bad'; }
  else { b.hidden = true; return; }
  b.className = 'banner ' + cls; b.hidden = false;
  b.innerHTML = `<span>${html}</span><span class="sp"></span>${m.role === 'owner' ? '<button class="btn primary" data-view="billing">الاشتراك</button>' : ''}`;
}

async function renderBilling() {
  const d = await api('/billing');
  state.me = { ...state.me, ...d }; renderBanner();
  const t = d.tenant, a = d.access, owner = d.role === 'owner';
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const current = t.status !== 'trialing' && a.active ? t.plan : null;
  $('#billing-inner').innerHTML = `
    <div><h2>الاشتراك</h2><p class="lead">الحالة: <b>${STATUS_AR[a.reason] || t.status}</b>${a.until ? ` · ${a.reason === 'trial' ? 'تنتهي التجربة' : t.cancelAtPeriodEnd ? 'ينتهي' : 'التجديد القادم'} ${dateOnly(a.until)}` : ''}${t.card ? ` · البطاقة المحفوظة: ${esc(t.card.brand || '')} •••• ${esc(t.card.last4)}` : ''}</p></div>
    ${q.get('paid') ? '<div class="banner">✅ تم الدفع وتفعيل اشتراكك. شكراً لك!</div>' : ''}
    ${q.get('failed') !== null && q.get('failed') !== undefined && location.hash.includes('failed') ? `<div class="banner bad">⚠ لم يكتمل الدفع: ${esc(q.get('failed') || '')}</div>` : ''}
    ${!d.available ? '<div class="banner warn">الدفع الإلكتروني غير مفعّل في المنصة بعد. تواصل مع الدعم لتفعيل اشتراكك.</div>' : ''}
    <div class="plans">${d.plans.map(p => `<div class="plan ${current === p.id ? 'current' : ''}">
      <h3>${p.name}${current === p.id ? ' <span class="pill done">باقتك</span>' : ''}</h3>
      <div class="price">${ar(p.price)} <small>ريال / شهر</small></div>
      <ul>${p.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      ${owner && d.available ? `<button class="btn ${current === p.id ? '' : 'primary'}" data-plan="${p.id}">${current === p.id ? 'جدد الآن' : current ? 'انتقل لهذي الباقة' : 'اشترك'}</button>` : ''}
    </div>`).join('')}</div>
    <div class="paybox" id="paybox" hidden><h3 style="margin:0 0 4px;font-family:var(--f-display)" id="paytitle"></h3><p style="margin:0;font-size:13px;color:var(--muted)">الدفع عبر Moyasar (مدى، فيزا، ماستركارد). البطاقة تنحفظ للتجديد التلقائي كل شهر، وتقدر توقفه أي وقت.</p><div class="mysr-form"></div></div>
    ${owner && current ? `<div>${t.cancelAtPeriodEnd ? `<button class="btn" data-cancel="0">إعادة تفعيل التجديد التلقائي</button>` : `<button class="btn" data-cancel="1">إيقاف التجديد التلقائي</button>`}</div>` : ''}
    ${d.payments.length ? `<div><h4 style="margin:0 0 8px;font-size:12px;color:var(--muted)">سجل المدفوعات</h4><div class="tablewrap"><table class="simple"><thead><tr><th>التاريخ</th><th>الباقة</th><th>المبلغ</th><th>النوع</th><th>الحالة</th></tr></thead><tbody>
      ${d.payments.map(p => `<tr><td>${dateOnly(p.created_at)}</td><td>${esc(d.plans.find(x => x.id === p.plan)?.name || p.plan)}</td><td>${ar(p.amount / 100)} ريال</td><td>${p.kind === 'renewal' ? 'تجديد' : 'اشتراك'}</td><td>${p.status === 'paid' ? '<span class="pill done">مدفوع</span>' : p.status === 'failed' ? '<span class="pill" style="background:var(--danger-weak);color:var(--danger)">فشل</span>' : '<span class="pill pending">قيد المعالجة</span>'}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}`;
}

async function openCheckout(plan) {
  if (!window.Moyasar) { toast('نموذج الدفع ما تحمّل، حدّث الصفحة'); return; }
  try {
    const c = await api('/billing/checkout', { method: 'POST', body: { plan } });
    const box = $('#paybox'); box.hidden = false;
    $('#paytitle').textContent = `باقة ${state.me.plans.find(p => p.id === plan).name}: ${ar(c.amount / 100)} ريال شهرياً`;
    box.querySelector('.mysr-form').innerHTML = '';
    Moyasar.init({
      element: '.mysr-form', amount: c.amount, currency: c.currency, description: c.description,
      publishable_api_key: c.publishable_api_key, callback_url: c.callback_url, metadata: c.metadata,
      supported_networks: ['mada', 'visa', 'mastercard'], methods: ['creditcard'], language: 'ar',
      credit_card: { save_card: true },
      on_completed: async payment => { await api('/billing/pending', { method: 'POST', body: { id: payment.id, plan } }); },
    });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (e) { toast(e.message); }
}

// ---------- الأحداث ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.view) { showView(t.dataset.view); return; }
  if (t.id === 'wa-connect') { launchWa(); return; }
  if (t.id === 'wa-disc') { await api('/channels/whatsapp/disconnect', { method: 'POST' }); toast('تم فصل واتساب'); renderConnect(); return; }
  if (t.dataset.plan) { openCheckout(t.dataset.plan); return; }
  if (t.dataset.cancel) { await api('/billing/cancel', { method: 'POST', body: { cancel: t.dataset.cancel === '1' } }); toast(t.dataset.cancel === '1' ? 'تم إيقاف التجديد التلقائي' : 'تم تفعيل التجديد التلقائي'); renderBilling(); return; }
  if (t.dataset.ch) { state.ch = t.dataset.ch; renderFilters(); loadList(); return; }
  if (t.dataset.st) { state.st = t.dataset.st; renderFilters(); loadList(); return; }
  if (t.dataset.id) { select(+t.dataset.id); return; }
  if (t.id === 'back') { $('#app').dataset.pane = 'list'; return; }
  if (t.id === 'logout') { await api('/logout', { method: 'POST' }); location.href = '/login.html'; return; }
  if (t.dataset.copy) { copy(t.dataset.copy); return; }
  const c = state.conv;
  if (t.dataset.mode && c) { state.drafts[c.id] = $('#reply').value; state.mode[c.id] = t.dataset.mode; renderComposer(); $('#reply').focus(); return; }
  if (t.dataset.tpl && c) { const ta = $('#reply'), tp = state.templates.find(x => x.id === +t.dataset.tpl); ta.value = (ta.value ? ta.value + ' ' : '') + tp.body; ta.dispatchEvent(new Event('input')); ta.focus(); return; }
  if (t.id === 'ai' && c) {
    t.disabled = true; t.lastChild.textContent = 'جاري الكتابة…';
    try { const r = await api(`/conversations/${c.id}/suggest`, { method: 'POST' }); const ta = $('#reply'); ta.value = r.text; ta.dispatchEvent(new Event('input')); ta.focus(); toast('راجع الاقتراح وعدّله قبل الإرسال'); }
    catch (err) { toast(err.message); } finally { t.disabled = false; t.lastChild.textContent = 'اقتراح رد'; }
    return;
  }
  if (t.id === 'send') { send(); return; }
  if (t.dataset.rmtag && c) { const tags = c.tags.filter((_, i) => i !== +t.dataset.rmtag); await api('/conversations/' + c.id, { method: 'PATCH', body: { tags } }); loadConv(c.id, { scroll: false }); return; }
  // صفحة القنوات
  const res = t.closest('form')?.querySelector('.res');
  const say = (msg, ok) => { if (res) { res.textContent = msg; res.className = 'res ' + (ok ? 'ok' : 'bad'); } else toast(msg); };
  if (t.dataset.test) { say('جاري الاختبار…', true); try { say((await api(`/channels/${t.dataset.test}/test`, { method: 'POST' })).message, true); } catch (err) { say(err.message, false); } return; }
  if (t.dataset.sync) { say('جاري السحب…', true); await api(`/channels/${t.dataset.sync}/sync`, { method: 'POST' }); say('تم', true); renderConnect(); return; }
  if (t.id === 'gdisc') { await api('/channels/google/disconnect', { method: 'POST' }); renderConnect(); return; }
  if (t.dataset.deluser) { try { await api('/users/' + t.dataset.deluser, { method: 'DELETE' }); state.users = await api('/users'); renderConnect(); } catch (err) { toast(err.message); } return; }
  if (t.dataset.deltpl) { await api('/templates/' + t.dataset.deltpl, { method: 'DELETE' }); state.templates = await api('/templates'); renderConnect(); }
});

document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault();
  const data = Object.fromEntries(new FormData(f));
  const res = f.querySelector('.res');
  try {
    if (f.dataset.group) {
      await api('/channels/' + f.dataset.group, { method: 'PUT', body: data });
      if (res) { res.textContent = 'تم الحفظ'; res.className = 'res ok'; }
      if (f.dataset.group === 'ai') state.me = await api('/me');
      setTimeout(renderConnect, 800);
    } else if (f.id === 'simform') {
      const r = await api('/simulate', { method: 'POST', body: data });
      toast('وصلت رسالة تجريبية للصندوق'); showView('inbox'); select(r.id);
    } else if (f.id === 'userform') {
      await api('/users', { method: 'POST', body: data }); state.users = await api('/users'); toast('تمت إضافة الموظف'); renderConnect();
    } else if (f.id === 'tplform') {
      await api('/templates', { method: 'POST', body: data }); state.templates = await api('/templates'); toast('تمت الإضافة'); renderConnect();
    } else if (f.id === 'pwform') {
      await api('/me/password', { method: 'POST', body: data }); f.reset(); toast('تم تغيير كلمة المرور');
    } else if (f.id === 'tagform' && state.conv) {
      const v = $('#newtag').value.trim(); if (!v) return;
      await api('/conversations/' + state.conv.id, { method: 'PATCH', body: { tags: [...state.conv.tags, v] } }); loadConv(state.conv.id, { scroll: false }); loadList();
    }
  } catch (err) { if (res) { res.textContent = err.message; res.className = 'res bad'; } else toast(err.message); }
});

let qTimer;
document.addEventListener('input', e => {
  if (e.target.id === 'q') { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value.trim(); loadList(); }, 250); }
  if (e.target.id === 'reply' && state.conv) { state.drafts[state.conv.id] = e.target.value; const cn = $('#cnt'); if (cn) cn.textContent = ar(e.target.value.length) + ' / ٤٠٩٦'; }
});
document.addEventListener('change', async e => {
  const c = state.conv; if (!c) return;
  if (e.target.id === 'assign') { await api('/conversations/' + c.id, { method: 'PATCH', body: { assignee_id: e.target.value ? +e.target.value : null } }); toast('تم تحديث المسؤول'); }
  if (e.target.id === 'status') { await api('/conversations/' + c.id, { method: 'PATCH', body: { status: e.target.value } }); toast('الحالة: ' + STATUS[e.target.value]); }
});
document.addEventListener('keydown', e => { if (e.target.id === 'reply' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });

function showView(v) {
  state.view = v;
  document.querySelectorAll('.views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
  $('#inbox').hidden = v !== 'inbox'; $('#connect').hidden = v !== 'connect'; $('#billing').hidden = v !== 'billing';
  if (v === 'connect') renderConnect();
  else if (v === 'billing') renderBilling();
  if (location.hash && !location.hash.startsWith('#' + v)) history.replaceState(null, '', '/');
}

// ---------- تحديثات لحظية ----------
let refreshTimer;
function liveUpdates() {
  const es = new EventSource('/api/events');
  es.onmessage = ev => {
    const d = JSON.parse(ev.data);
    if (d.conversationId && d.conversationId === state.sel) loadConv(state.sel, { scroll: false });
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { loadList(); loadStats(); }, 300);
  };
}

// ---------- البداية ----------
(async function init() {
  state.me = await api('/me');
  $('#who').textContent = state.me.name;
  $('#bizname').textContent = state.me.tenant.name;
  if (state.me.role !== 'owner') document.querySelector('[data-view=billing]').hidden = true;
  renderBanner();
  [state.users, state.templates] = await Promise.all([api('/users'), api('/templates')]);
  renderMsgs();
  await Promise.all([loadStats(), loadList()]);
  if (location.hash.startsWith('#connect')) showView('connect');
  else if (location.hash.startsWith('#billing')) showView('billing');
  else if (state.list[0] && !matchMedia('(max-width:860px)').matches) select(state.list[0].id);
  liveUpdates();
})();

document.documentElement.lang = "ar";
const ICON = {
  wa:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm0 2a7 7 0 1 1-3.6 13l-.3-.2-2.4.6.6-2.3-.2-.3A7 7 0 0 1 12 5Z"/></svg>',
  mail:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  gmb:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>',
  ai:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9z"/></svg>'
};
document.querySelectorAll('.card .ic').forEach(el=>{
  el.innerHTML = el.textContent.includes('WA')?ICON.wa:el.textContent.includes('MAIL')?ICON.mail:ICON.gmb;
});
const CH = {wa:'واتساب', mail:'البريد', gmb:'تقييمات قوقل'};
const VIA = {wa:'عبر واتساب', mail:'عبر البريد', gmb:'رد علني على قوقل'};
const STATUS = {open:'مفتوحة', pending:'بانتظار العميل', done:'تم الرد'};
const TEAM = ['غير مسند','منيرة','ياسر','هيا'];

const convs = [
 {id:1,ch:'wa',name:'عبدالله القحطاني',handle:'+966 55 214 8830',status:'open',unread:true,assignee:'منيرة',tags:['طلب خاطئ'],time:'١٠:٤٢ ص',order:'DN-48213',window:'باقي ٢٢ ساعة',hist:3,
  msgs:[{f:'them',t:'السلام عليكم، طلبت أمس كيلو هرري ووصلني إثيوبي يرغاتشيفي بدال',tm:'١٠:٣٨ ص'},{f:'them',t:'وش الحل؟ أبي الهرري لأنه للمكتب',tm:'١٠:٤٢ ص'}],
  ai:'وعليكم السلام يا عبدالله، نعتذر منك على الخطأ في الطلب DN-48213. راح نرسل لك كيلو الهرري اليوم بدون أي رسوم، وخلّ اليرغاتشيفي عندك هدية منا. يوصلك المندوب قبل الساعة ٥ العصر.'},
 {id:2,ch:'gmb',name:'نورة الشهري',handle:'فرع النرجس، الرياض',status:'open',unread:true,assignee:'غير مسند',tags:['وقت الانتظار'],time:'١٠:١٥ ص',rating:2,hist:1,
  msgs:[{f:'them',t:'القهوة ممتازة بس الانتظار طويل جداً وقت الدوام الصباحي. انتظرت ٢٠ دقيقة على كورتادو واحد، وما فيه إلا كاشير واحد شغال.',tm:'١٠:١٥ ص'}],
  ai:'أهلاً نورة، شكراً على ملاحظتك وسعيدين إن القهوة عجبتك. معك حق، ٢٠ دقيقة كثيرة. أضفنا كاشير ثاني في فرع النرجس من ٧ إلى ١٠ الصبح ابتداءً من الأسبوع الجاي، ونتمنى نشوفك قريب ونعوضك.'},
 {id:3,ch:'mail',name:'م. فيصل العتيبي',handle:'procurement@nakheel-stay.sa',subject:'طلب عرض سعر: توريد قهوة مختصة لـ ٣ فنادق',status:'open',unread:true,assignee:'ياسر',tags:['جملة'],time:'٩:٥٠ ص',hist:0,
  msgs:[{f:'them',t:'السلام عليكم ورحمة الله،\n\nنمثّل مجموعة فنادق النخيل، ونرغب بعرض سعر لتوريد حبوب قهوة مختصة لثلاثة فروع في الرياض والخبر، بكمية تقريبية ٦٠ كيلو شهرياً، مع إمكانية تحميص خاص باسم الفندق.\n\nنأمل إرسال قائمة الأصناف والأسعار وشروط التوريد.\n\nمع التحية،\nم. فيصل العتيبي\nإدارة المشتريات',tm:'٩:٥٠ ص'}],
  ai:'وعليكم السلام ورحمة الله م. فيصل،\n\nشكراً على تواصلكم. يسعدنا تقديم عرض لمجموعة فنادق النخيل. مرفق قائمة أصناف الجملة، وأسعار الكميات من ٥٠ كيلو شهرياً تبدأ من ١٤٥ ريال للكيلو، والتحميص الخاص متاح بحد أدنى ٢٠ كيلو للصنف.\n\nنقترح زيارة لفريقكم في المحمصة للتذوق، متى يناسبكم؟'},
 {id:4,ch:'gmb',name:'محمد الغامدي',handle:'فرع الروضة، جدة',status:'open',unread:false,assignee:'هيا',tags:['عاجل','التطبيق'],time:'أمس',rating:1,hist:2,
  msgs:[{f:'them',t:'طلبت عبر التطبيق وقالوا جاهز خلال ١٠ دقايق، وصلت بعد ربع ساعة والطلب ما بدأوا فيه أصلاً، والموظف ما اعتذر.',tm:'أمس ٨:٢٠ م'},{f:'note',t:'تواصلت مع مشرف فرع الروضة، كان فيه خلل في استقبال طلبات التطبيق مساء أمس. — هيا',tm:'أمس ٩:٠٠ م'}],
  ai:'أهلاً محمد، نعتذر لك بصدق. كان فيه خلل تقني في استقبال طلبات التطبيق في فرع الروضة مساء أمس وتم إصلاحه. وهذا سبب التأخير، أما عدم الاعتذار فما يمثلنا وتكلمنا مع الفريق. نتمنى تتواصل معنا على واتساب ٠١١٥٢٠٧٧٤٤ عشان نعوضك.'},
 {id:5,ch:'wa',name:'ريم الدوسري',handle:'+966 50 771 0294',status:'open',unread:false,assignee:'منيرة',tags:['اشتراك'],time:'أمس',window:'باقي ٣ ساعات',hist:1,
  msgs:[{f:'them',t:'مساء الخير، عندكم اشتراك شهري للحبوب؟ وكم سعره؟',tm:'أمس ٤:١٠ م'},{f:'us',t:'مساء النور ريم! إيه عندنا اشتراك "محصول الشهر"، كيس ٢٥٠ جرام كل أسبوعين.',tm:'أمس ٤:١٨ م',by:'منيرة'},{f:'them',t:'حلو، طيب كم السعر؟ وهل التوصيل مجاني للدمام؟',tm:'أمس ٤:٢٠ م'}],
  ai:'سعر الاشتراك ١٢٠ ريال بالشهر، والتوصيل مجاني لكل مدن المملكة ومنها الدمام. تقدرين تشتركين من هنا: dana-roastery.sa/sub ونرسل أول كيس خلال يومين.'},
 {id:6,ch:'mail',name:'خالد الزهراني',handle:'k.alzahrani@mail.sa',subject:'استرجاع مبلغ لطلب DN-47990',status:'pending',unread:false,assignee:'ياسر',tags:['استرجاع'],time:'أمس',hist:2,
  msgs:[{f:'them',t:'السلام عليكم،\nألغيت الطلب DN-47990 قبل الشحن بتاريخ ٢٢ نوفمبر وما رجع المبلغ للحين.\nأرجو الإفادة.',tm:'٢٥ نوف'},{f:'us',t:'وعليكم السلام أستاذ خالد،\nتم رفع طلب الاسترجاع للبنك بتاريخ ٢٦ نوفمبر، ويظهر المبلغ في حسابك خلال ٥ إلى ٧ أيام عمل.\nنعتذر عن التأخير.',tm:'٢٦ نوف',by:'ياسر'}],
  ai:'أستاذ خالد، حبينا نطمئنك إن الاسترجاع تم من جهتنا. إذا ما وصلك المبلغ بحلول ٤ ديسمبر، رد على هالرسالة ونتابع مع البنك مباشرة.'},
 {id:7,ch:'gmb',name:'لمى الحربي',handle:'فرع الملقا، الرياض',status:'pending',unread:false,assignee:'غير مسند',tags:['اقتراح'],time:'٢٥ نوف',rating:4,hist:0,
  msgs:[{f:'them',t:'مكان هادي ومناسب للشغل والقهوة المقطرة عندهم ممتازة. ياليت تزيدون الأفياش عند الطاولات الطويلة.',tm:'٢٥ نوف'}],
  ai:'شكراً لمى على تقييمك الحلو! اقتراح الأفياش وصل، وراح نركّب نقاط شحن إضافية عند الطاولات الطويلة في فرع الملقا هالشهر.'},
 {id:8,ch:'gmb',name:'Sarah M.',handle:'فرع الروضة، جدة',status:'done',unread:false,assignee:'هيا',tags:[],time:'٢٤ نوف',rating:5,hist:0,
  msgs:[{f:'them',t:'Best V60 in Jeddah. The baristas really know their beans and explained the Colombian washed process to me.',tm:'٢٤ نوف'},{f:'us',t:'Thank you Sarah! We are glad you enjoyed the Colombian. See you again at Al Rawdah.',tm:'٢٤ نوف',by:'هيا'}],
  ai:'Thank you Sarah! Next time ask about our new Kenyan AA, we think you will love it.'},
 {id:9,ch:'wa',name:'هتون العمري',handle:'+966 56 330 1187',status:'done',unread:false,assignee:'منيرة',tags:[],time:'٢٣ نوف',window:'انتهت النافذة',hist:4,
  msgs:[{f:'us',t:'هلا هتون، طلبك DN-47812 طلع مع المندوب ويوصلك خلال ساعة.',tm:'٢٣ نوف',by:'منيرة'},{f:'them',t:'شكراً وصلني الطلب، والتغليف جميل',tm:'٢٣ نوف'}],
  ai:'يسعدنا ذلك يا هتون! بالعافية عليك.'},
 {id:10,ch:'mail',name:'لجنة معرض الرياض للكتاب',handle:'partners@riyadh-bookfair.sa',subject:'دعوة شراكة: ركن قهوة في المعرض',status:'open',unread:true,assignee:'غير مسند',tags:['شراكة'],time:'٢٣ نوف',hist:0,
  msgs:[{f:'them',t:'تحية طيبة،\n\nنتشرف بدعوتكم للمشاركة بركن قهوة في معرض الرياض الدولي للكتاب. المساحة المتاحة ٩ م² لمدة ١٠ أيام.\n\nنأمل الرد قبل ٥ ديسمبر لتأكيد الحجز.',tm:'٢٣ نوف'}],
  ai:'تحية طيبة،\n\nشكراً على الدعوة الكريمة، ويسعدنا المشاركة. نرجو تزويدنا بمخطط المساحة ومتطلبات الكهرباء والمياه، وتفاصيل الرسوم.\n\nمع التحية،\nفريق محمصة دانة'}
];

const TPL = {
  wa:[['ترحيب','يا هلا والله! معك فريق محمصة دانة، كيف نقدر نخدمك؟'],['متابعة طلب','تم رفع طلبك للفريق المختص، وراح نرجع لك خلال ساعتين.'],['اعتذار','نعتذر منك على هالتجربة، وحقك علينا. '],['رابط الاشتراك','تقدر تشترك من هنا: dana-roastery.sa/sub']],
  mail:[['تحية رسمية','السلام عليكم ورحمة الله،\n\nشكراً على تواصلكم مع محمصة دانة.\n\n'],['قائمة الجملة','مرفق لكم قائمة أصناف وأسعار الجملة لعام ٢٠٢٦.'],['استرجاع','تم رفع طلب الاسترجاع، ويظهر المبلغ خلال ٥ إلى ٧ أيام عمل.']],
  gmb:[['شكر على التقييم','شكراً على تقييمك! يسعدنا إن تجربتك كانت حلوة، ننتظرك دايم.'],['اعتذار علني','نعتذر لك عن هالتجربة، وملاحظتك وصلت لإدارة الفرع. نتمنى تتواصل معنا على واتساب ٠١١٥٢٠٧٧٤٤ عشان نعوضك.'],['أخذنا بالاقتراح','شكراً على الاقتراح، وصل للفريق وراح نشتغل عليه.']]
};

const state = {ch:'all', st:'active', q:'', sel:null, mode:{}, drafts:{}};
const $ = s=>document.querySelector(s);
const esc = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = n=>n.replace(/^م\.\s*/,'').split(/\s+/).slice(0,2).map(w=>w.replace(/^ال/,'')[0]).join(' ');
const stars = r=>'★'.repeat(r)+'<i>'+'★'.repeat(5-r)+'</i>';
const ar = n=>n.toLocaleString('ar-SA');

function visible(){
  return convs.filter(c=>(state.ch==='all'||c.ch===state.ch)
    && (state.st==='all' || (state.st==='active'? c.status!=='done' : c.status===state.st))
    && (!state.q || (c.name+' '+c.msgs.map(m=>m.t).join(' ')+' '+(c.subject||'')).includes(state.q)));
}

function renderKpis(){
  const open = convs.filter(c=>c.status==='open').length;
  const unass = convs.filter(c=>c.assignee==='غير مسند' && c.status!=='done').length;
  const rs = convs.filter(c=>c.ch==='gmb'); const avg = rs.reduce((a,c)=>a+c.rating,0)/rs.length;
  $('#kpis').innerHTML = `<div class="kpi"><span>مفتوحة</span><b>${ar(open)}</b></div>
   <div class="kpi"><span>غير مسندة</span><b>${ar(unass)}</b></div>
   <div class="kpi"><span>متوسط أول رد</span><b>١٤ د</b></div>
   <div class="kpi"><span>تقييم قوقل</span><b>${avg.toLocaleString('ar-SA',{maximumFractionDigits:1})} ★</b></div>`;
}

function renderFilters(){
  const base = convs.filter(c=>c.status!=='done');
  const n = k=> k==='all'? base.length : base.filter(c=>c.ch===k).length;
  $('#chans').innerHTML = ['all','wa','mail','gmb'].map(k=>`<button class="chip" data-ch="${k}" aria-pressed="${state.ch===k}">
    ${k==='all'?'الكل':`<span class="ch ${k}" style="border:0;width:16px;height:16px">${ICON[k]}</span>${CH[k]}`}<span class="n">${ar(n(k))}</span></button>`).join('');
  $('#statusbar').innerHTML = [['active','تحتاج متابعة'],['open','مفتوحة'],['pending','بانتظار العميل'],['done','تم الرد'],['all','الكل']]
    .map(([k,l])=>`<button data-st="${k}" aria-pressed="${state.st===k}">${l}</button>`).join('');
}

function renderList(){
  const list = visible();
  $('#convs').innerHTML = list.length? list.map(c=>{
    const last = [...c.msgs].reverse().find(m=>m.f!=='note')||c.msgs[0];
    const pv = (last.f==='us'?'أنت: ':'')+(c.subject? c.subject+' — ':'')+last.t;
    return `<button class="conv ${c.unread?'unread':''}" data-id="${c.id}" aria-current="${state.sel===c.id}">
      <span class="av">${esc(initials(c.name))}<span class="ch ${c.ch}">${ICON[c.ch]}</span></span>
      <span class="nm">${esc(c.name)}</span><span class="tm">${c.time}</span>
      <span class="pv">${esc(pv.replace(/\n+/g,' '))}</span>
      <span class="meta">${c.rating?`<span class="stars">${stars(c.rating)}</span>`:''}<span class="pill ${c.status}">${STATUS[c.status]}</span>${c.tags.map(t=>`<span class="tag ${t==='عاجل'?'hot':''}">${esc(t)}</span>`).join('')}</span>
    </button>`}).join('') : '<div class="empty">ما فيه محادثات بهذا الفلتر</div>';
}

function renderThread(){
  const c = convs.find(x=>x.id===state.sel);
  if(!c){ $('#thread').innerHTML='<div class="empty" style="margin:auto">اختر محادثة من القائمة للرد عليها</div>'; $('#details').innerHTML=''; return; }
  const mode = state.mode[c.id]||'reply';
  let body='';
  c.msgs.forEach((m,i)=>{
    if(m.f==='note'){ body+=`<div class="msg note"><b>ملاحظة داخلية</b>\n${esc(m.t)}<span class="by">${m.tm}</span></div>`; return; }
    if(c.ch==='gmb'){
      if(m.f==='them') body+=`<div class="review"><div class="rh"><b>${esc(c.name)}</b><span class="stars">${stars(c.rating)}</span></div><div>${esc(m.t)}</div><div class="bz">${esc(c.handle)} · ${m.tm}</div></div>`;
      else body+=`<div class="ownerreply"><small>رد المالك · محمصة دانة · ${m.tm}${m.by?' · '+esc(m.by):''}</small>${esc(m.t)}</div>`;
    } else if(c.ch==='mail'){
      body+=`<div class="msg mailmsg ${m.f}"><div class="mailhd"><span>${m.f==='them'?esc(c.name)+' &lt;'+esc(c.handle)+'&gt;':'محمصة دانة &lt;care@dana-roastery.sa&gt;'+(m.by?' · '+esc(m.by):'')}</span><span>${m.tm}</span></div>${esc(m.t)}</div>`;
    } else {
      body+=`<div class="msg ${m.f}">${esc(m.t)}<span class="by">${m.tm}${m.by?' · '+esc(m.by):''}</span></div>`;
    }
  });
  const expired = c.ch==='wa' && c.window==='انتهت النافذة';
  const hint = c.ch==='wa' ? `<span class="hint ${expired?'warn':''}">${expired?'انتهت نافذة الـ٢٤ ساعة، الإرسال بقالب معتمد فقط':'نافذة الرد المجاني: '+c.window}</span>`
    : c.ch==='gmb' ? `<span class="hint warn">ردك يظهر للعامة تحت التقييم</span>` : `<span class="hint">يرسل من care@dana-roastery.sa</span>`;
  const draft = state.drafts[c.id]||'';
  $('#thread').innerHTML = `
   <div class="th-head">
     <button class="back" id="back">رجوع</button>
     <div class="th-title"><b>${esc(c.subject||c.name)}</b><small><span class="ch ${c.ch}" style="border:0">${ICON[c.ch]}</span>${CH[c.ch]} · ${esc(c.subject?c.name:c.handle)}</small></div>
     <div class="th-actions">
       <select class="sel" id="assign" aria-label="إسناد إلى">${TEAM.map(t=>`<option ${t===c.assignee?'selected':''}>${t}</option>`).join('')}</select>
       <select class="sel" id="status" aria-label="الحالة">${Object.entries(STATUS).map(([k,v])=>`<option value="${k}" ${k===c.status?'selected':''}>${v}</option>`).join('')}</select>
     </div>
   </div>
   <div class="msgs" id="msgs">${body}</div>
   <div class="composer ${mode==='note'?'notemode':''}">
     <div class="ctabs" role="group" aria-label="نوع الرد">
       <button data-mode="reply" aria-pressed="${mode==='reply'}">${c.ch==='gmb'?'رد علني':'رد للعميل'}</button>
       <button data-mode="note" aria-pressed="${mode==='note'}">ملاحظة داخلية</button>
       ${mode==='reply'?hint:'<span class="hint">تظهر لفريقك فقط</span>'}
     </div>
     ${c.ch==='mail'&&mode==='reply'?`<div class="field"><label for="subj">الموضوع</label><input id="subj" value="رد: ${esc(c.subject)}"></div><div class="field"><label for="cc">نسخة</label><input id="cc" placeholder="أضف بريد للنسخة"></div>`:''}
     <textarea id="reply" placeholder="${mode==='note'?'اكتب ملاحظة لزملائك…':'اكتب ردك هنا… (Ctrl + Enter للإرسال)'}">${esc(draft)}</textarea>
     ${mode==='reply'?`<div class="tpls"><span style="font-size:12px;color:var(--muted)">ردود جاهزة:</span>${TPL[c.ch].map((t,i)=>`<button data-tpl="${i}">${t[0]}</button>`).join('')}</div>`:''}
     <div class="crow">
       ${mode==='reply'?`<button class="btn ai" id="ai">${ICON.ai}اقتراح رد</button>`:''}
       ${c.ch==='gmb'&&mode==='reply'?`<span class="cnt" id="cnt">${ar(draft.length)} / ٤٠٩٦</span>`:''}
       <span class="sp"></span>
       <button class="btn primary" id="send">${mode==='note'?'حفظ الملاحظة':c.ch==='gmb'?'نشر الرد':expired?'إرسال بقالب':'إرسال '+VIA[c.ch]}</button>
     </div>
   </div>`;
  const ms=$('#msgs'); ms.scrollTop=ms.scrollHeight;
  renderDetails(c);
}

function renderDetails(c){
  const extra = c.ch==='wa'? `<dt>آخر طلب</dt><dd>${c.order||'—'}</dd><dt>نافذة الرد</dt><dd>${c.window}</dd>`
    : c.ch==='gmb'? `<dt>الفرع</dt><dd>${esc(c.handle)}</dd><dt>التقييم</dt><dd><span class="stars">${stars(c.rating)}</span></dd>`
    : `<dt>البريد</dt><dd style="direction:ltr;text-align:left">${esc(c.handle)}</dd>`;
  const others = c.hist? [['wa','طلب DN-47'+(700+c.id*13)+' · تم التسليم'],['mail','استفسار عن الشحن'],['gmb','تقييم ٥ نجوم · فرع العليا']].slice(0,Math.min(3,c.hist)) : [];
  $('#details').innerHTML = `<div class="det">
    <div class="who"><span class="av">${esc(initials(c.name))}</span><b>${esc(c.name)}</b><span>${esc(c.handle)}</span></div>
    <div><h4>بيانات المحادثة</h4><dl class="kv"><dt>القناة</dt><dd>${CH[c.ch]}</dd><dt>الحالة</dt><dd><span class="pill ${c.status}">${STATUS[c.status]}</span></dd><dt>المسؤول</dt><dd>${esc(c.assignee)}</dd>${extra}</dl></div>
    <div><h4>الوسوم</h4><div class="chans">${c.tags.length?c.tags.map(t=>`<span class="tag ${t==='عاجل'?'hot':''}">${esc(t)}</span>`).join(''):'<span style="color:var(--muted);font-size:13px">بدون وسوم</span>'}</div></div>
    <div><h4>تواصل سابق من نفس العميل</h4><div class="hist">${others.length?others.map(([k,t])=>`<div><span class="ch ${k}">${ICON[k]}</span>${t}</div>`).join(''):'<span style="color:var(--muted)">أول تواصل</span>'}</div></div>
  </div>`;
}

function renderAll(){ renderKpis(); renderFilters(); renderList(); renderThread(); }

function toast(t){ const el=$('#toast'); el.textContent=t; el.classList.add('show'); clearTimeout(toast.h); toast.h=setTimeout(()=>el.classList.remove('show'),2200); }

function select(id){
  state.sel=id; const c=convs.find(x=>x.id===id); if(c) c.unread=false;
  $('#app').dataset.pane='thread'; renderAll();
}

function send(){
  const c=convs.find(x=>x.id===state.sel); const ta=$('#reply'); const text=ta.value.trim();
  if(!text){ ta.focus(); toast('اكتب نص الرد أولاً'); return; }
  const mode=state.mode[c.id]||'reply';
  if(mode==='note'){ c.msgs.push({f:'note',t:text+' — أنت',tm:'الآن'}); toast('انحفظت الملاحظة للفريق'); }
  else { c.msgs.push({f:'us',t:text,tm:'الآن',by:'أنت'}); c.status=c.ch==='gmb'?'done':'pending'; c.time='الآن';
    toast(c.ch==='wa'?'انرسل الرد على واتساب':c.ch==='mail'?'انرسل البريد إلى '+c.handle:'انتشر ردك تحت التقييم في قوقل'); }
  state.drafts[c.id]=''; renderAll();
}

document.addEventListener('click',e=>{
  const t=e.target.closest('button'); if(!t) return;
  if(t.dataset.view){ const v=t.dataset.view; document.querySelectorAll('.views button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===v)); $('#inbox').hidden=v!=='inbox'; $('#connect').hidden=v!=='connect'; return; }
  if(t.dataset.ch){ state.ch=t.dataset.ch; renderFilters(); renderList(); return; }
  if(t.dataset.st){ state.st=t.dataset.st; renderFilters(); renderList(); return; }
  if(t.dataset.id){ select(+t.dataset.id); return; }
  if(t.id==='back'){ $('#app').dataset.pane='list'; return; }
  const c=convs.find(x=>x.id===state.sel);
  if(t.dataset.mode&&c){ state.drafts[c.id]=$('#reply').value; state.mode[c.id]=t.dataset.mode; renderThread(); $('#reply').focus(); return; }
  if(t.dataset.tpl&&c){ const ta=$('#reply'); ta.value=(ta.value?ta.value+(ta.value.endsWith(' ')?'':' '):'')+TPL[c.ch][+t.dataset.tpl][1]; ta.dispatchEvent(new Event('input')); ta.focus(); return; }
  if(t.id==='ai'&&c){ const ta=$('#reply'); ta.value=c.ai; ta.dispatchEvent(new Event('input')); ta.focus(); toast('اقتراح جاهز، راجعه وعدّل قبل الإرسال'); return; }
  if(t.id==='send'){ send(); }
});
document.addEventListener('input',e=>{
  if(e.target.id==='q'){ state.q=e.target.value.trim(); renderList(); }
  if(e.target.id==='reply'){ state.drafts[state.sel]=e.target.value; const cn=$('#cnt'); if(cn) cn.textContent=ar(e.target.value.length)+' / ٤٠٩٦'; }
});
document.addEventListener('change',e=>{
  const c=convs.find(x=>x.id===state.sel); if(!c) return;
  if(e.target.id==='assign'){ c.assignee=e.target.value; toast('أُسندت المحادثة إلى '+c.assignee); renderAll(); }
  if(e.target.id==='status'){ c.status=e.target.value; toast('الحالة: '+STATUS[c.status]); renderAll(); }
});
document.addEventListener('keydown',e=>{ if(e.target.id==='reply'&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){ e.preventDefault(); send(); } });

state.sel = matchMedia('(max-width:860px)').matches? null : 1;
if(state.sel) convs[0].unread=false;
renderAll();

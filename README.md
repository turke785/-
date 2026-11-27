# ملتقى: منصة اشتراكات لتوحيد رسائل العملاء

منصة SaaS يسجل فيها أي صاحب نشاط تجاري، ويربط **واتساب للأعمال** و**بريد شركته** و**تقييمات فروعه في قوقل**، ويرد فريقه على كل العملاء من صندوق واحد، باشتراك شهري.

## كيف تشتغل

| | صاحب النشاط (المشترك) | أنت (مالك المنصة) |
|---|---|---|
| التسجيل | يسجل من `/signup.html` ويبدأ فترة تجريبية مجانية | تتابع كل المشتركين من `/admin.html` |
| واتساب | يضغط «ربط واتساب»، يسجل بفيسبوك، يختار رقمه. خلاص | تطبيق Meta واحد مسجل كـ **Tech Provider** |
| قوقل | يضغط «ربط حساب قوقل» ويختار حسابه | تطبيق OAuth واحد في Google Cloud |
| البريد | يكتب بيانات IMAP/SMTP لبريده | لا شيء |
| الدفع | يختار باقة ويدفع بمدى/فيزا، ويتجدد تلقائياً كل شهر | حساب Moyasar واحد يستقبل كل المدفوعات |

- كل مشترك بياناته معزولة تماماً عن غيره.
- رسائل واتساب لكل المشتركين توصل لرابط Webhook واحد، والمنصة توجه كل رسالة للمشترك الصحيح حسب رقمه.
- إذا انتهى الاشتراك: الرسائل الجديدة تستمر توصل وتنحفظ، لكن الرد والمزامنة يتوقفون لين يجدد.

## الباقات

الأسعار والحدود في `src/plans.js` (عدّلها كيف ما تبي):

| الباقة | السعر | المستخدمين | فروع قوقل | الذكاء الاصطناعي |
|---|---|---|---|---|
| الأساسية | ٩٩ ريال | ٢ | ١ | لا |
| الاحترافية | ٢٤٩ ريال | ٥ | ٥ | نعم |
| الأعمال | ٤٩٩ ريال | ١٥ | ٥٠ | نعم |

الفترة التجريبية ١٤ يوم بحدود الباقة الاحترافية (تتغير من `TRIAL_DAYS`). إذا فشل التجديد، الخدمة تستمر ٣ أيام مهلة، والمنصة تعيد محاولة الخصم مرة كل يوم.

> الأسعار المكتوبة في الباقات هي المبلغ اللي ينخصم من العميل. إذا منشأتك مسجلة في ضريبة القيمة المضافة، اجعل الأسعار شاملة الضريبة وأصدر فواتير ضريبية حسب متطلبات هيئة الزكاة والضريبة والجمارك (الفوترة الإلكترونية غير مضمنة في المنصة).

---

## ١) التشغيل على جهازك

تحتاج Node.js 18.18 أو أحدث (يفضل 22).

```bash
npm install
```

```bash
cp .env.example .env
```

اكتب في `.env` على الأقل `SUPERADMIN_EMAIL` و `SUPERADMIN_PASSWORD`، وبعدها:

```bash
npm start
```

- `http://localhost:3000/signup.html`: سجّل نشاط تجريبي، وجرّب الصندوق عن طريق «محاكاة رسالة واردة» في صفحة القنوات.
- `http://localhost:3000/login.html`: ادخل بحساب مدير المنصة، يحولك على لوحة الإدارة.

واتساب وقوقل والدفع تحتاج رابط **HTTPS** عام. للتجربة من جهازك:

```bash
cloudflared tunnel --url http://localhost:3000
```

حط الرابط الناتج في `PUBLIC_URL` وأعد التشغيل.

## ٢) واتساب: سجّل المنصة كـ Tech Provider عند Meta

هذي أهم خطوة وأطولها. تسويها **مرة وحدة**، وبعدها كل مشتركينك يربطون بضغطة زر.

1. **حساب أعمال موثّق:** في [business.facebook.com](https://business.facebook.com) أنشئ Business Portfolio باسم منشأتك، ووثّقه (Business Verification) بالسجل التجاري.
2. **تطبيق Meta:** في [developers.facebook.com](https://developers.facebook.com/apps) أنشئ تطبيق نوع **Business** واربطه بحسابك الموثّق، وأضف منتج **WhatsApp**.
3. **التسجيل كـ Tech Provider:** من لوحة التطبيق › WhatsApp › اتبع مسار «Become a Tech Provider». وبعده قدّم **App Review** لصلاحيتي `whatsapp_business_management` و `whatsapp_business_messaging` (تحتاج فيديو يشرح كيف المنصة تستخدمهم).
4. **Facebook Login for Business:** أضف المنتج للتطبيق، ومن **Settings** فعّل: Client OAuth login و Web OAuth login و Enforce HTTPS و Embedded Browser OAuth Login و Login with the JavaScript SDK، وأضف نطاق منصتك في **Allowed domains** و **Valid OAuth redirect URIs**.
5. **Configuration:** من Facebook Login for Business › Configurations › Create from template › اختر **WhatsApp Embedded Signup Configuration**. انسخ الـ **Configuration ID**.
6. **Webhook:** من WhatsApp › Configuration:
   - Callback URL: `https://نطاقك/webhooks/whatsapp`
   - Verify token: نفس `WA_VERIFY_TOKEN` في `.env`
   - اشترك في حقول **messages** و **account_update**.
7. في `.env`: حط `META_APP_ID` و `META_APP_SECRET` (من App Settings › Basic) و `META_CONFIG_ID`، وأعد التشغيل.

**قبل اعتماد App Review:** تقدر تجرّب الربط بحسابك أنت وأي شخص تضيفه كـ Admin أو Developer في التطبيق (App Roles). المشتركين العاديين ما يقدرون يربطون إلا بعد الاعتماد.

**وش يصير لما المشترك يضغط «ربط واتساب»:** تنفتح نافذة Meta، يسجل بفيسبوك، يختار أو ينشئ حساب واتساب للأعمال، ويضيف رقمه ويتحقق منه برسالة. بعدها المنصة تلقائياً: تبدّل الكود بتوكن خاص فيه، وتشترك في رسائل حسابه، وتسجّل الرقم في Cloud API.

**تكلفة الرسائل:** Meta تحاسب كل مشترك مباشرة على رسائل القوالب (بعد ٢٤ ساعة)، من وسيلة الدفع اللي يضيفها في WhatsApp Manager. الرد خلال ٢٤ ساعة من آخر رسالة للعميل مجاني. يعني ما تتحمل أنت تكلفة رسائل مشتركينك.

## ٣) قوقل: تطبيق OAuth واحد للمنصة

1. في [console.cloud.google.com](https://console.cloud.google.com) أنشئ مشروع، وفعّل: My Business Account Management API و My Business Business Information API و Google My Business API.
2. قدّم **طلب الوصول لواجهة Business Profile** من [هنا](https://developers.google.com/my-business/content/prereqs). بدون الموافقة ترجع الواجهة خطأ صلاحيات.
3. **OAuth consent screen:** نوع External، أضف شعار ورابط سياسة الخصوصية، والصلاحية `business.manage`. هذي صلاحية حساسة، فلازم **تقدّم التطبيق للتحقق (Verification)** قبل ما يقدر أي مشترك يستخدمه بدون تحذير. قبل التحقق تقدر تضيف ١٠٠ بريد كـ Test users.
4. **Credentials › OAuth client ID** نوع Web application، وأضف Redirect URI: `https://نطاقك/oauth/google/callback`
5. حط `GOOGLE_CLIENT_ID` و `GOOGLE_CLIENT_SECRET` في `.env`.

## ٤) الدفع: Moyasar

1. سجّل في [moyasar.com](https://moyasar.com) بسجلك التجاري.
2. من لوحة Moyasar › Settings › API Keys انسخ **Publishable key** و **Secret key** (ابدأ بمفاتيح `test` للتجربة).
3. اطلب من Moyasar تفعيل **حفظ البطاقات (Tokenization)** على حسابك، لأن التجديد التلقائي يعتمد عليه.
4. حط المفتاحين في `.env`.

**كيف يمشي الدفع:**
- المشترك يختار باقة ويدفع بنموذج Moyasar داخل المنصة، والبطاقة تنحفظ.
- بعد تحقق 3DS يرجع للمنصة، والمنصة **تتحقق من الدفعة من سيرفر Moyasar مباشرة** (المبلغ والعملة والمشترك) قبل التفعيل.
- كل ساعة تفحص المنصة الاشتراكات المستحقة وتخصم من البطاقة المحفوظة.
- إذا طلب البنك تحقق إضافي في التجديد، يظهر للمشترك شريط «أكمل الدفع».

بطاقات تجريبية: راجع صفحة Testing في وثائق Moyasar.

## ٥) النشر

**Docker:**

```bash
docker build -t multaqa .
```

```bash
docker run -d --name multaqa -p 3000:3000 --env-file .env -v multaqa-data:/app/data multaqa
```

**VPS:** شغّلها مع pm2 خلف Nginx أو Caddy (لشهادة HTTPS):

```bash
npm install -g pm2 && pm2 start src/server.js --name multaqa && pm2 save
```

**مهم:** مجلد `data` فيه قاعدة البيانات (كل المشتركين ورسائلهم ومفاتيحهم). لازم يكون على قرص دائم، وخذ منه نسخة احتياطية يومية.

**عند النمو:** SQLite تكفي لمئات المشتركين على خادم واحد. لما تكبر (آلاف المشتركين أو أكثر من خادم) انتقل لـ PostgreSQL.

## هيكل المشروع

```
src/
  server.js        المسارات: API المشترك، لوحة الإدارة، Webhooks، OAuth، رجوع الدفع
  db.js            قاعدة البيانات (كل جدول فيه tenant_id)
  plans.js         الباقات والأسعار والحدود
  tenants.js       حالة الاشتراك والحدود لكل مشترك
  billing.js       Moyasar: الدفع، التحقق، التجديد التلقائي
  auth.js          التسجيل والدخول والصلاحيات (super / owner / admin / agent)
  settings.js      إعدادات المنصة (.env) وإعدادات كل مشترك
  inbox.js         منطق المحادثات
  events.js        التحديث اللحظي لكل مشترك
  ai.js            اقتراح الرد (حسب الباقة)
  channels/
    whatsapp.js    Embedded Signup + Webhook موحد + الإرسال
    email.js       IMAP/SMTP لكل مشترك
    google.js      OAuth وتقييمات كل مشترك
public/
  signup.html      صفحة التسجيل والأسعار
  login.html       الدخول
  index.html       تطبيق المشترك (الصندوق، القنوات، الاشتراك)
  admin.html       لوحة مدير المنصة
```

## الأمان

- غيّر كلمة مرور مدير المنصة بعد أول دخول، ولا ترفع `.env` أو `data/` على GitHub.
- توقيع Webhook واتساب يتم التحقق منه بـ `META_APP_SECRET`، والطلبات بدون توقيع صحيح ترفض.
- تفعيل الاشتراك ما يعتمد على المتصفح أبداً: المنصة تسأل Moyasar مباشرة عن كل دفعة.
- كلمات المرور مشفرة (scrypt)، ومحاولات الدخول والتسجيل محدودة.
- توكنات المشتركين (واتساب، قوقل، كلمات مرور البريد) محفوظة في قاعدة البيانات، فاحمِ الخادم والنسخ الاحتياطية.

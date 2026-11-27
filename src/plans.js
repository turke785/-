// الباقات: عدّل الأسعار والحدود من هنا. الأسعار بالريال وشاملة الضريبة
const PLANS = {
  starter: { id: 'starter', name: 'الأساسية', price: 99, users: 2, locations: 1, ai: false,
    features: ['واتساب + البريد + تقييمات قوقل', 'مستخدمين اثنين', 'فرع واحد في قوقل', 'ردود جاهزة وملاحظات داخلية'] },
  pro: { id: 'pro', name: 'الاحترافية', price: 249, users: 5, locations: 5, ai: true,
    features: ['كل مزايا الأساسية', '٥ مستخدمين', '٥ فروع في قوقل', 'اقتراح الرد بالذكاء الاصطناعي'] },
  business: { id: 'business', name: 'الأعمال', price: 499, users: 15, locations: 50, ai: true,
    features: ['كل مزايا الاحترافية', '١٥ مستخدم', 'حتى ٥٠ فرع', 'أولوية في الدعم'] },
};
const TRIAL_DAYS = +process.env.TRIAL_DAYS || 14;
const TRIAL_PLAN = 'pro';        // حدود فترة التجربة
const GRACE_DAYS = 3;            // مهلة بعد فشل التجديد قبل الإيقاف
module.exports = { PLANS, TRIAL_DAYS, TRIAL_PLAN, GRACE_DAYS };

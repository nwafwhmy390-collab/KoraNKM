# نشر KoraNKM على Vercel

1. استورد مستودع `nwafwhmy390-collab/KoraNKM` في Vercel (Framework Preset: Other، Root Directory: `.`).
2. اجعل Build Command فارغاً أو `npm install`، ولا تضبط Output Directory؛ `vercel.json` يوجه جميع الطلبات إلى Express عبر `api/index.js`.
3. أضف في Project Settings → Environment Variables: `NODE_ENV=production`، `JWT_SECRET` (سري لا يقل عن 32 حرفاً)، `DEVELOPER_EMAIL`، و`DEVELOPER_PASSWORD` (14 حرفاً على الأقل). أضف مفاتيح AI اختيارياً من لوحة Vercel فقط.
4. أعد النشر، ثم اختبر `/`, `/health`, `/api/articles`, و`/studio`.

## ملاحظة مهمة عن البيانات
Vercel Functions عديمة الحالة؛ مجلد `/tmp` مؤقت ويُمسح أو يختلف بين النسخ، لذلك تسجيل الدخول والمهام والبيانات المخزنة بملف JSON ليست دائمة في هذا الإعداد. اربط قاعدة بيانات مُدارة قبل استخدام الحسابات أو حفظ البيانات فعلياً. واجهة المباريات الحالية توضيحية وليست بثاً مباشراً.

# أجنحة المدار (Orbital Wings)

لعبة طيران وقتال فضائي جماعية ثلاثية الأبعاد (Three.js + Express + WebSocket) تعمل على الكمبيوتر والجوال والتابلت.

## 1. التشغيل على GitHub Pages (واجهة ثابتة تلقائياً)

المشروع يحتوي بالفعل على ملف النشر التلقائي `.github/workflows/deploy.yml`:

1. ارفع المشروع إلى مستودع GitHub على فرع `main`.
2. من إعدادات المستودع: **Settings → Pages → Source** اختر **GitHub Actions**.
3. سيتم بناء وتشغيل الموقع تلقائياً على رابط GitHub Pages.
4. *(اختياري لتفعيل اللعب الجماعي عبر الإنترنت مع GitHub Pages)*: استضف الخادم `server.ts` على منصة تدعم Node.js + WebSocket (مثل Render أو Railway أو Fly.io)، ثم أضف المتغيرات التالية في **Settings → Secrets and variables → Actions → Variables**:
   - `VITE_WS_URL`: مثل `wss://your-server.onrender.com/ws`
   - `VITE_API_URL`: مثل `https://your-server.onrender.com`

> عند عدم ربط خادم خارجي على GitHub Pages، يعمل الموقع بوضع اللعب الفردي ضد الأهداف المدارية مع صناديق القوى تلقائياً.

## 2. التشغيل الكامل مع اللعب الجماعي (Node.js)

يتطلب **Node.js 22+**:

```bash
npm install
npm run build
npm run start:prod
```

أو للتطوير المحلي:

```bash
npm install
npm run dev
```

ثم افتح المتصفح على: `http://localhost:3000`

## التحكم (الكمبيوتر)

- **الأسهم**: توجيه وميل الطائرة (الأعلى/الأسفل/اليمين/اليسار)
- **W / S**: زيادة أو خفض السرعة
- **Space / C**: ارتفاع / نزول بمستوى ثابت
- **Shift**: نفاث تيربو
- **الزر الأيسر للماوس / F**: إطلاق النار
- **الزر الأيمن للماوس / Q**: تصويب وقفل الهدف
- **E / X**: استخدام العنصر الملتقط
- **V**: التبديل بين الكاميرا الخلفية والأمامية (وجه الطيار)
- **بكرة الماوس**: تقريب وإبعاد الكاميرا

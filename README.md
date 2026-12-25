# مِساحة | Misaaha — استوديو الأراضي والإحداثيات

**الإصدار 3.0.0** • تطبيق ويب متكامل لإدارة الأراضي والمساحة ورسم الإحداثيات يعمل بالكامل داخل المتصفح — بواجهة خريطة كاملة، طباعة تقارير احترافية، ودعم كامل للعربية (RTL) والإنجليزية (LTR)، **وبدون أي مفتاح API**.

> طوّر التطبيق: **عمر ناجح** — للتواصل والدعم: [omarnajh@gmail.com](mailto:omarnajh@gmail.com)

---

## 🇮🇶 العربية

### نظرة عامة

**مِساحة** نقلة نوعية عن النسخ السابقة (التي كانت تعتمد على Google Maps ومفتاح API): أصبحت الخريطة هي مساحة العمل كاملة، وكل الأدوات تعمل كطبقات عائمة فوقها — من رسم الحدود وتعديل الرؤوس، إلى إدخال إحداثيات UTM و Lat/Lon و DMS، وإدارة الأراضي والملاك والألوان والطبقات، وصولًا إلى تكوين تقرير مساحي متكامل وطباعته مباشرة أو حفظه PDF أو PNG.

يعمل التطبيق بفتح ملف `index.html` مباشرةً (حتى عبر `file://`) أو عبر أي خادم ويب محلي، ولا يحتاج إلى تثبيت أو تسجيل أو خادم خلفي. تُحفظ بياناتك محليًا في متصفحك فقط.

### أبرز الميزات

| المجال | الإمكانات |
| --- | --- |
| **واجهة الخريطة** | خريطة كاملة الشاشة (Leaflet 1.9.4)، شريط علوي (اسم مشروع قابل للتعديل، بحث ذكي، حالة الحفظ، تراجع/إعادة، استيراد، تصدير، مساعدة، تبديل اللغة، طباعة)، شريط أدوات عائم، لوحة جانبية بثلاثة تبويبات (الأراضي / الإحداثيات / الطبقات)، لوحة تفاصيل، شريط رسم مباشر، شريط حالة، وأزرار تكبير. أدراج متجاوبة للجوال واللوحيات (≤ 1180 بكسل). |
| **الرسم والتعديل** | رسم مضلعات الأراضي بالنقر، رسم خطوط وقياسات مسافة، إضافة علامات (Pins)، سحب الرؤوس المرقّمة، إدراج رأس في منتصف أي ضلع بعلامة **+**، حذف رأس بنقرة مزدوجة (ما دام أكثر من 3)، قفل الشكل لمنع التعديل، تحديث فوري للمساحة والمحيط والأضلاع والاتجاهات. |
| **الإحداثيات** | إدخال UTM (منطقة 1–60 ونصف كرة N/S عبر EPSG:326xx / 327xx)، Lat/Lon عشري، و DMS بجميع الصيغ الشائعة، مع دعم الأرقام العربية، والفواصل المتعددة، وتنظيف النقاط المكررة، وتجاهل الأسطر غير الصالحة مع إشعار. |
| **إدارة الأراضي** | اسم الأرض، المالك/المستثمر، الرمز، الاستخدام، حالة الحيازة، اللون، شفافية التعبئة، الملاحظات، الإظهار/الإخفاء، التكرار، نسخ الإحداثيات، الحذف مع تأكيد، وكل ذلك قابل للتراجع. |
| **الحسابات** | المساحة بالدونم (1 دونم = 2500 م²) والمتر المربع، المحيط، أطوال الأضلاع واتجاهاتها، المسافات التراكمية، مركز الأرض (Lat/Lon + UTM). حسابات جيوديسية دقيقة على سطح كروي نصف قطره 6,378,137 م. |
| **البحث الذكي** | بحث فوري في أراضي المشروع (الاسم/المالك/الرمز)، بحث عن الأماكن عبر OpenStreetMap Nominatim، ولصق إحداثيات UTM/Lat-Lon/DMS للانتقال إليها مباشرة. |
| **الطباعة والتقارير** | محرك طباعة داخلي ينشئ تقريرًا كاملًا (ترويسة، خريطة بخلفية البلاطات مع تراجع تلقائي للبلاطات غير المتوفرة، سهم الشمال، مقياس الرسم، ملخص المساحات، وجدول إحداثيات متكيّف مع عدد النقاط والأراضي) بمقاسات A4/A3/A5 واتجاهين، وجودة عالية حتى 300 DPI. تُضاف صفحات تكملة تلقائيًا عند امتلاء الجدول، مع معاينة متعددة الصفحات وتصدير **PDF** و**PNG** متعدد الصفحات أو طباعة مباشرة. |
| **الاستيراد والتصدير** | استيراد GeoJSON و KML و CSV و JSON (بما في ذلك ملفات النسخة القديمة `polygons`/`farmers`) بالسحب والإفلات أو من نافذة الاستيراد، بوضعي «دمج» أو «استبدال». تصدير GeoJSON و KML و CSV ونسخة احتياطية JSON كاملة. |
| **البيانات** | حفظ تلقائي شامل في `localStorage`، سجل تراجع/إعادة حتى 40 خطوة، نسخ احتياطي واستعادة كاملة، بدون أي إرسال للبيانات إلى خوادم. |
| **تجربة الاستخدام** | واجهة عربية RTL افتراضية مع إنجليزية كاملة، اختصارات لوحة مفاتيح شاملة، قوائم سياقية بالنقر بالزر الأيمن، تنبيهات واضحة، تصميم عصري متجاوب. |

### البدء السريع

**المتطلبات:** متصفح حديث (Chrome / Edge / Firefox / Safari) واتصال بالإنترنت لتحميل مكتبات العرض من شبكات CDN وبلاطات الخرائط والبحث الجغرافي. **لا يلزم مفتاح Google Maps API ولا أي مفتاح آخر.**

1. افتح `index.html` في المتصفح مباشرةً — أو شغّل خادمًا محليًا بسيطًا:
   ```bash
   # Python 3
   python -m http.server 8080
   # ثم افتح: http://localhost:8080/index.html
   ```
2. اختر **رسم أرض** من شريط الأدوات وانقر على الخريطة لإضافة الرؤوس، ثم أنهِ الرسم بنقرة مزدوجة أو `Enter` أو بالنقر على أول رأس.
3. أو افتح تبويب **الإحداثيات**، اختر النظام (UTM / Lat-Lon / DMS)، الصق نقطة في كل سطر، ثم اضغط **رسم الأرض**.
4. عدّل بيانات الأرض من **لوحة التفاصيل** (الاسم، المالك، الرمز، الاستخدام، الحالة، اللون، الشفافية، الملاحظات).
5. اضغط **طباعة** لإنشاء التقرير (طباعة / PDF / PNG)، وصدّر نسخة **JSON** احتياطية أو ملفات GeoJSON / KML / CSV من قائمة **تصدير**.

> **الحفظ التلقائي:** يُحفظ المشروع بعد كل تعديل تحت المفتاح `misaaha_project_v3` في متصفحك. مسح بيانات المتصفح يحذف المشروع؛ لذا احتفظ دائمًا بنسخة JSON احتياطية.

### دليل الاستخدام المختصر

> الدليل الكامل ثنائي اللغة متوفر داخل التطبيق: زر **المساعدة** في الشريط العلوي، أو الملف [`help.html`](help.html).

#### واجهة الخريطة

- **الشريط العلوي:** إظهار/إخفاء اللوحة الجانبية، شعار مِساحة، اسم المشروع (قابل للتعديل)، البحث الذكي، حالة الحفظ التلقائي، التراجع/الإعادة، استيراد، قائمة التصدير، المساعدة، تبديل اللغة `AR/EN`، وزر الطباعة.
- **شريط الأدوات العائم:** تحديد (`V`)، رسم أرض (`P`)، رسم خط (`L`)، قياس مسافة (`M`)، علامة (`K`)، عرض الكل (`F`)، تحديد موقعي، ملء الشاشة.
- **اللوحة الجانبية:**
  - **الأراضي:** بطاقات إحصائية (العدد، إجمالي المساحة بالدونم، إجمالي المحيط)، زر «إضافة أرض»، تصفية، وقائمة أراضي المشروع.
  - **الإحداثيات:** اختيار النظام (UTM / Lat-Lon / DMS)، منطقة UTM ونصف الكرة، مربع الإدخال، «تحميل نموذج»، «رسم الأرض»، «رسم خط»، و«مسح».
  - **الطبقات:** أنواع الخريطة (هجين، أقمار صناعية، شوارع، تضاريس)، عناصر العرض (الأسماء والمساحات، أطوال الأضلاع، الرؤوس)، العناصر المرسومة (الخطوط والعلامات)، ومسح العناصر / مسح جميع الأراضي.
- **لوحة التفاصيل:** تظهر عند تحديد أرض، وتضم بطاقات المساحة/المحيط/الرؤوس، الحقول القابلة للتعديل، مركز الأرض (Lat/Lon + UTM)، جدول الأضلاع والاتجاهات، وأزرار الطباعة والتصدير والنسخ والتكرار والحذف.
- **شريط الرسم:** يظهر أثناء الرسم ويعرض عدد النقاط والمحيط/الطول والمساحة وآخر ضلع، مع أزرار «حذف آخر نقطة»، «إنهاء»، «إلغاء».
- **الجوال واللوحيات (≤ 1180 بكسل):** تتحول اللوحة الجانبية ولوحة التفاصيل إلى أدراج منزلقة؛ حدد أرضًا لإغلاق اللوحة الجانبية تلقائيًا وفتح التفاصيل.

#### الرسم وتعديل الرؤوس

- **أثناء الرسم:** نقرة لكل رأس • إنهاء بنقرة مزدوجة أو `Enter` أو زر «إنهاء» أو النقر على أول رأس لإغلاق المضلع • `Backspace` لحذف آخر نقطة • `Esc` للإلغاء.
- **تعديل أرض محددة (أداة التحديد):** اسحب الرأس المرقّم لتحريكه • انقر علامة **+** في منتصف الضلع لإدراج رأس • انقر نقرًا مزدوجًا على رأس لحذفه (مع بقاء 3 على الأقل) • فعّل **قفل الشكل** من لوحة التفاصيل لمنع التعديل الهندسي.
- **القوائم السياقية (نقر يمين):** أرض (تفاصيل، تركيز، طباعة، تكرار، نسخ الإحداثيات، حذف) • خط/قياس (إعادة تسمية، تركيز، نسخ الإحداثيات، إخفاء/إظهار، حذف) • علامة (إعادة تسمية، تركيز، نسخ الإحداثيات، إخفاء/إظهار، حذف).

#### صيغ إدخال الإحداثيات

| النظام | الصيغة | مثال |
| --- | --- | --- |
| UTM | `Easting, Northing` مع اختيار المنطقة (1–60) ونصف الكرة (N/S) | `500123.45, 3867890.12` |
| Lat/Lon | `Latitude, Longitude` بالدرجات العشرية (ويمكن استخدام N/S و E/W) | `36.191234, 44.009876` |
| DMS | درجات/دقائق/ثوانٍ مع اتجاه N/S و E/W، قبل القيمة أو بعدها | `36°11′27.4″N 43°58′12.3″E` أو `N36 11 27.4 E43 58 12.3` |

- نقطة واحدة في كل سطر. الفواصل المقبولة: `,` أو مسافة أو `;` أو `/` أو `|`. الأرقام العربية `٠١٢٣٤٥٦٧٨٩` مدعومة.
- `Easting`: 100,000–1,000,000 • `Northing`: 0–10,000,000 • Lat: −90…90 • Lon: −180…180 • الدقائق والثواني < 60.
- الحد الأدنى: 3 نقاط للمضلع، ونقطتان للخط. تُحذف النقاط المكررة المتتالية ونقطة الإغلاق المطابقة لأول نقطة تلقائيًا، وتُتجاهل الأسطر غير الصالحة مع إشعار بعددها. الحد الأقصى: 1000 رأس لكل أرض.

#### الطباعة والتقارير

- **طرق الفتح:** زر «طباعة» (النطاق الافتراضي: جميع العناصر) • `Ctrl+P` (الأرض المحددة إن وُجدت) • «طباعة الأرض» من لوحة التفاصيل أو القائمة السياقية.
- **نطاق التقرير:** جميع العناصر • الأرض المحددة • نطاق العرض الحالي (كما تظهر الخريطة الآن).
- **الخيارات:** حجم الورق `A4` / `A3` / `A5` • الاتجاه أفقي/عمودي • خلفية الخريطة (هجين / أقمار صناعية / شوارع / تضاريس) • عنوان وعنوان فرعي • جدول الإحداثيات • ملخص المساحات • أطوال الأضلاع والمسافات • أسماء الأراضي والمساحات • جودة عالية (300 DPI بدلًا من 150 DPI).
- **محتوى التقرير:** ترويسة بالشعار واسم المشروع والتاريخ، خريطة التقرير مع التعبئات والحدود والأسماء والأطوال وسهم الشمال ومقياس الرسم، ملخص المساحات، وجدول الإحداثيات (UTM + Lat/Lon) لكل أرض مع مساحتها وعدد نقاطها. عند وجود أرض واحدة أو أرضين تُدرج أطوال الأضلاع على الخريطة أيضًا.
- **جدول إحداثيات ذكي ومتعدد الصفحات:** يُحسب تخطيط الجدول قبل الرسم بحيث يتّسع لأكبر عدد ممكن من الأراضي/النقاط دون اقتطاع:
  - يبدأ التقرير بالخط الكامل والارتفاع القياسي للجدول، ثم يزيد ارتفاع الجدول قليلًا (مع إبقاء حد أدنى لارتفاع الخريطة)، ثم يقلّص حجم الخط تدريجيًا ويزيد عدد أعمدة الأراضي حتى 6 أعمدة (كل عمود يحتوي أرضًا كاملة: الاسم، المساحة، رؤوس الأعمدة، والنقاط).
  - إذا لم تتّسع كل الصفوف في الصفحة الأولى، تُملأ الصفحة الأولى بأكبر تغطية ممكنة وتُنشأ **صفحات تكملة** تحمل الترويسة نفسها وعنوان «تكملة جدول الإحداثيات — نقاط الأراضي المتبقية»، وتُكمل الأراضي الطويلة عبر الأعمدة بعنوان «(تابع)» مع تكرار رؤوس الأعمدة. لا تُحذف أي نقطة أو أرض من التقرير.
  - تُعرض علامات «صفحة 1 من 2» على الصفحات في المعاينة، وتظهر أسماء الأراضي في الخريطة بجوار حدودها مع خطوط إرشاد عند ازدحامها كي لا تحجب المضلعات الصغيرة.
- **الخريطة في التقرير:** يجرّب المحرك التكبير المطلوب أولًا، وإذا أعادت خدمة البلاطات صورًا رمادية «Map data not yet available» (شائع في Esri عند التكبيرات العالية خارج المدن الكبرى) ينزل تلقائيًا مستوى تكبير واحدًا في كل مرة حتى يجد بلاطات حقيقية (حتى 5 مستويات)، وإن تعذّر الاتصال بالكامل يرسم شبكة خفيفة مع رسالة واضحة بدل خريطة رمادية. الخريطة على الشاشة تستخدم المنطق نفسه عبر طبقة بلاطات ذكية.
- **المخرجات:** معاينة حية لكل الصفحات، ثم **طباعة** (صفحة لكل لوحة قماشية بمقاس الورق المختار وهوامش صفرية)، **PDF** (عبر jsPDF، كل الصفحات في ملف واحد)، أو **PNG** عالي الدقة (صورة لكل صفحة: `report.png` لصفحة واحدة، و`report_p1.png` و`report_p2.png`… لعدة صفحات؛ مثال الصفحة الواحدة A4 أفقي بجودة عالية: 3508×2480 بكسل).
- **نصيحة للطباعة المباشرة:** فعّل «رسومات الخلفية (Background graphics)» واختر الهوامش «بدون (None)» في مربع حوار المتصفح. تُحفظ تفضيلات الطباعة مع المشروع.

#### الاستيراد والتصدير

| الصيغة | الاستيراد | التصدير |
| --- | --- | --- |
| **JSON (نسخة احتياطية)** | استعادة كاملة للمشروع (الأراضي، الخطوط، العلامات، الإعدادات، تفضيلات الطباعة، موقع الخريطة) — وكذلك ملفات النسخة القديمة `polygons` / `farmers` مع `farmerName` و`coordinates` بصيغة `easting/northing` أو `lat/lng`. | نسخة كاملة قابلة لإعادة الاستيراد. |
| **GeoJSON** | `FeatureCollection` أو `Feature` أو هندسة مباشرة: Polygon، MultiPolygon، LineString، MultiLineString، Point، MultiPoint، GeometryCollection (WGS84). | جميع العناصر أو الأرض المحددة فقط (من لوحة التفاصيل)، مع خصائص كاملة (الاسم، المالك، الرمز، الاستخدام، الحالة، المساحة، المحيط…). |
| **KML** | Placemarks من نوع Polygon و LineString و Point (Google Earth). | جميع العناصر بأنماط وألوان وبيانات وصفية. |
| **CSV** | جدول بنقطة في كل سطر برؤوس إنجليزية أو عربية (`lat/latitude`، `lng/lon/longitude`، `easting/x`، `northing/y`، `type`، `id`، `name`، `owner`، `code`، `color`، `land_use`، `status`، `notes`)؛ تُجمع الصفوف المتشابهة في عنصر واحد. | جدول نقطة-بنقطة بترميز UTF-8 مع BOM: `id, type, name, owner, code, land_use, status, point, lat, lng, easting, northing, area_m2, area_dunum, perimeter_m, length_m, notes, color`. |

- طرق الاستيراد: زر «استيراد» ثم اختيار ملف أو أكثر، أو **سحب الملفات وإفلاتها** فوق التطبيق مباشرةً.
- **الدمج** يضيف إلى المشروع الحالي، و**الاستبدال** يفرّغ العناصر الحالية أولًا ثم يستورد. كلتاهما قابلتان للتراجع (`Ctrl+Z`).
- الحد الأقصى لحجم الملف: **8 ميجابايت**. يُكتشف النوع تلقائيًا من الامتداد والمحتوى.
- أسماء ملفات التصدير: `misaaha_<اسم المشروع>_<النوع>_<التاريخ والوقت>`.

#### اختصارات لوحة المفاتيح

| المفتاح | الإجراء |
| --- | --- |
| `Ctrl+Z` / `Ctrl+Y` أو `Ctrl+Shift+Z` | تراجع / إعادة (حتى 40 خطوة) |
| `Ctrl+P` | فتح نافذة الطباعة |
| `Ctrl+S` | حفظ فوري للمشروع |
| `V` / `P` / `L` / `M` / `K` | تحديد / رسم أرض / رسم خط / قياس مسافة / علامة |
| `F` / `D` | عرض الكل / تكرار الأرض المحددة |
| `Enter` / `Esc` / `Backspace` | إنهاء الرسم / إلغاء أو إغلاق / حذف آخر نقطة أثناء الرسم |
| `Space` / `Delete` | تركيز الكاميرا على الأرض المحددة / حذف الأرض المحددة (بتأكيد) |
| `+` أو `=` / `−` أو `_` | تكبير / تصغير الخريطة |

> الاختصارات لا تعمل أثناء الكتابة داخل الحقول النصية. داخل الحقل يعمل `Ctrl+Z` كتراجع نصي طبيعي، وبعد الخروج منه يصبح تراجعًا عن العملية كاملة.

### بنية المشروع

```text
GPSLand-main/
├── index.html      # هيكل التطبيق: الشريط العلوي، الخريطة، اللوحات، النوافذ المنبثقة، وروابط CDN
├── main.css        # كامل التنسيقات: الواجهة، الاستجابة للجوال، أنماط الطباعة
├── maincode.js     # التطبيق: الحالة، الخريطة، الرسم، الإحداثيات، البحث، الاستيراد/التصدير، الطباعة، التراجع، i18n
├── printcode.js    # محرك الطباعة: canvas التقرير (خريطة + جداول + ترويسة + سهم الشمال + مقياس الرسم)
├── config.js       # الإعدادات الافتراضية (مركز الخريطة، UTM، الألوان، الخرائط، الورق، الحدود)
├── help.html       # دليل الاستخدام الكامل (صفحة مستقلة ثنائية اللغة)
├── package.json    # تبعيات التطوير/الاختبار (puppeteer، utm-latlng) — غير مطلوبة لتشغيل التطبيق
├── package-lock.json
└── test.txt        # ملف إحداثيات UTM تجريبي
```

- **`index.html`** لا يتضمن أي منطق؛ يحمّل `config.js` ثم `printcode.js` ثم `maincode.js`.
- **`printcode.js`** يكشف `window.PrintEngine.render(options)` التي تُرجع `canvas` جاهزًا للصفحة الأولى، و`window.PrintEngine.renderPages(options)` التي تُرجع مصفوفة `canvas` (صفحة لكل عنصر، مع خاصية `pages.meta` تحتوي عدد الصفحات والصفوف المدرجة والأسلوب المختار).
- **`window.misaaha`** يكشف نسخة التطبيق للتصحيح أو الأتمتة من وحدة تحكم المتصفح.

### البيانات والتخزين

- **الحفظ التلقائي:** المفتاح `misaaha_project_v3` في `localStorage`، ويشمل: اسم المشروع، الأراضي، الخطوط، العلامات، الإعدادات (نظام الإحداثيات، منطقة UTM ونصف الكرة، اللغة، نوع الخريطة، عناصر العرض)، تفضيلات الطباعة، وموقع الخريطة وتكبيرها.
- **عداد الزيارات:** المفتاح `gpsland_visitor_count` (محلي لكل جهاز).
- **سجل التراجع:** آخر 40 عملية في الجلسة الحالية فقط (لا يُحفظ بعد إعادة التحميل، لكن النتيجة النهائية محفوظة تلقائيًا).
- **التوافق مع النسخ القديمة:** يمكن استيراد ملفات JSON القديمة بصيغة `polygons` / `farmers`.

### الإعدادات (`config.js`)

كل القيم التالية قابلة للتعديل دون لمس كود التطبيق:

| المفتاح | القيمة الافتراضية | الوصف |
| --- | --- | --- |
| `DEFAULT_CENTER` | `{ lat: 34.97997708, lng: 43.36201808 }` | مركز الخريطة الافتراضي |
| `DEFAULT_ZOOM` | `15` | التكبير الافتراضي (حتى `MAX_ZOOM: 21`) |
| `DEFAULT_BASEMAP` | `'hybrid'` | نوع الخريطة: `hybrid` / `satellite` / `street` / `terrain` |
| `UTM_ZONE` / `UTM_HEMISPHERE` | `38` / `'N'` | منطقة UTM الافتراضية ونصف الكرة |
| `DUNUM_CONVERSION` | `2500` | مساحة الدونم بالمتر المربع |
| `MAX_POINTS` | `1000` | الحد الأقصى لعدد الرؤوس لكل أرض |
| `MAX_HISTORY_SIZE` | `40` | عدد خطوات التراجع |
| `STORAGE_KEY` | `'misaaha_project_v3'` | مفتاح الحفظ التلقائي |
| `MAX_IMPORT_SIZE_MB` | `8` | الحد الأقصى لحجم ملف الاستيراد |
| `COLOR_PALETTE` | 10 ألوان | لوحة ألوان الأراضي الجديدة |
| `BASEMAPS` | هجين/أقمار/شوارع/تضاريس | تعريف روابط البلاطات والإسناد |
| `PAPER_SIZES` | `A4` / `A3` / `A5` | مقاسات الورق بالمليمتر للطباعة |
| `PRINT_DPI` / `PRINT_QUALITY_SCALE` | `150` / `2` | الدقة المنطقية ومعامل الجودة العالية (300 DPI فعليًا) |

### تفاصيل تقنية

- **الخريطة:** Leaflet 1.9.4 مع بلاطات Esri World Imagery / Boundaries & Places / Topo و OpenStreetMap — بدون مفاتيح API. طبقة بلاطات ذكية (`SmartTileLayer`) تكشف بلاطات Esri الرمادية غير المتوفرة وتستبدل كل بلاطة بالربع المقابل لها من بلاطة الأب على تكبير أقل، بحيث لا تتحول الخريطة إلى رمادي عند التكبير العالي (حتى 21).
- **الحسابات الجيوديسية:**
  - المساحة: صيغة المساحة الحلقية الكروية على سطح كرة نصف قطرها `R = 6,378,137` م، ثم القسمة على `2500` للتحويل إلى دونم.
  - المسافات: صيغة هافرساين (Haversine).
  - المركز: متوسط متساوي الأضلاع (Shoelace centroid) داخل الحلقة.
  - المحيط: مجموع أضلاع الحلقة المغلقة.
  - UTM: تحويل عبر proj4 إلى `EPSG:326xx` (شمالًا) و`EPSG:327xx` (جنوبًا).
- **الطباعة:** الرسم على `<canvas>` بدقة منطقية 150 DPI مضروبة في `PRINT_QUALITY_SCALE` عند تفعيل الجودة العالية. يخطّط المحرك جدول الإحداثيات مسبقًا (6 أنماط خط/ارتفاع، حتى 6 أعمدة، قصّ الأراضي الطويلة إلى أعمدة متتابعة بعنوان «تابع») ويولّد صفحات تكملة عند الحاجة. تصدير PDF عبر jsPDF 2.5.1 مع `addPage` لكل صفحة، وتصدير PNG لملف لكل صفحة، والطباعة المباشرة عبر لوحة `<canvas>` لكل صفحة داخل `@page { size: Wmm Hmm; margin: 0; }` مع `break-after: page` بين الصفحات.
- **الأمان:** كل النصوص المُدخلة (أسماء، ملاحظات، بيانات مستوردة) تُهرَّب قبل عرضها (`escapeHtml` / `textContent`)، ولا يُستخدم `innerHTML` مع بيانات المستخدم.
- **المكتبات (عبر CDN):** Leaflet 1.9.4، proj4 2.12.1، jsPDF 2.5.1، Font Awesome 6.5.2، خط Cairo (Google Fonts).
- **البحث الجغرافي:** OpenStreetMap Nominatim (يُستدعى فقط عند البحث عن مكان).

### دعم المتصفحات

Chrome / Edge 100+، Firefox 100+، Safari 15.4+ (ويُفضّل أحدث إصدار). يتطلب JavaScript مفعّلًا و`localStorage` متاحًا.

### استكشاف الأخطاء

| المشكلة | الحل |
| --- | --- |
| الخريطة رمادية أو البلاطات لا تظهر | تحقق من الاتصال بالإنترنت وعدم حجب `server.arcgisonline.com` و`tile.openstreetmap.org` و`cdn.jsdelivr.net` و`cdnjs.cloudflare.com` و`fonts.googleapis.com`، وجرّب تبديل نوع الخريطة من تبويب «الطبقات». عند التكبير العالي في المناطق الصحراوية يستبدل التطبيق تلقائيًا البلاطات الرمادية غير المتوفرة ببلاطات من تكبير أقل؛ إذا بقيت الخريطة رمادية فغالبًا الاتصال محجوب. |
| جدول الإحداثيات طويل أو تظهر صفحات إضافية | هذا مقصود: يُوسَّع الجدول ويُصغَّر الخط تلقائيًا أولًا، ثم تُضاف صفحات تكملة بدل حذف أي أرض أو نقطة. يمكنك تقليل عدد الأراضي عبر نطاق «الأرض المحددة» أو تغيير حجم الورق إلى A3 أو الاتجاه إلى أفقي. |
| الطباعة بلا ألوان تعبئة أو بخلفية بيضاء | فعّل «رسومات الخلفية (Background graphics)» واختر الهوامش «بدون (None)»، أو استخدم زرّي **PDF** / **PNG** داخل نافذة الطباعة. |
| زر PDF لا يعمل | مكتبة jsPDF تُحمَّل من `cdnjs.cloudflare.com`؛ تحقق من الاتصال وعدم حجب النطاق، أو استخدم «حفظ كـ PDF» من مربع حوار الطباعة. |
| إحداثيات UTM لا تظهر | تأكد من تطابق منطقة UTM ونصف الكرة، وأن `Easting` بين 100,000 و1,000,000 و`Northing` بين 0 و10,000,000، وأن كل نقطة في سطر مستقل. |
| `Ctrl+Z` لا يتراجع | إن كان المؤشر داخل حقل نصي فهو تراجع نصي طبيعي؛ انقر على الخريطة ثم استخدم `Ctrl+Z` أو زر التراجع. |
| المشروع اختفى | مسح بيانات المتصفح حذف المشروع؛ استعده من نسخة JSON الاحتياطية عبر «استيراد». |
| بطء أو تجمّد | أغلق التبويبات الأخرى وحدّث المتصفح؛ تجنّب المشاريع الضخمة جدًا (الحد الأقصى 1000 رأس لكل أرض). |

### سجل الإصدارات

- **v3.0.0 (الحالي):** إعادة بناء كاملة بواجهة خريطة كاملة، الانتقال من Google Maps إلى Leaflet مع خرائط مفتوحة بدون مفتاح API، محرك رسم وتعديل رؤوس متقدم، إدخال UTM/Lat-Lon/DMS مع اختيار المنطقة، بحث ذكي، حفظ تلقائي شامل، تراجع/إعادة موثوق (40 خطوة)، استيراد/تصدير GeoJSON/KML/CSV/JSON مع دعم الملفات القديمة، محرك طباعة احترافي حتى 300 DPI مع PDF وPNG، دعم الجوال، ودليل استخدام مستقل `help.html`.
  - **تحديث الطباعة والعرض:** جدول إحداثيات متكيّف (خطوط/أعمدة/ارتفاع) مع صفحات تكملة لا تُسقط أي نقطة، تصدير PDF/PNG وطباعة متعددة الصفحات، معاينة بعلامات الصفحات، معالجة البلاطات الرمادية غير المتوفرة تلقائيًا في الخريطة والتقارير، وتوزيع ذكي لعلامات الأراضي على الخريطة مع خطوط إرشاد.
- **v2.0.0:** تحقق من المدخلات وحماية XSS، تصميم معياري قائم على الفئات، تراجع/إعادة، تعدد صيغ التصدير، حفظ البيانات، ملف إعدادات `config.js` (Google Maps + مفتاح API).
- **v1.0.0:** رسم إحداثيات أساسي، حساب مساحات بسيط، تصدير JSON فقط.

### الاعتمادات والتواصل

- **المطور:** عمر ناجح — [omarnajh@gmail.com](mailto:omarnajh@gmail.com)
- **مكتبات وخدمات:** Leaflet (BSD-2)، proj4js (MIT)، jsPDF (MIT)، Font Awesome Free (CC BY 4.0 / MIT / OFL)، خط Cairo (OFL)، خرائط Esri World Imagery / Topo، OpenStreetMap، Nominatim.
- **الترخيص:** تطوير عمر ناجح. جميع الحقوق محفوظة © 2026.

---

## 🇬🇧 English

### Overview

**Misaaha** (*Land & GIS Studio*) v3.0.0 is a complete, browser-based land management, surveying and coordinate-plotting app. It is a full redesign of the earlier Google Maps–based versions: the map is now the entire workspace, and every tool floats above it — drawing boundaries and editing vertices, entering UTM / Lat-Lon / DMS coordinates, managing parcels, owners, colours and layers, and composing a print-ready survey report (print, PDF or PNG). **No API key, account, server or installation is required** — open `index.html` (even via `file://`) or serve the folder locally. Your data stays in your browser.

### Key features

- **Map workspace:** full-screen Leaflet 1.9.4 map with top bar (editable project name, smart search, autosave badge, undo/redo, import, export menu, help, AR/EN toggle, print), floating tool rail, sidebar with three tabs (Lands, Coordinates, Layers), details panel, live drawing banner, status dock and zoom controls; responsive overlay drawers ≤ 1180 px.
- **Drawing & editing:** click-to-draw parcels, lines, distance measures and pins; drag numbered vertices; insert a vertex via the **+** midpoint handle; double-click a vertex to delete it (while more than 3 remain); lock shape; instant area, perimeter, edge-length and bearing updates.
- **Coordinate input:** UTM (zone 1–60, N/S hemisphere via EPSG:326xx / 327xx), decimal Lat/Lon and DMS in common formats; Arabic-Indic digits supported; multiple separators; automatic de-duplication; invalid lines skipped with a toast.
- **Land management:** name, owner/investor, code, land use, tenure status, colour, fill opacity, notes, show/hide, duplicate, copy coordinates, delete with confirmation — everything undoable.
- **Calculations:** area in dunums (1 dunum = 2,500 m²) and m², perimeter, edge lengths and bearings, cumulative distances, centroid (Lat/Lon + UTM) — spherical geodesy with R = 6,378,137 m.
- **Smart search:** instant local search across lands (name/owner/code), worldwide place search via OpenStreetMap Nominatim, and pasted UTM / Lat-Lon / DMS coordinates to jump straight to a location.
- **Printing & reports:** a built-in canvas print engine that composes a complete report — header, basemap imagery (with automatic zoom fallback for tiles that are not available), north arrow, scale bar, area summary and an adaptive coordinate schedule — in A4/A3/A5, landscape or portrait, up to 300 DPI. Continuation pages are added automatically when the schedule fills up, with a multi-page live preview and multi-page **PDF** / **PNG** export or direct printing.
- **Import & export:** GeoJSON, KML, CSV and JSON (including legacy `polygons`/`farmers` JSON files) via file picker or drag-and-drop, in merge or replace mode; export GeoJSON, KML, CSV and full JSON backups.
- **Data:** full autosave to `localStorage`, 40-step undo/redo history, complete backup/restore, nothing sent to any server.
- **UX:** Arabic RTL by default with a full English UI, keyboard shortcuts, right-click context menus, clear toasts, modern responsive design.

### Quick start

**Requirements:** a modern browser (Chrome, Edge, Firefox or Safari) and internet access for the CDN libraries, map tiles and geocoding. **No API key of any kind is needed.**

1. Open `index.html` directly in your browser — or serve the folder locally:
   ```bash
   python -m http.server 8080
   # then open http://localhost:8080/index.html
   ```
2. Pick **Draw land** from the tool rail, click the map to place vertices, and finish by double-clicking, pressing `Enter`, or clicking the first vertex.
3. Or open the **Coordinates** tab, choose UTM / Lat-Lon / DMS, paste one point per line, and press **Plot land**.
4. Refine the land in the **details panel** (name, owner, code, land use, status, colour, opacity, notes).
5. Press **Print** to compose the report (print / PDF / PNG), and export a **JSON** backup or GeoJSON / KML / CSV from the **Export** menu.

> **Autosave:** the project is saved after every change under the local storage key `misaaha_project_v3`. Clearing browser data deletes it — keep a JSON backup.

### Usage summary

- **Tools (rail):** Select `V`, Draw land `P`, Draw line `L`, Measure distance `M`, Pin `K`, Fit all `F`, Locate me, Fullscreen.
- **While drawing:** click to add vertices • finish with double-click, `Enter`, the Finish button, or clicking the first vertex to close a polygon • `Backspace` removes the last point • `Esc` cancels.
- **Vertex editing (Select tool):** drag numbered handles • click a **+** midpoint handle to insert a vertex • double-click a vertex to delete it (> 3 vertices) • enable **Lock shape** in the details panel to block geometry edits.
- **Context menus (right-click):** land (details, focus, print, duplicate, copy coordinates, delete) • line/measure and pin (rename, focus, copy coordinates, hide/show, delete).
- **Coordinate formats:**
  - UTM — `Easting, Northing` with zone 1–60 and hemisphere N/S (Easting 100,000–1,000,000; Northing 0–10,000,000).
  - Lat/Lon — `Latitude, Longitude` in decimal degrees (plus optional N/S, E/W; lat −90…90, lon −180…180).
  - DMS — e.g. `36°11′27.4″N 43°58′12.3″E`, `N36°11′27.4″ E43°58′12.3″`, `N36 11 27.4 E43 58 12.3`; direction before or after the value, minutes/seconds < 60.
  - One point per line; separators `,` space `;` `/` `|`; Arabic-Indic digits accepted. Minimum 3 points for a land, 2 for a line; max 1,000 vertices per land.
- **Printing:** Print button (scope: all elements) • `Ctrl+P` (selected land if any) • “Print land” in the details panel / context menu. Options: scope (all / selected land / current view), paper A4/A3/A5, landscape/portrait, independent report basemap, title & subtitle, coordinate table, area summary, edge lengths & distances, labels, high quality (300 DPI instead of 150 DPI). Report content: branded header with project name and date, report map with fills, boundaries, labels, edge lengths, north arrow and scale bar, area summary, and a coordinate schedule (UTM + Lat/Lon) per parcel with its area and point count (edge lengths are also drawn on the map when there are one or two parcels).
  - **Adaptive, multi-page schedule:** the table is planned before drawing so nothing is truncated. It first uses the full font size and standard table height, then grows the table slightly (keeping a minimum map height), then steps down font size while adding up to 6 parcel columns (each column holds a complete parcel: name, area, column headers and its points). If rows still do not fit, page 1 is filled with the maximum coverage and **continuation pages** are generated with the same header and the subtitle “Coordinate schedule (continued) — remaining land points”; long parcels are split across columns with a “cont.” label and repeated headers. No parcel or point is ever dropped.
  - **Map in reports and on screen:** the engine requests the target zoom first and, if the tile service answers with flat grey “Map data not yet available” tiles (common for Esri at high zooms outside major cities), steps down one zoom level at a time until real tiles are found (up to 5 levels); if offline, a subtle grid and a clear notice are drawn instead of a grey map. The on-screen map uses the same logic through a smart tile layer that replaces placeholder tiles with the matching quadrant of a parent tile. Labels on the report map are nudged aside (with dashed leader lines) so small parcels stay visible.
  - **Outputs:** live preview of all pages, then **Print** (one canvas per page at the chosen paper size with zero margins), **PDF** (jsPDF, all pages in one file), or high-resolution **PNG** (one image per page: `report.png` for a single page, `report_p1.png`, `report_p2.png`, … for multiple pages; example single A4 landscape page at high quality: 3508×2480 px). Tip: for direct printing enable “Background graphics” and set margins to “None”; print preferences are saved with the project.
- **Import/export:** drag files onto the app or use the Import dialog; merge or replace (both undoable); 8 MB max per file; format auto-detected. Export GeoJSON (all or selected land), KML, CSV (UTF-8 with BOM for Excel) and JSON backup. Exported names follow `misaaha_<project>_<kind>_<date-time>`.
- **Shortcuts:** `Ctrl+Z` undo, `Ctrl+Y` / `Ctrl+Shift+Z` redo, `Ctrl+P` print, `Ctrl+S` save, `V/P/L/M/K` tools, `F` fit all, `D` duplicate selected, `Enter` finish drawing, `Space` focus selected, `Backspace` remove draft point, `Delete` delete selected, `Esc` close/cancel/deselect, `+`/`-` zoom.

### Project structure

```text
index.html      App shell: top bar, map, panels, modals, CDN links
main.css        Full styling: UI, responsive drawers, print rules
maincode.js     Application logic: state, map, drawing, coordinates, search, IO, print orchestration, undo, i18n
printcode.js    Print engine: report pages (map, adaptive coordinate schedule, continuation pages, header, north arrow, scale bar)
config.js       Defaults: map view, UTM, palette, basemaps, paper sizes, limits
help.html       Standalone bilingual user guide
package.json    Dev/test dependencies (puppeteer, utm-latlng) — not needed to run the app
test.txt        Sample UTM coordinates
```

### Data & storage

- **Autosave key:** `misaaha_project_v3` — project name, lands, lines, pins, settings (coordinate system, UTM zone/hemisphere, language, basemap, overlays), print preferences, and map view/zoom.
- **Visitor counter:** `gpsland_visitor_count` (local to each device).
- **Undo history:** last 40 actions for the current session only; the final state is autosaved.
- **Legacy compatibility:** old JSON exports (`polygons` / `farmers` with `farmerName` and `coordinates` as `{easting,northing}` or `{lat,lng}`) import cleanly.

### Configuration (`config.js`)

Editable without touching app code: `DEFAULT_CENTER` (34.97997708, 43.36201808), `DEFAULT_ZOOM` 15 (`MAX_ZOOM` 21), `DEFAULT_BASEMAP` `hybrid`, `UTM_ZONE` 38, `UTM_HEMISPHERE` `N`, `DUNUM_CONVERSION` 2500, `MAX_POINTS` 1000, `MAX_HISTORY_SIZE` 40, `STORAGE_KEY`, `MAX_IMPORT_SIZE_MB` 8, `COLOR_PALETTE`, `BASEMAPS`, `PAPER_SIZES` (A4 297×210, A3 420×297, A5 210×148 mm), `PRINT_DPI` 150, `PRINT_QUALITY_SCALE` 2.

### Technical notes

- **Mapping:** Leaflet 1.9.4 with Esri World Imagery / Boundaries & Places / Topo and OpenStreetMap tiles; no API keys. A smart tile layer (`SmartTileLayer`) detects flat grey Esri placeholder tiles and swaps each one for the matching quadrant of its parent tile from a lower zoom, so the map never turns grey when zooming in (up to zoom 21).
- **Geodesy:** spherical ring area (R = 6,378,137 m) ÷ 2,500 → dunums; haversine distances; shoelace centroid; proj4 UTM conversions (EPSG:326xx north / EPSG:327xx south).
- **Printing:** report drawn on `<canvas>` at 150 logical DPI × `PRINT_QUALITY_SCALE` when high quality is on. `PrintEngine.renderPages(options)` returns one canvas per page (and `pages.meta` with page/row/column/style info); `PrintEngine.render(options)` returns the first page. The schedule planner tries 6 font/row-height styles, up to 6 columns, splits over-long parcels into “cont.” columns and spills the remainder onto continuation pages. PDF export uses jsPDF 2.5.1 with `addPage` per page, PNG exports one file per page, and direct printing appends one `<canvas>` per page inside `@page { size: Wmm Hmm; margin: 0; }` with `break-after: page` between pages.
- **Security:** all user-entered or imported text is escaped before rendering (no `innerHTML` with user data).
- **CDN libraries:** Leaflet 1.9.4, proj4 2.12.1, jsPDF 2.5.1, Font Awesome 6.5.2, Cairo font.
- **Browser support:** Chrome/Edge/Firefox 100+, Safari 15.4+; JavaScript and `localStorage` required.

### Troubleshooting

| Issue | Fix |
| --- | --- |
| Grey map / tiles not loading | Check internet access; make sure `server.arcgisonline.com`, `tile.openstreetmap.org`, `cdn.jsdelivr.net`, `cdnjs.cloudflare.com` and `fonts.googleapis.com` are not blocked; try another basemap in the Layers tab. At high zoom in desert areas the app automatically substitutes unavailable grey tiles with lower-zoom tiles; if the map stays grey the connection is probably blocked. |
| Coordinate table is long or extra pages appear | This is intentional: the table is widened and the font is reduced first, then continuation pages are added instead of dropping any land or point. Narrow the scope to “Selected land”, choose A3 paper or switch to landscape to fit more per page. |
| Print lacks fills or has a white background | Enable “Background graphics” and set margins to “None” in the browser print dialog, or use the **PDF** / **PNG** buttons in the composer. |
| PDF button unavailable | jsPDF loads from `cdnjs.cloudflare.com`; check connectivity or use the browser’s “Save as PDF” print destination. |
| UTM coordinates do not appear | Verify zone and hemisphere, Easting 100,000–1,000,000, Northing 0–10,000,000, and one `Easting, Northing` point per line. |
| `Ctrl+Z` does not undo | Inside a text field it is native text undo; click the map to blur the field, then use `Ctrl+Z` or the Undo button. |
| Project disappeared | Clearing browser data removes it; restore from a JSON backup via Import. |

### Version history

- **v3.0.0 (current):** complete map-centric rebuild; Leaflet + open basemaps with no API key; advanced drawing and vertex editing; UTM/Lat-Lon/DMS input with selectable zone; smart search; full autosave; reliable 40-step undo/redo; GeoJSON/KML/CSV/JSON import & export with legacy support; 300 DPI print engine with PDF and PNG; mobile drawers; standalone `help.html`.
  - **Printing & map update:** adaptive coordinate schedule (font/columns/height) with continuation pages that never drop a point, multi-page PDF/PNG/print output, page chips in the preview, automatic handling of unavailable grey map tiles on screen and in reports, and smart label placement with leader lines on the report map.
- **v2.0.0:** input validation and XSS protection, class-based architecture, undo/redo, multiple export formats, persistence, `config.js` (Google Maps + API key).
- **v1.0.0:** basic coordinate plotting, simple area calculation, JSON export only.

### Credits & license

Developed by **Omar Najh** — [omarnajh@gmail.com](mailto:omarnajh@gmail.com). Built with Leaflet (BSD-2), proj4js (MIT), jsPDF (MIT), Font Awesome Free and the Cairo font. Map data © Esri, Maxar, Earthstar Geographics, OpenStreetMap contributors; geocoding by Nominatim. All rights reserved © 2026.


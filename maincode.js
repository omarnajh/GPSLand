/*
 * مِساحة | Misaaha — Land & GIS Studio
 * Application core (v3.0)
 *
 * A map-centric land drawing, coordinate conversion and land-management studio.
 * Requires: config.js, printcode.js, Leaflet, proj4, jsPDF.
 */
(function () {
    'use strict';

    const CFG = window.APP_CONFIG || {};
    const STORAGE_KEY = CFG.STORAGE_KEY || 'misaaha_project_v3';
    const R = 6378137;
    const DUNUM = CFG.DUNUM_CONVERSION || 2500;
    const PALETTE = (CFG.COLOR_PALETTE && CFG.COLOR_PALETTE.length) ? CFG.COLOR_PALETTE : ['#14B8A6', '#F59E0B', '#3B82F6'];
    const MAX_POINTS = CFG.MAX_POINTS || 1000;
    const MAX_HISTORY = CFG.MAX_HISTORY_SIZE || 40;
    const DUNUM_KEY = 'gpsland_visitor_count';
    const LAND_USES = ['agricultural', 'residential', 'commercial', 'industrial', 'investment', 'government', 'mixed', 'other'];
    const STATUSES = ['owned', 'leased', 'under_review', 'disputed', 'reserved'];
    const PRINT_DEFAULTS = {
        paper: 'A4', orientation: 'landscape', basemap: '', title: '', subtitle: '',
        includeTable: true, includeSummary: true, includeMeasurements: true, includeLabels: true, highQuality: true
    };

    // ── Tiny DOM & value helpers ────────────────────────────────────────
    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const rad = d => d * Math.PI / 180;
    const clone = obj => JSON.parse(JSON.stringify(obj));
    const uid = prefix => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function xmlEscape(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    }
    function safeColor(value, fallback) {
        const fb = fallback || '#14B8A6';
        if (typeof value !== 'string') return fb;
        const c = value.trim();
        return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c) ? c : fb;
    }
    const byId = id => document.getElementById(id);
    function normColor(color, fallback) {
        let c = safeColor(color, fallback || '#14B8A6').toLowerCase();
        if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
        return c.slice(0, 7);
    }
    function fmt(value, digits) {
        const n = Number(value);
        if (!isFinite(n)) return '—';
        const d = digits == null ? 2 : digits;
        return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    }
    function fmtInt(value) {
        const n = Number(value);
        if (!isFinite(n)) return '—';
        return Math.round(n).toLocaleString('en-US');
    }
    function compactNum(value, digits) {
        const n = Number(value);
        if (!isFinite(n)) return '—';
        const d = digits == null ? 2 : digits;
        return String(Number(n.toFixed(d)));
    }
    function debounce(fn, wait) {
        let timer = null;
        const wrapped = function () {
            const args = arguments, ctx = this;
            clearTimeout(timer);
            timer = setTimeout(() => fn.apply(ctx, args), wait);
        };
        wrapped.cancel = () => clearTimeout(timer);
        wrapped.flush = function () { clearTimeout(timer); };
        return wrapped;
    }
    function normalizeDigits(text) {
        return String(text == null ? '' : text)
            .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
            .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0))
            .replace(/[\u066B\u060C]/g, c => c === '\u066B' ? '.' : ',')
            .replace(/\u066C/g, '')
            .replace(/[\u2212\u2013\u2014]/g, '-')
            .replace(/\u00A0/g, ' ');
    }
    function hexToRgba(hex, alpha) {
        const c = normColor(hex, '#0d9488').replace('#', '');
        const r = parseInt(c.slice(0, 2), 16) || 0;
        const g = parseInt(c.slice(2, 4), 16) || 0;
        const b = parseInt(c.slice(4, 6), 16) || 0;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    // ── Geodesic helpers ────────────────────────────────────────────────
    function haversine(a, b) {
        const lat1 = rad(a[0]), lat2 = rad(b[0]);
        const dLat = lat2 - lat1, dLng = rad(b[1] - a[1]);
        const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
    }
    function ringArea(coords) {
        if (!coords || coords.length < 3) return 0;
        let area = 0;
        const n = coords.length;
        for (let i = 0; i < n; i++) {
            const p1 = coords[i], p2 = coords[(i + 1) % n];
            area += rad(p2[1] - p1[1]) * (2 + Math.sin(rad(p1[0])) + Math.sin(rad(p2[0])));
        }
        return Math.abs(area * R * R / 2);
    }
    function polylineLength(coords, closed) {
        if (!coords || coords.length < 2) return 0;
        let total = 0;
        for (let i = 1; i < coords.length; i++) total += haversine(coords[i - 1], coords[i]);
        if (closed && coords.length > 2) total += haversine(coords[coords.length - 1], coords[0]);
        return total;
    }
    function polygonCentroid(coords) {
        const n = coords ? coords.length : 0;
        if (!n) return { lat: 0, lng: 0 };
        const mean = () => ({
            lat: coords.reduce((s, p) => s + p[0], 0) / n,
            lng: coords.reduce((s, p) => s + p[1], 0) / n
        });
        if (n < 3) return mean();
        const meanLat = coords.reduce((s, p) => s + p[0], 0) / n;
        const k = Math.cos(rad(meanLat));
        let a = 0, cx = 0, cy = 0;
        for (let i = 0; i < n; i++) {
            const x1 = coords[i][1] * k, y1 = coords[i][0];
            const j = (i + 1) % n;
            const x2 = coords[j][1] * k, y2 = coords[j][0];
            const f = x1 * y2 - x2 * y1;
            a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
        }
        if (Math.abs(a) < 1e-14) return mean();
        return { lat: cy / (3 * a), lng: cx / (3 * a) / k };
    }
    function midpoint(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
    function polylineMidpoint(coords) {
        const total = polylineLength(coords, false);
        if (!coords.length) return [0, 0];
        if (total <= 0) return coords[0].slice();
        const target = total / 2;
        let acc = 0;
        for (let i = 1; i < coords.length; i++) {
            const seg = haversine(coords[i - 1], coords[i]);
            if (acc + seg >= target) {
                const t = seg > 0 ? (target - acc) / seg : 0.5;
                return [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
                        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t];
            }
            acc += seg;
        }
        return coords[coords.length - 1].slice();
    }
    function normalizeCoords(raw, closed) {
        const out = [];
        if (!Array.isArray(raw)) return out;
        for (const item of raw) {
            let lat, lng;
            if (Array.isArray(item)) { lat = Number(item[0]); lng = Number(item[1]); }
            else if (item && typeof item === 'object') {
                if (item.lat != null) { lat = Number(item.lat); lng = Number(item.lng != null ? item.lng : item.lon); }
                else if (item.easting != null) { lat = Number(item.lat); lng = Number(item.lng); }
            }
            if (!isFinite(lat) || !isFinite(lng)) continue;
            if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
            out.push([lat, lng]);
        }
        if (closed && out.length > 1) {
            const a = out[0], b = out[out.length - 1];
            if (Math.abs(a[0] - b[0]) < 1e-10 && Math.abs(a[1] - b[1]) < 1e-10) out.pop();
        }
        return out;
    }

    const I18N = { ar: {}, en: {} };
    I18N.ar = {
        brandName: 'مِساحة', brandSub: 'استوديو الأراضي والإحداثيات',
        projectName: 'اسم المشروع', searchPlaceholder: 'ابحث عن مكان أو إحداثيات…', search: 'بحث',
        saved: 'محفوظ', saving: 'جاري الحفظ…', saveErrorStatus: 'تعذر الحفظ',
        undoTitle: 'تراجع (Ctrl+Z)', redoTitle: 'إعادة (Ctrl+Y)',
        importTitle: 'استيراد ملفات', import: 'استيراد', export: 'تصدير',
        exportGeoDesc: 'ملف خرائط متوافق مع برامج GIS', exportKmlDesc: 'Google Earth وبرامج المساحة',
        exportCsvDesc: 'جدول إحداثيات ومساحات لإكسل', exportJsonTitle: 'نسخة احتياطية (JSON)',
        exportJsonDesc: 'مشروع كامل قابل للاستيراد لاحقًا',
        helpTitle: 'المساعدة والاختصارات', printTitle: 'طباعة المخطط والتقرير (Ctrl+P)', print: 'طباعة',
        toggleSidebar: 'إظهار / إخفاء لوحة العمل', sidebarAria: 'لوحة العمل', workspace: 'مساحة العمل',
        landManagement: 'إدارة الأراضي', hidePanel: 'إخفاء اللوحة', inspectorAria: 'تفاصيل الأرض',
        selectedLand: 'الأرض المحددة', close: 'إغلاق', mapAria: 'خريطة تفاعلية',
        tilesWarning: 'تعذر تحميل بعض بلاطات الخريطة. يمكنك متابعة العمل والرسم، وستظهر الخريطة عند عودة الاتصال.',
        dropTitle: 'أفلت الملفات لاستيرادها', dropDesc: 'JSON • GeoJSON • KML • CSV',
        tabLands: 'الأراضي', tabCoords: 'الإحداثيات', tabLayers: 'الطبقات',
        statLands: 'عدد الأراضي', statTotalArea: 'إجمالي المساحة', statPerimeter: 'إجمالي المحيط',
        dunum: 'دونم', meter: 'م', m2: 'م²', km: 'كم', hectare: 'هكتار',
        myLands: 'أراضي المشروع', addLand: 'إضافة أرض', landSearchPlaceholder: 'تصفية حسب الاسم أو المالك أو الرمز…',
        autosaveNote: 'يتم حفظ المشروع تلقائيًا على هذا الجهاز',
        coordInputTitle: 'إدخال الإحداثيات', coordInputDesc: 'اختر النظام، ثم الصق النقاط لرسم أرض أو خط مباشرة على الخريطة.',
        utmZone: 'منطقة UTM', hemisphere: 'نصف الكرة', north: 'شمالي (N)', south: 'جنوبي (S)',
        plotPolygon: 'رسم الأرض', plotLine: 'رسم خط', plotLineTitle: 'رسم مسار مفتوح من نفس النقاط',
        loadSample: 'تحميل نموذج', clear: 'مسح',
        coordHint: 'يمكنك أيضًا الرسم مباشرة على الخريطة بأداة «رسم أرض»، ثم الضغط على Enter لإنهاء الرسم.',
        basemapTitle: 'نوع الخريطة', overlaysTitle: 'عناصر العرض', showLabels: 'أسماء الأراضي والمساحات',
        showMeasurements: 'أطوال أضلاع الأرض المحددة', showVertices: 'نقاط التحكم (الرؤوس)',
        elementsTitle: 'العناصر المرسومة', shortcutsTitle: 'اختصارات سريعة',
        toolSelect: 'تحديد', toolPolygon: 'رسم أرض', toolLine: 'رسم خط', toolMeasure: 'قياس مسافة', toolPin: 'علامة',
        finish: 'إنهاء', cancel: 'إلغاء', fitAll: 'عرض الكل',
        toolSelectTitle: 'تحديد وتحريك (V)', toolPolygonTitle: 'رسم أرض / مضلع (P)', toolLineTitle: 'رسم خط (L)',
        toolMeasureTitle: 'قياس مسافة (M)', toolPinTitle: 'إضافة علامة (K)', fitAllTitle: 'عرض جميع العناصر (F)',
        locate: 'موقعي', locateTitle: 'موقعي الحالي', fullscreen: 'ملء الشاشة', removeLastPoint: 'حذف آخر نقطة (Backspace)',
        zoomIn: 'تكبير', zoomOut: 'تصغير', scale: 'مقياس الرسم', toolbarAria: 'أدوات الخريطة',
        clearTitle: 'مسح البيانات', clearDesc: 'يمكنك التراجع عن أي مسح باستخدام Ctrl+Z.',
        clearElements: 'مسح الخطوط والعلامات', clearAll: 'مسح جميع الأراضي',
        areaDunum: 'المساحة (دونم)', areaM2: 'المساحة (م²)', perimeterM: 'المحيط (م)', vertices: 'عدد الرؤوس',
        landData: 'بيانات الأرض', landName: 'اسم الأرض', owner: 'المالك / المستثمر', ownerPlaceholder: 'اسم المالك أو الجهة',
        landCode: 'رمز الأرض', landUse: 'الاستخدام', landStatus: 'حالة الحيازة', landColor: 'اللون',
        fillOpacity: 'شفافية التعبئة', notes: 'ملاحظات', notesPlaceholder: 'أي تفاصيل إضافية عن الأرض…',
        lockGeometry: 'قفل الشكل (منع تعديل الرؤوس)', lockedHint: 'الشكل مقفل — افتح القفل لتعديل الرؤوس على الخريطة.',
        centroidTitle: 'مركز الأرض والإحداثيات', latitude: 'خط العرض', longitude: 'خط الطول',
        utmEasting: 'Easting', utmNorthing: 'Northing', edgeLengths: 'أطوال الأضلاع',
        printLand: 'طباعة الأرض', exportLand: 'تصدير', duplicate: 'تكرار', copyCoords: 'نسخ الإحداثيات',
        deleteLand: 'حذف الأرض', focusLand: 'تركيز على الأرض', loading: 'جاري المعالجة…',
        use_agricultural: 'زراعي', use_residential: 'سكني', use_commercial: 'تجاري', use_industrial: 'صناعي',
        use_investment: 'استثماري', use_government: 'حكومي', use_mixed: 'مختلط', use_other: 'أخرى',
        status_owned: 'ملك', status_leased: 'إيجار', status_under_review: 'قيد المراجعة',
        status_disputed: 'متنازع عليه', status_reserved: 'محجوز',
        formatHelpUtm: '<b>UTM</b> — أدخل كل نقطة في سطر بالصيغة <code>Easting, Northing</code><br>مثال: <code>500123.45, 3867890.12</code> — المنطقة المحددة حاليًا: <b>{zone}{hemi}</b>',
        formatHelpLatLon: '<b>Lat / Lon</b> — أدخل كل نقطة في سطر بالصيغة <code>Latitude, Longitude</code><br>مثال: <code>36.191234, 44.009876</code>',
        formatHelpDms: '<b>DMS</b> — درجات ودقائق وثوانٍ مع الاتجاه N/S و E/W<br>مثال: <code>36°11′27.4″N 43°58′12.3″E</code>',
        placeholderUtm: '500123.45, 3867890.12\n500256.10, 3867990.80\n500310.00, 3867740.35',
        placeholderLatLon: '36.191234, 44.009876\n36.192000, 44.011200\n36.190500, 44.012500',
        placeholderDms: '36°11′27.4″N 43°58′12.3″E\n36°11′31.2″N 43°58′16.0″E\n36°11′25.8″N 43°58′18.5″E',
        searchCoordsResult: 'الانتقال إلى الإحداثيات', searchCoordsSub: 'خط العرض {lat}، خط الطول {lng}',
        searchParcelMeta: 'أرض • {area} دونم', searchNoResults: 'لم يتم العثور على نتائج',
        searchError: 'تعذر الاتصال بخدمة البحث', searchNetworkHint: 'تحقق من الاتصال بالإنترنت أو ابحث بإحداثيات.',
        searchParcelGroup: 'من أراضي المشروع', searchPlacesGroup: 'أماكن على الخريطة', searchCoordsGroup: 'إحداثيات',
        welcomeToast: 'جاهز! ارسم أرضًا على الخريطة أو الصق إحداثياتك للبدء.',
        savedToast: 'تم حفظ المشروع على هذا الجهاز', saveErrorToast: 'تعذر حفظ المشروع — قد تكون مساحة التخزين ممتلئة',
        defaultParcelName: 'أرض', importedParcelName: 'أرض مستوردة', unnamedParcel: 'أرض بدون اسم',
        copySuffix: '{name} (نسخة)', noOwner: 'بدون مالك', noCode: 'بدون رمز', visibleCount: '{n} ظاهرة',
        filterNoResults: 'لا توجد أراضي مطابقة للبحث', filterNoResultsDesc: 'جرّب كلمة بحث أخرى أو امسح التصفية.',
        emptyLandsTitle: 'ابدأ بتخطيط أرضك الأولى', emptyLandsDesc: 'ارسم حدود الأرض مباشرة على الخريطة، أو الصق إحداثيات UTM / Lat-Lon / DMS لإنشائها فورًا.',
        emptyDraw: 'رسم أرض على الخريطة', emptyCoords: 'إدخال إحداثيات',
        defaultLineName: 'خط', defaultMeasureName: 'قياس', defaultPinName: 'علامة',
        elementLineMeta: '{len} م • {n} نقاط', elementPinMeta: '{lat}، {lng}',
        elementsEmpty: 'لا توجد خطوط أو علامات بعد. استخدم أدوات الشريط لإضافتها.',
        parcelCreated: 'تم إنشاء الأرض «{name}» — {area} دونم', lineCreated: 'تم رسم الخط — الطول {len} م',
        measureCreated: 'تم إنشاء القياس — الطول {len} م', pinAdded: 'تمت إضافة العلامة', pinRenamed: 'تم تعديل اسم العلامة',
        draftPolygonTitle: 'رسم أرض جديدة',
        draftPolygonHint: 'انقر على الخريطة لإضافة الرؤوس، ثم انقر نقرًا مزدوجًا أو اضغط Enter للإنهاء. انقر على أول رأس لإغلاق الشكل.',
        draftLineTitle: 'رسم خط', draftLineHint: 'انقر لإضافة نقاط الخط، ثم انقر نقرًا مزدوجًا أو اضغط Enter للإنهاء.',
        draftMeasureTitle: 'قياس مسافة', draftMeasureHint: 'انقر لتحديد نقاط القياس، ثم انقر نقرًا مزدوجًا أو اضغط Enter للإنهاء.',
        draftPinTitle: 'إضافة علامة', draftPinHint: 'انقر على الموقع المطلوب على الخريطة لإضافة علامة. اضغط Esc أو «إنهاء» للعودة إلى أداة التحديد.',
        drawStatPoints: 'النقاط', drawStatPerimeter: 'المحيط', drawStatArea: 'المساحة', drawStatLength: 'الطول', drawStatLast: 'آخر ضلع',
        draftTooFewPolygon: 'أضف 3 نقاط على الأقل لإنشاء أرض', draftTooFewLine: 'أضف نقطتين على الأقل لإنشاء خط',
        draftZeroArea: 'المساحة صفرية — أضف نقاطًا مختلفة', draftMaxPoints: 'بلغت الحد الأقصى للنقاط ({max})',
        vertexAdded: 'تمت إضافة رأس جديد', vertexRemoved: 'تم حذف الرأس', vertexLocked: 'الشكل مقفل — افتح القفل لتعديل الرؤوس',
        parcelDeleted: 'تم حذف الأرض — يمكنك التراجع بـ Ctrl+Z', parcelDuplicated: 'تم تكرار الأرض',
        deletedUndo: 'تم الحذف — يمكنك التراجع بـ Ctrl+Z', elementsCleared: 'تم مسح الخطوط والعلامات',
        allCleared: 'تم مسح جميع العناصر — يمكنك التراجع بـ Ctrl+Z', nothingToClear: 'لا توجد عناصر لمسحها',
        coordsPlottedParcel: 'تم رسم الأرض من {n} نقطة — {area} دونم', coordsPlottedLine: 'تم رسم الخط من {n} نقطة — {len} م',
        coordsNoValid: 'لم يتم العثور على إحداثيات صالحة. تحقق من التنسيق.',
        coordsIgnored: 'تم تجاهل {n} سطرًا غير صالح', coordsNeedMorePolygon: 'رسم الأرض يتطلب 3 نقاط على الأقل (المتاح: {n})',
        coordsNeedMoreLine: 'رسم الخط يتطلب نقطتين على الأقل', sampleLoaded: 'تم تحميل نموذج الإحداثيات',
        copiedCoords: 'تم نسخ الإحداثيات', copyFailed: 'تعذر النسخ إلى الحافظة',
        exported: 'تم تصدير الملف: {name}', exportEmpty: 'لا توجد بيانات للتصدير',
        importedSummary: 'تم الاستيراد: {parcels} أرض، {lines} خط، {pins} علامة',
        importEmpty: 'لم يتم العثور على عناصر قابلة للاستيراد في الملف', importFailed: 'تعذر قراءة الملف: {error}',
        importTooLarge: 'الملف كبير جدًا (الحد {max} م.ب)', importFilesReady: '{n} ملف جاهز للاستيراد',
        importFilesReadyOne: 'ملف واحد جاهز للاستيراد', importDropzoneTitle: 'اسحب الملفات هنا أو انقر للاختيار',
        importDropzoneDesc: 'JSON • GeoJSON • KML • CSV — بحد أقصى {max} م.ب لكل ملف', importModeTitle: 'طريقة الاستيراد',
        importMerge: 'دمج مع المشروع الحالي', importMergeDesc: 'إضافة العناصر المستوردة دون حذف الموجود.',
        importReplace: 'استبدال المشروع الحالي', importReplaceDesc: 'حذف الأراضي والخطوط والعلامات الحالية أولًا (يمكن التراجع).',
        importConfirm: 'بدء الاستيراد', importNoFiles: 'لم يتم اختيار ملفات بعد',
        importTitleModal: 'استيراد الملفات', importSubtitleModal: 'ادمج البيانات مع المشروع الحالي أو استبدله بالكامل.',
        confirmTitle: 'تأكيد', confirm: 'تأكيد', save: 'حفظ', delete: 'حذف', ok: 'حسنًا',
        deleteParcelTitle: 'حذف الأرض؟', deleteParcelMsg: 'سيتم حذف «{name}» وجميع نقاطها. يمكنك التراجع باستخدام Ctrl+Z.',
        clearElementsTitle: 'مسح الخطوط والعلامات؟', clearElementsMsg: 'سيتم حذف {n} عنصرًا مرسومًا. يمكنك التراجع باستخدام Ctrl+Z.',
        clearAllTitle: 'مسح جميع الأراضي؟', clearAllMsg: 'سيتم حذف جميع الأراضي ({parcels}) والخطوط ({lines}) والعلامات ({pins}). يمكنك التراجع باستخدام Ctrl+Z.',
        promptRenamePinTitle: 'إعادة تسمية العلامة', promptPinName: 'اسم العلامة',
        ctxDetails: 'فتح التفاصيل', ctxFocus: 'تركيز على العنصر', ctxDuplicate: 'تكرار', ctxCopyCoords: 'نسخ الإحداثيات',
        ctxPrint: 'طباعة الأرض', ctxRename: 'إعادة تسمية', ctxDelete: 'حذف',
        printModalTitle: 'طباعة المخطط والتقرير', printModalSubtitle: 'اختر النطاق والمحتوى ثم اطبع التقرير أو صدّره بصيغة PDF أو PNG.',
        printScope: 'نطاق التقرير', scopeSelected: 'الأرض المحددة', scopeAll: 'جميع العناصر', scopeView: 'نطاق العرض الحالي',
        printPaper: 'حجم الورق', printOrientation: 'الاتجاه', orientLandscape: 'أفقي', orientPortrait: 'عمودي',
        printBasemap: 'خلفية الخريطة', printOptions: 'خيارات المحتوى', optTable: 'جدول الإحداثيات',
        optSummary: 'ملخص المساحات', optMeasurements: 'أطوال الأضلاع والمسافات', optLabels: 'أسماء الأراضي والمساحات',
        optHQ: 'جودة طباعة عالية (300 DPI)', printTitleField: 'عنوان التقرير', printSubtitleField: 'العنوان الفرعي',
        printProjectField: 'اسم المشروع', printNote: 'يتم تضمين الشعار وتاريخ التقرير ومقياس الرسم وشمال الخريطة تلقائيًا، وتُضاف صفحات تكملة لجدول الإحداثيات عند الحاجة.',
        printPreview: 'معاينة الصفحة', renderingPreview: 'جاري تجهيز المعاينة…', previewError: 'تعذر إنشاء المعاينة',
        printNow: 'طباعة', downloadPdf: 'PDF', downloadPng: 'PNG', printMeta: '{paper} {orient} • {dpi} DPI',
        printPageLabel: 'صفحة {page} من {total}', printPagesCount: '{n} صفحات',
        reportTitle: 'تقرير مساحي للأراضي', reportSub: 'مخطط حدودي مع المساحات والإحداثيات',
        printNothing: 'لا توجد عناصر لطباعتها', printWorking: 'جاري التجهيز…', pdfDone: 'تم إنشاء ملف PDF', pngDone: 'تم إنشاء صورة PNG',
        pdfDoneMulti: 'تم إنشاء ملف PDF ({n} صفحات)', pngDoneMulti: 'تم إنشاء {n} صور PNG (صورة لكل صفحة)',
        helpTitleModal: 'دليل الاستخدام والاختصارات', helpSubtitleModal: 'كل ما تحتاجه لإدارة أراضيك ورسمها وطباعتها من مكان واحد.',
        helpCardDrawTitle: 'الرسم على الخريطة', helpCardDrawText: 'اختر «رسم أرض» ثم انقر لتحديد الرؤوس. أنهِ الرسم بالنقر المزدوج أو Enter أو بالضغط على أول رأس. استخدم Backspace لحذف آخر نقطة.',
        helpCardEditTitle: 'تعديل الرؤوس', helpCardEditText: 'حدّد أي أرض واسحب الرؤوس المرقّمة، أو انقر على علامة + بين الرأسين لإضافة رأس جديد. انقر نقرًا مزدوجًا على رأس لحذفه.',
        helpCardCoordsTitle: 'الإحداثيات', helpCardCoordsText: 'الصق إحداثيات UTM أو Lat/Lon أو DMS في تبويب «الإحداثيات» ثم اختر «رسم الأرض» أو «رسم خط».',
        helpCardPrintTitle: 'الطباعة والتصدير', helpCardPrintText: 'اطبع تقريرًا كاملًا مع الخريطة والمساحات وجدول الإحداثيات؛ يتكيّف الجدول تلقائيًا مع عدد النقاط وتُضاف صفحات تكملة عند الحاجة، ثم صدّره بصيغة PDF أو PNG أو أرسله مباشرة إلى الطابعة.',
        helpStepsTitle: 'خطوات سريعة', helpStep1: 'ارسم أرضًا بأداة المضلع أو الصق إحداثياتها.',
        helpStep2: 'عدّل الاسم والمالك واللون من لوحة التفاصيل.', helpStep3: 'أضف خطوط القياس والعلامات من شريط الأدوات.',
        helpStep4: 'صدّر نسخة احتياطية أو اطبع التقرير النهائي.', helpShortcutsTitle: 'اختصارات لوحة المفاتيح',
        helpAboutTitle: 'عن التطبيق', helpAboutText: 'مِساحة v3.0 — استوديو أراضٍ وإحداثيات يعمل بالكامل في المتصفح دون الحاجة إلى مفتاح API. بياناتك محفوظة محليًا على جهازك.',
        helpCredit: 'المبرمج: عمر ناجح — omarnajh@gmail.com', helpVisits: 'عدد الزيارات على هذا الجهاز: {n}',
        helpOpenPage: 'فتح صفحة المساعدة الكاملة', helpVersion: 'الإصدار',
        shortcutUndo: 'تراجع', shortcutRedo: 'إعادة', shortcutPrint: 'طباعة', shortcutSave: 'حفظ', shortcutDelete: 'حذف المحدد',
        locateUnsupported: 'خدمة تحديد الموقع غير مدعومة في هذا المتصفح', locateDenied: 'تم رفض الوصول إلى الموقع الحالي',
        locateFailed: 'تعذر تحديد موقعك الحالي', locateDone: 'تم الانتقال إلى موقعك الحالي',
        fullscreenUnsupported: 'وضع ملء الشاشة غير مدعوم في هذا المتصفح',
        noElements: 'لا توجد عناصر لعرضها بعد', addedPinAt: 'تمت إضافة العلامة عند الموقع المحدد',
        knownShortcutHelp: 'Enter إنهاء • Esc إلغاء • Backspace حذف آخر نقطة',
        defaultProjectName: 'مشروع إدارة الأراضي', vertexUnit: 'رأس', hideElement: 'إخفاء على الخريطة', showElement: 'إظهار على الخريطة',
        edge_n: 'الضلع {n}', exportFailed: 'تعذر تصدير الملف', promptLineName: 'اسم الخط',
        printFailed: 'تعذر تجهيز الطباعة', pdfUnavailable: 'مكتبة PDF غير متاحة — تحقق من الاتصال',
        pdfFailed: 'تعذر إنشاء ملف PDF', pngFailed: 'تعذر إنشاء صورة PNG', exitFullscreen: 'إنهاء ملء الشاشة',
    };
    I18N.en = {
        brandName: 'Misaaha', brandSub: 'Land & GIS Studio',
        projectName: 'Project name', searchPlaceholder: 'Search a place or coordinates…', search: 'Search',
        saved: 'Saved', saving: 'Saving…', saveErrorStatus: 'Save failed',
        undoTitle: 'Undo (Ctrl+Z)', redoTitle: 'Redo (Ctrl+Y)',
        importTitle: 'Import files', import: 'Import', export: 'Export',
        exportGeoDesc: 'GIS-ready mapping file', exportKmlDesc: 'Google Earth & surveying tools',
        exportCsvDesc: 'Coordinate & area table for Excel', exportJsonTitle: 'Backup (JSON)',
        exportJsonDesc: 'Full project you can re-import later',
        helpTitle: 'Help & shortcuts', printTitle: 'Print plan & report (Ctrl+P)', print: 'Print',
        toggleSidebar: 'Show / hide workspace panel', sidebarAria: 'Workspace panel', workspace: 'Workspace',
        landManagement: 'Land Management', hidePanel: 'Hide panel', inspectorAria: 'Land details',
        selectedLand: 'Selected land', close: 'Close', mapAria: 'Interactive map',
        tilesWarning: 'Some map tiles could not be loaded. You can keep working and drawing; the map will appear when the connection returns.',
        dropTitle: 'Drop files to import', dropDesc: 'JSON • GeoJSON • KML • CSV',
        tabLands: 'Lands', tabCoords: 'Coordinates', tabLayers: 'Layers',
        statLands: 'Parcels', statTotalArea: 'Total area', statPerimeter: 'Total perimeter',
        dunum: 'dunum', meter: 'm', m2: 'm²', km: 'km', hectare: 'ha',
        myLands: 'Project lands', addLand: 'Add land', landSearchPlaceholder: 'Filter by name, owner or code…',
        autosaveNote: 'Your project is saved automatically on this device',
        coordInputTitle: 'Coordinate input', coordInputDesc: 'Choose the system, paste your points, then plot a land or line directly on the map.',
        utmZone: 'UTM zone', hemisphere: 'Hemisphere', north: 'North (N)', south: 'South (S)',
        plotPolygon: 'Plot land', plotLine: 'Plot line', plotLineTitle: 'Draw an open path from the same points',
        loadSample: 'Load sample', clear: 'Clear',
        coordHint: 'You can also draw directly on the map with the “Draw land” tool, then press Enter to finish.',
        basemapTitle: 'Map style', overlaysTitle: 'Map overlays', showLabels: 'Land names & areas',
        showMeasurements: 'Selected land edge lengths', showVertices: 'Control points (vertices)',
        elementsTitle: 'Drawn features', shortcutsTitle: 'Quick shortcuts',
        toolSelect: 'Select', toolPolygon: 'Draw land', toolLine: 'Draw line', toolMeasure: 'Measure', toolPin: 'Pin',
        finish: 'Finish', cancel: 'Cancel', fitAll: 'Fit all',
        toolSelectTitle: 'Select & pan (V)', toolPolygonTitle: 'Draw land / polygon (P)', toolLineTitle: 'Draw line (L)',
        toolMeasureTitle: 'Measure distance (M)', toolPinTitle: 'Add pin (K)', fitAllTitle: 'Fit all features (F)',
        locate: 'My location', locateTitle: 'My current location', fullscreen: 'Fullscreen', removeLastPoint: 'Remove last point (Backspace)',
        zoomIn: 'Zoom in', zoomOut: 'Zoom out', scale: 'Map scale', toolbarAria: 'Map tools',
        clearTitle: 'Clear data', clearDesc: 'You can undo any clear action with Ctrl+Z.',
        clearElements: 'Clear lines & pins', clearAll: 'Clear all lands',
        areaDunum: 'Area (dunum)', areaM2: 'Area (m²)', perimeterM: 'Perimeter (m)', vertices: 'Vertices',
        landData: 'Land details', landName: 'Land name', owner: 'Owner / investor', ownerPlaceholder: 'Owner or entity name',
        landCode: 'Land code', landUse: 'Land use', landStatus: 'Tenure status', landColor: 'Color',
        fillOpacity: 'Fill opacity', notes: 'Notes', notesPlaceholder: 'Any additional details about this land…',
        lockGeometry: 'Lock shape (block vertex editing)', lockedHint: 'Shape is locked — unlock it to edit vertices on the map.',
        centroidTitle: 'Centroid & coordinates', latitude: 'Latitude', longitude: 'Longitude',
        utmEasting: 'Easting', utmNorthing: 'Northing', edgeLengths: 'Edge lengths',
        printLand: 'Print land', exportLand: 'Export', duplicate: 'Duplicate', copyCoords: 'Copy coordinates',
        deleteLand: 'Delete land', focusLand: 'Zoom to land', loading: 'Working…',
        use_agricultural: 'Agricultural', use_residential: 'Residential', use_commercial: 'Commercial', use_industrial: 'Industrial',
        use_investment: 'Investment', use_government: 'Government', use_mixed: 'Mixed use', use_other: 'Other',
        status_owned: 'Owned', status_leased: 'Leased', status_under_review: 'Under review',
        status_disputed: 'Disputed', status_reserved: 'Reserved',
        formatHelpUtm: '<b>UTM</b> — enter one point per line as <code>Easting, Northing</code><br>Example: <code>500123.45, 3867890.12</code> — current zone: <b>{zone}{hemi}</b>',
        formatHelpLatLon: '<b>Lat / Lon</b> — enter one point per line as <code>Latitude, Longitude</code><br>Example: <code>36.191234, 44.009876</code>',
        formatHelpDms: '<b>DMS</b> — degrees, minutes and seconds with N/S and E/W<br>Example: <code>36°11′27.4″N 43°58′12.3″E</code>',
        placeholderUtm: '500123.45, 3867890.12\n500256.10, 3867990.80\n500310.00, 3867740.35',
        placeholderLatLon: '36.191234, 44.009876\n36.192000, 44.011200\n36.190500, 44.012500',
        placeholderDms: '36°11′27.4″N 43°58′12.3″E\n36°11′31.2″N 43°58′16.0″E\n36°11′25.8″N 43°58′18.5″E',
        searchCoordsResult: 'Go to coordinates', searchCoordsSub: 'Lat {lat}, Lng {lng}',
        searchParcelMeta: 'Land • {area} dunum', searchNoResults: 'No results found',
        searchError: 'Could not reach the search service', searchNetworkHint: 'Check your internet connection or search by coordinates.',
        searchParcelGroup: 'Project lands', searchPlacesGroup: 'Places on the map', searchCoordsGroup: 'Coordinates',
        welcomeToast: 'Ready! Draw a land on the map or paste coordinates to begin.',
        savedToast: 'Project saved on this device', saveErrorToast: 'Could not save the project — storage may be full',
        defaultParcelName: 'Land', importedParcelName: 'Imported land', unnamedParcel: 'Unnamed land',
        copySuffix: '{name} (copy)', noOwner: 'No owner', noCode: 'No code', visibleCount: '{n} visible',
        filterNoResults: 'No lands match your search', filterNoResultsDesc: 'Try another keyword or clear the filter.',
        emptyLandsTitle: 'Start mapping your first land', emptyLandsDesc: 'Draw the boundary directly on the map, or paste UTM / Lat-Lon / DMS coordinates to create it instantly.',
        emptyDraw: 'Draw land on map', emptyCoords: 'Enter coordinates',
        defaultLineName: 'Line', defaultMeasureName: 'Measure', defaultPinName: 'Pin',
        elementLineMeta: '{len} m • {n} pts', elementPinMeta: '{lat}, {lng}',
        elementsEmpty: 'No lines or pins yet. Use the toolbar to add them.',
        parcelCreated: 'Land “{name}” created — {area} dunum', lineCreated: 'Line drawn — length {len} m',
        measureCreated: 'Measurement created — length {len} m', pinAdded: 'Pin added', pinRenamed: 'Pin renamed',
        draftPolygonTitle: 'Draw new land',
        draftPolygonHint: 'Click the map to add vertices, then double-click or press Enter to finish. Click the first vertex to close the shape.',
        draftLineTitle: 'Draw line', draftLineHint: 'Click to add line points, then double-click or press Enter to finish.',
        draftMeasureTitle: 'Measure distance', draftMeasureHint: 'Click to place measurement points, then double-click or press Enter to finish.',
        draftPinTitle: 'Add pin', draftPinHint: 'Click the desired location on the map to add a pin. Press Esc or “Finish” to return to Select.',
        drawStatPoints: 'Points', drawStatPerimeter: 'Perimeter', drawStatArea: 'Area', drawStatLength: 'Length', drawStatLast: 'Last edge',
        draftTooFewPolygon: 'Add at least 3 points to create a land', draftTooFewLine: 'Add at least 2 points to draw a line',
        draftZeroArea: 'Area is zero — add distinct points', draftMaxPoints: 'Maximum number of points reached ({max})',
        vertexAdded: 'New vertex added', vertexRemoved: 'Vertex removed', vertexLocked: 'Shape is locked — unlock it to edit vertices',
        parcelDeleted: 'Land deleted — undo with Ctrl+Z', parcelDuplicated: 'Land duplicated',
        deletedUndo: 'Deleted — undo with Ctrl+Z', elementsCleared: 'Lines and pins cleared',
        allCleared: 'All features cleared — undo with Ctrl+Z', nothingToClear: 'Nothing to clear',
        coordsPlottedParcel: 'Land plotted from {n} points — {area} dunum', coordsPlottedLine: 'Line plotted from {n} points — {len} m',
        coordsNoValid: 'No valid coordinates found. Check the format.',
        coordsIgnored: '{n} invalid line(s) ignored', coordsNeedMorePolygon: 'Plotting a land needs at least 3 points (available: {n})',
        coordsNeedMoreLine: 'Plotting a line needs at least 2 points', sampleLoaded: 'Sample coordinates loaded',
        copiedCoords: 'Coordinates copied', copyFailed: 'Could not copy to clipboard',
        exported: 'File exported: {name}', exportEmpty: 'No data to export',
        importedSummary: 'Imported: {parcels} lands, {lines} lines, {pins} pins',
        importEmpty: 'No importable features were found in the file', importFailed: 'Could not read file: {error}',
        importTooLarge: 'File is too large (limit {max} MB)', importFilesReady: '{n} files ready to import',
        importFilesReadyOne: '1 file ready to import', importDropzoneTitle: 'Drag files here or click to choose',
        importDropzoneDesc: 'JSON • GeoJSON • KML • CSV — up to {max} MB per file', importModeTitle: 'Import mode',
        importMerge: 'Merge with current project', importMergeDesc: 'Add imported features without removing existing ones.',
        importReplace: 'Replace current project', importReplaceDesc: 'Remove current lands, lines and pins first (undoable).',
        importConfirm: 'Start import', importNoFiles: 'No files selected yet',
        importTitleModal: 'Import files', importSubtitleModal: 'Merge data into the current project or replace it completely.',
        confirmTitle: 'Confirm', confirm: 'Confirm', save: 'Save', delete: 'Delete', ok: 'OK',
        deleteParcelTitle: 'Delete land?', deleteParcelMsg: '“{name}” and all its points will be deleted. You can undo with Ctrl+Z.',
        clearElementsTitle: 'Clear lines & pins?', clearElementsMsg: '{n} drawn features will be deleted. You can undo with Ctrl+Z.',
        clearAllTitle: 'Clear all lands?', clearAllMsg: 'All lands ({parcels}), lines ({lines}) and pins ({pins}) will be deleted. You can undo with Ctrl+Z.',
        promptRenamePinTitle: 'Rename pin', promptPinName: 'Pin name',
        ctxDetails: 'Open details', ctxFocus: 'Zoom to feature', ctxDuplicate: 'Duplicate', ctxCopyCoords: 'Copy coordinates',
        ctxPrint: 'Print land', ctxRename: 'Rename', ctxDelete: 'Delete',
        printModalTitle: 'Print plan & report', printModalSubtitle: 'Choose the scope and content, then print the report or export it as PDF or PNG.',
        printScope: 'Report scope', scopeSelected: 'Selected land', scopeAll: 'All features', scopeView: 'Current map view',
        printPaper: 'Paper size', printOrientation: 'Orientation', orientLandscape: 'Landscape', orientPortrait: 'Portrait',
        printBasemap: 'Map background', printOptions: 'Content options', optTable: 'Coordinate schedule',
        optSummary: 'Area summary', optMeasurements: 'Edge lengths & distances', optLabels: 'Land names & areas',
        optHQ: 'High print quality (300 DPI)', printTitleField: 'Report title', printSubtitleField: 'Subtitle',
        printProjectField: 'Project name', printNote: 'Logo, report date, scale bar and north arrow are included automatically; continuation pages are added when the coordinate schedule needs more room.',
        printPreview: 'Page preview', renderingPreview: 'Preparing preview…', previewError: 'Could not render preview',
        printNow: 'Print', downloadPdf: 'PDF', downloadPng: 'PNG', printMeta: '{paper} {orient} • {dpi} DPI',
        printPageLabel: 'Page {page} of {total}', printPagesCount: '{n} pages',
        reportTitle: 'Land Survey Report', reportSub: 'Boundary plan with areas and coordinates',
        printNothing: 'Nothing to print', printWorking: 'Preparing…', pdfDone: 'PDF file created', pngDone: 'PNG image created',
        pdfDoneMulti: 'PDF file created ({n} pages)', pngDoneMulti: 'Created {n} PNG images (one per page)',
        helpTitleModal: 'User guide & shortcuts', helpSubtitleModal: 'Everything you need to manage, draw and print your lands in one place.',
        helpCardDrawTitle: 'Drawing on the map', helpCardDrawText: 'Pick “Draw land” then click to place vertices. Finish by double-clicking, pressing Enter or clicking the first vertex. Use Backspace to remove the last point.',
        helpCardEditTitle: 'Editing vertices', helpCardEditText: 'Select any land and drag the numbered vertices, or click the + handle between two vertices to insert a new one. Double-click a vertex to delete it.',
        helpCardCoordsTitle: 'Coordinates', helpCardCoordsText: 'Paste UTM, Lat/Lon or DMS coordinates in the “Coordinates” tab, then choose “Plot land” or “Plot line”.',
        helpCardPrintTitle: 'Printing & export', helpCardPrintText: 'Print a complete report with map, areas and coordinate schedule; the table adapts to the number of points and continuation pages are added when needed. Export as PDF or PNG, or send it directly to your printer.',
        helpStepsTitle: 'Quick steps', helpStep1: 'Draw a land with the polygon tool or paste its coordinates.',
        helpStep2: 'Edit name, owner and colour from the details panel.', helpStep3: 'Add measurement lines and pins from the toolbar.',
        helpStep4: 'Export a backup or print the final report.', helpShortcutsTitle: 'Keyboard shortcuts',
        helpAboutTitle: 'About', helpAboutText: 'Misaaha v3.0 — a browser-based land & GIS studio that needs no API key. Your data is stored locally on your device.',
        helpCredit: 'Developer: Omar Najh — omarnajh@gmail.com', helpVisits: 'Visits on this device: {n}',
        helpOpenPage: 'Open full help page', helpVersion: 'Version',
        shortcutUndo: 'Undo', shortcutRedo: 'Redo', shortcutPrint: 'Print', shortcutSave: 'Save', shortcutDelete: 'Delete selected',
        locateUnsupported: 'Geolocation is not supported by this browser', locateDenied: 'Access to your location was denied',
        locateFailed: 'Could not determine your current location', locateDone: 'Moved to your current location',
        fullscreenUnsupported: 'Fullscreen mode is not supported by this browser',
        noElements: 'No features to show yet', addedPinAt: 'Pin added at the selected location',
        knownShortcutHelp: 'Enter finish • Esc cancel • Backspace remove last point',
        defaultProjectName: 'Land Management Project', vertexUnit: 'pts', hideElement: 'Hide on map', showElement: 'Show on map',
        edge_n: 'Edge {n}', exportFailed: 'Could not export the file', promptLineName: 'Line name',
        printFailed: 'Could not prepare printing', pdfUnavailable: 'PDF library unavailable — check your connection',
        pdfFailed: 'Could not create PDF file', pngFailed: 'Could not create PNG image', exitFullscreen: 'Exit fullscreen',
    };

    // ── Smart tile layer ────────────────────────────────────────────────
    // Esri servers return a flat grey "Map data not yet available" image (HTTP
    // 200) for zooms that have no imagery at a location. This layer detects
    // those placeholder tiles and swaps in the matching quadrant of the parent
    // tile from a lower zoom, so zooming in never turns the map grey.
    const tileProbe = { canvas: null };
    function tileUrlFromTemplate(template, subs, z, x, y) {
        const n = Math.pow(2, z);
        const wx = ((x % n) + n) % n;
        let s = '';
        if (subs && subs.length) s = subs[Math.abs(wx + y) % subs.length];
        return template.replace('{s}', s).replace('{z}', z).replace('{x}', wx).replace('{y}', y);
    }
    function isPlaceholderTileImage(img) {
        try {
            if (!tileProbe.canvas) {
                tileProbe.canvas = document.createElement('canvas');
                tileProbe.canvas.width = 64;
                tileProbe.canvas.height = 64;
            }
            const g = tileProbe.canvas.getContext('2d', { willReadFrequently: true });
            g.clearRect(0, 0, 64, 64);
            g.drawImage(img, 0, 0, 64, 64);
            const data = g.getImageData(0, 0, 64, 64).data;
            let grey = 0, count = 0, sum = 0, sumSq = 0;
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] < 10) continue; // transparent overlay tile — valid
                const r = data[i], gg = data[i + 1], b = data[i + 2];
                count++;
                if (Math.abs(r - 204) <= 10 && Math.abs(gg - 204) <= 10 && Math.abs(b - 204) <= 10) grey++;
                const lum = 0.299 * r + 0.587 * gg + 0.114 * b;
                sum += lum; sumSq += lum * lum;
            }
            if (!count) return false;
            const mean = sum / count;
            const std = Math.sqrt(Math.max(0, sumSq / count - mean * mean));
            return (grey / count) >= 0.55 && std < 18;
        } catch (err) {
            return false; // tainted canvas or decode issue — behave like a normal tile
        }
    }
    const fallbackParentCache = new Map();
    function loadFallbackParent(url) {
        if (fallbackParentCache.has(url)) return fallbackParentCache.get(url);
        const p = new Promise(resolve => {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.decoding = 'async';
            let done = false;
            const fin = ok => { if (done) return; done = true; resolve(ok ? im : null); };
            im.onload = () => fin(true);
            im.onerror = () => fin(false);
            setTimeout(() => fin(false), 15000);
            im.src = url;
        });
        if (fallbackParentCache.size > 260) fallbackParentCache.delete(fallbackParentCache.keys().next().value);
        fallbackParentCache.set(url, p);
        return p;
    }
    let SmartTileLayerClass = null;
    function getSmartTileLayerClass() {
        if (SmartTileLayerClass) return SmartTileLayerClass;
        SmartTileLayerClass = L.TileLayer.extend({
            createTile(coords, done) {
                const tile = document.createElement('img');
                tile.alt = '';
                const co = this.options.crossOrigin;
                if (co || co === '') tile.crossOrigin = co === true ? '' : co;
                const template = this.options.urlTemplate || '';
                const subs = this.options.subdomains || [];
                let settled = false;
                const finish = (err, finalTile) => {
                    if (settled) return;
                    settled = true;
                    done(err || null, finalTile || tile);
                };
                const applyParentTile = () => {
                    let pz = coords.z - 1, px = Math.floor(coords.x / 2), py = Math.floor(coords.y / 2), depth = 1;
                    const step = async () => {
                        if (pz < 2 || depth > 6) { finish(null, tile); return; }
                        const parent = await loadFallbackParent(tileUrlFromTemplate(template, subs, pz, px, py));
                        if (!parent) { finish(new Error('Tile fallback failed'), tile); return; }
                        let parentPlaceholder = false;
                        try { parentPlaceholder = isPlaceholderTileImage(parent); } catch (err) { parentPlaceholder = false; }
                        if (!parentPlaceholder) {
                            try {
                                const scale = Math.pow(2, depth);
                                const sub = 256 / scale;
                                const cv = document.createElement('canvas');
                                cv.width = 256; cv.height = 256;
                                const c2 = cv.getContext('2d');
                                c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
                                const n = Math.pow(2, coords.z);
                                const wx = ((coords.x % n) + n) % n;
                                c2.drawImage(parent, (wx % scale) * sub, (coords.y % scale) * sub, sub, sub, 0, 0, 256, 256);
                                const dataUrl = cv.toDataURL('image/png');
                                tile.onload = () => finish(null, tile);
                                tile.onerror = () => finish(new Error('Tile fallback error'), tile);
                                tile.src = dataUrl;
                                return;
                            } catch (err) { /* keep the original tile below */ }
                        }
                        // Parent is also a placeholder — climb one more level.
                        pz--; px = Math.floor(px / 2); py = Math.floor(py / 2); depth++;
                        step();
                    };
                    step().catch(() => finish(null, tile));
                };
                tile.onload = () => {
                    if (settled) return;
                    try {
                        if (coords.z > 2 && isPlaceholderTileImage(tile)) {
                            tile.onload = null; tile.onerror = null;
                            applyParentTile();
                            return;
                        }
                    } catch (err) { /* ignore */ }
                    finish(null, tile);
                };
                tile.onerror = () => finish(new Error('Tile load error'), tile);
                tile.src = tileUrlFromTemplate(template, subs, coords.z, coords.x, coords.y);
                return tile;
            }
        });
        return SmartTileLayerClass;
    }
    function createTileLayer(url, options, useSmart) {
        if (useSmart && L.TileLayer && L.TileLayer.extend) {
            return new (getSmartTileLayerClass())(url, Object.assign({}, options, { urlTemplate: url }));
        }
        return L.tileLayer(url, options);
    }

    class MisaahaApp {
        constructor() {
            this.lang = 'ar';
            this.tool = 'select';
            this.selectedId = null;
            this.history = [];
            this.future = [];
            this.committed = null;
            this.editBaseline = null;
            this.projectBaseline = null;
            this.draft = null;
            this.draftGhost = null;
            this.draftTempLine = null;
            this.draftTempClose = null;
            this.pendingFiles = [];
            this.modal = null;
            this.contextMenuEl = null;
            this.searchAbort = null;
            this.searchData = [];
            this.searchPin = null;
            this.printCanvas = null;
            this.printCanvases = [];
            this.printPending = false;
            this.printSeq = 0;
            this.printReady = null;
            this.printTimer = null;
            this.printBusy = false;
            this.lastCursor = null;
            this.cursorRaf = null;
            this.insets = { left: 0, right: 0 };
            this.saveTimer = null;
            this.saveShowStatus = true;
            this.saveFailed = false;
            this.tileErrors = 0;
            this.tileLoads = 0;
            this.utmCache = new Map();
            this.vertexDragBefore = null;
            this.parcelCounter = 0;
            this.visitorCount = null;
            this.wasDrawer = null;
            this.mapViewChanged = false;
            this.layerRefs = { parcels: new Map(), lines: new Map(), pins: new Map() };
            this.utmFormatTried = false;
            this.init();
        }

        t(key, vars) {
            const dict = I18N[this.lang] || I18N.ar;
            let str = dict[key];
            if (str == null) str = I18N.ar[key];
            if (str == null) str = key;
            if (vars) {
                str = String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
            }
            return str;
        }

        // ── State & persistence ─────────────────────────────────────────
        defaultSettings() {
            return {
                coordSystem: 'utm', utmZone: CFG.UTM_ZONE || 38, utmHemisphere: CFG.UTM_HEMISPHERE || 'N',
                language: 'ar', basemap: CFG.DEFAULT_BASEMAP || 'hybrid',
                showLabels: true, showMeasurements: true, showVertices: true
            };
        }
        defaultState() {
            return {
                projectName: 'مشروع إدارة الأراضي',
                parcels: [], lines: [], pins: [],
                settings: this.defaultSettings(),
                print: Object.assign({}, PRINT_DEFAULTS),
                mapView: null
            };
        }
        loadState() {
            const def = this.defaultState();
            let stored = null;
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) stored = JSON.parse(raw);
            } catch (err) {
                console.warn('Could not read saved project:', err);
                stored = null;
            }
            if (!stored || typeof stored !== 'object') {
                this.state = def;
                this.ui = { sidebarOpen: window.innerWidth > 760 };
                return;
            }
            const st = {
                projectName: typeof stored.projectName === 'string' && stored.projectName.trim() ? stored.projectName.slice(0, 70) : def.projectName,
                parcels: [], lines: [], pins: [],
                settings: def.settings,
                print: Object.assign({}, PRINT_DEFAULTS),
                mapView: this.cleanMapView(stored.mapView) || this.cleanMapView(stored.view)
            };
            const ss = stored.settings && typeof stored.settings === 'object' ? stored.settings : {};
            Object.assign(st.settings, {
                coordSystem: ['utm', 'latlon', 'dms'].includes(ss.coordSystem) ? ss.coordSystem : 'utm',
                utmZone: clamp(parseInt(ss.utmZone, 10) || CFG.UTM_ZONE || 38, 1, 60),
                utmHemisphere: ss.utmHemisphere === 'S' ? 'S' : 'N',
                language: ss.language === 'en' ? 'en' : 'ar',
                basemap: (CFG.BASEMAPS && CFG.BASEMAPS[ss.basemap]) ? ss.basemap : (CFG.DEFAULT_BASEMAP || 'hybrid'),
                showLabels: ss.showLabels !== false,
                showMeasurements: ss.showMeasurements !== false,
                showVertices: ss.showVertices !== false
            });
            const pp = stored.print && typeof stored.print === 'object' ? stored.print : {};
            if (pp.paper && CFG.PAPER_SIZES && CFG.PAPER_SIZES[pp.paper]) st.print.paper = pp.paper;
            if (pp.orientation === 'portrait' || pp.orientation === 'landscape') st.print.orientation = pp.orientation;
            if (pp.basemap && CFG.BASEMAPS && CFG.BASEMAPS[pp.basemap]) st.print.basemap = pp.basemap;
            if (typeof pp.title === 'string') st.print.title = pp.title.slice(0, 90);
            if (typeof pp.subtitle === 'string') st.print.subtitle = pp.subtitle.slice(0, 140);
            ['includeTable', 'includeSummary', 'includeMeasurements', 'includeLabels', 'highQuality'].forEach(k => {
                if (typeof pp[k] === 'boolean') st.print[k] = pp[k];
            });
            const seenP = new Set(), seenL = new Set(), seenPin = new Set();
            (Array.isArray(stored.parcels) ? stored.parcels : []).forEach(p => {
                const n = this.normalizeStoredParcel(p, seenP);
                if (n) st.parcels.push(n);
            });
            (Array.isArray(stored.lines) ? stored.lines : []).forEach(l => {
                const n = this.normalizeStoredLine(l, seenL);
                if (n) st.lines.push(n);
            });
            (Array.isArray(stored.pins) ? stored.pins : []).forEach(p => {
                const n = this.normalizeStoredPin(p, seenPin);
                if (n) st.pins.push(n);
            });
            this.state = st;
            this.ui = { sidebarOpen: stored.ui && typeof stored.ui.sidebarOpen === 'boolean' ? stored.ui.sidebarOpen : window.innerWidth > 760 };
        }
        cleanMapView(view) {
            if (!view || !isFinite(Number(view.lat)) || !isFinite(Number(view.lng)) || !isFinite(Number(view.zoom))) return null;
            const lat = clamp(Number(view.lat), -85, 85), lng = clamp(Number(view.lng), -180, 180);
            const zoom = clamp(Number(view.zoom), 3, CFG.MAX_ZOOM || 21);
            return { lat, lng, zoom };
        }
        normalizeStoredParcel(p, seen) {
            if (!p || typeof p !== 'object') return null;
            const coords = normalizeCoords(p.coords, true);
            if (coords.length < 3) return null;
            let id = typeof p.id === 'string' && p.id ? p.id : uid('p');
            while (seen.has(id)) id = uid('p');
            seen.add(id);
            const now = new Date().toISOString();
            return {
                id,
                name: this.str(p.name, 80) || `${I18N.ar.defaultParcelName} ${seen.size}`,
                owner: this.str(p.owner, 80) || '',
                code: this.str(p.code, 24) || this.makeCode(seen.size),
                landUse: LAND_USES.includes(p.landUse) ? p.landUse : 'agricultural',
                status: STATUSES.includes(p.status) ? p.status : 'owned',
                color: normColor(p.color, PALETTE[(seen.size - 1) % PALETTE.length]),
                opacity: clamp(isFinite(Number(p.opacity)) ? Number(p.opacity) : (CFG.DEFAULT_OPACITY || 0.28), 0.05, 0.75),
                notes: this.str(p.notes, 600) || '',
                locked: !!p.locked,
                visible: p.visible !== false,
                coords,
                createdAt: p.createdAt || now, updatedAt: p.updatedAt || now
            };
        }
        normalizeStoredLine(l, seen) {
            if (!l || typeof l !== 'object') return null;
            const coords = normalizeCoords(l.coords, false);
            if (coords.length < 2) return null;
            const kind = l.kind === 'measure' ? 'measure' : 'line';
            let id = typeof l.id === 'string' && l.id ? l.id : uid('l');
            while (seen.has(id)) id = uid('l');
            seen.add(id);
            return {
                id, kind,
                name: this.str(l.name, 80) || '',
                autoName: l.autoName !== false && !this.str(l.name, 80),
                color: normColor(l.color, kind === 'measure' ? (CFG.DEFAULT_MEASURE_COLOR || '#F59E0B') : (CFG.DEFAULT_LINE_COLOR || '#38BDF8')),
                visible: l.visible !== false,
                coords,
                createdAt: l.createdAt || new Date().toISOString()
            };
        }
        normalizeStoredPin(p, seen) {
            if (!p || typeof p !== 'object') return null;
            const lat = Number(p.lat), lng = Number(p.lng);
            if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
            let id = typeof p.id === 'string' && p.id ? p.id : uid('k');
            while (seen.has(id)) id = uid('k');
            seen.add(id);
            return {
                id, name: this.str(p.name, 80) || '',
                lat, lng, color: normColor(p.color, CFG.DEFAULT_PIN_COLOR || '#F43F5E'),
                visible: p.visible !== false,
                createdAt: p.createdAt || new Date().toISOString()
            };
        }
        str(v, max) {
            return typeof v === 'string' ? v.trim().slice(0, max || 80) : '';
        }
        makeCode(n) {
            return 'P-' + String(Math.max(1, n)).padStart(3, '0');
        }
        nextCode() {
            const used = new Set(this.state.parcels.map(p => (p.code || '').toUpperCase()));
            let n = this.state.parcels.length + 1;
            let code = this.makeCode(n);
            while (used.has(code.toUpperCase())) { n++; code = this.makeCode(n); }
            return code;
        }
        nextColor() {
            let n = this.state.parcels.length;
            const used = new Set(this.state.parcels.map(p => normColor(p.color)));
            let color = PALETTE[n % PALETTE.length];
            let guard = 0;
            while (used.has(normColor(color)) && guard < PALETTE.length) { n++; guard++; color = PALETTE[n % PALETTE.length]; }
            return normColor(color);
        }
        getMapView() {
            if (this.map) {
                const c = this.map.getCenter();
                return { lat: +c.lat.toFixed(7), lng: +c.lng.toFixed(7), zoom: this.map.getZoom() };
            }
            return this.state.mapView || { lat: CFG.DEFAULT_CENTER.lat, lng: CFG.DEFAULT_CENTER.lng, zoom: CFG.DEFAULT_ZOOM || 15 };
        }
        serializeProject() {
            const mv = this.getMapView();
            this.state.mapView = mv;
            return {
                app: 'Misaaha', version: CFG.VERSION || '3.0.0', savedAt: new Date().toISOString(),
                projectName: this.state.projectName,
                parcels: this.state.parcels, lines: this.state.lines, pins: this.state.pins,
                settings: this.state.settings, print: this.state.print, mapView: mv,
                ui: { sidebarOpen: !!this.ui.sidebarOpen }
            };
        }
        scheduleSave(showStatus) {
            if (CFG.AUTO_SAVE === false) return;
            if (showStatus !== false) this.setSaveStatus('saving');
            this.saveShowStatus = showStatus !== false;
            clearTimeout(this.saveTimer);
            this.saveTimer = setTimeout(() => this.flushSave(), 320);
        }
        flushSave(forceToast) {
            clearTimeout(this.saveTimer);
            this.saveTimer = null;
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(this.serializeProject()));
                this.saveFailed = false;
                this.setSaveStatus('saved');
                if (forceToast) this.toast(this.t('savedToast'), 'success');
                return true;
            } catch (err) {
                console.error('Save failed:', err);
                this.setSaveStatus('error');
                if (!this.saveFailed) {
                    this.saveFailed = true;
                    this.toast(this.t('saveErrorToast'), 'error', 5000);
                }
                return false;
            }
        }
        setSaveStatus(mode) {
            const el = byId('saveStatus'), txt = byId('saveStatusText');
            if (!el || !txt) return;
            el.classList.toggle('saving', mode === 'saving');
            if (mode === 'saving') txt.textContent = this.t('saving');
            else if (mode === 'error') txt.textContent = this.t('saveErrorStatus');
            else txt.textContent = this.t('saved');
        }
        // ── Boot & map setup ────────────────────────────────────────────
        init() {
            this.captureVisitor();
            this.loadState();
            this.lang = this.state.settings.language;
            this.app = byId('app');
            this.workspace = byId('workspace');
            this.mapEl = byId('map');
            this.sidebar = byId('sidebar');
            this.inspector = byId('inspector');
            if (!window.L) {
                this.bootError = 'Map library (Leaflet) could not be loaded. Please check your internet connection and reload.';
                return;
            }
            this.initMap();
            this.initLayers();
            this.populateStaticSelects();
            this.bindEvents();
            this.bindMapEvents();
            this.applyLanguage();
            if (this.drawerMode()) this.ui.sidebarOpen = false;
            this.applyStoredUI();
            this.committed = this.snapshot();
            this.renderAll();
            this.syncMapChrome();
            this.setSaveStatus('saved');
            setTimeout(() => { this.updateScaleBar(); this.syncMapChrome(); this.reconcileDrawerMode(); }, 320);
            setTimeout(() => {
                if (!this.warnedWelcome) { this.warnedWelcome = true; this.toast(this.t('welcomeToast'), 'info', 4400); }
            }, 900);
        }
        captureVisitor() {
            try {
                let c = parseInt(localStorage.getItem(DUNUM_KEY), 10);
                if (!isFinite(c) || c < 0) c = 0;
                c++;
                localStorage.setItem(DUNUM_KEY, String(c));
                this.visitorCount = c;
            } catch (err) { this.visitorCount = null; }
        }
        initMap() {
            const def = CFG.DEFAULT_CENTER || { lat: 34.97997708, lng: 43.36201808 };
            const mv = this.state.mapView || { lat: def.lat, lng: def.lng, zoom: CFG.DEFAULT_ZOOM || 15 };
            this.map = L.map('map', {
                zoomControl: false, attributionControl: false, doubleClickZoom: false,
                minZoom: 3, maxZoom: CFG.MAX_ZOOM || 21, worldCopyJump: true, zoomSnap: 1, wheelPxPerZoomLevel: 90
            });
            this.map.setView([mv.lat, mv.lng], Math.round(mv.zoom), { animate: false });
            const labelsPane = this.map.createPane('labels');
            labelsPane.style.zIndex = '455';
            labelsPane.style.pointerEvents = 'none';
            const handlesPane = this.map.createPane('handles');
            handlesPane.style.zIndex = '660';
            const draftPane = this.map.createPane('draft');
            draftPane.style.zIndex = '680';
            this.basemap = null;
            this.baseLayer = null;
            this.overlayLayer = null;
            this.setBasemap(this.state.settings.basemap || CFG.DEFAULT_BASEMAP || 'hybrid', { save: false });
        }
        initLayers() {
            const mk = () => L.layerGroup().addTo(this.map);
            this.layers = {};
            this.layers.parcels = mk();
            this.layers.lines = mk();
            this.layers.pins = mk();
            this.layers.parcelLabels = mk();
            this.layers.lineLabels = mk();
            this.layers.edgeLabels = mk();
            this.layers.handles = mk();
            this.layers.draft = mk();
            this.layers.draftLabels = mk();
            this.layers.draftGhost = mk();
        }
        bindMapEvents() {
            this.map.on('click', e => this.onMapClick(e));
            this.map.on('dblclick', e => this.onMapDblClick(e));
            this.map.on('mousemove', e => {
                this.lastCursor = e.latlng;
                if (this.cursorRaf) return;
                this.cursorRaf = requestAnimationFrame(() => {
                    this.cursorRaf = null;
                    if (this.lastCursor) this.updateCursorReadout(this.lastCursor);
                });
                if (this.draft && this.draft.points && this.draft.points.length && (this.tool === 'polygon' || this.tool === 'line' || this.tool === 'measure')) {
                    this.updateDraftCursor(e.latlng);
                }
            });
            this.map.on('moveend zoomend', () => {
                this.updateScaleBar();
                this.scheduleSave(false);
            });
            this.map.on('dragstart zoomstart', () => {
                this.closeContextMenu();
                this.closeSearchResults();
            });
            this.map.on('contextmenu', e => { this.closeContextMenu(); });
        }
        drawerMode() {
            return window.matchMedia('(max-width: 1180px)').matches;
        }
        updateDrawerClass() {
            if (!this.app) return;
            const drawer = this.drawerMode();
            const open = drawer && (this.app.classList.contains('sidebar-open') || !!this.selectedId);
            this.app.classList.toggle('drawer-open', open);
        }
        setSidebarOpen(open, persist) {
            if (!this.app) return;
            this.app.classList.toggle('sidebar-open', !!open);
            this.ui.sidebarOpen = !!open;
            this.updateDrawerClass();
            this.syncMapChrome();
            setTimeout(() => this.syncMapChrome(), 280);
            if (persist !== false) this.scheduleSave(false);
        }
        toggleSidebar() {
            const isOpen = this.app.classList.contains('sidebar-open');
            if (!isOpen && this.drawerMode() && this.selectedId) {
                this.deselectParcel();
            }
            this.setSidebarOpen(!isOpen, true);
        }
        reconcileDrawerMode() {
            const drawer = this.drawerMode();
            if (drawer !== this.wasDrawer) {
                this.wasDrawer = drawer;
                if (drawer && this.selectedId) {
                    this.app.classList.remove('sidebar-open');
                    this.ui.sidebarOpen = false;
                }
            }
            this.updateDrawerClass();
            this.syncMapChrome();
        }
        syncMapChrome() {
            if (!this.workspace) return;
            const ws = this.workspace.getBoundingClientRect();
            let left = 0, right = 0;
            const drawer = this.drawerMode();
            if (!drawer && ws.width > 0) {
                const mid = ws.left + ws.width / 2;
                const consider = rect => {
                    if (!rect || rect.width <= 0 || rect.height <= 0) return;
                    if ((rect.left + rect.right) / 2 < mid) left = Math.max(left, rect.right - ws.left);
                    else right = Math.max(right, ws.right - rect.left);
                };
                if (this.app.classList.contains('sidebar-open')) consider(this.sidebar.getBoundingClientRect());
                if (this.selectedId && this.inspector && !this.inspector.hidden) consider(this.inspector.getBoundingClientRect());
            }
            left = Math.max(0, Math.round(left));
            right = Math.max(0, Math.round(right));
            this.insets = { left, right };
            this.workspace.style.setProperty('--map-left-inset', left + 'px');
            this.workspace.style.setProperty('--map-right-inset', right + 'px');
            this.workspace.style.setProperty('--map-center-x', Math.round(left + (ws.width - left - right) / 2) + 'px');
        }
        getFitPadding() {
            const extra = this.drawerMode() ? { left: 0, right: 0 } : this.insets;
            const margin = window.innerWidth < 720 ? 18 : 34;
            return {
                paddingTopLeft: [extra.left + margin, window.innerWidth < 720 ? 78 : 100],
                paddingBottomRight: [extra.right + margin, window.innerWidth < 720 ? 70 : 84]
            };
        }
        // ── Basemaps ────────────────────────────────────────────────────
        basemapThumbUrl(def) {
            const c = CFG.DEFAULT_CENTER || { lat: 34.98, lng: 43.36 };
            const z = 10, n = Math.pow(2, z);
            const x = Math.floor((c.lng + 180) / 360 * n);
            const latRad = rad(c.lat);
            const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n);
            const subs = (def.base.subdomains && def.base.subdomains.length) ? def.base.subdomains : ['a', 'b', 'c'];
            return def.base.url
                .replace('{s}', subs[Math.abs(x + y) % subs.length])
                .replace('{z}', z).replace('{x}', x).replace('{y}', y);
        }
        buildBasemapGrid() {
            const grid = byId('basemapGrid');
            if (!grid) return;
            const bms = CFG.BASEMAPS || {};
            grid.innerHTML = Object.keys(bms).map(key => {
                const def = bms[key];
                const name = this.lang === 'ar' ? (def.nameAr || def.nameEn || key) : (def.nameEn || def.nameAr || key);
                const active = this.state.settings.basemap === key ? ' active' : '';
                const thumb = this.basemapThumbUrl(def);
                return `<button class="basemap-card${active}" type="button" data-basemap="${escapeHtml(key)}" title="${escapeHtml(name)}">
                    <span class="basemap-thumb" style="background-image:url('${escapeHtml(thumb)}')"></span>
                    <span class="basemap-check"><i class="fa-solid fa-check"></i></span>
                    <span class="basemap-name"><i class="fa-solid ${escapeHtml(def.icon || 'fa-layer-group')}"></i>${escapeHtml(name)}</span>
                </button>`;
            }).join('');
        }
        setBasemap(key, opts) {
            const bms = CFG.BASEMAPS || {};
            if (!bms[key]) key = CFG.DEFAULT_BASEMAP || Object.keys(bms)[0];
            const def = bms[key];
            if (!def || !this.map) return;
            if (this.baseLayer) { this.map.removeLayer(this.baseLayer); this.baseLayer = null; }
            if (this.overlayLayer) { this.map.removeLayer(this.overlayLayer); this.overlayLayer = null; }
            const baseOpts = {
                maxZoom: CFG.MAX_ZOOM || 21, maxNativeZoom: def.base.maxNativeZoom || 19,
                attribution: def.base.attribution || '', crossOrigin: true
            };
            if (def.base.subdomains) baseOpts.subdomains = def.base.subdomains;
            this.tileErrors = 0; this.tileLoads = 0;
            this.baseLayer = createTileLayer(def.base.url, baseOpts, true);
            this.baseLayer.on('tileerror', () => this.onTileError());
            this.baseLayer.on('tileload', () => this.onTileLoad());
            this.baseLayer.addTo(this.map);
            if (def.overlay && def.overlay.url) {
                const overlayOpts = {
                    maxZoom: CFG.MAX_ZOOM || 21, maxNativeZoom: def.overlay.maxNativeZoom || 19,
                    attribution: '', crossOrigin: true
                };
                if (def.overlay.subdomains) overlayOpts.subdomains = def.overlay.subdomains;
                this.overlayLayer = createTileLayer(def.overlay.url, overlayOpts, true);
                this.overlayLayer.on('tileerror', () => this.onTileError());
                this.overlayLayer.on('tileload', () => this.onTileLoad());
                this.overlayLayer.addTo(this.map);
            }
            this.basemap = key;
            this.state.settings.basemap = key;
            const offline = byId('mapOfflineBanner');
            if (offline) offline.hidden = true;
            this.updateBasemapActive();
            this.updateCreditText();
            if (!opts || opts.save !== false) {
                this.scheduleSave(false);
                if (this.printCanvas && this.modalType === 'print') this.schedulePrintPreview(200).catch(() => {});
            }
        }
        onTileError() {
            this.tileErrors++;
            this.tileLoads = 0;
            if (this.tileErrors >= 4) {
                const el = byId('mapOfflineBanner');
                if (el) el.hidden = false;
            }
        }
        onTileLoad() {
            this.tileLoads++;
            if (this.tileLoads >= 3) {
                this.tileErrors = 0;
                const el = byId('mapOfflineBanner');
                if (el) el.hidden = true;
            }
        }
        updateBasemapActive() {
            $$('#basemapGrid .basemap-card').forEach(card => {
                card.classList.toggle('active', card.dataset.basemap === this.state.settings.basemap);
            });
        }
        updateCreditText() {
            const el = byId('mapCredit');
            if (!el) return;
            const def = (CFG.BASEMAPS || {})[this.basemap] || {};
            let text = (def.base && def.base.attribution) ? def.base.attribution : 'Leaflet';
            if (def.overlay) text += ' • Labels © Esri';
            el.textContent = text;
        }
        // ── Cursor readout & scale bar ──────────────────────────────────
        updateCursorReadout(latlng) {
            const ll = byId('cursorLatLng'), utmEl = byId('cursorUtm');
            if (ll) ll.textContent = `${fmt(latlng.lat, 6)}, ${fmt(latlng.lng, 6)}`;
            if (utmEl) {
                const s = this.state.settings;
                const p = this.latLngToUtm(latlng.lat, latlng.lng, s.utmZone, s.utmHemisphere);
                utmEl.textContent = p ? `UTM ${s.utmZone}${s.utmHemisphere} · ${fmt(p[0], 2)} , ${fmt(p[1], 2)}` : 'UTM —';
            }
        }
        updateScaleBar() {
            if (!this.map) return;
            const line = byId('scaleLine'), label = byId('scaleLabel');
            if (!line || !label) return;
            const center = this.map.getCenter();
            const mpp = 156543.03392 * Math.cos(rad(center.lat)) / Math.pow(2, this.map.getZoom());
            if (!isFinite(mpp) || mpp <= 0) return;
            const maxPx = window.innerWidth < 720 ? 52 : 108;
            const candidates = [];
            for (let p = -1; p <= 6; p++) for (const m of [1, 2, 5]) candidates.push(m * Math.pow(10, p));
            let chosen = candidates[0];
            for (const m of candidates) {
                if (m / mpp <= maxPx) chosen = m; else break;
            }
            const px = Math.max(24, chosen / mpp);
            line.style.width = Math.round(px) + 'px';
            label.textContent = chosen >= 1000 ? `${compactNum(chosen / 1000, 2)} ${this.t('km')}` : `${compactNum(chosen, 2)} ${this.t('meter')}`;
        }
        // ── Language & static UI ────────────────────────────────────────
        applyLanguage() {
            const lang = this.lang;
            const html = document.documentElement;
            html.setAttribute('lang', lang);
            html.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
            document.title = lang === 'ar' ? 'مِساحة | استوديو الأراضي والإحداثيات' : 'Misaaha | Land & GIS Studio';
            const meta = document.querySelector('meta[name="description"]');
            if (meta) meta.setAttribute('content', lang === 'ar'
                ? 'مِساحة — استوديو احترافي لإدارة الأراضي، رسم المضلعات، تحويل الإحداثيات، حساب المساحات وطباعة التقارير.'
                : 'Misaaha — a professional browser studio for land management, polygon drawing, coordinate conversion, area calculation and report printing.');
            $$('[data-i18n]').forEach(el => { el.textContent = this.t(el.dataset.i18n); });
            $$('[data-i18n-title]').forEach(el => { el.title = this.t(el.dataset.i18nTitle); });
            $$('[data-i18n-placeholder]').forEach(el => { el.placeholder = this.t(el.dataset.i18nPlaceholder); });
            $$('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', this.t(el.dataset.i18nAria)); });
            const lt = byId('langToggle');
            if (lt) {
                lt.textContent = lang === 'ar' ? 'EN' : 'AR';
                lt.title = lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية';
            }
            const ltLabel = byId('searchSpinner');
            if (ltLabel && ltLabel.parentElement) ltLabel.parentElement.setAttribute('aria-busy', 'false');
            this.fillInspectorSelects();
            this.buildBasemapGrid();
            this.updateCoordUI();
            this.updateDrawBanner();
            this.updateCreditText();
            this.setSaveStatus(this.saveFailed ? 'error' : (this.saveTimer ? 'saving' : 'saved'));
        }
        toggleLanguage() {
            const next = this.lang === 'ar' ? 'en' : 'ar';
            this.lang = next;
            this.state.settings.language = next;
            const active = document.activeElement;
            const insideInspector = active && this.inspector && this.inspector.contains(active);
            if (insideInspector) active.blur();
            this.applyLanguage();
            this.renderAll();
            if (this.lastCursor) this.updateCursorReadout(this.lastCursor);
            this.updateScaleBar();
            if (this.draft) this.renderDraft();
            this.scheduleSave(false);
            this.syncMapChrome();
        }
        populateStaticSelects() {
            const sel = byId('utmZoneSelect');
            const defZone = this.state.settings.utmZone || CFG.UTM_ZONE || 38;
            if (sel) {
                let html = '';
                for (let z = 1; z <= 60; z++) html += `<option value="${z}">${z}</option>`;
                sel.innerHTML = html;
                sel.value = String(defZone);
            }
            const hemi = byId('utmHemisphere');
            if (hemi) hemi.value = this.state.settings.utmHemisphere || 'N';
        }
        fillInspectorSelects() {
            const fill = (sel, keys, prefix) => {
                if (!sel) return;
                const prev = sel.value;
                sel.innerHTML = keys.map(k => `<option value="${k}">${escapeHtml(this.t(prefix + k))}</option>`).join('');
                if (prev && keys.includes(prev)) sel.value = prev;
            };
            fill(byId('insUse'), LAND_USES, 'use_');
            fill(byId('insStatus'), STATUSES, 'status_');
        }
        applyStoredUI() {
            const s = this.state.settings;
            const pn = byId('projectName');
            if (pn) pn.value = this.state.projectName;
            this.app.classList.toggle('sidebar-open', !!this.ui.sidebarOpen);
            $$('#coordSystemSeg button').forEach(b => b.classList.toggle('active', b.dataset.system === s.coordSystem));
            const zone = byId('utmZoneSelect'); if (zone) zone.value = String(s.utmZone);
            const hemi = byId('utmHemisphere'); if (hemi) hemi.value = s.utmHemisphere;
            const setChk = (id, val) => { const el = byId(id); if (el) el.checked = !!val; };
            setChk('toggleLabels', s.showLabels);
            setChk('toggleMeasurements', s.showMeasurements);
            setChk('toggleVertices', s.showVertices);
            this.updateCoordUI();
            this.updateDrawerClass();
        }
        updateCoordUI() {
            if (!this.state) return;
            const s = this.state.settings;
            $$('#coordSystemSeg button').forEach(b => {
                const on = b.dataset.system === s.coordSystem;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            const row = byId('utmSettingsRow');
            if (row) row.hidden = s.coordSystem !== 'utm';
            const help = byId('coordFormatHelp');
            const ta = byId('coordinateInput');
            if (s.coordSystem === 'latlon') {
                if (help) help.innerHTML = this.t('formatHelpLatLon');
                if (ta) ta.placeholder = this.t('placeholderLatLon');
            } else if (s.coordSystem === 'dms') {
                if (help) help.innerHTML = this.t('formatHelpDms');
                if (ta) ta.placeholder = this.t('placeholderDms');
            } else {
                if (help) help.innerHTML = this.t('formatHelpUtm', { zone: s.utmZone, hemi: s.utmHemisphere });
                if (ta) ta.placeholder = this.t('placeholderUtm');
            }
        }
        // ── Toasts, modals & context menu ───────────────────────────────
        toast(message, type, duration) {
            const stack = byId('toasts');
            if (!stack) return;
            while (stack.children.length >= 4) stack.removeChild(stack.firstElementChild);
            const kind = type || 'info';
            const icons = { success: 'fa-circle-check', error: 'fa-circle-exclamation', warning: 'fa-triangle-exclamation', info: 'fa-circle-info' };
            const el = document.createElement('div');
            el.className = 'toast ' + kind;
            const icon = document.createElement('i');
            icon.className = 'fa-solid ' + (icons[kind] || icons.info);
            const span = document.createElement('span');
            span.textContent = message;
            el.appendChild(icon); el.appendChild(span);
            stack.appendChild(el);
            setTimeout(() => {
                el.classList.add('leaving');
                setTimeout(() => el.remove(), 280);
            }, duration || CFG.TOAST_DURATION || 3400);
        }
        showLoading(text) {
            const ov = byId('loadingOverlay'), tx = byId('loadingText');
            if (tx) tx.textContent = text || this.t('loading');
            if (ov) ov.hidden = false;
        }
        hideLoading() {
            const ov = byId('loadingOverlay');
            if (ov) ov.hidden = true;
        }
        openModal(html, opts) {
            opts = opts || {};
            this.closeModal();
            const root = byId('modalRoot');
            root.innerHTML = `<div class="modal-overlay" data-modal-overlay>${html}</div>`;
            const overlay = root.firstElementChild;
            this.modal = { el: overlay, type: opts.type || 'generic', onClose: opts.onClose || null };
            this.modalType = this.modal.type;
            if (opts.backdropClose !== false) {
                overlay.addEventListener('mousedown', e => { if (e.target === overlay) this.closeModal(); });
            }
            if (opts.onOpen) opts.onOpen(overlay);
            if (opts.focus !== false) {
                setTimeout(() => {
                    if (!this.modal || this.modal.el !== overlay) return;
                    const auto = overlay.querySelector('[autofocus]') || overlay.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea');
                    if (auto) { try { auto.focus(); } catch (err) { /* ignore */ } }
                }, 30);
            }
            return overlay;
        }
        closeModal() {
            if (!this.modal) return;
            const m = this.modal;
            this.modal = null;
            this.modalType = null;
            const root = byId('modalRoot');
            if (root) root.innerHTML = '';
            if (m.onClose) { try { m.onClose(); } catch (err) { console.error(err); } }
        }
        openConfirm(opts) {
            const danger = !!opts.danger;
            const icon = opts.icon || (danger ? 'fa-triangle-exclamation' : 'fa-circle-question');
            const html = `<div class="modal modal-sm" role="dialog" aria-modal="true">
                <div class="confirm-content">
                    <div class="confirm-icon ${danger ? 'danger' : (opts.iconClass || 'info')}"><i class="fa-solid ${icon}"></i></div>
                    <h3>${escapeHtml(opts.title || this.t('confirmTitle'))}</h3>
                    <p>${escapeHtml(opts.message || '')}</p>
                </div>
                <div class="confirm-actions">
                    <button type="button" class="btn btn-ghost" data-cancel>${escapeHtml(opts.cancelLabel || this.t('cancel'))}</button>
                    <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeHtml(opts.confirmLabel || this.t('confirm'))}</button>
                </div>
            </div>`;
            const overlay = this.openModal(html, { type: 'confirm', focus: false });
            overlay.querySelector('[data-cancel]').addEventListener('click', () => this.closeModal());
            const ok = overlay.querySelector('[data-confirm]');
            ok.addEventListener('click', () => {
                this.closeModal();
                if (opts.onConfirm) opts.onConfirm();
            });
            setTimeout(() => { try { ok.focus(); } catch (err) { /* ignore */ } }, 40);
        }
        openPrompt(opts) {
            const html = `<div class="modal modal-sm" role="dialog" aria-modal="true">
                <div class="modal-head"><div><h3>${escapeHtml(opts.title || '')}</h3></div><button type="button" class="icon-btn subtle" data-cancel><i class="fa-solid fa-xmark"></i></button></div>
                <div class="modal-body">
                    <div class="field"><label for="promptInput">${escapeHtml(opts.label || '')}</label>
                    <input id="promptInput" type="text" maxlength="${opts.maxLength || 80}" value="${escapeHtml(opts.value || '')}" placeholder="${escapeHtml(opts.placeholder || '')}" autocomplete="off"></div>
                </div>
                <div class="modal-foot">
                    <button type="button" class="btn btn-ghost" data-cancel>${escapeHtml(this.t('cancel'))}</button>
                    <button type="button" class="btn btn-primary" data-save>${escapeHtml(opts.saveLabel || this.t('save'))}</button>
                </div>
            </div>`;
            const overlay = this.openModal(html, { type: 'prompt' });
            const input = overlay.querySelector('#promptInput');
            const submit = () => {
                const value = input.value.trim();
                if (!value) { input.focus(); return; }
                this.closeModal();
                if (opts.onSave) opts.onSave(value);
            };
            $$('[data-cancel]', overlay).forEach(b => b.addEventListener('click', () => this.closeModal()));
            overlay.querySelector('[data-save]').addEventListener('click', submit);
            input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
            setTimeout(() => { if (input) { input.focus(); input.select(); } }, 40);
        }
        openContextMenu(x, y, title, items) {
            this.closeContextMenu();
            const el = document.createElement('div');
            el.className = 'context-menu';
            el.setAttribute('role', 'menu');
            let html = title ? `<div class="cm-title">${escapeHtml(title)}</div>` : '';
            items.forEach((item, i) => {
                if (item.sep) { html += '<hr>'; return; }
                html += `<button type="button" role="menuitem" data-cmi="${i}" class="${item.danger ? 'danger' : ''}"><i class="fa-solid ${escapeHtml(item.icon || 'fa-circle')}"></i><span>${escapeHtml(item.label || '')}</span></button>`;
            });
            el.innerHTML = html;
            document.body.appendChild(el);
            const rect = el.getBoundingClientRect();
            const vw = window.innerWidth, vh = window.innerHeight;
            el.style.left = clamp(x, 8, Math.max(8, vw - rect.width - 8)) + 'px';
            el.style.top = clamp(y, 8, Math.max(8, vh - rect.height - 8)) + 'px';
            el.addEventListener('click', e => {
                const btn = e.target.closest('[data-cmi]');
                if (!btn) return;
                const item = items[parseInt(btn.dataset.cmi, 10)];
                this.closeContextMenu();
                if (item && item.action) setTimeout(() => item.action(), 0);
            });
            this.contextMenuEl = el;
            setTimeout(() => {
                if (!this.contextMenuEl) return;
                this._ctxOutside = ev => {
                    if (this.contextMenuEl && !this.contextMenuEl.contains(ev.target)) this.closeContextMenu();
                };
                document.addEventListener('pointerdown', this._ctxOutside, true);
            }, 0);
        }
        closeContextMenu() {
            if (this._ctxOutside) { document.removeEventListener('pointerdown', this._ctxOutside, true); this._ctxOutside = null; }
            if (this.contextMenuEl) { this.contextMenuEl.remove(); this.contextMenuEl = null; }
        }
        // ── Smart search (project + coordinates + Nominatim) ────────────
        initSearch() {
            if (this.searchDebounce) return;
            this.searchSeq = 0;
            this.searchDebounce = debounce(() => {
                const q = byId('globalSearch') ? byId('globalSearch').value.trim() : '';
                if (q) this.runSearch(q); else this.closeSearchResults();
            }, 380);
        }
        tryParseSearchCoords(query) {
            const s = normalizeDigits(query).trim();
            if (!s) return null;
            const sCfg = this.state.settings;
            if (/[NSEWnsew°º′″'"]/.test(s)) {
                const p = this.parseDmsLine(s);
                if (p) return { lat: p[0], lng: p[1], label: this.t('searchCoordsResult'), sub: this.t('searchCoordsSub', { lat: fmt(p[0], 6), lng: fmt(p[1], 6) }) };
                return null;
            }
            const nums = s.match(/[+-]?\d+(?:\.\d+)?/g);
            if (!nums || nums.length !== 2) return null;
            const stripped = s.replace(/[+-]?\d+(?:\.\d+)?/g, '').replace(/[\s,;/|]+/g, '');
            if (stripped.length) return null;
            const a = parseFloat(nums[0]), b = parseFloat(nums[1]);
            if (!isFinite(a) || !isFinite(b)) return null;
            if (a >= -90 && a <= 90 && b >= -180 && b <= 180) {
                return { lat: a, lng: b, label: this.t('searchCoordsResult'), sub: this.t('searchCoordsSub', { lat: fmt(a, 6), lng: fmt(b, 6) }) };
            }
            if (a >= 100000 && a <= 900000 && b >= 0 && b <= 10000000) {
                const ll = this.utmToLatLng(a, b, sCfg.utmZone, sCfg.utmHemisphere);
                if (ll) return { lat: ll[0], lng: ll[1], label: this.t('searchCoordsResult'), sub: this.t('searchCoordsSub', { lat: fmt(ll[0], 6), lng: fmt(ll[1], 6) }) };
            }
            return null;
        }
        searchProjectLands(query) {
            const q = query.toLowerCase();
            const terms = q.split(/\s+/).filter(Boolean);
            const out = [];
            this.state.parcels.forEach(p => {
                const hay = `${p.name || ''} ${p.owner || ''} ${p.code || ''} ${p.landUse || ''} ${p.status || ''}`.toLowerCase();
                if (terms.every(term => hay.includes(term))) {
                    const c = polygonCentroid(p.coords);
                    const area = ringArea(p.coords) / DUNUM;
                    out.push({
                        type: 'parcel', id: p.id, title: p.name || this.t('unnamedParcel'),
                        sub: `${p.code || this.t('noCode')} • ${p.owner || this.t('noOwner')} • ${fmt(area, 3)} ${this.t('dunum')}`,
                        lat: c.lat, lng: c.lng
                    });
                }
            });
            return out.slice(0, 5);
        }
        async runSearch(query) {
            this.initSearch();
            const seq = ++this.searchSeq;
            const box = byId('searchResults'), clearBtn = byId('searchClear');
            if (clearBtn) clearBtn.hidden = false;
            if (!query) { this.closeSearchResults(); return; }
            if (this.searchAbort) { try { this.searchAbort.abort(); } catch (e) { /* ignore */ } this.searchAbort = null; }
            const project = this.searchProjectLands(query);
            const coord = this.tryParseSearchCoords(query);
            if (coord) {
                coord.type = 'coord'; coord.group = this.t('searchCoordsGroup');
                project.forEach(p => { p.group = this.t('searchParcelGroup'); });
                this.searchData = [coord].concat(project);
                this.setSearchLoading(false);
                this.renderSearchResults();
                return;
            }
            project.forEach(p => { p.group = this.t('searchParcelGroup'); });
            const sp = byId('searchSpinner');
            if (project.length) {
                // Show local project matches instantly, while places load in the background.
                this.searchData = project.slice();
                if (sp) sp.hidden = false;
                this.renderSearchResults();
            } else {
                this.setSearchLoading(true);
            }
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            this.searchAbort = ctrl;
            try {
                const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=' + encodeURIComponent(this.lang) + '&q=' + encodeURIComponent(query);
                const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { 'Accept': 'application/json' } });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const data = await res.json();
                if (seq !== this.searchSeq) return;
                const places = (Array.isArray(data) ? data : []).map(item => {
                    const display = String(item.display_name || item.name || '');
                    const first = String(item.name || display.split(',')[0] || '');
                    return {
                        type: 'place', title: first, sub: display,
                        lat: Number(item.lat), lng: Number(item.lon), group: this.t('searchPlacesGroup')
                    };
                }).filter(p => isFinite(p.lat) && isFinite(p.lng));
                this.searchData = project.concat(places);
                this.setSearchLoading(false);
                this.renderSearchResults();
            } catch (err) {
                if (err && err.name === 'AbortError') return;
                if (seq !== this.searchSeq) return;
                console.warn('Search failed:', err);
                this.searchData = project;
                if (project.length) {
                    this.setSearchLoading(false);
                    this.renderSearchResults();
                } else {
                    this.setSearchLoading(false);
                    this.renderSearchResults({ error: true, message: this.t('searchError'), hint: this.t('searchNetworkHint') });
                }
            }
        }
        setSearchLoading(loading) {
            const sp = byId('searchSpinner'), box = byId('searchResults');
            if (sp) sp.hidden = !loading;
            if (loading && box) {
                box.innerHTML = `<div class="search-msg"><i class="fa-solid fa-circle-notch fa-spin"></i> ${escapeHtml(this.t('loading'))}</div>`;
                box.hidden = false;
            }
        }
        renderSearchResults(failure) {
            const box = byId('searchResults');
            if (!box) return;
            if (failure) {
                box.innerHTML = `<div class="search-msg error"><b>${escapeHtml(failure.message)}</b><br>${escapeHtml(failure.hint || '')}</div>`;
                box.hidden = false;
                return;
            }
            const data = this.searchData || [];
            if (!data.length) {
                box.innerHTML = `<div class="search-msg">${escapeHtml(this.t('searchNoResults'))}</div>`;
                box.hidden = false;
                return;
            }
            let html = '', lastGroup = null;
            data.forEach((item, idx) => {
                if (item.group && item.group !== lastGroup) {
                    html += `<div class="search-group">${escapeHtml(item.group)}</div>`;
                    lastGroup = item.group;
                }
                const icon = item.type === 'coord' ? 'fa-location-crosshairs' : (item.type === 'parcel' ? 'fa-vector-square' : 'fa-location-dot');
                html += `<button type="button" data-idx="${idx}">
                    <i class="fa-solid ${icon}"></i>
                    <span><b>${escapeHtml(item.title || '')}</b><small>${escapeHtml(item.sub || '')}</small></span>
                </button>`;
            });
            box.innerHTML = html;
            box.hidden = false;
        }
        closeSearchResults() {
            const box = byId('searchResults'), sp = byId('searchSpinner');
            if (box) box.hidden = true;
            if (sp) sp.hidden = true;
            if (this.searchAbort) { try { this.searchAbort.abort(); } catch (e) { /* ignore */ } this.searchAbort = null; }
            if (this.searchDebounce) this.searchDebounce.cancel();
            this.searchSeq++;
        }
        clearSearch() {
            const inp = byId('globalSearch'), clearBtn = byId('searchClear');
            if (inp) { inp.value = ''; inp.blur(); }
            if (clearBtn) clearBtn.hidden = true;
            this.closeSearchResults();
            this.removeSearchPin();
        }
        removeSearchPin() {
            if (this.searchPin && this.map) { this.map.removeLayer(this.searchPin); this.searchPin = null; }
        }
        placeSearchPin(lat, lng) {
            this.removeSearchPin();
            const icon = L.divIcon({ className: 'search-pin-wrap', html: '<div class="search-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
            this.searchPin = L.marker([lat, lng], { icon, interactive: false, keyboard: false }).addTo(this.map);
        }
        goToSearchResult(item) {
            if (!item) return;
            const box = byId('searchResults');
            if (box) box.hidden = true;
            if (item.type === 'parcel') {
                this.selectParcel(item.id, { focus: true });
                return;
            }
            if (isFinite(item.lat) && isFinite(item.lng)) {
                this.placeSearchPin(item.lat, item.lng);
                this.map.flyTo([item.lat, item.lng], item.type === 'coord' ? 17 : 16, { duration: 0.8 });
            }
        }
        // ── History ─────────────────────────────────────────────────────
        snapshot() {
            return clone({ projectName: this.state.projectName, parcels: this.state.parcels, lines: this.state.lines, pins: this.state.pins });
        }
        applySnapshot(snap) {
            if (!snap) return;
            this.state.projectName = snap.projectName;
            this.state.parcels = clone(snap.parcels || []);
            this.state.lines = clone(snap.lines || []);
            this.state.pins = clone(snap.pins || []);
            const pn = byId('projectName');
            if (pn && document.activeElement !== pn) pn.value = this.state.projectName;
            if (this.selectedId && !this.state.parcels.some(p => p.id === this.selectedId)) this.selectedId = null;
        }
        commitHistory(before) {
            if (!before) { this.committed = this.snapshot(); this.scheduleSave(true); return; }
            const current = this.snapshot();
            if (JSON.stringify(before) === JSON.stringify(current)) {
                this.committed = current;
                this.scheduleSave(true);
                return;
            }
            this.history.push(before);
            if (this.history.length > MAX_HISTORY) this.history.shift();
            this.future = [];
            this.committed = current;
            this.editBaseline = null;
            this.updateUndoRedo();
            this.scheduleSave(true);
        }
        commitEditBaseline() {
            const baseline = this.editBaseline || this.committed;
            this.editBaseline = null;
            if (!baseline) { this.scheduleSave(true); return; }
            const current = this.snapshot();
            if (JSON.stringify(baseline) !== JSON.stringify(current)) {
                this.history.push(baseline);
                if (this.history.length > MAX_HISTORY) this.history.shift();
                this.future = [];
                this.committed = current;
                this.updateUndoRedo();
            }
            this.scheduleSave(true);
        }
        updateUndoRedo() {
            const u = byId('undoBtn'), r = byId('redoBtn');
            if (u) { u.disabled = !this.history.length; u.title = this.t('undoTitle'); }
            if (r) { r.disabled = !this.future.length; r.title = this.t('redoTitle'); }
        }
        undo() {
            if (this.isDrawingTool() && this.draft) { this.undoDraftPoint(); return; }
            if (!this.history.length) return;
            this.closeContextMenu();
            this.future.push(this.snapshot());
            const prev = this.history.pop();
            this.applySnapshot(prev);
            this.committed = this.snapshot();
            this.editBaseline = null;
            if (this.selectedId && !this.state.parcels.some(p => p.id === this.selectedId)) this.selectedId = null;
            this.updateUndoRedo();
            this.renderAll();
            this.scheduleSave(true);
        }
        redo() {
            if (!this.future.length) return;
            this.closeContextMenu();
            this.history.push(this.snapshot());
            if (this.history.length > MAX_HISTORY) this.history.shift();
            const next = this.future.pop();
            this.applySnapshot(next);
            this.committed = this.snapshot();
            this.editBaseline = null;
            if (this.selectedId && !this.state.parcels.some(p => p.id === this.selectedId)) this.selectedId = null;
            this.updateUndoRedo();
            this.renderAll();
            this.scheduleSave(true);
        }
        // ── Rendering ───────────────────────────────────────────────────
        renderAll() {
            this.renderParcels();
            this.renderLines();
            this.renderPins();
            this.renderLandList();
            this.renderElements();
            this.updateStats();
            this.renderInspector(true);
            this.updateUndoRedo();
            this.updateDrawBanner();
            const pn = byId('projectName');
            if (pn && document.activeElement !== pn) pn.value = this.state.projectName;
            this.updateDrawerClass();
            this.syncMapChrome();
        }
        makeParcelTagIcon(parcel, selected) {
            const color = normColor(parcel.color);
            const area = ringArea(parcel.coords) / DUNUM;
            const name = escapeHtml(parcel.name || this.t('unnamedParcel'));
            const lock = parcel.locked ? ' <i class="fa-solid fa-lock" style="font-size:8px;color:#94a3b8"></i>' : '';
            return L.divIcon({
                className: 'parcel-label-icon',
                html: `<div class="parcel-tag${selected ? ' selected' : ''}" style="--tag-color:${color}"><b>${name}${lock}</b><span>${fmt(area, 3)} ${escapeHtml(this.t('dunum'))}</span></div>`,
                iconSize: [0, 0], iconAnchor: [0, 0]
            });
        }
        makeEdgeChipIcon(distance) {
            return L.divIcon({
                className: 'edge-label-icon',
                html: `<div class="edge-label-chip">${fmt(distance, 1)} ${escapeHtml(this.t('meter'))}</div>`,
                iconSize: [0, 0], iconAnchor: [0, 0]
            });
        }
        renderParcels() {
            const layers = this.layers;
            layers.parcels.clearLayers();
            layers.parcelLabels.clearLayers();
            layers.edgeLabels.clearLayers();
            layers.handles.clearLayers();
            this.layerRefs.parcels.clear();
            const s = this.state.settings;
            const selId = this.selectedId;
            this.state.parcels.forEach(parcel => {
                if (!parcel.visible) return;
                if (!parcel.coords || parcel.coords.length < 3) return;
                const selected = parcel.id === selId;
                const color = normColor(parcel.color);
                const poly = L.polygon(parcel.coords, {
                    color, weight: selected ? 3.6 : 2.6, opacity: 1, fillColor: color, fillOpacity: parcel.opacity,
                    lineJoin: 'round', lineCap: 'round', bubblingMouseEvents: false,
                    dashArray: parcel.locked ? '3 7' : null, className: 'parcel-shape' + (selected ? ' is-selected' : '')
                });
                poly.on('click', e => {
                    if (this.tool !== 'select') return;
                    this.closeContextMenu();
                    this.selectParcel(parcel.id);
                });
                poly.on('contextmenu', e => {
                    if (this.tool !== 'select') return;
                    const oe = e.originalEvent;
                    this.selectParcel(parcel.id);
                    this.openParcelContext(parcel.id, oe.clientX, oe.clientY);
                });
                const area = ringArea(parcel.coords) / DUNUM;
                poly.bindTooltip(`${escapeHtml(parcel.name || this.t('unnamedParcel'))} • ${fmt(area, 3)} ${escapeHtml(this.t('dunum'))}`, { sticky: true, className: 'misaaha-tip', direction: 'top', opacity: 1 });
                poly.addTo(layers.parcels);
                const refs = { polygon: poly, labelMarker: null, edgeMarkers: [], handles: [], midMarkers: [] };
                if (s.showLabels) {
                    const cen = polygonCentroid(parcel.coords);
                    const label = L.marker([cen.lat, cen.lng], { icon: this.makeParcelTagIcon(parcel, selected), interactive: false, keyboard: false, pane: 'labels' });
                    label.addTo(layers.parcelLabels);
                    refs.labelMarker = label;
                }
                if (selected) {
                    const coords = parcel.coords;
                    const n = coords.length;
                    if (s.showMeasurements && this.tool === 'select') {
                        for (let i = 0; i < n; i++) {
                            const a = coords[i], b = coords[(i + 1) % n];
                            const marker = L.marker(midpoint(a, b), { icon: this.makeEdgeChipIcon(haversine(a, b)), interactive: false, keyboard: false, pane: 'labels' });
                            marker.addTo(layers.edgeLabels);
                            refs.edgeMarkers.push({ marker, index: i });
                        }
                    }
                    if (s.showVertices && !parcel.locked && this.tool === 'select') {
                        for (let i = 0; i < n; i++) {
                            const m = L.marker(coords[i], {
                                draggable: true, pane: 'handles', keyboard: false, bubblingMouseEvents: false, zIndexOffset: 500,
                                icon: L.divIcon({
                                    className: 'vertex-handle-wrap',
                                    html: `<div class="vertex-handle" style="--handle-color:${color}">${i + 1}</div>`,
                                    iconSize: [24, 24], iconAnchor: [12, 12]
                                })
                            });
                            m.on('dragstart', () => { this.closeContextMenu(); this.vertexDragBefore = this.snapshot(); });
                            m.on('drag', () => {
                                const ll = m.getLatLng();
                                parcel.coords[i] = [ll.lat, ll.lng];
                                parcel.updatedAt = new Date().toISOString();
                                poly.setLatLngs(parcel.coords);
                                this.refreshParcelLiveGeometry(parcel);
                            });
                            m.on('dragend', () => {
                                const before = this.vertexDragBefore;
                                this.vertexDragBefore = null;
                                this.commitHistory(before);
                                this.renderParcels();
                                this.renderInspector(false);
                                this.renderLandList();
                                this.updateStats();
                            });
                            m.on('click', e => { if (e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent); });
                            m.on('dblclick', e => { if (e.originalEvent) { L.DomEvent.stop(e.originalEvent); } this.closeContextMenu(); this.removeVertex(parcel.id, i); });
                            m.on('contextmenu', e => {
                                if (e.originalEvent) { L.DomEvent.stop(e.originalEvent); }
                                this.openParcelContext(parcel.id, e.originalEvent.clientX, e.originalEvent.clientY);
                            });
                            m.addTo(layers.handles);
                            refs.handles.push(m);
                        }
                        for (let i = 0; i < n; i++) {
                            const a = coords[i], b = coords[(i + 1) % n];
                            const mm = L.marker(midpoint(a, b), {
                                pane: 'handles', keyboard: false, bubblingMouseEvents: false, zIndexOffset: 420,
                                icon: L.divIcon({
                                    className: 'mid-handle-wrap',
                                    html: `<div class="mid-handle" style="--handle-color:${color}"></div>`,
                                    iconSize: [14, 14], iconAnchor: [7, 7]
                                })
                            });
                            mm.on('click', e => {
                                if (e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
                                this.insertVertex(parcel.id, i);
                            });
                            mm.on('contextmenu', e => { if (e.originalEvent) { L.DomEvent.stop(e.originalEvent); } this.openParcelContext(parcel.id, e.originalEvent.clientX, e.originalEvent.clientY); });
                            mm.addTo(layers.handles);
                            refs.midMarkers.push(mm);
                        }
                    }
                }
                this.layerRefs.parcels.set(parcel.id, refs);
            });
        }
        refreshParcelLiveGeometry(parcel) {
            const refs = this.layerRefs.parcels.get(parcel.id);
            if (!refs) return;
            const n = parcel.coords.length;
            if (refs.polygon) refs.polygon.setLatLngs(parcel.coords);
            if (refs.labelMarker) {
                const cen = polygonCentroid(parcel.coords);
                refs.labelMarker.setLatLng([cen.lat, cen.lng]);
                refs.labelMarker.setIcon(this.makeParcelTagIcon(parcel, true));
            }
            refs.edgeMarkers.forEach(em => {
                const i = em.index, a = parcel.coords[i], b = parcel.coords[(i + 1) % n];
                if (!a || !b) return;
                em.marker.setLatLng(midpoint(a, b));
                em.marker.setIcon(this.makeEdgeChipIcon(haversine(a, b)));
            });
            refs.midMarkers.forEach((m, i) => {
                const a = parcel.coords[i], b = parcel.coords[(i + 1) % n];
                if (a && b) m.setLatLng(midpoint(a, b));
            });
            this.updateInspectorMetrics(parcel);
        }
        refreshParcelStyle(parcel) {
            const refs = this.layerRefs.parcels.get(parcel.id);
            if (!refs) return;
            const color = normColor(parcel.color);
            const selected = parcel.id === this.selectedId;
            if (refs.polygon) refs.polygon.setStyle({ color, fillColor: color, fillOpacity: parcel.opacity, weight: selected ? 3.6 : 2.6, dashArray: parcel.locked ? '3 7' : null });
            if (refs.labelMarker) {
                refs.labelMarker.setIcon(this.makeParcelTagIcon(parcel, selected));
                const cen = polygonCentroid(parcel.coords);
                refs.labelMarker.setLatLng([cen.lat, cen.lng]);
            }
            refs.handles.forEach(m => {
                const el = m.getElement() && m.getElement().querySelector('.vertex-handle');
                if (el) el.style.setProperty('--handle-color', color);
            });
            refs.midMarkers.forEach(m => {
                const el = m.getElement() && m.getElement().querySelector('.mid-handle');
                if (el) el.style.setProperty('--handle-color', color);
            });
        }
        renderLines() {
            const layers = this.layers;
            layers.lines.clearLayers();
            layers.lineLabels.clearLayers();
            this.layerRefs.lines.clear();
            const s = this.state.settings;
            this.state.lines.forEach(line => {
                if (!line.visible || !line.coords || line.coords.length < 2) return;
                const isMeasure = line.kind === 'measure';
                const color = normColor(line.color, isMeasure ? (CFG.DEFAULT_MEASURE_COLOR || '#F59E0B') : (CFG.DEFAULT_LINE_COLOR || '#38BDF8'));
                const total = polylineLength(line.coords, false);
                L.polyline(line.coords, { color: '#ffffff', weight: 7, opacity: 0.65, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(layers.lines);
                const main = L.polyline(line.coords, {
                    color, weight: isMeasure ? 3.6 : 3.4, opacity: 1, dashArray: isMeasure ? '9 8' : null,
                    lineCap: 'round', lineJoin: 'round', bubblingMouseEvents: false
                });
                const openLineMenu = e => {
                    if (this.tool !== 'select') return;
                    const oe = e.originalEvent;
                    if (oe) { L.DomEvent.stop(oe); }
                    this.openLineContext(line.id, oe ? oe.clientX : (e.containerPoint.x || 0), oe ? oe.clientY : 0);
                };
                main.on('click', openLineMenu);
                main.on('contextmenu', openLineMenu);
                main.bindTooltip(`${escapeHtml(this.displayLineName(line))} • ${fmt(total, 1)} ${escapeHtml(this.t('meter'))}`, { sticky: true, className: 'misaaha-tip', direction: 'top', opacity: 1 });
                main.addTo(layers.lines);
                const refs = { main };
                this.layerRefs.lines.set(line.id, refs);
                if (s.showMeasurements) {
                    const mid = polylineMidpoint(line.coords);
                    const chip = L.marker(mid, {
                        icon: L.divIcon({
                            className: 'line-label-icon',
                            html: `<div class="line-label-chip${isMeasure ? ' measure' : ''}">${fmt(total, 1)} ${escapeHtml(this.t('meter'))}</div>`,
                            iconSize: [0, 0], iconAnchor: [0, 0]
                        }),
                        interactive: false, keyboard: false, pane: 'labels'
                    });
                    chip.addTo(layers.lineLabels);
                    if (isMeasure && line.coords.length > 2 && line.coords.length <= 24) {
                        for (let i = 1; i < line.coords.length; i++) {
                            const a = line.coords[i - 1], b = line.coords[i];
                            const d = haversine(a, b);
                            const seg = L.marker(midpoint(a, b), {
                                icon: L.divIcon({
                                    className: 'line-label-icon',
                                    html: `<div class="line-label-chip edge">${fmt(d, 1)} ${escapeHtml(this.t('meter'))}</div>`,
                                    iconSize: [0, 0], iconAnchor: [0, 0]
                                }),
                                interactive: false, keyboard: false, pane: 'labels'
                            });
                            seg.addTo(layers.lineLabels);
                        }
                    }
                }
            });
        }
        renderPins() {
            const layers = this.layers;
            layers.pins.clearLayers();
            this.layerRefs.pins.clear();
            this.state.pins.forEach(pin => {
                if (!pin.visible) return;
                const color = normColor(pin.color, CFG.DEFAULT_PIN_COLOR || '#F43F5E');
                const marker = L.marker([pin.lat, pin.lng], {
                    bubblingMouseEvents: false, keyboard: false, zIndexOffset: 300,
                    icon: L.divIcon({
                        className: 'pin-marker-wrap',
                        html: `<div class="pin-marker" style="--pin-color:${color}"><i class="fa-solid fa-location-dot"></i></div>`,
                        iconSize: [34, 40], iconAnchor: [17, 38]
                    })
                });
                const openMenu = e => {
                    if (this.tool !== 'select') return;
                    const oe = e.originalEvent;
                    if (oe) { L.DomEvent.stop(oe); }
                    this.openPinContext(pin.id, oe ? oe.clientX : 0, oe ? oe.clientY : 0);
                };
                marker.on('click', openMenu);
                marker.on('contextmenu', openMenu);
                marker.bindTooltip(escapeHtml(this.displayPinName(pin)) + `<br><span style="direction:ltr;display:inline-block">${fmt(pin.lat, 6)}, ${fmt(pin.lng, 6)}</span>`, { className: 'misaaha-tip', direction: 'top', offset: [0, -34], opacity: 1 });
                marker.addTo(layers.pins);
                this.layerRefs.pins.set(pin.id, { marker });
            });
        }
        displayLineName(line) {
            if (line.name) return line.name;
            const kind = line.kind === 'measure' ? 'defaultMeasureName' : 'defaultLineName';
            const idx = Math.max(0, this.state.lines.indexOf(line));
            return `${this.t(kind)} ${idx + 1}`;
        }
        displayPinName(pin) {
            if (pin.name) return pin.name;
            const idx = Math.max(0, this.state.pins.indexOf(pin));
            return `${this.t('defaultPinName')} ${idx + 1}`;
        }
        // ── Lists & summary ─────────────────────────────────────────────
        updateStats() {
            const parcels = this.state.parcels;
            let totalM2 = 0, totalPer = 0, visible = 0;
            parcels.forEach(p => {
                totalM2 += ringArea(p.coords);
                totalPer += polylineLength(p.coords, true);
                if (p.visible) visible++;
            });
            const setTxt = (id, v) => { const el = byId(id); if (el) el.textContent = v; };
            setTxt('statLandCount', String(parcels.length));
            setTxt('statLandSub', parcels.length ? this.t('visibleCount', { n: visible }) : '—');
            setTxt('statTotalArea', fmt(totalM2 / DUNUM, totalM2 / DUNUM >= 100 ? 1 : 2));
            setTxt('statTotalPerimeter', fmt(totalPer, totalPer >= 1000 ? 0 : 1));
            setTxt('landsCountBadge', String(parcels.length));
        }
        landFiltered() {
            const searchEl = byId('landSearch');
            const filter = (searchEl ? searchEl.value : '').trim().toLowerCase();
            if (!filter) return this.state.parcels;
            const terms = filter.split(/\s+/).filter(Boolean);
            return this.state.parcels.filter(p => {
                const hay = `${p.name || ''} ${p.owner || ''} ${p.code || ''} ${p.landUse || ''} ${p.status || ''}`.toLowerCase();
                return terms.every(term => hay.includes(term));
            });
        }
        renderLandList() {
            const list = byId('landList');
            if (!list) return;
            this.updateStats();
            const parcels = this.state.parcels;
            if (!parcels.length) {
                list.innerHTML = `<div class="empty-state">
                    <div class="empty-icon"><i class="fa-solid fa-map-location-dot"></i></div>
                    <strong>${escapeHtml(this.t('emptyLandsTitle'))}</strong>
                    <p>${escapeHtml(this.t('emptyLandsDesc'))}</p>
                    <div style="display:flex;flex-direction:column;gap:7px">
                        <button class="btn btn-primary btn-sm" type="button" data-empty-action="draw"><i class="fa-solid fa-draw-polygon"></i><span>${escapeHtml(this.t('emptyDraw'))}</span></button>
                        <button class="btn btn-soft btn-sm" type="button" data-empty-action="coords"><i class="fa-solid fa-location-crosshairs"></i><span>${escapeHtml(this.t('emptyCoords'))}</span></button>
                    </div>
                </div>`;
                return;
            }
            const filtered = this.landFiltered();
            if (!filtered.length) {
                list.innerHTML = `<div class="empty-state compact">
                    <div class="empty-icon"><i class="fa-solid fa-magnifying-glass"></i></div>
                    <strong>${escapeHtml(this.t('filterNoResults'))}</strong>
                    <p>${escapeHtml(this.t('filterNoResultsDesc'))}</p>
                </div>`;
                return;
            }
            list.innerHTML = filtered.map(p => {
                const area = ringArea(p.coords) / DUNUM;
                const per = polylineLength(p.coords, true);
                const color = normColor(p.color);
                const statusKey = STATUSES.includes(p.status) ? p.status : 'owned';
                const useLabel = this.t('use_' + (LAND_USES.includes(p.landUse) ? p.landUse : 'other'));
                const statusLabel = this.t('status_' + statusKey);
                const sel = p.id === this.selectedId ? ' selected' : '';
                const hidden = p.visible ? '' : ' is-hidden';
                const owner = p.owner || this.t('noOwner');
                return `<div class="land-item${sel}${hidden}" data-id="${escapeHtml(p.id)}" role="button" tabindex="0">
                    <span class="land-swatch" style="background:${color}"><i class="fa-solid fa-vector-square"></i></span>
                    <div class="land-main">
                        <div class="land-title-row">
                            <span class="land-name">${escapeHtml(p.name || this.t('unnamedParcel'))}</span>
                            ${p.locked ? `<i class="fa-solid fa-lock" title="${escapeHtml(this.t('lockGeometry'))}"></i>` : ''}
                            <span class="status-badge status-${statusKey}">${escapeHtml(statusLabel)}</span>
                        </div>
                        <div class="land-meta">
                            <span class="area">${fmt(area, 3)} ${escapeHtml(this.t('dunum'))}</span>
                            <span class="dot"></span>
                            <span>${fmt(per, 1)} ${escapeHtml(this.t('meter'))}</span>
                            <span class="dot"></span>
                            <span>${p.coords.length} ${escapeHtml(this.t('vertexUnit'))}</span>
                        </div>
                        <div class="land-sub">
                            <i class="fa-regular fa-user"></i>
                            <span>${escapeHtml(owner)}</span>
                            ${p.code ? `<span class="dot"></span><span>${escapeHtml(p.code)}</span>` : ''}
                            <span class="dot"></span><span>${escapeHtml(useLabel)}</span>
                        </div>
                    </div>
                    <div class="land-item-actions">
                        <button class="land-act" type="button" data-action="toggle-visible" data-id="${escapeHtml(p.id)}" title="${escapeHtml(p.visible ? this.t('hideElement') : this.t('showElement'))}"><i class="fa-regular ${p.visible ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
                        <button class="land-act danger" type="button" data-action="delete" data-id="${escapeHtml(p.id)}" title="${escapeHtml(this.t('ctxDelete'))}"><i class="fa-regular fa-trash-can"></i></button>
                    </div>
                </div>`;
            }).join('');
        }
        renderElements() {
            const wrap = byId('elementsList'), countEl = byId('elementsCount');
            if (!wrap) return;
            const lines = this.state.lines, pins = this.state.pins;
            if (countEl) countEl.textContent = String(lines.length + pins.length);
            if (!lines.length && !pins.length) {
                wrap.innerHTML = `<div class="elements-empty">${escapeHtml(this.t('elementsEmpty'))}</div>`;
                return;
            }
            const rows = [];
            lines.forEach(line => {
                const isMeasure = line.kind === 'measure';
                const total = polylineLength(line.coords, false);
                const name = this.displayLineName(line);
                rows.push(`<div class="element-row${line.visible ? '' : ' is-hidden'}" data-kind="line" data-id="${escapeHtml(line.id)}">
                    <span class="element-icon${isMeasure ? ' measure' : ''}"><i class="fa-solid ${isMeasure ? 'fa-ruler' : 'fa-route'}"></i></span>
                    <div class="element-main"><b>${escapeHtml(name)}</b><small>${escapeHtml(this.t('elementLineMeta', { len: fmt(total, 1), n: line.coords.length }))}</small></div>
                    <div class="element-actions">
                        <button class="land-act" type="button" data-action="focus" data-kind="line" data-id="${escapeHtml(line.id)}" title="${escapeHtml(this.t('ctxFocus'))}"><i class="fa-solid fa-crosshairs"></i></button>
                        <button class="land-act" type="button" data-action="toggle-visible" data-kind="line" data-id="${escapeHtml(line.id)}" title="${escapeHtml(line.visible ? this.t('hideElement') : this.t('showElement'))}"><i class="fa-regular ${line.visible ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
                        <button class="land-act danger" type="button" data-action="delete" data-kind="line" data-id="${escapeHtml(line.id)}" title="${escapeHtml(this.t('ctxDelete'))}"><i class="fa-regular fa-trash-can"></i></button>
                    </div>
                </div>`);
            });
            pins.forEach(pin => {
                const name = this.displayPinName(pin);
                rows.push(`<div class="element-row${pin.visible ? '' : ' is-hidden'}" data-kind="pin" data-id="${escapeHtml(pin.id)}">
                    <span class="element-icon pin"><i class="fa-solid fa-location-dot"></i></span>
                    <div class="element-main"><b>${escapeHtml(name)}</b><small style="direction:ltr;text-align:start">${escapeHtml(fmt(pin.lat, 5))}, ${escapeHtml(fmt(pin.lng, 5))}</small></div>
                    <div class="element-actions">
                        <button class="land-act" type="button" data-action="focus" data-kind="pin" data-id="${escapeHtml(pin.id)}" title="${escapeHtml(this.t('ctxFocus'))}"><i class="fa-solid fa-crosshairs"></i></button>
                        <button class="land-act" type="button" data-action="toggle-visible" data-kind="pin" data-id="${escapeHtml(pin.id)}" title="${escapeHtml(pin.visible ? this.t('hideElement') : this.t('showElement'))}"><i class="fa-regular ${pin.visible ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
                        <button class="land-act danger" type="button" data-action="delete" data-kind="pin" data-id="${escapeHtml(pin.id)}" title="${escapeHtml(this.t('ctxDelete'))}"><i class="fa-regular fa-trash-can"></i></button>
                    </div>
                </div>`);
            });
            wrap.innerHTML = rows.join('');
        }
        // ── Inspector & selection ───────────────────────────────────────
        getSelectedParcel() {
            if (!this.selectedId) return null;
            return this.state.parcels.find(p => p.id === this.selectedId) || null;
        }
        selectParcel(id, opts) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel) { this.deselectParcel(); return; }
            opts = opts || {};
            if (this.selectedId !== id) {
                if (this.editBaseline) this.commitEditBaseline();
                if (this.tool !== 'select') { this.clearDraftVisuals(); this.draft = null; this.tool = 'select'; }
                this.selectedId = id;
            }
            if (this.drawerMode()) {
                this.app.classList.remove('sidebar-open');
                this.ui.sidebarOpen = false;
            }
            this.inspector.hidden = false;
            this.app.classList.add('inspector-open');
            this.renderParcels();
            this.renderLandList();
            this.renderInspector(true);
            this.updateUndoRedo();
            this.updateDrawerClass();
            this.syncMapChrome();
            if (opts.focus) this.focusParcel(id);
        }
        deselectParcel(opts) {
            opts = opts || {};
            if (this.editBaseline) this.commitEditBaseline();
            const had = !!this.selectedId;
            this.selectedId = null;
            if (this.inspector) this.inspector.hidden = true;
            if (this.app) this.app.classList.remove('inspector-open');
            if (!opts.silent && had) {
                this.renderParcels();
                this.renderLandList();
                this.updateDrawerClass();
                this.syncMapChrome();
            }
        }
        renderInspector(populate) {
            const parcel = this.getSelectedParcel();
            if (!parcel) {
                if (this.inspector) this.inspector.hidden = true;
                if (this.app) this.app.classList.remove('inspector-open');
                return;
            }
            if (this.inspector) this.inspector.hidden = false;
            if (this.app) this.app.classList.add('inspector-open');
            const useSel = byId('insUse'), stSel = byId('insStatus');
            if ((useSel && !useSel.options.length) || (stSel && !stSel.options.length)) this.fillInspectorSelects();
            if (populate) {
                const active = document.activeElement;
                const setVal = (id, val) => {
                    const el = byId(id);
                    if (!el) return;
                    if (active === el) return;
                    if (el.type === 'checkbox') el.checked = !!val; else el.value = val == null ? '' : val;
                };
                setVal('insName', parcel.name || '');
                setVal('insOwner', parcel.owner || '');
                setVal('insCode', parcel.code || '');
                setVal('insUse', parcel.landUse || 'agricultural');
                setVal('insStatus', parcel.status || 'owned');
                setVal('insColor', normColor(parcel.color));
                setVal('insOpacity', parcel.opacity);
                setVal('insNotes', parcel.notes || '');
                setVal('insLocked', !!parcel.locked);
                const ov = byId('insOpacityValue');
                if (ov) ov.textContent = Math.round((Number(parcel.opacity) || 0.28) * 100) + '%';
                const lh = byId('lockedHint');
                if (lh) lh.hidden = !parcel.locked;
            }
            this.updateInspectorHero(parcel);
            this.updateInspectorMetrics(parcel);
        }
        updateInspectorHero(parcel) {
            const color = normColor(parcel.color);
            const setTxt = (id, v) => { const el = byId(id); if (el) el.textContent = v; };
            setTxt('inspectorCode', parcel.code || this.t('noCode'));
            setTxt('inspectorHeroName', parcel.name || this.t('unnamedParcel'));
            const useLabel = this.t('use_' + (LAND_USES.includes(parcel.landUse) ? parcel.landUse : 'other'));
            const statusLabel = this.t('status_' + (STATUSES.includes(parcel.status) ? parcel.status : 'owned'));
            setTxt('inspectorHeroMeta', `${useLabel} • ${statusLabel}${parcel.owner ? ' • ' + parcel.owner : ''}`);
            const sw = byId('inspectorSwatch');
            if (sw) sw.style.background = color;
        }
        updateInspectorMetrics(parcel) {
            if (!parcel) parcel = this.getSelectedParcel();
            if (!parcel) return;
            const areaM2 = ringArea(parcel.coords);
            const areaD = areaM2 / DUNUM;
            const per = polylineLength(parcel.coords, true);
            const s = this.state.settings;
            const cen = polygonCentroid(parcel.coords);
            const utm = this.latLngToUtm(cen.lat, cen.lng, s.utmZone, s.utmHemisphere);
            const setTxt = (id, v) => { const el = byId(id); if (el) el.textContent = v; };
            setTxt('insAreaDunum', fmt(areaD, areaD >= 100 ? 2 : 3));
            setTxt('insAreaM2', fmt(areaM2, 1));
            setTxt('insPerimeter', fmt(per, 1));
            setTxt('insVertices', String(parcel.coords.length));
            setTxt('insLat', fmt(cen.lat, 6));
            setTxt('insLng', fmt(cen.lng, 6));
            setTxt('insEasting', utm ? fmt(utm[0], 2) : '—');
            setTxt('insNorthing', utm ? fmt(utm[1], 2) : '—');
            const n = parcel.coords.length;
            const cnt = byId('edgeCount');
            if (cnt) cnt.textContent = String(n);
            const list = byId('edgeList');
            if (list) {
                let html = '';
                for (let i = 0; i < n; i++) {
                    const a = parcel.coords[i], b = parcel.coords[(i + 1) % n];
                    const d = haversine(a, b);
                    const bearing = this.bearingDeg(a, b);
                    const compass = this.compassLabel(bearing);
                    html += `<div class="edge-row"><span><b>${escapeHtml(this.t('edge_n', { n: i + 1 }))}</b> ${escapeHtml(compass)} (${fmt(bearing, 0)}°)</span><code>${fmt(d, 2)} ${escapeHtml(this.t('meter'))}</code></div>`;
                }
                list.innerHTML = html;
            }
            this.updateInspectorHero(parcel);
        }
        bearingDeg(a, b) {
            const lat1 = rad(a[0]), lat2 = rad(b[0]), dLng = rad(b[1] - a[1]);
            const y = Math.sin(dLng) * Math.cos(lat2);
            const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
            const brng = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
            return brng;
        }
        compassLabel(deg) {
            const namesAr = ['ش', 'ش.ش', 'ش.ق', 'ق.ش', 'ق', 'ق.ج', 'ج.ق', 'ج.ش', 'ج', 'ج.غ', 'ج.غ', 'غ.ج', 'غ', 'غ.ش', 'ش.غ', 'ش.ش'];
            const namesEn = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
            const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
            return (this.lang === 'ar' ? namesAr : namesEn)[idx];
        }
        commitInspectorField(id) {
            const parcel = this.getSelectedParcel();
            if (!parcel) return;
            if (id === 'insName') parcel.name = this.str(byId('insName') ? byId('insName').value : '', 80) || parcel.name;
            else if (id === 'insOwner') parcel.owner = this.str(byId('insOwner') ? byId('insOwner').value : '', 80);
            else if (id === 'insCode') parcel.code = this.str(byId('insCode') ? byId('insCode').value : '', 24) || parcel.code;
            else if (id === 'insNotes') parcel.notes = this.str(byId('insNotes') ? byId('insNotes').value : '', 600);
            else if (id === 'insUse') parcel.landUse = LAND_USES.includes(byId('insUse').value) ? byId('insUse').value : 'agricultural';
            else if (id === 'insStatus') parcel.status = STATUSES.includes(byId('insStatus').value) ? byId('insStatus').value : 'owned';
            else if (id === 'insColor') parcel.color = normColor(byId('insColor').value, parcel.color);
            else if (id === 'insOpacity') parcel.opacity = clamp(parseFloat(byId('insOpacity').value) || 0.28, 0.05, 0.75);
            else if (id === 'insLocked') parcel.locked = !!byId('insLocked').checked;
            parcel.updatedAt = new Date().toISOString();
        }
        applyInspectorLive(id) {
            const parcel = this.getSelectedParcel();
            if (!parcel) return;
            if (!this.editBaseline) this.editBaseline = this.committed ? clone(this.committed) : this.snapshot();
            if (id === 'insName' || id === 'insOwner' || id === 'insCode' || id === 'insNotes') {
                const el = byId(id), val = el ? el.value : '';
                if (id === 'insName') parcel.name = (val || '').trim().slice(0, 80) || this.t('unnamedParcel');
                else if (id === 'insOwner') parcel.owner = val.trim().slice(0, 80);
                else if (id === 'insCode') parcel.code = val.trim().slice(0, 24);
                else parcel.notes = val.slice(0, 600);
                parcel.updatedAt = new Date().toISOString();
                this.refreshParcelStyle(parcel);
                this.updateInspectorHero(parcel);
                this.renderLandList();
                this.scheduleSave(false);
            } else if (id === 'insColor') {
                parcel.color = normColor(byId('insColor').value, parcel.color);
                parcel.updatedAt = new Date().toISOString();
                this.refreshParcelStyle(parcel);
                this.updateInspectorHero(parcel);
                this.renderLandList();
                this.scheduleSave(false);
            } else if (id === 'insOpacity') {
                const val = clamp(parseFloat(byId('insOpacity').value) || 0.28, 0.05, 0.75);
                parcel.opacity = val;
                parcel.updatedAt = new Date().toISOString();
                const ov = byId('insOpacityValue');
                if (ov) ov.textContent = Math.round(val * 100) + '%';
                this.refreshParcelStyle(parcel);
                this.renderLandList();
                this.scheduleSave(false);
            }
        }
        handleInspectorChange(id) {
            const parcel = this.getSelectedParcel();
            if (!parcel) return;
            const baseline = this.editBaseline || (this.committed ? clone(this.committed) : this.snapshot());
            this.editBaseline = null;
            this.commitInspectorField(id);
            if (id === 'insName' || id === 'insCode') {
                const el = byId(id);
                if (el) el.value = id === 'insName' ? (parcel.name || '') : (parcel.code || '');
            }
            if (id === 'insLocked') {
                const lh = byId('lockedHint');
                if (lh) lh.hidden = !parcel.locked;
            }
            this.commitHistory(baseline);
            this.editBaseline = null;
            this.renderParcels();
            this.renderLandList();
            this.updateStats();
            this.renderInspector(false);
        }
        refreshParcelVisual(parcel) {
            this.refreshParcelStyle(parcel);
            const refs = this.layerRefs.parcels.get(parcel.id);
            if (refs && refs.labelMarker) {
                refs.labelMarker.setIcon(this.makeParcelTagIcon(parcel, parcel.id === this.selectedId));
            }
        }
        focusParcel(id) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel || !this.map) return;
            if (!parcel.visible) {
                parcel.visible = true;
                this.scheduleSave(false);
                this.renderParcels();
                this.renderLandList();
            }
            const bounds = L.latLngBounds(parcel.coords);
            this.map.flyToBounds(bounds, Object.assign({ maxZoom: 18, duration: 0.7, padding: [40, 40] }, this.getFitPadding()));
        }
        fitToCoords(coords, maxZoom) {
            if (!this.map || !coords || !coords.length) return;
            const bounds = L.latLngBounds(coords);
            this.map.flyToBounds(bounds, Object.assign({ maxZoom: maxZoom || 18, duration: 0.65, padding: [40, 40] }, this.getFitPadding()));
        }
        fitAll(silent) {
            const pts = [];
            this.state.parcels.forEach(p => { if (p.visible && p.coords) p.coords.forEach(c => pts.push(c)); });
            this.state.lines.forEach(l => { if (l.visible && l.coords) l.coords.forEach(c => pts.push(c)); });
            this.state.pins.forEach(p => { if (p.visible) pts.push([p.lat, p.lng]); });
            if (!pts.length) {
                if (!silent) this.toast(this.t('noElements'), 'info');
                return false;
            }
            this.fitToCoords(pts, 17);
            return true;
        }
        requestDeleteParcel(id) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel) return;
            this.openConfirm({
                title: this.t('deleteParcelTitle'),
                message: this.t('deleteParcelMsg', { name: parcel.name || this.t('unnamedParcel') }),
                confirmLabel: this.t('delete'),
                danger: true,
                onConfirm: () => this.deleteParcel(id)
            });
        }
        deleteParcel(id) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel) return;
            const before = this.snapshot();
            this.editBaseline = null;
            this.state.parcels = this.state.parcels.filter(p => p.id !== id);
            if (this.selectedId === id) {
                this.selectedId = null;
                if (this.inspector) this.inspector.hidden = true;
                if (this.app) this.app.classList.remove('inspector-open');
            }
            this.closeContextMenu();
            this.commitHistory(before);
            this.renderAll();
            this.toast(this.t('parcelDeleted'), 'success');
        }
        duplicateParcel(id) {
            const src = this.state.parcels.find(p => p.id === id);
            if (!src) return;
            const before = this.snapshot();
            if (this.editBaseline) this.commitEditBaseline();
            const idx = this.state.parcels.length;
            const copy = clone(src);
            copy.id = uid('p');
            copy.name = this.t('copySuffix', { name: src.name || this.t('unnamedParcel') }).slice(0, 80);
            copy.code = this.nextCode();
            copy.color = this.nextColor();
            copy.locked = false;
            copy.createdAt = new Date().toISOString();
            copy.updatedAt = copy.createdAt;
            if (src.coords.length > MAX_POINTS) copy.coords = copy.coords.slice(0, MAX_POINTS);
            // small visual offset so the copy is discoverable
            copy.coords = copy.coords.map(c => [clamp(c[0] + 0.00022, -90, 90), clamp(c[1] + 0.00030, -180, 180)]);
            this.state.parcels.push(copy);
            this.commitHistory(before);
            this.selectParcel(copy.id, { focus: true });
            this.renderAll();
            this.toast(this.t('parcelDuplicated'), 'success');
        }
        formatCoordLines(coords) {
            const sys = this.state.settings.coordSystem;
            const s = this.state.settings;
            return coords.map(c => {
                if (sys === 'utm') {
                    const u = this.latLngToUtm(c[0], c[1], s.utmZone, s.utmHemisphere);
                    return u ? `${u[0].toFixed(2)}, ${u[1].toFixed(2)}` : `${c[0].toFixed(6)}, ${c[1].toFixed(6)}`;
                }
                if (sys === 'dms') return `${this.toDms(c[0], true)} ${this.toDms(c[1], false)}`;
                return `${c[0].toFixed(6)}, ${c[1].toFixed(6)}`;
            }).join('\n');
        }
        async copyText(text) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                    return true;
                }
            } catch (err) { /* fall through to legacy */ }
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.left = '-9999px';
                document.body.appendChild(ta);
                ta.focus(); ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                return ok;
            } catch (err) { return false; }
        }
        async copyParcelCoords(id) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel) return;
            const ok = await this.copyText(this.formatCoordLines(parcel.coords));
            this.toast(ok ? this.t('copiedCoords') : this.t('copyFailed'), ok ? 'success' : 'error');
        }
        // ── Geodesy: UTM & DMS ──────────────────────────────────────────
        utmConverter(zone, hemi) {
            if (!window.proj4) return null;
            zone = clamp(parseInt(zone, 10) || 38, 1, 60);
            hemi = hemi === 'S' ? 'S' : 'N';
            const key = zone + hemi;
            let conv = this.utmCache.get(key);
            if (!conv) {
                const def = `+proj=utm +zone=${zone}${hemi === 'S' ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
                try {
                    conv = window.proj4('+proj=longlat +datum=WGS84 +no_defs', def);
                    this.utmCache.set(key, conv);
                } catch (err) {
                    console.warn('proj4 init failed:', err);
                    return null;
                }
            }
            return conv;
        }
        latLngToUtm(lat, lng, zone, hemi) {
            const conv = this.utmConverter(zone, hemi);
            if (!conv) return null;
            try {
                const p = conv.forward([lng, lat]);
                if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
                return [p[0], p[1]];
            } catch (err) { return null; }
        }
        utmToLatLng(easting, northing, zone, hemi) {
            const conv = this.utmConverter(zone, hemi);
            if (!conv) return null;
            try {
                const p = conv.inverse([easting, northing]);
                if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
                const lat = p[1], lng = p[0];
                if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
                return [lat, lng];
            } catch (err) { return null; }
        }
        toDms(value, isLat) {
            const v = Number(value);
            if (!isFinite(v)) return '';
            const abs = Math.abs(v);
            let d = Math.floor(abs);
            const mFull = (abs - d) * 60;
            let m = Math.floor(mFull);
            let s = (mFull - m) * 60;
            if (s >= 59.95) { s = 0; m++; }
            if (m >= 60) { m = 0; d++; }
            const dir = isLat ? (v >= 0 ? 'N' : 'S') : (v >= 0 ? 'E' : 'W');
            return `${d}°${String(m).padStart(2, '0')}′${s.toFixed(1).padStart(4, '0')}″${dir}`;
        }
        parseDmsLine(line) {
            let s = normalizeDigits(line).trim();
            if (!s) return null;
            s = s.replace(/[ºᵒ]/g, '°').replace(/[’‘`´]/g, "'").replace(/[“”″]/g, '"').replace(/\s+/g, ' ');
            const NUM = '(\\d+(?:\\.\\d+)?)';
            const DIR = '([NSEWnsew])';
            // Ordered alternatives, each anchored at the current scan position:
            // direction-prefixed with degree symbol, direction-suffixed with degree symbol,
            // direction-prefixed plain numbers (N36 11 27.4), direction-suffixed plain numbers (36.19N).
            const rePrefixDeg = new RegExp(`^${DIR}\\s*${NUM}\\s*°\\s*(?:${NUM}\\s*[′']?\\s*)?(?:${NUM}\\s*[″"]?\\s*)?`);
            const reSuffixDeg = new RegExp(`^${NUM}\\s*°\\s*(?:${NUM}\\s*[′']?\\s*)?(?:${NUM}\\s*[″"]?\\s*)?${DIR}(?![A-Za-z])`);
            const rePrefixPlain = new RegExp(`^${DIR}\\s*${NUM}(?:\\s+${NUM})?(?:\\s+${NUM})?(?=\\s*(?:[NSEWnsew]|[,;/|]|$))`);
            const reSuffixPlain = new RegExp(`^${NUM}(?:\\s+${NUM})?(?:\\s+${NUM})?\\s*${DIR}(?![A-Za-z])`);
            const makePart = (m, dirIdx, dIdx, miIdx, seIdx) => {
                const dir = String(m[dirIdx] || '').toUpperCase();
                const d = parseFloat(m[dIdx]);
                const mi = m[miIdx] != null ? parseFloat(m[miIdx]) : 0;
                const se = m[seIdx] != null ? parseFloat(m[seIdx]) : 0;
                if (!isFinite(d) || !isFinite(mi) || !isFinite(se)) return null;
                if (mi < 0 || mi >= 60 || se < 0 || se >= 60) return null;
                if (!['N', 'S', 'E', 'W'].includes(dir)) return null;
                const deg = d + mi / 60 + se / 3600;
                const neg = dir === 'S' || dir === 'W';
                return { dir, dec: neg ? -deg : deg };
            };
            const parts = [];
            let i = 0, guard = 0;
            while (i < s.length && guard < 16) {
                guard++;
                const rest = s.slice(i);
                const sep = rest.match(/^[\s,;/|]+/);
                if (sep) { i += sep[0].length; continue; }
                let m, part;
                if ((m = rePrefixDeg.exec(rest))) part = makePart(m, 1, 2, 3, 4);
                else if ((m = reSuffixDeg.exec(rest))) part = makePart(m, 4, 1, 2, 3);
                else if ((m = rePrefixPlain.exec(rest))) part = makePart(m, 1, 2, 3, 4);
                else if ((m = reSuffixPlain.exec(rest))) part = makePart(m, 4, 1, 2, 3);
                else return null;
                if (!part || !m[0]) return null;
                parts.push(part);
                i += m[0].length;
            }
            if (i < s.length || parts.length !== 2) return null;
            const latPart = parts.find(p => p.dir === 'N' || p.dir === 'S');
            const lngPart = parts.find(p => p.dir === 'E' || p.dir === 'W');
            if (!latPart || !lngPart) return null;
            if (latPart.dec < -90 || latPart.dec > 90 || lngPart.dec < -180 || lngPart.dec > 180) return null;
            return [latPart.dec, lngPart.dec];
        }
        parseLatLonLine(line) {
            const raw = normalizeDigits(line).trim();
            if (!raw) return null;
            if (/[NSEWnsew°º′″]/.test(raw)) {
                const dms = this.parseDmsLine(raw);
                if (dms) return dms;
            }
            const nums = raw.match(/[+-]?\d+(?:\.\d+)?/g);
            if (!nums || nums.length !== 2) return null;
            const stripped = raw.replace(/[+-]?\d+(?:\.\d+)?/g, '').replace(/[\s,;/|]+/g, '');
            if (stripped.length) return null;
            const lat = parseFloat(nums[0]), lng = parseFloat(nums[1]);
            if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
            return [lat, lng];
        }
        parseUtmLine(line, zone, hemi) {
            const raw = normalizeDigits(line).trim();
            if (!raw) return null;
            const nums = raw.match(/[+-]?\d+(?:\.\d+)?/g);
            if (!nums || nums.length !== 2) return null;
            const stripped = raw.replace(/[+-]?\d+(?:\.\d+)?/g, '').replace(/[\s,;/|]+/g, '').replace(/^(E|N|e|n)+|(E|N|e|n)+$/g, '');
            if (stripped.length) return null;
            const e = parseFloat(nums[0]), n = parseFloat(nums[1]);
            if (!isFinite(e) || !isFinite(n)) return null;
            if (e < 100000 || e > 1000000 || n < 0 || n > 10000000) return null;
            return this.utmToLatLng(e, n, zone, hemi);
        }
        parseCoordinateInput(text, system, zone, hemi) {
            const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const points = [];
            let invalid = 0;
            lines.forEach(line => {
                let p = null;
                if (system === 'utm') p = this.parseUtmLine(line, zone, hemi);
                else if (system === 'dms') p = this.parseDmsLine(line) || this.parseLatLonLine(line);
                else p = this.parseLatLonLine(line);
                if (p && isFinite(p[0]) && isFinite(p[1])) points.push([+p[0].toFixed(8), +p[1].toFixed(8)]);
                else invalid++;
            });
            if (points.length > 1) {
                const cleaned = [points[0]];
                for (let i = 1; i < points.length; i++) {
                    const prev = cleaned[cleaned.length - 1], cur = points[i];
                    if (Math.abs(prev[0] - cur[0]) > 1e-9 || Math.abs(prev[1] - cur[1]) > 1e-9) cleaned.push(cur);
                }
                points.length = 0;
                cleaned.forEach(p => points.push(p));
            }
            return { points, invalid };
        }
        sampleCoordsText() {
            const center = CFG.DEFAULT_CENTER || { lat: 34.98, lng: 43.36 };
            const offsets = (CFG.SAMPLE_POLYGON_OFFSETS && CFG.SAMPLE_POLYGON_OFFSETS.length) ? CFG.SAMPLE_POLYGON_OFFSETS : [
                { dLat: 0.00032, dLng: -0.00044 }, { dLat: 0.00040, dLng: 0.00028 },
                { dLat: 0.00010, dLng: 0.00044 }, { dLat: -0.00020, dLng: 0.00016 }, { dLat: -0.00012, dLng: -0.00030 }
            ];
            const s = this.state.settings;
            const pts = offsets.map(o => [center.lat + o.dLat, center.lng + o.dLng]);
            if (s.coordSystem === 'utm') {
                return pts.map(c => {
                    const u = this.latLngToUtm(c[0], c[1], s.utmZone, s.utmHemisphere);
                    return u ? `${u[0].toFixed(2)}, ${u[1].toFixed(2)}` : '';
                }).filter(Boolean).join('\n');
            }
            if (s.coordSystem === 'dms') return pts.map(c => `${this.toDms(c[0], true)} ${this.toDms(c[1], false)}`).join('\n');
            return pts.map(c => `${c[0].toFixed(6)}, ${c[1].toFixed(6)}`).join('\n');
        }
        loadSampleCoords() {
            const ta = byId('coordinateInput');
            if (!ta) return;
            const s = this.state.settings;
            let text = this.sampleCoordsText();
            if (!text && s.coordSystem === 'utm') { text = this.t('placeholderUtm'); }
            ta.value = text;
            ta.focus();
            this.toast(this.t('sampleLoaded'), 'success');
            if (this.drawerMode()) this.setSidebarOpen(true, false);
        }
        runPlot(kind) {
            const s = this.state.settings;
            const ta = byId('coordinateInput');
            const res = this.parseCoordinateInput(ta ? ta.value : '', s.coordSystem, s.utmZone, s.utmHemisphere);
            let pts = res.points.slice();
            if (kind === 'polygon' && pts.length > 3) {
                const a = pts[0], b = pts[pts.length - 1];
                if (Math.abs(a[0] - b[0]) < 1e-8 && Math.abs(a[1] - b[1]) < 1e-8) pts.pop();
            }
            const need = kind === 'polygon' ? 3 : 2;
            if (!pts.length) { this.toast(this.t('coordsNoValid'), 'warning'); return; }
            if (pts.length < need) {
                this.toast(kind === 'polygon' ? this.t('coordsNeedMorePolygon', { n: pts.length }) : this.t('coordsNeedMoreLine'), 'warning');
                return;
            }
            if (pts.length > MAX_POINTS) pts = pts.slice(0, MAX_POINTS);
            if (kind === 'polygon' && ringArea(pts) < 0.01) { this.toast(this.t('draftZeroArea'), 'warning'); return; }
            if (res.invalid > 0) this.toast(this.t('coordsIgnored', { n: res.invalid }), 'warning', 4200);
            const before = this.snapshot();
            if (kind === 'polygon') {
                const idx = this.state.parcels.length + 1;
                const parcel = {
                    id: uid('p'), name: `${this.t('defaultParcelName')} ${idx}`, owner: '', code: this.nextCode(),
                    landUse: 'agricultural', status: 'owned', color: this.nextColor(),
                    opacity: CFG.DEFAULT_OPACITY || 0.28, notes: '', locked: false, visible: true,
                    coords: pts, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
                };
                this.state.parcels.push(parcel);
                this.commitHistory(before);
                this.selectParcel(parcel.id);
                this.fitToCoords(parcel.coords, 18);
                const area = ringArea(parcel.coords) / DUNUM;
                this.toast(this.t('coordsPlottedParcel', { n: pts.length, area: fmt(area, 3) }), 'success', 3800);
            } else {
                const line = {
                    id: uid('l'), kind: 'line', name: '', autoName: true,
                    color: normColor(CFG.DEFAULT_LINE_COLOR || '#38BDF8'), visible: true, coords: pts,
                    createdAt: new Date().toISOString()
                };
                this.state.lines.push(line);
                this.commitHistory(before);
                this.renderAll();
                this.fitToCoords(line.coords, 17);
                if (this.drawerMode()) { this.setSidebarOpen(false, false); this.reconcileDrawerMode(); }
                const len = polylineLength(line.coords, false);
                this.toast(this.t('coordsPlottedLine', { n: pts.length, len: fmt(len, 1) }), 'success', 3800);
            }
        }
        // ── Drawing engine ──────────────────────────────────────────────
        isDrawingTool() {
            return this.tool === 'polygon' || this.tool === 'line' || this.tool === 'measure' || this.tool === 'pin';
        }
        setTool(tool, opts) {
            opts = opts || {};
            if (!['select', 'polygon', 'line', 'measure', 'pin'].includes(tool)) tool = 'select';
            this.clearDraftVisuals();
            this.closeContextMenu();
            this.closeSearchResults();
            this.closeExportMenu();
            const wasSelect = this.tool;
            if (tool !== 'select') {
                if (this.editBaseline) this.commitEditBaseline();
                if (this.selectedId) {
                    this.selectedId = null;
                    if (this.inspector) this.inspector.hidden = true;
                    if (this.app) this.app.classList.remove('inspector-open');
                }
                this.draft = { points: [], cursor: null };
                if (this.drawerMode() && this.app.classList.contains('sidebar-open') && opts.keepSidebar !== true) {
                    this.app.classList.remove('sidebar-open');
                    this.ui.sidebarOpen = false;
                }
            } else {
                this.draft = null;
            }
            this.tool = tool;
            if (this.app) this.app.dataset.tool = tool;
            if (this.mapEl) {
                this.mapEl.classList.toggle('tool-drawing', tool === 'polygon' || tool === 'line' || tool === 'measure');
                this.mapEl.classList.toggle('tool-pin', tool === 'pin');
            }
            $$('#toolRail [data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
            if (opts.render !== false) {
                this.renderAll();
            } else {
                this.updateDrawBanner();
                this.updateDrawerClass();
            }
            if (tool !== 'select' && opts.toast !== false && wasSelect !== tool) {
                // small contextual toast only when invoked from toolbar/shortcut
            }
            if (tool === 'select') this.map && this.map.doubleClickZoom && this.map.doubleClickZoom.disable();
        }
        clearDraftVisuals() {
            if (this.layers) {
                this.layers.draft.clearLayers();
                this.layers.draftLabels.clearLayers();
                this.layers.draftGhost.clearLayers();
            }
            this.draftRefs = null;
        }
        cancelDraft() {
            if (!this.isDrawingTool()) return;
            this.setTool('select');
        }
        undoDraftPoint() {
            if (!this.draft || this.tool === 'pin') return;
            if (!this.draft.points.length) return;
            this.draft.points.pop();
            this.renderDraft();
            this.updateDrawBanner();
        }
        updateDraftCursor(latlng) {
            if (!this.draft) return;
            this.draft.cursor = [latlng.lat, latlng.lng];
            const pts = this.draft.points;
            if (this.tool === 'pin' || !pts.length) return;
            const refs = this.draftRefs;
            if (!refs || !refs.ghost) { this.renderDraft(); return; }
            refs.tempLine.setLatLngs([pts[pts.length - 1], this.draft.cursor]);
            if (refs.tempClose) refs.tempClose.setLatLngs([this.draft.cursor, pts[0]]);
            refs.ghost.setLatLng(this.draft.cursor);
        }
        renderDraft() {
            if (!this.layers) return;
            this.clearDraftVisuals();
            if (!this.draft || !this.isDrawingTool() || this.tool === 'pin') return;
            const pts = this.draft.points;
            const cur = this.draft.cursor;
            const layers = this.layers;
            const accent = '#f59e0b';
            if (!pts.length) return;
            const style = { color: accent, weight: 3, opacity: 0.95, dashArray: '8 7', lineCap: 'round', lineJoin: 'round', interactive: false, pane: 'draft' };
            if (this.tool === 'polygon') {
                if (pts.length >= 3) {
                    L.polygon(pts, Object.assign({}, style, { fillColor: accent, fillOpacity: 0.14 })).addTo(layers.draft);
                } else if (pts.length >= 2) {
                    L.polyline(pts, style).addTo(layers.draft);
                }
            } else if (pts.length >= 2) {
                L.polyline(pts, style).addTo(layers.draft);
            }
            const refs = { tempLine: null, tempClose: null, ghost: null };
            if (cur) {
                refs.tempLine = L.polyline([pts[pts.length - 1], cur], {
                    color: accent, weight: 2.4, opacity: 0.9, dashArray: '3 6', interactive: false, pane: 'draft'
                }).addTo(layers.draft);
                if (this.tool === 'polygon' && pts.length >= 2) {
                    refs.tempClose = L.polyline([cur, pts[0]], {
                        color: '#14b8a6', weight: 2, opacity: 0.75, dashArray: '2 7', interactive: false, pane: 'draft'
                    }).addTo(layers.draft);
                }
                refs.ghost = L.marker(cur, {
                    icon: L.divIcon({ className: 'draft-ghost-wrap', html: '<div class="draft-ghost"></div>', iconSize: [12, 12], iconAnchor: [6, 6] }),
                    interactive: false, keyboard: false, pane: 'draft'
                }).addTo(layers.draftGhost);
            }
            this.draftRefs = refs;
            // numbered vertices
            pts.forEach((p, i) => {
                L.marker(p, {
                    icon: L.divIcon({
                        className: 'draft-vertex-wrap',
                        html: `<div class="draft-vertex${i === 0 ? ' first' : ''}">${i + 1}</div>`,
                        iconSize: [22, 22], iconAnchor: [11, 11]
                    }),
                    interactive: false, keyboard: false, pane: 'draft'
                }).addTo(layers.draft);
            });
            // edge chips
            const chip = (pos, text, total) => {
                L.marker(pos, {
                    icon: L.divIcon({
                        className: 'draft-label-icon',
                        html: `<div class="draft-label-chip${total ? ' total' : ''}">${escapeHtml(text)}</div>`,
                        iconSize: [0, 0], iconAnchor: [0, 0]
                    }),
                    interactive: false, keyboard: false, pane: 'labels'
                }).addTo(layers.draftLabels);
            };
            const closed = this.tool === 'polygon' && pts.length >= 3;
            for (let i = 1; i < pts.length; i++) {
                if (pts.length > 22) break;
                chip(midpoint(pts[i - 1], pts[i]), `${fmt(haversine(pts[i - 1], pts[i]), 1)} ${this.t('meter')}`);
            }
            if (pts.length <= 22) {
                if (closed) chip(midpoint(pts[pts.length - 1], pts[0]), `${fmt(haversine(pts[pts.length - 1], pts[0]), 1)} ${this.t('meter')}`);
            }
            if (closed) {
                const area = ringArea(pts) / DUNUM;
                chip(polygonCentroid(pts), `${fmt(area, 3)} ${this.t('dunum')}`, true);
            } else if (this.tool !== 'polygon' && pts.length >= 2) {
                chip(polylineMidpoint(pts), `${fmt(polylineLength(pts, false), 1)} ${this.t('meter')}`, true);
            }
        }
        onMapClick(e) {
            if (e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
            if (this.tool === 'select') {
                this.closeContextMenu();
                if (this.selectedId) this.deselectParcel();
                return;
            }
            if (!this.draft) return;
            const oe = e.originalEvent;
            if (oe && oe.detail > 1) return;
            if (this.tool === 'pin') {
                this.addPin(e.latlng);
                return;
            }
            const pts = this.draft.points;
            if (pts.length >= MAX_POINTS) { this.toast(this.t('draftMaxPoints', { max: MAX_POINTS }), 'warning'); return; }
            if (this.tool === 'polygon' && pts.length >= 3) {
                const fp = this.map.latLngToContainerPoint(L.latLng(pts[0][0], pts[0][1]));
                const cp = this.map.latLngToContainerPoint(e.latlng);
                if (fp.distanceTo(cp) <= 14) { this.finishDraft(); return; }
            }
            const ll = [+e.latlng.lat.toFixed(8), +e.latlng.lng.toFixed(8)];
            if (pts.length) {
                const last = pts[pts.length - 1];
                if (haversine(last, ll) < 0.05) return;
            }
            pts.push(ll);
            this.draft.cursor = ll;
            this.renderDraft();
            this.updateDrawBanner();
        }
        onMapDblClick(e) {
            if (!this.isDrawingTool() || this.tool === 'pin') return;
            if (e.originalEvent) { try { e.originalEvent.preventDefault(); } catch (err) { /* ignore */ } }
            const oe = e.originalEvent;
            if (oe && oe.detail && oe.detail < 2) return;
            // Make sure the double-clicked location becomes the final vertex even if the
            // browser only delivered the detail=2 click (which onMapClick intentionally ignores).
            if (this.draft && e.latlng) {
                const pts = this.draft.points;
                let nearFirst = false;
                if (this.tool === 'polygon' && pts.length >= 3) {
                    const fp = this.map.latLngToContainerPoint(L.latLng(pts[0][0], pts[0][1]));
                    const cp = this.map.latLngToContainerPoint(e.latlng);
                    nearFirst = fp.distanceTo(cp) <= 14;
                }
                if (!nearFirst) {
                    const ll = [+e.latlng.lat.toFixed(8), +e.latlng.lng.toFixed(8)];
                    const last = pts[pts.length - 1];
                    if ((!last || haversine(last, ll) >= 0.05) && pts.length < MAX_POINTS) pts.push(ll);
                }
            }
            this.finishDraft();
        }
        finishDraft() {
            if (!this.draft) return false;
            if (this.tool === 'pin') { this.setTool('select'); return true; }
            const tool = this.tool;
            const pts = this.draft.points.slice();
            if (tool === 'polygon') {
                if (pts.length < 3) { this.toast(this.t('draftTooFewPolygon'), 'warning'); return false; }
                if (ringArea(pts) < 0.01) { this.toast(this.t('draftZeroArea'), 'warning'); return false; }
            } else if (pts.length < 2) {
                this.toast(this.t('draftTooFewLine'), 'warning'); return false;
            }
            const before = this.snapshot();
            this.setTool('select', { render: false });
            if (tool === 'polygon') {
                const idx = this.state.parcels.length + 1;
                const parcel = {
                    id: uid('p'), name: `${this.t('defaultParcelName')} ${idx}`, owner: '', code: this.nextCode(),
                    landUse: 'agricultural', status: 'owned', color: this.nextColor(),
                    opacity: CFG.DEFAULT_OPACITY || 0.28, notes: '', locked: false, visible: true,
                    coords: pts, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
                };
                this.state.parcels.push(parcel);
                this.commitHistory(before);
                this.selectedId = parcel.id;
                if (this.inspector) this.inspector.hidden = false;
                if (this.app) this.app.classList.add('inspector-open');
                this.renderAll();
                this.renderInspector(true);
                this.fitToCoords(parcel.coords, 18);
                const area = ringArea(parcel.coords) / DUNUM;
                this.toast(this.t('parcelCreated', { name: parcel.name, area: fmt(area, 3) }), 'success', 3800);
            } else {
                const isMeasure = tool === 'measure';
                const line = {
                    id: uid('l'), kind: isMeasure ? 'measure' : 'line', name: '', autoName: true,
                    color: normColor(isMeasure ? (CFG.DEFAULT_MEASURE_COLOR || '#FBBF24') : (CFG.DEFAULT_LINE_COLOR || '#38BDF8')),
                    visible: true, coords: pts, createdAt: new Date().toISOString()
                };
                this.state.lines.push(line);
                this.commitHistory(before);
                this.renderAll();
                this.fitToCoords(line.coords, 17);
                const len = polylineLength(line.coords, false);
                this.toast(this.t(isMeasure ? 'measureCreated' : 'lineCreated', { len: fmt(len, 1) }), 'success', 3600);
            }
            return true;
        }
        addPin(latlng) {
            const before = this.snapshot();
            const pin = {
                id: uid('k'), name: '', lat: +latlng.lat.toFixed(7), lng: +latlng.lng.toFixed(7),
                color: normColor(CFG.DEFAULT_PIN_COLOR || '#F43F5E'), visible: true, createdAt: new Date().toISOString()
            };
            this.state.pins.push(pin);
            this.commitHistory(before);
            this.renderPins();
            this.renderElements();
            this.updateUndoRedo();
            this.toast(this.t('pinAdded'), 'success', 2200);
        }
        updateDrawBanner() {
            const banner = byId('drawBanner');
            if (!banner) return;
            const show = this.isDrawingTool();
            banner.hidden = !show;
            if (!show) return;
            const title = byId('drawTitle'), hint = byId('drawHint'), icon = byId('drawIcon'), stats = byId('drawStats');
            const undoBtn = byId('drawUndoPoint');
            const titles = { polygon: 'draftPolygonTitle', line: 'draftLineTitle', measure: 'draftMeasureTitle', pin: 'draftPinTitle' };
            const hints = { polygon: 'draftPolygonHint', line: 'draftLineHint', measure: 'draftMeasureHint', pin: 'draftPinHint' };
            const icons = { polygon: 'fa-draw-polygon', line: 'fa-route', measure: 'fa-ruler', pin: 'fa-map-pin' };
            if (title) title.textContent = this.t(titles[this.tool] || 'draftPolygonTitle');
            if (hint) hint.textContent = this.t(hints[this.tool] || 'draftPolygonHint');
            if (icon) icon.className = 'fa-solid ' + (icons[this.tool] || 'fa-draw-polygon');
            if (undoBtn) undoBtn.hidden = this.tool === 'pin';
            if (!stats) return;
            const pts = (this.draft && this.draft.points) ? this.draft.points : [];
            const stat = (label, value) => `<span class="draw-stat"><small>${escapeHtml(label)}</small><b>${escapeHtml(value)}</b></span>`;
            if (this.tool === 'pin') { stats.innerHTML = ''; return; }
            let html = stat(this.t('drawStatPoints'), String(pts.length));
            if (this.tool === 'polygon') {
                const closed = pts.length >= 3;
                const per = pts.length >= 2 ? polylineLength(pts, closed) : 0;
                const area = closed ? ringArea(pts) / DUNUM : 0;
                const last = pts.length >= 2 ? haversine(pts[pts.length - 2], pts[pts.length - 1]) : 0;
                html += stat(this.t('drawStatPerimeter'), `${fmt(per, 1)} ${this.t('meter')}`);
                html += stat(this.t('drawStatArea'), `${fmt(area, 3)} ${this.t('dunum')}`);
                html += stat(this.t('drawStatLast'), `${fmt(last, 1)} ${this.t('meter')}`);
            } else {
                const len = pts.length >= 2 ? polylineLength(pts, false) : 0;
                const last = pts.length >= 2 ? haversine(pts[pts.length - 2], pts[pts.length - 1]) : 0;
                html += stat(this.t('drawStatLength'), `${fmt(len, 1)} ${this.t('meter')}`);
                html += stat(this.t('drawStatLast'), `${fmt(last, 1)} ${this.t('meter')}`);
            }
            stats.innerHTML = html;
        }
        // ── Export helpers ──────────────────────────────────────────────
        buildFilename(suffix, ext) {
            const d = new Date();
            const pad = n => String(n).padStart(2, '0');
            const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
            const slug = String(this.state.projectName || 'project').replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, '_').slice(0, 36) || 'project';
            return `misaaha_${slug}_${suffix}_${stamp}.${ext}`;
        }
        downloadBlob(blob, filename) {
            try {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (err) { /* ignore */ } }, 2500);
                return true;
            } catch (err) {
                console.error('Download failed:', err);
                return false;
            }
        }
        round(value, digits) {
            const n = Number(value);
            if (!isFinite(n)) return 0;
            const p = Math.pow(10, digits == null ? 2 : digits);
            return Math.round(n * p) / p;
        }
        handleExport(type) {
            this.closeExportMenu();
            try {
                if (type === 'geojson') this.exportGeoJSON();
                else if (type === 'kml') this.exportKML();
                else if (type === 'csv') this.exportCSV();
                else if (type === 'json') this.exportJSON();
            } catch (err) {
                console.error('Export failed:', err);
                this.toast(this.t('exportFailed'), 'error');
            }
        }
        exportGeoJSON(selectedParcels) {
            const only = Array.isArray(selectedParcels);
            const parcels = only ? selectedParcels : this.state.parcels;
            const lines = only ? [] : this.state.lines;
            const pins = only ? [] : this.state.pins;
            if (!parcels.length && !lines.length && !pins.length) { this.toast(this.t('exportEmpty'), 'info'); return; }
            const features = [];
            parcels.forEach(p => {
                const ring = p.coords.map(c => [this.round(c[1], 8), this.round(c[0], 8)]);
                if (ring.length) ring.push(ring[0].slice());
                const m2 = ringArea(p.coords);
                features.push({
                    type: 'Feature',
                    id: p.id,
                    properties: {
                        type: 'parcel', id: p.id, name: p.name || '', owner: p.owner || '', code: p.code || '',
                        landUse: p.landUse || 'agricultural', status: p.status || 'owned', color: normColor(p.color),
                        opacity: p.opacity, locked: !!p.locked, visible: p.visible !== false, notes: p.notes || '',
                        area_m2: this.round(m2, 2), area_dunum: this.round(m2 / DUNUM, 4),
                        perimeter_m: this.round(polylineLength(p.coords, true), 2), vertices: p.coords.length
                    },
                    geometry: { type: 'Polygon', coordinates: [ring] }
                });
            });
            lines.forEach(l => {
                const props = {
                    type: l.kind === 'measure' ? 'measure' : 'line', id: l.id, name: this.displayLineName(l),
                    color: normColor(l.color), visible: l.visible !== false, length_m: this.round(polylineLength(l.coords, false), 2)
                };
                if (l.kind === 'measure') props.kind = 'measure';
                features.push({
                    type: 'Feature', id: l.id, properties: props,
                    geometry: { type: 'LineString', coordinates: l.coords.map(c => [this.round(c[1], 8), this.round(c[0], 8)]) }
                });
            });
            pins.forEach(p => {
                features.push({
                    type: 'Feature', id: p.id,
                    properties: { type: 'pin', id: p.id, name: this.displayPinName(p), color: normColor(p.color), visible: p.visible !== false },
                    geometry: { type: 'Point', coordinates: [this.round(p.lng, 8), this.round(p.lat, 8)] }
                });
            });
            const fc = {
                type: 'FeatureCollection', name: this.state.projectName,
                crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
                features
            };
            const name = this.buildFilename(only ? 'parcel' : 'map', 'geojson');
            this.downloadBlob(new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json;charset=utf-8' }), name);
            this.toast(this.t('exported', { name }), 'success');
        }
        kmlColor(hex, alphaHex) {
            const c = normColor(hex).replace('#', '');
            const r = c.slice(0, 2), g = c.slice(2, 4), b = c.slice(4, 6);
            return (alphaHex || 'ff') + b + g + r;
        }
        exportKML() {
            const parcels = this.state.parcels, lines = this.state.lines, pins = this.state.pins;
            if (!parcels.length && !lines.length && !pins.length) { this.toast(this.t('exportEmpty'), 'info'); return; }
            const q = xmlEscape;
            let body = '';
            parcels.forEach((p, idx) => {
                const styleId = `parcel_${idx + 1}`;
                const color = this.kmlColor(p.color, 'ff');
                const alpha = Math.round(clamp(p.opacity || 0.28, 0.05, 0.75) * 255).toString(16).padStart(2, '0');
                const fill = this.kmlColor(p.color, alpha);
                const ring = p.coords.map(c => `${this.round(c[1], 8)},${this.round(c[0], 8)},0`).concat([`${this.round(p.coords[0][1], 8)},${this.round(p.coords[0][0], 8)},0`]).join(' ');
                const m2 = ringArea(p.coords);
                const desc = [
                    p.owner ? `${this.t('owner')}: ${p.owner}` : '', p.code ? `${this.t('landCode')}: ${p.code}` : '',
                    `${this.t('areaDunum')}: ${fmt(m2 / DUNUM, 3)}`, `${this.t('areaM2')}: ${fmt(m2, 1)}`,
                    `${this.t('perimeterM')}: ${fmt(polylineLength(p.coords, true), 2)}`, p.notes || ''
                ].filter(Boolean).join('\n');
                body += `<styleUrl>#${styleId}</styleUrl>`;
                body += `<Style id="${styleId}"><LineStyle><color>${color}</color><width>2.5</width></LineStyle><PolyStyle><color>${fill}</color><fill>1</fill><outline>1</outline></PolyStyle></Style>`;
                body += `<Placemark><name>${q(p.name || this.t('unnamedParcel'))}</name><description>${q(desc)}</description>`;
                body += `<styleUrl>#${styleId}</styleUrl>`;
                body += `<ExtendedData><Data name="type"><value>parcel</value></Data><Data name="owner"><value>${q(p.owner || '')}</value></Data><Data name="code"><value>${q(p.code || '')}</value></Data><Data name="area_dunum"><value>${this.round(m2 / DUNUM, 4)}</value></Data><Data name="perimeter_m"><value>${this.round(polylineLength(p.coords, true), 2)}</value></Data></ExtendedData>`;
                body += `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
            });
            lines.forEach(l => {
                const isMeasure = l.kind === 'measure';
                const coords = l.coords.map(c => `${this.round(c[1], 8)},${this.round(c[0], 8)},0`).join(' ');
                const total = polylineLength(l.coords, false);
                body += `<Placemark><name>${q(this.displayLineName(l))}</name><description>${q(`${this.t('drawStatLength')}: ${fmt(total, 2)} ${this.t('meter')}`)}</description>`;
                body += `<Style><LineStyle><color>${this.kmlColor(l.color, 'ff')}</color><width>3</width></LineStyle></Style>`;
                body += `<ExtendedData><Data name="type"><value>${isMeasure ? 'measure' : 'line'}</value></Data><Data name="length_m"><value>${this.round(total, 2)}</value></Data></ExtendedData>`;
                body += `<LineString><tessellate>1</tessellate><coordinates>${coords}</coordinates></LineString></Placemark>`;
            });
            pins.forEach(p => {
                body += `<Placemark><name>${q(this.displayPinName(p))}</name><description>${q(`${fmt(p.lat, 6)}, ${fmt(p.lng, 6)}`)}</description>`;
                body += `<Style><IconStyle><color>${this.kmlColor(p.color, 'ff')}</color></IconStyle></Style>`;
                body += `<Point><coordinates>${this.round(p.lng, 8)},${this.round(p.lat, 8)},0</coordinates></Point></Placemark>`;
            });
            const kml = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${q(this.state.projectName || 'Misaaha')}</name><open>1</open>${body}</Document></kml>`;
            const name = this.buildFilename('map', 'kml');
            this.downloadBlob(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }), name);
            this.toast(this.t('exported', { name }), 'success');
        }
        csvCell(value) {
            const s = value == null ? '' : String(value);
            return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        }
        exportCSV() {
            const parcels = this.state.parcels, lines = this.state.lines, pins = this.state.pins;
            if (!parcels.length && !lines.length && !pins.length) { this.toast(this.t('exportEmpty'), 'info'); return; }
            const s = this.state.settings;
            const header = ['id', 'type', 'name', 'owner', 'code', 'land_use', 'status', 'point', 'lat', 'lng', 'easting', 'northing', 'area_m2', 'area_dunum', 'perimeter_m', 'length_m', 'notes', 'color'];
            const rows = [header];
            const utm = (lat, lng) => this.latLngToUtm(lat, lng, s.utmZone, s.utmHemisphere) || ['', ''];
            parcels.forEach(p => {
                const m2 = ringArea(p.coords), per = polylineLength(p.coords, true);
                p.coords.forEach((c, i) => {
                    const u = utm(c[0], c[1]);
                    rows.push([p.id, 'parcel', p.name || '', p.owner || '', p.code || '', p.landUse || '', p.status || '', i + 1,
                        c[0].toFixed(8), c[1].toFixed(8), u[0] === '' ? '' : u[0].toFixed(2), u[1] === '' ? '' : u[1].toFixed(2),
                        m2.toFixed(2), (m2 / DUNUM).toFixed(4), per.toFixed(2), '', p.notes || '', normColor(p.color)]);
                });
            });
            lines.forEach(l => {
                const total = polylineLength(l.coords, false);
                l.coords.forEach((c, i) => {
                    const u = utm(c[0], c[1]);
                    rows.push([l.id, l.kind === 'measure' ? 'measure' : 'line', this.displayLineName(l), '', '', '', '', i + 1,
                        c[0].toFixed(8), c[1].toFixed(8), u[0] === '' ? '' : u[0].toFixed(2), u[1] === '' ? '' : u[1].toFixed(2),
                        '', '', '', total.toFixed(2), '', normColor(l.color)]);
                });
            });
            pins.forEach(p => {
                const u = utm(p.lat, p.lng);
                rows.push([p.id, 'pin', this.displayPinName(p), '', '', '', '', 1,
                    p.lat.toFixed(8), p.lng.toFixed(8), u[0] === '' ? '' : u[0].toFixed(2), u[1] === '' ? '' : u[1].toFixed(2),
                    '', '', '', '', '', normColor(p.color)]);
            });
            const csv = '\uFEFF' + rows.map(r => r.map(v => this.csvCell(v)).join(',')).join('\r\n');
            const name = this.buildFilename('coordinates', 'csv');
            this.downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name);
            this.toast(this.t('exported', { name }), 'success');
        }
        exportJSON() {
            const data = this.serializeProject();
            const name = this.buildFilename('backup', 'json');
            this.downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }), name);
            this.toast(this.t('exported', { name }), 'success');
        }
        // ── Context menus & element actions ─────────────────────────────
        openParcelContext(id, x, y) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel) return;
            if (this.selectedId !== id) this.selectParcel(id);
            this.openContextMenu(x, y, parcel.name || this.t('unnamedParcel'), [
                { icon: 'fa-pen-to-square', label: this.t('ctxDetails'), action: () => { this.selectParcel(id); const body = this.inspector && this.inspector.querySelector('.inspector-body'); if (body) body.scrollTop = 0; } },
                { icon: 'fa-crosshairs', label: this.t('ctxFocus'), action: () => this.focusParcel(id) },
                { icon: 'fa-print', label: this.t('ctxPrint'), action: () => this.openPrintModal({ scope: 'selected' }) },
                { icon: 'fa-clone', label: this.t('ctxDuplicate'), action: () => this.duplicateParcel(id) },
                { icon: 'fa-copy', label: this.t('ctxCopyCoords'), action: () => this.copyParcelCoords(id) },
                { sep: true },
                { icon: 'fa-trash-can', label: this.t('ctxDelete'), danger: true, action: () => this.requestDeleteParcel(id) }
            ]);
        }
        openLineContext(id, x, y) {
            const line = this.state.lines.find(l => l.id === id);
            if (!line) return;
            this.openContextMenu(x, y, this.displayLineName(line), [
                { icon: 'fa-pen', label: this.t('ctxRename'), action: () => this.renameLine(id) },
                { icon: 'fa-crosshairs', label: this.t('ctxFocus'), action: () => this.fitToCoords(line.coords, 18) },
                { icon: 'fa-copy', label: this.t('ctxCopyCoords'), action: async () => { const ok = await this.copyText(this.formatCoordLines(line.coords)); this.toast(ok ? this.t('copiedCoords') : this.t('copyFailed'), ok ? 'success' : 'error'); } },
                { icon: 'fa-eye', label: this.t(line.visible ? 'hideElement' : 'showElement'), action: () => this.toggleElementVisibility('line', id) },
                { sep: true },
                { icon: 'fa-trash-can', label: this.t('ctxDelete'), danger: true, action: () => this.deleteLine(id) }
            ]);
        }
        openPinContext(id, x, y) {
            const pin = this.state.pins.find(p => p.id === id);
            if (!pin) return;
            this.openContextMenu(x, y, this.displayPinName(pin), [
                { icon: 'fa-pen', label: this.t('ctxRename'), action: () => this.renamePin(id) },
                { icon: 'fa-crosshairs', label: this.t('ctxFocus'), action: () => this.map.flyTo([pin.lat, pin.lng], 17, { duration: 0.6 }) },
                { icon: 'fa-copy', label: this.t('ctxCopyCoords'), action: async () => { const ok = await this.copyText(`${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`); this.toast(ok ? this.t('copiedCoords') : this.t('copyFailed'), ok ? 'success' : 'error'); } },
                { icon: 'fa-eye', label: this.t(pin.visible ? 'hideElement' : 'showElement'), action: () => this.toggleElementVisibility('pin', id) },
                { sep: true },
                { icon: 'fa-trash-can', label: this.t('ctxDelete'), danger: true, action: () => this.deletePin(id) }
            ]);
        }
        renameLine(id) {
            const line = this.state.lines.find(l => l.id === id);
            if (!line) return;
            this.openPrompt({
                title: this.t('ctxRename'), label: this.t('promptLineName'), value: this.displayLineName(line), maxLength: 80,
                onSave: value => {
                    const before = this.snapshot();
                    line.name = value.slice(0, 80); line.autoName = false;
                    this.commitHistory(before);
                    this.renderAll();
                }
            });
        }
        renamePin(id) {
            const pin = this.state.pins.find(p => p.id === id);
            if (!pin) return;
            this.openPrompt({
                title: this.t('promptRenamePinTitle'), label: this.t('promptPinName'), value: pin.name || this.displayPinName(pin), maxLength: 80,
                onSave: value => {
                    const before = this.snapshot();
                    pin.name = value.slice(0, 80);
                    this.commitHistory(before);
                    this.renderAll();
                    this.toast(this.t('pinRenamed'), 'success', 2200);
                }
            });
        }
        deleteLine(id) {
            const line = this.state.lines.find(l => l.id === id);
            if (!line) return;
            const before = this.snapshot();
            this.state.lines = this.state.lines.filter(l => l.id !== id);
            this.commitHistory(before);
            this.renderAll();
            this.toast(this.t('deletedUndo'), 'success');
        }
        deletePin(id) {
            const pin = this.state.pins.find(p => p.id === id);
            if (!pin) return;
            const before = this.snapshot();
            this.state.pins = this.state.pins.filter(p => p.id !== id);
            this.commitHistory(before);
            this.renderAll();
            this.toast(this.t('deletedUndo'), 'success');
        }
        toggleElementVisibility(kind, id) {
            const arr = kind === 'line' ? this.state.lines : this.state.pins;
            const item = arr.find(x => x.id === id);
            if (!item) return;
            const before = this.snapshot();
            item.visible = !item.visible;
            this.commitHistory(before);
            if (kind === 'line') this.renderLines(); else this.renderPins();
            this.renderElements();
        }
        toggleParcelVisibility(id) {
            const parcel = this.state.parcels.find(p => p.id === id);
            if (!parcel) return;
            const before = this.snapshot();
            parcel.visible = !parcel.visible;
            parcel.updatedAt = new Date().toISOString();
            this.commitHistory(before);
            this.renderParcels();
            this.renderLandList();
            if (this.selectedId === id) this.renderInspector(true);
        }
        requestClearElements() {
            const n = this.state.lines.length + this.state.pins.length;
            if (!n) { this.toast(this.t('nothingToClear'), 'info'); return; }
            this.openConfirm({
                title: this.t('clearElementsTitle'), message: this.t('clearElementsMsg', { n }), confirmLabel: this.t('delete'), danger: true,
                onConfirm: () => {
                    const before = this.snapshot();
                    this.state.lines = []; this.state.pins = [];
                    this.commitHistory(before);
                    this.renderAll();
                    this.toast(this.t('elementsCleared'), 'success');
                }
            });
        }
        requestClearAll() {
            const counts = { parcels: this.state.parcels.length, lines: this.state.lines.length, pins: this.state.pins.length };
            if (!counts.parcels && !counts.lines && !counts.pins) { this.toast(this.t('nothingToClear'), 'info'); return; }
            this.openConfirm({
                title: this.t('clearAllTitle'), message: this.t('clearAllMsg', counts), confirmLabel: this.t('delete'), danger: true,
                onConfirm: () => {
                    const before = this.snapshot();
                    this.editBaseline = null;
                    this.state.parcels = []; this.state.lines = []; this.state.pins = [];
                    this.selectedId = null;
                    if (this.inspector) this.inspector.hidden = true;
                    if (this.app) this.app.classList.remove('inspector-open');
                    this.commitHistory(before);
                    this.renderAll();
                    this.toast(this.t('allCleared'), 'success');
                }
            });
        }
        // ── Import: modal, parsers ──────────────────────────────────────
        openImportModal(files) {
            if (files && files.length) this.pendingFiles = Array.from(files).filter(f => f && typeof f.name === 'string');
            if (!this.pendingFiles) this.pendingFiles = [];
            const max = CFG.MAX_IMPORT_SIZE_MB || 8;
            const html = `<div class="modal modal-md" role="dialog" aria-modal="true">
                <div class="modal-head"><div><h3>${escapeHtml(this.t('importTitleModal'))}</h3><p>${escapeHtml(this.t('importSubtitleModal'))}</p></div>
                <button type="button" class="icon-btn subtle" data-import-close><i class="fa-solid fa-xmark"></i></button></div>
                <div class="modal-body">
                    <div class="dropzone" id="importDropzone" role="button" tabindex="0">
                        <i class="fa-solid fa-cloud-arrow-up"></i>
                        <strong>${escapeHtml(this.t('importDropzoneTitle'))}</strong>
                        <span>${escapeHtml(this.t('importDropzoneDesc', { max }))}</span>
                    </div>
                    <div class="import-tags"><span>JSON</span><span>GeoJSON</span><span>KML</span><span>CSV</span></div>
                    <div id="importFileList" class="import-file-list"></div>
                    <div class="opt-title" style="margin-top:12px">${escapeHtml(this.t('importModeTitle'))}</div>
                    <div class="import-mode-list">
                        <label class="import-option"><input type="radio" name="importMode" value="merge" checked><span>${escapeHtml(this.t('importMerge'))}<small>${escapeHtml(this.t('importMergeDesc'))}</small></span></label>
                        <label class="import-option"><input type="radio" name="importMode" value="replace"><span>${escapeHtml(this.t('importReplace'))}<small>${escapeHtml(this.t('importReplaceDesc'))}</small></span></label>
                    </div>
                </div>
                <div class="modal-foot">
                    <button type="button" class="btn btn-ghost" data-import-close>${escapeHtml(this.t('cancel'))}</button>
                    <button id="importConfirmBtn" type="button" class="btn btn-primary" disabled><i class="fa-solid fa-file-import"></i><span>${escapeHtml(this.t('importConfirm'))}</span></button>
                </div>
            </div>`;
            const overlay = this.openModal(html, { type: 'import', onClose: () => { this.pendingFiles = []; } });
            $$('[data-import-close]', overlay).forEach(b => b.addEventListener('click', () => this.closeModal()));
            const dz = overlay.querySelector('#importDropzone');
            const pick = () => { const inp = byId('fileInput'); if (inp) inp.click(); };
            dz.addEventListener('click', pick);
            dz.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
            ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); dz.classList.add('drag'); }));
            ['dragleave', 'dragend'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
            dz.addEventListener('drop', e => {
                e.preventDefault(); e.stopPropagation();
                dz.classList.remove('drag');
                const dt = e.dataTransfer;
                const list = dt && dt.files ? Array.from(dt.files) : [];
                if (list.length) this.addImportFiles(list);
            });
            overlay.querySelector('#importConfirmBtn').addEventListener('click', () => {
                const files = (this.pendingFiles || []).slice();
                if (!files.length) { this.toast(this.t('importNoFiles'), 'warning'); return; }
                const sel = overlay.querySelector('input[name="importMode"]:checked');
                const mode = sel ? sel.value : 'merge';
                this.closeModal();
                this.importFiles(files, mode);
            });
            this.renderImportFiles(overlay);
        }
        setImportFiles(files) {
            this.pendingFiles = Array.from(files || []).filter(f => f && typeof f.name === 'string');
            if (this.modal && this.modalType === 'import') this.renderImportFiles(this.modal.el);
        }
        addImportFiles(files) {
            const cur = (this.pendingFiles || []).slice();
            const seen = new Set(cur.map(f => `${f.name}|${f.size}|${f.lastModified}`));
            Array.from(files || []).forEach(f => {
                if (!f || typeof f.name !== 'string') return;
                const key = `${f.name}|${f.size}|${f.lastModified}`;
                if (!seen.has(key)) { seen.add(key); cur.push(f); }
            });
            this.pendingFiles = cur;
            if (this.modal && this.modalType === 'import') this.renderImportFiles(this.modal.el);
        }
        renderImportFiles(overlay) {
            overlay = overlay || (this.modal ? this.modal.el : null);
            if (!overlay) return;
            const host = overlay.querySelector('#importFileList');
            const btn = overlay.querySelector('#importConfirmBtn');
            if (!host) return;
            const files = this.pendingFiles || [];
            const maxMb = CFG.MAX_IMPORT_SIZE_MB || 8;
            const max = maxMb * 1024 * 1024;
            if (!files.length) {
                host.innerHTML = `<div class="import-empty">${escapeHtml(this.t('importNoFiles'))}</div>`;
            } else {
                let html = '';
                if (files.length === 1) html += `<div class="import-ready"><i class="fa-solid fa-circle-check"></i> ${escapeHtml(this.t('importFilesReadyOne'))}</div>`;
                else html += `<div class="import-ready"><i class="fa-solid fa-circle-check"></i> ${escapeHtml(this.t('importFilesReady', { n: files.length }))}</div>`;
                files.forEach((f, i) => {
                    const size = f.size < 1024 ? `${f.size} B` : (f.size < 1048576 ? `${(f.size / 1024).toFixed(1)} KB` : `${(f.size / 1048576).toFixed(2)} MB`);
                    const big = f.size > max;
                    html += `<div class="import-file${big ? ' over' : ''}">
                        <i class="fa-solid ${big ? 'fa-triangle-exclamation' : 'fa-file-lines'}"></i>
                        <span><b>${escapeHtml(f.name)}</b><small>${escapeHtml(size)}${big ? ' • ' + escapeHtml(this.t('importTooLarge', { max: maxMb })) : ''}</small></span>
                        <button type="button" data-remove-file="${i}" title="${escapeHtml(this.t('ctxDelete'))}"><i class="fa-solid fa-xmark"></i></button>
                    </div>`;
                });
                host.innerHTML = html;
                $$('[data-remove-file]', host).forEach(b => b.addEventListener('click', () => {
                    const idx = parseInt(b.dataset.removeFile, 10);
                    this.pendingFiles.splice(idx, 1);
                    this.renderImportFiles(overlay);
                }));
            }
            if (btn) btn.disabled = !files.length;
        }
        readFileText(file) {
            return new Promise((resolve, reject) => {
                try {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result || ''));
                    reader.onerror = () => reject(new Error('Read error'));
                    reader.readAsText(file, 'utf-8');
                } catch (err) { reject(err); }
            });
        }
        async importFiles(files, mode) {
            if (!files || !files.length) return;
            const maxMb = CFG.MAX_IMPORT_SIZE_MB || 8;
            const maxBytes = maxMb * 1024 * 1024;
            this.showLoading(this.t('loading'));
            const collected = { parcels: [], lines: [], pins: [] };
            const errors = [];
            for (const file of files) {
                try {
                    if (file.size > maxBytes) throw new Error(this.t('importTooLarge', { max: maxMb }));
                    const text = await this.readFileText(file);
                    const parsed = this.parseImportText(text, file.name || '');
                    collected.parcels.push(...parsed.parcels);
                    collected.lines.push(...parsed.lines);
                    collected.pins.push(...parsed.pins);
                } catch (err) {
                    errors.push(`${file.name || 'file'}: ${err && err.message ? err.message : 'parse error'}`);
                }
            }
            this.hideLoading();
            const total = collected.parcels.length + collected.lines.length + collected.pins.length;
            if (!total) {
                this.toast(errors.length ? this.t('importFailed', { error: errors[0] }) : this.t('importEmpty'), 'warning', 5200);
                return;
            }
            const before = this.snapshot();
            if (mode === 'replace') {
                this.editBaseline = null;
                this.state.parcels = []; this.state.lines = []; this.state.pins = [];
                this.selectedId = null;
                if (this.inspector) this.inspector.hidden = true;
                if (this.app) this.app.classList.remove('inspector-open');
            }
            const startIdx = this.state.parcels.length;
            collected.parcels.forEach((p, i) => {
                if (!p.name) p.name = `${this.t('importedParcelName')} ${startIdx + i + 1}`;
                if (!p.color) p.color = this.nextColor();
                if (!p.code) p.code = this.nextCode();
                this.state.parcels.push(p);
            });
            collected.lines.forEach(l => this.state.lines.push(l));
            collected.pins.forEach(k => this.state.pins.push(k));
            this.commitHistory(before);
            this.renderAll();
            this.fitAll(true);
            if (errors.length) this.toast(this.t('importFailed', { error: errors[0] }), 'warning', 4800);
            this.toast(this.t('importedSummary', { parcels: collected.parcels.length, lines: collected.lines.length, pins: collected.pins.length }), 'success', 4500);
        }
        importData(props) {
            props = props && typeof props === 'object' ? props : {};
            const colorRaw = typeof props.color === 'string' ? props.color.trim() : '';
            const colorOk = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(colorRaw);
            const opRaw = props.opacity != null ? props.opacity : props['fill-opacity'];
            const landUseRaw = props.landUse || props.land_use || props.use;
            const typeRaw = props.kind || props.type || '';
            return {
                name: this.str(props.name || props.title || props.NAME || props.Name, 80),
                owner: this.str(props.owner || props.farmerName || props.farmer || props.farmer_name, 80),
                code: this.str(props.code || props.landCode || props.land_code, 24),
                landUse: LAND_USES.includes(landUseRaw) ? landUseRaw : 'agricultural',
                status: STATUSES.includes(props.status) ? props.status : 'owned',
                color: colorOk ? normColor(colorRaw) : '',
                opacity: isFinite(Number(opRaw)) ? clamp(Number(opRaw), 0.05, 0.75) : (CFG.DEFAULT_OPACITY || 0.28),
                notes: this.str(props.notes || props.description || props.desc, 600),
                visible: props.visible !== false,
                kind: String(typeRaw || '').toLowerCase()
            };
        }
        makeParcelFromImport(coords, data) {
            const c = normalizeCoords(coords, true);
            if (c.length < 3) return null;
            const d = this.importData(data);
            const now = new Date().toISOString();
            return {
                id: uid('p'), name: d.name, owner: d.owner, code: d.code, landUse: d.landUse, status: d.status,
                color: d.color, opacity: d.opacity, notes: d.notes, locked: false, visible: d.visible,
                coords: c, createdAt: now, updatedAt: now
            };
        }
        makeLineFromImport(coords, data) {
            const c = normalizeCoords(coords, false);
            if (c.length < 2) return null;
            const d = this.importData(data);
            const isMeasure = d.kind === 'measure' || d.kind === 'measurement' || d.kind === 'قياس';
            return {
                id: uid('l'), kind: isMeasure ? 'measure' : 'line', name: d.name, autoName: !d.name,
                color: d.color || normColor(isMeasure ? (CFG.DEFAULT_MEASURE_COLOR || '#FBBF24') : (CFG.DEFAULT_LINE_COLOR || '#38BDF8')),
                visible: d.visible, coords: c, createdAt: new Date().toISOString()
            };
        }
        makePinFromImport(lat, lng, data) {
            const a = Number(lat), b = Number(lng);
            if (!isFinite(a) || !isFinite(b) || a < -90 || a > 90 || b < -180 || b > 180) return null;
            const d = this.importData(data);
            return {
                id: uid('k'), name: d.name, lat: +a.toFixed(8), lng: +b.toFixed(8),
                color: d.color || normColor(CFG.DEFAULT_PIN_COLOR || '#F43F5E'), visible: d.visible,
                createdAt: new Date().toISOString()
            };
        }
        legacyCoordsToLatLng(raw, zone, hemi) {
            if (!raw) return [];
            let arr = raw;
            if (typeof raw === 'object' && !Array.isArray(raw)) arr = [raw];
            if (!Array.isArray(arr)) return [];
            const out = [];
            arr.forEach(item => {
                if (Array.isArray(item) && item.length >= 2) {
                    const a = Number(item[0]), b = Number(item[1]);
                    if (!isFinite(a) || !isFinite(b)) return;
                    if (Math.abs(a) <= 90 && Math.abs(b) <= 180) out.push([a, b]);
                    else { const ll = this.utmToLatLng(a, b, zone, hemi); if (ll) out.push(ll); }
                } else if (item && typeof item === 'object') {
                    const latV = item.lat != null ? item.lat : item.latitude;
                    const lngV = item.lng != null ? item.lng : (item.lon != null ? item.lon : item.longitude);
                    if (latV != null && lngV != null) {
                        const a = Number(latV), b = Number(lngV);
                        if (isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) out.push([a, b]);
                    } else if (item.easting != null && item.northing != null) {
                        const z = parseInt(item.utmZone || item.zone, 10) || zone;
                        const h = item.hemisphere || item.utmHemisphere || hemi;
                        const ll = this.utmToLatLng(Number(item.easting), Number(item.northing), z, h);
                        if (ll) out.push(ll);
                    } else if (item.x != null && item.y != null) {
                        const a = Number(item.x), b = Number(item.y);
                        if (Math.abs(a) <= 90 && Math.abs(b) <= 180) out.push([a, b]);
                        else { const ll = this.utmToLatLng(a, b, zone, hemi); if (ll) out.push(ll); }
                    }
                }
            });
            return out;
        }
        parseImportText(text, filename) {
            let clean = String(text || '').replace(/^\uFEFF/, '').trim();
            if (!clean) throw new Error('Empty file');
            const lower = String(filename || '').toLowerCase();
            if (clean[0] === '<') return this.parseKML(clean);
            if (lower.endsWith('.csv')) return this.parseCSVImport(clean);
            if (clean[0] === '{' || clean[0] === '[') {
                let obj;
                try { obj = JSON.parse(clean); }
                catch (err) { throw new Error('Invalid JSON'); }
                return this.parseJSONImport(obj);
            }
            if (clean.includes('<Placemark') || clean.includes('<kml')) return this.parseKML(clean);
            if (clean.includes(',') || lower.endsWith('.txt')) return this.parseCSVImport(clean);
            throw new Error('Unsupported format');
        }
        parseJSONImport(obj) {
            const out = { parcels: [], lines: [], pins: [] };
            if (!obj || typeof obj !== 'object') return out;
            const dz = (obj.settings && parseInt(obj.settings.utmZone, 10)) || this.state.settings.utmZone || 38;
            const dh = (obj.settings && obj.settings.utmHemisphere) || this.state.settings.utmHemisphere || 'N';
            const addParcel = (coords, data) => { const p = this.makeParcelFromImport(coords, data); if (p) out.parcels.push(p); };
            const addLine = (coords, data) => { const l = this.makeLineFromImport(coords, data); if (l) out.lines.push(l); };
            const addPin = (lat, lng, data) => { const k = this.makePinFromImport(lat, lng, data); if (k) out.pins.push(k); };
            const addLegacyParcel = (p) => {
                if (!p || typeof p !== 'object') return;
                const z = parseInt(p.utmZone || p.zone, 10) || dz;
                const h = p.utmHemisphere || p.hemisphere || dh;
                const coords = this.legacyCoordsToLatLng(p.coordinates || p.coords, z, h);
                addParcel(coords, Object.assign({}, p, { owner: p.owner || p.farmerName || p.farmer || '', notes: p.notes || p.description || '' }));
            };
            const addLegacyLine = (l) => {
                if (!l || typeof l !== 'object') return;
                const z = parseInt(l.utmZone || l.zone, 10) || dz;
                const h = l.utmHemisphere || l.hemisphere || dh;
                const coords = this.legacyCoordsToLatLng(l.coordinates || l.coords, z, h);
                addLine(coords, l);
            };
            const addLegacyPin = (p) => {
                if (!p || typeof p !== 'object') return;
                if (p.lat != null && p.lng != null) { addPin(p.lat, p.lng, p); return; }
                if (p.easting != null && p.northing != null) {
                    const ll = this.utmToLatLng(Number(p.easting), Number(p.northing), parseInt(p.utmZone || p.zone, 10) || dz, p.utmHemisphere || p.hemisphere || dh);
                    if (ll) addPin(ll[0], ll[1], p);
                }
            };
            const addFeature = (f) => {
                if (!f || typeof f !== 'object') return;
                const type = f.type;
                if (type === 'FeatureCollection' || Array.isArray(f.features)) { (f.features || []).forEach(addFeature); return; }
                if (type === 'Feature') {
                    if (!f.geometry) return;
                    addFeature(Object.assign({}, f.geometry, { properties: f.properties || {}, id: f.id }));
                    return;
                }
                if (type === 'GeometryCollection') {
                    (f.geometries || []).forEach(g => addFeature(Object.assign({}, g, { properties: f.properties || {} })));
                    return;
                }
                const props = Object.assign({}, f.properties || {});
                // copy non-geometry top-level keys for legacy-like features
                ['name', 'owner', 'farmerName', 'code', 'color', 'landUse', 'status', 'opacity', 'notes', 'description', 'kind', 'visible'].forEach(k => {
                    if (props[k] == null && f[k] != null) props[k] = f[k];
                });
                if (type === 'Polygon' && Array.isArray(f.coordinates)) {
                    const ring = f.coordinates[0] || [];
                    addParcel(ring.map(c => [Number(c[1]), Number(c[0])]), props);
                    return;
                }
                if (type === 'MultiPolygon' && Array.isArray(f.coordinates)) {
                    f.coordinates.forEach(poly => { const ring = (poly && poly[0]) || []; addParcel(ring.map(c => [Number(c[1]), Number(c[0])]), props); });
                    return;
                }
                if (type === 'LineString' && Array.isArray(f.coordinates)) {
                    addLine(f.coordinates.map(c => [Number(c[1]), Number(c[0])]), props);
                    return;
                }
                if (type === 'MultiLineString' && Array.isArray(f.coordinates)) {
                    f.coordinates.forEach(l => addLine(l.map(c => [Number(c[1]), Number(c[0])]), props));
                    return;
                }
                if (type === 'Point' && Array.isArray(f.coordinates)) { addPin(f.coordinates[1], f.coordinates[0], props); return; }
                if (type === 'MultiPoint' && Array.isArray(f.coordinates)) { f.coordinates.forEach(c => addPin(c[1], c[0], props)); return; }
                addLegacyParcel(f);
            };
            if (Array.isArray(obj)) {
                const first = obj[0];
                if (Array.isArray(first) && first.length >= 2 && !Array.isArray(first[0]) && typeof first[0] !== 'object' && obj.length >= 3) {
                    // bare coordinate ring [[lat,lng], ...] or [[lng,lat], ...] — assume GeoJSON-like [lng,lat]
                    const nums = obj.map(c => [Number(c[1]), Number(c[0])]);
                    if (nums.every(c => isFinite(c[0]) && isFinite(c[1]) && Math.abs(c[0]) <= 90)) addParcel(nums, {});
                    return out;
                }
                obj.forEach(item => addFeature(item));
                return out;
            }
            if (obj.type === 'FeatureCollection' || obj.type === 'Feature' || obj.type === 'GeometryCollection' ||
                ['Polygon', 'MultiPolygon', 'LineString', 'MultiLineString', 'Point', 'MultiPoint'].includes(obj.type)) {
                addFeature(obj);
                return out;
            }
            if (Array.isArray(obj.parcels) || Array.isArray(obj.lines) || Array.isArray(obj.pins)) {
                (obj.parcels || []).forEach(addLegacyParcel);
                (obj.lines || []).forEach(addLegacyLine);
                (obj.pins || []).forEach(addLegacyPin);
                return out;
            }
            if (Array.isArray(obj.polygons)) {
                obj.polygons.forEach(addLegacyParcel);
                (obj.lines || []).forEach(addLegacyLine);
                (obj.pins || []).forEach(addLegacyPin);
                return out;
            }
            if (Array.isArray(obj.features)) { obj.features.forEach(addFeature); return out; }
            if (obj.coordinates || obj.coords) { addLegacyParcel(obj); return out; }
            return out;
        }
        parseKmlCoordText(text, closed) {
            const tuples = String(text || '').trim().split(/\s+/).filter(Boolean);
            const coords = [];
            tuples.forEach(t => {
                const parts = t.split(',').map(Number);
                if (parts.length >= 2 && isFinite(parts[0]) && isFinite(parts[1])) {
                    const lat = parts[1], lng = parts[0];
                    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) coords.push([lat, lng]);
                }
            });
            if (closed && coords.length > 1) {
                const a = coords[0], b = coords[coords.length - 1];
                if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) coords.pop();
            }
            return coords;
        }
        parseKML(text) {
            const out = { parcels: [], lines: [], pins: [] };
            const doc = new DOMParser().parseFromString(text, 'application/xml');
            if (!doc || doc.getElementsByTagName('parsererror').length) throw new Error('Invalid KML');
            const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
            if (!placemarks.length) throw new Error('No placemarks found');
            placemarks.forEach(pm => {
                const all = tag => Array.from(pm.getElementsByTagName(tag));
                const nameEl = all('name')[0];
                const descEl = all('description')[0];
                const name = nameEl ? nameEl.textContent.trim().slice(0, 80) : '';
                const desc = descEl ? descEl.textContent.trim().slice(0, 600) : '';
                const data = { name, notes: desc, description: desc };
                all('Data').forEach(d => {
                    const key = d.getAttribute('name');
                    const valEl = d.getElementsByTagName('value')[0];
                    if (key && valEl) data[key] = valEl.textContent.trim();
                });
                const polys = all('Polygon');
                polys.forEach((poly, i) => {
                    const cEl = poly.getElementsByTagName('coordinates')[0];
                    if (!cEl) return;
                    const coords = this.parseKmlCoordText(cEl.textContent, true);
                    const d = Object.assign({}, data, { name: polys.length > 1 && name ? `${name} ${i + 1}` : name });
                    const p = this.makeParcelFromImport(coords, d);
                    if (p) out.parcels.push(p);
                });
                const lsEls = all('LineString');
                lsEls.forEach((ls, i) => {
                    const cEl = ls.getElementsByTagName('coordinates')[0];
                    if (!cEl) return;
                    const coords = this.parseKmlCoordText(cEl.textContent, false);
                    const d = Object.assign({}, data, { name: lsEls.length > 1 && name ? `${name} ${i + 1}` : name });
                    const l = this.makeLineFromImport(coords, d);
                    if (l) out.lines.push(l);
                });
                const pts = all('Point');
                pts.forEach(pt => {
                    const cEl = pt.getElementsByTagName('coordinates')[0];
                    if (!cEl) return;
                    const parts = cEl.textContent.trim().split(/[\s,]+/).map(Number);
                    if (parts.length >= 2 && isFinite(parts[0]) && isFinite(parts[1])) {
                        const k = this.makePinFromImport(parts[1], parts[0], data);
                        if (k) out.pins.push(k);
                    }
                });
            });
            return out;
        }
        parseCSVText(text) {
            const src = String(text || '').replace(/^\uFEFF/, '');
            const firstLine = src.split(/\r?\n/).find(l => l.trim()) || '';
            const counts = { ',': 0, ';': 0, '\t': 0 };
            let inQ = false;
            for (let i = 0; i < firstLine.length; i++) {
                const ch = firstLine[i];
                if (ch === '"') inQ = !inQ;
                else if (!inQ && counts[ch] != null) counts[ch]++;
            }
            let delim = ',';
            if (counts[';'] > counts[delim]) delim = ';';
            if (counts['\t'] > counts[delim]) delim = '\t';
            const rows = [];
            let row = [], cur = '', quoted = false;
            for (let i = 0; i < src.length; i++) {
                const ch = src[i];
                if (quoted) {
                    if (ch === '"') {
                        if (src[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
                    } else cur += ch;
                } else if (ch === '"' && cur === '') {
                    quoted = true;
                } else if (ch === delim) {
                    row.push(cur); cur = '';
                } else if (ch === '\n') {
                    row.push(cur); cur = ''; rows.push(row); row = [];
                } else if (ch === '\r') {
                    // ignore CR; LF handles newline
                } else {
                    cur += ch;
                }
            }
            if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
            return rows.filter(r => r.some(c => String(c).trim() !== ''));
        }
        parseCSVImport(text) {
            const rows = this.parseCSVText(text);
            if (rows.length < 2) throw new Error('CSV has no data rows');
            const header = rows[0].map(h => String(h || '').replace(/^\uFEFF/, '').trim().toLowerCase());
            const idxOf = names => {
                for (let i = 0; i < header.length; i++) if (names.includes(header[i])) return i;
                return -1;
            };
            const latI = idxOf(['lat', 'latitude', 'y_lat', 'خط العرض']);
            const lngI = idxOf(['lng', 'lon', 'long', 'longitude', 'x_lng', 'خط الطول']);
            const eI = idxOf(['easting', 'utm_easting', 'east', 'e', 'x', 'utm_e']);
            const nI = idxOf(['northing', 'utm_northing', 'north', 'n', 'y', 'utm_n']);
            const typeI = idxOf(['type', 'kind', 'geometry', 'feature', 'feature_type']);
            const idI = idxOf(['id', 'parcel_id', 'group', 'group_id', 'fid']);
            const nameI = idxOf(['name', 'title', 'land_name', 'اسم']);
            const ownerI = idxOf(['owner', 'farmer', 'farmer_name', 'مالك']);
            const codeI = idxOf(['code', 'land_code', 'رمز']);
            const colorI = idxOf(['color', 'colour', 'لون']);
            const useI = idxOf(['land_use', 'landuse', 'use', 'landuse']);
            const statusI = idxOf(['status', 'حالة']);
            const notesI = idxOf(['notes', 'note', 'description', 'desc', 'ملاحظات']);
            const hasLatLng = latI >= 0 && lngI >= 0;
            const hasEN = eI >= 0 && nI >= 0;
            if (!hasLatLng && !hasEN) throw new Error('No coordinate columns found');
            const s = this.state.settings;
            const parseNum = v => {
                const cleaned = normalizeDigits(String(v == null ? '' : v)).replace(/\s+/g, '').replace(',', '.');
                if (cleaned === '') return NaN;
                const n = Number(cleaned);
                return isFinite(n) ? n : NaN;
            };
            const groups = new Map();
            for (let r = 1; r < rows.length; r++) {
                const row = rows[r];
                const cell = i => (i >= 0 && i < row.length && row[i] != null) ? String(row[i]).trim() : '';
                let lat = NaN, lng = NaN;
                if (hasLatLng) {
                    lat = parseNum(cell(latI)); lng = parseNum(cell(lngI));
                    if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) { lat = NaN; lng = NaN; }
                }
                if ((!isFinite(lat) || !isFinite(lng)) && hasEN) {
                    const e = parseNum(cell(eI)), n = parseNum(cell(nI));
                    if (isFinite(e) && isFinite(n) && e >= 100000 && e <= 1000000 && n >= 0 && n <= 10000000) {
                        const ll = this.utmToLatLng(e, n, s.utmZone, s.utmHemisphere);
                        if (ll) { lat = ll[0]; lng = ll[1]; }
                    }
                }
                if (!isFinite(lat) || !isFinite(lng)) continue;
                const typeRaw = cell(typeI).toLowerCase().replace(/[\s_-]+/g, '');
                let type = '';
                if (['parcel', 'polygon', 'multipolygon', 'land', 'أرض', 'ارض'].includes(typeRaw)) type = 'parcel';
                else if (['line', 'linestring', 'multilinestring', 'route', 'خط', 'مسار'].includes(typeRaw)) type = 'line';
                else if (['measure', 'measurement', 'قياس', 'مسافة'].includes(typeRaw)) type = 'measure';
                else if (['pin', 'point', 'marker', 'multipoint', 'علامة', 'دبوس'].includes(typeRaw)) type = 'pin';
                const id = cell(idI);
                const name = cell(nameI);
                const code = cell(codeI);
                const key = id || `${type}|${name}|${code}|${cell(ownerI)}`;
                let g = groups.get(key);
                if (!g) {
                    g = {
                        type, id, name, owner: cell(ownerI), code, landUse: cell(useI), status: cell(statusI),
                        color: cell(colorI), notes: cell(notesI), points: []
                    };
                    groups.set(key, g);
                }
                g.points.push([+lat.toFixed(8), +lng.toFixed(8)]);
            }
            const out = { parcels: [], lines: [], pins: [] };
            groups.forEach(g => {
                const data = {
                    name: g.name, owner: g.owner, code: g.code, color: g.color, landUse: g.landUse,
                    status: g.status, notes: g.notes, kind: g.type
                };
                if (g.type === 'pin') {
                    g.points.forEach(pt => { const k = this.makePinFromImport(pt[0], pt[1], data); if (k) out.pins.push(k); });
                    return;
                }
                if (g.type === 'parcel' || (!g.type && g.points.length >= 3)) {
                    const p = this.makeParcelFromImport(g.points, data);
                    if (p) { out.parcels.push(p); return; }
                    if (g.points.length >= 2) { const l = this.makeLineFromImport(g.points, data); if (l) out.lines.push(l); }
                    return;
                }
                if (g.type === 'line' || g.type === 'measure' || (!g.type && g.points.length === 2)) {
                    const l = this.makeLineFromImport(g.points, data);
                    if (l) out.lines.push(l);
                    return;
                }
                if (g.points.length === 1) {
                    const k = this.makePinFromImport(g.points[0][0], g.points[0][1], data);
                    if (k) out.pins.push(k);
                }
            });
            return out;
        }
        // ── Print modal & report engine orchestration ───────────────────
        getPaperDimsMm(paper, orientation) {
            const sizes = CFG.PAPER_SIZES || {};
            const def = sizes[paper] || sizes.A4 || { width: 297, height: 210 };
            const a = Math.max(def.width, def.height), b = Math.min(def.width, def.height);
            return orientation === 'portrait' ? { w: b, h: a } : { w: a, h: b };
        }
        openPrintModal(opts) {
            const total = this.state.parcels.length + this.state.lines.length + this.state.pins.length;
            if (!total) { this.toast(this.t('printNothing'), 'warning'); return; }
            opts = opts || {};
            const selected = this.getSelectedParcel();
            let scope = opts.scope === 'selected' || opts.scope === 'view' ? opts.scope : 'all';
            if (scope === 'selected' && !selected) scope = 'all';
            this.printScope = scope;
            this.printCanvas = null;
            this.printCanvases = [];
            this.printSeq = 0;
            this.printBusy = false;
            const prefs = Object.assign({}, PRINT_DEFAULTS, this.state.print || {});
            const paper = (CFG.PAPER_SIZES && CFG.PAPER_SIZES[prefs.paper]) ? prefs.paper : 'A4';
            const orient = prefs.orientation === 'portrait' ? 'portrait' : 'landscape';
            const basemap = (prefs.basemap && CFG.BASEMAPS && CFG.BASEMAPS[prefs.basemap]) ? prefs.basemap : (this.state.settings.basemap || CFG.DEFAULT_BASEMAP || 'hybrid');
            const bms = CFG.BASEMAPS || {};
            const paperOpts = Object.keys(CFG.PAPER_SIZES || { A4: 1, A3: 1, A5: 1 }).map(k => `<option value="${escapeHtml(k)}"${k === paper ? ' selected' : ''}>${escapeHtml(k)} (${CFG.PAPER_SIZES && CFG.PAPER_SIZES[k] ? Math.max(CFG.PAPER_SIZES[k].width, CFG.PAPER_SIZES[k].height) + '×' + Math.min(CFG.PAPER_SIZES[k].width, CFG.PAPER_SIZES[k].height) : ''} mm)</option>`).join('');
            const bmOpts = Object.keys(bms).map(k => {
                const name = this.lang === 'ar' ? (bms[k].nameAr || bms[k].nameEn || k) : (bms[k].nameEn || bms[k].nameAr || k);
                return `<option value="${escapeHtml(k)}"${k === basemap ? ' selected' : ''}>${escapeHtml(name)}</option>`;
            }).join('');
            const html = `<div class="modal modal-lg" role="dialog" aria-modal="true" aria-label="${escapeHtml(this.t('printModalTitle'))}">
                <div class="modal-head">
                    <div><h3>${escapeHtml(this.t('printModalTitle'))}</h3><p>${escapeHtml(this.t('printModalSubtitle'))}</p></div>
                    <button type="button" class="icon-btn subtle" data-print-close title="${escapeHtml(this.t('close'))}"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="print-modal-body">
                    <div class="print-preview" id="printPreview">
                        <div class="print-preview-inner" id="printPreviewInner"></div>
                        <div class="print-preview-loading" id="printPreviewLoading">
                            <i class="fa-solid fa-circle-notch fa-spin"></i>
                            <span>${escapeHtml(this.t('renderingPreview'))}</span>
                        </div>
                    </div>
                    <div class="print-options" id="printOptions">
                        <div class="opt-group">
                            <span class="opt-title">${escapeHtml(this.t('printScope'))}</span>
                            <div class="seg-options" id="printScopeSeg">
                                <button type="button" data-print-scope="all" class="${scope === 'all' ? 'active' : ''}">${escapeHtml(this.t('scopeAll'))}</button>
                                <button type="button" data-print-scope="selected" class="${scope === 'selected' ? 'active' : ''}"${selected ? '' : ' disabled'}>${escapeHtml(this.t('scopeSelected'))}</button>
                                <button type="button" data-print-scope="view" class="${scope === 'view' ? 'active' : ''}">${escapeHtml(this.t('scopeView'))}</button>
                            </div>
                        </div>
                        <div class="opt-group opt-grid-2">
                            <div class="field">
                                <label for="printPaper">${escapeHtml(this.t('printPaper'))}</label>
                                <select id="printPaper">${paperOpts}</select>
                            </div>
                            <div class="field">
                                <label for="printBasemap">${escapeHtml(this.t('printBasemap'))}</label>
                                <select id="printBasemap">${bmOpts}</select>
                            </div>
                        </div>
                        <div class="opt-group">
                            <span class="opt-title">${escapeHtml(this.t('printOrientation'))}</span>
                            <div class="seg-options" id="printOrientSeg" style="grid-template-columns:repeat(2,1fr)">
                                <button type="button" data-print-orient="landscape" class="${orient === 'landscape' ? 'active' : ''}">${escapeHtml(this.t('orientLandscape'))}</button>
                                <button type="button" data-print-orient="portrait" class="${orient === 'portrait' ? 'active' : ''}">${escapeHtml(this.t('orientPortrait'))}</button>
                            </div>
                        </div>
                        <div class="opt-group">
                            <div class="field"><label for="printTitle">${escapeHtml(this.t('printTitleField'))}</label>
                                <input type="text" id="printTitle" maxlength="90" value="${escapeHtml(prefs.title || '')}" placeholder="${escapeHtml(this.t('reportTitle'))}" autocomplete="off"></div>
                            <div class="field" style="margin-bottom:0"><label for="printSubtitle">${escapeHtml(this.t('printSubtitleField'))}</label>
                                <input type="text" id="printSubtitle" maxlength="140" value="${escapeHtml(prefs.subtitle || '')}" placeholder="${escapeHtml(this.t('reportSub'))}" autocomplete="off"></div>
                        </div>
                        <div class="opt-group">
                            <span class="opt-title">${escapeHtml(this.t('printOptions'))}</span>
                            <div class="opt-checks">
                                <label class="check-row"><input type="checkbox" id="optTable"${prefs.includeTable ? ' checked' : ''}><span>${escapeHtml(this.t('optTable'))}</span></label>
                                <label class="check-row"><input type="checkbox" id="optSummary"${prefs.includeSummary ? ' checked' : ''}><span>${escapeHtml(this.t('optSummary'))}</span></label>
                                <label class="check-row"><input type="checkbox" id="optMeasurements"${prefs.includeMeasurements ? ' checked' : ''}><span>${escapeHtml(this.t('optMeasurements'))}</span></label>
                                <label class="check-row"><input type="checkbox" id="optLabels"${prefs.includeLabels ? ' checked' : ''}><span>${escapeHtml(this.t('optLabels'))}</span></label>
                                <label class="check-row"><input type="checkbox" id="optHQ"${prefs.highQuality ? ' checked' : ''}><span>${escapeHtml(this.t('optHQ'))}</span></label>
                            </div>
                        </div>
                        <div class="opt-note"><i class="fa-solid fa-circle-info"></i><span>${escapeHtml(this.t('printNote'))}</span></div>
                    </div>
                </div>
                <div class="print-modal-foot">
                    <span class="print-meta" id="printMeta"></span>
                    <span class="spacer"></span>
                    <button type="button" class="btn btn-ghost" id="printPngBtn"><i class="fa-regular fa-image"></i><span>${escapeHtml(this.t('downloadPng'))}</span></button>
                    <button type="button" class="btn btn-soft" id="printPdfBtn"><i class="fa-regular fa-file-pdf"></i><span>${escapeHtml(this.t('downloadPdf'))}</span></button>
                    <button type="button" class="btn btn-primary" id="printNowBtn"><i class="fa-solid fa-print"></i><span>${escapeHtml(this.t('printNow'))}</span></button>
                </div>
            </div>`;
            let overlay;
            try {
                overlay = this.openModal(html, {
                    type: 'print', focus: false,
                    onClose: () => {
                        clearTimeout(this.printTimer); this.printTimer = null;
                        this.printSeq++; this.printCanvas = null; this.printCanvases = []; this.printBusy = false;
                    }
                });
            } catch (err) { console.error('Could not open print modal:', err); this.toast(this.t('printFailed'), 'error'); return; }
            $$('[data-print-close]', overlay).forEach(b => b.addEventListener('click', () => this.closeModal()));
            $$('#printScopeSeg [data-print-scope]', overlay).forEach(btn => btn.addEventListener('click', () => {
                if (btn.disabled) return;
                this.printScope = btn.dataset.printScope;
                $$('#printScopeSeg [data-print-scope]', overlay).forEach(b => b.classList.toggle('active', b === btn));
                this.schedulePrintPreview(120);
            }));
            $$('#printOrientSeg [data-print-orient]', overlay).forEach(btn => btn.addEventListener('click', () => {
                $$('#printOrientSeg [data-print-orient]', overlay).forEach(b => b.classList.toggle('active', b === btn));
                this.onPrintOptionChanged();
            }));
            const onOpt = () => this.onPrintOptionChanged();
            $$('input[type="text"]', overlay).forEach(el => el.addEventListener('input', onOpt));
            $$('select, input[type="checkbox"]', overlay).forEach(el => el.addEventListener('change', onOpt));
            const nowBtn = overlay.querySelector('#printNowBtn');
            const pdfBtn = overlay.querySelector('#printPdfBtn');
            const pngBtn = overlay.querySelector('#printPngBtn');
            if (nowBtn) nowBtn.addEventListener('click', () => this.printNow());
            if (pdfBtn) pdfBtn.addEventListener('click', () => this.downloadPrintPDF());
            if (pngBtn) pngBtn.addEventListener('click', () => this.downloadPrintPNG());
            this.updatePrintMeta();
            this.schedulePrintPreview(160);
        }
        readPrintForm() {
            const overlay = this.modal ? this.modal.el : null;
            const q = sel => (overlay ? overlay.querySelector(sel) : null);
            const val = (id, fb) => { const el = overlay ? overlay.querySelector('#' + id) : null; return el ? el.value : fb; };
            const chk = (id, fb) => { const el = overlay ? overlay.querySelector('#' + id) : null; return el ? !!el.checked : fb; };
            const activeScope = q('#printScopeSeg [data-print-scope].active');
            const activeOrient = q('#printOrientSeg [data-print-orient].active');
            const prefs = Object.assign({}, PRINT_DEFAULTS, this.state.print || {});
            const paperRaw = val('printPaper', prefs.paper || 'A4');
            const paper = (CFG.PAPER_SIZES && CFG.PAPER_SIZES[paperRaw]) ? paperRaw : 'A4';
            const basemapRaw = val('printBasemap', prefs.basemap || this.state.settings.basemap || 'hybrid');
            const basemap = (CFG.BASEMAPS && CFG.BASEMAPS[basemapRaw]) ? basemapRaw : (this.state.settings.basemap || CFG.DEFAULT_BASEMAP || 'hybrid');
            return {
                scope: activeScope ? activeScope.dataset.printScope : (this.printScope || 'all'),
                paper,
                orientation: activeOrient ? activeOrient.dataset.printOrient : (prefs.orientation === 'portrait' ? 'portrait' : 'landscape'),
                basemap,
                title: String(val('printTitle', prefs.title || '')).trim().slice(0, 90),
                subtitle: String(val('printSubtitle', prefs.subtitle || '')).trim().slice(0, 140),
                includeTable: chk('optTable', prefs.includeTable !== false),
                includeSummary: chk('optSummary', prefs.includeSummary !== false),
                includeMeasurements: chk('optMeasurements', prefs.includeMeasurements !== false),
                includeLabels: chk('optLabels', prefs.includeLabels !== false),
                highQuality: chk('optHQ', prefs.highQuality !== false)
            };
        }
        writePrintPrefsFromForm() {
            const f = this.readPrintForm();
            this.state.print = Object.assign({}, PRINT_DEFAULTS, {
                paper: f.paper, orientation: f.orientation, basemap: f.basemap, title: f.title, subtitle: f.subtitle,
                includeTable: f.includeTable, includeSummary: f.includeSummary, includeMeasurements: f.includeMeasurements,
                includeLabels: f.includeLabels, highQuality: f.highQuality
            });
            this.scheduleSave(false);
        }
        onPrintOptionChanged() {
            if (!this.modal || this.modalType !== 'print') return;
            this.writePrintPrefsFromForm();
            this.updatePrintMeta();
            this.schedulePrintPreview(420);
        }
        updatePrintMeta() {
            const el = byId('printMeta');
            if (!el || !this.modal || this.modalType !== 'print') return;
            const f = this.readPrintForm();
            const dpi = Math.round((CFG.PRINT_DPI || 150) * (f.highQuality ? (CFG.PRINT_QUALITY_SCALE || 2) : 1));
            let meta = this.t('printMeta', {
                paper: f.paper, orient: this.t(f.orientation === 'portrait' ? 'orientPortrait' : 'orientLandscape'), dpi
            });
            if (this.printCanvases && this.printCanvases.length > 1) {
                meta += ' • ' + this.t('printPagesCount', { n: this.printCanvases.length });
            }
            el.textContent = meta;
        }
        renderPrintPreviewPages(inner, pages) {
            if (!inner) return;
            inner.replaceChildren();
            const total = pages.length;
            pages.forEach((canvas, idx) => {
                const wrap = document.createElement('div');
                wrap.className = 'print-page';
                canvas.setAttribute('aria-label', this.t('printPageLabel', { page: idx + 1, total }));
                wrap.appendChild(canvas);
                if (total > 1) {
                    const chip = document.createElement('span');
                    chip.className = 'print-page-chip';
                    chip.textContent = this.t('printPageLabel', { page: idx + 1, total });
                    wrap.appendChild(chip);
                }
                inner.appendChild(wrap);
            });
            inner.classList.toggle('is-multi', total > 1);
        }
        showPrintLoading(loading, text) {
            const el = byId('printPreviewLoading');
            if (el) {
                el.hidden = !loading;
                const icon = el.querySelector('i');
                const txt = el.querySelector('span');
                if (icon) icon.className = 'fa-solid fa-circle-notch fa-spin';
                if (txt) txt.textContent = text || this.t('renderingPreview');
            }
            ['printPngBtn', 'printPdfBtn', 'printNowBtn'].forEach(id => {
                const b = byId(id);
                if (b) b.disabled = !!loading;
            });
        }
        showPrintError(text) {
            this.showPrintLoading(false);
            const el = byId('printPreviewLoading');
            if (!el) return;
            el.hidden = false;
            const icon = el.querySelector('i');
            const txt = el.querySelector('span');
            if (icon) icon.className = 'fa-solid fa-triangle-exclamation';
            if (txt) txt.textContent = text || this.t('previewError');
        }
        buildPrintRenderOptions() {
            const f = this.readPrintForm();
            const selected = this.getSelectedParcel();
            const scope = (f.scope === 'selected' && selected) ? 'selected' : (f.scope === 'view' ? 'view' : 'all');
            let parcels = [], lines = [], pins = [];
            if (scope === 'selected' && selected) {
                parcels = [selected];
            } else {
                parcels = this.state.parcels.filter(p => p.visible);
                lines = this.state.lines.filter(l => l.visible);
                pins = this.state.pins.filter(p => p.visible);
                if (!parcels.length && !lines.length && !pins.length) {
                    parcels = this.state.parcels.slice(); lines = this.state.lines.slice(); pins = this.state.pins.slice();
                }
            }
            const s = this.state.settings;
            const d = new Date();
            const dateText = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
            return {
                language: this.lang, paper: f.paper, orientation: f.orientation,
                quality: f.highQuality ? (CFG.PRINT_QUALITY_SCALE || 2) : 1,
                title: f.title, subtitle: f.subtitle, projectName: this.state.projectName, dateText,
                scope, parcels, lines, pins, basemap: f.basemap,
                includeTable: f.includeTable, includeSummary: f.includeSummary,
                includeMeasurements: f.includeMeasurements, includeLabels: f.includeLabels,
                utmZone: s.utmZone, utmHemisphere: s.utmHemisphere, view: this.getMapView(), selectedId: selected ? selected.id : null
            };
        }
        schedulePrintPreview(delay) {
            if (!this.modal || this.modalType !== 'print') return Promise.resolve(null);
            clearTimeout(this.printTimer);
            this.printTimer = null;
            const seq = ++this.printSeq;
            this.printCanvas = null;
            this.printCanvases = [];
            this.showPrintLoading(true, this.t('renderingPreview'));
            this.updatePrintMeta();
            return new Promise(resolve => {
                this.printTimer = setTimeout(async () => {
                    this.printTimer = null;
                    try {
                        const options = this.buildPrintRenderOptions();
                        if (!window.PrintEngine || typeof window.PrintEngine.render !== 'function') throw new Error('Print engine unavailable');
                        const pages = (typeof window.PrintEngine.renderPages === 'function')
                            ? await window.PrintEngine.renderPages(options)
                            : [await window.PrintEngine.render(options)];
                        const list = Array.isArray(pages) ? pages.filter(Boolean) : [];
                        if (!list.length) throw new Error('Print engine returned no pages');
                        if (seq !== this.printSeq || !this.modal || this.modalType !== 'print') { resolve(null); return; }
                        this.printCanvases = list;
                        this.printCanvas = list[0];
                        const inner = byId('printPreviewInner');
                        if (inner) this.renderPrintPreviewPages(inner, list);
                        this.showPrintLoading(false);
                        this.updatePrintMeta();
                        resolve(list[0]);
                    } catch (err) {
                        console.error('Print preview failed:', err);
                        if (seq === this.printSeq && this.modal && this.modalType === 'print') {
                            this.printCanvas = null;
                            this.printCanvases = [];
                            this.showPrintError(this.t('previewError'));
                        }
                        resolve(null);
                    }
                }, delay == null ? 260 : delay);
            });
        }
        async ensurePrintPages() {
            if (this.printCanvases && this.printCanvases.length) return this.printCanvases;
            if (this.printCanvas) return [this.printCanvas];
            if (!this.modal || this.modalType !== 'print') return null;
            const first = await this.schedulePrintPreview(0);
            if (!first) return null;
            return (this.printCanvases && this.printCanvases.length) ? this.printCanvases : [first];
        }
        async ensurePrintCanvas() {
            if (this.printCanvas) return this.printCanvas;
            const pages = await this.ensurePrintPages();
            return pages ? pages[0] : null;
        }
        async printNow() {
            if (this.printBusy) return;
            const pages = await this.ensurePrintPages();
            if (!pages || !pages.length) { this.toast(this.t('printFailed'), 'error'); return; }
            this.printBusy = true;
            let style = null, out = null;
            try {
                const f = this.readPrintForm();
                const dims = this.getPaperDimsMm(f.paper, f.orientation);
                style = document.createElement('style');
                style.id = 'printPageStyle';
                style.textContent = `@page { size: ${dims.w}mm ${dims.h}mm; margin: 0; }` +
                    `#printOutput canvas { width: ${dims.w}mm !important; height: ${dims.h}mm !important; break-after: page; page-break-after: always; }` +
                    `#printOutput canvas:last-child { break-after: auto; page-break-after: auto; }`;
                document.head.appendChild(style);
                out = byId('printOutput');
                if (out) {
                    out.innerHTML = '';
                    pages.forEach(canvas => {
                        const clone = document.createElement('canvas');
                        clone.width = canvas.width; clone.height = canvas.height;
                        const cctx = clone.getContext('2d');
                        cctx.fillStyle = '#ffffff'; cctx.fillRect(0, 0, clone.width, clone.height);
                        cctx.drawImage(canvas, 0, 0);
                        out.appendChild(clone);
                    });
                }
                await new Promise(r => setTimeout(r, 80));
                const cleanup = () => {
                    try { const o = byId('printOutput'); if (o) o.innerHTML = ''; } catch (err) { /* ignore */ }
                    try { if (style && style.parentNode) style.parentNode.removeChild(style); } catch (err) { /* ignore */ }
                };
                window.addEventListener('afterprint', cleanup, { once: true });
                try { window.print(); } catch (err) { console.error('window.print failed:', err); cleanup(); }
                setTimeout(cleanup, 2000);
            } catch (err) {
                console.error('Printing failed:', err);
                this.toast(this.t('printFailed'), 'error');
                try { if (style && style.parentNode) style.parentNode.removeChild(style); } catch (e) { /* ignore */ }
            } finally {
                this.printBusy = false;
            }
        }
        async downloadPrintPDF() {
            if (this.printBusy) return;
            const pages = await this.ensurePrintPages();
            if (!pages || !pages.length) { this.toast(this.t('printFailed'), 'error'); return; }
            this.printBusy = true;
            try {
                const jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : window.jsPDF;
                if (!jsPDFCtor) { this.toast(this.t('pdfUnavailable'), 'error'); return; }
                const f = this.readPrintForm();
                const dims = this.getPaperDimsMm(f.paper, f.orientation);
                const orient = dims.w >= dims.h ? 'landscape' : 'portrait';
                const pdf = new jsPDFCtor({
                    orientation: orient, unit: 'mm',
                    format: [dims.w, dims.h], compress: true
                });
                try {
                    pdf.setProperties({
                        title: f.title || this.t('reportTitle'), subject: f.subtitle || this.t('reportSub'),
                        author: 'Misaaha', creator: 'Misaaha v' + (CFG.VERSION || '3.0')
                    });
                } catch (err) { /* ignore metadata errors */ }
                pages.forEach((canvas, idx) => {
                    if (idx > 0) pdf.addPage([dims.w, dims.h], orient);
                    let imgData, fmt = 'JPEG';
                    try { imgData = canvas.toDataURL('image/jpeg', 0.94); }
                    catch (err) { imgData = canvas.toDataURL('image/png'); fmt = 'PNG'; }
                    pdf.addImage(imgData, fmt, 0, 0, dims.w, dims.h, undefined, 'FAST');
                });
                const name = this.buildFilename('report', 'pdf');
                pdf.save(name);
                this.toast(pages.length > 1 ? this.t('pdfDoneMulti', { n: pages.length }) : this.t('pdfDone'), 'success');
            } catch (err) {
                console.error('PDF export failed:', err);
                this.toast(this.t('pdfFailed'), 'error');
            } finally {
                this.printBusy = false;
            }
        }
        async downloadPrintPNG() {
            if (this.printBusy) return;
            const pages = await this.ensurePrintPages();
            if (!pages || !pages.length) { this.toast(this.t('printFailed'), 'error'); return; }
            this.printBusy = true;
            try {
                const total = pages.length;
                for (let i = 0; i < total; i++) {
                    const canvas = pages[i];
                    const name = total > 1 ? this.buildFilename(`report_p${i + 1}`, 'png') : this.buildFilename('report', 'png');
                    await new Promise((resolve, reject) => {
                        canvas.toBlob(blob => {
                            if (!blob) { reject(new Error('toBlob failed')); return; }
                            this.downloadBlob(blob, name);
                            resolve();
                        }, 'image/png');
                    });
                    if (i < total - 1) await new Promise(r => setTimeout(r, 350));
                }
                this.toast(total > 1 ? this.t('pngDoneMulti', { n: total }) : this.t('pngDone'), 'success');
            } catch (err) {
                console.error('PNG export failed:', err);
                this.toast(this.t('pngFailed'), 'error');
            } finally {
                this.printBusy = false;
            }
        }
        // ── Help modal ──────────────────────────────────────────────────
        openHelpModal() {
            const sc = (label, keys) => `<div><span>${escapeHtml(label)}</span><span><kbd>${keys}</kbd></span></div>`;
            const cards = [
                { icon: 'fa-draw-polygon', title: 'helpCardDrawTitle', text: 'helpCardDrawText' },
                { icon: 'fa-arrows-up-down-left-right', title: 'helpCardEditTitle', text: 'helpCardEditText' },
                { icon: 'fa-location-crosshairs', title: 'helpCardCoordsTitle', text: 'helpCardCoordsText' },
                { icon: 'fa-print', title: 'helpCardPrintTitle', text: 'helpCardPrintText' }
            ].map(c => `<div class="help-card"><i class="fa-solid ${c.icon}"></i><b>${escapeHtml(this.t(c.title))}</b><p>${escapeHtml(this.t(c.text))}</p></div>`).join('');
            const steps = [1, 2, 3, 4].map(n => `<div class="help-step">${escapeHtml(this.t('helpStep' + n))}</div>`).join('');
            const shortcuts = [
                sc(this.t('shortcutUndo'), 'Ctrl+Z'), sc(this.t('shortcutRedo'), 'Ctrl+Y'),
                sc(this.t('shortcutPrint'), 'Ctrl+P'), sc(this.t('shortcutSave'), 'Ctrl+S'),
                sc(this.t('toolSelect'), 'V'), sc(this.t('toolPolygon'), 'P'),
                sc(this.t('toolLine'), 'L'), sc(this.t('toolMeasure'), 'M'),
                sc(this.t('toolPin'), 'K'), sc(this.t('fitAll'), 'F'),
                sc(this.t('finish'), 'Enter'), sc(this.t('cancel'), 'Esc'),
                sc(this.t('removeLastPoint'), 'Backspace'), sc(this.t('shortcutDelete'), 'Delete')
            ].join('');
            const visits = this.visitorCount != null ? `<p style="font-size:11.5px;color:var(--slate-500);margin-top:6px">${escapeHtml(this.t('helpVisits', { n: this.visitorCount }))}</p>` : '';
            const html = `<div class="modal modal-md" role="dialog" aria-modal="true" aria-label="${escapeHtml(this.t('helpTitleModal'))}">
                <div class="modal-head">
                    <div><h3>${escapeHtml(this.t('helpTitleModal'))}</h3><p>${escapeHtml(this.t('helpSubtitleModal'))}</p></div>
                    <button type="button" class="icon-btn subtle" data-help-close title="${escapeHtml(this.t('close'))}"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="modal-body">
                    <div class="help-grid">${cards}</div>
                    <div class="help-section-title"><i class="fa-solid fa-list-ol"></i> ${escapeHtml(this.t('helpStepsTitle'))}</div>
                    <div class="help-steps">${steps}</div>
                    <div class="help-section-title"><i class="fa-regular fa-keyboard"></i> ${escapeHtml(this.t('helpShortcutsTitle'))}</div>
                    <div class="help-shortcuts">${shortcuts}</div>
                    <div class="help-section-title"><i class="fa-solid fa-circle-info"></i> ${escapeHtml(this.t('helpAboutTitle'))}
                        <span style="font-size:10px;font-weight:700;color:var(--slate-400);direction:ltr">${escapeHtml(this.t('helpVersion'))} ${escapeHtml(CFG.VERSION || '3.0.0')}</span></div>
                    <p style="font-size:12px;color:var(--slate-600);line-height:1.85">${escapeHtml(this.t('helpAboutText'))}</p>
                    <p style="font-size:12px;color:var(--slate-700);font-weight:700;margin-top:6px">${escapeHtml(this.t('helpCredit'))}</p>
                    ${visits}
                    <div><a class="help-link" href="help.html" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square"></i>${escapeHtml(this.t('helpOpenPage'))}</a></div>
                </div>
                <div class="modal-foot"><button type="button" class="btn btn-primary" data-help-close>${escapeHtml(this.t('ok'))}</button></div>
            </div>`;
            const overlay = this.openModal(html, { type: 'help', focus: false });
            $$('[data-help-close]', overlay).forEach(b => b.addEventListener('click', () => this.closeModal()));
            setTimeout(() => { const ok = overlay.querySelector('.modal-foot [data-help-close]'); if (ok) { try { ok.focus(); } catch (err) { /* ignore */ } } }, 40);
        }
        // ── Map utilities: locate, fullscreen, tabs, menus ──────────────
        locateMe() {
            const btn = byId('locateBtn');
            if (!navigator.geolocation) { this.toast(this.t('locateUnsupported'), 'warning'); return; }
            if (btn && btn.disabled) return;
            if (btn) btn.disabled = true;
            const reset = () => { if (btn) btn.disabled = false; };
            navigator.geolocation.getCurrentPosition(pos => {
                reset();
                const lat = pos && pos.coords ? Number(pos.coords.latitude) : NaN;
                const lng = pos && pos.coords ? Number(pos.coords.longitude) : NaN;
                if (!isFinite(lat) || !isFinite(lng)) { this.toast(this.t('locateFailed'), 'error'); return; }
                this.placeSearchPin(lat, lng);
                this.map.flyTo([lat, lng], 17, { duration: 0.85 });
                this.toast(this.t('locateDone'), 'success');
            }, err => {
                reset();
                this.toast((err && err.code === 1) ? this.t('locateDenied') : this.t('locateFailed'), 'error', 4200);
            }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
        }
        toggleFullscreen() {
            const doc = document, el = document.documentElement;
            const active = doc.fullscreenElement || doc.webkitFullscreenElement;
            if (active) {
                const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
                if (exit) { try { const p = exit.call(doc); if (p && p.catch) p.catch(() => {}); } catch (err) { /* ignore */ } }
                return;
            }
            const req = el.requestFullscreen || el.webkitRequestFullscreen;
            if (!req) { this.toast(this.t('fullscreenUnsupported'), 'warning'); return; }
            try {
                const p = req.call(el);
                if (p && p.catch) p.catch(() => this.toast(this.t('fullscreenUnsupported'), 'warning'));
            } catch (err) { this.toast(this.t('fullscreenUnsupported'), 'warning'); }
        }
        onFullscreenChange() {
            const doc = document;
            const active = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
            const btn = byId('fullscreenBtn');
            if (btn) {
                const ic = btn.querySelector('i');
                if (ic) ic.className = 'fa-solid ' + (active ? 'fa-compress' : 'fa-maximize');
                btn.title = active ? this.t('exitFullscreen') : this.t('fullscreen');
                btn.classList.toggle('active', active);
            }
            setTimeout(() => { if (this.map) { this.map.invalidateSize(); this.syncMapChrome(); this.updateScaleBar(); } }, 260);
        }
        switchTab(name) {
            if (!['lands', 'coords', 'layers'].includes(name)) name = 'lands';
            this.activeTab = name;
            $$('.tabs .tab').forEach(t => {
                const on = t.dataset.tab === name;
                t.classList.toggle('active', on);
                t.setAttribute('aria-selected', on ? 'true' : 'false');
            });
            $$('.sidebar-body .tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === name));
            const body = this.sidebar ? this.sidebar.querySelector('.sidebar-body') : null;
            if (body) body.scrollTop = 0;
        }
        closeExportMenu() {
            const menu = byId('exportMenu'), btn = byId('exportBtn');
            if (menu) menu.hidden = true;
            if (btn) btn.setAttribute('aria-expanded', 'false');
        }
        toggleExportMenu() {
            const menu = byId('exportMenu'), btn = byId('exportBtn');
            if (!menu) return;
            const show = menu.hidden;
            this.closeContextMenu();
            menu.hidden = !show;
            if (btn) btn.setAttribute('aria-expanded', show ? 'true' : 'false');
        }
        // ── Event binding ───────────────────────────────────────────────
        bindEvents() {
            // Sidebar, tabs, drawer
            const on = (id, ev, fn) => { const el = byId(id); if (el) el.addEventListener(ev, fn); };
            on('sidebarToggle', 'click', () => this.toggleSidebar());
            on('sidebarClose', 'click', () => this.setSidebarOpen(false, true));
            on('drawerBackdrop', 'click', () => {
                if (this.drawerMode() && this.selectedId && this.inspector && !this.inspector.hidden) this.deselectParcel();
                else this.setSidebarOpen(false, true);
            });
            $$('.tabs .tab').forEach(tab => tab.addEventListener('click', () => this.switchTab(tab.dataset.tab)));

            // Project name
            const pn = byId('projectName');
            if (pn) {
                pn.addEventListener('focusin', () => { if (!this.projectBaseline) this.projectBaseline = this.snapshot(); });
                pn.addEventListener('input', () => {
                    this.state.projectName = pn.value.slice(0, 70);
                    this.scheduleSave(false);
                });
                pn.addEventListener('change', () => {
                    const defName = this.t('defaultProjectName');
                    this.state.projectName = pn.value.trim().slice(0, 70) || defName;
                    pn.value = this.state.projectName;
                    const baseline = this.projectBaseline;
                    this.projectBaseline = null;
                    if (baseline) this.commitHistory(baseline); else this.scheduleSave(false);
                });
                pn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pn.blur(); } });
            }

            // Topbar actions
            on('undoBtn', 'click', () => this.undo());
            on('redoBtn', 'click', () => this.redo());
            on('importBtn', 'click', () => { this.pendingFiles = []; this.openImportModal([]); });
            on('exportBtn', 'click', e => { e.stopPropagation(); this.toggleExportMenu(); });
            const expMenu = byId('exportMenu');
            if (expMenu) expMenu.addEventListener('click', e => {
                const btn = e.target.closest('[data-export]');
                if (btn) this.handleExport(btn.dataset.export);
            });
            on('helpBtn', 'click', () => this.openHelpModal());
            on('langToggle', 'click', () => this.toggleLanguage());
            on('printBtn', 'click', () => this.openPrintModal({ scope: this.selectedId ? 'selected' : 'all' }));

            // Global search
            this.initSearch();
            const gs = byId('globalSearch'), sc = byId('searchClear'), sr = byId('searchResults');
            if (gs) {
                gs.addEventListener('input', () => {
                    const val = gs.value;
                    if (sc) sc.hidden = !val;
                    if (!val.trim()) { this.closeSearchResults(); return; }
                    this.searchDebounce();
                });
                gs.addEventListener('keydown', e => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        if (this.searchData && this.searchData.length) {
                            this.goToSearchResult(this.searchData[0]); gs.blur();
                        } else if (gs.value.trim()) {
                            this.searchDebounce.cancel();
                            this.runSearch(gs.value.trim()).then(() => {
                                if (this.searchData && this.searchData.length) { this.goToSearchResult(this.searchData[0]); gs.blur(); }
                            });
                        }
                    } else if (e.key === 'Escape') {
                        this.closeSearchResults(); gs.blur();
                    }
                });
                gs.addEventListener('focus', () => { if (gs.value.trim()) this.runSearch(gs.value.trim()); });
            }
            if (sc) sc.addEventListener('click', () => this.clearSearch());
            if (sr) sr.addEventListener('click', e => {
                const btn = e.target.closest('[data-idx]');
                if (!btn) return;
                const item = (this.searchData || [])[parseInt(btn.dataset.idx, 10)];
                if (gs) gs.blur();
                this.goToSearchResult(item);
            });

            // Lands tab
            on('addLandBtn', 'click', () => this.setTool('polygon'));
            on('landSearch', 'input', () => this.renderLandList());
            const ll = byId('landList');
            if (ll) {
                ll.addEventListener('click', e => {
                    const emptyBtn = e.target.closest('[data-empty-action]');
                    if (emptyBtn) {
                        if (emptyBtn.dataset.emptyAction === 'draw') this.setTool('polygon');
                        else this.switchTab('coords');
                        return;
                    }
                    const act = e.target.closest('[data-action]');
                    if (act) {
                        const id = act.dataset.id;
                        if (act.dataset.action === 'toggle-visible') this.toggleParcelVisibility(id);
                        else if (act.dataset.action === 'delete') this.requestDeleteParcel(id);
                        return;
                    }
                    const item = e.target.closest('.land-item');
                    if (item && item.dataset.id) this.selectParcel(item.dataset.id, { focus: true });
                });
                ll.addEventListener('keydown', e => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    const item = e.target.closest('.land-item');
                    if (item && e.target === item) { e.preventDefault(); this.selectParcel(item.dataset.id, { focus: true }); }
                });
            }

            // Inspector
            on('inspectorClose', 'click', () => this.deselectParcel());
            on('focusParcelBtn', 'click', () => { if (this.selectedId) this.focusParcel(this.selectedId); });
            on('printParcelBtn', 'click', () => this.openPrintModal({ scope: 'selected' }));
            on('exportParcelBtn', 'click', () => { const p = this.getSelectedParcel(); if (p) this.exportGeoJSON([p]); });
            on('duplicateParcelBtn', 'click', () => { if (this.selectedId) this.duplicateParcel(this.selectedId); });
            on('copyParcelBtn', 'click', () => { if (this.selectedId) this.copyParcelCoords(this.selectedId); });
            on('deleteParcelBtn', 'click', () => { if (this.selectedId) this.requestDeleteParcel(this.selectedId); });
            const liveIds = ['insName', 'insOwner', 'insCode', 'insNotes', 'insColor', 'insOpacity'];
            const allIds = ['insName', 'insOwner', 'insCode', 'insNotes', 'insUse', 'insStatus', 'insColor', 'insOpacity', 'insLocked'];
            allIds.forEach(id => {
                const el = byId(id);
                if (!el) return;
                el.addEventListener('focusin', () => {
                    if (this.selectedId && !this.editBaseline) this.editBaseline = this.committed ? clone(this.committed) : this.snapshot();
                });
                if (liveIds.includes(id)) el.addEventListener('input', () => this.applyInspectorLive(id));
                el.addEventListener('change', () => this.handleInspectorChange(id));
            });

            // Coordinates tab
            $$('#coordSystemSeg button').forEach(btn => btn.addEventListener('click', () => {
                const sys = btn.dataset.system;
                if (!['utm', 'latlon', 'dms'].includes(sys) || this.state.settings.coordSystem === sys) return;
                this.state.settings.coordSystem = sys;
                this.updateCoordUI();
                if (this.selectedId) this.renderInspector(true);
                this.scheduleSave(false);
            }));
            on('utmZoneSelect', 'change', () => {
                const v = clamp(parseInt(byId('utmZoneSelect').value, 10) || CFG.UTM_ZONE || 38, 1, 60);
                this.state.settings.utmZone = v;
                this.updateCoordUI();
                if (this.lastCursor) this.updateCursorReadout(this.lastCursor);
                if (this.selectedId) this.renderInspector(false);
                this.scheduleSave(false);
            });
            on('utmHemisphere', 'change', () => {
                this.state.settings.utmHemisphere = byId('utmHemisphere').value === 'S' ? 'S' : 'N';
                this.updateCoordUI();
                if (this.lastCursor) this.updateCursorReadout(this.lastCursor);
                if (this.selectedId) this.renderInspector(false);
                this.scheduleSave(false);
            });
            on('plotPolygonBtn', 'click', () => this.runPlot('polygon'));
            on('plotLineBtn', 'click', () => this.runPlot('line'));
            on('loadSampleBtn', 'click', () => this.loadSampleCoords());
            on('clearInputBtn', 'click', () => { const ta = byId('coordinateInput'); if (ta) { ta.value = ''; ta.focus(); } });
            const cInput = byId('coordinateInput');
            if (cInput) cInput.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); this.runPlot('polygon'); } });

            // Layers tab
            const bg = byId('basemapGrid');
            if (bg) bg.addEventListener('click', e => {
                const card = e.target.closest('[data-basemap]');
                if (card) this.setBasemap(card.dataset.basemap);
            });
            const bindToggle = (id, key) => {
                const el = byId(id);
                if (!el) return;
                el.addEventListener('change', () => {
                    this.state.settings[key] = el.checked;
                    this.renderAll();
                    this.scheduleSave(false);
                });
            };
            bindToggle('toggleLabels', 'showLabels');
            bindToggle('toggleMeasurements', 'showMeasurements');
            bindToggle('toggleVertices', 'showVertices');
            const elsList = byId('elementsList');
            if (elsList) elsList.addEventListener('click', e => {
                const act = e.target.closest('[data-action]');
                if (!act) return;
                const kind = act.dataset.kind, id = act.dataset.id, action = act.dataset.action;
                if (action === 'toggle-visible') this.toggleElementVisibility(kind, id);
                else if (action === 'delete') { if (kind === 'line') this.deleteLine(id); else this.deletePin(id); }
                else if (action === 'focus') {
                    if (kind === 'line') { const l = this.state.lines.find(x => x.id === id); if (l) this.fitToCoords(l.coords, 18); }
                    else { const p = this.state.pins.find(x => x.id === id); if (p) this.map.flyTo([p.lat, p.lng], 17, { duration: 0.6 }); }
                }
            });
            on('clearElementsBtn', 'click', () => this.requestClearElements());
            on('clearAllBtn', 'click', () => this.requestClearAll());

            // Tool rail, draw banner, zoom
            const rail = byId('toolRail');
            if (rail) rail.addEventListener('click', e => {
                const btn = e.target.closest('[data-tool]');
                if (!btn) return;
                const tool = btn.dataset.tool;
                if (tool === this.tool && this.isDrawingTool()) return;
                if (tool === this.tool && tool === 'select') return;
                this.setTool(tool);
            });
            on('fitAllBtn', 'click', () => this.fitAll());
            on('locateBtn', 'click', () => this.locateMe());
            on('fullscreenBtn', 'click', () => this.toggleFullscreen());
            on('drawUndoPoint', 'click', () => this.undoDraftPoint());
            on('drawFinish', 'click', () => this.finishDraft());
            on('drawCancel', 'click', () => this.cancelDraft());
            on('zoomInBtn', 'click', () => this.map.zoomIn());
            on('zoomOutBtn', 'click', () => this.map.zoomOut());

            // File input & document-level listeners
            const fi = byId('fileInput');
            if (fi) fi.addEventListener('change', () => {
                const files = Array.from(fi.files || []);
                fi.value = '';
                if (!files.length) return;
                if (this.modal && this.modalType === 'import') {
                    this.addImportFiles(files);
                } else {
                    this.pendingFiles = files;
                    this.openImportModal();
                }
            });
            document.addEventListener('keydown', e => this.onKeyDown(e));
            document.addEventListener('pointerdown', e => {
                const exp = byId('exportDropdown');
                if (exp && !exp.contains(e.target)) this.closeExportMenu();
                const sb = byId('searchBox');
                if (sb && !sb.contains(e.target)) this.closeSearchResults();
            });
            document.addEventListener('fullscreenchange', () => this.onFullscreenChange());
            document.addEventListener('webkitfullscreenchange', () => this.onFullscreenChange());
            window.addEventListener('resize', debounce(() => { this.reconcileDrawerMode(); this.updateScaleBar(); }, 120));
            window.addEventListener('orientationchange', () => setTimeout(() => { if (this.map) this.map.invalidateSize(); this.reconcileDrawerMode(); this.updateScaleBar(); }, 260));
            window.addEventListener('beforeunload', () => { if (this.saveTimer) this.flushSave(); });
            document.addEventListener('visibilitychange', () => { if (document.hidden && this.saveTimer) this.flushSave(); });
            this.bindDragDrop();
        }
        // ── Vertex editing ──────────────────────────────────────────────
        removeVertex(parcelId, index) {
            const parcel = this.state.parcels.find(p => p.id === parcelId);
            if (!parcel) return;
            if (parcel.locked) { this.toast(this.t('vertexLocked'), 'warning'); return; }
            const n = parcel.coords.length;
            if (!(index >= 0 && index < n)) return;
            if (n <= 3) { this.toast(this.t('draftTooFewPolygon'), 'warning'); return; }
            const before = this.snapshot();
            parcel.coords.splice(index, 1);
            parcel.updatedAt = new Date().toISOString();
            this.commitHistory(before);
            this.renderParcels();
            this.renderInspector(false);
            this.renderLandList();
            this.updateStats();
            this.toast(this.t('vertexRemoved'), 'success', 1800);
        }
        insertVertex(parcelId, edgeIndex) {
            const parcel = this.state.parcels.find(p => p.id === parcelId);
            if (!parcel) return;
            if (parcel.locked) { this.toast(this.t('vertexLocked'), 'warning'); return; }
            const n = parcel.coords.length;
            if (n >= MAX_POINTS) { this.toast(this.t('draftMaxPoints', { max: MAX_POINTS }), 'warning'); return; }
            if (!(edgeIndex >= 0 && edgeIndex < n)) return;
            const a = parcel.coords[edgeIndex], b = parcel.coords[(edgeIndex + 1) % n];
            if (!a || !b) return;
            const mid = midpoint(a, b);
            const before = this.snapshot();
            parcel.coords.splice(edgeIndex + 1, 0, [+mid[0].toFixed(8), +mid[1].toFixed(8)]);
            parcel.updatedAt = new Date().toISOString();
            this.commitHistory(before);
            this.renderParcels();
            this.renderInspector(false);
            this.renderLandList();
            this.updateStats();
            this.toast(this.t('vertexAdded'), 'success', 1800);
        }

        // ── Drag & drop + keyboard shortcuts ────────────────────────────
        bindDragDrop() {
            const overlay = byId('dropOverlay');
            const hasFiles = e => {
                const dt = e.dataTransfer;
                if (!dt) return false;
                const types = dt.types ? Array.from(dt.types) : [];
                return types.includes('Files');
            };
            let depth = 0;
            const show = on => { if (overlay) overlay.hidden = !on; };
            window.addEventListener('dragenter', e => {
                if (!hasFiles(e)) return;
                if (this.modal) { e.preventDefault(); return; }
                e.preventDefault();
                depth++;
                show(true);
            });
            window.addEventListener('dragover', e => {
                if (!hasFiles(e)) return;
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            });
            window.addEventListener('dragleave', e => {
                if (!hasFiles(e)) return;
                depth = Math.max(0, depth - 1);
                if (depth === 0) show(false);
            });
            window.addEventListener('drop', e => {
                if (!hasFiles(e)) return;
                e.preventDefault();
                depth = 0;
                show(false);
                const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                if (!files.length) return;
                if (this.modal && this.modalType === 'import') { this.addImportFiles(files); return; }
                if (this.modal) return;
                this.pendingFiles = files;
                this.openImportModal(files);
            });
        }
        onKeyDown(e) {
            if (!e) return;
            const key = e.key;
            const target = e.target;
            const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
            const inputType = (tag === 'input' && target.getAttribute) ? String(target.getAttribute('type') || 'text').toLowerCase() : '';
            const textInput = tag === 'input' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file'].includes(inputType);
            const typing = !!(target && (textInput || tag === 'textarea' || tag === 'select' || target.isContentEditable));
            if (key === 'Escape') {
                if (this.contextMenuEl) { e.preventDefault(); this.closeContextMenu(); return; }
                if (this.modal) { e.preventDefault(); this.closeModal(); return; }
                const overlay = byId('dropOverlay');
                if (overlay && !overlay.hidden) { overlay.hidden = true; return; }
                const sr = byId('searchResults');
                if (sr && !sr.hidden) { e.preventDefault(); this.closeSearchResults(); if (target && target.blur) target.blur(); return; }
                if (typing) { if (target.blur) target.blur(); return; }
                if (this.isDrawingTool()) { e.preventDefault(); this.cancelDraft(); return; }
                if (this.selectedId) { e.preventDefault(); this.deselectParcel(); return; }
                if (this.drawerMode() && this.app && this.app.classList.contains('sidebar-open')) { e.preventDefault(); this.setSidebarOpen(false, true); }
                return;
            }
            if (this.modal) return;
            const ctrl = e.ctrlKey || e.metaKey;
            const k = String(key || '').toLowerCase();
            if (ctrl) {
                if (k === 'z' && !e.shiftKey) {
                    if (typing) return;
                    e.preventDefault(); this.undo(); return;
                }
                if (k === 'y' || (k === 'z' && e.shiftKey)) {
                    if (typing) return;
                    e.preventDefault(); this.redo(); return;
                }
                if (k === 'p') {
                    e.preventDefault();
                    this.openPrintModal({ scope: this.selectedId ? 'selected' : 'all' });
                    return;
                }
                if (k === 's') {
                    e.preventDefault();
                    if (this.flushSave) this.flushSave(true);
                    return;
                }
                return;
            }
            if (e.altKey) return;
            if (typing) return;
            if (key === 'Enter' || key === ' ') {
                if (key === 'Enter' && this.isDrawingTool()) { e.preventDefault(); this.finishDraft(); return; }
                if (key === ' ' && this.selectedId) { e.preventDefault(); this.focusParcel(this.selectedId); return; }
                return;
            }
            if (key === 'Backspace') {
                if (this.isDrawingTool()) { e.preventDefault(); this.undoDraftPoint(); }
                return;
            }
            if (key === 'Delete') {
                if (this.selectedId) { e.preventDefault(); this.requestDeleteParcel(this.selectedId); }
                return;
            }
            if (key === '+' || key === '=') { if (this.map) this.map.zoomIn(); return; }
            if (key === '-' || key === '_') { if (this.map) this.map.zoomOut(); return; }
            switch (k) {
                case 'v': this.setTool('select'); break;
                case 'p': this.setTool('polygon'); break;
                case 'l': this.setTool('line'); break;
                case 'm': this.setTool('measure'); break;
                case 'k': this.setTool('pin'); break;
                case 'f': this.fitAll(); break;
                case 'd': if (this.selectedId) this.duplicateParcel(this.selectedId); break;
                default: break;
            }
        }
    }

    // ── Boot ────────────────────────────────────────────────────────────
    function showBootError(message) {
        try {
            const old = document.getElementById('bootErrorOverlay');
            if (old) old.remove();
            const el = document.createElement('div');
            el.id = 'bootErrorOverlay';
            el.setAttribute('role', 'alert');
            el.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;background:linear-gradient(160deg,#0f172a,#134e4a);color:#fff;font-family:Cairo,Tahoma,Arial,sans-serif;text-align:center;direction:rtl';
            const card = document.createElement('div');
            card.style.cssText = 'max-width:460px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:20px;padding:28px 26px;backdrop-filter:blur(8px)';
            const icon = document.createElement('div');
            icon.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="font-size:34px;color:#fbbf24"></i>';
            const h = document.createElement('h2');
            h.textContent = 'تعذر تشغيل التطبيق';
            h.style.cssText = 'margin:12px 0 8px;font-size:20px;font-weight:800';
            const p = document.createElement('p');
            p.textContent = message || 'حدث خطأ غير متوقع أثناء التحميل.';
            p.style.cssText = 'margin:0 0 8px;font-size:13.5px;line-height:1.9;color:#cbd5e1;direction:ltr';
            const hint = document.createElement('p');
            hint.textContent = 'تأكد من الاتصال بالإنترنت (لتحميل مكتبات الخريطة) ثم أعد تحميل الصفحة.';
            hint.style.cssText = 'margin:0 0 16px;font-size:12px;line-height:1.8;color:#94a3b8';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = 'إعادة التحميل';
            btn.style.cssText = 'border:0;border-radius:12px;padding:10px 22px;font-family:inherit;font-weight:700;font-size:13px;cursor:pointer;background:#14b8a6;color:#fff';
            btn.addEventListener('click', () => location.reload());
            card.appendChild(icon); card.appendChild(h); card.appendChild(p); card.appendChild(hint); card.appendChild(btn);
            el.appendChild(card);
            document.body.appendChild(el);
        } catch (err) { console.error('boot error display failed', err); }
    }
    function boot() {
        try {
            const app = new MisaahaApp();
            window.misaaha = app;
            if (app.bootError) showBootError(app.bootError);
        } catch (err) {
            console.error('Misaaha boot failed:', err);
            showBootError(err && err.message ? err.message : String(err));
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();

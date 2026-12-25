/*
 * مِساحة | Misaaha — Land & GIS Studio
 * Application configuration (v3.0)
 *
 * Everything in this file can be edited without touching the application code.
 * The map uses Leaflet + open tile services, so no API key is required.
 */
window.APP_CONFIG = {
    APP_NAME: 'Misaaha',
    APP_NAME_AR: 'مِساحة',
    APP_NAME_EN: 'Misaaha',
    VERSION: '3.0.0',

    // ── Default map view ────────────────────────────────────────────────
    DEFAULT_CENTER: { lat: 34.97997708, lng: 43.36201808 },
    DEFAULT_ZOOM: 15,
    MAX_ZOOM: 21,
    DEFAULT_BASEMAP: 'hybrid', // hybrid | satellite | street | terrain

    // ── Coordinate reference system ─────────────────────────────────────
    UTM_ZONE: 38,              // 1..60 (Iraq is covered by zones 37N–39N)
    UTM_HEMISPHERE: 'N',       // N | S

    // ── Units ───────────────────────────────────────────────────────────
    DUNUM_CONVERSION: 2500,   // 1 دونم = 2500 m² (Iraqi / Jordanian standard)

    // ── Limits & behaviour ──────────────────────────────────────────────
    MAX_POINTS: 1000,
    MAX_HISTORY_SIZE: 40,
    TOAST_DURATION: 3400,
    AUTO_SAVE: true,
    STORAGE_KEY: 'misaaha_project_v3',
    MAX_IMPORT_SIZE_MB: 8,

    // ── Colours ─────────────────────────────────────────────────────────
    COLOR_PALETTE: [
        '#14B8A6', '#F59E0B', '#3B82F6', '#EF4444', '#A855F7',
        '#84CC16', '#EC4899', '#06B6D4', '#F97316', '#6366F1'
    ],
    DEFAULT_OPACITY: 0.28,
    DEFAULT_LINE_COLOR: '#38BDF8',
    DEFAULT_MEASURE_COLOR: '#FBBF24',
    DEFAULT_PIN_COLOR: '#F43F5E',

    // ── Map basemaps (Leaflet tile layers) ──────────────────────────────
    BASEMAPS: {
        hybrid: {
            nameAr: 'هجين', nameEn: 'Hybrid', icon: 'fa-layer-group',
            base: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                maxNativeZoom: 19,
                attribution: 'Imagery © Esri, Maxar, Earthstar Geographics'
            },
            overlay: {
                url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
                maxNativeZoom: 19
            }
        },
        satellite: {
            nameAr: 'أقمار صناعية', nameEn: 'Satellite', icon: 'fa-satellite',
            base: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                maxNativeZoom: 19,
                attribution: 'Imagery © Esri, Maxar, Earthstar Geographics'
            }
        },
        street: {
            nameAr: 'شوارع', nameEn: 'Streets', icon: 'fa-road',
            base: {
                url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
                subdomains: ['a', 'b', 'c'],
                maxNativeZoom: 19,
                attribution: '© OpenStreetMap contributors'
            }
        },
        terrain: {
            nameAr: 'تضاريس', nameEn: 'Terrain', icon: 'fa-mountain-sun',
            base: {
                url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
                maxNativeZoom: 19,
                attribution: 'Topo © Esri, HERE, Garmin, USGS'
            }
        }
    },

    // ── Sample land (offsets in degrees around DEFAULT_CENTER) ──────────
    SAMPLE_POLYGON_OFFSETS: [
        { dLat: 0.00032, dLng: -0.00044 },
        { dLat: 0.00040, dLng: 0.00028 },
        { dLat: 0.00010, dLng: 0.00044 },
        { dLat: -0.00020, dLng: 0.00016 },
        { dLat: -0.00012, dLng: -0.00030 }
    ],

    // ── Paper sizes (mm) for the print composer ─────────────────────────
    PAPER_SIZES: {
        A4: { width: 297, height: 210 },
        A3: { width: 420, height: 297 },
        A5: { width: 210, height: 148 }
    },
    PRINT_DPI: 150, // logical resolution; final output can be rendered at 2× (300 DPI)
    PRINT_QUALITY_SCALE: 2
};

(function validateConfig() {
    'use strict';
    const c = window.APP_CONFIG;
    if (!c || typeof c !== 'object') {
        console.error('APP_CONFIG is missing or invalid.');
        return;
    }
    if (!(c.UTM_ZONE >= 1 && c.UTM_ZONE <= 60)) c.UTM_ZONE = 38;
    if (!(c.DUNUM_CONVERSION > 0)) c.DUNUM_CONVERSION = 2500;
    if (!(c.MAX_POINTS >= 3)) c.MAX_POINTS = 1000;
    if (!c.BASEMAPS || !c.BASEMAPS[c.DEFAULT_BASEMAP]) c.DEFAULT_BASEMAP = 'hybrid';
    if (!Array.isArray(c.COLOR_PALETTE) || !c.COLOR_PALETTE.length) c.COLOR_PALETTE = ['#14B8A6', '#F59E0B', '#3B82F6'];
})();

/**
 * utils.js — פונקציות עזר, תוויות ואייקונים
 */
'use strict';

const LABELS = {
    taskStatus: { 'pending': 'ממתין', 'in-progress': 'בביצוע', 'completed': 'הושלם' },
    projectStatus: { 'active': 'פעיל', 'paused': 'מושהה', 'completed': 'הושלם' },
    priority: { 'high': 'גבוהה', 'medium': 'בינונית', 'low': 'נמוכה' }
};
const TASK_STATUSES = ['pending', 'in-progress', 'completed'];
const PRIORITIES = ['high', 'medium', 'low'];
/** סדר תצוגה ברשימות: פעיל/בביצוע ראשון, מושהה/ממתין אחריו, הושלם בסוף */
const STATUS_RANK = { 'in-progress': 0, 'active': 0, 'pending': 1, 'paused': 1, 'completed': 2 };
const statusRank = (x) => STATUS_RANK[x && x.status] ?? 1;

const ICONS = {
    home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    checks: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    progress: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/><path d="M12 7v5l3 2"/>',
    pause: '<circle cx="12" cy="12" r="10"/><path d="M10 15V9M14 15V9"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    board: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M8 17h8M10 13h4"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    sparkle: '<path d="M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.5l-1.9-5.9L4 10.7l6.1-1.9z"/>',
    'cloud-off': '<path d="m2 2 20 20"/><path d="M5.78 5.78A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.31-.2M21.53 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7 7 0 0 0 9.5 5.03"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
    command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>'
};

const U = {
    /** הגנה מפני הזרקת HTML */
    esc(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },

    icon(name, cls = '') {
        const body = ICONS[name] || '';
        return `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
    },

    /** מחליף את כל [data-icon] באלמנט באייקון SVG */
    hydrateIcons(root = document) {
        root.querySelectorAll('[data-icon]').forEach(el => {
            if (el.dataset.hydrated) return;
            el.innerHTML = U.icon(el.dataset.icon);
            el.dataset.hydrated = '1';
            el.classList.add('icon-wrap');
        });
    },

    // ---------- תאריכים (לפי שעון מקומי, לא UTC) ----------
    dateToStr(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    },
    todayStr() { return U.dateToStr(new Date()); },
    parseDate(str) {
        if (!str) return null;
        const [y, m, d] = String(str).split('-').map(Number);
        if (!y || !m || !d) return null;
        return new Date(y, m - 1, d);
    },
    addDays(str, n) {
        const d = U.parseDate(str) || new Date();
        d.setDate(d.getDate() + n);
        return U.dateToStr(d);
    },
    daysUntil(str) {
        const d = U.parseDate(str);
        if (!d) return null;
        const t = new Date(); t.setHours(0, 0, 0, 0);
        return Math.round((d - t) / 86400000);
    },
    isFar(str) { const n = U.daysUntil(str); return n !== null && n > 1825; },
    fmtDate(str, withYear = true) {
        const d = U.parseDate(str);
        if (!d) return '—';
        if (U.isFar(str)) return 'ללא הגבלה';
        const opts = { day: 'numeric', month: 'short' };
        if (withYear && d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
        return d.toLocaleDateString('he-IL', opts);
    },
    fmtLongDate(d = new Date()) {
        return d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    },

    /** מידע על מועד יעד: טקסט, מחלקת עיצוב, ימים */
    dueInfo(dateStr, status) {
        if (status === 'completed') return { text: 'הושלם', cls: 'done', days: null };
        const n = U.daysUntil(dateStr);
        if (n === null) return { text: 'ללא יעד', cls: 'none', days: null };
        if (n > 1825) return { text: 'ללא הגבלה', cls: 'ok', days: n };
        if (n < 0) {
            const a = -n;
            return { text: a === 1 ? 'באיחור של יום' : `באיחור ${a} ימים`, cls: 'overdue', days: n };
        }
        if (n === 0) return { text: 'היום', cls: 'today', days: 0 };
        if (n === 1) return { text: 'מחר', cls: 'soon', days: 1 };
        if (n <= 3) return { text: `בעוד ${n} ימים`, cls: 'soon', days: n };
        if (n <= 7) return { text: `בעוד ${n} ימים`, cls: 'week', days: n };
        if (n <= 60) return { text: `בעוד ${n} ימים`, cls: 'ok', days: n };
        const months = Math.round(n / 30);
        return { text: `בעוד ${months} חודשים`, cls: 'ok', days: n };
    },

    // ---------- אנשים ----------
    initials(name) {
        if (!name) return '?';
        const parts = String(name).replace(/['"׳״]/g, '').trim().split(/\s+/);
        if (parts.length === 1) return parts[0].slice(0, 2);
        return parts[0][0] + parts[parts.length - 1][0];
    },
    hue(id) {
        let h = 0;
        const s = String(id || '');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
        return h;
    },
    avatar(emp, size = '') {
        if (!emp) return `<span class="avatar avatar-empty ${size}" title="לא הוקצה">${U.icon('user')}</span>`;
        // צבע לפי המחלקה — כך רואים מיד לאיזה צוות כל אחד שייך
        const d = (typeof Store !== 'undefined') ? Store.deptOf(emp.id) : 0;
        return `<span class="avatar d-${d} ${size}" title="${U.esc(emp.name)}">${U.esc(U.initials(emp.name))}</span>`;
    },

    /** זמן יחסי: "לפני 5 דקות", "אתמול"… */
    ago(iso) {
        const t = new Date(iso);
        if (isNaN(t)) return '';
        const sec = Math.round((Date.now() - t) / 1000);
        if (sec < 60) return 'עכשיו';
        const min = Math.round(sec / 60);
        if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`;
        const h = Math.round(min / 60);
        if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
        const d = U.daysUntil(U.dateToStr(t));
        if (d === -1) return 'אתמול';
        if (d > -7) return `לפני ${-d} ימים`;
        return t.toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: t.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
    },

    // ---------- כללי ----------
    debounce(fn, ms = 200) {
        let t;
        return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
    },
    plural(n, one, many) { return n === 1 ? one : `${n} ${many}`; },
    norm(s) { return String(s || '').toLowerCase().replace(/['"׳״]/g, '').trim(); },
    matches(text, q) { return !q || U.norm(text).includes(U.norm(q)); },
    clamp(n, a, b) { return Math.max(a, Math.min(b, n)); },
    greeting() {
        const h = new Date().getHours();
        if (h < 5) return 'לילה טוב';
        if (h < 12) return 'בוקר טוב';
        if (h < 17) return 'צהריים טובים';
        if (h < 21) return 'ערב טוב';
        return 'לילה טוב';
    },
    isTyping(e) {
        const el = e.target;
        return el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
    }
};

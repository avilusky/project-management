/**
 * store.js — שכבת נתונים
 * עובדת מול אותם אוספים ב-Firebase כמו המערכת הישנה (employees / projects / tasks),
 * באותו מבנה שדות — כך ששתי הגרסאות יכולות לעבוד במקביל על אותם נתונים.
 * במצב הדגמה (?demo) הנתונים נשמרים ב-localStorage בלבד.
 *
 * ביצועים: כל השאילתות נשענות על אינדקסים (Map) שנבנים פעם אחת לכל שינוי נתונים,
 * וחישובים כבדים (התקדמות, עומס, סטטיסטיקות) נשמרים במטמון עד השינוי הבא.
 */
'use strict';

const COLLECTIONS = ['employees', 'projects', 'tasks'];

const Store = {
    mode: new URLSearchParams(location.search).has('demo') ? 'demo' : 'firebase',
    employees: [],
    projects: [],
    tasks: [],
    sync: { online: navigator.onLine, pending: false, fromCache: false, error: null },
    _listeners: [],
    _syncListeners: [],
    _memo: new Map(),
    _idx: { emp: new Map(), proj: new Map(), task: new Map(), byProject: new Map(), byAssignee: new Map() },

    on(cb) { this._listeners.push(cb); },
    onSync(cb) { this._syncListeners.push(cb); },
    _emit(type) { this._listeners.forEach(cb => cb(type)); },
    _emitSync() { this._syncListeners.forEach(cb => cb(this.sync)); },

    async init() {
        window.addEventListener('online', () => { this.sync.online = true; this._emitSync(); });
        window.addEventListener('offline', () => { this.sync.online = false; this._emitSync(); });
        if (this.mode === 'demo') await this._initDemo();
        else await this._initFirebase();
        this._reindex();
    },

    // =========================================================
    // אינדקסים ומטמון
    // =========================================================
    _reindex() {
        const group = (list, key) => {
            const m = new Map();
            list.forEach(x => { const k = x[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
            return m;
        };
        this._idx = {
            emp: new Map(this.employees.map(e => [e.id, e])),
            proj: new Map(this.projects.map(p => [p.id, p])),
            task: new Map(this.tasks.map(t => [t.id, t])),
            byProject: group(this.tasks, 'projectId'),
            byAssignee: group(this.tasks, 'assigneeId')
        };
        this.invalidate();
    },
    /** ניקוי מטמון החישובים (נקרא בכל שינוי נתונים ובמעבר יום) */
    invalidate() { this._memo.clear(); },
    memo(key, fn) {
        if (!this._memo.has(key)) this._memo.set(key, fn());
        return this._memo.get(key);
    },
    today() { return this.memo('today', () => U.todayStr()); },

    // =========================================================
    // Firebase
    // =========================================================
    _initFirebase() {
        return new Promise((resolve, reject) => {
            const start = () => {
                this.fdb = window.firebaseDB;
                this.fs = window.firebaseFS;
                const { collection, onSnapshot } = this.fs;
                const loaded = new Set();
                const meta = {};
                COLLECTIONS.forEach(name => {
                    onSnapshot(collection(this.fdb, name), { includeMetadataChanges: true }, snap => {
                        meta[name] = snap.metadata;
                        this.sync.pending = Object.values(meta).some(m => m.hasPendingWrites);
                        this.sync.fromCache = Object.values(meta).some(m => m.fromCache);
                        this.sync.error = null;
                        this._emitSync();
                        const first = !loaded.has(name);
                        // שינוי של מטא-דאטה בלבד (למשל "נשמר בשרת") — לא מצייר מחדש
                        if (!first && snap.docChanges().length === 0) return;
                        this[name] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                        if (first) {
                            loaded.add(name);
                            if (loaded.size === COLLECTIONS.length) resolve();
                        } else {
                            this._reindex();
                            this._emit(name);
                        }
                    }, err => {
                        console.error('Snapshot error', name, err);
                        this.sync.error = err;
                        this._emitSync();
                        if (!loaded.size) reject(err);
                    });
                });
            };
            if (window.firebaseDB) start();
            else {
                window.addEventListener('firebase-ready', start, { once: true });
                window.addEventListener('firebase-failed', () => reject(window.firebaseError || new Error('Firebase failed')), { once: true });
            }
            setTimeout(() => reject(new Error('timeout')), 20000);
        });
    },

    async add(col, data) {
        data = { ...data, createdAt: new Date().toISOString() };
        if (this.mode === 'demo') {
            const id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            this[col].push({ id, ...data });
            this._saveDemo(col);
            return { id, ...data };
        }
        const { collection, addDoc } = this.fs;
        const ref = await addDoc(collection(this.fdb, col), data);
        return { id: ref.id, ...data };
    },

    async update(col, id, data) {
        return this.batch([{ op: 'update', col, id, data }]);
    },

    async remove(col, id) {
        return this.batch([{ op: 'delete', col, id }]);
    },

    /** שחזור פריט שנמחק (לביטול פעולה) עם אותו מזהה */
    async restore(col, item) {
        return this.restoreMany([{ col, item }]);
    },
    async restoreMany(entries) {
        return this.batch(entries.map(({ col, item }) => {
            const { id, ...data } = item;
            return { op: 'set', col, id, data };
        }));
    },

    /**
     * כתיבה אטומית של כמה פעולות יחד (הכל או כלום) — במקום עשרות קריאות נפרדות.
     * ops: [{op: 'set'|'update'|'delete', col, id, data}]
     */
    async batch(ops) {
        if (!ops.length) return;
        if (this.mode === 'demo') {
            const touched = new Set();
            ops.forEach(({ op, col, id, data }) => {
                touched.add(col);
                if (op === 'delete') this[col] = this[col].filter(x => x.id !== id);
                else if (op === 'set') { this[col] = this[col].filter(x => x.id !== id); this[col].push({ id, ...data }); }
                else { const item = this[col].find(x => x.id === id); if (item) Object.assign(item, data); }
            });
            touched.forEach(c => this._saveDemo(c, false));
            this._reindex();
            touched.forEach(c => this._emit(c));
            return;
        }
        const { doc, writeBatch } = this.fs;
        // מגבלת Firestore: 500 פעולות לאצווה
        for (let i = 0; i < ops.length; i += 450) {
            const b = writeBatch(this.fdb);
            ops.slice(i, i + 450).forEach(({ op, col, id, data }) => {
                const ref = doc(this.fdb, col, id);
                if (op === 'delete') b.delete(ref);
                else if (op === 'set') b.set(ref, data);
                else b.update(ref, data);
            });
            await b.commit();
        }
    },

    // =========================================================
    // פעולות עסקיות
    // =========================================================
    async saveTask(id, data) {
        const prev = id ? this.taskById(id) : null;
        if (data.status === 'completed' && (!prev || prev.status !== 'completed')) data.completedAt = new Date().toISOString();
        if (id) return this.update('tasks', id, data);
        return this.add('tasks', data);
    },
    _statusData(status) {
        const data = { status };
        if (status === 'completed') data.completedAt = new Date().toISOString();
        return data;
    },
    async setTaskStatus(id, status) {
        return this.update('tasks', id, this._statusData(status));
    },
    /** עדכון כמה משימות יחד. מחזיר את הערכים הקודמים לצורך ביטול */
    async bulkUpdateTasks(ids, data) {
        const keys = Object.keys(data);
        const before = ids.map(id => {
            const t = this.taskById(id) || {};
            return { id, data: Object.fromEntries(keys.map(k => [k, t[k] === undefined ? null : t[k]])) };
        });
        const patch = data.status ? { ...data, ...this._statusData(data.status) } : data;
        await this.batch(ids.map(id => ({ op: 'update', col: 'tasks', id, data: patch })));
        return before;
    },
    async revertTasks(before) {
        return this.batch(before.map(({ id, data }) => ({ op: 'update', col: 'tasks', id, data })));
    },
    async bulkDeleteTasks(ids) {
        const removed = ids.map(id => ({ ...this.taskById(id) })).filter(t => t.id);
        await this.batch(removed.map(t => ({ op: 'delete', col: 'tasks', id: t.id })));
        return removed;
    },
    async saveProject(id, data) {
        const mgr = this.employeeById(data.managerId);
        data.department = mgr ? mgr.department : '';
        if (id) return this.update('projects', id, data);
        return this.add('projects', data);
    },
    /** מחיקת פרויקט כולל משימותיו — בפעולה אטומית אחת. מחזיר את מה שנמחק לצורך ביטול */
    async deleteProject(id) {
        const project = { ...this.projectById(id) };
        const tasks = this.tasksOf(id).map(t => ({ ...t }));
        await this.batch([
            ...tasks.map(t => ({ op: 'delete', col: 'tasks', id: t.id })),
            { op: 'delete', col: 'projects', id }
        ]);
        return { project, tasks };
    },
    async deleteTask(id) {
        const task = { ...this.taskById(id) };
        await this.remove('tasks', id);
        return task;
    },
    /** הוספת עדכון/הערה ליומן המשימה */
    async addTaskUpdate(id, text) {
        const me = this.me();
        const entry = { text, at: new Date().toISOString(), by: me ? me.id : null };
        if (this.mode === 'demo') {
            const t = this.taskById(id);
            return this.update('tasks', id, { updates: [...(t.updates || []), entry] });
        }
        const { arrayUnion } = this.fs;
        return this.update('tasks', id, { updates: arrayUnion(entry) });
    },
    async removeTaskUpdate(id, entry) {
        const t = this.taskById(id);
        if (!t) return;
        const updates = (t.updates || []).filter(u => !(u.at === entry.at && u.text === entry.text));
        return this.update('tasks', id, { updates });
    },

    // =========================================================
    // "אני" — המשתמש שעובד כרגע במחשב הזה (נשמר מקומית בלבד)
    // =========================================================
    /** מי יכול לבחור "אני": ראש החטיבה והמנהלים בלבד */
    meCandidates() {
        return this.memo('meCandidates', () => {
            const head = this.divisionHead();
            return [head, ...this.managers()].filter(Boolean);
        });
    },
    meId() {
        let id = '';
        try { id = localStorage.getItem('tm2:me') || ''; } catch (e) { return ''; }
        // בחירה ישנה של מי שכבר לא ברשימה לא נחשבת
        return id && this.meCandidates().some(e => e.id === id) ? id : '';
    },
    me() { return this.employeeById(this.meId()); },
    setMe(id) { localStorage.setItem('tm2:me', id || ''); this.invalidate(); },

    // =========================================================
    // שאילתות
    // =========================================================
    employeeById(id) { return this._idx.emp.get(id) || null; },
    projectById(id) { return this._idx.proj.get(id) || null; },
    taskById(id) { return this._idx.task.get(id) || null; },

    divisionHead() { return this.memo('head', () => this.employees.find(e => !e.parentId) || null); },
    /** מנהלי מחלקות (כפופים ישירות למנהל החטיבה), בסדר קבוע */
    managers() {
        return this.memo('managers', () => {
            const head = this.divisionHead();
            const list = head
                ? this.employees.filter(e => e.isManager && e.parentId === head.id)
                : this.employees.filter(e => e.isManager);
            const order = ['e2', 'e3', 'e4'];
            return list.sort((a, b) => {
                const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
                if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
                return a.name.localeCompare(b.name, 'he');
            });
        });
    },
    /** מספר צבע המחלקה (1–5) לפי המנהל; 0 = הנהלה / לא משויך */
    deptOf(empId) {
        return this.memo('dept:' + empId, () => {
            const mgrs = this.managers();
            let e = this.employeeById(empId), guard = 0;
            while (e && guard++ < 6) {
                const i = mgrs.findIndex(m => m.id === e.id);
                if (i !== -1) return (i % 5) + 1;
                e = this.employeeById(e.parentId);
            }
            return 0;
        });
    },
    deptOfProject(p) { return p ? this.deptOf(p.managerId) : 0; },
    /** משימה "של מנהל": בפרויקט שהוא מנהל, או שהוא עצמו העובד האחראי עליה */
    taskOfManager(t, mgrId) {
        const p = this.projectById(t.projectId);
        return (p && p.managerId === mgrId) || t.assigneeId === mgrId;
    },
    /** המנהל (המחלקה) שמשימה שייכת לו: לפי מנהל הפרויקט, ואם אין — לפי המחלקה של העובד האחראי */
    deptManagerOfTask(t) {
        const mgrs = this.managers();
        const p = this.projectById(t.projectId);
        if (p && mgrs.some(m => m.id === p.managerId)) return this.employeeById(p.managerId);
        const i = this.deptOf(t.assigneeId);
        return i ? mgrs[i - 1] || null : null;
    },
    /** סטודנטים מוצגים בסוף הצוות */
    isStudent(e) { return /סטודנט/.test((e && e.role) || ''); },
    teamOf(managerId) {
        return this.memo('team:' + managerId, () => this.employees.filter(e => e.parentId === managerId).sort((a, b) => this.isStudent(a) - this.isStudent(b) || a.name.localeCompare(b.name, 'he')));
    },
    employeesSorted() { return this.memo('empSorted', () => [...this.employees].sort((a, b) => a.name.localeCompare(b.name, 'he'))); },

    isPlaceholder(p) { return !!(p && p.name && p.name.startsWith('ללא פרויקט')); },
    displayProjects() { return this.memo('displayProjects', () => this.projects.filter(p => p.status === 'active' && !this.isPlaceholder(p))); },
    tasksOf(projectId) { return this._idx.byProject.get(projectId) || []; },
    tasksOfAssignee(empId) { return this._idx.byAssignee.get(empId) || []; },
    managerOfTask(t) { const p = this.projectById(t.projectId); return p ? this.employeeById(p.managerId) : null; },

    isOverdue(t) { return t.status !== 'completed' && t.dueDate && t.dueDate < this.today(); },
    openTasks() { return this.memo('open', () => this.tasks.filter(t => t.status !== 'completed')); },

    projectProgress(projectId) {
        return this.memo('pp:' + projectId, () => {
            const ts = this.tasksOf(projectId);
            let done = 0, prog = 0, overdue = 0;
            ts.forEach(t => {
                if (t.status === 'completed') done++;
                else { if (t.status === 'in-progress') prog++; if (this.isOverdue(t)) overdue++; }
            });
            return { total: ts.length, done, inProgress: prog, overdue, open: ts.length - done, pct: ts.length ? Math.round(done / ts.length * 100) : 0 };
        });
    },

    workload(empId) {
        return this.memo('wl:' + empId, () => {
            const ts = this.tasksOfAssignee(empId);
            const w = { open: 0, overdue: 0, inProgress: 0, high: 0, done: 0 };
            ts.forEach(t => {
                if (t.status === 'completed') { w.done++; return; }
                w.open++;
                if (this.isOverdue(t)) w.overdue++;
                if (t.status === 'in-progress') w.inProgress++;
                if (t.priority === 'high') w.high++;
            });
            return w;
        });
    },

    stats() {
        return this.memo('stats', () => {
            const s = { activeProjects: this.displayProjects().length, inProgress: 0, pending: 0, overdue: 0, dueWeek: 0, done: 0, total: this.tasks.length };
            this.tasks.forEach(t => {
                if (t.status === 'completed') { s.done++; return; }
                if (t.status === 'in-progress') s.inProgress++;
                if (t.status === 'pending') s.pending++;
                if (this.isOverdue(t)) s.overdue++;
                const n = U.daysUntil(t.dueDate);
                if (n !== null && n >= 0 && n <= 7) s.dueWeek++;
            });
            return s;
        });
    },

    // =========================================================
    // מצב הדגמה
    // =========================================================
    _initDemo() {
        const saved = (k) => { try { return JSON.parse(localStorage.getItem('tm2:demo:' + k)); } catch (e) { return null; } };
        if (!saved('employees')) this._seedDemo();
        COLLECTIONS.forEach(c => { this[c] = saved(c) || []; });
        this.sync = { online: true, pending: false, fromCache: false, error: null, demo: true };
        return Promise.resolve();
    },
    _saveDemo(col, emit = true) {
        localStorage.setItem('tm2:demo:' + col, JSON.stringify(this[col]));
        if (emit) { this._reindex(); this._emit(col); }
    },
    resetDemo() {
        COLLECTIONS.forEach(c => localStorage.removeItem('tm2:demo:' + c));
        location.reload();
    },
    _seedDemo() {
        const emp = [
            { id: 'e1', name: 'אבי עובדיה', role: 'מנהל חטיבה', department: 'הנהלה', isManager: true, parentId: null },
            { id: 'e2', name: 'אבי לוסקי', role: 'מנהל מחלקת ביטוח סיעודי', department: 'ביטוח סיעודי', isManager: true, parentId: 'e1' },
            { id: 'e2_1', name: 'דותן כהן', role: 'עובד', department: 'ביטוח סיעודי', isManager: false, parentId: 'e2' },
            { id: 'e2_2', name: 'שרה נקמולי', role: 'עובד', department: 'ביטוח סיעודי', isManager: false, parentId: 'e2' },
            { id: 'e2_3', name: 'שוהם בך', role: 'עובד', department: 'ביטוח סיעודי', isManager: false, parentId: 'e2' },
            { id: 'e3', name: 'שירה עמיאור', role: 'מנהלת מחלקת ביטוחי בריאות', department: 'ביטוחי בריאות', isManager: true, parentId: 'e1' },
            { id: 'e3_1', name: 'מיכל צ\'רנוביל', role: 'עובד', department: 'ביטוחי בריאות', isManager: false, parentId: 'e3' },
            { id: 'e3_2', name: 'נועם בנמוזיג', role: 'עובד', department: 'ביטוחי בריאות', isManager: false, parentId: 'e3' },
            { id: 'e3_3', name: 'ידעיה סרוסי', role: 'עובד', department: 'ביטוחי בריאות', isManager: false, parentId: 'e3' },
            { id: 'e4', name: 'בנג\'י רוזמן', role: 'מנהל מחלקת ביקורת בריאות', department: 'ביקורת בריאות', isManager: true, parentId: 'e1' },
            { id: 'e4_1', name: 'יונתן גטהון', role: 'עובד', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' },
            { id: 'e4_2', name: 'יהודה צוריאל', role: 'עובד', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' },
            { id: 'e4_3', name: 'שלמה חג\'בי', role: 'עובד', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' },
            { id: 'e4_4', name: 'רזאן אלחסנייה', role: 'סטודנט', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' }
        ];
        const T = U.todayStr();
        const d = n => U.addDays(T, n);
        const proj = [
            ['p1', 'עדכון חוזר ביטוח סיעודי', 'e2', 'active', -40, 25, 'גיבוש נוסח מעודכן לחוזר והפצה להערות הציבור'],
            ['p2', 'בחינת תביעות סיעוד 2026', 'e2', 'active', -20, 60, 'ניתוח נתוני תביעות ושיעורי דחייה'],
            ['p3', 'רפורמת ביטוחי בריאות פרטיים', 'e3', 'active', -60, 12, 'מסמך מדיניות והיערכות ליישום'],
            ['p4', 'שקיפות מחירים בפוליסות', 'e3', 'active', -10, 45, 'השוואת מחירים והצגה לציבור'],
            ['p5', 'ביקורת חברת ביטוח א׳', 'e4', 'active', -30, 5, 'ביקורת יישום הוראות בריאות'],
            ['p6', 'ביקורת נושאית — יישוב תביעות', 'e4', 'paused', -15, 90, ''],
            ['p7', 'ללא פרויקט — אבי לוסקי', 'e2', 'active', -100, 3000, 'משימות כלליות'],
            ['p8', 'דוח שנתי 2025', 'e3', 'completed', -120, -10, 'הושלם והוגש']
        ].map(([id, name, managerId, status, s, e, description]) => ({
            id, name, managerId, status, description,
            department: emp.find(x => x.id === managerId).department,
            startDate: d(s), endDate: d(e), createdAt: new Date().toISOString()
        }));
        const tk = [
            ['ניסוח טיוטה ראשונה', 'p1', 'e2_1', 'completed', 'high', -30, -12],
            ['איסוף הערות מחברות הביטוח', 'p1', 'e2_2', 'in-progress', 'high', -10, -2],
            ['תיאום פגישה עם הלשכה המשפטית', 'p1', 'e2', 'pending', 'medium', -3, 1],
            ['עדכון נספח טבלאות', 'p1', 'e2_3', 'pending', 'low', 0, 9],
            ['שליפת נתוני תביעות', 'p2', 'e2_3', 'in-progress', 'medium', -12, 4],
            ['בניית מודל ניתוח', 'p2', 'e2_1', 'pending', 'medium', 0, 20],
            ['כתיבת ממצאים ראשוניים', 'p2', 'e2_2', 'pending', 'low', 10, 40],
            ['סקירת ספרות בינלאומית', 'p3', 'e3_1', 'completed', 'medium', -50, -20],
            ['טיוטת מסמך מדיניות', 'p3', 'e3_2', 'in-progress', 'high', -14, 0],
            ['הצגה להנהלה', 'p3', 'e3', 'pending', 'high', 0, 10],
            ['תיאום עם משרד הבריאות', 'p3', 'e3_3', 'pending', 'medium', -5, -4],
            ['איסוף מחירונים', 'p4', 'e3_3', 'in-progress', 'medium', -7, 6],
            ['אפיון מסך השוואה', 'p4', 'e3_1', 'pending', 'low', 3, 30],
            ['ביקורת מסמכים בחברה', 'p5', 'e4_1', 'completed', 'high', -25, -8],
            ['ראיונות עם בעלי תפקידים', 'p5', 'e4_2', 'in-progress', 'high', -6, 2],
            ['כתיבת דוח ביקורת', 'p5', 'e4_3', 'pending', 'high', 0, 5],
            ['בדיקת מדגם תיקים', 'p5', 'e4_4', 'in-progress', 'medium', -4, -1],
            ['הכנת תכנית עבודה', 'p6', 'e4', 'pending', 'low', 5, 35],
            ['מענה לפניית ציבור', 'p7', 'e2', 'pending', 'medium', -2, 2],
            ['עדכון נהלים פנימיים', 'p7', 'e2_1', 'pending', 'low', 0, 14],
            ['הגשת דוח שנתי', 'p8', 'e3_2', 'completed', 'high', -60, -12]
        ].map(([name, projectId, assigneeId, status, priority, s, e], i) => ({
            id: 't' + (i + 1), name, projectId, assigneeId, status, priority,
            description: '', startDate: d(s), dueDate: d(e), createdAt: new Date().toISOString()
        }));
        const put = (k, v) => localStorage.setItem('tm2:demo:' + k, JSON.stringify(v));
        put('employees', emp.map(e => ({ ...e, createdAt: new Date().toISOString() })));
        put('projects', proj);
        put('tasks', tk);
    }
};

/**
 * app.js — אתחול, ניתוב, מצב, פעולות, חיפוש מהיר, ייצוא והדפסה
 */
'use strict';

const DEFAULT_STATE = {
    dash: { taskRange: '7', projectRange: 'all', scope: 'all' },
    projects: { q: '', status: 'open', manager: 'all', due: 'all' },
    tasks: { q: '', status: 'open', manager: 'all', project: 'all', assignee: 'all', due: 'all', priority: 'all', view: 'table', sort: { col: 'due', dir: 'asc' } },
    calendar: { month: '', assignee: 'all', manager: 'all', showDone: false, showProjects: true },
    openGroups: {}   // קבוצות שנפתחו/נסגרו ידנית בעמוד הפרויקטים (ברירת מחדל: סגורות)
};

const App = {
    state: null,
    route: 'dashboard',
    selection: new Set(),

    // =========================================================
    // אתחול
    // =========================================================
    async start() {
        this.loadState();
        U.hydrateIcons(document);
        this.bindGlobal();
        if (Store.mode === 'demo') {
            document.getElementById('demo-banner').hidden = false;
        }
        Store.onSync(s => this.renderSync(s));

        try {
            await Store.init();
        } catch (err) {
            console.error(err);
            this.bootError();
            return;
        }

        this.renderSync(Store.sync);
        const refresh = U.debounce(() => this.refresh(), 120);
        Store.on(refresh);
        this.resetState(); // עכשיו שהנתונים נטענו — כולל סינון לפי "אני"

        window.addEventListener('hashchange', () => this.navigate());
        this.navigate();
        const boot = document.getElementById('boot');
        boot.classList.add('hide');
        setTimeout(() => boot.remove(), 400);

        // רענון כשהיום מתחלף / כשחוזרים ללשונית
        document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refresh(); });
        setInterval(() => this.refresh(), 5 * 60 * 1000);
    },

    bootError() {
        document.getElementById('boot').innerHTML = `
            <div class="boot-error">
                <div class="empty-icon">${U.icon('cloud-off')}</div>
                <h2>לא הצלחנו להתחבר למסד הנתונים</h2>
                <p>בדקו את החיבור לאינטרנט ונסו שוב. אם הבעיה נמשכת — ייתכן שרשת הארגון חוסמת את Firebase.</p>
                <div class="boot-actions">
                    <button class="btn btn-primary" onclick="location.reload()">${U.icon('reset')}ניסיון חוזר</button>
                    <a class="btn btn-ghost" href="?demo">פתיחה במצב הדגמה</a>
                </div>
            </div>`;
    },

    // =========================================================
    // מצב (נשמר בדפדפן)
    // =========================================================
    // הבחירות (סינון, טווחים, תצוגה) מתאפסות בכל מעבר לשונית ובכל כניסה למערכת
    loadState() {
        try { localStorage.removeItem('tm2:state'); } catch (e) { }
        this.resetState();
    },
    resetState() {
        const s = JSON.parse(JSON.stringify(DEFAULT_STATE));
        s.calendar.month = U.todayStr().slice(0, 7);
        s.tasks.manager = this.myManagerFilter();
        s.calendar.manager = s.tasks.manager;
        s.dash.scope = s.tasks.manager !== 'all' ? 'mine' : 'all';
        this.state = s;
    },
    /** אם נבחר ב"אני" שם של מנהל מחלקה — המשימות מסוננות כברירת מחדל לפי המנהל הזה */
    myManagerFilter() {
        const id = Store.meId();
        return id && Store.managers().some(m => m.id === id) ? id : 'all';
    },
    saveState() { },
    set(path, value) {
        const [scope, key] = path.split('.');
        if (key === undefined) this.state[scope] = value;
        else this.state[scope][key] = value;
        // תלות בין פילטרים
        if (path === 'tasks.manager') this.state.tasks.project = 'all';
        this.saveState();
    },

    // =========================================================
    // ניתוב
    // =========================================================
    navigate() {
        this.selection.clear();
        const r = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'dashboard';
        const prev = this.route;
        this.route = Views[r] ? r : 'dashboard';
        // מעבר לשונית מאפס את כל הבחירות, אלא אם הגענו עם סינון מוכן (למשל מכרטיס בסקירה)
        if (prev !== this.route && !this._keepState) this.resetState();
        this._keepState = false;
        document.querySelectorAll('[data-route]').forEach(a => {
            const on = a.dataset.route === this.route && a.classList.contains('nav-item') || (a.closest('.bottom-nav') && a.dataset.route === this.route);
            a.classList.toggle('active', !!on);
            if (a.tagName === 'A') a.setAttribute('aria-current', a.dataset.route === this.route ? 'page' : 'false');
        });
        this.updateNewButton();
        this.mount();
        document.querySelector('.main').scrollTo({ top: 0 });
    },
    /** הכפתור הראשי בסרגל העליון: בעמוד הפרויקטים — "פרויקט חדש", בשאר — "משימה חדשה" */
    updateNewButton() {
        const btn = document.getElementById('new-main');
        if (!btn) return;
        const proj = this.route === 'projects';
        btn.dataset.action = proj ? 'new-project' : 'new-task';
        document.getElementById('new-main-label').textContent = proj ? 'פרויקט חדש' : 'משימה חדשה';
    },
    go(route) {
        if (this.route === route && location.hash === '#/' + route) { this._keepState = false; this.mount(); }
        else location.hash = '#/' + route;
    },
    mount() {
        const v = Views[this.route];
        const el = document.getElementById('view');
        el.classList.remove('enter');
        v.mount(el);
        this.updateView();
        void el.offsetWidth;
        el.classList.add('enter');
    },
    updateView() {
        const v = Views[this.route];
        document.getElementById('page-title').textContent = v.title;
        document.getElementById('page-subtitle').textContent = v.subtitle ? v.subtitle() : '';
        const od = Store.stats().overdue;
        document.title = `${od ? `(${od}) ` : ''}${v.title} · ניהול משימות`;
        v.update();
        this.updateNavCounts();
    },
    refresh() {
        Store.invalidate();
        this.updateView();
        // רענון מגירה פתוחה
        const d = document.getElementById('drawer');
        if (d.open && d.dataset.kind && d.dataset.id) Drawers[d.dataset.kind](d.dataset.id);
    },
    updateNavCounts() {
        const s = Store.stats();
        this.renderMe();
        const t = document.getElementById('nav-count-tasks');
        t.textContent = s.overdue || '';
        t.title = s.overdue ? `${s.overdue} משימות באיחור` : '';
        document.getElementById('nav-count-projects').textContent = s.activeProjects || '';
    },

    renderSync(s) {
        const el = document.getElementById('sync');
        const text = document.getElementById('sync-text');
        let state = 'ok', label = 'מסונכרן';
        if (s.demo) { state = 'demo'; label = 'מצב הדגמה'; }
        else if (s.error) { state = 'error'; label = 'שגיאת סנכרון'; }
        else if (!s.online) { state = 'offline'; label = s.pending ? 'לא מקוון · שינויים ממתינים' : 'לא מקוון'; }
        else if (s.pending) { state = 'pending'; label = 'שומר…'; }
        el.dataset.state = state;
        text.textContent = label;
    },

    // =========================================================
    // פעולות
    // =========================================================
    async run(fn) {
        try { return await fn(); }
        catch (err) {
            console.error(err);
            UI.toast('הפעולה נכשלה. בדקו את החיבור ונסו שוב.', { type: 'error' });
        }
    },

    async changeStatus(id, status) {
        const t = Store.taskById(id);
        if (!t || t.status === status) return;
        const prev = t.status;
        await this.run(async () => {
            await Store.setTaskStatus(id, status);
            UI.toast(`"${t.name}" ← ${LABELS.taskStatus[status]}`, {
                type: status === 'completed' ? 'success' : 'info',
                action: () => this.run(() => Store.setTaskStatus(id, prev))
            });
        });
    },

    toggleDone(id) {
        const t = Store.taskById(id);
        if (!t) return;
        this.changeStatus(id, t.status === 'completed' ? 'in-progress' : 'completed');
    },

    async deleteTask(id) {
        const t = Store.taskById(id);
        if (!t) return;
        const ok = await UI.confirm({ title: 'מחיקת משימה', message: `למחוק את המשימה "${t.name}"?`, confirmLabel: 'מחיקה', danger: true });
        if (!ok) return;
        UI.closeDrawer();
        await this.run(async () => {
            const removed = await Store.deleteTask(id);
            UI.toast('המשימה נמחקה', { action: () => this.run(() => Store.restore('tasks', removed)), actionLabel: 'שחזור', duration: 8000 });
        });
    },

    async deleteProject(id) {
        const p = Store.projectById(id);
        if (!p) return;
        const n = Store.tasksOf(id).length;
        const ok = await UI.confirm({
            title: 'מחיקת פרויקט',
            message: `למחוק את הפרויקט "${p.name}"${n ? ` ואת ${n} המשימות שבו` : ''}?`,
            confirmLabel: 'מחיקה', danger: true
        });
        if (!ok) return;
        UI.closeDrawer();
        await this.run(async () => {
            const removed = await Store.deleteProject(id);
            UI.toast(`הפרויקט נמחק${n ? ` (כולל ${n} משימות)` : ''}`, {
                actionLabel: 'שחזור', duration: 8000,
                action: () => this.run(async () => {
                    await Store.restoreMany([{ col: 'projects', item: removed.project }, ...removed.tasks.map(t => ({ col: 'tasks', item: t }))]);
                })
            });
        });
    },

    gotoTasks(preset) {
        this.resetState();
        // קישור עם סינון מוכן (למשל כרטיס "באיחור") מציג את כל החטיבה, כמו המספר בכרטיס
        this.state.tasks = { ...this.state.tasks, manager: 'all', ...preset };
        this._keepState = true;
        UI.closeDrawer();
        this.go('tasks');
    },

    statusMenu(anchor, id) {
        const t = Store.taskById(id);
        if (!t) return;
        UI.menu(anchor, TASK_STATUSES.map(s => ({
            label: LABELS.taskStatus[s], icon: s === 'completed' ? 'check' : s === 'in-progress' ? 'progress' : 'pause',
            active: t.status === s, onClick: () => this.changeStatus(id, s)
        })));
    },

    taskMenu(anchor, id) {
        UI.menu(anchor, [
            { label: 'עריכה', icon: 'edit', onClick: () => Forms.task(id) },
            { label: 'שכפול', icon: 'copy', onClick: () => this.duplicate(id) },
            { divider: true },
            { label: 'מחיקה', icon: 'trash', danger: true, onClick: () => this.deleteTask(id) }
        ]);
    },

    projectMenu(anchor, id) {
        const p = Store.projectById(id);
        if (!p) return;
        const items = [
            { label: 'פתיחה', icon: 'folder', onClick: () => Drawers.project(id) },
            { label: 'עריכה', icon: 'edit', onClick: () => Forms.project(id) },
            { label: 'משימה חדשה בפרויקט', icon: 'plus', onClick: () => Forms.task(null, { projectId: id }) },
            { label: 'הצג משימות', icon: 'list', onClick: () => this.gotoTasks({ project: id }) },
            { divider: true }
        ];
        ['active', 'paused', 'completed'].filter(s => s !== p.status).forEach(s => items.push({
            label: `סמן כ${LABELS.projectStatus[s]}`, icon: s === 'completed' ? 'check' : s === 'paused' ? 'pause' : 'progress',
            onClick: () => this.run(async () => { await Store.update('projects', id, { status: s }); UI.toast(`"${p.name}" סומן כ${LABELS.projectStatus[s]}`, { type: 'success', action: () => Store.update('projects', id, { status: p.status }) }); })
        }));
        items.push({ divider: true }, { label: 'מחיקה', icon: 'trash', danger: true, onClick: () => this.deleteProject(id) });
        UI.menu(anchor, items);
    },

    duplicate(id) {
        const t = Store.taskById(id);
        if (!t) return;
        UI.closeDrawer();
        const { id: _, createdAt, completedAt, ...rest } = t;
        Forms.task(null, { ...rest, name: t.name + ' (עותק)', status: 'pending', _duplicate: true });
    },

    newMenu(anchor) {
        UI.menu(anchor, [
            { label: 'משימה חדשה', icon: 'checks', hint: 'N', onClick: () => Forms.task() },
            { label: 'פרויקט חדש', icon: 'folder', hint: 'P', onClick: () => Forms.project() },
            { divider: true },
            { label: 'ייצוא לאקסל (CSV)', icon: 'download', onClick: () => this.exportCSV() },
            { label: 'הדפסה', icon: 'printer', onClick: () => this.print() },
            ...(Store.mode === 'demo' ? [{ divider: true }, { label: 'איפוס נתוני ההדגמה', icon: 'reset', danger: true, onClick: () => Store.resetDemo() }] : [])
        ]);
    },

    toggleTheme() {
        const root = document.documentElement;
        const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
        root.dataset.theme = next;
        localStorage.setItem('tm2:theme', next);
    },

    // =========================================================
    // "אני"
    // =========================================================
    renderMe() {
        const host = document.getElementById('me-box');
        if (!host) return;
        const me = Store.me();
        const cur = Store.meId();
        const sig = cur + '|' + Store.employees.length + '|' + (me ? Store.workload(me.id).open + ':' + Store.workload(me.id).overdue : '');
        if (host.dataset.sig === sig) return;
        host.dataset.sig = sig;
        const w = me ? Store.workload(me.id) : null;
        host.innerHTML = `
            <label class="me-select">
                ${U.avatar(me, 'sm')}
                <span class="me-text"><small>אני</small>
                    <select id="me-select" aria-label="מי אני">
                        <option value="">בחרו את שמכם…</option>
                        ${Store.meCandidates().map(e => `<option value="${U.esc(e.id)}" ${e.id === cur ? 'selected' : ''}>${U.esc(e.name)}</option>`).join('')}
                    </select>
                </span>
            </label>
            ${me ? `<button class="me-tasks" data-action="emp-tasks" data-id="${U.esc(me.id)}">
                <span>המשימות שלי</span>
                <span class="nav-count">${w.open}</span>${w.overdue ? `<span class="nav-count danger">${w.overdue}</span>` : ''}
            </button>` : ''}`;
    },

    // =========================================================
    // בחירה מרובה ופעולות על כמה משימות
    // =========================================================
    visibleIds() {
        const host = document.getElementById('tk-content');
        return host && host.dataset.visible ? host.dataset.visible.split(',').filter(Boolean) : [];
    },
    pruneSelection() {
        if (!this.selection.size) return;
        const vis = new Set(Filters.tasks(this.state.tasks).map(t => t.id));
        [...this.selection].forEach(id => { if (!vis.has(id)) this.selection.delete(id); });
    },
    toggleSelect(id, on, e) {
        if (id === '__all') {
            this.visibleIds().forEach(x => on ? this.selection.add(x) : this.selection.delete(x));
        } else {
            // Shift+לחיצה בוחרת טווח
            const vis = this.visibleIds();
            if (e && e.shiftKey && this._lastSel && vis.includes(this._lastSel)) {
                const [a, b] = [vis.indexOf(this._lastSel), vis.indexOf(id)].sort((x, y) => x - y);
                vis.slice(a, b + 1).forEach(x => on ? this.selection.add(x) : this.selection.delete(x));
            } else if (on) this.selection.add(id); else this.selection.delete(id);
            this._lastSel = id;
        }
        this.updateView();
    },
    bulkBar() {
        const n = this.selection.size;
        if (!n) return '';
        return `<div class="bulk-bar" role="toolbar" aria-label="פעולות על משימות שנבחרו">
            <span class="bulk-count">${n} נבחרו</span>
            <button class="btn btn-sm bulk-btn" data-action="bulk" data-kind="complete">${U.icon('check')}סימון כהושלם</button>
            <button class="btn btn-sm bulk-btn" data-action="bulk" data-kind="status">${U.icon('progress')}סטטוס</button>
            <button class="btn btn-sm bulk-btn" data-action="bulk" data-kind="priority">${U.icon('flag')}עדיפות</button>
            <button class="btn btn-sm bulk-btn" data-action="bulk" data-kind="assignee">${U.icon('user')}העברה לעובד</button>
            <button class="btn btn-sm bulk-btn" data-action="bulk" data-kind="due">${U.icon('calendar')}דחיית יעד</button>
            <button class="btn btn-sm bulk-btn danger" data-action="bulk" data-kind="delete">${U.icon('trash')}מחיקה</button>
            <span class="spacer"></span>
            <button class="icon-btn bulk-close" data-action="clear-selection" title="ביטול בחירה">${U.icon('x')}</button>
        </div>`;
    },
    async bulkApply(data, label) {
        const ids = [...this.selection];
        await this.run(async () => {
            const before = await Store.bulkUpdateTasks(ids, data);
            this.selection.clear();
            this.updateView();
            UI.toast(`${ids.length} משימות ${label}`, { type: 'success', duration: 7000, action: () => this.run(() => Store.revertTasks(before)) });
        });
    },
    bulkAction(kind, el) {
        const ids = [...this.selection];
        if (!ids.length) return;
        if (kind === 'complete') return this.bulkApply({ status: 'completed' }, 'סומנו כהושלמו');
        if (kind === 'status') return UI.menu(el, TASK_STATUSES.map(s => ({ label: LABELS.taskStatus[s], onClick: () => this.bulkApply({ status: s }, `עברו ל"${LABELS.taskStatus[s]}"`) })));
        if (kind === 'priority') return UI.menu(el, PRIORITIES.map(p => ({ label: LABELS.priority[p], icon: 'flag', onClick: () => this.bulkApply({ priority: p }, `קיבלו עדיפות ${LABELS.priority[p]}`) })));
        if (kind === 'assignee') return UI.menu(el, Store.employeesSorted().map(e => ({ label: e.name, icon: 'user', onClick: () => this.bulkApply({ assigneeId: e.id }, `הועברו ל${e.name}`) })));
        if (kind === 'due') {
            // דחייה יחסית לכל משימה לפי היעד הנוכחי שלה
            const shift = (n) => this.run(async () => {
                const before = ids.map(id => ({ id, data: { dueDate: (Store.taskById(id) || {}).dueDate || null } }));
                await Store.batch(ids.map(id => {
                    const t = Store.taskById(id);
                    const base = t && t.dueDate && !U.isFar(t.dueDate) ? t.dueDate : U.todayStr();
                    return { op: 'update', col: 'tasks', id, data: { dueDate: U.addDays(base, n) } };
                }));
                this.selection.clear(); this.updateView();
                UI.toast(`היעד של ${ids.length} משימות נדחה`, { type: 'success', duration: 7000, action: () => this.run(() => Store.revertTasks(before)) });
            });
            const toDate = (d, label) => this.bulkApply({ dueDate: d }, label);
            return UI.menu(el, [
                { label: 'דחייה ביום', onClick: () => shift(1) },
                { label: 'דחייה בשבוע', onClick: () => shift(7) },
                { label: 'דחייה בחודש', onClick: () => shift(30) },
                { divider: true },
                { label: 'יעד: היום', onClick: () => toDate(U.todayStr(), 'נקבעו להיום') },
                { label: 'יעד: סוף השבוע (חמישי)', onClick: () => { const d = new Date(); d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7)); toDate(U.dateToStr(d), 'נקבעו לסוף השבוע'); } }
            ]);
        }
        if (kind === 'delete') return (async () => {
            const ok = await UI.confirm({ title: 'מחיקת משימות', message: `למחוק ${ids.length} משימות?`, confirmLabel: 'מחיקה', danger: true });
            if (!ok) return;
            await this.run(async () => {
                const removed = await Store.bulkDeleteTasks(ids);
                this.selection.clear(); this.updateView();
                UI.toast(`${removed.length} משימות נמחקו`, { actionLabel: 'שחזור', duration: 8000, action: () => this.run(() => Store.restoreMany(removed.map(t => ({ col: 'tasks', item: t })))) });
            });
        })();
    },

    async addUpdate(id, box) {
        const text = box.value.trim();
        if (!text) { box.focus(); return; }
        box.value = '';
        await this.run(async () => {
            await Store.addTaskUpdate(id, text);
            UI.toast('העדכון נוסף', { type: 'success', duration: 2000 });
        });
    },

    // =========================================================
    // אירועים גלובליים
    // =========================================================
    bindGlobal() {
        // לחיצות
        document.addEventListener('click', e => {
            // תא הבחירה כולו לחיץ (כולל Shift לבחירת טווח)
            const selCell = e.target.closest('.w-sel');
            if (selCell) {
                e.preventDefault();
                const cb = selCell.querySelector('input[data-select]');
                if (cb) this.toggleSelect(cb.dataset.select, !cb.checked, e);
                return;
            }
            const setEl = e.target.closest('[data-set]');
            if (setEl) {
                e.preventDefault();
                this.set(setEl.dataset.set, setEl.dataset.value);
                if (setEl.dataset.remount) this.mount(); else this.updateView();
                return;
            }
            const el = e.target.closest('[data-action]');
            if (!el) return;
            // אל תפעיל שורה כשלוחצים על טקסט מסומן
            if (el.tagName === 'TR' && String(window.getSelection())) return;
            this.handle(el.dataset.action, el, e);
        });

        // מקלדת על שורות (Enter / רווח)
        document.addEventListener('keydown', e => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-action][tabindex]')) {
                e.preventDefault();
                this.handle(e.target.dataset.action, e.target, e);
            }
        });

        // פילטרים: בחירה / הקלדה
        const onFilter = e => {
            const el = e.target.closest('[data-filter]');
            if (!el) return;
            const val = el.type === 'checkbox' ? el.checked : el.value;
            this.set(el.dataset.filter, val);
            this.updateView();
        };
        document.addEventListener('change', e => {
            if (e.target.matches('select[data-filter], input[type=checkbox][data-filter]')) onFilter(e);
            else if (e.target.matches('input[data-select]')) this.toggleSelect(e.target.dataset.select, e.target.checked, e);
            else if (e.target.id === 'me-select') { Store.setMe(e.target.value); this.state.tasks.manager = this.myManagerFilter(); this.state.calendar.manager = this.state.tasks.manager; this.state.tasks.project = 'all'; this.state.dash.scope = this.state.tasks.manager !== 'all' ? 'mine' : 'all'; this.refresh(); UI.toast(e.target.value ? `שלום ${Store.me().name}! עכשיו אפשר לסנן "המשימות שלי"` : 'הבחירה בוטלה', { type: 'success', duration: 3000 }); }
        });
        const typed = U.debounce(onFilter, 150);
        document.addEventListener('input', e => { if (e.target.matches('input[type=search][data-filter]')) typed(e); });

        // קיצורי מקלדת
        document.addEventListener('keydown', e => this.shortcuts(e));
    },

    handle(action, el, e) {
        const id = el.dataset.id;
        switch (action) {
            case 'palette': return Palette.open();
            case 'theme': return this.toggleTheme();
            case 'shortcuts': return this.showShortcuts();
            case 'export': return this.exportCSV();
            case 'print': return this.print();
            case 'new-menu': return this.newMenu(el.closest('.split') || el);
            case 'new-task': {
                e.stopPropagation();
                const preset = {};
                if (el.dataset.project) preset.projectId = el.dataset.project;
                if (el.dataset.assignee) preset.assigneeId = el.dataset.assignee;
                if (el.dataset.status) preset.status = el.dataset.status;
                if (el.dataset.due) preset.dueDate = el.dataset.due;
                // הקשר נוכחי: אם מסננים לפי פרויקט/עובד — ממלאים מראש
                if (!el.dataset.project && this.route === 'tasks' && this.state.tasks.project !== 'all') preset.projectId = this.state.tasks.project;
                if (!el.dataset.assignee && this.route === 'tasks' && this.state.tasks.assignee !== 'all') preset.assigneeId = this.state.tasks.assignee;
                return Forms.task(null, preset);
            }
            case 'new-project': e.stopPropagation(); return Forms.project(null, el.dataset.manager ? { managerId: el.dataset.manager } : {});
            case 'open-task': e.stopPropagation(); return Drawers.task(id);
            case 'open-project': e.stopPropagation(); return Drawers.project(id);
            case 'edit-task': return Forms.task(id);
            case 'edit-project': return Forms.project(id);
            case 'dup-task': return this.duplicate(id);
            case 'delete-task': return this.deleteTask(id);
            case 'delete-project': return this.deleteProject(id);
            case 'toggle-done': e.stopPropagation(); return this.toggleDone(id);
            case 'set-status': return this.changeStatus(id, el.dataset.status);
            case 'status-menu': e.stopPropagation(); return this.statusMenu(el, id);
            case 'task-menu': e.stopPropagation(); return this.taskMenu(el, id);
            case 'project-menu': e.stopPropagation(); return this.projectMenu(el, id);
            case 'close-drawer': return UI.closeDrawer();
            case 'goto': UI.closeDrawer(); return this.go(el.dataset.route);
            case 'goto-tasks': e.stopPropagation(); return this.gotoTasks(JSON.parse(el.dataset.preset || '{}'));
            case 'emp-tasks': e.stopPropagation(); return this.gotoTasks({ assignee: id });
            case 'goto-projects':
                e.stopPropagation();
                this.resetState();
                this.state.projects = { ...this.state.projects, ...JSON.parse(el.dataset.preset || '{}') };
                this._keepState = true;
                UI.closeDrawer();
                return this.go('projects');
            case 'manager-projects':
                this.resetState();
                this.state.projects = { ...this.state.projects, manager: id, status: 'active' };
                this._keepState = true;
                return this.go('projects');
            case 'bulk': return this.bulkAction(el.dataset.kind, el);
            case 'clear-selection': this.selection.clear(); return this.updateView();
            case 'del-update': {
                const t = Store.taskById(id);
                const u = t && (t.updates || []).find(x => x.at === el.dataset.at);
                if (!u) return;
                return this.run(async () => {
                    await Store.removeTaskUpdate(id, u);
                    UI.toast('העדכון נמחק', { actionLabel: 'שחזור', action: () => this.run(() => Store.update('tasks', id, { updates: [...(Store.taskById(id).updates || []), u] })) });
                });
            }
            case 'reset-filters': {
                const scope = el.dataset.scope;
                const keep = scope === 'tasks' ? { view: this.state.tasks.view, sort: this.state.tasks.sort } : {};
                this.state[scope] = { ...JSON.parse(JSON.stringify(DEFAULT_STATE[scope])), ...keep };
                this.saveState();
                return this.mount();
            }
            case 'sort': {
                const s = this.state.tasks.sort;
                const col = el.dataset.col;
                this.state.tasks.sort = s.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'asc' };
                this.saveState();
                return this.updateView();
            }
            case 'toggle-group': {
                if (e.target.closest('button')) return;
                const g = el.closest('.group');
                const nowCollapsed = g.classList.toggle('collapsed');
                this.state.openGroups[id] = !nowCollapsed;
                return;
            }
            case 'cal-move': {
                const [y, m] = this.state.calendar.month.split('-').map(Number);
                const d = new Date(y, m - 1 + (+el.dataset.delta), 1);
                this.set('calendar.month', U.dateToStr(d).slice(0, 7));
                return this.updateView();
            }
            case 'cal-today': this.set('calendar.month', U.todayStr().slice(0, 7)); return this.updateView();
            case 'cal-day': return Forms.task(null, { dueDate: el.dataset.date });
            case 'cal-more': e.stopPropagation(); return Views.calendar.dayDetails(el.dataset.date);
        }
    },

    shortcuts(e) {
        if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
            e.preventDefault();
            return Palette.open();
        }
        if (e.key === 'Escape' && this.selection.size && !document.querySelector('dialog[open]')) { this.selection.clear(); return this.updateView(); }
        if (e.ctrlKey || e.metaKey || e.altKey || U.isTyping(e)) return;
        if (document.querySelector('dialog[open]:not(#drawer)')) return;
        const k = e.key;
        const code = e.code;
        if (k === '/' ) { e.preventDefault(); const s = document.querySelector('.view input[type=search]'); if (s) s.focus(); else Palette.open(); return; }
        if (code === 'KeyN') { e.preventDefault(); return Forms.task(); }
        if (code === 'KeyP') { e.preventDefault(); return Forms.project(); }
        if (code === 'KeyD' && !e.shiftKey) { e.preventDefault(); return this.toggleTheme(); }
        if (k === '?') { e.preventDefault(); return this.showShortcuts(); }
        const routes = ['dashboard', 'projects', 'tasks', 'calendar', 'team'];
        if (/^Digit[1-5]$/.test(code)) { e.preventDefault(); UI.closeDrawer(); return this.go(routes[+code.slice(5) - 1]); }
        if (this.route === 'tasks' && code === 'KeyB') { this.set('tasks.view', this.state.tasks.view === 'board' ? 'table' : 'board'); return this.mount(); }
    },

    showShortcuts() {
        const row = (keys, label) => `<div class="sc-row"><span>${label}</span><span>${keys.map(k => `<kbd>${k}</kbd>`).join(' ')}</span></div>`;
        UI.openModal(`
            <div class="modal-card">
                <header class="modal-head"><h2>קיצורי מקלדת</h2><button type="button" class="icon-btn" onclick="UI.closeModal()" aria-label="סגור">${U.icon('x')}</button></header>
                <div class="modal-body shortcuts">
                    ${row(['Ctrl', 'K'], 'חיפוש מהיר ופקודות')}
                    ${row(['/'], 'מעבר לשדה החיפוש')}
                    ${row(['N'], 'משימה חדשה')}
                    ${row(['P'], 'פרויקט חדש')}
                    ${row(['1'], 'סקירה')}
                    ${row(['2'], 'פרויקטים')}
                    ${row(['3'], 'משימות')}
                    ${row(['4'], 'לוח שנה')}
                    ${row(['5'], 'צוות')}
                    ${row(['B'], 'החלפה בין רשימה ללוח (במשימות)')}
                    ${row(['D'], 'מצב כהה / בהיר')}
                    ${row(['Ctrl', 'Enter'], 'שמירת טופס')}
                    ${row(['Esc'], 'סגירת חלון')}
                </div>
            </div>`);
    },

    // =========================================================
    // ייצוא והדפסה
    // =========================================================
    /** נתוני הטבלה של העמוד הנוכחי, לפי הסינון הפעיל */
    tableData() {
        const name = id => (Store.employeeById(id) || {}).name || '';
        const route = this.route;
        if (route === 'projects') {
            const list = Filters.projects(this.state.projects);
            return {
                title: 'פרויקטים',
                headers: ['פרויקט', 'תיאור', 'מנהל', 'סטטוס', 'תאריך התחלה', 'תאריך יעד', 'זמן נותר', 'משימות', 'הושלמו', 'באיחור'],
                rows: list.map(p => {
                    const pr = Store.projectProgress(p.id);
                    return [p.name, p.description || '', name(p.managerId), LABELS.projectStatus[p.status] || p.status, U.fmtDate(p.startDate), U.fmtDate(p.endDate),
                    U.dueInfo(p.endDate, p.status === 'completed' ? 'completed' : '').text, pr.total, pr.done, pr.overdue];
                })
            };
        }
        if (route === 'team') {
            const rows = [];
            const add = (e, mgr) => { const w = Store.workload(e.id); rows.push([e.name, e.role || '', e.department || '', mgr ? mgr.name : '', w.open, w.inProgress, w.overdue]); };
            const head = Store.divisionHead(); if (head) add(head, null);
            Store.managers().forEach(m => { add(m, head); Store.teamOf(m.id).forEach(e => add(e, m)); });
            return { title: 'צוות ועומס עבודה', headers: ['שם', 'תפקיד', 'מחלקה', 'מנהל ישיר', 'משימות פתוחות', 'בביצוע', 'באיחור'], rows };
        }
        // משימות (וגם ברירת מחדל לסקירה/לוח שנה)
        let f = this.state.tasks, list, title = 'משימות';
        if (route === 'tasks') list = Filters.sortTasks(Filters.tasks(f, { ignoreStatus: f.view === 'board' }), f.sort);
        else if (route === 'calendar') {
            const m = this.state.calendar.month;
            list = Filters.sortTasks(Views.calendar.tasks(this.state.calendar).filter(t => t.dueDate.startsWith(m)), { col: 'due', dir: 'asc' });
            title = 'משימות לחודש ' + U.parseDate(m + '-01').toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
        } else {
            if (route === 'dashboard') {
                const d = Views.dashboard.data();
                list = d.attention;
                title = 'דורש תשומת לב' + (d.mgr ? ` — ${d.mgr.department || d.mgr.name}` : '');
            } else {
                list = Filters.sortTasks(Store.openTasks(), { col: 'due', dir: 'asc' });
                title = 'משימות פתוחות';
            }
        }
        return {
            title,
            headers: ['משימה', 'תיאור', 'פרויקט', 'מנהל', 'עובד', 'עדיפות', 'תאריך התחלה', 'תאריך יעד', 'זמן נותר', 'סטטוס'],
            rows: list.map(t => {
                const p = Store.projectById(t.projectId);
                return [t.name, t.description || '', p ? p.name : '', (Store.managerOfTask(t) || {}).name || '', name(t.assigneeId),
                LABELS.priority[t.priority] || '', U.fmtDate(t.startDate), U.fmtDate(t.dueDate), U.dueInfo(t.dueDate, t.status).text, LABELS.taskStatus[t.status] || t.status];
            })
        };
    },

    exportCSV() {
        const { title, headers, rows } = this.tableData();
        const cell = v => {
            const s = String(v === null || v === undefined ? '' : v);
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const csv = '﻿' + [headers, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${title} ${U.todayStr()}.csv`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        UI.toast(`יוצאו ${rows.length} שורות`, { type: 'success', duration: 2500 });
    },

    print() {
        const e = U.esc;
        let body = '';
        let title;
        if (this.route === 'dashboard') {
            // בדיוק מה שמוצג בסקירה: לפי המחלקה/החטיבה והטווחים שנבחרו
            const { s, mgr, attention: tasks, projects, people, st } = Views.dashboard.data();
            const rangeLabel = { '7': 'לשבוע הקרוב', '14': 'לשבועיים הקרובים', '30': 'לחודש הקרוב', 'all': 'כל המשימות הפתוחות' }[st.taskRange] || '';
            const projLabel = { '30': 'שיסתיימו בחודש הקרוב', '90': 'שיסתיימו ב-3 החודשים הקרובים', 'all': '' }[st.projectRange] || '';
            title = mgr ? `סקירה — ${mgr.department || mgr.name}` : 'סקירה כללית';
            const taskTable = list => `<table><thead><tr><th>משימה</th><th>פרויקט</th><th>עובד</th><th>סטטוס</th><th>יעד</th><th>זמן נותר</th></tr></thead><tbody>
                ${list.map(t => `<tr><td>${e(t.name)}</td><td>${e((Store.projectById(t.projectId) || {}).name || '')}</td><td>${e((Store.employeeById(t.assigneeId) || {}).name || '')}</td><td>${e(LABELS.taskStatus[t.status] || '')}</td><td>${U.fmtDate(t.dueDate)}</td><td>${e(U.dueInfo(t.dueDate, t.status).text)}</td></tr>`).join('')}
                </tbody></table>`;
            const projTable = list => `<table><thead><tr><th>פרויקט</th><th>יעד</th><th>זמן נותר</th><th>התקדמות</th><th>באיחור</th></tr></thead><tbody>
                ${list.map(p => { const pr = Store.projectProgress(p.id); return `<tr><td>${e(p.name)}</td><td>${U.fmtDate(p.endDate)}</td><td>${e(U.dueInfo(p.endDate, '').text)}</td><td>${pr.done}/${pr.total} (${pr.pct}%)</td><td>${pr.overdue || ''}</td></tr>`; }).join('')}
                </tbody></table>`;
            const peopleTable = list => `<table><thead><tr><th>עובד</th><th>פתוחות</th><th>בביצוע</th><th>באיחור</th></tr></thead><tbody>
                ${list.map(({ e: emp, w }) => `<tr><td>${e(emp.name)}</td><td>${w.open}</td><td>${w.inProgress}</td><td>${w.overdue}</td></tr>`).join('')}
                </tbody></table>`;
            if (!mgr) {
                // כל החטיבה: מסודר לפי מחלקות — סיכום, ואז פרק לכל מחלקה
                const depts = Store.managers().map(m => ({ m, label: `${m.department || ''} — ${m.name}` }));
                const deptOfT = t => (Store.deptManagerOfTask(t) || {}).id || '_other';
                const sections = [...depts, { m: null, label: 'ללא מחלקה' }].map(({ m, label }) => {
                    const id = m ? m.id : '_other';
                    const dt = tasks.filter(t => deptOfT(t) === id);
                    const dp = projects.filter(p => (m ? p.managerId === m.id : !depts.some(d => d.m.id === p.managerId)));
                    const dw = people.filter(({ e: emp }) => m ? (emp.id === m.id || emp.parentId === m.id) : false);
                    if (!m && !dt.length && !dp.length) return '';
                    const od = dt.filter(t => Store.isOverdue(t)).length;
                    return `<section class="dept">
                        <h2>${e(label)}</h2>
                        <p class="dept-sum">${dt.length === 1 ? 'משימה אחת' : dt.length + ' משימות'} לטיפול${od ? ` · <b>${od} באיחור</b>` : ''} · ${dp.length === 1 ? 'פרויקט אחד' : dp.length + ' פרויקטים'}</p>
                        ${dt.length ? `<h3>דורש תשומת לב (${dt.length})</h3>${taskTable(dt)}` : ''}
                        ${dp.length ? `<h3>פרויקטים${projLabel ? ' ' + projLabel : ''} (${dp.length})</h3>${projTable(dp)}` : ''}
                        ${dw.length ? `<h3>עומס עבודה (${dw.length})</h3>${peopleTable(dw)}` : ''}
                    </section>`;
                }).join('');
                const summaryRows = depts.map(({ m, label }) => {
                    const dt = tasks.filter(t => deptOfT(t) === m.id);
                    return `<tr><td>${e(label)}</td><td>${projects.filter(p => p.managerId === m.id).length}</td><td>${dt.length}</td><td>${dt.filter(t => Store.isOverdue(t)).length}</td></tr>`;
                }).join('');
                body = `<div class="stats">
                    <div><b>${s.activeProjects}</b>פרויקטים פעילים</div><div><b>${s.inProgress}</b>בביצוע</div>
                    <div><b>${s.pending}</b>ממתינות</div><div><b>${s.overdue}</b>באיחור</div></div>
                <h3>סיכום לפי מחלקות — משימות ${rangeLabel}${st.taskRange === 'all' ? '' : ' ובאיחור'}</h3>
                <table class="summary"><thead><tr><th>מחלקה</th><th>פרויקטים</th><th>משימות לטיפול</th><th>באיחור</th></tr></thead><tbody>${summaryRows}</tbody></table>
                ${sections}`;
            } else body = `<div class="stats">
                    <div><b>${s.activeProjects}</b>פרויקטים פעילים</div><div><b>${s.inProgress}</b>בביצוע</div>
                    <div><b>${s.pending}</b>ממתינות</div><div><b>${s.overdue}</b>באיחור</div></div>
                <h3>דורש תשומת לב — ${rangeLabel}${st.taskRange === 'all' ? '' : ' ובאיחור'} (${tasks.length})</h3>
                ${taskTable(tasks)}
                <h3>פרויקטים פעילים${projLabel ? ' ' + projLabel : ''} (${projects.length})</h3>
                ${projTable(projects)}
                <h3>עומס עבודה בצוות (${people.length})</h3>
                ${peopleTable(people)}`;
        } else {
            const d = this.tableData();
            title = d.title;
            // בהדפסה משמיטים את עמודת התיאור כדי שהטבלה תיכנס לעמוד
            const skip = d.headers.indexOf('תיאור');
            const keep = (_, i) => i !== skip;
            body = `<p class="count">${d.rows.length} שורות</p><table><thead><tr>${d.headers.filter(keep).map(h => `<th>${e(h)}</th>`).join('')}</tr></thead>
                <tbody>${d.rows.map(r => `<tr>${r.filter(keep).map(c => `<td>${e(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        }
        const w = window.open('', '_blank');
        if (!w) { UI.toast('הדפדפן חסם את חלון ההדפסה. אפשרו חלונות קופצים ונסו שוב.', { type: 'error' }); return; }
        w.document.write(`<!DOCTYPE html><html dir="rtl" lang="he"><head><meta charset="UTF-8"><title>${e(title)}</title>
            <style>
                @page { size: A4 landscape; margin: 12mm; }
                body { font-family: Heebo, Arial, sans-serif; color: #111; margin: 0; }
                header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 12px; }
                h1 { font-size: 20px; margin: 0; } .sub { color: #555; font-size: 12px; }
                h3 { font-size: 14px; margin: 18px 0 6px; }
                table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
                th, td { border: 1px solid #bbb; padding: 4px 7px; text-align: right; vertical-align: top; }
                th { background: #f0f0f0; } tr { break-inside: avoid; } thead { display: table-header-group; }
                .stats { display: flex; gap: 10px; margin: 8px 0 4px; } .stats div { border: 1px solid #bbb; padding: 6px 14px; font-size: 12px; text-align: center; }
                .stats b { display: block; font-size: 20px; } .count { color: #555; font-size: 12px; margin: 0 0 6px; }
                .dept { break-before: page; } .dept h2 { font-size: 17px; margin: 0 0 2px; border-bottom: 1px solid #111; padding-bottom: 4px; }
                .dept-sum { font-size: 12px; color: #333; margin: 4px 0 0; } .dept-sum b { color: #b91c1c; }
                table.summary { width: auto; min-width: 50%; }
            </style></head><body>
            <header><h1>${e(title)}</h1><span class="sub">חטיבת ביטוחי בריאות וסיעוד · הודפס ${e(U.fmtLongDate())}</span></header>
            ${body}
            <script>window.onload = () => { window.print(); }<\/script>
            </body></html>`);
        w.document.close();
    }
};

// =====================================================================
// פלטת פקודות / חיפוש מהיר (Ctrl+K)
// =====================================================================
const Palette = {
    items: [],
    index: 0,
    open() {
        const d = document.getElementById('palette');
        d.innerHTML = `
            <div class="palette-card">
                <label class="palette-input">${U.icon('search')}<input type="text" placeholder="חיפוש משימה, פרויקט, עובד או פקודה…" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></label>
                <div class="palette-list" role="listbox"></div>
                <footer class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> ניווט</span><span><kbd>Enter</kbd> בחירה</span></footer>
            </div>`;
        if (!d.open) d.showModal();
        const input = d.querySelector('input');
        input.addEventListener('input', () => this.render(input.value));
        input.addEventListener('keydown', e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); this.move(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); this.move(-1); }
            else if (e.key === 'Enter') { e.preventDefault(); this.pick(this.index); }
        });
        d.onclick = e => {
            if (e.target === d) return d.close();
            const it = e.target.closest('[data-i]');
            if (it) this.pick(+it.dataset.i);
        };
        this.render('');
        input.focus();
    },
    commands() {
        return [
            { kind: 'פעולות', label: 'משימה חדשה', icon: 'plus', hint: 'N', run: () => Forms.task() },
            { kind: 'פעולות', label: 'פרויקט חדש', icon: 'plus', hint: 'P', run: () => Forms.project() },
            ...(Store.me() ? [{ kind: 'פעולות', label: 'המשימות שלי', icon: 'user', run: () => App.gotoTasks({ assignee: Store.meId() }) }] : []),
            { kind: 'פעולות', label: 'משימות באיחור', icon: 'alert', run: () => App.gotoTasks({ due: 'overdue' }) },
            { kind: 'פעולות', label: 'משימות לשבוע הקרוב', icon: 'clock', run: () => App.gotoTasks({ due: '7' }) },
            { kind: 'פעולות', label: 'משימות בעדיפות גבוהה', icon: 'flag', run: () => App.gotoTasks({ priority: 'high' }) },
            { kind: 'ניווט', label: 'סקירה', icon: 'home', hint: '1', run: () => App.go('dashboard') },
            { kind: 'ניווט', label: 'פרויקטים', icon: 'folder', hint: '2', run: () => App.go('projects') },
            { kind: 'ניווט', label: 'משימות', icon: 'checks', hint: '3', run: () => App.go('tasks') },
            { kind: 'ניווט', label: 'לוח שנה', icon: 'calendar', hint: '4', run: () => App.go('calendar') },
            { kind: 'ניווט', label: 'צוות', icon: 'users', hint: '5', run: () => App.go('team') },
            { kind: 'פעולות', label: 'מצב כהה / בהיר', icon: 'moon', hint: 'D', run: () => App.toggleTheme() },
            { kind: 'פעולות', label: 'ייצוא העמוד הנוכחי לאקסל', icon: 'download', run: () => App.exportCSV() },
            { kind: 'פעולות', label: 'הדפסת העמוד הנוכחי', icon: 'printer', run: () => App.print() }
        ];
    },
    render(q) {
        const d = document.getElementById('palette');
        const list = d.querySelector('.palette-list');
        let items = [];
        if (!q.trim()) {
            items = this.commands().slice(0, 10);
            // משימות אחרונות שדורשות טיפול
            const urgent = Filters.sortTasks(Store.openTasks().filter(t => { const n = U.daysUntil(t.dueDate); return n !== null && n <= 2; }), { col: 'due', dir: 'asc' }).slice(0, 5);
            items.push(...urgent.map(t => this.taskItem(t, 'דחוף')));
        } else {
            items.push(...this.commands().filter(c => U.matches(c.label, q)));
            const tasks = Store.tasks.filter(t => U.matches(t.name + ' ' + (t.description || ''), q))
                .sort((a, b) => statusRank(a) - statusRank(b)).slice(0, 8);
            items.push(...tasks.map(t => this.taskItem(t, 'משימות')));
            items.push(...Store.projects.filter(p => U.matches(p.name + ' ' + (p.description || ''), q)).slice(0, 6).map(p => ({
                kind: 'פרויקטים', label: p.name, icon: 'folder', meta: LABELS.projectStatus[p.status], run: () => Drawers.project(p.id)
            })));
            items.push(...Store.employees.filter(e => U.matches(e.name + ' ' + (e.role || ''), q)).slice(0, 5).map(e => ({
                kind: 'עובדים', label: e.name, avatar: e, meta: `${Store.workload(e.id).open} משימות פתוחות`, run: () => App.gotoTasks({ assignee: e.id })
            })));
        }
        this.items = items;
        this.index = 0;
        if (!items.length) {
            list.innerHTML = `<div class="palette-empty">לא נמצאו תוצאות עבור "${U.esc(q)}"</div>`;
            return;
        }
        let html = '', last = '';
        items.forEach((it, i) => {
            if (it.kind !== last) { html += `<div class="palette-group">${U.esc(it.kind)}</div>`; last = it.kind; }
            html += `<div class="palette-item ${i === 0 ? 'active' : ''}" data-i="${i}" role="option">
                ${it.avatar ? U.avatar(it.avatar, 'sm') : `<span class="palette-ic">${U.icon(it.icon)}</span>`}
                <span class="palette-label">${U.esc(it.label)}</span>
                ${it.meta ? `<span class="palette-meta">${it.meta}</span>` : ''}
                ${it.hint ? `<kbd>${it.hint}</kbd>` : ''}
            </div>`;
        });
        list.innerHTML = html;
    },
    taskItem(t, kind) {
        const p = Store.projectById(t.projectId);
        return { kind, label: t.name, icon: t.status === 'completed' ? 'check' : 'checks', meta: `${p ? U.esc(p.name) + ' · ' : ''}${R.due(t.dueDate, t.status)}`, run: () => Drawers.task(t.id) };
    },
    move(delta) {
        if (!this.items.length) return;
        this.index = (this.index + delta + this.items.length) % this.items.length;
        const d = document.getElementById('palette');
        d.querySelectorAll('.palette-item').forEach(el => el.classList.toggle('active', +el.dataset.i === this.index));
        const a = d.querySelector('.palette-item.active');
        if (a) a.scrollIntoView({ block: 'nearest' });
    },
    pick(i) {
        const it = this.items[i];
        if (!it) return;
        document.getElementById('palette').close();
        it.run();
    }
};

document.addEventListener('DOMContentLoaded', () => App.start());

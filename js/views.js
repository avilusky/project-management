/**
 * views.js — עמודי המערכת, מגירות פרטים וטפסים
 */
'use strict';

// =====================================================================
// רכיבים קטנים משותפים
// =====================================================================
const R = {
    status(s) {
        return `<span class="badge st-${U.esc(s)}"><i></i>${U.esc(LABELS.taskStatus[s] || s)}</span>`;
    },
    pstatus(s) {
        return `<span class="badge pst-${U.esc(s)}"><i></i>${U.esc(LABELS.projectStatus[s] || s)}</span>`;
    },
    priority(p) {
        return `<span class="prio prio-${U.esc(p)}" title="עדיפות ${U.esc(LABELS.priority[p] || '')}">${U.icon('flag')}${U.esc(LABELS.priority[p] || p || '—')}</span>`;
    },
    due(dateStr, status) {
        const d = U.dueInfo(dateStr, status);
        return `<span class="due due-${d.cls}">${d.cls === 'overdue' ? U.icon('alert') : U.icon('clock')}${U.esc(d.text)}</span>`;
    },
    check(t) {
        const done = t.status === 'completed';
        return `<button class="check ${done ? 'done' : ''}" data-action="toggle-done" data-id="${U.esc(t.id)}" title="${done ? 'סמן כלא הושלם' : 'סמן כהושלם'}" aria-label="${done ? 'סמן כלא הושלם' : 'סמן כהושלם'}">${U.icon('check')}</button>`;
    },
    progress(p, compact = false) {
        if (!p.total) return `<div class="prog prog-empty"><div class="prog-bar"></div>${compact ? '' : '<span class="prog-label">אין משימות</span>'}</div>`;
        const doneW = p.done / p.total * 100, progW = p.inProgress / p.total * 100;
        return `<div class="prog" title="${p.done} הושלמו · ${p.inProgress} בביצוע · ${p.total - p.done - p.inProgress} ממתינות">
            <div class="prog-bar"><span class="prog-done" style="width:${doneW}%"></span><span class="prog-doing" style="width:${progW}%"></span></div>
            <span class="prog-label">${p.done}/${p.total}</span>
        </div>`;
    },
    /** תגית פרויקט בצבע המחלקה */
    tag(p, clickable = false) {
        if (!p) return '<span class="muted">ללא פרויקט</span>';
        const attrs = clickable ? ` data-action="open-project" data-id="${U.esc(p.id)}"` : '';
        return `<span class="tag d-${Store.deptOfProject(p)} ${clickable ? 'tag-link' : ''}"${attrs} title="${U.esc(p.name)}"><i></i><span>${U.esc(p.name)}</span></span>`;
    },
    selectBox(id, checked) {
        return `<label class="sel" title="בחירה"><input type="checkbox" data-select="${U.esc(id)}" ${checked ? 'checked' : ''} aria-label="בחירת משימה"><span></span></label>`;
    },
    empty(icon, title, text = '', action = '') {
        return `<div class="empty">
            <div class="empty-icon">${U.icon(icon)}</div>
            <h3>${U.esc(title)}</h3>
            ${text ? `<p>${U.esc(text)}</p>` : ''}
            ${action}
        </div>`;
    },
    person(emp, withName = true) {
        if (!emp) return `<span class="person muted">${U.avatar(null, 'sm')}${withName ? '<span>לא הוקצה</span>' : ''}</span>`;
        return `<span class="person">${U.avatar(emp, 'sm')}${withName ? `<span>${U.esc(emp.name)}</span>` : ''}</span>`;
    },
    chips(key, current, options) {
        return `<div class="chips" role="group">${options.map(([v, label, count]) =>
            `<button class="chip ${String(current) === String(v) ? 'active' : ''}" data-set="${key}" data-value="${U.esc(v)}">${U.esc(label)}${count !== undefined && count !== null ? `<span class="chip-count">${count}</span>` : ''}</button>`
        ).join('')}</div>`;
    },
    select(key, current, options, label) {
        return `<label class="select-wrap" title="${U.esc(label)}">
            <span class="select-label">${U.esc(label)}</span>
            <select data-filter="${key}">${options.map(([v, l]) => `<option value="${U.esc(v)}" ${String(current) === String(v) ? 'selected' : ''}>${U.esc(l)}</option>`).join('')}</select>
        </label>`;
    },
    search(key, value, placeholder) {
        return `<label class="search-box">${U.icon('search')}<input type="search" data-filter="${key}" value="${U.esc(value)}" placeholder="${U.esc(placeholder)}" autocomplete="off"></label>`;
    }
};

// =====================================================================
// סינון ומיון (משמש גם לייצוא והדפסה)
// =====================================================================
const Filters = {
    tasks(f, { ignoreStatus = false } = {}) {
        return Store.tasks.filter(t => {
            if (!ignoreStatus) {
                if (f.status === 'open' && t.status === 'completed') return false;
                if (!['open', 'all'].includes(f.status) && t.status !== f.status) return false;
            }
            if (f.manager !== 'all' && !Store.taskOfManager(t, f.manager)) return false;
            if (f.project !== 'all' && t.projectId !== f.project) return false;
            if (f.assignee !== 'all' && t.assigneeId !== f.assignee) return false;
            if (f.priority && f.priority !== 'all' && t.priority !== f.priority) return false;
            if (f.due !== 'all') {
                const n = U.daysUntil(t.dueDate);
                if (n === null) return false;
                if (f.due === 'overdue' && !(n < 0 && t.status !== 'completed')) return false;
                if (f.due === 'today' && n > 0) return false;
                if (f.due === '7' && n > 7) return false;
                if (f.due === '30' && n > 30) return false;
            }
            if (f.q) {
                const p = Store.projectById(t.projectId);
                const a = Store.employeeById(t.assigneeId);
                const hay = [t.name, t.description, p && p.name, a && a.name].join(' ');
                if (!U.matches(hay, f.q)) return false;
            }
            return true;
        });
    },
    sortTasks(list, sort, { statusFirst = true } = {}) {
        const pr = { high: 1, medium: 2, low: 3 };
        const st = { 'in-progress': 1, 'pending': 2, 'completed': 3 };
        const dir = sort.dir === 'desc' ? -1 : 1;
        const name = id => (Store.employeeById(id) || {}).name || 'תתתת';
        const val = t => {
            switch (sort.col) {
                case 'name': return t.name || '';
                case 'project': return (Store.projectById(t.projectId) || {}).name || 'תתתת';
                case 'manager': return (Store.managerOfTask(t) || {}).name || 'תתתת';
                case 'assignee': return name(t.assigneeId);
                case 'priority': return pr[t.priority] || 9;
                case 'status': return st[t.status] || 9;
                default: return t.dueDate || '9999-99-99';
            }
        };
        const byStatus = statusFirst && sort.col !== 'status';
        return [...list].sort((a, b) => {
            // פעילות קודם, ממתינות אחריהן (אלא אם ממיינים לפי סטטוס במפורש)
            if (byStatus) { const r = statusRank(a) - statusRank(b); if (r) return r; }
            const va = val(a), vb = val(b);
            let c = typeof va === 'string' ? va.localeCompare(vb, 'he') : va - vb;
            if (c === 0) c = (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
            return c * dir;
        });
    },
    projects(f) {
        return Store.projects.filter(p => {
            if (f.status === 'open' && p.status === 'completed') return false;
            if (!['open', 'all'].includes(f.status) && p.status !== f.status) return false;
            // "פעילים" = פרויקטים אמיתיים (בלי "ללא פרויקט"), כמו המספר בסקירה
            if (f.status === 'active' && Store.isPlaceholder(p)) return false;
            if (f.manager !== 'all' && p.managerId !== f.manager) return false;
            if (f.due !== 'all') {
                const n = U.daysUntil(p.endDate);
                if (n === null) return false;
                if (f.due === 'overdue' && !(n < 0 && p.status !== 'completed')) return false;
                if (f.due === '30' && n > 30) return false;
                if (f.due === '90' && n > 90) return false;
            }
            if (f.q && !U.matches([p.name, p.description].join(' '), f.q)) return false;
            return true;
        }).sort((a, b) => statusRank(a) - statusRank(b) || (a.endDate || '9999').localeCompare(b.endDate || '9999'));
    }
};

// =====================================================================
// עמודים
// =====================================================================
const Views = {};

// ---------------------------------------------------------------------
// סקירה (דשבורד)
// ---------------------------------------------------------------------
Views.dashboard = {
    title: 'סקירה',
    subtitle: () => U.fmtLongDate(),
    mount(el) { el.innerHTML = '<div class="dash" id="dash"></div>'; },
    /** הנתונים של הסקירה לפי ההיקף והטווחים שנבחרו — משמש גם את ההדפסה והייצוא */
    data() {
        const st = App.state.dash;
        // ---- היקף: מנהל שנבחר ב"אני" רואה את המחלקה שלו (אפשר לעבור ל"כל החטיבה") ----
        const myMgr = App.myManagerFilter();
        const mgr = myMgr !== 'all' && st.scope === 'mine' ? Store.employeeById(myMgr) : null;
        const inScope = t => !mgr || Store.taskOfManager(t, mgr.id);
        const scopeTasks = mgr ? Store.tasks.filter(inScope) : Store.tasks;
        const scopeProjects = mgr ? Store.displayProjects().filter(p => p.managerId === mgr.id) : Store.displayProjects();
        const s = mgr ? (() => {
            const r = { activeProjects: scopeProjects.length, inProgress: 0, pending: 0, overdue: 0, dueWeek: 0, done: 0, total: scopeTasks.length };
            scopeTasks.forEach(t => {
                if (t.status === 'completed') { r.done++; return; }
                if (t.status === 'in-progress') r.inProgress++;
                if (t.status === 'pending') r.pending++;
                if (Store.isOverdue(t)) r.overdue++;
                const n = U.daysUntil(t.dueDate);
                if (n !== null && n >= 0 && n <= 7) r.dueWeek++;
            });
            return r;
        })() : Store.stats();
        const pct = s.total ? Math.round(s.done / s.total * 100) : 0;
        const mgrPreset = mgr ? { manager: mgr.id } : {};

        // ---- משימות שדורשות תשומת לב ----
        const range = st.taskRange;
        let attention = Store.openTasks().filter(t => {
            if (!inScope(t)) return false;
            if (range === 'all') return true;
            const n = U.daysUntil(t.dueDate);
            return n !== null && n <= +range;
        });
        // כל החטיבה (בלי שם / אבי עובדיה): לפי תאריך יעד בלבד. מחלקה: בביצוע קודם, אחר כך לפי תאריך
        attention = Filters.sortTasks(attention, { col: 'due', dir: 'asc' }, { statusFirst: !!mgr });

        // ---- פרויקטים ----
        let projects = scopeProjects.filter(p => {
            if (st.projectRange === 'all') return true;
            const n = U.daysUntil(p.endDate);
            return n !== null && n <= +st.projectRange;
        }).sort((a, b) => (a.endDate || '9999').localeCompare(b.endDate || '9999'));

        // ---- עומס ----
        const people = Store.employees.filter(e => mgr ? (e.id === mgr.id || e.parentId === mgr.id) : e.parentId)
            .map(e => ({ e, w: Store.workload(e.id) }))
            .filter(x => x.w.open > 0)
            .sort((a, b) => b.w.open - a.w.open || b.w.overdue - a.w.overdue);
        const maxOpen = Math.max(1, ...people.map(x => x.w.open));

        return { st, myMgr, mgr, inScope, s, pct, mgrPreset, range, attention, projects, people, maxOpen };
    },
    update() {
        const el = document.getElementById('dash');
        const { st, myMgr, mgr, s, pct, mgrPreset, range, attention, projects, people, maxOpen } = Views.dashboard.data();
        const summary = [];
        if (s.overdue) summary.push(`<b class="t-danger">${s.overdue} ${s.overdue === 1 ? 'משימה באיחור' : 'משימות באיחור'}</b>`);
        if (s.dueWeek) summary.push(`<b>${s.dueWeek}</b> ${s.dueWeek === 1 ? 'משימה לשבוע הקרוב' : 'משימות לשבוע הקרוב'}`);
        const summaryText = summary.length ? 'יש ' + summary.join(' ו־') + '.' : 'אין משימות דחופות. הכל בשליטה.';

        const kpi = (icon, cls, value, label, preset, hint = '') => `
            <button class="kpi kpi-${cls}" data-action="goto-tasks" data-preset='${JSON.stringify({ ...preset, ...mgrPreset })}'>
                <span class="kpi-icon">${U.icon(icon)}</span>
                <span class="kpi-body"><span class="kpi-value">${value}</span><span class="kpi-label">${label}</span></span>
                ${hint ? `<span class="kpi-hint">${hint}</span>` : ''}
                <span class="kpi-go">${U.icon('arrow-left')}</span>
            </button>`;

        const projScroll = (el.querySelector('.dash-projects .card-body') || {}).scrollTop || 0;
        const attScroll = (el.querySelector('.dash-attention .card-body') || {}).scrollTop || 0;
        el.innerHTML = `
            <section class="hero">
                <div class="hero-text">
                    ${myMgr !== 'all' ? `<div class="hero-scope">${R.chips('dash.scope', mgr ? 'mine' : 'all', [['mine', 'המחלקה שלי'], ['all', 'כל החטיבה']])}</div>` : ''}
                    <h2>${U.greeting()}${mgr ? ` <span class="hero-sub">${U.esc(mgr.department || mgr.name)}</span>` : ''}</h2>
                    <p>${summaryText}</p>
                </div>
                <div class="hero-ring" title="${s.done} מתוך ${s.total} משימות הושלמו">
                    <svg viewBox="0 0 36 36"><circle class="ring-bg" cx="18" cy="18" r="15.9"/><circle class="ring-fg" cx="18" cy="18" r="15.9" stroke-dasharray="${pct} 100"/></svg>
                    <div class="hero-ring-text"><strong>${pct}%</strong><span>הושלמו</span></div>
                </div>
            </section>

            <section class="kpis">
                <button class="kpi kpi-projects" data-action="goto-projects" data-preset='${JSON.stringify({ status: 'active', ...mgrPreset })}'>
                    <span class="kpi-icon">${U.icon('folder')}</span>
                    <span class="kpi-body"><span class="kpi-value">${s.activeProjects}</span><span class="kpi-label">פרויקטים פעילים</span></span>
                    <span class="kpi-go">${U.icon('arrow-left')}</span>
                </button>
                ${kpi('progress', 'progress', s.inProgress, 'משימות בביצוע', { status: 'in-progress' })}
                ${kpi('pause', 'pending', s.pending, 'משימות ממתינות', { status: 'pending' })}
                ${kpi('alert', 'overdue', s.overdue, 'משימות באיחור', { status: 'open', due: 'overdue' })}
            </section>

            <section class="dash-grid">
                <div class="card dash-attention">
                    <header class="card-head">
                        <h3><span class="ch-ic ch-red">${U.icon('clock')}</span>דורש תשומת לב</h3>
                        ${R.chips('dash.taskRange', range, [['7', 'שבוע'], ['14', 'שבועיים'], ['30', 'חודש'], ['all', 'הכל']])}
                    </header>
                    <div class="card-body list">
                        ${attention.length ? attention.map(t => Views.dashboard.taskRow(t)).join('') :
                R.empty('check', 'אין משימות פתוחות בטווח הזה', 'אפשר להרחיב את הטווח או ליצור משימה חדשה')}
                    </div>
                    ${attention.length > 10 ? `<footer class="card-foot"><button class="link" data-action="goto-tasks" data-preset='${JSON.stringify({ status: 'open', due: range === 'all' ? 'all' : (+range <= 7 ? '7' : '30'), ...mgrPreset })}'>${attention.length} משימות · לעמוד המשימות ${U.icon('arrow-left')}</button></footer>` : ''}
                </div>

                <div class="card dash-projects">
                    <header class="card-head">
                        <h3><span class="ch-ic ch-green">${U.icon('trend')}</span>התקדמות פרויקטים</h3>
                        ${R.chips('dash.projectRange', st.projectRange, [['30', 'חודש'], ['90', '3 חודשים'], ['all', 'הכל']])}
                    </header>
                    <div class="card-body list">
                        ${projects.length ? projects.map(p => {
                    const pr = Store.projectProgress(p.id);
                    const m = Store.employeeById(p.managerId);
                    return `<div class="row-item proj-row d-${Store.deptOfProject(p)}" data-action="open-project" data-id="${U.esc(p.id)}" tabindex="0">
                                <div class="row-main">
                                    <span class="row-title">${U.esc(p.name)}</span>
                                    <span class="row-meta">${m ? U.esc(m.name) : 'ללא מנהל'} · ${R.due(p.endDate, p.status)}</span>
                                </div>
                                <div class="row-side">${R.progress(pr, true)}</div>
                            </div>`;
                }).join('') : R.empty('folder', 'אין פרויקטים פעילים בטווח הזה')}
                    </div>
                    ${projects.length ? `<footer class="card-foot"><button class="link" data-action="goto-projects" data-preset='${JSON.stringify({ status: 'active', ...mgrPreset })}'>${projects.length} פרויקטים · לעמוד הפרויקטים ${U.icon('arrow-left')}</button></footer>` : ''}
                </div>
            </section>

            <section class="card">
                <header class="card-head">
                    <h3><span class="ch-ic ch-violet">${U.icon('users')}</span>עומס עבודה בצוות</h3>
                    <div class="legend"><span><i class="lg-open"></i>פתוחות</span><span><i class="lg-overdue"></i>באיחור</span></div>
                </header>
                <div class="card-body workload">
                    ${people.length ? people.map(({ e, w }) => `
                        <button class="wl-row" data-action="emp-tasks" data-id="${U.esc(e.id)}" title="${w.open} פתוחות · ${w.overdue} באיחור · ${w.inProgress} בביצוע">
                            <span class="wl-name">${U.avatar(e, 'sm')}<span>${U.esc(e.name)}</span></span>
                            <span class="wl-bar"><span class="wl-fill" style="width:${w.open / maxOpen * 100}%"><span class="wl-over" style="width:${w.open ? w.overdue / w.open * 100 : 0}%"></span></span></span>
                            <span class="wl-num">${w.open}${w.overdue ? `<small class="t-danger"> · ${w.overdue} באיחור</small>` : ''}</span>
                        </button>`).join('') : R.empty('users', 'אין משימות פתוחות לעובדים')}
                </div>
            </section>
        `;
        if (projScroll) { const b = el.querySelector('.dash-projects .card-body'); if (b) b.scrollTop = projScroll; }
        if (attScroll) { const b = el.querySelector('.dash-attention .card-body'); if (b) b.scrollTop = attScroll; }
    },
    taskRow(t) {
        const p = Store.projectById(t.projectId);
        const a = Store.employeeById(t.assigneeId);
        return `<div class="row-item ${t.priority === 'high' ? 'is-high' : ''} ${Store.isOverdue(t) ? 'is-overdue' : ''}" data-action="open-task" data-id="${U.esc(t.id)}" tabindex="0">
            ${R.check(t)}
            <div class="row-main">
                <span class="row-title">${U.esc(t.name)}</span>
                <span class="row-meta">${R.tag(p)}${t.priority === 'high' ? '<span class="t-danger">עדיפות גבוהה</span>' : ''}</span>
            </div>
            <div class="row-side">${R.due(t.dueDate, t.status)}${U.avatar(a, 'sm')}</div>
        </div>`;
    }
};

// ---------------------------------------------------------------------
// פרויקטים
// ---------------------------------------------------------------------
Views.projects = {
    title: 'פרויקטים',
    subtitle: () => {
        const n = Store.displayProjects().length;
        return `${n} פרויקטים פעילים`;
    },
    mount(el) {
        const f = App.state.projects;
        el.innerHTML = `
            <div class="toolbar">
                ${R.search('projects.q', f.q, 'חיפוש פרויקט…')}
                <div id="pj-filters" class="toolbar-filters"></div>
            </div>
            <div id="pj-content"></div>`;
    },
    update() {
        const f = App.state.projects;
        const cnt = (s) => Filters.projects({ ...f, status: s }).length;
        const isDefault = f.status === 'open' && f.manager === 'all' && f.due === 'all' && !f.q;
        document.getElementById('pj-filters').innerHTML = `
            ${R.chips('projects.status', f.status, [['open', 'פתוחים', cnt('open')], ['active', 'פעילים', cnt('active')], ['paused', 'מושהים', cnt('paused')], ['completed', 'הושלמו', cnt('completed')], ['all', 'הכל', cnt('all')]])}
            ${R.select('projects.manager', f.manager, [['all', 'כל המנהלים'], ...Store.managers().map(m => [m.id, m.name])], 'מנהל')}
            ${R.select('projects.due', f.due, [['all', 'כל המועדים'], ['overdue', 'באיחור'], ['30', 'עד 30 יום'], ['90', 'עד 3 חודשים']], 'מועד')}
            ${isDefault ? '' : `<button class="btn btn-ghost btn-sm" data-action="reset-filters" data-scope="projects">${U.icon('reset')}איפוס</button>`}`;

        const list = Filters.projects(f);
        const host = document.getElementById('pj-content');
        if (!list.length) {
            host.innerHTML = R.empty('folder', isDefault ? 'עדיין אין פרויקטים' : 'לא נמצאו פרויקטים', isDefault ? 'צרו פרויקט ראשון כדי להתחיל' : 'נסו לשנות את הסינון',
                isDefault ? `<button class="btn btn-primary" data-action="new-project">${U.icon('plus')}פרויקט חדש</button>` : `<button class="btn btn-ghost" data-action="reset-filters" data-scope="projects">${U.icon('reset')}איפוס סינון</button>`);
            return;
        }

        // קיבוץ לפי מנהל
        const groups = new Map();
        Store.managers().forEach(m => groups.set(m.id, []));
        const orphan = [];
        list.forEach(p => {
            if (p.managerId && groups.has(p.managerId)) groups.get(p.managerId).push(p);
            else if (p.managerId && Store.employeeById(p.managerId)) { groups.set(p.managerId, groups.get(p.managerId) || []); groups.get(p.managerId).push(p); }
            else orphan.push(p);
        });

        const section = (mgr, items) => {
            if (!items.length) return '';
            const open = items.reduce((s, p) => s + Store.projectProgress(p.id).open, 0);
            // ברירת מחדל: סגורות. בחיפוש או בסינון לפי מנהל — פתוחות, כדי שהתוצאות ייראו
            const gid = mgr ? mgr.id : '_none';
            const manual = App.state.openGroups[gid];
            const collapsed = manual !== undefined ? !manual : !(f.q || f.manager !== 'all');
            return `<section class="group d-${mgr ? Store.deptOf(mgr.id) : 0} ${collapsed ? 'collapsed' : ''}">
                <header class="group-head" data-action="toggle-group" data-id="${mgr ? U.esc(mgr.id) : '_none'}">
                    <span class="group-caret">${U.icon('chevron-down')}</span>
                    ${mgr ? U.avatar(mgr) : U.avatar(null)}
                    <div class="group-title"><strong>${mgr ? U.esc(mgr.name) : 'ללא מנהל'}</strong><span>${mgr ? U.esc(mgr.department || '') : ''}</span></div>
                    <span class="group-stat">${items.length} פרויקטים · ${open} משימות פתוחות</span>
                    ${mgr ? `<button class="btn btn-ghost btn-sm group-add" data-action="new-project" data-manager="${U.esc(mgr.id)}" title="פרויקט חדש ל${U.esc(mgr.name)}">${U.icon('plus')}</button>` : ''}
                </header>
                <div class="table-wrap">
                <table class="table">
                    <thead><tr>
                        <th class="w-name">פרויקט</th><th>התקדמות</th><th>פתוחות</th><th>תאריך יעד</th><th>זמן נותר</th><th>סטטוס</th><th class="w-act"></th>
                    </tr></thead>
                    <tbody>${items.map(p => Views.projects.row(p)).join('')}</tbody>
                </table>
                </div>
            </section>`;
        };

        let html = '';
        groups.forEach((items, id) => { html += section(Store.employeeById(id), items); });
        html += section(null, orphan);
        host.innerHTML = `<p class="result-count">מציג ${list.length} פרויקטים</p>` + html;
    },
    row(p) {
        const pr = Store.projectProgress(p.id);
        return `<tr class="clickable ${Store.isPlaceholder(p) ? 'is-placeholder' : ''}" data-action="open-project" data-id="${U.esc(p.id)}" tabindex="0">
            <td class="w-name"><div class="cell-title">${U.esc(p.name)}</div>${p.description ? `<div class="cell-sub">${U.esc(p.description)}</div>` : ''}</td>
            <td>${R.progress(pr)}</td>
            <td class="num">${pr.open}${pr.overdue ? ` <span class="mini-danger">(${pr.overdue} באיחור)</span>` : ''}</td>
            <td class="nowrap">${U.fmtDate(p.endDate)}</td>
            <td>${R.due(p.endDate, p.status)}</td>
            <td>${R.pstatus(p.status)}</td>
            <td class="w-act"><button class="icon-btn" data-action="project-menu" data-id="${U.esc(p.id)}" aria-label="פעולות">${U.icon('more')}</button></td>
        </tr>`;
    }
};

// ---------------------------------------------------------------------
// משימות
// ---------------------------------------------------------------------
Views.tasks = {
    title: 'משימות',
    subtitle: () => {
        const s = Store.stats();
        return `${s.inProgress + s.pending} פתוחות · ${s.overdue} באיחור`;
    },
    mount(el) {
        const f = App.state.tasks;
        el.innerHTML = `
            <div class="toolbar">
                ${R.search('tasks.q', f.q, 'חיפוש משימה, פרויקט או עובד…')}
                <div class="seg" role="group" aria-label="תצוגה">
                    <button class="seg-btn ${f.view === 'table' ? 'active' : ''}" data-set="tasks.view" data-value="table" data-remount="1" title="רשימה">${U.icon('list')}<span>רשימה</span></button>
                    <button class="seg-btn ${f.view === 'board' ? 'active' : ''}" data-set="tasks.view" data-value="board" data-remount="1" title="לוח">${U.icon('board')}<span>לוח</span></button>
                </div>
                <span id="tk-mine"></span>
            </div>
            <div id="tk-filters" class="toolbar-filters wrap"></div>
            <div id="tk-content"></div>`;
    },
    update() {
        const f = App.state.tasks;
        const board = f.view === 'board';

        // אפשרויות לפילטרים
        const projects = Store.projects
            .filter(p => (f.manager === 'all' || p.managerId === f.manager || Store.tasksOf(p.id).some(t => t.assigneeId === f.manager)) && (p.status !== 'completed' || p.id === f.project))
            .sort((a, b) => statusRank(a) - statusRank(b) || a.name.localeCompare(b.name, 'he'));
        if (f.project !== 'all' && !projects.some(p => p.id === f.project)) {
            const sel = Store.projectById(f.project); if (sel) projects.unshift(sel);
        }
        const base = Filters.tasks({ ...f, status: 'all' });
        const c = (s) => base.filter(t => s === 'open' ? t.status !== 'completed' : s === 'all' ? true : t.status === s).length;
        const isDefault = f.status === 'open' && f.manager === 'all' && f.project === 'all' && f.assignee === 'all' && f.due === 'all' && f.priority === 'all' && !f.q;

        const me = Store.me();
        document.getElementById('tk-mine').innerHTML = me
            ? `<button class="btn btn-sm mine-btn ${f.assignee === me.id ? 'active' : ''}" data-set="tasks.assignee" data-value="${f.assignee === me.id ? 'all' : U.esc(me.id)}">${U.avatar(me, 'xs')}המשימות שלי</button>`
            : '';
        // ניקוי בחירה של משימות שכבר לא מוצגות
        App.pruneSelection();
        document.getElementById('tk-filters').innerHTML = `
            ${board ? '' : R.chips('tasks.status', f.status, [['open', 'פתוחות', c('open')], ['pending', 'ממתין', c('pending')], ['in-progress', 'בביצוע', c('in-progress')], ['completed', 'הושלם', c('completed')], ['all', 'הכל', c('all')]])}
            ${R.chips('tasks.due', f.due, [['all', 'כל המועדים'], ['overdue', 'באיחור'], ['today', 'עד היום'], ['7', 'עד שבוע'], ['30', 'עד חודש']])}
            <div class="filter-selects">
                ${R.select('tasks.manager', f.manager, [['all', 'כל המנהלים'], ...Store.managers().map(m => [m.id, m.name])], 'מנהל')}
                ${R.select('tasks.project', f.project, [['all', 'כל הפרויקטים'], ...projects.map(p => [p.id, p.name])], 'פרויקט')}
                ${R.select('tasks.assignee', f.assignee, [['all', 'כל העובדים'], ...Store.employeesSorted().map(e => [e.id, e.name])], 'עובד')}
                ${R.select('tasks.priority', f.priority, [['all', 'כל העדיפויות'], ['high', 'גבוהה'], ['medium', 'בינונית'], ['low', 'נמוכה']], 'עדיפות')}
                ${isDefault ? '' : `<button class="btn btn-ghost btn-sm" data-action="reset-filters" data-scope="tasks">${U.icon('reset')}איפוס</button>`}
            </div>`;

        const host = document.getElementById('tk-content');
        if (board) return this.renderBoard(host, Filters.tasks(f, { ignoreStatus: true }));

        const list = Filters.sortTasks(Filters.tasks(f), f.sort);
        if (!list.length) {
            host.innerHTML = R.empty('checks', isDefault ? 'אין משימות פתוחות' : 'לא נמצאו משימות', isDefault ? 'כל הכבוד! אפשר ליצור משימה חדשה' : 'נסו לשנות את הסינון',
                isDefault ? `<button class="btn btn-primary" data-action="new-task">${U.icon('plus')}משימה חדשה</button>` : `<button class="btn btn-ghost" data-action="reset-filters" data-scope="tasks">${U.icon('reset')}איפוס סינון</button>`);
            return;
        }
        const th = (col, label, cls = '') => {
            const active = f.sort.col === col;
            return `<th class="sortable ${cls} ${active ? 'sorted' : ''}" data-action="sort" data-col="${col}" aria-sort="${active ? (f.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}">${label}<span class="sort-ind">${active ? (f.sort.dir === 'asc' ? '▲' : '▼') : '▲'}</span></th>`;
        };
        host.innerHTML = `
            <p class="result-count">מציג ${list.length} משימות</p>
            <div class="card table-card"><div class="table-wrap">
            <table class="table tasks-table">
                <thead><tr>
                    <th class="w-sel">${R.selectBox('__all', list.length > 0 && list.every(t => App.selection.has(t.id)))}</th>
                    <th class="w-check"></th>
                    ${th('name', 'משימה', 'w-name')}
                    ${th('project', 'פרויקט')}
                    ${th('manager', 'מנהל', 'hide-md')}
                    ${th('assignee', 'עובד')}
                    ${th('priority', 'עדיפות')}
                    ${th('due', 'יעד')}
                    ${th('status', 'סטטוס')}
                </tr></thead>
                <tbody>${list.map(t => this.row(t)).join('')}</tbody>
            </table></div></div>
            ${App.bulkBar()}`;
        host.dataset.visible = list.map(t => t.id).join(',');
    },
    row(t) {
        const p = Store.projectById(t.projectId);
        const m = Store.managerOfTask(t);
        const a = Store.employeeById(t.assigneeId);
        const sel = App.selection.has(t.id);
        const upd = (t.updates || []).length;
        return `<tr class="clickable ${t.status === 'completed' ? 'is-done' : ''} ${Store.isOverdue(t) ? 'is-overdue' : ''} ${sel ? 'is-selected' : ''}" data-action="open-task" data-id="${U.esc(t.id)}" tabindex="0">
            <td class="w-sel">${R.selectBox(t.id, sel)}</td>
            <td class="w-check">${R.check(t)}</td>
            <td class="w-name"><div class="cell-title">${U.esc(t.name)}${upd ? `<span class="upd-count" title="${upd} עדכונים">${U.icon('message')}${upd}</span>` : ''}</div>${t.description ? `<div class="cell-sub">${U.esc(t.description)}</div>` : ''}</td>
            <td class="cell-project">${R.tag(p, true)}</td>
            <td class="hide-md">${m ? R.person(m) : '<span class="muted">—</span>'}</td>
            <td>${R.person(a)}</td>
            <td>${R.priority(t.priority)}</td>
            <td class="nowrap"><div class="due-cell"><span class="due-date">${U.fmtDate(t.dueDate)}</span>${R.due(t.dueDate, t.status)}</div></td>
            <td><button class="status-btn" data-action="status-menu" data-id="${U.esc(t.id)}" title="שינוי סטטוס">${R.status(t.status)}${U.icon('chevron-down')}</button></td>
        </tr>`;
    },
    renderBoard(host, list) {
        const cols = [
            ['pending', 'ממתין', 'pause'],
            ['in-progress', 'בביצוע', 'progress'],
            ['completed', 'הושלם', 'check']
        ];
        host.innerHTML = `<div class="board">${cols.map(([s, label, ic]) => {
            let items = list.filter(t => t.status === s);
            items = s === 'completed'
                ? items.sort((a, b) => (b.completedAt || b.dueDate || '').localeCompare(a.completedAt || a.dueDate || ''))
                : Filters.sortTasks(items, { col: 'due', dir: 'asc' });
            const total = items.length;
            const limit = s === 'completed' ? 20 : 200;
            return `<div class="col col-${s}" data-drop="${s}">
                <header class="col-head">${U.icon(ic)}<strong>${label}</strong><span class="col-count">${total}</span>
                    ${s !== 'completed' ? `<button class="icon-btn" data-action="new-task" data-status="${s}" title="משימה חדשה ב${label}">${U.icon('plus')}</button>` : ''}
                </header>
                <div class="col-body">
                    ${items.slice(0, limit).map(t => this.card(t)).join('') || '<div class="col-empty">גררו משימות לכאן</div>'}
                    ${total > limit ? `<button class="link col-more" data-action="goto-tasks" data-preset='{"status":"completed","view":"table"}'>ועוד ${total - limit} משימות שהושלמו…</button>` : ''}
                </div>
            </div>`;
        }).join('')}</div>`;

        // גרירה ושחרור
        host.querySelectorAll('.kcard').forEach(card => {
            card.addEventListener('dragstart', e => {
                e.dataTransfer.setData('text/plain', card.dataset.id);
                e.dataTransfer.effectAllowed = 'move';
                setTimeout(() => card.classList.add('dragging'));
            });
            card.addEventListener('dragend', () => card.classList.remove('dragging'));
        });
        host.querySelectorAll('[data-drop]').forEach(col => {
            col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('drop-over'); });
            col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop-over'); });
            col.addEventListener('drop', e => {
                e.preventDefault();
                col.classList.remove('drop-over');
                const id = e.dataTransfer.getData('text/plain');
                const t = Store.taskById(id);
                if (t && t.status !== col.dataset.drop) App.changeStatus(id, col.dataset.drop);
            });
        });
    },
    card(t) {
        const p = Store.projectById(t.projectId);
        const a = Store.employeeById(t.assigneeId);
        return `<article class="kcard prio-edge-${U.esc(t.priority)}" draggable="true" data-id="${U.esc(t.id)}" data-action="open-task" tabindex="0">
            <div class="kcard-top">${R.check(t)}<span class="kcard-title">${U.esc(t.name)}</span></div>
            <div class="kcard-project">${R.tag(p)}</div>
            <div class="kcard-foot">${R.due(t.dueDate, t.status)}${R.priority(t.priority)}<span class="spacer"></span>${U.avatar(a, 'sm')}</div>
        </article>`;
    }
};

// ---------------------------------------------------------------------
// לוח שנה
// ---------------------------------------------------------------------
Views.calendar = {
    title: 'לוח שנה',
    /** המשימות שמוצגות בלוח לפי הסינון (משמש גם את ההדפסה והייצוא) */
    tasks(st) {
        return Store.tasks.filter(t => t.dueDate && !U.isFar(t.dueDate)
            && (st.showDone || t.status !== 'completed')
            && (st.assignee === 'all' || t.assigneeId === st.assignee)
            && (st.manager === 'all' || Store.taskOfManager(t, st.manager)));
    },
    subtitle: () => 'מועדי יעד של משימות ופרויקטים',
    mount(el) { el.innerHTML = '<div id="cal-toolbar" class="toolbar"></div><div id="cal"></div>'; },
    update() {
        const st = App.state.calendar;
        const [y, m] = st.month.split('-').map(Number);
        const first = new Date(y, m - 1, 1);
        const monthName = first.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });

        document.getElementById('cal-toolbar').innerHTML = `
            <div class="cal-nav">
                <button class="icon-btn" data-action="cal-move" data-delta="-1" title="חודש קודם">${U.icon('chevron-right')}</button>
                <h2 class="cal-title">${U.esc(monthName)}</h2>
                <button class="icon-btn" data-action="cal-move" data-delta="1" title="חודש הבא">${U.icon('chevron-left')}</button>
                <button class="btn btn-ghost btn-sm" data-action="cal-today">היום</button>
            </div>
            <div class="toolbar-filters">
                ${R.select('calendar.assignee', st.assignee, [['all', 'כל העובדים'], ...Store.employeesSorted().map(e => [e.id, e.name])], 'עובד')}
                ${R.select('calendar.manager', st.manager, [['all', 'כל המנהלים'], ...Store.managers().map(e => [e.id, e.name])], 'מנהל')}
                <label class="toggle"><input type="checkbox" data-filter="calendar.showDone" ${st.showDone ? 'checked' : ''}><span class="toggle-ui"></span>הצג שהושלמו</label>
                <label class="toggle"><input type="checkbox" data-filter="calendar.showProjects" ${st.showProjects ? 'checked' : ''}><span class="toggle-ui"></span>הצג פרויקטים</label>
            </div>`;

        // בניית הרשת — שבוע מתחיל ביום ראשון
        const startOffset = first.getDay();
        const gridStart = new Date(y, m - 1, 1 - startOffset);
        const today = U.todayStr();
        const tasks = Views.calendar.tasks(st);
        const projects = st.showProjects ? Store.projects.filter(p => p.endDate && p.status !== 'completed' && !Store.isPlaceholder(p)
            && (st.manager === 'all' || p.managerId === st.manager)) : [];
        const byDay = {};
        tasks.forEach(t => (byDay[t.dueDate] = byDay[t.dueDate] || { t: [], p: [] }).t.push(t));
        projects.forEach(p => (byDay[p.endDate] = byDay[p.endDate] || { t: [], p: [] }).p.push(p));

        const days = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
        let cells = '';
        // שבוע בלי אף פריט מוצג נמוך; שבוע עם פריטים גדל לפי התוכן
        const weekEmpty = w => {
            for (let k = 0; k < 7; k++) { const d = new Date(gridStart); d.setDate(gridStart.getDate() + w * 7 + k); if (byDay[U.dateToStr(d)]) return false; }
            return true;
        };
        let wkEmpty = false;
        for (let i = 0; i < 42; i++) {
            if (i % 7 === 0) wkEmpty = weekEmpty(i / 7);
            const d = new Date(gridStart); d.setDate(gridStart.getDate() + i);
            const ds = U.dateToStr(d);
            if (i === 35 && d.getMonth() !== m - 1) break; // שורה שישית מיותרת
            const inMonth = d.getMonth() === m - 1;
            const items = byDay[ds] || { t: [], p: [] };
            const pr = { high: 1, medium: 2, low: 3 };
            items.t.sort((a, b) => statusRank(a) - statusRank(b) || (pr[a.priority] || 9) - (pr[b.priority] || 9));
            // משימות קודם, ויעדי פרויקטים אחריהן (כדי שיעדי פרויקטים לא ידחקו משימות ל"ועוד")
            const all = [
                ...items.t.map(t => {
                    const cls = t.status === 'completed' ? 'ev-done' : (ds < today ? 'ev-overdue' : 'ev-' + t.status);
                    const m = Store.deptManagerOfTask(t);
                    return `<button class="ev ${cls} d-${m ? Store.deptOf(m.id) : 0}" data-action="open-task" data-id="${U.esc(t.id)}" title="${U.esc(t.name)}"><i></i><span>${U.esc(t.name)}</span></button>`;
                }),
                ...items.p.map(p => `<button class="ev ev-project d-${Store.deptOf(p.managerId)}" data-action="open-project" data-id="${U.esc(p.id)}" title="יעד פרויקט: ${U.esc(p.name)}">${U.icon('flag')}<span>${U.esc(p.name)}</span></button>`)
            ];
            const max = Infinity; // מציגים הכל: יום עמוס פשוט גדל
            cells += `<div class="day ${wkEmpty ? 'wk-empty' : ''} ${inMonth ? '' : 'out'} ${ds === today ? 'today' : ''} ${d.getDay() === 6 ? 'sat' : ''}" data-action="cal-day" data-date="${ds}">
                <div class="day-head"><span class="day-num">${d.getDate()}</span>${all.length ? '' : `<span class="day-add">${U.icon('plus')}</span>`}</div>
                <div class="day-events">${all.slice(0, max).join('')}${all.length > max ? `<button class="ev-more" data-action="cal-more" data-date="${ds}">ועוד ${all.length - max}</button>` : ''}</div>
            </div>`;
        }
        document.getElementById('cal').innerHTML = `
            <div class="cal card">
                <div class="cal-head">${days.map(d => `<div>${d}</div>`).join('')}</div>
                <div class="cal-grid">${cells}</div>
            </div>
            <div class="cal-legend">
                <div class="cl-group">
                    <span class="cl-title">צבע = מחלקה</span>
                    <span class="cl-chip d-1">סיעוד</span><span class="cl-chip d-2">בריאות</span><span class="cl-chip d-3">ביקורת</span>
                </div>
                <div class="cl-group">
                    <span class="cl-title">נקודה = סטטוס</span>
                    <span class="cl-item"><i class="dot" style="background:var(--slate)"></i>ממתין</span>
                    <span class="cl-item"><i class="dot" style="background:var(--blue)"></i>בביצוע</span>
                    <span class="cl-item"><i class="dot" style="background:var(--green)"></i><s>הושלם</s></span>
                    <span class="cl-item cl-overdue"><i class="dot" style="background:var(--red)"></i>באיחור</span>
                </div>
                <div class="cl-group">
                    <span class="cl-item">${U.icon('flag')}יעד סיום של פרויקט</span>
                </div>
            </div>
            <p class="cal-hint">לחיצה על יום ריק יוצרת משימה עם מועד יעד באותו יום</p>`;
    },
    dayDetails(ds) {
        const tasks = Store.tasks.filter(t => t.dueDate === ds);
        const projects = Store.projects.filter(p => p.endDate === ds);
        const date = U.parseDate(ds).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
        UI.openDrawer(`
            <div class="drawer-card">
                <header class="drawer-head">
                    <div><span class="eyebrow">יום</span><h2>${U.esc(date)}</h2></div>
                    <button class="icon-btn" data-action="close-drawer" aria-label="סגור">${U.icon('x')}</button>
                </header>
                <div class="drawer-body">
                    ${projects.length ? `<h4 class="section-title">יעדי פרויקטים</h4><div class="list">${projects.map(p => `<div class="row-item" data-action="open-project" data-id="${U.esc(p.id)}" tabindex="0"><div class="row-main"><span class="row-title">${U.esc(p.name)}</span></div>${R.pstatus(p.status)}</div>`).join('')}</div>` : ''}
                    <h4 class="section-title">משימות (${tasks.length})</h4>
                    <div class="list">${tasks.map(t => Views.dashboard.taskRow(t)).join('') || '<p class="muted">אין משימות</p>'}</div>
                </div>
                <footer class="drawer-foot"><button class="btn btn-primary" data-action="new-task" data-due="${ds}">${U.icon('plus')}משימה ליום זה</button></footer>
            </div>`);
    }
};

// ---------------------------------------------------------------------
// צוות
// ---------------------------------------------------------------------
Views.team = {
    title: 'צוות',
    subtitle: () => `${Store.employees.length} אנשי צוות ב־${Store.managers().length} מחלקות`,
    mount(el) { el.innerHTML = '<div id="team"></div>'; },
    update() {
        const head = Store.divisionHead();
        const managers = Store.managers();
        const maxOpen = Math.max(1, ...Store.employees.map(e => Store.workload(e.id).open));
        const member = (e, isMgr = false) => {
            const w = Store.workload(e.id);
            return `<div class="member ${isMgr ? 'is-mgr' : ''}">
                <button class="member-main" data-action="emp-tasks" data-id="${U.esc(e.id)}" title="הצג את המשימות של ${U.esc(e.name)}">
                    ${U.avatar(e, isMgr ? 'lg' : '')}
                    <span class="member-text"><strong>${U.esc(e.name)}</strong><span>${U.esc(e.role || '')}</span></span>
                    <span class="member-stats">
                        <span class="pill ${w.open ? '' : 'pill-muted'}" title="משימות פתוחות">${w.open} פתוחות</span>
                        ${w.overdue ? `<span class="pill pill-danger" title="משימות באיחור">${w.overdue} באיחור</span>` : ''}
                    </span>
                </button>
                <div class="member-bar" title="עומס יחסי"><span style="width:${w.open / maxOpen * 100}%"></span></div>
                <button class="icon-btn member-add" data-action="new-task" data-assignee="${U.esc(e.id)}" title="משימה חדשה ל${U.esc(e.name)}">${U.icon('plus')}</button>
            </div>`;
        };
        document.getElementById('team').innerHTML = `
            ${head ? `<div class="org-head card">${member(head, true)}</div><div class="org-line"></div>` : ''}
            <div class="departments">
                ${managers.map(m => {
            const team = Store.teamOf(m.id);
            const projCount = Store.projects.filter(p => p.managerId === m.id && p.status === 'active' && !Store.isPlaceholder(p)).length;
            const open = [m, ...team].reduce((s, e) => s + Store.workload(e.id).open, 0);
            return `<section class="dept card d-${Store.deptOf(m.id)}">
                        <header class="dept-head">
                            <span class="eyebrow">${U.esc(m.department || '')}</span>
                            <div class="dept-stats">
                                <button class="link" data-action="manager-projects" data-id="${U.esc(m.id)}">${projCount} פרויקטים</button>
                                <span>·</span><span>${open} משימות פתוחות</span>
                            </div>
                        </header>
                        ${member(m, true)}
                        <div class="dept-team">${team.map(e => member(e)).join('') || '<p class="muted">אין עובדים במחלקה</p>'}</div>
                    </section>`;
        }).join('')}
            </div>`;
    }
};

// =====================================================================
// מגירות פרטים
// =====================================================================
const Drawers = {
    task(id) {
        const t = Store.taskById(id);
        if (!t) { UI.closeDrawer(); return; }
        const prevBox = document.querySelector(`#drawer .upd-form[data-task="${CSS.escape(id)}"] textarea`);
        const draft = prevBox ? prevBox.value : '';
        const hadFocus = prevBox && document.activeElement === prevBox;
        const p = Store.projectById(t.projectId);
        const m = Store.managerOfTask(t);
        const a = Store.employeeById(t.assigneeId);
        const due = U.dueInfo(t.dueDate, t.status);
        const d = UI.openDrawer(`
            <div class="drawer-card">
                <header class="drawer-head">
                    <div class="drawer-title">
                        <span class="eyebrow">${U.icon('checks')}משימה</span>
                        <h2>${U.esc(t.name)}</h2>
                    </div>
                    <button class="icon-btn" data-action="task-menu" data-id="${U.esc(t.id)}" aria-label="פעולות נוספות">${U.icon('more')}</button>
                    <button class="icon-btn" data-action="close-drawer" aria-label="סגור">${U.icon('x')}</button>
                </header>
                <div class="drawer-body">
                    <div class="status-switch" role="group" aria-label="סטטוס">
                        ${TASK_STATUSES.map(s => `<button class="ss-btn ss-${s} ${t.status === s ? 'active' : ''}" data-action="set-status" data-id="${U.esc(t.id)}" data-status="${s}">${U.icon(s === 'completed' ? 'check' : s === 'in-progress' ? 'progress' : 'pause')}${LABELS.taskStatus[s]}</button>`).join('')}
                    </div>
                    ${due.cls === 'overdue' ? `<div class="callout callout-danger">${U.icon('alert')}המשימה ${U.esc(due.text)}</div>` : ''}
                    <dl class="props">
                        <dt>פרויקט</dt><dd>${p ? `<button class="link" data-action="open-project" data-id="${U.esc(p.id)}">${U.esc(p.name)}</button>` : '<span class="muted">ללא פרויקט</span>'}</dd>
                        <dt>מנהל אחראי</dt><dd>${R.person(m)}</dd>
                        <dt>עובד אחראי</dt><dd>${a ? `<button class="link plain" data-action="emp-tasks" data-id="${U.esc(a.id)}">${R.person(a)}</button>` : R.person(null)}</dd>
                        <dt>עדיפות</dt><dd>${R.priority(t.priority)}</dd>
                        <dt>תאריך התחלה</dt><dd>${U.fmtDate(t.startDate)}</dd>
                        <dt>תאריך יעד</dt><dd>${U.fmtDate(t.dueDate)} ${R.due(t.dueDate, t.status)}</dd>
                        ${t.completedAt ? `<dt>הושלם ב־</dt><dd>${U.fmtDate(t.completedAt.slice(0, 10))}</dd>` : ''}
                    </dl>
                    <h4 class="section-title">תיאור</h4>
                    <div class="desc">${t.description ? U.esc(t.description) : '<span class="muted">אין תיאור</span>'}</div>
                    <h4 class="section-title">עדכונים והערות ${(t.updates || []).length ? `<span class="muted">(${t.updates.length})</span>` : ''}</h4>
                    <form class="upd-form" data-task="${U.esc(t.id)}">
                        ${U.avatar(Store.me(), 'sm')}
                        <textarea name="text" rows="1" placeholder="${Store.me() ? 'הוספת עדכון, החלטה או הערה…' : 'הוספת עדכון… (כדאי לבחור "אני" בסרגל הצד)'}"></textarea>
                        <button type="submit" class="btn btn-primary btn-sm">הוספה</button>
                    </form>
                    <ol class="updates">
                        ${[...(t.updates || [])].sort((x, y) => (y.at || '').localeCompare(x.at || '')).map(u => {
                const by = Store.employeeById(u.by);
                return `<li class="upd">
                                ${U.avatar(by, 'sm')}
                                <div class="upd-body">
                                    <div class="upd-head"><strong>${by ? U.esc(by.name) : 'ללא שם'}</strong><span class="muted" title="${U.esc(new Date(u.at).toLocaleString('he-IL'))}">${U.esc(U.ago(u.at))}</span>
                                        <button class="icon-btn upd-del" data-action="del-update" data-id="${U.esc(t.id)}" data-at="${U.esc(u.at)}" title="מחיקת עדכון">${U.icon('x')}</button></div>
                                    <div class="upd-text">${U.esc(u.text)}</div>
                                </div>
                            </li>`;
            }).join('')}
                    </ol>
                    ${t.createdAt ? `<p class="meta-foot">נוצרה ${U.fmtDate(t.createdAt.slice(0, 10))}</p>` : ''}
                </div>
                <footer class="drawer-foot">
                    <button class="btn btn-primary" data-action="edit-task" data-id="${U.esc(t.id)}">${U.icon('edit')}עריכה</button>
                    <button class="btn btn-ghost" data-action="dup-task" data-id="${U.esc(t.id)}">${U.icon('copy')}שכפול</button>
                    <span class="spacer"></span>
                    <button class="btn btn-ghost danger" data-action="delete-task" data-id="${U.esc(t.id)}">${U.icon('trash')}מחיקה</button>
                </footer>
            </div>`);
        d.dataset.kind = 'task';
        d.dataset.id = id;
        const box = d.querySelector('.upd-form textarea');
        if (box) {
            box.value = draft;
            if (hadFocus) box.focus();
            const grow = () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight + 2, 200) + 'px'; box.style.overflowY = box.scrollHeight > 200 ? 'auto' : 'hidden'; };
            box.addEventListener('input', grow); grow();
            box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); box.form.requestSubmit(); } });
            box.form.addEventListener('submit', e => { e.preventDefault(); App.addUpdate(id, box); });
        }
    },

    project(id) {
        const p = Store.projectById(id);
        if (!p) { UI.closeDrawer(); return; }
        const m = Store.employeeById(p.managerId);
        const pr = Store.projectProgress(id);
        const tasks = Filters.sortTasks(Store.tasksOf(id), { col: 'due', dir: 'asc' });
        const open = tasks.filter(t => t.status !== 'completed');
        const done = tasks.filter(t => t.status === 'completed');
        const d = UI.openDrawer(`
            <div class="drawer-card">
                <header class="drawer-head">
                    <div class="drawer-title">
                        <span class="eyebrow">${U.icon('folder')}פרויקט</span>
                        <h2>${U.esc(p.name)}</h2>
                    </div>
                    <button class="icon-btn" data-action="project-menu" data-id="${U.esc(p.id)}" aria-label="פעולות נוספות">${U.icon('more')}</button>
                    <button class="icon-btn" data-action="close-drawer" aria-label="סגור">${U.icon('x')}</button>
                </header>
                <div class="drawer-body">
                    <div class="proj-summary">
                        <div class="proj-ring">
                            <svg viewBox="0 0 36 36"><circle class="ring-bg" cx="18" cy="18" r="15.9"/><circle class="ring-fg" cx="18" cy="18" r="15.9" stroke-dasharray="${pr.pct} 100"/></svg>
                            <strong>${pr.pct}%</strong>
                        </div>
                        <div class="proj-nums">
                            <div><strong>${pr.total}</strong><span>משימות</span></div>
                            <div><strong>${pr.inProgress}</strong><span>בביצוע</span></div>
                            <div><strong>${pr.done}</strong><span>הושלמו</span></div>
                            <div class="${pr.overdue ? 't-danger' : ''}"><strong>${pr.overdue}</strong><span>באיחור</span></div>
                        </div>
                    </div>
                    <dl class="props">
                        <dt>סטטוס</dt><dd>${R.pstatus(p.status)}</dd>
                        <dt>מנהל אחראי</dt><dd>${R.person(m)}</dd>
                        <dt>תאריך התחלה</dt><dd>${U.fmtDate(p.startDate)}</dd>
                        <dt>תאריך יעד</dt><dd>${U.fmtDate(p.endDate)} ${R.due(p.endDate, p.status === 'completed' ? 'completed' : '')}</dd>
                    </dl>
                    ${p.description ? `<h4 class="section-title">תיאור</h4><div class="desc">${U.esc(p.description)}</div>` : ''}
                    <h4 class="section-title section-title-row">משימות פתוחות (${open.length})
                        <button class="btn btn-ghost btn-sm" data-action="new-task" data-project="${U.esc(p.id)}">${U.icon('plus')}הוספה</button>
                    </h4>
                    <div class="list">${open.map(t => Views.dashboard.taskRow(t)).join('') || '<p class="muted">אין משימות פתוחות</p>'}</div>
                    ${done.length ? `<details class="done-list"><summary>הושלמו (${done.length})</summary><div class="list">${done.map(t => Views.dashboard.taskRow(t)).join('')}</div></details>` : ''}
                </div>
                <footer class="drawer-foot">
                    <button class="btn btn-primary" data-action="edit-project" data-id="${U.esc(p.id)}">${U.icon('edit')}עריכה</button>
                    <button class="btn btn-ghost" data-action="goto-tasks" data-preset='${JSON.stringify({ project: p.id, status: 'open', manager: 'all', assignee: 'all', due: 'all', priority: 'all', q: '' })}'>${U.icon('list')}בטבלת המשימות</button>
                    <span class="spacer"></span>
                    <button class="btn btn-ghost danger" data-action="delete-project" data-id="${U.esc(p.id)}">${U.icon('trash')}מחיקה</button>
                </footer>
            </div>`);
        d.dataset.kind = 'project';
        d.dataset.id = id;
    }
};

// =====================================================================
// טפסים
// =====================================================================
const Forms = {
    seg(name, current, options) {
        return `<div class="seg seg-form" role="radiogroup">${options.map(([v, l, cls]) =>
            `<label class="seg-btn ${cls || ''}"><input type="radio" name="${name}" value="${v}" ${current === v ? 'checked' : ''}><span>${l}</span></label>`
        ).join('')}</div>`;
    },

    projectOptions(selected) {
        const groups = Store.managers().map(m => {
            const ps = Store.projects
                .filter(p => p.managerId === m.id && (p.status !== 'completed' || p.id === selected))
                .sort((a, b) => Store.isPlaceholder(b) - Store.isPlaceholder(a) || statusRank(a) - statusRank(b) || a.name.localeCompare(b.name, 'he'));
            if (!ps.length) return '';
            return `<optgroup label="${U.esc(m.name)}">${ps.map(p => `<option value="${U.esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${U.esc(p.name)}${p.status === 'paused' ? ' (מושהה)' : ''}</option>`).join('')}</optgroup>`;
        }).join('');
        const mgrIds = Store.managers().map(m => m.id);
        const others = Store.projects.filter(p => !mgrIds.includes(p.managerId) && (p.status !== 'completed' || p.id === selected));
        return `<option value="">בחרו פרויקט…</option>${groups}${others.length ? `<optgroup label="אחר">${others.map(p => `<option value="${U.esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${U.esc(p.name)}</option>`).join('')}</optgroup>` : ''}`;
    },

    assigneeOptions(selected, preferManager) {
        const head = Store.divisionHead();
        const mgrs = Store.managers();
        // הצוות של מנהל הפרויקט מופיע ראשון
        const ordered = preferManager ? [...mgrs.filter(m => m.id === preferManager), ...mgrs.filter(m => m.id !== preferManager)] : mgrs;
        const used = new Set();
        let html = '<option value="">בחרו עובד…</option>';
        ordered.forEach(m => {
            const people = [m, ...Store.teamOf(m.id)];
            people.forEach(p => used.add(p.id));
            html += `<optgroup label="${U.esc(m.department || m.name)}">${people.map(e => `<option value="${U.esc(e.id)}" ${e.id === selected ? 'selected' : ''}>${U.esc(e.name)}${e.id === m.id ? ' (מנהל/ת)' : ''}</option>`).join('')}</optgroup>`;
        });
        const rest = Store.employeesSorted().filter(e => !used.has(e.id));
        if (rest.length) html += `<optgroup label="${head ? 'הנהלה ואחר' : 'אחר'}">${rest.map(e => `<option value="${U.esc(e.id)}" ${e.id === selected ? 'selected' : ''}>${U.esc(e.name)}</option>`).join('')}</optgroup>`;
        return html;
    },

    task(id = null, preset = {}) {
        const t = id ? Store.taskById(id) : null;
        const v = {
            name: '', description: '', projectId: '', assigneeId: '', priority: 'medium', status: 'pending',
            startDate: U.todayStr(), dueDate: '', ...(t || {}), ...preset
        };
        const proj = Store.projectById(v.projectId);
        const isNew = !t;
        const title = preset._duplicate ? 'שכפול משימה' : isNew ? 'משימה חדשה' : 'עריכת משימה';
        const m = UI.openModal(`
            <form class="modal-card form" id="task-form" novalidate>
                <header class="modal-head">
                    <h2>${title}</h2>
                    <button type="button" class="icon-btn" data-close aria-label="סגור">${U.icon('x')}</button>
                </header>
                <div class="modal-body">
                    <div class="field">
                        <input class="input-title" name="name" required maxlength="200" placeholder="מה צריך לעשות?" value="${U.esc(v.name)}" autofocus>
                        <span class="field-error" data-err="name">יש להזין שם למשימה</span>
                    </div>
                    <div class="field">
                        <textarea name="description" rows="3" placeholder="תיאור, הערות, קישורים… (לא חובה)">${U.esc(v.description || '')}</textarea>
                    </div>
                    <div class="grid-2">
                        <div class="field">
                            <label>פרויקט</label>
                            <select name="projectId" required>${this.projectOptions(v.projectId)}</select>
                            <span class="field-hint" id="mgr-hint">${proj ? this.mgrHint(proj) : 'המנהל האחראי נקבע לפי הפרויקט'}</span>
                            <span class="field-error" data-err="projectId">יש לבחור פרויקט</span>
                        </div>
                        <div class="field">
                            <label>עובד אחראי</label>
                            <select name="assigneeId" required>${this.assigneeOptions(v.assigneeId, proj && proj.managerId)}</select>
                            <span class="field-error" data-err="assigneeId">יש לבחור עובד</span>
                        </div>
                    </div>
                    <div class="grid-2">
                        <div class="field">
                            <label>תאריך התחלה</label>
                            <input type="date" name="startDate" required value="${U.esc(v.startDate || '')}">
                        </div>
                        <div class="field">
                            <label>תאריך יעד</label>
                            <input type="date" name="dueDate" required value="${U.esc(v.dueDate || '')}">
                            <div class="quick-dates">
                                <button type="button" data-due="0">היום</button>
                                <button type="button" data-due="1">מחר</button>
                                <button type="button" data-due="7">שבוע</button>
                                <button type="button" data-due="30">חודש</button>
                                <button type="button" data-due="far">ללא הגבלה</button>
                            </div>
                            <span class="field-error" data-err="dueDate">יש לבחור תאריך יעד (לא לפני תאריך ההתחלה)</span>
                        </div>
                    </div>
                    <div class="grid-2">
                        <div class="field">
                            <label>עדיפות</label>
                            ${this.seg('priority', v.priority, [['low', 'נמוכה', 'p-low'], ['medium', 'בינונית', 'p-medium'], ['high', 'גבוהה', 'p-high']])}
                        </div>
                        <div class="field">
                            <label>סטטוס</label>
                            ${this.seg('status', v.status, [['pending', 'ממתין'], ['in-progress', 'בביצוע'], ['completed', 'הושלם']])}
                        </div>
                    </div>
                </div>
                <footer class="modal-foot">
                    <span class="kbd-hint"><kbd>Ctrl</kbd>+<kbd>Enter</kbd> לשמירה</span>
                    <span class="spacer"></span>
                    <button type="button" class="btn btn-ghost" data-close>ביטול</button>
                    ${isNew ? '<button type="submit" class="btn btn-ghost" data-again="1">שמירה והוספת עוד</button>' : ''}
                    <button type="submit" class="btn btn-primary">${U.icon('check')}שמירה</button>
                </footer>
            </form>`);

        const form = m.querySelector('form');
        this.wire(form);
        form.projectId.addEventListener('change', () => {
            const p = Store.projectById(form.projectId.value);
            document.getElementById('mgr-hint').innerHTML = p ? this.mgrHint(p) : 'המנהל האחראי נקבע לפי הפרויקט';
            const cur = form.assigneeId.value;
            form.assigneeId.innerHTML = this.assigneeOptions(cur, p && p.managerId);
        });
        form.querySelectorAll('[data-due]').forEach(b => b.addEventListener('click', () => {
            form.dueDate.value = b.dataset.due === 'far' ? '2099-12-31' : U.addDays(U.todayStr(), +b.dataset.due);
            form.dataset.dirty = '1';
        }));
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const again = e.submitter && e.submitter.dataset.again;
            const data = {
                name: form.name.value.trim(),
                description: form.description.value.trim(),
                projectId: form.projectId.value,
                assigneeId: form.assigneeId.value,
                startDate: form.startDate.value,
                dueDate: form.dueDate.value,
                priority: form.priority.value,
                status: form.status.value
            };
            const errs = {
                name: !data.name,
                projectId: !data.projectId,
                assigneeId: !data.assigneeId,
                dueDate: !data.dueDate || (data.startDate && data.dueDate < data.startDate)
            };
            if (this.showErrors(form, errs)) return;
            await App.run(async () => {
                await Store.saveTask(t ? t.id : null, data);
                form.dataset.dirty = '';
                UI.toast(t ? 'המשימה עודכנה' : 'המשימה נוצרה', { type: 'success', duration: 2500 });
                if (again) Forms.task(null, { projectId: data.projectId, assigneeId: data.assigneeId, startDate: data.startDate, dueDate: data.dueDate, priority: data.priority });
                else UI.closeModal();
            });
        });
    },

    mgrHint(p) {
        const m = Store.employeeById(p.managerId);
        return m ? `מנהל אחראי: <b>${U.esc(m.name)}</b>` : 'לפרויקט אין מנהל';
    },

    project(id = null, preset = {}) {
        const p = id ? Store.projectById(id) : null;
        const v = { name: '', description: '', managerId: '', status: 'active', startDate: U.todayStr(), endDate: '', ...(p || {}), ...preset };
        const m = UI.openModal(`
            <form class="modal-card form" id="project-form" novalidate>
                <header class="modal-head">
                    <h2>${p ? 'עריכת פרויקט' : 'פרויקט חדש'}</h2>
                    <button type="button" class="icon-btn" data-close aria-label="סגור">${U.icon('x')}</button>
                </header>
                <div class="modal-body">
                    <div class="field">
                        <input class="input-title" name="name" required maxlength="200" placeholder="שם הפרויקט" value="${U.esc(v.name)}" autofocus>
                        <span class="field-error" data-err="name">יש להזין שם לפרויקט</span>
                    </div>
                    <div class="field">
                        <textarea name="description" rows="3" placeholder="מטרת הפרויקט, היקף, הערות… (לא חובה)">${U.esc(v.description || '')}</textarea>
                    </div>
                    <div class="grid-2">
                        <div class="field">
                            <label>מנהל אחראי</label>
                            <select name="managerId" required>
                                <option value="">בחרו מנהל…</option>
                                ${Store.managers().map(mg => `<option value="${U.esc(mg.id)}" ${mg.id === v.managerId ? 'selected' : ''}>${U.esc(mg.name)} — ${U.esc(mg.department || '')}</option>`).join('')}
                            </select>
                            <span class="field-error" data-err="managerId">יש לבחור מנהל</span>
                        </div>
                        <div class="field">
                            <label>סטטוס</label>
                            ${this.seg('status', v.status, [['active', 'פעיל'], ['paused', 'מושהה'], ['completed', 'הושלם']])}
                        </div>
                    </div>
                    <div class="grid-2">
                        <div class="field">
                            <label>תאריך התחלה</label>
                            <input type="date" name="startDate" required value="${U.esc(v.startDate || '')}">
                        </div>
                        <div class="field">
                            <label>תאריך יעד</label>
                            <input type="date" name="endDate" required value="${U.esc(v.endDate || '')}">
                            <div class="quick-dates">
                                <button type="button" data-due="30">חודש</button>
                                <button type="button" data-due="90">3 חודשים</button>
                                <button type="button" data-due="180">חצי שנה</button>
                                <button type="button" data-due="eoy">סוף השנה</button>
                                <button type="button" data-due="far">ללא הגבלה</button>
                            </div>
                            <span class="field-error" data-err="endDate">יש לבחור תאריך יעד (לא לפני תאריך ההתחלה)</span>
                        </div>
                    </div>
                </div>
                <footer class="modal-foot">
                    <span class="kbd-hint"><kbd>Ctrl</kbd>+<kbd>Enter</kbd> לשמירה</span>
                    <span class="spacer"></span>
                    <button type="button" class="btn btn-ghost" data-close>ביטול</button>
                    <button type="submit" class="btn btn-primary">${U.icon('check')}שמירה</button>
                </footer>
            </form>`);
        const form = m.querySelector('form');
        this.wire(form);
        form.querySelectorAll('[data-due]').forEach(b => b.addEventListener('click', () => {
            const k = b.dataset.due;
            form.endDate.value = k === 'far' ? '2099-12-31' : k === 'eoy' ? `${new Date().getFullYear()}-12-31` : U.addDays(form.startDate.value || U.todayStr(), +k);
            form.dataset.dirty = '1';
        }));
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const data = {
                name: form.name.value.trim(),
                description: form.description.value.trim(),
                managerId: form.managerId.value,
                status: form.status.value,
                startDate: form.startDate.value,
                endDate: form.endDate.value
            };
            const errs = { name: !data.name, managerId: !data.managerId, endDate: !data.endDate || (data.startDate && data.endDate < data.startDate) };
            if (this.showErrors(form, errs)) return;
            await App.run(async () => {
                await Store.saveProject(p ? p.id : null, data);
                form.dataset.dirty = '';
                UI.closeModal();
                UI.toast(p ? 'הפרויקט עודכן' : 'הפרויקט נוצר', { type: 'success', duration: 2500 });
            });
        });
    },

    wire(form) {
        form.addEventListener('input', () => { form.dataset.dirty = '1'; });
        form.addEventListener('change', e => {
            form.dataset.dirty = '1';
            const err = form.querySelector(`[data-err="${e.target.name}"]`);
            if (err) err.closest('.field').classList.remove('invalid');
        });
        form.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', async () => {
            if (form.dataset.dirty === '1' && !(await Forms.confirmDiscard())) return;
            UI.closeModal();
        }));
        form.addEventListener('keydown', e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
        });
        // Esc במודל עם שינויים — שואל לפני סגירה
        const modal = form.closest('dialog');
        modal.oncancel = async (e) => {
            if (form.dataset.dirty === '1') {
                e.preventDefault();
                if (await Forms.confirmDiscard()) UI.closeModal();
            }
        };
    },

    confirmDiscard() {
        return UI.confirm({ title: 'לצאת בלי לשמור?', message: 'השינויים שהזנתם יאבדו.', confirmLabel: 'יציאה בלי שמירה', danger: true });
    },

    showErrors(form, errs) {
        let first = null;
        Object.entries(errs).forEach(([name, bad]) => {
            const f = form.querySelector(`[data-err="${name}"]`);
            if (!f) return;
            f.closest('.field').classList.toggle('invalid', !!bad);
            if (bad && !first) first = form.elements[name];
        });
        if (first) { first.focus(); return true; }
        return false;
    }
};

/**
 * ui.js — רכיבי ממשק משותפים: חלון, מגירה, הודעות, אישור, תפריט
 */
'use strict';

const UI = {
    // ---------------- חלון (Modal) ----------------
    openModal(html, { wide = false, onClose = null } = {}) {
        const m = document.getElementById('modal');
        m.className = 'modal' + (wide ? ' modal-wide' : '');
        m.innerHTML = html;
        U.hydrateIcons(m);
        m._onClose = onClose;
        m.oncancel = null;
        if (!m.open) m.showModal();
        const first = m.querySelector('[autofocus], input:not([type=hidden]), select, textarea');
        if (first) setTimeout(() => first.focus(), 30);
        return m;
    },
    closeModal() {
        const m = document.getElementById('modal');
        if (m.open) m.close();
    },

    // ---------------- מגירה (Drawer) ----------------
    openDrawer(html) {
        const d = document.getElementById('drawer');
        const scroll = d.open ? (d.querySelector('.drawer-body') || {}).scrollTop : 0;
        d.innerHTML = html;
        U.hydrateIcons(d);
        if (!d.open) d.showModal();
        const body = d.querySelector('.drawer-body');
        if (body && scroll) body.scrollTop = scroll;
        return d;
    },
    closeDrawer() {
        const d = document.getElementById('drawer');
        if (d.open) d.close();
        d.dataset.kind = '';
        d.dataset.id = '';
    },

    /**
     * כשחלון מודאלי פתוח, כל מה שמחוצה לו לא לחיץ.
     * לכן תפריטים והודעות מוצגים בתוך החלון העליון ביותר שפתוח כרגע.
     */
    topLayer() {
        for (const id of ['confirm', 'modal', 'palette', 'drawer']) {
            const d = document.getElementById(id);
            if (d && d.open) return d;
        }
        return document.body;
    },
    toTop(el) {
        const host = UI.topLayer();
        if (el.parentNode !== host) host.appendChild(el);
    },

    // ---------------- הודעות (Toast) ----------------
    toast(message, { type = 'info', action = null, actionLabel = 'ביטול', duration = 5000 } = {}) {
        const host = document.getElementById('toasts');
        const el = document.createElement('div');
        el.className = `toast toast-${type}`;
        const ic = type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info';
        el.innerHTML = `${U.icon(ic)}<span class="toast-msg">${U.esc(message)}</span>`;
        if (action) {
            const b = document.createElement('button');
            b.className = 'toast-action';
            b.textContent = actionLabel;
            b.onclick = () => { action(); dismiss(); };
            el.appendChild(b);
        }
        const close = document.createElement('button');
        close.className = 'toast-close';
        close.setAttribute('aria-label', 'סגור');
        close.innerHTML = U.icon('x');
        close.onclick = () => dismiss();
        el.appendChild(close);
        host.appendChild(el);
        UI.toTop(host);
        requestAnimationFrame(() => el.classList.add('in'));
        let timer = setTimeout(dismiss, duration);
        el.addEventListener('mouseenter', () => clearTimeout(timer));
        el.addEventListener('mouseleave', () => { timer = setTimeout(dismiss, 2000); });
        function dismiss() {
            el.classList.remove('in');
            setTimeout(() => el.remove(), 250);
        }
    },

    // ---------------- אישור ----------------
    confirm({ title, message, confirmLabel = 'אישור', danger = false }) {
        return new Promise(resolve => {
            const m = document.getElementById('confirm');
            m.innerHTML = `
                <form method="dialog" class="modal-card confirm">
                    <div class="confirm-icon ${danger ? 'danger' : ''}">${U.icon(danger ? 'trash' : 'info')}</div>
                    <h2>${U.esc(title)}</h2>
                    <p>${U.esc(message)}</p>
                    <div class="modal-actions center">
                        <button type="button" class="btn btn-ghost" data-r="0">ביטול</button>
                        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-r="1" autofocus>${U.esc(confirmLabel)}</button>
                    </div>
                </form>`;
            m.showModal();
            m.querySelector('[data-r="1"]').focus();
            let done = false;
            const finish = (v) => { if (done) return; done = true; if (m.open) m.close(); resolve(v); };
            m.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => finish(b.dataset.r === '1')));
            m.addEventListener('close', () => finish(false), { once: true });
        });
    },

    // ---------------- תפריט נפתח ----------------
    /** items: [{label, icon, onClick, danger, divider}] */
    menu(anchor, items) {
        const menu = document.getElementById('menu');
        menu.innerHTML = items.map((it, i) => it.divider
            ? '<div class="menu-divider"></div>'
            : `<button class="menu-item ${it.danger ? 'danger' : ''} ${it.active ? 'active' : ''}" data-i="${i}">${it.icon ? U.icon(it.icon) : ''}<span>${U.esc(it.label)}</span>${it.hint ? `<kbd>${U.esc(it.hint)}</kbd>` : ''}</button>`
        ).join('');
        UI.toTop(menu);
        menu.hidden = false;
        const z = window.__zoom || 1; // מיקום במסך מוגדל: מחשבים בפיקסלים של המסך ומחלקים בהגדלה
        const r = anchor.getBoundingClientRect();
        const mw = menu.offsetWidth * z, mh = menu.offsetHeight * z;
        let left = r.left; // RTL: יישור לקצה הימני של העוגן
        left = r.right - mw;
        if (left < 8) left = 8;
        let top = r.bottom + 6;
        if (top + mh > innerHeight - 8) top = r.top - mh - 6;
        menu.style.left = left / z + 'px';
        menu.style.top = Math.max(8, top) / z + 'px';
        const off = (e) => {
            if (e.type === 'keydown' && e.key !== 'Escape') return;
            if (e.type === 'mousedown' && menu.contains(e.target)) return;
            UI.closeMenu();
        };
        menu._off = off;
        setTimeout(() => {
            document.addEventListener('mousedown', off);
            document.addEventListener('keydown', off);
            window.addEventListener('scroll', off, { capture: true, once: true });
        });
        menu.querySelectorAll('.menu-item').forEach(b => b.addEventListener('click', () => {
            const it = items[+b.dataset.i];
            UI.closeMenu();
            it.onClick && it.onClick();
        }));
        const first = menu.querySelector('.menu-item');
        if (first) first.focus();
    },
    closeMenu() {
        const menu = document.getElementById('menu');
        menu.hidden = true;
        if (menu._off) {
            document.removeEventListener('mousedown', menu._off);
            document.removeEventListener('keydown', menu._off);
        }
    }
};

// סגירה בלחיצה על הרקע (גם למודל וגם למגירה)
['modal', 'drawer', 'confirm'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('mousedown', e => {
        if (e.target !== el) return;
        // במודל עם טופס שהשתנה — לא לסגור בטעות
        if (id === 'modal' && el.querySelector('form[data-dirty="1"]')) {
            el.querySelector('.modal-card')?.classList.add('shake');
            setTimeout(() => el.querySelector('.modal-card')?.classList.remove('shake'), 400);
            return;
        }
        el.close();
    });
    el.addEventListener('close', () => {
        // החזרת הודעות פתוחות לשכבה שמתחת
        UI.toTop(document.getElementById('toasts'));
        if (id === 'modal' && el._onClose) { const f = el._onClose; el._onClose = null; f(); }
        if (id === 'drawer') { el.dataset.kind = ''; el.dataset.id = ''; }
    });
});

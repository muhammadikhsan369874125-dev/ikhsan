import { validateProductFormPayload } from './product-validation.mjs';
import { isImportProduct } from './product-rules.mjs';

(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'naga-expired-v1';
  const LOG_KEY = 'naga-activity-log-v1';
  const pageIds = {
    home: 'homeScreen',
    activity: 'activityScreen',
    info: 'infoScreen',
    update: 'updateScreen',
    profile: 'profileScreen'
  };

  const dateText = (value) => {
    if (!value) return 'Belum diatur';
    const date = new Date(value + 'T00:00:00');
    return Number.isNaN(date.getTime()) ? value :
      new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric'
      }).format(date);
  };

  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  function normalizeCategory(value) {
    const raw = String(value || 'Lainnya').normalize('NFKC').trim();
    const key = raw.toLocaleLowerCase('id-ID').replace(/[\s._-]+/g, '');
    if (!key || key === 'lainnya' || key === 'other') return 'Lainnya';
    if (key.includes('telur') || key === 'egg' || key === 'eggs') return 'Telur';
    if (key.includes('sosis') || key.includes('bakso')) return 'Sosis / Bakso';
    if (key.includes('frozen') || key.includes('beku')) return 'Frozen Food';
    if (key.includes('keju') || key.includes('cheese')) return 'Keju';
    if (key.includes('butter') || key.includes('mentega')) return 'Butter';
    if (key.includes('yogurt') || key.includes('yoghurt')) return 'Yogurt';
    if (key.includes('susu') || key.includes('milk') || /\\bmilk life\\b/i.test(raw)) return 'Susu';
    if (/\\b(kimbo|vigo|sausage)\\b/i.test(raw)) return 'Sosis / Bakso';
    if (/\\b(cedea|seafood king)\\b/i.test(raw)) return 'Frozen Food';
    if (/\\barla\\b/i.test(raw)) return 'Keju';
    return raw.replace(/\s+/g, ' ');
  }

  const THEME_KEY = 'naga-theme-v1';
  function applyTheme(theme, persist = true) {
    const selected = theme === 'dark' ? 'dark' : 'light';
    document.body.dataset.theme = selected;
    const button = $('themeToggle');
    if (button) {
      button.textContent = selected === 'dark' ? '☀' : '☾';
      button.setAttribute('aria-label', selected === 'dark' ? 'Gunakan tema terang' : 'Gunakan tema gelap');
      button.title = selected === 'dark' ? 'Tema terang' : 'Tema gelap';
    }
    if (persist) {
      try { localStorage.setItem(THEME_KEY, selected); } catch {}
    }
  }
  let savedTheme = 'light';
  try { savedTheme = localStorage.getItem(THEME_KEY) || 'light'; } catch {}
  applyTheme(savedTheme, false);

  function reportAppError(error) {
    const message = error?.message || String(error || 'Kesalahan tidak diketahui');
    const notice = document.getElementById('notice');
    if (notice) notice.textContent = 'Terjadi kendala aplikasi. Muat ulang aplikasi. Detail: ' + message.slice(0, 180);
    console.error('NAGA APP RUNTIME ERROR:', error);
  }
  window.addEventListener('error', event => reportAppError(event.error || event.message));
  window.addEventListener('unhandledrejection', event => reportAppError(event.reason));

  function readStore() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function readItems() {
    if (window.NAGA_REMOTE_ITEMS_READY && Array.isArray(window.NAGA_REMOTE_ITEMS)) {
      return window.NAGA_REMOTE_ITEMS.map(item => ({
        ...item,
        category: normalizeCategory(item.category)
      }));
    }
    const seed = Array.isArray(window.NAGA_SEED?.events)
      ? window.NAGA_SEED.events : [];
    const saved = readStore();
    const modern = Array.isArray(saved.imported);
    const imported = modern ? saved.imported : [];
    const done = modern ? (saved.done || {}) : saved;
    const seedIds = new Set(seed.map((item) => String(item.id)));
    return [
      ...seed,
      ...imported.filter((item) => !seedIds.has(String(item.id)))
    ].map((item) => ({ ...item, category: normalizeCategory(item.category), done: !!done[item.id] }));
  }

  window.NAGA_AI_GET_CONTEXT = () => {
    try {
      return readItems().slice(0, 250).map((item) => ({
        name: String(item.title || item.name || 'Produk').slice(0, 180),
        category: String(item.category || 'Lainnya').slice(0, 60),
        actionDate: String(item.actionDate || '').slice(0, 20),
        expiryDate: String(item.expiryDate || '').slice(0, 20),
        done: Boolean(item.done),
        isImport: isImportProduct(item),
        description: String(item.description || '').slice(0, 240)
      }));
    } catch {
      return [];
    }
  };

  function writeItems(items) {
    const old = readStore();
    const seedIds = new Set(
      (window.NAGA_SEED?.events || []).map((item) => String(item.id))
    );
    const done = {};
    items.forEach((item) => {
      if (item.done) done[String(item.id)] = true;
    });
    const imported = items
      .filter((item) => !seedIds.has(String(item.id)))
      .map(({ done: _done, ...item }) => item);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...old,
      done,
      imported
    }));
  }

  function getLogs() {
    try {
      const logs = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      return Array.isArray(logs) ? logs : [];
    } catch {
      return [];
    }
  }

  function addLog(item, done) {
    const logs = getLogs();
    logs.unshift({
      id: String(item.id),
      title: item.title || 'Produk',
      done,
      actor: window.NAGA_SESSION?.fullName ||
        window.NAGA_SESSION?.username || 'Pengguna',
      at: new Date().toISOString()
    });
    localStorage.setItem(LOG_KEY, JSON.stringify(logs.slice(0, 100)));
  }

  async function setHandled(id, done) {
    if (window.NAGA_SESSION?.role === 'viewer') {
      throw new Error('Akun Seluruh Staff hanya memiliki akses baca.');
    }
    const list = readItems();
    const item = list.find((entry) => String(entry.id) === String(id));
    if (!item) throw new Error('Barang tidak ditemukan.');
    if (window.NAGA_REMOTE_ITEMS_READY) {
      if (!done) throw new Error('Status penanganan yang sudah dikonfirmasi tidak dapat dibatalkan oleh staf.');
      if (item.done) return;
      if (typeof window.NAGA_MARK_HANDLED !== 'function') {
        throw new Error('Layanan kalender bersama belum siap.');
      }
      await window.NAGA_MARK_HANDLED(item);
      addLog(item, true);
      renderAll();
      return;
    }
    item.done = !!done;
    writeItems(list);
    addLog(item, item.done);
    renderAll();
  }

  window.addEventListener('naga:shared-calendar', () => renderAll());

  async function addProduct(payload) {
    if (window.NAGA_SESSION?.role === 'viewer') {
      throw new Error('Akun Seluruh Staff tidak diizinkan menambah atau mengubah data.');
    }
    const fields = validateProductFormPayload(payload);
    fields.category = normalizeCategory(fields.category);
    const list = readItems();
    const item = {
      id: 'manual-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      ...fields,
      url: '',
      done: false,
      source: 'Dibuat melalui aplikasi'
    };
    if (window.NAGA_REMOTE_ITEMS_READY) {
      if (typeof window.NAGA_SAVE_PRODUCT !== 'function') {
        throw new Error('Layanan penyimpanan bersama belum siap.');
      }
      await window.NAGA_SAVE_PRODUCT(item);
      return item;
    }
    list.unshift(item);
    writeItems(list);
    return item;
  }

  async function updateLocalProduct(id, payload) {
    if (window.NAGA_SESSION?.role === 'viewer') {
      throw new Error('Akun Seluruh Staff tidak diizinkan menambah atau mengubah data.');
    }
    const fields = validateProductFormPayload(payload);
    fields.category = normalizeCategory(fields.category);
    const list = readItems();
    const item = list.find((entry) => String(entry.id) === String(id));
    if (!item) throw new Error('Barang tidak ditemukan.');
    const updated = {
      ...item,
      ...fields
    };
    if (window.NAGA_REMOTE_ITEMS_READY) {
      if (typeof window.NAGA_SAVE_PRODUCT !== 'function') {
        throw new Error('Layanan penyimpanan bersama belum siap.');
      }
      await window.NAGA_SAVE_PRODUCT(updated);
      return;
    }
    const index = list.findIndex((entry) => String(entry.id) === String(id));
    list[index] = updated;
    writeItems(list);
  }

  window.NAGA_APP = {
    getProducts: readItems,
    addProduct,
    updateProduct: updateLocalProduct,
    setHandled
  };

  const css = `
    :root{--naga-navy:#172554;--naga-red:#b5121b;--naga-ink:#182234;--naga-muted:#717b8c;--naga-line:#e8eaf0;--naga-bg:#f5f6fa}
    body{padding-bottom:calc(88px + env(safe-area-inset-bottom,0px))}
    .topbar{position:sticky;top:0;z-index:70;min-height:72px;box-shadow:0 3px 15px #17255408}
    #sessionBar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #sessionName{font-size:12px;font-weight:700;color:var(--naga-navy)}
    #profileButton{display:none!important}
    .app-screen[hidden]{display:none!important}
    .app-screen:not([hidden]){display:block}
    .module-page{max-width:1180px;margin:0 auto;padding:22px 18px 112px}
    .module-heading{margin:0 0 16px}
    .module-heading .eyebrow{margin-bottom:6px}
    .module-heading h1{font-size:clamp(25px,4vw,34px);line-height:1.12;letter-spacing:-.04em;color:var(--naga-navy);margin:0}
    .module-heading p{margin:7px 0 0;color:var(--naga-muted);font-size:13px}
    .module-card{background:#fff;border:1px solid var(--naga-line);border-radius:17px;padding:17px;margin-bottom:12px;box-shadow:0 3px 12px #17255405}
    .module-card h2{font-size:17px;color:var(--naga-navy);margin:0 0 8px}
    .module-card>p{font-size:13px;margin:5px 0;color:var(--naga-muted)}
    .bottom-nav{position:fixed;z-index:100;left:50%;bottom:0;transform:translateX(-50%);width:min(100%,860px);display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:2px;padding:9px 8px calc(9px + env(safe-area-inset-bottom,0px));background:#fffffff2;backdrop-filter:blur(14px);border:1px solid #e7e9ef;border-bottom:0;border-radius:22px 22px 0 0;box-shadow:0 -8px 30px #14213d12}
    .bottom-nav button{min-width:0;border:0;background:transparent;color:#777f8d;border-radius:12px;padding:7px 2px 5px;font:600 10px/1.2 system-ui;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:4px;cursor:pointer}
    .bottom-nav .nav-icon{font-size:21px;line-height:1.1}
    .bottom-nav button.active{color:var(--naga-red);background:#fff1f1}
    .bottom-nav button.active:after{content:"";width:24px;height:3px;background:var(--naga-red);border-radius:6px}
    .agenda-row,.history-row,.product-info-row,.edit-product-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 0;border-top:1px solid var(--naga-line)}
    .agenda-row:first-child,.history-row:first-child,.product-info-row:first-child,.edit-product-row:first-child{border-top:0}
    .agenda-detail,.product-info-row>div,.edit-product-row>div{min-width:0;display:flex;flex-direction:column;gap:4px}
    .agenda-detail strong,.product-info-row strong,.edit-product-row strong,.history-row strong{font-size:13px;color:var(--naga-ink);overflow-wrap:anywhere}
    .agenda-dates{font-size:11px;color:#667085;line-height:1.5}
    .muted{color:var(--naga-muted)}
    .status-pill{display:inline-flex;align-items:center;white-space:nowrap;border-radius:20px;padding:5px 9px;font-size:10px;font-weight:750}
    .status-pill.is-done{background:#e7f6ed;color:#176a43}
    .status-pill.is-open{background:#fff1e8;color:#a44a17}
    .empty-state{padding:22px;text-align:center;color:var(--naga-muted);font-size:13px}
    .category-overview{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .category-tile{background:var(--white);border:1px solid var(--naga-line);border-radius:14px;padding:14px;display:flex;gap:9px;align-items:center}
    .category-tile strong{font-size:23px;color:var(--naga-navy)}
    .category-tile span{font-size:12px;color:var(--ink);font-weight:650}
    .form-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .form-field{display:flex;flex-direction:column;gap:6px}
    .form-field.full{grid-column:1/-1}
    .form-field label{font-size:12px;font-weight:700;color:#465166}
    .form-field input,.form-field select,.form-field textarea{width:100%;min-width:0;border:1px solid #dce2eb;border-radius:10px;padding:12px;background:#fff;color:var(--naga-ink);font:14px system-ui}
    .form-field textarea{min-height:80px;resize:vertical}
    .import-flag-field{padding:12px;border:1px solid var(--naga-line);border-radius:11px;background:#f8faff}
    .import-flag-field label{display:flex;align-items:center;gap:9px;font-size:13px!important;color:var(--naga-navy)!important}
    .import-flag-field input{width:18px!important;height:18px;accent-color:#2456d8}
    .import-flag-field small{font-size:11px;color:var(--naga-muted);line-height:1.45}
    body[data-theme="dark"] .import-flag-field{background:#0d1727;border-color:#40516b}
    body[data-theme="dark"] .import-flag-field label{color:#e5edff!important}
    .btn.primary{background:var(--naga-navy);color:#fff}
    .btn.secondary{background:#f0f3fa;color:#26365b;border:1px solid #e0e5ef}
    .form-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
    .sync-note{padding:12px;border-radius:12px;background:#fff8e8;color:#805a1c;font-size:11px;line-height:1.5;margin-top:12px}
    #profileScreen{position:relative!important;inset:auto!important;z-index:auto!important;max-width:860px;margin:0 auto!important;padding:24px 16px 116px!important;background:var(--naga-bg)!important;color:var(--naga-ink)!important;font-family:system-ui,-apple-system,"Segoe UI",sans-serif!important}
    #profileScreen h2,#profileScreen h3{color:var(--naga-navy)!important}
    #profileScreen>p{color:var(--naga-muted)!important}
    #profileScreen #changePinBox,#profileScreen #profileCard{background:#fff!important;border:1px solid var(--naga-line)!important;border-radius:17px!important;color:var(--naga-ink)!important}
    #profileScreen #changePinBox p{color:var(--naga-muted)!important}
    #profileScreen #changePinBox input{background:#fff!important;border:1px solid #dce2eb!important;color:var(--naga-ink)!important}
    #profileScreen .profile-field-label{color:var(--naga-muted);font-size:11px}
    #profileScreen .profile-field-value{color:var(--naga-ink);font-size:14px;font-weight:700;overflow-wrap:anywhere}
    .profile-hero{display:flex;align-items:center;gap:14px;padding:16px;background:#fff;border:1px solid var(--naga-line);border-radius:18px;margin-bottom:14px}
    .profile-avatar{width:58px;height:58px;border-radius:50%;background:var(--naga-red);color:#fff;display:grid;place-items:center;font-size:22px;font-weight:800;flex:none}
    .profile-hero strong{font-size:17px;color:var(--naga-navy)}
    .profile-hero span{display:block;font-size:12px;color:var(--naga-muted)}
    .profile-account-id{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .profile-account-id code{font-size:10px;overflow-wrap:anywhere;color:#4c5668}
    .profile-edit-form{background:#fff;border:1px solid var(--naga-line);border-radius:16px;padding:16px;margin:12px 0}
    .profile-edit-form label{display:block;font-size:12px;font-weight:700;margin:10px 0 5px;color:#465166}
    .profile-edit-form input{width:100%;padding:12px;border:1px solid #dce2eb;border-radius:9px;font:14px system-ui}
    @media(min-width:760px){.category-overview{grid-template-columns:repeat(4,minmax(0,1fr))}.module-page{padding-top:28px}.bottom-nav{bottom:12px;border-radius:18px}}
    @media(max-width:420px){.module-page{padding-left:13px;padding-right:13px}.bottom-nav button{font-size:9px}.bottom-nav .nav-icon{font-size:19px}.form-grid{grid-template-columns:1fr}.form-field.full{grid-column:auto}}
    /* Accessible, consistent dark theme across every application module. */
    body[data-theme="dark"]{
      color-scheme:dark;
      --naga-navy:#e5edff;--naga-red:#ff7b83;--naga-ink:#e6edf7;
      --naga-muted:#a6b2c5;--naga-line:#334155;--naga-bg:#0b1220;
      --navy:#e5edff;--blue:#9bb5ff;--red:#ff7b83;--ink:#e6edf7;
      --muted:#a6b2c5;--line:#334155;--bg:#0b1220;--white:#151f30;
      background:var(--bg);color:var(--ink)
    }
    body[data-theme="dark"] .topbar,
    body[data-theme="dark"] .module-card,
    body[data-theme="dark"] .profile-hero,
    body[data-theme="dark"] #profileScreen #changePinBox,
    body[data-theme="dark"] #profileScreen #profileCard,
    body[data-theme="dark"] .profile-edit-form{
      background:#151f30!important;border-color:#334155!important;color:#e6edf7!important
    }
    body[data-theme="dark"] .module-heading h1,
    body[data-theme="dark"] .module-card h2,
    body[data-theme="dark"] #sessionName,
    body[data-theme="dark"] .profile-hero strong,
    body[data-theme="dark"] #profileScreen h2,
    body[data-theme="dark"] #profileScreen h3{color:#e5edff!important}
    body[data-theme="dark"] .module-heading p,
    body[data-theme="dark"] .module-card>p,
    body[data-theme="dark"] .muted,
    body[data-theme="dark"] .agenda-dates,
    body[data-theme="dark"] .profile-hero span{color:#a6b2c5!important}
    body[data-theme="dark"] .bottom-nav{
      background:#111b2bf2;border-color:#334155;box-shadow:0 -8px 30px #0008
    }
    body[data-theme="dark"] .bottom-nav button{color:#a6b2c5}
    body[data-theme="dark"] .bottom-nav button.active{color:#ff9ba1;background:#38212b}
    body[data-theme="dark"] .bottom-nav button.active:after{background:#ff7b83}
    body[data-theme="dark"] .category-tile{background:#1b2940;border-color:#40516b}
    body[data-theme="dark"] .category-tile strong{color:#c8d5ff!important}
    body[data-theme="dark"] .category-tile span{color:#f1f5fb!important}
    body[data-theme="dark"] .form-field label,
    body[data-theme="dark"] .profile-edit-form label{color:#cbd5e1}
    body[data-theme="dark"] .form-field input,
    body[data-theme="dark"] .form-field select,
    body[data-theme="dark"] .form-field textarea,
    body[data-theme="dark"] #profileScreen #changePinBox input,
    body[data-theme="dark"] .profile-edit-form input{
      background:#0d1727!important;border-color:#40516b!important;color:#f1f5fb!important
    }
    body[data-theme="dark"] .btn.secondary{background:#26354c!important;color:#e5edff!important;border-color:#40516b!important}
    body[data-theme="dark"] .status-pill.is-done{background:#123b31;color:#8de0b4}
    body[data-theme="dark"] .status-pill.is-open{background:#482b1d;color:#ffc08a}
    body[data-theme="dark"] .sync-note{background:#3c321b;color:#f6d58a}
    body[data-theme="dark"] .assistant-panel{background:#151f30;color:#e6edf7;border-color:#40516b}
    body[data-theme="dark"] .assistant-head strong,
    body[data-theme="dark"] .assistant-choice strong,
    body[data-theme="dark"] .assistant-answer h3{color:#e5edff}
    body[data-theme="dark"] .assistant-choice,
    body[data-theme="dark"] .assistant-answer{background:#0d1727;border-color:#40516b;color:#e6edf7}
    body[data-theme="dark"] .assistant-choice span,
    body[data-theme="dark"] .assistant-subtitle,
    body[data-theme="dark"] .assistant-note{color:#a6b2c5}
    body[data-theme="dark"] .assistant-answer p,
    body[data-theme="dark"] .assistant-answer li{color:#e6edf7}
    body[data-theme="dark"] .assistant-search{background:#0d1727;border-color:#40516b;color:#f1f5fb}
    body[data-theme="dark"] #profileScreen{background:#0b1220!important;color:#e6edf7!important}
    body[data-theme="dark"] #profileScreen #changePinBox p,
    body[data-theme="dark"] #profileScreen>p{color:#a6b2c5!important}
    body[data-theme="dark"] #profileScreen .profile-field-value{color:#f1f5fb!important}
    body[data-theme="dark"] #profileScreen .profile-field-label{color:#a6b2c5!important}

  `;
  const style = make('style');
  style.id = 'naga-app-shell-style';
  style.textContent = css;
  document.head.append(style);

  const themeStyle = make('style');
  themeStyle.id = 'naga-theme-style';
  themeStyle.textContent = `
    .theme-toggle{border:1px solid var(--line);background:var(--white);color:var(--ink);border-radius:10px;padding:7px 11px;font:700 16px system-ui;cursor:pointer;min-width:40px}
    body[data-theme="dark"]{color-scheme:dark;--navy:#e7edff;--blue:#9ab0ff;--red:#ff777e;--ink:#edf2ff;--muted:#a6b0c4;--line:#303a4d;--bg:#0b1220;--white:#151e2e;--amber:#ffc36b;--green:#72d6a2;--naga-navy:#e7edff;--naga-red:#ff777e;--naga-ink:#edf2ff;--naga-muted:#a6b0c4;--naga-line:#303a4d;--naga-bg:#0b1220}
    body[data-theme="dark"]{background:var(--bg)!important;color:var(--ink)!important}
    body[data-theme="dark"] .topbar,body[data-theme="dark"] .panel,body[data-theme="dark"] .stat,body[data-theme="dark"] .module-card,body[data-theme="dark"] #profileScreen #changePinBox,body[data-theme="dark"] #profileScreen #profileCard,body[data-theme="dark"] .profile-hero,body[data-theme="dark"] .profile-edit-form{background:#151e2e!important;color:var(--ink)!important;border-color:var(--line)!important}
    body[data-theme="dark"] th,body[data-theme="dark"] .bottom-nav{background:#111a29!important;color:#b7c2d7!important;border-color:var(--line)!important}
    body[data-theme="dark"] td,body[data-theme="dark"] .history-row,body[data-theme="dark"] .agenda-row,body[data-theme="dark"] .product-info-row,body[data-theme="dark"] .edit-product-row{color:var(--ink)!important;border-color:var(--line)!important}
    body[data-theme="dark"] td:first-child,body[data-theme="dark"] .module-card h2,body[data-theme="dark"] .module-heading h1,body[data-theme="dark"] #profileScreen h2,body[data-theme="dark"] #profileScreen h3{color:var(--navy)!important}
    body[data-theme="dark"] input,body[data-theme="dark"] select,body[data-theme="dark"] textarea,body[data-theme="dark"] #authCard{background:#0f1726!important;color:var(--ink)!important;border-color:#39465d!important}
    body[data-theme="dark"] #logoutButton{
      background:#253149!important;color:#e7edff!important;
      border:1px solid #566b8a!important;border-radius:8px!important;
      font-weight:700!important;box-shadow:0 2px 8px #0003!important
    }
    body[data-theme="dark"] #logoutButton:hover{
      background:#354965!important;border-color:#8ba5d8!important
    }
    body[data-theme="dark"] #logoutButton:focus-visible{
      outline:3px solid #91b4ff!important;outline-offset:3px
    }
    body[data-theme="dark"] .calendar-link,body[data-theme="dark"] .text-btn,body[data-theme="dark"] .calendar-open{color:#a9bdff!important}
    body[data-theme="dark"] .btn.secondary,body[data-theme="dark"] .status-pill{background:#253149!important;color:#e7edff!important;border-color:#39465d!important}
    body[data-theme="dark"] .btn.primary{
      background:#2858d8!important;color:#fff!important;border:1px solid #6f91ff!important;
      box-shadow:0 3px 12px #0006!important
    }
    body[data-theme="dark"] .btn.primary:disabled{
      background:#354965!important;color:#e9effb!important;border-color:#566b8a!important;
      opacity:1!important;cursor:not-allowed!important;box-shadow:none!important
    }
    body[data-theme="dark"] .btn.primary:focus-visible{
      outline:3px solid #91b4ff!important;outline-offset:3px
    }
    .form-message{min-height:18px;margin:10px 0 0;font-size:12px;line-height:1.45}
    .form-message[data-state="success"]{color:#167348}
    .form-message[data-state="error"]{color:#b42318}
    body[data-theme="dark"] .form-message[data-state="success"]{color:#8de0b4}
    body[data-theme="dark"] .form-message[data-state="error"]{color:#ff9c9c}
    body[data-theme="dark"] #authScreen{background:#0b1220!important}
    body[data-theme="dark"] #authCard h1{color:#e7edff!important}
    body[data-theme="dark"] .status-pill.is-done,body[data-theme="dark"] .tag.done{background:#123b2d!important;color:#8ce0b5!important}
    body[data-theme="dark"] .status-pill.is-open,body[data-theme="dark"] .tag.due{background:#48291f!important;color:#ffc29f!important}
    body[data-theme="dark"] footer{color:#7f8aa0}
    @media(max-width:420px){.topbar{gap:6px}.brand img{width:78px}.theme-toggle{min-width:32px;padding:6px 7px}.calendar-link{max-width:76px;font-size:10px;line-height:1.15;text-align:right}#sessionName{font-size:10px}#logoutButton{padding:5px 7px}}
  `;
  document.head.append(themeStyle);

  const themeButton = make('button', 'theme-toggle', '☾');
  themeButton.id = 'themeToggle';
  themeButton.type = 'button';
  themeButton.addEventListener('click', () => {
    applyTheme(document.body.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  const calendarTopLink = document.querySelector('.calendar-link');
  if (calendarTopLink) calendarTopLink.insertAdjacentElement('beforebegin', themeButton);
  applyTheme(savedTheme, false);

  const home = document.querySelector('main.wrap');
  if (home) {
    home.id = 'homeScreen';
    home.classList.add('app-screen');
  }

  function makePage(id, eyebrow, title, subtitle) {
    const page = make('section', 'app-screen module-page');
    page.id = id;
    page.hidden = true;
    const heading = make('header', 'module-heading');
    heading.append(
      make('p', 'eyebrow', eyebrow),
      make('h1', '', title),
      make('p', '', subtitle)
    );
    page.append(heading);
    return page;
  }

  const activity = makePage(
    'activityScreen', 'AGENDA OPERASIONAL', 'Kegiatan & Agenda',
    'Jadwal tindakan, penanganan, dan tanggal expired produk.'
  );
  const activityPanel = make('section', 'module-card');
  activityPanel.append(make('h2', '', 'Agenda produk'));
  activityPanel.append(make('div', '', ''));
  const agendaList = make('div');
  agendaList.id = 'agendaList';
  activityPanel.append(agendaList);
  activity.append(activityPanel);

  const historyPanel = make('section', 'module-card');
  historyPanel.append(make('h2', '', 'Riwayat kegiatan'));
  const activityHistory = make('div');
  activityHistory.id = 'activityHistory';
  historyPanel.append(activityHistory);
  activity.append(historyPanel);

  const info = makePage(
    'infoScreen', 'PUSAT INFORMASI', 'Info Produk',
    'Ringkasan kategori, daftar produk, dan panduan penanganan.'
  );
  const categoriesPanel = make('section', 'module-card');
  categoriesPanel.append(make('h2', '', 'Kategori produk'));
  const categoryOverview = make('div', 'category-overview');
  categoryOverview.id = 'categoryOverview';
  categoriesPanel.append(categoryOverview);
  info.append(categoriesPanel);

  const rulesPanel = make('section', 'module-card');
  rulesPanel.append(make('h2', '', 'Panduan operasional'));
  [
    ['Keju', 'Pengingat promo H-1 bulan sebelum expired.'],
    ['Sosis / Bakso', 'Pemeriksaan dan penarikan mengikuti aturan H-7.'],
    ['Frozen Food', 'Pengingat promo / penanganan H-3 bulan.'],
    ['Telur Fiesta & So Good', 'Pengajuan promo H-16 sebelum expired.'],
    ['Barang impor (semua kategori)', 'Wajib ajukan promo H-6 bulan sebelum expired.']
  ].forEach(([name, detail]) => {
    const row = make('div', 'history-row');
    row.append(make('strong', '', name), make('span', 'muted', detail));
    rulesPanel.append(row);
  });
  info.append(rulesPanel);

  const productsPanel = make('section', 'module-card');
  productsPanel.append(make('h2', '', 'Daftar produk terpantau'));
  const productInfoList = make('div');
  productInfoList.id = 'productInfoList';
  productsPanel.append(productInfoList);
  info.append(productsPanel);

  const update = makePage(
    'updateScreen', 'PEMBARUAN DATA TOKO', 'Update Barang',
    'Tambah atau ubah catatan barang dan jadwal tindakan.'
  );
  const formCard = make('section', 'module-card');
  const formTitle = make('h2', '', 'Tambah barang');
  formTitle.id = 'productFormTitle';
  formCard.append(formTitle);
  const form = make('form');
  form.id = 'productForm';
  form.innerHTML = `
    <input type="hidden" id="productRecordId">
    <div class="form-grid">
      <div class="form-field full"><label for="productName">Nama barang</label><input id="productName" maxlength="180" required placeholder="Contoh: Sosis Fiesta"></div>
      <div class="form-field"><label for="productCategory">Kategori</label><select id="productCategory" required><option value="Keju">Keju</option><option value="Butter">Butter</option><option value="Sosis / Bakso">Sosis / Bakso</option><option value="Frozen Food">Frozen Food</option><option value="Telur">Telur</option><option value="Susu">Susu</option><option value="Yogurt">Yogurt</option></select></div>
      <div class="form-field"><label for="productActionDate">Tanggal tindakan</label><input id="productActionDate" type="date"></div>
      <div class="form-field"><label for="productExpiryDate">Tanggal expired</label><input id="productExpiryDate" type="date" required></div>
      <div class="form-field full import-flag-field"><label><input id="productIsImport" type="checkbox"> Barang impor</label><small>Centang untuk produk impor dari kategori apa pun. Aturan promo otomatis H-6 bulan.</small></div>
      <div class="form-field full"><label for="productNotes">Catatan</label><textarea id="productNotes" maxlength="500" placeholder="Merek, varian, supplier, atau catatan penanganan"></textarea></div>
    </div>
    <p id="productFormMessage" class="form-message" role="status" aria-live="polite"></p>
    <div class="form-actions">
      <button id="saveProductButton" class="btn primary" type="submit">Simpan barang</button>
      <button id="cancelProductEdit" class="btn secondary" type="button">Batal</button>
    </div>
  `;
  formCard.append(form);
  update.append(formCard);

  const editPanel = make('section', 'module-card');
  editPanel.append(make('h2', '', 'Barang yang ditambahkan melalui aplikasi'));
  const editableProductList = make('div');
  editableProductList.id = 'editableProductList';
  editPanel.append(editableProductList);
  update.append(editPanel);

  const syncPanel = make('section', 'module-card');
  syncPanel.append(make('h2', '', 'Sinkronisasi kalender'));
  syncPanel.append(make('p', 'muted', 'Data resmi dari kalender Google diperbarui melalui fitur sinkronisasi di Beranda.'));
  const syncBtn = make('button', 'btn secondary', 'Buka Beranda & sinkronkan');
  syncBtn.type = 'button';
  syncBtn.addEventListener('click', () => {
    switchTab('home');
    const button = $('refreshCalendarBtn');
    if (button && !button.disabled && !button.closest('[hidden]')) button.click();
    else {
      const note = $('homeScreen')?.querySelector('#notice');
      if (note) note.textContent = 'Sinkronisasi kalender tersedia untuk Admin melalui panel Perbarui Data Kalender.';
    }
  });
  syncPanel.append(syncBtn);

  const connectCalendarBtn = make('button', 'btn secondary', 'Hubungkan kalender perangkat ini');
  connectCalendarBtn.type = 'button';
  connectCalendarBtn.addEventListener('click', async () => {
    connectCalendarBtn.disabled = true;
    connectCalendarBtn.textContent = 'Menghubungkan kalender...';
    try {
      const result = await window.NagaCalendar?.syncSharedEvents(readItems());
      if (!result) throw new Error('Modul kalender belum siap.');
      $('notice').textContent = `Kalender perangkat tersinkron: ${result.created} baru, ${result.updated} diperbarui.`;
    } catch (error) {
      $('notice').textContent = 'Kalender belum terhubung: ' + (error.message || error);
    } finally {
      connectCalendarBtn.disabled = false;
      connectCalendarBtn.textContent = 'Hubungkan kalender perangkat ini';
    }
  });
  syncPanel.append(connectCalendarBtn);

  const enableNotificationsBtn = make('button', 'btn secondary', 'Aktifkan notifikasi');
  enableNotificationsBtn.type = 'button';
  enableNotificationsBtn.addEventListener('click', async () => {
    enableNotificationsBtn.disabled = true;
    try {
      const result = await window.NagaNotifications?.schedule(readItems(), { requestPermission: true });
      $('notice').textContent = result?.skipped
        ? 'Izin notifikasi belum diberikan. Aktifkan melalui Pengaturan Android.'
        : `Notifikasi aktif: ${result?.scheduled || 0} jadwal tersimpan pada perangkat ini.`;
    } catch (error) {
      $('notice').textContent = 'Notifikasi gagal diaktifkan: ' + (error.message || error);
    } finally {
      enableNotificationsBtn.disabled = false;
    }
  });
  syncPanel.append(enableNotificationsBtn);
  syncPanel.append(make('p', 'sync-note',
    'Data utama tersimpan di server bersama. Kalender dan notifikasi lokal disiapkan pada setiap perangkat setelah izin diberikan.'
  ));
  update.append(syncPanel);

  const nav = make('nav', 'bottom-nav');
  nav.id = 'bottomNav';
  nav.setAttribute('aria-label', 'Navigasi utama');
  const tabs = [
    ['home', '⌂', 'Beranda'],
    ['activity', '▦', 'Kegiatan'],
    ['info', '▤', 'Info Produk'],
    ['update', '＋', 'Update Barang'],
    ['profile', '●', 'Profil']
  ];
  tabs.forEach(([key, icon, label]) => {
    const button = make('button');
    button.type = 'button';
    button.dataset.tab = key;
    if (key === 'update' && window.NAGA_SESSION?.role === 'viewer') {
      button.hidden = true;
    }
    button.setAttribute('aria-label', label);
    const iconNode = make('span', 'nav-icon', icon);
    const textNode = make('span', '', label);
    button.append(iconNode, textNode);
    nav.append(button);
  });

  const insertionPoint = home?.nextSibling || null;
  const parent = home?.parentNode || document.body;
  parent.insertBefore(activity, insertionPoint);
  parent.insertBefore(info, insertionPoint);
  parent.insertBefore(update, insertionPoint);
  document.body.append(nav);

  // Asisten Naga: panduan fitur interaktif berbasis pengetahuan aplikasi.
  const assistantStyle = make('style');
  assistantStyle.id = 'naga-assistant-style';
  assistantStyle.textContent = `
    .assistant-fab{position:fixed;left:14px;right:auto;bottom:calc(101px + env(safe-area-inset-bottom,0px));z-index:130;border:0;border-radius:999px;padding:11px 15px;background:linear-gradient(135deg,#1d4ed8,#2563eb);color:#fff;font:750 12px system-ui;box-shadow:0 8px 24px #1d4ed855;cursor:pointer}
    .assistant-panel{position:fixed;left:12px;right:auto;bottom:calc(158px + env(safe-area-inset-bottom,0px));z-index:140;width:min(430px,calc(100vw - 24px));max-height:min(68vh,650px);overflow:auto;background:var(--white);color:var(--ink);border:1px solid var(--line);border-radius:20px;box-shadow:0 18px 60px #02061755;padding:16px}
    .assistant-panel[hidden],.assistant-fab[hidden]{display:none!important}
    .assistant-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:9px}
    .assistant-head strong{font-size:16px;color:var(--navy)}
    .assistant-subtitle{font-size:11px;color:var(--muted);margin:0 0 12px;line-height:1.5}
    .assistant-close{width:34px;height:34px;border:1px solid var(--line);background:transparent;color:var(--ink);border-radius:10px;font-size:18px}
    .assistant-search{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink);font:13px system-ui;margin-bottom:10px}
    .assistant-choices{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .assistant-choice{text-align:left;border:1px solid var(--line);border-radius:13px;background:var(--bg);color:var(--ink);padding:11px;min-height:74px}
    .assistant-choice strong{display:block;font-size:12px;color:var(--navy);margin-bottom:4px}
    .assistant-choice span{display:block;font-size:10px;color:var(--muted);line-height:1.4}
    .assistant-answer{border:1px solid var(--line);border-radius:14px;padding:13px;background:var(--bg);margin-top:10px}
    .assistant-answer h3{margin:0 0 7px;color:var(--navy);font-size:15px}
    .assistant-answer p{font-size:12px;line-height:1.55;color:var(--ink);margin:6px 0}
    .assistant-answer ol{padding-left:20px;margin:8px 0}
    .assistant-answer li{font-size:12px;line-height:1.55;margin:5px 0;color:var(--ink)}
    .assistant-answer .assistant-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .assistant-actions .btn.primary{background:var(--navy)!important;color:var(--white)!important;border:1px solid var(--navy)!important;box-shadow:0 2px 7px #0002}
    .assistant-actions .btn.primary:active{filter:brightness(.92)}
    .assistant-note{font-size:10px;line-height:1.45;color:var(--muted);margin:12px 1px 0}
    @media(max-width:420px){.assistant-panel{left:8px;right:auto;bottom:calc(150px + env(safe-area-inset-bottom,0px));width:calc(100vw - 16px);padding:13px}.assistant-fab{left:12px;right:auto;bottom:calc(98px + env(safe-area-inset-bottom,0px))}}
  `;
  document.head.append(assistantStyle);

  const assistantTopics = [
    {id:'home',title:'Melihat daftar produk',desc:'Cari produk, filter kategori, dan pantau tanggal tindakan.',question:'Bagaimana cara melihat produk yang perlu ditangani?',tab:'home',button:'Buka Beranda',steps:['Pilih tab Beranda pada navigasi bawah.','Gunakan kotak pencarian untuk mencari nama, merek, atau varian produk.','Gunakan filter kategori dan status untuk mempersempit daftar.','Periksa tanggal tindakan dan tanggal expired pada baris produk.']},
    {id:'handled',title:'Menandai sudah ditangani',desc:'Catat siapa yang menangani dan waktu konfirmasinya.',question:'Bagaimana cara mengubah Perlu tindakan menjadi Sudah ditangani?',tab:'home',button:'Buka daftar produk',steps:['Buka Beranda dan temukan produk yang akan ditangani.','Pastikan tindakan fisik pada produk sudah benar-benar selesai.','Tekan label status pada baris produk.','Tunggu pesan berhasil. Nama akun dan waktu konfirmasi akan dicatat pada kalender bersama.'],note:'Jika penyimpanan gagal, periksa pesan pada bagian pemberitahuan. Jangan menekan berulang kali.'},
    {id:'activity',title:'Kegiatan & riwayat',desc:'Lihat agenda tindakan serta catatan penanganan.',question:'Di mana saya melihat kegiatan dan riwayat staf?',tab:'activity',button:'Buka Kegiatan',steps:['Pilih tab Kegiatan.','Bagian Agenda produk menampilkan jadwal tindakan.','Bagian Riwayat kegiatan menampilkan catatan penanganan yang tercatat.','Periksa nama pengguna dan waktu yang menyertai catatan.']},
    {id:'info',title:'Info & kategori produk',desc:'Lihat jumlah produk per kategori dan panduan operasional.',question:'Bagaimana cara melihat jumlah produk per kategori?',tab:'info',button:'Buka Info Produk',steps:['Pilih tab Info Produk.','Lihat kartu kategori untuk mengetahui jumlah produk pada setiap kategori.','Gulir ke Panduan operasional untuk melihat aturan penanganan.','Gulir ke Daftar produk terpantau untuk melihat rincian produk.']},
    {id:'update',title:'Tambah atau ubah produk',desc:'Kelola data barang melalui formulir admin.',question:'Bagaimana cara menambahkan produk baru?',tab:'update',button:'Buka Update Barang',steps:['Pilih tab Update Barang.','Admin mengisi nama barang, kategori, tanggal tindakan, dan tanggal expired.','Tambahkan catatan merek atau varian bila diperlukan.','Tekan Simpan barang dan pastikan pesan penyimpanan berhasil.'],note:'Hak tambah dan ubah produk dibatasi untuk Admin. Data yang berasal dari kalender bersama dikelola melalui sinkronisasi.'},
    {id:'calendar',title:'Sinkronisasi kalender',desc:'Tarik agenda kalender dan bagikan data terpusat.',question:'Bagaimana cara menyinkronkan data kalender?',tab:'home',button:'Buka Beranda',steps:['Masuk dengan akun Admin.','Di Beranda, buka panel Perbarui Data Calendar.','Pastikan izin membaca kalender Android telah diberikan.','Tekan Perbarui Data Calendar dan tunggu hasil sinkronisasi.','Setelah data masuk ke server bersama, perangkat staf dapat memuat daftar yang sama.'],note:'Setiap pengguna tetap perlu menghubungkan kalender Google dan memberi izin kalender pada perangkatnya. Sinkronisasi akun Google individual tidak otomatis terjadi hanya karena data tampil di aplikasi.'},
    {id:'notifications',title:'Notifikasi pengingat',desc:'Aktifkan izin dan jadwalkan pengingat di perangkat.',question:'Bagaimana mengaktifkan notifikasi expired?',tab:'update',button:'Buka pengaturan aplikasi',steps:['Buka tab Update Barang dan cari panel Sinkronisasi kalender.','Tekan Aktifkan notifikasi pada perangkat ini.','Izinkan notifikasi ketika Android meminta izin.','Pastikan izin notifikasi dan alarm aplikasi tidak dibatasi oleh penghemat baterai.','Ulangi aktivasi pada setiap perangkat staf.'],note:'Pengingat lokal dijadwalkan pada perangkat masing-masing. Notifikasi push serentak saat aplikasi tertutup memerlukan layanan push server yang terpisah.'},
    {id:'profile',title:'Profil, akun & tema',desc:'Periksa akun, ubah nama, PIN, dan tema tampilan.',question:'Bagaimana cara mengubah profil atau tema aplikasi?',tab:'profile',button:'Buka Profil',steps:['Pilih tab Profil di navigasi bawah.','Untuk mengganti nama, gunakan bagian Edit Profil lalu Simpan profil.','Untuk PIN, gunakan bagian Ganti PIN dan ikuti verifikasi.','Untuk tema, tekan ikon matahari atau bulan pada bagian atas aplikasi.','Tema yang dipilih disimpan pada perangkat tersebut.']},
    {id:'staff',title:'Akun & hak akses staf',desc:'Pahami perbedaan peran Admin dan Staf.',question:'Apa perbedaan akses Admin dan Staf?',tab:'profile',button:'Buka Profil',steps:['Admin dapat mengelola sinkronisasi kalender dan data produk.','Staf dapat melihat agenda bersama serta mencatat penanganan sesuai izin.','Setiap konfirmasi harus memakai akun masing-masing agar nama petugas tercatat.','Jangan membagikan PIN atau menggunakan akun staf lain.']}
  ];

  const assistantFab = make('button','assistant-fab','✦ Panduan');
  assistantFab.id = 'nagaAssistantButton';
  assistantFab.type = 'button';
  assistantFab.setAttribute('aria-expanded','false');
  const assistantPanel = make('section','assistant-panel');
  assistantPanel.id = 'nagaAssistantPanel';
  assistantPanel.hidden = true;
  assistantPanel.setAttribute('aria-label','Panduan Exp Management');

  const assistantHead = make('div','assistant-head');
  const assistantTitle = make('strong','','Panduan Exp Management');
  const assistantClose = make('button','assistant-close','×');
  assistantClose.type = 'button';
  assistantClose.setAttribute('aria-label','Tutup Panduan');
  assistantHead.append(assistantTitle,assistantClose);

  const assistantSubtitle = make('p','assistant-subtitle','Pilih pertanyaan yang paling sesuai. Asisten menjelaskan fungsi, memberi langkah, dan dapat membuka halaman terkait.');
  const assistantSearch = make('input','assistant-search');
  assistantSearch.type = 'search';
  assistantSearch.placeholder = 'Cari bantuan, misalnya notifikasi atau produk…';
  assistantSearch.setAttribute('aria-label','Cari panduan aplikasi');
  const assistantChoices = make('div','assistant-choices');
  const assistantAnswer = make('div');
  assistantAnswer.id = 'nagaAssistantAnswer';
  const assistantFootnote = make('p','assistant-note','Panduan interaktif ini berjalan langsung di aplikasi dan disusun dari fitur Exp Management. Jawaban generatif bebas memerlukan layanan model AI terpisah.');
  assistantPanel.append(assistantHead,assistantSubtitle,assistantSearch,assistantChoices,assistantAnswer,assistantFootnote);
  document.body.append(assistantFab,assistantPanel);

  function showAssistantAnswer(topic) {
    assistantAnswer.replaceChildren();
    const card = make('div','assistant-answer');
    card.append(make('h3','',topic.title),make('p','',topic.question));
    card.append(make('p','',topic.desc));
    const steps = make('ol');
    topic.steps.forEach(step => steps.append(make('li','',step)));
    card.append(steps);
    if (topic.note) card.append(make('p','assistant-note',topic.note));
    const actions = make('div','assistant-actions');
    const open = make('button','btn primary',topic.button);
    open.type = 'button';
    open.addEventListener('click',() => {
      if (typeof window.NAGA_SWITCH_TAB === 'function') window.NAGA_SWITCH_TAB(topic.tab);
      assistantPanel.hidden = true;
      assistantFab.setAttribute('aria-expanded','false');
    });
    const back = make('button','btn secondary','Pilih pertanyaan lain');
    back.type = 'button';
    back.addEventListener('click',() => {
      assistantAnswer.replaceChildren();
      assistantSearch.focus();
    });
    actions.append(open,back);
    card.append(actions);
    assistantAnswer.append(card);
  }

  function renderAssistantChoices(query='') {
    assistantChoices.replaceChildren();
    const q = query.trim().toLocaleLowerCase('id-ID');
    const matches = assistantTopics.filter(topic =>
      !q || [topic.title,topic.desc,topic.question,topic.id,...topic.steps].join(' ').toLocaleLowerCase('id-ID').includes(q)
    );
    if (!matches.length) {
      assistantChoices.append(make('p','assistant-note','Belum menemukan panduan yang cocok. Coba kata “produk”, “kalender”, “status”, “notifikasi”, atau “profil”.'));
      return;
    }
    matches.forEach(topic => {
      const choice = make('button','assistant-choice');
      choice.type = 'button';
      choice.append(make('strong','',topic.question),make('span','',topic.desc));
      choice.addEventListener('click',() => showAssistantAnswer(topic));
      assistantChoices.append(choice);
    });
  }
  renderAssistantChoices();
  assistantSearch.addEventListener('input',() => {
    assistantAnswer.replaceChildren();
    renderAssistantChoices(assistantSearch.value);
  });
  assistantFab.addEventListener('click',() => {
    const opening = assistantPanel.hidden;
    if (opening) {
      const aiPanel = $('expAiPanel');
      if (aiPanel) aiPanel.hidden = true;
      $('expAiToggle')?.setAttribute('aria-expanded','false');
    }
    assistantPanel.hidden = !assistantPanel.hidden;
    assistantFab.setAttribute('aria-expanded',String(!assistantPanel.hidden));
    if (!assistantPanel.hidden) assistantSearch.focus();
  });
  assistantClose.addEventListener('click',() => {
    assistantPanel.hidden = true;
    assistantFab.setAttribute('aria-expanded','false');
  });

  function switchTab(key) {
    if (key === 'update' && window.NAGA_SESSION?.role === 'viewer') return;
    // Every app tab is an authenticated view; restoring this class prevents a hidden main screen.
    document.body.classList.add('authenticated');
    if (key === 'profile') {
      let page = $('profileScreen');
      if (!page) {
        const trigger = $('profileButton');
        if (trigger) trigger.click();
        page = $('profileScreen');
      }
      if (!page) return;
      enhanceProfile(page);
    }
    const destination = $(pageIds[key]);
    if (!destination) return;
    document.querySelectorAll('.app-screen').forEach((screen) => {
      screen.hidden = screen !== destination;
      screen.classList.toggle('is-current', screen === destination);
    });
    nav.querySelectorAll('[data-tab]').forEach((button) => {
      const active = button.dataset.tab === key;
      button.classList.toggle('active', active);
      button.setAttribute('aria-current', active ? 'page' : 'false');
    });
    if (key !== 'home') renderAll();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  window.NAGA_SWITCH_TAB = switchTab;

  nav.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tab]');
    if (!button) return;
    switchTab(button.dataset.tab);
  });

  function renderActivity() {
    const list = $('agendaList');
    const history = $('activityHistory');
    if (!list || !history) return;
    const all = readItems().sort((a, b) =>
      String(a.actionDate || a.expiryDate || '9999').localeCompare(
        String(b.actionDate || b.expiryDate || '9999')
      )
    );
    list.replaceChildren();
    if (!all.length) {
      list.append(make('p', 'empty-state', 'Belum ada agenda produk.'));
    }
    all.slice(0, 80).forEach((item) => {
      const row = make('div', 'agenda-row');
      const detail = make('div', 'agenda-detail');
      detail.append(
        make('strong', '', item.title || 'Produk tanpa nama'),
        make('span', 'muted', item.category || 'Lainnya'),
        make('span', 'agenda-dates',
          'Tindakan: ' + dateText(item.actionDate) + ' · Expired: ' + dateText(item.expiryDate))
      );
      const action = make('button',
        'status-pill ' + (item.done ? 'is-done' : 'is-open'),
        item.done ? 'Selesai' : 'Tandai selesai'
      );
      action.type = 'button';
      const readOnly = window.NAGA_SESSION?.role === 'viewer';
      action.disabled = !!item.done || readOnly;
      if (readOnly && !item.done) action.textContent = 'Perlu tindakan';
      action.addEventListener('click', async () => {
        action.disabled = true;
        try {
          await setHandled(item.id, true);
        } catch (error) {
          action.disabled = false;
          window.alert(error.message || 'Gagal menyimpan penanganan.');
        }
      });
      if (item.done && item.handlerName) {
        detail.append(make('span', 'agenda-dates',
          'Dikonfirmasi oleh ' + item.handlerName + ' · ' +
          new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
            .format(new Date(item.confirmedAt))
        ));
      }
      row.append(detail, action);
      list.append(row);
    });

    history.replaceChildren();
    const logs = getLogs();
    if (!logs.length) {
      history.append(make('p', 'empty-state',
        'Riwayat perubahan status akan muncul setelah ada penanganan dari menu ini.'
      ));
    } else {
      logs.slice(0, 30).forEach((entry) => {
        const row = make('div', 'history-row');
        const when = new Date(entry.at);
        const date = Number.isNaN(when.getTime()) ? 'Waktu tidak tersedia' :
          new Intl.DateTimeFormat('id-ID', {
            dateStyle: 'medium', timeStyle: 'short'
          }).format(when);
        row.append(
          make('strong', '', entry.title || 'Produk'),
          make('span', 'muted',
            (entry.done ? 'Sudah ditangani' : 'Status dibuka') +
            ' · ' + (entry.actor || 'Pengguna') + ' · ' + date)
        );
        history.append(row);
      });
    }
  }

  function renderInfo() {
    const overview = $('categoryOverview');
    const list = $('productInfoList');
    if (!overview || !list) return;
    const all = readItems();
    const groups = new Map();
    all.forEach((item) => {
      const category = item.category || 'Lainnya';
      groups.set(category, (groups.get(category) || 0) + 1);
    });
    overview.replaceChildren();
    if (!groups.size) overview.append(make('p', 'empty-state', 'Belum ada kategori produk.'));
    [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'id'))
      .forEach(([name, count]) => {
        const tile = make('div', 'category-tile');
        tile.append(make('strong', '', String(count)), make('span', '', name));
        overview.append(tile);
      });

    list.replaceChildren();
    if (!all.length) list.append(make('p', 'empty-state', 'Belum ada data produk.'));
    all.slice().sort((a, b) => String(a.title).localeCompare(String(b.title), 'id'))
      .slice(0, 100).forEach((item) => {
        const row = make('div', 'product-info-row');
        const detail = make('div');
        detail.append(
          make('strong', '', item.title || 'Produk tanpa nama'),
          make('span', 'muted', (item.category || 'Lainnya') + (isImportProduct(item) ? ' · BARANG IMPOR' : '') + ' · Expired ' + dateText(item.expiryDate))
        );
        row.append(detail, make('span',
          'status-pill ' + (item.done ? 'is-done' : 'is-open'),
          item.done ? 'Selesai' : 'Aktif'
        ));
        list.append(row);
      });
  }

  function renderUpdateList() {
    const target = $('editableProductList');
    if (!target) return;
    const seedIds = new Set((window.NAGA_SEED?.events || []).map((item) => String(item.id)));
    const local = readItems().filter((item) => !seedIds.has(String(item.id)));
    target.replaceChildren();
    if (!local.length) {
      target.append(make('p', 'empty-state',
        'Belum ada barang lokal. Data kalender utama dikelola dari sinkronisasi kalender.'
      ));
      return;
    }
    local.slice(0, 40).forEach((item) => {
      const row = make('div', 'edit-product-row');
      const detail = make('div');
      detail.append(
        make('strong', '', item.title || 'Produk tanpa nama'),
        make('span', 'muted', (item.category || 'Lainnya') + (isImportProduct(item) ? ' · BARANG IMPOR' : '') + ' · Expired ' + dateText(item.expiryDate))
      );
      const edit = make('button', 'btn secondary', 'Ubah');
      edit.type = 'button';
      edit.addEventListener('click', () => {
        $('productRecordId').value = String(item.id);
        $('productName').value = item.title || '';
        $('productCategory').value = item.category || 'Lainnya';
        $('productActionDate').value = item.actionDate || '';
        $('productExpiryDate').value = item.expiryDate || '';
        $('productNotes').value = item.description || '';
        $('productIsImport').checked = isImportProduct(item);
        $('productFormTitle').textContent = 'Ubah data barang';
        $('saveProductButton').textContent = 'Simpan perubahan';
        $('productName').focus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      row.append(detail, edit);
      target.append(row);
    });
  }

  function renderAll() {
    const role = window.NAGA_SESSION?.role;
    const canManageProducts = role === 'admin';
    const updateTab = nav.querySelector('[data-tab="update"]');
    if (updateTab) updateTab.hidden = role === 'viewer';
    if (role === 'viewer' && !$('updateScreen')?.hidden) switchTab('home');
    const productFormCard = $('productForm')?.closest('.module-card');
    const productEditPanel = $('editableProductList')?.closest('.module-card');
    if (productFormCard) productFormCard.hidden = !canManageProducts;
    if (productEditPanel) productEditPanel.hidden = !canManageProducts;
    renderActivity();
    renderInfo();
    renderUpdateList();
  }

  $('productForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = $('productRecordId').value;
    const payload = {
      title: $('productName').value.trim(),
      category: normalizeCategory($('productCategory').value),
      actionDate: $('productActionDate').value,
      expiryDate: $('productExpiryDate').value,
      description: $('productNotes').value.trim(),
      isImport: $('productIsImport').checked
    };
    const button = $('saveProductButton');
    const message = $('productFormMessage');
    if (button.disabled) return;
    message.textContent = '';
    message.dataset.state = '';
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = 'Menyimpan...';
    try {
      if (id) {
        await updateLocalProduct(id, payload);
        message.dataset.state = 'success';
        message.textContent = window.NAGA_REMOTE_ITEMS_READY
          ? 'Perubahan berhasil disimpan ke kalender bersama.'
          : 'Perubahan barang tersimpan pada perangkat ini.';
      } else {
        await addProduct(payload);
        message.dataset.state = 'success';
        message.textContent = window.NAGA_REMOTE_ITEMS_READY
          ? 'Barang berhasil ditambahkan dan dibagikan ke seluruh perangkat.'
          : 'Barang berhasil ditambahkan pada perangkat ini.';
      }
      $('productRecordId').value = '';
      $('productForm').reset();
      $('productFormTitle').textContent = 'Tambah barang';
      renderAll();
    } catch (error) {
      message.dataset.state = 'error';
      message.textContent = error.message || 'Data gagal disimpan.';
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = $('productRecordId').value ? 'Simpan perubahan' : 'Simpan barang';
    }
  });

  $('cancelProductEdit')?.addEventListener('click', () => {
    $('productRecordId').value = '';
    $('productForm').reset();
    $('productFormTitle').textContent = 'Tambah barang';
    $('saveProductButton').textContent = 'Simpan barang';
    $('productFormMessage').textContent = '';
    $('productFormMessage').dataset.state = '';
  });

  function enhanceProfile(screen) {
    if (screen.dataset.enhanced === 'true') return;
    screen.dataset.enhanced = 'true';
    screen.classList.add('app-screen', 'module-page');
    screen.style.setProperty('position', 'relative', 'important');
    screen.style.setProperty('inset', 'auto', 'important');
    screen.style.setProperty('z-index', 'auto', 'important');
    screen.style.setProperty('background', 'var(--naga-bg)', 'important');
    screen.style.setProperty('color', 'var(--naga-ink)', 'important');
    screen.style.setProperty('padding', '22px 16px 116px', 'important');
    screen.style.setProperty('max-width', '860px', 'important');
    screen.style.setProperty('margin', '0 auto', 'important');

    const navElement = $('bottomNav');
    if (navElement && screen.parentNode) {
      screen.parentNode.insertBefore(screen, navElement);
    }

    const title = screen.querySelector('h2');
    const card = screen.querySelector('div');
    const session = window.NAGA_SESSION || {};
    const fullName = session.fullName || screen.querySelector('#profileFullName')?.textContent || 'Pengguna';
    const initials = fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'NS';
    const hero = make('div', 'profile-hero');
    hero.append(
      make('div', 'profile-avatar', initials),
      (() => {
        const box = make('div');
        box.append(
          make('strong', '', fullName),
          make('span', '', '@' + (session.username || 'akun') + ' · ' + (session.role || 'staff'))
        );
        return box;
      })()
    );
    if (title) screen.insertBefore(hero, title);

    const idValue = make('div', 'profile-field-value');
    idValue.id = 'profileAccountId';
    idValue.textContent = session.userId || 'ID tidak tersedia';
    const idLabel = make('div', 'profile-field-label', 'ID akun');
    const idWrap = make('div', 'profile-account-id');
    idWrap.append(idValue);
    const copy = make('button', 'btn secondary', 'Salin ID');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(idValue.textContent);
        copy.textContent = 'Tersalin';
      } catch {
        copy.textContent = 'Salin manual dari ID';
      }
    });
    idWrap.append(copy);
    const idField = make('div');
    idField.style.marginBottom = '18px';
    idField.append(idLabel, idWrap);
    const accountCard = screen.querySelector('#profileFullName')?.parentElement?.parentElement;
    if (accountCard) {
      accountCard.id = 'profileCard';
      accountCard.append(idField);
    }

    const edit = make('section', 'profile-edit-form');
    edit.append(make('h3', '', 'Edit Profil'));
    const editForm = make('form');
    editForm.id = 'profileEditForm';
    editForm.innerHTML = `
      <label for="editProfileName">Nama lengkap</label>
      <input id="editProfileName" maxlength="80" minlength="2" required>
      <p id="editProfileMessage" class="muted" role="status"></p>
      <button class="btn primary" type="submit">Simpan profil</button>
    `;
    edit.append(editForm);
    const changePin = screen.querySelector('#changePinBox');
    if (changePin) screen.insertBefore(edit, changePin);
    else screen.append(edit);

    $('editProfileName').value = fullName;
    editForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = $('editProfileName').value.trim();
      const message = $('editProfileMessage');
      if (name.length < 2) {
        message.textContent = 'Nama harus terdiri dari minimal 2 karakter.';
        return;
      }
      const button = editForm.querySelector('button');
      button.disabled = true;
      button.textContent = 'Menyimpan...';
      try {
        const client = window.NAGA_SUPABASE;
        if (!client) throw new Error('Koneksi akun belum siap. Masuk ulang lalu coba lagi.');
        const { data, error } = await client.functions.invoke('update-own-profile', {
          body: { full_name: name }
        });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.error || 'Profil gagal diperbarui.');
        const savedName = data.profile?.full_name || name;
        $('profileFullName').textContent = savedName;
        hero.querySelector('strong').textContent = savedName;
        hero.querySelector('.profile-avatar').textContent =
          savedName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
        window.NAGA_PROFILE_PATCH?.({ full_name: savedName });
        message.textContent = 'Nama profil berhasil diperbarui.';
      } catch (error) {
        message.textContent = error.message || 'Profil gagal diperbarui.';
      } finally {
        button.disabled = false;
        button.textContent = 'Simpan profil';
      }
    });

    const pinBox = screen.querySelector('#changePinBox');
    if (pinBox) {
      pinBox.querySelectorAll('input').forEach((input) => {
        input.maxLength = 6;
        input.minLength = 6;
        input.pattern = '[0-9]{6}';
        input.placeholder = '6 digit PIN';
      });
      const p = pinBox.querySelector('p');
      if (p) p.textContent = 'Gunakan PIN baru sebanyak 6 angka.';
      const labels = pinBox.querySelectorAll('label');
      labels.forEach((label) => {
        if (label.textContent.includes('Ulangi')) label.textContent = 'Ulangi PIN baru';
      });
    }
    const pin = $('profilePin');
    if (pin) pin.textContent = '••••••';

    const back = screen.querySelector('button');
    if (back && back.textContent.includes('Kembali')) {
      back.textContent = 'Kembali ke Beranda';
      back.className = 'btn secondary';
      back.style.width = '100%';
    }
  }

  const observer = new MutationObserver(() => {
    const screen = $('profileScreen');
    if (screen && screen.dataset.enhanced !== 'true') enhanceProfile(screen);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('DOMContentLoaded', () => {
    const pin = $('loginPin');
    if (pin) {
      pin.maxLength = 6;
      pin.minLength = 6;
      pin.pattern = '[0-9]{6}';
      pin.placeholder = 'Masukkan PIN 6 digit';
      pin.parentElement?.querySelector('label[for="loginPin"]')?.replaceChildren('PIN 6 digit');
    }
    const screen = $('profileScreen');
    if (screen) enhanceProfile(screen);
    renderAll();
  });

  const loginPin = $('loginPin');
  if (loginPin) {
    loginPin.maxLength = 6;
    loginPin.minLength = 6;
    loginPin.pattern = '[0-9]{6}';
    loginPin.placeholder = 'Masukkan PIN 6 digit';
    const label = loginPin.parentElement?.querySelector('label[for="loginPin"]');
    if (label) label.textContent = 'PIN 6 digit';
  }
  renderAll();
})();

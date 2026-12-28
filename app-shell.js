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

  function readStore() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function readItems() {
    if (window.NAGA_REMOTE_ITEMS_READY && Array.isArray(window.NAGA_REMOTE_ITEMS)) {
      return window.NAGA_REMOTE_ITEMS.map(item => ({ ...item }));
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
    ].map((item) => ({ ...item, done: !!done[item.id] }));
  }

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

  function addProduct(payload) {
    const list = readItems();
    const item = {
      id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      title: String(payload.title || '').trim().slice(0, 180),
      category: String(payload.category || 'Lainnya').slice(0, 60),
      actionDate: payload.actionDate || '',
      expiryDate: payload.expiryDate || '',
      description: String(payload.description || '').slice(0, 500),
      url: '',
      done: false,
      source: 'Dibuat melalui aplikasi'
    };
    if (!item.title || !item.expiryDate) {
      throw new Error('Nama barang dan tanggal expired wajib diisi.');
    }
    list.unshift(item);
    writeItems(list);
    return item;
  }

  function updateLocalProduct(id, payload) {
    const list = readItems();
    const item = list.find((entry) => String(entry.id) === String(id));
    if (!item) throw new Error('Barang tidak ditemukan.');
    const seedIds = new Set(
      (window.NAGA_SEED?.events || []).map((entry) => String(entry.id))
    );
    if (seedIds.has(String(item.id))) {
      throw new Error('Data dari Google Calendar diubah melalui menu sinkronisasi kalender.');
    }
    item.title = String(payload.title || '').trim().slice(0, 180);
    item.category = String(payload.category || 'Lainnya').slice(0, 60);
    item.actionDate = payload.actionDate || '';
    item.expiryDate = payload.expiryDate || '';
    item.description = String(payload.description || '').slice(0, 500);
    if (!item.title || !item.expiryDate) {
      throw new Error('Nama barang dan tanggal expired wajib diisi.');
    }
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
    .category-tile{background:#fff;border:1px solid var(--naga-line);border-radius:14px;padding:14px;display:flex;gap:9px;align-items:center}
    .category-tile strong{font-size:23px;color:var(--naga-navy)}
    .category-tile span{font-size:12px;color:#4b5565;font-weight:650}
    .form-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .form-field{display:flex;flex-direction:column;gap:6px}
    .form-field.full{grid-column:1/-1}
    .form-field label{font-size:12px;font-weight:700;color:#465166}
    .form-field input,.form-field select,.form-field textarea{width:100%;min-width:0;border:1px solid #dce2eb;border-radius:10px;padding:12px;background:#fff;color:var(--naga-ink);font:14px system-ui}
    .form-field textarea{min-height:80px;resize:vertical}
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
  `;
  const style = make('style');
  style.id = 'naga-app-shell-style';
  style.textContent = css;
  document.head.append(style);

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
    ['Telur Fiesta & So Good', 'Pengajuan promo H-16 sebelum expired.']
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
      <div class="form-field"><label for="productCategory">Kategori</label><select id="productCategory"><option>Keju</option><option>Sosis/Bakso</option><option>Frozen Food</option><option>Telur</option><option>Lainnya</option></select></div>
      <div class="form-field"><label for="productActionDate">Tanggal tindakan</label><input id="productActionDate" type="date"></div>
      <div class="form-field"><label for="productExpiryDate">Tanggal expired</label><input id="productExpiryDate" type="date" required></div>
      <div class="form-field full"><label for="productNotes">Catatan</label><textarea id="productNotes" maxlength="500" placeholder="Merek, varian, supplier, atau catatan penanganan"></textarea></div>
    </div>
    <p id="productFormMessage" class="muted" role="status"></p>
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
  syncPanel.append(make('p', 'sync-note',
    'Catatan: barang yang ditambahkan di formulir ini disimpan pada perangkat ini. Sinkronisasi kalender tetap menggunakan kalender Google yang terhubung.'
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

  function switchTab(key) {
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
      action.disabled = !!item.done;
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
          make('span', 'muted', (item.category || 'Lainnya') + ' · Expired ' + dateText(item.expiryDate))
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
        make('span', 'muted', (item.category || 'Lainnya') + ' · Expired ' + dateText(item.expiryDate))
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
    renderActivity();
    renderInfo();
    renderUpdateList();
  }

  $('productForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const id = $('productRecordId').value;
    const payload = {
      title: $('productName').value.trim(),
      category: $('productCategory').value,
      actionDate: $('productActionDate').value,
      expiryDate: $('productExpiryDate').value,
      description: $('productNotes').value.trim()
    };
    try {
      if (id) {
        updateLocalProduct(id, payload);
        $('productFormMessage').textContent = 'Perubahan barang tersimpan pada perangkat ini.';
      } else {
        addProduct(payload);
        $('productFormMessage').textContent = 'Barang berhasil ditambahkan pada perangkat ini.';
      }
      $('productRecordId').value = '';
      $('productForm').reset();
      $('productFormTitle').textContent = 'Tambah barang';
      $('saveProductButton').textContent = 'Simpan barang';
      renderAll();
      window.NagaNotifications?.schedule(readItems(), { requestPermission: false })
        .catch((error) => console.warn('Gagal memperbarui pengingat', error));
    } catch (error) {
      $('productFormMessage').textContent = error.message || 'Data gagal disimpan.';
    }
  });

  $('cancelProductEdit')?.addEventListener('click', () => {
    $('productRecordId').value = '';
    $('productForm').reset();
    $('productFormTitle').textContent = 'Tambah barang';
    $('saveProductButton').textContent = 'Simpan barang';
    $('productFormMessage').textContent = '';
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

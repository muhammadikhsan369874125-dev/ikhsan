
import { createClient } from '@supabase/supabase-js';
import { validateProductFormPayload } from './product-validation.mjs';
import { isImportProduct } from './product-rules.mjs';
import { readSharedCalendarCache, writeSharedCalendarCache } from './shared-calendar-cache.mjs';
import './app-shell.js';

const SUPABASE_URL = 'https://iaqbssfbjnjofndxoicx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhcWJzc2Ziam5qb2ZuZHhvaWN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNzA3NTIsImV4cCI6MjExMjY0Njc1Mn0.vwYmGrdJYwcH4-8W_oEfvd92hWw9VPuEWOdmdW7XWHs';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

window.NAGA_SUPABASE = supabase;

let sharedChannel = null;
let sharedRefreshInFlight = false;

function dateToIso(value) {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + 'T00:00:00.000Z').toISOString()
    : value;
}

function normalizeProductCategory(value, title = '', description = '') {
  const raw = String(value || '').normalize('NFKC').trim();
  const key = raw.toLocaleLowerCase('id-ID').replace(/[\s._-]+/g, '');
  const source = (String(title) + ' ' + String(description)).toLocaleLowerCase('id-ID');
  if (key.includes('telur') || key === 'egg' || key === 'eggs' || source.includes('telur') || source.includes('egg')) return 'Telur';
  if (key.includes('sosis') || key.includes('bakso') || /\b(kimbo|vigo|sb)\b/i.test(source) || source.includes('sausage')) return 'Sosis / Bakso';
  if (key.includes('frozen') || key.includes('beku') || /\b(cedea|seafoodking)\b/i.test(source)) return 'Frozen Food';
  if (key.includes('keju') || key.includes('cheese') || /\barla\b/i.test(source)) return 'Keju';
  if (key.includes('butter') || key.includes('mentega')) return 'Butter';
  if (key.includes('yogurt') || key.includes('yoghurt')) return 'Yogurt';
  if (key.includes('susu') || key.includes('milk') || /\bmilk life\b/i.test(source)) return 'Susu';
  return '';
}

function isProductCalendarRow(row) {
  const payload = row?.payload || {};
  const description = String(payload.description || '');
  const title = String(row?.title || '');
  if (/^(?:Naga Swalayan · Expired Management|Exp Management · Product Expiry Control)/i.test(description)) return false;
  if (/^(Tindakan Produk|Expired Produk) ·/i.test(title)) return false;
  const category = normalizeProductCategory(payload.category, title, description);
  const isManualProduct = payload.source === 'naga_app_manual_product';
  const hasProductIntent = isManualProduct || /(expired|penarikan|promo|cek exp|alert)/i.test(title);
  const hasProductDate = !!(payload.expiryDate || payload.actionDate || row?.starts_at || row?.ends_at);
  return !!category && hasProductIntent && hasProductDate;
}

async function fetchAllSharedCalendarRows() {
  const pageSize = 500;
  const all = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('calendar_events')
      .select('id,external_id,title,starts_at,ends_at,payload,synced_at')
      .order('starts_at', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    all.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return all;
}

function useCachedSharedItemsOrThrow(error) {
  let cache = null;
  try {
    cache = readSharedCalendarCache(window.localStorage);
  } catch {
    cache = null;
  }
  if (!cache) throw error;

  window.NAGA_REMOTE_ITEMS = cache.items;
  window.NAGA_REMOTE_ITEMS_READY = true;
  window.NAGA_SHARED_DATA_STALE = true;

  const notice = document.getElementById('notice');
  if (notice) {
    const savedAt = Date.parse(cache.savedAt);
    const label = Number.isFinite(savedAt)
      ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(savedAt))
      : 'waktu sebelumnya';
    notice.dataset.sharedDataState = 'stale';
    notice.textContent = `Koneksi terbatas: menampilkan data tersimpan (${label}). Perubahan dikunci sampai koneksi pulih.`;
  }

  window.dispatchEvent(new CustomEvent('naga:shared-calendar', {
    detail: { items: cache.items, stale: true }
  }));
  console.warn('Shared calendar offline; using the last saved local snapshot.', error);
  return cache.items;
}

async function loadSharedCalendar() {
  let events;
  try {
    events = await fetchAllSharedCalendarRows();
  } catch (error) {
    return useCachedSharedItemsOrThrow(error);
  }

  // Seed the shared database once, from the admin device, only when it is truly empty.
  try {
    if (
      (!events || events.length === 0) &&
      window.NAGA_SESSION?.role === 'admin' &&
      Array.isArray(window.NAGA_SEED?.events) &&
      window.NAGA_SEED.events.length
    ) {
      await syncSharedCalendar(window.NAGA_SEED.events, { skipReload: true });
      const seeded = await supabase
        .from('calendar_events')
        .select('id,external_id,title,starts_at,ends_at,payload')
        .order('starts_at', { ascending: true });
      if (seeded.error) throw seeded.error;
      events = seeded.data || [];
    }
  } catch (error) {
    return useCachedSharedItemsOrThrow(error);
  }

  let handling;
  try {
    const result = await supabase.rpc('get_handling_activity');
    if (result.error) throw result.error;
    handling = result.data;
  } catch (error) {
    return useCachedSharedItemsOrThrow(error);
  }

  const handledByEvent = new Map(
    (handling || []).map(row => [String(row.event_id), row])
  );

  const eligibleRows = (events || []).filter(isProductCalendarRow);
  const deduplicated = new Map();
  for (const row of eligibleRows) {
    const payload = row.payload || {};
    const category = normalizeProductCategory(payload.category, row.title, payload.description);
    const actionDate = payload.actionDate || (row.starts_at || '').slice(0, 10);
    const expiryDate = payload.expiryDate || (row.ends_at || '').slice(0, 10);
    const fingerprint = [
      String(row.title || '').toLocaleLowerCase('id-ID').replace(/^(penarikan|promo|cek expired|exp|alert)[^:—-]*[:—-]\s*/i, '').replace(/\s+/g, ' ').trim(),
      category, actionDate, expiryDate
    ].join('|');
    const record = handledByEvent.get(String(row.id));
    const existing = deduplicated.get(fingerprint);
    if (!existing) {
      deduplicated.set(fingerprint, { row, payload, category, actionDate, expiryDate, record });
    } else if (record && !existing.record) {
      // Keep the canonical event ID aligned with the handling record so status stays durable.
      deduplicated.set(fingerprint, { row, payload, category, actionDate, expiryDate, record });
    }
  }

  let items;
  if (deduplicated.size) {
    items = [...deduplicated.values()].map(({ row, payload, category, actionDate, expiryDate, record }) => ({
      id: row.external_id,
      remoteEventId: row.id,
      title: row.title,
      category,
      actionDate,
      expiryDate,
      description: payload.description || '',
      isImport: isImportProduct(payload),
      url: payload.url || '',
      done: !!record,
      handlerName: record?.handler_name || '',
      confirmedAt: record?.confirmed_at || '',
      source: 'Supabase shared calendar'
    }));
  } else {
    items = (window.NAGA_SEED?.events || [])
      .filter(item => normalizeProductCategory(item.category, item.title, item.description))
      .map(item => ({
        ...item,
        category: normalizeProductCategory(item.category, item.title, item.description),
        remoteEventId: null,
        done: false,
        handlerName: '',
        confirmedAt: '',
        source: 'Snapshot awal — menunggu sinkronisasi admin'
      }));
  }

  window.NAGA_REMOTE_ITEMS = items;
  window.NAGA_REMOTE_ITEMS_READY = true;
  window.NAGA_SHARED_DATA_STALE = false;
  try {
    if (!writeSharedCalendarCache(window.localStorage, items)) {
      console.warn('Shared calendar loaded but local cache could not be saved.');
    }
  } catch (error) {
    console.warn('Shared calendar loaded but local cache could not be saved.', error);
  }

  const notice = document.getElementById('notice');
  if (notice?.dataset.sharedDataState === 'stale') {
    notice.dataset.sharedDataState = 'fresh';
    notice.textContent = 'Koneksi pulih. Data kalender bersama terbaru berhasil dimuat.';
  }

  window.dispatchEvent(new CustomEvent('naga:shared-calendar', {
    detail: { items, stale: false }
  }));
  return items;
}

async function syncSharedCalendar(items, options = {}) {
  if (window.NAGA_SESSION?.role !== 'admin') {
    throw new Error('Hanya Admin yang boleh memperbarui kalender bersama.');
  }
  if (window.NAGA_SHARED_DATA_STALE) {
    throw new Error('Data yang tampil berasal dari cache terakhir. Hubungkan internet dan muat ulang sebelum menyinkronkan.');
  }
  if (!Array.isArray(items) || !items.length) {
    throw new Error('Tidak ada data kalender untuk disinkronkan.');
  }

  const rows = items
    .filter(item => item && (item.id || item.external_id) && item.title &&
      normalizeProductCategory(item.category, item.title, item.description) &&
      !/^(?:Naga Swalayan · Expired Management|Exp Management · Product Expiry Control)/i.test(String(item.description || '')) &&
      !/^(Tindakan Produk|Expired Produk) ·/i.test(String(item.title || '')) &&
      /(expired|penarikan|promo|cek exp|alert)/i.test(String(item.title || '')) &&
      (item.actionDate || item.expiryDate || item.starts_at || item.ends_at))
    .map(item => ({
      external_id: String(item.id || item.external_id),
      title: String(item.title || 'Produk tanpa nama').slice(0, 300),
      starts_at: dateToIso(item.actionDate || item.starts_at),
      ends_at: dateToIso(item.expiryDate || item.ends_at),
      synced_at: new Date().toISOString(),
      payload: {
        category: normalizeProductCategory(item.category, item.title, item.description),
        isImport: isImportProduct(item),
        actionDate: item.actionDate || (item.starts_at || '').slice(0, 10),
        expiryDate: item.expiryDate || (item.ends_at || '').slice(0, 10),
        description: String(item.description || '').slice(0, 1000),
        url: item.url || ''
      }
    }));
  if (!rows.length) throw new Error('Tidak ada data produk valid untuk disinkronkan.');

  const { error } = await supabase
    .from('calendar_events')
    .upsert(rows, { onConflict: 'external_id' });
  if (error) throw error;
  return options.skipReload ? rows : loadSharedCalendar();
}

async function saveSharedProduct(item) {
  if (window.NAGA_SESSION?.role !== 'admin') {
    throw new Error('Hanya Admin yang boleh menambah atau mengubah data kalender bersama.');
  }
  if (window.NAGA_SHARED_DATA_STALE) {
    throw new Error('Data yang tampil berasal dari cache terakhir. Hubungkan internet dan muat ulang sebelum menyimpan perubahan.');
  }
  const id = String(item?.id || '');
  if (!id) throw new Error('ID produk wajib tersedia.');
  const fields = validateProductFormPayload(item);
  const { title, actionDate, expiryDate, description } = fields;
  const category = normalizeProductCategory(fields.category, title, description);
  if (!category) throw new Error('Pilih kategori produk yang tersedia.');

  const { error } = await supabase.from('calendar_events').upsert({
    external_id: id,
    title: title.slice(0, 300),
    starts_at: dateToIso(actionDate),
    ends_at: dateToIso(expiryDate),
    synced_at: new Date().toISOString(),
    payload: {
      category,
      actionDate,
      expiryDate,
      description: description.slice(0, 1000),
      isImport: fields.isImport,
      source: 'naga_app_manual_product',
      url: item.url || ''
    }
  }, { onConflict: 'external_id' });
  if (error) throw error;
  await loadSharedCalendar();
}

async function markSharedHandled(item) {
  if (window.NAGA_SHARED_DATA_STALE) {
    throw new Error('Data yang tampil berasal dari cache terakhir. Hubungkan internet dan muat ulang sebelum konfirmasi penanganan.');
  }
  if (!item?.remoteEventId) {
    throw new Error('Agenda ini belum tersinkron ke kalender bersama. Minta Admin menyinkronkan kalender.');
  }
  const userId = window.NAGA_SESSION?.userId;
  if (!userId) throw new Error('Sesi login tidak ditemukan.');

  const { error } = await supabase.from('handling_records').insert({
    event_id: item.remoteEventId,
    handled_by: userId,
    status: 'handled'
  });
  if (error && error.code !== '23505') throw error;
  await loadSharedCalendar();
}

window.NAGA_REFRESH_SHARED_DATA = loadSharedCalendar;
window.NAGA_SYNC_CALENDAR = syncSharedCalendar;
window.NAGA_SAVE_PRODUCT = saveSharedProduct;
window.NAGA_MARK_HANDLED = markSharedHandled;

function startSharedRealtime() {
  if (sharedChannel) supabase.removeChannel(sharedChannel);
  sharedChannel = supabase
    .channel('naga-shared-calendar')
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'calendar_events'
    }, () => {
      if (!sharedRefreshInFlight) {
        sharedRefreshInFlight = true;
        loadSharedCalendar()
          .catch(error => console.error('Shared calendar refresh failed:', error))
          .finally(() => { sharedRefreshInFlight = false; });
      }
    })
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'handling_records'
    }, () => {
      if (!sharedRefreshInFlight) {
        sharedRefreshInFlight = true;
        loadSharedCalendar()
          .catch(error => console.error('Handling refresh failed:', error))
          .finally(() => { sharedRefreshInFlight = false; });
      }
    })
    .subscribe(status => {
      if (status === 'SUBSCRIBED') loadSharedCalendar()
        .catch(error => console.error('Initial shared data load failed:', error));
    });
}

const form = document.getElementById('authCard');
const message = document.getElementById('authMessage');
const submit = document.getElementById('authSubmit');

let currentProfile = null;
window.NAGA_PROFILE_PATCH = (changes) => {
  if (currentProfile && changes) {
    Object.assign(currentProfile, changes);
  }

  if (window.NAGA_SESSION && changes) {
    Object.assign(window.NAGA_SESSION, changes);
  }
};

function createProfileScreen() {
  if (document.getElementById('profileScreen')) return;

  const screen = document.createElement('section');
  screen.id = 'profileScreen';
  screen.hidden = true;

  Object.assign(screen.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '9999',
    background: '#101827',
    color: '#ffffff',
    padding: '24px',
    overflowY: 'auto',
    fontFamily: 'Arial, sans-serif'
  });

  const title = document.createElement('h2');
  title.textContent = 'Profil Pengguna';

  const description = document.createElement('p');
  description.textContent = 'Informasi akun Exp Management';

  const card = document.createElement('div');
  Object.assign(card.style, {
    background: '#1e293b',
    borderRadius: '14px',
    padding: '20px',
    marginTop: '20px'
  });

  function addField(label, id) {
    const wrapper = document.createElement('div');
    wrapper.style.marginBottom = '20px';

    const heading = document.createElement('div');
    heading.textContent = label;
    heading.style.color = '#94a3b8';
    heading.style.fontSize = '13px';

    const value = document.createElement('div');
    value.id = id;
    value.textContent = '-';
    value.style.fontSize = '17px';
    value.style.marginTop = '6px';

    wrapper.append(heading, value);
    card.appendChild(wrapper);
  }

  addField('Nama lengkap', 'profileFullName');
  addField('Username', 'profileUsername');
  addField('Jabatan / Role', 'profileRole');
  addField('PIN', 'profilePin');

  const changePinBox = document.createElement('div');
  changePinBox.id = 'changePinBox';

  Object.assign(changePinBox.style, {
    background: '#1e293b',
    borderRadius: '14px',
    padding: '20px',
    marginTop: '20px'
  });

  changePinBox.innerHTML = `
    <h3 style="margin:0 0 8px;color:white">Ganti PIN</h3>
    <p style="color:#94a3b8;font-size:13px">
      Gunakan PIN baru sebanyak 6 angka.
    </p>

    <form id="changePinForm">
      <label style="display:block;margin:14px 0 6px">PIN lama</label>
      <input id="currentPin" type="password"
        inputmode="numeric" maxlength="6"
        pattern="[0-9]{6}" autocomplete="current-password"
        required placeholder="Masukkan PIN lama"
        style="width:100%;padding:13px;border-radius:8px;
        border:1px solid #475569;background:#0f172a;
        color:white;font-size:16px;box-sizing:border-box">

      <label style="display:block;margin:14px 0 6px">PIN baru</label>
      <input id="newPin" type="password"
        inputmode="numeric" maxlength="6"
        pattern="[0-9]{6}" autocomplete="new-password"
        required placeholder="6 angka"
        style="width:100%;padding:13px;border-radius:8px;
        border:1px solid #475569;background:#0f172a;
        color:white;font-size:16px;box-sizing:border-box">

      <label style="display:block;margin:14px 0 6px">
        Ulangi PIN baru
      </label>
      <input id="confirmPin" type="password"
        inputmode="numeric" maxlength="6"
        pattern="[0-9]{6}" autocomplete="new-password"
        required placeholder="Ulangi 6 angka"
        style="width:100%;padding:13px;border-radius:8px;
        border:1px solid #475569;background:#0f172a;
        color:white;font-size:16px;box-sizing:border-box">

      <p id="changePinMessage" role="status"
        style="font-size:13px;min-height:20px"></p>

      <button id="changePinSubmit" type="submit"
        style="width:100%;padding:14px;border:0;
        border-radius:9px;background:#2563eb;
        color:white;font-size:15px;font-weight:bold">
        Perbarui PIN
      </button>
    </form>
  `;

  card.appendChild(changePinBox);
   const adminStaffButton = document.createElement('button');
   adminStaffButton.id = 'adminStaffButton';
   adminStaffButton.textContent = 'Kelola Persetujuan Akun Staf';

Object.assign(adminStaffButton.style, {
  display: 'none',
  width: '100%',
  padding: '14px',
  marginTop: '14px',
  border: '0',
  borderRadius: '10px',
  background: '#167348',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: 'bold'
});

adminStaffButton.addEventListener('click', async () => {
  screen.hidden = true;
  document.body.classList.add('authenticated');
  await renderAdminStaffPanel();
  document.getElementById('adminStaffPanel')
    ?.scrollIntoView({ behavior: 'smooth' });
});

card.appendChild(adminStaffButton);

// Admin-only provisioning action for the two requested operational accounts.
const createDefaultAccountsButton = document.createElement('button');
createDefaultAccountsButton.id = 'createDefaultAccountsButton';
createDefaultAccountsButton.type = 'button';
createDefaultAccountsButton.textContent = 'Buat 2 Akun Operasional';
Object.assign(createDefaultAccountsButton.style, {
  display: 'none', width: '100%', padding: '14px', marginTop: '14px',
  border: '1px solid #60a5fa', borderRadius: '10px',
  background: '#172554', color: '#ffffff', fontSize: '15px', fontWeight: 'bold'
});
const createDefaultAccountsMessage = document.createElement('p');
createDefaultAccountsMessage.id = 'createDefaultAccountsMessage';
createDefaultAccountsMessage.setAttribute('role', 'status');
createDefaultAccountsMessage.style.cssText = 'font-size:13px;line-height:1.5;color:#cbd5e1;margin:10px 0 0';
createDefaultAccountsButton.addEventListener('click', async () => {
  if (createDefaultAccountsButton.disabled) return;
  createDefaultAccountsButton.disabled = true;
  createDefaultAccountsButton.textContent = 'Membuat akun...';
  createDefaultAccountsMessage.textContent = 'Memastikan akun dan hak akses di server...';
  try {
    const { data, error } = await supabase.functions.invoke('bootstrap-staff-accounts', { body: {} });
    if (error) {
      let detail = data?.error || error.message || 'Permintaan gagal.';
      if (error.context && typeof error.context.clone === 'function') {
        try { const response = await error.context.clone().json(); detail = response.error || detail; } catch {}
      }
      throw new Error(detail);
    }
    if (!data?.success || !Array.isArray(data.accounts)) throw new Error(data?.error || 'Server tidak mengonfirmasi pembuatan akun.');
    createDefaultAccountsMessage.style.color = '#86efac';
    createDefaultAccountsMessage.textContent = data.accounts
      .map(account => account.full_name + ': ' + (account.status === 'created' ? 'berhasil dibuat' : 'sudah tersedia'))
      .join(' · ');
    createDefaultAccountsButton.textContent = 'Akun operasional siap';
  } catch (error) {
    createDefaultAccountsMessage.style.color = '#fca5a5';
    createDefaultAccountsMessage.textContent = error.message || 'Pembuatan akun gagal.';
    createDefaultAccountsButton.textContent = 'Coba buat akun lagi';
  } finally {
    createDefaultAccountsButton.disabled = false;
  }
});
card.append(createDefaultAccountsButton, createDefaultAccountsMessage);
  
  changePinBox.querySelector('#changePinForm')
    .addEventListener('submit', async (event) => {
      event.preventDefault();

      const currentPin =
        changePinBox.querySelector('#currentPin').value;

      const newPin =
        changePinBox.querySelector('#newPin').value;

      const confirmPin =
        changePinBox.querySelector('#confirmPin').value;

      const result =
        changePinBox.querySelector('#changePinMessage');

      const button =
        changePinBox.querySelector('#changePinSubmit');

      result.style.color = '#fca5a5';
      result.textContent = '';

      if (!/^\d{6}$/.test(currentPin) ||
          !/^\d{6}$/.test(newPin)) {
        result.textContent = 'Semua PIN harus terdiri dari 6 angka.';
        return;
      }

      if (newPin !== confirmPin) {
        result.textContent = 'Konfirmasi PIN baru tidak cocok.';
        return;
      }

      if (currentPin === newPin) {
        result.textContent = 'PIN baru harus berbeda dari PIN lama.';
        return;
      }

      button.disabled = true;
      button.textContent = 'Memproses...';

      try {
        const { data, error } =
          await supabase.functions.invoke('change-pin-', {
            body: {
              current_pin: currentPin,
              new_pin: newPin
            }
          });

        if (error) {
          let detail = data?.error || error.message;

          if (error.context &&
              typeof error.context.clone === 'function') {
            try {
              const response =
                await error.context.clone().json();
              detail = response.error || detail;
            } catch {}
          }

          throw new Error(detail);
        }

        if (!data?.success) {
          throw new Error(data?.error || 'Gagal memperbarui PIN.');
        }

        result.style.color = '#86efac';
        result.textContent = 'PIN berhasil diperbarui!';

        changePinBox.querySelector('#currentPin').value = '';
        changePinBox.querySelector('#newPin').value = '';
        changePinBox.querySelector('#confirmPin').value = '';

      } catch (error) {
        result.style.color = '#fca5a5';
        result.textContent =
          error.message || 'Terjadi kesalahan.';
      } finally {
        button.disabled = false;
        button.textContent = 'Perbarui PIN';
      }
    });

  const backButton = document.createElement('button');
  backButton.textContent = 'Kembali ke Dashboard';
  Object.assign(backButton.style, {
    width: '100%',
    padding: '14px',
    border: '0',
    borderRadius: '10px',
    background: '#2563eb',
    color: '#ffffff',
    fontSize: '15px',
    marginTop: '20px'
  });

  backButton.addEventListener('click', () => {
    if (typeof window.NAGA_SWITCH_TAB === 'function') {
      window.NAGA_SWITCH_TAB('home');
    } else {
      screen.hidden = true;
      document.body.classList.add('authenticated');
    }
  });

  screen.append(title, description, card, backButton);
  document.body.appendChild(screen);
}

function updateProfileScreen(profile) {
  createProfileScreen();

  document.getElementById('profileFullName').textContent =
    profile.full_name || '-';

  document.getElementById('profileUsername').textContent =
    profile.username || '-';

  document.getElementById('profileRole').textContent =
    profile.role === 'viewer' ? 'Seluruh Staff · Hanya lihat' : (profile.role || '-');

  // PIN tidak pernah dibaca dari database atau ditampilkan.
  document.getElementById('profilePin').textContent = '••••••';
  const changePinBox = document.getElementById('changePinBox');
  if (changePinBox) {
    changePinBox.style.display = profile.role === 'viewer' ? 'none' : 'block';
  }
  const adminButton = document.getElementById('adminStaffButton');

  if (adminButton) {
    adminButton.style.display =
      profile.role === 'admin' ? 'block' : 'none';
}
  const createDefaultAccountsButton = document.getElementById('createDefaultAccountsButton');
  const createDefaultAccountsMessage = document.getElementById('createDefaultAccountsMessage');
  if (createDefaultAccountsButton) {
    createDefaultAccountsButton.style.display = profile.role === 'admin' ? 'block' : 'none';
  }
  if (createDefaultAccountsMessage && profile.role !== 'admin') {
    createDefaultAccountsMessage.textContent = '';
  }
}

function addProfileButton() {
  const sessionBar = document.getElementById('sessionBar');
  if (!sessionBar || document.getElementById('profileButton')) return;

  const button = document.createElement('button');
  button.id = 'profileButton';
  button.textContent = 'Profil';

  Object.assign(button.style, {
    padding: '8px 14px',
    marginLeft: '8px',
    borderRadius: '8px',
    border: '1px solid #64748b',
    background: '#1e293b',
    color: '#ffffff'
  });

  button.addEventListener('click', () => {
    if (!currentProfile) return;

    updateProfileScreen(currentProfile);
    document.body.classList.add('authenticated');
    document.getElementById('profileScreen').hidden = false;
  });

  sessionBar.appendChild(button);
}

async function renderAdminStaffPanel() {
  if (window.NAGA_SESSION?.role !== 'admin') return;

  let panel = document.getElementById('adminStaffPanel');

  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'adminStaffPanel';
    panel.style.cssText =
      'background:#fff;border:1px solid #e7eaf0;border-radius:14px;padding:18px;margin:16px auto;max-width:1180px;';

    const main = document.querySelector('main') ||
      document.querySelector('.wrap') || document.body;

    main.prepend(panel);
  }

  panel.innerHTML = `
    <h2 style="margin:0 0 6px;color:#172554;font-size:17px">
      Persetujuan Akun Staf
    </h2>
    <p style="margin:0 0 12px;color:#697386;font-size:12px">
      Pendaftaran staf yang menunggu persetujuan Admin.
    </p>
    <div id="adminStaffList">Memuat data...</div>
    <p id="adminStaffStatus" style="font-size:12px;color:#697386"></p>
  `;

  const list = document.getElementById('adminStaffList');
  const status = document.getElementById('adminStaffStatus');

  const { data: staff, error } = await supabase
    .from('profiles')
    .select('id,full_name,username,created_at')
    .eq('role', 'staff')
    .eq('approval_status', 'pending')
    .order('created_at', { ascending: true });

  list.innerHTML = '';

  if (error) {
    status.textContent = 'Gagal memuat: ' + error.message;
    return;
  }

  if (!staff?.length) {
    status.textContent = 'Tidak ada pendaftaran yang menunggu persetujuan.';
    return;
  }

  status.textContent = staff.length + ' akun menunggu persetujuan.';

  staff.forEach(person => {
    const item = document.createElement('div');
    item.style.cssText =
      'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-top:1px solid #e7eaf0;padding:12px 0;';

    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = person.full_name || 'Tanpa nama';

    const username = document.createElement('div');
    username.textContent = '@' + (person.username || '-');
    username.style.cssText = 'font-size:11px;color:#697386';

    info.append(name, username);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:7px';

    const approve = document.createElement('button');
    approve.textContent = 'Setujui';
    approve.type = 'button';
    approve.style.cssText =
      'background:#167348;color:white;border:0;border-radius:8px;padding:8px 12px';

    const reject = document.createElement('button');
    reject.textContent = 'Tolak';
    reject.type = 'button';
    reject.style.cssText =
      'background:white;color:#b91c1c;border:1px solid #df1f26;border-radius:8px;padding:8px 12px';

    async function decide(decision) {
      const action = decision === 'approved' ? 'menyetujui' : 'menolak';

      if (!confirm(`Yakin ingin ${action} akun ${person.full_name}?`)) return;

      approve.disabled = true;
      reject.disabled = true;
      status.textContent = 'Memproses keputusan...';

      try {
        const { data, error } = await supabase.functions.invoke(
          'approve-staff-',
          {
            body: {
              user_id: person.id,
              decision
            }
          }
        );

        if (error) throw error;
        if (!data?.success) {
          throw new Error(data?.error || 'Keputusan gagal disimpan.');
        }

        status.textContent = data.message;
        await renderAdminStaffPanel();

      
      } catch (err) {
        let detail = err.message || 'Terjadi kesalahan.';

        if (err.context) {
          try {
            const response = await err.context.clone().json();
            detail += ' | Detail: ' + JSON.stringify(response);
          } catch {
            try {
              detail += ' | Detail: ' + await err.context.clone().text();
            } catch {}
          }
        }

        console.error('APPROVE STAFF ERROR:', err);
        status.textContent = 'Gagal: ' + detail;

        approve.disabled = false;
        reject.disabled = false;
      }

    }

    approve.addEventListener('click', () => decide('approved'));
    reject.addEventListener('click', () => decide('rejected'));

    actions.append(approve, reject);
    item.append(info, actions);
    list.append(item);
  });
}

const showSession = async (session) => {
  if (!session) {
    currentProfile = null;
    window.NAGA_SESSION = null;

    document.getElementById('profileScreen')?.remove();
    document.getElementById('profileButton')?.remove();

    document.body.classList.remove('authenticated');

    const authScreen = document.getElementById('authScreen');
    if (authScreen) authScreen.hidden = false;

    return;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name, role, username')
    .eq('id', session.user.id)
    .single();

  if (error || !profile) {
    const detail = error
      ? `${error.code || 'ERROR'}: ${error.message}`
      : 'Data profil tidak ditemukan untuk akun ini.';

    message.textContent = `Gagal membaca profil: ${detail}`;
    await supabase.auth.signOut();
    return;
  }

  currentProfile = profile;

  const sessionName = document.getElementById('sessionName');

  if (sessionName) {
    sessionName.textContent =
      `${profile.full_name || profile.username || 'Pengguna'} · ${profile.role}`;
  }

  const authScreen = document.getElementById('authScreen');
  if (authScreen) authScreen.hidden = true;

  document.getElementById('profileScreen')?.setAttribute('hidden', '');

  document.body.classList.add('authenticated');

  window.NAGA_SESSION = {
    userId: session.user.id,
    fullName: profile.full_name,
    role: profile.role,
    username: profile.username
  };

  if (profile.role !== 'admin') {
    document.querySelector('.panel.tools')?.setAttribute('hidden', '');
  } else {
    document.querySelector('.panel.tools')?.removeAttribute('hidden');
  }

  addProfileButton();
  try {
    await loadSharedCalendar();
    startSharedRealtime();

    // Each user/device gets the same schedule after signing in. Android permission is per device.
    const notificationAskKey = 'naga-notification-permission-asked-v1';
    if (window.NagaNotifications && !localStorage.getItem(notificationAskKey)) {
      try {
        const result = await window.NagaNotifications.schedule(
          window.NAGA_REMOTE_ITEMS || [],
          { requestPermission: true }
        );
        localStorage.setItem(notificationAskKey, '1');
        if (result?.skipped) {
          console.info('Notifikasi belum diizinkan pada perangkat ini.');
        }
      } catch (notificationError) {
        console.warn('Permintaan izin notifikasi gagal:', notificationError);
      }
    }

    // Offer calendar access once per device, then keep its personal calendar in sync via Realtime.
    const calendarSyncAskKey = 'naga-calendar-sync-first-login-v1';
    if (
      window.NagaCalendar?.syncSharedEvents &&
      !localStorage.getItem(calendarSyncAskKey)
    ) {
      localStorage.setItem(calendarSyncAskKey, '1');
      window.NagaCalendar.syncSharedEvents(window.NAGA_REMOTE_ITEMS || [])
        .then(result => {
          const notice = document.getElementById('notice');
          if (notice) {
            notice.textContent =
              `Kalender pribadi tersinkron: ${result.created} agenda baru, ${result.updated} diperbarui. Kalender ini akan mengikuti perubahan data bersama.`;
          }
        })
        .catch(calendarError => {
          console.info('Sinkronisasi kalender pribadi belum diizinkan; pengguna dapat mencoba lagi dari Update Barang.', calendarError);
          const notice = document.getElementById('notice');
          if (notice) {
            notice.textContent =
              'Akses kalender pribadi belum diberikan. Buka Update Barang → Hubungkan kalender perangkat ini untuk mencoba lagi.';
          }
        });
    }
  } catch (error) {
    console.error('Gagal memuat kalender bersama:', error);
    message.textContent = 'Login berhasil, tetapi kalender bersama gagal dimuat: ' + error.message;
  }
};

form?.addEventListener('submit', async (event) => {
  event.preventDefault();

  const username =
    document.getElementById('loginUsername').value.trim();

  const pin =
    document.getElementById('loginPin').value;

  if (!/^[0-9]{6}$/.test(pin)) {
    message.textContent = 'PIN harus tepat 6 angka.';
    document.getElementById('loginPin').focus();
    return;
  }

  submit.disabled = true;
  submit.textContent = 'Memeriksa...';
  message.textContent = '';

  try {
    const { data, error } = await supabase.functions.invoke(
      'login-with-pin',
      {
        body: { username, pin }
      }
    );

    if (error) {
      let detail = error.message || 'Permintaan login gagal.';

      if (error.context && typeof error.context.clone === 'function') {
        try {
          const response = await error.context.clone().json();
          detail = response.error || response.message || detail;
        } catch {}
      }

      throw new Error(detail);
    }

    if (!data?.token_hash) {
      throw new Error(data?.error || 'Server tidak mengirim token login.');
    }

    const { data: verified, error: verifyError } =
      await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: 'magiclink'
      });

    if (verifyError) throw verifyError;

    await showSession(verified.session);

    document.getElementById('loginPin').value = '';

  } catch (error) {
    message.textContent =
      error.message || 'Login gagal. Coba kembali.';
  } finally {
    submit.disabled = false;
    submit.textContent = 'Masuk';
  }
});

document.getElementById('logoutButton')?.addEventListener(
  'click',
  async () => {
    await supabase.auth.signOut();
    location.reload();
  }
);

const {
  data: { session }
} = await supabase.auth.getSession();

if (session) {
  await showSession(session);
}

supabase.auth.onAuthStateChange((_event, nextSession) => {
  if (!nextSession) showSession(null);
});

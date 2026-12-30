import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, backend, shell, workflow, calendar] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../backend.js', import.meta.url), 'utf8'),
  readFile(new URL('../app-shell.js', import.meta.url), 'utf8'),
  readFile(new URL('../.github/workflows/main.yml', import.meta.url), 'utf8'),
  readFile(new URL('../calendar-sync.js', import.meta.url), 'utf8')
]);

test('Exp Management keeps all five primary navigation screens', () => {
  for (const id of [
    'homeScreen',
    'activityScreen',
    'infoScreen',
    'updateScreen',
    'profileScreen'
  ]) {
    assert.ok(shell.includes(id), `Missing app screen: ${id}`);
  }

  for (const label of [
    'Beranda',
    'Kegiatan',
    'Info Produk',
    'Update Barang',
    'Profil'
  ]) {
    assert.ok(shell.includes(label), `Missing navigation label: ${label}`);
  }
});

test('backend bundles the full app shell into the Android web assets', () => {
  assert.match(backend, /import\s+['"]\.\/app-shell\.js['"]/);
  assert.match(workflow, /esbuild backend\.js --bundle/);
  assert.match(workflow, /find \. -maxdepth 1[\s\S]*-exec cp -R/);
});

test('Exp Management identity and six-digit PIN remain intact', () => {
  assert.match(html, /<title>Exp Management/);
  assert.match(html, /src=["']\.\/assets\/logo\.svg["']/);
  assert.match(html, /id=["']loginPin["'][^>]*pattern=["']\[0-9\]\{6\}["']/);
});

test('EXP AI remains included alongside the full app shell', () => {
  assert.match(html, /id=["']expAiToggle["']/);
  assert.match(backend, /app-shell\.js/);
  assert.match(workflow, /esbuild backend\.js --bundle/);
});


test('viewer account remains read-only while retaining read-only navigation and EXP AI', () => {
  assert.match(shell, /role === 'viewer'[\s\S]{0,160}Akun Seluruh Staff hanya memiliki akses baca/);
  assert.match(shell, /key === 'update'[\s\S]{0,160}button\.hidden = true/);
  assert.match(shell, /readOnly[\s\S]{0,160}action\.disabled = !!item\.done \|\| readOnly/);
  assert.match(shell, /role === 'viewer'/);
  assert.match(shell, /Akun Seluruh Staff tidak diizinkan menambah atau mengubah data/);
  assert.match(backend, /profile\.role === 'viewer' \? 'none' : 'block'/);
});


test('only an admin profile receives the account provisioning action', () => {
  assert.match(backend, /bootstrap-staff-accounts/);
  assert.match(backend, /createDefaultAccountsButton\.style\.display = profile\.role === 'admin' \? 'block' : 'none'/);
  assert.match(backend, /Akun operasional siap/);
});


test('login username input accepts up to 30 characters', () => {
  assert.match(html, /id=["']loginUsername["'][^>]*maxlength=["']30["']/);
});

test('barang impor memiliki kolom dan kontrol khusus tanpa mengganti kategori', () => {
  assert.match(html, /<th>Barang impor<\\/th>/);
  assert.match(html, /isImportItem\\(x\\)\\?['"]IMPORT/);
  assert.match(shell, /id="productIsImport" type="checkbox"/);
  assert.match(shell, /isImport: \$('productIsImport')\\.checked/);
  assert.match(backend, /isImport: fields\\.isImport/);
  assert.match(backend, /isImport: isImportProduct\\(payload\\)/);
});

test('semua pengingat memakai pukul 08.00 dan kanal heads-up dengan sound aplikasi', () => {
  assert.match(calendar, /at\\.setHours\\(8, 0, 0, 0\\)/);
  assert.match(calendar, /importance: 4/);
  assert.match(calendar, /visibility: 1/);
  assert.match(calendar, /sound: 'naga_notification\\.wav'/);
  assert.match(workflow, /cp assets\\/naga_notification\\.wav android\\/app\\/src\\/main\\/res\\/raw\\/naga_notification\\.wav/);
  assert.match(calendar, /exp-management-alerts-v282-import-8am/);
});

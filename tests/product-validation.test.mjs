import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidIsoDate,
  validateProductFormPayload
} from '../product-validation.mjs';

const validProduct = {
  title: '  Sosis Fiesta  ',
  category: 'Sosis / Bakso',
  actionDate: '2027-01-10',
  expiryDate: '2027-01-17',
  description: '  Varian original  '
};

test('menerima data barang valid dan merapikan teks', () => {
  assert.deepEqual(validateProductFormPayload(validProduct), {
    title: 'Sosis Fiesta',
    category: 'Sosis / Bakso',
    actionDate: '2027-01-10',
    expiryDate: '2027-01-17',
    description: 'Varian original',
    isImport: false
  });
});

test('menerima tanggal kabisat yang benar', () => {
  assert.equal(isValidIsoDate('2028-02-29'), true);
  assert.equal(isValidIsoDate('2027-02-28'), true);
});

test('menolak tanggal kalender yang tidak mungkin', () => {
  assert.equal(isValidIsoDate('2027-02-29'), false);
  assert.equal(isValidIsoDate('2027-04-31'), false);
  assert.equal(isValidIsoDate('2027-13-01'), false);
  assert.equal(isValidIsoDate('27-01-01'), false);
});

test('menolak nama kosong', () => {
  assert.throws(
    () => validateProductFormPayload({ ...validProduct, title: '   ' }),
    /Nama barang wajib diisi/
  );
});

test('menolak kategori kosong', () => {
  assert.throws(
    () => validateProductFormPayload({ ...validProduct, category: '' }),
    /Pilih kategori barang/
  );
});

test('menolak tanggal expired kosong atau tidak valid', () => {
  assert.throws(
    () => validateProductFormPayload({ ...validProduct, expiryDate: '' }),
    /Tanggal expired wajib/
  );
  assert.throws(
    () => validateProductFormPayload({ ...validProduct, expiryDate: '2027-02-29' }),
    /Tanggal expired wajib/
  );
});

test('tanggal tindakan boleh kosong', () => {
  const result = validateProductFormPayload({
    ...validProduct,
    actionDate: ''
  });
  assert.equal(result.actionDate, '');
});

test('menolak tanggal tindakan setelah tanggal expired', () => {
  assert.throws(
    () => validateProductFormPayload({
      ...validProduct,
      actionDate: '2027-01-18'
    }),
    /tidak boleh melewati tanggal expired/
  );
});

test('membatasi panjang kolom sesuai formulir', () => {
  const result = validateProductFormPayload({
    ...validProduct,
    title: 'A'.repeat(200),
    description: 'B'.repeat(700)
  });
  assert.equal(result.title.length, 180);
  assert.equal(result.description.length, 500);
});

test('menyimpan penanda barang impor secara eksplisit', () => {
  assert.equal(validateProductFormPayload({ ...validProduct, isImport: true }).isImport, true);
  assert.equal(validateProductFormPayload({ ...validProduct, isImport: false }).isImport, false);
});

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export function validateProductFormPayload(payload = {}) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const value = {
    title: String(source.title ?? '').trim().slice(0, 180),
    category: String(source.category ?? '').trim(),
    actionDate: String(source.actionDate ?? '').trim(),
    expiryDate: String(source.expiryDate ?? '').trim(),
    description: String(source.description ?? '').trim().slice(0, 500),
    isImport: source.isImport === true || source.isImport === 'true'
  };

  if (!value.title) throw new Error('Nama barang wajib diisi.');
  if (!value.category) throw new Error('Pilih kategori barang.');
  if (!isValidIsoDate(value.expiryDate)) {
    throw new Error('Tanggal expired wajib diisi dan harus berupa tanggal yang valid.');
  }
  if (value.actionDate && !isValidIsoDate(value.actionDate)) {
    throw new Error('Tanggal tindakan tidak valid.');
  }
  if (value.actionDate && value.actionDate > value.expiryDate) {
    throw new Error('Tanggal tindakan tidak boleh melewati tanggal expired.');
  }

  return value;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { getPromoReminderDate, isImportProduct } from '../product-rules.mjs';
test('barang impor selalu H-6 bulan lintas kategori',()=>{for(const category of ['Keju','Butter','Sosis / Bakso','Frozen Food'])assert.equal(getPromoReminderDate({title:'Produk '+category,category,expiryDate:'2027-12-15',isImport:true}),'2027-06-15')});
test('penanda impor pada deskripsi dikenali dan kategori tetap',()=>{const item={title:'Imported Butter',category:'Butter',expiryDate:'2027-08-31',description:'Asal barang: Impor'};assert.equal(isImportProduct(item),true);assert.equal(getPromoReminderDate(item),'2027-02-28')});
test('aturan produk lokal tetap berlaku',()=>{assert.equal(getPromoReminderDate({title:'Keju Cheddar',category:'Keju',expiryDate:'2027-08-31'}),'2027-07-31');assert.equal(getPromoReminderDate({title:'Frozen Food',category:'Frozen Food',expiryDate:'2027-08-31'}),'2027-05-31');assert.equal(getPromoReminderDate({title:'Fiesta Eggs',category:'Telur',expiryDate:'2027-08-31'}),'2027-08-15');assert.equal(getPromoReminderDate({title:'Sosis Single',category:'Sosis / Bakso',expiryDate:'2027-08-31'}),'2027-08-24')});
test('akhir bulan diklem ke hari terakhir bulan target',()=>assert.equal(getPromoReminderDate({title:'Butter impor',category:'Butter',expiryDate:'2027-08-31',isImport:true}),'2027-02-28'));
test('tanggal expired invalid tidak membuat jadwal',()=>assert.equal(getPromoReminderDate({category:'Keju',expiryDate:'2027-02-31'}),null));

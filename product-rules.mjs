export function isImportProduct(item = {}) {
  if (item?.isImport === true || item?.imported === true) return true;
  const title = String(item?.title || item?.name || '');
  const description = String(item?.description || '');
  return /\[(?:impor|import)\]/i.test(title) ||
    /(?:^|\n)\s*(?:asal barang|status barang|barang)\s*[:：]\s*(?:impor|import)\b/im.test(description);
}
function validDateParts(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const year=Number(match[1]), month=Number(match[2]), day=Number(match[3]);
  const date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  return {year,month,day,date};
}
function formatDate(year,month,day){return year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');}
function subtractMonthsClamped(parts,months){
  const total=parts.year*12+(parts.month-1)-months;
  const year=Math.floor(total/12), monthIndex=total-year*12;
  const lastDay=new Date(Date.UTC(year,monthIndex+1,0)).getUTCDate();
  return formatDate(year,monthIndex+1,Math.min(parts.day,lastDay));
}
export function getPromoReminderDate(item = {}) {
  const expiry=validDateParts(item?.expiryDate);
  if(!expiry)return null;
  if(isImportProduct(item))return subtractMonthsClamped(expiry,6);
  const category=String(item?.category||'').toLocaleLowerCase('id-ID');
  const name=String(item?.title||'').toLocaleLowerCase('id-ID');
  let months=null,days=null;
  if(category.includes('keju')||category.includes('cheese'))months=1;
  else if(category.includes('frozen')||category.includes('beku'))months=3;
  else if((category.includes('telur')||category.includes('egg'))&&/fiesta|so\s*good/i.test(name))days=16;
  else if((category.includes('sosis')||category.includes('bakso'))&&/single|pcs|satuan/i.test(name))days=7;
  if(months!==null)return subtractMonthsClamped(expiry,months);
  if(days!==null){
    const reminder=new Date(expiry.date);reminder.setUTCDate(reminder.getUTCDate()-days);
    return formatDate(reminder.getUTCFullYear(),reminder.getUTCMonth()+1,reminder.getUTCDate());
  }
  return null;
}

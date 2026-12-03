// Haftalik plan: driverning haftalik gross va RPM'iga qarab dispetcher foizi.
// Daraja olish uchun IKKALA shart (gross VA RPM) bajarilishi kerak.
// Bittasi bajarilmasa, ikkalasi ham bajarilgan pastroq darajaga tushadi.
const TIERS = [
  { gross: 14000, rpm: 3.00, pct: 3 },
  { gross: 13000, rpm: 3.00, pct: 2.5 },
  { gross: 12000, rpm: 3.00, pct: 2 },
  { gross: 10000, rpm: 2.80, pct: 1.7 },
  { gross: 9500, rpm: 2.75, pct: 1.5 },
  { gross: 8500, rpm: 2.70, pct: 1.3 },
  { gross: 7500, rpm: 2.60, pct: 1 },
  { gross: 0, rpm: 2.60, pct: 0.8 }, // $7,500 dan past, RPM $2.60+
];
// RPM $2.60 dan ham past bo'lsa (hech bir daraja bajarilmasa) ham 0.8% beriladi
const BELOW_ALL_PCT = 0.8;

const fmtMoney = (v, cents = false) => '$' + v.toLocaleString('en-US', {
  minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0,
});
const fmtMiles = (v) => Math.round(v).toLocaleString('en-US');

const tierLabel = (t) => (t.gross ? `${fmtMoney(t.gross)}+ va RPM $${t.rpm.toFixed(2)}+` : `RPM $${t.rpm.toFixed(2)}+`);

function evaluate(gross, miles) {
  const rpm = miles > 0 ? gross / miles : 0;
  const idx = TIERS.findIndex((t) => gross >= t.gross && rpm >= t.rpm);
  const tier = idx >= 0 ? TIERS[idx] : null;
  const pct = tier ? tier.pct : BELOW_ALL_PCT;
  // Faqat gross bo'yicha qaysi darajaga yetgan bo'lardi (RPM sababli tushib qolganini ko'rsatish uchun)
  const grossIdx = TIERS.findIndex((t) => gross >= t.gross);
  // Keyingi daraja: hozirgidan yuqori foizli eng yaqin daraja
  let nextIdx = idx < 0 ? TIERS.length - 1 : idx - 1;
  while (nextIdx >= 0 && TIERS[nextIdx].pct <= pct) nextIdx--;
  return {
    gross, miles, rpm, idx, tier, pct,
    pay: (gross * pct) / 100,
    grossTier: grossIdx >= 0 && TIERS[grossIdx].pct > pct ? TIERS[grossIdx] : null,
    next: nextIdx >= 0 ? TIERS[nextIdx] : null,
  };
}

// Berilgan darajaga nima yetishmayapti
function missing(ev, t) {
  const out = { tier: t, needGross: Math.max(0, t.gross - ev.gross), rpmShort: 0, grossForRpm: 0, milesLess: 0, totalGross: 0 };
  if (ev.rpm < t.rpm) {
    out.rpmShort = t.rpm - ev.rpm;
    out.grossForRpm = t.rpm * ev.miles - ev.gross; // shu milda RPM uchun qo'shimcha gross
    out.milesLess = ev.miles - ev.gross / t.rpm; // shu grossda shuncha kam mil bo'lishi kerak edi
  }
  // Ikkala shartni ham shu mil bilan bajarish uchun jami qo'shimcha gross
  out.totalGross = Math.max(0, Math.max(t.gross, t.rpm * ev.miles) - ev.gross);
  return out;
}

function missingText(ev, t, { short = false } = {}) {
  const m = missing(ev, t);
  const parts = [];
  if (m.needGross > 0) parts.push(`gross yana <b>${fmtMoney(m.needGross)}</b> kerak (${fmtMoney(ev.gross)} / ${fmtMoney(t.gross)})`);
  if (m.rpmShort > 0) {
    const r = `RPM <b>$${ev.rpm.toFixed(2)}</b>, kerak $${t.rpm.toFixed(2)} (−$${m.rpmShort.toFixed(2)})`;
    parts.push(short ? r : `${r}: shu ${fmtMiles(ev.miles)} milda yana ${fmtMoney(m.grossForRpm)} gross yoki ${fmtMiles(m.milesLess)} mil kamroq bo'lishi kerak edi`);
  }
  if (!parts.length) return '';
  let s = `${t.pct}% uchun: ` + parts.join('; ');
  if (!short && m.needGross > 0 && m.rpmShort > 0) s += `. Ikkalasi uchun jami yana <b>${fmtMoney(m.totalGross)}</b> gross (shu milda)`;
  return s;
}

// Driver uchun bir haftalik xulosa qatorlari
function planLines(ev, { short = false } = {}) {
  const lines = [];
  if (ev.tier) lines.push(`🎯 Plan: <b>${ev.pct}%</b> (${tierLabel(ev.tier)}) → <b>${fmtMoney(ev.pay, true)}</b>`);
  else lines.push(`🎯 Plan: <b>${ev.pct}%</b> (RPM $${ev.rpm.toFixed(2)}, $${TIERS[TIERS.length - 1].rpm.toFixed(2)} dan past — minimal foiz) → <b>${fmtMoney(ev.pay, true)}</b>`);
  if (ev.grossTier) {
    lines.push(`⚠️ Gross bo'yicha <b>${ev.grossTier.pct}%</b> ga yetgan, lekin RPM yetmagani uchun ${ev.pct}% ga tushdi.`);
    const t = missingText(ev, ev.grossTier, { short });
    if (t && ev.grossTier !== ev.next) lines.push('   ' + t);
  }
  if (ev.next) {
    const t = missingText(ev, ev.next, { short });
    if (t) lines.push(`⬆️ ${t}`);
  } else if (ev.tier) lines.push('🏆 Eng yuqori daraja!');
  return lines;
}

module.exports = { TIERS, BELOW_ALL_PCT, evaluate, missing, missingText, planLines, tierLabel, fmtMoney, fmtMiles };

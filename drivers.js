// My Drivers: driverlar bo'yicha yuk, mil, RPM, haftalik/oylik hisob va plan foizi
const { MONTHS_UZ, normName, isCancelled } = require('./data');
const { barChart } = require('./chart');
const P = require('./plan');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = P.fmtMoney;
const miles = P.fmtMiles;
const DAY = 86400000;

const normUnit = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const md = (d) => `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
const ymd = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
const fromYmd = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
const isDelivered = (s) => /deliver|complete|paid|invoic|closed/i.test(s || '');

// Bugungi sana (Nyu-York vaqti bilan), UTC yarim tunda
function today() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [y, m, d] = p.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// Hafta boshlanishi: weekStart 1 = dushanba (Mon–Sun), 0 = yakshanba (Sun–Sat)
function weekStartOf(d, weekStart) {
  const back = (d.getUTCDay() - weekStart + 7) % 7;
  return new Date(d.getTime() - back * DAY);
}
const weekEnd = (ws) => new Date(ws.getTime() + 6 * DAY);
const weekLabel = (ws) => `${md(ws)}–${md(weekEnd(ws))}`;

// Bir nechta qatordan iborat yuk (masalan, LAYOVER qo'shimcha qatori) bitta yuk sifatida yig'iladi
function buildLoads(rows) {
  const groups = new Map();
  rows.forEach((r) => {
    const k = r.load || `line${r.line}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  });
  const loads = [];
  for (const [k, list] of groups) {
    const act = list.filter((r) => !isCancelled(r));
    if (!act.length) continue;
    const owner = act.find((r) => r.unit || r.driver) || act[0];
    const unitRow = act.find((r) => r.unit);
    const dates = act.map((r) => r.date).filter(Boolean);
    const dels = act.map((r) => r.delivered).filter(Boolean);
    const bks = act.map((r) => r.booked).filter(Boolean);
    loads.push({
      key: k,
      loadRaw: owner.loadRaw || list[0].loadRaw,
      // Unit faqat "Unit" ustunidan olinadi ("Truck #" emas)
      unit: normUnit(unitRow && unitRow.unit),
      unitRaw: unitRow ? unitRow.unit : '',
      driver: owner.driver,
      driverN: normName(owner.driver),
      status: owner.status,
      pickup: dates.length ? new Date(Math.min(...dates)) : null,
      booked: bks.length ? new Date(Math.min(...bks)) : (dates.length ? new Date(Math.min(...dates)) : null),
      delivered: dels.length ? new Date(Math.max(...dels)) : null,
      gross: act.reduce((a, r) => a + r.revenue, 0),
      miles: act.reduce((a, r) => a + r.totalMiles, 0),
      loaded: act.reduce((a, r) => a + r.loadedMiles, 0),
      route: owner.route,
      extras: act.length - 1,
    });
  }
  return loads;
}

// "pickup" — eski sozlama nomi, booked bilan bir xil
const isBooked = (u) => u.grossBy === 'booked' || u.grossBy === 'pickup';

// Yuk qaysi kunga hisoblanadi: booked date yoki delivered date
function attribute(load, grossBy) {
  if (grossBy === 'booked' || grossBy === 'pickup') return { date: load.booked, note: '' };
  if (load.delivered) return { date: load.delivered, note: '' };
  // Delivery date yozilmagan: status "Delivered" bo'lsa pickup sanasi olinadi, aks holda yo'lda
  if (isDelivered(load.status) && load.pickup) return { date: load.pickup, note: 'delivery date yo\'q, pickup sanasi olindi' };
  return { date: null, note: 'yo\'lda' };
}

// Unit bo'lsa unit bo'yicha; yukda unit yozilmagan bo'lsa ism bo'yicha
function matches(load, drv) {
  if (drv.unit && load.unit) return load.unit === drv.unit;
  return !!drv.name && load.driverN === drv.name;
}

const driverKey = (unit, name) => (unit ? 'u' + unit : 'n' + name.replace(/\s+/g, '_')).slice(0, 40);
const driverTitle = (d) => `${d.unit ? 'Unit ' + esc(d.unitRaw || d.unit) + ' · ' : ''}${esc(d.nameRaw || d.name)}`;

// Jadvaldagi barcha driverlar (unit + ism). Unit yozilmagan yuklar shu ismli unitga qo'shiladi
function candidates(rows) {
  const map = new Map();
  const loads = buildLoads(rows);
  const add = (k, l) => {
    const cur = map.get(k);
    const last = l.pickup ? l.pickup.getTime() : 0;
    if (!cur) map.set(k, { key: k, unit: l.unit, unitRaw: l.unitRaw, name: l.driverN, nameRaw: l.driver, last, count: 1 });
    else {
      cur.count++;
      if (last >= cur.last && l.driverN) { cur.last = last; cur.name = l.driverN; cur.nameRaw = l.driver; }
    }
  };
  for (const l of loads) if (l.unit) add(driverKey(l.unit, ''), l);
  const unitByName = new Map([...map.values()].map((c) => [c.name, c.key]));
  for (const l of loads) {
    if (l.unit || !l.driverN) continue;
    add(unitByName.get(l.driverN) || driverKey('', l.driverN), l);
  }
  return [...map.values()].sort((a, b) => (a.unit && b.unit ? a.unit.localeCompare(b.unit, 'en', { numeric: true }) : a.unit ? -1 : b.unit ? 1 : a.name.localeCompare(b.name)));
}

function settingsLine(u) {
  return `Gross: ${isBooked(u) ? 'booked date' : 'delivered date'} bo'yicha · Hafta: ${u.weekStart === 0 ? 'Sun–Sat' : 'Mon–Sun'}`;
}

// Bir driverning bir haftadagi yuklari va xulosasi
function driverWeek(loads, drv, ws, u) {
  const we = weekEnd(ws);
  const mine = loads.filter((l) => matches(l, drv));
  const inWeek = [], pending = [];
  for (const l of mine) {
    const a = attribute(l, u.grossBy);
    if (a.date && a.date >= ws && a.date <= we) inWeek.push({ ...l, at: a.date, note: a.note });
    else if (!a.date && !isBooked(u) && l.pickup && l.pickup <= we && l.pickup >= new Date(ws.getTime() - 21 * DAY)) pending.push(l);
  }
  inWeek.sort((a, b) => a.at - b.at);
  const gross = inWeek.reduce((a, l) => a + l.gross, 0);
  const mi = inWeek.reduce((a, l) => a + l.miles, 0);
  const ev = P.evaluate(gross, mi);
  return { ws, we, loads: inWeek, pending, gross, miles: mi, ev };
}

function loadLine(l) {
  const rpm = l.miles ? `$${(l.gross / l.miles).toFixed(2)}` : '—';
  const dates = `${l.booked ? md(l.booked) : '?'}→${l.delivered ? md(l.delivered) : '?'}`;
  return `${dates} · <code>${esc(l.loadRaw)}</code> · <b>${money(l.gross)}</b> · ${miles(l.miles)} mil · RPM ${rpm}${l.extras ? ` (+${l.extras} qo'shimcha)` : ''}${l.note ? ' ⚠️ ' + esc(l.note) : ''}`;
}

const rpmStr = (g, m) => (m ? `$${(g / m).toFixed(2)}` : '—');

// ---------- Bitta driver: hafta ----------
function driverWeekView(rows, drv, ws, u) {
  const w = driverWeek(buildLoads(rows), drv, ws, u);
  const lines = [
    `🚚 <b>${driverTitle(drv)}</b>`,
    `📅 Hafta: <b>${weekLabel(ws)}</b>`,
    `<i>${settingsLine(u)}</i>`,
    '',
    `Yuklar: <b>${w.loads.length}</b> · Gross: <b>${money(w.gross)}</b>`,
    `Total mile: <b>${miles(w.miles)}</b> · RPM: <b>${rpmStr(w.gross, w.miles)}</b>`,
  ];
  if (w.loads.length) {
    lines.push('', '<b>Har bir yuk</b> (booked→delivered):');
    w.loads.forEach((l) => lines.push(loadLine(l)));
  }
  if (w.pending.length) {
    lines.push('', `🚛 <b>Hali yetkazilmagan (bu haftaga kirmagan): ${w.pending.length}</b>`);
    w.pending.forEach((l) => lines.push(`${l.pickup ? md(l.pickup) : '?'} · <code>${esc(l.loadRaw)}</code> · ${money(l.gross)} · ${miles(l.miles)} mil`));
  }
  lines.push('', ...P.planLines(w.ev));
  const sn = splitNote(ws);
  if (sn) lines.push('', sn);
  return { text: lines.join('\n') };
}

// Oy = oxirgi kuni shu oyga tushadigan haftalar
function monthWeeks(year, month, weekStart) {
  const out = [];
  const first = new Date(Date.UTC(year, month - 1, 1));
  let ws = weekStartOf(first, weekStart);
  for (;;) {
    const we = weekEnd(ws);
    if (we.getUTCFullYear() > year || (we.getUTCFullYear() === year && we.getUTCMonth() + 1 > month)) break;
    if (we.getUTCMonth() + 1 === month && we.getUTCFullYear() === year) out.push(ws);
    ws = new Date(ws.getTime() + 7 * DAY);
  }
  return out;
}

const monthTitle = (y, m) => `${MONTHS_UZ[m - 1]} ${y}`;

// Ikki oyga bo'lingan hafta: to'liq hafta oxirgi kuni tushgan oyga hisoblanadi
function splitInfo(ws) {
  const we = weekEnd(ws);
  if (ws.getUTCMonth() === we.getUTCMonth()) return null;
  const n2 = we.getUTCDate();
  return { ws, we, m1: ws.getUTCMonth() + 1, m2: we.getUTCMonth() + 1, n1: 7 - n2, n2 };
}
const span = (a, b) => (a.getTime() === b.getTime() ? md(a) : `${md(a)}–${md(b)}`);
function splitNote(ws) {
  const s = splitInfo(ws);
  if (!s) return '';
  return `ℹ️ Hafta <b>${weekLabel(ws)}</b> ikki oyga bo'lingan: ${MONTHS_UZ[s.m1 - 1]} ${s.n1} kun (${span(ws, new Date(ws.getTime() + (s.n1 - 1) * DAY))}), `
    + `${MONTHS_UZ[s.m2 - 1]} ${s.n2} kun (${span(new Date(ws.getTime() + s.n1 * DAY), s.we)}). To'liq hafta (boshidan oxirigacha) <b>${MONTHS_UZ[s.m2 - 1]}</b> oyiga hisoblanadi.`;
}
// Oy ko'rinishi uchun izohlar: kirgan va keyingi oyga o'tib ketgan bo'lingan haftalar
function monthSplitNotes(year, month, weekStart, weeks) {
  const out = [];
  const first = weeks[0];
  if (first && splitInfo(first)) out.push(`ℹ️ ${weekLabel(first)} haftasi ikki oyga bo'lingan (${MONTHS_UZ[(month + 10) % 12]} ${splitInfo(first).n1} kun + ${MONTHS_UZ[month - 1]} ${splitInfo(first).n2} kun), to'liq hafta shu oyga hisoblandi.`);
  const lastDay = new Date(Date.UTC(year, month, 0));
  const tail = weekStartOf(lastDay, weekStart);
  const tInfo = splitInfo(tail);
  if (tInfo && tInfo.m1 === month) out.push(`ℹ️ ${weekLabel(tail)} haftasi ham ikki oyga bo'lingan (${MONTHS_UZ[month - 1]} ${tInfo.n1} kun + ${MONTHS_UZ[tInfo.m2 - 1]} ${tInfo.n2} kun), to'liq hafta <b>${MONTHS_UZ[tInfo.m2 - 1]}</b> oyiga o'tadi va bu yerda hisoblanmagan.`);
  return out;
}

// ---------- Bitta driver: oy ----------
function driverMonthView(rows, drv, year, month, u) {
  const loads = buildLoads(rows);
  const weeks = monthWeeks(year, month, u.weekStart).map((ws) => driverWeek(loads, drv, ws, u));
  const g = weeks.reduce((a, w) => a + w.gross, 0);
  const mi = weeks.reduce((a, w) => a + w.miles, 0);
  const n = weeks.reduce((a, w) => a + w.loads.length, 0);
  const pay = weeks.reduce((a, w) => a + w.ev.pay, 0);
  const lines = [
    `🚚 <b>${driverTitle(drv)}</b>`,
    `📅 <b>${monthTitle(year, month)}</b>${weeks.length ? ` (haftalar ${md(weeks[0].ws)}–${md(weeks[weeks.length - 1].we)})` : ''}`,
    `<i>${settingsLine(u)}</i>`,
    '',
    `Yuklar: <b>${n}</b> · Gross: <b>${money(g)}</b>`,
    `Total mile: <b>${miles(mi)}</b> · RPM: <b>${rpmStr(g, mi)}</b>`,
    `💵 Oylik ulush (haftalar yig'indisi): <b>${money(pay, true)}</b>`,
    '',
    '<b>Haftalar bo\'yicha:</b>',
  ];
  for (const w of weeks) {
    if (!w.loads.length) { lines.push(`${weekLabel(w.ws)}: yuk yo'q`); continue; }
    lines.push(`${weekLabel(w.ws)}: ${w.loads.length} yuk · ${money(w.gross)} · ${miles(w.miles)} mil · RPM ${rpmStr(w.gross, w.miles)} → <b>${w.ev.pct}%</b> = ${money(w.ev.pay, true)}`);
    if (w.ev.next && w.gross > 0) {
      const t = P.missingText(w.ev, w.ev.next, { short: true });
      if (t) lines.push(`   ⬆️ ${t}`);
    }
  }
  const notes = monthSplitNotes(year, month, u.weekStart, weeks.map((w) => w.ws));
  if (notes.length) lines.push('', ...notes);
  const png = n ? barChart(weeks.map((w) => ({ label: weekLabel(w.ws), value: w.gross, sub: `${w.ev.pct}% · ${money(w.ev.pay)}` })), {
    title: `${drv.unit ? 'Unit ' + (drv.unitRaw || drv.unit) + ' · ' : ''}${drv.nameRaw || drv.name} — ${monthTitle(year, month)}`,
    subtitle: `Gross ${money(g)} · RPM ${rpmStr(g, mi)} · ulush ${money(pay, true)}`,
  }) : null;
  return { text: lines.join('\n'), png };
}

// ---------- Oylik hisoblash: barcha driverlarim, hafta ----------
function payrollWeek(rows, drivers, ws, u) {
  const loads = buildLoads(rows);
  const res = drivers.map((d) => ({ d, w: driverWeek(loads, d, ws, u) }));
  const g = res.reduce((a, x) => a + x.w.gross, 0);
  const mi = res.reduce((a, x) => a + x.w.miles, 0);
  const pay = res.reduce((a, x) => a + x.w.ev.pay, 0);
  const lines = [
    `💵 <b>Oylik hisoblash — hafta ${weekLabel(ws)}</b>`,
    `<i>${settingsLine(u)}</i>`,
    '',
  ];
  for (const { d, w } of res.sort((a, b) => b.w.ev.pay - a.w.ev.pay || b.w.gross - a.w.gross)) {
    lines.push(`🚚 <b>${driverTitle(d)}</b>`);
    lines.push(`${w.loads.length} yuk · ${money(w.gross)} · ${miles(w.miles)} mil · RPM ${rpmStr(w.gross, w.miles)} → <b>${w.ev.pct}%</b> = <b>${money(w.ev.pay, true)}</b>${w.pending.length ? ` · 🚛 yo'lda ${w.pending.length}` : ''}`);
    if (w.gross > 0) {
      if (w.ev.grossTier) lines.push(`   ⚠️ Gross bo'yicha ${w.ev.grossTier.pct}% edi, RPM sababli ${w.ev.pct}%`);
      if (w.ev.next) {
        const t = P.missingText(w.ev, w.ev.next, { short: true });
        if (t) lines.push(`   ⬆️ ${t}`);
      }
    }
    lines.push('');
  }
  lines.push(`<b>Jami (${drivers.length} driver):</b> gross ${money(g)} · ${miles(mi)} mil · RPM ${rpmStr(g, mi)}`);
  lines.push(`💰 <b>Mening ulushim: ${money(pay, true)}</b>${g ? ` (o'rtacha ${((pay / g) * 100).toFixed(2)}%)` : ''}`);
  const sn = splitNote(ws);
  if (sn) lines.push('', sn);
  return { text: lines.join('\n') };
}

// ---------- Oylik hisoblash: barcha driverlarim, oy ----------
function payrollMonth(rows, drivers, year, month, u) {
  const loads = buildLoads(rows);
  const weeksS = monthWeeks(year, month, u.weekStart);
  const lines = [
    `💵 <b>Oylik hisoblash — ${monthTitle(year, month)}</b>`,
    weeksS.length ? `Haftalar: ${weeksS.map(weekLabel).join(', ')}` : '',
    `<i>${settingsLine(u)}</i>`,
    '',
  ];
  let G = 0, M = 0, PAY = 0;
  const items = [];
  const res = drivers.map((d) => {
    const ws = weeksS.map((s) => driverWeek(loads, d, s, u));
    return {
      d, ws,
      g: ws.reduce((a, w) => a + w.gross, 0),
      mi: ws.reduce((a, w) => a + w.miles, 0),
      n: ws.reduce((a, w) => a + w.loads.length, 0),
      pay: ws.reduce((a, w) => a + w.ev.pay, 0),
    };
  }).sort((a, b) => b.pay - a.pay || b.g - a.g);
  for (const x of res) {
    G += x.g; M += x.mi; PAY += x.pay;
    lines.push(`🚚 <b>${driverTitle(x.d)}</b>: ${x.n} yuk · ${money(x.g)} · RPM ${rpmStr(x.g, x.mi)} → <b>${money(x.pay, true)}</b>`);
    const wk = x.ws.filter((w) => w.loads.length);
    if (wk.length) lines.push('   ' + wk.map((w) => `${weekLabel(w.ws)}: ${w.ev.pct}% = ${money(w.ev.pay, true)}`).join(' · '));
    items.push({ label: x.d.unitRaw || x.d.unit || (x.d.nameRaw || x.d.name).split(' ')[0], value: x.g, sub: money(x.pay) });
  }
  lines.push('');
  lines.push(`<b>Jami (${drivers.length} driver):</b> gross ${money(G)} · ${miles(M)} mil · RPM ${rpmStr(G, M)}`);
  lines.push(`💰 <b>Mening oylik ulushim: ${money(PAY, true)}</b>${G ? ` (o'rtacha ${((PAY / G) * 100).toFixed(2)}%)` : ''}`);
  const notes = monthSplitNotes(year, month, u.weekStart, weeksS);
  if (notes.length) lines.push('', ...notes);
  const png = G ? barChart(items, { title: `${monthTitle(year, month)}: driverlarim grossi`, subtitle: `Jami ${money(G)} · mening ulushim ${money(PAY, true)} (ustun ostida — ulush)` }) : null;
  return { text: lines.filter((l, i) => l !== '' || i > 1).join('\n'), png };
}

module.exports = {
  isBooked, normUnit, buildLoads, candidates, driverKey, driverTitle, today, weekStartOf, weekEnd, weekLabel,
  ymd, fromYmd, monthWeeks, driverWeek, driverWeekView, driverMonthView, payrollWeek, payrollMonth, settingsLine, attribute,
};

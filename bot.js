// Telegram xabarlari: pastki menyu tugmalari + inline tugmalar orqali qadam-baqadam tanlash
const R = require('./report');
const D = require('./drivers');
const store = require('./store');
const { MONTHS_UZ, titleCase } = require('./data');

const RATES = ['1', '1.7', '2'];

// Pastki doimiy menyu
const BTN = {
  report: '📊 Hisobot',
  foiz: '💰 Foiz',
  chart: '👥 Dispetcherlar',
  year: '📅 Yillik',
  search: '🔍 Load qidirish',
  list: '🧾 Ro\'yxat tekshirish',
  issues: '🛠 Xatolar',
  refresh: '🔄 Yangilash',
  drivers: '🚚 My Drivers',
  payroll: '💵 Oylik hisoblash',
  settings: '⚙️ Sozlamalar',
};
const MAIN_MENU = {
  keyboard: [
    [{ text: BTN.drivers }, { text: BTN.payroll }],
    [{ text: BTN.report }, { text: BTN.foiz }],
    [{ text: BTN.chart }, { text: BTN.year }],
    [{ text: BTN.search }, { text: BTN.list }],
    [{ text: BTN.issues }, { text: BTN.refresh }],
    [{ text: BTN.settings }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

// Har bir amal uchun nima kerak: n = dispetcher, m = oy, r = foiz
const ACTIONS = {
  h: { title: '📊 Hisobot', need: ['n', 'm'] },
  f: { title: '💰 Foiz', need: ['n', 'm', 'r'] },
  g: { title: '👥 Dispetcherlar', need: ['m'] },
  y: { title: '📅 Yillik', need: ['n'] },
  x: { title: '🛠 Xatolar', need: ['m'] },
};

const HELP = [
  '<b>Gross Board bot</b>',
  '',
  'Pastdagi tugmalardan foydalaning:',
  `${BTN.drivers} — driverlaringiz: yuk, mil, RPM, hafta/oy, plan foizi`,
  `${BTN.payroll} — har bir driver va hammasi bo'yicha haftalik/oylik ulushingiz`,
  `${BTN.settings} — gross qaysi kun bo'yicha, hafta qaysi kundan`,
  `${BTN.report} — dispetcher hisoboti va haftalik grafik`,
  `${BTN.foiz} — 1% / 1.7% / 2% bo'yicha oylik ulush`,
  `${BTN.chart} — dispetcherlarni taqqoslash`,
  `${BTN.year} — oyma-oy gross`,
  `${BTN.search} — load raqami bo'yicha qidirish`,
  `${BTN.list} — load ro'yxatini jadval bilan solishtirish`,
  `${BTN.issues} — jadvaldagi xatolar`,
  '',
  'Qo\'lda faqat load raqamlarini yozasiz.',
].join('\n');

function allowed(userId) {
  const list = String(process.env.ALLOWED_USERS || '').split(/[,\s]+/).filter(Boolean);
  return list.includes(String(userId));
}

// callback_data: "a|<amal>|<ism>|<oy>|<foiz>" ("-" = hali tanlanmagan)
const cbData = (act, n, m, r) => `a|${act}|${n || '-'}|${m || '-'}|${r || '-'}`.slice(0, 64);

function rows3(buttons, per = 3) {
  const out = [];
  for (let i = 0; i < buttons.length; i += per) out.push(buttons.slice(i, i + per));
  return out;
}

// Keyingi kerakli tanlov uchun tugmalar; hammasi tanlangan bo'lsa null
function nextStep(rows, act, n, m, r) {
  const A = ACTIONS[act];
  const picked = [n && titleCase(n), m && (m === 'all' ? 'Butun yil' : MONTHS_UZ[m - 1]), r && r + '%'].filter(Boolean);
  const head = `<b>${A.title}</b>${picked.length ? ' · ' + picked.join(' · ') : ''}`;
  if (A.need.includes('n') && !n) {
    const names = R.dispatchers(rows);
    const kb = rows3(names.map((x) => ({ text: titleCase(x), callback_data: cbData(act, x, m, r) })));
    return { text: `${head}\n\nDispetcherni tanlang:`, keyboard: kb };
  }
  if (A.need.includes('m') && !m) {
    const months = R.monthsWithData(rows, A.need.includes('n') ? n : null);
    const kb = rows3(months.map((x) => ({ text: MONTHS_UZ[x - 1], callback_data: cbData(act, n, x, r) })));
    if (act === 'x') kb.push([{ text: 'Butun yil', callback_data: cbData(act, n, 'all', r) }]);
    if (A.need.includes('n')) kb.push([{ text: '⬅️ Dispetcherni o\'zgartirish', callback_data: cbData(act, null, null, r) }]);
    return { text: `${head}\n\nOyni tanlang:`, keyboard: kb };
  }
  if (A.need.includes('r') && !r) {
    const kb = [RATES.map((x) => ({ text: `${x}%`, callback_data: cbData(act, n, m, x) }))];
    kb.push([{ text: '⬅️ Oyni o\'zgartirish', callback_data: cbData(act, n, null, null) }]);
    return { text: `${head}\n\nFoizni tanlang:`, keyboard: kb };
  }
  return null;
}

// Natija ostidagi tezkor tugmalar
function afterButtons(rows, act, n, m, r) {
  const kb = [];
  const mm = m && m !== 'all' ? +m : null;
  if (mm && act !== 'y') {
    // Faqat ma'lumoti bor qo'shni oylarga o'tish
    const months = R.monthsWithData(rows, ACTIONS[act].need.includes('n') ? n : null);
    const prev = months.filter((x) => x < mm).pop();
    const next = months.find((x) => x > mm);
    const nav = [];
    if (prev) nav.push({ text: `◀️ ${MONTHS_UZ[prev - 1]}`, callback_data: cbData(act, n, prev, r) });
    if (next) nav.push({ text: `${MONTHS_UZ[next - 1]} ▶️`, callback_data: cbData(act, n, next, r) });
    if (nav.length) kb.push(nav);
  }
  if (act === 'f') kb.push(RATES.filter((x) => x !== r).map((x) => ({ text: `${x}% ga o'tish`, callback_data: cbData('f', n, m, x) })));
  if (act === 'h') kb.push([{ text: '💰 Shu oy foizi', callback_data: cbData('f', n, m, null) }, { text: '📅 Yillik', callback_data: cbData('y', n, null, null) }]);
  if (act === 'y') kb.push([{ text: '📊 Oylik hisobot', callback_data: cbData('h', n, null, null) }]);
  if (act === 'g') kb.push([{ text: '📊 Dispetcher hisoboti', callback_data: cbData('h', null, m, null) }]);
  return kb.length ? kb : null;
}

function runAction(rows, act, n, m, r) {
  const opts = { name: n, month: m === 'all' ? null : m };
  if (act === 'h') return R.report(rows, [], opts);
  if (act === 'f') return R.commission(rows, r, +m, n);
  if (act === 'g') return R.compareDispatchers(rows, [], opts);
  if (act === 'y') return R.yearly(rows, [], opts);
  if (act === 'x') return R.issues(rows, [], opts);
  return { text: 'Noma\'lum amal' };
}

async function respond(tg, chatId, out) {
  const markup = out.keyboard ? { reply_markup: { inline_keyboard: out.keyboard } } : {};
  if (out.png) {
    // Rasm izohi 1024 belgigacha; uzun matn alohida yuboriladi
    if (out.text && out.text.length <= 1000) return tg.sendPhoto(chatId, out.png, out.text, markup);
    await tg.sendPhoto(chatId, out.png);
  }
  if (out.text) await tg.sendText(chatId, out.text, markup);
}

// ================= My Drivers / Oylik hisoblash / Sozlamalar =================
const PAGE = 24;
const back = (text, data) => ({ text, callback_data: data.slice(0, 64) });
const curYm = () => { const t = D.today(); return `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, '0')}`; };
const ymShift = (ym, k) => { let y = +ym.slice(0, 4), m = +ym.slice(4) + k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return `${y}${String(m).padStart(2, '0')}`; };
const curWeek = (u) => D.ymd(D.weekStartOf(D.today(), u.weekStart));
const wkShift = (w, k) => D.ymd(new Date(D.fromYmd(w).getTime() + k * 7 * 86400000));
const ymOfWeek = (w) => { const e = D.weekEnd(D.fromYmd(w)); return `${e.getUTCFullYear()}${String(e.getUTCMonth() + 1).padStart(2, '0')}`; };
const storeWarn = () => (store.persistent() ? '' : '\n\n⚠️ <i>Doimiy saqlash ulanmagan (Upstash Redis). Ro\'yxat va sozlamalar bot qayta ishga tushganda yo\'qolishi mumkin.</i>');

function myDriversMenu(u) {
  const kb = rows3(u.drivers.map((d) => ({ text: d.unit ? `${d.unitRaw || d.unit} · ${titleCase(d.nameRaw || d.name).split(' ')[0]}` : titleCase(d.nameRaw || d.name), callback_data: `dv|${d.key}|w|cur`.slice(0, 64) })), 2);
  kb.push([back('➕ Driver qo\'shish / o\'chirish', 'mdl|0')]);
  if (u.drivers.length) kb.push([back('💵 Hammasi: shu hafta', 'pw|cur'), back('💵 Hammasi: shu oy', 'pm|cur')]);
  const text = u.drivers.length
    ? `🚚 <b>My Drivers (${u.drivers.length})</b>\n<i>${D.settingsLine(u)}</i>\n\nDriverni tanlang:`
    : '🚚 <b>My Drivers</b>\n\nHali driver qo\'shilmagan. Pastdagi tugmani bosing va jadvaldagi ro\'yxatdan tanlang.';
  return { text: text + storeWarn(), keyboard: kb };
}

function pickList(rows, u, page) {
  const all = D.candidates(rows);
  const mine = new Set(u.drivers.map((d) => d.key));
  // Jadvalda endi topilmaydigan (masalan, eski Truck # bilan qo'shilgan) driverlar ham ko'rinsin — o'chirish uchun
  const known = new Set(all.map((c) => c.key));
  for (const d of u.drivers) if (!known.has(d.key)) all.unshift({ ...d, stale: true });
  const pages = Math.max(1, Math.ceil(all.length / PAGE));
  page = Math.min(Math.max(0, page), pages - 1);
  const slice = all.slice(page * PAGE, page * PAGE + PAGE);
  const kb = rows3(slice.map((c) => ({
    text: `${c.stale ? '🗑 ' : mine.has(c.key) ? '✅ ' : ''}${c.unit ? (c.unitRaw || c.unit) + ' · ' : ''}${titleCase(c.nameRaw || c.name)}`.slice(0, 40),
    callback_data: `mdt|${c.key}|${page}`.slice(0, 64),
  })), 2);
  const nav = [];
  if (page > 0) nav.push(back('◀️', `mdl|${page - 1}`));
  if (page < pages - 1) nav.push(back('▶️', `mdl|${page + 1}`));
  if (nav.length) kb.push(nav);
  kb.push([back('✔️ Tayyor', 'md')]);
  return {
    text: `➕ <b>Driver qo'shish</b> (unit · ism, jadvaldan)\nBosing — qo'shiladi ✅, yana bosing — o'chiriladi.${all.some((c) => c.stale) ? '\n🗑 — jadvalda topilmaydigan eski yozuv, bosib o\'chiring.' : ''}\nTanlangan: ${u.drivers.length}${pages > 1 ? ` · sahifa ${page + 1}/${pages}` : ''}`,
    keyboard: kb,
  };
}

function settingsView(u) {
  const bk = D.isBooked(u);
  const mark = (on, t) => (on ? '✅ ' : '▫️ ') + t;
  return {
    text: `⚙️ <b>Sozlamalar</b>\n\n<b>Gross qaysi sana bo'yicha hisoblanadi:</b> ${bk ? 'Booked date' : 'Delivered date'}\n`
      + `${bk ? 'Yuk qaysi haftada book qilingan bo\'lsa, o\'sha haftaga kiradi (yetkazilmagan bo\'lsa ham).' : 'Yuk qaysi haftada yetkazilsa, o\'sha haftaga kiradi. Hali yetkazilmagani keyingi haftaga o\'tadi.'}\n\n`
      + `<b>Hafta:</b> ${u.weekStart === 0 ? 'Sunday – Saturday' : 'Monday – Sunday'}\n\nTanlash uchun bosing:` + storeWarn(),
    keyboard: [
      [back(mark(bk, 'Booked date'), 'st|g|booked'), back(mark(!bk, 'Delivered date'), 'st|g|delivered')],
      [back(mark(u.weekStart !== 0, 'Mon–Sun'), 'st|w|1'), back(mark(u.weekStart === 0, 'Sun–Sat'), 'st|w|0')],
    ],
  };
}

function driverView(rows, u, key, mode, val) {
  const drv = u.drivers.find((d) => d.key === key);
  if (!drv) return myDriversMenu(u);
  if (mode === 'm') {
    const ym = val === 'cur' ? curYm() : val;
    const out = D.driverMonthView(rows, drv, +ym.slice(0, 4), +ym.slice(4), u);
    out.keyboard = [
      [back('◀️ Oldingi oy', `dv|${key}|m|${ymShift(ym, -1)}`), back('Keyingi oy ▶️', `dv|${key}|m|${ymShift(ym, 1)}`)],
      [back('📅 Shu hafta', `dv|${key}|w|cur`), back('⬅️ My Drivers', 'md')],
    ];
    return out;
  }
  const w = val === 'cur' ? curWeek(u) : D.ymd(D.weekStartOf(D.fromYmd(val), u.weekStart));
  const out = D.driverWeekView(rows, drv, D.fromYmd(w), u);
  out.keyboard = [
    [back('◀️ Oldingi hafta', `dv|${key}|w|${wkShift(w, -1)}`), back('Keyingi hafta ▶️', `dv|${key}|w|${wkShift(w, 1)}`)],
    [back('📆 Oy bo\'yicha', `dv|${key}|m|${ymOfWeek(w)}`), back('⬅️ My Drivers', 'md')],
  ];
  return out;
}

function payrollView(rows, u, kind, val) {
  if (!u.drivers.length) return { text: '💵 Avval 🚚 My Drivers bo\'limida driverlaringizni qo\'shing.', keyboard: [[back('➕ Driver qo\'shish', 'mdl|0')]] };
  if (kind === 'pm') {
    const ym = val === 'cur' ? curYm() : val;
    const out = D.payrollMonth(rows, u.drivers, +ym.slice(0, 4), +ym.slice(4), u);
    out.keyboard = [
      [back('◀️ Oldingi oy', `pm|${ymShift(ym, -1)}`), back('Keyingi oy ▶️', `pm|${ymShift(ym, 1)}`)],
      [back('📅 Haftalik', 'pw|cur')],
    ];
    return out;
  }
  const w = val === 'cur' ? curWeek(u) : D.ymd(D.weekStartOf(D.fromYmd(val), u.weekStart));
  const out = D.payrollWeek(rows, u.drivers, D.fromYmd(w), u);
  out.keyboard = [
    [back('◀️ Oldingi hafta', `pw|${wkShift(w, -1)}`), back('Keyingi hafta ▶️', `pw|${wkShift(w, 1)}`)],
    [back('📆 Oylik', `pm|${ymOfWeek(w)}`)],
  ];
  return out;
}

// Matnli natija tugma bosilgan xabarning o'rnida yangilanadi; rasmli natija yangi xabar bo'ladi
async function show(tg, chatId, cq, out) {
  if (!out.png && cq && cq.message && cq.message.text) {
    const res = await tg.call('editMessageText', {
      chat_id: chatId, message_id: cq.message.message_id, text: out.text, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: { inline_keyboard: out.keyboard || [] },
    });
    if (res.ok || /not modified/i.test(res.description || '')) return;
  }
  return respond(tg, chatId, out);
}

// true qaytarsa — callback shu yerda ishlandi
async function handleMyCallback(cq, chatId, { tg, loadRows }) {
  const [kind, a, b, c] = String(cq.data || '').split('|');
  if (!['md', 'mdl', 'mdt', 'dv', 'pw', 'pm', 'st'].includes(kind)) return false;
  const uid = cq.from.id;
  const u = await store.getUser(uid);
  if (kind === 'st') {
    if (a === 'g') u.grossBy = b === 'booked' || b === 'delivered' ? b : (D.isBooked(u) ? 'delivered' : 'booked');
    if (a === 'w') u.weekStart = b === '0' ? 0 : b === '1' ? 1 : (u.weekStart === 0 ? 1 : 0);
    if (a) await store.saveUser(uid, u);
    await show(tg, chatId, cq, settingsView(u));
    return true;
  }
  const rows = await loadRows();
  if (kind === 'md') await show(tg, chatId, cq, myDriversMenu(u));
  else if (kind === 'mdl') await show(tg, chatId, cq, pickList(rows, u, +a || 0));
  else if (kind === 'mdt') {
    const i = u.drivers.findIndex((d) => d.key === a);
    if (i >= 0) u.drivers.splice(i, 1);
    else {
      const cnd = D.candidates(rows).find((x) => x.key === a);
      if (cnd) u.drivers.push({ key: cnd.key, unit: cnd.unit, unitRaw: cnd.unitRaw, name: cnd.name, nameRaw: cnd.nameRaw });
    }
    u.drivers.sort((x, y) => (x.unit || x.name).localeCompare(y.unit || y.name, 'en', { numeric: true }));
    await store.saveUser(uid, u);
    await show(tg, chatId, cq, pickList(rows, u, +b || 0));
  } else if (kind === 'dv') {
    if (b === 'm') await tg.call('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
    await show(tg, chatId, cq, driverView(rows, u, a, b, c));
  } else {
    if (kind === 'pm') await tg.call('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
    await show(tg, chatId, cq, payrollView(rows, u, kind, a));
  }
  return true;
}

async function handleCallback(cq, { tg, loadRows }) {
  const chatId = cq.message && cq.message.chat.id;
  const msgId = cq.message && cq.message.message_id;
  await tg.call('answerCallbackQuery', { callback_query_id: cq.id });
  if (!allowed(cq.from.id) || !chatId) return;
  if (await handleMyCallback(cq, chatId, { tg, loadRows })) return;

  let [kind, act, n, m, r] = String(cq.data || '').split('|');
  if (kind === 'f') { // eski formatdagi tugmalar: f|foiz|oy|ism
    [act, r, m, n] = ['f', act, n, m];
  } else if (kind !== 'a' || !ACTIONS[act]) return;
  n = n && n !== '-' ? n : null;
  m = m && m !== '-' ? (m === 'all' ? 'all' : +m) : null;
  r = r && r !== '-' ? r : null;

  const rows = await loadRows();
  const step = nextStep(rows, act, n, m, r);
  if (step) {
    // Tanlov xabarini joyida yangilaymiz; bo'lmasa yangi xabar
    const res = msgId && cq.message.text
      ? await tg.call('editMessageText', { chat_id: chatId, message_id: msgId, text: step.text, parse_mode: 'HTML', reply_markup: { inline_keyboard: step.keyboard } })
      : { ok: false };
    if (!res.ok) await tg.sendText(chatId, step.text, { reply_markup: { inline_keyboard: step.keyboard } });
    return;
  }
  // Hammasi tanlangan: tanlov xabarini yopib, natijani yuboramiz
  if (msgId && cq.message.text) {
    await tg.call('editMessageReplyMarkup', { chat_id: chatId, message_id: msgId, reply_markup: { inline_keyboard: [] } });
  }
  await tg.call('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
  const out = runAction(rows, act, n, m, r);
  const after = afterButtons(rows, act, n, m, r);
  if (after) out.keyboard = after;
  await respond(tg, chatId, out);
}

async function startAction(tg, chatId, loadRows, act) {
  const rows = await loadRows();
  const step = nextStep(rows, act, null, null, null);
  if (step) return tg.sendText(chatId, step.text, { reply_markup: { inline_keyboard: step.keyboard } });
  return respond(tg, chatId, runAction(rows, act));
}

async function handleUpdate(update, { tg, loadRows }) {
  if (update.callback_query) {
    try { return await handleCallback(update.callback_query, { tg, loadRows }); } catch (e) {
      console.error(e);
      const chatId = update.callback_query.message && update.callback_query.message.chat.id;
      if (chatId) return tg.sendText(chatId, '⚠️ Xato: ' + String(e.message || e).replace(/</g, '&lt;'));
      return;
    }
  }

  const msg = update.message || update.edited_message;
  if (!msg || !msg.text) return;
  const chatId = msg.chat.id;
  if (!allowed(msg.from.id)) {
    await tg.sendText(chatId, `⛔ Ruxsat yo'q.\nSizning Telegram ID: <code>${msg.from.id}</code>\nUni Vercel'dagi ALLOWED_USERS sozlamasiga qo'shing.`);
    return;
  }

  const text = msg.text.trim();
  const [first, ...args] = text.split(/\s+/);
  const cmd = first.startsWith('/') ? first.slice(1).split('@')[0].toLowerCase() : null;
  const menu = { reply_markup: MAIN_MENU };

  try {
    if (cmd === 'start' || cmd === 'help' || cmd === 'yordam' || cmd === 'menu') return tg.sendText(chatId, HELP, menu);

    // Pastki menyu tugmalari
    if (text === BTN.report) return startAction(tg, chatId, loadRows, 'h');
    if (text === BTN.foiz) return startAction(tg, chatId, loadRows, 'f');
    if (text === BTN.chart) return startAction(tg, chatId, loadRows, 'g');
    if (text === BTN.year) return startAction(tg, chatId, loadRows, 'y');
    if (text === BTN.issues) return startAction(tg, chatId, loadRows, 'x');
    if (text === BTN.drivers || text === BTN.payroll || text === BTN.settings) {
      const u = await store.getUser(msg.from.id);
      if (text === BTN.settings) return show(tg, chatId, null, settingsView(u));
      const rows = await loadRows();
      if (text === BTN.drivers) return show(tg, chatId, null, myDriversMenu(u));
      return show(tg, chatId, null, payrollView(rows, u, 'pw', 'cur'));
    }
    if (text === BTN.search) return tg.sendText(chatId, '🔍 Load raqamini yozing (masalan <code>1955571</code>).');
    if (text === BTN.list) return tg.sendText(chatId, '🧾 Load raqamlarini yuboring — har birini yangi qatorda.\nDispetcher va oyni bot o\'zi aniqlaydi.');
    if (text === BTN.refresh || cmd === 'yangila') {
      await loadRows({ force: true });
      return tg.sendText(chatId, '✅ Jadval qaytadan o\'qildi.', menu);
    }

    await tg.call('sendChatAction', { chat_id: chatId, action: 'typing' });
    const rows = await loadRows();

    // Eski / buyruqlar ham ishlayveradi
    if (cmd === 'hisobot') return respond(tg, chatId, R.report(rows, args));
    if (cmd === 'foiz') return respond(tg, chatId, R.commissionPrompt(rows, args));
    if (cmd === 'grafik') return respond(tg, chatId, R.compareDispatchers(rows, args));
    if (cmd === 'yil') return respond(tg, chatId, R.yearly(rows, args));
    if (cmd === 'xatolar') return respond(tg, chatId, R.issues(rows, args));
    if (cmd) return tg.sendText(chatId, 'Pastdagi tugmalardan foydalaning.', menu);

    // Oddiy matn: load raqami(lari)
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    const loadLike = tokens.filter((t) => /\d/.test(t) && t.replace(/[#\-]/g, '').length >= 3);
    if (loadLike.length >= 2) return respond(tg, chatId, R.compareList(rows, tokens));
    if (loadLike.length === 1) return respond(tg, chatId, R.findLoad(rows, loadLike[0]));
    return tg.sendText(chatId, HELP, menu);
  } catch (e) {
    console.error(e);
    return tg.sendText(chatId, '⚠️ Xato: ' + String(e.message || e).replace(/</g, '&lt;'));
  }
}

module.exports = { handleUpdate, HELP };

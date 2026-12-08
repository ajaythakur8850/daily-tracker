/**
 * Apps Winter EOSS Tracker – Jharkhand : Google Apps Script backend
 * (separate from the Leave Planner: own sheet, own logins, own PINs)
 *
 * setup() – run once: creates the tabs and copies the staff list (E-Code, name, role, store)
 *           from the Leave Planner sheet ONE TIME, every person with first PIN 1234.
 *           Running it again only adds people who are missing; existing PINs are kept.
 */
function setup() {
  var ss = openSheet_();
  Object.keys(SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@');
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  ['Sheet1'].forEach(function (n) { var s = ss.getSheetByName(n); if (s && ss.getSheets().length > 1 && s.getLastRow() === 0) ss.deleteSheet(s); });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  var db = sheetDb(), core = LeaveCore.create(db, makeEnv()), have = {}, added = 0;
  db.all('Users').forEach(function (u) { have[String(u.emp).toUpperCase()] = 1; });
  var src = SpreadsheetApp.openById(STAFF_SOURCE_SHEET_ID).getSheetByName('Users').getDataRange().getValues();
  var h = src[0];
  src.slice(1).forEach(function (r) {
    var o = {}; h.forEach(function (k, j) { o[k] = r[j] == null ? '' : String(r[j]); });
    var emp = String(o.emp).trim().toUpperCase();
    if (!emp || have[emp]) return;
    db.insert('Users', { emp: emp, name: o.name, role: o.role, store: o.store, dept: o.dept || '',
      pinHash: core.hashPin(emp, FIRST_PIN), mustChange: 'Y', active: o.active || 'Y' });
    have[emp] = 1; added++;
  });
  Logger.log('EOSS setup done. Users added with first PIN ' + FIRST_PIN + ': ' + added);
}

var SHEET_ID              = '';       // the "EOSS Tracker" Google Sheet
var STAFF_SOURCE_SHEET_ID = '1-i2ZS1lPp7xNFx0WOCfqbtMCjs2zb0Nv2vmPyYuNcO8';   // read once by setup() for names/E-Codes only
var FIRST_PIN             = '1234';
var TIMEZONE              = 'Asia/Kolkata';
var EOSS_KEY              = '';       // unlocks stock.enc on the EOSS page; given only to signed-in users

var SHEETS = {
  Users:        ['emp', 'name', 'role', 'store', 'pinHash', 'mustChange', 'active', 'dept'],
  EOSS_Sales:   ['key', 'date', 'store', 'at', 'by', 'val', 'arts', 'names'],
  EOSS_Uploads: ['at', 'by', 'file', 'dates', 'stores', 'lines', 'matched', 'qty'],
  ZS_Sales:     ['key', 'date', 'store', 'at', 'by', 'arts', 'vals'],
  ECOM_Uploads: ['key', 'date', 'time', 'fileDate', 'at', 'by', 'file', 'data'],
  LiveSale: ['key', 'date', 'time', 'at', 'data']
};

var openSheet_ = function () { return SpreadsheetApp.openById(SHEET_ID); };

var makeEnv = function () {
  return {
    secret: (PropertiesService.getScriptProperties().getProperty('SECRET') || 'run-setup') + '|eoss',
    today: function () { return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd'); },
    now: function () { return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm'); }
  };
};

var sheetDb = function () {
  var ss = openSheet_(), cache = {};
  function fmt(v) { if (v instanceof Date) return Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd'); return v == null ? '' : String(v); }
  function read(t) {
    if (cache[t]) return cache[t];
    var vals = ss.getSheetByName(t).getDataRange().getValues(), head = vals[0];
    var rows = vals.slice(1).map(function (r, i) { var o = { _row: i + 2 }; head.forEach(function (k, j) { o[k] = fmt(r[j]); }); return o; })
      .filter(function (o) { return head.some(function (k) { return o[k] !== ''; }); });
    return (cache[t] = rows);
  }
  return {
    all: function (t) { return read(t).map(function (r) { return Object.assign({}, r); }); },
    insert: function (t, obj) {
      var sh = ss.getSheetByName(t), head = SHEETS[t], r = sh.getLastRow() + 1;
      if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
      sh.getRange(r, 1, 1, head.length).setNumberFormat('@').setValues([head.map(function (k) { return obj[k] == null ? '' : String(obj[k]); })]);
      delete cache[t];
    },
    update: function (t, key, val, patch) {
      var head = SHEETS[t], row = read(t).filter(function (r) { return String(r[key]).toUpperCase() === String(val).toUpperCase(); })[0];
      if (!row) throw new Error('Record not found');
      ss.getSheetByName(t).getRange(row._row, 1, 1, head.length).setValues([head.map(function (k) { return patch.hasOwnProperty(k) ? String(patch[k]) : row[k]; })]);
      delete cache[t];
    }
  };
};

function ecomSave_(db, sn, at, by) {
  var rec = { key: sn.date + '|' + sn.time, date: sn.date, time: sn.time, fileDate: sn.fileDate || '', at: at, by: by,
    file: String(sn.file || '').slice(0, 120),
    data: JSON.stringify({ st: sn.st || {}, names: sn.names || {}, tot: sn.tot || null, zone: sn.zone || null, india: sn.india || null, zname: sn.zname || '' }) };
  var ex = db.all('ECOM_Uploads').some(function (r) { return r.key === rec.key; });
  if (ex) db.update('ECOM_Uploads', 'key', rec.key, rec); else db.insert('ECOM_Uploads', rec);
}
function ecomList_(db) {
  var L = [];
  db.all('ECOM_Uploads').forEach(function (r) {
    try { var o = JSON.parse(r.data || '{}'); o.date = String(r.date); o.time = String(r.time); o.fileDate = String(r.fileDate || ''); o.at = String(r.at); o.by = String(r.by); o.file = String(r.file || ''); L.push(o); } catch (e) {}
  });
  L.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  var ds = []; L.forEach(function (x) { if (ds.indexOf(x.date) < 0) ds.push(x.date); });
  var keep = ds.slice(-7);
  return L.filter(function (x) { return keep.indexOf(x.date) >= 0; });
}
function liveSave_(db, sn, at) {
  // one row per sale date: each pull overwrites that day's row with the latest figures
  var rec = { key: sn.date, date: sn.date, time: sn.time, at: at, data: JSON.stringify(sn) };
  var ex = db.all('LiveSale').some(function (r) { return r.key === rec.key; });
  if (ex) db.update('LiveSale', 'key', rec.key, rec); else db.insert('LiveSale', rec);
  // tidy: blank out older per-pull rows for this date, and rows older than the latest 7 dates
  var rows = db.all('LiveSale'), ds = [];
  rows.forEach(function (r) { if (ds.indexOf(String(r.date)) < 0) ds.push(String(r.date)); });
  ds.sort(); var keep = ds.slice(-7), sh = null;
  rows.forEach(function (r) {
    var d = String(r.date);
    if ((d === sn.date && r.key !== rec.key) || keep.indexOf(d) < 0) {
      sh = sh || openSheet_().getSheetByName('LiveSale');
      sh.getRange(r._row, 1, 1, SHEETS.LiveSale.length).clearContent();
    }
  });
}
// Live Sale: AM and SM get all stores; ASM and DM get only their own store.
// Returns the latest day's snapshot, with the previous days (up to 7 dates in all) under .days
function liveScope_(o, u) {
  var role = String(u.role || '').toUpperCase();
  if (role === 'ASM' || role === 'DM') {
    var s = String(u.store || '').toUpperCase(), st = {}, nm = {};
    if (o.st && o.st[s]) { st[s] = o.st[s]; nm[s] = (o.names || {})[s] || ''; }
    o.st = st; o.names = nm; o.region = st[s] ? st[s].dv : null; o.scoped = s;
    if (o.tga) { var tg = {}, tn = {}; if (o.tga[s]) { tg[s] = o.tga[s]; tn[s] = (o.tnames || {})[s] || ''; } o.tga = tg; o.tnames = tn; }
  }
  return o;
}
function liveFor_(db, u) {
  var rows = db.all('LiveSale'); if (!rows.length) return null;
  rows.sort(function (a, b) { return (String(a.date) + String(a.time)).localeCompare(String(b.date) + String(b.time)); });
  var byDate = {}, ds = [];
  rows.forEach(function (r) { var d = String(r.date); if (!byDate[d]) ds.push(d); byDate[d] = r; });
  ds = ds.slice(-7);
  var out = null, days = {};
  for (var k = ds.length - 1; k >= 0; k--) {
    var o; try { o = JSON.parse(byDate[ds[k]].data); } catch (e) { continue; }
    o = liveScope_(o, u);
    if (!out) out = o; else days[ds[k]] = o;
  }
  if (out) out.days = days;
  return out;
}
// Apps SSR (store x MC sale, TY vs LY) – one JSON per sale date, split across rows of the LiveSSR tab (cell limit), latest 7 dates kept
function ssrSheet_() {
  var ss = openSheet_(), sh = ss.getSheetByName('LiveSSR');
  if (!sh) { sh = ss.insertSheet('LiveSSR'); sh.getRange(1, 1, 1, 3).setValues([['date', 'part', 'data']]).setFontWeight('bold'); }
  return sh;
}
function ssrDate_(v) { return v instanceof Date ? Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd') : String(v); }
function ssrSave_(date, obj) {
  var sh = ssrSheet_(), js = JSON.stringify(obj), parts = [], i;
  for (i = 0; i < js.length; i += 45000) parts.push(js.slice(i, i + 45000));
  var vals = sh.getDataRange().getValues(), rows = [], dates = [];
  for (i = 1; i < vals.length; i++) {
    var d = ssrDate_(vals[i][0]);
    if (d && d !== date) { rows.push([d, String(vals[i][1]), String(vals[i][2])]); if (dates.indexOf(d) < 0) dates.push(d); }
  }
  parts.forEach(function (p, k) { rows.push([date, String(k), p]); });
  dates.push(date); dates.sort(); var keep = dates.slice(-7);
  rows = rows.filter(function (r) { return keep.indexOf(r[0]) >= 0; });
  sh.clearContents();
  var out = [['date', 'part', 'data']].concat(rows);
  sh.getRange(1, 1, out.length, 3).setNumberFormat('@').setValues(out);
}
function ssrLoad_(date) {
  var vals = ssrSheet_().getDataRange().getValues(), parts = [];
  for (var i = 1; i < vals.length; i++) if (ssrDate_(vals[i][0]) === date) parts.push([+vals[i][1], String(vals[i][2])]);
  if (!parts.length) return null;
  parts.sort(function (a, b) { return a[0] - b[0]; });
  try { return JSON.parse(parts.map(function (p) { return p[1]; }).join('')); } catch (e) { return null; }
}
// Apps SSR - MTD (store x MC, month to date, TY vs LY). Base = month-to-date total through `through`;
// `last` = the most recent full day pulled in the morning (re-pulled each morning run, so it is replaced, not added twice).
// Only past days (date < today) are folded in – today's real-time sale never goes into MTD.
function mtdSheet_() {
  var ss = openSheet_(), sh = ss.getSheetByName('LiveSSR_MTD');
  if (!sh) { sh = ss.insertSheet('LiveSSR_MTD'); sh.getRange(1, 1, 1, 3).setValues([['kind', 'part', 'data']]).setFontWeight('bold'); }
  return sh;
}
function mtdLoad_() {
  var vals = mtdSheet_().getDataRange().getValues(), P = {};
  for (var i = 1; i < vals.length; i++) { var k = String(vals[i][0]); if (!k) continue; (P[k] = P[k] || []).push([+vals[i][1], String(vals[i][2])]); }
  var o = {};
  Object.keys(P).forEach(function (k) { P[k].sort(function (a, b) { return a[0] - b[0]; }); try { o[k] = JSON.parse(P[k].map(function (p) { return p[1]; }).join('')); } catch (e) {} });
  return o;
}
function mtdSave_(o) {
  var rows = [['kind', 'part', 'data']];
  ['base', 'last'].forEach(function (k) {
    if (!o[k]) return; var js = JSON.stringify(o[k]);
    for (var i = 0, n = 0; i < js.length; i += 45000, n++) rows.push([k, String(n), js.slice(i, i + 45000)]);
  });
  var sh = mtdSheet_(); sh.clearContents();
  sh.getRange(1, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
}
function mtdNext_(d) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); }
// add a day's SSR ({stores,mcs,rows}) into a base ({stores:{code:name}, mcs:{code:[div,name,type]}, v:{'store|mc':[q,v,lq,lv]}})
function mtdAdd_(b, s) {
  if (!s || !s.rows) return;
  (s.stores || []).forEach(function (x) { b.stores[x[0]] = x[1]; });
  (s.mcs || []).forEach(function (m) { var p = b.mcs[m[0]]; b.mcs[m[0]] = [m[1], m[2], p ? p[2] : '']; });
  s.rows.forEach(function (r) {
    var st = s.stores[r[0]], mc = s.mcs[r[1]]; if (!st || !mc) return;
    var k = st[0] + '|' + mc[0], a = b.v[k] || (b.v[k] = [0, 0, 0, 0]);
    a[0] += +r[2] || 0; a[1] += +r[3] || 0; a[2] += +r[4] || 0; a[3] += +r[5] || 0;
  });
}
function mtdFold_(date, ssr, today) {
  if (!ssr || !(date < today)) return '';
  var o = mtdLoad_(), b = o.base;
  if (!b) return '';
  if (date.slice(0, 7) > b.month) { b = o.base = { month: date.slice(0, 7), through: date.slice(0, 8) + '00', stores: {}, mcs: {}, v: {} }; o.last = null; }
  if (date.slice(0, 7) !== b.month) return '';
  if (o.last && o.last.date === date) { o.last = { date: date, ssr: ssr }; mtdSave_(o); return 'replaced ' + date; }
  var end = o.last ? o.last.date : b.through;
  if (date <= end) return '';
  if (o.last) { mtdAdd_(b, o.last.ssr); b.through = o.last.date; }
  // a missed morning: fill the gap with that day's latest stored pull, if still kept
  for (var d = mtdNext_(b.through); d < date; d = mtdNext_(d)) { var g = ssrLoad_(d); if (g) mtdAdd_(b, g); b.through = d; }
  o.last = { date: date, ssr: ssr };
  mtdSave_(o);
  return 'added ' + date;
}
function mtdView_() {
  var o = mtdLoad_(), b = o.base; if (!b) return null;
  var m = { month: b.month, from: b.month + '-01', through: b.through, src: b.src || '', stores: {}, mcs: {}, v: {} };
  Object.keys(b.stores).forEach(function (k) { m.stores[k] = b.stores[k]; });
  Object.keys(b.mcs).forEach(function (k) { m.mcs[k] = b.mcs[k].slice(); });
  Object.keys(b.v).forEach(function (k) { m.v[k] = b.v[k].slice(); });
  if (o.last) { mtdAdd_(m, o.last.ssr); m.through = o.last.date; }
  var sl = Object.keys(m.stores).sort(), ml = Object.keys(m.mcs).sort(), si = {}, mi = {};
  sl.forEach(function (k, i) { si[k] = i; }); ml.forEach(function (k, i) { mi[k] = i; });
  var rows = [];
  Object.keys(m.v).forEach(function (k) { var p = k.split('|'), a = m.v[k]; if (!(p[0] in si) || !(p[1] in mi)) return; rows.push([si[p[0]], mi[p[1]], a[0], Math.round(a[1]), a[2], Math.round(a[3])]); });
  return { mtd: true, month: m.month, from: m.from, through: m.through, src: m.src,
    stores: sl.map(function (k) { return [k, m.stores[k]]; }),
    mcs: ml.map(function (k) { return [k, m.mcs[k][0], m.mcs[k][1], m.mcs[k][2]]; }), rows: rows };
}
// CTU (Cash Till Utilization) – one row per date with that day's store × hour grid (JSON); only the latest 7 dates are kept
function ctuSheet_() {
  var ss = openSheet_(), sh = ss.getSheetByName('CTU_Data');
  if (!sh) { sh = ss.insertSheet('CTU_Data'); sh.getRange(1, 1, 1, 4).setValues([['date', 'json', 'at', 'by']]).setFontWeight('bold'); }
  return sh;
}
function ctuDays_() {
  var v = ctuSheet_().getDataRange().getValues(), o = [];
  for (var i = 1; i < v.length; i++) { if (!v[i][0]) continue; try { var d = JSON.parse(String(v[i][1])); d.date = ssrDate_(v[i][0]); d.at = String(v[i][2]); d.by = String(v[i][3]); o.push(d); } catch (e) {} }
  return o;
}
function ctuSave_(day, at, by) {
  var d = String(day.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('CTU date missing');
  var st = (day.stores || []).filter(function (r) { return r && /^HJ\d+$/.test(String(r[0])); }).slice(0, 60).map(function (r) {
    return [String(r[0]), String(r[1] || '').slice(0, 60), (r[2] || []).slice(0, 13).map(function (c) { return c && c.length === 2 ? [Math.max(0, +c[0] || 0), Math.max(0, +c[1] || 0)] : null; }), r[3] == null ? null : +r[3]];
  });
  if (!st.length) throw new Error('No CTU store rows');
  var rec = JSON.stringify({ thru: String(day.thru || '').slice(0, 12), src: String(day.src || '').slice(0, 120), stores: st });
  var sh = ctuSheet_(), v = sh.getDataRange().getValues(), row = 0;
  for (var i = 1; i < v.length; i++) if (ssrDate_(v[i][0]) === d) row = i + 1;
  if (!row) row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 4).setNumberFormat('@').setValues([[d, rec, at, by]]);
  // keep the latest 7 dates
  v = sh.getDataRange().getValues();
  var ds = []; for (var j = 1; j < v.length; j++) if (v[j][0]) ds.push([ssrDate_(v[j][0]), j + 1]);
  ds.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
  ds.slice(0, Math.max(0, ds.length - 7)).map(function (x) { return x[1]; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  return { date: d, stores: st.length };
}
// NPS (daily store-wise survey counts) uploaded from the NPS query-results Excel – one row per date|store, re-upload replaces it
function npsSheet_() {
  var ss = openSheet_(), sh = ss.getSheetByName('NPS_Data');
  if (!sh) { sh = ss.insertSheet('NPS_Data'); sh.getRange(1, 1, 1, 9).setValues([['key', 'date', 'store', 'name', 'vl', 'l', 'u', 'at', 'by']]).setFontWeight('bold'); }
  return sh;
}
function npsRows_() {
  var v = npsSheet_().getDataRange().getValues(), o = [];
  for (var i = 1; i < v.length; i++) { if (!v[i][0]) continue; o.push([String(v[i][2]), ssrDate_(v[i][1]), +v[i][4] || 0, +v[i][5] || 0, +v[i][6] || 0, String(v[i][3]), String(v[i][7]), String(v[i][8])]); }
  return o;
}
function npsSave_(rows, at, by) {
  var sh = npsSheet_(), v = sh.getDataRange().getValues(), idx = {}, n = 0;
  for (var i = 1; i < v.length; i++) idx[String(v[i][0])] = i + 1;
  rows.forEach(function (r) {
    var st = String(r.store || '').toUpperCase().slice(0, 8), d = String(r.date || '');
    if (!/^HJ\d+$/.test(st) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    var rec = [d + '|' + st, d, st, String(r.name || '').slice(0, 60), +r.vl || 0, +r.l || 0, +r.u || 0, at, by], row = idx[rec[0]];
    if (!row) { row = sh.getLastRow() + 1; idx[rec[0]] = row; }
    sh.getRange(row, 1, 1, 9).setNumberFormat('@').setValues([rec.map(String)]);
    n++;
  });
  return n;
}
// Team PINs (AM only): list the team and reset a person's PIN back to 1234.
// After a reset the person must set a new PIN at the next sign-in, and their old sign-ins stop working.
function teamPin_(db, core, req) {
  var up = function (s) { return String(s == null ? '' : s).trim().toUpperCase(); };
  var me = core.handle({ action: 'me', token: req.token }).user;
  if (up(me.role) !== 'AM') throw new Error('Only AM can reset team PINs.');
  var team = db.all('Users').filter(function (x) { return up(x.role) !== 'AM'; });
  if (req.action === 'teamList') {
    return { team: team.map(function (x) {
      return { emp: up(x.emp), name: x.name, role: up(x.role), store: up(x.store), active: up(x.active || 'Y') === 'N' ? 'N' : 'Y', onDefault: up(x.mustChange) === 'Y' };
    }) };
  }
  var t = team.filter(function (x) { return up(x.emp) === up(req.emp); })[0];
  if (!t) throw new Error('E-Code ' + up(req.emp) + ' is not in your team.');
  db.update('Users', 'emp', t.emp, { pinHash: core.hashPin(up(t.emp), LeaveCore.DEFAULT_PIN), mustChange: 'Y' });
  return { emp: up(t.emp), name: t.name };
}
// LIVE_KEY is kept in Script Properties (not in this copy)
var handle_ = function (req) {
  var db = sheetDb(), env = makeEnv(), core = LeaveCore.create(db, env);
  if (req.action === 'login' || req.action === 'changePin') return core.handle(req);
  if (req.action === 'teamList' || req.action === 'teamResetPin') return teamPin_(db, core, req);
  if (req.action === 'eossLoad') {
    var u = core.handle({ action: 'me', token: req.token }).user, sales = {}, names = {};
    db.all('EOSS_Sales').forEach(function (r) {
      var a = {}, n = {};
      try { a = JSON.parse(r.arts || '{}'); } catch (e) {}
      try { n = JSON.parse(r.names || '{}'); } catch (e) {}
      sales[r.date] = sales[r.date] || {};
      sales[r.date][r.store] = { at: r.at, by: r.by, val: +r.val || 0, arts: a };
      Object.keys(n).forEach(function (k) { names[k] = n[k]; });
    });
    var zs = {};
    db.all('ZS_Sales').forEach(function (r) {
      var a = {}, v = {};
      try { a = JSON.parse(r.arts || '{}'); } catch (e) {}
      try { v = JSON.parse(r.vals || '{}'); } catch (e) {}
      zs[r.date] = zs[r.date] || {};
      zs[r.date][r.store] = { at: r.at, by: r.by, arts: a, val: v };
    });
    var ups = db.all('EOSS_Uploads').slice(-30).map(function (x) {
      return { at: x.at, by: x.by, file: x.file, dates: String(x.dates).split(',').filter(String),
               stores: +x.stores || 0, lines: +x.lines || 0, matched: +x.matched || 0, qty: +x.qty || 0 };
    });
    return { user: u, sales: sales, hourly: {}, uploads: ups, names: names, key: EOSS_KEY, zs: { sales: zs }, ecom: ecomList_(db), live: liveFor_(db, u) };
  }
  if (req.action === 'liveIngest') {
    var lk = PropertiesService.getScriptProperties().getProperty('LIVE_KEY');
    if (!lk || String(req.key || '') !== lk) throw new Error('Live sale feed not allowed');
    var ls = req.snap || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ls.date)) || !/^\d{2}:\d{2}$/.test(String(ls.time)) || !ls.st) throw new Error('Live sale data incomplete');
    var ssrRows = 0;
    var mtd = '';
    if (ls.ssr) {
      ssrSave_(ls.date, ls.ssr); ssrRows = (ls.ssr.rows || []).length;
      try { mtd = mtdFold_(ls.date, ls.ssr, env.today()); } catch (e) { mtd = 'err ' + e.message; }
      delete ls.ssr;
    }
    liveSave_(db, ls, env.now());
    return { ok: true, stores: Object.keys(ls.st).length, ssrRows: ssrRows, mtd: mtd };
  }
  if (req.action === 'liveSsrMtd') {
    core.handle({ action: 'me', token: req.token });
    return mtdView_();
  }
  if (req.action === 'ssrMtdBase') {
    var mk = PropertiesService.getScriptProperties().getProperty('LIVE_KEY');
    if (!mk || String(req.key || '') !== mk) throw new Error('MTD base upload not allowed');
    var mb = req.base || {};
    if (!/^\d{4}-\d{2}$/.test(String(mb.month)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(mb.through)) || !mb.v) throw new Error('MTD base incomplete');
    mtdSave_({ base: mb, last: null });
    return { ok: true, through: mb.through, rows: Object.keys(mb.v).length };
  }
  if (req.action === 'liveSsr') {
    var su = core.handle({ action: 'me', token: req.token }).user;
    var so = ssrLoad_(String(req.date || ''));
    // Apps SSR is open to every role (AM, SM, ASM, DM) for all LFL stores.
    return so;
  }
  if (req.action === 'ctuLoad') {
    core.handle({ action: 'me', token: req.token });
    return { days: ctuDays_() };
  }
  if (req.action === 'ctuUpload') {
    var cv;
    try { cv = core.handle({ action: 'login', emp: req.emp, pin: req.pin }).user; }
    catch (e) { throw new Error('Upload not allowed: ' + e.message); }
    return { ok: true, saved: ctuSave_(req.day || {}, env.now(), cv.name) };
  }
  if (req.action === 'npsLoad') {
    core.handle({ action: 'me', token: req.token });
    return { rows: npsRows_() };
  }
  if (req.action === 'npsUpload') {
    var nv;
    try { nv = core.handle({ action: 'login', emp: req.emp, pin: req.pin }).user; }
    catch (e) { throw new Error('Upload not allowed: ' + e.message); }
    return { ok: true, rows: npsSave_(req.rows || [], env.now(), nv.name) };
  }
  if (req.action === 'ecomUpload') {
    var ev;
    try { ev = core.handle({ action: 'login', emp: req.emp, pin: req.pin }).user; }
    catch (e) { throw new Error('Upload not allowed: ' + e.message); }
    var sn = req.snap || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(sn.date)) || !/^\d{2}:\d{2}$/.test(String(sn.time))) throw new Error('ECOM report date/time missing');
    ecomSave_(db, sn, env.now(), ev.name);
    return { ok: true };
  }
  if (req.action === 'eossUpload') {
    var v;
    try { v = core.handle({ action: 'login', emp: req.emp, pin: req.pin }).user; }
    catch (e) { throw new Error('Upload not allowed: ' + e.message); }
    var at = env.now(), agg = req.agg || {}, meta = req.meta || {}, have = {}, n = 0;
    db.all('EOSS_Sales').forEach(function (r) { have[r.key] = 1; });
    Object.keys(agg).forEach(function (d) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      Object.keys(agg[d]).forEach(function (s) {
        var arts = agg[d][s] || {}, nm = {}, st = String(s).toUpperCase().slice(0, 8);
        Object.keys(arts).forEach(function (a) { if (meta.names && meta.names[a]) nm[a] = String(meta.names[a]).slice(0, 60); });
        var rec = { key: d + '|' + st, date: d, store: st, at: at, by: v.name,
                    val: (meta.vals && meta.vals[d] && meta.vals[d][s]) || 0, arts: JSON.stringify(arts), names: JSON.stringify(nm) };
        if (have[rec.key]) db.update('EOSS_Sales', 'key', rec.key, rec); else { db.insert('EOSS_Sales', rec); have[rec.key] = 1; }
        n++;
      });
    });
    var zAgg = req.zsAgg || {}, zVal = req.zsVals || {}, zh = {};
    db.all('ZS_Sales').forEach(function (r) { zh[r.key] = 1; });
    Object.keys(zAgg).forEach(function (d) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      Object.keys(zAgg[d]).forEach(function (s) {
        var st = String(s).toUpperCase().slice(0, 8), vv = (zVal[d] && zVal[d][s]) || {}, vr = {};
        Object.keys(vv).forEach(function (a) { vr[a] = Math.round((+vv[a] || 0) * 100) / 100; });
        var rec = { key: d + '|' + st, date: d, store: st, at: at, by: v.name, arts: JSON.stringify(zAgg[d][s] || {}), vals: JSON.stringify(vr) };
        if (zh[rec.key]) db.update('ZS_Sales', 'key', rec.key, rec); else { db.insert('ZS_Sales', rec); zh[rec.key] = 1; }
      });
    });
    db.insert('EOSS_Uploads', { at: at, by: v.name, file: String(meta.file || '').slice(0, 80), dates: Object.keys(agg).concat(Object.keys(zAgg)).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(','),
      stores: +meta.stores || 0, lines: +meta.lines || 0, matched: +meta.matched || 0, qty: +meta.qty || 0 });
    return { ok: true, stores: n };
  }
  throw new Error('Unknown action');
};

function doPost(e) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); return json_({ ok: true, data: handle_(JSON.parse(e.postData.contents)) }); }
  catch (err) { return json_({ ok: false, error: err.message || String(err) }); }
  finally { try { lock.releaseLock(); } catch (x) {} }
}
function doGet() { return ContentService.createTextOutput('Apps Winter EOSS Tracker API is running.'); }
var json_ = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };

/* ================= shared sign-in logic below - do not edit ================= */
// ===== Leave Planner core logic (shared by the web page demo and Google Apps Script) =====
var LeaveCore = (function () {
  function sha256(str) {
    var ascii = unescape(encodeURIComponent(String(str)));
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var maxWord = Math.pow(2, 32), i, j, result = '';
    var words = [], bitLen = ascii.length * 8;
    var hash = [], k = [], pc = 0, isComp = {};
    for (var c = 2; pc < 64; c++) {
      if (!isComp[c]) {
        for (i = 0; i < 313; i += c) isComp[i] = c;
        hash[pc] = (Math.pow(c, .5) * maxWord) | 0;
        k[pc++] = (Math.pow(c, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = ((bitLen / maxWord) | 0);
    words[words.length] = (bitLen);
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), old = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash);
        hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }

  var STAFF_ROLES = ['SM', 'ASM', 'DM'];
  var LEAVE_TYPES = ['PL', 'CL', 'SL', 'Comp Off', 'Other'];
  var TOKEN_HOURS = 12;
  var DEFAULT_PIN = '1234';

  function create(db, env) {
    function fail(msg) { throw new Error(msg); }
    function up(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
    function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)); }
    function dayNum(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; }
    function hashPin(emp, pin) { return sha256(env.secret + '|pin|' + up(emp) + '|' + String(pin)); }
    function users() { return db.all('Users'); }
    function findUser(emp) { emp = up(emp); return users().filter(function (u) { return up(u.emp) === emp; })[0]; }
    function isActive(u) { return String(u.active || 'Y').toUpperCase() !== 'N'; }
    function pub(u) { return { emp: up(u.emp), name: u.name, role: u.role, dept: u.dept || '', store: up(u.store), active: isActive(u) ? 'Y' : 'N' }; }
    function makeToken(u) {
      var exp = Date.now() + TOKEN_HOURS * 3600000;
      return up(u.emp) + '.' + exp + '.' + sha256(env.secret + '|tok|' + up(u.emp) + '|' + exp + '|' + u.pinHash);
    }
    function auth(token) {
      var p = String(token || '').split('.');
      if (p.length !== 3) fail('Please sign in again.');
      var u = findUser(p[0]);
      if (!u || !isActive(u)) fail('Please sign in again.');
      if (+p[1] < Date.now()) fail('Session expired. Please sign in again.');
      if (sha256(env.secret + '|tok|' + up(u.emp) + '|' + p[1] + '|' + u.pinHash) !== p[2]) fail('Please sign in again.');
      return u;
    }
    function leaves() { return db.all('Leaves'); }
    function canSee(u, store) { return u.role === 'AM' || up(u.store) === up(store); }
    function cleanLeave(l) {
      var o = {}; for (var key in l) if (key !== '_row') o[key] = l[key];
      o.days = +o.days || 0; return o;
    }
    function monthRange(m) {
      if (!/^\d{4}-\d{2}$/.test(String(m))) fail('Bad month');
      var y = +m.slice(0, 4), mo = +m.slice(5, 7);
      var last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      return [m + '-01', m + '-' + (last < 10 ? '0' : '') + last];
    }

    var actions = {
      login: function (r) {
        var u = findUser(r.emp);
        if (!u || !isActive(u)) fail('Emp Code not found or inactive.');
        if (hashPin(u.emp, r.pin) !== u.pinHash) fail('Wrong PIN.');
        return { token: makeToken(u), user: pub(u), mustChange: String(u.mustChange).toUpperCase() === 'Y' };
      },
      changePin: function (r) {
        var u = auth(r.token);
        if (hashPin(u.emp, r.oldPin) !== u.pinHash) fail('Current PIN is wrong.');
        if (!/^\d{4,6}$/.test(String(r.newPin))) fail('New PIN must be 4 to 6 digits.');
        if (String(r.newPin) === DEFAULT_PIN) fail('Please choose a PIN other than ' + DEFAULT_PIN + '.');
        var h = hashPin(u.emp, r.newPin);
        db.update('Users', 'emp', u.emp, { pinHash: h, mustChange: 'N' });
        u.pinHash = h;
        return { token: makeToken(u) };
      },
      me: function (r) { var u = auth(r.token); return { user: pub(u), mustChange: String(u.mustChange).toUpperCase() === 'Y' }; },
      load: function (r) {
        var u = auth(r.token);
        var range = monthRange(r.month);
        var staff = users().filter(function (x) { return x.role !== 'AM' && canSee(u, x.store); }).map(pub);
        var all = leaves();
        var month = all.filter(function (l) {
          return canSee(u, l.store) && l.status !== 'CANCELLED' && l.from <= range[1] && l.to >= range[0];
        }).map(cleanLeave);
        var pending = all.filter(function (l) {
          if (u.role === 'AM') return l.status === 'PENDING_AM' || l.status === 'PENDING_SM';
          if (u.role === 'SM') return l.status === 'PENDING_SM' && up(l.store) === up(u.store) && up(l.emp) !== up(u.emp);
          return false;
        }).map(cleanLeave);
        var mine = all.filter(function (l) { return up(l.emp) === up(u.emp); }).map(cleanLeave)
          .sort(function (a, b) { return a.from < b.from ? 1 : -1; }).slice(0, 30);
        var stores = db.all('Stores').filter(function (s) { return canSee(u, s.code); })
          .map(function (s) { return { code: up(s.code), name: s.name }; });
        return { user: pub(u), staff: staff, leaves: month, pending: pending, mine: mine, stores: stores, today: env.today(), types: LEAVE_TYPES };
      },
      apply: function (r) {
        var u = auth(r.token);
        if (STAFF_ROLES.indexOf(u.role) < 0) fail('Only SM, ASM and DM can apply for leave here.');
        if (!isDate(r.from) || !isDate(r.to)) fail('Please choose both dates.');
        if (r.from > r.to) fail('"From" date must be before "To" date.');
        if (r.from < env.today()) fail('You cannot plan leave for a past date.');
        var days = dayNum(r.to) - dayNum(r.from) + 1;
        if (days > 31) fail('Maximum 31 days in one request.');
        if (LEAVE_TYPES.indexOf(r.type) < 0) fail('Choose a leave type.');
        var clash = leaves().filter(function (l) {
          return up(l.emp) === up(u.emp) && l.status !== 'REJECTED' && l.status !== 'CANCELLED' && l.from <= r.to && l.to >= r.from;
        });
        if (clash.length) fail('You already have leave on these dates (' + clash[0].from + ' to ' + clash[0].to + ').');
        var hasSM = users().some(function (x) { return x.role === 'SM' && isActive(x) && up(x.store) === up(u.store); });
        var rec = {
          id: 'L' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
          emp: up(u.emp), name: u.name, role: u.role, store: up(u.store),
          from: r.from, to: r.to, days: days, type: r.type, reason: String(r.reason || '').slice(0, 200),
          status: (u.role === 'SM' || !hasSM) ? 'PENDING_AM' : 'PENDING_SM',
          smBy: '', smAt: '', smRemark: '', amBy: '', amAt: '', amRemark: '', createdAt: env.now()
        };
        db.insert('Leaves', rec);
        return { id: rec.id, status: rec.status };
      },
      decide: function (r) {
        var u = auth(r.token);
        var l = leaves().filter(function (x) { return x.id === r.id; })[0];
        if (!l) fail('Leave request not found.');
        var ok = r.decision === 'approve', remark = String(r.remark || '').slice(0, 200), patch;
        if (u.role === 'AM') {
          if (l.status !== 'PENDING_AM' && l.status !== 'PENDING_SM') fail('This request is already ' + l.status + '.');
          patch = { status: ok ? 'APPROVED' : 'REJECTED', amBy: u.name + ' (' + up(u.emp) + ')', amAt: env.now(), amRemark: remark };
        } else if (u.role === 'SM') {
          if (up(l.store) !== up(u.store)) fail('Not your store.');
          if (up(l.emp) === up(u.emp)) fail('You cannot approve your own leave.');
          if (l.status !== 'PENDING_SM') fail('This request is already ' + l.status + '.');
          patch = { status: ok ? 'PENDING_AM' : 'REJECTED', smBy: u.name + ' (' + up(u.emp) + ')', smAt: env.now(), smRemark: remark };
        } else fail('Only SM or AM can approve.');
        db.update('Leaves', 'id', l.id, patch);
        return { status: patch.status };
      },
      cancel: function (r) {
        var u = auth(r.token);
        var l = leaves().filter(function (x) { return x.id === r.id; })[0];
        if (!l || up(l.emp) !== up(u.emp)) fail('Leave request not found.');
        if (l.status === 'REJECTED' || l.status === 'CANCELLED') fail('Already ' + l.status + '.');
        if (l.status === 'APPROVED' && l.from <= env.today()) fail('Leave has already started; ask your AM.');
        db.update('Leaves', 'id', l.id, { status: 'CANCELLED' });
        return { status: 'CANCELLED' };
      },
      saveStore: function (r) {
        var u = auth(r.token);
        if (u.role !== 'AM') fail('Only AM can manage stores.');
        var code = up(r.code);
        if (!code) fail('Store code required.');
        var ex = db.all('Stores').filter(function (s) { return up(s.code) === code; })[0];
        if (ex) db.update('Stores', 'code', ex.code, { name: r.name || '' });
        else db.insert('Stores', { code: code, name: r.name || '' });
        return { code: code };
      },
      saveUser: function (r) {
        var u = auth(r.token);
        if (u.role !== 'AM') fail('Only AM can manage staff.');
        var emp = up(r.emp);
        if (!emp) fail('Emp Code required.');
        if (STAFF_ROLES.indexOf(r.role) < 0) fail('Role must be SM, ASM or DM.');
        if (!up(r.store)) fail('Store required.');
        if (!String(r.name || '').trim()) fail('Name required.');
        var ex = findUser(emp);
        if (ex && ex.role === 'AM') fail('That Emp Code belongs to an AM.');
        var patch = { name: String(r.name).trim(), role: r.role, dept: r.role === 'DM' ? String(r.dept || '') : '', store: up(r.store), active: r.active === 'N' ? 'N' : 'Y' };
        if (!ex || r.resetPin) { patch.pinHash = hashPin(emp, DEFAULT_PIN); patch.mustChange = 'Y'; }
        if (ex) db.update('Users', 'emp', ex.emp, patch);
        else { patch.emp = emp; db.insert('Users', patch); }
        return { emp: emp };
      }
    };

    return {
      hashPin: hashPin,
      handle: function (req) {
        var fn = actions[req && req.action];
        if (!fn) fail('Unknown action');
        return fn(req);
      }
    };
  }

  return { create: create, DEFAULT_PIN: DEFAULT_PIN, sha256: sha256, STAFF_ROLES: STAFF_ROLES, LEAVE_TYPES: LEAVE_TYPES };
})();

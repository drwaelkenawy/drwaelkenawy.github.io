/* أثر — يبعت العدّادات (السبحة والأذكار والدعاء والقرآن) لقاعدة بيانات Firebase.
   بيبعت الأعداد بس ومعرّف عشوائي للجهاز. مفيش اسم ولا إيميل ولا موقع ولا أي بيانات شخصية. */
(function () {
  'use strict';
  var CFG = { apiKey: 'AIzaSyArpguKdjyf1xjUc97z9w14qporEBP-hMQ', projectId: 'athar-cfadb' };
  var DOCS = 'projects/' + CFG.projectId + '/databases/(default)/documents/';
  var COMMIT = 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId +
    '/databases/(default)/documents:commit?key=' + CFG.apiKey;
  var K_STATS = 'athar.stats.v1', K_SYNC = 'athar.sync.v1', K_DEV = 'athar.device.v1', K_QURAN = 'athar.quran.v1';
  var EVERY = 15000, MAX_DAYS = 20, DAY_SPAN = 45;
  var running = false;

  function hex(n) {
    try {
      var a = new Uint8Array(n);
      (window.crypto || window.msCrypto).getRandomValues(a);
      var s = '';
      for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2);
      return s;
    } catch (e) {
      return String(Date.now()).slice(-8) + Math.random().toString(16).slice(2, 12);
    }
  }
  function devId() {
    try {
      var d = localStorage.getItem(K_DEV);
      if (!d) { d = 'a' + hex(10); localStorage.setItem(K_DEV, d); }
      return d;
    } catch (e) { return null; }
  }
  function getJSON(k) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function setJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }
  function int(n) { return { integerValue: String(Math.round(n)) }; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // أعداد كل يوم من التطبيق نفسه، من غير أي تغيير في تخزينه
  function snapshot() {
    var s = getJSON(K_STATS);
    if (!s || !s.days) return null;
    var out = {};
    for (var d in s.days) {
      if (!Object.prototype.hasOwnProperty.call(s.days, d)) continue;
      var v = s.days[d] || {};
      var b = +v.beads || 0, a = +v.athkar || 0, m = +v.ameen || 0;
      if (b > 0 || a > 0 || m > 0) out[d] = { beads: b, athkar: a, ameen: m };
    }
    return out;
  }

  function blankQ() {
    return { opens: 0, surahs: {}, last: 0, lastAt: null, onRoute: false, device: false, pushed: { opens: 0, surahs: {}, last: 0 } };
  }
  function isQuranRoute() {
    var h = String(location.hash || '').replace(/^#/, '');
    return h.indexOf('/quran') === 0;
  }
  // عدّ فتح تاب القرآن وكل سورة بتتفتح، محليًا على الجهاز
  function trackQuran(state) {
    var q = state.q || blankQ();
    var before = JSON.stringify([q.opens, q.surahs, q.last, q.onRoute]);
    var on = isQuranRoute();
    if (on && !q.onRoute) q.opens = (+q.opens || 0) + 1;
    q.onRoute = on;
    var last = 0;
    try { last = +JSON.parse(localStorage.getItem(K_QURAN) || '0') || 0; } catch (e) { last = 0; }
    if (last > 0 && last !== q.last) {
      q.last = last;
      q.lastAt = new Date().toISOString();
      q.surahs['s' + last] = (+q.surahs['s' + last] || 0) + 1;
    }
    state.q = q;
    if (JSON.stringify([q.opens, q.surahs, q.last, q.onRoute]) !== before) setJSON(K_SYNC, state);
    return state;
  }

  function push() {
    if (running) return;
    if (navigator.onLine === false) return;
    var dev = devId();
    if (!dev) return;
    var state = getJSON(K_SYNC) || { pushed: {}, first: false };
    state = trackQuran(state);
    var q = state.q || blankQ();
    var snap = snapshot();
    if (!snap) return;
    var pushed = state.pushed || {};
    var delta = { beads: 0, athkar: 0, ameen: 0 }, total = { beads: 0, athkar: 0, ameen: 0 };
    var days = [];
    for (var d in snap) {
      var c = snap[d], p = pushed[d] || { beads: 0, athkar: 0, ameen: 0 };
      var db = c.beads - p.beads, da = c.athkar - p.athkar, dm = c.ameen - p.ameen;
      total.beads += c.beads; total.athkar += c.athkar; total.ameen += c.ameen;
      if (db || da || dm) {
        delta.beads += db; delta.athkar += da; delta.ameen += dm;
        days.push([d, db, da, dm]);
      }
    }
    var firstTime = !state.first;
    var pq = q.pushed || { opens: 0, surahs: {}, last: 0 };
    var qOpens = (+q.opens || 0) - (+pq.opens || 0);
    var qSurahs = [];
    for (var k in q.surahs) {
      if (!Object.prototype.hasOwnProperty.call(q.surahs, k)) continue;
      var dv = (+q.surahs[k] || 0) - (+(pq.surahs || {})[k] || 0);
      if (dv) qSurahs.push([k, dv]);
    }
    var qNewDevice = !q.device && (+q.opens > 0 || +q.last > 0);
    var qLastChanged = (+q.last || 0) !== (+pq.last || 0) && +q.last > 0;
    var anyQuran = qOpens || qSurahs.length || qNewDevice || qLastChanged;
    if (!firstTime && !delta.beads && !delta.athkar && !delta.ameen && !anyQuran) return;

    var now = new Date().toISOString();
    var writes = [{
      update: {
        name: DOCS + 'devices/' + dev,
        fields: {
          beads: int(total.beads), athkar: int(total.athkar), ameen: int(total.ameen),
          updated: { timestampValue: now }, v: int(2)
        }
      },
      updateMask: { fieldPaths: ['beads', 'athkar', 'ameen', 'updated', 'v'] }
    }];
    var inc = [
      { fieldPath: 'beads', increment: int(delta.beads) },
      { fieldPath: 'athkar', increment: int(delta.athkar) },
      { fieldPath: 'ameen', increment: int(delta.ameen) }
    ];
    if (firstTime) inc.push({ fieldPath: 'devices', increment: int(1) });
    writes.push({
      update: { name: DOCS + 'totals/global', fields: { updated: { timestampValue: now } } },
      updateMask: { fieldPaths: ['updated'] },
      updateTransforms: inc
    });
    var cutoff = new Date(Date.now() - DAY_SPAN * 864e5).toISOString().slice(0, 10);
    days.sort(function (x, y) { return x[0] < y[0] ? 1 : -1; });
    for (var i = 0; i < days.length && i < MAX_DAYS; i++) {
      if (days[i][0] < cutoff) continue;
      writes.push({
        update: { name: DOCS + 'totals/d-' + days[i][0], fields: { updated: { timestampValue: now } } },
        updateMask: { fieldPaths: ['updated'] },
        updateTransforms: [
          { fieldPath: 'beads', increment: int(days[i][1]) },
          { fieldPath: 'athkar', increment: int(days[i][2]) },
          { fieldPath: 'ameen', increment: int(days[i][3]) }
        ]
      });
    }
    if (anyQuran) {
      var qInc = [];
      if (qOpens) qInc.push({ fieldPath: 'opens', increment: int(qOpens) });
      if (qNewDevice) qInc.push({ fieldPath: 'devices', increment: int(1) });
      for (var s = 0; s < qSurahs.length; s++) {
        qInc.push({ fieldPath: 'surahs.' + qSurahs[s][0], increment: int(qSurahs[s][1]) });
      }
      var qFields = { updated: { timestampValue: now } };
      var qMask = ['updated'];
      if (+q.last > 0) { qFields.last_sura = int(q.last); qMask.push('last_sura'); }
      if (q.lastAt) { qFields.last_at = { timestampValue: q.lastAt }; qMask.push('last_at'); }
      writes.push({
        update: { name: DOCS + 'totals/quran', fields: qFields },
        updateMask: { fieldPaths: qMask },
        updateTransforms: qInc
      });
    }

    running = true;
    fetch(COMMIT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: writes })
    }).then(function (r) {
      if (!r.ok) return;
      state.pushed = snap;
      state.first = true;
      state.at = now;
      var q2 = state.q || blankQ();
      q2.pushed = { opens: +q2.opens || 0, surahs: clone(q2.surahs || {}), last: +q2.last || 0 };
      if (qNewDevice) q2.device = true;
      state.q = q2;
      setJSON(K_SYNC, state);
    }).catch(function () {}).then(function () { running = false; });
  }

  // سطر الإفصاح في شاشة الإعدادات: بيتبعت أعداد بس
  var NOTICE = 'بيتبعت من التطبيق أعداد بس — عدد التسبيح وفتح القرآن — من غير اسمك ولا إيميلك ولا مكانك.';
  function showNotice() {
    try {
      var onSetup = String(location.hash || '').replace(/^#/, '').indexOf('/setup') === 0;
      var old = document.getElementById('athar-notice');
      if (!onSetup) {
        if (old && old.parentNode) old.parentNode.removeChild(old);
        return;
      }
      if (old) return;
      var screen = document.querySelector('#root .dua-screen');
      if (!screen) return;
      var p = document.createElement('p');
      p.id = 'athar-notice';
      p.className = 'dua-fine';
      p.setAttribute('dir', 'rtl');
      p.style.margin = '18px 4px 6px';
      p.style.lineHeight = '1.9';
      p.textContent = NOTICE;
      screen.appendChild(p);
    } catch (e) {}
  }

  function loop() {
    if (document.visibilityState === 'visible') push();
  }
  setTimeout(push, 4000);
  setTimeout(push, 20000);
  setInterval(loop, EVERY);
  window.addEventListener('hashchange', function () { setTimeout(push, 1200); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') push(); else loop();
  });
  window.addEventListener('pagehide', push);
  window.addEventListener('online', push);
  window.addEventListener('hashchange', showNotice);
  setInterval(showNotice, 1500);
  setTimeout(showNotice, 800);
})();

/* أثر — يبعت عدّادات التسبيح لقاعدة بيانات Firebase.
   بيبعت الأعداد بس ومعرّف عشوائي للجهاز. مفيش اسم ولا إيميل ولا موقع ولا أي بيانات شخصية. */
(function () {
  'use strict';
  var CFG = { apiKey: 'AIzaSyArpguKdjyf1xjUc97z9w14qporEBP-hMQ', projectId: 'athar-cfadb' };
  var DOCS = 'projects/' + CFG.projectId + '/databases/(default)/documents/';
  var COMMIT = 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId +
    '/databases/(default)/documents:commit?key=' + CFG.apiKey;
  var K_STATS = 'athar.stats.v1', K_SYNC = 'athar.sync.v1', K_DEV = 'athar.device.v1';
  var EVERY = 15000, MAX_DAYS = 20, DAY_SPAN = 45;
  var running = false, timer = null;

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

  function push() {
    if (running) return;
    if (navigator.onLine === false) return;
    var dev = devId();
    if (!dev) return;
    var snap = snapshot();
    if (!snap) return;
    var state = getJSON(K_SYNC) || { pushed: {}, first: false };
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
    if (!firstTime && !delta.beads && !delta.athkar && !delta.ameen) return;

    var now = new Date().toISOString();
    var writes = [{
      update: {
        name: DOCS + 'devices/' + dev,
        fields: {
          beads: int(total.beads), athkar: int(total.athkar), ameen: int(total.ameen),
          updated: { timestampValue: now }, v: int(1)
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

    running = true;
    fetch(COMMIT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: writes })
    }).then(function (r) {
      if (!r.ok) return;
      setJSON(K_SYNC, { pushed: snap, first: true, at: now });
    }).catch(function () {}).then(function () { running = false; });
  }

  function loop() {
    if (document.visibilityState === 'visible') push();
  }
  setTimeout(push, 4000);
  setTimeout(push, 20000);
  timer = setInterval(loop, EVERY);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') push(); else loop();
  });
  window.addEventListener('pagehide', push);
  window.addEventListener('online', push);
})();

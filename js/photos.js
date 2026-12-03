/*
 * Muscu — stockage des photos sur le téléphone (IndexedDB), compression, export/import.
 * Les photos ne quittent jamais l'appareil (sauf export volontaire).
 */
(function () {
  'use strict';
  var DB_NAME = 'muscu-photos', STORE = 'photos';
  var dbp = null, urls = {};

  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('Stockage des photos indisponible sur ce navigateur')); return; }
      var rq = indexedDB.open(DB_NAME, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(STORE); };
      rq.onsuccess = function () { resolve(rq.result); };
      rq.onerror = function () { reject(rq.error); };
    });
    dbp.catch(function () { dbp = null; });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t = d.transaction(STORE, mode), st = t.objectStore(STORE), out;
        var r = fn(st);
        if (r) r.onsuccess = function () { out = r.result; };
        t.oncomplete = function () { resolve(out); };
        t.onerror = t.onabort = function () { reject(t.error || new Error('Erreur de stockage')); };
      });
    });
  }
  function put(id, blob) { revoke(id); return tx('readwrite', function (s) { return s.put(blob, id); }); }
  function get(id) { return tx('readonly', function (s) { return s.get(id); }); }
  function del(id) { revoke(id); return tx('readwrite', function (s) { return s.delete(id); }); }
  function clear() { Object.keys(urls).forEach(revoke); return tx('readwrite', function (s) { return s.clear(); }); }
  function keys() { return tx('readonly', function (s) { return s.getAllKeys(); }); }
  function revoke(id) { if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; } }

  /** URL affichable (mise en cache le temps de la session). */
  function url(id) {
    if (urls[id]) return Promise.resolve(urls[id]);
    return get(id).then(function (b) { if (!b) return null; urls[id] = URL.createObjectURL(b); return urls[id]; });
  }
  function cachedUrl(id) { return urls[id] || null; }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Image illisible')); };
      img.src = src;
    });
  }
  function canvasBlob(c, q) {
    return new Promise(function (resolve) {
      if (c.toBlob) c.toBlob(resolve, 'image/jpeg', q);
      else {
        var bin = atob(c.toDataURL('image/jpeg', q).split(',')[1]), a = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        resolve(new Blob([a], { type: 'image/jpeg' }));
      }
    });
  }
  /** Réduit une image (fichier, canvas ou vidéo) en JPEG ~1280 px. Le navigateur applique l'orientation EXIF. */
  function compress(source, opts) {
    opts = opts || {};
    var max = opts.max || 1280, q = opts.quality || 0.82;
    var p = source instanceof Blob
      ? (function () { var u = URL.createObjectURL(source); return loadImage(u).then(function (img) { URL.revokeObjectURL(u); return img; }); })()
      : Promise.resolve(source);
    return p.then(function (img) {
      var w = img.naturalWidth || img.videoWidth || img.width, h = img.naturalHeight || img.videoHeight || img.height;
      var k = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      var ctx = c.getContext('2d');
      if (opts.mirror) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return canvasBlob(c, q).then(function (blob) { return { blob: blob, w: c.width, h: c.height }; });
    });
  }

  function blobToDataUrl(b) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(b);
    });
  }
  function dataUrlToBlob(d) {
    var m = /^data:([^;]+);base64,(.*)$/.exec(d);
    if (!m) throw new Error('Photo invalide dans la sauvegarde');
    var bin = atob(m[2]), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: m[1] });
  }
  function exportAll() {
    return keys().then(function (ks) {
      return Promise.all(ks.map(function (k) {
        return get(k).then(function (b) { return b ? blobToDataUrl(b).then(function (d) { return { id: k, data: d }; }) : null; });
      }));
    }).then(function (list) { return list.filter(Boolean); });
  }
  function importAll(list) {
    return clear().then(function () {
      return list.reduce(function (p, x) { return p.then(function () { return put(x.id, dataUrlToBlob(x.data)); }); }, Promise.resolve());
    });
  }

  window.MuscuPhotos = {
    put: put, get: get, del: del, clear: clear, keys: keys, url: url, cachedUrl: cachedUrl,
    compress: compress, exportAll: exportAll, importAll: importAll, loadImage: loadImage
  };
})();

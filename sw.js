// スクラップ帳のサービスワーカー
// ・ほかのアプリの「共有」から送られた画像を受け取る
// ・画面のファイルを保存しておき、電波が弱くても開けるようにする
const CACHE = 'scrapbook-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('scrapbook', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('shared', { autoIncrement: true }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function handleShare(request) {
  const fd = await request.formData();
  const entry = {
    files: fd.getAll('images').filter(f => f && typeof f !== 'string'),
    title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || ''
  };
  const db = await openDb();
  await new Promise((res, rej) => {
    const t = db.transaction('shared', 'readwrite'); t.objectStore('shared').add(entry);
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
  return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) { e.respondWith(handleShare(e.request)); return; }
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // 新しい版をすぐ使えるよう、まずネットから取り、だめなら保存しておいた物を使う
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});

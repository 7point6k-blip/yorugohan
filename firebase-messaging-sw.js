// アプリ本体を端末に保存して一瞬で開くため ＋ 閉じていても通知を受け取って表示するためのファイル
const CACHE = "yorugohan-v15";
const SHELL = ["./", "index.html", "app.js", "config.js", "timetable.js", "manifest.json", "img/plush.webp", "icons/icon-192.png", "icons/apple-touch-icon.png"];

/* ホーム画面のアイコンに赤いバッジ（届いた通知の数）を付ける。アプリを開くと0に戻る */
const META = "ygmeta";
async function getBadge() { try { const r = await (await caches.open(META)).match("badge"); return r ? Number(await r.text()) || 0 : 0; } catch (e) { return 0; } }
async function setBadge(n) {
  try { await (await caches.open(META)).put("badge", new Response(String(n))); } catch (e) {}
  try {
    if (n > 0 && self.navigator.setAppBadge) await self.navigator.setAppBadge(n);
    else if (self.navigator.clearAppBadge) await self.navigator.clearAppBadge();
  } catch (e) {}
}

/* 通知が届いたら、アプリが開いていてもいなくても、毎回必ずその場で表示する。
   （iPhoneは「届いたのに表示しなかった通知」が続くと、通知の登録を取り消してしまうため） */
self.addEventListener("push", (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) { try { p = { notification: { body: e.data.text() } }; } catch (err2) {} }
  const n = p.notification || {}, d = p.data || {};
  const link = (p.fcmOptions && p.fcmOptions.link) || n.click_action || d.link || "./";
  const title = n.title || d.title || "夜ご飯";
  const options = {
    body: n.body || d.body || "予定が更新されました",
    icon: n.icon || "icons/icon-192.png",
    tag: "yorugohan-" + Date.now(), // 毎回別の通知として出す（前の通知に上書きされて音が鳴らない、を防ぐ）
    data: { link },
  };
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    getBadge().then((c) => setBadge(c + 1)),
  ]));
});

/* 通知をタップしたらアプリを開く（開いていればそれを前に出す） */
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.link) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ("focus" in c) return c.focus();
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});

self.addEventListener("message", (e) => { if (e.data === "clear-badge") e.waitUntil(getBadge().then((n) => (n > 0 ? setBadge(0) : null))); });

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("yorugohan-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 同じサイトのファイルは「端末の保存分をすぐ返し、裏で最新に入れ替える」
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const key = req.mode === "navigate" ? "index.html" : req;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(key, { ignoreSearch: true });
    const net = fetch(req, { cache: "no-cache" }).then((res) => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => hit);
    if (hit) { e.waitUntil(net.then(() => {}, () => {})); return hit; }
    return net;
  }));
});

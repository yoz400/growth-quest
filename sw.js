// ═══════════════════════════════════════════════════════
//  Growth Quest — Service Worker
//  バージョンを上げると古いキャッシュが自動削除されます
// ═══════════════════════════════════════════════════════
// v17: 古い版のJS/CSSが溜まり続けていたのを一度まとめて捨てる（activate で旧キャッシュ削除）
const CACHE_NAME = 'gq-cache-v17';

// インストール時に事前キャッシュするファイル一覧
const PRECACHE_URLS = [
  './',
  './index.html',
  './styles/app.css',
  // scripts/ は12本（旧 scripts/app.js は存在しない）。
  // index.html の <script> と同じ並び・同じ依存順で列挙する。
  // areas.js は core.js より前に読む土台。ここに無いとオフラインで起動しない。
  './scripts/areas.js',
  './scripts/core.js',
  './scripts/home-layers.js',
  './scripts/progression.js',
  './scripts/quests.js',
  './scripts/timer.js',
  './scripts/settings-genre.js',
  './scripts/calendar-review.js',
  './scripts/features.js',
  './scripts/growth-radar.js',
  './scripts/boot.js',
  './scripts/otomon.js',
  './manifest.json',
  // 大陸図の背景
  './assets/worldmap.webp',
  // 焚き火と旅（段階1）：夜の野営地・炎3コマ・卵の絵
  './assets/camp/bg-desert.webp',
  './assets/camp/flame1.png',
  './assets/camp/flame2.png',
  './assets/camp/flame3.png',
  './assets/eggs/sand_egg.webp',
  // アイコン類
  './assets/icons/favicon.ico',
  './assets/icons/icon-16.png',
  './assets/icons/icon-32.png',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  // 装備画像（アバター装備画面で使用）
  './assets/equipment/back/bag_explorer.webp',
  './assets/equipment/back/cape_phoenix.webp',
  './assets/equipment/back/cloak_silence.webp',
  './assets/equipment/back/scarf_breeze.webp',
  './assets/equipment/back/wings_phoenix_gold.webp',
  './assets/equipment/back/wings_small.webp',
  './assets/equipment/body/apron_creator.webp',
  './assets/equipment/body/armor_constellation.webp',
  './assets/equipment/body/coat_guardian.webp',
  './assets/equipment/body/jacket_morning.webp',
  './assets/equipment/body/robe_sage.webp',
  './assets/equipment/body/vest_adventurer.webp',
  './assets/equipment/hand/compass_momentum.webp',
  './assets/equipment/hand/lantern_truth.webp',
  './assets/equipment/hand/mug_calm.webp',
  './assets/equipment/hand/notebook_quest.webp',
  './assets/equipment/hand/staff_wisdom.webp',
  './assets/equipment/hand/sword_brave.webp',
  './assets/equipment/head/cap_focus.webp',
  './assets/equipment/head/crown_scholar.webp',
  './assets/equipment/head/goggles_focus.webp',
  './assets/equipment/head/halo_dawn.webp',
  './assets/equipment/head/hood_moonlight.webp',
  './assets/equipment/head/tiara_starlight.webp',
  './assets/equipment/pet/pet_cat.svg',
  './assets/equipment/pet/pet_dragon.svg',
  './assets/equipment/pet/pet_fox.svg',
  './assets/equipment/pet/pet_owl.svg',
  './assets/equipment/pet/pet_rabbit.svg',
  './assets/equipment/pet/pet_slime.svg',
  // アバター画像
  './assets/avatar/adventurer-a-padded.webp',
  './assets/avatar/adventurer-b-padded.webp',
  './assets/avatar/adventurer-c-padded.webp',
  './assets/avatar/progression/ren-lv1.webp',
  './assets/avatar/progression/ren-lv5.webp',
  './assets/avatar/progression/mia-lv1.webp',
  './assets/avatar/progression/mia-lv5.webp',
  './assets/avatar/progression/sora-lv1.webp',
  './assets/avatar/progression/sora-lv5.webp',
  './assets/avatar/progression/ren-lv5-crimson.webp?v=2',
  './assets/avatar/progression/ren-lv5-navy.webp?v=2',
  './assets/avatar/progression/ren-lv5-amber.webp?v=2',
  './assets/avatar/progression/mia-lv5-crimson.webp?v=2',
  './assets/avatar/progression/mia-lv5-navy.webp?v=2',
  './assets/avatar/progression/mia-lv5-amber.webp?v=2',
  './assets/avatar/progression/sora-lv5-crimson.webp?v=2',
  './assets/avatar/progression/sora-lv5-navy.webp?v=2',
  './assets/avatar/progression/sora-lv5-amber.webp?v=2',
];

// ── install: 事前キャッシュ ──────────────────────────
self.addEventListener('install', event => {
  // ※ cache.addAll() は「1件でも404なら全部失敗」という仕様。
  //   以前これで存在しないファイル1件のせいでSWが永久に起動できなかった。
  //   1件ずつ入れて、失敗したものは警告を出して飛ばす（残りは正しくキャッシュされる）。
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(PRECACHE_URLS.map(url =>
        cache.add(url).catch(err => {
          console.warn('[GQ SW] キャッシュできませんでした:', url, err);
        })
      ))
    )
  );
  // 古いSWが残っていてもすぐに有効化する
  self.skipWaiting();
});

// ── activate: 古いキャッシュを削除 ──────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );
  // 既に開いているページにもすぐ適用
  self.clients.claim();
});

// ── notificationclick: 終了通知を押したらGQへ戻る ──────
// Service Worker から出した通知（Android）は、これが無いと押しても何も起きない。
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const scope = self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(pages => {
      const open = pages.find(page => page.url.startsWith(scope));
      return open ? open.focus() : self.clients.openWindow(scope);
    })
  );
});

// ── fetch: リクエスト横取り戦略 ──────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // 同一オリジン以外（外部CDNなど）はそのまま通す
  if (url.origin !== self.location.origin) return;

  // 「新しい版が出ていないか」を確かめるリクエストは横取りしない。
  // ここを通すと、確認そのものがキャッシュから返って永遠に古い番号を見続ける。
  // ついでにキャッシュも汚さない（vcheck付きURLは毎回違うため）。
  if (url.searchParams.has('vcheck') || url.pathname.endsWith('/version.json')) return;

  // ナビゲーション（HTMLページ遷移）→ Network First
  // オンラインなら最新を取得。失敗時はキャッシュで代替
  if (request.mode === 'navigate') {
    event.respondWith(
      // cache:'reload' でブラウザ自身のキャッシュも飛ばす。
      // GitHub Pages は index.html に max-age=600 を付けるため、これが無いと
      // 「更新したのに10分間は古いHTMLが返る」時間帯ができてしまう。
      fetch(request.url, { cache: 'reload', credentials: 'same-origin' })
        .then(res => {
          // 成功したら最新をキャッシュにも保存
          const clone = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 画像・CSS・JS・その他静的ファイル → Cache First
  // キャッシュにあればそれを使い、なければネットから取得してキャッシュ
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(res => {
        // 正常なレスポンスだけキャッシュに追加
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(async cache => {
            await cache.put(request, clone);
            // ?v=guild-N 付きの新しい版を入れたら、同じファイルの古い版を捨てる。
            // （キャッシュ名は固定なので、放っておくと更新のたびに約1.3MBずつ溜まる）
            if (!url.searchParams.has('v')) return;
            const keys = await cache.keys();
            await Promise.all(keys.map(k => {
              const u = new URL(k.url);
              return (u.pathname === url.pathname && u.searchParams.get('v') !== url.searchParams.get('v'))
                ? cache.delete(k) : null;
            }));
          }).catch(() => {});
        }
        return res;
      });
    })
  );
});

// =========================================================
// Service Worker do OrbeBike
// Fica entre o app e a internet:
//  - Na instalação, guarda os arquivos do app em cache.
//  - Arquivos do app: busca na internet; sem conexão, usa o cache.
//  - Mapa (OpenFreeMap): cache + atualização em segundo plano.
//  - Dados do Supabase (login, aluguéis): NUNCA vão para o
//    cache, sempre direto da internet (segurança).
// Ao mudar qualquer arquivo do app, aumente a VERSAO.
// =========================================================
const VERSAO = "orbebike-v6";
const CACHE_MAPA = "orbebike-mapa-v2";

const ARQUIVOS_DO_APP = [
  "/",
  "/index.html",
  "/manifest.json",
  "/css/style.css",
  "/js/app.js",
  "/js/supabase.js",
  "/js/util.js",
  "/js/auth.js",
  "/js/mapa.js",
  "/js/aluguel.js",
  "/js/admin.js",
  "/vendor/supabase.js",
  "/vendor/maplibre/maplibre-gl-csp.js",
  "/vendor/maplibre/maplibre-gl-csp-worker.js",
  "/vendor/maplibre/maplibre-gl.css",
  "/vendor/fonts/poppins-latin-600-normal.woff2",
  "/vendor/fonts/poppins-latin-700-normal.woff2",
  "/vendor/fonts/inter-latin-400-normal.woff2",
  "/vendor/fonts/inter-latin-500-normal.woff2",
  "/vendor/fonts/inter-latin-600-normal.woff2",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

// 1) Instalação: baixa e guarda os arquivos do app
self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(VERSAO).then((cache) => cache.addAll(ARQUIVOS_DO_APP)).then(() => self.skipWaiting()),
  );
});

// 2) Ativação: apaga caches de versões antigas
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO && n !== CACHE_MAPA).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// 3) Cada pedido feito pelo app passa por aqui
self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;
  const url = new URL(pedido.url);

  // Mapa (OpenFreeMap: estilo, fontes e tiles): mostra do cache e atualiza por trás
  if (url.hostname === "tiles.openfreemap.org") {
    evento.respondWith(
      caches.open(CACHE_MAPA).then(async (cache) => {
        const salvo = await cache.match(pedido);
        const daRede = fetch(pedido).then((resposta) => {
          if (resposta.ok) cache.put(pedido, resposta.clone());
          return resposta;
        }).catch(() => salvo);
        return salvo || daRede;
      }),
    );
    return;
  }

  // Qualquer outro site (ex.: Supabase): não usa cache
  if (url.origin !== self.location.origin) return;

  // Navegação (abrir o app): tenta a internet; offline usa o index.html guardado
  if (pedido.mode === "navigate") {
    evento.respondWith(fetch(pedido).catch(() => caches.match("/index.html")));
    return;
  }

  // Arquivos do app: internet primeiro (sempre a versão mais nova);
  // o cache só é usado quando não há conexão.
  evento.respondWith(
    fetch(pedido).then((resposta) => {
      if (resposta.ok && resposta.type === "basic") {
        const copia = resposta.clone();
        caches.open(VERSAO).then((cache) => cache.put(pedido, copia));
      }
      return resposta;
    }).catch(() => caches.match(pedido)),
  );
});

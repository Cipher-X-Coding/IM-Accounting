/* Taraz service worker — offline app shell (stale-while-revalidate for same-origin GET) */
var CACHE = 'taraz-v1'

self.addEventListener('install', function () {
  self.skipWaiting()
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE }).map(function (k) { return caches.delete(k) }))
    }).then(function () { return self.clients.claim() })
  )
})

self.addEventListener('fetch', function (event) {
  var request = event.request
  if (request.method !== 'GET') return
  var url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/sw.js') return

  event.respondWith(
    caches.match(request).then(function (cached) {
      var fetched = fetch(request).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone()
          caches.open(CACHE).then(function (c) { c.put(request, copy) })
        }
        return res
      }).catch(function () {
        if (cached) return cached
        if (request.mode === 'navigate') return caches.match('/')
        throw new Error('offline and not cached')
      })
      if (request.mode === 'navigate') return fetched.catch(function () { return caches.match('/') })
      return cached || fetched
    })
  )
})

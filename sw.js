/* Daak caches the application shell only. Never cache peer messages, keys, files or credentials. */
const PREFIX='daak-shell-';
const CACHE=PREFIX+'v18';
const root=new URL('./',self.registration.scope);
const shell=url=>url.origin===root.origin&&url.pathname.startsWith(root.pathname)&&!url.search&&(/^(?:assets\/[a-zA-Z0-9_.-]+|favicon\.svg|icon-(?:192|512)\.png|manifest\.webmanifest|index\.html)$/.test(url.pathname.slice(root.pathname.length))||url.pathname===root.pathname);
self.addEventListener('install',event=>event.waitUntil((async()=>{try{const cache=await caches.open(CACHE);const response=await fetch(root,{cache:'reload'});if(!response.ok)throw Error('Shell unavailable');const markup=await response.clone().text();const urls=[new URL('favicon.svg',root),new URL('icon-192.png',root),new URL('icon-512.png',root),new URL('manifest.webmanifest',root),...Array.from(markup.matchAll(/(?:src|href)="([^"\s]+)"/g),m=>new URL(m[1],root)).filter(shell)];await cache.addAll([...new Set(urls.map(u=>u.href))]);await cache.put(root,response)}catch{/* Notification delivery must not depend on precaching. */}await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{try{if(await (await caches.open(CACHE)).match(root))for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key)}catch{/* Storage can fail independently of local notifications. */}await self.clients.claim()})()));
self.addEventListener('fetch',event=>{const u=new URL(event.request.url);if(event.request.method!=='GET'||!shell(u))return;if(event.request.mode==='navigate'){event.respondWith((async()=>{try{const response=await fetch(event.request);if(response.ok){const c=await caches.open(CACHE);await c.put(root,response.clone())}return response}catch{return await (await caches.open(CACHE)).match(root)||await caches.match(root)||Response.error()}})());return}event.respondWith((async()=>{const cached=await (await caches.open(CACHE)).match(event.request)||await caches.match(event.request);if(cached)return cached;const response=await fetch(event.request);if(response.ok){const c=await caches.open(CACHE);await c.put(event.request,response.clone())}return response})())});
self.addEventListener('notificationclick',event=>{
  const session=event.notification.data?.session;
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of windows){
      const url=new URL(c.url);
      if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)){
        await c.focus();
        c.postMessage({type:"daak-notification",session});
        return;
      }
    }
    const target=new URL(root);
    if(typeof session==="string"&&session.length<256)target.hash="chat="+encodeURIComponent(session);
    await self.clients.openWindow(target.href);
  })());
});

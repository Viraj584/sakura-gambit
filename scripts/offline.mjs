import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const root = 'dist';
async function files(dir) {
  const result = [];
  for (const entry of await readdir(dir,{ withFileTypes:true })) {
    const path = join(dir,entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (relative(root,path) !== 'sw.js') result.push(relative(root,path));
  }
  return result;
}
const paths = (await files(root)).sort();
const hash = createHash('sha256');
for (const path of paths) hash.update(path).update(await readFile(join(root,path)));
const version = hash.digest('hex').slice(0,16);
await writeFile(join(root,'sw.js'), `
const prefix = 'sakura-gambit:' + self.registration.scope + ':';
const cacheName = prefix + '${version}';
const paths = ${JSON.stringify(paths)};
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(paths.map(path => new Request(new URL(path,self.registration.scope),{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(event.request.mode === 'navigate' ? new URL('index.html',self.registration.scope).href : event.request);
    return hit || fetch(event.request);
  })());
});
`);

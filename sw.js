// Change the revision when the worker changes. Course releases can also be
// refreshed independently through the pack dialog.
const root = self.registration.scope
const prefix = 'japanese-course:' + root + ':'
const revision = '0.5.4'
const catalog = prefix + 'catalog'
const record = root + '.pack-' + revision
const page = root + 'index.html'
const audioMap = root + 'course-audio.js'

// The generated script assigns one JSON object. Read the exact copy saved
// with the lessons, without running page code in the worker.
function lessonAudio(source) {
  const assignment = source.match(/^(?:\s*\/\/[^\n]*\n)*\s*window\.CourseAudio\s*=\s*(\{[\s\S]*\})\s*;?\s*$/)
  if (!assignment) throw Error('Invalid course-audio.js')
  const paths = new Set(Object.values(JSON.parse(assignment[1])))
  if (!paths.size) throw Error('Empty course-audio.js')
  for (const path of paths) {
    if (typeof path !== 'string' || !/^audio\/lesson\/[\w-]+\.mp3$/.test(path)) {
      throw Error('Invalid lesson recording in course-audio.js')
    }
  }
  return [...paths].map(path => root + path)
}

function inventory(html) {
  const lessons = new Set([page, root + 'app.webmanifest', root + 'icons/192.png', root + 'icons/512.png'])
  const recordings = new Set()
  function include(path) {
    const url = new URL(path, page)
    url.hash = ''
    if (!url.href.startsWith(root)) return
    const audio = url.pathname.startsWith(new URL('audio/', root).pathname)
    const files = audio ? recordings : lessons
    files.add(url.href)
  }
  const markup = html.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1')
  for (const [tag] of markup.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const attrs = {}
    for (const [, name, double, single, bare] of tag.matchAll(/\s(src|href|rel)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      attrs[name.toLowerCase()] = double || single || bare
    }
    if (/^<script/i.test(tag) && attrs.src) include(attrs.src)
    if (attrs.href && (/\bstylesheet\b/i.test(attrs.rel) || /\.css(?:[?#]|$)/i.test(attrs.href))) include(attrs.href)
  }
  for (const [path] of html.matchAll(/(?:\.\/)?audio\/[\w./%+-]+\.mp3\b/g)) include(path)
  if (html.includes('audio/')) {
    for (const [, id] of html.matchAll(/["'](ja\d+)["']/g)) include('audio/' + id + '.mp3')
  }
  const version = html.match(/Japanese Learning App\s*·\s*([\w.-]+)/)?.[1] || 'local'
  return { version, lessons: [...lessons], recordings: [...recordings] }
}

async function current(key = record) {
  const response = await (await caches.open(catalog)).match(key)
  return response && response.json()
}

// A release number identifies immutable course files. Repairs and changes
// of audio selection may fill gaps, but must agree with previously saved bytes.
async function fingerprint(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function download(url, pack, previous, reuse) {
  const cached = reuse && await reuse.match(url)
  const response = cached || await fetch(url, { cache: 'no-store', redirect: 'error' })
  if (response.status !== 200) throw Error('Could not download ' + url.slice(root.length))
  const bytes = await response.clone().arrayBuffer()
  const type = response.headers.get('content-type') || ''
  if (!bytes.byteLength || (url !== page && /text\/html/i.test(type))) {
    throw Error('Invalid file: ' + url.slice(root.length))
  }
  const hash = await fingerprint(bytes)
  if (url === page) {
    const html = await response.clone().text()
    // A partial HTTP 200 can contain the version in the footer but lose
    // all of the external scripts that follow it. Never promote that pack.
    if (!/<html\b/i.test(html) || !/<\/html>\s*$/i.test(html)) throw Error('Incomplete course page.')
    Object.assign(pack, inventory(html))
    for (const file of ['study.js', 'install.js', 'study.css', 'course-audio.js']) {
      if (!pack.lessons.some(asset => asset.split('?')[0] === root + file)) {
        throw Error('Incomplete course page. Missing ' + file)
      }
    }
    const {version} = pack
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Missing or invalid course version.')
    if (previous && version.localeCompare(previous.version, 'en', {numeric:true}) < 0) {
      throw Error('The available course is older than the saved version.')
    }
    if (previous?.version === version) pack.hashes = {...previous.hashes}
  }
  if (pack.hashes[url] && pack.hashes[url] !== hash) {
    throw Error('Version ' + pack.version + ' changed at ' + url.slice(root.length) + '. A new version number is required.')
  }
  pack.hashes[url] = hash
  pack.bytes = (pack.bytes || 0) + bytes.byteLength
  return response
}

async function saveFiles(cache, urls, pack, reuse) {
  let failure
  async function next() {
    while (urls.length && !failure) {
      const url = urls.shift()
      try {
        await cache.put(url, await download(url, pack, null, reuse))
      } catch (error) {
        failure = error
      }
    }
  }
  await Promise.all(Array.from({length: 6}, next))
  if (failure) throw failure
}

function selected(pack) {
  if (pack.withAudio) return pack.recordings
  const paths = Object.values(pack.selection || {}).flat()
  return [...new Set(paths)].map(path => root + path)
}

// Publish only after every file has been stored. A failed update keeps the
// previous course usable, including its original HTML and scripts.
async function save({withAudio, selection = {}, automatic = false, required}, previous, extend = false) {
  const old = await current()
  if (old?.pending && !previous) throw Error('An update is already saved. Restart to use it first.')
  const active = old || previous
  const db = await caches.open(catalog)
  const pack = { hashes: {} }
  // Automatic additions stay on the installed release. Recheck hashes while
  // copying the old files so only newly selected recordings use mobile data.
  const reuse = extend && await caches.open(old.name)
  const response = await download(page, pack, active?.pending || active, reuse)
  if (required && pack.version !== required) {
    throw Error('This site offers version ' + pack.version + '. Resume version ' + required + ' on the original device.')
  }
  const defer = active && active.version !== pack.version
  if (extend && pack.version !== old.version) throw Error('Save the new course version first.')
  pack.name = prefix + crypto.randomUUID()
  pack.withAudio = withAudio === true
  pack.automatic = !pack.withAudio && automatic === true
  const cache = await caches.open(pack.name)
  try {
    await cache.put(page, response)
    await saveFiles(cache, pack.lessons.slice(1), pack, reuse)
    const audioScript = pack.lessons.find(asset => asset.split('?')[0] === audioMap)
    if (audioScript) {
      const script = await cache.match(audioScript)
      const paths = lessonAudio(await script.text())
      pack.recordings = [...new Set([...pack.recordings, ...paths])]
    }
    if (!pack.withAudio) {
      pack.selection = {}
      const allowed = new Set(pack.recordings)
      for (const [id, paths] of Object.entries(selection)) {
        if (!/^[a-z][a-z\d-]*$/.test(id) || !Array.isArray(paths) || !paths.length) throw Error('Invalid lesson selection.')
        if (!paths.every(path => allowed.has(root + path))) throw Error('Lesson audio has changed. Restart and check your selection.')
        pack.selection[id] = paths
      }
    }
    const files = selected(pack)
    if (files.length) {
      try {
        await saveFiles(cache, [...files], pack, reuse)
      } catch (error) {
        if (previous || old || !pack.withAudio) throw error
        await Promise.all(pack.recordings.map(url => cache.delete(url)))
        pack.withAudio = false
      }
    }
    // Read the staged inventory back before moving the single catalog
    // pointer. A missing file must not strand a learner after restart.
    const check = await health(pack)
    if (check.firstMissing) throw Error('Incomplete offline pack. Missing ' + check.firstMissing)
    // A worker may activate when all tabs close, even with an unfinished
    // lesson in IndexedDB. Keep serving the same course until explicit use.
    await db.put(record, Response.json(defer ? {...active, pending:pack} : pack))
  } catch (error) {
    await caches.delete(pack.name)
    throw error
  }
  if (old && !defer) await caches.delete(old.name)
  if (old?.pending) await caches.delete(old.pending.name)
}

async function applyUpdate(version) {
  const active = await current()
  if (!active?.pending) return
  if (version !== active.pending.version) throw Error('Check the saved version before restarting.')
  const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true})
  if (windows.filter(client => client.url.startsWith(root)).length > 1) {
    throw Error('Close other course tabs before restarting.')
  }
  const check = await health(active.pending)
  if (check.firstMissing) throw Error('Incomplete update. Missing ' + check.firstMissing)
  await (await caches.open(catalog)).put(record, Response.json(active.pending))
  await caches.delete(active.name)
}

async function install() {
  const db = await caches.open(catalog)
  const previous = (await db.keys()).find(key => key.url.startsWith(root + '.pack-'))
  const installed = previous && await current(previous)
  await save({
    withAudio: installed?.withAudio ?? true,
    automatic: installed?.automatic,
    selection: installed?.selection
  }, installed)
}

self.addEventListener('install', event => event.waitUntil(install()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  const db = await caches.open(catalog)
  const pack = await current()
  const kept = new Set([pack?.name, pack?.pending?.name])
  for (const key of await db.keys()) {
    if (key.url !== record && key.url.startsWith(root + '.pack-')) {
      const old = await (await db.match(key)).json()
      if (!kept.has(old.name)) await caches.delete(old.name)
      if (old.pending && !kept.has(old.pending.name)) await caches.delete(old.pending.name)
      await db.delete(key)
    }
  }
  await self.clients.claim()
})()))

async function health(staged) {
  const pack = staged || await current()
  if (!pack) return { missing: true }
  const cache = await caches.open(pack.name)
  const urls = new Set((await cache.keys()).map(key => key.url))
  const count = files => files.filter(url => urls.has(url)).length
  const required = pack.lessons.concat(selected(pack))
  const missing = required.find(url => !urls.has(url))
  const pendingMissing = pack.pending && (await health(pack.pending)).firstMissing
  const synthetic = pack.recordings.filter(url => url.startsWith(root + 'audio/lesson/'))
  return {
    version: pack.version, withAudio: pack.withAudio,
    pending: pack.pending?.version, pendingMissing,
    selected: Object.keys(pack.selection || {}), automatic: !!pack.automatic, bytes: pack.bytes,
    firstMissing: missing?.slice(root.length),
    lessons: count(pack.lessons), total: pack.lessons.length,
    audio: count(pack.recordings), clips: pack.recordings.length,
    synthetic: count(synthetic), examples: synthetic.length
  }
}

let operations = Promise.resolve()
self.addEventListener('message', event => {
  const {action, selection} = event.data || {}
  if (action === 'restart' && !event.ports?.[0]) return event.waitUntil(self.skipWaiting())
  if (!event.ports[0] || !['status', 'save', 'updates', 'extend', 'restart', 'reinstall', 'repair'].includes(action)) return
  operations = operations.then(async () => {
    try {
      if (action === 'restart') {
        await applyUpdate(event.data.version)
        await self.skipWaiting()
      }
      if (action === 'save') await save(event.data)
      if (action === 'repair') {
        const active = await current()
        const staged = active?.pending
        if (!staged || staged.version !== event.data.version || !(await health(staged)).firstMissing) {
          throw Error('Check the saved version before repairing the update.')
        }
        // Publish another complete candidate using the staged selection
        // and hashes. A failed repair never moves the active pointer.
        await save({...staged, required:staged.version}, active)
      }
      if (action === 'reinstall') {
        if (!/^\d+\.\d+\.\d+$/.test(event.data.version)) throw Error('Invalid course version.')
        await save({withAudio:true, required:event.data.version})
      }
      if (action === 'extend') {
        const old = await current()
        const ids = Object.keys(selection || {})
        if (old?.automatic && !old.pending && old.version === event.data.version && ids.length === 1 && !Object.hasOwn(old.selection, ids[0])) {
          await save({automatic:true, selection:{...old.selection, ...selection}}, null, true)
        }
      }
      const status = await health()
      if (action === 'updates') {
        const latest = { hashes: {} }
        await download(page, latest, await current())
        status.available = latest.version
      }
      event.ports[0].postMessage(status)
    } catch (error) {
      event.ports[0].postMessage({error: error.message})
    }
  })
  event.waitUntil(operations)
})

async function serve(request) {
  const url = new URL(request.url)
  const key = url.pathname === new URL(root).pathname || url.pathname === new URL(page).pathname ? page : url.href
  const pack = await current()
  let hit = pack && await caches.match(key, {cacheName: pack.name})
  // 0.5.1 exposes Restart only while a worker is waiting. The browser can
  // activate it on last-tab close, leaving no way to accept the staged pack.
  // Only a script request for the downloads dialog gets this compatibility
  // handler. The lesson page, questions, grading and clips stay on 0.5.1.
  if (request.destination === 'script' && key === root + 'install.js' &&
      pack?.version === '0.5.1' && ['0.5.2','0.5.3','0.5.4'].includes(pack.pending?.version)) {
    const staged = await caches.match(key, {cacheName:pack.pending.name})
    if (staged && pack.pending.hashes[key] === await fingerprint(await staged.clone().arrayBuffer())) return staged
  }
  if (!hit && pack && (pack.lessons.includes(key) || pack.recordings.includes(key))) {
    // Never combine a cached page with a different release's grading script
    // or audio. A missing required file can be repaired with identical bytes.
    const unavailable = () => new Response('Unavailable for the active course version.', {status:503})
    if (pack.pending || self.registration.waiting) return unavailable()
    if (pack.hashes[key]) {
      const response = await fetch(key, {cache:'no-store', redirect:'error'})
      if (response.status !== 200 || await fingerprint(await response.clone().arrayBuffer()) !== pack.hashes[key]) return unavailable()
      if (pack.lessons.includes(key) || selected(pack).includes(key)) {
        await (await caches.open(pack.name)).put(key, response.clone()).catch(() => {})
      }
      hit = response
    } else {
      // A clip omitted by choice has no saved hash. Only stream from a
      // host that still offers the exact installed course page.
      const latest = {hashes:{}}
      await download(page, latest, pack)
      if (latest.version !== pack.version) return unavailable()
    }
  }
  if (!hit) return fetch(request)
  const range = request.headers.get('range')
  if (!range) return hit
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range)
  if (!match || !(match[1] || match[2])) return hit
  const bytes = await hit.arrayBuffer()
  const size = bytes.byteLength
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start > end) return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}})
  return new Response(bytes.slice(start, end + 1), {status: 206, headers: {
    'Content-Type': hit.headers.get('content-type') || 'audio/mpeg',
    'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
    'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes'
  }})
}

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method === 'GET' && request.url.startsWith(root)) event.respondWith(serve(request))
})

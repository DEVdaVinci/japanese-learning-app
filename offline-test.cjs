// node offline-test.cjs — isolated service worker and synthetic recording bytes.
// Set CHROME and PLAYWRIGHT_CORE as in browser-check.cjs for the browser check.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const root = 'https://local.invalid/course/'
const html = fs.readFileSync('index.html', 'utf8')
const mapSource = fs.readFileSync('course-audio.js', 'utf8')
const examples = fs.readdirSync('audio/lesson').filter(name => name.endsWith('.mp3')).map(name => 'audio/lesson/' + name)
assert.equal(examples.length, 152)
const lessonClip = examples[0]
const manifest = JSON.parse(fs.readFileSync('app.webmanifest', 'utf8'))
assert.equal(manifest.start_url, './')
assert.equal(manifest.display, 'standalone')
for (const size of [192,512]) {
  const icon = manifest.icons.find(item => item.sizes === size + 'x' + size)
  const png = fs.readFileSync(icon.src)
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.equal(png.readUInt32BE(16), size)
  assert.equal(png.readUInt32BE(20), size)
}
const events = {}
const stores = new Map()
let interrupted = ''
let dropped = ''
const caches = {
  async open(name) {
    if (!stores.has(name)) {
      const files = new Map()
      stores.set(name, {
        async put(url, response) {
          if (interrupted && url.endsWith(interrupted)) throw Error('Interrupted cache write')
          if (dropped && url.endsWith(dropped)) return
          files.set(url, response)
        },
        async match(url) { return files.get(url.url || url)?.clone() },
        async keys() { return [...files.keys()].map(url => new Request(url)) },
        async delete(url) { return files.delete(url.url || url) }
      })
    }
    return stores.get(name)
  },
  async match(url, {cacheName}) { return stores.get(cacheName)?.match(url) },
  async delete(name) { return stores.delete(name) }
}
let source = html
let mapping = mapSource
let recording = '0123456789'
let fail = ''
let offline = false
let claimed = false
let restarted = false
const self = {
  registration: {scope:root},
  clients: {claim() { claimed = true }, async matchAll() { return [{url:root}] }},
  skipWaiting() { restarted = true },
  addEventListener(type, handler) { events[type] = handler }
}
async function fetch(input) {
  if (offline) throw Error('Offline')
  const url = input.url || input
  assert(url.startsWith(root))
  if (fail && url.endsWith(fail)) return new Response('missing', {status:404})
  if (url === root + 'index.html') return new Response(source)
  if (url === root + 'course-audio.js') return new Response(mapping)
  if (url.endsWith('.mp3')) return new Response(recording, {headers:{'Content-Type':'audio/mpeg'}})
  return new Response('0123456789')
}
const context = vm.createContext({ self, caches, URL, Request, Response, fetch, crypto:require('node:crypto').webcrypto })
vm.runInContext(fs.readFileSync('sw.js', 'utf8'), context)
const inventory = vm.runInContext('inventory', context)
const expected = inventory(html)
assert(expected.lessons.includes(root + 'course-audio.js'))
const lessonAudio = vm.runInContext('lessonAudio', context)
const paths = lessonAudio(mapSource)
assert.deepEqual([...paths].sort(), examples.map(path => root + path).sort())
assert.equal(lessonAudio('window.CourseAudio={"one":"audio/lesson/test.mp3","two":"audio/lesson/test.mp3"};').length, 1)
assert.throws(() => lessonAudio('window.CourseAudio={"key":"audio/lesson/../private.mp3"}'))
assert.throws(() => lessonAudio('window.CourseAudio={"key":"audio/lesson/demo.mp3"}; self.skipWaiting()'))
expected.recordings.push(...paths)
assert(expected.lessons.includes(root + 'install.js'))
assert(expected.lessons.includes(root + 'study.css'))
const localScripts = new Set()
for (const [, path] of html.matchAll(/<script\b[^>]*?\ssrc\s*=\s*["']?([^"'\s>]+)/gi)) {
  const url = new URL(path, root)
  if (!url.href.startsWith(root)) continue
  assert(expected.lessons.includes(url.href), path)
  assert(fs.statSync(url.pathname.slice(new URL(root).pathname.length)).size > 0, path)
  localScripts.add(url.href)
}
assert(localScripts.has(root + 'study.js'))
for (const clip of fs.readdirSync('audio').filter(name => name.endsWith('.mp3'))) {
  assert(expected.recordings.includes(root + 'audio/' + clip), clip)
}
const fixture = inventory(`<script defer src='./first.js'></script><script src=second.js></script>
  <link href='course.css' rel='stylesheet'><script src="https://external.invalid/a.js"></script>
  <audio src="audio/demo.mp3"></audio><script>const clips=['audio/demo.mp3','audio/extra.mp3']</script>`)
assert(fixture.lessons.includes(root + 'first.js'))
assert(fixture.lessons.includes(root + 'second.js'))
assert(fixture.lessons.includes(root + 'course.css'))
assert.equal(fixture.recordings.length, 2)
assert(fixture.lessons.every(url => url.startsWith(root)))

function dispatch(type, props = {}) {
  let result
  events[type]({...props, waitUntil(value) { result = value }, respondWith(value) { result = value }})
  return result
}
async function send(action, withAudio, options = {}) {
  let result
  await dispatch('message', {data:{action, withAudio, ...options}, ports:[{postMessage(data){ result = data }}]})
  return result
}
const read = (path, range) => dispatch('fetch', {
  request: new Request(root + path, {headers:range ? {range} : {}})
})

async function test() {
  await dispatch('install')
  await dispatch('activate')
  assert(claimed)
  const full = await send('status')
  assert.equal(full.lessons, expected.lessons.length)
  assert.equal(full.audio, expected.recordings.length)
  assert.equal(full.audio, 102 + examples.length)
  assert.equal(full.synthetic, examples.length)
  assert.equal(full.version, expected.version)
  offline = true
  assert.equal(await (await read('?resume')).text(), html)
  for (const url of [...expected.lessons, ...expected.recordings]) {
    assert((await read(url.slice(root.length))).ok, url)
  }
  const clip = expected.recordings[0].slice(root.length)
  const part = await read(clip, 'bytes=2-5')
  assert.equal(part.status, 206)
  assert.equal(part.headers.get('content-range'), 'bytes 2-5/10')
  assert.equal(await part.text(), '2345')
  assert.equal(await (await read(clip, 'bytes=-3')).text(), '789')
  assert.equal((await read(clip, 'bytes=10-')).status, 416)
  const tail = await read(lessonClip, 'bytes=6-')
  assert.equal(tail.status, 206)
  assert.equal(tail.headers.get('content-type'), 'audio/mpeg')
  assert.equal(tail.headers.get('content-range'), 'bytes 6-9/10')
  assert.equal(await tail.text(), '6789')
  assert.equal(await (await read('course-audio.js')).text(), mapSource)
  const pack = await vm.runInContext('current()', context)
  const cache = await caches.open(pack.name)
  await cache.delete(root + lessonClip)
  assert.equal((await send('status')).synthetic, full.synthetic - 1)
  assert.equal((await send('status')).firstMissing, lessonClip)
  await cache.put(root + lessonClip, new Response(recording))
  await cache.delete(root + clip)
  assert.equal((await send('status')).audio, full.audio - 1)
  assert.equal((await send('status')).firstMissing, clip)
  await cache.delete(root + 'install.js')
  assert.equal((await send('status')).lessons, full.lessons - 1)
  offline = false
  mapping += '\n// changed remote fixture'
  await cache.delete(root + 'course-audio.js')
  assert.equal((await read('course-audio.js')).status, 503)
  mapping = mapSource
  assert.equal(await (await read('course-audio.js')).text(), mapSource)
  offline = true
  assert.equal(await (await read('course-audio.js')).text(), mapSource)
  offline = false
  assert.deepEqual(await send('save', true), full)
  source = html.replace('</html>', '<!-- changed --></html>')
  assert.match((await send('updates')).error, /new version number/)
  assert.match((await send('save', true)).error, /new version number/)
  source = html.replace(/Japanese Learning App · [\w.-]+/, 'Japanese Learning App · 0.0.0')
  assert.match((await send('save', true)).error, /older/)
  source = html
  mapping += '\n'
  assert.match((await send('save', true)).error, /course-audio\.js/)
  mapping = mapSource
  recording = 'different'
  assert.match((await send('save', true)).error, /new version number/)
  recording = '0123456789'
  assert.equal(await (await read(lessonClip)).text(), recording)
  assert.equal(stores.size, 2)
  source = html.replace('</html>', '<script src="new.js"></script></html>')
    .replace(/Japanese Learning App · [\w.-]+/, 'Japanese Learning App · 42.0.0')
  const update = await send('updates')
  assert.equal(update.available, '42.0.0')
  assert.equal(update.version, full.version)
  assert.match((await send('reinstall', false, {version:'41.0.0'})).error, /41\.0\.0/)
  assert.deepEqual(await send('status'), full)
  const next = source
  source = next.slice(0, next.lastIndexOf('<script'))
  assert.match((await send('save', true)).error, /Incomplete course page/)
  source = next.replace(/<script src="study\.js"><\/script>/, '')
  assert.match((await send('save', true)).error, /Missing study\.js/)
  source = next
  const good = await vm.runInContext('current()', context)
  for (const path of ['study.js', lessonClip, vm.runInContext('record', context)]) {
    interrupted = path
    assert.match((await send('save', true)).error, /Interrupted cache write/)
    interrupted = ''
    assert.equal((await vm.runInContext('current()', context)).name, good.name)
    assert.equal(stores.size, 2)
  }
  dropped = 'new.js'
  assert.match((await send('save', true)).error, /Incomplete offline pack/)
  dropped = ''
  offline = true
  assert.deepEqual(await send('status'), full)
  assert.equal(await (await read('')).text(), html)
  for (const url of localScripts) assert.equal((await read(url.slice(root.length))).status, 200, url)
  assert.equal(await (await read(lessonClip)).text(), recording)
  offline = false
  fail = 'new.js'
  assert((await send('save', true)).error)
  assert.equal(await (await read('index.html')).text(), html)
  fail = clip
  assert((await send('save', true)).error)
  fail = lessonClip
  assert((await send('save', true)).error)
  mapping = 'window.CourseAudio = {}'
  assert((await send('save', false)).error)
  mapping = mapSource
  assert.deepEqual(await send('status'), full)
  const staged = await send('save', false)
  assert.equal(staged.version, full.version)
  assert.equal(staged.pending, update.available)
  assert.equal(staged.audio, full.audio)
  assert.equal(stores.size, 3)
  await dispatch('activate')
  offline = true
  assert.equal(await (await read('')).text(), html)
  assert.equal(await (await read(lessonClip)).text(), recording)
  assert.match((await send('restart', false, {version:'0.0.0'})).error, /version/)
  assert.deepEqual(await send('status'), staged)
  const active = await vm.runInContext('current()', context)
  const pending = active.pending
  const target = await caches.open(pending.name)
  // Simulate a legacy page requesting its downloads dialog. A regular
  // fetch, a missing script or changed staged bytes must keep the old copy.
  const workerDb = await caches.open(vm.runInContext('catalog', context))
  const key = vm.runInContext('record', context)
  const legacy = {...active,version:'0.5.1',pending:{...pending,version:'0.5.4'}}
  await workerDb.put(key, Response.json(legacy))
  const script = root + 'install.js'
  const original = await caches.open(active.name)
  const priorScript = await original.match(script)
  const bridge = await target.match(script)
  await original.put(script, new Response('legacy fixture'))
  const dialogScript = () => dispatch('fetch', {request:{method:'GET', url:script, headers:new Headers(), destination:'script'}})
  assert.equal(await (await read('install.js')).text(), 'legacy fixture')
  assert.equal(await (await dialogScript()).text(), await bridge.clone().text())
  await target.put(script, new Response('changed bridge'))
  assert.equal(await (await dialogScript()).text(), 'legacy fixture')
  await target.delete(script)
  assert.equal(await (await dialogScript()).text(), 'legacy fixture')
  await target.put(script, bridge)
  await original.put(script, priorScript)
  await workerDb.put(key, Response.json(active))
  await target.delete(root + 'study.js')
  assert.equal((await send('status')).pendingMissing, 'study.js')
  assert.match((await send('restart', false, {version:update.available})).error, /Missing study.js/)
  assert.equal(await (await read('index.html')).text(), html)
  assert.match((await send('repair', false, {version:update.available})).error, /Offline/)
  assert.equal(await (await read('index.html')).text(), html)
  offline = false
  fail = ''
  const repairedStage = await send('repair', false, {version:update.available})
  assert.equal(repairedStage.pendingMissing, undefined)
  assert.equal(repairedStage.pending, update.available)
  assert.equal(repairedStage.version, full.version)
  assert.equal(stores.size, 3)
  offline = true
  const small = await send('restart', false, {version:update.available})
  assert.equal(small.version, update.available)
  assert.equal(small.lessons, full.lessons + 1)
  assert.equal(small.audio, 0)
  assert.equal(small.examples, examples.length)
  assert.equal(small.synthetic, 0)
  assert.equal(small.withAudio, false)
  offline = true
  assert.equal(await (await read('course-audio.js')).text(), mapSource)
  await assert.rejects(read(lessonClip), /Offline/)
  offline = false
  assert.equal(await (await read('')).text(), source)
  assert.equal(stores.size, 2)
  await dispatch('message', {data:{action:'restart'}})
  assert(restarted)
  // A worker upgrade retains a lessons-only selection. Initial setup can
  // still save lessons during an outage of the recording directory.
  await dispatch('install')
  assert.equal((await send('status')).withAudio, false)
  fail = lessonClip
  stores.clear()
  await dispatch('install')
  const fallback = await send('status')
  assert.equal(fallback.withAudio, false)
  assert.equal(fallback.audio, 0)
  assert.equal(fallback.lessons, fallback.total)
  fail = ''
  const repaired = await send('save', true)
  assert.equal(repaired.synthetic, examples.length)
  assert.equal(repaired.audio, full.audio)
  const first = {greetings:[lessonClip]}
  const extra = {version:repaired.version, selection:{numbers:[clip, lessonClip]}}
  const manual = await send('save', false, {selection:first})
  assert.equal(manual.audio, 1)
  assert.equal(manual.synthetic, 1)
  assert.deepEqual(await send('extend', false, extra), manual)
  const partial = await send('save', false, {selection:first, automatic:true})
  assert.equal(partial.automatic, true)
  assert.deepEqual([...partial.selected], ['greetings'])
  await dispatch('install')
  assert.deepEqual(await send('status'), partial)
  assert.match((await send('save', false, {selection:{bad:['../outside.mp3']}})).error, /audio has changed/)
  // Interrupted storage writes and a failed network addition leave both
  // the installed lesson audio and the saved preference intact.
  interrupted = clip
  assert.match((await send('extend', false, extra)).error, /Interrupted cache write/)
  interrupted = ''
  fail = clip
  assert.match((await send('extend', false, extra)).error, /download/)
  fail = ''
  assert.deepEqual(await send('status'), partial)
  offline = true
  assert.equal(await (await read(lessonClip)).text(), recording)
  await assert.rejects(read(clip), /Offline/)
  offline = false
  fail = 'study.js' // Extending uses verified local course bytes.
  const extended = await send('extend', false, extra)
  assert.deepEqual([...extended.selected], ['greetings','numbers'])
  assert.equal(extended.audio, 2)
  assert.equal(extended.bytes, partial.bytes + recording.length)
  assert.equal(stores.size, 2)
  fail = ''
  const removed = await send('save', false)
  assert.equal(removed.audio, 0)
  assert.equal(removed.automatic, false)
  assert.deepEqual(await send('extend', false, extra), removed)
  console.log('Offline reload, media ranges, repairs, interrupted update rollback, pack selection and restart passed.')
  console.log(full.lessons + ' course files and ' + full.audio + ' recordings discovered.')
}

async function browserTest() {
  const http = require('node:http')
  const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const files = new Set([...expected.lessons, ...paths, root + 'sw.js'])
  const types = {html:'text/html; charset=utf-8', js:'text/javascript', css:'text/css',
    png:'image/png', webmanifest:'application/manifest+json', mp3:'audio/mpeg'}
  const server = http.createServer((req, res) => {
    const path = req.url.slice(1) || 'index.html'
    res.setHeader('Cache-Control', 'no-store')
    if (path === 'index.html') {
      res.setHeader('Content-Type', types.html)
      return res.end(source)
    }
    if (/^audio\/ja\d+\.mp3$/.test(path)) return res.end('0123456789')
    if (!files.has(root + path)) return res.writeHead(404).end()
    res.setHeader('Content-Type', types[path.split('.').pop()])
    res.end(fs.readFileSync(path))
  })
  source = html
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    const page = await browser.newPage({viewport:{width:390,height:844}})
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', error => errors.push(error.stack || error.message))
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:120000, polling:200})
    // Offer a new version with a missing dependency. The prior version must
    // reload with every original module after the server stops.
    source = html.replace('</html>', '<script src="missing-pack.js"></script></html>')
      .replace(/Japanese Learning App · [\w.-]+/, 'Japanese Learning App · 42.0.0')
    const failed = await page.evaluate(() => new Promise(resolve => {
      const channel = new MessageChannel()
      channel.port1.onmessage = event => resolve(event.data)
      navigator.serviceWorker.controller.postMessage({action:'save', withAudio:true}, [channel.port2])
    }))
    assert.match(failed.error, /missing-pack\.js/)
    await page.context().setOffline(true)
    server.close()
    server.closeAllConnections()
    await page.reload()
    assert.equal(await page.locator('script[src]').count(), localScripts.size)
    assert.equal(await page.locator('script[src="missing-pack.js"]').count(), 0)
    await page.locator('[data-act="course"]').click()
    const act = id => page.locator('[data-path="' + id + '"]').first().click()
    await act('tools')
    await act('packs')
    await page.locator('#pack-count').waitFor()
    assert.equal(await page.locator('#pack-synthetic').textContent(), examples.length + '/' + examples.length)
    assert.equal(await page.locator('#pack-audio').textContent(), '102/102')
    await page.locator('#pack-check').click()
    await page.getByText('Lessons and audio are ready offline.').waitFor()
    await page.locator('#pack-close').click()
    await page.locator('.tabs [data-path="path"]').click()
    const firstLesson = page.locator('[data-path^="pack/"]').filter({hasText:'Greetings'}).first()
    const packId = await firstLesson.getAttribute('data-path')
    await firstLesson.click()
    await act(packId.replace('pack/', 'unit/') + '/0')
    const example = await page.locator('.chart strong[lang="ja"]').innerText()
    const path = await page.evaluate(text => window.CourseAudio[text], example)
    assert(examples.includes(path))
    await act('playExample')
    await page.locator('#soundNote').filter({hasText:/synthetic/i}).waitFor()
    const length = fs.statSync(path).size
    const ranges = await page.evaluate(async ({path, length}) => {
      const results = []
      for (const range of ['bytes=2-5', 'bytes=-4', 'bytes=0-', 'bytes=' + length + '-']) {
        const response = await fetch(path, {headers:{Range:range}})
        results.push([response.status, response.headers.get('Content-Range'), (await response.arrayBuffer()).byteLength])
      }
      return results
    }, {path, length})
    assert.deepEqual(ranges, [
      [206, 'bytes 2-5/' + length, 4],
      [206, 'bytes ' + (length - 4) + '-' + (length - 1) + '/' + length, 4],
      [206, 'bytes 0-' + (length - 1) + '/' + length, length],
      [416, 'bytes */' + length, 0]
    ])
    assert.deepEqual(errors, [])
    console.log('Chromium passed failed update recovery, offline course reload, pack check, synthetic playback and lesson media ranges.')
  } finally {
    server.close()
    await browser.close()
  }
}
test().then(() => {
  if (process.env.CHROME) return browserTest()
}).catch(error => { console.error(error); process.exitCode = 1 })

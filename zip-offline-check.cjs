// WEB_ZIP=<web archive> CHROME=<Chromium> PLAYWRIGHT_CORE=<local module> node zip-offline-check.cjs
// Uses the release toolchain's Python 3 standard library. No extraction or live profile.
const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const http = require('node:http')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

function readPackage(file) {
  const reader = String.raw`
import base64, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    entries = [e for e in archive.infolist() if not e.is_dir()]
    if sum(e.file_size for e in entries) > 96 * 1024 * 1024:
        raise ValueError('Unexpected web package size')
    print(json.dumps([(e.filename,base64.b64encode(archive.read(e)).decode('ascii')) for e in entries]))
`
  const python = process.platform === 'win32' ? 'python' : 'python3'
  const result = spawnSync(python,['-I','-c',reader,path.resolve(file)],{encoding:'utf8',maxBuffer:144*1024*1024})
  if (result.error) throw result.error
  assert.equal(result.status,0,result.stderr)
  const assets = new Map()
  for (const [key,body] of JSON.parse(result.stdout)) {
    assert(!assets.has(key),'Duplicate ZIP entry: '+key)
    assets.set(key,Buffer.from(body,'base64'))
  }
  assert(assets.has('index.html') && assets.has('sw.js'),'Expected web files at the ZIP root')
  return assets
}

function serve(assets) {
  const types = {html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',mp3:'audio/mpeg',
    png:'image/png',webmanifest:'application/manifest+json',json:'application/json',svg:'image/svg+xml'}
  return http.createServer((req,res) => {
    if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:'+res.socket.localPort)
      return res.writeHead(403).end()
    const key = req.url.slice(1).split('?')[0] || 'index.html'
    const bytes = assets.get(key)
    if (!bytes) return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':types[path.extname(key).slice(1)] || 'application/octet-stream',
      'Content-Length':bytes.length,'Cache-Control':'no-store'})
    res.end(bytes)
  })
}

async function cachedAudio(page) {
  // Read every cached file back from the active pack. A count alone could
  // include empty placeholders, stale release assets or duplicate packs.
  return page.evaluate(async () => {
    const descriptor = await caches.match('./.pack-'+window.Packs.version)
    const pack = await descriptor.json()
    const cache = await caches.open(pack.name)
    const entries = []
    for (const request of await cache.keys()) {
      const url = new URL(request.url)
      if (!url.pathname.endsWith('.mp3')) continue
      const response = await cache.match(request)
      if (url.origin !== location.origin || response.status !== 200 ||
          response.headers.get('content-type') !== 'audio/mpeg') throw Error('Invalid audio: '+url.pathname)
      const bytes = await response.arrayBuffer()
      const hash = await crypto.subtle.digest('SHA-256',bytes)
      entries.push([url.pathname.slice(1),Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')])
    }
    return entries
  })
}

async function test() {
  assert(process.env.WEB_ZIP && process.env.CHROME,'Set WEB_ZIP and CHROME')
  const assets = readPackage(process.env.WEB_ZIP)
  const version = assets.get('index.html').toString('utf8').match(/Japanese Learning App\s*·\s*([\d.]+)/)?.[1]
  assert(version,'Missing release number')
  const expected = []
  for (const [file,bytes] of assets) if (file.endsWith('.mp3')) {
    assert(bytes.length>0,'Empty audio in ZIP: '+file)
    expected.push([file,createHash('sha256').update(bytes).digest('hex')])
  }
  assert.equal(expected.length,254)
  const server = serve(assets)
  const stop = async () => {
    if (!server.listening) return
    const stopped = new Promise(resolve => server.close(resolve))
    server.closeAllConnections()
    await stopped
  }
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME,
    args:['--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  try {
    await new Promise((resolve,reject) => {
      server.once('error',reject)
      server.listen(0,'127.0.0.1',resolve)
    })
    const base = 'http://127.0.0.1:'+server.address().port
    const context = await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844}})
    const errors = []
    context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)))
    await context.route(url=>/^https?:$/.test(url.protocol) && url.origin!==base, route=>{
      errors.push('Unexpected external request')
      return route.abort()
    })
    const online = await context.newPage()
    await online.goto(base)
    await online.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:120000})
    const course = page=>page.locator('[data-act="course"]').first().click()
    const go = (page,action)=>page.locator('[data-path="'+action+'"]').first().click()
    await course(online)
    await go(online,'tools')
    await go(online,'packs')
    const status = online.locator('#pack-status')
    await status.filter({hasText:'Lessons and audio are ready offline.'}).waitFor()
    await online.locator('[name=course-pack][value=full]').check()
    await online.locator('#pack-save').click()
    await status.filter({hasText:'Pack saved.'}).waitFor({timeout:120000})
    assert.equal(await online.locator('#pack-version').innerText(),version)
    await online.locator('#pack-close').click()
    await go(online,'path')
    await go(online,'pack/0')
    await go(online,'unit/0/0')
    await go(online,'start')
    await online.locator('#courseAnswer').pressSequentially('a')
    await go(online,'pauseCourse')
    await online.locator('[data-act=course]').first().waitFor()
    await online.evaluate(()=>nextWrite)
    await online.close()
    await stop()
    await context.setOffline(true)
    const offline = await context.newPage()
    const response = await offline.goto(base)
    assert(response?.ok() && response.fromServiceWorker(),'New offline tab did not load via the worker')
    await course(offline)
    const answer = offline.locator('#courseAnswer')
    await answer.waitFor()
    assert.equal(await answer.inputValue(),'a','Saved kana draft did not survive closing the original tab')
    await go(offline,'check')
    await offline.getByRole('heading',{name:'Correct',exact:true}).waitFor()
    assert.equal(await offline.evaluate(()=>navigator.onLine),false)
    const actual = await cachedAudio(offline)
    assert.deepEqual(actual.sort(),expected.sort(),'Saved recordings differ from the supplied web ZIP')
    assert.deepEqual(errors,[])
    console.log('PASS web ZIP '+version+' · offline new-tab draft resumed and graded · all '+actual.length+' cached recordings match ZIP bytes')
  } finally {
    await stop()
    await browser.close()
  }
}

test().catch(error=>{console.error(error);process.exitCode=1})

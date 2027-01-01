// CHROME=<local Chromium> PLAYWRIGHT_CORE=<package path> node install-check.cjs
// Real service worker and IndexedDB, disposable browser, loopback only.
// This tests pack installation and restart, not OS launcher installation.
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const file = name => fs.readFileSync(path.join(__dirname, name))
const original = file('index.html').toString()
const current = original.match(/Japanese Learning App · ([\d.]+)/)[1]
const version = '42.0.0'
const update = original.replace('Japanese Learning App · ' + current, 'Japanese Learning App · ' + version)
assert.notEqual(original, update)
const types = {html:'text/html; charset=utf-8', js:'text/javascript', css:'text/css',
  mp3:'audio/mpeg', png:'image/png', webmanifest:'application/manifest+json'}

async function run() {
  let release = 'original'
  const server = http.createServer((req, res) => {
    const name = req.url.slice(1) || 'index.html'
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', types[name.split('.').pop()] || 'application/octet-stream')
    if (name === 'index.html') {
      if (release === 'broken') return res.end(update.replace('</html>', '<script src="missing-piece.js"></script></html>'))
      return res.end(release === 'original' ? original : update)
    }
    if (name === 'sw.js' && release === 'repaired') {
      return res.end(file(name).toString().replace(/const revision = '[^']+'/, "const revision = 'install-test'"))
    }
    if (!/^(?:[\w-]+\.(?:js|css)|app\.webmanifest|icons\/\d+\.png|audio\/(?:lesson\/)?[\w-]+\.mp3)$/.test(name)
        || name === 'missing-piece.js' || !fs.existsSync(path.join(__dirname,name))) {
      return res.writeHead(404).end()
    }
    res.end(file(name))
  })
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0,'127.0.0.1',resolve)
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    const page = await browser.newPage({viewport:{width:390,height:844}})
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(20000)
    const open = () => page.locator('[data-act="course"]').first().click()
    const act = id => page.locator('[data-path="' + id + '"]').first().click()
    const pack = id => page.locator('#pack-' + id)
    const status = text => pack('status').filter({hasText:text}).waitFor({timeout:120000})
    const ready = 'Lessons and audio are ready offline.'
    const dialog = async expected => {
      await act('tools')
      await act('packs')
      await status(ready)
      assert.equal(await pack('version').innerText(), expected)
    }
    const draft = 'synthetic answer in progress'
    const field = page.locator('#courseAnswer')
    async function verifyDraft() {
      await open()
      await field.waitFor()
      assert.equal(await field.inputValue(), draft)
      assert.equal(await page.evaluate(() => data.course.events.length), 0)
    }
    await page.goto(origin)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:120000})
    await open()
    await act('pack/0')
    await act('unit/0/0')
    await act('start')
    await field.fill(draft)
    await dialog(current)

    // The dependency fails when the learner tries to save a newer course.
    release = 'broken'
    await pack('updates').click()
    await status('Version ' + version + ' is available')
    await pack('save').click()
    await status('missing-piece.js')
    await pack('check').click()
    await status(ready)
    assert.equal(await pack('version').innerText(), current)
    await page.context().setOffline(true)
    await page.reload()
    await verifyDraft()
    await dialog(current)

    // Publish a corrected test course with a new worker. Activate it through
    // the waiting worker's restart button, then shut the origin down.
    await page.context().setOffline(false)
    release = 'repaired'
    await pack('updates').click()
    await status('Pack saved. Restart when you finish your session.')
    assert.equal(await pack('version').innerText(), version)
    assert(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting))
    await Promise.all([page.waitForEvent('load'), pack('restart').click()])
    await verifyDraft()
    assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), false)
    await dialog(version)
    await page.locator('[name="course-pack"][value="custom"]').check()
    const choice = id => page.locator('#pack-choices [value="' + id + '"]')
    await choice('lesson-1').check()
    await pack('auto').check()
    await pack('save').click()
    await status('Pack saved.')
    assert.match(await pack('audio').innerText(), /^[1-9]\d?\/102$/)
    assert.equal(await choice('greetings').isChecked(), false)
    assert.equal(await page.evaluate(() => document.querySelector('#course-packs').scrollWidth <=
      document.querySelector('#course-packs').clientWidth), true)
    await page.evaluate(() => Object.defineProperty(navigator, 'connection', {
      configurable:true, value:{type:'cellular', effectiveType:'4g'}
    }))
    await pack('close').click()
    await act('packs')
    await status('Pack saved.')
    assert.match(await pack('paused').innerText(), /connection/)
    assert(!await choice('greetings').isChecked())
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'connection', {configurable:true, value:{type:'wifi', effectiveType:'4g'}})
      Object.defineProperty(navigator.storage, 'estimate', {configurable:true, value:async () => ({quota:200,usage:199})})
    })
    await pack('close').click()
    await page.waitForFunction(() => !document.querySelector('#course-packs').open)
    await act('packs')
    await status('Pack saved.')
    assert.match(await pack('paused').innerText(), /storage/)
    assert(!await choice('greetings').isChecked())
    await page.evaluate(() => {
      Object.defineProperty(navigator.storage, 'estimate', {configurable:true, value:async () => ({quota:1e9,usage:0})})
    })
    await pack('close').click()
    // The current recommendation is Greetings. Wait for the opted-in addition
    // before disconnecting, then verify both choices after a cold offline load.
    const savedIds = async () => {
      const response = await caches.match('./.pack-install-test')
      return Object.keys((await response.json()).selection).sort()
    }
    const deadline = Date.now() + 15000
    let saved = await page.evaluate(savedIds)
    while (saved.length < 2 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 250))
      saved = await page.evaluate(savedIds)
    }
    assert.deepEqual(saved, ['greetings','lesson-1'])
    await page.context().setOffline(true)
    server.close()
    server.closeAllConnections()
    await page.reload()
    await verifyDraft()
    await act('tools')
    await act('packs')
    await status('Lessons and selected audio are ready offline.')
    assert.equal(await pack('version').innerText(), version)
    assert(await choice('lesson-1').isChecked())
    assert.deepEqual(await page.evaluate(savedIds), saved)
    assert(await choice('greetings').isChecked())
    assert(!await choice('numbers').isChecked())
    assert(await pack('auto').isChecked())
    for (const [prefix, saved] of [['greetings',true],['lesson-1',true],['numbers',false]]) {
      assert.equal(await page.evaluate(async prefix => {
        const path = Object.values(window.CourseAudio).find(path => path.startsWith('audio/lesson/' + prefix + '-'))
        if (!path) throw Error('Missing fixture for ' + prefix)
        return fetch(path).then(response => response.ok, () => false)
      }, prefix), saved)
    }
    await pack('check').click()
    await status('Lessons and selected audio are ready offline.')
    await pack('close').click()
    await act('resume')
    assert.equal(await field.inputValue(), draft)
    assert.deepEqual(errors, [])
    console.log('Chromium passed installation, rollback, restart, draft recovery, selective audio and automatic next-lesson download.')
  } finally {
    server.close()
    server.closeAllConnections()
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })

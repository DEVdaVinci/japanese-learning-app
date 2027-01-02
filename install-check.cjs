// CHROME=<local Chromium> PLAYWRIGHT_CORE=<package path> node install-check.cjs
// Real service worker and IndexedDB, disposable browser, loopback only.
// This tests pack installation and restart, not OS launcher installation.
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fixtures = new Map()
function file(name) {
  if (!fixtures.has(name)) fixtures.set(name, fs.readFileSync(path.join(__dirname, name)))
  return fixtures.get(name)
}
const original = file('index.html').toString()
const current = original.match(/Japanese Learning App · ([\d.]+)/)[1]
const version = '42.0.0'
const update = original.replace('Japanese Learning App · ' + current, 'Japanese Learning App · ' + version)
  .replace('name="course-version" content="' + current + '"', 'name="course-version" content="' + version + '"')
assert.notEqual(original, update)
const types = {html:'text/html; charset=utf-8', js:'text/javascript', css:'text/css',
  mp3:'audio/mpeg', png:'image/png', webmanifest:'application/manifest+json'}

async function patchUpgrade(browser, origin, previous, publish) {
  // Model the previous page's unversioned draft and missing pending-update
  // controls. A fresh context keeps this fixture out of the main install test.
  const page = await browser.newPage({viewport:{width:390,height:844}})
  const open = () => page.locator('[data-act="course"]').first().click()
  const act = id => page.locator('[data-path="' + id + '"]').first().click()
  const draft = 'synthetic legacy draft'
  await page.goto(origin)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:90000})
  await open()
  await act('pack/5')
  await act('unit/5/0')
  await act('start')
  await page.locator('#courseAnswer').fill(draft)
  await act('tools')
  await page.evaluate(() => save())
  assert.equal(await page.evaluate(() => data.course.session.courseVersion), previous === '0.5.1' ? undefined : previous)
  publish()
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    await reg.update()
    if (reg.waiting) return
    const worker = reg.installing
    if (!worker) throw Error('Missing update worker')
    await new Promise((resolve, reject) => {
      worker.onstatechange = () => {
        if (worker.state === 'installed') resolve()
        if (worker.state === 'redundant') reject(Error('Worker installation failed'))
      }
    })
  })
  await page.goto('about:blank')
  await page.context().setOffline(true)
  await page.goto(origin)
  await open()
  assert.equal(await page.locator('#courseAnswer').inputValue(), draft)
  assert.equal(await page.evaluate(() => window.fixtureScoring), previous)
  assert.equal(await page.evaluate(() => window.Packs.version), previous)
  await act('tools')
  await act('packs')
  await page.locator('#pack-activity').waitFor()
  assert(await page.locator('#pack-restart').isHidden())
  await page.locator('#pack-later').click()
  await act('end')
  await act('tools')
  await act('packs')
  await Promise.all([page.waitForEvent('load'), page.locator('#pack-restart').click()])
  await open()
  assert.equal(await page.evaluate(() => window.Packs.version), current)
  assert.equal(await page.evaluate(() => window.fixtureScoring), current)
  assert.deepEqual(await page.evaluate(() => ['0.5.2','0.5.3','0.5.4','41.0.0'].map(v => window.Packs.accepts(v))), [true,true,true,false])
  await page.context().close()
}

async function run() {
  let release = 'original'
  const server = http.createServer((req, res) => {
    const name = req.url.slice(1) || 'index.html'
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', types[name.split('.').pop()] || 'application/octet-stream')
    if (['0.5.1','0.5.2','0.5.3'].includes(release)) {
      const legacy = release === '0.5.1'
      if (name === 'index.html') {
        const old = original.replace('· ' + current, '· ' + release)
          .replace('name="course-version" content="' + current + '"', 'name="course-version" content="' + release + '"')
        return res.end(legacy ? old.replace(/<meta name="course-version"[^>]+>/, '') : old)
      }
      if (name === 'sw.js') return res.end(file(name).toString().replace(/const revision = '[^']+'/, "const revision = '" + (legacy ? '4' : release) + "'"))
      if (legacy && name === 'install.js') return res.end('navigator.serviceWorker.register("./sw.js");window.Packs={open(){throw Error("Legacy dialog")}}')
      if (name === 'grading.js') return res.end(file(name) + '\nwindow.fixtureScoring="' + release + '"')
      if (name.startsWith('audio/')) return res.end('synthetic recording ' + release)
    }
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
    // Loopback fixtures distinguish release bytes even with identical URLs.
    const build = release === 'original' ? current : version
    if (name === 'grading.js') return res.end(file(name) + '\nwindow.fixtureScoring="' + build + '"')
    if (name === 'course.js' && build === version) {
      return res.end(file(name) + '\nwindow.Course.find(p=>p.id==="lesson-2").units[0].questions.find(q=>q.skill==="listening").answers=["fixture replacement key"]')
    }
    if (name.startsWith('audio/')) return res.end('synthetic recording ' + build)
    res.end(file(name))
  })
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0,'127.0.0.1',resolve)
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    for (const previous of ['0.5.1','0.5.2','0.5.3']) {
      release = previous
      await patchUpgrade(browser, origin, previous, () => { release = 'original' })
    }
    const page = await browser.newPage({viewport:{width:390,height:844}})
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(20000)
    const open = () => page.locator('[data-act="course"]').first().click()
    const act = id => page.locator('[data-path="' + id + '"]').first().click()
    const pack = id => page.locator('#pack-' + id)
    const status = async text => {
      try {
        await pack('status').filter({hasText:text}).waitFor({timeout:30000})
      } catch (error) {
        throw Error('Expected ' + text + ', saw ' + await pack('status').innerText(), {cause:error})
      }
    }
    const ready = 'Lessons and audio are ready offline.'
    const dialog = async expected => {
      await act('tools')
      await act('packs')
      await status(ready)
      assert.equal(await pack('version').innerText(), expected)
    }
    const checkRelease = async expected => {
      const active = await page.evaluate(async () => ({
        page: document.querySelector('footer').innerText,
        release: window.Packs.version,
        key: window.Course.find(p => p.id==='lesson-2').units[0].questions.find(q => q.skill==='listening').answers[0],
        rules: window.fixtureScoring,
        clip: await (await fetch('audio/lesson/lesson-2-1-listen.mp3')).text()
      }))
      assert(active.page.includes(expected))
      assert.equal(active.release, expected)
      assert.equal(active.key === 'fixture replacement key', expected === version)
      assert.equal(active.rules, expected)
      assert.equal(active.clip, 'synthetic recording ' + expected)
    }
    const draft = 'synthetic answer in progress'
    const field = page.locator('#courseAnswer')
    async function verifyDraft() {
      await open()
      await field.waitFor()
      assert.equal(await field.inputValue(), draft)
      assert.equal(await page.evaluate(() => data.course.events.length), 2)
    }
    await page.goto(origin)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout:120000})
    await open()
    await act('pack/5')
    await act('unit/5/0')
    await act('start')
    for (let i = 0; i < 2; i++) {
      await act('pass')
      await act('next')
    }
    await page.locator('[data-path="audio"]').waitFor()
    await field.fill(draft)
    // Simulate a transferred activity whose release is absent on this host.
    // The wrong release must not replace the local pack or its history.
    await page.evaluate(() => { data.course.session.courseVersion = '41.0.0' })
    await dialog(current)
    assert.match(await pack('required').innerText(), /41\.0\.0/)
    await pack('reinstall').click()
    await status('Resume version 41.0.0')
    assert.equal(await pack('version').innerText(), current)
    await pack('close').click()
    await page.evaluate(async () => {
      data.course.session.courseVersion = window.Packs.version
      await save()
    })
    await dialog(current)
    await page.locator('[name="course-pack"][value="lessons"]').check()
    await pack('save').click()
    await status('unfinished activity')
    await pack('check').click()
    await status(ready)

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
    assert.equal(await page.evaluate(() => data.course.session.courseVersion), current)
    await dialog(current)

    // A new worker and release arrive mid-answer. Even closing the last
    // tab must keep the original page, grading code and clip together.
    await page.context().setOffline(false)
    release = 'repaired'
    await pack('updates').click()
    await status('Version ' + version + ' is saved.')
    assert.equal(await pack('version').innerText(), current)
    assert(await pack('restart').isHidden())
    assert(await pack('activity').isVisible())
    assert(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting))
    await pack('later').click()
    await checkRelease(current)
    await page.goto('about:blank')
    await page.context().setOffline(true)
    await page.goto(origin)
    await verifyDraft()
    await checkRelease(current)
    assert.equal(await page.evaluate(() => data.course.session.courseVersion), current)
    await act('end')
    await act('tools')
    await act('packs')
    await status('Version ' + version + ' is saved.')
    // Browser storage loses one staged dependency. Active study must remain
    // available and a retry must rebuild just the staged candidate.
    await page.evaluate(async () => {
      const response = await caches.match('./.pack-install-test')
      const {pending} = await response.json()
      if (!await (await caches.open(pending.name)).delete('./study.js')) throw Error('Missing staged fixture')
    })
    await pack('check').click()
    await status('is missing study.js')
    assert(await pack('restart').isHidden())
    assert.equal(await pack('save').innerText(), 'Repair update')
    await checkRelease(current)
    await page.context().setOffline(false)
    await pack('save').click()
    await status('Version ' + version + ' is saved.')
    await page.context().setOffline(true)
    await Promise.all([page.waitForEvent('load'), pack('restart').click()])
    await open()
    await checkRelease(version)
    assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), false)
    await page.context().setOffline(false)
    await dialog(version)
    await page.locator('[name="course-pack"][value="custom"]').check()
    const choice = id => page.locator('#pack-choices [value="' + id + '"]')
    await choice('lesson-1').check()
    await pack('auto').check()
    page.once('dialog', prompt => prompt.dismiss())
    await pack('save').click()
    assert.equal(await pack('audio').innerText(), '102/102')
    page.once('dialog', prompt => prompt.accept())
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
    await status('Lessons and selected audio are ready offline.')
    assert.match(await pack('paused').innerText(), /connection/)
    assert(!await choice('greetings').isChecked())
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'connection', {configurable:true, value:{type:'wifi', effectiveType:'4g'}})
      Object.defineProperty(navigator.storage, 'estimate', {configurable:true, value:async () => ({quota:200,usage:199})})
    })
    await pack('close').click()
    await page.waitForFunction(() => !document.querySelector('#course-packs').open)
    await act('packs')
    await status('Lessons and selected audio are ready offline.')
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
    await act('path')
    await act('pack/0')
    await act('unit/0/0')
    await act('start')
    await field.fill(draft)
    await act('tools')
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

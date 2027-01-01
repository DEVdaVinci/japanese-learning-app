// Set CHROME and PLAYWRIGHT_CORE as for browser-check.cjs, then node integrity-test.cjs.
// Only the two local builds are served. Each test owns a new, disposable browser context.
const {test, before, after} = require('node:test')
const assert = require('node:assert/strict')
const {isDeepStrictEqual} = require('node:util')
const {createHash} = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const previous = path.resolve(__dirname, process.env.PREVIOUS_HTML || '../Japanese-Learning-App/index.html')
const current = path.join(__dirname, 'index.html')
const origin = 'https://integrity.invalid/study/'
const start = Date.UTC(2026, 4, 10, 12)
const week = 7 * 86400000
const missing = new Set()
let browser
before(async () => {
  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME})
})
after(async () => { await browser?.close() })

async function fixture(t, html = current) {
  const context = await browser.newContext({
    viewport: {width: 375, height: 800}, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block'
  })
  const errors = new Set()
  t.after(async () => {
    await context.close()
    assert.deepEqual([...errors], [], 'Page errors')
  })
  context.setDefaultTimeout(8000)
  context.setDefaultNavigationTimeout(30000)
  context.on('page', page => page.on('pageerror', e => errors.add(e.stack || String(e))))
  const types = {js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json'}
  await context.route('**/*', route => {
    const request = route.request()
    const url = request.url()
    if (url === origin) return route.fulfill({body: fs.readFileSync(html), contentType: 'text/html; charset=utf-8'})
    const name = url.slice(origin.length).split('?')[0]
    if (url.startsWith(origin) && /^[\w.-]+\.(js|css|webmanifest)$/.test(name)) {
      const file = path.join(path.dirname(html), name)
      if (fs.existsSync(file)) return route.fulfill({body: fs.readFileSync(file), contentType: types[name.split('.').pop()]})
    }
    if (['script', 'stylesheet'].includes(request.resourceType())) missing.add(url)
    return route.abort()
  })
  async function open() {
    const page = await context.newPage()
    await page.clock.setFixedTime(start)
    await page.goto(origin)
    await page.locator('main h1').first().waitFor()
    return page
  }
  const page = await open()
  return {page, open, async upgrade() {
    assert.notEqual(previous, current)
    html = current
    await page.reload()
    await page.locator('main h1').first().waitFor()
  }}
}

// Read both stores in a single transaction on an independent connection. Keep keys
// to detect rewrites even when the visible contact count would stay the same.
async function snapshot(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('jla-study')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['state', 'practice'])
      const state = tx.objectStore('state')
      const practice = tx.objectStore('practice')
      const names = state.getAllKeys(), values = state.getAll()
      const keys = practice.getAllKeys(), events = practice.getAll()
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => {
        const rows = Object.fromEntries(names.result.map((key, i) => [key, values.result[i]]))
        resolve({version: db.version, ...rows, keys: keys.result, practice: events.result})
      }
      db.close()
    }
  }))
}

function same(actual, expected, message) {
  // A single snapshot includes the entire bundled vocabulary. Keep failures readable.
  assert.ok(isDeepStrictEqual(actual, expected), message)
}
const control = (page, action) => page.locator('[data-act="' + action + '"]').first()
async function act(page, action) {
  const button = control(page, action)
  // A successful legacy action commits before replacing the current controls.
  const old = await button.elementHandle()
  await button.click()
  await old.waitForElementState('hidden')
}
const course = (page, action) => page.locator('[data-path="' + action + '"]').first().click()
async function answer(page, value) {
  await page.locator('#entry').fill(value)
  await act(page, 'checkPractice')
  await act(page, 'nextPractice')
}

const words = [['ねこ', 'cat'], ['いぬ', 'dog']]
async function addList(page, name) {
  await act(page, 'new')
  await page.locator('#name').fill(name)
  await page.locator('#pairs').fill(words.map(w => w.join(',')).join('\n'))
  await act(page, 'add')
  assert.equal(await page.locator('main h1').first().innerText(), name)
}

async function round(page, kind) {
  for (let i = 0; i < words.length; i++) {
    const cue = await page.locator('main .center[lang]').innerText()
    const word = words.find(pair => pair.includes(cue))
    assert.ok(word, 'Unknown cue ' + cue)
    if (kind === 'choice') await page.getByRole('radio', {name: word[1], exact: true}).check()
    else await page.locator('[data-row]').fill(kind === 'meaning' ? word[1] : word[0])
    await act(page, 'commit')
  }
  assert.match(await page.locator('main h1').innerText(), /2 of 2 correct/)
  await act(page, 'advance')
}

async function reports(page) {
  // Include collapsed session notes and the entire contact history, with a fixed
  // clock so relative dates and elapsed times have the same meaning in each build.
  const read = async () => (await page.locator('main').textContent()).replace(/\s+/g, ' ').trim()
  await act(page, 'progress')
  const progress = await read()
  assert.match(progress, /Day 7 correct\s*2\/2/)
  const details = []
  for (let i = 0; i < words.length; i++) {
    await act(page, 'word-' + i)
    details.push(await read())
    assert.match(details[i], /Latest delayed answer · correct/)
    await act(page, 'progress')
  }
  return {progress, details}
}

test('upgrade preserves completed sessions, day-seven metrics and both word reports', async t => {
  const {page, upgrade} = await fixture(t, previous)
  await addList(page, 'Integrity lesson')
  await act(page, 'start')
  for (const [i, [kana, english]] of words.entries()) {
    await page.clock.setFixedTime(start + (i + 1) * 5000)
    await act(page, 'card')
    await answer(page, english)
    await answer(page, kana)
  }
  for (const [i, value] of words.flat().entries()) await page.locator('[data-row]').nth(i).fill(value)
  await act(page, 'check')
  await act(page, 'advance')
  for (const kind of ['choice', 'meaning', 'spelling']) await round(page, kind)
  await page.clock.setFixedTime(start + week + 60000)
  await act(page, 'today')
  await act(page, 'review')
  await round(page, 'review')
  const legacy = await reports(page)
  const before = await snapshot(page)
  assert.equal(before.version, 1)
  assert.equal(before.local.sessions.length, 2)
  await upgrade()
  same(await snapshot(page), before, 'Upgrade changed IndexedDB before any interaction')
  assert.deepEqual(await reports(page), legacy)
  const after = await snapshot(page)
  same(after.local.sessions, before.local.sessions, 'Session history changed')
  same(after.practice, before.practice, 'Practice events changed')
  assert.deepEqual(after.keys, before.keys)
})

test('paused legacy exercise upgrades, resumes its draft and rejects a stale answer atomically', async t => {
  const {page, open, upgrade} = await fixture(t, previous)
  await addList(page, 'Paused lesson')
  await act(page, 'start')
  await act(page, 'card')
  await answer(page, 'cat')
  await page.locator('#entry').fill('ね')
  await act(page, 'pause')
  const paused = await snapshot(page)
  assert.equal(paused.local.run.practice.answer, 'ね')
  await upgrade()
  await control(page, 'resume').waitFor()
  same(await snapshot(page), paused, 'Opening a paused profile overwrote the draft')
  await act(page, 'resume')
  assert.equal(await page.locator('#entry').inputValue(), 'ね')
  const other = await open()
  await act(other, 'resume')
  await answer(other, 'ねこ')
  const winner = await snapshot(other)
  assert.deepEqual(winner.practice.slice(paused.practice.length).map(e => e.kind), ['initial', 'confirmation'])
  // Editing would trigger an autosave conflict first. Submit the existing draft
  // so the rejected transaction actually contains a new practice contact.
  assert.equal(await page.locator('#entry').inputValue(), 'ね')
  await control(page, 'checkPractice').click()
  await page.getByRole('alert').filter({hasText: /Another tab/i}).waitFor()
  same(await snapshot(page), winner, 'Stale tab replaced the winner or appended a contact')
  await page.reload()
  await act(page, 'resume')
  await control(page, 'card').waitFor()
  assert.match(await page.locator('main').innerText(), /いぬ/)
})

const dialog = page => page.getByRole('dialog', {name: /Backup & restore/i})
const button = (page, name) => dialog(page).getByRole('button', {name, exact: true})
const restore = page => button(page, 'Restore and reload')

// Independently encode a synthetic v1 profile, including the old app's paused
// runs that can't reach Tools. Do not depend on the recovery implementation.
function backupFile({local, practice}) {
  const body = {format: 'jla-study', version: 1, createdAt: start, local, practice}
  const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex')
  return JSON.stringify({...body, sha256})
}

async function recovery(page) {
  // The placement entry also exposes Tools without starting an assessment.
  // Exercise Open course separately so an entry-point regression doesn't mask restore failures.
  await control(page, 'today').waitFor()
  if (!await control(page, 'course').count()) await act(page, 'today')
  await course(page, 'assess')
  await course(page, 'tools')
  await course(page, 'recovery')
  await dialog(page).getByRole('button', {name: 'Close'}).waitFor()
}

async function exportBackup(page) {
  await button(page, 'Export backup').click()
  // The collapsed paste form has the same label while the export is being prepared.
  const text = await dialog(page).getByRole('textbox', {name: 'Backup JSON'}).inputValue()
  const {sha256, ...body} = JSON.parse(text)
  assert.equal(sha256, createHash('sha256').update(JSON.stringify(body)).digest('hex'))
  await button(page, 'Back').click()
  return text
}

async function upload(page, text) {
  await dialog(page).getByLabel('Preview a backup file').setInputFiles({
    name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(text)
  })
}

async function preview(page, text) {
  await upload(page, text)
  await dialog(page).getByRole('table', {name: 'Profile comparison'}).waitFor()
  assert.ok(await restore(page).isDisabled(), 'Restore must require explicit confirmation')
}

async function confirmRestore(page, landing = 'today') {
  await dialog(page).getByRole('checkbox', {name: /Replace my current profile/}).check()
  await Promise.all([page.waitForEvent('load'), restore(page).click()])
  await control(page, landing).waitFor()
}

function checkReplacement(actual, prior, source) {
  assert.equal(actual.local.revision, prior.local.revision + 1)
  assert.equal(actual['recovery.pending'], undefined)
  assert.equal(actual['recovery.last'].revision, actual.local.revision)
  same(actual.local, {...source.local, revision: actual.local.revision}, 'Restored profile differs from backup')
  same(actual.practice, source.practice, 'Missing, reordered or duplicated contacts')
  const rollback = JSON.parse(actual['recovery.previous'])
  same(rollback.local, JSON.parse(JSON.stringify(prior.local)), 'Wrong rollback profile')
  same(rollback.practice, JSON.parse(JSON.stringify(prior.practice)), 'Wrong rollback contacts')
}

test('Open course leads to the recovery dialog from Tools', async t => {
  const {page} = await fixture(t)
  await page.reload()
  await control(page, 'today').waitFor()
  assert.ok(await control(page, 'course').isVisible(), 'Course entry missing on reload')
  await act(page, 'course')
  await course(page, 'tools')
  await course(page, 'recovery')
  await button(page, 'Export backup').waitFor()
})

async function startHiragana(page) {
  await act(page, 'today')
  await course(page, 'assess')
  await course(page, 'path')
  await course(page, 'pack/0')
  await course(page, 'unit/0/0')
  await course(page, 'start')
  await page.locator('#courseAnswer').waitFor()
}

test('Save and close excludes time away from a resumed course attempt', async t => {
  const {page} = await fixture(t)
  await startHiragana(page)
  await page.clock.setFixedTime(start + 2000)
  await page.locator('#courseAnswer').fill('a')
  await course(page, 'pauseCourse')
  await control(page, 'course').waitFor()
  await page.clock.setFixedTime(start + 122000)
  await act(page, 'course')
  assert.equal(await page.locator('#courseAnswer').inputValue(), 'a')
  await page.clock.setFixedTime(start + 125000)
  await course(page, 'check')
  await page.locator('[data-path="next"]').waitFor()
  const {local} = await snapshot(page)
  assert.equal(local.course.events.at(-1).ms, 5000, 'Two seconds before pause plus three after resume')
})

test('paused course and legacy contacts survive replacement, duplicate upload, confirmed replay and rollback', async t => {
  const {page, upgrade} = await fixture(t, previous)
  await addList(page, 'Transfer source')
  await act(page, 'start')
  await act(page, 'card')
  await answer(page, 'cat')
  await act(page, 'pause')
  page.once('dialog', d => d.accept())
  await act(page, 'stop')
  await upgrade()
  await startHiragana(page)
  await page.locator('#courseAnswer').fill('a')
  await course(page, 'check')
  await course(page, 'next')
  await page.locator('#courseAnswer').fill('あ')
  await course(page, 'pauseCourse')
  await control(page, 'course').waitFor()
  await page.reload()
  await act(page, 'today')
  await course(page, 'assess')
  await course(page, 'resume')
  assert.equal(await page.locator('#courseAnswer').inputValue(), 'あ')
  await course(page, 'pauseCourse')
  await control(page, 'course').waitFor()
  await recovery(page)
  const file = await exportBackup(page)
  const source = JSON.parse(file)
  assert.equal(source.local.course.session.draft, 'あ')
  assert.equal(source.local.course.events.length, 1)
  assert.ok(source.practice.length > 0)
  await button(page, 'Close').click()

  // Create a genuinely different log and profile before restoring the earlier file.
  await act(page, 'today')
  await act(page, 'start')
  await act(page, 'card')
  await act(page, 'pause')
  page.once('dialog', d => d.accept())
  await act(page, 'stop')
  await act(page, 'today')
  await recovery(page)
  const prior = await snapshot(page)
  assert.ok(prior.practice.length > source.practice.length)
  await preview(page, file)
  const staged = await snapshot(page)
  same(staged.local, prior.local, 'Preview replaced the active profile')
  same(staged.practice, prior.practice, 'Preview changed the practice log')
  await confirmRestore(page)
  checkReplacement(await snapshot(page), prior, source)

  await recovery(page)
  const beforeDuplicate = await snapshot(page)
  await upload(page, file)
  await dialog(page).getByRole('status').filter({hasText: /already matches/i}).waitFor()
  same(await snapshot(page), beforeDuplicate, 'Duplicate restore wrote to IndexedDB')
  await button(page, 'Close').click()
  await act(page, 'today')
  await addList(page, 'Newer work')
  await recovery(page)
  const newer = await snapshot(page)
  await preview(page, file)
  await dialog(page).getByText(/already restored/i).waitFor()
  await confirmRestore(page)
  checkReplacement(await snapshot(page), newer, source)

  await recovery(page)
  const beforeUndo = await snapshot(page)
  await button(page, 'Preview before last restore').click()
  await confirmRestore(page)
  checkReplacement(await snapshot(page), beforeUndo, JSON.parse(JSON.stringify(newer)))
})

test('a second device restores a paused legacy draft and rejects a damaged queue even with a valid checksum', async t => {
  const {page: source} = await fixture(t, previous)
  await addList(source, 'Unfinished transfer')
  await act(source, 'start')
  await act(source, 'card')
  await answer(source, 'cat')
  await source.locator('#entry').fill('ね')
  await act(source, 'pause')
  const file = backupFile(await snapshot(source))
  const original = JSON.parse(file)
  assert.equal(original.local.run.practice.answer, 'ね')

  const {page, open} = await fixture(t)
  await recovery(page)
  const stale = await open()
  const before = await snapshot(page)
  const damaged = JSON.parse(file)
  damaged.local.run.queue[0] = damaged.local.run.words.length
  await upload(page, backupFile(damaged))
  await dialog(page).getByRole('alert').filter({hasText: /invalid study data/i}).waitFor()
  assert.equal(await restore(page).count(), 0)
  same(await snapshot(page), before, 'Malformed exercise changed the destination')

  await preview(page, file)
  const paused = dialog(page).getByRole('row', {name: /Paused lesson/i})
  assert.deepEqual(await paused.getByRole('cell').allTextContents(), ['No', 'Yes'])
  await confirmRestore(page, 'resume')
  const restored = await snapshot(page)
  checkReplacement(restored, before, original)
  assert.notEqual(original.local.revision, restored.local.revision, 'Use distinct source and destination revisions')
  await control(stale, 'start').click()
  await stale.getByRole('alert').filter({hasText: /Another tab/i}).waitFor()
  same(await snapshot(page), restored, 'Stale tab overwrote the restored draft')
  await act(page, 'resume')
  assert.equal(await page.locator('#entry').inputValue(), 'ね')
  await answer(page, 'ねこ')
  await control(page, 'card').waitFor()
  const continued = await snapshot(page)
  same(continued.practice.slice(0, original.practice.length), original.practice, 'Resuming rewrote earlier contacts')
  assert.deepEqual(continued.practice.slice(original.practice.length).map(e => e.kind), ['initial', 'confirmation'])
  assert.equal(continued.practice.at(-2).ok, true)
})

test('damaged files cannot stage a restore or overwrite a good device backup', async t => {
  const {page} = await fixture(t)
  await addList(page, 'Known good')
  await recovery(page)
  await button(page, 'Save device backup').click()
  await dialog(page).getByRole('status').filter({hasText: /device backup saved/i}).waitFor()
  const file = await exportBackup(page)
  const before = await snapshot(page)
  assert.ok(before['recovery.saved'])
  for (const [bad, message] of [
    [file.slice(0, -20), /incomplete|unreadable/i],
    [file.replace('Known good', 'Corrupted'), /checksum mismatch/i]
  ]) {
    await upload(page, bad)
    await dialog(page).getByRole('alert').filter({hasText: message}).waitFor()
    assert.equal(await restore(page).count(), 0)
    same(await snapshot(page), before, 'Corrupt upload changed stored data')
  }
  await button(page, 'Preview device backup').click()
  await dialog(page).getByRole('status').filter({hasText: /already matches/i}).waitFor()
  same(await snapshot(page), before, 'Device copy changed after rejected uploads')
})

test('reject a course missing its question queue even when the checksum is valid', async t => {
  const {page} = await fixture(t)
  await recovery(page)
  const before = await snapshot(page)
  const damaged = JSON.parse(await exportBackup(page))
  damaged.local.course.session = {kind: 'Lesson', pos: 0, results: [], version: 1}
  await upload(page, backupFile(damaged))
  const result = dialog(page).locator('[role=alert], h3').filter({hasText: /invalid|compare profiles/i})
  assert.match(await result.innerText(), /invalid/i, 'Recovery offered to restore a course without a question queue')
  same(await snapshot(page), before, 'A malformed course was staged for restore')
})

async function pendingRestore(page) {
  await recovery(page)
  const file = await exportBackup(page)
  await button(page, 'Close').click()
  await act(page, 'today')
  await addList(page, 'Keep until confirmed')
  await recovery(page)
  await preview(page, file)
  return file
}

test('a competing save after preview prevents replacement of newer work', async t => {
  const {page, open} = await fixture(t)
  await pendingRestore(page)
  const other = await open()
  await act(other, 'start')
  await act(other, 'card')
  await act(other, 'pause')
  const winner = await snapshot(other)
  await dialog(page).getByRole('checkbox').check()
  await restore(page).click()
  await dialog(page).getByRole('alert').filter({hasText: /changed|newer/i}).waitFor()
  same(await snapshot(page), winner, 'Conflicting restore changed the newer save or its backup')
})

test('an unfinished preview reopens after reload without applying it', async t => {
  const {page} = await fixture(t)
  const file = await pendingRestore(page)
  const staged = await snapshot(page)
  assert.equal(staged['recovery.pending'].file, file)
  await page.reload()
  await recovery(page)
  const panel = dialog(page)
  const notice = panel.locator('[role=status], [role=alert]').filter({hasText: /resumed|changed/i}).first()
  assert.match(await notice.innerText(), /resumed/i)
  assert.ok(await restore(page).isDisabled())
  await button(page, 'Discard preview').click()
  await panel.getByRole('status').filter({hasText: /preview discarded/i}).waitFor()
  const after = await snapshot(page)
  assert.equal(after['recovery.pending'], undefined)
  same(after.local.lists, staged.local.lists, 'Unconfirmed preview replaced a list')
  same(after.practice, staged.practice, 'Unconfirmed preview replaced practice')
})

test('both builds loaded their requested scripts and stylesheets locally', () => {
  assert.deepEqual([...missing], [])
})

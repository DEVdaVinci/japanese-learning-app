import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const window = {}
vm.runInNewContext(readFileSync('voice.js', 'utf8'), { window })
const { settingsFor, expired, size, reason, DAY, MB } = window.Voice._test
assert.equal(typeof window.Voice.open, 'function')
assert.equal(settingsFor().days, 30)
assert.equal(settingsFor().maxMB, 100)
assert.equal(settingsFor({ days: -1, maxMB: 0, rule: 'bad' }).rule, 'all')
assert.equal(settingsFor({ days: 7, maxMB: 2, rule: 'milestone' }).days, 7)
const now = 100 * DAY
const s = settingsFor()
assert.equal(expired({ created: now - 30 * DAY }, s, now), true)
assert.equal(expired({ created: now - 30 * DAY + 1 }, s, now), false)
const take = { prompt: 'synthetic', skill: 'speaking', blob: { size: MB }, milestone: false }
assert.equal(size([take, take]), 2 * MB)
assert.equal(reason([], s, take), '')
assert.match(reason([], { ...s, rule: 'milestone' }, take), /milestone/)
assert.equal(reason([], { ...s, rule: 'milestone' }, { ...take, milestone: true }), '')
assert.match(reason([take], { ...s, rule: 'first' }, take), /first take/i)
assert.equal(reason([take], { ...s, rule: 'first' }, { ...take, skill: 'listening' }), '')
assert.match(reason([take], { ...s, maxMB: 1 }, take), /limit/i)
assert.match(reason([], s, { ...take, blob: { size: 0 } }), /empty/i)

const { comparison, retention, metadata, microphoneError } = window.Voice._test
const row = (id, age, extra = {}) => ({ ...take, id, created: now - age * DAY, ...extra })
const source = row(1, 40)
const ordinary = row(2, 31)
const marker = row(3, 30, { milestone: true, reference: 1 })
const recent = row(4, 5)
const latest = row(5, 0)
const library = [recent, source, latest, marker, ordinary]
assert.equal(expired(marker, s, now), false)
const plan = retention(library, s, now)
assert.equal(plan.remove.length, 1)
assert.equal(plan.remove[0], ordinary)
assert.equal(plan.risk[0], source)
assert.equal(plan.links.get(1)[0], marker)
const boundary = row(6, 23)
const upcoming = retention([boundary, row(7, 22), marker, source], s, now)
assert.equal(upcoming.soon.length, 1)
assert.equal(upcoming.soon[0], boundary)
assert.equal(retention([source, marker, row(9, 1, { milestone: true, reference: 1 })], s, now).links.get(1).length, 2)
assert.equal(retention([source, { ...marker, reference: null }], s, now).remove[0], source)
assert.equal(retention([source, { ...marker, milestone: false }], s, now).risk.length, 0)
assert.equal(comparison(library, latest, 'first'), source)
assert.equal(comparison(library, latest, 'previous'), recent)
assert.equal(comparison(library, latest, 'milestone'), marker)
assert.equal(comparison(library, latest, 'week'), marker)
assert.equal(comparison(library, latest, 'month'), marker)
assert.equal(comparison(library, marker, 'linked'), source)
assert.equal(comparison([row(7, 40, { skill: 'other' }), row(8, 50, { prompt: 'other' })], latest, 'first'), undefined)
assert.equal(comparison([row(1, 0), latest], latest, 'previous').id, 1)
assert.equal('blob' in metadata(source), false)
assert.equal(size([metadata(marker), source]), 2 * MB)
assert.equal(reason([metadata(source)], { ...s, maxMB: 2 }, marker), '')
assert.match(microphoneError({ name: 'NotAllowedError' }), /denied/)
assert.match(microphoneError({ name: 'NotReadableError' }), /busy/)
console.log('Voice retention, comparison, capacity and microphone checks passed with synthetic data.')

// Optional integration test with a local Chromium installation and isolated origin.
if (process.env.PLAYWRIGHT_CORE) {
  const { createRequire } = await import('node:module')
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE)
  const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 350, height: 650 }, serviceWorkers: 'block' })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Synthetic voice checks</title>' }))
    await page.goto('https://voice.invalid/')
    await page.addScriptTag({ content: readFileSync('voice.js', 'utf8') })
    await page.evaluate(async () => {
      const request = indexedDB.open('jla-voice', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        const takes = db.createObjectStore('takes', { keyPath: 'id', autoIncrement: true })
        db.createObjectStore('settings').put({ days: 7, maxMB: 2, rule: 'all' }, 'preferences')
        for (const age of [50, 40, 4]) {
          takes.add({ prompt: 'synthetic', skill: 'speaking', created: Date.now() - age * 86400000,
            blob: new Blob(['synthetic']), milestone: age === 40 })
        }
      }
      await new Promise((resolve, reject) => {
        request.onsuccess = () => { request.result.close(); resolve() }
        request.onerror = () => reject(request.error)
      })
      window.tracksStopped = 0
      window.reports = []
      window.requests = 0
      window.openTest = () => Voice.open({ prompt: 'synthetic', skill: 'speaking', example: 'テスト',
        onPractice: result => reports.push(result) })
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => {
        requests++
        return new Promise((resolve, reject) => {
          window.grant = () => resolve({ getTracks: () => [{ stop: () => tracksStopped++ }] })
          window.deny = () => reject(new DOMException('Denied', 'NotAllowedError'))
        })
      } })
      window.MediaRecorder = class {
        state = 'inactive'
        start() { this.state = 'recording' }
        stop() {
          this.state = 'inactive'
          this.ondataavailable({ data: new Blob(['synthetic audio'], { type: 'audio/mp4' }) })
          queueMicrotask(() => this.onstop())
        }
      }
      await openTest()
    })
    const action = name => page.locator('[data-action="' + name + '"]')
    const click = name => action(name).click()
    const message = async pattern => assert.match(await page.locator('.status').innerText(), pattern)
    assert.equal(await page.locator('dialog:modal').count(), 1)
    assert.equal(await page.locator('.list li').count(), 2)
    assert.equal(await page.locator('.list audio').count(), 0)
    assert.equal(await page.locator('.days').inputValue(), '7')
    assert.equal(await page.evaluate(() => requests), 0)
    assert(await page.evaluate(() => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth))
    await click('record')
    await page.evaluate(() => deny())
    await message(/denied/)
    await click('record')
    // The Android pause hook must skip the system permission prompt.
    assert.equal(await page.locator('dialog.voice-dialog[open] [data-action=stop]:enabled').count(), 0)
    await click('cancel')
    await page.evaluate(() => grant())
    assert.equal(await page.evaluate(() => tracksStopped), 1)
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('dialog.voice-dialog[open] [data-action=stop]:enabled').click()
    await page.locator('.preview').waitFor()
    assert.equal(await page.evaluate(() => tracksStopped), 2)
    await page.locator('.milestone').check()
    await page.locator('.rating').selectOption('3')
    await click('save')
    await page.locator('.list li').nth(2).waitFor()
    assert.deepEqual(await page.evaluate(() => reports), [{ prompt: 'synthetic', skill: 'speaking', rating: 3, milestone: true }])
    assert.equal(await page.locator('.preview').getAttribute('src'), null)
    const first = page.locator('.list li').first()
    await first.getByText('Compare', { exact: true }).click()
    await page.locator('.tracks audio').nth(1).waitFor()
    await click('clear')
    page.on('dialog', dialog => dialog.accept())
    await first.getByText('Keep comparison', { exact: true }).click()
    await first.getByText('Remove comparison', { exact: true }).waitFor()
    await page.locator('summary').click()
    await page.locator('.days').fill('1')
    await click('settings')
    await page.locator('.risk').waitFor()
    await click('close')
    await page.evaluate(() => openTest())
    assert.equal(await page.locator('.list li').count(), 3)
    await page.locator('.filter').selectOption('risk')
    assert.equal(await page.locator('.list li').count(), 1)
    await first.getByText(/Compare with milestone from/).click()
    await page.locator('.tracks audio').nth(1).waitFor()
    await click('clear')
    await first.getByText('Delete take', { exact: true }).click()
    await page.getByText('No recordings match this filter.').waitFor()
    await page.locator('.filter').selectOption('all')
    assert.equal(await page.locator('.list li').count(), 2)
    assert.equal(await page.getByText('Remove comparison', { exact: true }).count(), 0)
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').waitFor()
    await page.evaluate(() => document.querySelector('dialog.voice-dialog[open]').close())
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert.equal(await page.evaluate(() => tracksStopped), 3)
    await page.evaluate(() => openTest())
    assert.equal(await page.locator('.list li').count(), 2)
    await click('record')
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'detached' })
    await page.evaluate(() => grant())
    assert.equal(await page.evaluate(() => tracksStopped), 4)
    // No native bridge is required: a hidden page cancels the pending request,
    // and a late permission grant must immediately release its stream.
    await page.evaluate(() => openTest())
    await click('record')
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable:true, value:true })
      document.dispatchEvent(new Event('visibilitychange'))
      grant()
    })
    await page.waitForFunction(() => tracksStopped === 5)
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable:true, value:false }))
    await click('record')
    await page.evaluate(() => grant())
    await page.locator('[data-action=stop]:enabled').waitFor()
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable:true, value:true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(() => tracksStopped === 6)
    await page.locator('.preview').waitFor()
    assert.equal(await page.locator('.list li').count(), 2)
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable:true, value:false }))
    await click('close')
    assert.deepEqual(errors, [])
    console.log('Synthetic v1 upgrade, permission, recording, comparison and cleanup browser checks passed.')
  } finally {
    await browser.close()
  }
}

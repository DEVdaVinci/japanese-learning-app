// Run node continuity-test.cjs with CHROME and PLAYWRIGHT_CORE as in browser-check.cjs.
// Every device owns an empty, disposable browser context. No downloads or OS folders.
const {test, before, after} = require('node:test')
const assert = require('node:assert/strict')
const {isDeepStrictEqual} = require('node:util')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const origin = 'https://continuity.invalid'
const types = {html:'text/html', js:'text/javascript', css:'text/css', webmanifest:'application/manifest+json'}
let browser
before(async () => {
  browser = await chromium.launch({headless:true, executablePath:process.env.CHROME})
})
after(async () => { await browser?.close() })

async function device(t) {
  const context = await browser.newContext({
    viewport:{width:375, height:800}, serviceWorkers:'block', locale:'en-US', timezoneId:'UTC'
  })
  const errors = []
  t.after(async () => {
    await context.close()
    if (t.passed) assert.deepEqual(errors, [], 'Uncaught app errors')
  })
  context.setDefaultTimeout(15000)
  context.setDefaultNavigationTimeout(30000)
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin !== origin || !/^[\w-]+\.(html|js|css|webmanifest)$/.test(name)) return route.abort()
    const file = path.join(__dirname, name)
    if (!fs.existsSync(file)) return route.fulfill({status:404})
    return route.fulfill({path:file, contentType:types[path.extname(file).slice(1)] + '; charset=utf-8'})
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin)
  await page.locator('[data-act="course"]').waitFor()
  return page
}

const course = page => page.locator('[data-act="course"]')
const go = (page, key) => page.locator('[data-path="' + key + '"]').click()
const dialog = page => page.getByRole('dialog', {name:/backup & restore/i})
const button = (page, name) => dialog(page).getByRole('button', {name, exact:true})

async function recovery(page) {
  await go(page, 'tools')
  await go(page, 'recovery')
  await button(page, 'Export backup').waitFor()
}

async function pauseLesson(page, draft) {
  await course(page).click()
  await go(page, 'pack/0')
  await go(page, 'unit/0/0')
  await go(page, 'start')
  await page.locator('#courseAnswer').fill(draft)
  await go(page, 'pauseCourse')
  await course(page).waitFor()
}

// Inspect committed store contents, including all backup slots and contact keys.
// Avoid printing full synthetic profiles in assertion output.
async function snapshot(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const tx = db.transaction(['state','practice'])
    const stores = ['state','practice'].map(name => tx.objectStore(name))
    const reads = stores.map(store => [store.getAllKeys(), store.getAll()])
    tx.onabort = () => reject(tx.error)
    tx.oncomplete = () => resolve(reads.map(([keys, values]) => [keys.result, values.result]))
  }))
}

async function unchanged(page, before) {
  assert.ok(isDeepStrictEqual(await snapshot(page), before), 'A failed or read-only action changed stored data')
}

// Abort after the real write succeeds but before commit. Retry uses native IndexedDB.
async function interruptWrite(page, target) {
  await page.evaluate(target => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function(value, key) {
      const request = put.apply(this, arguments)
      if (this.name === 'state' && key === target) {
        IDBObjectStore.prototype.put = put
        request.addEventListener('success', () => this.transaction.abort())
      }
      return request
    }
  }, target)
}

test('saved answer reopens after reload and records one attempt', async t => {
  const page = await device(t)
  await pauseLesson(page, 'a')
  const paused = await snapshot(page)
  await page.reload()
  await course(page).waitFor()
  await unchanged(page, paused)
  await course(page).click()
  assert.equal(await page.locator('#courseAnswer').inputValue(), 'a')
  await go(page, 'check')
  await page.getByRole('heading', {name:'Correct', exact:true}).waitFor()
  await page.reload()
  await course(page).click()
  await page.getByRole('heading', {name:'Correct', exact:true}).waitFor()
  assert.equal(await page.evaluate(() => data.course.events.length), 1)
})

test('interrupted device update preserves prior backup and text fallback restores the new draft', async t => {
  const page = await device(t)
  await pauseLesson(page, 'first')
  await course(page).click()
  await recovery(page)
  await button(page, 'Save device backup').click()
  await dialog(page).getByRole('status').filter({hasText:/device backup saved/i}).waitFor()
  await button(page, 'Close').click()
  await go(page, 'resume')
  await page.locator('#courseAnswer').fill('second')
  await go(page, 'pauseCourse')
  await course(page).click()
  await recovery(page)
  const before = await snapshot(page)

  await interruptWrite(page, 'recovery.saved')
  page.once('dialog', d => d.accept())
  await button(page, 'Update device backup').click()
  const alert = dialog(page).getByRole('alert')
  await alert.filter({hasText:/interrupted|try again|could not/i}).waitFor()
  assert.equal(await alert.evaluate(el => el === document.activeElement), true)
  await unchanged(page, before)
  await button(page, 'Export backup').click()
  const copy = await dialog(page).getByRole('textbox', {name:'Backup JSON'}).inputValue()
  assert.equal(JSON.parse(copy).local.course.session.draft, 'second')
  await unchanged(page, before)

  // Reload before previewing the old copy to prove it survived on disk.
  await page.reload()
  await course(page).click()
  await recovery(page)
  await button(page, 'Preview device backup').click()
  await dialog(page).getByRole('table', {name:'Profile comparison'}).waitFor()
  const pending = await page.evaluate(() => new Promise(resolve => {
    const request = db.transaction('state').objectStore('state').get('recovery.pending')
    request.onsuccess = () => resolve(JSON.parse(request.result.file).local.course.session.draft)
  }))
  assert.equal(pending, 'first')

  const other = await device(t)
  await course(other).click()
  await recovery(other)
  await dialog(other).getByText('Paste backup text instead', {exact:true}).click()
  await dialog(other).getByRole('textbox', {name:'Backup JSON'}).fill(copy)
  await button(other, 'Preview pasted backup').click()
  const restore = button(other, 'Restore and reload')
  await restore.waitFor()
  assert.ok(await restore.isDisabled())
  await dialog(other).getByRole('checkbox', {name:/Replace my current profile/}).check()
  await Promise.all([other.waitForEvent('load'), restore.click()])
  await course(other).click()
  assert.equal(await other.locator('#courseAnswer').inputValue(), 'second')
})

test('aborted answer commit keeps the last saved draft and no partial grade', async t => {
  const page = await device(t)
  await pauseLesson(page, 'a')
  await course(page).click()
  await page.locator('#courseAnswer').waitFor()
  const before = await snapshot(page)
  await interruptWrite(page, 'local')
  await go(page, 'check')
  await page.getByRole('alert').filter({hasText:/saving stopped/i}).waitFor()
  await unchanged(page, before)
  await page.reload()
  await course(page).click()
  assert.equal(await page.locator('#courseAnswer').inputValue(), 'a')
  await go(page, 'check')
  await page.getByRole('heading', {name:'Correct', exact:true}).waitFor()
  assert.equal(await page.evaluate(() => data.course.events.length), 1)
})

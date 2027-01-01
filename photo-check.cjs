// CHROME=<local Chromium> PLAYWRIGHT_CORE=<local package> node photo-check.cjs
// Exercises real import UI and storage in a temporary offline browser profile.
// Only StudyPhoto.pick and the native photoResult replies are synthetic.
// No Android picker, bitmap decoding, ML Kit accuracy or device timing is tested.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const page = await browser.newPage({
      viewport:{width:390,height:844}, serviceWorkers:'block', offline:true
    })
    const origin = 'https://kotoba.invalid'
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(12000)
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      const file = url.pathname.slice(1) || 'index.html'
      if (url.origin !== origin || !/^(index\.html|[\w-]+\.(js|css)|app\.webmanifest|icons\/\d+\.png)$/.test(file)) {
        return route.abort()
      }
      return route.fulfill({path:path.join(__dirname, file)})
    })
    await page.addInitScript(() => {
      window.picks = 0
      window.StudyPhoto = {pick() { window.picks++ }}
    })
    await page.goto(origin + '/')
    const act = key => page.locator('[data-path="' + key + '"]').first().click()
    const control = id => page.locator('#import-' + id)
    const photo = async () => {
      await act('import')
      await page.locator('.study-import [data-method="photo"]').click()
    }
    const pick = () => control('pick').click()
    const reply = (text, error = '') => page.evaluate(args => window.photoResult(...args), [text, error])
    const records = () => page.evaluate(() => data.importOutcomes?.observations || [])
    const listCount = () => page.evaluate(() => data.lists.length)
    const close = async () => {
      await control('close').click()
      await page.evaluate(() => nextWrite)
    }
    await page.locator('[data-act="course"]').first().click()
    await act('tools')
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    const originalCount = await listCount()

    // Native failures, including an invalid URI and a decoder rejection,
    // must never turn partial recognizer output into a saved row.
    for (const message of ['Photo selection canceled.', 'Photo recognition canceled.',
      'Choose a local photo again.', 'Unable to read this image. Try a smaller local photo or type the text.']) {
      await photo()
      await pick()
      await reply('誤り mistake', message)
      assert.equal(await control('source-error').textContent(), message)
      assert.equal(await control('text').inputValue(), '')
      assert.equal(await control('rows').locator('.entry').count(), 0)
      await close()
    }
    assert.equal(await listCount(), originalCount)
    const failures = await records()
    assert.equal(failures.length, 4)
    assert(failures.every(r => r.method === 'photo' && r.outcome === 'abandoned' && r.count === 0))

    // No timing opt-in for this attempt. A callback after dismissal must
    // not populate a subsequent, unrelated dialog.
    await photo()
    await control('record').uncheck()
    await pick()
    await close()
    await photo()
    await reply('前 previous')
    assert.equal(await control('text').inputValue(), '')
    assert.deepEqual(await records(), failures)
    await pick()
    await reply('   ')
    assert.match(await control('source-error').textContent(), /No text recognized/)
    await pick()
    await pick()
    assert.equal(await page.evaluate(() => window.picks), 7, 'one pending picker at a time')
    const raw = 'がつこう school\nねこ\nいぬ dog'
    await reply(raw)
    await reply('余分 extra')
    assert.equal(await control('text').inputValue(), raw)
    await control('name').fill('Synthetic school list')
    await control('preview').click()
    assert.equal(await control('rows').locator('.entry').count(), 3)
    await control('save').click()
    assert.match(await control('error').textContent(), /row 2/i)
    assert.equal(await listCount(), originalCount)
    assert.deepEqual(await records(), failures)
    await page.getByLabel('Japanese, row 1', {exact:true}).fill('がっこう')
    await page.getByLabel('English, row 2', {exact:true}).fill('cat')
    await page.getByLabel('Include row 3', {exact:true}).uncheck()
    assert.match(await control('count').textContent(), /2 ready.*1 skipped/)
    await control('save').click()
    await page.locator('.study-import').waitFor({state:'detached'})
    await page.reload()
    await page.waitForFunction(() => typeof ready !== 'undefined' && ready)
    assert.equal(await listCount(), originalCount + 1)
    assert.deepEqual(await page.evaluate(() => data.lists[data.selected]), {
      name:'Synthetic school list', words:[['がっこう','school'],['ねこ','cat']]
    })
    const attempts = await records()
    assert.equal(attempts.length, failures.length + 1)
    const last = attempts.at(-1)
    assert.deepEqual(last, {
      method:'photo', outcome:'completed', count:2, seconds:last.seconds,
      correctionSeconds:last.correctionSeconds, context:'Unspecified'
    })
    assert(last.correctionSeconds > 0 && last.correctionSeconds <= last.seconds)
    assert.deepEqual(errors, [])
    console.log('Offline Chromium passed simulated photo errors, stale callbacks, correction, save, timing and reload.')
    console.log('Mock native bridge only. Android image selection and recognition quality require device checks.')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })

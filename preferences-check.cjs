// Run with PLAYWRIGHT_CORE and CHROME. Each branch uses its own disposable profile.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://study-preferences.invalid'
const epoch = Date.UTC(2026,0,10,12)
const day = 86400000

async function exercise(browser, disputeRetry) {
  const context = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}})
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(8000)
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(file))
        return route.abort()
      return route.fulfill({path:path.join(__dirname,file)})
    })
    const button = action => page.locator((['path','options','report'].includes(action) ? '.tabs ' : '') +
      'button[data-path="'+action+'"]')
    const config = name => page.locator('[data-config="'+name+'"]')
    const state = () => page.evaluate(() => data.course)
    const grade = page.locator('.chart[role="status"]')
    async function click(control) {
      const main = await page.locator('main').elementHandle()
      await control.click()
      await main.waitForElementState('hidden')
      await main.dispose()
      await page.waitForFunction(() => !busy)
      assert.deepEqual(errors, [])
    }
    const go = action => click(button(action))
    async function open(time) {
      await page.clock.setFixedTime(time)
      if (page.url() === 'about:blank') await page.goto(origin)
      else await page.reload()
      await page.waitForFunction(() => ready && window.Study)
      await click(page.locator('[data-act="course"]'))
    }
    async function answer(input) {
      await page.locator('#courseAnswer').fill(input)
      await go('check')
    }
    await open(epoch)
    await go('options')
    await config('policy').selectOption('manual')
    // Move away from the default first, so this exercises the change handler.
    for (const count of ['0','1']) {
      await config('retries').fill(count)
      await config('retries').press('Tab')
      assert.equal((await state()).settings.retries, Number(count))
    }
    await config('feedback').uncheck()
    await go('path')
    await go('pack/0')
    await go('unit/0/0')
    await go('start')
    const original = (await state()).session.queue.map(q => q.key)
    assert.equal(original[0], 'hira/0/0')
    await answer('i')
    const miss = (await state()).events[0]
    assert.deepEqual([miss.verdict,miss.verified,miss.assisted,miss.due], ['incorrect',true,false,epoch+day])
    assert.deepEqual((await state()).session.queue.map(q => q.key), original)
    const details = grade.locator('details')
    const reference = details.locator('strong')
    assert.equal(await reference.isVisible(), false)
    await details.locator('summary').click()
    assert.equal(await reference.isVisible(), true)
    assert.equal(await reference.innerText(), 'a')
    assert.match(await details.innerText(), /Listen and repeat the sound/)
    await go('retry')
    const expected = [...original]
    expected.splice(3,0,original[0])
    async function checkQueue() {
      const {settings,session,events} = await state()
      assert.deepEqual([settings.policy,settings.retries,settings.feedback], ['manual',1,false])
      assert.equal(events.length, 1)
      assert.equal(session.grade.requestedRetry, true)
      assert.deepEqual(session.queue.map(q => q.key), expected)
      assert.deepEqual(session.queue.filter(q => q.assisted).map(q => q.retryCount), [1])
      assert.equal(await button('retry').count(), 0)
    }
    await checkQueue()
    const retryTime = epoch+90000
    await open(retryTime)
    await checkQueue()
    await go('next')
    for (let i=0;i<2;i++) { await go('pass'); await go('next') }
    assert.match(await page.locator('.task').innerText(), /あ/)
    await answer(disputeRetry ? 'u' : 'a')
    const retry = (await state()).events.at(-1)
    assert.deepEqual([retry.key,retry.verdict,retry.assisted,retry.delayed,retry.due],
      [miss.key,disputeRetry ? 'incorrect' : 'correct',true,false,miss.due])
    assert.equal(await button('retry').count(), 0)
    if (disputeRetry) await go('dispute')
    await go('next')
    await go('end')
    await go('report')
    const reading = page.locator('.line').filter({has:page.getByText('kana reading',{exact:true})})
    // First miss is the sole independent result. The skip and assisted retry count separately.
    assert.equal(await reading.locator('span').innerText(), '0/1 · 0/0 · 0 · 2')
    // Relearning with feedback must not postpone the first unaided verification.
    assert.equal(miss.due,epoch+day)
    const due = miss.due
    await open(due)
    const profile = await state()
    const history = profile.events.filter(e => e.key === miss.key)
    assert.equal(history.length, 2)
    assert.deepEqual(history.map(e => [e.verdict,e.verified,e.due]), [
      ['incorrect',true,miss.due],
      disputeRetry ? ['unverified',false,null] : ['correct',true,retry.due]
    ])
    assert.deepEqual(profile.completed, [])
    await go('due')
    assert.match(await page.locator('.task').innerText(), /あ/)
    await answer('a')
    const independent = (await state()).events.at(-1)
    assert.deepEqual([independent.key,independent.assisted,independent.verdict,independent.interval],
      [miss.key,false,'correct',2])
    assert.deepEqual(errors, [])
    console.log('PASS manual retry, deferred explanation and ' + (disputeRetry ? 'flagged retry recovery' : 'independent review'))
  } finally { await context.close() }
}

;(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const results = await Promise.allSettled([exercise(browser,false),exercise(browser,true)])
    for (const result of results) if (result.status === 'rejected') {
      console.error(result.reason)
      process.exitCode = 1
    }
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })

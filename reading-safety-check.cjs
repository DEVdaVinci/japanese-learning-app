// Synthetic kana dispute in a disposable, local-only browser context.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://reading-safety.invalid'

async function check(browser) {
  const context = await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}})
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(file))
        return route.abort()
      return route.fulfill({path:path.join(__dirname,file)})
    })
    async function click(control) {
      const main = await page.locator('main').elementHandle()
      await control.click()
      await main.waitForElementState('hidden')
      await main.dispose()
      await page.waitForFunction(() => !busy)
      assert.deepEqual(errors,[])
    }
    const go = action => click(page.locator('button[data-path="'+action+'"]'))
    async function openCourse() {
      await page.waitForFunction(() => ready && window.Study)
      await click(page.locator('[data-act="course"]'))
    }
    await page.clock.setFixedTime(Date.UTC(2026,0,10,12))
    await page.goto(origin)
    await openCourse()
    assert.equal(await page.evaluate(() => data.course.settings.mix),false)
    await go('pack/0')
    await go('unit/0/0')
    await go('start')
    assert.match(await page.locator('.task').innerText(),/あ/)
    await page.locator('#courseAnswer').fill('i')
    await go('check')
    const original = await page.evaluate(() => data.course.events[0])
    assert.equal(original.verdict,'incorrect')
    assert.ok(original.verified && original.due > original.at)
    await go('dispute')
    const feedback = page.locator('.chart[role="status"]')
    assert.equal(await feedback.locator('p > strong').innerText(),'Evidence first')
    assert.equal(await feedback.locator('small:text-is("Reference") + strong').innerText(),'a')
    assert.match(await feedback.innerText(),/Your response · i/)
    page.once('dialog', dialog => dialog.accept())
    await go('selfCheck')
    assert.match(await feedback.innerText(),/Personal rating · yes/)
    await go('next')
    await go('end')
    await page.evaluate(async () => { await nextWrite })

    // Check again after the withdrawn review would have become due.
    await page.clock.setFixedTime(original.due + 1)
    await page.reload()
    await openCourse()
    await click(page.getByRole('button',{name:'Results',exact:true}))
    const details = page.locator('details').filter({hasText:'kana reading · unverified'})
    await details.locator('summary').click()
    const field = name => details.locator('p').filter({has:page.getByText(name,{exact:true})}).innerText()
    assert.equal(await field('Your response'),'Your response i')
    assert.equal(await field('Reference'),'Reference a')
    assert.equal(await field('Original grade'),'Original grade incorrect')
    assert.equal(await field('Personal rating'),'Personal rating yes')
    assert.equal(await field('Initial explanation'),'Initial explanation '+original.reason)
    assert.doesNotMatch(await details.locator('small').innerText(),/Next /)
    const score = page.locator('.line').filter({has:page.getByText('kana reading',{exact:true})})
    assert.equal(await score.locator('span').innerText(),'0/0 · 0/0 · 0 · 1')
    assert.match(await page.locator('main').innerText(),/\b0 checks due/)
    const events = await page.evaluate(() => data.course.events)
    assert.equal(events.length,1)
    const [event] = events
    assert.deepEqual([event.originalDue,event.due,event.verified,event.verdict,event.rating],
      [original.due,null,false,'unverified','yes'])
    assert.deepEqual(errors,[])
    console.log('PASS disputed kana reading keeps both ratings and reference without credit or a due review')
  } finally { await context.close() }
}

;(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try { await check(browser) } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })

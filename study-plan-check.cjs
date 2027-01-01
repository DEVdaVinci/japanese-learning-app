// Isolated browser check: PLAYWRIGHT_CORE=/path/to/playwright-core CHROME=/path/to/chrome node study-plan-check.cjs
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
  const context = await browser.newContext({serviceWorkers:'block'})
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://plan.invalid') return route.abort()
    const relative = decodeURIComponent(url.pathname.slice(1) || 'index.html')
    if (relative.includes('..')) return route.abort()
    const file = path.join(__dirname, relative)
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort()
    const type = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'}[path.extname(file).slice(1)] || 'application/octet-stream'
    return route.fulfill({contentType:type, body:fs.readFileSync(file)})
  })
  const click = async selector => { await page.locator(selector).first().click(); await page.waitForFunction(() => !busy) }
  const planner = async () => { await click('[data-act="course"]'); await click('[data-path="timetable"]') }
  const row = title => page.locator('[data-budget-row]').filter({has:page.getByRole('heading',{name:title,exact:true})})
  const set = async (locator,value) => { await locator.fill(String(value)); await locator.dispatchEvent('change') }
  try {
    await page.goto('https://plan.invalid/')
    await page.waitForFunction(() => ready)
    await planner()
    const listening = row('Listen and respond')
    assert.match(await listening.innerText(), /Establish your listening level/)
    const cards = page.locator('[data-budget-row]')
    const lesson = cards.nth(0)
    assert.match(await lesson.innerText(), /Next in your chosen course sequence/)
    await set(page.locator('[name=target]'), 5)
    await listening.locator('details').evaluate(el => el.open = true)
    await listening.locator('[name=priority]').selectOption('High')
    assert.equal(await listening.locator('[name=amount]').inputValue(), '5')
    assert.equal(await lesson.locator('[name=amount]').inputValue(), '0')
    await set(listening.locator('[name=max]'), 2)
    assert.equal(await listening.locator('[name=amount]').inputValue(), '2')
    await listening.locator('[name=firmMax]').uncheck()
    // Other activities receive their suggested work before flexible caps stretch.
    await set(page.locator('[name=target]'), 18)
    assert.equal(await listening.locator('[name=amount]').inputValue(), '5')
    assert.match(await listening.innerText(), /Above the flexible maximum/)
    await listening.locator('[name=firmMax]').check()
    assert.equal(await listening.locator('[name=amount]').inputValue(), '2')
    await listening.locator('[name=start]').click()
    await page.waitForFunction(() => data.course?.session?.kind === 'Listening')
    assert.equal(await page.evaluate(() => data.course.session.kind), 'Listening')
    assert.equal(await page.evaluate(() => data.course.plannedMinutes), 2)
    assert.equal(await page.evaluate(() => data.budgetPlan.daily.find(x=>x.id==='ear').booked), 2)
    await page.reload()
    await page.waitForFunction(() => ready)
    await planner()
    assert.equal(await row('Listen and respond').locator('[name=booked]').inputValue(), '2')
    assert.equal(await page.locator('[name=target]').inputValue(), '18')
    assert.deepEqual(errors, [])
    console.log('Study plan checks passed: evidence, priorities, firm/flexible cap, routing, reservation and refresh.')
  } finally { await context.close(); await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

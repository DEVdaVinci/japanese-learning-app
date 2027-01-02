// Optional offline smoke test. Set PLAYWRIGHT_CORE and CHROME as in browser-check.cjs.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const origin = 'https://course.invalid'
const types = {
  html:'text/html', js:'text/javascript', css:'text/css',
  webmanifest:'application/manifest+json', png:'image/png', svg:'image/svg+xml', mp3:'audio/mpeg'
}
function localOnly(route) {
  const url = new URL(route.request().url())
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|(?:icons|audio)\/[\w-]+\.(?:svg|png|mp3))$/.test(file)) {
    return route.abort()
  }
  const asset = path.join(__dirname, file)
  if (!fs.existsSync(asset)) return route.fulfill({status:404})
  return route.fulfill({path:asset, contentType:types[file.split('.').pop()]})
}

const cases = []
function test(name, run) {
  cases.push({name, run})
}

const startup = 'visible course entry with slow scripts'
test(startup, async ({page, open}) => {
  const entry = page.getByRole('button', {name:/Open course/})
  assert(await entry.isVisible(), 'Today rendered without Open course when storage finished before study.js')
  assert(await entry.evaluate(el => el.getBoundingClientRect().top < innerHeight))
  await open()
})

test('course path selection', async ({page, open, go, button}) => {
  await open()
  await page.getByRole('heading',{name:'Japanese course'}).waitFor()
  await page.getByRole('button',{name:'Start learning',exact:true}).click()
  await button('start').waitFor()
  await go('path')
  await go('timetable')
  await page.locator('[data-budget-row] button[name="start"]:enabled').first().waitFor()
  await go('path')
  const total = await page.locator('[data-path^="pack/"]').count()
  assert(total >= 7)
  for (let i=0; i<total; i++) {
    const pack = button('pack/'+i)
    const title = await pack.locator('strong').innerText()
    await pack.click()
    await page.getByRole('heading',{name:title,exact:true}).waitFor()
    await button('unit/'+i+'/0').waitFor()
    await go('path')
  }
  await go('pack/1')
  await go('unit/1/0')
  await go('pin')
  await button('unit/1/0').waitFor()
  await go('unit/1/0')
  await go('skipUnit')
  await button('unit/1/1').waitFor()
  await go('pack/1')
  assert.match(await button('unit/1/0').innerText(), /Skipped/)
})

for (const assisted of [false,true]) {
  test(assisted ? 'model answer earns no delayed credit' : 'delayed recall after reload', async ({page, open, go, button}) => {
    const start = Date.UTC(2026,0,10,12)
    await page.clock.setFixedTime(start)
    await open()
    await go('pack/0')
    await go('unit/0/0')
    await go('start')
    const answer = page.locator('#courseAnswer')
    await answer.fill('a')
    await go('check')
    await page.getByRole('heading',{name:'Correct',exact:true}).waitFor()
    await go('next')
    await go('end')
    await go('path')
    assert.equal(await button('due').count(), 0)
    await page.clock.setFixedTime(start + 8 * 86400000)
    await page.reload()
    await open()
    await go('due')
    await page.getByText(/reading of あ/).waitFor()
    await answer.fill('a')
    await go(assisted ? 'model' : 'check')
    await go('next')
    const events = await page.evaluate(() => data.course.events)
    assert.equal(events.length, 2)
    assert.equal(events[0].delayed, false)
    assert.equal(events[1].verified, !assisted)
    assert.equal(events[1].delayed, !assisted)
    await go('report')
    const row = page.locator('.line').filter({hasText:'kana reading'})
    assert.match(await row.innerText(),assisted ? /1\/1 · 0\/0/ : /2\/2 · 1\/1/)
    await go('path')
    assert.equal(await button('due').count(), assisted ? 1 : 0)
  })
}

test('course draft survives switching to vocabulary and back', async ({page, open, go}) => {
  await open()
  await go('pack/0')
  await go('unit/0/0')
  await go('start')
  const field = page.locator('#courseAnswer')
  await field.fill('synthetic draft')
  await go('pauseCourse')
  await page.locator('[data-act="start"]').click()
  await page.locator('[data-act="card"]').waitFor()
  await page.locator('[data-act="pause"]').click()
  await page.locator('[data-act="stop"]').click()
  await page.locator('nav [data-act="today"]').click()
  await open()
  await field.waitFor()
  assert.equal(await field.inputValue(),'synthetic draft')
  assert.equal(await page.evaluate(() => data.course.events.length),0)
})

for (const service of ['import','voice','packs','recovery','research','abilities','listening']) {
  test(service+' modal', async ({page, go, open, button}) => {
    await open()
    await go('tools')
    await button(service).click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await page.locator('dialog:modal').waitFor()
    await dialog.getByRole('button',{name:'Close',exact:true}).first().waitFor()
    if (service==='recovery') await dialog.getByRole('heading',{name:'Back up this profile'}).waitFor()
    await page.keyboard.press('Tab')
    await page.locator('dialog:focus-within').waitFor()
    assert(await dialog.evaluate(el => document.getElementById(el.getAttribute('aria-labelledby'))?.textContent.trim()))
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
    await button(service).waitFor()
  })
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  const failures = []
  try {
    for (const {name,run} of cases) {
      const page = await browser.newPage({serviceWorkers:'block', viewport:{width:390,height:844}})
      const errors = []
      page.setDefaultTimeout(15000)
      page.on('pageerror',error => errors.push(error.message))
      page.on('dialog',dialog => dialog.accept())
      const button = id => page.locator((['path','report','timetable'].includes(id)?'.tabs ':'')+'[data-path="'+id+'"]')
      async function go(id) {
        const previous = await page.locator('main').elementHandle()
        await button(id).click()
        await page.waitForFunction(el => !el.isConnected,previous)
      }
      async function open() {
        await page.waitForFunction(() => ready)
        // Keep secondary checks independent of the cold-start check.
        if (!await page.locator('[data-act="course"]').count()) {
          await page.locator('nav [data-act="today"]').click()
        }
        await page.locator('[data-act="course"]').click()
        await button('tools').waitFor()
      }
      try {
        await page.route('**/*',localOnly)
        if (name===startup) {
          await page.route('**/study.js', async route => {
            // Allow the first IndexedDB read to finish before the course script loads.
            await page.waitForTimeout(750)
            await localOnly(route)
          })
        }
        await page.goto(origin)
        await page.waitForFunction(() => ready)
        await run({page,go,open,button})
        assert.deepEqual(errors,[])
        console.log('PASS',name)
      } catch (error) {
        failures.push(name)
        console.error('FAIL',name,...new Set(errors),error.message.slice(0,800))
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  assert.equal(failures.length,0,failures.join(', '))
}
main().catch(error => {
  console.error(error)
  process.exitCode = 1
})

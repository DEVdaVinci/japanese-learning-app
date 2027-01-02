// Isolated browser check. Supply PLAYWRIGHT_CORE and CHROME as in course-path.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const origin = 'https://kanji-check.invalid'
const start = Date.UTC(2026, 2, 1, 12)
const unit = 'kanji/6'

async function run(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(6000)
  function localAssets(route) {
    const url = new URL(route.request().url())
    const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(asset))
      return route.abort()
    return route.fulfill({path:path.join(__dirname,asset)})
  }
  await page.route('**/*',localAssets)
  const button = id => page.locator('[data-path="'+id+'"]')
  async function go(action) {
    const previous = await page.locator('main').elementHandle()
    await button(action).click()
    await page.waitForFunction(node => !node.isConnected, previous)
    assert.deepEqual(errors, [], action)
  }
  async function open() {
    if (page.url()==='about:blank') await page.goto(origin)
    else await page.reload()
    await page.locator('[data-act="course"]').click()
    await button('tools').waitFor()
    assert.deepEqual(errors, [])
  }
  await page.clock.setFixedTime(start)
  await open()
  const pack = await page.evaluate(() => [...Kana.charts,...Course].findIndex(p => p.id==='kanji'))
  assert.notEqual(pack,-1)

  // The browser generates, checksums and previews the exported session in memory.
  async function roundTrip() {
    await page.evaluate(async () => {
      await nextWrite
      await Recovery.open(db,data,log)
    })
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button',{name:'Export backup'}).click()
    const file = await dialog.getByRole('textbox',{name:'Backup JSON'}).inputValue()
    await dialog.locator('[data-do="close"]').click()
    await dialog.waitFor({state:'detached'})
    // The app blocks a restore preview when the two profiles already match.
    const receiver = await page.context().browser().newPage({serviceWorkers:'block'})
    try {
      receiver.setDefaultTimeout(6000)
      await receiver.route('**/*',localAssets)
      await receiver.goto(origin)
      await receiver.locator('[data-act="course"]').click()
      await receiver.locator('[data-path="tools"]').click()
      await receiver.locator('[data-path="recovery"]').click()
      await receiver.getByLabel('Preview a backup file').setInputFiles({
        name:'synthetic-kanji.json', mimeType:'application/json', buffer:Buffer.from(file)
      })
      await receiver.getByRole('table',{name:'Profile comparison'}).waitFor()
    } finally {
      await receiver.close()
    }
    return JSON.parse(file).local.course
  }

  const expected = {
    reading:{key:unit+'/0', answer:'705', cue:'七百五円'},
    grammar:{key:unit+'/4', answer:'ななまんえん', cue:'七万円'},
    practice:{key:unit+'/5', answer:'七円', cue:'10-yen coin'}
  }
  function checkForm(event, skill, fresh) {
    const target = expected[skill]
    assert.equal(event.key,target.key)
    assert.equal(event.formId,'v1/'+target.key)
    assert.equal(event.freshForm,fresh)
    // A dispute retains the exposure and original classification, while
    // withdrawing this grade from verified transfer evidence.
    if (event.disputedAt) {
      assert.equal(event.originalTransfer,fresh)
      assert.equal(event.transfer,false)
    } else assert.equal(event.transfer,fresh)
    assert(event.prompt.includes(target.cue))
    assert.equal(event.kind,'Test out')
    assert.equal(event.unit,unit)
    assert.equal(event.skill,skill)
    assert.deepEqual(event.reference,[target.answer])
  }
  const session = () => page.evaluate(() => data.course.session)
  const events = () => page.evaluate(() => data.course.events.filter(e=>e.formId))
  for (const fresh of [true,false]) {
    await go('pack/'+pack)
    await go('unit/'+pack+'/6')
    await go('testout')
    const seen = new Set()
    for (let i=0; i<4; i++) {
      const cue = await page.locator('.task').innerText()
      assert.equal(await page.locator('main h1').innerText(),'Independent check')
      const skill = Object.keys(expected).find(name => cue.includes(expected[name].cue))
      if (!skill) {
        // Only listening keeps the original prompt.
        const run = await session()
        const item = run.queue[run.pos]
        assert.equal(item.skill,'listening')
        assert.equal(item.formId,undefined)
        await go('pass')
      } else {
        assert(!seen.has(skill))
        seen.add(skill)
        const {answer} = expected[skill]
        assert.equal(await page.locator('.chart[role="status"]').count(),0)
        if (skill==='reading') {
          assert(!(await page.locator('main').innerText()).includes(answer))
          await page.locator('#courseAnswer').fill(answer)
        }
        if (fresh && seen.size===1) {
          const choices = await page.locator('.choices button').allInnerTexts()
          await go('pauseCourse')
          const course = await roundTrip()
          const saved = course.session.queue[course.session.pos]
          assert.equal(saved.prompt,cue)
          assert.equal(saved.formId,'v1/'+expected[skill].key)
          assert.equal(course.session.queue.filter(q=>q.formId).length,3)
          await open()
          assert.equal(await page.locator('.task').innerText(),cue)
          assert.deepEqual(await page.locator('.choices button').allInnerTexts(),choices)
          if (skill==='reading') assert.equal(await page.locator('#courseAnswer').inputValue(),answer)
        }
        if (skill==='reading') await go('check')
        else {
          const choices = await page.locator('.choices button').allInnerTexts()
          assert.equal(choices.filter(c=>c===answer).length,1)
          await go('answer/'+choices.indexOf(answer))
        }
        const event = (await events()).at(-1)
        checkForm(event,skill,fresh)
        assert.equal(event.verdict,'correct')
        assert(event.verified && !event.assisted)
        if (fresh && seen.size===1) {
          // At least one replacement precedes the final step in any shuffle.
          assert(i<3)
          await go('pauseCourse')
          await open()
          assert.equal((await session()).grade.formId,event.formId)
          await go('dispute')
          const profile = await roundTrip()
          const flagged = profile.events.find(e=>e.formId===event.formId)
          checkForm(flagged,skill,true)
          assert.equal(flagged.original,'correct')
          assert.equal(flagged.verdict,'unverified')
          assert(!flagged.verified && flagged.due===null && flagged.disputedAt)
          assert.deepEqual(profile.session.grade,flagged)
          assert.deepEqual(profile.session.results.at(-1),flagged)
          await open()
          assert.deepEqual((await session()).grade,flagged)
        }
      }
      if (i<3) {
        const status = page.locator('.chart[role="status"]')
        assert.equal(await status.locator('h2').innerText(),'Response saved')
        assert.equal(await status.locator('strong').count(),0)
        assert.equal(await button('modelAudio').count(),0)
        assert.equal(await button('selfCheck').count(),0)
        for (const {answer} of Object.values(expected))
          assert(!(await status.innerText()).includes(answer))
      }
      await go('next')
    }
    assert.equal(seen.size,3)
    await page.getByRole('heading',{name:'Review your answers'}).waitFor()
    const summary = await page.locator('main').textContent()
    for (const event of (await events()).slice(-3)) {
      assert.ok(event.explanation?.trim())
      assert.ok(summary.includes(event.explanation))
    }
    await open()
  }
  const history = await events()
  assert.equal(history.length,6)
  assert.equal(history.filter(e=>e.disputedAt).length,1)
  for (const skill of Object.keys(expected)) {
    const both = history.filter(e=>e.skill===skill)
    assert.equal(both.length,2)
    checkForm(both[0],skill,true)
    checkForm(both[1],skill,false)
    assert.equal(both[1].verdict,'correct')
  }
  assert.deepEqual(errors,[])
  console.log('PASS kanji test-out, pause, backup preview, reloaded grade dispute and repeat evidence')
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const page = await browser.newPage({serviceWorkers:'block', viewport:{width:390,height:844}})
    await run(page)
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode=1 })

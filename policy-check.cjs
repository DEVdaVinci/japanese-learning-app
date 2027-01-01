// Synthetic study policy checks. Set CHROME and PLAYWRIGHT_CORE as in study-risk.cjs.
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://study-policy.invalid'
const epoch = Date.UTC(2026, 0, 10, 12)
const day = 86400000

async function scenario(browser, test) {
  const context = await browser.newContext({serviceWorkers:'block', viewport:{width:390,height:844}})
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|icons\/[\w-]+\.(?:png|svg))$/.test(file))
        return route.abort()
      return route.fulfill({path:path.join(__dirname,file)})
    })
    const button = action => page.locator((['path','options','report','timetable'].includes(action) ? '.tabs ' : '') +
      'button[data-path="'+action+'"]')
    async function click(control) {
      const previous = await page.locator('main').elementHandle()
      await control.click()
      await previous.waitForElementState('hidden')
      await previous.dispose()
      await page.waitForFunction(() => !busy)
      assert.deepEqual(errors, [])
    }
    const go = action => click(button(action))
    const state = () => page.evaluate(() => data.course)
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
      assert.equal(await page.locator('.chart[role="status"] h2').innerText(), 'Correct')
    }
    async function number(field,value) {
      await field.fill(String(value))
      await field.press('Tab')
    }
    const config = key => page.locator('[data-config="'+key+'"]')
    const score = skill => page.locator('.line').filter({has:page.getByText(skill,{exact:true})}).locator('span').innerText()
    await open(epoch)
    await test({page,open,go,button,click,state,answer,number,config,score})
    assert.deepEqual(errors, [])
    console.log('PASS', test.name)
  } finally { await context.close() }
}

async function dailyPlan({page,open,go,button,click,state,answer,number,config,score}) {
  const primary = () => page.locator('button.primary[data-path^="recommended/"],button.primary[data-path="due"]').first().getAttribute('data-path')
  assert.equal(await primary(), 'recommended/2/0')
  await go('options')
  await config('order').selectOption('kana')
  await number(config('interval'), 3)
  await go('path')
  assert.equal(await primary(), 'recommended/0/0')
  await go('timetable')
  const row = pattern => page.locator('[data-budget-row]').filter({hasText:pattern})
  const lesson = row(/Vowels/)
  await number(page.locator('#budget-editor [name="target"]'), 15)
  await number(lesson.locator('[name="amount"]'), 4)
  await click(lesson.locator('[name="start"]'))
  assert.equal((await state()).plannedMinutes, 4)
  await go('start')
  await answer('a')
  await go('next')
  await go('end')
  await go('timetable')
  assert.equal(await lesson.locator('[name="booked"]').inputValue(), '4')
  const initial = (await state()).events[0]
  assert.equal(initial.delayed, false)
  assert.ok(initial.due > epoch)
  await open(initial.due-1)
  assert.equal(await primary(), 'recommended/0/0')
  await open(Math.max(initial.due,epoch+3*day))
  assert.equal(await primary(), 'due')
  assert.equal(await button('recommended/0/0').count(), 1)
  await go('timetable')
  assert.equal(await page.locator('#budget-editor [name="target"]').inputValue(), '15')
  assert.equal(await lesson.locator('[name="booked"]').inputValue(), '0')
  await click(row(/Delayed checks/).locator('[name="start"]'))
  await answer('a')
  await go('next')
  const profile = await state()
  assert.deepEqual(profile.events.map(e => [e.key,e.verified,e.assisted,e.delayed]),
    [['hira/0/0',true,false,false],['hira/0/0',true,false,true]])
  assert.deepEqual(profile.completed, [])
  await go('report')
  assert.match(await score('kana reading'), /^2\/2 · 1\/1/)
  await go('path')
  assert.equal(await primary(), 'recommended/0/0')
}

async function masteryBoundary({page,go,state,answer,number,config}) {
  // Seed only the prior history. The two decisive attempts use the real lesson UI.
  await page.evaluate(now => {
    const items = Kana.charts.flatMap(p => p.units.flatMap((u,n) => u.questions.map((q,i) =>
      ({...q,chapter:p.id,unit:p.id+'/'+n,key:p.id+'/'+n+'/'+i,section:u.title}))))
    const readings = items.filter(q => q.skill === 'kana reading')
    const groups = ['hira','kata'].map(script => readings.filter(q => q.chapter === script && q.audio?.length === 1))
    groups.push(readings.filter(q => q.audio?.length > 1))
    const spelling = items.filter(q => q.skill === 'kana spelling')
    function prior(q,correct) {
      data.course.events.push({unit:q.unit,key:q.key,skill:q.skill,section:q.section,verified:true,
        at:now-60000+data.course.events.length,verdict:correct?'correct':'incorrect',assisted:false,
        choice:false,delayed:false,inputMode:'system',source:'text',ms:1200,due:now+86400000,interval:1})
    }
    for (const group of groups) group.slice(0,10).forEach((q,i) => prior(q,i!==9))
    spelling.slice(1,10).forEach(q => prior(q,true))
  },epoch)
  const readiness = page.locator('section').filter({has:page.getByRole('heading',{name:'Reading without rōmaji'})}).last()
  await go('options')
  await go('path')
  assert.match(await readiness.innerText(), /Initial check passed/)
  await go('options')
  await number(config('threshold'), 100)
  await go('path')
  assert.match(await readiness.innerText(), /Aim for 100%/)
  await go('options')
  await number(config('threshold'), 90)
  await config('typing').check()
  await config('script').selectOption('avoid')
  const spellingCount = () => readiness.locator('.facts > div').filter({hasText:'Spelling'}).locator('b').innerText()
  async function toSpelling() {
    await go('path')
    assert.match(await readiness.innerText(), /Aim for 90%/)
    assert.equal(await spellingCount(), '9 / 9')
    await go('pack/0')
    await go('unit/0/0')
    await go('start')
    await answer('a')
    await go('next')
  }
  await toSpelling()
  const choices = await page.locator('.choices button').allInnerTexts()
  assert.ok(choices.includes('あ'))
  await go('answer/'+choices.indexOf('あ'))
  const recognized = (await state()).events.at(-1)
  assert.deepEqual([recognized.skill,recognized.choice,recognized.verdict], ['recognition',true,'correct'])
  await go('next')
  await go('end')
  await go('options')
  await config('script').selectOption('system')
  await toSpelling()
  await answer('あ')
  await go('next')
  await go('end')
  await go('path')
  assert.equal(await spellingCount(), '10 / 10')
  assert.match(await readiness.innerText(), /Initial check passed/)
}

async function transcriptReview({page,go,state,open,answer}) {
  await go('pack/2')
  await go('unit/2/0')
  await go('start')
  for (let i=0;i<2;i++) { await go('pass'); await go('next') }
  await go('showText')
  const verifyTranscript = async () => {
    assert.match(await page.locator('main').innerText(), /おやすみなさい/)
    await answer('sleep')
    const events = (await state()).events
    assert.ok(!events.some(e => e.skill === 'listening' && e.verified))
    const e = events.at(-1)
    assert.deepEqual([e.skill,e.source,e.assisted,e.delayed,e.plays], ['reading','transcript',true,false,0])
    assert.match(e.key, /^greetings\/0\/2\/reading$/)
    await go('next')
    return e
  }
  const first = await verifyTranscript()
  await go('end')
  assert.ok(first.due > epoch)
  await open(Math.max(first.due,epoch+7*day))
  await go('due')
  const second = await verifyTranscript()
  assert.equal(first.key, second.key)
}

;(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const results = await Promise.allSettled([dailyPlan,masteryBoundary,transcriptReview].map(test => scenario(browser,test)))
    results.forEach((r,i) => {
      if (r.status === 'rejected') {
        console.error(['dailyPlan','masteryBoundary','transcriptReview'][i],r.reason)
        process.exitCode = 1
      }
    })
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode = 1 })

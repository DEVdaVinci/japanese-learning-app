// Synthetic offline browser check for the Study notebook experiment.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const origin = 'https://course.invalid'
const types = {html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png',mp3:'audio/mpeg'}
async function localOnly(route) {
  const url = new URL(route.request().url())
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (url.origin !== origin || !/^(?:index\.html|[\w-]+\.(?:js|css|webmanifest)|(?:icons|audio|audio\/lesson)\/[\w-]+\.(?:svg|png|mp3))$/.test(file)) return route.abort()
  const full = path.join(__dirname,file)
  if (!fs.existsSync(full)) return route.fulfill({status:404})
  return route.fulfill({path:full,contentType:types[file.split('.').pop()]})
}
async function legacyRetry(browser) {
  const page = await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(15000)
  const click = async id=>{
    await page.locator('[data-act="'+id+'"]').first().click()
    await page.waitForFunction(()=>!busy)
  }
  try {
    await page.route('**/*',localOnly)
    await page.goto(origin)
    await page.waitForFunction(()=>ready)
    await click('new')
    await page.locator('#name').fill('Synthetic retry list')
    await page.locator('#pairs').fill('ねこ, cat\nいぬ, dog\nとり, bird\nうま, horse')
    await click('add')
    await click('trialSetup')
    for(const box of await page.locator('[name=trialWord]').all())await box.check()
    await click('beginTrial')
    const assignment=await page.evaluate(()=>data.run.trial.items)
    assert.equal(assignment.length,4)
    for(let i=0;i<4;i+=2)assert.notEqual(assignment[i].extra,assignment[i+1].extra)
    await click('card')
    const word=await page.evaluate(()=>data.run.words[data.run.practice.i])
    await page.locator('#entry').fill('zzzz')
    await click('checkPractice')
    assert.equal(await page.evaluate(()=>data.run.practice.result.ok),false)
    await page.reload()
    await page.waitForFunction(()=>ready)
    await click('resume')
    assert.deepEqual(await page.evaluate(()=>data.run.trial.items),assignment)
    await click('nextPractice')
    await page.locator('#entry').fill(word[1])
    await click('checkPractice')
    assert.equal(await page.evaluate(()=>data.run.practice.result.ok),true)
    const attempts=await page.evaluate(word=>log.filter(e=>e.kind==='initial'&&e.key===wordKey(word)),word)
    assert.equal(attempts.length,2)
    assert.equal(attempts[0].attempt,1)
    assert.equal(attempts[0].ok,false)
    assert.equal(attempts[1].attempt,2)
    assert.equal(attempts[1].ok,true)
    console.log('PASS legacy randomized assignment survives reload; retry preserves original miss')
  } finally { await page.close() }
}
async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  const page = await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  const button = name=>page.getByRole('button',{name,exact:true})
  const start = Date.UTC(2026,0,1,12)
  async function research() {
    await page.locator('[data-act=course]').click()
    await page.locator('[data-path=tools]').click()
    await page.locator('[data-path=research]').click()
    await button('Open vocabulary experiment').click()
  }
  const trial = ()=>page.evaluate(()=>data.research.trials[0])
  try {
    await page.clock.setFixedTime(start)
    await page.route('**/*',localOnly)
    await page.goto(origin)
    await page.waitForFunction(()=>ready)
    await research()
    const boxes = page.locator('dialog input[type=checkbox]')
    assert(await boxes.count()>=4)
    await boxes.nth(0).check()
    assert(await button('Start timed practice').isDisabled())
    for(let i=1;i<4;i++)await boxes.nth(i).check()
    // Count random draws made by the real Start action.
    await page.evaluate(()=>{
      const original = Math.random
      window.randomDraws = 0
      Math.random = ()=>{window.randomDraws++;return original()}
    })
    await button('Start timed practice').click()
    await page.getByRole('heading',{name:'Study the spelling'}).waitFor()
    const assigned = await trial()
    assert(await page.evaluate(()=>randomDraws)>0)
    assert.equal(new Set(assigned.items.map(i=>String(i.extra)+'/'+i.review)).size,4)
    assert.equal(assigned.reviewOrder.length,2)
    assert.equal(new Set(assigned.testOrder).size,4)
    assert.equal(assigned.target,start+24*3600000)
    for(let i=0;i<4;i++)await button('Studied').click()
    await page.getByRole('heading',{name:'First practice'}).waitFor()
    await page.getByLabel('Type the exact hiragana spelling').fill('あ')
    await button('Submit').click()
    await page.getByRole('heading',{name:'Review the spelling'}).waitFor()
    await button('Continue').click()
    await page.evaluate(()=>nextWrite)
    let current = await trial()
    const first = current.items.find(i=>i.practice)
    assert.equal(first.practice.correct,false)
    const firstResult = first.practice
    // Resume from persisted data, with a different random source.
    await page.addInitScript(()=>{Math.random=()=>.99})
    await page.reload()
    await page.waitForFunction(()=>ready)
    await research()
    await button('Ready now · View').click()
    await button('Continue now').click()
    current = await trial()
    assert.deepEqual(current.items.map(({ja,extra,review})=>({ja,extra,review})),
      assigned.items.map(({ja,extra,review})=>({ja,extra,review})))
    assert.deepEqual(current.items.find(i=>i.ja===first.ja).practice,firstResult)
    // The next screen appears only after the IndexedDB save finishes. Wait for
    // feedback on every assigned prompt, even if the write takes several frames.
    const remaining=current.items.filter(i=>!i.practice).length
    const extras=current.items.filter(i=>i.extra).length
    for(let i=0;i<remaining+extras;i++){
      const stage=i<remaining?'First practice':'Extra practice'
      await page.getByRole('heading',{name:stage,exact:true}).waitFor()
      const input=page.getByLabel('Type the exact hiragana spelling')
      const english=await page.locator('dialog h3').innerText()
      const item=current.items.find(i=>i.en===english)
      assert(item)
      await input.fill(item.ja)
      await button('Submit').click()
      await page.getByRole('heading',{name:'Correct',exact:true}).waitFor()
      await button('Continue').click()
      current=await trial()
    }
    assert.deepEqual(current.items.find(i=>i.ja===first.ja).practice,firstResult)
    assert(current.items.every(i=>i.practice))
    assert(current.items.every(i=>i.extra ? i.extraPractice?.correct===true : !i.extraPractice))
    // Close and reopen to exercise the fixed delayed window.
    await page.keyboard.press('Escape')
    await page.clock.setFixedTime(start+24*3600000-1)
    await page.locator('[data-path=research]').click()
    await button('Open vocabulary experiment').click()
    await button('Waiting · View').click()
    assert.equal(await button('Continue now').count(),0)
    await page.keyboard.press('Escape')
    await page.clock.setFixedTime(start+24*3600000)
    await page.locator('[data-path=research]').click()
    await button('Open vocabulary experiment').click()
    await button('Ready now · View').click()
    await button('Continue now').click()
    await page.getByRole('heading',{name:'Delayed check'}).waitFor()
    const delayedPrompt=await page.getByRole('heading',{name:'Delayed check'}).elementHandle()
    await button('I forgot').click()
    // A clicked button can update the live profile ahead of the device
    // transaction. Reopen only after the task has advanced and committed.
    await page.waitForFunction(el=>!el.isConnected,delayedPrompt)
    await delayedPrompt.dispose()
    await page.evaluate(()=>nextWrite)
    current=await trial()
    assert.equal(current.items.filter(i=>i.test).length,1)
    assert.equal(current.items.find(i=>i.test).test.correct,false)
    await page.keyboard.press('Escape')
    await page.reload()
    await page.waitForFunction(()=>ready)
    await research()
    await page.keyboard.press('Escape')
    await page.locator('[data-path=research]').click()
    await button('Open private summary').click()
    await page.getByLabel('Trial results and time by group').check()
    const preview=JSON.parse(await page.getByLabel('Exact JSON preview').innerText())
    assert.equal(preview.experiment.length,1)
    assert.equal(preview.experiment[0].groups.reduce((n,g)=>n+g.answered,0),1)
    assert(!JSON.stringify(preview).includes(first.ja))
    assert.deepEqual(errors,[])
    console.log('PASS real assignment, persisted first attempt, fixed delayed check, private preview after reload')
    await legacyRetry(browser)
  } finally { await browser.close() }
}
main().catch(error=>{console.error(error);process.exitCode=1})

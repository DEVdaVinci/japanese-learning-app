// Run node strict-check.cjs with CHROME and PLAYWRIGHT_CORE set as for browser-check.cjs.
// All state lives in fresh browser contexts. Block requests except local release assets.
const assert = require('node:assert/strict')
const {test,before,after} = require('node:test')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const path = require('node:path')
const fs = require('node:fs')
const origin = 'https://strict.invalid/'
const day = 86400000
const start = Date.UTC(2026, 4, 10, 12)
let browser
before(async () => {
  browser = await chromium.launch({executablePath: process.env.CHROME, headless: true})
})
after(async () => browser?.close())

async function fresh(t) {
  const context = await browser.newContext({viewport: {width: 375,height: 800}, serviceWorkers:'block'})
  const errors = []
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', err => errors.push(String(err)))
  page.on('dialog', dialog => dialog.accept())
  const types = {html:'text/html', js:'text/javascript', css:'text/css', webmanifest:'application/manifest+json'}
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin+'/' !== origin || !/^[\w-]+\.(html|js|css|webmanifest)$/.test(name)) return route.abort()
    const file = path.join(__dirname,name)
    if (!fs.existsSync(file)) return route.fulfill({status:404})
    return route.fulfill({path:file, contentType:types[path.extname(file).slice(1)]+'; charset=utf-8'})
  })
  await page.clock.setFixedTime(start)
  await page.goto(origin)
  await page.locator('[data-act=start]').waitFor()
  return page
}
async function act(page,id) {
  await page.locator('[data-act="'+id+'"]').first().click()
  await page.waitForFunction(()=>!busy)
}
const title = page => page.locator('main h1').first().innerText()
async function enable(page) {
  await act(page,'settings')
  const toggle = page.locator('[data-pref="strictLegacy"]')
  assert.equal(await toggle.isChecked(),false)
  await toggle.check()
  await act(page,'today')
  await page.reload()
  await act(page,'settings')
  assert.equal(await toggle.isChecked(),true)
  await act(page,'today')
}
const words = [['おちゃ','tea'],['みず','water']]
async function list(page) {
  await act(page,'new')
  await page.fill('#name','Synthetic pairs')
  await page.fill('#pairs',words.map(w=>w.join(', ')).join('\n'))
  await act(page,'add')
}
async function practice(page,answer,expected) {
  await page.fill('#entry',answer)
  await act(page,'checkPractice')
  assert.equal(await page.evaluate(()=>data.run.practice.result.ok),expected)
  await act(page,'nextPractice')
}
async function openRecovery(page) {
  await page.evaluate(async () => {
    await nextWrite
    await window.Recovery.open(db,data,log)
  })
  return page.getByRole('dialog')
}
async function roundTrip(page,t) {
  const source = await openRecovery(page)
  await source.getByRole('button',{name:'Export backup'}).click()
  const text = await source.getByRole('textbox',{name:'Backup JSON'}).inputValue()
  const body = JSON.parse(text)
  assert.equal(body.local.prefs.strictLegacy,true)
  assert.equal(body.local.sessions[0].summary[0].ungraded,2)
  assert.equal(body.practice.filter(e=>e.ok===null).length,4)
  const target = await fresh(t)
  const dest = await openRecovery(target)
  await dest.getByLabel('Preview a backup file').setInputFiles({
    name:'synthetic.json', mimeType:'application/json',buffer:Buffer.from(text)
  })
  await dest.getByRole('table',{name:'Profile comparison'}).waitFor()
  const restore = dest.locator('[data-do=restore]')
  assert(await restore.isDisabled())
  await dest.getByRole('checkbox',{name:/Replace my current profile/}).check()
  // Wait for the new profile to open, not an unrelated load in the old document.
  await target.evaluate(()=>window.beforeProfileTransfer=true)
  await restore.click()
  await target.waitForFunction(()=>!window.beforeProfileTransfer&&ready&&data.prefs.strictLegacy===true,
    undefined,{timeout:30000})
  await target.locator('[data-act=start]').waitFor()
  const restored = await target.evaluate(()=>({
    strict:data.prefs.strictLegacy, summary:data.sessions[0].summary, practice:JSON.stringify(log),
    misses:records.map(r=>r.misses)
  }))
  assert.equal(restored.strict,true)
  assert.deepEqual(restored.summary,body.local.sessions[0].summary)
  assert.deepEqual(JSON.parse(restored.practice),body.practice)
  assert.deepEqual(restored.misses.sort(),[0,1])
  await act(target,'progress')
  assert.match(await target.locator('main').textContent(),/1\/1 · 1 ungraded/)
}
test('strict opt-in survives reload and distinguishes unknown labels, close spelling and verified answers',async t=>{
  const page=await fresh(t)
  await enable(page)
  await list(page)
  await act(page,'start')
  await act(page,'card')
  await page.clock.setFixedTime(start+2600)
  await page.fill('#entry','cuppa')
  await act(page,'checkPractice')
  assert.match(await page.innerText('main'),/Ungraded/)
  assert.equal(await page.evaluate(()=>log.at(-1).ms),2600)
  await act(page,'pause')
  await page.reload()
  await act(page,'resume')
  assert.equal(await page.evaluate(()=>data.run.strictLegacy),1)
  assert.match(await page.innerText('main'),/Ungraded/)
  await act(page,'nextPractice')
  await page.fill('#entry','おちや')
  await act(page,'checkPractice')
  assert.match(await page.innerText('main'),/Close spelling/)
  assert.equal(await page.evaluate(()=>data.run.practice.result.ok),false)
  await act(page,'nextPractice')
  await practice(page,'おちゃ',true)
  await act(page,'card')
  await practice(page,'ＷＡＴＥＲ',true)
  await practice(page,'みず',true)
  for(const [i,[ja]] of words.entries()){
    await page.fill('[data-row="'+i+'"][data-col="0"]',ja)
    await page.fill('[data-row="'+i+'"][data-col="1"]',i?'aqua':'cuppa')
  }
  await act(page,'check')
  assert.match(await title(page),/No graded answers · 2 ungraded/)
  assert.doesNotMatch(await page.innerText('main'),/Missed/)
  await act(page,'advance')
  for(let j=0;j<2;j++){
    const i=await page.evaluate(()=>data.run.queue[data.run.pos])
    await page.locator('[name=pick][value="'+i+'"]').check()
    await act(page,'commit')
  }
  assert.equal(await title(page),'2 of 2 correct')
  await act(page,'advance')
  for(const answer of ['cuppa','water']){
    await page.fill('[data-row]',answer)
    await act(page,'commit')
  }
  assert.match(await title(page),/1 of 1 correct · 1 ungraded/)
  await act(page,'advance')
  for(let j=0;j<2;j++){
    const i=await page.evaluate(()=>data.run.queue[data.run.pos])
    await page.fill('[data-row]',words[i][0])
    await act(page,'commit')
  }
  await act(page,'advance')
  assert.match(await page.innerText('main'),/— · 2 ungraded/)
  assert.match(await page.innerText('main'),/1\/1 · 1 ungraded/)
  assert.equal(await page.evaluate(()=>log.filter(e=>e.ok===null).length),4)
  await act(page,'today')
  await roundTrip(page,t)
})
test('ordinary mode retains its binary checks and unchanged summary',async t=>{
  const page=await fresh(t)
  await list(page)
  await act(page,'start')
  await act(page,'card')
  await practice(page,'cuppa',false)
  await practice(page,'tea',true)
  await practice(page,'おちゃ',true)
  await act(page,'card')
  await practice(page,'water',true)
  await practice(page,'みず',true)
  for(const [i,[ja,en]] of words.entries()){
    await page.fill('[data-row="'+i+'"][data-col="0"]',ja)
    await page.fill('[data-row="'+i+'"][data-col="1"]',i?en:'cuppa')
  }
  await act(page,'check')
  assert.equal(await title(page),'1 of 2 correct')
  assert.equal(await page.evaluate(()=>data.run.summary[0].ungraded),undefined)
  assert.equal(await page.evaluate(()=>log.filter(e=>e.ok===false).length),2)
})
test('strict preference cannot change the assigned trial or its day-seven review',async t=>{
  const page=await fresh(t)
  await enable(page)
  await list(page)
  await act(page,'trialSetup')
  for(const item of await page.locator('[name=trialWord]').all())await item.check()
  await act(page,'beginTrial')
  assert.equal(await page.evaluate(()=>data.run.strictLegacy),undefined)
  const items=await page.evaluate(()=>data.run.trial.items)
  for(const {word:[ja,en],extra} of items){
    await act(page,'card')
    await practice(page,en,true)
    await practice(page,ja,true)
    if(extra)await practice(page,ja,true)
  }
  assert.equal(await page.evaluate(()=>log.filter(e=>e.source==='trial').length),1)
  await act(page,'pause')
  await act(page,'stop')
  await page.clock.setFixedTime(start+7*day+5000)
  await act(page,'today')
  await act(page,'trialReview')
  assert.equal(await page.evaluate(()=>data.run.strictLegacy),undefined)
  for(let j=0;j<2;j++){
    const kana=await page.evaluate(()=>lesson[data.run.queue[data.run.pos]][0])
    // Legacy accepts this prefix. The opt-in spelling check would reject it.
    await page.fill('[data-row]','〜'+kana)
    await act(page,'commit')
  }
  assert.equal(await title(page),'2 of 2 correct')
  await act(page,'advance')
  assert.deepEqual(await page.evaluate(()=>data.sessions[0].trial.items),items)
  assert.deepEqual(await page.evaluate(()=>log.filter(e=>e.kind==='review').map(e=>[e.ok,!!e.verdict])),[[true,false],[true,false]])
})
test('the shared gloss "this" cannot establish the distinction between これ and この',async t=>{
  const page=await fresh(t)
  await enable(page)
  const listId=await page.evaluate(()=>data.lists.findIndex(l=>['これ','この'].every(w=>l.words.some(x=>x[0]===w))))
  assert.ok(listId>=0,'GENKI pointing words should appear in the same list')
  await page.selectOption('#list',String(listId))
  const count=await page.evaluate(()=>data.lists[data.selected].words.length)
  await page.selectOption('#length',String(count))
  await act(page,'start')
  await act(page,'card')
  assert.equal(await page.evaluate(()=>lesson[data.run.practice.i][0]),'これ')
  await page.fill('#entry','this')
  await act(page,'checkPractice')
  assert.match(await page.innerText('main'),/More than one word fits/)
  assert.deepEqual(await page.evaluate(()=>[log.at(-1).ok,log.at(-1).verdict,records[0].misses]),[null,'unverified',0])
  await act(page,'nextPractice')
  assert.equal(await page.evaluate(()=>data.run.practice.index),1)
})

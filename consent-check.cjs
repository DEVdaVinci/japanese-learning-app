// Run node consent-check.cjs with CHROME and PLAYWRIGHT_CORE as for browser-check.cjs.
// Uses fresh, isolated synthetic profiles, local-only requests and in-memory backups.
const {test, before, after} = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

let browser, backup
const origin = 'https://consent.invalid'
const types = {html:'text/html', js:'text/javascript', css:'text/css', webmanifest:'application/manifest+json'}

async function fresh(t) {
  const context = await browser.newContext({serviceWorkers:'block', viewport:{width:380,height:820}})
  const errors = []
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (url.origin!==origin || !/^[\w-]+\.(?:html|js|css|webmanifest)$/.test(file)) return route.abort()
    return route.fulfill({path:path.join(__dirname,file), contentType:types[path.extname(file).slice(1)]+'; charset=utf-8'})
  })
  const page = await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.on('dialog',d=>d.accept())
  page.setDefaultTimeout(12000)
  await page.goto(origin)
  await page.locator('[data-act=start]').waitFor()
  return page
}
const button = (dialog,name) => dialog.getByRole('button',{name,exact:true})
async function research(page,enabled) {
  await page.evaluate(()=>{window.Research.open({data,log,save})})
  const dialog = page.getByRole('dialog')
  await button(dialog,'Open activity & reflections').click()
  const toggle = dialog.getByRole('checkbox',{name:/Attach context to future study actions/})
  if (enabled===undefined) {
    const state = await toggle.isChecked()
    await button(dialog,'Close').click()
    return state
  }
  await toggle.setChecked(enabled)
  await button(dialog,'Save settings').click()
  await button(dialog,'Open activity & reflections').waitFor()
  await button(dialog,'Close').click()
  await page.evaluate(()=>nextWrite)
}
async function activity(page) {
  const act = async name=>{
    await page.locator('[data-act="'+name+'"]').first().click()
    await page.waitForFunction(()=>!busy)
  }
  await act('start')
  await act('card')
  await act('pause')
  await act('stop')
  await act('today')
  await page.evaluate(()=>nextWrite)
}
async function recovery(page) {
  await page.evaluate(async ()=>{await nextWrite;await window.Recovery.open(db,data,log)})
  return page.getByRole('dialog')
}
async function restore(page,file) {
  const dialog = await recovery(page)
  await dialog.getByLabel('Preview a backup file').setInputFiles({
    name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(file)
  })
  await dialog.getByRole('table',{name:'Profile comparison'}).waitFor()
  assert.match(await dialog.innerText(), /Research logging stays off unless both profiles have opted in/)
  const confirm = dialog.locator('[data-do=restore]')
  assert.ok(await confirm.isDisabled())
  await dialog.getByRole('checkbox',{name:/Replace my current profile/}).check()
  await Promise.all([page.waitForEvent('load'),confirm.click()])
  await page.locator('[data-act=start]').waitFor()
}
before(async ()=>{
  browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
})
after(async ()=>browser?.close())
test('export a real opt-in backup with an existing research annotation',async t=>{
  const donor = await fresh(t)
  await research(donor,true)
  await activity(donor)
  const dialog = await recovery(donor)
  await button(dialog,'Export backup').click()
  backup = await dialog.getByRole('textbox',{name:'Backup JSON'}).inputValue()
  const {local,practice} = JSON.parse(backup)
  assert.equal(local.research.enabled,true)
  assert.equal(local.research.actions.length,1)
  assert.equal(practice.length,1)
})
function switchFixture(value) {
  // These are synthetic documents with a normal checksum so preview reaches its consent rule.
  const {sha256,...body}=JSON.parse(backup)
  body.local.research.enabled=value
  return JSON.stringify({...body,sha256:createHash('sha256').update(JSON.stringify(body)).digest('hex')})
}
const cases = [
  ['explicit opt-out',false,true],
  ['fresh profile',undefined,true],
  ['consent on both sides',true,true],
  ['backup opted out',true,false],
  ['missing backup switch',true,undefined],
  ['text in backup',true,'true'],
  ['number in backup',true,1],
  ['object in backup',true,{value:true}],
  ['array in backup',true,[true]],
  ['null in backup',true,null],
  ['text on device','true',true],
  ['number on device',1,true],
]
for(const [name,current,incoming] of cases){
  test('restore requires two literal opt-ins · '+name,async t=>{
    assert.ok(backup,'The synthetic source profile must export successfully')
    const page = await fresh(t)
    if (typeof current==='boolean') await research(page,current)
    else if (current!==undefined) {
      await page.evaluate(async value=>{
        data.research={enabled:value,trials:[],actions:[]}
        await save()
      },current)
    }
    const expected = current===true && incoming===true
    await restore(page,incoming===true?backup:switchFixture(incoming))
    const original = JSON.parse(backup)
    assert.equal(await page.evaluate(()=>data.research.enabled),expected)
    assert.equal(await research(page),expected)
    assert.deepEqual(await page.evaluate(()=>data.research.actions),original.local.research.actions)
    await activity(page)
    await page.reload()
    await page.locator('[data-act=start]').waitFor()
    const result=await page.evaluate(()=>({
      enabled:data.research.enabled,actions:data.research.actions,contacts:log.length
    }))
    assert.equal(result.enabled,expected)
    assert.equal(result.contacts,2,'Ordinary learning history must keep working')
    assert.deepEqual(result.actions[0],original.local.research.actions[0])
    assert.equal(result.actions.length,expected?2:1,'Only a fully opted-in profile may log the new action')
    if(expected)assert.equal(result.actions[1].index,1)
  })
}

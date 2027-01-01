import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const browser = await chromium.launch({executablePath:process.env.CHROME,headless:true})
try {
  const context = await browser.newContext({serviceWorkers:'block'})
  const page = await context.newPage()
  await context.route('**/*', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic voice archive</title>'}))
  await page.goto('https://voice-archive.invalid/')
  await page.addScriptTag({content:readFileSync('voice.js','utf8')})
  const result = await page.evaluate(async () => {
    const t=Voice._test
    const open=() => new Promise((resolve,reject) => {
      const r=indexedDB.open('jla-voice',2)
      r.onupgradeneeded=()=>{const db=r.result; db.createObjectStore('takes',{keyPath:'id',autoIncrement:true}); db.createObjectStore('catalog',{keyPath:'id'}); db.createObjectStore('settings')}
      r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error)
    })
    const db=await open()
    const put = (records, settings) => new Promise((resolve,reject) => {
      const tx=db.transaction(['takes','catalog','settings'],'readwrite')
      for (const r of records) { tx.objectStore('takes').put(r); tx.objectStore('catalog').put(t.metadata(r)) }
      if(settings)tx.objectStore('settings').put(settings,'preferences')
      tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error)
    })
    const all = () => new Promise((resolve,reject)=>{const r=db.transaction('takes').objectStore('takes').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
    const base={prompt:'synthetic',skill:'speaking',rating:null,blob:new Blob(['source'],{type:'audio/wav'})}
    const source={...base,id:1,created:Date.now()-40*86400000,milestone:false,reference:null}
    const milestone={...base,id:2,created:Date.now(),milestone:true,reference:1,blob:new Blob(['later'],{type:'audio/wav'})}
    await put([source,milestone])
    let incomplete=false
    try {await t.makeArchive(db,[2])} catch {incomplete=true}
    const archive=await t.makeArchive(db,[1,2])
    const same=await t.previewArchive(db,archive)
    const repeat=await t.restoreArchive(db,same)
    const before=(await all()).length
    const altered=JSON.parse(archive)
    altered.takes.forEach(r=>{r.id+=10;if(r.reference)r.reference+=10;r.prompt='other'})
    const preview=await t.previewArchive(db,JSON.stringify(altered))
    const noWriteBeforeConfirm=(await all()).length===before
    await put([], {days:30,maxMB:1,rule:'milestone'})
    let rejected=false
    try {await t.restoreArchive(db,preview)} catch {rejected=true}
    const rollback=(await all()).length===before
    await put([], {days:30,maxMB:1,rule:'all'})
    const added=await t.restoreArchive(db,preview)
    const after=await all(), newSource=after.find(r=>r.prompt==='other'&&!r.milestone), newMarker=after.find(r=>r.prompt==='other'&&r.milestone)
    const again=await t.restoreArchive(db,await t.previewArchive(db,JSON.stringify(altered)))
    db.close()
    return {incomplete,repeat,before,noWriteBeforeConfirm,rejected,rollback,added,linked:newMarker.reference===newSource.id,again,total:after.length}
  })
  assert.deepEqual(result,{incomplete:true,repeat:0,before:2,noWriteBeforeConfirm:true,rejected:true,rollback:true,added:2,linked:true,again:0,total:4})
  await page.evaluate(() => Voice.open())
  await page.getByText('Personal recording archive',{exact:true}).click()
  await page.locator('.transfer-choices input').nth(3).waitFor()
  for (let i=0;i<4;i++) await page.locator('.transfer-choices input').nth(i).check()
  await page.locator('[data-action=transfer-preview]').click()
  await page.locator('.export-preview:visible').waitFor()
  const exported=await page.locator('.export-text').inputValue()
  assert.equal(JSON.parse(exported).takes.length,4)
  await page.locator('.transfer-choices input').nth(1).uncheck()
  assert.equal(await page.locator('.export-preview').isHidden(),true)
  await page.locator('.transfer-text').fill(exported)
  await page.locator('[data-action=import-preview]').click()
  await page.locator('.import-preview:visible').waitFor()
  assert.match(await page.locator('.import-summary').innerText(),/already present/)
  page.once('dialog', dialog => dialog.dismiss())
  await page.locator('[data-action=import-apply]').click()
  assert.equal(await page.locator('.import-preview').isVisible(),true)
  assert.equal(await page.locator('.transfer-choices input').count(),4)
  await page.locator('[data-action=import-cancel]').click()
  assert.equal(await page.locator('.import-preview').isHidden(),true)
  await page.locator('[data-action=close]').click()
  await context.close()
  console.log('Synthetic selective archive, preview, denial, atomic rollback, linked source and repeat import passed.')
} finally {await browser.close()}

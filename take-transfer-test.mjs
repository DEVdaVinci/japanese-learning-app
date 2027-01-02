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
  const tied = await page.evaluate(async archive => {
    const t = Voice._test
    const req = indexedDB.open('jla-voice',2)
    const db = await new Promise((resolve,reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      // The library exports newest first. Two takes can share the same time
      // when the browser rounds timestamps or the clock stops advancing.
      const group = JSON.parse(archive)
      const [later, earlier] = group.takes.filter(r => r.prompt==='synthetic').sort((a,b)=>b.id-a.id)
      later.prompt = earlier.prompt = 'same tick'
      earlier.created = later.created
      group.takes = [later, earlier]
      const text = JSON.stringify(group)
      const added = await t.restoreArchive(db,await t.previewArchive(db,text))
      const read = db.transaction('catalog').objectStore('catalog').getAll()
      const rows = await new Promise((resolve,reject) => {
        read.onsuccess = () => resolve(read.result.filter(row => row.prompt==='same tick'))
        read.onerror = () => reject(read.error)
      })
      const marker = rows.find(row=>row.milestone)
      const prior = t.comparison(rows,marker,'linked')
      const exported = await t.makeArchive(db,rows.map(row=>row.id))
      const again = await t.restoreArchive(db,await t.previewArchive(db,exported))
      // An unlinked copy of this milestone already exists, but its incoming
      // source is new. The preview must not silently drop the attachment.
      later.prompt = earlier.prompt = 'changed comparison'
      const standalone = JSON.stringify({...group,takes:[{...later,reference:null}]})
      await t.restoreArchive(db,await t.previewArchive(db,standalone))
      let conflict = false
      try { await t.previewArchive(db,JSON.stringify(group)) }
      catch (error) { conflict = /different saved comparison/.test(error.message) }

      // Lowering the cap preserves prior recordings. A duplicate-only archive
      // needs no space, so skip it even if the existing library exceeds the cap.
      const tx = db.transaction(['takes','catalog','settings'],'readwrite')
      const full = {id:500,created:Date.now(),milestone:true,prompt:'capacity',
        skill:'speaking',rating:null,blob:new Blob([new Uint8Array(t.MB)],{type:'audio/wav'})}
      tx.objectStore('takes').add(full)
      tx.objectStore('catalog').add(t.metadata(full))
      tx.objectStore('settings').put({days:30,maxMB:1,rule:'all'},'preferences')
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
      const overLimit = await t.restoreArchive(db,await t.previewArchive(db,exported))
      return {added, linked:prior?.id===marker.reference, again, conflict, overLimit}
    } finally {db.close()}
  },exported)
  assert.deepEqual(tied,{added:2,linked:true,again:0,conflict:true,overLimit:0})
  await context.close()
  console.log('Synthetic selective archive, preview, denial, atomic rollback, linked source and repeat import passed.')
} finally {await browser.close()}

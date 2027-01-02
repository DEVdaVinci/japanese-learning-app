// CHROME=<local Chromium> PLAYWRIGHT_CORE=<local module> node voice-transfer-adversarial.mjs
// All stores, audio bytes and user settings here belong to a temporary offline browser.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const browser = await chromium.launch({executablePath:process.env.CHROME, headless:true})
try {
  const page = await browser.newPage({offline:true, serviceWorkers:'block'})
  const errors = [], requests = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('download', () => errors.push('Unrequested download'))
  await page.route('**/*', route => {
    requests.push(route.request().url())
    if (requests.length === 1 && requests[0] === 'https://voice.invalid/') {
      return route.fulfill({contentType:'text/html', body:'<title>Offline voice test</title>'})
    }
    return route.abort()
  })
  await page.goto('https://voice.invalid/')
  await page.addScriptTag({content:readFileSync(new URL('./voice.js', import.meta.url), 'utf8')})
  await page.evaluate(async () => {
    const {makeArchive, parseArchive, previewArchive, restoreArchive, metadata, DAY} = Voice._test
    function check(ok, detail) { if (!ok) throw Error(detail) }
    async function reject(work, detail) {
      try { await work() } catch { return }
      throw Error('Unexpected acceptance of ' + detail)
    }
    const calls = []
    const blocked = api => () => { calls.push(api); throw Error('Unexpected ' + api) }
    navigator.mediaDevices.getUserMedia = blocked('microphone')
    navigator.share = blocked('share')
    navigator.clipboard.writeText = blocked('clipboard')
    window.showDirectoryPicker = blocked('directory permission')
    window.showSaveFilePicker = blocked('file permission')
    localStorage.setItem('synthetic-study-state', 'unrelated-study-data')

    const now = Date.now()
    const take = {id:41, prompt:'曜日', skill:'speaking', rating:2, milestone:false, created:now - DAY,
      reference:null, type:'audio/webm;codecs=opus', audio:btoa('synthetic bytes')}
    const marker = {...take, id:42, created:now, milestone:true, reference:41, audio:btoa('later')}
    const archive = (...takes) => JSON.stringify({format:'jla-voice-archive', version:1, takes})
    const bad = [
      '{', '{}', JSON.stringify({format:'jla-voice-archive', version:2, takes:[take]}),
      archive(), archive(take, marker, take), archive(marker),
      archive(...Array.from({length:1001}, (_,i) => ({...take, id:i+1}))),
      archive(take, {...marker, reference:42}), archive(take, {...marker, milestone:false}),
      archive(take, {...marker, skill:'other'}), archive(take, {...marker, created:take.created - DAY}),
      ...[{prompt:{}}, {id:-1}, {created:1e100}, {rating:4}, {milestone:1}, {audio:'data:audio/wav,'},
        {audio:''}, {type:'text/html'}, {type:'image/svg+xml'}, {prompt:'字'.repeat(1001)}]
        .map(fields => archive({...take, ...fields}))
    ]
    for (const [index,text] of bad.entries()) await reject(() => parseArchive(text), 'invalid file ' + index)

    // Open the application's actual database in this fresh origin, then use a second
    // connection to simulate another tab modifying settings between preview and restore.
    await Voice.open()
    document.querySelector('[data-action=close]').click()
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('jla-voice')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    function write(operation) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['takes','catalog','settings'], 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        operation(tx)
      })
    }
    const settings = {days:7, maxMB:1, rule:'all'}
    const configure = next => write(tx => tx.objectStore('settings').put({...settings, ...next}, 'preferences'))
    const snapshot = async () => {
      const tx = db.transaction(['takes','catalog','settings'])
      const read = name => new Promise((resolve, reject) => {
        const req = tx.objectStore(name).getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const [takes, catalog, prefs] = await Promise.all(['takes','catalog','settings'].map(read))
      const audio = await Promise.all(takes.map(row => row.blob.text()))
      return JSON.stringify({takes, audio, catalog, prefs})
    }
    await configure({})
    const unrelated = {id:7, prompt:'Unselected synthetic', skill:'speaking', rating:null,
      milestone:true, reference:null, created:now, blob:new Blob(['excluded'], {type:'audio/mp4'})}
    await write(tx => {
      tx.objectStore('takes').add(unrelated)
      tx.objectStore('catalog').add(metadata(unrelated))
    })
    const baseline = await snapshot()
    const pair = archive(take, marker)
    await reject(() => previewArchive(db, archive(take, {...take, id:81})), 'duplicate within file')
    const preview = await previewArchive(db, pair)
    check(await snapshot() === baseline, 'Preview wrote to storage')
    for (const rule of ['first', 'milestone']) {
      await configure({rule})
      const before = await snapshot()
      await reject(() => restoreArchive(db, preview), 'changed rule ' + rule)
      check(await snapshot() === before, 'Partial restore or changed preferences')
    }
    await configure({})
    const large = await previewArchive(db, archive({...take, audio:btoa('x'.repeat(1048576))}))
    await reject(() => restoreArchive(db, large), 'combined library over capacity')
    check(await snapshot() === baseline, 'Capacity failure changed local recordings')

    // Fail after audio writes begin, when the first corresponding catalog insert succeeds.
    const add = IDBObjectStore.prototype.add
    let interrupted = false
    IDBObjectStore.prototype.add = function(...args) {
      const req = add.apply(this, args)
      if (this.name === 'catalog') req.addEventListener('success', () => {
        if (!interrupted) {
          interrupted = true
          this.transaction.abort()
        }
      })
      return req
    }
    try { await reject(() => restoreArchive(db, preview), 'interrupted transaction') }
    finally { IDBObjectStore.prototype.add = add }
    check(interrupted && await snapshot() === baseline, 'Aborted import left catalog or audio changes')
    check(await restoreArchive(db, preview) === 2, 'Retry after abort failed')
    const restored = await snapshot()
    await reject(() => restoreArchive(db, preview), 'stale preview')
    const renumbered = archive({...take,id:104}, {...marker,id:105,reference:104})
    check(await restoreArchive(db, await previewArchive(db, renumbered)) === 0, 'Duplicate IDs from another device')
    await reject(() => previewArchive(db, archive({...marker,reference:null})), 'conflicting saved comparison')
    check(await snapshot() === restored, 'Duplicate changed local recordings')
    const [privateTake, earlier, later] = JSON.parse(restored).takes
    check(later.reference === earlier.id && privateTake.id === 7, 'Reference linked to wrong recording')
    await reject(() => makeArchive(db, [later.id]), 'missing comparison source')
    await reject(() => makeArchive(db, [earlier.id, 9999]), 'disappeared selection')

    // Observe byte reads as well as the final archive to detect unnecessary access.
    const reads = []
    const getAll = IDBObjectStore.prototype.getAll, get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.getAll = function(...args) {
      if (this.name === 'takes') reads.push('all')
      return getAll.apply(this, args)
    }
    IDBObjectStore.prototype.get = function(key) {
      if (this.name === 'takes') reads.push(key)
      return get.call(this, key)
    }
    let text
    try {
      text = await makeArchive(db, [earlier.id, later.id])
      check(!reads.includes('all') && !reads.includes(7), 'Unselected audio read during export')
      reads.length = 0
      await previewArchive(db, text)
      check(!reads.includes('all') && !reads.includes(7), 'Read unrelated audio during duplicate preview')
    }
    finally { IDBObjectStore.prototype.getAll = getAll; IDBObjectStore.prototype.get = get }
    check(!text.includes('Unselected') && !text.includes(btoa('excluded')) &&
      !text.includes('unrelated-study-data') && parseArchive(text).length === 2, 'Private data in selection')
    check(await snapshot() === restored, 'Export changed retention or recordings')
    await Voice.open()
    const find = s => document.querySelector('.voice-dialog ' + s)
    const act = name => find('[data-action="' + name + '"]').onclick()
    find('.transfer').open = true
    const selected = find('.transfer-choices input[value="' + earlier.id + '"]')
    selected.click()
    await act('transfer-preview')
    const link = find('.export-link')
    check(!find('.export-preview').hidden && link.href.startsWith('blob:'), 'Missing selected preview')
    check(parseArchive(find('.export-text').value).length === 1, 'Unexpected recording in transfer text')
    selected.click()
    check(find('.export-preview').hidden && !find('.export-text').value && !link.getAttribute('href'),
      'Deselected recording still available for download')

    const input = find('.transfer-text')
    const edit = text => {
      input.value = text
      input.dispatchEvent(new Event('input', {bubbles:true}))
    }
    const extra = archive({...take, prompt:'Additional synthetic'})
    edit(extra)
    await act('import-preview')
    check(!find('.import-preview').hidden, 'Import preview unavailable')
    window.confirm = () => false
    await act('import-apply')
    check(await snapshot() === restored, 'Declined confirmation wrote recordings')
    await act('import-cancel')
    check(find('.import-preview').hidden, 'Cancelled preview still visible')
    window.confirm = () => true
    await act('import-apply')
    check(await snapshot() === restored, 'Cancelled import remained actionable')
    edit(extra)
    const pending = act('import-preview')
    if (!input.disabled && !input.readOnly) edit('invalid')
    await pending
    if (input.value === 'invalid') check(find('.import-preview').hidden, 'Stale import after source edit')
    act('close')
    check(await snapshot() === restored, 'Preview or close changed stored audio')
    const expired = {...take, created:now - 60 * DAY}
    const ordinary = {...expired, id:43, prompt:'Expired routine'}
    const retained = await previewArchive(db, archive(expired, {...marker, created:now - 31 * DAY}, ordinary))
    check(await restoreArchive(db, retained) === 3, 'Expired comparison import failed')
    await Voice.open()
    const afterCleanup = JSON.parse(await snapshot())
    const source = afterCleanup.takes.find(row => row.created === expired.created)
    check(source?.prompt === expired.prompt && afterCleanup.takes.some(row => row.reference === source.id),
      'Routine cleanup broke a saved comparison')
    check(!afterCleanup.catalog.some(row => row.prompt === ordinary.prompt) &&
      !afterCleanup.takes.some(row => row.prompt === ordinary.prompt), 'Expired ordinary recording survived cleanup')
    check(afterCleanup.catalog.length === 5 && afterCleanup.takes.length === 5, 'Retention removed unrelated takes')
    act('close')
    db.close()
    check(localStorage.length === 1 && localStorage.getItem('synthetic-study-state') === 'unrelated-study-data',
      'Archive operations changed unrelated local storage')
    check(!navigator.onLine && !calls.length, 'Unexpected privilege request ' + calls)
  })
  assert.deepEqual(requests, ['https://voice.invalid/'])
  assert.deepEqual(errors, [])
  console.log('Voice archive validation, retention rules, rollback, duplicate replay and offline privacy passed.')
} finally {
  await browser.close()
}

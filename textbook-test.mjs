// node textbook-test.mjs. Set CHROME and PLAYWRIGHT_CORE for the offline dialog checks.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {webcrypto} from 'node:crypto'
import vm from 'node:vm'

const read = name => readFileSync(new URL(name, import.meta.url),'utf8')
const editor = read('./textbook.js'), imports = read('./imports.js')
const window = {}
vm.runInNewContext(editor.replace('window.Textbook = {open}', 'window.Textbook = {open, validate, pageId}'),
  {window,crypto:webcrypto})
const {validate,pageId} = window.Textbook
validate('本'.repeat(120),'あ'.repeat(12000))
validate('Textbook p. 15','かな\n漢字\n<em>plain text</em>')
for (const label of ['', '   ', 'a\rb', 'a\nb', 'a\0b','x'.repeat(121)]) {
  assert.throws(() => validate(label,'学校'), /label/)
}
for (const text of ['', '\t\n', '語\0尾','あ'.repeat(12001)]) {
  assert.throws(() => validate('Textbook',text), /12,000/)
}
assert.match(pageId(),/^[a-zA-Z0-9_-]{1,64}$/)
assert.notEqual(pageId(),pageId())

// The native picker returns a single untagged response. Cancelling one editor
// must never release an in-flight request to a different editor.
vm.runInNewContext(imports,{window})
const bridge = window.StudyPhotoBridge
const received = [], first = {}, second = {}
assert.equal(bridge.available,false)
assert.throws(() => bridge.request(first, () => {}), /unavailable/)
let picks = 0
window.StudyPhoto = {pick() { picks++ }}
bridge.request(first, text => received.push(text))
bridge.cancel(first)
assert.throws(() => bridge.request(second, () => {}), /previous photo/)
assert.equal(picks,1)
window.photoResult('old reply','')
bridge.request(second, text => received.push(text))
bridge.cancel(first)
window.photoResult('new reply','')
window.photoResult('duplicate','')
assert.deepEqual(received,['new reply'])
window.StudyPhoto = {pick() { throw Error('test picker failure') }}
bridge.request(first, (text, message) => assert.match(message,/picker/))
window.StudyPhoto = {pick() { window.photoResult('recovered','') }}
bridge.request(first, text => received.push(text))
assert.equal(received.at(-1),'recovered')
console.log('Textbook field limits, IDs, optional photo bridge and late callbacks passed.')

async function dialogChecks() {
  const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE)
  const browser = await chromium.launch({executablePath:process.env.CHROME,headless:true})
  try {
    const page = await browser.newPage({serviceWorkers:'block',offline:true})
    const requests = [], errors = []
    page.on('pageerror',e => errors.push(e.message))
    await page.route('**/*',route => {
      requests.push(route.request().url())
      if (requests.length === 1 && requests[0] === 'https://pages.invalid/') {
        return route.fulfill({contentType:'text/html',body:'<title>Local reference test</title>'})
      }
      return route.abort()
    })
    await page.goto('https://pages.invalid/')
    await page.addScriptTag({content:imports})
    await page.addScriptTag({content:editor})
    await page.evaluate(async () => {
      const check = (condition, message) => { if (!condition) throw Error(message) }
      const profile = {course:{events:[],completed:[]}, research:{enabled:false}}
      let fail = true, saves = 0, refreshes = 0
      const options = {data:profile, unit:'lesson-1/0', title:'Synthetic section',
        async save() {
          if (fail) throw Error('Synthetic storage failure')
          saves++
        }, refresh() {refreshes++}}
      const open = unit => Textbook.open({...options,unit:unit || options.unit})
      const find = s => document.querySelector('.textbook-dialog ' + s)
      const button = action => find('[data-book="' + action + '"]')
      const act = name => button(name).onclick()
      const label = () => find('[name=label]')
      const field = () => find('[name=text]')
      const issue = () => find('[role=alert]').textContent
      const edit = (el,value) => {
        el.value = value
        el.dispatchEvent(new Event('input',{bubbles:true}))
      }
      const pages = () => profile.course.bookPages || []
      let allow = false
      window.confirm = () => allow
      const first = open()
      check(button('ocr').disabled && !field().disabled,'Unsupported OCR blocked typing')
      await act('save')
      check(!pages().length && issue(),'Accepted blank page')
      const literal = '<img src="https://invalid.invalid/image" onerror="window.injected=true">'
      edit(label(),literal)
      edit(field(),'かな\n' + literal)
      const close = new Event('cancel',{cancelable:true})
      first.dispatchEvent(close)
      check(close.defaultPrevented && first.open,'Escape lost an unsaved page')
      await act('save')
      check(!Object.hasOwn(profile.course,'bookPages') && !refreshes && !saves,'Failed save changed profile')
      check(field().value.includes(literal) && issue().includes('storage'),'Storage failure lost draft')
      fail = false
      await act('save')
      const saved = pages()[0]
      check(Object.keys(saved).sort().join() === 'id,label,text,unit','Unexpected persisted fields')
      check(!find('.textbook-pages img') && !window.injected && !field().disabled,'Untrusted markup rendered')
      check(find('[role=status]').textContent.includes('saved') && refreshes === 1, 'Save confirmation missing')
      act('new')
      edit(label(),literal)
      edit(field(),'Second page')
      await act('save')
      check(pages().length === 1 && issue(),'Duplicate label changed first page')
      edit(label(),'Synthetic 2')
      await act('save')
      const second = pages()[1]
      check(second.id !== saved.id && pages().length === 2,'New page replaced first page')
      edit(field(),'Draft changes')
      find('[data-page-id]').click()
      check(field().value === 'Draft changes','Switch discarded edits without approval')
      allow = true
      find('[data-page-id]').click()
      edit(field(),'Updated')
      await act('save')
      check(pages()[0].id === saved.id && pages()[1].text === 'Second page','Wrong page edited')
      fail = true
      await act('delete')
      check(pages().length === 2 && pages()[0].text === 'Updated','Failed delete removed page')
      fail = false
      await act('delete')
      check(pages().length === 1 && field().value === 'Second page','Delete changed wrong page')
      act('close')
      let requests = 0
      window.StudyPhoto = {pick() { requests++ }}
      open('lesson-1/1')
      check(!field().value && !find('[data-page-id]'),'Other section visible')
      edit(label(),'Japanese text')
      edit(field(),'下書き')
      act('ocr')
      edit(field(),'Correction')
      photoResult('LATE','')
      check(field().value === 'Correction','OCR superseded a user edit')
      act('ocr')
      photoResult('ignored','Canceled')
      check(issue() === 'Canceled' && field().value === 'Correction','OCR cancellation added text')
      act('ocr')
      photoResult('x'.repeat(12000),'')
      check(issue() && field().value === 'Correction','Oversized OCR clipped or replaced text')
      act('ocr')
      photoResult('学校\nみず','')
      check(field().value === 'Correction\n学校\nみず' && pages().length === 1,'OCR bypassed review')
      edit(field(),'学校\n水')
      await act('save')
      check(pages()[1].unit === 'lesson-1/1' && pages()[1].text === '学校\n水','Corrected text missing')
      act('ocr')
      act('close')
      const importer = Imports.open({lists:[],data:{importOutcomes:{enabled:false}}})
      const control = id => importer.querySelector('#import-' + id)
      importer.querySelector('[data-method=photo]').click()
      control('pick').click()
      check(requests === 5 && control('source-error').textContent,'Overlapping native requests')
      photoResult('LATE PAGE','')
      check(!control('text').value,'Textbook text leaked into vocabulary')
      control('pick').click()
      control('close').click()
      open()
      photoResult('LATE IMPORT','')
      check(field().value === 'Second page','Vocabulary leaked into textbook')
      check(profile.course.events.length === 0 && !profile.research.enabled && refreshes === saves,
        'Reference editing affected study or research')
      act('close')
      const text = '学校,school\n水,water'
      let imported
      const paste = Imports.open({lists:[],initialText:text,onSave:list => { imported = list }})
      const source = paste.querySelector('#import-text')
      const preview = paste.querySelector('#import-rows')
      check(source.value === text && !preview.children.length && !imported,'Pre-filled source committed without review')
      check(paste.querySelector('[data-method=paste]').getAttribute('aria-pressed') === 'true','Wrong paste state')
      paste.querySelector('#import-preview').click()
      check(preview.children.length === 2 && !imported,'Pasted pairs missing or saved without confirmation')
      paste.querySelector('#import-close').click()
      check(!imported && pages().length === 2,'Closing preview changed the list or reference')
    })
    assert.deepEqual(requests,['https://pages.invalid/'])
    assert.deepEqual(errors,[])
    console.log('Offline editor, rollback, page selection, OCR corrections and cross-dialog privacy passed.')
  } finally { await browser.close() }
}

if (process.env.CHROME && process.env.PLAYWRIGHT_CORE) await dialogChecks()

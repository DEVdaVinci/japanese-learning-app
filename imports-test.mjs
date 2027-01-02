// Run node imports-test.mjs. The optional browser test uses CHROME, PLAYWRIGHT_CORE and Python 3.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {createRequire} from 'node:module'

const source = readFileSync(new URL('./imports.js', import.meta.url), 'utf8')
const sandbox = {window:{}, TextDecoder, Intl, localStorage:{getItem:() => '[]'}}
vm.runInNewContext(source.replace('window.Imports = {open}',
  'window.Imports = {open, parse, readFile, review, timer, summarize, metrics}'), sandbox)
const {parse, readFile, review, timer, summarize, metrics} = sandbox.window.Imports
const equal = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected)

equal(parse('\uFEFFJapanese,English\r\n猫,"cat, feline"\r\n犬,"the ""dog"""\n'),
  [['猫','cat, feline'], ['犬','the "dog"']])
equal(parse('日本語\t意味\tReading\n学校\tschool\tがっこう'), [['学校','school']])
equal(parse('English;Japanese\n"red\napple";林檎'), [['林檎','red apple']])
equal(parse('cat\t猫\ndog\t犬', 'tsv', true), [['猫','cat'],['犬','dog']])
equal(parse('ねこ，cat，feline\n水，water'), [['ねこ','cat','feline'],['水','water']])
equal(parse('猫;cat, feline\n犬;dog, canine'), [['猫','cat, feline'],['犬','dog, canine']])
equal(parse('猫,cat; feline\n犬,dog; canine'), [['猫','cat; feline'],['犬','dog; canine']])
equal(parse('猫,犬\tpets\n空\tsky'), [['猫,犬','pets'],['空','sky']])
equal(parse('かな\t意味\nうみ\tsea\nそら\tsky'), [['うみ','sea'],['そら','sky']])
equal(parse('"猫,犬"，pets'), [['猫,犬','pets']])
equal(parse('"赤,\n青";colors'), [['赤, 青','colors']])
equal(parse('Kana,English,Japanese\nがっこう,school,学校'), [['学校','school']])
equal(parse('お茶 tea\n青い空 : blue sky\n犬 - dog'), [['お茶','tea'],['青い空','blue sky'],['犬','dog']])
equal(parse('猫です。犬です！猫です。'), [['猫です',''],['犬です','']])
equal(parse('朝，雨です。夜は晴れ。'), [['朝，雨です',''],['夜は晴れ','']])
assert.throws(() => parse(Array.from({length:1001}, (_, i) => '猫' + i).join('。')), /shorter/)
assert.ok(parse('東京で猫を見た。','words').some(([v]) => v.includes('猫')))
equal(parse('#separator:tab\n#html:true\n#deck column:1\n#tags column:4\nDeck\t<b>水</b>\twater &amp; ice\tN5'),
  [['水','water & ice']])
const ruby = '<ruby>学<rp>(</rp><rt>がく</rt><rp>)</rp>校<rt>こう</rt></ruby>'
equal(parse('#separator:tab\n#html:true\n' + ruby + '\t<b>school</b><br>building[sound:clip.mp3]\n' +
  '<span title="x > y">食</span>べる\tto <i>eat</i> &amp; drink'),
  [['学校','school building'],['食べる','to eat & drink']])
equal(parse('#separator:tab\n#html:false\n' + ruby + '\tschool'), [[ruby,'school']])
equal(parse('猫,<img src=x onerror=alert(1)>'), [['猫','<img src=x onerror=alert(1)>']])
assert.throws(() => parse('猫,"unfinished'), /quot/i)
assert.throws(() => parse('猫,"cat"x'), /separator/i)
assert.throws(() => parse('猫'.repeat(500001)), /smaller/i)

const rows = [[' 猫 ','Cat','Kitten'], ['猫','pet'], ['子猫','KITTEN'], ['犬','dog'],
  ['鳥',''], ['abc','letters'], ['林','tree','Tree'], ['空','x'.repeat(81)]].map(fields => ({fields,include:true}))
const library = [{name:'Animals',words:[['猫','cat']]}]
const kanaRows = [['は\u3099す','bus'],['ばす','vehicle']].map(fields => ({fields,include:true}))
assert.match(review(kanaRows,[]).notices[1].issue,/Repeated Japanese/)
const {words, notices} = review(rows, library)
equal(words, [['猫','Cat','Kitten'],['犬','dog']])
assert.equal(notices[0].known, true)
assert.equal(notices[1].known, false)
for (const i of [1,2,4,5,6,7]) assert.ok(notices[i].issue)
rows[0].include = false
equal(review(rows, library).words, [['猫','pet'],['子猫','KITTEN'],['犬','dog']])
assert.equal(library[0].words.length, 1)

const decode = (name, bytes) => readFile(new File([bytes],name), false)
assert.equal(await decode('notes.txt', Buffer.from('\ufeff木\ttree','utf16le')), '木\ttree')
assert.equal(await decode('vocab.csv','水,water'), '水,water')
await assert.rejects(decode('deck.apkg','test'), /Anki/)
await assert.rejects(decode('sheet.xlsx','invalid'), /workbook/i)
await assert.rejects(decode('bad.tsv', Uint8Array.of(0xff)), /UTF/)
await assert.rejects(decode('empty.txt',''), /empty/)

let now = 500
const clock = timer(() => now)
clock.resume()
now += 2500
clock.resume()
clock.pause()
now += 20000
clock.resume()
now += 500
assert.equal(clock.seconds(), 3)
equal(summarize([{method:'manual',seconds:3,count:2},{method:'manual',seconds:7,count:3},
  {method:'photo',seconds:1,count:2}]), ['Manual · 5 words in 10 s · 2.0 s/word','Photo · 2 words in 1 s · 0.5 s/word'])
sandbox.localStorage.getItem = () => 'invalid'
equal(metrics(), [])
sandbox.localStorage.getItem = () => JSON.stringify(Array(51).fill({method:'paste',count:2,seconds:2}))
assert.equal(metrics().length, 50)
console.log('Import parsing, corrections, file validation and timing passed.')

// Build just the parts read by the importer, with phonetic guides in both string formats.
function workbookFixture() {
  const parts = {
    'xl/workbook.xml': '<workbook xmlns:r="urn:rels"><sheets><sheet r:id="r1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><r><t>学</t></r><r><t>校</t></r><rPh sb="0" eb="2"><t>ガッコウ</t></rPh></si></sst>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
      <row><c r="A1" t="inlineStr"><is><t>English</t></is></c><c r="B1" t="inlineStr"><is><t>Japanese</t></is></c></row>
      <row><c r="A2" t="inlineStr"><is><t>school</t></is></c><c r="B2" t="s"><v>0</v></c></row>
      <row><c r="A3" t="inlineStr"><is><t>red
      apple</t></is></c><c r="B3" t="inlineStr"><is><t>林檎</t><rPh sb="0" eb="2"><t>リンゴ</t></rPh></is></c></row>
    </sheetData></worksheet>`
  }
  const zip = `
import io, json, sys, zipfile
data = io.BytesIO()
with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as archive:
    for path, xml in json.load(sys.stdin.buffer).items():
        archive.writestr(path, xml)
sys.stdout.buffer.write(data.getvalue())
`
  return execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-B', '-c', zip],
    {input:JSON.stringify(parts)})
}

async function dialogCheck() {
  const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const browser = await chromium.launch({executablePath:process.env.CHROME,headless:true})
  try {
    const page = await browser.newPage({viewport:{width:360,height:740}})
    const styles = readFileSync(new URL('./index.html',import.meta.url),'utf8').split('<style>')[1].split('</style>')[0]
    await page.route('**/*', route => route.request().url() === 'https://study.invalid/'
      ? route.fulfill({contentType:'text/html',body:'<style>' + styles + '</style><body></body>'})
      : route.abort())
    await page.goto('https://study.invalid/')
    await page.addScriptTag({content:source})
    await page.evaluate(async () => {
      const check = (ok, message) => { if (!ok) throw Error(message) }
      const get = id => document.getElementById('import-' + id)
      const method = value => document.querySelector('[data-method="' + value + '"]').click()
      const edit = (input, value) => {
        input.value = value
        input.dispatchEvent(new Event('input',{bubbles:true}))
      }
      let saved, fail = true
      window.StudyPhoto = {pick() { window.photoResult('猫,cat\n犬,dog','') }}
      const options = {lists:[], async onSave(list) {
        if (fail) throw Error('Test failure')
        saved = list
      }}
      const dialog = window.Imports.open(options)
      check(get('tracking').hidden && get('copy-context').hidden, 'Research controls active without profile')
      method('photo')
      get('pick').click()
      get('preview').click()
      check(get('rows').children.length === 2, 'photo results missing')
      check(dialog.scrollWidth <= dialog.clientWidth, 'mobile overflow')
      edit(get('name'), 'Practice')
      const inputs = get('rows').querySelectorAll('input[type=text]')
      edit(inputs[3], 'CAT')
      await get('save').onclick()
      check(!saved && get('error').textContent, 'duplicate accepted')
      edit(inputs[3], 'dog')
      await get('save').onclick()
      check(dialog.open && !get('save').disabled && !localStorage.length, 'failed save discarded edits or recorded time')
      fail = false
      await get('save').onclick()
      check(!dialog.open && saved.words[1][0] === '犬', 'save failed')
      window.Imports.open(options)
      check(get('stats').textContent.includes('Photo'), 'time missing')
      method('paste')
      edit(get('text'), '犬,"dog')
      get('preview').click()
      check(get('source-error').textContent && get('text').value, 'missing parse feedback')
      edit(get('text'), '犬,<img src=x onerror=alert(1)>\n犬,<img src=x onerror=alert(1)>')
      get('preview').click()
      check(!get('rows').querySelector('img'), 'untrusted markup')
      check(!get('rows').children[1].querySelector('input').checked, 'exact repeat selected')
      get('all').click()
      check(!get('rows').querySelector('input:checked'), 'bulk uncheck failed')
      get('close').click()
      const previous = localStorage.length
      localStorage.clear()
      check(previous > 0, 'Missing legacy timing')
      window.Imports.open({...options, data:{importOutcomes:{enabled:false}}})
      method('paste')
      edit(get('text'), '猫,cat\n犬,dog')
      get('preview').click()
      edit(get('name'), 'No timing')
      await get('save').onclick()
      check(saved.name === 'No timing' && !localStorage.length, 'Missing timing module bypassed opt-out')
    })
    await page.evaluate(() => {
      window.Imports.open({lists:[], data:{importOutcomes:{enabled:false}}})
    })
    await page.click('[data-method="file"]')
    await page.setInputFiles('#import-file', {name:'words.xlsx', mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer:workbookFixture()})
    await page.waitForFunction(() => !document.getElementById('import-file').disabled)
    assert.equal(await page.locator('#import-source-error').textContent(), '')
    equal(await page.locator('#import-rows input[type=text]').evaluateAll(inputs => inputs.map(i => i.value)),
      ['学校','school','林檎','red apple'])
    console.log('Mobile import dialog passed.')
  } finally { await browser.close() }
}

if (process.env.CHROME) await dialogCheck()

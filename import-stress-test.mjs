// Set CHROME and PLAYWRIGHT_CORE and run node import-stress-test.mjs with Python 3.
// Synthetic files only. Both ZIP creation and browser import run in memory.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const source = readFileSync(new URL('./imports.js', import.meta.url), 'utf8')
const marker = '<img src="https://example.invalid/image" onerror="window.executed=true">'
const script = '<script>window.executed=true</script>'
const sheet = rows => '<worksheet><sheetData>' + rows + '</sheetData></worksheet>'
const row = (ja, en) => `<row><c t="inlineStr"><is><t>${ja}</t></is></c><c t="inlineStr"><is><t>${en}</t></is></c></row>`
const formula = '<row><c t="str"><f>CONCAT("山","川")</f><v>山川</v></c><c><v>cached</v></c></row>'
const first = 'xl/worksheets/sheet2.xml'
const second = 'xl/worksheets/sheet1.xml'
const links = 'xl/_rels/workbook.xml.rels'
const parts = {
  'xl/workbook.xml': '<workbook xmlns:r="urn:rels"><sheets><sheet r:id="two"/><sheet r:id="one"/></sheets></workbook>',
  [links]: `<Relationships>
    <Relationship Id="one" Target="worksheets/sheet1.xml"/>
    <Relationship Id="two" Target="/xl/worksheets/sheet2.xml"/>
  </Relationships>`,
  [second]: sheet(row('無視', 'ignore') + formula),
  [first]: sheet(row('学校', '<![CDATA[' + marker + ']]>') + row('林檎', '<![CDATA[' + script + ']]>'))
}

function workbook(overrides = {}, shortSize = false) {
  const zip = `
import io, json, sys, zipfile
parts, short_size = json.load(sys.stdin.buffer)
data = io.BytesIO()
with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as archive:
    for path, body in parts.items():
        archive.writestr(path, bytes(body) if isinstance(body, list) else body)
raw = data.getvalue()
if short_size:
    # The final part advertises less space than its actual decompressed XML.
    size = raw.rindex(b'PK\\x01\\x02') + 24
    raw = raw[:size] + (16).to_bytes(4, 'little') + raw[size+4:]
sys.stdout.buffer.write(raw)
`
  return execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-B', '-c', zip],
    {input:JSON.stringify([{...parts, ...overrides}, shortSize]), timeout:5000})
}

const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME})
try {
  const page = await browser.newPage({offline:true, serviceWorkers:'block'})
  page.setDefaultTimeout(5000)
  const requests = [], errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    if (route.request().url() === 'https://study.invalid/' && !requests.length) {
      requests.push(route.request().url())
      return route.fulfill({contentType:'text/html', body:'<body></body>'})
    }
    requests.push(route.request().url())
    return route.abort()
  })
  await page.goto('https://study.invalid/')
  await page.addScriptTag({content:source})
  await page.evaluate(() => {
    window.executed = false
    window.shared = false
    navigator.share = async () => { window.shared = true }
    window.Imports.open({lists:[], data:{importOutcomes:{enabled:false}}, onSave:list => { window.saved = list }})
    document.querySelector('[data-method="file"]').click()
  })
  const fields = page.locator('#import-rows input[type=text]')
  async function load(buffer, name = 'test.xlsx') {
    await page.setInputFiles('#import-file', {name, mimeType:'application/octet-stream', buffer})
    await page.waitForFunction(() => {
      const input = document.querySelector('#import-file')
      return !input.disabled && !input.value
    })
    return page.textContent('#import-source-error')
  }
  async function reject(buffer, message, name) {
    assert.match(await load(buffer, name), message)
    assert.equal(await fields.count(), 0)
    assert.equal(await page.inputValue('#import-text'), '')
  }

  await reject(Buffer.from([0xed, 0xa0, 0x80]), /UTF-8/, 'invalid.csv')
  await reject(Buffer.from([0xff, 0xfe, 0x00, 0xd8]), /UTF-16/, 'invalid.tsv')
  await reject(Buffer.from('猫,cat\0'), /text export/, 'nul.txt')
  await reject(Buffer.alloc(5000001), /5 MB/, 'oversized.csv')
  await reject(workbook({[first]:sheet(row('山','mountain') + formula)}), /values only/)
  await reject(workbook({[first]:'<worksheet><row></worksheet>'}), /XML/)
  await reject(workbook({[first]:[0xed, 0xa0, 0x80]}), /workbook/)
  await reject(workbook({[first]:'<!DOCTYPE worksheet>' + sheet('')}), /XML declaration/)
  await reject(workbook({[links]:'<Relationships><Relationship Id="two" Target="https://example.invalid/sheet.xml" TargetMode="External"/></Relationships>'}), /worksheet first/)
  await reject(workbook({[first]:sheet('<row><c t="s"><v>42</v></c></row>')}), /shared string/)
  await reject(workbook({[first]:sheet('<row><c r="CW1"><v>1</v></c></row>')}), /100 columns/)
  await reject(workbook({[first]:sheet(row('猫', 'cat').repeat(1001))}), /1,000 rows/)
  await reject(workbook({[first]:sheet(row('猫', 'x'.repeat(500000)))}), /smaller worksheet/)
  await reject(workbook({[first]:sheet('x'.repeat(2000001))}), /smaller, unencrypted/)
  await reject(workbook({[first]:sheet('x'.repeat(100000))}, true), /workbook/)

  assert.equal(await load(workbook()), '', 'Successful retry kept the previous file error')
  assert.deepEqual(await fields.evaluateAll(nodes => nodes.map(node => node.value)), ['学校',marker,'林檎',script])
  assert.equal(await page.locator('#import-rows img, #import-rows script').count(), 0)
  await page.fill('#import-name', 'Synthetic')
  await page.click('#import-save')
  await page.waitForSelector('dialog', {state:'detached'})
  assert.deepEqual(await page.evaluate(() => window.saved.words), [['学校',marker],['林檎',script]])
  assert.equal(await page.evaluate(() => window.executed || window.shared || navigator.onLine), false)
  assert.deepEqual(requests, ['https://study.invalid/'])
  assert.deepEqual(errors, [])
  console.log('Offline import passed invalid encodings, formula caches, malformed XML, size limits, first-sheet selection and inert markup.')
} finally {
  await browser.close()
}

// Shared offline vocabulary editor.
(() => {
  'use strict'

  const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〇]/u
  const clean = value => value.trim().normalize('NFC')
  const norm = value => clean(value).toLowerCase().replaceAll('’', "'")
  const key = word => JSON.stringify(word.slice(0, 2).map(norm))
  const maxText = 500000
  const maxRows = 1000

  function checkSize(text) {
    if (text.length > maxText) throw Error('Choose a smaller section (up to 500,000 characters).')
  }

  // Only separators outside quoted fields count, even on a multiline first row.
  function detectSeparator(text) {
    const separators = ['\t', ',', '，', ';']
    const found = new Set()
    let quoted = false, start = true
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') i++
        else if (c === '"') quoted = false
      } else if (c === '\n') {
        if (!start || found.size) break
      } else if (separators.includes(c)) {
        found.add(c)
        start = true
      } else if (!/\s/.test(c)) {
        if (start && c === '"') quoted = true
        start = false
      }
    }
    // Tabs identify spreadsheet columns. Otherwise favour the first boundary
    // so punctuation in a meaning (猫;cat, feline) stays in the second field.
    return found.has('\t') ? '\t' : found.values().next().value
  }

  // Preserve commas, doubled quotes and line breaks inside quoted fields.
  function records(text, delimiter) {
    const rows = []
    let row = [], field = '', quoted = false, closed = false
    for (let i = 0; i <= text.length; i++) {
      const c = text[i]
      if (quoted) {
        if (c === undefined) throw Error('Close the quoted field in row ' + (rows.length + 1) + '.')
        if (c !== '"') field += c
        else if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
          closed = true
        }
      } else if (c === '\n' || c === undefined || c === delimiter) {
        row.push(clean(field.replace(/\s*\n\s*/g, ' ')))
        field = ''
        closed = false
        if (row.length > 100) throw Error('Use at most 100 columns per row.')
        if (c !== delimiter) {
          if (row.some(Boolean)) rows.push(row)
          row = []
        }
      } else if (closed && !/\s/.test(c)) {
        throw Error('Check the separator after the quote in row ' + (rows.length + 1) + '.')
      } else if (c === '"' && !field.trim()) {
        field = ''
        quoted = true
      } else field += c
    }
    return rows
  }

  // Anki HTML stays inert. Keep ruby base text and join adjacent inline runs.
  function plain(value) {
    const entities = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' '}
    const tags = /<!--[\s\S]*?-->|<\/?([a-z][\w:-]*)\b(?:"[^"]*"|'[^']*'|[^'">])*>|\[sound:[^\]]*\]/gi
    let text = '', offset = 0, annotation = false
    for (const match of value.matchAll(tags)) {
      const name = match[1]?.toLowerCase()
      if (!annotation) text += value.slice(offset, match.index)
      if (name === 'rt' || name === 'rp' || name === 'rtc') annotation = !match[0].startsWith('</')
      else if (name === 'ruby') annotation = false
      else if (!annotation && /^(br|p|div|li|hr|tr|td)$/.test(name)) text += ' '
      offset = match.index + match[0].length
    }
    if (!annotation) text += value.slice(offset)
    return text
      .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (token, name) => {
        if (name.startsWith('#')) {
          const n = Number(name.slice(1).replace(/^x/i, '0x'))
          return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : token
        }
        return Object.hasOwn(entities, name) ? entities[name] : token
      }).replace(/\s+/g, ' ').trim()
  }

  function columns(rows, reverse) {
    if (!rows.length) return []
    const header = rows[0].map(norm)
    const japaneseColumn = header.findIndex(v => /^(ja|jp|japanese|日本語)$/.test(v))
    const englishColumn = header.findIndex(v => /^(en|english|英語)$/.test(v))
    const ja = japaneseColumn >= 0 ? japaneseColumn
      : header.findIndex(v => /^(kanji|kana|かな|カナ|仮名|漢字|単語|expression|front|word)$/.test(v))
    const en = englishColumn >= 0 ? englishColumn
      : header.findIndex(v => /^(meaning|translation|意味|back|definition)$/.test(v))
    const named = ja >= 0 && en >= 0
    const a = named ? ja : 0
    const b = named ? en : 1
    return rows.slice(named ? 1 : 0).map(row => {
      const first = reverse ? b : a
      const second = reverse ? a : b
      const extra = row.filter((v, i) => i !== first && i !== second && v &&
        (!named || /^(meaning|english|alternate|alternative|synonym|意味)/.test(header[i])))
      return [row[first] || '', row[second] || '', ...extra]
    })
  }

  function passage(text, words) {
    const result = []
    const seen = new Set()
    function add(value) {
      value = clean(value)
      if (japanese.test(value) && !seen.has(value)) {
        if (result.length >= maxRows) throw Error('Choose a shorter passage with up to 1,000 entries.')
        seen.add(value)
        result.push([value, ''])
      }
    }
    if (words && typeof Intl.Segmenter === 'function') {
      const segmenter = new Intl.Segmenter('ja', {granularity:'word'})
      for (const part of segmenter.segment(text)) if (part.isWordLike) add(part.segment)
    } else {
      const parts = words ? text.match(/[\p{Script=Han}々]+|[\p{Script=Hiragana}ー]+|[\p{Script=Katakana}ー]+/gu) || []
        : text.split(/[。！？!?\n]+/)
      for (const part of parts) add(part)
    }
    return result
  }

  function parse(input, format = 'auto', reverse = false) {
    checkSize(input)
    let text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    let separator, html = false, anki = false
    const ignore = new Set()
    while (/^#(separator|html|columns|tags|deck|notetype|guid|(?:tags|deck|notetype|guid) column):/i.test(text)) {
      const end = text.indexOf('\n')
      const [name, value] = text.slice(1, end < 0 ? undefined : end).split(/:(.*)/).map(norm)
      anki = true
      if (name === 'separator') separator = {tab:'\t', comma:',', semicolon:';', pipe:'|', space:' ', colon:':'}[value]
      if (name === 'html') html = value === 'true'
      if (name.endsWith(' column')) ignore.add(Number(value) - 1)
      text = end < 0 ? '' : text.slice(end + 1)
    }
    if (format === 'words' || format === 'sentences') return passage(text, format === 'words')
    const sample = text.split('\n').find(line => line.trim()) || ''
    const delimiters = {tsv:'\t', csv:',', semi:';', wide:'，'}
    const delimiter = delimiters[format] || separator || detectSeparator(text)
    if (format === 'auto' && !separator && !sample.includes('\t') && /[。！？]/.test(sample)
        && !/[,，;]\s*["a-zA-Z]/.test(sample)) return passage(text, false)
    let rows = delimiter ? records(text, delimiter) : text.split('\n').filter(line => line.trim()).map(line => {
      const pair = clean(line).match(/^(.+?)(?:\s*[：:=]\s*|\s+[-–—]\s+|\s+(?=[a-zA-Z]))(.+)$/)
      return pair ? [clean(pair[1]), clean(pair[2])] : [clean(line), '']
    })
    if (anki) rows = rows.map(row => {
      const fields = row.filter((_, i) => !ignore.has(i)).slice(0, 2)
      return html ? fields.map(plain) : fields
    })
    return columns(rows, reverse)
  }

  function review(rows, lists) {
    const existing = new Set(lists.flatMap(list => list.words.map(key)))
    const spellings = new Set(), meanings = new Set()
    const words = []
    const notices = rows.map(({fields, include}) => {
      const word = fields.map(clean)
      const known = existing.has(key(word))
      if (!include) return {known, issue:''}
      const [ja, ...english] = word
      const cues = english.map(norm)
      let issue = ''
      if (!japanese.test(ja)) issue = 'Enter Japanese, including kana or kanji.'
      else if (!english.length || english.some(v => !v)) issue = 'Add an English meaning or remove empty alternatives.'
      else if (word.some(v => v.length > 80)) issue = 'Shorten each field to 80 characters.'
      else if (spellings.has(norm(ja))) issue = 'Repeated Japanese. Edit or uncheck this row.'
      else if (new Set(cues).size !== cues.length || cues.some(v => meanings.has(v))) {
        issue = 'Repeated meaning. Edit or uncheck this row.'
      }
      if (!issue) {
        spellings.add(norm(ja))
        cues.forEach(v => meanings.add(v))
        words.push(word)
      }
      return {known, issue}
    })
    return {words, notices}
  }

  // Read only the XML parts needed for a small, single-sheet vocabulary table.
  // No extraction to disk, evaluation of formulas or traversal of external links.
  async function workbook(buffer, reverse) {
    const view = new DataView(buffer)
    const u16 = i => view.getUint16(i, true)
    const u32 = i => view.getUint32(i, true)
    const decode = bytes => new TextDecoder('utf-8', {fatal:true}).decode(bytes)
    const entries = new Map()
    let end = buffer.byteLength - 22
    while (end >= 0 && end >= buffer.byteLength - 65557 && u32(end) !== 0x06054b50) end--
    if (end < 0 || u32(end) !== 0x06054b50 || u16(end + 10) > 2048) throw Error('Invalid or oversized workbook.')
    let offset = u32(end + 16)
    for (let i = 0; i < u16(end + 10); i++) {
      if (u32(offset) !== 0x02014b50) throw Error('Invalid spreadsheet directory.')
      const length = u16(offset + 28)
      const path = decode(new Uint8Array(buffer, offset + 46, length))
      entries.set(path, offset)
      offset += 46 + length + u16(offset + 30) + u16(offset + 32)
    }

    async function xml(path) {
      const entry = entries.get(path)
      if (entry === undefined) throw Error('Missing spreadsheet data. Export a CSV instead.')
      const method = u16(entry + 10)
      const local = u32(entry + 42)
      const start = local + 30 + u16(local + 26) + u16(local + 28)
      const size = u32(entry + 24)
      if (size > 2000000 || (u16(entry + 8) & 1) || ![0, 8].includes(method)) {
        throw Error('Export a smaller, unencrypted CSV.')
      }
      let bytes = new Uint8Array(buffer, start, u32(entry + 20))
      if (method === 8) {
        if (!window.DecompressionStream) throw Error('Export as CSV for this device.')
        const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
        bytes = new Uint8Array(size)
        let written = 0
        try {
          while (true) {
            const {done, value} = await reader.read()
            if (done) break
            bytes.set(value, written)
            written += value.length
          }
          if (written !== size) throw Error('Incomplete worksheet.')
        } finally {
          await reader.cancel()
        }
      } else if (bytes.length !== size) throw Error('Invalid worksheet length.')
      const source = decode(bytes)
      if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('Unsupported XML declaration.')
      const doc = new DOMParser().parseFromString(source, 'application/xml')
      if (doc.querySelector('parsererror')) throw Error('Invalid worksheet XML.')
      return doc
    }

    const book = await xml('xl/workbook.xml')
    const id = book.querySelector('sheet')?.getAttribute('r:id')
    const links = await xml('xl/_rels/workbook.xml.rels')
    const sheet = Array.from(links.querySelectorAll('Relationship')).find(r => r.getAttribute('Id') === id)
    const target = sheet?.getAttribute('Target') || ''
    if (!/^(?:\/xl\/)?worksheets\/[\w.-]+\.xml$/.test(target)) throw Error('Use a workbook with a worksheet first.')
    // Excel stores phonetic guides in rPh runs next to the written form.
    const strings = cell => Array.from(cell.querySelectorAll('t'), t =>
      t.parentElement.localName === 'rPh' ? '' : t.textContent).join('')
    const shared = entries.has('xl/sharedStrings.xml')
      ? Array.from((await xml('xl/sharedStrings.xml')).querySelectorAll('si'), strings) : []
    const doc = await xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target)
    const rows = []
    let total = 0
    for (const line of doc.querySelectorAll('sheetData row')) {
      const row = []
      for (const cell of line.querySelectorAll('c')) {
        if (cell.querySelector('f')) throw Error('Paste values only before importing a formula sheet.')
        const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
        const index = letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : row.length
        if (index >= 100) throw Error('Use at most 100 columns.')
        const type = cell.getAttribute('t')
        const raw = cell.querySelector('v')?.textContent || ''
        const value = type === 's' ? shared[raw] : type === 'inlineStr' ? strings(cell) : raw
        if (typeof value !== 'string') throw Error('Invalid shared string.')
        total += value.length
        if (total > maxText) throw Error('Choose a smaller worksheet.')
        row[index] = clean(value.replace(/\s*\r?\n\s*/g, ' '))
      }
      if (row.some(Boolean)) rows.push(Array.from(row, v => v || ''))
    }
    return columns(rows, reverse)
  }

  async function readFile(file, reverse) {
    if (!file || !file.size) throw Error('Select a nonempty file.')
    if (file.size > 5000000) throw Error('Choose a file up to 5 MB.')
    const bytes = await file.arrayBuffer()
    if (/\.xlsx$/i.test(file.name)) {
      try { return await workbook(bytes, reverse) }
      catch (error) {
        if (error instanceof RangeError || error instanceof TypeError) throw Error('Cannot read this workbook. Export as CSV.')
        throw error
      }
    }
    if (/\.(apkg|colpkg|xls|ods)$/i.test(file.name)) throw Error('Export as Anki text, CSV, TSV or XLSX.')
    const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2))
    const encoding = prefix[0] === 255 && prefix[1] === 254 ? 'utf-16le'
      : prefix[0] === 254 && prefix[1] === 255 ? 'utf-16be' : 'utf-8'
    let text
    try { text = new TextDecoder(encoding, {fatal:true}).decode(bytes) }
    catch { throw Error('Export as UTF-8 or UTF-16 text.') }
    if (text.includes('\0')) throw Error('Use a text export or an XLSX worksheet.')
    return text
  }

  const methods = {manual:'Manual', paste:'Paste', file:'File', photo:'Photo', mixed:'Mixed'}
  const storageKey = 'study.import.times.v1'
  function metrics() {
    try {
      const rows = JSON.parse(localStorage.getItem(storageKey))
      return Array.isArray(rows) ? rows.filter(r => r && Object.hasOwn(methods, r.method) &&
        Number.isFinite(r.seconds) && r.seconds >= 0 && Number.isInteger(r.count) && r.count > 0)
        .slice(-50).map(({method, seconds, count}) => ({method, seconds, count})) : []
    } catch { return [] }
  }

  function summarize(samples) {
    const lines = []
    for (const method of Object.keys(methods)) {
      const group = samples.filter(row => row.method === method)
      if (!group.length) continue
      const count = group.reduce((sum, row) => sum + row.count, 0)
      const time = group.reduce((sum, row) => sum + row.seconds, 0)
      lines.push(methods[method] + ' · ' + count + ' words in ' + Math.round(time) +
        ' s · ' + (time / count).toFixed(1) + ' s/word')
    }
    return lines
  }

  function timer(now) {
    let running = null, elapsed = 0
    return {
      resume() { if (running === null) running = now() },
      pause() {
        if (running !== null) elapsed += now() - running
        running = null
      },
      seconds() { return (elapsed + (running === null ? 0 : now() - running)) / 1000 }
    }
  }

  let current = null
  let pendingPhoto = null
  // Android sends exactly one untagged response. A cancelled request keeps
  // its place until that response arrives, without holding the editor open.
  const photos = window.StudyPhotoBridge = Object.freeze({
    get available() { return typeof window.StudyPhoto?.pick === 'function' },
    request(owner, receive) {
      if (!this.available) throw Error('Photo recognition is unavailable. Paste or type the text instead.')
      if (pendingPhoto) throw Error('Wait for the previous photo to finish.')
      pendingPhoto = {owner, receive}
      try { window.StudyPhoto.pick() }
      catch { window.photoResult('', 'Could not open the photo picker.') }
    },
    cancel(owner) {
      if (pendingPhoto?.owner === owner) pendingPhoto = {}
    }
  })

  window.photoResult = (text, error) => {
    const finish = pendingPhoto?.receive
    pendingPhoto = null
    if (finish) finish(text, error)
  }

  function open({lists, onSave, data, save, initialText}) {
    if (current?.open) {
      current.focus()
      return current
    }
    const dialog = document.createElement('dialog')
    if (current) current.onclose()
    current = dialog
    dialog.setAttribute('aria-labelledby', 'import-title')
    dialog.className = 'study-import'
    dialog.innerHTML = `
      <style>
        .study-import{width:min(760px,96vw);max-width:96vw;max-height:94vh;padding:0;
          background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:16px}
        .study-import::backdrop{background:#102f30a8}
        .study-import .top{position:sticky;top:0;z-index:1;padding:12px 18px;
          background:var(--paper);border-bottom:1px solid var(--line)}
        .study-import h2{margin:0}
        .study-import main{padding:16px 20px}
        .study-import .sources{display:flex;gap:5px;flex-wrap:wrap;margin:16px 0 8px}
        .study-import [aria-pressed=true]{background:var(--pale)}
        .study-import button:disabled{cursor:default;opacity:.55}
        .study-import input[type=file]{max-width:100%;margin:8px 0}
        .study-import .entry{display:grid;grid-template-columns:1fr 1fr;gap:8px;
          border-top:1px solid var(--line);margin:12px 0;padding:8px 3px}
        .study-import .entry label,.study-import .entry input{margin:0;min-width:0}
        .study-import .entry input,.study-import textarea{scroll-margin-top:88px}
        .study-import .wide{grid-column:1/-1}
        .study-import .entry small:empty{display:none}
        .study-import [aria-invalid=true]{border-color:var(--accent)}
        .study-import summary{cursor:pointer;padding:10px 0}
        .study-import textarea{margin:6px 0}
        .study-import [hidden]{display:none}
        @media(max-width:520px){.study-import .entry{grid-template-columns:1fr}
          .study-import main{padding:12px}.study-import button{padding:9px 11px}}
      </style>
      <div class="top line">
        <h2 id="import-title">Add vocabulary</h2>
        <button type="button" id="import-close" class="secondary" autofocus>Close</button>
      </div>
      <main>
        <label>List name<input type="text" maxlength="60" placeholder="Week 1" id="import-name"></label>
        <div class="sources" role="group" aria-label="Entry method">
          <button data-method="manual" aria-pressed="true">Manual</button>
          <button data-method="paste" aria-pressed="false">Paste</button>
          <button data-method="file" aria-pressed="false">File</button>
          <button data-method="photo" aria-pressed="false">Photo</button>
        </div>
        <section id="import-source" hidden>
          <div id="import-file-panel" hidden>
            <label>Choose CSV, TSV, TXT, Anki text or XLSX
              <input id="import-file" type="file" accept=".csv,.tsv,.txt,.xlsx,.tab,.text,text/plain,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
            </label>
            <p>Use the first worksheet with Japanese and English columns. Export Anki notes as plain text with the two study fields first.</p>
          </div>
          <div id="import-photo-panel" hidden>
            <button class="secondary" id="import-pick">Choose a photo</button>
            <p id="import-device"></p>
          </div>
          <label>Source text<textarea id="import-text" rows="5" maxlength="500000" spellcheck="false"
            placeholder="猫, cat&#10;いぬ, dog&#10;or paste a Japanese passage"></textarea></label>
          <label>How to read the text
            <select id="import-format">
              <option value="auto">Detect pairs or sentences</option>
              <option value="words">Find Japanese words in a passage</option>
              <option value="sentences">Split Japanese sentences</option>
              <option value="csv">Comma-separated</option>
              <option value="tsv">Tab-separated</option>
              <option value="semi">Semicolon-separated</option>
              <option value="wide">Full-width commas</option>
            </select>
          </label>
          <label class="choice"><input type="checkbox" id="import-reverse">Swap Japanese and English columns</label>
          <p>Separate pairs with a comma or tab. Extra columns add meanings. Check suggested Japanese and fill in missing English.</p>
          <p id="import-source-error" role="alert" class="bad"></p>
          <button class="secondary" id="import-preview">Add to preview</button>
        </section>
        <p role="status" id="import-status"></p>
        <h2 style="margin-top:18px">Preview</h2>
        <p id="import-count" aria-live="polite"></p>
        <div class="sources">
          <button id="import-add" class="secondary">Add row</button>
          <button id="import-all">Uncheck all</button>
          <button id="import-skip">Skip saved pairs</button>
          <button id="import-repeat">Skip repeated pairs</button>
        </div>
        <div id="import-rows"></div>
        <div class="line" id="import-pages">
          <button id="import-prev">Previous</button>
          <span id="import-range"></span>
          <button id="import-next">Next</button>
        </div>
        <p id="import-error" role="alert" class="bad"></p>
        <div class="actions"><button id="import-save" class="primary">Save list</button></div>
        <section id="import-tracking" hidden>
          <label class="choice"><input type="checkbox" id="import-record">Time this attempt</label>
          <p class="small">Change the default in Photo vs manual. Times include attempts closed without saving.</p>
          <details>
            <summary>Timing details and optional setting</summary>
            <p class="small">Method, result, word count, visible time, estimated correction time and any setting you choose are saved locally and can travel in backups.</p>
            <label>Study setting for this attempt
              <select id="import-context">
                <option>Unspecified</option><option>Quiet</option><option>On the move</option>
                <option>Distracted</option><option>Tired</option>
              </select>
            </label>
            <button type="button" class="secondary" id="import-copy-context" hidden>Use my research setting this time</button>
          </details>
        </section>
        <details id="import-legacy">
          <summary>Compare entry times on this device</summary>
          <p>Visible time from starting entry or selecting a method to pressing Save, including corrections. Last 50 successful lists. Only method, seconds and word count are stored here.</p>
          <div id="import-stats"></div>
          <button id="import-clear">Clear times</button>
        </details>
      </main>`
    const get = id => dialog.querySelector('#import-' + id)
    const name = get('name'), source = get('text'), error = get('error'), status = get('status')
    const clock = timer(() => performance.now())
    const tracking = data && window.ImportOutcomes
    const record = get('record'), context = get('context')
    get('legacy').hidden = !!tracking && !metrics().length
    if (tracking) get('legacy').querySelector('summary').textContent = 'Earlier entry times on this device'
    get('tracking').hidden = !tracking
    dialog.querySelector('main').prepend(get('tracking'))
    record.checked = !!tracking && tracking.enabled(data)
    const copyContext = get('copy-context')
    const canCopy = () => data?.research?.enabled === true &&
      [...context.options].some(o => o.index > 0 && o.value === data.research.context)
    copyContext.onclick = () => {
      if (record.checked && canCopy()) context.value = data.research.context
    }
    function preference() {
      record.disabled = busy || !tracking || !tracking.enabled(data)
      context.disabled = busy || !record.checked
      copyContext.hidden = !record.checked || !canCopy()
      copyContext.disabled = busy
      if (!record.checked) context.selectedIndex = 0
    }
    record.onchange = preference
    const rows = []
    let method = 'manual', page = 0, busy = false, started = false
    let finished = false, correctionSeconds = 0, editing = null
    let sourceMethod = null
    const origins = new Set()
    const perPage = 20

    function finishEdit() {
      if (editing?.changed) correctionSeconds += clock.seconds() - editing.start
      editing = null
    }
    function trackEdit(input) {
      input.onfocus = () => {
        if (editing?.input === input) return
        finishEdit()
        editing = {input, start:clock.seconds(), changed:false}
      }
      input.onblur = finishEdit
    }
    function observation(outcome, count) {
      finishEdit()
      const seconds = clock.seconds()
      return {
        method:origins.size > 1 ? 'mixed' : [...origins][0] || method,
        outcome, count, seconds, correctionSeconds:Math.min(seconds, correctionSeconds),
        context:context.value
      }
    }
    async function recordAttempt(sample) {
      if (!tracking || !record.checked) return
      try {
        if (tracking.add(data, sample)) await save?.()
      } catch {
        // A timing write must never cause a saved list to be submitted twice.
      }
    }

    function start() {
      if (!started && !document.hidden) {
        started = true
        clock.resume()
      }
    }
    function visibility() {
      if (document.hidden) clock.pause()
      else if (started && !finished) clock.resume()
    }
    function stats() {
      const lines = summarize(metrics())
      get('stats').replaceChildren(...lines.map(line => {
        const p = document.createElement('p')
        p.textContent = line
        return p
      }))
      if (!lines.length) get('stats').textContent = 'Save a list to see your first time.'
      get('clear').hidden = !lines.length
      get('legacy').hidden = !!tracking && !lines.length
    }
    function abandonPhoto() {
      if (method !== 'photo') return
      photos.cancel(dialog)
      status.textContent = ''
    }
    function cleanup() {
      if (current !== dialog) return
      abandonPhoto()
      clock.pause()
      if (started && !finished) {
        finished = true
        void recordAttempt(observation('abandoned', rows.filter(row => row.include).length))
      }
      dialog.remove()
      document.removeEventListener('visibilitychange', visibility)
      current = null
    }
    function close() {
      if (busy) return
      dialog.close()
      cleanup()
    }
    dialog.onclose = cleanup
    dialog.oncancel = event => { event.preventDefault(); close() }
    get('close').onclick = close
    get('clear').onclick = () => {
      try { localStorage.removeItem(storageKey); stats() }
      catch { error.textContent = 'Device storage is unavailable.' }
    }
    const sourceError = get('source-error')
    name.oninput = () => {
      start()
      error.textContent = ''
      sourceError.textContent = ''
    }
    trackEdit(source)
    source.oninput = event => {
      abandonPhoto()
      name.oninput()
      if (sourceMethod && editing?.input === source) editing.changed = true
      if (!source.value.trim()) sourceMethod = null
      else if (!sourceMethod) sourceMethod = 'paste'
      else if (event.inputType === 'insertFromPaste' && sourceMethod !== 'paste') sourceMethod = 'mixed'
    }
    const photoAvailable = photos.available
    get('pick').disabled = !photoAvailable
    get('device').textContent = photoAvailable ? 'Check the recognized text before adding it.'
      : 'Photo recognition is available in the Android app. You can paste recognized text below.'

    function choose(value) {
      sourceError.textContent = ''
      if (method !== value) abandonPhoto()
      method = value
      for (const button of dialog.querySelectorAll('[data-method]')) {
        button.setAttribute('aria-pressed', String(button.dataset.method === value))
      }
      get('source').hidden = value === 'manual'
      get('file-panel').hidden = value !== 'file'
      get('photo-panel').hidden = value !== 'photo'
      error.textContent = ''
    }
    for (const button of dialog.querySelectorAll('[data-method]')) {
      button.onclick = () => {
        start()
        if (source.value.trim() && method !== button.dataset.method) {
          error.textContent = 'Add the source to the preview or clear the text before switching.'
          source.focus()
          return
        }
        choose(button.dataset.method)
        if (method === 'manual' && !rows.length) add([['', '']])
        if (method === 'paste') source.focus()
      }
    }

    function validate() {
      const result = review(rows, lists)
      const selected = rows.filter(r => r.include).length
      const known = result.notices.filter((v, i) => v.known && rows[i].include).length
      get('count').textContent = result.words.length + ' ready · ' + (selected - result.words.length) +
        ' to fix · ' + known + ' already saved · ' + (rows.length - selected) + ' skipped. Choose 2–30 words.'
      get('skip').hidden = known === 0
      const selectedPairs = rows.filter(row => row.include).map(row => JSON.stringify(row.fields.map(norm)))
      get('repeat').hidden = new Set(selectedPairs).size === selectedPairs.length
      get('all').hidden = !rows.length
      get('all').textContent = selected ? 'Uncheck all' : 'Include all'
      for (const card of get('rows').children) {
        const {issue, known} = result.notices[Number(card.dataset.index)]
        const notice = card.querySelector('small')
        notice.textContent = [issue, known ? 'Already in your library.' : ''].filter(Boolean).join(' ')
        notice.className = issue ? 'wide bad' : 'wide'
      }
      error.textContent = ''
      return result
    }

    function draw(focusIndex) {
      finishEdit()
      const container = get('rows')
      container.replaceChildren()
      page = Math.max(0, Math.min(page, Math.ceil(rows.length / perPage) - 1))
      const first = page * perPage
      const end = Math.min(first + perPage, rows.length)
      get('pages').hidden = rows.length <= perPage
      get('prev').disabled = !first
      get('next').disabled = end === rows.length
      get('range').textContent = (first + 1) + '–' + end + ' of ' + rows.length
      for (let i = first; i < end; i++) {
        const row = rows[i]
        const card = document.createElement('div')
        card.className = 'entry'
        card.dataset.index = i
        card.innerHTML = `<div class="line wide">
          <label><input type="checkbox"> Include row ${i + 1}</label>
          <button class="bad" aria-label="Remove row ${i + 1}">Remove</button></div>
          <small id="import-note-${i}" class="wide"></small>`
        const toggle = card.querySelector('input')
        toggle.checked = row.include
        toggle.onchange = () => { row.include = toggle.checked; validate() }
        card.querySelector('button').onclick = () => {
          rows.splice(i, 1)
          draw(Math.min(i, rows.length - 1))
        }
        row.fields.forEach((field, j) => {
          const label = document.createElement('label')
          label.textContent = j === 0 ? 'Japanese' : j === 1 ? 'English' : 'Alternative ' + (j - 1)
          const input = document.createElement('input')
          input.type = 'text'
          input.value = field
          input.lang = j ? 'en' : 'ja'
          input.setAttribute('aria-label', label.textContent + ', row ' + (i + 1))
          input.setAttribute('aria-describedby', 'import-note-' + i)
          if (row.method !== 'manual') trackEdit(input)
          input.oninput = () => {
            start()
            if (editing?.input === input) editing.changed = true
            row.fields[j] = input.value
            validate()
          }
          label.append(input)
          if (j >= 2) {
            const remove = document.createElement('button')
            remove.textContent = 'Remove alternative'
            remove.onclick = () => { row.fields.splice(j, 1); draw(i) }
            label.append(remove)
          }
          card.append(label)
        })
        const more = document.createElement('button')
        more.textContent = 'Add meaning'
        more.onclick = () => {
          row.fields.push('')
          draw()
          get('rows').children[i - first].querySelector('label:last-of-type input').focus()
        }
        card.append(more)
        container.append(card)
      }
      validate()
      if (focusIndex >= first && focusIndex < end) container.children[focusIndex - first].querySelector('input[type=text]').focus()
    }

    function add(items, origin = 'manual') {
      if (!items.length) throw Error('No entries found. Check the source and format.')
      if (rows.length + items.length > maxRows) throw Error('Preview up to 1,000 rows. Choose a smaller section.')
      const first = rows.length
      origins.add(origin)
      const seen = new Set(rows.filter(r => r.include).map(r => JSON.stringify(r.fields.map(norm))))
      let skipped = 0
      for (const fields of items) {
        const id = JSON.stringify(fields.map(norm))
        const include = !seen.has(id) || !fields.some(Boolean)
        if (!include) skipped++
        seen.add(id)
        rows.push({fields, include, method:origin})
      }
      page = Math.floor(first / perPage)
      status.textContent = items.length + ' added to preview.' + (skipped ? ' Unchecked ' + skipped + ' exact repeats.' : '')
      draw(first)
    }
    get('prev').onclick = () => { page--; draw(page * perPage) }
    get('next').onclick = () => { page++; draw(page * perPage) }
    get('add').onclick = () => {
      start()
      try { add([['', '']]) } catch (e) { error.textContent = e.message }
    }
    get('all').onclick = () => {
      const include = !rows.some(row => row.include)
      rows.forEach(row => { row.include = include })
      draw()
    }
    get('skip').onclick = () => {
      validate().notices.forEach((n, i) => { if (n.known) rows[i].include = false })
      draw()
    }
    get('repeat').onclick = () => {
      const seen = new Set()
      for (const row of rows) {
        if (!row.include) continue
        const id = JSON.stringify(row.fields.map(norm))
        if (seen.has(id)) row.include = false
        seen.add(id)
      }
      draw()
    }
    get('preview').onclick = () => {
      start()
      sourceError.textContent = ''
      try {
        add(parse(source.value, get('format').value, get('reverse').checked), sourceMethod || 'paste')
        source.value = ''
        sourceMethod = null
      } catch (e) { sourceError.textContent = e.message }
    }
    function lock(value) {
      busy = value
      dialog.querySelectorAll('main input, main textarea, main select, main button').forEach(control => {
        control.disabled = value
      })
      get('pick').disabled = value || !photoAvailable
      get('prev').disabled = value || page === 0
      get('next').disabled = value || (page + 1) * perPage >= rows.length
      get('close').disabled = value
      preference()
    }
    function append(text, origin) {
      const combined = source.value ? source.value + '\n' + text : text
      checkSize(combined)
      finishEdit()
      sourceMethod = source.value.trim() && sourceMethod !== origin ? 'mixed' : origin
      source.value = combined
      source.focus()
      if (!editing) source.onfocus()
      status.textContent = 'Check the source text, then add it to the preview.'
    }
    get('file').onchange = async event => {
      const file = event.target.files[0]
      if (!file) return
      start()
      origins.add('file')
      error.textContent = ''
      sourceError.textContent = ''
      status.textContent = 'Reading file…'
      lock(true)
      try {
        const data = await readFile(file, get('reverse').checked)
        lock(false)
        if (typeof data === 'string') {
          get('format').value = /\.tsv$/i.test(file.name) ? 'tsv' : 'auto'
          append(data, 'file')
        } else add(data, 'file')
      } catch (e) {
        status.textContent = ''
        sourceError.textContent = e.message
      } finally {
        event.target.value = ''
        lock(false)
      }
    }
    get('pick').onclick = () => {
      start()
      sourceError.textContent = ''
      error.textContent = ''
      status.textContent = 'Waiting for the photo…'
      function receive(text, problem) {
        if (current !== dialog || !dialog.open) return
        status.textContent = ''
        if (problem || typeof text !== 'string' || !text.trim()) {
          sourceError.textContent = String(problem || 'No text recognized. Try a clearer photo.')
          return
        }
        sourceError.textContent = ''
        try { append(text, 'photo') } catch (e) { sourceError.textContent = e.message }
      }
      try {
        photos.request(dialog, receive)
        // Keep the waiting time in a fallback list, even if recognition fails.
        origins.add('photo')
      } catch (e) {
        status.textContent = ''
        sourceError.textContent = e.message
      }
    }
    get('save').onclick = async () => {
      if (busy) return
      const title = clean(name.value)
      const {words, notices} = validate()
      if (!title || title.length > 60 || lists.some(l => norm(l.name) === norm(title))) {
        error.textContent = 'Use a unique list name of 1–60 characters.'
        name.focus()
        return
      }
      if (source.value.trim()) {
        choose(method === 'manual' ? 'paste' : method)
        error.textContent = 'Add the remaining source to the preview or clear it first.'
        source.focus()
        return
      }
      const invalid = notices.findIndex(n => n.issue)
      if (invalid >= 0) {
        page = Math.floor(invalid / perPage)
        draw(invalid)
        error.textContent = 'Check row ' + (invalid + 1) + '. ' + notices[invalid].issue
        return
      }
      if (words.length < 2 || words.length > 30) {
        error.textContent = 'Include 2 to 30 words. Edit the preview or uncheck rows to adjust the list.'
        return
      }
      clock.pause()
      finished = true
      const sample = observation('completed', words.length)
      lock(true)
      status.textContent = 'Saving…'
      try { await onSave({name:title, words}) }
      catch (e) {
        lock(false)
        finished = false
        visibility()
        status.textContent = ''
        error.textContent = e?.message || 'Save failed. Check device storage and try again.'
        return
      }
      if (tracking) await recordAttempt(sample)
      else if (!data) {
        const {method, count, seconds} = sample
        try { localStorage.setItem(storageKey, JSON.stringify([...metrics(), {method,count,seconds}].slice(-50))) }
        catch { /* Timing is optional when storage is disabled. */ }
      }
      busy = false
      close()
    }
    document.addEventListener('visibilitychange', visibility)
    preference()
    if (!get('legacy').hidden) stats()
    draw()
    document.body.append(dialog)
    dialog.showModal()
    if (typeof initialText === 'string' && initialText.trim()) {
      choose('paste')
      try { append(initialText, 'paste') }
      catch (e) { sourceError.textContent = e.message }
    }
    return dialog
  }

  window.Imports = {open}
})()

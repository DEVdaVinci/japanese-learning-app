/* Voice recordings use their own local database, separate from study history. */
;(() => {
  'use strict'
  const DAY = 86400000, MB = 1048576
  const defaults = { days: 30, maxMB: 100, rule: 'all' }
  const rules = ['all', 'first', 'milestone']
  const triggerEvents = ['any', 'lesson', 'check', 'assisted', 'unassisted']
  const triggerSkills = ['any', 'speaking', 'listening', 'reading', 'writing']
  const settingsFor = s => ({
    days: Number.isInteger(+s?.days) && +s.days >= 1 && +s.days <= 3650 ? +s.days : defaults.days,
    maxMB: Number.isInteger(+s?.maxMB) && +s.maxMB >= 1 && +s.maxMB <= 1000 ? +s.maxMB : defaults.maxMB,
    rule: rules.includes(s?.rule) ? s.rule : defaults.rule,
    triggers: {
      enabled: s?.triggers?.enabled === true && triggerEvents.includes(s.triggers.event) &&
        triggerSkills.includes(s.triggers.skill) && Number.isInteger(s.triggers.days) &&
        s.triggers.days >= 1 && s.triggers.days <= 3650,
      assessment: s?.triggers?.assessment === true,
      achievement: s?.triggers?.achievement === true,
      days: Number.isInteger(+s?.triggers?.days) && +s.triggers.days >= 1 && +s.triggers.days <= 3650 ? +s.triggers.days : 7,
      event: triggerEvents.includes(s?.triggers?.event) ? s.triggers.event : 'any',
      skill: triggerSkills.includes(s?.triggers?.skill) ? s.triggers.skill : 'any'
    }
  })
  const same = (a, b) => a.prompt === b.prompt && a.skill === b.skill
  const expired = (r, s, now) => !r.milestone && r.created <= now - s.days * DAY
  const size = rows => rows.reduce((n, r) => n + (r.bytes ?? r.blob?.size ?? 0), 0)
  const reason = (rows, s, take) => {
    if (!take.blob?.size) return 'The recording is empty.'
    if (s.rule === 'milestone' && !take.milestone) return 'Only takes marked as milestones can be saved with this rule.'
    if (s.rule === 'first' && rows.some(r => same(r, take))) return 'The first take for this prompt and skill is already saved.'
    if (size(rows) + take.blob.size > s.maxMB * MB) return 'Storage limit reached. Delete takes or increase the limit.'
    return ''
  }
  const newest = (a, b) => b.created - a.created || b.id - a.id
  function triggerReasons(rows, config, take, now) {
    if (!config.enabled || !take.prompt || !take.skill) return []
    if (config.skill !== 'any' && config.skill !== take.skill) return []
    if (config.event === 'unassisted' && (!take.event || take.event === 'assisted')) return []
    if (!['any','unassisted'].includes(config.event) && config.event !== take.event) return []
    const previous = rows.filter(r => same(r,take) && (config.event === 'any' ||
      (config.event === 'unassisted' ? !!r.event && r.event !== 'assisted' : r.event === config.event))).sort(newest)
    const reasons = []
    if (config.assessment && !previous.some(r => r.created > now - config.days * DAY))
      reasons.push('First saved take in ' + config.days + ' days')
    const rated = previous.find(r => [1,2,3].includes(r.rating))
    if (config.achievement && rated && [1,2,3].includes(take.rating) && take.rating > rated.rating)
      reasons.push('Self-rating improved from ' + rated.rating + ' to ' + take.rating)
    return reasons
  }
  function comparison(rows, target, preset) {
    const gap = preset === 'week' ? 7 * DAY : preset === 'month' ? 30 * DAY : 0
    let match
    for (const row of rows) {
      if (!same(row, target) || newest(row, target) <= 0 || target.created - row.created < gap) continue
      if (preset === 'milestone' && !row.milestone) continue
      if (preset === 'linked' && row.id !== target.reference) continue
      if (!match || (preset === 'first' ? newest(row, match) > 0 : newest(row, match) < 0)) match = row
    }
    return match
  }
  // Keep the audio behind saved comparisons until the user resolves those links.
  function retention(rows, settings, now) {
    const links = new Map(), remove = [], risk = [], soon = []
    for (const row of rows) {
      if (!row.milestone || !row.reference) continue
      if (!links.has(row.reference)) links.set(row.reference, [])
      links.get(row.reference).push(row)
    }
    for (const row of rows) {
      if (expired(row, settings, now)) {
        if (links.has(row.id)) risk.push(row)
        else remove.push(row)
      } else if (!links.has(row.id) && expired(row, settings, now + 7 * DAY)) {
        soon.push(row)
      }
    }
    return { links, remove, risk, soon }
  }

  const metadata = ({ blob, ...row }) => ({ ...row, bytes: blob?.size || 0 })
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('jla-voice', 2)
      let blocked = false
      req.onupgradeneeded = event => {
        const db = req.result
        const catalog = db.createObjectStore('catalog', { keyPath: 'id' })
        if (event.oldVersion === 0) {
          db.createObjectStore('takes', { keyPath: 'id', autoIncrement: true })
          db.createObjectStore('settings')
          return
        }
        // Index v1 audio once, without copying its bytes into the library listing.
        const cursor = req.transaction.objectStore('takes').openCursor()
        cursor.onsuccess = () => {
          if (!cursor.result) return
          catalog.put(metadata(cursor.result.value))
          cursor.result.continue()
        }
      }
      req.onsuccess = () => blocked ? req.result.close() : resolve(req.result)
      req.onerror = () => reject(req.error)
      req.onblocked = () => { blocked = true; reject(new Error('Storage blocked')) }
    })
  }
  // Read the current rules and metadata inside the same transaction as each change.
  function update(db, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['takes', 'catalog', 'settings'], 'readwrite')
      const takes = tx.objectStore('takes'), catalog = tx.objectStore('catalog')
      const preferences = tx.objectStore('settings')
      const all = catalog.getAll(), prefs = preferences.get('preferences')
      let result
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error || new Error('Storage update failed'))
      prefs.onsuccess = () => {
        const rows = all.result, settings = settingsFor(prefs.result)
        const change = (row, values) => {
          Object.assign(row, values)
          catalog.put(row)
          const request = takes.get(row.id)
          request.onsuccess = () => {
            if (!request.result) { tx.abort(); return }
            takes.put({ ...request.result, ...values })
          }
        }
        const add = take => {
          const request = takes.add(take)
          request.onsuccess = () => {
            const entry = { ...metadata(take), id: request.result }
            catalog.add(entry)
            rows.push(entry)
          }
        }
        const remove = row => {
          takes.delete(row.id)
          catalog.delete(row.id)
        }
        try {
          const context = { rows, settings, preferences, change, add, remove }
          const message = work(context)
          result = { rows: context.rows, settings, message }
        } catch (error) { tx.abort(); reject(error) }
      }
    })
  }
  function cleanup({ rows, settings, remove }, now) {
    const plan = retention(rows, settings, now)
    for (const row of plan.remove) remove(row)
    const ids = new Set(plan.remove.map(r => r.id))
    return rows.filter(r => !ids.has(r.id))
  }
  function microphoneError(error) {
    if (['NotAllowedError', 'SecurityError'].includes(error?.name))
      return 'Microphone access denied. Allow microphone access in the app or site settings, then choose Record again.'
    if (error?.name === 'NotFoundError') return 'No microphone found. Connect one and try again.'
    if (error?.name === 'NotReadableError') return 'Microphone busy. Close other recording apps and try again.'
    return 'Recording failed. Check microphone access and try again.'
  }

  // Personal archives are deliberately separate from profile backup and sync.
  const archiveLimit = 32 * MB
  const maxArchiveTakes = 1000
  const maxArchiveBytes = 49 * MB
  function checkArchiveSize(text) {
    if (text.length >= maxArchiveBytes || new Blob([text]).size >= maxArchiveBytes)
      throw Error('Archive must be smaller than 49 MiB. Choose fewer recordings.')
  }
  const identity = r => JSON.stringify([r.prompt, r.skill, r.created, r.rating ?? null, !!r.milestone, r.blob.type])
  async function encodedAudio(r) {
    const bytes = new Uint8Array(await r.blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return btoa(binary)
  }
  async function signature(r) { return JSON.stringify([identity(r), await encodedAudio(r)]) }
  async function makeArchive(db, selected) {
    if (selected.length > maxArchiveTakes) throw Error('Select at most 1,000 recordings per archive.')
    const picked = await new Promise((resolve,reject) => {
      const tx=db.transaction('takes','readonly'), store=tx.objectStore('takes'), out=[]
      for (const id of selected) { const request=store.get(id); request.onsuccess=()=>{if(request.result)out.push(request.result)} }
      tx.oncomplete=()=>resolve(out); tx.onabort=()=>reject(tx.error)
    })
    if (!picked.length || picked.length !== selected.length) throw Error('Selected recordings changed. Reopen the library.')
    if (size(picked) > archiveLimit) throw Error('Selected audio exceeds 32 MiB.')
    for (const row of picked) {
      if (row.reference == null) continue
      const prior = picked.find(p => p.id === row.reference)
      if (!prior) throw Error('Select each saved comparison source together with its milestone.')
      if (!row.milestone || !same(prior,row) || newest(prior,row) <= 0) throw Error('Invalid saved comparison.')
    }
    const ids = new Set()
    const takes = []
    for (const r of picked) {
      const record = {...r, rating:r.rating ?? null, milestone:!!r.milestone}
      if (!r.blob?.size || !validMetadata(record, ids, r.blob.type))
        throw Error('A selected take has unsupported recording details or audio format. Deselect it and try again.')
      ids.add(r.id)
      const audio = await encodedAudio(r)
      takes.push({id:r.id, prompt:r.prompt, skill:r.skill, created:r.created, rating:r.rating ?? null,
        milestone:!!r.milestone, reference:r.reference || null, reasons:r.reasons || [], event:r.event || '', type:r.blob.type, audio})
    }
    const text = JSON.stringify({format:'jla-voice-archive', version:1, takes})
    checkArchiveSize(text)
    return text
  }
  function validMetadata(r, ids, type) {
    return Number.isSafeInteger(r?.id) && r.id > 0 && !ids.has(r.id) &&
      typeof r.prompt === 'string' && r.prompt.length <= 1000 &&
      typeof r.skill === 'string' && r.skill.length <= 100 &&
      Number.isSafeInteger(r.created) && r.created >= 0 && r.created <= 8640000000000000 &&
      typeof r.milestone === 'boolean' && [null,1,2,3].includes(r.rating) &&
      typeof type === 'string' && /^audio\/(?:webm|ogg|mp4|mpeg|wav|x-wav)(?:;\s*codecs=[a-z0-9.,_-]+)?$/i.test(type) &&
      (r.reasons === undefined || Array.isArray(r.reasons) && r.reasons.length <= 4 &&
        r.reasons.every(x => typeof x === 'string' && x.length <= 200)) &&
      (r.event === undefined || ['','lesson','check','assisted'].includes(r.event))
  }
  function parseArchive(text) {
    checkArchiveSize(text)
    let archive
    try { archive = JSON.parse(text) } catch { throw Error('Invalid archive.') }
    if (archive?.format !== 'jla-voice-archive' || archive.version !== 1 || !Array.isArray(archive.takes) || !archive.takes.length || archive.takes.length > maxArchiveTakes) throw Error('Invalid voice archive.')
    const ids = new Set(), takes = archive.takes.map(r => {
      if (!validMetadata(r, ids, r?.type) || typeof r.audio !== 'string' || !r.audio.length ||
          r.audio.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(r.audio)) throw Error('Invalid recording in archive.')
      ids.add(r.id)
      let bytes
      try {
        const decoded = atob(r.audio)
        bytes = new Uint8Array(decoded.length)
        for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i)
      } catch { throw Error('Invalid audio encoding.') }
      return {id:r.id, prompt:r.prompt, skill:r.skill, created:r.created, rating:r.rating, milestone:r.milestone, reference:r.reference, reasons:r.reasons || [], event:r.event || '', blob:new Blob([bytes], {type:r.type})}
    })
    if (size(takes) > archiveLimit || takes.some(r => !r.blob.size)) throw Error('Invalid audio size.')
    for (const row of takes) if (row.reference != null) {
      const prior = takes.find(r => r.id === row.reference)
      if (!row.milestone || !prior || !same(prior,row) || newest(prior,row) <= 0) throw Error('Invalid saved comparison.')
    }
    return takes
  }
  async function previewArchive(db, text) {
    const takes = parseArchive(text)
    const existing = await new Promise((resolve,reject)=>{
      const request=db.transaction('catalog').objectStore('catalog').getAll()
      request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error)
    })
    const candidates = existing.filter(e=>takes.some(r=>e.prompt===r.prompt && e.skill===r.skill && e.created===r.created && (e.rating??null)===(r.rating??null) && !!e.milestone===r.milestone && e.bytes===r.blob.size))
    const audio = await new Promise((resolve,reject)=>{
      const tx=db.transaction('takes'), store=tx.objectStore('takes'), found=[]
      for (const row of candidates) { const req=store.get(row.id); req.onsuccess=()=>{if(req.result)found.push(req.result)} }
      tx.oncomplete=()=>resolve(found); tx.onabort=()=>reject(tx.error)
    })
    const signatures = await Promise.all(audio.map(signature))
    const incoming = await Promise.all(takes.map(signature))
    const duplicate = incoming.map((s,i) => signatures.indexOf(s) >= 0 ? audio[signatures.indexOf(s)].id : incoming.indexOf(s) < i ? -1 : null)
    if (duplicate.includes(-1)) throw Error('Archive contains repeated recordings.')
    takes.forEach((r,i) => {
      if (duplicate[i] === null) return
      const existingRow=existing.find(x=>x.id===duplicate[i])
      const reference = r.reference == null ? null : duplicate[takes.findIndex(x=>x.id===r.reference)]
      // A source waiting for a new local ID cannot already be linked here.
      if ((r.reference != null && reference === null) || (existingRow.reference ?? null) !== reference ||
          (existingRow.event || '') !== r.event || JSON.stringify(existingRow.reasons || []) !== JSON.stringify(r.reasons))
        throw Error('A duplicate recording has different saved comparison or milestone details.')
    })
    return {takes, existing, duplicate}
  }
  function restoreArchive(db, preview) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(['takes','catalog','settings'],'readwrite')
      const takes = tx.objectStore('takes'), catalog = tx.objectStore('catalog'), preferences = tx.objectStore('settings')
      const current = catalog.getAll(), prefs = preferences.get('preferences')
      let failure = 'Could not restore recordings.', added = 0
      tx.onabort = () => reject(Error(failure))
      tx.onerror = () => {}
      tx.oncomplete = () => resolve(added)
      prefs.onsuccess = () => {
        const rows = current.result
        const snapshot = list => JSON.stringify(list.map(r => [r.id,r.prompt,r.skill,r.created,r.rating ?? null,!!r.milestone,r.reference ?? null,r.event || '',r.reasons || [],r.bytes ?? r.blob?.size]))
        if (snapshot(rows) !== snapshot(preview.existing)) { failure='Recordings changed. Preview again.'; tx.abort(); return }
        const settings = settingsFor(prefs.result), fresh = preview.takes.filter((_,i) => preview.duplicate[i] === null)
        if (!fresh.length) return
        if (size(rows) + size(fresh) > settings.maxMB * MB) { failure='Storage limit reached. No recordings were imported.'; tx.abort(); return }
        const staged = [...rows]
        for (const row of fresh) {
          const why = reason(staged, settings, row)
          if (why) { failure=why + ' No recordings were imported.'; tx.abort(); return }
          staged.push(metadata(row))
        }
        const mapping = new Map(), requests = []
        preview.takes.forEach((row,i) => {
          if (preview.duplicate[i] !== null) mapping.set(row.id, preview.duplicate[i])
        })
        // New IDs break ties for recordings created at the same millisecond.
        // Preserve their source order even when exported newest first.
        fresh.sort((a,b) => a.id - b.id)
        for (const row of fresh) {
          const {id, reference, ...take} = row
          const req = takes.add({...take, reference:null})
          requests.push({req,row,take})
          req.onsuccess = () => { mapping.set(id, req.result); added++ }
        }
        // This request runs after all add requests, within the same transaction.
        const barrier = takes.count()
        barrier.onsuccess = () => requests.forEach(({req,row,take}) => {
          const record = {...take, id:req.result, reference:row.reference == null ? null : mapping.get(row.reference)}
          takes.put(record); catalog.add(metadata(record))
        })
      }
    })
  }

  let active
  async function open(options = {}) {
    if (active) { active.focus(); return }
    const prompt = typeof options.prompt === 'string' ? options.prompt : ''
    const skill = typeof options.skill === 'string' ? options.skill : ''
    const dialog = document.createElement('dialog')
    dialog.className = 'voice-dialog'
    dialog.setAttribute('aria-labelledby', 'voice-title')
    dialog.innerHTML = `
      <style>
        .voice-dialog{width:min(700px,calc(100% - 24px));max-height:90vh;overflow:auto;
          border:1px solid #b7c5bd;border-radius:16px;background:#fffefa;color:#183837;
          padding:0 clamp(12px,4vw,24px) 24px;font:16px/1.5 "Segoe UI",sans-serif;overflow-wrap:anywhere}
        .voice-dialog::backdrop{background:#102b29aa}
        .voice-dialog .top{position:sticky;top:0;background:#fffefa;z-index:1;padding:10px 0;border-bottom:1px solid #d7dfd6}
        .voice-dialog .top .row{justify-content:space-between;margin:0}
        .voice-dialog h2,.voice-dialog h3{margin:0}
        .voice-dialog button,.voice-dialog summary,.voice-dialog input[type=number]{min-height:44px;border:1px solid #9bb1a6;
          border-radius:8px;padding:8px 12px;background:#edf4ef;cursor:pointer}
        .voice-dialog button.primary{background:#183837;color:white}
        .voice-dialog button:disabled{opacity:.6;cursor:default}
        .voice-dialog button,.voice-dialog input,.voice-dialog select,.voice-dialog audio{max-width:100%}
        .voice-dialog :focus-visible{outline:3px solid #ad4228;outline-offset:2px}
        .voice-dialog .row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
        .voice-dialog label{display:block;margin:10px 0}
        .voice-dialog input[type=number]{width:7em;background:white}
        .voice-dialog input[type=checkbox]{width:20px;height:20px;vertical-align:middle}
        .voice-dialog li,.voice-dialog section{border-bottom:1px solid #d7dfd6;padding:14px 0}
        .voice-dialog ul{padding:0;list-style:none}
        .voice-dialog .notice{background:#f1e8d6;padding:12px;border-radius:8px;margin:12px 0}
        .voice-dialog .status{color:#183837}
        .voice-dialog audio{width:100%;margin-top:8px}
        .voice-dialog details{margin-top:12px}
      </style>
      <div class="top"><div class="row"><h2 id="voice-title">Voice practice</h2><button data-action="close">Close</button></div>
        <p class="status" role="status" aria-live="polite" aria-atomic="true"></p></div>
      <p class="notice">Only Record starts the microphone. Saved audio stays in separate local storage.
        Anyone using this browser profile can hear it. Clearing site data removes it.</p>
      <section class="practice">
        <h3>Compare your voice</h3><p class="prompt"></p><p class="example" lang="ja"></p>
        <div class="row"><button data-action="model">Play model</button>
          <button class="primary" data-action="record">Record</button>
          <button data-action="cancel" hidden>Cancel microphone request</button>
          <button data-action="stop" disabled>Stop recording</button></div>
        <p>Listen and compare by ear. Recording stops after two minutes or when you leave the app.</p>
        <audio class="preview" controls aria-label="Your current recording" hidden></audio>
        <label>Optional self-rating <select class="rating"><option value="">No rating</option>
          <option value="1">1 — Needs practice</option><option value="2">2 — Getting there</option>
          <option value="3">3 — Satisfied</option></select></label>
        <label><input type="checkbox" class="milestone"> Keep this take as a milestone until I delete it</label>
        <p class="trigger-reasons" role="status" aria-live="polite"></p>
        <button data-action="keep-matched" hidden>Save matched take as milestone</button>
        <div class="row"><button data-action="save" disabled>Save take locally</button>
          <button data-action="discard" disabled>Discard preview</button>
          <button data-action="practice">Log practice and discard audio</button></div>
      </section>
      <section><h3 tabindex="-1" class="library">Recording library</h3>
        <p class="usage"></p><progress aria-label="Recording space used" value="0" max="1"></progress>
        <p class="risk notice" hidden></p>
        <label>Show recordings <select class="filter"><option value="all">All recordings</option>
          <option value="current">Current prompt and skill</option><option value="milestone">Milestones</option>
          <option value="soon">Expiring within a week</option>
          <option value="risk">Expired sources</option></select></label>
        <label>Compare with an earlier take for the same prompt and skill
          <select class="preset"><option value="previous">Previous take</option><option value="first">First saved take</option>
            <option value="milestone">Previous milestone</option><option value="week">At least a week earlier</option>
            <option value="month">30+ days earlier</option><option value="linked">Saved comparison</option></select></label>
        <div class="players" hidden><h4 tabindex="-1">Listen side by side</h4><div class="tracks"></div>
          <button data-action="clear">Close player</button></div>
        <ul class="list"></ul><button data-action="more" hidden>Show more recordings</button>
      </section>
      <details><summary>Retention and milestone rules</summary>
        <p>Routine takes expire when you open the library or apply settings. Milestones and their saved comparison sources
          stay until you remove them. The storage limit blocks new saves without deleting existing audio.</p>
        <label>Keep routine takes for days <input class="days" type="number" min="1" max="3650" step="1"></label>
        <label>Maximum storage in MiB <input class="max" type="number" min="1" max="1000" step="1"></label>
        <label>Save rule <select class="rule"><option value="all">Every saved take</option>
          <option value="first">First per prompt</option><option value="milestone">Milestones only</option></select></label>
        <p>First per prompt keeps the first take for each prompt and skill combination.</p>
        <button data-action="settings" disabled>Apply retention settings</button>
      </details>
      <details><summary>Automatic milestone choices</summary>
        <p id="voice-milestone-storage">Choose a starting preset or configure the rules independently. Matching takes will be saved automatically as protected milestones, using device storage until you delete them. This never starts the microphone or changes study results. You can turn this off or change criteria before recording.</p>
        <label>Starting preset <select class="trigger-preset"><option value="custom">Custom</option><option value="assessment">Assessment</option><option value="achievement">Achievement</option><option value="combined">Combined</option><option value="off">Off</option></select></label>
        <label><input type="checkbox" class="trigger-enabled" aria-describedby="voice-milestone-storage"> Automatically save matching takes as milestones</label>
        <label><input type="checkbox" class="trigger-assessment"> First saved take per interval for the same prompt and skill</label>
        <label>Interval in days <input class="trigger-days" type="number" min="1" max="3650" step="1"></label>
        <label><input type="checkbox" class="trigger-achievement"> Improved self-rating for the same prompt and skill</label>
        <label>Event <select class="trigger-event"><option value="any">Any</option><option value="unassisted">Unaided</option><option value="lesson">Lesson</option><option value="check">Check</option><option value="assisted">Assisted</option></select></label>
        <label>Skill <select class="trigger-skill"><option value="any">Any</option><option value="speaking">Speaking</option><option value="listening">Listening</option><option value="reading">Reading</option><option value="writing">Writing</option></select></label>
        <button data-action="trigger-settings">Apply milestone choices</button>
      </details>
      <details class="transfer"><summary>Personal recording archive</summary>
        <p id="voice-archive-privacy">Optional and separate from profile backups. The archive contains unencrypted audio and labels. Keep it private. Nothing is transferred automatically.</p>
        <h3>Select recordings to export</h3><div class="transfer-choices"></div>
        <button data-action="transfer-preview">Preview selected recordings</button>
        <div class="export-preview" hidden><p class="export-summary"></p><a class="export-link" aria-describedby="voice-archive-privacy" download="japanese-voice-archive.json">Download personal archive</a>
          <details><summary>Copy archive text instead</summary><textarea class="export-text" readonly aria-label="Personal archive text"></textarea></details></div>
        <h3>Import a personal archive</h3><label>Choose archive <input class="transfer-file" type="file" accept=".json,application/json"></label>
        <label>Or paste archive text<textarea class="transfer-text" aria-label="Archive text"></textarea></label>
        <button data-action="import-preview">Preview import</button>
        <div class="import-preview" hidden><p class="import-summary"></p><button data-action="import-apply">Import selected archive</button><button data-action="import-cancel">Cancel import</button></div>
      </details>`
    document.body.append(dialog)
    active = dialog
    const $ = s => dialog.querySelector(s), button = name => $('[data-action="' + name + '"]')
    const status = text => { $('.status').textContent = text }
    $('.practice').hidden = !prompt
    $('.prompt').textContent = prompt
    $('.example').textContent = typeof options.example === 'string' && options.example ? 'Example · ' + options.example : ''
    $('.filter').querySelector('[value=current]').disabled = !prompt
    if (prompt) $('.filter').value = 'current'

    let db, rows = [], settings = defaults, closed = false, busy = false, capture, blob
    let pageSize = 12, playback = 0, archivePreview = null, archiveURL = null, transferVersion = 0, triggerDismissed = false, triggerApplied = false, matchedReasons = [], modelHeard = false
    function controls() {
      button('record').disabled = !!capture || busy
      // Android pauses for the permission dialog and clicks an enabled Stop.
      button('cancel').hidden = !capture || !!capture.recorder
      button('model').disabled = !!capture || typeof options.play !== 'function'
      button('save').disabled = !db || !blob || busy || !!capture
      button('practice').disabled = !!capture || busy
      button('discard').disabled = !!capture || busy || $('.preview').hidden
      $('.milestone').disabled = busy
      $('.rating').disabled = busy
      button('settings').disabled = !db || busy || !!capture
      button('trigger-settings').disabled = !db || busy || !!capture
      button('keep-matched').disabled = !db || !blob || busy || !!capture
      for (const name of ['transfer-preview','import-preview','import-apply']) button(name).disabled = !db || busy || !!capture
      for (const el of dialog.querySelectorAll('.transfer-choices input')) el.disabled = busy || !!capture
      for (const el of dialog.querySelectorAll('.list button')) el.disabled = busy || !!capture
    }
    function release(audio) {
      audio.pause()
      if (audio.src) URL.revokeObjectURL(audio.src)
      audio.removeAttribute('src')
      audio.load()
      audio.hidden = true
    }
    function clearPlayer() {
      playback++
      for (const audio of dialog.querySelectorAll('.tracks audio')) release(audio)
      $('.tracks').replaceChildren()
      $('.players').hidden = true
    }
    function discard() {
      release($('.preview'))
      blob = null
      $('.rating').value = ''
      $('.milestone').checked = false
      $('.trigger-reasons').textContent = ''
      button('keep-matched').hidden = true
      triggerDismissed = false
      triggerApplied = false
      matchedReasons = []
      controls()
    }
    function stopTracks(session) {
      session.stream?.getTracks().forEach(track => track.stop())
      session.stream = null
    }
    function stop() {
      const session = capture
      if (!session) return
      clearTimeout(session.timer)
      button('stop').disabled = true
      if (!session.recorder) {
        capture = null
        controls()
        status('Microphone request cancelled.')
        return
      }
      try {
        if (session.recorder.state !== 'inactive') session.recorder.stop()
      } catch { session.fail() }
      finally { stopTracks(session) }
    }
    function hide() {
      if (!document.hidden) return
      stop()
      clearPlayer()
      $('.preview').pause()
    }
    function close() {
      if (closed) return
      closed = true
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
      stop()
      capture = null
      discard()
      clearPlayer()
      db?.close()
      if (archiveURL) URL.revokeObjectURL(archiveURL)
      dialog.remove()
      active = null
    }
    function leave() { dialog.close(); close() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    dialog.addEventListener('close', close, { once: true })
    button('close').onclick = leave
    dialog.showModal()
    button('close').focus()

    const describe = row => [row.prompt || 'Practice', row.skill, new Date(row.created).toLocaleString()].filter(Boolean).join(' · ')
    async function listen(group) {
      clearPlayer()
      const token = playback
      try {
        const store = db.transaction('takes').objectStore('takes')
        const takes = await Promise.all(group.map(row => new Promise((resolve, reject) => {
          const request = store.get(row.id)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })))
        if (token !== playback || closed || capture) return
        if (takes.some(take => !take?.blob?.size)) throw new Error('Missing audio')
        for (const take of takes) {
          const label = document.createElement('p'), audio = document.createElement('audio')
          label.textContent = describe(take)
          audio.controls = true
          audio.preload = 'metadata'
          audio.setAttribute('aria-label', 'Saved recording for ' + describe(take))
          audio.onerror = () => status('Unable to play this recording on this device.')
          audio.src = URL.createObjectURL(take.blob)
          $('.tracks').append(label, audio)
        }
        $('.players').hidden = false
        $('.players h4').textContent = group.length === 2 ? 'Compare earlier and later takes' : 'Saved recording'
        $('.players h4').focus()
      } catch { clearPlayer(); status('Recording unavailable. Reopen the library to refresh saved takes.') }
    }
    dialog.addEventListener('play', event => {
      for (const audio of dialog.querySelectorAll('audio')) {
        if (capture || audio !== event.target) audio.pause()
      }
    }, true)
    button('clear').onclick = () => { clearPlayer(); $('.library').focus() }
    function render() {
      invalidateExport()
      clearPlayer()
      const used = size(rows), plan = retention(rows, settings, Date.now())
      $('.usage').textContent = rows.length + ' saved · ' + rows.filter(r => r.milestone).length + ' milestones · ' +
        (used / MB).toFixed(2) + ' of ' + settings.maxMB + ' MiB used' + (used >= settings.maxMB * MB ? ' · Limit reached' : '')
      $('progress').max = settings.maxMB * MB
      $('progress').value = Math.min(used, settings.maxMB * MB)
      const warnings = []
      if (plan.risk.length) warnings.push('Expired comparison sources: ' + plan.risk.length + ' expired recording(s) kept for milestone comparisons. Choose Expired sources to review them.')
      if (plan.soon.length) warnings.push(plan.soon.length + ' routine take(s) expire within a week. Choose Expiring within a week to mark milestones before cleanup.')
      $('.risk').hidden = !warnings.length
      $('.risk').textContent = warnings.join(' ')
      const filter = $('.filter').value
      const review = new Set(filter === 'risk' ? plan.risk : plan.soon)
      const visible = rows.filter(r => filter === 'all' || (filter === 'current' && same(r, { prompt, skill })) ||
        (filter === 'milestone' && r.milestone) || ((filter === 'risk' || filter === 'soon') && review.has(r)))
      const list = $('.list')
      list.replaceChildren()
      if (!visible.length) {
        const empty = document.createElement('li')
        empty.textContent = rows.length ? 'No recordings match this filter.' : 'No recordings saved.'
        list.append(empty)
      }
      for (const row of visible.slice(0, pageSize)) {
        const li = document.createElement('li'), label = document.createElement('p'), actions = document.createElement('div')
        const links = plan.links.get(row.id) || []
        const reference = rows.find(r => r.id === row.reference)
        const expires = new Date(row.created + settings.days * DAY).toLocaleDateString()
        label.textContent = describe(row) + (row.rating ? ' · Self-rating ' + row.rating + '/3' : '') +
          (row.reasons?.length ? ' · ' + row.reasons.join('; ') : '') +
          (row.milestone ? ' · Milestone' : links.length ? ' · Kept for ' + links.length + ' milestone comparison(s)' : ' · Expires ' + expires) +
          (reference ? ' · Compared with ' + new Date(reference.created).toLocaleString() : '')
        actions.className = 'row'
        const action = (text, fn) => {
          const el = document.createElement('button')
          el.textContent = text
          el.setAttribute('aria-label', text + ' for ' + describe(row))
          el.onclick = fn
          actions.append(el)
        }
        action('Listen', () => listen([row]))
        if (filter === 'risk') {
          for (const dependent of links)
            action('Compare with milestone from ' + new Date(dependent.created).toLocaleString(), () => listen([row, dependent]))
        }
        const prior = comparison(rows, row, $('.preset').value)
        if (prior) action('Compare', () => listen([prior, row]))
        else {
          const note = document.createElement('small')
          note.textContent = 'No matching earlier take.'
          actions.append(note)
        }
        action(row.milestone ? 'Unmark milestone' : 'Mark milestone', () => modify(row, 'toggle'))
        if (row.milestone && prior && prior.id !== row.reference)
          action('Keep comparison', () => modify(row, 'link', prior))
        if (reference) action('Remove comparison', () => modify(row, 'unlink'))
        action('Delete take', () => modify(row, 'delete'))
        li.append(label, actions)
        list.append(li)
      }
      button('more').hidden = visible.length <= pageSize
      const choices = $('.transfer-choices')
      choices.replaceChildren()
      for (const row of rows) {
        const label = document.createElement('label'), input = document.createElement('input')
        input.type = 'checkbox'; input.value = row.id
        input.onchange = invalidateExport
        label.append(input, document.createTextNode(' ' + describe(row) + (row.milestone ? ' · Milestone' : '')))
        choices.append(label)
      }
      controls()
    }
    $('.filter').onchange = () => { pageSize = 12; render() }
    $('.preset').onchange = render
    button('more').onclick = () => {
      const first = pageSize
      pageSize += 12
      render()
      $('.list').children[first]?.querySelector('button').focus()
    }
    function fillSettings() {
      $('.days').value = settings.days
      $('.max').value = settings.maxMB
      $('.rule').value = settings.rule
      const t=settings.triggers
      $('.trigger-enabled').checked=t.enabled
      $('.trigger-assessment').checked=t.assessment
      $('.trigger-achievement').checked=t.achievement
      $('.trigger-days').value=t.days
      $('.trigger-event').value=t.event
      $('.trigger-skill').value=t.skill
    }
    $('.trigger-preset').onchange = () => {
      const choice=$('.trigger-preset').value
      if (choice==='custom') return
      $('.trigger-enabled').checked=choice!=='off'
      $('.trigger-assessment').checked=choice==='assessment'||choice==='combined'
      $('.trigger-achievement').checked=choice==='achievement'||choice==='combined'
    }
    button('trigger-settings').onclick = async () => {
      const days=$('.trigger-days')
      const enabled=$('.trigger-enabled').checked
      if (!days.value || !days.validity.valid) {
        if (enabled) { status('Enter a whole interval from 1 to 3650 days.'); days.focus(); return }
        days.value=settings.triggers.days
      }
      const triggers={enabled,assessment:$('.trigger-assessment').checked,
        achievement:$('.trigger-achievement').checked,days:Number(days.value),event:$('.trigger-event').value,skill:$('.trigger-skill').value}
      let changedElsewhere = false
      const done = await commit(tx => {
        if (enabled && settings.triggers.enabled && !tx.settings.triggers.enabled) {
          changedElsewhere = true
          return 'Automatic saving was turned off in another window. Review the settings before enabling it again.'
        }
        tx.settings.triggers = triggers
        tx.preferences.put(tx.settings,'preferences')
        return 'Milestone choices saved.'
      }, 'Could not save milestone choices.')
      if (!done) return
      if (changedElsewhere) {
        $('.trigger-preset').value = 'off'
        fillSettings()
      }
      refreshTriggers()
    }
    function currentEvent() {
      if (modelHeard) return 'assisted'
      let event=options.event
      try { if (typeof options.getEvent==='function') event=options.getEvent() } catch { event='' }
      return ['lesson','check','assisted'].includes(event) ? event : ''
    }
    function refreshTriggers() {
      matchedReasons = blob && settings.triggers?.enabled && !triggerDismissed
        ? triggerReasons(rows, settings.triggers, {...result(), event:currentEvent()}, Date.now())
        : []
      $('.trigger-reasons').textContent=matchedReasons.length ? 'Matched for automatic milestone: '+matchedReasons.join('; ')+'.' : ''
      if (matchedReasons.length) { if (!$('.milestone').checked) triggerApplied=true; $('.milestone').checked=true }
      else if (triggerApplied) { $('.milestone').checked=false; triggerApplied=false }
      button('keep-matched').hidden=!matchedReasons.length
    }
    $('.rating').onchange=()=>{ refreshTriggers(); maybeAutoSave() }
    $('.milestone').onchange=()=>{ triggerApplied=false; if (!$('.milestone').checked) {triggerDismissed=true; refreshTriggers()} }
    async function commit(work, failure) {
      if (!db || busy || capture) return
      busy = true
      controls()
      try {
        const state = await update(db, work)
        if (closed) return
        rows = state.rows.sort(newest)
        settings = state.settings
        render()
        status(state.message)
        return true
      } catch { status(failure) }
      finally { busy = false; controls() }
    }
    function invalidateExport() {
      transferVersion++
      if (archiveURL) URL.revokeObjectURL(archiveURL)
      archiveURL=null
      $('.export-preview').hidden=true
      $('.export-link').removeAttribute('href')
      $('.export-text').value=''
    }
    function invalidateImport() { transferVersion++; archivePreview=null; $('.import-preview').hidden=true }
    $('.transfer-file').onchange = invalidateImport
    $('.transfer-text').oninput = invalidateImport
    button('import-cancel').onclick = () => { invalidateImport(); status('Import cancelled. No recordings changed.') }
    button('transfer-preview').onclick = async () => {
      const ids=[...$('.transfer-choices').querySelectorAll('input:checked')].map(el=>Number(el.value))
      if (!db || busy || capture) return
      invalidateExport(); const version=transferVersion
      busy=true; controls()
      try {
        const text=await makeArchive(db,ids)
        if (closed || version!==transferVersion) return
        archiveURL=URL.createObjectURL(new Blob([text],{type:'application/json'}))
        $('.export-link').href=archiveURL
        $('.export-text').value=text
        $('.export-summary').textContent=ids.length + ' selected recording(s): ' + rows.filter(r=>ids.includes(r.id)).map(describe).join('; ') + '. The file is unencrypted; anyone with it can hear the audio.'
        $('.export-preview').hidden=false
        status('Preview ready. Choose Download personal archive or copy its text.')
      } catch (error) { status(error.message || 'Could not prepare archive.') }
      finally { busy=false; controls() }
    }
    button('import-preview').onclick = async () => {
      if (!db || busy || capture) return
      invalidateImport(); const version=transferVersion; busy=true; controls()
      try {
        const file=$('.transfer-file').files[0]
        if (file && file.size >= maxArchiveBytes) throw Error('Archive must be smaller than 49 MiB.')
        const text=file ? await file.text() : $('.transfer-text').value
        const preview=await previewArchive(db,text)
        if (closed || version!==transferVersion) return
        archivePreview=preview
        const duplicates=preview.duplicate.filter(x=>x!==null).length
        $('.import-summary').textContent=preview.takes.length + ' recording(s): ' + preview.takes.map(describe).join('; ') + '. ' + duplicates + ' already present; ' + (preview.takes.length-duplicates) + ' to import. Existing recordings will not be replaced. Routine retention and storage limits apply; expired routine takes can be deleted when the library opens.'
        $('.import-preview').hidden=false
        status('Review the archive before importing.')
      } catch (error) { status(error.message || 'Could not preview archive.') }
      finally { busy=false; controls() }
    }
    button('import-apply').onclick = async () => {
      if (!db || busy || capture || !archivePreview) return
      if (!confirm('Import the recordings shown in this preview?')) return
      busy=true; controls()
      try {
        const count=await restoreArchive(db,archivePreview)
        invalidateImport()
        const state=await update(db, tx => '')
        if (!closed) { rows=state.rows.sort(newest); settings=state.settings; render(); status(count+' recording(s) imported. Duplicates were skipped.') }
      } catch (error) { invalidateImport(); status(error.message || 'Import failed. No recordings were changed.') }
      finally { busy=false; controls() }
    }
    async function modify(entry, action, prior) {
      const done = await commit(tx => {
        const row = tx.rows.find(r => r.id === entry.id)
        if (!row || row.milestone !== entry.milestone || row.reference !== entry.reference)
          return 'Recording changed in another window. Review the library and try again.'
        const dependents = tx.rows.filter(r => r.reference === row.id)
        if (action === 'delete') {
          const warning = dependents.length ? ' This also removes the saved comparison from ' + dependents.length + ' milestone(s).' : ''
          if (!confirm('Permanently delete ' + describe(row) + '?' + warning)) return 'Deletion cancelled.'
          dependents.forEach(r => tx.change(r, { reference: null }))
          tx.remove(row)
          tx.rows = tx.rows.filter(r => r !== row)
        } else if (action === 'link') {
          if (!tx.rows.some(r => r.id === prior.id && same(r, row) && newest(r, row) > 0)) return 'Earlier take unavailable.'
          if (!confirm('Keep ' + describe(prior) + ' past routine expiration for this milestone? Replacing a link releases the previous source for routine cleanup.')) return 'Comparison unchanged.'
          tx.change(row, { reference: prior.id })
        } else if (action === 'unlink') {
          if (!confirm('Remove this comparison? An expired source will be deleted at the next cleanup unless another milestone needs it.')) return 'Comparison kept.'
          tx.change(row, { reference: null })
        } else {
          if (row.milestone && !confirm('Return this milestone to routine retention and release its comparison? Expired takes may be deleted at the next cleanup.')) return 'Milestone kept.'
          tx.change(row, { milestone: !row.milestone, reference: null })
        }
        return action === 'delete' ? 'Recording deleted.' : 'Milestone updated.'
      }, 'Could not update this recording.')
      if (done) $('.library').focus()
    }
    button('settings').onclick = async () => {
      const next = { days: Number($('.days').value), maxMB: Number($('.max').value), rule: $('.rule').value }
      const invalid = ['.days', '.max'].find(s => !$(s).value || !$(s).validity.valid)
      if (invalid || !rules.includes(next.rule)) {
        $(invalid || '.rule').focus()
        status('Enter whole days (1–3650) and MiB (1–1000).')
        return
      }
      await commit(tx => {
        const now = Date.now(), plan = retention(tx.rows, next, now)
        if ((plan.remove.length || plan.risk.length) &&
            !confirm('Delete ' + plan.remove.length + ' expired routine take(s) permanently? ' +
              plan.risk.length + ' expired source(s) will stay for saved milestone comparisons.')) return 'Settings unchanged.'
        tx.preferences.put({ ...tx.settings, ...next }, 'preferences')
        Object.assign(tx.settings, next)
        tx.rows = cleanup(tx, now)
        return 'Retention settings saved. Expired takes deleted: ' + plan.remove.length + '.'
      }, 'Could not apply retention settings.')
    }
    button('model').onclick = async () => {
      $('.preview').pause()
      clearPlayer()
      try { await options.play(); modelHeard=true; refreshTriggers() } catch { status('The model audio could not be played.') }
    }
    button('record').onclick = async () => {
      if (capture || busy) return
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        status('Recording unavailable. Use a microphone-enabled app or a secure browser page.')
        return
      }
      if (blob && !confirm('Replace your unsaved preview with a new recording?')) return
      const session = {}
      capture = session
      clearPlayer()
      $('.preview').pause()
      controls()
      status('Waiting for microphone access. Choose Cancel microphone request to withdraw.')
      session.fail = error => {
        stopTracks(session)
        clearTimeout(session.timer)
        if (capture !== session || closed) return
        capture = null
        button('stop').disabled = true
        controls()
        status(microphoneError(error))
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        session.stream = stream
        if (capture !== session || closed || !dialog.open || document.hidden) {
          stopTracks(session)
          if (capture === session) stop()
          return
        }
        // Use the device's supported encoder and the MIME type it actually emits.
        const recorder = session.recorder = new MediaRecorder(stream)
        const chunks = []
        recorder.ondataavailable = event => {
          if (capture === session && event.data?.size) chunks.push(event.data)
        }
        recorder.onerror = event => session.fail(event.error)
        recorder.onstop = () => {
          stopTracks(session)
          clearTimeout(session.timer)
          if (capture !== session || closed || !dialog.open) return
          capture = null
          button('stop').disabled = true
          controls()
          if (!chunks.length) { status('The recording is empty. Try recording again.'); return }
          blob = new Blob(chunks, { type: recorder.mimeType || chunks[0].type })
          $('.preview').src = URL.createObjectURL(blob)
          $('.preview').hidden = false
          controls()
          refreshTriggers()
          status(db ? 'Recording ready. Listen before saving.' : 'Recording ready for preview. Local storage unavailable.')
          maybeAutoSave()
        }
        recorder.start()
        discard()
        button('stop').disabled = false
        button('stop').focus()
        session.timer = setTimeout(stop, 120000)
        status('Recording. Choose Stop recording when finished.')
      } catch (error) { session.fail(error) }
    }
    button('cancel').onclick = stop
    button('stop').onclick = stop
    button('discard').onclick = () => { discard(); status('Preview discarded.') }
    button('keep-matched').onclick = () => { if ($('.milestone').checked) button('save').click() }
    const result = () => ({ prompt, skill, rating: $('.rating').value ? Number($('.rating').value) : null, milestone: $('.milestone').checked })
    function report(value, message) {
      try { options.onPractice?.(value); status(message) }
      catch { status(message + ' Study history could not be updated.') }
    }
    button('practice').onclick = () => {
      const value = result()
      discard()
      report(value, 'Practice noted without saving audio.')
    }
    function maybeAutoSave() {
      if (!settings.triggers?.enabled || !blob || !matchedReasons.length || triggerDismissed || busy) return
      // Wait for an optional rating when achievement is enabled, so one take can
      // carry both reasons instead of creating two recordings.
      if (settings.triggers.achievement && !$('.rating').value) return
      saveTake(true)
    }
    button('save').onclick = () => saveTake(false)
    async function saveTake(automatic) {
      if (!blob) return
      const take = { ...result(), event:currentEvent(), blob, created:Date.now() }
      let saved = false
      const done = await commit(tx => {
        // Another tab can revoke consent, change filters or save a newer
        // comparison while a preview is open. Decide under the write lock.
        const triggers = tx.settings.triggers
        take.reasons = take.milestone && !triggerDismissed
          ? triggerReasons(tx.rows, triggers, take, take.created) : []
        if (automatic && (closed || !take.reasons.length || (triggers.achievement && !take.rating))) {
          return 'No automatic save. Review the current milestone choices and your preview.'
        }
        if (triggerApplied && !take.reasons.length) take.milestone = false
        const why = reason(tx.rows, tx.settings, take)
        if (why) return why
        tx.add(take)
        saved = true
        return 'Recording saved locally.'
      }, 'Could not save. Browser storage may be full or unavailable.')
      if (done && saved) {
        discard()
        status(automatic ? 'Matching milestone saved locally. Delete it from the recording library if you do not want to keep it.' : 'Recording saved locally.')
      }
      if (done && !saved) {
        $('.trigger-preset').value = settings.triggers.enabled ? 'custom' : 'off'
        fillSettings()
        refreshTriggers()
      }
    }
    controls()
    try {
      db = await openDB()
      if (closed) { db.close(); return }
      db.onversionchange = () => { db.close(); db = null; controls(); status('Storage upgraded. Reopen the library.') }
      const loaded = await commit(tx => {
        const count = tx.rows.length
        tx.rows = cleanup(tx, Date.now())
        return count > tx.rows.length ? (count - tx.rows.length) + ' expired routine recording(s) deleted.' : ''
      }, 'Local voice storage is unavailable.')
      if (loaded) fillSettings()
      else { db?.close(); db = null }
    } catch { db = null }
    if (!db && !closed) {
      status('Local voice storage unavailable. Close other app windows and try again. You can still record and listen privately.')
      $('.usage').textContent = 'Recording library unavailable.'
      controls()
    }
  }
  window.Voice = { open, _test: { settingsFor, expired, size, reason, defaults, DAY, MB, comparison, retention, metadata, microphoneError, triggerReasons, makeArchive, parseArchive, previewArchive, restoreArchive } }
})()


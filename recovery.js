// Offline transfer for jla-study v1. Keep recovery records outside the learner profile.
;(() => {
  'use strict'

  const limit = 32 * 1024 * 1024
  const methods = ['Adaptive', 'Short', 'Full']
  const modes = ['en', 'kana', 'roma', 'ink', 'sayJa', 'sayEn']
  const cues = ['text', 'audio', 'both', 'copy', 'blank']
  const kinds = ['initial', 'corrective', 'confirmation', 'model', 'reveal', 'repair',
    'feedback', 'listening', 'rebuild', 'choice', 'meaning', 'spelling', 'retry', 'review']
  const stale = 'Study data changed. Reload the app and review a fresh preview.'
  const invalid = 'This backup contains invalid study data. Choose a different copy.'
  const tooLarge = 'Backups must be 32 MiB or smaller.'
  const encode = JSON.stringify
  const string = x => typeof x === 'string'
  const text = x => string(x) && !!x.trim()
  const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
  const array = (x, test, min = 0) => Array.isArray(x) && x.length >= min && x.every(test)
  const integer = (x, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(x) && x >= min && x <= max
  const time = x => integer(x, 0, 8640000000000000)
  const duration = x => Number.isFinite(x) && x >= 0
  const index = values => x => integer(x, 0, values.length - 1)
  const word = x => array(x, text, 2)
  const words = x => array(x, word, 1)
  const key = w => encode(w.slice(0, 2).map(x => x.trim().normalize('NFC').toLowerCase().replaceAll('’', "'")))
  const date = x => /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) &&
    new Date(x).toISOString().slice(0, 10) === x
  const safeLabel = x => text(x) && !/[<>&"']/.test(x)
  const flags = (value, keys) => keys.every(k => value[k] == null || typeof value[k] === 'boolean')
  const audio = p => object(p) && ['ja', 'en'].includes(p.lang) && time(p.at)
  const playback = p => object(p) && ['ja', 'en'].includes(p.lang) && time(p.requestedAt) &&
    text(p.word) && flags(p, ['automatic']) && ['device speech', 'recording'].includes(p.source) &&
    ['requested', 'started', 'interrupted', 'completed', 'failed'].includes(p.status) &&
    (p.startedAt == null || time(p.startedAt)) && (p.endedAt == null || time(p.endedAt))
  const step = t => object(t) && modes.includes(t.mode) && cues.includes(t.cue) && integer(t.count, 1, 99)
  const prefs = p => object(p) && array(p.first, step, 1) && array(p.fix, step, 1) &&
    integer(p.goal, 1, 30) && integer(p.budget, 1, 240) &&
    ['auto', 'guided', 'speak', 'boundary'].every(k => typeof p[k] === 'boolean') &&
    flags(p, ['strictLegacy'])

  class RecoveryError extends Error {}
  function check(ok, message = invalid) {
    if (!ok) throw new RecoveryError(message)
  }

  // Check even files with a valid checksum. Some fields become labels, HTML attributes
  // or array indices when the main app renders a report or resumes a paused session.
  function inspect(value, depth = 0) {
    check(depth < 32)
    if (typeof value === 'number') check(Number.isFinite(value))
    if (value && typeof value === 'object') {
      for (const k of Object.keys(value)) {
        check(!['__proto__', 'constructor', 'prototype'].includes(k))
        inspect(value[k], depth + 1)
      }
    }
  }
  function transcripts(x) {
    return (x.guesses == null || array(x.guesses, g => object(g) && string(g.text) &&
      (g.score == null || Number.isFinite(g.score)))) &&
      (x.matchedChoices == null || (x.guesses && array(x.matchedChoices, index(x.guesses))))
  }
  function event(e) {
    return object(e) && kinds.includes(e.kind) && word(e.word) && key(e.word) === e.key &&
      time(e.at) && duration(e.ms) && methods.includes(e.method) &&
      (e.session == null || time(e.session)) && (e.startedAt == null || time(e.startedAt)) &&
      (e.plays == null || array(e.plays, audio)) && transcripts(e) &&
      (e.position == null || integer(e.position, 1) && integer(e.size, e.position)) &&
      (e.range == null || integer(e.range, 1) || safeLabel(e.range)) &&
      (e.effort == null || ['', 'Hard', 'Okay', 'Easy', 'Forgot'].includes(e.effort)) &&
      (e.ok == null || typeof e.ok === 'boolean') &&
      (e.answer == null || string(e.answer)) && (e.confusedWith == null || string(e.confusedWith)) &&
      (e.mode == null || modes.includes(e.mode)) && (e.requested == null || modes.includes(e.requested)) &&
      (e.cue == null || cues.includes(e.cue))
  }
  function session(s, count) {
    return object(s) && time(s.id) && text(s.name) && integer(count, 1) &&
      [...methods, 'Review'].includes(s.method) && (s.prefs == null || prefs(s.prefs)) &&
      array(s.summary, row => object(row) && safeLabel(row.title) && integer(row.n, 1) &&
        integer(row.right, 0, row.n)) &&
      ((!s.tracked && !s.breaks) || array(s.breaks, b => object(b) && time(b.start) &&
        time(b.end) && safeLabel(b.reason))) &&
      (!s.trial || (s.prefs && s.trial.version === 1 && array(s.trial.items, item => object(item) &&
        word(item.word) && key(item.word) === item.key && typeof item.extra === 'boolean', 2) &&
        s.trial.items.length === count)) &&
      (s.keys == null || array(s.keys, text))
  }
  function run(s) {
    if (!object(s) || !words(s.words) || !session(s, s.words.length)) return false
    const id = index(s.words)
    const queue = q => array(q, id, 1)
    if (!queue(s.queue) || !integer(s.pos, 0, s.queue.length) ||
        !array(s.methods, m => methods.includes(m)) || s.methods.length !== s.words.length ||
        !array(s.repeated, v => typeof v === 'boolean') || s.repeated.length !== s.words.length ||
        (s.effort != null && !['', 'Okay', 'Hard', 'Easy'].includes(s.effort)) ||
        (s.round && !['meaning', 'choice', 'spelling', 'review', 'rebuild'].includes(s.round)) ||
        !array(s.plan, p => object(p) && queue(p.items) && (!p.learn || queue(p.learn))) ||
        !integer(s.step, 0, s.plan.length) || !integer(s.attempt) ||
        !array(s.results, r => object(r) && id(r.id)) || !array(s.missing, id) ||
        (s.plays != null && !array(s.plays, audio)) || (s.reason != null && !safeLabel(s.reason)) ||
        !duration(s.elapsed) || !duration(s.total)) return false
    if (s.page === 'feedback') return s.round && s.summary.length && s.results.length
    if (!index(s.queue)(s.pos)) return false
    if (s.page === 'rebuild') return s.step < s.plan.length &&
      array(s.rows, row => array(row, string, 2)) && s.rows.length === s.queue.length
    if (s.page === 'learn') return s.step < s.plan.length
    if (s.page === 'prompt' || s.page === 'correction') {
      return ['meaning', 'choice', 'spelling', 'review'].includes(s.round) &&
        array(s.choices, id) && string(s.input) && (s.page === 'prompt' || s.results.length)
    }
    const d = s.practice
    return s.page === 'practice' && object(d) && id(d.i) && array(d.steps, step, 1) &&
      index(d.steps)(d.index) && integer(d.rep, 0, d.steps[d.index].count - 1) && integer(d.tries) &&
      (d.fromPrompt || s.step < s.plan.length) && (d.answer == null || string(d.answer)) && transcripts(d) &&
      (!d.result || (modes.includes(d.result.mode) && transcripts(d.result))) &&
      (!d.strokes || array(d.strokes, path => array(path, p => array(p, Number.isFinite, 2) && p.length === 2, 1)))
  }
  const answerModes = ['system', 'board', 'roman', 'avoid']
  const courseVersion = value => string(value) && /^\d+\.\d+\.\d+$/.test(value)
  const courseEvent = e => object(e) && text(e.key) && text(e.skill) && time(e.at)
  const question = q => object(q) && text(q.key) && text(q.unit) && text(q.skill) &&
    text(q.prompt) && array(q.answers, text, 1) && (q.choices == null || array(q.choices, text, 1))

  // Match the reference editor's plain-text limits. A course update may have
  // retired the original unit, so its identifier need not be in today's pack.
  function bookPages(pages) {
    if (pages === undefined) return true
    if (!Array.isArray(pages) || pages.length > 120) return false
    const ids = new Set()
    const labels = new Set()
    for (const page of pages) {
      if (!object(page) || Object.keys(page).length !== 4 ||
          !string(page.id) || !/^[A-Za-z0-9_-]{1,64}$/.test(page.id) || ids.has(page.id) ||
          !string(page.unit) || !/^[A-Za-z0-9_-]{1,80}\/\d{1,6}$/.test(page.unit) ||
          !text(page.label) || page.label.length > 120 || /[\r\n\0]/.test(page.label) ||
          !text(page.text) || page.text.length > 12000 || page.text.includes('\0')) return false
      const label = encode([page.unit, page.label.trim()])
      if (labels.has(label)) return false
      labels.add(label)
      ids.add(page.id)
    }
    return true
  }

  function courseSession(session) {
    if (session == null) return true
    if (!object(session) || session.version !== 1 || !text(session.kind) ||
        (session.courseVersion !== undefined && !courseVersion(session.courseVersion)) ||
        !array(session.queue, question, 1) || !index(session.queue)(session.pos) ||
        !string(session.draft) || !duration(session.elapsed) || !time(session.active) ||
        !time(session.started) || !time(session.at) || !answerModes.includes(session.mode) ||
        !array(session.results, courseEvent)) return false

    const current = session.queue[session.pos]
    // Recognition uses a generated answer bank for kana spelling.
    if (session.alternatives != null && !array(session.alternatives, text, 1)) return false
    if (session.mode === 'avoid' && current.skill === 'kana spelling' &&
        !current.choices && !session.alternatives) return false

    // A save can interrupt either the draft or the feedback before Continue.
    if (session.grade == null) return session.results.length === session.pos
    return session.results.length === session.pos + 1 &&
      encode(session.grade) === encode(session.results[session.pos])
  }
  function course(c) {
    if (!object(c) || !object(c.settings)) return false
    const p = c.settings
    return array(c.events, courseEvent) && bookPages(c.bookPages) &&
      array(c.completed, text) && array(c.overrides, text) && object(c.ratings) &&
      (p.script == null || answerModes.includes(p.script)) &&
      (p.order == null || ['book', 'kana'].includes(p.order)) &&
      (p.policy == null || ['adaptive', 'uniform', 'manual'].includes(p.policy)) &&
      (p.source == null || ['native', 'device', 'clips'].includes(p.source)) &&
      (p.listen == null || ['all', 'recorded'].includes(p.listen)) &&
      flags(p, ['typing', 'writing', 'mix', 'selfCheck', 'feedback']) &&
      integer(p.threshold, 50, 100) && integer(p.interval, 1, 365) &&
      integer(p.maxDays, 1, 730) && integer(p.retries, 0, 5) &&
      courseSession(c.session) && courseSession(c.assessment)
  }
  // Research.capture runs before each save, even when annotation is off.
  // The cursors can exceed the restored log length after a reset or transfer.
  function research(r) {
    return object(r) && flags(r, ['enabled']) &&
      ['courseIndex', 'previewIndex', 'abilityIndex', 'batchEnd'].every(k => r[k] == null || integer(r[k])) &&
      (r.actions == null || array(r.actions, a => object(a) && integer(a.index))) &&
      (r.trials == null || array(r.trials, t => object(t) && time(t.start) && time(t.end) &&
        array(t.items, item => object(item) && text(item.ja) && text(item.en) && integer(item.contacts), 1) &&
        [t.order, t.reviewOrder, t.testOrder].every(order => array(order, index(t.items)))))
  }
  function validate(local, practice) {
    inspect(local)
    inspect(practice)
    check(object(local) && integer(local.revision) && methods.includes(local.method) &&
      array(local.lists, l => object(l) && text(l.name) && words(l.words) && (l.id == null || text(l.id)), 1) &&
      index(local.lists)(local.selected) && integer(local.count, 1, local.lists[local.selected].words.length) &&
      prefs(local.prefs) && object(local.plans) && Object.entries(local.plans).every(([d, w]) => date(d) && words(w)) &&
      array(local.previews, p => audio(p) && text(p.key)) &&
      (local.playbackLog == null || array(local.playbackLog, playback)) &&
      (local.research == null || research(local.research)) &&
      array(local.sessions, s => object(s) && session(s, s.count) && time(s.at) && duration(s.ms)) &&
      (local.course == null || course(local.course)) && (local.run === null || run(local.run)) && array(practice, event))
  }

  // Check persisted data before lesson installation, playback repair or the
  // first automatic save. Older local profiles can omit later preferences,
  // schedules and optional course fields. Boot still supplies their defaults.
  function checkStartup(local, practice) {
    const message = 'Saved study history is incomplete. Open profile recovery.'
    check(array(practice, e => object(e) && word(e.word) && key(e.word) === e.key && time(e.at)), message)
    if (local === undefined) return check(practice.length === 0, message)
    check(object(local) && integer(local.revision) &&
      array(local.lists, l => object(l) && text(l.name) && words(l.words), 1) &&
      index(local.lists)(local.selected) && integer(local.count, 1, local.lists[local.selected].words.length) &&
      array(local.sessions, s => object(s) && array(s.summary, row => object(row) && safeLabel(row.title)) &&
        (s.breaks == null || array(s.breaks,b => object(b) && safeLabel(b.reason)))) &&
      (local.plans == null || object(local.plans) && Object.entries(local.plans).every(([d,w]) => date(d) && words(w))) &&
      (local.previews == null || array(local.previews, p => audio(p) && text(p.key))) &&
      (local.course == null || (object(local.course) && array(local.course.events, courseEvent) && bookPages(local.course.bookPages) &&
        courseSession(local.course.session) && courseSession(local.course.assessment))), message)
  }

  function bytes(value) {
    check(string(value) && value.length <= limit, tooLarge)
    const result = new TextEncoder().encode(value)
    check(result.length <= limit, tooLarge)
    return result
  }
  async function digest(value) {
    check(window.crypto?.subtle, 'Open the app in a secure context to verify backups.')
    const hash = await window.crypto.subtle.digest('SHA-256', bytes(encode(value)))
    return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, '0')).join('')
  }
  // Older saves can contain a non-boolean switch. Normalize only the transfer
  // copy, after checking the original file checksum on import. Never coerce
  // truthy values into permission to log future research annotations.
  function normalizeConsent(local) {
    if (!object(local?.research) || typeof local.research.enabled === 'boolean') return local
    return {...local, research: {...local.research, enabled: false}}
  }
  async function backup(local, practice) {
    local = normalizeConsent(local)
    validate(local, practice)
    const body = {format: 'jla-study', version: 1, createdAt: Date.now(), local, practice}
    const file = encode({...body, sha256: await digest(body)})
    bytes(file)
    return file
  }
  // study.js records one object in three places. JSON loses that shared
  // identity, so a retry or self-check after restore would edit only the
  // displayed grade and make the next backup fail courseSession validation.
  function reconnectFeedback(course) {
    if (!course) return
    const linked = new Set()
    for (const session of [course.session, course.assessment]) {
      if (!session?.grade) continue
      const grade = session.grade
      const value = encode(grade)
      const event = course.events.findLast(e => e.key === grade.key && e.at === grade.at &&
        !linked.has(e) && encode(e) === value)
      // Never merge distinct attempts or manufacture a missing history row.
      if (event) {
        linked.add(event)
        session.grade = event
      }
      session.results[session.pos] = session.grade
    }
  }
  async function parse(file) {
    bytes(file)
    let body
    try { body = JSON.parse(file) }
    catch { throw new RecoveryError('Incomplete or unreadable JSON. Choose a complete backup.') }
    check(object(body) && body.format === 'jla-study' && body.version === 1,
      'Choose a Japanese Learning App v1 profile backup.')
    const {sha256, ...payload} = body
    check(time(body.createdAt) && Object.keys(payload).length === 5 && string(sha256))
    inspect(payload)
    check(sha256 === await digest(payload), 'Checksum mismatch. The backup may be incomplete or damaged.')
    body.local = normalizeConsent(body.local)
    validate(body.local, body.practice)
    reconnectFeedback(body.local.course)
    return body
  }

  const pendingKey = 'recovery.pending'
  const previousKey = 'recovery.previous'
  const savedKey = 'recovery.saved'
  const lastKey = 'recovery.last'
  const damagedKey = 'recovery.damaged'

  // All reads belong to the same snapshot. A writer rechecks both stores under
  // the write lock. Do no asynchronous hashing or file work inside the transaction.
  function access(db, mode, visit) {
    return new Promise((resolve, reject) => {
      check(db.name === 'jla-study' && db.version === 1, 'Open a v1 study profile first.')
      const tx = db.transaction(['state', 'practice'], mode, {durability: 'strict'})
      const state = tx.objectStore('state')
      const practice = tx.objectStore('practice')
      let result, failure
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(failure || tx.error || new RecoveryError('Transfer interrupted. Try again.'))
      const local = state.get('local')
      const pending = state.get(pendingKey)
      const previous = state.get(previousKey)
      const saved = state.get(savedKey)
      const last = state.get(lastKey)
      const damaged = state.get(damagedKey)
      const events = practice.getAll()
      events.onsuccess = () => {
        try {
          result = visit({local: local.result, practice: events.result, pending: pending.result,
            previous: previous.result, saved: saved.result, last: last.result, damaged: damaged.result}, state, practice)
        } catch (error) {
          failure = error
          tx.abort()
        }
      }
    })
  }
  // A failed boot may already have mutated the in-memory copy. Never use it
  // as a rollback target, render it as HTML, or require it to pass validation.
  async function startupSnapshot(db) {
    const stored = await access(db, 'readonly', current => current)
    let previous
    try { previous = await backup(stored.local, stored.practice) }
    catch (error) {
      if (!(error instanceof RecoveryError)) throw error
    }
    return {stored, startup: true, previous, local: previous ? stored.local : {}}
  }
  function archive(stored) {
    return encode({format: 'jla-damaged', version: 1, local: stored.local, practice: stored.practice})
  }

  // Opening course tools initializes a profile before the first app save.
  // Give it a stable rollback target without advancing the app's revision.
  async function snapshot(db, data, log) {
    const stored = await access(db, 'readwrite', (current, state) => {
      check(data.revision === (current.local?.revision ?? 0) && encode(log) === encode(current.practice), stale)
      if (current.local === undefined && data.course) {
        current.local = structuredClone(data)
        state.add(current.local, 'local')
      }
      return current
    })
    const local = structuredClone(stored.local ?? data)
    for (const k of ['plans', 'prefs', 'previews']) local[k] ??= structuredClone(data[k])
    const base = await digest({local, practice: stored.practice})
    return {stored, local, base}
  }
  function change(db, source, edit) {
    const before = source.stored
    return access(db, 'readwrite', (current, state, practice) => {
      check(encode(current.local) === encode(before.local) &&
        encode(current.practice) === encode(before.practice), stale)
      // IDB clones objects on each read. An intact preview and a malformed
      // history record both need a value comparison under the write lock.
      check(['pending','previous','saved','last','damaged'].every(key =>
        current[key] === before[key] || encode(current[key]) === encode(before[key])),
        'Another tab changed a backup or preview. Close and reopen recovery.')
      edit(state, practice)
    })
  }

  // Ignore the export date and the per-device revision for duplicate detection.
  const content = (local, practice) => ({local: {...local, revision: 0}, practice})
  async function preview(source, file) {
    const input = await parse(file)
    // Research participation is a device choice. Import measurements as
    // history without enabling further collection via a restored setting.
    if (input.local.research && typeof input.local.research === 'object') {
      input.local.research.enabled = source.local.research?.enabled === true && input.local.research.enabled === true
    }
    const profile = content(input.local, input.practice)
    const same = encode(profile) === encode(content(normalizeConsent(source.local), source.stored.practice))
    const id = await digest(profile)
    return {input, same, id, replay: source.stored.last?.id === id}
  }

  async function restore(db, source) {
    const pending = source.startup ? source.preview : source.stored.pending
    check(pending && pending.base === source.base, stale)
    const {input, same, id} = await preview(source, pending.file)
    check(!same, 'This profile already matches the backup.')
    const previous = source.startup ? source.previous : await backup(source.local, source.stored.practice)
    // Only the destination owns its revision. Old tabs must fail the app's next save.
    const current = source.startup ? source.stored.local?.revision : source.local.revision
    const revision = source.startup && !integer(current, 0, Number.MAX_SAFE_INTEGER - 1)
      ? Date.now() : current + 1
    check(integer(revision), 'This profile cannot advance its revision.')
    await change(db, source, (state, practice) => {
      practice.clear()
      for (const e of input.practice) practice.add(e)
      state.put({...input.local, revision}, 'local')
      if (previous) state.put(previous, previousKey)
      else state.put(archive(source.stored), damagedKey)
      state.put({id, revision, at: Date.now()}, lastKey)
      state.delete(pendingKey)
    })
  }

  function open(db, data, log, startup = false) {
    if (document.getElementById('jla-recovery')) return
    const dialog = document.createElement('dialog')
    dialog.id = 'jla-recovery'
    dialog.setAttribute('aria-labelledby', 'jla-recovery-title')
    dialog.innerHTML = `
      <style>
        #jla-recovery{padding:0;background:var(--paper);color:var(--ink);border:none;border-radius:18px;
          width:min(580px,95vw);max-height:92vh;overscroll-behavior:contain}
        #jla-recovery::backdrop{background:#102e2dcc}
        #jla-recovery .rc-head{position:sticky;top:0;padding:12px 5%;background:var(--pale);z-index:1}
        #jla-recovery h2{margin:0;font-size:clamp(21px,5vw,27px)}
        #jla-recovery h3{font:24px Georgia,serif;margin:0 0 6px}
        #jla-recovery .rc-body{padding:18px 5%}
        #jla-recovery .actions{margin:12px 0}
        #jla-recovery .rc-status:empty{display:none}
        #jla-recovery .rc-status{margin:0 0 14px}
        #jla-recovery table{width:100%;table-layout:fixed}
        #jla-recovery th,#jla-recovery td{white-space:normal;min-width:0;padding:8px 3px}
        #jla-recovery tr>*:first-child{width:40%}
        #jla-recovery a{display:inline-block;border-radius:9px}
        #jla-recovery input[type=file]{display:block;width:100%;font-size:14px;margin:8px 0 18px}
        #jla-recovery input::file-selector-button{min-height:44px;font:inherit}
        #jla-recovery button:disabled{opacity:.5;cursor:default}
        #jla-recovery input[type=checkbox]{width:20px;height:20px;flex:none;accent-color:var(--ink)}
        #jla-recovery summary{cursor:pointer;padding:10px 0}
      </style>
      <div class="line rc-head"><h2 id="jla-recovery-title">Backup &amp; restore</h2>
        <button type="button" data-do="close" autofocus>Close</button></div>
      <div class="rc-body">
        <p role="alert" tabindex="-1" class="rc-status bad"></p>
        <p role="status" class="rc-status good"></p>
        <div class="rc-panel"></div>
      </div>`
    const find = selector => dialog.querySelector(selector)
    const panel = find('.rc-panel')
    const alert = find('[role=alert]')
    const status = find('[role=status]')
    const close = find('[data-do=close]')
    let source, busy = false, committed = false, fileURL
    const when = ms => time(ms) ? new Date(ms).toLocaleString() : 'Unknown'
    const button = (action, label, style = 'secondary') =>
      `<button type="button" class="${style}" data-do="${action}">${label}</button>`
    function clearFile() {
      if (fileURL) URL.revokeObjectURL(fileURL)
      fileURL = null
    }
    function show(html, focus = true) {
      clearFile()
      panel.innerHTML = html
      dialog.scrollTop = 0
      if (focus) {
        const title = find('h3')
        title.tabIndex = -1
        title.focus({preventScroll: true})
      }
    }

    async function perform(action) {
      if (busy) return
      busy = true
      close.disabled = true
      alert.textContent = ''
      status.textContent = 'Checking local data…'
      panel.setAttribute('aria-busy', 'true')
      try {
        status.textContent = await action() || ''
        if (status.textContent) dialog.scrollTop = 0
      } catch (error) {
        status.textContent = ''
        alert.textContent = error instanceof RecoveryError ? error.message :
          error?.name === 'QuotaExceededError' ? 'Storage full. Free space and try again.' :
            'Could not complete the transfer. Check the file and available device storage.'
        alert.focus()
      } finally {
        busy = false
        close.disabled = false
        panel.removeAttribute('aria-busy')
        if (dialog.open && !dialog.contains(document.activeElement)) close.focus({preventScroll:true})
      }
    }

    function home(focus = true) {
      const {stored, local} = source
      const overview = startup ? `<h3>Recover your profile</h3>
        <p>Preview a trusted backup before replacing your data. You can save the original study data
          for repair. It may be damaged and contains private information in plain text.</p>
        <div class="actions">${button('raw', 'Export original data')}</div>` :
        `<div class="kicker">On this device</div>
        <h3>${local.sessions.length} sessions · ${stored.practice.length} contacts</h3>
        <p>${local.lists.length} lists · ${Object.keys(local.plans).length} planned days ·
          ${local.course?.events.length || 0} course attempts ·
          ${local.course?.bookPages?.length || 0} private reference pages ·
          ${local.run || local.course?.session ? 'Lesson in progress' : 'No paused lesson'}
          ${local.course?.assessment ? '· Paused skill check' : ''}</p>
        ${stored.last ? `<small>Last restore · ${when(stored.last.at)}</small>` : ''}
        <section class="card"><h3>Back up this profile</h3>
          <p>This unencrypted file can include identifiers, notes, lists, settings, plans, progress, answers, transcripts, timing history and unfinished lessons.
          It includes the full text of saved private reference pages. Store it privately.
          Voice recordings stay on this device.</p>
          <div class="actions">${button('export', 'Export backup', 'primary')}
            ${button('save', stored.saved ? 'Update device backup' : 'Save device backup')}</div>
          <small>Clearing app data also removes backups kept on this device.</small>
        </section>`
      show(`${overview}
        ${stored.damaged ? `<div class="actions">${button('archive', 'Export data from before startup recovery')}</div>` : ''}
        <h3>Restore a profile</h3>
        <p>Review a trusted backup before replacing anything. Up to 32 MiB.</p>
        <div class="actions">
          ${stored.saved ? button('saved', 'Preview device backup') : ''}
          ${stored.previous ? button('previous', 'Preview before last restore') : ''}
        </div>
        <label>Preview a backup file<input type="file" accept=".json,application/json"></label>
        <details><summary>Paste backup text instead</summary>
          <label>Backup JSON<textarea rows="4" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></label>
          <div class="actions">${button('paste', 'Preview pasted backup')}</div>
        </details>`, focus)
    }

    async function exportFile(raw) {
      const file = raw ?? await backup(source.local, source.stored.practice)
      show(`<h3>Keep your copy private</h3>
        <p>This file contains your study history in plain text.
        ${raw ? 'It may include private reference text.' : 'It includes the full text of saved private reference pages.'}
        Save it somewhere you trust.</p>
        <div class="actions"><a class="primary">Download JSON</a></div>
        <p>If downloads are unavailable, select and copy the complete text to a private file.
        ${raw ? 'Keep this raw copy for repair. Restore accepts verified profile backups only.' :
          'Paste it into Restore on the other device.'}</p>
        <label>Backup JSON<textarea readonly rows="4" spellcheck="false"></textarea></label>
        <div class="actions">${button('select', 'Select all text')}${button('home', 'Back')}</div>`)
      fileURL = URL.createObjectURL(new Blob([file], {type: 'application/json'}))
      const link = find('a')
      link.href = fileURL
      link.download = (raw ? 'jla-damaged-' : 'jla-study-') + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
      find('textarea').value = file
    }

    function compare({input, replay}) {
      const metrics = (local, practice) => [local.lists.length, Object.keys(local.plans).length,
        local.sessions.length, practice.length, practice.length ? when(practice.at(-1).at) : '—',
        local.course?.events.length || 0, local.run || local.course?.session ? 'Yes' : 'No',
        local.course?.assessment ? 'Yes' : 'No', local.course?.bookPages?.length || 0]
      const after = metrics(input.local, input.practice)
      const damaged = startup && !source.previous
      const before = damaged ? after.map(() => 'Unknown') : metrics(source.local, source.stored.practice)
      const rows = ['Lists', 'Planned days', 'Sessions', 'Practice contacts', 'Last contact',
        'Course attempts', 'Paused lesson', 'Paused skill check', 'Private reference pages']
      show(`<div class="kicker">Restore preview</div><h3>Compare profiles</h3>
        <p>Backup created ${when(input.createdAt)} · Checksum verified</p>
        <table aria-label="Profile comparison"><thead><tr><th scope="col">Study data</th>
          <th scope="col">This device</th><th scope="col">Backup</th></tr></thead><tbody>
        ${rows.map((name, i) => `<tr><th scope="row">${name}</th><td>${before[i]}</td><td>${after[i]}</td></tr>`).join('')}
        </tbody></table>
        <p class="note bad">${replay ? 'You already restored this backup. Later changes will be lost. ' : ''}
          Research logging stays off unless both profiles have opted in.
          This replaces all local progress, settings, lists and private reference pages, including any paused lesson.
          Profiles cannot be merged.</p>
        <p>${damaged ? 'We’ll keep the original data on this device for repair. This replaces any earlier damaged copy. Export it from Backup & restore.' :
          'We’ll keep one copy of the profile you replace, overwriting the previous rollback copy.'}
          ${startup ? 'Closing discards this preview.' : 'Closing now saves this preview for later.'}</p>
        <label class="choice"><input type="checkbox">Replace my current profile with this backup</label>
        <div class="actions"><button type="button" class="primary" data-do="restore" disabled>Restore and reload</button>
          ${button('discard', 'Discard preview')}</div>`)
    }

    async function stage(file) {
      const result = await preview(source, file)
      if (result.same) return 'This backup already matches the profile on this device. Nothing changed.'
      const pending = {file, base: source.base}
      if (startup) source.preview = pending
      else {
        await change(db, source, state => state.put(pending, pendingKey))
        source.stored.pending = pending
      }
      compare(result)
    }

    async function load() {
      if (startup) {
        source = await startupSnapshot(db)
        return home(false)
      }
      source = await snapshot(db, data, log)
      const {pending} = source.stored
      if (pending === undefined) return home(false)
      show(`<h3>Unfinished restore</h3><p>Your current profile is still in place.</p>
        <div class="actions">${button('discard', 'Discard preview')}</div>`)
      check(pending && pending.base === source.base,
        'Your profile changed after this preview. Discard it and preview the backup again.')
      const result = await preview(source, pending.file)
      check(!result.same, 'This backup already matches your profile. Discard the preview.')
      compare(result)
      return 'Resumed an unfinished preview. No changes applied.'
    }

    const actions = {
      home, export: exportFile,
      raw: () => exportFile(archive(source.stored)),
      archive: () => {
        check(string(source.stored.damaged))
        return exportFile(source.stored.damaged)
      },
      paste: () => stage(find('textarea').value.trim()),
      saved: () => stage(source.stored.saved),
      previous: () => stage(source.stored.previous),
      save: async () => {
        if (source.stored.saved && !window.confirm('Replace the existing device backup?')) return
        const file = await backup(source.local, source.stored.practice)
        await change(db, source, state => state.put(file, savedKey))
        source.stored.saved = file
        home()
        return 'Device backup saved.'
      },
      discard: async () => {
        if (startup) {
          source.preview = undefined
          home()
          return 'Preview discarded. Your profile is unchanged.'
        }
        await change(db, source, state => state.delete(pendingKey))
        source.stored.pending = undefined
        home()
        return 'Preview discarded. Your profile is unchanged.'
      },
      restore: async () => {
        check(find('input[type=checkbox]').checked, 'Confirm replacement first.')
        if (!startup) check(data.revision === source.local.revision, stale)
        await restore(db, source)
        committed = true
        close.textContent = 'Reload'
        show('<h3>Profile restored</h3><p>Reload to use the restored profile.</p>')
        if (startup && location.hash === '#recover') history.replaceState(null, '', location.href.split('#')[0])
        window.location.reload()
      }
    }
    dialog.addEventListener('click', e => {
      const action = e.target.closest('button')?.dataset.do
      if (!action || busy) return
      if (action === 'close') return committed ? window.location.reload() : dialog.close()
      if (action === 'select') {
        find('textarea').focus()
        find('textarea').select()
        return
      }
      perform(actions[action])
    })
    dialog.addEventListener('change', e => {
      if (e.target.type === 'checkbox') find('[data-do=restore]').disabled = !e.target.checked
      if (e.target.type !== 'file' || busy) return
      const file = e.target.files[0]
      e.target.value = ''
      if (file) perform(async () => {
        check(file.size <= limit, tooLarge)
        const decoder = new TextDecoder('utf-8', {fatal: true})
        return stage(decoder.decode(await file.arrayBuffer()))
      })
    })
    dialog.addEventListener('cancel', e => {
      if (busy || committed) e.preventDefault()
    })
    dialog.addEventListener('close', () => {
      clearFile()
      dialog.remove()
    }, {once: true})
    document.body.append(dialog)
    dialog.showModal()
    return perform(load)
  }

  window.Recovery = Object.freeze({open, checkStartup, openStartup: db => open(db, null, null, true)})
})()

// Encrypted, additive progress exchange. Folder access and keys live only in this tab.
;(() => {
  'use strict'

  const categories = {
    completed: ['Completed sections', 'Course section IDs only.'],
    attempts: ['Course results', 'Question IDs, skills, grades, timing and review dates.'],
    practice: ['Word practice', 'Studied words and meanings (including personal words), results and timing.']
  }
  const names = Object.keys(categories)
  const json = JSON.stringify
  const bytes = new TextEncoder()
  const limit = 16 * 1024 * 1024
  const invalid = 'Invalid progress file. Use an encrypted Handoff file from a device you trust.'
  const stale = 'Study data changed. Wait for saving to finish or reload, then try again.'
  const large = 'Transfer too large. Use fewer categories or a fresh folder. Limit 16 MiB per file, 64 MiB per folder.'
  class HandoffError extends Error {}
  function check(ok, message = invalid) {
    if (!ok) throw new HandoffError(message)
  }
  const object = value => value && typeof value === 'object' && !Array.isArray(value)
  const time = n => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000
  const bool = value => typeof value === 'boolean'
  const oneOf = (...values) => value => values.includes(value)
  const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}\/\d{1,6}$/.test(value)
  const common = {at: time, startedAt: time, ms: n => Number.isFinite(n) && n >= 0 && n <= 8640000000000000,
    assisted: bool, selfChecked: bool}
  const fields = {
    attempts: {...common, key: k => typeof k === 'string' &&
      /^[\w-]{1,80}\/\d{1,6}\/(?:\d{1,6}|free)(?:\/(?:alternate|reading|recognition))?$/.test(k),
      formId: value => typeof value === 'string' && value.startsWith('v1/'),
      unit: id, skill: s => typeof s === 'string' && /^[a-zA-Z0-9 /-]{1,80}$/.test(s),
      verified: bool, verdict: oneOf('correct','incorrect','unverified','skipped'),
      due: n => n === null || time(n), interval: n => Number.isFinite(n) && n >= 0 && n <= 730,
      transfer: bool, delayed: bool, choice: bool, close: bool},
    practice: {...common, session: time,
      word: w => Array.isArray(w) && w.length === 2 &&
        w.every(s => typeof s === 'string' && !!s.trim() && s.length <= 1024),
      kind: oneOf('initial','corrective','confirmation','model','reveal','repair','feedback',
        'listening','rebuild','choice','meaning','spelling','retry','review'),
      method: oneOf('Adaptive','Short','Full'), effort: oneOf('','Hard','Okay','Easy','Forgot'),
      mode: oneOf('en','kana','roma','ink','sayJa','sayEn'), ok: bool, repeated: bool, readInstead: bool}
  }
  // Reconstruct from a positive list in fixed order in BOTH directions. No freeform
  // answers, transcripts, extra word fields, research, profile or restore metadata.
  function project(name, row, inbound) {
    if (name === 'completed') {
      check(id(row))
      return row
    }
    check(object(row))
    const result = {}
    for (const [k, valid] of Object.entries(fields[name])) {
      if (row[k] === undefined) continue
      // Strict vocabulary stores ungraded contacts as feedback with ok:null.
      // The existing transfer format represents an absent verdict by omission.
      if (!inbound && name === 'practice' && k === 'ok' && row.kind === 'feedback' && row.ok === null) continue
      const value = k === 'word' && !inbound && Array.isArray(row.word) ? row.word.slice(0, 2) : row[k]
      check(valid(value))
      result[k] = value
    }
    check(time(result.at))
    if (name === 'attempts') {
      check(result.key && result.skill && result.verdict && bool(result.verified) &&
        result.verified === ['correct','incorrect'].includes(result.verdict))
      result.ms ??= 0
      result.unit ??= result.key.split('/').slice(0, 2).join('/')
      check(result.key.startsWith(result.unit + '/'))
      // Keep substitutions distinct from listening and spelling. A known form
      // marks previous exposure on this device. Freshness itself is device-local.
      const base = result.key.replace(/\/(?:alternate|reading|recognition)$/, '')
      if (result.formId !== undefined) check(result.formId === 'v1/' + base)
      if (result.key.endsWith('/reading')) check(result.skill === 'reading' && result.assisted === true)
      if (result.key.endsWith('/recognition')) check(result.skill === 'recognition' && result.choice === true)
      if (result.assisted) check(!result.delayed && !result.transfer)
    } else {
      check(result.word && result.kind && result.method && result.ms !== undefined)
    }
    if (inbound) check(Object.keys(row).every(k => Object.hasOwn(result, k)))
    return result
  }
  const wordKey = pair => json(pair.map(s => s.trim().normalize('NFC').toLowerCase().replaceAll('’', "'")))
  const empty = () => ({completed: [], attempts: [], practice: []})
  const count = rows => names.reduce((sum, k) => sum + (rows[k]?.length || 0), 0)
  function select(local, log, allowed) {
    const source = {completed: local.course?.completed || [], attempts: local.course?.events || [], practice: log}
    const rows = {}
    for (const k of allowed) rows[k] = source[k].map(row => project(k, row, false))
    return rows
  }
  function validate(rows) {
    check(object(rows) && Object.keys(rows).length)
    const clean = {}
    for (const k of Object.keys(rows)) {
      check(names.includes(k) && Array.isArray(rows[k]))
      clean[k] = rows[k].map(row => project(k, row, true))
    }
    return clean
  }

  // Never resolve disagreements by device clock. Compare whole groups to retain
  // multiple contacts with identical timestamps, including exact repeats.
  function identity(name, row) {
    return name === 'completed' ? row : name === 'attempts' ? json([row.key, row.at]) :
      json([wordKey(row.word), row.session, row.at, row.kind])
  }
  function groups(name, rows) {
    const result = new Map()
    for (const row of rows || []) {
      const key = identity(name, row)
      // Completion records are section membership. Attempts and practice,
      // including exact repeats, are ordered evidence.
      if (name === 'completed' && result.has(key)) continue
      if (!result.has(key)) result.set(key, [])
      result.get(key).push(row)
    }
    return result
  }
  function trialWords(local) {
    return new Set((local.sessions || []).flatMap(s => s.trial?.items?.map(item => item.key) || []))
  }
  const signature = (k, rows) => json(rows.map(row => project(k, row, false)))
  // A restore rolls progress back without rolling back this profile's private
  // archive. Offer the displaced active result alongside older alternatives.
  // Keep the original objects when available. Older archives kept only the
  // projected active version, which has the same fields as an inbound group.
  function alternativesFor(k, id, current, history) {
    const prior = history.get(id)
    if (!prior) return []
    const active = json(current)
    if (prior.active === active) return prior.others
    const saved = prior.others.filter(rows => signature(k, rows) !== active)
    const previous = prior.rows || JSON.parse(prior.active).map(row => transferred(k, row))
    if (previous.length && previous.every(row => identity(k, row) === id)) saved.push(previous)
    return saved
  }
  function compare(local, packets, source) {
    const send = {}, receive = empty()
    const choices = []
    let protectedCount = 0
    const trials = trialWords(source?.local || {})
    for (const k of Object.keys(local)) {
      const here = groups(k, local[k])
      const there = new Map()
      for (const packet of packets) {
        for (const [id, group] of groups(k, packet[k])) {
          if (!there.has(id)) there.set(id, new Map())
          there.get(id).set(json(group), group)
        }
      }
      // Publish a distinct variant once, even when the other device disagrees.
      for (const [id, group] of here) {
        if (!there.get(id)?.has(json(group))) {
          send[k] ??= []
          for (const row of group) send[k].push(row)
        }
      }
      for (const [id, versions] of there) {
        const current = here.get(id)
        const variants = [...versions.values()].filter(group => json(group) !== json(current))
        if (!variants.length) continue
        if (k === 'practice' && trials.has(wordKey(variants[0][0].word))) {
          protectedCount++
          continue
        }
        if (current || variants.length > 1) {
          const known = source ? alternativesFor(k, id, current, source.history) : []
          const prior = new Set(known.map(rows => signature(k, rows)))
          const unseen = variants.filter(group => !prior.has(json(group)))
          if (unseen.length) choices.push({k, id, current, variants:unseen})
        } else {
          for (const row of versions.values().next().value) receive[k].push(row)
        }
      }
    }
    const result = {send, receive, conflicts:choices.length}
    if (source) Object.assign(result, {choices, protectedCount})
    return result
  }

  // A random 256-bit pairing key, never a human password or a recovery checksum.
  const header = 'JLA-HANDOFF-1.'
  const random = n => window.crypto.getRandomValues(new Uint8Array(n))
  function encode(buffer) {
    let s = ''
    for (let i = 0; i < buffer.length; i += 16384) s += String.fromCharCode(...buffer.subarray(i, i + 16384))
    return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  }
  function decode(s) {
    check(/^[a-zA-Z0-9_-]+$/.test(s))
    const raw = atob(s.replaceAll('-', '+').replaceAll('_', '/'))
    const result = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) result[i] = raw.charCodeAt(i)
    check(encode(result) === s)
    return result
  }
  function available() {
    check(window.crypto?.subtle, 'Web Crypto is unavailable here. Open the app in a secure browser context.')
  }
  async function importKey(code) {
    available()
    check(/^[\w-]{43}$/.test(code), 'Enter the complete 43-character key generated by Handoff.')
    return window.crypto.subtle.importKey('raw', decode(code), 'AES-GCM', false, ['encrypt','decrypt'])
  }
  const params = iv => ({name: 'AES-GCM', iv, additionalData: bytes.encode(header), tagLength: 128})
  async function seal(rows, key) {
    const payload = bytes.encode(json(validate(rows)))
    check(payload.length <= limit * 0.74, large)
    const iv = random(12)
    const body = await window.crypto.subtle.encrypt(params(iv), key, payload)
    return header + encode(iv) + '.' + encode(new Uint8Array(body))
  }
  async function unseal(file, key) {
    check(typeof file === 'string' && file.length <= limit, large)
    check(file.startsWith(header))
    const [nonce, body, ...extra] = file.slice(header.length).split('.')
    check(nonce.length === 16 && body && !extra.length)
    let clear
    try {
      clear = await window.crypto.subtle.decrypt(params(decode(nonce)), key, decode(body))
    } catch {
      throw new HandoffError('Wrong pairing key or damaged file. Check the key and folder on both devices.')
    }
    try { return validate(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(clear))) }
    catch { throw new HandoffError(invalid) }
  }
  async function readFile(file) {
    check(file.size <= limit, large)
    return file.text()
  }
  const filename = () => 'jla-progress-' + encode(random(18)) + '.jla'
  async function scan(folder, key) {
    const packets = []
    let size = 0
    for await (const handle of folder.values()) {
      if (handle.kind !== 'file' || !handle.name.startsWith('jla-progress-') || !handle.name.endsWith('.jla')) continue
      const file = await handle.getFile()
      size += file.size
      check(size <= 4 * limit, large)
      packets.push(await unseal(await readFile(file), key))
    }
    return {packets, size}
  }
  async function publish(folder, file) {
    // Random immutable filenames, no shared "latest" pointer and no cleanup of others' files.
    const name = filename()
    try {
      await folder.getFileHandle(name)
      throw new HandoffError('Filename already exists. Try again.')
    } catch (e) { if (e.name !== 'NotFoundError') throw e }
    const handle = await folder.getFileHandle(name, {create: true})
    check((await handle.getFile()).size === 0, 'File already in use. Try again.')
    const output = await handle.createWritable({mode: 'exclusive'})
    try {
      await output.write(file)
      await output.close()
    } catch (e) {
      try { await output.abort() } catch {}
      throw e
    }
    check(await readFile(await handle.getFile()) === file, 'Could not verify the folder write. Check your storage.')
    return {handle, digest: await fingerprint(file)}
  }
  async function fingerprint(text) {
    return encode(new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes.encode(text))))
  }
  // Only verified writes in this connection belong to us. A folder may also
  // contain another device's copies, old transfers and unrelated user files.
  async function removeOwnCopies(folder, writes) {
    let removed = 0
    for (const {handle, digest} of writes) {
      try {
        const current = await folder.getFileHandle(handle.name)
        if (!await handle.isSameEntry(current)) continue
        const text = await readFile(await current.getFile())
        if (await fingerprint(text) !== digest) continue
        await folder.removeEntry(handle.name)
        removed++
      } catch {
        // A renamed file, missing permission or interrupted removal is not success.
      }
    }
    return removed
  }

  // Use the app's revision protocol. Keep recovery records and consent local.
  // Keep crypto, permission requests and folder I/O outside IDB transactions.
  function access(db, mode, visit) {
    return new Promise((resolve, reject) => {
      check(db?.name === 'jla-study' && db.version === 1, 'Open the study profile first.')
      const tx = db.transaction(['state', 'practice'], mode, {durability: 'strict'})
      const state = tx.objectStore('state')
      const practice = tx.objectStore('practice')
      const local = state.get('local')
      const events = practice.getAll()
      let result, error
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(error || tx.error || new HandoffError('Local update interrupted. Retry the transfer.'))
      function complete(archive) {
        try { result = visit(local.result, events.result, state, practice, archive) }
        catch (e) { error = e; tx.abort() }
      }
      events.onsuccess = () => {
        const profile = local.result?.handoffProfile
        if (mode !== 'readonly' || typeof profile !== 'string') return complete()
        // A confirmed backup restore can switch profiles and a later rollback
        // can switch back. Never overwrite another profile's alternatives.
        const archive = state.get(['handoff.variants', profile])
        archive.onsuccess = () => {
          if (archive.result) return complete(archive.result)
          // The first archive format had a single, profile-tagged slot.
          const legacy = state.get('handoff.variants')
          legacy.onsuccess = () => complete(legacy.result)
        }
      }
    })
  }
  function snapshot(ctx, allowed) {
    check(allowed.length, 'Choose at least one progress category.')
    return access(ctx.db, 'readonly', (stored, log, state, practice, archive) => {
      check((stored?.revision ?? 0) === ctx.data.revision && json(log) === json(ctx.log), stale)
      const local = stored || structuredClone(ctx.data)
      const history = archive && local.handoffProfile === archive.profile ? archive.history : new Map()
      return {stored, local, log, rows: select(local, log, allowed), history}
    })
  }
  function transferred(k, e) {
    return k === 'practice' ? {...e, key: wordKey(e.word),
      // The original routine keeps a miss for scheduling. An explicit skip
      // cannot become a checked vocabulary answer when private text is stripped.
      ...(e.effort === 'Forgot' && e.ok === false ? {skipped:true} : {})} :
      {...e, reason: 'Transferred result', source: 'handoff', inputMode: '—'}
  }
  // Replace a group at its original position. Keep complete local records (including
  // local-only fields) in the same transaction, outside progress files and backups.
  function resolve(local, log, history, decisions, receive) {
    for (const k of ['attempts','practice']) {
      const selected = decisions.filter(d => d.k === k)
      if (!selected.length) continue
      const active = k === 'practice' ? log : local.course.events
      const existing = groups(k, active)
      const replacements = new Map()
      const positions = new Map(active.map((row,index) => [row,index]))
      const removed = new Set()
      for (const {id, current, variants, choice, saved} of selected) {
        const old = existing.get(id) || []
        const prior = history.get(id)
        const alternatives = alternativesFor(k, id, current, history).slice()
        const offsets = new Map(prior?.offsets)
        let chosen = old
        if (saved) {
          const i = alternatives.findIndex(rows => signature(k,rows) === signature(k,choice))
          check(i >= 0, stale)
          chosen = alternatives.splice(i, 1)[0]
        } else {
          for (const variant of variants) {
            const imported = variant.map(e => transferred(k, e))
            if (variant === choice) chosen = imported
            else alternatives.push(imported)
          }
        }
        if (chosen !== old && old.length) alternatives.push(old)
        check(chosen.length)
        history.set(id, {active:signature(k,chosen), rows:chosen, others:alternatives, offsets})
        if (!old.length) {
          for (const row of choice) receive[k].push(row)
        } else if (chosen !== old) {
          // Same-time contacts can be interleaved with other groups. Remember
          // the spacing relative to the first row, even across older inserts.
          const first = positions.get(old[0])
          const slots = old.map(row => positions.get(row) - first)
          if (slots.length > 1) offsets.set(old, slots)
          const restore = offsets.get(chosen)
          offsets.delete(chosen)
          for (const row of old) removed.add(row)
          chosen.forEach((row,i) => {
            const index = Math.min(active.length, first + (restore?.[i] ?? slots[Math.min(i,slots.length-1)]))
            if (!replacements.has(index)) replacements.set(index, [])
            replacements.get(index).push(row)
          })
        }
      }
      if (replacements.size) {
        const updated = []
        for (let i = 0; i <= active.length; i++) {
          for (const item of replacements.get(i) || []) updated.push(item)
          if (i < active.length && !removed.has(active[i])) updated.push(active[i])
        }
        if (k === 'practice') log = updated
        else local.course.events = updated
      }
    }
    return log
  }
  function merge(local, log, receive) {
    // A clock change can leave local contacts out of timestamp order. Keep
    // their recorded sequence intact, including the order used by trial reports.
    function insert(active, k) {
      const additions = receive[k].map(e => transferred(k, e)).sort((a,b) => a.at - b.at)
      const updated = []
      let i = 0
      for (const row of active) {
        while (i < additions.length && additions[i].at < row.at) updated.push(additions[i++])
        updated.push(row)
      }
      while (i < additions.length) updated.push(additions[i++])
      return updated
    }
    if (receive.attempts.length || receive.completed.length) {
      const course = local.course
      check(course, 'Open the course once on this device, then retry.')
      course.completed = course.completed.concat(receive.completed)
      if (receive.attempts.length) course.events = insert(course.events, 'attempts')
    }
    if (receive.practice.length) {
      log = insert(log, 'practice')
    }
    return log
  }
  function canApply(ctx) {
    return !ctx.data.run && !ctx.data.course?.session && !ctx.data.course?.assessment &&
      !document.querySelector('dialog[open]:not(#jla-handoff)') && !document.hidden
  }
  // Reflections refer to positions in the local histories. Merge keeps the
  // original row objects for retained actions, even when timestamps coincide.
  // A replacement has its own result and must never inherit the old note.
  function reindexResearch(research, original, merged, course) {
    if (!research || original === merged) return
    const actions = research.actions?.filter(a => !!a.course === course && !a.orphaned) || []
    if (actions.length) {
      const positions = new Map()
      merged.forEach((row, index) => positions.set(row, index))
      for (const action of actions) {
        const index = positions.get(original[action.index])
        if (index === undefined) action.orphaned = true
        else action.index = index
      }
    }
    // Imported activity is historical. Only future local study can trigger capture.
    const cursor = course ? 'courseIndex' : 'batchEnd'
    if (research.enabled === true || research[cursor] != null) research[cursor] = merged.length
  }
  async function apply(ctx, source, receive, decisions = []) {
    const {data, db} = ctx
    check(canApply(ctx), 'Finish the active lesson and close other panels before adding progress.')
    const revision = source.local.revision
    check(Number.isSafeInteger(revision + 1) && data.revision === revision, stale)
    const local = structuredClone(source.local)
    // An initialized but as yet unsaved course is possible on a fresh installation.
    const courseChanged = receive.attempts.length || receive.completed.length || decisions.some(d => d.k === 'attempts')
    const practiceChanged = receive.practice.length || decisions.some(d => d.k === 'practice')
    if (courseChanged) {
      check(data.course, 'Open the course once on this device, then retry.')
      if (!local.course) {
        check(!data.course.events.length && !data.course.completed.length, stale)
        local.course = structuredClone(data.course)
      }
    }
    const beforeCourse = c => json([c?.events, c?.completed])
    const baseline = courseChanged && beforeCourse(local.course)
    const previousEvents = local.course?.events
    const history = new Map(source.history)
    if (decisions.length) local.handoffProfile ??= encode(random(18))
    const additions = structuredClone(receive)
    const resolved = resolve(local, source.log, history, decisions, additions)
    const next = merge(local, resolved, additions)
    reindexResearch(local.research, previousEvents, local.course?.events, true)
    reindexResearch(local.research, source.log, next, false)
    const refresh = practiceChanged && typeof practiceIndex === 'function' &&
      typeof historyIndex !== 'undefined' && typeof log !== 'undefined' && ctx.log === log
    const index = refresh && practiceIndex(next)
    local.revision++
    const app = document.getElementById('app')
    const wasInert = app?.inert
    if (app) app.inert = true
    try {
      await access(db, 'readwrite', (current, events, state, practice) => {
        check(canApply(ctx) && data.revision === revision && json(current) === json(source.stored) &&
          json(events) === json(source.log) && json(ctx.log) === json(events) &&
          json(data.research) === json(source.local.research) &&
          (!practiceChanged || json(data.sessions) === json(local.sessions)) &&
          (!courseChanged || baseline === beforeCourse(data.course)), stale)
        if (decisions.length) state.put({profile:local.handoffProfile, history}, ['handoff.variants',local.handoffProfile])
        if (practiceChanged) {
          // The app reads contacts in primary key order. Rebuild only for
          // insertions or replacements, atomically with the alternatives.
          const append = source.log.every((row, i) => row === next[i])
          if (!append) practice.clear()
          for (let i = append ? events.length : 0; i < next.length; i++) practice.add(next[i])
        }
        state.put(local, 'local')
      })
      check(data.revision === revision, 'Progress committed. Reload before continuing.')
      data.revision = local.revision
      if (local.research && (previousEvents !== local.course?.events || source.log !== next))
        data.research = local.research
      if (decisions.length) data.handoffProfile = local.handoffProfile
      if (courseChanged) {
        data.course.completed = local.course.completed
        data.course.events = local.course.events
      }
      if (practiceChanged) {
        ctx.log.length = 0
        for (const e of next) ctx.log.push(e)
        // index.html keeps these two derived values in global lexical bindings.
        if (refresh) { historyIndex = index; records = index.records }
      }
    } finally { if (app) app.inert = wasInert }
  }

  let session, timer, running, toastTimer, lastNotice
  const modal = () => document.getElementById('jla-handoff')
  function describe(error) {
    if (error instanceof HandoffError) return error.message
    if (error.name === 'AbortError') return 'Operation canceled or interrupted. Check the folder before retrying.'
    if (error.name === 'QuotaExceededError') return 'Storage full. Free space and retry.'
    if (error.name === 'NotAllowedError') return 'Folder access denied. Reconnect or use a file.'
    return 'Transfer failed. Check storage, permissions and the encrypted file. Manual transfer is available.'
  }
  function notify(message, error = false) {
    if (session) session.status = message
    const panel = modal()
    if (panel) {
      panel.querySelector('[role=status]').textContent = error ? '' : message
      panel.querySelector('[role=alert]').textContent = error ? message : ''
      return
    }
    if (message === lastNotice) return
    lastNotice = message
    let toast = document.getElementById('jla-handoff-status')
    if (!toast) {
      toast = document.createElement('div')
      toast.id = 'jla-handoff-status'
      toast.setAttribute('role', 'status')
      toast.style.cssText = 'position:fixed;z-index:1000;bottom:12px;left:50%;transform:translateX(-50%);width:min(92vw,490px);background:var(--ink);color:white;padding:12px 18px;border-radius:12px;pointer-events:none'
      document.body.append(toast)
    }
    toast.textContent = 'Handoff · ' + message
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.remove(); lastNotice = null }, 7000)
  }
  function summary(added, conflicts) {
    return added + ' added here.' + (conflicts ? ' ' + conflicts +
      (conflicts === 1 ? ' conflict' : ' conflicts') + ' kept separate. Local versions and source files preserved.' : '')
  }
  function trialNotice(n) {
    return n ? ' ' + n + ' word practice groups skipped to protect local experiments.' : ''
  }
  async function exchange(active) {
    const {ctx, allowed, folder, key} = active
    check(await folder.queryPermission({mode: 'readwrite'}) === 'granted',
      'Folder access expired. Stop and reconnect, or use a file.')
    const {packets, size} = await scan(folder, key)
    const source = await snapshot(ctx, allowed)
    const {send, receive, conflicts, protectedCount} = compare(source.rows, packets, source)
    const sent = count(send), incoming = count(receive)
    if (sent) {
      const file = await seal(send, key)
      check(size + file.length <= limit * 4, large)
      active.writes.push(await publish(folder, file))
    }
    if (!active.receive) {
      return (sent ? sent + ' saved to folder. ' : 'Folder checked. ') +
        'Automatic additions off. ' + incoming + ' available for manual review. ' + conflicts + ' conflicts skipped.' + trialNotice(protectedCount)
    }
    const waiting = incoming && (!canApply(ctx) ||
      (!ctx.data.course && (receive.attempts.length || receive.completed.length)))
    if (incoming && !waiting) await apply(ctx, source, receive)
    return (sent ? sent + ' saved to folder. ' : 'Folder checked. ') +
      summary(waiting ? 0 : incoming, conflicts) + trialNotice(protectedCount) +
      (waiting ? ' ' + incoming + ' waiting. Open the course and finish active lessons to receive.' : '')
  }
  function run(active, explicit) {
    if (running) return running
    running = exchange(active).then(message => {
      if (explicit || modal() || message !== 'Folder checked. 0 added here.' || active.problem) notify(message)
      else active.status = message
      active.problem = false
    }).catch(error => {
      const message = describe(error)
      if (explicit || active.status !== message) notify(message, true)
      active.problem = true
    }).finally(() => { running = null })
    return running
  }
  // Called after the app's save transaction commits. Never reject or delay a save.
  function checkpoint(ctx) {
    if (!session || session.ctx.db !== ctx.db || timer) return
    timer = setTimeout(() => {
      timer = null
      if (!session || document.hidden || modal()) return
      if (running) return checkpoint(ctx)
      run(session, false)
    }, 900)
  }
  function resume() {
    if (session && !document.hidden) checkpoint(session.ctx)
  }
  function stop() {
    clearTimeout(timer)
    timer = null
    clearInterval(session?.poll)
    document.removeEventListener('visibilitychange', resume)
    session = null
  }

  function open(ctx) {
    if (modal()) return
    const dialog = document.createElement('dialog')
    dialog.id = 'jla-handoff'
    dialog.setAttribute('aria-labelledby', 'hf-title')
    const supported = typeof window.showDirectoryPicker === 'function'
    const button = (id, title, style = 'secondary') =>
      '<button type="button" data-hf="' + id + '" class="' + style + '">' + title + '</button>'
    dialog.innerHTML = `
      <style>
        #jla-handoff{width:min(95vw,590px);max-height:92vh;padding:0;border:0;border-radius:18px;
          background:var(--paper);color:var(--ink);overscroll-behavior:contain}
        #jla-handoff::backdrop{background:#102e2dcc}
        #jla-handoff [hidden]{display:none!important}
        #jla-handoff .hf-head{position:sticky;top:0;z-index:1;background:var(--pale);padding:10px 5%}
        #jla-handoff h2{font-size:clamp(21px,5vw,27px);margin:0}
        #jla-handoff h3,#jla-handoff legend{font:23px Georgia,serif;margin:0 0 8px;padding:0}
        #jla-handoff .hf-main{padding:18px 5%}
        #jla-handoff fieldset{min-width:0;margin:0;padding:0;border:none}
        #jla-handoff .actions{margin:10px 0;gap:8px}
        #jla-handoff .card{margin:18px 0;padding:16px}
        #jla-handoff #hf-result{overflow-wrap:anywhere}
        #jla-handoff .hf-choice{margin:14px 0}
        #jla-handoff .hf-choice legend{font-family:inherit;font-size:16px;font-weight:600}
        #jla-handoff .hf-choice pre{font-size:13px;white-space:pre-wrap;margin:5px 0}
        #jla-handoff .hf-choice select{width:100%;min-height:44px;font:inherit}
        #jla-handoff input[type=checkbox]{accent-color:var(--ink);width:20px;height:20px;flex:none}
        #jla-handoff input:not([type=checkbox]),#jla-handoff textarea{font:16px monospace;color:inherit;display:block;
          width:100%;min-width:0;border-radius:8px;border:1px solid #a9bcb3;background:white;margin:6px 0;padding:10px}
        #jla-handoff input[type=file]{font-family:inherit;font-size:14px;padding:5px}
        #jla-handoff input::file-selector-button{min-height:44px}
        #jla-handoff summary{cursor:pointer;padding:12px 0}
        #jla-handoff a{border-radius:9px;display:inline-block}
        #jla-handoff [role]:empty{display:none}
        #jla-handoff [role]{margin:4px 0 12px;overflow-wrap:anywhere}
        #jla-handoff button:disabled{opacity:.55;cursor:default}
      </style>
      <div class="line hf-head"><h2 id="hf-title">Device handoff</h2>${button('close','Close','')}</div>
      <div class="hf-main">
        <p role="alert" class="bad" tabindex="-1"></p><p role="status" class="good" tabindex="-1"></p>
        <section id="hf-active" hidden>
          <div class="kicker">Automatic · this tab</div><h3>Shared folder</h3>
          <p></p><div class="actions">${button('check','Check now','primary')}${button('folder','Review folder')}${button('stop','Stop sharing')}</div>
          <small>Close this panel to resume checks. Stop to change categories or remove files written during this connection.
          Closing this panel keeps sharing on. Reloading or closing the tab stops sharing and leaves files in place.</small>
        </section>
        <fieldset id="hf-setup">
          <legend>Choose what travels</legend>
          <p>Only selected categories can leave or enter this device. New records are added.
          Review conflicting results to choose which version counts. Deleted progress can return from older files.</p>
          ${names.map(k => `<label class="choice"><input type="checkbox" value="${k}" autocomplete="off">
            <span><strong>${categories[k][0]}</strong><small>${categories[k][1]}</small></span></label>`).join('')}
          <small>Answers, recordings, transcripts, paused lessons, lists, research consent and backups stay here.
          Use Backup &amp; restore separately for a full profile.</small>
          <section class="card">
            <h3>Pair privately</h3>
            <p>Create one key on the first device. Keep it safe and enter the same key on the other.
            Anyone with it can read and add progress. Never store it with the files. Lost keys cannot be recovered.</p>
            <div class="actions">${button('generate','Create key')}</div>
            <label>Pairing key<input id="hf-key" type="password" spellcheck="false" autocomplete="off"
              autocapitalize="off" autocorrect="off" maxlength="64"></label>
            ${button('show','Show key','')}
            <small>AES-GCM encryption · key forgotten when you close this panel. An active folder keeps its key in memory until stopped.</small>
          </section>
          ${supported ? `<h3>Automatic folder</h3>
            <p>Choose a dedicated folder that you already sync between your devices. Use the same categories
            and key on both. Share after saves and every 45 seconds while visible. Keep this tab open.
            The app sends nothing over the network.</p>
            <label class="choice"><input type="checkbox" id="hf-receive" autocomplete="off">
              <span>Automatically add progress from this folder for this connection.
              <small>This can restore deleted records from older files. Leave off to review files manually.</small></span></label>
            <div class="actions">${button('start','Choose folder &amp; start','primary')}</div>
            <small>Folder writes confirm a local copy only. Your sync tool handles delivery. File sizes and times remain visible.</small><hr>` :
            `<p class="note">Folder access is unavailable in this browser. Move an encrypted file or its text yourself.</p>`}
          <h3>One-time transfer</h3>
          <p>On the first device, prepare a file and move it privately. On the other, choose the file
            or paste its encrypted text, then review the additions.</p>
          <div class="actions">${button('export','Prepare encrypted file',supported?'secondary':'primary')}</div>
          <label>Review a file<input type="file" accept=".jla,.txt,application/octet-stream,text/plain"></label>
          <details><summary>Use encrypted text instead</summary>
            <label>Encrypted text<textarea rows="3" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></label>
            <div class="actions">${button('paste','Review text')}</div>
          </details>
        </fieldset>
        <div class="actions">${button('history','Review saved alternatives')}</div>
        <section id="hf-result" class="card" hidden></section>
      </div>`
    const find = selector => dialog.querySelector(selector)
    const action = name => find('[data-hf="' + name + '"]')
    const setup = find('#hf-setup'), active = find('#hf-active'), result = find('#hf-result')
    const input = find('#hf-key'), file = find('input[type=file]')
    let busy = false, url, preview
    function reset() {
      if (url) URL.revokeObjectURL(url)
      url = preview = null
      result.hidden = true
      result.replaceChildren()
    }
    function display() {
      reset()
      setup.hidden = !!session
      active.hidden = !session
      input.value = ''
      input.type = 'password'
      action('show').textContent = 'Show key'
      find('textarea').value = ''
      for (const box of setup.querySelectorAll('input[type=checkbox]')) box.checked = false
      if (session) {
        find('#hf-active p').textContent = session.folder.name + ' · ' + session.allowed.map(k => categories[k][0]).join(' · ') +
          (session.receive ? ' · Send and receive' : ' · Send only')
        if (session.status) notify(session.status, session.problem)
      }
    }
    function selected() {
      const allowed = names.filter(name => setup.querySelector('input[value="' + name + '"]').checked)
      check(allowed.length, 'Choose at least one progress category.')
      return allowed
    }
    function options() {
      const allowed = selected()
      available()
      const code = input.value.trim()
      check(/^[\w-]{43}$/.test(code), 'Create a pairing key or enter the key from your other device.')
      return {allowed, code}
    }
    function show(html) {
      result.innerHTML = html
      result.hidden = false
      const heading = find('#hf-result h3')
      heading.tabIndex = -1
      heading.focus()
    }
    async function review(allowed, packets, savedOnly = false) {
      const source = await snapshot(ctx, allowed)
      const {receive, choices, protectedCount} = compare(source.rows, packets, source)
      if (savedOnly) {
        const trials = trialWords(source.local)
        for (const k of allowed) {
          for (const [id, current] of groups(k, source.rows[k])) {
            const alternatives = alternativesFor(k, id, current, source.history)
            if (!alternatives.length) continue
            if (k === 'practice' && trials.has(wordKey(current[0].word))) continue
            choices.push({k, id, current, variants:alternatives, saved:true})
          }
        }
      }
      preview = {source, receive, choices}
      show(`<h3>${savedOnly ? 'Saved alternatives' : 'Review additions'}</h3><p>${allowed.map(k => categories[k][0] + ' · ' + receive[k].length).join('<br>')}</p>
        <p>${choices.length} conflicts. ${trialNotice(protectedCount)}</p>
        ${choices.length ? '<p>Choose which results count here. Applying a choice saves the other versions on this device. Review saved alternatives to switch back. Active results can travel during sharing.</p>' : ''}
        <div id="hf-choices"></div>
        <div class="actions">${count(receive) || choices.length ? button('add',choices.length ? 'Apply choices and additions' : 'Add progress','primary') : 'Nothing to add.'}
        ${button('cancel','Dismiss')}</div>`)
      for (const group of choices) {
        const {k,current,variants,saved} = group
        const first = variants[0][0]
        const box = document.createElement('fieldset')
        box.className = 'hf-choice'
        const title = document.createElement('legend')
        title.textContent = categories[k][0] + ' · ' + (first.key || first.word.join(' / ')) + ' · ' + new Date(first.at).toLocaleString()
        const label = document.createElement('label')
        label.textContent = 'Use for progress'
        const menu = document.createElement('select')
        menu.add(new Option('Decide later', ''))
        label.append(menu)
        box.append(title)
        function version(rows, text, value) {
          menu.add(new Option(text, value))
          const view = document.createElement('details')
          const heading = document.createElement('summary')
          const detail = document.createElement('pre')
          const projected = rows.map(e => project(k,e,false))
          heading.textContent = text + ' · ' + projected.map(e => e.verdict ?? (e.ok == null ? e.kind : e.ok ? 'correct' : 'incorrect')).join(', ')
          detail.textContent = projected.map(e => Object.entries(e).map(([field,v]) => field + ' = ' + json(v)).join('\n')).join('\n\n')
          view.append(heading,detail)
          box.append(view)
        }
        if (current) version(current, 'This device', 'here')
        variants.forEach((rows,i) => version(rows, (saved ? 'Saved ' : 'Incoming ') + (i + 1), String(i)))
        box.append(label)
        find('#hf-choices').append(box)
      }
    }
    async function reviewFile(read) {
      const {allowed, code} = options()
      const rows = await unseal(await read(), await importKey(code))
      await review(allowed, [rows])
    }
    const actions = {
      generate() {
        available()
        if (input.value && !window.confirm('Replace the key in this panel? Save the current key separately first.')) return
        input.value = encode(random(32))
        input.type = 'text'
        action('show').textContent = 'Hide key'
        return 'Key created. Keep a private copy before closing this panel or starting automatic transfer.'
      },
      start: async () => {
        const {allowed, code} = options()
        const folder = await window.showDirectoryPicker({mode: 'readwrite'})
        const key = await importKey(code)
        session = {ctx, allowed, folder, key, receive:find('#hf-receive').checked, writes:[],
          poll: setInterval(resume, 45000)}
        document.addEventListener('visibilitychange', resume)
        display()
        await run(session, true)
      },
      check: () => run(session, true),
      async folder() {
        const {packets} = await scan(session.folder, session.key)
        await review(session.allowed, packets)
      },
      history: () => review(session?.allowed || selected(), [], true),
      async stop() {
        const {folder, writes} = session
        stop()
        display()
        const message = 'Automatic transfer stopped. '
        if (!writes.length) return message + 'No verified files were written in this connection. Existing files kept.'
        if (!window.confirm('Remove up to ' + writes.length + ' encrypted files written during this connection? ' +
            'This affects all categories shared in those files. Your sync provider may propagate deletions. ' +
            'Other copies can remain. Cancel to keep the files. Local study history stays on this device.')) {
          return message + 'Files kept in the folder.'
        }
        const removed = await removeOwnCopies(folder, writes)
        return message + removed + ' of ' + writes.length + ' files removed from this folder. ' +
          (removed < writes.length ? 'Some files changed or could not be removed. Check the folder. ' : '') +
          'Other devices and backups may retain copies.'
      },
      export: async () => {
        const {allowed, code} = options()
        const {rows} = await snapshot(ctx, allowed)
        check(count(rows), 'No saved progress in these categories yet.')
        const text = await seal(rows, await importKey(code))
        show(`<h3>Encrypted copy ready</h3><p>${count(rows)} records. Save the file or select the complete text and copy it privately.</p>
          <div class="actions"><a class="primary">Download file</a>${button('select','Select text')}</div>
          <label>Encrypted text<textarea rows="3" readonly spellcheck="false"></textarea></label>`)
        find('#hf-result textarea').value = text
        url = URL.createObjectURL(new Blob([text], {type:'application/octet-stream'}))
        const link = find('#hf-result a')
        link.href = url
        link.download = filename()
      },
      paste: () => reviewFile(() => find('textarea').value.trim()),
      add: async () => {
        const {source, receive, choices} = preview
        const decisions = []
        result.querySelectorAll('select').forEach((menu,i) => {
          const group = choices[i]
          if (!menu.value || (group.saved && menu.value === 'here')) return
          const choice = menu.value === 'here' ? null : group.variants[Number(menu.value)]
          decisions.push({...group, choice})
        })
        if (!count(receive) && !decisions.length) return 'No changes selected.'
        await apply(ctx, source, receive, decisions)
        reset()
        return summary(count(receive), choices.length - decisions.length) +
          (decisions.length ? ' Choices saved here · ' + decisions.length + '.' : '')
      },
      cancel: reset
    }
    async function perform(name, task) {
      if (busy) return
      busy = true
      action('close').disabled = true
      setup.disabled = true
      if (name !== 'add') reset()
      notify('Working locally…')
      try {
        const message = await task()
        if (message) notify(message)
        else if (!session) notify('')
      } catch (e) {
        notify(describe(e), true)
      } finally {
        setup.disabled = false
        action('close').disabled = busy = false
        if (!result.hidden) find('#hf-result h3').focus()
        else if (find('[role=alert]').textContent) find('[role=alert]').focus()
        else if (find('[role=status]').textContent) find('[role=status]').focus()
        else action('close').focus()
      }
    }
    dialog.addEventListener('click', e => {
      const name = e.target.closest('button')?.dataset.hf
      if (!name || busy) return
      if (name === 'close') return dialog.close()
      if (name === 'show') {
        input.type = input.type === 'password' ? 'text' : 'password'
        action('show').textContent = input.type === 'password' ? 'Show key' : 'Hide key'
        input.focus()
        if (input.type === 'text') input.select()
        return
      }
      if (name === 'select') {
        const text = find('#hf-result textarea')
        text.focus()
        text.select()
        return
      }
      perform(name, actions[name])
    })
    setup.addEventListener('input', () => { reset(); notify('') })
    file.addEventListener('change', () => {
      const item = file.files[0]
      file.value = ''
      if (item) perform('file', () => reviewFile(() => readFile(item)))
    })
    dialog.addEventListener('cancel', e => { if (busy) e.preventDefault() })
    dialog.addEventListener('close', () => {
      reset()
      input.value = ''
      dialog.remove()
      resume()
    }, {once:true})
    document.body.append(dialog)
    display()
    dialog.showModal()
    if (running) perform('wait', () => running)
  }
  window.Handoff = Object.freeze({open, checkpoint})
})()

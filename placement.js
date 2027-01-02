// Placement is advisory. Only adjust changes the active queue.
;(() => {
  'use strict'
  const esc = escapeText
  const labels = {
    'kana reading':'Kana reading', 'kana spelling':'Kana spelling',
    reading:'Reading', listening:'Listening', writing:'Writing',
    grammar:'Grammar choices', practice:'Application choices'
  }
  const label = skill => Object.hasOwn(labels,skill) ? labels[skill] : skill
  const levels = {unknown:'Unsure', new:'New learner', some:'Returning', upper:'Experienced'}
  const goals = {
    kana:['kana reading','kana spelling'], reading:['reading','kana reading'],
    writing:['writing','kana spelling'], listening:['listening'], grammar:['grammar'],
    practice:['practice','grammar'], words:['reading','listening']
  }
  const choices = skill => ['grammar','practice'].includes(skill)
  // The course uses /reading for the transcript and /recognition for kana
  // choices. These expose the base prompt without proving the intended skill.
  const original = key => key?.replace(/\/(?:alternate|reading|recognition)$/,'')

  function eligible(q,settings) {
    if (!q.key || !q.unit || !q.skill || q.skill === 'speaking' || q.free || q.assisted ||
        /^Delayed/i.test(q.prompt) || q.choices && !choices(q.skill)) return false
    if (q.skill !== 'listening') return true
    if (!q.audio) return false
    if (settings.listen !== 'recorded' && settings.source !== 'clips') return true
    return typeof nativeReadings !== 'undefined' && nativeReadings.has(q.audio)
  }

  function independent(e,q,settings) {
    if (!q || e.key !== q.key || e.skill !== q.skill || e.unit !== q.unit ||
        !eligible(q,settings) || e.verified !== true || !['correct','incorrect'].includes(e.verdict) ||
        e.assisted || e.hinted || e.selfChecked || e.selfRated || e.readInstead ||
        e.skipped || e.unverified || e.choice && !choices(q.skill)) return false
    if (e.skill !== 'listening') return true
    return e.plays > 0 && e.source && !['text','transcript','error'].includes(e.source) &&
      (settings.listen !== 'recorded' && settings.source !== 'clips' || e.source === 'recording')
  }

  // Preserve the order of the course bank within each skill. Prefer an
  // unseen question even when an earlier question in its section was tried.
  function sections(course,questions) {
    const settings = course.settings || {}
    const seen = new Set((course.events || []).map(e => original(e.key)))
    const groups = new Map()
    for (const q of questions) {
      if (!eligible(q,settings)) continue
      if (!groups.has(q.skill)) groups.set(q.skill,new Map())
      const byUnit = groups.get(q.skill)
      if (!byUnit.has(q.unit) || seen.has(byUnit.get(q.unit).key) && !seen.has(q.key))
        byUnit.set(q.unit,q)
    }
    return groups
  }

  function recent(course,questions) {
    const bank = new Map(questions.map(q => [q.key,q]))
    const history = new Map()
    // A transfer can append an older attempt after a newer local one.
    const newest = (course.events || []).slice().reverse().sort((a,b) => b.at-a.at)
    for (const e of newest) {
      if (!independent(e,bank.get(e.key),course.settings || {})) continue
      if (!history.has(e.skill)) history.set(e.skill,[])
      const rows = history.get(e.skill)
      if (rows.length < 5 && !rows.some(row => row.key === e.key)) rows.push(e)
    }
    return history
  }

  function levelOf(course) {
    return [course.level,course.guidance?.level].find(v => ['new','some','upper'].includes(v)) || 'unknown'
  }

  function panel(data,questions) {
    const course = data.course || {}
    const guidance = course.guidance || {}
    const available = sections(course,questions)
    const history = recent(course,questions)
    const level = levelOf(course)
    const basics = level === 'upper' ? ['reading','listening','practice'] :
      level === 'some' ? ['reading','listening','grammar'] : ['kana reading','listening']
    if (course.settings?.typing) basics.push('kana spelling')
    if (course.settings?.writing) basics.push('writing')
    const focus = Object.hasOwn(goals,guidance.goal) ? goals[guidance.goal] : []
    const gaps = [...history].filter(([,rows]) => rows.some(e => e.verdict === 'incorrect')).map(([id]) => id)
    const suggested = [...new Set([...focus,...gaps,...basics,...available.keys()])]
      .filter(id => available.has(id) && guidance.targets?.[id] !== 'optional').slice(0,3)
    const reasons = suggested.map(id => {
      const rows = history.get(id) || []
      const right = rows.filter(e => e.verdict === 'correct').length
      const why = focus.includes(id) ? 'your goal' : gaps.includes(id) ? 'recent miss' :
        basics.includes(id) ? levels[level] : 'course order'
      const score = rows.length ? right+' of '+rows.length+' recent checks correct' : 'no recent checks'
      return `<li><b>${esc(label(id))}</b> · ${why} · ${score}</li>`
    })
    return `<section class="card section"><h2>Suggested skills</h2>
      ${reasons.length ? '<ul>'+reasons.join('')+'</ul>' : '<p>Choose any available skill below.</p>'}
      <p>Quick checks start from your rating and recent answers. A correct answer can move you ahead. After a miss, try a different prompt nearby to narrow down the gap.</p>
      <small>Up to three prompts per skill. A fresh check uses a prompt with no earlier attempt on this profile. Speaking is for practice.</small></section>`
  }

  function queue(data,pool,mode) {
    const course = data.course || {}
    const groups = sections(course,pool)
    if (mode === 'full') {
      // Keep section order across skills, even if a later prompt is fresher.
      const selected = new Set([...groups.values()].flatMap(group => [...group.values()]))
      return pool.filter(q => selected.has(q))
    }
    const history = recent(course,pool)
    const seen = new Set((course.events || []).map(e => original(e.key)))
    const start = {unknown:0,new:0,some:0.4,upper:0.7}[levelOf(course)]
    const queue = []
    for (const [skill,group] of groups) {
      const items = [...group.values()]
      let index = Math.floor(items.length*start)
      const rows = history.get(skill) || []
      if (rows.length) {
        const last = items.findIndex(q => q.unit === rows[0].unit)
        const step = rows[0].verdict === 'incorrect' ? -1 : 1
        index = Math.max(0,Math.min(items.length-1,last+step))
      }
      const fresh = items.slice(index).find(q => !seen.has(q.key)) ||
        items.slice(0,index).reverse().find(q => !seen.has(q.key))
      queue.push({...(fresh || items[index]),placement:'short'})
    }
    return queue
  }

  function adjust(data,run,event,questions) {
    const current = run.queue[run.pos]
    const course = data.course || {}
    if (run.kind !== 'Placement' || current?.placement !== 'short' || current.diagnostic ||
        !independent(event,current,course.settings || {})) return
    const same = run.queue.filter(q => q.skill === current.skill)
    if (same.length >= 3 || run.queue.slice(run.pos+1).some(q => q.skill === current.skill)) return
    const group = sections(course,questions.filter(q => q.skill === current.skill))
    const items = [...(group.get(current.skill)?.values() || [])]
    const index = items.findIndex(q => q.unit === current.unit)
    if (index < 0) return
    const seen = new Set((course.events || []).map(e => original(e.key)))
    for (const q of run.queue) seen.add(q.key)
    const diagnostic = event.verdict === 'incorrect'
    // The first section may have just one prompt for the skill. In that
    // case use the nearest remaining section as a contrast after a miss.
    const later = items.slice(index+1)
    const candidates = diagnostic ? [...items.slice(0,index+1).reverse(),...later] : later
    const next = candidates.find(q => !seen.has(q.key))
    if (next) run.queue.splice(run.pos+1,0,{...next,placement:'short',diagnostic})
  }

  // A saved summary contains events, not the original queue. Rejoin it to
  // the bank and the first contact with each key, including alternate modes.
  function result(data,run,units) {
    if (run.kind !== 'Placement' || !run.results.length) return ''
    const course = data.course || {}
    const settings = course.settings || {}
    const bank = new Map()
    for (const row of units) {
      row.unit.questions.forEach((q,i) => {
        const key = row.key+'/'+i
        bank.set(key,{...q,key,unit:row.key,row})
      })
    }
    const first = new Map()
    for (const e of course.events || []) {
      const key = original(e.key)
      if (!first.has(key) || e.at < first.get(key).at) first.set(key,e)
    }
    const groups = new Map()
    const seen = new Set()
    for (const e of run.results) {
      const key = original(e.key)
      const q = bank.get(key)
      if (!q || q.unit !== e.unit || q.skill === 'speaking') continue
      if (!groups.has(q.skill)) groups.set(q.skill,[])
      const prior = first.get(key)
      const fresh = !seen.has(key) && (!prior || prior === e ||
        prior.key === e.key && e.at != null && prior.at === e.at && prior.kind === 'Placement')
      const checked = independent(e,q,settings)
      groups.get(q.skill).push({q,checked,fresh,right:checked && e.verdict === 'correct'})
      seen.add(key)
    }
    if (!groups.size) return ''
    const suggestions = []
    for (const [skill,rows] of groups) {
      const checked = rows.filter(row => row.checked)
      const fresh = checked.filter(row => row.fresh)
      const right = checked.filter(row => row.right)
      const miss = checked.find(row => !row.right)
      const open = rows.find(row => !row.checked)
      const testOut = !miss && !open && fresh.length >= 2
      const anchor = (miss || open || fresh.at(-1) || rows.at(-1)).q
      const next = !miss && !open && !testOut && [...bank.values()].find(q =>
        q.skill === skill && !seen.has(q.key) && !first.has(q.key) && eligible(q,settings))
      const {i,n,unit,pack} = (next || anchor).row
      const action = miss ? 'Review' : testOut ? 'Try test out' : 'Practise'
      const reason = miss ? 'Revisit the first missed section.' :
        open ? 'This section needs an independent answer.' :
        testOut ? 'Confirm this section with the separate test in the lesson.' :
        next ? 'Try a fresh prompt in this section.' : 'Practise here and check again after a delay.'
      const evidence = checked.length ? right.length+' of '+checked.length+' correct' : 'No independent score'
      suggestions.push(`<article class="trace"><h3>${esc(label(skill))}</h3>
        <p>${evidence} · ${fresh.filter(row => row.right).length} of ${fresh.length} fresh checks correct · ${checked.length-fresh.length} repeated · ${rows.length-checked.length} ungraded</p>
        <p>${reason}</p><div class="actions"><button type="button" class="secondary" data-path="unit/${i}/${n}">${action} · ${esc(pack.title)} · ${esc(unit.title)}</button></div></article>`)
    }
    return `<section class="card section"><h2>Your next steps</h2>
      <p>Try a section’s test out after two fresh successes and no missed or ungraded answers in that skill. Open the section and choose “Test out” to confirm.</p>
      <small>Fresh means the first attempt at a prompt. Grammar and application checks measure choices. Skips, help, transcripts and recognition substitutes stay ungraded here.</small>
      ${suggestions.join('')}</section>`
  }

  window.Placement = {panel,queue,result,adjust}
})()

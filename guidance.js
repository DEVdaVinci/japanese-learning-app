// Advisory course path. Each recommendation is rebuilt from the local profile.
;(() => {
  'use strict'
  const esc = escapeText
  const skills = {
    'kana reading':'Kana reading', 'kana spelling':'Kana spelling',
    reading:'Reading', writing:'Writing', listening:'Listening',
    grammar:'Grammar choices', practice:'Application choices'
  }
  const goals = {book:'Course order', kana:'Read kana', reading:'Read Japanese',
    listening:'Understand speech', writing:'Write Japanese', grammar:'Use grammar',
    practice:'Apply patterns', words:'Build lesson vocabulary'}
  const levels = {unknown:'Follow my course', new:'New learner', some:'Returning', upper:'Experienced'}
  const rules = {optional:'Optional', sample:'One correct', full:'All prompts', retain:'All + delayed review'}
  const wordSkills = {reading:'Reading', listening:'Listening', production:'Unaided production', context:'Use in context'}
  const prepOptions = {default:'Use my usual setting', first:'Words first', section:'Section only'}
  const benefit = {
    'kana reading':'Reading these characters will help you decode new words.',
    'kana spelling':'Write the sounds from memory to practise choosing the right characters.',
    reading:'Practise getting the meaning from written Japanese.',
    writing:'Produce the Japanese yourself to practise recall.',
    listening:'Listen before reading to practise recognising the sounds.',
    grammar:'Compare the choices to see how the pattern changes the meaning.',
    practice:'Choose a pattern that fits the situation.'
  }
  const choose = (items, value, fallback) => Object.hasOwn(items,value) ? value : fallback
  const link = (path, label, style='secondary') =>
    `<button type="button" class="${style}" data-path="${path}">${esc(label)}</button>`
  const unitPath = row => 'unit/'+row.i+'/'+row.n

  function preferences(course) {
    const saved = course.guidance || {}
    const targets = {}
    for (const skill of Object.keys(skills)) {
      const optional = skill === 'kana spelling' && !course.settings?.typing
      targets[skill] = choose(rules, saved.targets?.[skill], optional ? 'optional' : 'sample')
    }
    return {
      goal:choose(goals,saved.goal,'book'),
      level:choose(levels,saved.level,choose(levels,course.level,'unknown')),
      words:choose(wordSkills,saved.words,'reading'),
      prep:saved.prep !== false,
      lessonPrep:saved.lessonPrep || {},
      targets
    }
  }

  // Use the original prompt identity. A transcript or a recognition substitute
  // has a different key and cannot repair a missed listening or spelling check.
  function courseEvidence(events, questions) {
    const prompts = new Map(questions.map(q => [q.key,q]))
    const seen = new Map()
    for (const e of events) {
      const q = prompts.get(e.key)
      if (!q || q.skill !== e.skill || q.unit !== e.unit || q.free || q.assisted ||
          e.verified !== true || !['correct','incorrect'].includes(e.verdict) ||
          e.assisted || e.selfChecked || e.selfRated || e.hinted || e.skipped ||
          e.readInstead || e.unverified || e.skill === 'speaking') continue
      if ((e.choice || q.choices) && !['grammar','practice'].includes(q.skill)) continue
      if (e.skill === 'listening' && (!e.source || ['text','transcript','error'].includes(e.source) || !(e.plays > 0))) continue
      if ((seen.get(e.key)?.at ?? 0) <= (e.at ?? 0)) seen.set(e.key,e)
    }
    return seen
  }

  function assess(group, seen, rule) {
    const checked = group.map(q => seen.get(q.key)).filter(Boolean)
    const right = checked.filter(e => e.verdict === 'correct').length
    const misses = checked.length - right
    const target = rule === 'sample' ? 1 : group.length
    const due = rule === 'retain' && checked.find(e => e.due && e.due <= Date.now())
    const review = checked.find(e => e.verdict === 'incorrect') || due
    const gap = rule !== 'optional' && (misses > 0 || right < target || due)
    return {right, misses, target, gap:!!gap, due:!!due, retryKey:review?.key, total:group.length,
      held:checked.filter(e => e.delayed && e.verdict === 'correct').length}
  }

  function path(units, course, prefs, questions, seen) {
    const byUnit = new Map()
    for (const q of questions) {
      if (!Object.hasOwn(skills,q.skill) || q.free || q.assisted || /^Delayed/i.test(q.prompt)) continue
      if (q.choices && !['grammar','practice'].includes(q.skill)) continue
      if (!byUnit.has(q.unit)) byUnit.set(q.unit,new Map())
      const groups = byUnit.get(q.unit)
      if (!groups.has(q.skill)) groups.set(q.skill,[])
      groups.get(q.skill).push(q)
    }
    const skipped = new Set(course.overrides)
    const completed = new Set(course.completed)
    const kanaFirst = course.settings?.order === 'kana' || prefs.goal === 'kana' || prefs.level === 'new'
    const order = kanaFirst ? [] : ['greetings','numbers','hira','lesson-1','kata']
    const rank = id => order.includes(id) ? order.indexOf(id) : order.length
    const rows = units.slice().sort((a,b) => rank(a.pack.id)-rank(b.pack.id)).map(row => {
      const scores = {}
      for (const [skill,group] of byUnit.get(row.key) || []) {
        scores[skill] = assess(group,seen,prefs.targets[skill])
      }
      const active = Object.keys(scores).filter(skill => prefs.targets[skill] !== 'optional')
      const gaps = active.filter(skill => scores[skill].gap)
      const open = !skipped.has(row.key) && (active.length ? gaps.length > 0 : !completed.has(row.key))
      return {...row,scores,gaps,open}
    })
    const pinned = rows.findIndex(row => row.key === course.start)
    const first = prefs.goal === 'kana' ? 'hira' :
      prefs.level === 'upper' ? 'advanced-1' : prefs.level === 'some' ? 'lesson-1' : ''
    const start = pinned >= 0 ? pinned : rows.findIndex(row => row.pack.id === first)
    return rows.slice(Math.max(0,start))
  }

  function kanaGap(readiness, rows, seen, targets) {
    for (const stat of readiness?.stats || []) {
      const group = stat.group.filter(q => targets[q.skill] && targets[q.skill] !== 'optional' && !q.choices)
      const last = group.map(q => seen.get(q.key)).filter(Boolean).sort((a,b) => b.at-a.at).slice(0,10)
      const right = last.filter(e => e.verdict === 'correct').length
      const candidates = new Set(rows.filter(row => row.open).map(row => row.key))
      const available = group.filter(q => candidates.has(q.unit))
      const q = available.find(q => seen.get(q.key)?.verdict === 'incorrect') ||
        available.find(q => !seen.has(q.key))
      if (q && (!stat.pass || last.length < 10)) {
        return {row:rows.find(r => r.key === q.unit), reason:`${stat.title} · ${right} of ${last.length} recent checks correct. Aim for ten different prompts before Lesson 3.`}
      }
    }
  }

  function recommend(rows, course, prefs, readiness, seen) {
    const open = rows.filter(row => row.open)
    const focus = row => prefs.goal === 'kana' ? ['hira','kata'].includes(row.pack.id) :
      prefs.goal === 'words' ? /^lesson-/.test(row.pack.id) : row.gaps.includes(prefs.goal)
    const needsReview = row => row.gaps.some(skill => row.scores[skill].misses || row.scores[skill].due)
    const candidate = open.find(row => focus(row) && needsReview(row)) || open.find(focus) ||
      open.find(needsReview) || open[0]
    if (!candidate) return {}
    // Stay within the chosen starting point. Work back through the ordered
    // lesson sequence before moving to a dependent section or scenario.
    const prior = open.slice(0,open.indexOf(candidate))
    const lesson = candidate.pack.id.match(/^(?:lesson|extension)-(\d+)$/)
    const prerequisite = prior.find(r => r.pack.id === candidate.pack.id ||
      (lesson && /^lesson-/.test(r.pack.id) && Number(r.pack.id.slice(7)) <= Number(lesson[1])) ||
      (candidate.pack.id === 'kanji' && r.pack.id === 'lesson-3'))
    const row = prerequisite || candidate
    const kana = kanaGap(readiness,open,seen,prefs.targets)
    if (kana && (row.pack.id === 'lesson-3' || row.pack.id === 'kanji' || prefs.goal === 'kana')) return kana
    const reasons = []
    if (prerequisite) reasons.push('Prepare for '+candidate.unit.title+' with this earlier section.')
    if (course.completed?.includes(row.key)) reasons.push('Section complete. Your skill target still needs a check.')
    const skill = row.gaps.includes(prefs.goal) ? prefs.goal :
      row.gaps.find(k => row.scores[k].misses || row.scores[k].due) || row.gaps[0]
    if (skill) {
      const score = row.scores[skill]
      const message = score.misses ? 'Retry '+score.misses+' missed '+(score.misses === 1 ? 'prompt.' : 'prompts.') :
        score.due ? 'A delayed check is due. Try it before reopening the section.' :
        'Answer '+(score.target-score.right)+' more correctly without help.'
      reasons.push(skills[skill]+' · '+score.right+' of '+score.total+' correct. '+message, benefit[skill])
    } else reasons.push('Practise this section at your own pace.')
    return {row,reason:reasons.join(' ')}
  }

  function wordSkill(e) {
    if (e.kind === 'meaning') return 'reading'
    if (['spelling','retry','review'].includes(e.kind)) return 'production'
    if (!['initial','corrective'].includes(e.kind)) return
    if (e.mode === 'en' && ['text','both','audio'].includes(e.cue))
      return e.cue === 'audio' ? 'listening' : 'reading'
    if (['kana','ink','roma'].includes(e.mode) && ['text','both','audio'].includes(e.cue)) return 'production'
  }

  function lessonNumber(row) {
    return Number(row.pack.id.match(/^(?:lesson|extension)-(\d+)$/)?.[1]) || (row.pack.id === 'kanji' ? 3 : 0)
  }
  function vocabulary(row, data, log, skill, lesson) {
    const prefix = 'genki3-'+(lesson-1)+'-'
    const material = [row.unit.example, ...row.unit.questions.flatMap(q => [q.prompt,q.audio,...(q.answers || [])])]
      .filter(Boolean).join('\n').normalize('NFC')
    const groups = []
    data.lists?.forEach((list,i) => {
      if (!list.id?.startsWith(prefix)) return
      const matches = list.words.filter(w => w[0].length > 1 && material.includes(w[0].normalize('NFC')))
      if (matches.length) groups.push({i,list,matches})
    })
    if (!groups.length) return

    // Vocabulary uses the exact spelling-and-sense identity from the library.
    // A check is only evidence for this word, never for a course prompt.
    const keys = new Set(groups.flatMap(g => g.matches.map(wordKey)))
    const latest = new Map()
    function record(e, direct) {
      if (!keys.has(e.key) || (direct ? e.skill : wordSkill(e)) !== skill ||
          e.assisted || e.hinted || e.selfChecked || e.selfRated || e.skipped || e.readInstead ||
          e.choice || e.mode === 'choice' || e.cue === 'copy' ||
          typeof e.answer === 'string' && !e.answer.trim() || e.unverified || e.verified === false ||
          (direct && e.verified !== true) || typeof e.ok !== 'boolean' ||
          (e.verdict && e.verdict !== (e.ok ? 'correct' : 'incorrect'))) return
      if (skill === 'listening' && !(direct ? e.played === true :
          e.plays?.some(p => p.lang === 'ja' && (!p.word || p.word === e.key)))) return
      if ((latest.get(e.key)?.at ?? 0) <= (e.at ?? 0)) latest.set(e.key,e)
    }
    for (const e of log) record(e,false)
    for (const e of data.abilities?.events || []) record(e,true)
    for (const g of groups) g.gaps = g.matches.filter(w => !latest.get(wordKey(w))?.ok)
    return groups.sort((a,b) => b.gaps.length-a.gaps.length)[0]
  }

  function otherGaps(rows, current) {
    const missed = rows.filter(r => r.open && r !== current && r.gaps.some(k => r.scores[k].misses))
    if (!missed.length) return ''
    const links = missed.slice(0,3).map(r => {
      const skill = r.gaps.find(k => r.scores[k].misses)
      return link(unitPath(r),skills[skill]+' · '+r.unit.title)
    })
    return `<p>Other sections with missed checks · ${missed.length}</p><div class="actions">${links.join('')}</div>`
  }

  function view({data,log=[],units,questions,readiness}) {
    const course = data.course || {}
    const prefs = preferences(course)
    const items = typeof units === 'function' ? units() : units
    const prompts = typeof questions === 'function' ? questions() : questions
    const stats = typeof readiness === 'function' ? readiness() : readiness
    const seen = courseEvidence(course.events || [],prompts)
    const rows = path(items,course,prefs,prompts,seen)
    const {row,reason} = recommend(rows,course,prefs,stats,seen)
    const settings = link('guidance','Adjust my path')
    const heading = `<div class="kicker">My next step · ${esc(goals[prefs.goal])}</div>`
    if (!row) {
      const review = rows.find(r => !course.overrides?.includes(r.key))
      return `<section class="card section">${heading}<h2>No open sections on this path</h2>
        <p>Change your targets or revisit a section for practice.</p><div class="actions">
        ${review ? link(unitPath(review),'Revisit '+review.unit.title) : ''}${settings}</div></section>`
    }
    const lesson = lessonNumber(row)
    const order = choose(prepOptions,prefs.lessonPrep[lesson],'default')
    const includeWords = order === 'first' || (order === 'default' && prefs.prep)
    const prep = lesson && includeWords ? vocabulary(row,data,log,prefs.words,lesson) : undefined
    const names = prep?.gaps.slice(0,4).map(w => esc(w[0])).join('　')
    const first = names && (order === 'first' || prefs.goal === 'words')
    const unit = link(unitPath(row),'Open section',first ? 'secondary' : 'primary')
    const words = names ? link('words/'+prep.i,'Prepare '+prep.list.name,first ? 'primary' : 'secondary') : ''
    const checks = row.gaps.map(skill => {
      const score = row.scores[skill]
      if (!score.retryKey) return ''
      return link('reviewPrompt/'+row.i+'/'+row.n+'/'+score.retryKey.split('/')[2],
        (score.misses ? 'Retry ' : 'Review ')+skills[skill])
    }).join('')
    const scores = Object.entries(row.scores).map(([skill,s]) => {
      const rule = prefs.targets[skill]
      const status = rule === 'optional' ? 'optional' : s.misses ? s.misses+' missed' :
        s.due ? 'review due' : s.gap ? 'building' :
        rule === 'retain' && s.held < s.total ? 'awaiting delayed review' : 'target met'
      const delay = rule === 'retain' ? ' · '+s.held+' confirmed later' : ''
      return `<li>${skills[skill]} · ${s.right}/${s.total} correct · ${status}${delay}</li>`
    }).join('')
    return `<section class="card section" aria-labelledby="guide-next">
      ${heading}<h2 id="guide-next">${esc(row.pack.title)} · ${esc(row.unit.title)}</h2>
      <p>${esc(reason)}</p>
      ${names ? `<div class="chart"><b>${wordSkills[prefs.words]} · ${prep.gaps.length} of ${prep.matches.length} matching words to check</b>
        <span lang="ja">${names}</span>
        <p>Check these words first so you can focus on the sentence pattern.</p></div>` : ''}
      <div class="actions">${first ? words+checks+unit : checks+unit+words}${settings}</div>
      <details><summary>Why this step?</summary>
        <p>${levels[prefs.level]} · Latest independent result per prompt</p>
        <ul>${scores}</ul>
        ${otherGaps(rows,row)}
        <p>Speaking and self-checks are practice. Each choice task counts only for its own choice skill. You can open any section or skip ahead.</p>
      </details></section>`
  }

  function open({data,units=[],save,refresh}) {
    const previous = document.querySelector('dialog.guidance[open]')
    if (previous) return previous
    const dialog = document.createElement('dialog')
    const prefs = preferences(data.course || {})
    const lessons = [...new Set((typeof units === 'function' ? units() : units).map(lessonNumber).filter(Boolean))]
    lessons.sort((a,b) => a-b)
    const select = (name,label,options,value) => `<label>${label}<select name="${name}">${Object.entries(options)
      .map(([id,title]) => `<option value="${id}"${value === id ? ' selected' : ''}>${title}</option>`).join('')}</select></label>`
    dialog.className = 'guidance'
    dialog.setAttribute('aria-labelledby','guide-title')
    dialog.innerHTML = `<style>
      dialog.guidance{width:min(660px,calc(100% - 18px));max-height:92dvh;overflow:auto;padding:0;
        border:1px solid var(--line);border-radius:16px;background:var(--paper);color:var(--ink)}
      .guidance::backdrop{background:#12282499}
      .guidance form{padding:clamp(14px,4vw,26px)}
      .guidance .targets{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
      .guidance label{margin:0;min-width:0}
      .guidance select{display:block;width:100%;min-height:44px;border:1px solid var(--line);
        border-radius:9px;font:inherit;color:inherit;background:white;padding:7px;margin-top:5px}
      .guidance fieldset{min-width:0;margin:18px 0}
      .guidance input{width:18px;height:18px;accent-color:var(--ink)}
    </style>
    <form>
      <div class="kicker">Course guidance</div><h2 id="guide-title">Adjust my path</h2>
      <div class="targets">${select('goal','My goal',goals,prefs.goal)}${select('level','Starting point',levels,prefs.level)}</div>
      <p>New learners start with kana. Returning learners start at Lesson 1 and experienced learners at independent scenarios. The kana goal starts with hiragana. A pinned section takes priority.</p>
      <fieldset><legend>When to move on</legend>
        <p>Set a target per section. Correct any missed prompts before moving on. Choose all prompts to check each one, or add delayed review to revisit them when due. Continue with new sections in between.</p>
        <div class="targets">${Object.entries(skills).map(([key,label]) =>
          select(key,label,rules,prefs.targets[key])).join('')}</div>
        <p>Only verified answers without help count. Speaking stays available for practice. If all skills are optional, follow section completion.</p>
      </fieldset>
      <fieldset><legend>Lesson words</legend>
        <label class="choice"><input type="checkbox" name="prep" ${prefs.prep ? 'checked' : ''}>Suggest vocabulary before a section</label>
        ${select('words','Check each matching word for',wordSkills,prefs.words)}
        <small>One independent success per word in the selected skill. A later miss puts it back on the list.</small>
        ${lessons.length ? `<details><summary>Change the order by lesson</summary>
          <p>Words first highlights matching vocabulary before grammar and practice. Section only hides the word suggestion for that lesson. You can always open the section directly.</p>
          <div class="targets">${lessons.map(n => select('prep-'+n,'Lesson '+n,prepOptions,prefs.lessonPrep[n] || 'default')).join('')}</div>
        </details>` : ''}
      </fieldset>
      <p role="alert" class="bad"></p>
      <div class="actions"><button type="submit" class="primary">Save my path</button>
        <button type="button" class="secondary">Cancel</button></div>
    </form>`
    const form = dialog.querySelector('form')
    const cancel = form.querySelector('button[type=button]')
    const alert = form.querySelector('[role=alert]')
    let busy = false
    cancel.onclick = () => dialog.close()
    dialog.oncancel = event => {if (busy) event.preventDefault()}
    dialog.onclose = () => dialog.remove()
    form.onsubmit = async event => {
      event.preventDefault()
      if (busy) return
      const values = new FormData(form)
      const targets = Object.fromEntries(Object.keys(skills).map(k => [k,values.get(k)]))
      const course = data.course ??= {}
      const prior = course.guidance
      const lessonPrep = {...prefs.lessonPrep}
      for (const n of lessons) {
        const order = choose(prepOptions,values.get('prep-'+n),'default')
        if (order === 'default') delete lessonPrep[n]
        else lessonPrep[n] = order
      }
      course.guidance = {goal:values.get('goal'),level:values.get('level'),
        words:values.get('words'),prep:values.has('prep'),targets,lessonPrep}
      busy = true
      for (const field of form.elements) field.disabled = true
      try {
        await save()
      } catch {
        if (prior === undefined) delete course.guidance
        else course.guidance = prior
        alert.textContent = 'Could not save your path. Try again.'
        for (const field of form.elements) field.disabled = false
        busy = false
        return
      }
      dialog.close()
      refresh()
    }
    document.body.append(dialog)
    dialog.showModal()
    return dialog
  }

  window.Guidance = {view,open}
})()

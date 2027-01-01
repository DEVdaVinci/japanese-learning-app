// Local study research
;(() => {
  'use strict'

  const hour = 3600000
  const contexts = ['Unspecified', 'Quiet', 'On the move', 'Distracted', 'Tired']
  const reflections = ['Useful', 'Too easy', 'Too hard', 'Unsure', 'Prefer not to say']
  const efforts = ['Easy', 'Some work', 'Hard', 'Unrated']
  const kinds = {
    model: 'Study', reveal: 'Reveal', repair: 'Correction', feedback: 'Feedback',
    initial: 'First attempt', corrective: 'Correction attempt', confirmation: 'Confirmation',
    listening: 'Listening', rebuild: 'Rebuild', choice: 'Recognition', meaning: 'Meaning',
    spelling: 'Spelling', retry: 'Retry', review: 'Review'
  }
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase()
  const elapsed = value => Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
  const pick = (options, value) => options.includes(value) ? value : options[0]

  function spelling(event) {
    let word = event.word
    if (!Array.isArray(word) && typeof event.key === 'string' && event.key.startsWith('[')) {
      try { word = JSON.parse(event.key) } catch { /* Unrecognized legacy key. */ }
    }
    return Array.isArray(word) ? normalize(word[0]) : ''
  }

  // save() may append the pending objects before or after taking its snapshot.
  function capture(data, log, batch = []) {
    const research = data.research
    if (!research) return
    if (research.enabled === true) {
      const events = data.course?.events || []
      const actions = research.actions ??= []
      for (let index = research.courseIndex ?? events.length; index < events.length; index++) {
        const event = events[index]
        actions.push({
          index, course: true, context: pick(contexts, research.context),
          kind: event.delayed ? 'review' : event.choice ? 'choice' : 'initial',
          ms: elapsed(event.ms), ok: event.verified ? event.verdict === 'correct' : null,
          assisted: !!event.assisted, plays: elapsed(event.plays)
        })
      }
      research.courseIndex = events.length
    }
    // Previews and skill checks save independently of the vocabulary batch.
    // Track exposure even when optional context annotations are off.
    function contact(event) {
      if (!Number.isFinite(event.at)) return
      const ja = spelling(event)
      for (const trial of research.trials || []) {
        if (trial.stopped || event.at < trial.start || event.at >= trial.end) continue
        const item = trial.items.find(i => i.ja === ja)
        if (item && !item.test) item.contacts++
      }
    }
    if (research.trials?.length) {
      for (const [cursor, events] of [['previewIndex', data.previews], ['abilityIndex', data.abilities?.events]]) {
        if (!events) continue
        for (let i = research[cursor] ?? 0; i < events.length; i++) contact(events[i])
        research[cursor] = events.length
      }
    }
    if (!batch?.length) return
    const start = log[log.length - 1] === batch[batch.length - 1] ? log.length - batch.length : log.length
    if (research.batchEnd >= start + batch.length) return
    research.batchEnd = start + batch.length
    for (const [offset, event] of batch.entries()) {
      if (!event) continue
      contact(event)
      if (research.enabled !== true) continue
      const actions = research.actions ??= []
      const index = start + offset
      actions.push({
        index, context: pick(contexts, research.context),
        kind: Object.hasOwn(kinds, event.kind) ? event.kind : 'other',
        ms: elapsed(event.ms), ok: typeof event.ok === 'boolean' ? event.ok : null,
        assisted: !!event.assisted, repeated: !!event.repeated,
        attempt: elapsed(event.attempt), plays: Array.isArray(event.plays) ? event.plays.length : 0
      })
    }
  }

  // Independent pool. Show only English before randomization.
  const pool = [
    ['くぎ','nail (metal)'], ['ぬま','swamp'], ['あわ','foam'], ['いと','thread'],
    ['つぼ','jar'], ['まゆ','eyebrow'], ['こけ','moss'], ['かご','basket'],
    ['くし','comb'], ['ふで','writing brush'], ['すな','sand'], ['ほね','bone'],
    ['たね','seed'], ['そで','sleeve'], ['はり','needle'], ['ひも','cord'],
    ['かび','mold (fungus)'], ['うろこ','fish scale'], ['しずく','droplet'], ['つばさ','wing'],
    ['ひたい','forehead'], ['まくら','pillow'], ['つくし','horsetail sprout'], ['つらら','icicle']
  ]

  function available(data, log) {
    const used = new Set()
    function exclude(word) {
      if (Array.isArray(word)) used.add(normalize(word[0]))
    }
    for (const list of data.lists || []) list.words?.forEach(exclude)
    for (const words of Object.values(data.plans || {})) words.forEach(exclude)
    for (const event of log) used.add(spelling(event))
    for (const event of data.previews || []) used.add(spelling(event))
    for (const event of data.abilities?.events || []) used.add(spelling(event))
    for (const session of data.sessions || []) {
      for (const item of session.trial?.items || []) used.add(spelling(item))
    }
    data.run?.words?.forEach(exclude)
    for (const trial of data.research?.trials || []) {
      for (const item of trial.items) used.add(item.ja)
    }
    return pool.filter(([ja]) => !used.has(ja))
  }

  function mix(values, random) {
    const copy = values.slice()
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
    }
    return copy
  }

  // Block by spelling length. Each quartet gets all four conditions once.
  function assign(words, hours, start, random = Math.random) {
    if (![24,168].includes(hours) || !words.length || words.length % 4 ||
        new Set(words.map(w => w[0])).size !== words.length) {
      throw Error('Choose distinct words in groups of four and a fixed interval.')
    }
    const sorted = words.slice().sort((a,b) => a[0].length - b[0].length)
    const items = []
    for (let i = 0; i < sorted.length; i += 4) {
      const conditions = mix([0,1,2,3], random)
      for (const condition of conditions) {
        const [ja,en] = sorted[items.length]
        items.push({ja, en, extra: !!(condition & 1), review: !!(condition & 2), contacts: 0})
      }
    }
    const order = items.map((_,i) => i)
    const reviewHours = hours === 24 ? 8 : 24
    return {
      hours, start, learnEnd: start + hour, reviewAt: start + reviewHours * hour,
      reviewEnd: start + (reviewHours + 2) * hour,
      target: start + hours * hour, end: start + (hours === 24 ? 26 : 192) * hour,
      items, order: mix(order, random), reviewOrder: mix(order.filter(i => items[i].review), random),
      testOrder: mix(order, random)
    }
  }

  function next(trial, now) {
    if (trial.stopped || now < trial.start) return null
    function pending(order, stage) {
      const id = order.find(i => !trial.items[i][stage])
      return id === undefined ? null : {id, stage}
    }
    if (now < trial.learnEnd) {
      return pending(trial.order, 'model') || pending(trial.order, 'practice') ||
        pending(trial.order.filter(i => trial.items[i].extra), 'extraPractice')
    }
    if (now >= trial.reviewAt && now < trial.reviewEnd) return pending(trial.reviewOrder, 'reviewAttempt')
    if (now >= trial.target && now < trial.end) return pending(trial.testOrder, 'test')
    return null
  }

  function record(trial, prompt, now, ms, answer, effort, outcome) {
    const due = next(trial, now)
    if (due?.stage !== prompt.stage || due.id !== prompt.id) {
      throw Error('The window has changed. Reopen the experiment to see what’s due.')
    }
    const item = trial.items[due.id]
    const result = {at: now, ms: Math.min(60000,elapsed(ms)), outcome}
    if (outcome === 'answer') {
      if (!normalize(answer)) throw Error('Enter kana or choose a response below.')
      result.correct = normalize(answer) === item.ja
      result.effort = efforts.includes(effort) ? effort : 'Unrated'
    } else if (outcome === 'forgot') result.correct = false
    else if (!['seen','refused'].includes(outcome)) throw Error('Select a response.')
    item[due.stage] = result
    return result
  }

  function summarize(trial) {
    const groups = []
    for (const extra of [false,true]) {
      for (const review of [false,true]) {
        const items = trial.items.filter(item => item.review === review && item.extra === extra)
        const row = {
          attempts: extra ? 2 : 1, review, assigned: items.length, completedPractice: 0,
          reviewed: 0, refusedPractice: 0, refusedReview: 0, refusedTest: 0,
          answered: 0, correct: 0, missing: 0, outsideContacts: 0,
          practiceMs: 0, reviewMs: 0, testMs: 0, hard: 0, rated: 0
        }
        for (const item of items) {
          const practice = [item.model,item.practice]
          if (extra) practice.push(item.extraPractice)
          if (practice.every(step => step && step.outcome !== 'refused')) row.completedPractice++
          for (const step of practice) {
            row.practiceMs += elapsed(step?.ms)
            if (step?.outcome === 'refused') row.refusedPractice++
          }
          const mid = item.reviewAttempt
          if (mid?.outcome === 'refused') row.refusedReview++
          if (typeof mid?.correct === 'boolean') row.reviewed++
          row.reviewMs += elapsed(mid?.ms)
          const check = item.test
          row.testMs += elapsed(check?.ms)
          if (check?.outcome === 'refused') row.refusedTest++
          if (typeof check?.correct === 'boolean') row.answered++
          if (check?.correct === true) row.correct++
          for (const step of [...practice,mid,check]) {
            if (step?.effort === 'Hard') row.hard++
            if (efforts.slice(0,3).includes(step?.effort)) row.rated++
          }
          if (item.contacts) row.outsideContacts++
        }
        row.missing = row.assigned - row.answered
        groups.push(row)
      }
    }
    return groups
  }

  const fields = {
    activity: 'Recorded activity and time', context: 'Context counts',
    reflection: 'Reflection ratings', experiment: 'Trial results and time by group'
  }

  // Construct an allowlisted aggregate from scratch. Never serialize input records.
  function summary(data, log, selected) {
    const result = {}
    const actions = data.research?.actions || []
    function counts(options, key) {
      return Object.fromEntries(options.map(option => [option, actions.filter(a => a[key] === option).length]))
    }
    if (selected.includes('activity')) {
      function totals(events, scored, correct) {
        return {
          actions: events.length, scored: scored.length, correct: scored.filter(correct).length,
          recordedMs: events.reduce((sum,e) => sum + elapsed(e.ms), 0)
        }
      }
      const course = data.course?.events || []
      result.activity = {
        vocabulary: totals(log,log.filter(e => typeof e.ok === 'boolean'),e => e.ok),
        course: totals(course,course.filter(e => e.verified),e => e.verdict === 'correct')
      }
    }
    if (selected.includes('context')) result.context = counts(contexts,'context')
    if (selected.includes('reflection')) result.reflection = counts(reflections,'reflection')
    if (selected.includes('experiment')) {
      result.experiment = (data.research?.trials || []).map(t => ({
        targetHours: t.hours === 24 ? 24 : 168, stopped: !!t.stopped, groups: summarize(t)
      }))
    }
    return result
  }
  const when = time => new Date(time).toLocaleString()
  const seconds = ms => (ms / 1000).toFixed(1) + ' s'

  function open({data,log,save}) {
    const dialog = document.createElement('dialog')
    dialog.className = 'card'
    dialog.style.cssText = 'width:min(680px,96vw);max-height:92dvh;padding:clamp(12px,4vw,26px);color:var(--ink);overflow-wrap:anywhere'
    dialog.setAttribute('aria-labelledby','research-title')
    document.body.append(dialog)
    const research = data.research || {actions: [], trials: []}
    let busy = false

    function add(parent, tag, text, css = '') {
      const el = document.createElement(tag)
      if (text != null) el.textContent = text
      el.className = css
      parent.append(el)
      return el
    }
    const bar = add(dialog,'div',null,'line')
    const navigation = add(bar,'div')
    const body = add(dialog,'section')
    body.style.cssText = 'display:grid;gap:12px;grid-template-columns:minmax(0,1fr)'
    const error = add(dialog,'p',null,'bad')
    error.setAttribute('role','alert')

    function button(parent, label, action, css = 'secondary') {
      const el = add(parent,'button',label,css)
      el.type = 'button'
      el.onclick = async () => {
        if (busy) return
        error.textContent = ''
        try { await action() }
        catch (err) { error.textContent = err.message }
      }
      return el
    }
    function page(title, back = home) {
      body.replaceChildren()
      navigation.replaceChildren()
      if (back) button(navigation,'← Back',back,'')
      else add(navigation,'span','Personal research','kicker')
      error.textContent = ''
      const heading = add(body,'h2',title)
      heading.id = 'research-title'
      heading.tabIndex = -1
      if (dialog.open) heading.focus()
      dialog.scrollTop = 0
    }
    function select(parent, title, options, current) {
      const field = add(add(parent,'label',title),'select')
      for (const value of options) add(field,'option',value)
      field.value = current
      return field
    }
    function check(parent, title, value) {
      const label = add(parent,'label',null,'choice')
      const box = add(label,'input')
      box.style.cssText = 'width:18px;height:18px;flex-shrink:0'
      box.type = 'checkbox'
      box.checked = !!value
      add(label,'span',title)
      return box
    }
    async function commit(change, render) {
      busy = true
      body.inert = true
      try {
        data.research ??= research
        change(data.research)
        await save()
        body.inert = false
        if (dialog.open) render()
      } catch (err) {
        error.textContent = err.message + ' Close and reload to check saved progress.'
        return
      } finally { busy = false }
    }
    button(bar,'Close',() => dialog.close(),'')
    dialog.onclose = () => dialog.remove()

    function home() {
      page('Study notebook',null)
      add(body,'p','Optional, on this device. Research details may also travel with a full app backup.')
      const rows = [
        ['Activity & reflections',research.enabled === true ? 'Recording · ' + pick(contexts,research.context) : 'Recording off',activity],
        ['Vocabulary experiment','Compare practice and later recall',experiments],
        ['Private summary','Choose fields and preview a local file',privacy]
      ]
      for (const [title,detail,go] of rows) {
        const row = add(body,'div',null,'word')
        row.style.flexWrap = 'wrap'
        const copy = add(row,'div')
        add(copy,'strong',title)
        add(copy,'div',detail,'small')
        button(row,'Open ' + title.toLowerCase(),go)
      }
    }

    function activity() {
      page('Activity & reflections')
      const enabled = check(body,'Attach context to future study actions',research.enabled === true)
      const context = select(body,'Current setting',contexts,pick(contexts,research.context))
      add(body,'p','Applies until changed. Tracks task, result and time locally. Turn off anytime or clear these annotations.')
      button(body,'Save settings',() => commit(r => {
        r.enabled = enabled.checked
        r.context = enabled.checked ? context.value : contexts[0]
        r.courseIndex = data.course?.events?.length || 0
      }, home),'primary')
      add(body,'hr')
      const actions = data.research?.actions || []
      add(body,'h3','Reflect on an action (' + actions.length + ')')
      if (!actions.length) {
        add(body,'p','Enable recording, complete an activity and return here to reflect.')
        return
      }
      const labels = actions.map((a,i) => {
        const word = a.orphaned === true ? 'Replaced result' : a.course ? data.course?.events?.[a.index]?.skill || 'Course' : log[a.index]?.word?.[1]
        const result = a.ok == null ? '' : a.ok ? ' · Correct' : ' · Missed'
        return '#' + (i+1) + ' ' + (kinds[a.kind] || 'Other') + (word ? ' · ' + word : '') + result
      }).reverse()
      const chosen = select(body,'Recorded action',labels,labels[0])
      const detail = add(body,'p')
      const setting = select(body,'Setting for this action',contexts,contexts[0])
      const rating = select(body,'How did this go?', ['No rating', ...reflections], 'No rating')
      const note = add(add(body,'label','Private note (optional, 300 characters)'),'textarea')
      note.maxLength = 300
      note.rows = 3
      note.style.cssText = 'display:block;width:100%;font:inherit'
      const current = () => actions[actions.length - 1 - chosen.selectedIndex]
      chosen.onchange = () => {
        const a = current()
        detail.textContent = [seconds(a.ms),a.assisted && 'Assisted',a.repeated && 'Repeat',
          a.attempt && 'Attempt ' + a.attempt,a.plays && 'Audio requests ' + a.plays].filter(Boolean).join(' · ')
        setting.value = pick(contexts,a.context)
        rating.value = a.reflection || 'No rating'
        note.value = a.note || ''
      }
      chosen.onchange()
      const row = add(body,'div',null,'actions')
      button(row,'Save reflection',() => commit(() => {
        const action = current()
        action.context = setting.value
        action.reflection = rating.selectedIndex ? rating.value : null
        action.note = note.value.trim()
      },home),'primary')
      button(row,'Clear this reflection',() => commit(() => {
        delete current().reflection
        delete current().note
      },activity))
      button(row,'Clear all annotations',() => {
        page('Clear action context and reflections?',activity)
        add(body,'p','This permanently removes all recorded annotations and private notes and turns recording off.')
        button(body,'Clear annotations',() => commit(r => {
          r.actions = []
          r.enabled = false
          delete r.context
        },home))
      })
    }

    function privacy() {
      page('Preview a private summary')
      add(body,'p','Activity totals cover the full study log. Context and reflection counts cover opted-in actions. Words, answers, names, private notes, identifiers and dates stay out of this file. Small groups may still be recognizable.')
      const boxes = Object.entries(fields).map(([key,label]) => [key,check(body,label)])
      const preview = add(body,'pre')
      preview.style.cssText = 'white-space:pre-wrap;max-height:32vh;overflow:auto;background:var(--pale);padding:12px'
      preview.tabIndex = 0
      preview.setAttribute('aria-label','Exact JSON preview')
      const download = button(body,'Download preview as JSON',() => {
        const link = add(body,'a')
        link.download = 'study-summary.json'
        link.href = URL.createObjectURL(new Blob([preview.textContent],{type:'application/json'}))
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      },'primary')
      function update() {
        const selected = boxes.filter(([,box]) => box.checked).map(([key]) => key)
        preview.textContent = JSON.stringify(summary(data,log,selected),null,2)
        download.disabled = !selected.length
      }
      for (const [,box] of boxes) box.onchange = update
      update()
    }

    function experiments() {
      page('Does more practice help?')
      add(body,'p','Study new words, then recall the kana from English. Within each group of four similar-length spellings, chance assigns one or two attempts, each with or without a later review.')
      const now = Date.now()
      const trials = data.research?.trials || []
      for (const trial of trials.slice().reverse()) {
        const row = add(body,'div',null,'word')
        const copy = add(row,'div')
        add(copy,'strong',trial.items.length + ' words · ' + trial.hours + ' hours')
        add(copy,'div',when(trial.start),'small')
        const due = next(trial,now)
        const status = trial.stopped ? 'Stopped' : now >= trial.end || trial.items.every(i => i.test) ?
          'Finished' : due ? 'Ready now' : 'Waiting'
        button(row,status + ' · View',() => overview(trial))
      }
      const words = available(data,log)
      if (words.length < 4) {
        add(body,'p','Fewer than four unused words remain in the independent pool.')
        return
      }
      add(body,'h3','New experiment')
      const schedules = ['Check at 24–26 hours · review at 8–10 hours',
        'Check at 168–192 hours · review at 24–26 hours']
      const delay = select(body,'Fixed schedule from start',schedules,schedules[0])
      add(body,'p','Finish practice within one hour. Return here during each window. Your device clock sets the times. Avoid other study of these words.')
      add(body,'p','Choose unfamiliar meanings in multiples of four. Course lists, recorded vocabulary and earlier assignments are excluded. Decline any prompt or stop at any time.')
      const choices = words.map(word => [word,check(body,word[1])])
      const count = add(body,'p')
      count.setAttribute('role','status')
      const selected = () => choices.filter(([,box]) => box.checked).map(([word]) => word)
      const start = button(body,'Start timed practice',() => {
        const trial = assign(selected(),delay.selectedIndex ? 168 : 24,Date.now())
        return commit(r => r.trials.push(trial),() => task(trial))
      },'primary')
      function update() {
        const n = selected().length
        count.textContent = n + ' selected · choose 4, 8, 12 or more in groups of four'
        start.disabled = !n || n % 4 !== 0
      }
      for (const [,box] of choices) box.onchange = update
      update()
    }
    function overview(trial) {
      page('Recall after ' + trial.hours + ' hours',experiments)
      add(body,'p','First hour · Study each word, then type kana once or twice.')
      add(body,'p','Review half · ' + when(trial.reviewAt) + ' – ' + when(trial.reviewEnd))
      add(body,'p','Check all · ' + when(trial.target) + ' – ' + when(trial.end))
      const now = Date.now()
      const due = next(trial,now)
      add(body,'p','Started ' + when(trial.start) + ' · finish practice by ' + when(trial.learnEnd))
      const finished = trial.stopped || now >= trial.end || trial.items.every(i => i.test)
      const actions = add(body,'div',null,'actions')
      if (due) button(actions,'Continue now',() => task(trial),'primary')
      else add(actions,'strong',trial.stopped ? 'Stopped' : finished ? 'Finished' : 'Waiting for the next window')
      if (!finished) {
        button(actions,'Refresh schedule',() => overview(trial))
        button(actions,'Stop early',() => {
          page('End this experiment?',() => overview(trial))
          add(body,'p','Unanswered checks stay missing. You can still inspect the assignment and results.')
          button(body,'End and keep results',() => commit(() => { trial.stopped = true },() => overview(trial)))
        })
      }
      add(body,'hr')
      add(body,'h3','Delayed recall by assignment')
      add(body,'p','“Forgot” counts as a miss. Missing includes declined, pending and expired checks. The range counts missing as all misses or all correct. Each group keeps its original assignments.')
      for (const row of summarize(trial)) {
        const card = add(body,'div',null,'result')
        add(card,'strong',row.attempts + (row.attempts === 1 ? ' attempt' : ' attempts') + (row.review ? ' + review' : ' · no review'))
        add(card,'p',`${row.correct}/${row.answered} correct among responses · ${row.missing} missing · possible ${row.correct}–${row.correct + row.missing} of ${row.assigned} assigned`)
        add(card,'p',`${row.completedPractice} completed practice · ${row.reviewed} reviewed · ${row.outsideContacts} words with other logged study`)
        add(card,'p',`Declined prompts · ${row.refusedPractice} practice, ${row.refusedReview} review, ${row.refusedTest} check. Hard · ${row.hard}/${row.rated} rated`)
        add(card,'p',`Cost per assigned word · ${seconds((row.practiceMs + row.reviewMs)/row.assigned)} before check. Totals · ${seconds(row.practiceMs)} practice, ${seconds(row.reviewMs)} review, ${seconds(row.testMs)} check.`)
      }
      add(body,'p','Compare one and two attempts first without review, then with it. For each dose, compare reviewed and unreviewed groups. Overlapping ranges leave room for missing checks to change the ordering.')
      add(body,'p','Time covers submitted prompts, capped at 60 seconds each. Reopens, feedback and unfinished work can add time. Outside study, shared practice and small samples limit what you can conclude.')
      if (finished) {
        const details = add(body,'details')
        add(details,'summary','Inspect individual checks')
        for (const item of trial.items) {
          const check = item.test
          const result = !check ? 'Missing' : check.outcome === 'refused' ? 'Declined' :
            check.outcome === 'forgot' ? 'Forgot' : check.correct ? 'Correct' : 'Missed'
          add(details,'p',[item.en,item.ja,item.extra ? '2 attempts' : '1 attempt',
            item.review ? 'Review assigned' : 'No review',result,check?.effort,
            check && when(check.at)].filter(Boolean).join(' · '))
        }
      }
    }

    function task(trial) {
      const back = () => overview(trial)
      const prompt = next(trial,Date.now())
      if (!prompt) return back()
      const {stage,id} = prompt
      const item = trial.items[id]
      const model = stage === 'model'
      const test = stage === 'test'
      const title = model ? 'Study the spelling' : test ? 'Delayed check' :
        stage === 'reviewAttempt' ? 'Intervening review' : stage === 'practice' ? 'First practice' : 'Extra practice'
      page(title,back)
      add(body,'h3',item.en)
      let input, effort
      if (model) {
        const ja = add(body,'div',item.ja,'count')
        ja.lang = 'ja'
      } else {
        input = add(add(body,'label','Type the exact hiragana spelling'),'input')
        input.type = 'text'
        input.autocomplete = 'off'
        input.spellcheck = false
        input.lang = 'ja'
        input.setAttribute('autocapitalize','off')
        effort = select(body,'Recall effort (optional)',efforts,'Unrated')
        input.focus()
      }
      const start = Date.now()
      async function submit(outcome) {
        const now = Date.now()
        const result = record(trial,prompt,now,now-start,input?.value,effort?.value,outcome)
        await commit(() => {},() => {
          if (model || test || outcome === 'refused') return task(trial)
          page(result.correct ? 'Correct' : 'Review the spelling',back)
          add(body,'p',item.en)
          add(body,'div',item.ja,'count').lang = 'ja'
          button(body,'Continue',() => task(trial),'primary')
        })
      }
      const row = add(body,'div',null,'actions')
      button(row,model ? 'Studied' : 'Submit',() => submit(model ? 'seen' : 'answer'),'primary')
      if (!model) button(row,'I forgot',() => submit('forgot'))
      button(row,'Decline this prompt',() => submit('refused'))
      add(body,'p','Declining leaves this prompt unanswered. Later assignments still apply. Check feedback appears after the experiment.')
    }

    home()
    dialog.showModal()
    return dialog
  }

  window.Research = {open,capture}
})()

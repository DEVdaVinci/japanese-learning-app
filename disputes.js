// A flagged answer remains unverified. The learner's preferred interpretation
// is local to this record and never changes the grader or its schedule.
;(() => {
  'use strict'
  const esc = escapeText
  const labels = {
    'kana reading':'Kana reading','kana spelling':'Kana spelling',recognition:'Recognition',
    reading:'Reading',listening:'Listening',writing:'Writing',grammar:'Grammar',practice:'Application'
  }
  const policies = {evidence:'Evidence first',personal:'My judgment',key:'Reviewed key'}
  const grades = {correct:'Correct',incorrect:'Incorrect'}
  const judgments = {yes:'Met my goal',no:'Needs practice',unsure:'Unsure'}
  const flagged = e => !!e && Object.hasOwn(grades,e.original) && e.verified === false && e.verdict === 'unverified'
  const policy = (course,skill) => {
    const value = course.settings?.disputes?.[skill]
    return Object.hasOwn(policies,value) ? value : 'evidence'
  }
  function configure(course,skill,value) {
    if (!Object.hasOwn(labels,skill) || !Object.hasOwn(policies,value)) return false
    const settings = course.settings ??= {}
    settings.disputes = {...settings.disputes,[skill]:value}
    return true
  }
  function controls(course,questions) {
    const skills = new Set(questions.map(q => q.skill))
    if (skills.has('kana spelling')) skills.add('recognition')
    const fields = Object.entries(labels).filter(([k]) => skills.has(k)).map(([k,title]) =>
      `<label>${title}<select data-dispute-skill="${k}">${Object.entries(policies).map(([id,name]) =>
        '<option value="'+id+'"'+(id === policy(course,k) ? ' selected' : '')+'>'+name+'</option>').join('')}</select></label>`)
    return `<details><summary>Disputed grades by skill</summary>
      <p>Evidence first offers a different prompt. My judgment uses your personal rating. Reviewed key uses the original result after you compare your answer with the reference.</p>
      <p>Each setting applies to future flags. Personal progress stays separate from independent scores and review dates.</p>
      ${fields.join('')}</details>`
  }
  function flag(e,course) {
    if (!e || e.original || e.verified !== true || !Object.hasOwn(grades,e.verdict)) return false
    Object.assign(e,{original:e.verdict,originalReason:e.reason,originalRationale:e.rationale,
      originalDue:e.due,originalInterval:e.interval,originalClose:e.close,
      originalTransfer:e.transfer,originalDelayed:e.delayed,disputedAt:Date.now(),
      disputePolicy:policy(course,e.skill),verdict:'unverified',verified:false,close:false,
      delayed:false,transfer:false,due:null,interval:0,reason:'Flagged for review.',rationale:''})
    return true
  }
  function rating(e) {
    if (!flagged(e) || !e.selfChecked || !Object.hasOwn(judgments,e.rating)) return
    e.personalJudgment = e.rating
    e.judgedAt = e.ratedAt ?? Date.now()
  }
  const button = (id, label) => '<button type="button" class="secondary" data-path="dispute/'+id+'">'+label+'</button>'
  function describe(e,course,index) {
    const mode = Object.hasOwn(policies,e.disputePolicy) ? e.disputePolicy : 'evidence'
    const decision = e.personalJudgment ?? e.rating
    const personal = Object.hasOwn(judgments,decision) ? judgments[decision] : 'No rating'
    const personalResult = mode === 'personal' ? personal :
      mode === 'key' && e.keyReviewedAt ? grades[e.original]+' (reviewed key)' : 'Pending independent evidence'
    const message = mode === 'evidence' ? 'A different check can provide new evidence for this skill.' :
      mode === 'personal' ? 'Choose how this answer counts in your personal view.' :
      'Compare your response with the saved reference before accepting the key for your personal view.'
    const consent = course.settings?.selfCheck !== false
    let actions = ''
    if (mode === 'personal' && consent) {
      for (const [value,title] of Object.entries(judgments)) actions += button('rate/'+index+'/'+value,title)
    }
    if (mode === 'key' && !e.keyReviewedAt && e.reference?.length)
      actions += button('key/'+index,'I reviewed the key')
    return `<p><strong>${policies[mode]}</strong> · ${message}</p>
      <p>Personal view · ${personalResult}</p>
      ${mode !== 'personal' && e.selfChecked ? '<p>My judgment · '+personal+'</p>' : ''}
      ${mode === 'personal' && !consent ? '<p>Personal ratings are off in Preferences.</p>' : ''}
      ${actions ? '<div class="actions">'+actions+'</div>' : ''}`
  }
  function panel(e,course) {
    if (!flagged(e)) return ''
    const index = course.events.lastIndexOf(e)
    if (index < 0) return ''
    return '<section><h3>Grade under review</h3>'+describe(e,course,index)+
      '<p>This attempt earns no verified credit. Finish this activity and open Results to see the original schedule and available rechecks.</p></section>'
  }

  // Choose an unused item for the same skill and topic. Never borrow a delayed
  // follow-up, a transfer task, an assisted retry or a paused assessment item.
  const base = key => key.replace(/\/(?:alternate|recognition|reading)$/,'')
  function fresh(e,course,questions) {
    const source = questions.find(q => q.key === base(e.key))
    if (!source || !source.unit || source.unit !== e.unit || source.free || source.skill === 'speaking') return
    const recognition = e.skill === 'recognition' && source.skill === 'kana spelling'
    if (!recognition && e.skill !== source.skill) return
    const eligible = q => q.unit === source.unit && q.skill === source.skill &&
      q.objective === source.objective && !q.assisted && !q.free && q.skill !== 'speaking' &&
      !q.transcript && !q.forceChoice && !/^\s*(?:Delayed|Transfer)\b/i.test(q.prompt) &&
      !window.Followup?.reserved(q)
    const seen = new Set(course.events.map(item => base(item.key)))
    const used = new Set(course.events.map(item => item.prompt).filter(Boolean))
    const bank = questions.filter(eligible)
    const next = bank.find(q => !seen.has(q.key) && !used.has(q.prompt))
    if (next) return recognition ? {...next,forceChoice:true} : next
    if (!eligible(source) || recognition || e.formId || !window.Testout?.forms) return
    const form = window.Testout.forms([source])[0]
    if (form && form.key === source.key && form.formId && form.prompt !== source.prompt &&
        eligible(form) && !used.has(form.prompt) && !course.events.some(a => a.formId === form.formId)) return form
  }
  const identity = e => [e.key,e.at,e.disputedAt,e.startedAt].join('|')
  function independent(e) {
    return e.verified === true && Object.hasOwn(grades,e.verdict) && !e.assisted &&
      !e.selfChecked && !e.selfRated && !e.hinted && !e.readInstead && !e.skipped &&
      (e.skill !== 'listening' || e.plays > 0 && ['recording','packaged speech','device speech'].includes(e.source))
  }
  function observe(course,item,q) {
    if (!q.disputeCheck || !independent(item) || item.kind !== 'Independent recheck') return
    const original = course.events.find(e => flagged(e) && identity(e) === q.disputeCheck)
    if (!original || original.skill !== item.skill || original.unit !== item.unit ||
        original.prompt === q.prompt || q.assisted || q.free || window.Followup?.reserved(q)) return
    item.recheckFor = q.disputeCheck
  }
  function evidence(course) {
    const results = new Map()
    for (const e of course.events) if (e.recheckFor && independent(e)) results.set(e.recheckFor,e)
    return results
  }
  function report(course,questions) {
    const entries = course.events.map((e,i) => ({e,i})).filter(({e}) => flagged(e)).reverse()
    if (!entries.length) return ''
    const results = evidence(course)
    const details = entries.map(({e,i}) => {
      const linked = results.get(identity(e))
      const due = e.originalDue ? new Date(e.originalDue).toLocaleDateString() : 'No date set'
      const reference = Array.isArray(e.reference) ? e.reference.join(' / ') : ''
      const retry = linked ? '<p>Independent recheck · '+grades[linked.verdict]+' · '+esc(linked.prompt||linked.key)+'</p>' :
        fresh(e,course,questions) ? button('recheck/'+i,'Start independent recheck') :
        '<p>No unused check for this skill in this section. You can practise from the course.</p>'
      return `<details><summary>${esc(e.skill)} · ${esc(e.section||e.unit||e.key)} · ${grades[e.original]}</summary>
        <p>${esc(e.prompt||e.key)}</p><p>Your response · ${esc(e.input||'—')}</p>
        <p>Reference · ${esc(reference||'Unavailable')}</p>
        <p>Original grade · ${grades[e.original]} · ${esc(e.originalReason||'')}</p>
        <p>Original schedule · ${esc(due)} · ${esc(e.originalRationale||'')}</p>
        ${describe(e,course,i)}${retry}</details>`
    }).join('')
    return '<section class="card section"><h2>Disputed grades</h2><p>The original check stays unverified. Only a separate unaided check can produce new evidence.</p>'+details+'</section>'
  }

  function action(course,path,questions) {
    const match = /^dispute\/(rate|key|recheck)\/(0|[1-9]\d*)(?:\/(yes|no|unsure))?$/.exec(path)
    if (!match || (match[1] === 'rate') !== !!match[3]) return {handled:false}
    const [,kind,index,value] = match
    const event = course.events[index]
    if (!flagged(event)) return {handled:false}
    if (kind === 'recheck') {
      if (course.session || course.assessment) return {handled:true,message:'Finish the active check before starting a recheck.'}
      if (evidence(course).has(identity(event))) return {handled:false}
      const question = fresh(event,course,questions)
      if (!question) return {handled:true,message:'No unused check is available for this skill here.'}
      return {handled:true,queue:[{...question,disputeCheck:identity(event)}]}
    }
    if (kind === 'rate') {
      if (event.disputePolicy !== 'personal' || course.settings?.selfCheck === false) return {handled:false}
      Object.assign(event,{selfChecked:true,rating:value,ratedAt:Date.now()})
      rating(event)
    } else {
      if (event.disputePolicy !== 'key' || !event.reference?.length || event.keyReviewedAt) return {handled:false}
      event.keyReviewedAt = Date.now()
    }
    return {handled:true,message:'Personal view saved. Independent results are unchanged.'}
  }
  window.Disputes = Object.freeze({controls,configure,flag,panel,report,action,rating,observe})
})()

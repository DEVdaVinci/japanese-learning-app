// One-week checks use the course event log, including attempts imported from another device.
;(() => {
  'use strict'
  const week = 7 * 86400000
  const reserved = q => /^Delayed\b/i.test(q.prompt)
  const transfer = q => /^Transfer\b/i.test(q.prompt)
  const original = key => key?.replace(/\/(?:reading|recognition|alternate)$/, '')

  // A course section has one target. Practical sections hold multiple pairs.
  function target(q) {
    return q.objective ? q.unit + '/' + q.objective : q.unit
  }

  function independent(e, q) {
    if (e.key !== q.key || e.unit !== q.unit || e.skill !== q.skill ||
        e.verified !== true || !['correct','incorrect'].includes(e.verdict) ||
        e.assisted || e.selfChecked || e.selfRated || e.hinted || e.skipped ||
        e.readInstead || e.unverified || q.assisted || q.free || q.skill === 'speaking' ||
        (e.choice && !q.choices)) return false
    return q.skill !== 'listening' || (e.plays > 0 && e.source &&
      !['text','transcript','error'].includes(e.source))
  }

  // Even an unscored exposure uses up a fresh prompt. A repeated ordinary
  // review can never become a new variant.
  function observe(topic, e, q) {
    // Practice and a reviewed test-out form can share an objective key but
    // use different cues. Only a first encounter with each cue can transfer.
    const cue = !reserved(q) && e.formId === 'v1/'+q.key ? e.formId : q.key
    const fresh = !topic.seen.has(cue)
    topic.seen.add(cue)
    if (reserved(q)) {
      if (!fresh) return
      const start = e.startedAt ?? e.at
      if (topic.learned && start <= e.at && start >= topic.last + week && independent(e, q))
        return 'delayed'
      return 'excluded'
    }
    topic.last = Math.max(topic.last, e.at)
    if (!independent(e, q)) return
    topic.learned = true
    if (!transfer(q) && !(q.skill === 'practice' && cue !== q.key)) return 'learning'
    if (fresh) return 'transfer'
  }

  const emptyTopic = () => ({last:-Infinity, learned:false, seen:new Set()})

  // This can run immediately before or after appending the graded event.
  function collect(course, item, prompt, questions) {
    if (!reserved(prompt) && !transfer(prompt) && !(prompt.formId && prompt.skill === 'practice')) return item
    const topic = emptyTopic()
    const group = target(prompt)
    const bank = new Map(questions.filter(q => target(q) === group).map(q => [q.key, q]))
    for (const e of course.events || []) {
      const q = bank.get(original(e.key))
      if (q && e !== item && Number.isFinite(e.at)) observe(topic, e, q)
    }
    const stage = observe(topic, item, prompt)
    item.transfer = stage === 'transfer'
    item.followup = stage === 'delayed'
    if (reserved(prompt)) item.delayed = item.followup
    return item
  }

  // Rebuild from source grades to reflect imports and disputed answers.
  function evidence(course, questions, now) {
    const bank = new Map(questions.map(q => [q.key, q]))
    const chapters = new Map()
    const topics = new Map()
    const ready = []
    for (const q of questions) {
      if (!reserved(q)) continue
      topics.set(target(q), emptyTopic())
      if (!chapters.has(q.chapter))
        chapters.set(q.chapter, {learning:[], transfer:[], delayed:[], excluded:0, ready:0, observations:[]})
    }
    const events = (course.events || []).filter(e => Number.isFinite(e.at))
    events.sort((a,b) => a.at - b.at)
    for (const e of events) {
      const q = bank.get(original(e.key))
      const topic = q && topics.get(target(q))
      if (!topic) continue
      const row = chapters.get(q.chapter)
      const prior = topic.last
      const stage = observe(topic, e, q)
      if (stage === 'delayed' || stage === 'excluded') {
        const elapsed = (e.startedAt ?? e.at) - prior
        row.observations.push({
          skill:q.skill, outcome:stage === 'delayed' ? e.verdict : 'unknown',
          gap:Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null,
          count:topic.contacts || 0, effort:topic.effort || 0, timed:topic.timed || 0
        })
      }
      if (!reserved(q)) {
        topic.contacts = (topic.contacts || 0) + 1
        if (Number.isFinite(e.ms) && e.ms >= 0) {
          topic.effort = (topic.effort || 0) + e.ms
          topic.timed = (topic.timed || 0) + 1
        }
      }
      if (stage === 'excluded') row.excluded++
      else if (stage) row[stage].push(e)
    }
    let next = Infinity
    for (const q of questions) {
      if (!reserved(q) || q.free || q.assisted) continue
      const topic = topics.get(target(q))
      if (topic.seen.has(q.key) || !topic.learned) continue
      const at = topic.last + week
      if (at <= now) {
        ready.push(q)
        chapters.get(q.chapter).ready++
      } else next = Math.min(next, at)
    }
    ready.sort((a,b) => topics.get(target(a)).last - topics.get(target(b)).last)
    return {chapters, ready, next}
  }

  function due(course, questions, now = Date.now()) {
    return evidence(course, questions, now).ready
  }

  function score(events) {
    return events.length ? events.filter(e => e.verdict === 'correct').length + ' / ' + events.length : 'No checks'
  }

  function detail(rows) {
    if (!rows.length) return ''
    const outcomes = {correct:'Retained on this check',incorrect:'Review this skill',unknown:'Retention unknown'}
    const lines = rows.map(r => {
      const delay = r.gap === null ? 'Unknown gap' : (r.gap/86400000).toFixed(1)+' days since last section practice'
      const effort = r.timed ? Math.round(r.effort/1000)+' s recorded' : 'Time unknown'
      return '<li>'+escapeText(r.skill)+' · '+outcomes[r.outcome]+'<br><small>'+delay+
        ' · '+r.count+' prior attempts · '+effort+'</small></li>'
    }).join('')
    return '<details><summary>Delay and practice effort</summary><p>First follow-up per target. Time covers prior recorded responses for that target. It can omit reading, outside study and missing timings.</p><ul>'+lines+'</ul></details>'
  }

  function view(course, questions) {
    const {chapters, ready, next} = evidence(course, questions, Date.now())
    const packs = [...(window.Course || []), ...(window.FieldTasks || [])]
    const rows = packs.filter(p => chapters.has(p.id)).map(p => {
      const row = chapters.get(p.id)
      const split = [['Choice', e => e.choice], ['Listening', e => e.skill === 'listening'],
        ['Writing', e => e.skill === 'writing']].map(([name, matches]) => {
        const group = row.delayed.filter(matches)
        return group.length ? '<small>' + name + ' · ' + score(group) + '</small>' : ''
      }).join(' ')
      return `<details><summary>${escapeText(p.title)} · ${row.ready} ready</summary>
        <div class="facts"><div>Learning<b>${score(row.learning)}</b></div>
        <div>First transfer<b>${score(row.transfer)}</b></div>
        <div>New after 7 days<b>${score(row.delayed)}</b>${split}</div></div>
        ${row.excluded ? '<p>First attempts excluded from follow-up · ' + row.excluded + '</p>' : ''}${detail(row.observations)}</details>`
    })
    const action = ready.length
      ? `<div class="actions"><button type="button" class="primary" data-path="followup">Start ${ready.length} new ${ready.length === 1 ? 'check' : 'checks'}</button></div>`
      : '<p>' + (Number.isFinite(next) ? 'Next check opens ' + escapeText(new Date(next).toLocaleString()) + '.' :
        'No new checks are waiting. Try a lesson or field task with an unused follow-up.') + '</p>'
    return `<section class="card section"><h2>Seven-day follow-up</h2>
      <p>Answer a lesson exercise or field task without help. A new prompt opens seven days after your last practice on that topic.</p>
      ${action}
      <details><summary>Results by chapter · correct / checked</summary>
        <p>Learning includes repeated exercises. Transfer measures the first try in a new situation. Follow-up measures the first try on a different prompt after a week. Skipped, assisted or ungraded attempts still use up a new prompt, as do early follow-ups.</p>
        ${rows.join('')}</details></section>`
  }

  window.Followup = Object.freeze({collect, due, view, reserved})
})()

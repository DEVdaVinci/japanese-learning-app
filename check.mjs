import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const html = readFileSync('index.html', 'utf8')
const script = html.split('<script>')[1].split('</script>')[0]
new vm.Script(script)
const rules = script.slice(script.indexOf('let lesson='), script.indexOf('const sample='))
const { plan, grade, parseWords, statsFor, delayedRetry, weekComparison, estimate, day } =
    vm.runInNewContext(rules + '\n({plan,grade,parseWords,statsFor,delayedRetry,weekComparison,estimate,day})')
for (const [words, full, short] of [[2, 2, 2], [6, 16, 12], [12, 44, 36]]) {
    for (const cumulative of [true, false]) {
        const steps = plan(words, cumulative)
        const count = steps.reduce((sum, step) => sum + step.items.length, 0)
        assert.equal(count, cumulative ? full : short)
        assert.equal(steps.flatMap(step => step.learn || []).join(), Array.from({length: words}, (_, i) => i).join())
    }
}
const tea = ['おちゃ', 'Tea']
const water = ['みず', 'water']
const score = rows => grade([0, 1], rows, 'rebuild').filter(row => row.ok).length
assert.equal(score([water, tea]), 2)
assert.equal(score([tea, tea]), 1)
assert.equal(score([['おちゃ', 'water'], ['みず', 'tea']]), 0)
assert.equal(score([['おちや', 'tea'], water]), 1)
console.log('Lesson plans, pair matching, duplicates and small kana passed.')
for (let n=2; n<=30; n++) {
    for (const full of [true,false]) {
        const steps=plan(n,full)
        assert.equal(steps.flatMap(s=>s.learn||[]).join(), Array.from({length:n},(_,i)=>i).join())
        assert.equal(steps.at(-1).items.length,n)
        assert(steps.every(s=>s.items.length>=2))
    }
}
assert.equal(plan(24,true).flatMap(s=>s.items).length,118)
assert.equal(plan(24,false).flatMap(s=>s.items).length,72)
assert.equal(parseWords('みず, water\nおちゃ, tea, green tea').length,2)
assert.throws(()=>parseWords('おちゃ, tea\nみず, Tea'))
const queue=[3,1,2,0]
assert(delayedRetry(queue,0,3))
assert.deepEqual(queue,[3,1,2,3,0])
assert(!delayedRetry(queue,3,3))
const event=(kind,at,ok)=>({kind,at,ok,ms:1000,method:'Adaptive'})
const history=[event('model',0),event('choice',10,true),event('spelling',20,false),event('retry',30,true)]
assert.equal(statsFor(history).due,day+30)
history.push(event('review',day+30,true))
const first=statsFor(history)
assert.equal(first.due,7*day+20)
assert.equal(first.tries,4)
assert.equal(first.misses,1)
assert.equal(first.milestones.find(m=>m.label==='Recalled kana').contacts,4)
assert.equal(weekComparison([first],'Adaptive').n,0)
history.push(event('review',7*day+20,true))
const week=statsFor(history)
assert.equal(week.firstWeek.priorTime,5000)
assert.equal(weekComparison([week],'Adaptive').right,1)
const costCode = script.slice(script.indexOf('function learningCost('),script.indexOf('function methodCard('))
const learningCost = vm.runInNewContext(rules + '\n' + costCode + '\nlearningCost')
const repeated = statsFor(history.map((e,i)=>i===2?{...e,repeated:true}:e))
const miss = statsFor([...history.slice(0,4),event('review',day+30,false)])
const cost = learningCost([week,repeated,miss], 'Adaptive')
assert.equal(cost.started,3)
assert.equal(cost.passed,1)
assert.equal(cost.contacts,5)
assert.equal(cost.tries,4)
assert.equal(cost.time,5000)
assert.equal(weekComparison([repeated],'Adaptive').n,0)
assert.equal(learningCost([miss],'Adaptive').tries,null)
const hard = statsFor([...history.slice(0,4),{...event('review',day+30,true),effort:'Hard'}])
assert.equal(hard.due,2*day+30)
assert.equal(hard.hard,1)
assert.equal(weekComparison([statsFor([...history.slice(0,-1),event('review',10*day,true)])],'Adaptive').n,0)
history.push(event('review',21*day,false))
assert.equal(statsFor(history).due,22*day)
assert.equal(statsFor(history).firstWeek.ok,true)
assert.equal(estimate([],'Adaptive',6),null)
const times=[12000,20000].map(ms=>({ms,newList:true,method:'Adaptive',count:6}))
assert.equal(estimate(times,'Adaptive',6).median,16000)
console.log('Personal lists, spacing, delayed results, milestones and estimates passed.')

const decks=vm.runInNewContext(rules+'\n({genki,nativeReadings,installLessons,acceptsKana,matchesMeaning})')
const state={lists:[{name:'Custom',words:[tea,water]}],selected:0,run:{words:[tea,water]}}
decks.installLessons(state)
decks.installLessons(state)
assert.equal(state.lists.length,18)
assert.equal(state.lists[state.selected].name,'Custom')
assert.equal(state.run.words[0],tea)
for(const [index,chapter] of decks.genki.entries()){
    const words=chapter.groups.flatMap(group=>group.words)
    assert.equal(words.length,[67,57,56][index])
    assert.equal(new Set(words.map(w=>w[0])).size,words.length)
    for(const {words} of chapter.groups){
        assert(words.length>=2 && words.length<=30)
        assert.equal(new Set(words.map(w=>w[1])).size,words.length)
        for(const word of words){
            assert(decks.acceptsKana(word[0],word[0]))
            assert(decks.matchesMeaning(word,word[1],words))
        }
    }
}
assert(decks.acceptsKana('Tシャツ','ティーシャツ'))
const credits=readFileSync('audio/README.md','utf8')
assert.equal(decks.nativeReadings.size,102)
for(const [reading,clip] of decks.nativeReadings){
    assert(credits.split(/\r?\n/).some(line=>line.startsWith(clip+'.mp3 | ')&&line.endsWith('【'+reading+'】')))
    assert(readFileSync('audio/'+clip+'.mp3').length>1000)
}
console.log('Lesson membership, upgrade, answer cues and pronunciation assets passed.')

const practice = vm.runInNewContext(rules + `
  let now=100, clock=100, lastAction=100, screen='learn'
  const Date=globalThis.Date
  const data={run:{elapsed:0,breaks:[],page:'learn'}}
  ${script.slice(script.indexOf('let lastAction='),script.indexOf('function consume(')).replace('let lastAction=0','')}
  ;({defaults,stepsFor,matchesStep,dayKey,generateDays,wordKey,suggestion,practiceGroups,byWord,
    advance:ms=>{now+=ms; Date.now=()=>now},charge,data,pauseRun,resumeRun})`,{structuredClone})
const {defaults,stepsFor,matchesStep,generateDays,wordKey,suggestion,practiceGroups,byWord}=practice
const prefs=defaults()
assert.equal(stepsFor(prefs,false).map(t=>t.mode).join(),'en,kana')
assert.equal(stepsFor(prefs,true).at(-1).count,2)
assert.equal(stepsFor({...prefs,speak:true},false)[1].mode,'sayJa')
const custom={...prefs,guided:false,fix:[{mode:'kana',count:4,cue:'copy'}]}
assert.equal(stepsFor(custom,true,'kana').at(-1).cue,'text')
assert.equal(custom.fix.length,1)
assert(matchesStep(tea,'roma','ocha',[tea]))
assert(matchesStep(tea,'sayJa','お茶。',[tea]))
assert(matchesStep([...tea,'green tea'],'sayEn','Green tea.',[tea]))
assert(!matchesStep(tea,'kana','ocha',[tea]))
assert(!matchesStep(tea,'roma','おちゃ',[tea]))
assert(!matchesStep(tea,'sayJa','おちや',[tea]))
for(const [ja,input] of [['がっこう','gakkou'],['コーヒー','ko-hi-'],['りゅうがくせい','ryuugakusei'],
  ['しんぶん','shinbun'],['ほんや',"hon'ya"],['ティーシャツ','thi-shatsu'],['コンピューター','konpyu-ta-']]){
  assert(matchesStep([ja],'roma',input,[]),input)
}
const genkiWords=decks.genki.flatMap(c=>c.groups.flatMap(g=>g.words))
const scheduled=generateDays('2028-02-28',4,{...prefs,goal:25},[wordKey(genkiWords[0])],{'2028-02-29':[genkiWords[1]]})
assert.equal(Object.keys(scheduled).join(),'2028-02-28,2028-03-01,2028-03-02')
assert.equal(scheduled['2028-02-28'][0][0],genkiWords[2][0])
assert.equal(scheduled['2028-03-02'].length,15)
const whole=generateDays('2026-12-31',90,{...prefs,goal:25,boundary:false},[],{})
assert.equal(whole['2027-01-02'].length,25)
assert.equal(Object.values(whole).flat().length,new Set(genkiWords.map(wordKey)).size)
assert.equal(suggestion(times,'Adaptive',1),null)
const sessions=times.map((s,i)=>({...s,tracked:true,id:i,breaks:[]}))
assert.equal(suggestion(sessions,'Adaptive',1).count,22)
const withReviews=[...sessions,{method:'Review',tracked:true,complete:true,ms:30000,count:2}]
assert.equal(suggestion(withReviews,'Adaptive',1,2).count,11)
assert.equal(suggestion(withReviews,'Adaptive',1,5).count,0)
practice.advance(30000)
practice.charge(false)
practice.advance(120000)
practice.charge()
assert.equal(practice.data.run.elapsed,60000)
assert.equal(practice.data.run.breaks[0].end-practice.data.run.breaks[0].start,90000)
practice.pauseRun('Hidden')
practice.advance(600000)
practice.resumeRun()
assert.equal(practice.data.run.breaks[1].end-practice.data.run.breaks[1].start,600000)
const events=[event('model',100),{...event('initial',200,true),mode:'en',cue:'text'},
  event('choice',500,true),event('meaning',600,false),event('spelling',1000,true),
  event('feedback',2000),event('review',day+2000,false),event('corrective',day+4000,true)]
  .map((e,i)=>({...e,word:tea,key:wordKey(tea),session:i<6?0:1,position:1}))
const counts=es=>practiceGroups(byWord(es),sessions).get('Initial correct · 1')
assert.equal(counts(events).n,1)
assert.equal(counts(events).right,0)
assert.equal(counts(events).choice.right,1)
assert.equal(counts(events).time,6000)
const lateSubmit=events.map(e=>e.kind==='review'?{...e,startedAt:day+1500,at:day+600000}:e)
assert.equal(counts(lateSubmit).n,0)
assert.equal(statsFor(lateSubmit).gap,day-500)
assert.equal(statsFor([{...event('initial',30,true),selfChecked:true}]).tries,0)
assert.equal(practiceGroups(byWord(events),sessions).get('First-try kana · 0').n,1)
assert.equal(counts(events.slice(0,6)).n,0)
assert.equal(counts(events.map(e=>e.kind==='review'?{...e,at:2*day+2000}:e)).n,0)
assert.equal(counts([...events.slice(0,6),{...events[0],session:2},...events.slice(6)]).n,0)
console.log('Guided and custom fields, speech matching, calendar, timing and practice comparisons passed.')

function checkKanaTrial(){
  const experiment=vm.runInNewContext(rules+'\n({practiceIndex,assignKanaTrial,practiceSteps,trialReport,trialReviews})',{structuredClone})
  const {practiceIndex,assignKanaTrial,practiceSteps,trialReport,trialReviews}=experiment
  assert.throws(()=>assignKanaTrial([tea,tea]),/distinct/)
  assert.throws(()=>assignKanaTrial([tea]),/two/)
  const tosses=[0.1,0.9]
  const trial=assignKanaTrial([tea,water,['ねこ','cat']],()=>tosses.shift())
  assert.equal(trial.items.map(i=>i.extra).join(),'true,false,false')
  assert.equal(assignKanaTrial([tea,water],()=>0.9).items[1].extra,true)
  assert.equal(practiceSteps(prefs,false,null,null,trial.items[0]).at(-1).source,'trial')
  assert.equal(practiceSteps(prefs,false,null,null,trial.items[1]).length,2)
  assert.equal(practiceSteps(prefs,true,'kana',null,trial.items[0]).some(t=>t.source==='trial'),false)
  const assigned={trial,id:100,at:5000,method:'Adaptive',complete:false}
  const target=assigned.id+7*day
  const contact=(word,kind,at,details={})=>({...event(kind,at,true),word,key:wordKey(word),session:assigned.id,...details})
  const firstBatch=[contact(tea,'model',150),contact(water,'model',200)]
  const history=practiceIndex(firstBatch)
  const originalWater=history.lookup(wordKey(water))
  const later=[contact(tea,'initial',300,{source:'trial'}),
    contact(tea,'initial',400,{source:'learner',attempt:1}),
    contact(tea,'model',target-100,{session:222}),
    contact(tea,'review',target+1,{session:222,startedAt:target-1,ok:false})]
  history.append(later)
  assert.equal(history.lookup(wordKey(water)),originalWater)
  assert.equal(JSON.stringify(history.records),JSON.stringify(byWord([...firstBatch,...later])))
  assert.equal(trialReviews([assigned],history.lookup,target-1).length,0)
  assert.equal(trialReviews([assigned],history.lookup,target).length,3)
  history.append([contact(tea,'review',target+10,{session:333,startedAt:target+5,ok:false}),
    contact(tea,'review',target+20,{session:444}),
    contact(water,'review',target+day,{session:555})])
  const report=trialReport(assigned,history.lookup)
  assert.equal(report.extra.checked,1)
  assert.equal(report.extra.right,0)
  assert.equal(report.extra.delivered,1)
  assert.equal(report.extra.ms,5000)
  assert.equal(report.rows[0].changes,1)
  assert(report.rows[0].recent&&report.rows[0].restudied)
  assert(report.rows[1].late)
  assert.equal(report.usual.reached,1)
  assert.equal(report.usual.missing,2)
  assert.equal(report.usual.upper,2)
  assert.equal(trialReviews([assigned],history.lookup,target+2*day).length,0)
  const overdue=practiceIndex([contact(tea,'review',target+day,{session:777,startedAt:target+500}),
    contact(water,'model',target+2*day,{session:888})])
  assert.equal(trialReviews([assigned],overdue.lookup,target+day).length,0)
  const closed=trialReport(assigned,overdue.lookup)
  assert.equal(closed.usual.ms,0)
  assert.equal(closed.extra.checked,0)
  assert.equal(closed.rows[0].late,true)
  assert.equal(overdue.lookup(wordKey(tea)).gap,0)
  assert.equal(overdue.lookup(wordKey(tea)).successes,0)
  console.log('Incremental history, trial assignment, partial lessons, timing and missing outcomes passed.')
}
checkKanaTrial()

function checkOfflineAssets(){
  const base = new URL('https://study.invalid/lesson/')
  function asset(ref, parent=base){
    const url = new URL(ref, parent)
    assert(url.href.startsWith(base.href), 'Asset must stay under the app prefix: '+ref)
    const path = decodeURIComponent(url.pathname.slice(base.pathname.length))
    const bytes = readFileSync(path)
    assert(bytes.length, 'Empty asset: '+path)
    return bytes
  }

  const scripts = []
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    const src = match[1].match(/\bsrc=["']([^"']+)["']/i)
    scripts.push(src ? asset(src[1]).toString('utf8') : match[2])
  }
  // Classic scripts share a global scope and must coexist with the inline lesson.
  new vm.Script(scripts.join('\n;\n'))
  for(const name of readdirSync('.')){
    if(name.endsWith('.js'))new vm.Script(readFileSync(name,'utf8'),{filename:name})
    if(name.endsWith('.webmanifest')){
      const manifest = JSON.parse(asset(name))
      for(const icon of manifest.icons)asset(icon.src,new URL(name,base))
    }
  }
  for(const [,ref] of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["']/gi))asset(ref)
  console.log('Classic scripts, linked files and manifest icons passed under a URL prefix.')
}
checkOfflineAssets()

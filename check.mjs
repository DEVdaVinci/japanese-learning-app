import { readFileSync } from 'node:fs'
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

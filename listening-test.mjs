import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import vm from 'node:vm'

const window = {}
const pending = []
let studied
const sandbox = vm.createContext({
  window, pending, wordKey: word => JSON.stringify(word.slice(0, 2)),
  historyIndex: { lookup: () => studied }
})
const html = readFileSync('index.html', 'utf8')
const lessons = html.slice(html.indexOf('const genki ='), html.indexOf('function installLessons'))
const clips = vm.runInContext(lessons + '\n' + readFileSync('listening.js', 'utf8') +
  '\nwindow.Ear._test.catalog(genki, nativeReadings)', sandbox)
const { sources, choices, queue, history, level, dueAt, outcome, summary, source, contact, day } = window.Ear._test
assert.equal(typeof window.Ear.open, 'function')
assert.equal(clips.length, 102)
assert.equal(new Set(clips.map(item => item.id)).size, clips.length)
for (const item of clips) {
  assert.equal(source(item.id), 'audio/' + item.id + '.mp3')
  assert.ok(statSync(source(item.id)).size > 0)
  const options = choices(item, clips)
  assert.equal(new Set(options).size, 4)
  assert.ok(options.includes(item.word[1]))
  assert.ok(options.every(opt => opt === item.word[1] || !item.word.slice(2).includes(opt)))
}
assert.throws(() => source('../audio/ja003'))
assert.throws(() => source(['ja000']))
window.LessonSpeech = { clip: () => 'https://example.invalid/test.mp3' }
assert.throws(() => source('ja000'))
window.LessonSpeech.clip = () => 'data:audio/mpeg;base64,'
assert.throws(() => source('ja000'))
window.LessonSpeech.clip = () => 'data:audio/mpeg;base64,AAAA'
assert.equal(source('ja000'), 'data:audio/mpeg;base64,AAAA')

const {startPlayback} = window.Ear._test
let heard = 0, errors = 0, active = true
const request = play => startPlayback({play}, () => active, () => heard++, () => errors++)
await request(() => Promise.reject(Error('Unavailable')))
assert.deepEqual([heard, errors], [0, 1])
const interrupted = request(() => Promise.resolve())
active = false
await interrupted
assert.deepEqual([heard, errors], [0, 1])
active = true
await request(() => Promise.resolve())
assert.deepEqual([heard, errors], [1, 1])

const [item, second, third] = clips
const lists = [
  { name: 'Synthetic', words: [[item.word[0], 'untrusted'], item.word, ['unknown', 'unknown']] },
  { name: 'Empty', words: [] }
]
const pools = sources(clips, lists)
assert.equal(pools.length, 2)
assert.equal(pools[1].items.length, 1)
assert.equal(pools[1].items[0], item)

const start = 10 * day
const practice = { item, skill: 'kana', mode: 'practice', rates: [0.75, 0.75, 0.75], stage: 0, due: null, started: start }
const first = outcome(practice, ' ガクセイ ', start)
const privateAnswer = 'SYNTHETIC PRIVATE TRANSCRIPT'
assert.ok(!JSON.stringify(outcome(practice, privateAnswer, start)).includes(privateAnswer))
assert.ok(first.ok)
assert.equal(first.support, 'assisted')
assert.equal(first.delayed, false)
assert.equal(level(undefined, 'practice'), 0)
assert.equal(level(first, 'practice'), 1)
assert.equal(level(first, 'assessment'), 2)
assert.equal(level(first, 'assessment', '0'), 2)
assert.equal(level(first, 'practice', '2'), 2)
assert.equal(level(first, 'practice', '0'), 0)
const extra = outcome({ ...practice, stage: 1, rates: [0.9, 0.9, 0.75] }, 'がくせい', start)
assert.ok(extra.extra)
assert.equal(level(extra, 'practice'), 1)
assert.equal(level({ ...extra, ok: false }, 'practice'), 0)
assert.equal(level({ ...extra, extra: false }, 'practice'), 2)
const slowed = outcome({ ...practice, stage: 2, rates: [1, 0.75] }, 'がくせい', start)
assert.equal(slowed.support, 'assisted')
assert.equal(slowed.extra, true)
assert.equal(outcome(practice, 'がくせ', start).ok, false)
assert.equal(outcome(practice, 'ｶﾞｸｾｲ', start).ok, true)
assert.equal(dueAt(undefined, start), null)
assert.equal(dueAt(first, start + 10), start + day + 10)
const test = { ...practice, mode: 'assessment', rates: [1], stage: 2, due: dueAt(first), started: start + day }
const miss = outcome(test, 'がくせ', start + day)
assert.equal(miss.ok, false)
assert.equal(miss.delayed, true)
assert.equal(miss.support, 'single')
assert.equal(level(miss, 'practice'), 1)
assert.equal(outcome({ ...test, started: start + day - 1 }, item.word[0], start + day + 1).delayed, false)
assert.equal(outcome({ ...test, due: null }, item.word[0], start + day).delayed, false)
assert.equal(outcome({ ...test, mode: 'practice' }, item.word[0], start + day).delayed, false)
const meaning = outcome({ ...test, skill: 'meaning', due: null }, item.word[1], start + day)
assert.ok(meaning.ok)
const single = outcome({ ...test, mode: 'practice' }, item.word[0], start + day)
const events = [first, single, meaning, miss]
const rows = summary(events)
assert.equal(rows.length, 4)
assert.equal(rows.find(r => r.delayed).retained, 0)
assert.equal(summary([miss, { ...miss, ok: true }])[0].retained, 1)
assert.equal(history(events, 'meaning').get(item.id), meaning)
assert.equal(history(events, 'kana').get(item.id), miss)

const items = [item, second, third]
const latest = history([first, { ...miss, id: second.id }], 'kana')
const now = start + day
const pick = (priority, contacts = {}) => queue(items, latest, contacts, priority, now)
assert.equal(pick('due')[0], item)
assert.equal(pick('due', { [item.id]: start + 1 }).length, 0)
assert.equal(pick('misses')[0], second)
assert.equal(pick('fresh')[0], third)
assert.equal(pick('new')[0], third)
// An interrupted prompt or another skill exposes a clip without scoring this skill.
assert.equal(pick('new', { [third.id]: start }).length, 0)
assert.equal(pick('fresh', { [third.id]: start })[0], third)
assert.equal(pick('due', { [item.id]: now }).length, 0)
assert.equal(pick('mixed').map(i => i.id).join(), items.map(i => i.id).join())
assert.equal(pick('mixed', { [item.id]: now })[0], second)

const data = { sessions: [], previews: [] }
contact(data, item.word, now)
assert.equal(data.previews[0].lang, 'ja')
data.sessions.push({ method: 'Adaptive', trial: { items: [{ key: data.previews[0].key }] } })
contact(data, item.word, now)
assert.equal(pending[0].method, 'Adaptive')
studied = { method: 'Review' }
contact(data, item.word, now)
assert.equal(pending[1].method, 'Review')
assert.equal(pending[1].kind, 'listening')
assert.equal(pending[1].repeated, true)
assert.equal(data.previews.length, 1)

// Synthetic lesson aliases, partial playback and device fallback use the same
// normalized spelling but give different evidence about this exact recording.
const {exposure,personalPrompts,checkFile} = window.Ear._test
const personal = personalPrompts([
  {id:'genki3-0-0',name:'Bundled',words:[['みず','water']]},
  {name:'Own list',words:[['はな','flower'],['はな','nose'],['はな','flower','blossom']]}
])
assert.equal(personal.size,2)
assert.equal(personal.get(JSON.stringify(['はな','flower'])),'はな · flower')
assert.equal(personal.get(JSON.stringify(['はな','nose'])),'はな · nose')
assert.equal(personal.has(JSON.stringify(['はな','blossom'])),false)
assert.equal(personal.has(JSON.stringify(['みず','water'])),false)
const fixture = {name:'Synthetic.mp3',type:'audio/mpeg',size:4*1024*1024}
checkFile(fixture)
checkFile({...fixture,type:''})
for (const invalid of [null,{...fixture,size:0},{...fixture,size:fixture.size+1},
  {...fixture,type:'text/plain'},{...fixture,type:'',name:'example.json'}]) {
  assert.throws(()=>checkFile(invalid),/MP3/)
}
// Learner-supplied descriptions stay attached to one exact local clip. A
// previous total cannot be reconstructed from the rate of the last playback.
const {clipLabels,practiceStart,practiceGroups} = window.Ear._test
const [flower,nose] = [...personal.keys()]
const syntheticTags = clipLabels({speaker:'  Voice    A ',accent:'UNKNOWN',style:'News',extra:'ignored'})
assert.deepEqual({...syntheticTags},{speaker:'Voice A',accent:'',style:'News'})
assert.equal(clipLabels({speaker:'x'.repeat(52)}).speaker.length,40)
assert.equal(clipLabels({accent:false}).accent,'')
const legacy = {key:flower,starts:4,last:start,rate:0.75}
const adjusted = practiceStart(legacy,start+1,0.75)
assert.equal(legacy.starts,4)
assert.equal(legacy.speeds,undefined)
const labelled = practiceStart({key:nose,starts:0,labels:syntheticTags},start+2,1)
const hidden = {...labelled,key:'unmatched',labels:{speaker:'PRIVATE REMOVED PROMPT'}}
const grouped = practiceGroups([adjusted,labelled,hidden],personal)
assert.equal(grouped.length,2)
assert.equal(grouped[0].earlier,4)
assert.equal(grouped[0].original,0)
assert.equal(grouped[0].adjusted,1)
assert.equal(grouped[1].original,1)
assert.equal(grouped[1].adjusted,0)
assert.equal(practiceGroups([adjusted,labelled],personal,{speaker:'Voice A',accent:''})[0].items[0],labelled)
assert.equal(practiceGroups([adjusted,labelled],personal,{speaker:'Voice A',style:'Casual'}).length,0)
assert.equal(practiceGroups([adjusted,labelled],personal,{speaker:''})[0].items[0],adjusted)
assert.equal(practiceGroups([hidden],personal).length,0)
assert.doesNotMatch(JSON.stringify(grouped),/PRIVATE REMOVED PROMPT/)

const keyFor = clip => JSON.stringify([clip.word[0], 'synthetic gloss'])
const earlier = {ear:{contacts:{},events:[first]}, playbackLog:[
  {word:keyFor(item),lang:'ja',requestedAt:start + 1,status:'failed',source:'recording'},
  {word:keyFor(second),lang:'ja',requestedAt:start + 1,status:'requested',source:'recording'},
  {word:keyFor(third),lang:'ja',startedAt:start + 2,status:'interrupted',source:'recording'},
  {word:'invalid old key',lang:'ja',startedAt:start + 3,status:'completed',source:'recording'}
]}
const initial = exposure(clips,earlier,[])
const {scheduledContacts} = window.Ear._test
const publicHistory = exposure(clips,{},[])
const activePrompts = personalPrompts([{words:[third.word]}])
const starts = new Map([[JSON.stringify(third.word.slice(0,2)),start]])
const schedule = () => scheduledContacts(clips,activePrompts,publicHistory.words,starts)
assert.equal(schedule()[third.id],start)
assert.equal(publicHistory.words[third.id],undefined)
assert.equal(publicHistory.recordings[third.id],undefined)
assert.equal(queue([third],new Map(),schedule(),'new',now).length,0)
assert.equal(dueAt(first,schedule()[third.id]),now)
assert.equal(scheduledContacts(clips,new Map(),{},starts)[third.id],undefined)
starts.clear()
assert.equal(schedule()[third.id],undefined)
starts.set(keyFor(third),start)
assert.equal(schedule()[third.id],undefined)
assert.equal(initial.words[item.id],start)
assert.equal(initial.recordings[item.id],start)
assert.equal(initial.words[second.id],undefined)
assert.equal(initial.recordings[third.id],start + 2)
assert.equal(pick('new',initial.words).length,0)
earlier.playbackLog.push({word:keyFor(item),lang:'ja',startedAt:start+5,status:'completed',source:'recording'},
  {word:keyFor(second),lang:'ja',startedAt:start+6,status:'completed',source:'device speech'})
earlier.previews = [{key:keyFor(third),lang:'en',at:start+7}]
earlier.abilities = {events:[{key:keyFor(second),at:start+8}]}
const prior = exposure(clips,earlier,[{key:keyFor(third),at:start+10}])
assert.equal(prior.words[second.id],start+8)
assert.equal(prior.recordings[second.id],undefined)
assert.equal(prior.words[third.id],start+10)
assert.equal(prior.recordings[third.id],start+2)
assert.equal(pick('due',prior.words).length,0)
assert.equal(queue(items,latest,prior.words,'due',now+5)[0],item)
assert.equal(outcome({...test,due:dueAt(first,prior.words[item.id])},item.word[0],now).delayed,false)
assert.equal(exposure(clips,data,[]).recordings[item.id],now)

// Never infer familiarity retrospectively from the score's own playback.
const naive = outcome({...test,due:null,priorWord:false,priorClip:false},item.word[0],now)
const seen = {...naive,priorWord:true}
const heardBefore = {...seen,priorClip:true,ok:false}
const evidence = summary([naive,seen,heardBefore,{...naive,ok:false},miss])
assert.equal(evidence.length,4)
assert.equal(evidence.find(row=>row.familiarity==='first').n,2)
assert.equal(evidence.find(row=>row.familiarity==='first').hits,1)
assert.equal(evidence.find(row=>row.familiarity==='word').hits,1)
assert.equal(evidence.find(row=>row.familiarity==='clip').hits,0)
assert.equal(evidence.find(row=>row.familiarity==='legacy').delayed,1)
assert.equal(summary([first,extra,slowed]).length,3)
console.log('Listening catalog, scheduling, support, scoring, delay and library contacts passed.')

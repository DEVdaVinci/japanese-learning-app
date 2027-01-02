// Synthetic course data only. No profile, browser, device or network required.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const browser = vm.createContext({window:{}, escapeText:String})
const load = file => vm.runInContext(readFileSync(new URL(file, import.meta.url),'utf8'),browser,{filename:file})
for (const file of ['course.js','kana.js','course-audio.js','course-fixes.js','answer-repairs.js',
  'placement.js','guidance.js','field-review.js']) load(file)
const {Course,Kana,CourseAudio,CourseFixes,AnswerRepairs,Placement,Guidance,Followup} = browser.window
const packs = Course.filter(p=>p.id.startsWith('advanced-'))
const fingerprint = () => JSON.stringify(packs.map(p=>[p.id,p.units.map(u=>u.questions.map(q=>
  [q.skill,q.answers,q.audio,q.complete,q.free,q.choices,q.assisted]))]))
const before = fingerprint()
load('practical.js')
assert.equal(fingerprint(),before)
CourseFixes(Course,Kana)
AnswerRepairs(Course,Kana)
const all = [...Kana.charts,...Course,...browser.window.FieldTasks]
const units = all.flatMap((pack,i)=>pack.units.map((unit,n)=>({pack,i,unit,n,key:pack.id+'/'+n})))
const questions = units.flatMap(row=>row.unit.questions.map((q,i)=>({
  ...q,unit:row.key,key:row.key+'/'+i,chapter:row.pack.id,section:row.unit.title
})))
const advanced = questions.filter(q=>q.chapter.startsWith('advanced-'))
assert.equal(advanced.length,42)
const oral = advanced.filter(q=>q.skill==='speaking')
assert.equal(oral.length,6)
const role = oral.find(q=>q.prompt.includes('Optional role switch'))
assert.equal(role.key,'advanced-1/1/3')
assert.match(role.feedback,/待ってくれる？/)
assert.match(role.feedback,/お待ちください/)
assert(!role.audio && !role.complete && !role.choices)
const clips = advanced.filter(q=>q.skill==='listening').map(q=>CourseAudio[q.audio])
assert.equal(new Set(clips).size,6)
for (const file of clips) {
  assert(file?.startsWith('audio/lesson/'))
  assert(readFileSync(new URL(file,import.meta.url)).length > 0)
}

const course = {level:'upper',settings:{},events:[],completed:[],overrides:[]}
const data = {course,lists:[]}
const view = () => Guidance.view({data,units,questions})
assert.match(view(),/Weather desk/)
course.start='advanced-2/0'
assert.match(view(),/Exhibition setup/)
course.start='advanced-3/0'
assert.match(view(),/Neighborhood radio/)
const full = Placement.queue(data,questions,'full').filter(q=>q.chapter.startsWith('advanced-'))
assert.equal(full.length,30)
assert(!full.some(q=>q.skill==='speaking'||Followup.reserved(q)))
const run = {kind:'Placement',queue:Placement.queue(data,advanced.filter(q=>q.skill==='reading'),'short'),pos:0}
const current = run.queue[0]
const attempt = (q,at) => ({unit:q.unit,key:q.key,skill:q.skill,verified:true,verdict:'correct',at})
course.events.push({...attempt(current,1),verdict:'incorrect'})
Placement.adjust(data,run,course.events[0],advanced)
assert(run.queue[1].diagnostic && run.queue[1].key!==current.key)
const week = 7*86400000
const history = {events:[{...attempt(role,2),selfRated:true}]}
assert.equal(Followup.due(history,advanced,week+2).length,0)
const written = advanced.find(q=>q.unit===role.unit&&q.skill==='writing'&&!Followup.reserved(q))
history.events.push(attempt(written,3))
assert.equal(Followup.due(history,advanced,week+2).length,0)
const [fresh] = Followup.due(history,advanced,week+3)
assert(Followup.reserved(fresh) && fresh.unit===role.unit && fresh.key!==written.key)
console.log('Advanced checks passed for three packs, six offline clips, ungraded register practice, adaptive guidance, placement and delayed eligibility.')

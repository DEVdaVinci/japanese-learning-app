// Offline curriculum audit. Run "node release-map-test.mjs --json" for every unit.
// A passing exit code checks structural integrity. Measurement gaps are reported separately.
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const read = file => readFileSync(new URL(file, import.meta.url))
const src = file => read(file).toString('utf8')
const listeners = {}
const env = vm.createContext({
  app:{addEventListener:(kind,fn)=>{listeners[kind]=fn}},
  document:{getElementById:()=>null}, ready:true, busy:false, screen:'course',
  data:{}, save:async()=>{}, render:()=>{}, shuffled:a=>[...a].reverse(),
  option:()=>'', marker:String, escapeText:String, day:86400000
})
env.window=env
const scripts = Array.from(src('index.html').matchAll(/<script src="([^"]+)"/g),m=>m[1])
for (const file of scripts) {
  if (/^(course|kana|grading|course-audio|practical|course-fixes|answer-repairs|field-review|testout|study)\.js$/.test(file))
    vm.runInContext(src(file),env,{filename:file})
}
const packs=[...env.Kana.charts,...env.Course,...env.FieldTasks]
const skills=['reading','writing','listening','speaking','grammar','practice']
const keys=['1.1','1.2','1.3','2.1','2.2','2.3','2.4','2.5','2.6','2.7',
            '3.1','3.2','3.3','3.4','3.5','3.6','3.7','3.8']
// Preserve the learner's section IDs independently of the data files' loop bounds.
const anchor={
  greetings:['morning','departures','table'], numbers:['ninety-nine','yen','ages'],
  kanji:[...'一二三四五六七八九十百千万円時'],
  'extension-1':['badge','registration'], 'extension-2':['holding','price'],
  'extension-3':['counteroffer','routines'], 'advanced-1':['weather','deadline'],
  'advanced-2':['handover','opening'], 'advanced-3':['source','correction'],
  'field-1':['welcome desk'], 'field-2':['charity stall'], 'field-3':['film club']
}
for(const n of [1,2,3]) anchor['lesson-'+n]=keys.filter(k=>k.startsWith(n+'.'))
const kanaRows=['Vowels','K','S','T','N','H','M','Y','R','W and N','G','Z','D','B','P']
anchor.hira=[...kanaRows,...'きしちにひみりぎじびぴ','Double consonants']
anchor.kata=[...kanaRows,...'キシチニヒミリギジビピ','Double consonants','Loanwords']
assert.equal(new Set(packs.map(p=>p.id)).size,packs.length,'Duplicate pack ID')
for (const [id,labels] of Object.entries(anchor)) {
  const pack=packs.find(p=>p.id===id)
  assert(pack,'Missing '+id)
  labels.forEach((label,i)=>{
    const title=pack.units[i]?.title
    assert(title?.toLowerCase().includes(label.toLowerCase()),id+'/'+i+' expected '+label+' got '+title)
  })
}

// Check consecutive MPEG Layer III frames after the optional ID3 tag. Headers
// cannot validate pronunciation, comprehensibility or the audio's actual words.
const audio = new Map()
function checkClip(q) {
  const file=env.CourseAudio[q.audio]
  assert.match(file||'',/^audio\/lesson\/[a-z0-9-]+\.mp3$/,q.key+' offline audio')
  const bytes=read(file)
  let i=bytes.toString('ascii',0,3)==='ID3' ? 10+bytes.subarray(6,10).reduce((a,x)=>a*128+x,0) : 0
  let seconds=0
  while(i+4<=bytes.length && bytes[i]===255 && (bytes[i+1]&0xe6)===0xe2) {
    const version=(bytes[i+1]>>3)&3
    const speed=version===3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]
      : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]
    const bitrate=speed[bytes[i+2]>>4]
    const hz=[44100,48000,32000][(bytes[i+2]>>2)&3]/[4,0,2,1][version]
    assert(bitrate && hz && Number.isFinite(hz),q.key+' invalid frame')
    const samples=version===3 ? 1152 : 576
    i+=Math.floor(samples*125*bitrate/hz)+((bytes[i+2]>>1)&1)
    assert(i<=bytes.length,q.key+' truncated frame')
    seconds+=samples/hz
  }
  assert(seconds>0.1,q.key+' empty or unreadable MPEG frames')
  for (const [other,clip] of audio) assert(!bytes.equals(clip),q.key+' duplicates '+other)
  audio.set(q.key,bytes)
  return file
}

// Drive the actual Study click handler. Reset the synthetic profile between
// paths, without loading storage or extracting a second copy of its filters.
async function click(path) {
  listeners.click({target:{closest:()=>({dataset:{path}})}})
  await new Promise(resolve=>setImmediate(resolve))
}
async function queue(i,n,action) {
  env.data={}
  await click('unit/'+i+'/'+n)
  await click(action)
  const session=env.data.course.session
  assert.equal(session?.kind,action==='testout'?'Test out':'Lesson',packs[i].id+'/'+n+' '+action)
  return session
}
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'')
const cue=q=>normalize(q.prompt.replace(/^(Transfer|Delayed recall) · (\d+\.\d+ · )?/i,''))+'|'+normalize(q.audio||'')
const reserved=q=>/^Delayed\b/i.test(q.prompt)
const transfer=q=>/^Transfer\b/i.test(q.prompt)
const rows=[], bank=[], headingHints=[], repeats=[], seen=new Map()
for (const [i,p] of packs.entries()) {
  const script=['hira','kata'].includes(p.id)
  const field=p.id.startsWith('field-')
  for (const [n,u] of p.units.entries()) {
    const unit=p.id+'/'+n
    const qs=u.questions.map((q,j)=>({...q,unit,key:unit+'/'+j,chapter:p.id,section:u.title}))
    bank.push(...qs)
    for(const value of [u.title,u.example,u.explain,u.meaning]) assert(value?.trim(),unit+' content')
    const lesson=await queue(i,n,'start')
    const normal=qs.filter(q=>!reserved(q))
    assert.deepEqual(Array.from(lesson.queue,q=>q.key),Array.from(normal,q=>q.key),unit+' practice order')
    const test=await queue(i,n,'testout')
    const bySkill={}
    const clips=[]
    for(const q of qs) {
      assert(q.prompt?.trim() && q.feedback?.trim() && q.answers?.length,q.key+' content')
      assert.notEqual(normalize(q.feedback),normalize(q.prompt),q.key+' echoed prompt')
      assert(!q.answers.some(a=>normalize(a)===normalize(q.feedback)),q.key+' feedback only repeats answer')
      const check=input=>env.StrictGrade.check({...q,complete:!!(q.complete||q.choices)},input).verdict
      for(const a of q.answers) assert.equal(check(a),'correct',q.key+' model '+a)
      if(q.choices) assert.equal(q.choices.filter(a=>check(a)==='correct').length,1,q.key+' ambiguous choices')
      if(q.skill==='listening') clips.push(checkClip(q))
      if(q.skill==='speaking') assert(!q.complete && !q.choices,q.key+' open speech')
      const group=bySkill[q.skill]??={practice:0,transfer:0,delayed:0,choice:0,open:0}
      group[reserved(q)?'delayed':transfer(q)?'transfer':'practice']++
      if(q.choices) group.choice++
      if(!q.complete&&!q.choices) group.open++
      if(!script) {
        if(seen.has(cue(q)) && (transfer(q)||reserved(q))) repeats.push([seen.get(cue(q)),q.key])
        seen.set(cue(q),q.key)
      }
    }
    if(!script&&!field) {
      for(const skill of skills) assert(normal.some(q=>q.skill===skill),unit+' missing '+skill)
      assert(normal.some(transfer) && qs.some(reserved),unit+' missing transfer or delayed form')
    }
    if(script) for(const skill of ['kana reading','kana spelling']) assert(bySkill[skill],unit+' '+skill)
    if(field) {
      for(const objective of keys.filter(k=>k.startsWith(p.id.at(-1)+'.'))) {
        const pair=qs.filter(q=>q.objective===objective)
        const a=pair.find(transfer), b=pair.find(reserved)
        assert(a && b && a.skill===b.skill && cue(a)!==cue(b),unit+' pair '+objective)
      }
    }
    const practiceCues=new Set(normal.map(cue))
    const fresh=test.queue.filter(q=>!practiceCues.has(cue(q)))
    // Count genuine replacements in the shipping controller, after shuffling.
    // A renamed lesson cue or a reused listening clip cannot earn a new ID.
    if (!script && !field) {
      assert.equal(fresh.length,3,unit+' distinct written checks')
      assert.deepEqual(Array.from(fresh,q=>q.skill).sort(),['grammar','practice','reading'],unit)
      assert.equal(test.queue.filter(q=>q.formId).length,3,unit+' alternate IDs')
      for (const q of fresh) {
        const original = normal.find(row => row.key===q.key)
        assert.equal(original?.skill, q.skill, q.key+' objective')
        assert.equal(q.formId,'v1/'+q.key)
        assert.equal(q.audio,undefined,q.key+' unexpected audio')
        assert(q.feedback?.trim() && q.complete,q.key+' closed alternate')
        const check=input=>env.StrictGrade.check(q,input).verdict
        for (const value of q.answers) assert.equal(check(value),'correct',q.key+' variant')
        if (q.choices) assert.equal(q.choices.filter(c=>check(c)==='correct').length,1,q.key+' options')
      }
    }
    for (const [pos,q] of test.queue.entries()) {
      assert(!reserved(q),q.key+' exposes a delayed task during test-out')
      test.pos=pos
      const title=env.Study.view().match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]||''
      if(!q.choices && q.answers.some(a=>title.split(/\s+·\s+/).some(part=>part.trim()===a)))
        headingHints.push(q.key)
    }
    rows.push({unit,title:u.title,bySkill,clips,questions:qs.length,testOut:test.queue.length,
      distinctTestOut:fresh.length,transfer:qs.filter(transfer).length,delayed:qs.filter(reserved).length})
  }
}

const history=[]
for(const q of bank.filter(q=>!reserved(q)&&!q.free&&!q.assisted&&q.skill!=='speaking')) {
  history.push({key:q.key,unit:q.unit,skill:q.skill,at:0,verified:true,verdict:'correct',
    choice:!!q.choices,plays:q.audio?1:0,source:q.audio?'packaged speech':'text'})
}
const week=7*86400000
const due=t=>Array.from(env.Followup.due({events:history},bank,t),q=>q.key).sort()
assert.deepEqual(due(week-1),[],'Early follow-up')
assert.deepEqual(due(week),bank.filter(reserved).map(q=>q.key).sort(),'Unreachable or unexpected follow-up')
const summary={
  sections:rows.length,questions:bank.length,offlineListening:audio.size,
  feedbackTexts:new Set(bank.map(q=>q.feedback)).size,
  firstTransfer:bank.filter(transfer).length,delayed:due(week).length,
  testOut:rows.reduce((n,r)=>n+r.testOut,0),distinctTestOut:rows.reduce((n,r)=>n+r.distinctTestOut,0),
  repeatedCues:repeats,possibleAnswerInTestHeading:headingHints
}
if(process.argv.includes('--json')) console.log(JSON.stringify({summary,rows},null,2))
else {
  console.table(rows.filter(r=>/^(lesson|advanced|field)-/.test(r.unit)).map(r=>({
    unit:r.unit,skills:Object.keys(r.bySkill).join(', '),audio:r.clips.length,
    transfer:r.transfer,delayed:r.delayed,newTestOut:r.distinctTestOut,testOut:r.testOut
  })))
  console.log('Structural coverage only. Prompt differences do not establish transfer or speech quality.',summary)
}

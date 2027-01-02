// Course attempts and drills share the profile transaction, with distinct skill histories.
;(() => {
  'use strict'
  window.CourseFixes?.(Course,Kana)
  window.AnswerRepairs?.(Course,Kana)
  const esc=escapeText
  const packs=()=>[...Kana.charts,...Course,...(window.FieldTasks||[])]
  const state=()=>data.course??=( {events:[],completed:[],ratings:{},settings:{threshold:90,order:'book',typing:false,writing:false,
    mix:false,script:'system',maxDays:60,policy:'adaptive',interval:7,retries:1,feedback:true},overrides:[]} )
  const act=(action,title,style='secondary')=>`<button type="button" class="${style}" data-path="${esc(action)}">${esc(title)}</button>`
  const card=body=>'<section class="card section">'+body+'</section>'
  const heading=(label,title)=>'<div>'+marker(esc(label))+'<h1>'+esc(title)+'</h1></div>'
  const label=(key,value)=>'<div><small>'+esc(key)+'</small><b>'+esc(value)+'</b></div>'
  const facts=items=>'<div class="facts">'+items.map(pair=>label(...pair)).join('')+'</div>'
  const opts=(values,current)=>Object.entries(values).map(([key,name])=>option(key,name,key===String(current))).join('')
  let tab='path', which=0, message='', saving=false
  const questions=()=>packs().flatMap(p=>p.units.flatMap((u,n)=>u.questions.map((q,i)=>({
    ...q,key:p.id+'/'+n+'/'+i,unit:p.id+'/'+n,chapter:p.id,section:u.title
  }))))
  const identity=q=>q.key
  const reviewKey=key=>key.replace(/\/alternate$/,'/recognition')
  const baseKey=key=>key.replace(/\/(?:alternate|reading|recognition)$/,'')
  const bankFor=items=>new Map(items.map(q=>[q.key,q]))
  function independent(e,bank){
    const q=bank.get(baseKey(e.key))
    if(!q||e.unit!==q.unit||q.free||q.assisted||e.skill==='speaking'||e.verified!==true||
      !['correct','incorrect'].includes(e.verdict)||e.assisted||e.selfChecked||e.selfRated||
      e.hinted||e.skipped||e.readInstead||e.unverified)return false
    if(e.key!==q.key)return e.skill==='recognition'&&e.choice===true&&q.skill==='kana spelling'&&!e.key.endsWith('/reading')
    if(q.skill!==e.skill||e.choice&&!q.choices)return false
    return e.skill!=='listening'||(Number.isInteger(e.plays)&&e.plays>0&&
      ['recording','packaged speech','device speech'].includes(e.source))
  }
  function latest(list){
    const byKey=new Map()
    for(const e of list)if((byKey.get(e.key)?.at??-Infinity)<=e.at)byKey.set(e.key,e)
    return byKey
  }
  function independentHistory(events,items){
    const bank=bankFor(items)
    return latest(events.filter(e=>independent(e,bank)))
  }
  // Count only prompts the ordinary review route can actually open. Reserved
  // questions are used once, exclusively by the seven-day check.
  function due(){
    const events=state().events,now=Date.now()
    if(!events.some(e=>e.due&&e.due<=now))return []
    const bank=bankFor(questions())
    const scheduled=new Map()
    for(const e of events){
      if(e.verified!==true&&e.verdict!=='skipped')continue
      const key=reviewKey(e.key),q=bank.get(baseKey(key))
      if(!q||q.free||q.skill==='speaking'||window.Followup?.reserved(q))continue
      if(key.endsWith('/reading')){
        if(q.skill!=='listening'||e.skill!=='reading')continue
      }else if(key.endsWith('/recognition')){
        if(q.skill!=='kana spelling'||e.skill!=='recognition'||e.choice!==true)continue
      }else if(e.skill!==q.skill)continue
      if((scheduled.get(key)?.at??-Infinity)<=e.at)scheduled.set(key,e)
    }
    return [...scheduled.values()].filter(e=>e.due&&e.due<=now)
      .sort((a,b)=>a.due-b.due||Number(b.verified)-Number(a.verified))
  }
  function entry(){
    if(data.run)return ''
    const prior=data.course
    const count=prior?due().length:0
    return `<section class="study-start"><div>${marker('Japanese course · GENKI I')}
      <h2>${prior?.session?'Continue your activity':prior?'Your course':'Start learning'}</h2>
      <p>${prior?prior.completed.length+' sections completed · '+count+' checks due':'Kana, grammar and everyday conversation'}</p></div>
      <div class="actions">${primary('course',prior?.session?'Resume course':'Open course')}
      ${act('assess','Check my level')}</div></section>`
  }
  function unitKey(pack,n){return pack.id+'/'+n}
  function listUnits(){
    return packs().flatMap((p,i)=>p.units.map((unit,n)=>({pack:p,i,unit,n,key:unitKey(p,n)})))
  }
  function pathOrder(){
    const items=listUnits()
    if(state().settings.order==='kana')return items
    const [h,k,...rest]=packs()
    const [a,b,c,d,e]=rest
    return [a,b,h,c,k,d,e,...rest.slice(5)].filter(Boolean).flatMap(p=>items.filter(v=>v.pack===p))
  }
  function nextUnit(){
    const s=state(),order=pathOrder()
    const start=order.findIndex(item=>item.key===s.start)
    return order.slice(Math.max(start,0)).find(u=>!s.completed.includes(u.key)&&!s.overrides.includes(u.key))
  }
  function readiness(){
    const s=state(),items=questions().filter(q=>['hira','kata'].includes(q.chapter))
    const byKey=independentHistory(s.events,items)
    const parts=[['Hiragana',q=>q.chapter==='hira'&&q.skill==='kana reading'&&q.audio?.length===1],
      ['Katakana',q=>q.chapter==='kata'&&q.skill==='kana reading'&&q.audio?.length===1],
      ['Combinations',q=>q.skill==='kana reading'&&q.audio?.length>1]]
    if(s.settings.typing)parts.push(['Spelling',q=>q.skill==='kana spelling'])
    const stats=parts.map(([title,test])=>{
      const group=items.filter(test)
      const answers=group.map(q=>byKey.get(q.key)).filter(Boolean).sort((a,b)=>b.at-a.at)
      const last=answers.slice(0,10)
      const right=last.filter(e=>e.verdict==='correct').length
      return {title,group,last,answers,right,pass:last.length===10&&right*10>=s.settings.threshold}
    })
    return {stats,ready:stats.every(x=>x.pass)}
  }
  function home(){
    const s=state(),dueCount=due().length,next=nextUnit(),readyFor=readiness()
    const fresh=window.Followup?.due(s,questions()).length||0
    const recommend=fresh?'Try a new seven-day check before reviewing the topic.':
      dueCount?'A delayed review is ready. Recall it before seeing the lesson again.':
      next?next.pack.title+' · '+next.unit.title:'Choose a fresh challenge or return to an earlier activity.'
    const grouped=packs().map((p,i)=>{
      const done=p.units.filter((u,n)=>s.completed.includes(unitKey(p,n))).length
      return `<button class="card" data-path="pack/${i}">${marker(i<2?'Writing system':i<7?'GENKI I · 3rd edition':'Beyond the lesson')}
        <strong>${esc(p.title)}</strong><small>${done} of ${p.units.length} sections complete</small>
        <progress max="${p.units.length}" value="${done}"></progress></button>`
    }).join('')
    return heading('Learning path','Japanese course')+card(`<div class="kicker">Recommended next</div><h2>${esc(recommend)}</h2>
      <p>${s.settings.order==='book'?'Hiragana with Lesson 1 · Katakana with Lesson 2':'Both scripts first'} · You can open any section below.</p>
      <div class="actions">${fresh?act('followup','New follow-ups · '+fresh,'primary'):''}${dueCount?act('due','Review '+dueCount+' checks',fresh?'secondary':'primary'):''}${next?act('recommended/'+next.i+'/'+next.n,'Start learning',dueCount||fresh?'secondary':'primary'):''}
      ${act('assess','Check my level')}${act('timetable','Plan a session')}</div>`)+
      (s.assessment?card('Paused skill check · '+act('resumeCheck','Continue assessment')):'')+
      (window.Guidance?.view({data,log,units:listUnits(),questions:questions(),readiness:readiness()})||'')+
      '<div class="course-menu">'+grouped+'</div>'+card('<h2>Reading without rōmaji</h2>'+
      facts(readyFor.stats.map(t=>[t.title,t.right+' / '+t.last.length]))+
      '<p>'+ (readyFor.ready?'Initial check passed. Try a new Lesson 3 phrase.':'Aim for '+s.settings.threshold+'% on ten different prompts per area. A gap stays available for practice as you advance.')+'</p>'+act('kanaCheck','Check selected gaps')+act('options','Change goals')+act('guidance','Progression settings'))
  }
  function packView(){
    const s=state(),p=packs()[which], events=independentHistory(s.events,questions())
    const vocab=which>=4&&which<=6?data.lists.map((l,i)=>l.id?.startsWith('genki3-'+(which-4)+'-')?act('words/'+i,l.name.split(' · ').at(-1)):'').join(''):''
    return heading('Course',p.title)+act('path','← All activities')+
      (vocab?card('<h2>Vocabulary preparation</h2><p>Choose a group to practise first or go directly to a lesson section.</p><div class="actions">'+vocab+'</div>'):'')+
      card(p.units.map((u,n)=>{
        const key=unitKey(p,n)
        const count=u.questions.filter((q,i)=>events.get(key+'/'+i)?.verdict==='correct').length
        const status=s.completed.includes(key)?'Completed':s.overrides.includes(key)?'Skipped':'Open'
        return `<button class="unit" data-path="unit/${which}/${n}"><span class="num">${n+1}</span>
          <span>${esc(u.title)}<small>${status} · ${count} verified correct of ${u.questions.length} prompts</small></span>→</button>`
      }).join(''))
  }
  // GENKI I, third edition. Only locators verified in the publisher's
  // syllabus, guide and errata are shown. See GENKI-REFERENCES.md.
  function companion(item){
    const chapter=item.pack.id
    const lesson=/^lesson-([123])$/.exec(chapter)?.[1]
    const common={
      hira:'Lesson 1 · Workbook charts pp. 11–12 and handwriting pp. 121–127.',
      kata:'Lesson 2 · Workbook charts pp. 23–24 and handwriting pp. 128–132.',
      'lesson-1':'Vocabulary pp. 39–40 · tracks K01-07 and K01-08. Textbook practice I-C p. 47 and III-A p. 50.',
      'lesson-2':'Textbook p. 65 · number pronunciation. Practice VIII-B p. 76.',
      'lesson-3':'Textbook practice IV-B p. 97 and IV-D p. 98.',
      kanji:'Lesson 3 · Reading and Writing, daily activities.'
    }[chapter]
    if(!common)return ''
    const exact={
      'lesson-1/2':'Workbook p. 18, exercise I, item 3.',
      'lesson-2/3':'Workbook p. 28, exercise II.',
      'lesson-2/6':'Workbook p. 31, exercise C, item 1.',
      'lesson-3/0':'Textbook p. 87.',
      'lesson-3/1':'Textbook p. 88.',
      'lesson-3/2':'Textbook p. 88.'
    }[item.key]
    return '<details><summary>GENKI I · third edition'+(lesson?' · Lesson '+lesson+', Grammar '+(item.n+1):'')+
      '</summary>'+(exact?'<p>'+exact+'</p>':'')+'<p>In this lesson · '+common+'</p>'+
      '<small>Selected publisher references. Printing corrections may apply. The app uses its own examples.</small></details>'
  }
  function bookIndex(){
    const pages=state().bookPages||[]
    const units=listUnits()
    const links=units.map(u=>{
      const count=pages.filter(p=>p.unit===u.key).length
      return count?act('unit/'+u.i+'/'+u.n,u.pack.title+' · '+u.unit.title+' ('+count+')'):''
    }).join('')
    return heading('Private references','My textbook pages')+
      card('<p>Open a section to read or edit your saved pages. To add a page, open its section and choose Add textbook page.</p>'+
      (links?'<div class="actions">'+links+'</div>':'<p>No pages attached to this course yet.</p>')+
      act('path','Browse course')+act('tools','Back to tools'))
  }
  function overview(item){
    const u=item.unit
    const pages=(state().bookPages||[]).filter(p=>p.unit===item.key)
    return heading(item.pack.title,u.title)+card(`<p>${esc(u.explain)}</p>
      <div class="chart"><strong lang="ja">${esc(u.example)}</strong><span>${esc(u.meaning)}</span></div>
      <div class="actions">${act('playExample','Listen to example')}${act('start','Practise','primary')}${act('testout','Test out')}</div>
      <p id="soundNote" role="status"></p><small>Practice includes this example. Test-out uses a fresh prompt where available. Any help is recorded separately.</small>`)+
      card('<h2>My textbook</h2><p>Add a page photo or notes for this section. Only the text you confirm is saved. Your references do not change the course answer key.</p>'+
        companion(item)+act('textbook',pages.length?'Manage textbook pages ('+pages.length+')':'Add textbook page')+
        pages.map(p=>'<details class="book-reference"><summary>'+esc(p.label)+'</summary><div dir="auto">'+esc(p.text)+'</div>'+
          act('bookWords/'+p.id,'Review as vocabulary')+'</details>').join(''))+
      card('<div class="actions">'+act('pin','Start my path here')+act('skipUnit','Skip this section')+act('pack/'+item.i,'← Lesson')+'</div>')
  }
  function assessment(){
    const skills=[...new Set(questions().map(q=>q.skill))]
    return heading('Placement','Check my level')+(window.Placement?.panel(data,questions())||'')+card(`<p>Choose one or more skills. You can pause after any prompt. Free speaking and writing remain practice when a response cannot be verified.</p>
      <label>My starting point<select id="level">${opts({unknown:'Unsure',new:'New learner',some:'Returning',upper:'Experienced'},state().level)}</select></label>
      <div class="fields">${skills.map(k=>`<label><input type="checkbox" name="testSkill" value="${esc(k)}" checked> ${esc(k)}</label>`).join('')}</div>
      <div class="actions">${act('short','Quick check','primary')}${act('full','Full check')}${act('self','Save rating only')}</div>
      <p>A quick check samples up to three prompts per skill. A full check includes each available section for the chosen skills. Unsupported evidence stays unverified.</p>`)
  }
  function options(){
    const settings=state().settings
    const choose=(name,caption,values)=>`<label>${caption}<select data-config="${name}">${opts(values,settings[name])}</select></label>`
    const toggle=(key,caption)=>`<label><input type="checkbox" data-config="${key}" ${settings[key]?'checked':''}> ${caption}</label>`
    const amount=(name,label,min,max)=>`<label>${label} <input data-config="${name}" type="number" min="${min}" max="${max}" value="${settings[name]}"></label>`
    return heading('Study preferences','Learning goals')+card(
      choose('order','Path',{book:'Follow GENKI',kana:'Both scripts first'})+
      choose('script','Input',{system:'Device keyboard',board:'Built-in keyboard',roman:'Rōmaji conversion',avoid:'Recognition'})+
      '<p>Recognition lets you choose a kana answer instead of typing it. For Japanese typing, add Japanese under your device’s keyboard languages. Try gakkou → がっこう. On a computer, choose Japanese input and enable hiragana. You can change methods during a task.</p>'+
      toggle('typing','Include spelling in the kana recommendation')+
      amount('threshold','Readiness %',50,100)+amount('interval','Delayed verification in days',1,365)+
      amount('maxDays','Longest review interval in days',1,730)+
      choose('policy','Correction',{adaptive:'Adaptive',uniform:'Fixed interval',manual:'Manual retry'})+
      amount('retries','Extra attempts after a miss',0,5)+toggle('mix','Add an original sentence at the end of practice')+
      toggle('selfCheck','Offer personal ratings on ungraded answers')+
      '<p>For a free response, choose Compare instead. Original sentences and personal ratings stay separate from grades and review dates.</p>'+toggle('feedback','Explain corrections immediately')+
      choose('source','Example audio',{native:'Recording first',device:'Device first',clips:'Clips only'})+
      choose('listen','Listening checks',{all:'Local speech',recorded:'Clip required'})+
      '<p>Device first prefers a local Japanese voice. Clips only and Clip required use the original recordings when available. Local speech also allows downloaded synthetic examples and speech from your device.</p>'+
      '<p>These settings apply to future attempts. Original experiment results are preserved.</p>')+
      (window.Disputes?.controls(state(),questions())||'')
  }
  function report(){
    const s=state(),events=s.events
    const counts=new Map(),bank=bankFor(questions())
    for(const e of events){
      const row=counts.get(e.skill)||{n:0,ok:0,delay:0,held:0,fresh:0,open:0}
      if(independent(e,bank)){
        row.n++
        if(e.verdict==='correct')row.ok++
        if(e.delayed){row.delay++;if(e.verdict==='correct')row.held++}
        if(e.transfer&&e.verdict==='correct')row.fresh++
      }else row.open++
      counts.set(e.skill,row)
    }
    const seen=latest(events.filter(e=>independent(e,bank)))
    return heading('Evidence','Course progress')+
      card('<h2>Textbook progress</h2>'+facts(packs().filter(p=>p.id.startsWith('lesson-')).map(p=>[p.title,p.units.filter((u,n)=>s.completed.includes(unitKey(p,n))).length+' / '+p.units.length]))+
      '<p>Completion tracks the course checklist. A missed review adds practice while completed sections stay complete.</p>')+
      card('<h2>Independent performance</h2><p>Correct / checked · delayed correct / checked · successful applications in new situations · assisted or ungraded attempts</p>'+
      ([...counts].map(([k,r])=>'<div class="line"><strong>'+esc(k)+'</strong><span>'+r.ok+'/'+r.n+' · '+r.held+'/'+r.delay+' · '+r.fresh+' · '+r.open+'</span></div>').join('')||'No attempts yet.')+
      '<p>'+due().length+' checks due. An unanswered follow-up leaves retention unknown.</p>'+act('due','Review due items'))+
      card('<h2>Kana coverage</h2>'+readiness().stats.map(t=>'<details><summary>'+t.title+' · '+t.answers.length+' of '+t.group.length+' checked</summary>'+
        t.group.map(q=>{const item=seen.get(q.key);return esc(q.audio||q.answers[0])+' · '+(!item?'untested':item.verdict!=='correct'?'review':item.delayed?'verified later':'correct once')}).join('　')+'</details>').join(''))+
      (window.Disputes?.report(s,questions())||'')+
      (window.Followup?.view(s,questions())||'')+
      card('<h2>Recent activity</h2>'+events.slice(-35).reverse().map(e=>activityDetail(e,bank)).join(''))
  }
  function activityDetail(e,bank){
    const section=(title,value)=>value?'<p><b>'+esc(title)+'</b> '+esc(String(value))+'</p>':''
    const original=e.original?section('Original grade',e.original)+section('Initial explanation',e.originalReason)+section('Initial schedule',e.originalRationale):''
    const rating=e.selfChecked?section('Personal rating',e.rating):''
    const key=Array.isArray(e.reference)?e.reference.join(' / '):''
    const support=e.assisted?'Assisted practice':e.original?'Disputed attempt':!e.verified?'Ungraded practice':independent(e,bank)?'Independent attempt':'Evidence incomplete'
    return '<details><summary>'+esc(e.skill)+' · '+esc(e.verdict)+' · '+date(e.at)+'</summary>'+
      section('Prompt',e.prompt)+section('Your response',e.input)+section('Reference',key)+original+rating+
      section('Feedback',e.reason)+section('Explanation',e.explanation)+section('Next practice',e.rationale)+
      '<small>'+support+' · '+esc(e.source)+' · '+esc(e.inputMode)+' · '+duration(e.ms)+
      (e.due?' · Next '+date(e.due):'')+'</small></details>'
  }
  function activities(){
    const n=nextUnit(),count=due().length
    const result=[]
    if(count)result.push({id:'due',title:'Delayed checks',category:'review',minutes:Math.min(20,count),reason:count+' delayed checks ready.'})
    if(n)result.push({id:'unit/'+n.i+'/'+n.n,title:n.unit.title,category:'lesson',minutes:8,reason:'Next in your chosen course sequence.'})
    const bank=bankFor(questions())
    const heard=state().events.filter(e=>e.skill==='listening'&&independent(e,bank)).sort((a,b)=>a.at-b.at).slice(-5)
    result.push({id:'ear',title:'Listen and respond',category:'listening',minutes:5,reason:heard.length?
      heard.filter(e=>e.verdict==='incorrect').length+' misses across '+heard.length+' recent checks.':'Establish your listening level.'})
    result.push({id:'vocab',title:data.lists[data.selected].name,category:'vocab',minutes:5,reason:'Practise the current vocabulary list.'})
    return result
  }
  function view(){
    const s=state()
    const buttons={path:'Course',assess:'Placement',timetable:'Session',report:'Results',tools:'Tools',options:'Preferences'}
    const pages={path:home,bookIndex,pack:packView,assess:assessment,options,report,overview:()=>overview(currentUnit()),
      session:task,summary:summaryView,timetable:()=>window.Budget?.view(data,activities())||'Planner unavailable.',tools:toolsView}
    if(s.session&&tab==='path')tab='session'
    if(tab==='session'&&!s.session)tab='path'
    const tabs=Object.entries(buttons).map(([k,v])=>`<button data-path="${k}" aria-pressed="${tab===k}">${v}</button>`).join('')
    const resume=s.session&&tab!=='session'?card('Activity in progress. '+act('resume','Resume','primary')+act('end','Finish early')):''
    return '<div class="path"><div class="tabs">'+tabs+'</div>'+resume+
      (message?'<p class="note" role="status">'+esc(message)+'</p>':'')+pages[tab]()+'</div>'
  }
  function toolsView(){
    return heading('This device','Study tools')+
      card('<h2>Personal material</h2><p>Preview your entries and choose what to save. Study imported vocabulary in the library.</p><div class="actions">'+act('import','Import material','primary')+act('bookIndex','My textbook pages')+act('outcomes','Import times')+act('voice','Recordings')+act('packs','Offline downloads')+'</div>')+
      card('<h2>Progress and recovery</h2><p>Preview a backup before switching profiles. Research summaries are separate from personal backups.</p><div class="actions">'+act('recovery','Back up or transfer')+act('handoff','Device continuity')+act('research','Research and privacy')+act('abilities','Word skills')+act('workshop','Use words in context')+act('listening','Listening lab')+'</div>')+
      card('<h2>About this course</h2><p>Use these activities independently or alongside GENKI I, third edition. Course references are optional. All graded checks are tied to the specific skill and prompt. Voice practice can be completed without an account or saved audio.</p>'+act('options','Course preferences')+act('guidance','Progression settings'))
  }
  function currentUnit(){return listUnits().find(u=>u.key===state().unit)}
  function current(){
    const session=state().session
    return session?.queue[session.pos]
  }
  function begin(queue,kind,unit=null){
    const s=state()
    if(!queue.length){message='No eligible prompts right now.';return}
    if(kind==='Placement'&&s.assessment){
      message='Continue your paused assessment before starting another.'
      tab='path'
      return
    }
    if(s.session){message='Resume or finish your current activity first.';return}
    const now=Date.now()
    const limits=s.settings
    s.session={queue:queue.map(q=>({...q,choices:q.choices?shuffled(q.choices):null})),pos:0,
      kind,unit,at:now,started:now,results:[],mode:limits.script,grade:null,elapsed:0,active:now,version:1}
    if(window.Packs?.version)s.session.courseVersion=window.Packs.version
    tab='session'
    setPrompt()
  }
  function pause(){
    const s=data.course?.session
    if(s?.active){s.elapsed+=Math.max(0,Date.now()-s.active);s.active=0;return save()}
  }
  let deviceStart=null
  function speechStarted(id){
    if(id!==playId)return
    changePlayback(id,'started','device speech')
    deviceStart?.()
  }
  function speechEnded(id){
    changePlayback(id,'completed')
  }
  function played(){
    const node=document.getElementById('soundNote')
    const run=state().session
    if(run&&current()?.skill==='listening'&&!run.grade&&!run.text&&run.plays&&run.source){
      if(node)node.textContent='Replay unavailable. Your earlier playback still counts.'
      return
    }
    if(run&&current()?.skill==='listening'&&!run.grade&&!run.text){run.source='';save()}
    if(node)node.textContent='Playback unavailable. Choose “Read instead” to practise without a listening score.'
  }
  function needsPack(run){
    return !!(run?.courseVersion&&window.Packs?.version&&run.courseVersion!==window.Packs.version&&!window.Packs.accepts?.(run.courseVersion))
  }
  function sound(text,assessment=false){
    stopAudio()
    const id=playId
    deviceStart=null
    const s=state()
    const clip=nativeReadings.get(text)
    const packaged=Object.hasOwn(window.CourseAudio||{},text) ? window.CourseAudio[text] : null
    const local=window.LessonSpeech||window.speechSynthesis?.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('ja'))
    const node=document.getElementById('soundNote')
    const session=s.session
    const prompt=current()
    if(assessment&&needsPack(session)){
      if(node)node.textContent='This saved activity requires course '+session.courseVersion+'. Check Offline downloads in Tools.'
      return
    }
    function confirmSource(source,label){
      if(id!==playId)return
      if(node)node.textContent=label
      if(assessment&&session&&session===state().session&&current()===prompt&&!session.grade&&!session.text){
        session.source=source
        session.plays++
        save()
      }
    }
    const useClip=clip&&(assessment&&s.settings.listen==='recorded'||s.settings.source!=='device'||!local)
    if(packaged&&!useClip&&s.settings.source!=='clips'&&(!assessment||s.settings.listen!=='recorded')&&(s.settings.source!=='device'||!local)){
      const url=window.LessonSpeech?LessonSpeech.clip(packaged):packaged
      if(!url)return played()
      activeClip=new Audio(url)
      activeClip.onerror=()=>{if(id===playId)played()}
      activeClip.play().then(()=>confirmSource('packaged speech','Downloaded synthetic example')).catch(()=>{if(id===playId)played()})
      return
    }
    if(useClip){
      const url=window.LessonSpeech?LessonSpeech.clip(clip):'audio/'+clip+'.mp3'
      if(!url)return played()
      activeClip=new Audio(url)
      activeClip.onerror=()=>{if(id===playId)played()}
      activeClip.play().then(()=>confirmSource('recording','Course recording')).catch(()=>{if(id===playId)played()})
      return
    }
    if(s.settings.source==='clips'||assessment&&s.settings.listen==='recorded')return played()
    if(window.LessonSpeech){
      deviceStart=()=>{deviceStart=null;confirmSource('device speech','Device speech · Japanese')}
      readAloud(text,'ja',id)
    }
    else if(local){
      const u=new SpeechSynthesisUtterance(text)
      u.lang='ja-JP'
      u.voice=local
      u.onstart=()=>confirmSource('device speech','Device speech · Japanese')
      u.onerror=()=>{if(id===playId)played()}
      window.speechSynthesis.speak(u)
    }else return played()
    if(node)node.textContent='Device speech · Japanese'
    return
  }
  function task(){
    const s=state().session,q=current()
    if(!q)return home()
    const info=s.grade, oral=q.skill==='speaking', spelling=q.skill==='kana spelling'
    const independent=s.kind==='Test out'||s.kind==='Placement'
    const defer=independent&&s.pos+1<s.queue.length
    const useChoice=!!q.choices||spelling&&!!s.alternatives
    const audio=q.skill==='listening'
    const missing=audio&&needsPack(s)&&!s.text&&!info
    const bank=q.choices||(useChoice?s.alternatives:[])
    const script=q.script||'hiragana'
    const english=q.skill==='reading'||q.skill==='kana reading'
    const modeMenu='<label>Answer method<select id="inputMode">'+opts({system:'System keyboard',board:'Kana keyboard',roman:'Rōmaji conversion',avoid:'Study with less typing'},s.mode)+'</select></label>'
    const controls=oral?'<div class="actions">'+act('record','Record and compare')+act('model','Show a model reply','primary')+'</div>':
      useChoice?'<div class="choices">'+bank.map((o,i)=>act('answer/'+i,o,'')).join('')+'</div>':
        `<label>Answer<input id="courseAnswer" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(s.draft||'')}"></label>
        ${!english?modeMenu:''}${!english&&s.mode==='board'?Kana.keyboard(s.script||script)+act('switchScript','Switch script'):''}
        ${!english&&s.mode==='roman'?'<small>Convert to kana and review the resulting spelling before checking.</small>'+act('convert','Convert to kana'):''}
        <div class="actions">${act('check','Check answer','primary')}${act('model','Compare instead')}</div>`
    const result=info&&defer?`<div class="chart" role="status">
      <h2>Response saved</h2>
      <p>Review your answers together at the end. Earlier explanations can give away a later answer.</p>
      <div class="actions">${act('next','Continue','primary')}${info.verified?act('dispute','Flag this grade'):''}</div></div>`:info?`<div class="chart" role="status"><h2 class="${info.verdict==='correct'?'checked':info.verdict==='incorrect'?'incorrect':''}">${esc(info.close?'Close · incorrect':info.verdict==='unverified'?'Compare your response':info.verdict==='skipped'?'Skipped':info.verdict==='correct'?'Correct':'Incorrect')}</h2>
        ${info.original?'<p>Original grade · '+esc(info.original)+' · '+esc(info.originalReason||'')+'</p>':''}
        ${info.selfChecked?'<p>Personal rating · '+esc(info.rating)+'</p>':''}
        ${info.input?'<p>Your response · '+esc(info.input)+'</p>':''}
        ${state().settings.feedback===false?'<details><summary>Show explanation and reference</summary>':''}
        ${info.original?window.Disputes?.panel(info,state())||'':''}
        <small>Reference</small><strong>${esc(q.answers.join(' / '))}</strong>
        <p>${esc(info.reason)} ${esc(q.feedback)}</p><small>${esc(info.rationale||'')}</small>
        ${state().settings.feedback===false?'</details>':''}</div>
        <div class="actions">${act('next','Continue','primary')}${act('modelAudio','Hear the model')}${info.verified?act('dispute','Flag this grade'):''}
        ${!info.verified&&(state().settings.selfCheck??info.original)?act('selfCheck','Optional self-check'):''}
        ${s.kind==='Lesson'&&info.verdict==='incorrect'&&state().settings.policy==='manual'&&!info.requestedRetry&&(q.retryCount||0)<state().settings.retries?act('retry','Add another attempt'):''}</div>`:''
    return heading(q.skill,s.kind==='Placement'?'Skill check':s.kind==='Test out'?'Independent check':q.skill==='reading'||q.skill==='writing'?'Japanese practice':q.section)+card(`
      <div class="line"><small>Step ${s.pos+1} of ${s.queue.length}</small>${act('pauseCourse','Save and close')}</div>
      <progress max="${s.queue.length}" value="${s.pos+1}"></progress>
      <div class="task">${esc(q.prompt)}</div>
      ${missing?'<p role="status">This listening check needs course '+esc(s.courseVersion)+'. Save and close to check Offline downloads in Tools. Reading the transcript gives practice only.</p>'+act('showText','Read instead'):audio&&!info&&!s.text?'<div class="actions">'+act('audio','Play Japanese','primary')+act('showText','Read instead')+'</div>':''}
      <p id="soundNote" role="status">${s.source?esc(s.source):''}</p>
      ${s.text?'<div lang="ja" class="chart">'+esc(q.audio)+'</div>':''}
      ${result||controls}
      ${info?'':'<div class="actions">'+act('pass','Skip')+act('end','Finish early')+'</div>'}`)
  }
  function finish(){
    const profile=state(),s=profile.session
    if(!s)return
    const seen=new Set(s.results.map(e=>e.key))
    if(s.unit&&s.kind==='Lesson'&&s.results.length===s.queue.length&&s.queue.every(q=>seen.has(q.key)||seen.has(q.key+'/reading')||seen.has(q.key+'/recognition'))&&s.results.every(e=>e.verdict!=='skipped')){
      if(!profile.completed.includes(s.unit))profile.completed.push(s.unit)
    }
    if(s.unit&&s.kind==='Test out'&&s.results.length===s.queue.length&&s.results.every((e,i)=>e.key===s.queue[i].key&&e.verified&&e.verdict==='correct'&&!e.assisted)){
      if(!profile.completed.includes(s.unit))profile.completed.push(s.unit)
    }
    profile.last={kind:s.kind,unit:s.unit,count:s.queue.length,results:s.results,at:Date.now()}
    profile.session=null
    tab='summary'
  }
  function summaryView(){
    const s=state(),run=s.last,checked=run.results.filter(e=>e.verified)
    const passed=checked.filter(e=>e.verdict==='correct').length
    const incomplete=run.results.length<run.count
    const complete=run.unit&&s.completed.includes(run.unit)
    const gaps=checked.filter(e=>e.verdict==='incorrect')
    const next=nextUnit()
    const activities=listUnits()
    const bank=bankFor(questions())
    const suggestion=activities.find(u=>u.key===gaps[0]?.unit)||next
    return heading(run.kind,complete?'Section completed':incomplete?'Progress saved':'Practice summary')+
      (['Test out','Placement'].includes(run.kind)?card('<h2>Review your answers</h2>'+run.results.map(e=>activityDetail(e,bank)).join('')):'')+
      (run.kind==='Placement'?window.Placement?.result(data,run,listUnits())||'':'')+
      card(facts([['Verified correct',passed+' / '+checked.length],['Ungraded',run.results.length-checked.length],['Time',duration(run.results.reduce((n,e)=>n+e.ms,0))]])+
      '<p>'+(gaps.length?'Focus on '+esc(gaps[0].skill)+' in '+esc(gaps[0].section)+'. Review other skills separately.':checked.length?'Follow up after a delay to check retention.':'No independently verified result yet.')+'</p>'+
      '<div class="actions">'+(suggestion?act('unit/'+suggestion.i+'/'+suggestion.n,'Suggested activity','primary'):'')+act('report','See evidence')+act('path','All courses')+'</div>')
  }
  function record(input,kind){
    const profile=state(),s=profile.session,q=current()
    if(s.grade)return
    if(kind==='check'&&!input.trim()){message='Enter an answer or choose Skip.';return}
    const at=Date.now()
    const attempt=StrictGrade.check({answers:q.answers,complete:!!(q.complete||q.choices||s.alternatives),skill:q.skill,script:q.script},input)
    if(kind==='pass')Object.assign(attempt,{verdict:'skipped',close:false,reason:'No result for this check.'})
    if(kind!=='pass'&&(kind==='model'||q.free||q.skill==='speaking'||(q.skill==='listening'&&(!s.source||s.source==='error'||!s.text&&(!s.plays||needsPack(s))))))
      Object.assign(attempt,{verdict:'unverified',close:false,reason:'Ungraded practice.'})
    const skill=s.text?'reading':s.alternatives?'recognition':q.skill
    const evidenceKey=q.key+(s.text?'/reading':s.alternatives?'/recognition':'')
    const history=profile.events.filter(e=>reviewKey(e.key)===evidenceKey&&e.skill===skill&&e.verified)
    const previous=history.reduce((last,e)=>!last||e.at>=last.at?e:last,null)
    const verified=['correct','incorrect'].includes(attempt.verdict)
    const assisted=!!(kind==='model'||q.assisted||q.free||s.text||s.assisted)
    // Routine retention needs earlier independent evidence for this exact skill.
    // Reordering events on transfer must never make a recent exposure disappear.
    const promptBank=bankFor([q])
    const prior=history.some(e=>independent(e,promptBank))
    const lastContact=profile.events.reduce((last,e)=>e.unit===q.unit?Math.max(last,e.at):last,0)
    const delayed=prior&&s.started-lastContact>=profile.settings.interval*day&&!assisted&&verified
    const item={...attempt,key:q.key,unit:q.unit,section:q.section,skill,at,startedAt:s.started,ms:s.elapsed+(s.active?Math.max(0,at-s.active):0),
      verified,assisted,delayed,choice:!!(q.choices||s.alternatives),inputMode:s.alternatives?'choice':s.mode,
      transfer:!assisted&&(/^Transfer/i.test(q.prompt)&&!previous||!!q.formId&&!profile.events.some(e=>e.formId===q.formId)),source:s.source||'text',kind:s.kind,input,plays:s.plays||0}
    if(q.formId){item.formId=q.formId;item.freshForm=!profile.events.some(e=>e.formId===q.formId)}
    item.key=evidenceKey
    item.prompt=q.prompt
    item.reference=q.answers.slice()
    if(s.kind==='Test out'||s.kind==='Placement')item.explanation=q.feedback
    item.rule='strict-2'
    const next=StrictGrade.review(history,item,{maxDays:profile.settings.maxDays})
    Object.assign(item,next)
    if(window.Followup?.reserved(q)||q.free||q.skill==='speaking'){
      item.due=null
      item.interval=0
      item.rationale='Practice this skill with other prompts.'
    }
    if(item.due&&item.close&&profile.settings.policy==='adaptive'&&previous?.interval>2&&previous.verdict==='correct'){
      item.interval=Math.min(profile.settings.maxDays,Math.round(previous.interval/2))
      item.due=at+day*item.interval
      item.rationale='Close error after previous success. Verify the spelling again in '+item.interval+' days.'
    }
    if(item.verified&&item.verdict==='incorrect'&&s.kind==='Lesson'&&profile.settings.policy!=='manual'&&
      (q.retryCount||0)<profile.settings.retries){
      s.queue.splice(s.pos+3,0,{...q,assisted:true,retryCount:(q.retryCount||0)+1})
    }
    window.Followup?.collect(profile,item,q,questions())
    profile.events.push(item)
    window.Disputes?.observe(profile,item,q)
    s.results.push(item)
    if(s.kind==='Placement')window.Placement?.adjust(data,s,item,questions())
    s.active=0
    s.grade=item
  }
  function setPrompt(){
    const s=state().session,q=current()
    if(!q)return finish()
    Object.assign(s,{started:Date.now(),elapsed:0,active:Date.now(),grade:null,draft:'',assisted:false,
      alternatives:null,plays:0,text:false,source:null,script:q.script})
    if(q.transcript){s.text=true;s.source='transcript';s.assisted=true}
    if((q.forceChoice||s.mode==='avoid')&&q.skill==='kana spelling'){
      const similar=questions().filter(p=>p.chapter===q.chapter&&p.skill===q.skill&&p.unit===q.unit&&p.key!==q.key)
      s.alternatives=shuffled([...new Set([q.answers[0],...shuffled(similar).slice(0,3).map(p=>p.answers[0])])])
      if(s.alternatives.length<2){s.alternatives=null;s.mode='board'}
    }
  }
  function nextPrompt(){
    const s=state().session
    if(!s.grade)return
    s.pos++
    if(s.pos>=s.queue.length)return finish()
    setPrompt()
  }
  function inputFor(q,value){
    if(q.script==='katakana')return Kana.katakana(value)
    return value
  }
  function chooseStart(mode){
    const chosen=[...app.querySelectorAll('[name=testSkill]:checked')].map(c=>c.value)
    const s=state()
    s.level=document.getElementById('level').value
    if(mode==='self'){tab='path';message='Rating saved. You can open any lesson.';return}
    if(!chosen.length){message='Select at least one skill.';return}
    const pool=questions().filter(q=>!window.Followup?.reserved(q)&&chosen.includes(q.skill)&&q.skill!=='speaking')
    const queue=[]
    const seen=new Set()
    for(const q of pool){
      const ref=mode==='short'?q.skill:q.unit+'|'+q.skill
      if(seen.has(ref))continue
      seen.add(ref)
      queue.push(q)
    }
    begin(window.Placement?.queue(data,pool,mode)||queue,'Placement')

  }
  function openSection(i,n){
    const u=listUnits().find(u=>u.i===i&&u.n===n)
    if(!u)return
    state().unit=u.key
    which=i
    tab='overview'
    if(u.pack.id==='lesson-3'&&!readiness().ready)message='Some kana may need review. You can continue here or try the kana check in Course.'
  }
  function route(action){
    const [key,id,idx]=action.split('/')
    const s=state(),run=s.session,q=current(),unit=currentUnit()
    const items=questions()
    const unitItems=items.filter(x=>x.unit===s.unit)
    const answer=document.getElementById('courseAnswer')
    message=''
    if(['path','assess','timetable','report','tools','options'].includes(key))tab=key
    else if(key==='pack'){which=+id;tab='pack'}
    else if(key==='unit'||key==='recommended')openSection(+id,+idx)
    else if(key==='bookIndex')tab='bookIndex'
    else if(key==='textbook'&&unit){
      Textbook.open({data,unit:unit.key,title:unit.pack.title+' · '+unit.unit.title,save,refresh:update})
      return false
    }
    else if(key==='reviewPrompt'){
      const pack=packs()[+id]
      const target=pack&&items.find(x=>x.key===pack.id+'/'+idx+'/'+action.split('/')[3])
      if(!target||window.Followup?.reserved(target)){message='This question is unavailable for focused review.';return}
      begin([target],'Focused review')
    }else if(key==='words'||key==='vocab'){
      if(run)pause()
      if(key==='words'){data.selected=+id;data.count=data.lists[data.selected].words.length}
      screen='today'
    }else if(key==='pin'){s.start=s.unit;message='Your course now starts here.';tab='path'}
    else if(key==='skipUnit'){
      if(!s.overrides.includes(s.unit))s.overrides.push(s.unit)
      message='Skipped. Previous grades are preserved.'
      tab='path'
    }else if(key==='playExample'){sound(unit.unit.example);return false}
    else if(key==='start'||key==='testout'){
      const check=key==='testout'
      const variants=check?window.Testout?.forms(unitItems):null
      // A new written form can replace the equivalent skill only.
      // Keep every other independent check, including listening, in the queue.
      const forms=new Map((variants||[]).map(task=>[task.key,task]))
      const queue=unitItems.filter(x=>!window.Followup?.reserved(x)&&!/^Delayed/i.test(x.prompt)&&(!check||!['speaking','writing'].includes(x.skill)))
      if(check)queue.forEach((q,i)=>{if(forms.has(q.key))queue[i]=forms.get(q.key)})
      if(!check&&s.settings.mix)queue.push({skill:'writing',prompt:'Apply this pattern in an original sentence.',answers:[unit.unit.example],feedback:unit.unit.explain,key:unit.key+'/free',unit:unit.key,section:unit.unit.title,free:true})
      begin(check?shuffled(queue):queue,check?'Test out':'Lesson',unit.key)
    }else if(key==='short'||key==='full'||key==='self')chooseStart(key)
    else if(key==='resumeCheck'){if(!run){s.session=s.assessment;s.assessment=null;tab='session'}}
    else if(key==='kanaCheck'){
      const seen=independentHistory(s.events,items)
      const queue=readiness().stats.flatMap(t=>shuffled(t.group).sort((a,b)=>Number(seen.get(a.key)?.verdict==='correct')-Number(seen.get(b.key)?.verdict==='correct')).slice(0,10))
      begin(queue,'Kana check')
    }else if(key==='followup'){
      begin(Followup.due(s,items),'Seven-day follow-up')
    }else if(key==='due'){
        const checks=due().flatMap(e=>{
        const original=items.find(q=>q.key===e.key.replace(/\/(?:alternate|reading|recognition)$/,''))
        if(!original||window.Followup?.reserved(original))return []
        if(e.key.endsWith('/reading'))return [{...original,transcript:true}]
        return [e.key===original.key?original:{...original,forceChoice:true}]
      })
      begin(checks,'Delayed review')
    }else if(key==='ear')begin(shuffled(items.filter(q=>q.skill==='listening'&&q.audio&&!window.Followup?.reserved(q))).slice(0,5),'Listening')
    else if(key==='resume')tab='session'
    else if(key==='end')finish()
    else if(key==='pauseCourse'){
      pause()
      if(run.kind==='Placement'){s.assessment=run;s.session=null;tab='path'}
      screen='today'
    }else if(key==='check'||key==='pass'||key==='model'||key==='answer'){
      const value=key==='answer'?(q.choices||run.alternatives)[+id]:answer?.value||''
      record(value,key)
    }else if(key==='retry'){
      if(run.kind!=='Lesson'||s.settings.policy!=='manual'||run.grade?.verdict!=='incorrect'||
          run.grade.requestedRetry||(q.retryCount||0)>=s.settings.retries)return false
      run.queue.splice(run.pos+3,0,{...q,assisted:true,retryCount:(q.retryCount||0)+1})
      run.grade.requestedRetry=true
      message='Another attempt is queued. The first result stays in your history.'
    }else if(key==='next')nextPrompt()
    else if(key==='switchScript')run.script=run.script==='katakana'?'hiragana':'katakana'
    else if(key==='convert'){
      const converted=fromRomaji(answer.value)
      if(!converted){message='Check the rōmaji and try again.';run.draft=answer.value}
      else run.draft=inputFor(q,converted)
    }else if(key==='showText'){run.text=true;run.source='transcript';run.assisted=true}
    else if(key==='audio'){
      if(run.grade||run.text)return false
      sound(q.audio,true)
      return false
    }
    else if(key==='modelAudio'){sound(q.audio||q.answers[0]);return false}
    else if(key==='record'){
      const getEvent=()=>run.assisted||q.assisted?'assisted':run.kind==='Lesson'?'lesson':'check'
      Voice.open({prompt:q.prompt,example:q.answers[0],skill:q.skill,event:getEvent(),getEvent,play:()=>sound(q.answers[0]),onPractice:()=>{if(current()===q){run.assisted=true;save()}}})
      return false
    }else if(action.startsWith('dispute/')){
      const result=window.Disputes?.action(s,action,items)
      if(!result?.handled)return false
      message=result.message||''
      if(result.queue?.length)begin(result.queue,'Independent recheck')
    }else if(key==='dispute'){
      const e=run.grade
      if(!e?.verified)return false
      if(window.Disputes)Disputes.flag(e,s)
      else Object.assign(e,{original:e.verdict,originalReason:e.reason,originalRationale:e.rationale,
        originalDue:e.due,disputedAt:Date.now(),verdict:'unverified',verified:false,close:false,
        due:null,reason:'Flagged. Another independent check is needed.',rationale:''})
      const index=s.events.findLastIndex(x=>x.key===e.key&&x.at===e.at&&x.startedAt===e.startedAt&&x.input===e.input)
      if(index<0)throw Error('This grade is missing from the activity history.')
      s.events[index]=e
      run.results[run.results.length-1]=e
      run.queue=run.queue.filter((other,n)=>n<=run.pos||other.key!==q.key||!other.assisted)
    }else if(key==='selfCheck'){
      if(!run?.grade||run.grade.verified||!(s.settings.selfCheck??run.grade.original))return false
      run.grade.selfChecked=true
      run.grade.rating=confirm('Does your answer meet the aim of this exercise? OK for yes, Cancel for unsure.')?'yes':'unsure'
      run.grade.ratedAt=Date.now()
      window.Disputes?.rating(run.grade)
      message='Personal rating saved separately.'
    }else if(key==='import'||key==='bookWords'){
      let initialText
      if(key==='bookWords'){
        const page=s.bookPages?.find(p=>p.id===id&&p.unit===unit?.key)
        if(!page||!confirm('Copy this text to the vocabulary editor? Keep only Japanese and meaning pairs. Words you confirm become separate library entries and can travel with word practice.'))return false
        initialText=page.text
      }
      Imports.open({data,save,initialText,lists:data.lists,onSave:async({name,words})=>{
        if(!words.length||!name.trim()||data.lists.some(x=>norm(x.name)===norm(name)))throw Error('Use a new name and include at least one word.')
        data.selected=data.lists.push({name,words})-1
        data.count=words.length
        await save()
        screen='library'
        render()
      }})
      return false
    }else if(key==='outcomes'){ImportOutcomes.open({data,save});return false}
    else if(key==='voice'){Voice.open();return false}
    else if(key==='packs'){Packs.open();return false}
    else if(key==='guidance'){Guidance.open({data,log,units:listUnits(),questions:questions(),readiness:readiness(),save,refresh:update});return false}
    else if(key==='handoff'){Handoff.open({data,log,save,db});return false}
    else if(key==='recovery'){Recovery.open(db,data,log);return false}
    else if(key==='research'){Research.open({data,log,save});return false}
    else if(key==='workshop'){WordWorkshop.open({data,log,save});return false}
    else if(key==='abilities'){Abilities.open({data,log,save});return false}
    else if(key==='listening'){Ear.open({data,save});return false}
    if(screen==='course'&&tab==='session'&&s.session&&!s.session.grade&&!s.session.active)s.session.active=Date.now()
    return true
  }
  function update(){
    if(!ready||saving)return
    render()
    message=''
  }
  function bind(){
    if(screen==='course')window.Packs?.upcoming?.(nextUnit()?.pack.id)
    if(screen==='course'&&tab==='timetable')window.Budget?.bind(data,activities(),save,(id,minutes)=>{
      state().plannedMinutes=minutes
      go(id)
    })
    message=''
  }
  async function go(action){
    if(!ready||busy||saving||data.run)return
    if(tab==='session'&&state().session?.active&&['path','timetable','assess','options','report','tools'].includes(action))pause()
    saving=true
    try{
      screen='course'
      if(route(action)===false)return
      if(!['path','tools','assess','report','timetable','options','pack'].includes(action.split('/')[0])) await save()
      saving=false
      update()
    }catch(err){
      if(ready){message=err.message;saving=false;update()}
    }finally{saving=false}
  }
  app.addEventListener('click',e=>{
    const button=e.target.closest('button')
    if(!button||!ready)return
    if(button.dataset.path){go(button.dataset.path);return}
    if(screen!=='course')return
    const key=button.dataset.key,field=document.getElementById('courseAnswer')
    if(key&&field){
      const i=field.selectionStart,j=field.selectionEnd
      const start=key==='erase'&&i===j?Math.max(0,i-1):i
      field.setRangeText(key==='erase'?'':key,start,j,'end')
      field.dispatchEvent(new Event('input',{bubbles:true}))
      field.focus()
    }
  })
  app.addEventListener('input',e=>{
    if(screen==='course'&&e.target.id==='courseAnswer'&&state().session){
      state().session.draft=e.target.value
      save()
    }
  })
  app.addEventListener('keydown',e=>{
    if(e.target.id==='courseAnswer'&&e.key==='Enter'&&!e.isComposing&&!e.repeat&&e.keyCode!==229){
      e.preventDefault()
      go('check')
    }
  })
  app.addEventListener('change',e=>{
    if(screen!=='course')return
    const t=e.target
    if(t.dataset.disputeSkill&&window.Disputes){
      Disputes.configure(state(),t.dataset.disputeSkill,t.value)
      save()
    }else if(t.dataset.config){
      const key=t.dataset.config
      if(t.type==='number'&&!t.checkValidity()){t.value=state().settings[key];return}
      state().settings[key]=t.type==='checkbox'?t.checked:t.type==='number'?Number(t.value):t.value
      save()
    }else if(t.id==='inputMode'){
      const s=state().session
      s.mode=t.value
      if(s.mode!=='avoid')s.alternatives=null
      if(s.mode==='avoid'&&current()?.skill==='kana spelling'){
        s.alternatives=shuffled([current().answers[0],...shuffled(questions().filter(q=>q.skill==='kana spelling'&&q.chapter===current().chapter&&q.answers[0]!==current().answers[0])).slice(0,3).map(q=>q.answers[0])])
      }
      save()
      update()
    }
  })
  function resume(){
    const s=state().session
    if(s&&tab==='path')tab='session'
    if(tab==='session'&&s&&!s.grade&&!s.active)s.active=Date.now()
  }
  window.Study={entry,view,pause,bind,resume,playbackError:played,speechStarted,speechEnded}
})()

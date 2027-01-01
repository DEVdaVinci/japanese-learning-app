import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const src = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const context = vm.createContext({window:{}})
for (const file of ['course.js','kana.js','practical.js','grading.js','course-fixes.js','answer-repairs.js']) {
  vm.runInContext(src(file), context, {filename:file})
}
const {Course, Kana, CourseFixes, AnswerRepairs, FieldTasks, StrictGrade} = context.window
const all = [...Course, ...Kana.charts, ...FieldTasks]
const items = all.flatMap(p => p.units.flatMap(u => u.questions))
const identities = () => JSON.stringify(all.map(p => [p.id, p.units.map(u =>
  u.questions.map(q => [q.skill, q.audio, q.objective, q.answers[0]]))]))
CourseFixes(Course, Kana)
const original = identities()
AnswerRepairs(Course, Kana)
assert.equal(identities(), original)
const state = JSON.stringify(all)
CourseFixes(Course, Kana)
AnswerRepairs(Course, Kana)
assert.equal(JSON.stringify(all), state, 'Applying both corrections twice must leave the pack stable')

const check = (q, input) => StrictGrade.check({...q, complete:!!(q.complete || q.choices)}, input).verdict
for (const q of items) {
  assert.equal(check(q, '  '), 'skipped', q.prompt)
  if (q.skill === 'speaking') continue // Model replies are ungraded by study.js.
  for (const answer of q.answers) assert.equal(check(q, answer), 'correct', q.prompt + ' → ' + answer)
  if (q.choices) {
    assert.equal(q.choices.filter(x => check(q, x) === 'correct').length, 1, q.prompt)
  }
}

const kanji = Course.find(p => p.id === 'kanji')
const english = ['one','two','three','four','five','six','seven','eight','nine','ten','one hundred','one thousand','ten thousand']
for (const [i, name] of english.entries()) {
  const unit = kanji.units[i]
  const reading = unit.questions.find(q => q.skill === 'reading')
  assert.match(reading.prompt, /English label or digits/)
  assert.equal(check(reading, name.toUpperCase()), 'correct', name)
  assert.equal(check(reading, String(i < 10 ? i+1 : 10**(i-8))), 'correct')
  assert.notEqual(check(reading, english[(i+1)%english.length]), 'correct')
  assert.match(unit.questions.find(q => q.skill === 'writing').prompt, /single kanji/)
}
const unit = (id,n) => all.find(p => p.id === id).units[n-1]
// Check the visible unit order against the agreed lesson map. Each field
// task needs its matching grammar target and independent second prompt.
const lessonMap = [
  [/は.*です/, /か/, /の/],
  [/これ.*どれ/, /この.*どの/, /ここ.*どこ/, /だれの/, /も/, /Negating/, /ね.*よ/],
  [/Verb groups/, /habits/, /destinations/, /に/, /ませんか/, /How often/, /Word order/, /は/]
]
for (const [index, goals] of lessonMap.entries()) {
  const n = index + 1
  const sections = Course.find(p => p.id === 'lesson-' + n).units
  const tasks = unit('field-' + n, 1).questions
  assert.equal(sections.length, goals.length)
  for (const [i, target] of goals.entries()) {
    const id = n + '.' + (i + 1)
    assert(sections[i].title.startsWith(id + ' '))
    assert.match(sections[i].title, target)
    const pair = tasks.filter(q => q.objective === id)
    assert.equal(pair.length, 2, id)
    assert.match(pair[0].prompt, /^Transfer/)
    assert.match(pair[1].prompt, /^Delayed recall/)
  }
}
assert.match(unit('lesson-1',1).explain, /39–40.*K01-07.*K01-08.*121–127/)
assert.match(unit('lesson-2',1).explain, /128–132/)
assert.match(unit('lesson-3',1).explain, /without rōmaji/)
// Independent answer sheet in the order of the three lessons. A test that
// reads the expected answer from the live item would miss a wrong key.
const expected = [
  [
    ['えみです。','teacher','student'],
    ['なんさいですか。','major','age'],
    ['ともだちのだいがく','professor','university']
  ], [
    ['これはほんです。','neither','speaker'],
    ['どの','clock','magazine'],
    ['どこ','bank','cafe'],
    ['これはだれのとけいですか。','みお','みう'],
    ['ゆうさんもにほんじんです。','as well','only'],
    ['かさではありません','no','yes'],
    ['せんえんですよ。','agreement','warning']
  ], [
    ['かえる → かえります','よむ','よみ'],
    ['こんばんべんきょうします。','habit','single plan'],
    ['に and へ','music','school'],
    ['まいばんじゅうじに','approximate','exact'],
    ['しませんか','tennis','baseball'],
    ['あまりよみません。','never','rarely'],
    ['ほんをうちでよみます。','school','home'],
    ['では','tea','water']
  ]
]
for (const [i, rows] of expected.entries()) {
  assert.equal(rows.length, lessonMap[i].length)
  for (const [j, [choice, text, distractor]] of rows.entries()) {
    const section = unit('lesson-' + (i+1), j+1)
    const grammar = section.questions.find(q => q.skill === 'grammar')
    const reading = section.questions.find(q => q.skill === 'reading')
    assert(grammar.choices.includes(choice), section.title)
    for (const option of grammar.choices) {
      assert.equal(check(grammar,option), option === choice ? 'correct' : 'incorrect', section.title + ' · ' + option)
    }
    assert.equal(check(reading,text),'correct',section.title)
    // These free-text items deliberately leave unknown answers for review.
    assert.equal(check(reading,distractor),'unverified',section.title)
  }
}
const writing = (pack, section, answer) => unit(pack,section).questions.find(q => q.skill === 'writing' && q.answers[0] === answer)
for (const [pack,section,answer,wrong] of [
  ['lesson-1',1,'は',['わ','が']], ['lesson-1',2,'か',['が','ね']],
  ['lesson-2',5,'も',['は','の']], ['lesson-2',7,'ね',['よ','な']],
  ['lesson-3',3,'で',['に','へ']], ['lesson-3',4,'に',['で','へ']],
  ['lesson-3',3,'でを',['でお','をで','にを']],
  ['field-2',1,'あそこ',['あちら','あれ','そこ']],
  ['field-3',1,'でを',['をで','でお','にを']],
  ['field-3',1,'にで',['でに','へで','にを']]
]) {
  const q = writing(pack,section,answer)
  assert.equal(check(q,answer),'correct',q.prompt)
  for (const input of wrong) assert.equal(check(q,input),'incorrect',q.prompt + ' · ' + input)
  if (answer.length === 2) assert.match(q.prompt,/hiragana together/)
}
assert.match(writing('field-2',1,'あそこ').prompt,/ここ・そこ/)
assert.match(writing('field-2',1,'あそこ').feedback,/あちら/)
assert.match(writing('field-3',1,'にで').feedback,/へ/)
assert.match(writing('lesson-3',5,'みませんか').prompt,/negative question/)
for (const [index,reading] of [[1,'いちじ'],[4,'よじ'],[15,'なんじ']]) {
  const q = unit('kanji',index).questions.find(q => q.skill === 'grammar')
  assert.match(q.prompt,/clock reading/)
  assert.equal(check(q,reading),'correct')
}
for (const [index,answer,digits] of [[2,'十二','一二'],[12,'八千五','八〇〇五'],[13,'二万四千','二四〇〇〇']]) {
  const q = writing('kanji',index,answer)
  assert.match(q.prompt,/place-value units/)
  assert.equal(check(q,digits),'incorrect')
}
for (const [index, theme] of [/Optional briefing/, /Optional role-play/, /Optional broadcast/].entries()) {
  const {units} = Course.find(p => p.id === 'advanced-' + (index+1))
  assert.equal(units.length, 2)
  assert(units.some(u => theme.test(u.explain)))
  for (const section of units) {
    for (const skill of ['reading', 'listening', 'speaking', 'writing', 'grammar', 'practice']) {
      assert(section.questions.some(q => q.skill === skill), section.title + ' · ' + skill)
    }
    assert(section.questions.some(q => q.prompt.startsWith('Delayed recall')))
  }
}
const owner = unit('lesson-2',4).questions.find(q => q.skill === 'listening')
for (const input of ['person','name','price','title']) assert.equal(check(owner,input),'unverified',input)
for (const input of ['owner','ownership']) assert.equal(check(owner,input),'correct')
const invitation = unit('field-3',1).questions.find(q => q.objective === '3.5')
assert.match(invitation.prompt,/negative question/)
assert.equal(check(invitation,'ませんか'),'correct')
assert.equal(check(invitation,'ましょう'),'incorrect')
const html = src('index.html')
const norm = html.match(/^const norm=[^\r\n]+/m)[0]
const converter = html.match(/const romaTable\s*=[\s\S]+?function fromRomaji\([\s\S]+?\n\}/)[0]
const convert = vm.runInContext(norm+'\n'+converter+'\nfromRomaji', context)
for (const chart of Kana.charts) {
  const display = chart.id === 'kata' ? Kana.katakana : value => value
  const readings = chart.units.flatMap(u => u.questions.filter(q => q.skill === 'kana reading' && q.audio))
  for (const q of readings) {
    for (const keys of q.answers) assert.equal(display(convert(keys)), q.audio, keys)
  }
  for (const [form, keys] of [['きって','kixtsute'],['かっこ','kaltsuko'],['がっき','gaxtsuki'],['ゆうべ','yūbe'],['こうこう','kōkō']]) {
    const q = readings.find(q => q.audio === display(form))
    assert.equal(check(q, keys), 'correct', form)
  }
  const big = readings.find(q => q.audio === display('おおきい'))
  assert.equal(check(big,'ōkii'),'incorrect', 'The converter writes おうきい, a different spelling')
}
console.log('Course answer audit passed for ' + items.length + ' prompts including practical tasks and both scripts.')

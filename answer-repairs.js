// Amend only the indicated prompts and keys. The lesson order, playback cues
// and first accepted answer are also used outside the exercise screen.
window.AnswerRepairs = function AnswerRepairs(Course, Kana) {
  'use strict'
  const english = new Map([
    ['1', ['one']], ['2', ['two']], ['3', ['three']], ['4', ['four']],
    ['5', ['five']], ['6', ['six']], ['7', ['seven']], ['8', ['eight']],
    ['9', ['nine']], ['10', ['ten']], ['100', ['one hundred', 'a hundred', 'hundred']],
    ['1000', ['one thousand', 'a thousand', 'thousand', '1,000']],
    ['10000', ['ten thousand', '10,000']]
  ])
  const kanji = Course.find(p => p.id === 'kanji')
  for (const unit of kanji?.units || []) {
    const read = unit.questions.find(q => q.skill === 'reading')
    const digit = read?.answers[0]
    if (!english.has(digit)) continue
    // English labels are not a closed set. Do not fail a learner solely
    // because a paraphrase or thousands separator isn't in our glossary.
    read.answers = [digit, ...english.get(digit)]
    read.complete = false
    const write = unit.questions.find(q => q.skill === 'writing')
    if (write?.answers[0] === unit.title[0]) {
      write.prompt = 'Enter the single kanji from this chart that represents ' + digit + '.'
    }
  }

  // Explicitly align the requested language, spelling or format with the key.
  function revise(id, section, skill, first, patch) {
    const unit = Course.find(p => p.id === id)?.units[section - 1]
    const q = unit?.questions.find(q => q.skill === skill && q.answers[0] === first)
    if (q) Object.assign(q, patch)
  }
  revise('greetings', 1, 'listening', 'sleep', {
    prompt:'What is the listener likely about to do? Give a short English answer.'
  })
  // These prompts specify both the notation and the permitted readings.
  revise('numbers', 1, 'writing', 'じゅうきゅう', {
    prompt:'Write 19 as a single number in hiragana. Use きゅう for nine and omit spaces.',
    complete:true
  })
  revise('numbers', 3, 'reading', '09:30', {
    prompt:'Write ごぜんくじはん as a clock time using H:MM or HH:MM.',
    complete:true
  })
  revise('lesson-1', 2, 'writing', 'か', {
    prompt:'Turn がくせいです into a polite yes-or-no question. Enter only the question particle.'
  })
  revise('lesson-2', 3, 'writing', 'トイレはどこですか', {
    prompt:'Ask “Where is the toilet?” Begin with トイレは or といれは and use polite Japanese.'
  })
  revise('lesson-2', 4, 'reading', 'Mio', {
    prompt:'みおさんのです。 Whose item is it? Give the name in Latin letters or hiragana without さん.'
  })
  revise('lesson-2', 4, 'listening', 'owner', {
    prompt:'What does the speaker want to know about the book? Give one specific English noun.',
    answers:['owner', 'ownership']
  })
  revise('lesson-2', 5, 'reading', 'also', {
    prompt:'れんさんもがくせいです。 Give an English word or phrase for も in this sentence.'
  })
  revise('lesson-3', 1, 'reading', 'yomu', {
    prompt:'よみません。 Give the dictionary form in Latin letters or hiragana.'
  })
  revise('lesson-3', 3, 'writing', 'でを', {
    prompt:'Delayed recall · うち___ざっし___よみます。 Mark the place of reading and the direct object. Enter exactly two hiragana together in that order.',
    feedback:'Use で for the place where you read and を for what you read. The full sentence is うちでざっしをよみます。',
    complete:true
  })
  revise('lesson-3', 4, 'writing', 'に', {
    prompt:'はちじ___ねます。 Mark the exact time of going to bed with one hiragana particle.',
    feedback:'Use に after a specific clock time. はちじにねます means “I go to bed at eight.”'
  })
  revise('lesson-3', 5, 'writing', 'みませんか', {
    prompt:'Invite a friend to watch. Change みます to a polite negative question. Enter just the verb and question particle in hiragana.',
    feedback:'Keep the stem み and add ませんか. The suggestion みましょう uses a different ending.'
  })
  // A clock reading needs context even when the available choices happen
  // to contain just one valid reading. The same cue is used for speaking.
  for (const [index, glyph, meaning, reading] of [
    [1,'一時','one o’clock','いちじ'], [4,'四時','four o’clock','よじ'],
    [15,'何時','what time','なんじ']
  ]) {
    revise('kanji', index, 'grammar', reading, {
      prompt:'Which clock reading of ' + glyph + ' means “' + meaning + '”?',
      feedback:'For “' + meaning + '”, read ' + glyph + ' as ' + reading + '.'
    })
    revise('kanji', index, 'speaking', reading, {
      prompt:'Read ' + glyph + ' aloud to mean “' + meaning + '”.'
    })
  }
  // A number written digit by digit can convey the same quantity. Tell the
  // learner which notation the closed exercise tests before marking it.
  for (const unit of kanji?.units || []) {
    const q = unit.questions.find(item => item.skill === 'writing' && /^Delayed recall/.test(item.prompt))
    if (!q || !/[十百千万]/.test(q.answers[0])) continue
    const format = ' Use place-value units (十, 百, 千, 万). Skip zero places and omit any leading 一 before 十.'
    if (!q.prompt.includes(format)) q.prompt += format
  }
  revise('extension-1', 1, 'reading', 'Aoi', {
    prompt:'ひろさんのせんせいのなまえはあおいです。 Give the teacher’s name in Latin letters or hiragana.'
  })
  revise('extension-2', 1, 'reading', 'seller', {
    prompt:'The buyer points to a pen and asks the seller そのペンはいくらですか。 Is the pen nearer the buyer or the seller?'
  })
  function field(objective, pass, answer, prompt, feedback) {
    const q = window.FieldTasks?.find(p => p.id === 'field-' + objective[0])?.units[0].questions
      .find(item => item.objective === objective && item.prompt.startsWith(pass) && item.answers[0] === answer)
    if (!q) return
    q.prompt = pass + ' · ' + objective + ' · ' + prompt
    q.feedback = feedback
  }
  field('2.3','Transfer','あそこ',
    'The exit is far from both of you. Complete でぐちは___です。 Use the three-hiragana place word in the ここ・そこ series.',
    'Use あそこ for a place far from both people. あちら can also mean “over there” in the more polite こちら・そちら series.')
  field('3.3','Transfer','でを',
    'The team sells tickets at the entrance. いりぐち___チケット___うります。 Mark the place of sale and the direct object. Enter exactly two hiragana together in that order.',
    'The action happens at the entrance, so use で. The tickets are what you sell, so use を.')
  field('3.3','Delayed recall','にで',
    'Go to the hall and watch the film there. ホール___いきます。ホール___えいがをみます。 Use に and で once each. Enter the two hiragana together in order.',
    'Use に for the destination and で for the place where you watch. へ can also mark a destination, but this exercise asks for に and で.')
  field('3.5','Transfer','ませんか',
    'Invite a friend with a polite negative question. Complete いっしょにえいがをみ___。 Enter only the missing ending in hiragana.',
    'The stem み is already printed. Add ませんか to ask “Would you like to watch?”')

  // The overview displays explanation text only. Leave the example audio,
  // scoring rules and saved question identities untouched.
  function addNote(pack, section, note) {
    const unit = pack?.units[section - 1]
    if (unit && !unit.explain.includes(note)) unit.explain += ' ' + note
  }
  const pack = id => Course.find(p => p.id === id)
  // Verified GENKI I, third edition references in the approved course map.
  // These point to the learner's own materials, not audio included in the app.
  addNote(pack('lesson-1'), 1, 'Optional GENKI companion: Lesson 1 vocabulary, pp. 39–40, tracks K01-07 and K01-08. For hiragana writing, see workbook pp. 121–127.')
  addNote(pack('lesson-2'), 1, 'Optional GENKI companion: For katakana writing, see workbook pp. 128–132.')
  addNote(pack('lesson-3'), 1, 'Lesson 3 practice: Try reading without rōmaji. The Lesson 3 kanji section covers numbers, prices and clock times.')

  // Encourage production without treating an open response as a graded task.
  addNote(pack('advanced-1'), 1, 'Optional briefing: Treat the listening exercise as a newer bulletin. Compare it with the written example. Tell a passenger what changed and which sailing still runs.')
  addNote(pack('advanced-2'), 2, 'Optional role-play: You ask a coworker to help before opening. They reply 「開場前はちょっと…」. Consider what the pause might imply. Suggest another task or time in polite Japanese.')
  addNote(pack('advanced-3'), 2, 'Optional broadcast: One neighbor says 「学校のほうが広いです」. Another says 「公園のほうが駅に近いです」. Compare their reasons, then write or record your recommendation. Distinguish your own view from the official venue change.')

  // The course converter accepts explicit small tsu and macrons as well
  // as doubled consonants and spelled-out long vowels. Match its outputs.
  const variants = new Map([
    ['kitte', ['kixtsute', 'kiltsute']],
    ['gakki', ['gaxtsuki', 'galtsuki']],
    ['kakko', ['kaxtsuko', 'kaltsuko']],
    ['yuube', ['yūbe']],
    ['koukou', ['kōkou', 'koukō', 'kōkō']]
  ])
  for (const chart of Kana.charts) {
    for (const unit of chart.units) for (const q of unit.questions) {
      const keys = q.answers[0]
      if (q.skill === 'kana reading' && variants.has(keys)) q.answers = [keys, ...variants.get(keys)]
    }
  }
}

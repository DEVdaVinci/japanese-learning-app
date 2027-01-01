// Apply after course.js and kana.js, before Study constructs its queues.
// Keep every review key stable, even on repeated calls.
window.CourseFixes = function CourseFixes(Course, Kana) {
  'use strict'
  for (const chart of Kana.charts) {
    const kata = chart.id === 'kata'
    const convert = kata ? Kana.katakana : value => value
    for (const unit of chart.units) {
      const symbols = unit.example.split('　')
      if (symbols[0]?.endsWith(convert('ゃ'))) {
        unit.title = symbols[0][0] + ' + ' + convert('ゃ・ゅ・ょ')
      }
      for (const q of unit.questions) {
        if (q.skill === 'kana reading' && q.choices && q.answers[0] === 'ティ') {
          q.prompt = 'Which sound does ティ represent in ティー?'
          q.choices = ['ti', 'tei', 'chi']
          q.answers = ['ti']
          q.feedback = 'Read テ with small ィ as ti in one beat. The long mark adds another beat.'
        }
        if (q.skill !== 'kana spelling') continue
        const form = q.answers[0]
        if (form === 'ケーキ' && !q.prompt.includes('ke-ki')) {
          q.prompt += ' For keyboard conversion, type ke-ki.'
        }
      }
    }
  }

  // Constrain the cue where another particle would also form a valid sentence.
  // Match the lesson, skill and answer so an edit cannot shift a fix to a neighbor.
  function item(id, section, skill, answer) {
    const unit = Course.find(p => p.id === id)?.units[section - 1]
    return unit?.questions.find(q => q.skill === skill && q.answers[0] === answer)
  }
  const topic = item('lesson-1', 1, 'writing', 'は')
  if (topic?.prompt.includes('なおさん')) {
    topic.prompt = 'Mark Nao as the topic. なおさん___いちねんせいです。 Enter the topic particle.'
  }
  const agreement = item('lesson-2', 7, 'writing', 'ね')
  if (agreement?.prompt.includes('ここですよ')) {
    agreement.prompt = 'Replace よ in ここですよ to ask for agreement. Enter just the new particle.'
  }
  const objects = item('lesson-3', 3, 'writing', 'でを')
  if (objects?.prompt.includes('うち')) {
    objects.prompt = 'Delayed recall · うち___ざっし___よみます。 Mark the place of reading and the direct object. Enter the two particles in order.'
  }
  const price = item('numbers', 2, 'writing', 'はっぴゃくえん')
  if (price) price.feedback = 'Put small っ before ぴ and small ゃ after it. The beats are は・っ・ぴゃ・く・え・ん.'

  // The reading screen offers a Latin keyboard. Test comprehension of the
  // displayed text without requiring a separate kana input method.
  const owner = item('lesson-2', 4, 'reading', 'みお')
  if (owner) {
    owner.prompt = 'みおさんのです。 Whose item is it? Give the owner’s name in Latin letters without さん.'
    owner.answers = ['Mio', 'みお']
  }
  const teacher = item('extension-1', 1, 'reading', 'あおい')
  if (teacher) {
    teacher.prompt = 'ひろさんのせんせいのなまえはあおいです。 Give the teacher’s name in Latin letters.'
    teacher.answers = ['Aoi', 'あおい']
  }
  const verb = item('lesson-3', 1, 'reading', 'よむ')
  if (verb) {
    verb.prompt = 'よみません。 Give the dictionary form in Latin letters.'
    verb.answers = ['yomu', 'よむ']
    verb.feedback = 'Remove ません, then change the final み of よみ to む to get よむ.'
  }

  // The glossary names a particular chart entry. Include the reading context
  // for homographs, and leave legitimate English alternatives open.
  const kanji = Course.find(p => p.id === 'kanji')
  for (const unit of kanji?.units || []) {
    const glyph = unit.title[0]
    const read = unit.questions.find(q => q.skill === 'reading')
    if (!read?.prompt.includes(glyph)) continue
    read.prompt = unit.example + ' What does ' + glyph +
      ' represent? Give the English label or digits for that character alone.'
    if (glyph === '時' && read.answers[0] === 'hour') read.answers = ['hour', 'o’clock', 'time']
    if (glyph === '円' && read.answers[0] === 'yen') read.answers = ['yen', 'Japanese yen']
  }
}

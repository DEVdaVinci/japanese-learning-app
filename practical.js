// One section per lesson. Keep the two passes in objective order for study.js.
;(() => {
  'use strict'

  function pick(prompt, choices, answer, feedback) {
    return {skill:'practice', prompt, choices, answers:[answer], complete:true, feedback}
  }

  function fill(prompt, answer, feedback) {
    return {skill:'writing', prompt, answers:[answer], complete:true, feedback}
  }

  // Exact local clip keys. Numbered actions keep the listening response closed
  // without requiring Japanese transcription or displaying the spoken cue.
  function hear(audio, prompt, answer, feedback) {
    return {skill:'listening', audio, prompt, answers:[answer], complete:true, feedback}
  }

  function field(number, title, explain, example, meaning, pairs) {
    const questions = []
    for (const [pass, prefix] of ['Transfer', 'Delayed recall'].entries()) {
      pairs.forEach((pair, index) => {
        const q = pair[pass]
        const objective = number + '.' + (index + 1)
        questions.push({...q, objective, prompt:prefix + ' · ' + objective + ' · ' + q.prompt})
      })
    }
    return {id:'field-' + number, title:'Lesson ' + number + ' · ' + title,
      units:[{title, explain, example, meaning, questions}]}
  }

  window.FieldTasks = [
    field(1, 'Staff the welcome desk',
      'Read the sign-in cards and route each visitor. For a voice message, enter the number of the matching desk.',
      'うけつけはここです。', 'The reception desk is here.', [
        [
          pick('A badge says “Mao · volunteer”. Introduce Mao to a guest.',
            ['ボランティアはまおさんですか。', 'まおさんはボランティアです。', 'まおさんのボランティアです。'],
            'まおさんはボランティアです。', 'Make Mao the topic with は and give the role before です.'),
          pick('The roster lists Yui as a teacher. Which line introduces her to a parent?',
            ['ゆいさんのせんせいです。', 'ゆいさんはせんせいですか。', 'ゆいさんはせんせいです。'],
            'ゆいさんはせんせいです。', 'は introduces Yui as the topic. の would introduce Yui’s teacher.')
        ],
        [
          fill('The year box is empty. Turn なんねんせいです into a polite question. Enter only the final particle.',
            'か', 'Adding か asks the student to supply the missing year.'),
          fill('Check whether the visitor is a student. Write the polite question ending after がくせい. Enter three hiragana.',
            'ですか', 'です makes the noun polite and か signals a question.')
        ],
        [
          hear('おんがくのせんせい', 'A caller asks for a staff member. Enter the desk number. 1 Music teacher, 2 Music student, 3 English teacher.',
            '1', 'The last noun names the person. せんせい means teacher and おんがく gives the subject.'),
          hear('そらさんのにほんごのせんせいです。', 'A host introduces a guest. Enter the badge number. 1 Sora’s English teacher, 2 Sora’s Japanese teacher, 3 Sora’s Japanese classmate.',
            '2', 'Follow the two の links from Sora to the subject にほんご and then the role せんせい.')
        ]
      ]),

    field(2, 'Run a charity stall',
      'Help shoppers identify items, check prices and return lost property. Use the position of the person speaking to interpret each pointer.',
      'これはチケットです。', 'This is a ticket.', [
        [
          pick('You hold a mug. A shopper points to it from across the counter. Which word means “this one” in your reply?',
            ['それ', 'あれ', 'これ'], 'これ', 'The mug is in your hand, so use これ on its own.'),
          pick('A buyer asks which of three toys is free. Supply “which one” in ___がただですか。',
            ['どれ', 'どこ', 'どの'], 'どれ', 'どれ stands alone when the noun is understood.')
        ],
        [
          hear('そのぼうしはいくらですか。', 'A shopper speaks to you. Enter the tag number to check. 1 Hat beside you, 2 Bag beside you, 3 Hat in the shopper’s hand.',
            '1', 'その points toward you, the listener. ぼうし identifies the hat.'),
          hear('このほんはいくらですか', 'A buyer calls out. Enter the item number. 1 Book near you, 2 Hat near the buyer, 3 Book in the buyer’s hand.',
            '3', 'この puts the book near the speaker. いくら asks for the price.')
        ],
        [
          fill('A sign points to the exit far from both of you. Complete でぐちは___です。 Use the three-kana place word for “over there”.',
            'あそこ', 'あそこ refers to a distant place. あれ would point to a thing.'),
          fill('You are at the till. A caller asks where to pay. Say the register is here in レジは___です。 Give the two-kana place word.',
            'ここ', 'ここ locates the register at your own position.')
        ],
        [
          pick('A scarf has no label. Ask who owns it.',
            ['これはなんですか。', 'これはだれのですか。', 'これはどれですか。'],
            'これはだれのですか。', 'だれの asks for the owner of the item already in view.'),
          pick('A lost phone belongs to Ren. Which reply means “It’s Ren’s”?',
            ['れんさんです。', 'れんさんもです。', 'れんさんのです。'],
            'れんさんのです。', 'の lets Ren’s name stand for “Ren’s phone” when the item is clear.')
        ],
        [
          fill('A cup costs 200 yen. Add a plate at the same price. さら___にひゃくえんです。 Enter the particle for “also”.',
            'も', 'も marks the plate as another item with that price.'),
          fill('A coat is sold out. Say the shoes are sold out too in くつ___うりきれです。 Enter one particle.',
            'も', 'も carries the sold-out status over to the shoes.')
        ],
        [
          pick('A shopper mistakes a sample for merchandise. Say it is not for sale.',
            ['これはうりものです。', 'これもうりものです。', 'これはうりものじゃないです。'],
            'これはうりものじゃないです。', 'うりもの means an item for sale. じゃないです denies that label.'),
          pick('The tag wrongly says “leather”. Which correction rules out leather?',
            ['これはかわじゃないです。', 'これもかわです。', 'これはかわですか。'],
            'これはかわじゃないです。', 'After a noun such as かわ, replace affirmative です with じゃないです.')
        ],
        [
          fill('A buyer missed the discount sign. Give them new information with the final particle in はんがくです___。 Enter one kana.',
            'よ', 'よ draws attention to news that the price is half off.'),
          fill('You both see the same price sticker. Ask for agreement in にせんえんです___。 Enter one final particle.',
            'ね', 'ね invites the other person to confirm the amount with you.')
        ]
      ]),

    field(3, 'Plan the film club screening',
      'Use the club chat, venue notices and volunteer rota to arrange a show. For spoken times, enter digits without punctuation.',
      'えいがはごごです。', 'The film is in the afternoon.', [
        [
          fill('The flyer needs a polite verb for “sell”. Change うる to its affirmative ます form in hiragana.',
            'うります', 'For this verb, final る changes to り before ます.'),
          fill('A volunteer will bring drinks. Write the polite affirmative ます form of もってくる in hiragana.',
            'もってきます', 'The irregular くる becomes きます after もって.')
        ],
        [
          pick('The rota says “まいしゅう、いすをならべます。” Which job goes on your calendar?',
            ['Set out chairs every week', 'Set out chairs tomorrow only', 'Skip chair setup every week'],
            'Set out chairs every week', 'まいしゅう makes this a weekly duty. ならべます says you arrange the chairs.'),
          pick('The hall is booked for tomorrow only. Which message says you will use it tomorrow?',
            ['まいにちホールをつかいます。', 'あしたホールをつかいません。', 'あしたホールをつかいます。'],
            'あしたホールをつかいます。', 'あした places the action in the future and つかいます confirms the plan.')
        ],
        [
          fill('The team sells tickets at the entrance. いりぐち___チケット___うります。 Enter the action location and direct object particles together in order.',
            'でを', 'で marks where the sale happens. を marks what is sold.'),
          fill('Go to the hall and watch the film there. ホール___いきます。ホール___えいがをみます。 Use に and で once each. Enter both particles in order.',
            'にで', 'に marks the destination and で marks the place of viewing.')
        ],
        [
          hear('あした、ろくじはんにおきます。', 'A volunteer leaves a wake-up plan. Enter the alarm time in three digits, hour then minutes.',
            '630', 'ろくじはん means half past six. に puts waking at that time.'),
          hear('いま、ごごよじはんです。', 'The projectionist gives the current time. Enter it on the 24-hour lobby clock in four digits.',
            '1630', 'ごご places the time after noon. よじはん is four thirty, so set the clock to 16:30.')
        ],
        [
          fill('Invite a friend to watch the film. Complete いっしょにえいがをみ___。 Enter the polite invitation ending beginning with ま.',
            'ませんか', 'みませんか turns the negative question into an invitation to watch together.'),
          fill('Invite a classmate to come to the preview. Write just the ませんか form of くる in hiragana.',
            'きませんか', 'Use the stem き before the invitation ending.')
        ],
        [
          pick('A helper writes “あまりテレビをみません。” Which viewing habit goes in the club survey?',
            ['Watches every day', 'Never watches', 'Rarely watches'],
            'Rarely watches', 'あまり with a negative means infrequently. It leaves room for occasional viewing.'),
          pick('Your survey says “sometimes”. Complete ___えいがをみます。',
            ['ときどき', 'いつも', 'まいばん'], 'ときどき', 'ときどき means occasionally. いつも means always and まいばん means every evening.')
        ],
        [
          pick('Post the plan in day, place, object, action order. Tomorrow you will play music at the venue.',
            ['あしたかいじょうでおんがくをながします。', 'かいじょうであしたおんがくをながします。', 'あしたおんがくをかいじょうでながします。'],
            'あしたかいじょうでおんがくをながします。', 'Start with あした. Put the venue before the music to follow the requested order.'),
          pick('Pick the line for today’s screening that follows the notice template. Time, place, object, verb.',
            ['きょうえいがをへやでみます。', 'へやできょうえいがをみます。', 'きょうへやでえいがをみます。'],
            'きょうへやでえいがをみます。', 'きょう gives the day, へやで the room and えいがを the object before みます.')
        ],
        [
          fill('You work Friday but take Saturday off. Mark Saturday as the contrasting topic in どようび___やすみます。 Enter one kana.',
            'は', 'は sets Saturday apart from your Friday shift.'),
          fill('The club usually meets in town. Make next week the topic in ___うちでみます。 Enter らいしゅう followed by its topic marker.',
            'らいしゅうは', 'The は after らいしゅう sets next week as the topic.')
        ]
      ])
  ]

  // The weather desk already tests the end of a wait vs. a deadline.
  // Add an optional change of register to its ungraded speaking turn,
  // leaving the exercise key, recording, model and eligibility intact.
  const wait = window.Course?.find(pack => pack.id === 'advanced-1')?.units[1]?.questions
    .find(q => q.skill === 'speaking' && q.answers[0] === 'じゅうにじまでまってください')
  if (wait && !wait.prompt.includes('Optional role switch')) {
    wait.prompt += ' Optional role switch: Ask a close friend to wait until noon, then make the same request in a formal passenger announcement.'
    wait.feedback += ' A friend might hear 「お昼の12時まで待ってくれる？」. Passengers might hear 「恐れ入りますが、正午までお待ちください。」 Both refer to noon. お待ちください makes the request more formal. Other phrasings are possible.'
  }
})()

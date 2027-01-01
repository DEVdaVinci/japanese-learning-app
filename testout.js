// A second context for each reading and grammar objective in lessons 1–3.
// The review key identifies the objective. formId identifies this particular check.
;(() => {
  'use strict'

  function reading(prompt, answers, feedback) {
    return {prompt, answers, feedback}
  }

  // The session shuffles these options before display.
  function grammar(prompt, choices, feedback) {
    return {prompt, choices, answers:[choices[0]], feedback}
  }

  const bank = {
    'lesson-1/0': {
      reading:reading('あやさんはにねんせいです。けんさんはよねんせいです。 Which year is Ken in? Enter one digit.',
        ['4'], 'けんさん sets the topic of the second sentence. よねんせい means a fourth-year student.'),
      grammar:grammar('Tell the group that Risa is a student. Which line makes that statement?',
        ['りささんはがくせいです。', 'りささんはがくせいですか。', 'りささんのがくせいです。'],
        'は marks Risa as the topic. End the statement with がくせいです.')
    },
    'lesson-1/1': {
      reading:reading('「いま、なんじですか。」「ごごにじはんです。」 Enter the reply as a 24-hour clock time in HH:MM format.',
        ['14:30'], 'The question asks for the current time. ごご marks the afternoon and はん adds half an hour.'),
      grammar:grammar('You think Sora is a first-year student. Ask Sora to confirm that guess.',
        ['いちねんせいですか。', 'なんねんせいですか。', 'いちねんせいです。'],
        'Keep the proposed year and add か. Asking なんねんせい leaves the year open.')
    },
    'lesson-1/2': {
      reading:reading('ゆかさんのともだちのなまえはまいです。 Give the friend’s name in Latin letters or hiragana, without さん.',
        ['Mai', 'まい'], 'Follow the two links from Yuka to her friend and then to that friend’s name.'),
      grammar:grammar('You need to call a teacher. Which label means “the teacher’s telephone number”?',
        ['せんせいのでんわばんごう', 'でんわばんごうのせんせい', 'せんせいはでんわばんごうです'],
        'The number comes last. The person it belongs to comes before の.')
    },
    'lesson-2/0': {
      reading:reading('それはにひゃくえんです。あれはごひゃくえんです。 Give the price of the item by the listener in digits only.',
        ['200'], 'それ points to the item near the listener. にひゃく is two hundred.'),
      grammar:grammar('You and a friend stand together. Point to a bicycle far from both of you. ＿＿はじてんしゃです。',
        ['あれ', 'これ', 'それ'], 'Use あれ on its own for an object away from both people.')
    },
    'lesson-2/1': {
      reading:reading('そのペンはごじゅうえんです。このペンははちじゅうえんです。 How much is the pen near the speaker? Enter digits only.',
        ['80'], 'この points to the pen by the speaker. はちじゅう means eighty.'),
      grammar:grammar('The customer is holding a bag. How do you refer to that bag beside them? ＿＿かばんはにせんえんです。',
        ['その', 'それ', 'あの'], 'Use その before the noun for something by the listener. それ stands alone.')
    },
    'lesson-2/2': {
      reading:reading('ここはカフェです。そこはほんやです。 Who is closer to the bookstore? Enter speaker, listener or neither.',
        ['listener'], 'ほんや is the bookstore. そこ places it by the person being addressed.'),
      grammar:grammar('Your friend is standing at the post office entrance. From across the street, tell them “The post office is right there by you.”',
        ['ゆうびんきょくはそこです。', 'ゆうびんきょくはここです。', 'ゆうびんきょくはあそこです。'],
        'The location is near the listener, so use そこ for the spot.')
    },
    'lesson-2/3': {
      reading:reading('「このペンはだれのですか。」「あきさんのです。かばんはりくさんのです。」 Give the pen owner’s name in Latin letters or hiragana, without さん.',
        ['Aki', 'あき'], 'The first reply supplies the owner of the pen. The next sentence switches to the bag.'),
      grammar:grammar('Someone left a notebook. Ask who owns it without repeating the word for notebook.',
        ['これはだれのですか。', 'これはだれですか。', 'これはどれですか。'],
        'の carries the ownership link when the notebook is already understood. だれ alone asks who someone is.')
    },
    'lesson-2/4': {
      reading:reading('ほんはろっぴゃくえんです。とけいはにせんえんです。ざっしもろっぴゃくえんです。 How many items share the book’s price, counting the book? Enter one digit.',
        ['2'], 'も links the magazine to the book at six hundred yen. The watch costs two thousand.'),
      grammar:grammar('Hana is a second-year student. Which reply explicitly says you are one too?',
        ['わたしもにねんせいです。', 'わたしはにねんせいですか。', 'わたしのにねんせいです。'],
        'Place も after わたし to add yourself to the group.')
    },
    'lesson-2/5': {
      reading:reading('あきさんはにほんじんではありません。まきさんはにほんじんです。 Who is Japanese? Give the name in Latin letters or hiragana, without さん.',
        ['Maki', 'まき'], 'ではありません rules out Aki. The statement about Maki ends in affirmative です.'),
      grammar:grammar('A friend mistakes a dictionary for a magazine. Which reply says “It isn’t a magazine”?',
        ['ざっしじゃないです。', 'じしょじゃないです。', 'ざっしです。'],
        'Place じゃないです after the label you want to reject, ざっし.')
    },
    'lesson-2/6': {
      reading:reading('「トイレはどこですか。」「ここですよ。」 Is the reply giving directions or asking for confirmation? Enter directions or confirmation.',
        ['directions'], 'The reply points out a location. よ draws the other person’s attention to it.'),
      grammar:grammar('Both of you can see the same price. Ask for agreement with “It’s 700 yen, right?”',
        ['ななひゃくえんですね。', 'ななひゃくえんですよ。', 'ななひゃくえんのです。'],
        'ね invites the other person to agree with your reading of the price.')
    },
    'lesson-3/0': {
      reading:reading('まいにち、にほんごをはなします。 Give the dictionary form of the verb in Latin letters or hiragana.',
        ['hanasu', 'はなす'], 'The polite stem ends in し. Restore す for the dictionary form of “speak”.'),
      grammar:grammar('You plan to stay up. Choose the polite negative form of ねる.',
        ['ねません', 'ねりません', 'ねます'], 'This ru-verb drops る before ません. The extra り would follow the u-verb pattern.')
    },
    'lesson-3/1': {
      reading:reading('まいばんほんをよみます。あしたはえいがをみます。 Which activity is a one-time plan? Enter reading or watching.',
        ['watching'], 'まいばん repeats every evening. あした sets the movie plan for tomorrow.'),
      grammar:grammar('A teammate asks when you practise. Choose the line that describes a weekly routine.',
        ['まいしゅうテニスをします。', 'あしたテニスをします。', 'きょうテニスをします。'],
        'まいしゅう means every week. The polite nonpast can express a routine or a future plan.')
    },
    'lesson-3/2': {
      reading:reading('カフェでパンをたべます。だいがくにいきます。 Where does the speaker eat? Give the place in one English word, without an article.',
        ['cafe', 'café', 'coffeehouse'], 'で marks the setting of the meal. に gives the destination of the trip.'),
      grammar:grammar('Fill the gaps in order to say “I buy a magazine at the station.” えき＿＿ざっし＿＿かいます。',
        ['で → を', 'に → を', 'を → で'], 'Mark the setting of the purchase with で and the thing bought with を.')
    },
    'lesson-3/3': {
      reading:reading('ごぜんはちじにおきます。ごぜんくじはんにいきます。 Give the departure time in H:MM or HH:MM format.',
        ['9:30', '09:30'], 'The time before いきます is nine thirty. Eight is the wake-up time.'),
      grammar:grammar('Choose the sentence that explicitly marks the exact hour for going home tomorrow.',
        ['あしたろくじにかえります。', 'あしたにろくじかえります。', 'あしたろくじごろかえります。'],
        'Leave あした on its own and put に after ろくじ. ごろ would make it approximate.')
    },
    'lesson-3/4': {
      reading:reading('「きんようびにいっしょにカフェにいきませんか。」「いいですね。」 Give the proposed day as a full English weekday name.',
        ['Friday'], 'The invitation ends in いきませんか. きんようびに sets the outing for Friday.'),
      grammar:grammar('Invite a classmate to listen to music together. Use a polite negative question. いっしょにおんがくを＿＿。',
        ['ききませんか', 'ききません', 'ききます'], 'きき is the stem of きく. Follow it with ませんか to invite someone.')
    },
    'lesson-3/5': {
      reading:reading('コーヒーをよくのみます。ジュースはあまりのみません。 Which drink does the speaker have more often? Give one English word.',
        ['coffee'], 'よく means often. あまり with のみません makes juice the less frequent drink.'),
      grammar:grammar('Your log has zero cinema visits. Choose the line that says you never go.',
        ['ぜんぜんえいがかんにいきません。', 'ときどきえいがかんにいきます。', 'よくえいがかんにいきます。'],
        'ぜんぜん with a negative verb rules out every visit. ときどき still allows some visits.')
    },
    'lesson-3/6': {
      reading:reading('パンをあさ、うちでたべます。 Which comes first in the Japanese sentence? Enter time, place or object.',
        ['object'], 'パンを names what is eaten. It comes before both the time and the place.'),
      grammar:grammar('Arrange “I watch TV at home tonight” in place, time, object, verb order.',
        ['うちでこんばんテレビをみます。', 'こんばんうちでテレビをみます。', 'テレビをうちでこんばんみます。'],
        'Start with the setting うちで, then こんばん. Keep を with テレビ and finish with the verb.')
    },
    'lesson-3/7': {
      reading:reading('にちようびははたらきません。どようびははたらきます。 Give the workday as a full English weekday name.',
        ['Saturday'], 'The contrasting day topics have different endings. The affirmative verb follows どようびは.'),
      grammar:grammar('Change パンをかいます。 to make bread the contrastive topic while keeping the same action.',
        ['パンはかいます。', 'パンをはかいます。', 'パンではかいます。'],
        'When contrasting what you buy, は replaces the direct object particle を.')
    }
  }

  function forms(unitItems) {
    const checks = []
    for (const q of unitItems) {
      if (/^Delayed/i.test(q.prompt)) continue
      const task = bank[q.unit]?.[q.skill]
      if (!task) continue
      const {key, unit, chapter, section, skill} = q
      const check = {key, unit, chapter, section, skill, formId:'v1/'+key,
        prompt:task.prompt, answers:[...task.answers], feedback:task.feedback, complete:true}
      if (task.choices) check.choices = [...task.choices]
      checks.push(check)
    }
    return checks
  }

  window.Testout = Object.freeze({forms})
})()

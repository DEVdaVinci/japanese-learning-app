// A second context for the reading and grammar checks in lessons 1–3 and kanji.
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

  // Prices and times require reading the entire expression. The second
  // compound checks pronunciation separately, with a different number.
  const signs = [
    [reading('A stall lists はがき · 百一円. Enter the postcard price in digits only.',
      ['101'], '百 supplies one hundred. 一 adds a single yen in the ones place.'),
    grammar('A cashier returns 一円 in change. Which reading gives the full amount?',
      ['いちえん', 'ひとえん', 'いっえん'], 'Keep the full sound いち before the currency marker えん.')],
    [reading('Two tickets remain on the board. A · 十二円 and B · 二十一円. Enter ticket B’s price in digits only.',
      ['21'], 'In 二十一, the two goes before 十 and counts the tens. The final 一 adds one.'),
    grammar('A receipt lists 二百円 for a snack. How would the cashier read that amount?',
      ['にひゃくえん', 'にじゅうえん', 'にびゃくえん'], 'After に, 百 keeps its ordinary reading ひゃく. 円 comes last.')],
    [reading('Your appointment card says ごご三時. Give the hour on a 24-hour clock in two digits. Omit minutes.',
      ['15'], '三時 is three o’clock. ごご puts it in the afternoon, so add twelve hours.'),
    grammar('Read the full amount on this train ticket. 三千五百円',
      ['さんぜんごひゃくえん', 'さんせんごひゃくえん', 'さんびゃくごじゅうえん'], 'After 三, せん changes to ぜん. Add ごひゃく for the remaining five hundred yen.')],
    [reading('A receipt lists おちゃ · 四百二十円. Give the price of the tea in digits only.',
      ['420'], '四百 counts four hundreds. 二十 adds two tens.'),
    grammar('The bookseller points to 四千円. Which reading gives that price?',
      ['よんせんえん', 'よせんえん', 'よんひゃくえん'], 'Use よん before せん. The shorter よ occurs in the hour reading.')],
    [reading('Your departure board shows ごご五時. Enter the two-digit hour in 24-hour time, without minutes.',
      ['17'], '五時 is five o’clock. ごご places the departure twelve hours after the morning reading.'),
    grammar('A ticket machine displays 五百二十円. Which reading names the fare?',
      ['ごひゃくにじゅうえん', 'ごじゅうにえん', 'ごひゃくじゅうにえん'], '五 counts the hundreds here. 二十 adds twenty before the ending えん.')],
    [reading('The lunch menu lists カレー · 六百五十円. Enter the curry price in digits only.',
      ['650'], '六百 gives six hundreds. 五十 supplies five tens.'),
    grammar('Your host lists 六千円 for dinner. How do you read the price?',
      ['ろくせんえん', 'ろっせんえん', 'ろっぴゃくえん'], 'Keep the final く before せん. The shortened form occurs in 六百.')],
    [reading('A café board lists ケーキ · 七百五円. Give the cake price in digits only.',
      ['705'], '七百 gives seven hundreds. With no 十, the final 五 adds five ones.'),
    grammar('A festival pass costs 七万円. Which reading gives the full price?',
      ['ななまんえん', 'ななせんえん', 'ななじゅうえん'], '万 groups the seven into ten-thousands. Read the amount as ななまん before えん.')],
    [reading('The last bus leaves at ごご八時. Enter the two-digit hour in 24-hour time, without minutes.',
      ['20'], '八時 is eight o’clock. The evening marker ごご moves the hour into the second half of the day.'),
    grammar('A hostel quotes 八百円 for breakfast. Choose the reading of that amount.',
      ['はっぴゃくえん', 'はちひゃくえん', 'はっせんえん'], '八 shortens to はっ and 百 begins with ぴゃ after it. Finish with えん.')],
    [reading('A shop label reads ノート · 百九十円. Give the notebook price in digits only.',
      ['190'], 'Start with 百 and add 九十. The nine counts tens here.'),
    grammar('Read the full fare on the coach display. 九千円',
      ['きゅうせんえん', 'きゅうじゅうえん', 'きゅうひゃくえん'], 'Use きゅう with 千. It counts nine thousands before the yen marker.')],
    [reading('A table sign lists ランチ · 九百十八円. Enter the lunch price in digits only.',
      ['918'], 'After 九百, 十八 contributes a single ten and eight ones.'),
    grammar('A receipt shows 十万円. Which reading would you use for the amount?',
      ['じゅうまんえん', 'じゅうえん', 'いちまんえん'], '十 counts ten groups of 万. Read both units before adding えん.')],
    [reading('Your train ticket shows 二千百五十円. Enter the fare in digits only, without commas.',
      ['2150'], '二千 gives two thousand. 百 adds one hundred and 五十 adds fifty.'),
    grammar('Choose the full reading of 六百円 on a museum ticket.',
      ['ろっぴゃくえん', 'ろくひゃくえん', 'ろくびゃくえん'], 'Before 百, ろく shortens to ろっ and ひゃく becomes ぴゃく.')],
    [reading('A shop lists コート · 五千三十円. Give the coat price in digits only, without commas.',
      ['5030'], '五千 supplies five thousand. 三十 adds thirty, leaving the hundreds place empty.'),
    grammar('How do you read 八千円 on a hotel bill?',
      ['はっせんえん', 'はちせんえん', 'はっぴゃくえん'], '八 shortens to はっ before 千. Read the currency ending separately as えん.')],
    [reading('The bicycle rental deposit is 一万二千五百円. Enter the amount in digits only, without commas.',
      ['12500'], '一万 gives ten thousand. Add 二千 and 五百 to get the full deposit.'),
    grammar('Read the price of a used camera marked 四万円.',
      ['よんまんえん', 'よんせんえん', 'よんひゃくえん'], '四 multiplies 万. Read よんまん for four groups of ten thousand and add えん.')],
    [reading('A notice lists うけつけ · 三時 and チケット · 三百五十円. Enter the ticket price in digits only.',
      ['350'], '円 identifies the price. 三百五十 is three hundreds and five tens.'),
    grammar('Choose the full reading for a bag tagged 二千円.',
      ['にせんえん', 'にせんじ', 'にひゃくえん'], 'The final 円 gives えん after にせん. The hour ending じ would indicate a time.')],
    [reading('The gate notice says ごご二時. Enter the two-digit hour in 24-hour time, without minutes.',
      ['14'], '時 follows the hour. 二時 is two o’clock and ごご puts it after noon.'),
    grammar('Which reading gives the closing time on a sign marked 九時?',
      ['くじ', 'きゅうじ', 'きゅうえん'], 'Use く for nine directly before the clock suffix じ. The price suffix would be えん.')]
  ]
  signs.forEach(([reading, grammar], index) => {
    bank['kanji/'+index] = {reading, grammar}
  })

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

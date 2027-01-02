// Alternate reading, grammar and application checks for the six-skill course.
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

  // Reuse the choice interaction for short decisions in a new setting.
  // Keep the original skill on the saved item so its history still joins.
  const applications = {
    'lesson-1/0': grammar('A volunteer writes さきさんはかいしゃいんです。 Which detail belongs on Saki’s badge?',
      ['Company employee', 'University student', 'School teacher'],
      'The role follows は. かいしゃいん is a company employee.'),
    'lesson-1/1': grammar('The visitor form shows “せんこうはなんですか。” Which reply fills the missing detail?',
      ['れきしです。', 'にじです。', 'にじゅっさいです。'],
      'せんこう asks for a field of study. れきし gives history, while the other replies give a time and an age.'),
    'lesson-1/2': grammar('The contact sheet reads なつさんのともだちのでんわばんごう. Whom will you reach at that number?',
      ['Natsu’s friend', 'Natsu’s teacher', 'Natsu'],
      'Read from the right. The number belongs to ともだち, and なつさんの tells you whose friend.'),
    'lesson-2/0': grammar('A clerk sorts three parcels and says これはごじゅうえんです。それはごひゃくえんです。あれはごせんえんです。 Which price goes on the parcel you hold?',
      ['500 yen', '50 yen', '5,000 yen'],
      'The clerk uses それ for the item near you. ごひゃく means five hundred.'),
    'lesson-2/1': grammar('A guide holds a map. You are empty-handed. The guide says このちずはにほんごです。 Which map do you need for Japanese labels?',
      ['The map the guide holds', 'A map near you', 'A map far from both of you'],
      'この modifies ちず and places it by the speaker, the guide.'),
    'lesson-2/2': grammar('A tourist beside you points across the river and says ぎんこうはあそこです。 Where should you look for the bank?',
      ['Over there, far from both speakers', 'Right here by the tourist', 'Right there by the listener'],
      'あそこ indicates a place away from both people. ここ and そこ would each anchor it to a person.'),
    'lesson-2/3': grammar('A volunteer asks about a ticket. The tag shows ゆき. Give the short possessive reply meaning “It’s Yuki’s.”',
      ['ゆきさんのです。', 'ゆきさんです。', 'ゆきさんのですか。'],
      'Use の after the name to stand for the ticket. The reply is a statement, so finish with です.'),
    'lesson-2/4': grammar('The guest list reads あおさんはせんせいです。かなさんもせんせいです。 Which badges should go in the teacher tray?',
      ['Both Ao and Kana', 'Only Ao', 'Only Kana'],
      'も adds Kana to the group already established by the first sentence. Both guests teach.'),
    'lesson-2/5': grammar('The room sign says ここはとしょかんじゃありません。ここはしょくどうです。 Which label belongs on your map?',
      ['Dining hall', 'Library', 'Bookstore'],
      'じゃありません rules out the library. The second line identifies the place as しょくどう.'),
    'lesson-2/6': grammar('You and the cashier both see the total. Select the line asking for agreement that the bill is 800 yen.',
      ['はっぴゃくえんですね。', 'はっぴゃくえんですよ。', 'はっぴゃくえんじゃないです。'],
      'ね checks shared understanding. よ presents information and じゃないです denies the amount.'),
    'lesson-3/0': grammar('The rota says あした、わたしははたらきません。 Choose the dictionary form to file this verb under.',
      ['はたらく', 'はたらきる', 'はたらす'],
      'The polite stem ends in き. Restore く to get the dictionary form of “work”.'),
    'lesson-3/1': grammar('The rota shows a single trip to Kyoto tomorrow afternoon. Choose the matching note.',
      ['あしたのごご、きょうとにいきます。', 'まいにちごご、きょうとにいきます。', 'あしたのごご、きょうとにいきません。'],
      'あしたのごご fixes one afternoon. The affirmative ending confirms the trip.'),
    'lesson-3/2': grammar('Your guest will eat lunch in the park and then return home. Which route note matches both actions?',
      ['こうえんでひるごはんをたべます。うちにかえります。', 'こうえんにいきます。うちでひるごはんをたべます。', 'うちでひるごはんをたべます。こうえんにいきます。'],
      'こうえんで gives the setting of lunch. うちに tells you the destination after eating.'),
    'lesson-3/3': grammar('The reminder reads まいあさ、ろくじにおきます。 Which alarm pattern does this describe?',
      ['Every morning at six', 'Tomorrow only at six', 'Every morning around seven'],
      'まいあさ repeats the alarm every morning. ろくじに sets the stated hour.'),
    'lesson-3/4': grammar('A friend sends こんや、いっしょにえいがをみませんか。 You want to accept and suggest watching together.',
      ['いいですね。みましょう。', 'こんやはちょっと…。', 'きょうはみません。'],
      'みましょう invites the two of you to go ahead with watching. The other replies signal difficulty or decline.'),
    'lesson-3/5': grammar('The club form reads あまりしんぶんをよみません。 Which frequency should the secretary record?',
      ['Seldom', 'Every morning', 'Often'],
      'あまり with a negative verb indicates low frequency.'),
    'lesson-3/6': grammar('The diary entry おちゃをうちでのみます。 needs the setting first. Keep each noun with its particle and leave the verb last.',
      ['うちでおちゃをのみます。', 'うちをおちゃでのみます。', 'うちでのみますおちゃを。'],
      'Move うちで together. The drink keeps を, and のみます closes the sentence.'),
    'lesson-3/7': grammar('A friend asks whether you read books and magazines. You read magazines only. Choose the contrasting reply.',
      ['ほんはよみません。ざっしはよみます。', 'ほんはよみます。ざっしはよみません。', 'ほんもざっしもよみます。'],
      'は sets the two topics apart. Match the negative ending with the book and the affirmative ending with the magazine.')
  }

  const kanjiTasks = [
    grammar('A ticket costs ten yen plus one yen. Which price tag shows the total?',
      ['十一円', '一十円', '一万円'], 'The extra one goes after 十. Finish the price with 円.'),
    grammar('Your shift starts at two. The notice board uses kanji only. Which entry gives your start time?',
      ['二時', '十二時', '二十時'], 'Read the number before 時. Adding 十 turns two into twelve or twenty.'),
    grammar('Three prizes cost 100 yen each. Choose the line for the whole purchase.',
      ['三百円', '三十円', '三万円'], 'Three lots of one hundred use 三 followed by 百.'),
    grammar('A café gives you a 50-yen voucher toward a 90-yen drink. Which amount remains to pay?',
      ['四十円', '四百円', '四千円'], 'The difference is four tens. Put 四 immediately before 十.'),
    grammar('Two badges cost 250 yen each. Which receipt lists the combined price?',
      ['五百円', '五十円', '五千円'], 'Together they cost five hundreds. 百 sits between the digit and the currency marker.'),
    grammar('Your train leaves an hour after five in the morning. Which sign has the departure hour?',
      ['六時', '五時', '十六時'], 'One hour after five is six. Write the hour before 時.'),
    grammar('At the till you have a 10-yen coin. A sticker costs 3 yen. Choose the amount of change you should receive.',
      ['七円', '十七円', '七十円'], 'The change is seven yen. Read 七 before 円 with no tens unit.'),
    grammar('Your bag costs 8,000 yen and the strap costs 80 yen. Pick the total on the receipt.',
      ['八千八十円', '八千八百円', '八百八十円'], 'Use 八千 for the bag and 八十 for the strap. Leave the empty hundreds place out.'),
    grammar('A 1,000-yen ticket has a 100-yen discount. Pick the amount you pay.',
      ['九百円', '九千円', '九十円'], 'Subtract one hundred from a thousand. 九 counts the remaining hundreds.'),
    grammar('The class starts at 1 p.m. Pick the sign that shows the same hour on a 24-hour clock.',
      ['十三時', '三十時', '三時'], 'Add twelve to the afternoon hour. Three after 十 gives thirteen.'),
    grammar('The shop quotes 400 yen for the book and 20 yen for wrapping. Pick your total.',
      ['四百二十円', '四百二円', '四千二十円'], 'Place 四 before 百 for the book and 二 before 十 for the wrapping.'),
    grammar('The deposit is 2,000 yen. Add a 70-yen fee. Which amount appears on your receipt?',
      ['二千七十円', '二千七百円', '二百七十円'], 'The fee belongs in the tens place after 二千. Skip the empty hundreds place.'),
    grammar('A supplier asks for three groups of ten thousand yen plus a thousand yen for delivery. Select the matching total.',
      ['三万千円', '三万百円', '三千百円'], '三万 covers the goods. 千 adds a single thousand before 円.'),
    grammar('A menu has dropped its currency labels. Which corrected line shows 1,500 yen?',
      ['千五百円', '千五十円', '一万五千円'], '円 follows the full amount. Combine 千 for a thousand and 五百 for five hundred.'),
    grammar('A notice reads 受付は四時から六時までです。 Which entry gives the end time?',
      ['六時', '四時', '六円'], 'から follows the start. まで follows the end, and 時 marks the clock hour.')
  ]
  kanjiTasks.forEach((task,index) => { applications['kanji/'+index] = task })

  // Introductory checks combine fixed reply formats with everyday decisions.
  const scenes = {
    'greetings/0': {
      reading:reading('A card at noon reads こんにちは。 How does the last kana sound in this greeting? Enter wa or ha.',
        ['wa'], 'The final は in the daytime greeting has the particle pronunciation wa.'),
      grammar:grammar('The school principal arrives at breakfast. Use the full polite morning greeting.',
        ['おはようございます。', 'おはよう。', 'こんにちは。'],
        'The longer morning greeting adds ございます when addressing a senior.'),
      practice:grammar('A summer camp sends a message to every cabin. When should the leader send 「おやすみ。」?',
        ['At bedtime', 'At the start of lunch', 'At morning roll call'],
        'This farewell closes the day when the campers are ready for sleep.')
    },
    'greetings/1': {
      reading:reading('「いってきます。」「いってらっしゃい。」 Which person stays home during this exchange? Enter first or second.',
        ['second'], 'The person staying behind says いってらっしゃい in reply to the person leaving.'),
      grammar:grammar('Introduce yourself to a partner named Kota. You are Nami. Which introduction gives just your own name politely?',
        ['なみです。', 'なみさんです。', 'こうたです。'],
        'Use your own name followed directly by です. Reserve さん for another person.'),
      practice:grammar('Someone walks through the door and calls ただいま。 Give the polite response from inside the house.',
        ['おかえりなさい。', 'いってらっしゃい。', 'はじめまして。'],
        'Welcome a returning person with おかえりなさい. いってらっしゃい fits a departure.')
    },
    'greetings/2': {
      reading:reading('「すみません。」「はい。」「みずをおねがいします。」 What drink does the guest request? Use one English word.',
        ['water'], 'The request follows the call for attention. みず names the drink.'),
      grammar:grammar('Order tea and coffee together. Pick the line where both items share one request.',
        ['おちゃとコーヒーをおねがいします。', 'おちゃとコーヒーですか。', 'おちゃとコーヒーじゃないです。'],
        'と joins the two drinks. The whole order takes を before おねがいします.'),
      practice:grammar('A visitor hands you a brochure as you leave. Offer polite thanks directly to the visitor.',
        ['ありがとうございます。', 'ごちそうさまでした。', 'おかえりなさい。'],
        'Use ありがとうございます for a favour such as receiving a brochure. ごちそうさまでした thanks someone for a meal.')
    },
    'numbers/0': {
      reading:reading('Two room labels read A · よんじゅうに and B · にじゅうよん. Enter the room number for B in two digits.',
        ['24'], 'に comes before じゅう in B, giving two tens. よん adds the four ones.'),
      grammar:grammar('A ticket machine shows 95. Choose the reading that puts the tens digit first.',
        ['きゅうじゅうご', 'ごじゅうきゅう', 'じゅうきゅうご'],
        'Read nine tens as きゅうじゅう and finish with five.'),
      practice:grammar('Your friend says the door code one digit at a time. ろく、ゼロ、さん。 Which keypad entry opens the door?',
        ['603', '630', '063'], 'Keep the zero in the middle of the code. A pause separates each digit.')
    },
    'numbers/1': {
      reading:reading('The label says バッグ · さんまんろくせんえん. Enter the bag price in digits only, without a comma.',
        ['36000'], 'さんまん is three groups of ten thousand. ろくせん adds six thousand.'),
      grammar:grammar('A cashier reads a bill of 6,800 yen. Choose the version with the correct sound change.',
        ['ろくせんはっぴゃくえん', 'ろくせんはちひゃくえん', 'ろくせんはっせんえん'],
        'Keep ろく before せん. For eight hundreds use はっぴゃく before えん.'),
      practice:grammar('You hear よんせんさんびゃくえん for a bag. A friend gives you a 300-yen voucher. Pick the amount left to pay.',
        ['4,000 yen', '4,300 yen', '4,030 yen'], 'The original price contains four thousands and three hundreds. The voucher covers the hundreds.')
    },
    'numbers/2': {
      reading:reading('An appointment note reads ごごしちじはんです。 Enter the time on a 24-hour clock in HH:MM format.',
        ['19:30'], 'ごご moves seven to the evening. はん adds thirty minutes.'),
      grammar:grammar('Someone replies はたちです。 Which question asks for exactly that information?',
        ['なんさいですか。', 'いまなんじですか。', 'いくらですか。'],
        'はたち gives an age of twenty. さい in the question asks how old the person is.'),
      practice:grammar('The museum opens at noon. Choose the time for a visit half an hour before opening.',
        ['ごぜんじゅういちじはん', 'ごごじゅういちじはん', 'ごぜんじゅういちじ'],
        'Half an hour before noon is eleven thirty in the morning. End the hour with はん.')
    },
    'extension-1/0': {
      reading:reading('はなさんのともだちのなまえはえりです。えりさんのせんせいはなおさんです。 Give the teacher’s name in Latin letters or hiragana, without さん.',
        ['Nao','なお'], 'The second sentence links Eri to her teacher with の. The name comes after は.'),
      grammar:grammar('Your badge needs the phrase “my friend’s teacher of Japanese”. Which label fits?',
        ['わたしのともだちのにほんごのせんせい', 'わたしのにほんごのせんせいのともだち', 'にほんごのともだちのわたし'],
        'Start with the intended role at the end. にほんご identifies the subject and わたしのともだち identifies the student.'),
      practice:grammar('A volunteer says そうたさんのせんせいのなまえはかなです。 Which contact belongs in the box for Sota’s teacher?',
        ['Kana', 'Sota', 'Sota’s classmate'], 'The first の leads to the teacher and the second to that person’s name. Kana fills the name slot.')
    },
    'extension-1/1': {
      reading:reading('「でんわばんごうはに、なな、よんですか。」「いいえ、に、なな、はちです。」 Enter the corrected three digits in order.',
        ['278'], 'いいえ rejects the initial guess. Keep the first two digits and replace the last with はち.'),
      grammar:grammar('A form says “student”. You ask だいがくせいですか。 Pick the correction from someone still in high school.',
        ['いいえ、こうこうせいです。', 'はい、だいがくせいです。', 'はい、そうです。'],
        'Reject the specific guess with いいえ. Then give the corrected role こうこうせい.'),
      practice:grammar('You need a missing registration detail. Ask what year a student is in without suggesting a year.',
        ['なんねんせいですか。', 'にねんせいですか。', 'なんさいですか。'],
        'なんねんせい asks for an unknown school year. にねんせい checks a particular year and なんさい asks for age.')
    },
    'extension-2/0': {
      reading:reading('A reporter holds a camera. The guide says 「そのカメラはわたしのです。」 Who owns it? Enter reporter or guide.',
        ['guide'], 'その points toward the reporter. わたしの identifies the speaker, the guide, as owner.'),
      grammar:grammar('You hold a wallet. A friend says 「それはわたしのです。」 From your own viewpoint, confirm that this wallet belongs to your friend.',
        ['これはあなたのですね。', 'それはわたしのですね。', 'あれはあなたのですね。'],
        'In your reply the wallet is near you, so say これ. The person you address is the owner.'),
      practice:grammar('A visitor points to a key beside you and asks 「そのかぎはだれのですか。」 Give the short possessive reply meaning “It’s Yui’s.”',
        ['ゆいさんのです。', 'ゆいさんです。', 'ゆいさんのですか。'],
        'Attach の to the owner’s name and use the statement ending. The known item can stay implicit.')
    },
    'extension-2/1': {
      reading:reading('「あのペンは五百円ですか。」「いいえ、五十円ですよ。」 Enter the price of two such pens in digits only.',
        ['100'], 'The reply corrects 五百 to 五十. Two pens at fifty yen each cost one hundred.'),
      grammar:grammar('An assistant points out a price you had overlooked. Which line supplies that information with the appropriate final particle?',
        ['八百円ですよ。', '八百円ですね。', '八百円ですか。'],
        'Use よ to point out the price to someone who has missed it. ね seeks agreement.'),
      practice:grammar('A buyer has 2,000 yen for a hat marked 千三百円. Which change should you hand back?',
        ['七百円', '三百円', '千七百円'], 'Read 千三百 as thirteen hundred. Subtract that amount from two thousand.')
    },
    'extension-3/0': {
      reading:reading('「かようびはどうですか。」「かようびはちょっと…。もくようびはどうですか。」 Give the new proposal as a full English weekday name.',
        ['Thursday'], 'The hesitant first phrase sets Tuesday aside. もくようび offers Thursday.'),
      grammar:grammar('A friend asks you to watch a film tomorrow. Decline indirectly without proposing another time.',
        ['あしたはちょっと…。', 'あしたはどうですか。', 'あした、みましょう。'],
        'ちょっと with an unfinished ending lets the other person infer that tomorrow is difficult.'),
      practice:grammar('The club chat reads 「ごごはどうですか。」「いいですね。さんじにあいましょう。」 Which plan should you send to the group?',
        ['Meet at 3 p.m.', 'Meet at 3 a.m.', 'Decline the afternoon meeting.'],
        'いいですね accepts the suggestion. ごご sets the meeting in the afternoon and さんじ gives the hour.')
    },
    'extension-3/1': {
      reading:reading('うちではあまりテレビをみません。りょうではいつもみます。 Which setting has the stronger TV habit? Enter home or dorm.',
        ['dorm'], 'りょうでは sets the dorm apart from home. いつも gives the stronger pattern.'),
      grammar:grammar('Your notes contrast daily practice with weekends off. Mark Sunday as the time topic and say you do not practise then.',
        ['にちようびはれんしゅうしません。', 'にちようびはれんしゅうします。', 'まいにちれんしゅうします。'],
        'Place は after the day you want to discuss. End with しません for the break from practice.'),
      practice:grammar('A diary says 「あさはよくよみます。よるはぜんぜんよみません。」 When should the reading club send a book suggestion to match the reader’s usual habit?',
        ['In the morning', 'At night', 'Only at midnight'], 'あさは introduces the positive habit. ぜんぜん with よみません rules out nighttime reading.')
    },
    'advanced-1/0': {
      reading:reading('強風のため、西行きの船は欠航です。東行きの船は運航します。 Which direction still has service? Enter one English compass point.',
        ['east'], '欠航 cancels the westbound boat. 運航します confirms that the eastbound service runs.'),
      grammar:grammar('The early ferry is cancelled because of fog. Choose the phrase for “the morning sailing cancelled due to fog” using a noun before による.',
        ['霧による朝の便の欠航', '朝の便の欠航による霧', '霧をよる朝の便の欠航'],
        '霧 is the cause. Place it before による and name the cancellation after the modifier.'),
      practice:grammar('A family has tickets for the noon crossing. The notice reads 「朝と夕方の便は欠航です。昼の便は予定どおりです。」 What should the family expect?',
        ['Their service is on schedule.', 'Only their service is cancelled.', 'They must switch to the evening crossing.'],
        '昼 identifies the relevant sailing. 予定どおり keeps it on the published schedule.')
    },
    'advanced-1/1': {
      reading:reading('午後二時までここでお待ちください。午後三時までに結果をお知らせします。 Enter the latest hour for the announcement on a 24-hour clock. Use two digits only.',
        ['15'], 'The first clause sets the end of the wait. The second uses までに for the announcement deadline.'),
      grammar:grammar('The desk should reopen at eight, but the time is still an estimate. Pick the line to post.',
        ['八時に再開の見込みです。', '八時に再開しました。', '八時までに再開してください。'],
        '見込み describes what staff expect. しました reports a completed event and ください issues a request.'),
      practice:grammar('The deputy needs the list by noon and asks you to stay until two. Choose the note preserving both instructions.',
        ['正午までに名簿を出してください。二時まで待ってください。', '正午まで待ってください。二時までに名簿を出してください。', '正午までに名簿を出してください。二時に来てください。'],
        'までに marks when the list must be in. まで marks the endpoint of waiting.')
    },
    'advanced-2/0': {
      reading:reading('机の上に鍵が置いてあります。紙は引き出しに入れてあります。 Where are the keys? Enter desk or drawer.',
        ['desk'], 'The first clause places the keys on the desk. The second describes paper stored separately.'),
      grammar:grammar('A worker left the door open on purpose for deliveries. Which note describes that prepared state?',
        ['ドアが開けてあります。', 'ドアを開けます。', 'ドアが閉めてあります。'],
        '開けてあります describes the result of deliberately opening the door. 開けます describes the action.'),
      practice:grammar('The handover says 「水は冷蔵庫に入れてあります。コップはまだテーブルに並べていません。」 Which task remains?',
        ['Set out the cups.', 'Put the water in the refrigerator.', 'Buy a refrigerator.'],
        '入れてあります confirms the water is ready. まだ with the negative verb says the cups still need to go on the table.')
    },
    'advanced-2/1': {
      reading:reading('開始前に切符を印刷しておきます。終了後に名簿を送ります。 Which task is done ahead of the event? Enter printing or sending.',
        ['printing'], '開始前に and しておきます identify advance preparation. Sending the list follows the event.'),
      grammar:grammar('The doors open after staff finish a safety check. Complete the label for “before checking safety”.',
        ['安全を確認する前に', '安全を確認した後で', '安全を確認します前に'],
        'Use the dictionary form 確認する before 前に. 後で would place the step after the check.'),
      practice:grammar('A colleague handles tomorrow’s handouts. Ask them to copy the map in advance.',
        ['地図をコピーしておいてください。', '地図をコピーしないでください。', '地図をコピーしてあります。'],
        'しておいてください requests advance preparation. してあります describes the resulting state.')
    },
    'advanced-3/0': {
      reading:reading('ラジオによると、駅の工事は来週始まるそうです。 Enter the source of the news in one English word.',
        ['radio'], 'によると introduces the source. The final そうです attributes the information to that source.'),
      grammar:grammar('A coworker says the museum is closed today. Pass on the noun statement 休みだ as reported information.',
        ['今日は休みだそうです。', '今日は休みそうです。', '今日は休みですか。'],
        'Keep だ in the noun statement before adding the hearsay ending. A question leaves the closure unsettled.'),
      practice:grammar('A neighbour tells you that the bus will arrive late. Credit the neighbour and report the delay as hearsay.',
        ['近所の人によると、バスは遅れるそうです。', '近所の人によると、バスは予定どおりだそうです。', 'バスはもう着きました。'],
        'The opening identifies the neighbour. 遅れる states the delay in plain form before そうです.')
    },
    'advanced-3/1': {
      reading:reading('集合は正門ではなく、西門です。開始は四時です。 Which gate should guests use? Enter the single English compass point.',
        ['west'], 'ではなく rejects the main gate. 西門 is the replacement and 四時 gives the time.'),
      grammar:grammar('The flyer listed Monday. The corrected meeting day is Wednesday. Choose a formal correction putting the old day first.',
        ['月曜日ではなく、水曜日です。', '水曜日ではなく、月曜日です。', '月曜日も水曜日も休みです。'],
        'Place the day you reject before ではなく and close with the corrected day.'),
      practice:grammar('An early bulletin set the fee at 900 yen. It now costs 600 yen. Choose a notice naming both amounts and the direction of the change.',
        ['料金は九百円から六百円に変更になりました。', '料金は六百円から九百円に変更になりました。', '料金は六百円ではなく、九百円です。'],
        'から introduces the previous fee. The amount before に replaces it.')
    }
  }
  Object.assign(bank,scenes)

  function forms(unitItems) {
    const checks = []
    for (const q of unitItems) {
      if (/^Delayed/i.test(q.prompt)) continue
      const task = bank[q.unit]?.[q.skill] || (q.skill==='practice' && applications[q.unit])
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

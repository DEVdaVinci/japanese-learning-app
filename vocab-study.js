// Offline lesson practice. Evidence belongs to the shared word skill history.
;(() => {
  'use strict'

  // Each line pairs a guided blank with a different later application.
  // The English cue fixes the intended sense, including counters and suffixes.
  const scenes = [
    `がくせい|まだ___なので、学割が使えます。|このバスは___なら半額です。
だいがく|高校のあと、___に進みました。|この___には医学部があります。
こうこう|中学を出て、___に入りました。|妹は来年、___を卒業します。
だいがくせい|兄は四月から___です。|このアパートは___に人気です。
りゅうがくせい|海外から来た___と話しました。|___のために交流会を開きます。
せんせい|数学の___に質問があります。|卒業してから初めて___に会いました。
せんこう|大学での___は音楽です。|二年生になって、___を変えました。
ねんせい|小学三___の教室です。|大学四___の春に就職が決まりました。
いちねんせい|入学したばかりの___です。|新しい___を体育館に案内します。
わたし|___は青い方にします。|次は___の番です。
ともだち|駅で昔の___に会いました。|新しい___が二人できました。
さん|田中___、こちらへどうぞ。|山本___から手紙が来ました。
じん|ミラはインド___です。|カナダ___の選手が勝ちました。
にほんじん|祖父は大阪生まれの___です。|この町には___が十人住んでいます。
なまえ|犬にどんな___をつけますか。|この花の___を知っていますか。
でんわ|夜中に___が鳴りました。|駅に着いたら___をください。
ばんごう|切符の___を見せてください。|部屋の___を忘れました。
ばん|受付は二___の窓口です。|五___のバスに乗ります。
なん|いま、___時ですか。|この箱に___個入っていますか。
なに|「これ、あげる。」「___？」|「ちょっと聞いて。」「___？」
あのう|___、道を教えていただけますか。|___、少しお時間ありますか。
はい|「田中さんですか。」「___、田中です。」|「聞こえますか。」「___、聞こえます。」
そうです|「入口はここ？」「___。どうぞ。」|「これが新作ですね。」「___。昨日出ました。」
そうですか|「今日は休みです。」「___。残念です。」|「明日、引っ越します。」「___。お元気で。」
いま|___、駅に着いたところです。|___、少し話せますか。
ごぜん|朝の会議は___九時からです。|昼食の前、___十一時に会います。
ごご|昼食のあとは___二時まで休みます。|夕方の便は___五時に着きます。
じ|朝の八___に出発します。|時計は三___を指しています。
いちじ|正午の一時間後は___です。|昼の___に店を開けます。
はん|バスは六時___に来ます。|九時___から授業です。
にじはん|三時の三十分前は___です。|午後の___にお茶にしましょう。
さい|弟は六___です。|妹は来年、十一___になります。
ご|家では英___を話します。|フランス___で手紙を書きました。
にほんご|ひらがなは___の文字です。|___で俳句を書きました。
にほん|東京は___の首都です。|富士山は___で一番高い山です。
アメリカ|___の首都はワシントンです。|ハワイは___の州です。
イギリス|ロンドンは___の首都です。|___の通貨はポンドです。
オーストラリア|___の首都はキャンベラです。|シドニーは___の都市です。
かんこく|___の首都はソウルです。|プサンから___の国内線に乗ります。
カナダ|オタワは___の首都です。|___の国旗にはカエデの葉があります。
ちゅうごく|北京は___の首都です。|上海は___にあります。
インド|___の首都はニューデリーです。|タージマハルは___にあります。
エジプト|___の首都はカイロです。|___でギザのピラミッドを見ました。
フィリピン|マニラは___の首都です。|セブ島は___にあります。
アジアけんきゅう|___の授業で東南アジアの文化を学びます。|___のゼミで日韓の映画を比べます。
けいざい|___の授業で物価について考えます。|観光は町の___を支えています。
こうがく|大学で機械___を学んでいます。|橋の設計に興味があり、土木___を選びました。
こくさいかんけい|外交に興味があり、___を学びます。|___の授業で国連の役割を考えます。
コンピューター|研究室の___が動きません。|この___で動画を作りました。
せいじ|選挙をきっかけに___に興味を持ちました。|夕食の席で___の話になりました。
せいぶつがく|___の実験で細胞を見ました。|動物の進化を学ぶために___を選びました。
ビジネス|海外で新しい___を始めます。|___の相手と昼食をとります。
ぶんがく|大学で日本___を学びます。|詩や小説を読んで、___の世界を楽しみます。
れきし|城の___を調べました。|この町には長い___があります。
いしゃ|熱が下がらないので、___に診てもらいます。|病気の子どもを助ける___になりたいです。
かいしゃいん|父は銀行で働く___です。|来月から出版社で働く___になります。
かんごし|病室の___が体温を測ります。|夜勤の___にナースコールで知らせました。
こうこうせい|中学を卒業して、春から___です。|この大会には___だけが出られます。
しゅふ|家事を引き受けて、専業___になりました。|___の友人に家事のこつを聞きます。
だいがくいんせい|修士論文を書いている___です。|研究室の___が実験を手伝います。
べんごし|裁判の前に___に相談します。|法律を学んで___になりました。
おかあさん|「___、今日のお弁当ありがとう。」|ミキさんの___は花屋を開いています。
おとうさん|「___、父の日のプレゼントだよ。」|ケンさんの___は船長です。
おねえさん|「___、その服、貸してくれる？」|ユイさんの___は二歳年上です。
おにいさん|「___、僕にも自転車を貸して。」|ジョンさんの___は三歳年上です。
いもうと|私より三歳下の___がいます。|___の七五三の写真を見ました。
おとうと|僕より二歳下の___と遊びます。|___が僕のお下がりを着ています。`,
    `これ|私が手に持っているのは___です。|手元の三つの中では、___が一番軽いです。
それ|あなたが持っているのは___ですか。|今、君が指で触っている___を貸して。
あれ|二人から遠くに見えるのは___です。|向こうの山の上にある___が私の学校です。
どれ|三つの中で、あなたのは___ですか。|赤い箱は三つあります。___にしますか。
この|私が着ている___服は軽いです。|いま手に持っている___紙を見てください。
その|あなたの手にある___花は何ですか。|君が今かぶっている___帽子、いいね。
あの|遠くに見える___山に登ります。|向こうの丘にある___建物が美術館です。
どの|三つのうち、___色が好きですか。|次は___駅で降りますか。
ここ|私が今立っている___が入口です。|私の隣、___に座ってください。
そこ|君の足元だよ。___を見て。|あなたの席のすぐ横です。___に置いてください。
あそこ|遠くに塔が見えますね。___まで歩きましょう。|川の向こうに赤い屋根が見えます。___が駅です。
どこ|鍵を___に置きましたか。|この電車は___まで行きますか。
だれ|あの人は___ですか。|玄関に___が来ましたか。
おいしい|このスープ、とても___です。|冷めても___お弁当です。
さかな|川で___を一匹釣りました。|池の___にえさをやります。
とんかつ|豚肉にパン粉をつけて、___を作ります。|揚げたての___にソースをかけます。
にく|___を食べないので、野菜だけにします。|カレーに入れる___を切ります。
メニュー|飲み物の___を見せてください。|店の外に今日の___が出ています。
やさい|畑でいろいろな___を育てています。|サラダ用に新鮮な___を洗います。
かさ|雨が降るので、___をさします。|ぬれた___を入口で閉じました。
かばん|出かける前に___に財布を入れます。|重い___を肩からおろしました。
くつ|玄関で___を脱ぎます。|歩きやすい___を一足買いました。
さいふ|お金は___に入れました。|レジで___を開けると、小銭がありませんでした。
ジーンズ|青い___に白いシャツを合わせます。|古い___のひざに穴があきました。
じてんしゃ|___のタイヤに空気を入れます。|駅まで___をこぎました。
しんぶん|朝の___でニュースを読みます。|昨日の___に試合の結果が出ました。
スマホ|___の画面を指でタップします。|___のアプリで電車の時間を調べます。
Tシャツ|半袖の___に絵を描きました。|ライブでバンドの___を買いました。
とけい|壁の___は五分進んでいます。|腕の___を見て、急いで駅に向かいました。
ノート|授業中、___に図をかきました。|新しい___の一ページ目に日付を書きます。
ペン|インクが出ないので、別の___を使います。|青い___で署名してください。
ぼうし|日差しが強いので、___をかぶります。|風で___が頭から飛びました。
ほん|寝る前に___を一冊読みます。|___にしおりをはさみました。
ぎんこう|___で口座を開きます。|___にお金を預けました。
コンビニ|深夜に近所の___でおにぎりを買いました。|駅前の___でお弁当を温めてもらいます。
トイレ|___は男女別ですか。|二階の___には個室が三つあります。
としょかん|___で本を三冊借りました。|___の返却ポストに本を入れます。
ゆうびんきょく|___で切手を買います。|荷物を送るため、___の窓口に並びました。
イギリス|___から紅茶を取り寄せました。|___のロンドンで古い地図を買いました。
かんこく|___でキムチを買いました。|___のソウルで靴を選びます。
ちゅうごく|___から届いたお茶です。|___の北京でお土産を探します。
えいご|この店では___が通じます。|この値札は___で書いてあります。
コンピューター|新しい___の値段を比べます。|___にキーボードをつなぎました。
けいざい|物価が上がると、家計や___に影響が出ます。|町の___を支える商店街です。
ビジネス|古着を売る___を始めました。|___で使う名刺を注文します。
れきし|この百貨店には百年の___があります。|地元の___を紹介する本を買います。
おかあさん|「___、母の日は何が欲しい？」|お友達の___に花を届けました。
おとうさん|「___、そのネクタイ、似合うよ。」|リナさんの___が店を開きました。
いくら|この赤いのは___ですか。|送料を入れると、全部で___ですか。
えん|一つ百___です。|千___でおつりが来ます。
たかい|予算がないので、そんなに___物は買えません。|この店は駅前の店より値段が___です。
いらっしゃいませ|店員「___。何をお探しですか。」|店員「___。店内でお召し上がりですか。」
おねがいします|お支払いはカードで___。|配達は明日の朝に___。
ください|これを二つ___。|小さい袋を一枚___。
じゃあ|「売り切れです。」「___、別のにします。」|「雨ですよ。」「___、バスで行きます。」
どうぞ|「座ってもいいですか。」「ええ、___。」|「これ、使っていい？」「___、使って。」
どうも|「落としましたよ。」「あ、___。」|「おつりです。」「___、ありがとう。」`,
    `えいが|暗い劇場で___を見ます。|今度の___は上映時間が短いです。
おんがく|イヤホンで___を聞きます。|この店では静かな___が流れています。
ざっし|旅行の___を毎月買います。|この___の表紙は有名なモデルです。
スポーツ|どんな___が得意ですか。|夏は外で___を楽しみます。
デート|恋人と初めての___です。|二人の___にぴったりの店を予約します。
テニス|ラケットを持って、コートで___をします。|___の試合でサービスエースを決めました。
テレビ|居間で___をつけてニュースを見ます。|___のチャンネルを変えました。
アイスクリーム|暑い日に冷たい___を食べます。|コーンに___を二つのせました。
おさけ|車を運転するので、___は飲みません。|この居酒屋は地元の___が豊富です。
おちゃ|急須で___をいれました。|和菓子には温かい___が合います。
コーヒー|豆をひいて___をいれます。|朝はブラックで___を飲みます。
ハンバーガー|パンに牛肉のパティをはさんで___を作ります。|___とポテトのセットにします。
みず|のどが渇いて、___を一杯飲みます。|花びんの___を毎朝替えます。
あさごはん|起きてすぐ___を食べます。|ホテルの___は七時からです。
ひるごはん|正午に___を食べます。|昼休みに公園で___にしましょう。
ばんごはん|夜七時に家族で___を食べます。|仕事のあと、___の材料を買います。
いえ|庭のある___を建てました。|赤い屋根の___が三軒並んでいます。
うち|今度、私の___に遊びに来てね。|今日は私の___でパーティーをします。
がっこう|子どもたちは毎朝___に通います。|雪で___がお休みになりました。
カフェ|駅前の___でラテを注文します。|通りに面した___のテラスで休みます。
あした|今日の次の日は___です。|今日できないので、___にします。
きょう|昨日の次の日は___です。|___は何月何日ですか。
あさ|___、日の出とともに起きます。|___の光で目が覚めました。
こんばん|___、星を見ませんか。|___は満月です。晴れるといいですね。
まいにち|月曜から日曜まで___走ります。|一日も休まず___練習しました。
まいばん|夜は欠かさず___日記を書きます。|___、寝る前に歯を磨きます。
しゅうまつ|土日を合わせて___と呼びます。|平日は忙しいので、___に会います。
どようび|金曜日の次は___です。|日曜日の前の___に出発します。
にちようび|土曜日の次は___です。|月曜日の前の___に帰ります。
いつ|次は___会えますか。|誕生日は___ですか。
ごろ|七時___に着く予定です。|春休みは三月二十日___からです。
いく|来年、京都へ___つもりです。|海へ___前に水着を買います。
かえる|仕事のあと、家に___。|国に___日が決まりました。
きく|電車でラジオを___。|鳥の声を___のが好きです。
のむ|運動のあとで水を___。|お茶を___時間がありますか。
はなす|人前で英語を___。|友達と電話で___のが好きです。
よむ|電車の中で小説を___。|手紙を___前に眼鏡をかけます。
おきる|目覚ましが鳴ったらすぐ___。|毎朝六時に___のは大変です。
たべる|パンを半分だけ___。|何か___物はありますか。
ねる|電気を消して、もう___。|夜は八時間___ようにしています。
みる|家でドラマを___。|試合を___ために早く帰りました。
くる|明日、友達がここに___。|次のバスが___まで待ちます。
する|夕方、宿題を___。|運動を___前に準備をします。
べんきょうする|試験のために図書館で___。|毎日少しずつ日本語を___つもりです。
いい|今日は天気が___です。|それは___考えですね。
はやい|朝の六時は私には___です。|開店まで一時間もある。まだ___よ。
あまり|辛い物は___好きではありません。|最近は___外に出ません。
ぜんぜん|一問も解けません。___分かりません。|一度も会っていません。___知りません。
たいてい|例外もありますが、___歩いて通います。|休みの日は___家にいます。
ちょっと|あと___だけ待ってください。|スープに塩を___入れました。
ときどき|毎日ではありませんが、___泳ぎます。|遠くの友達から___手紙が来ます。
よく|家が近いので、___ここに来ます。|二人は___一緒に出かけます。
そうですね|「どこがいい？」「___、少し考えさせて。」|「何にしますか。」「___、紅茶にします。」
でも|海は好きです。___、泳げません。|行きたいです。___、時間がありません。
どうですか|日曜の午後は___。|こちらの席は___。
ええ|「もういい？」「___、いいですよ。」|「一緒に行く？」「___、行きましょう。」`
  ]

  const modes = {
    recognition: 'Recognize a meaning',
    reading: 'Recall the meaning',
    listening: 'Listen and recall',
    production: 'Produce Japanese',
    context: 'Complete a sentence',
    application: 'Apply after 24 hours',
    verify: 'Timed unaided check'
  }

  function button(id, label, style='secondary') {
    return `<button type="button" class="${style}" data-work="${id}">${esc(label)}</button>`
  }

  function open({data,log,save}) {
    const current = document.querySelector('dialog.word-workshop[open]')
    if (current) return current
    const lessons = catalog(genki)
    const dialog = document.createElement('dialog')
    dialog.className = 'word-workshop'
    dialog.setAttribute('aria-labelledby','workshop-title')
    dialog.innerHTML = `<style>
      .word-workshop{width:min(720px,calc(100% - 16px));max-height:92dvh;padding:0;border:1px solid var(--line);
        border-radius:18px;color:var(--ink);background:var(--paper);overflow-wrap:anywhere}
      .word-workshop::backdrop{background:#102b29aa}
      .word-workshop .bar{display:flex;align-items:center;justify-content:space-between;gap:8px;
        background:var(--paper);position:sticky;top:0;z-index:1;border-bottom:1px solid var(--line);padding:10px 16px}
      .word-workshop article{padding:clamp(14px,4vw,28px)}
      .word-workshop .modes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px}
      .word-workshop .modes button{text-align:left;padding:16px;border:1px solid var(--line);background:#fffefa}
      .word-workshop .modes button:hover:enabled{background:var(--pale)}
      .word-workshop .modes small,.word-workshop label{display:block;margin-top:8px}
      .word-workshop .cue{font-size:clamp(22px,5vw,32px);line-height:1.65;background:var(--pale);padding:16px;border-radius:12px}
      .word-workshop input[type=text]{margin-top:8px}
      .word-workshop button{min-height:44px}
      .word-workshop .choice{width:100%;text-align:left}
      .word-workshop h2:focus{outline:none}
      .word-workshop [role=alert]:not(:empty){padding:16px}
    </style>
    <div class="bar"><strong id="workshop-title">Word workshop</strong>${button('close','Close')}</div>
    <article></article><div role="alert" class="bad"></div>`
    const area = dialog.querySelector('article')
    const alert = dialog.querySelector('[role=alert]')
    const get = selector => area.querySelector(selector)
    const act = name => dialog.querySelector('[data-work="'+name+'"]')
    const selected = /^genki3-(\d+)-(\d+)$/.exec(data.lists?.[data.selected]?.id)
    let lesson = lessons[Number(selected?.[1])] ? Number(selected[1]) : 0
    let group = lessons[lesson].groups[Number(selected?.[2])] ? Number(selected[2]) : -1
    let mode, queue, results, busy = false, stop = () => {}
    let limit = 20
    const contacts = () => lastContacts(log,data.abilities?.events || [],data.previews || [])
    const scope = () => lessons[lesson].rows.filter(row => group === -1 || row.group === group)

    function render(html) {
      stop()
      stop = () => {}
      alert.textContent = ''
      area.innerHTML = html
      dialog.scrollTop = 0
      const title = get('h2')
      title.tabIndex = -1
      title.focus({preventScroll:true})
    }

    function menu() {
      const chapter = lessons[lesson]
      const rows = scope()
      const times = contacts()
      const now = Date.now()
      const ready = available(rows,times,now)
      const waiting = rows.map(row => times.get(row.key) + gap).filter(t => t > now)
      const next = waiting.length ? new Date(Math.min(...waiting)).toLocaleString() : ''
      const descriptions = {
        recognition:'Choose an English gloss for the written word.',
        reading:'Type an English meaning from Japanese.',
        listening:'Hear Japanese offline and type a meaning.',
        production:'Type the Japanese word from English.',
        context:'Use the lesson word in a Japanese sentence.',
        application:ready.length+' of '+rows.length+' ready for a new sentence.',
        verify:'Type Japanese without help and confirm on submission.'
      }
      const options = (values, value) => values.map((name,i) =>
        `<option value="${i}" ${i===value?'selected':''}>${esc(name)}</option>`).join('')
      render(`<div class="kicker">Lesson practice</div><h2>Choose a round</h2>
        <label>Lesson<select id="ww-lesson">${options(lessons.map(l=>l.title),lesson)}</select></label>
        <label>Topic<select id="ww-group"><option value="-1">All topics</option>
          ${options(chapter.groups.map(g=>g.topic),group)}</select></label>
        <p>Up to six of ${rows.length} words per round. Use the lesson forms. Open answers outside the listed variants stay unscored.</p>
        <div class="modes">${Object.entries(modes).map(([id,name]) =>
          `<button type="button" data-work="${id}" ${id==='application' && !ready.length?'disabled':''}>
            <strong>${name}</strong><small>${descriptions[id]}</small></button>`).join('')}</div>
        <label>Time per word for the unaided check<select id="ww-limit">${[10,20,30,60].map(n =>
          `<option value="${n}" ${n===limit?'selected':''}>${n} seconds</option>`).join('')}</select></label>
        <p>Only on-time, unaided answers qualify for the timed check. Choose Produce Japanese for an untimed round.</p>
        <p>Delayed application opens 24 hours after the last recorded contact with each word across lessons.
          ${next?'Next opening · '+esc(next):''}</p>
        ${button('refresh','Refresh availability')}`)
      get('#ww-lesson').onchange = e => {lesson = Number(e.target.value); group = -1; menu()}
      get('#ww-group').onchange = e => {group = Number(e.target.value); menu()}
      get('#ww-limit').onchange = e => {limit = Number(e.target.value)}
      for (const id of Object.keys(modes)) act(id).onclick = () => start(id)
      act('refresh').onclick = menu
    }

    function start(id) {
      mode = id
      const rows = mode === 'application' ? available(scope(),contacts(),Date.now()) : scope()
      queue = shuffled(rows).slice(0,6)
      results = []
      question()
    }

    function summary() {
      const scored = results.filter(event => event.verified)
      const right = scored.filter(event => event.ok).length
      render(`<div class="kicker">${esc(lessons[lesson].title)} · ${modes[mode]}</div>
        <h2>Round complete</h2>
        <p>${right} correct · ${scored.length-right} missed · ${results.length-scored.length} unscored</p>
        <p>Open Vocabulary skills for word history. Choice checks appear separately from typed recall.</p>
        ${button('menu','Choose another round','primary')}`)
      act('menu').onclick = menu
    }

    function question() {
      const now = Date.now()
      const times = mode === 'application' ? contacts() : null
      if (times) queue = available(queue,times,now)
      if (!queue.length) return summary()
      const row = queue.shift()
      const [ja,en] = row.word
      const timed = mode === 'verify'
      const audio = mode === 'listening'
      const pick = mode === 'recognition'
      const blank = mode === 'context' || mode === 'application'
      const frame = blank && row.frames[mode === 'application' ? 1 : 0]
      const attempt = {played:false, assisted:document.hidden === true, limitMs:limit*1000}
      if (times) attempt.gapMs = now-times.get(row.key)
      let prompt
      if (audio) {
        prompt = `${button('play','Play Japanese','primary')}<p role="status">Listen before answering.</p>`
      } else if (japanese(mode)) {
        const cue = cues.get(ja) || en
        prompt = `<p class="cue">${esc(cue)}</p>` + (frame
          ? `<p lang="ja" class="cue">${esc(frame).replace('___','<span aria-label="空欄">＿＿</span>')}</p>` : '')
      } else prompt = `<p class="cue" lang="ja">${esc(ja)}</p>`
      const label = blank ? 'Enter the missing lesson word in Japanese' :
        japanese(mode) ? 'Type Japanese in kana or the lesson spelling' : 'Type one English meaning'
      const options = pick ? choices(row,lessons[lesson].rows) : []
      attempt.options = options
      render(`<div class="kicker">${esc(lessons[lesson].title)} · ${queue.length+1} left</div>
        <h2>${modes[mode]}</h2>${prompt}
        ${pick ? options.map((value,i) => button('pick'+i,value,'choice')).join('') :
          `<form><label>${label}<input type="text" lang="${japanese(mode)?'ja':'en'}" required maxlength="120"
            autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none"></label>
          ${timed ? `<p role="timer"></p><label class="choice"><input type="checkbox">I typed this from memory without help.</label>` : ''}
          <div class="actions"><button class="primary" type="submit" ${audio?'disabled':''}>Check answer</button></div></form>`}
        <div class="actions">${button('skip','Skip and reveal')}${button('leave','End round')}</div>`)
      const startTime = performance.now()
      const elapsed = () => Math.ceil(performance.now()-startTime)
      let cancel = () => {}
      let timer
      function visibility() {
        if (document.hidden) {
          attempt.assisted = true
          cancel()
        }
      }
      stop = () => {
        clearInterval(timer)
        document.removeEventListener('visibilitychange',visibility)
        cancel()
      }
      document.addEventListener('visibilitychange',visibility)
      if (timed) {
        const clock = get('[role=timer]')
        function tick() {
          const left = attempt.limitMs - elapsed()
          clock.textContent = left > 0 ? Math.ceil(left/1000)+' seconds left' : 'Time elapsed. Submit for review only.'
          if (left <= 0) clearInterval(timer)
        }
        timer = setInterval(tick,250)
        tick()
      }
      if (audio) {
        const status = get('[role=status]')
        const submit = get('[type=submit]')
        act('play').onclick = () => {
          if (busy) return
          cancel()
          cancel = listen(ja, message => {status.textContent = message}, () => {
            attempt.played = true
            submit.disabled = false
            get('input').focus()
          })
        }
      }
      if (pick) {
        options.forEach((value,i) => {act('pick'+i).onclick = () => submit(value)})
      } else {
        const input = get('input')
        input.onpaste = input.ondrop = () => {attempt.assisted = true}
        get('form').onsubmit = e => {
          e.preventDefault()
          if (e.isComposing || (audio && !attempt.played)) return
          if (timed) attempt.unaided = get('[type=checkbox]').checked
          submit(input.value)
        }
        if (!audio) input.focus()
      }
      act('skip').onclick = () => submit('')
      act('leave').onclick = () => submit('',true)

      async function submit(input, leave=false) {
        if (busy || !dialog.open) return
        busy = true
        attempt.ms = elapsed()
        const at = Date.now()
        if (times && contacts().get(row.key) !== times.get(row.key)) attempt.assisted = true
        const event = record(row,mode,input,attempt,at)
        stop()
        try {
          await append(data,save,event)
        } catch {
          alert.textContent = 'Could not save this answer. Check device storage and reload.'
          area.querySelectorAll('button,input').forEach(el => {el.disabled = true})
          return
        } finally {
          busy = false
        }
        if (!dialog.open) return
        if (leave) return menu()
        results.push(event)
        const outcome = event.ok === true ? 'Correct' : event.ok === false ? 'Try again' :
          event.skipped ? 'Skipped' : 'Review your answer'
        let reason = 'This response is outside the listed forms.'
        if (event.skipped) reason = 'You skipped this word.'
        else if (event.assisted) reason = 'Help or a change of window interrupted the attempt.'
        else if (timed && attempt.ms > attempt.limitMs) reason = 'The time limit passed.'
        else if (timed && !attempt.unaided) reason = 'Unaided recall was unconfirmed.'
        render(`<div class="kicker">${modes[mode]} · ${(event.ms/1000).toFixed(1)} s</div>
          <h2>${outcome}</h2>
          ${event.verified?'':'<p>Unscored. '+reason+'</p>'}
          ${input?'<p>Your answer · '+esc(input)+'</p>':''}
          <p class="cue"><span lang="ja">${esc(ja)}</span> · ${esc(row.word.slice(1).join(' / '))}</p>
          ${frame?'<p lang="ja">'+esc(frame.replace('___',ja))+'</p>':''}
          <div class="actions">${button('next',queue.length?'Next word':'See results','primary')}${button('menu','End round')}</div>`)
        act('next').onclick = question
        act('menu').onclick = menu
      }
    }

    act('close').onclick = () => {if (!busy) dialog.close()}
    dialog.oncancel = e => {if (busy) e.preventDefault()}
    dialog.onclose = () => {stop(); dialog.remove()}
    document.body.append(dialog)
    dialog.showModal()
    menu()
    return dialog
  }

  const gap = 86400000
  const esc = escapeText

  function catalog(lessons) {
    return lessons.map(({title,groups}, lesson) => {
      const prompts = new Map(scenes[lesson].split('\n').map(line => {
        const [ja, guided, later] = line.split('|')
        return [ja, [guided,later]]
      }))
      const rows = groups.flatMap(({topic,words}, group) => words.map(word => ({
        lesson, group, topic, word, key:wordKey(word), frames:prompts.get(word[0])
      })))
      return {title,groups,rows}
    })
  }

  // These are spellings/readings of the named form. Different words with
  // overlapping translations (e.g. はい and ええ) need a more specific cue.
  const variants = new Map([
    ['Tシャツ',['ティーシャツ']], ['コンピューター',['コンピュータ']],
    ['あのう',['あのー','あの']], ['にほん',['にっぽん']],
    ['あした',['あす']], ['こんばん',['今晩']], ['じゃあ',['じゃ']],
    ['さい',['歳','才']], ['ねんせい',['年生']], ['ごろ',['頃']],
    ['えん',['円']], ['はん',['半']], ['じ',['時']], ['ばん',['番']],
    ['おねがいします',['お願いします']], ['ください',['下さい']],
    ['いちねんせい',['一年生']], ['いちじ',['一時']], ['にじはん',['二時半']],
    ['にほんご',['日本語']], ['にほんじん',['日本人']], ['えいご',['英語']],
    ['がくせい',['学生']], ['だいがく',['大学']], ['せんせい',['先生']],
    ['ともだち',['友達']], ['わたし',['私']], ['みず',['水']], ['おちゃ',['お茶']],
    ['いえ',['家']], ['きょう',['今日']], ['いま',['今']], ['いい',['良い']]
  ])
  const cues = new Map([
    ['はい','yes · formal response to roll call'],
    ['ええ','yes · conversational agreement with a friend'],
    ['いえ','house · building, two kana'],
    ['うち','my home · personal place, two kana'],
    ['あのう','um · long final vowel'],
    ['あした','tomorrow · lesson form'],
    ['なん','what · before a counter'],
    ['なに','what · standalone']
  ])
  const clean = text => norm(text.replace(/[！-～｡-ﾟ]+/gu, part => part.normalize('NFKC'))).replace(/\s+/gu,' ')
  const japanese = mode => ['context','application','production','verify'].includes(mode)

  function answers(word, mode) {
    return japanese(mode) ? [word[0], ...(variants.get(word[0]) || [])] : word.slice(1)
  }

  function choices(row, pool) {
    const seen = new Set(row.word.slice(1).map(clean))
    const options = [row.word[1]]
    for (const {word} of shuffled(pool)) {
      if (word[0] === row.word[0] || word.slice(1).some(value => seen.has(clean(value)))) continue
      options.push(word[1])
      word.slice(1).forEach(value => seen.add(clean(value)))
      if (options.length === 4) break
    }
    return shuffled(options)
  }

  // Only closed choices justify a miss. An unexpected free translation,
  // spelling or completion is left for review, even one edit from the model.
  function judge(word, mode, input, attempt) {
    if (!clean(input)) return 'skipped'
    if (attempt.assisted || (mode === 'listening' && !attempt.played)) return 'unverified'
    if (mode === 'application' && !(attempt.gapMs >= gap && Number.isFinite(attempt.gapMs))) return 'unverified'
    if (mode === 'verify' && (!attempt.unaided || attempt.ms < 0 || !(attempt.ms <= attempt.limitMs)))
      return 'unverified'
    if (mode === 'recognition') {
      if (!attempt.options.includes(input)) return 'unverified'
      return input === word[1] ? 'correct' : 'incorrect'
    }
    return answers(word,mode).some(value => clean(value) === clean(input)) ? 'correct' : 'unverified'
  }

  function lastContacts(log, events, previews=[]) {
    const times = new Map()
    function include(event) {
      if (event.key && Number.isFinite(event.at) && event.at > (times.get(event.key) || 0))
        times.set(event.key,event.at)
    }
    log.forEach(include)
    events.forEach(include)
    previews.forEach(include)
    return times
  }

  function available(rows, times, now) {
    return rows.filter(({key}) => times.has(key) && now - times.get(key) >= gap)
  }

  function record(row, mode, input, attempt, at) {
    const verdict = judge(row.word,mode,input,attempt)
    const verified = verdict === 'correct' || verdict === 'incorrect'
    const skill = mode === 'application' ? 'context' : mode === 'verify' ? 'production' : mode
    const event = {
      key:row.key, skill, at, verified, verdict, ok:verified ? verdict === 'correct' : null,
      played:attempt.played, skipped:verdict === 'skipped', assisted:attempt.assisted,
      source:'workshop', lesson:row.lesson, exercise:mode, ms:attempt.ms
    }
    if (mode === 'verify') Object.assign(event,{limitMs:attempt.limitMs, unaided:attempt.unaided})
    if (mode === 'application') event.gapMs = attempt.gapMs
    return event
  }

  async function append(data, save, event) {
    const prior = data.abilities
    const next = {...prior, events:[...(prior?.events || []), event]}
    data.abilities = next
    try {
      await save()
    } catch (error) {
      if (data.abilities === next) {
        if (prior === undefined) delete data.abilities
        else data.abilities = prior
      }
      throw error
    }
  }

  // A completed local playback is the only listening cue. Skip remains
  // available even when the recording and offline speech are both missing.
  function listen(text, status, done) {
    let clip, speech, active = true
    function end() {
      if (!active) return
      active = false
      status('Played. Replay if needed.')
      done()
    }
    function unavailable() {
      if (!active) return
      active = false
      status('Audio unavailable. Enable an offline Japanese voice or skip this word.')
    }
    function local() {
      if (!active || speech) return
      if (clip) {
        clip.onerror = clip.onended = null
        clip.pause()
      }
      try {
        const engine = window.speechSynthesis
        const voice = engine?.getVoices().find(v => v.localService && /^ja(?:[-_]|$)/i.test(v.lang))
        if (!voice) return unavailable()
        speech = new SpeechSynthesisUtterance(text === 'Tシャツ' ? 'ティーシャツ' : text)
        speech.voice = voice
        speech.lang = 'ja-JP'
        speech.onend = end
        speech.onerror = unavailable
        engine.speak(speech)
      } catch {
        unavailable()
      }
    }
    status('Playing Japanese…')
    try {
      const id = nativeReadings.get(text)
      const path = /^ja\d{3}$/.test(id) && (window.LessonSpeech ? window.LessonSpeech.clip(id) : 'audio/'+id+'.mp3')
      if (path) {
        clip = new Audio()
        clip.onerror = local
        clip.onended = end
        clip.src = path
        clip.play().catch(local)
      } else local()
    } catch {
      local()
    }
    return () => {
      const speaking = active && speech
      active = false
      clip?.pause()
      if (speaking) window.speechSynthesis.cancel()
    }
  }

  window.WordWorkshop = {open}
})()

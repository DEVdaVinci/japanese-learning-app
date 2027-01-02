// Each form has its own history. The full on-screen keyboard offers no word completion.
;(() => {
  const groups = [
    ['Vowels','あいうえお','a i u e o'], ['K','かきくけこ','ka ki ku ke ko'],
    ['S','さしすせそ','sa shi su se so'], ['T','たちつてと','ta chi tsu te to'],
    ['N','なにぬねの','na ni nu ne no'], ['H','はひふへほ','ha hi fu he ho'],
    ['M','まみむめも','ma mi mu me mo'], ['Y','やゆよ','ya yu yo'],
    ['R','らりるれろ','ra ri ru re ro'], ['W and N','わをん','wa wo n'],
    ['G','がぎぐげご','ga gi gu ge go'], ['Z','ざじずぜぞ','za ji zu ze zo'],
    ['D','だぢづでど','da di du de do'], ['B','ばびぶべぼ','ba bi bu be bo'],
    ['P','ぱぴぷぺぽ','pa pi pu pe po']
  ]
  const blends = ['きky','しsh','ちch','にny','ひhy','みmy','りry','ぎgy','じj','びby','ぴpy']
  const katakana = s => s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96))
  // Whole inputs from the course keyboard. Keep the chart's reading first.
  const alternatives = new Map([
    ['shi',['si']], ['chi',['ti']], ['tsu',['tu']], ['fu',['hu']], ['ji',['zi']], ['n',['nn',"n'"]]
  ])
  for (const vowel of 'auo') {
    alternatives.set('sh'+vowel, ['sy'+vowel])
    alternatives.set('ch'+vowel, ['ty'+vowel])
    alternatives.set('j'+vowel, ['jy'+vowel,'zy'+vowel])
  }
  function keyboardReadings(keys) {
    return [keys, ...(alternatives.get(keys) || [])]
  }
  const kana = groups.map(([title,symbols,sounds])=>[title,[...symbols].map((symbol,i)=>[symbol,sounds.split(' ')[i]])])
  for (const pair of blends) {
    kana.push([pair[0]+' + small Y',[...'ゃゅょ'].map((suffix,i)=>[pair[0]+suffix,pair.slice(1)+'auo'[i]])])
  }
  kana.push(['Double consonants and long vowels',[['きって','kitte'],['がっき','gakki'],['かっこ','kakko'],['おおきい','ookii'],['ゆうべ','yuube'],['こうこう','koukou']]])
  const charts = ['Hiragana','Katakana'].map((title,script)=>{
    const convert = s=>script ? katakana(s) : s
    const units = kana.map(([label,pairs],group)=>{
      const forms = pairs.map(([form,sound])=>[convert(form),sound])
      const questions = []
      for(const [form,sound] of forms){
        const base = {ji:'し',zu:'す',di:'ち',du:'つ'}[sound]
        const note = base ? 'Use the voiced form of '+convert(base)+'.' :
          sound==='wo'?'The particle is pronounced o. We use wo for the keyboard spelling.':''
        const pronunciation = {di:'ji',du:'zu'}[sound]
        const hint = pronunciation ? note+' It sounds like “'+pronunciation+'”. Type “'+sound+'” to select '+form+'.' : note
        const reading = {prompt:'Enter the keyboard reading of '+form+' in Latin letters.',skill:'kana reading',
          answers:keyboardReadings(sound),complete:true,feedback:hint||'Listen and repeat the sound.',audio:form}
        const prompt = (pronunciation?'Spell the keyboard input “':'Spell “')+sound+'” in '+title+'. '+note
        questions.push(reading,{prompt,skill:'kana spelling',script:script?'katakana':'hiragana',answers:[form],complete:true,feedback:hint||'Compare the character shapes.'})
      }
      return {title:label,example:forms.map(p=>p[0]).join('　'),meaning:forms.map(p=>p[1]).join('　'),
        explain:group<10?'Read each symbol aloud. Match the sound to the shape, then cover the chart and recall it.':
          label==='D'?'Type di for '+convert('ぢ')+' and du for '+convert('づ')+'. They sound like ji and zu. Use ji for '+convert('じ')+' and zu for '+convert('ず')+'.':
          group<15?'Two short marks change the consonant. A small circle changes h to p. Compare before and after adding the mark.':
          group<26?'Read both signs as one beat. Keep the second character small. A full-sized character adds a beat.':
          'Small '+convert('っ')+' adds a beat before the next consonant. Hold a long vowel for an extra beat.',questions}
    })
    return {id:script?'kata':'hira',title,units}
  })
  charts[1].units.push({title:'Loanwords',explain:'The mark ー extends the preceding vowel. Keep small vowels small in unfamiliar combinations.',
    example:'ティー　ケーキ　フォーク',meaning:'tea · cake · fork',questions:[
      {prompt:'Type kēki (cake) in katakana using ー for the long vowel.',answers:['ケーキ'],complete:true,skill:'kana spelling',script:'katakana',feedback:'Hold ケ for two beats.'},
      {prompt:'Pick the spelling with a small vowel for ti.',answers:['ティ'],choices:['ティ','テイ','チ'],skill:'kana reading',feedback:'ティ combines テ and a small ィ.'}
    ]})
  const keys = groups.map(g=>g[1]).join('')+'ゃゅょっぁぃぅぇぉゔゎー・。、！？'
  function keyboard(script){
    const sequence=script==='katakana'?katakana(keys):keys
    const label=script==='katakana'?'Katakana keyboard':'Hiragana keyboard'
    return '<div class="script-board" role="group" aria-label="'+label+'">'+[...sequence].map(c=>'<button type="button" lang="ja" data-key="'+c+'">'+c+'</button>').join('')+
      '<button type="button" data-key="erase" aria-label="Delete last character">⌫</button></div>'
  }
  window.Kana={charts,keyboard,katakana,keyboardReadings}
})()

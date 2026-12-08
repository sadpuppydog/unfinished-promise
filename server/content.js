'use strict';
// =============================================================
//  未完成的約定 — 遊戲內容（題庫、事件、線索、劇情）
//  答案只存在伺服器端；送到前端前會經過 game.js 的去答案處理。
//  題目文字取自 Figma「題目回顧」與作答畫面；干擾選項為補齊用，可自行替換。
// =============================================================

// 一般格：q1 = [錯誤句(正解), 正確句, 正確句, 正確句]
//        q2 = { s: 題目句, o: [正確改法, 錯誤改法 x3] }
//        q3 = { from, to, clue: [正解, 干擾...], rule: [正解, 干擾...] }
function cell(id, en, zh, d) { return { id, en, zh, kind: 'normal', ...d }; }

const CELLS = [
  cell('A1', 'Tenses', '時態', {
    q1: ['He go to Japan yesterday.', 'She visited her grandma last week.', 'They are watching TV now.', 'We have finished our homework.'],
    q2: { s: 'He go to Japan yesterday.', o: ['go → went', 'Japan → the Japan', 'yesterday → tomorrow', 'He → Him'] },
    q3: { from: 'go', to: 'went', clue: ['Yesterday', 'Japan', 'He', 'to'], rule: ['過去式', '現在進行式', '未來式 will', '現在完成式'] },
    note: '句子裡有 yesterday、last night 等過去時間，動詞要用過去式。',
    hints: ['找找看哪個句子提到了過去的時間。', '注意句尾的時間副詞。', '先找出句子裡決定時態的關鍵字。'],
    ex: 'I went to the station last night.',
  }),
  cell('B1', 'Prepositions', '介系詞', {
    q1: ['The meeting starts in Monday.', 'The class starts at nine.', 'My birthday is in May.', 'We met on July 4th.'],
    q2: { s: 'The meeting starts in Monday.', o: ['in → on', 'starts → start', 'The meeting → A meeting', 'Monday → monday'] },
    q3: { from: 'in', to: 'on', clue: ['星期 Monday', 'The meeting', 'starts', '主詞 meeting'], rule: ['介系詞 on', '介系詞 in', '介系詞 at', '不加介系詞'] },
    note: '星期幾、特定日期前用 on；月份、年份用 in；時刻用 at。',
    hints: ['注意時間前面的介系詞。', '錯誤在 Monday 前面。', '想一想：星期幾前面要用哪個介系詞？'],
    ex: 'I have piano lessons on Fridays.',
  }),
  cell('C1', 'Active & Passive', '主被動', {
    q1: ['The report wrote by Yuqing.', 'The report was written by Yuqing.', 'Yuqing wrote the report.', 'The letter was sent yesterday.'],
    q2: { s: 'The report wrote by Yuqing.', o: ['wrote → was written', 'The report → A report', 'by → from', 'Yuqing → Yuqing\'s'] },
    q3: { from: 'wrote', to: 'was written', clue: ['被動的 by Yuqing', 'The report', '主詞 Yuqing', '過去式 wrote'], rule: ['被動語態 be + p.p.', '主動語態', '現在進行式', '不定詞 to V'] },
    note: '主詞是「被」做動作的對象時，要用 be 動詞 + 過去分詞。',
    hints: ['報告會自己寫字嗎？', '錯誤在動詞 wrote。', '先判斷主詞是做動作，還是被做動作。'],
    ex: 'The window was broken by the wind.',
  }),
  cell('D1', 'Nouns & Articles', '名詞與冠詞', {
    q1: ['Professor Lin is a honest teacher.', 'She is an English teacher.', 'He bought a uniform.', 'It takes an hour to get there.'],
    q2: { s: 'Professor Lin is a honest teacher.', o: ['a → an', 'honest → honesty', 'teacher → teachers', 'is → are'] },
    q3: { from: 'a', to: 'an', clue: ['母音開頭的 honest', 'teacher', 'Professor Lin', 'is'], rule: ['冠詞 an', '冠詞 a', '冠詞 the', '不加冠詞'] },
    note: 'honest 的 h 不發音，以母音開頭，所以用 an。',
    hints: ['冠詞 a / an 要看後面那個字的「發音」。', '錯誤在 honest 前面。', '唸唸看 honest，第一個音是什麼？'],
    ex: 'He is an honest boy.',
  }),
  cell('E1', 'Participle Clauses', '分詞構句', {
    q1: ['Opened the door, Yuqing saw her brother.', 'Opening the door, Yuqing saw her brother.', 'Hearing the news, Mom started to cry.', 'Written in English, the letter was hard to read.'],
    q2: { s: 'Opened the door, Yuqing saw her brother.', o: ['Opened → Opening', 'the door → a door', 'Yuqing → She', 'saw → sees'] },
    q3: { from: 'Opened', to: 'Opening', clue: ['主動的主詞 Yuqing', 'the door', 'her brother'], rule: ['現在分詞 V-ing', '過去式', '過去分詞 V-ed', '不定詞 to V'] },
    note: '分詞構句的主詞若是「主動」做動作，用現在分詞 V-ing；若是「被動」，才用過去分詞 V-ed。',
    hints: ['看看逗號前面的分詞，和主詞的關係。', '錯誤在逗號前面的分詞。', '先找出決定分詞形式的關鍵：主詞是誰、是主動還是被動。'],
    ex: 'Walking into the room, Qian smelled something strange.',
  }),
  cell('A2', 'Phrasal Verbs', '片語動詞', {
    q1: ['Please turn off it.', 'Please turn it off.', 'She picked up the box.', 'He looked after his sister.'],
    q2: { s: 'Please turn off it.', o: ['turn off it → turn it off', 'Please → Pleased', 'turn → turns', 'off → of'] },
    q3: { from: 'turn off it', to: 'turn it off', clue: ['代名詞 it', 'Please', '動詞 turn', '句號'], rule: ['放在動詞與副詞中間', '放在句尾', '改成名詞', '加上 to'] },
    note: '可分片語動詞的受詞是代名詞時，要放在中間：turn it off。',
    hints: ['注意代名詞 it 的位置。', '錯誤在 turn off it 這一段。', '想一想：代名詞受詞要放在片語動詞的哪裡？'],
    ex: 'Can you pick it up for me?',
  }),
  cell('B2', 'Infinitives', '不定詞', {
    q1: ['Yuqing decided check the data again.', 'Yuqing wanted to call her brother.', 'Qian plans to visit the station.', 'They hope to find the answer.'],
    q2: { s: 'Yuqing decided check the data again.', o: ['check → to check', 'decided → decide', 'the data → data', 'again → once'] },
    q3: { from: 'check', to: 'to check', clue: ['動詞 decided', 'the data', 'again', 'Yuqing'], rule: ['不定詞 to V', '動名詞 V-ing', '原形動詞', '過去式'] },
    note: 'decide、want、plan 等動詞後面接不定詞 to V。',
    hints: ['兩個動詞連在一起時要注意。', '錯誤在 decided 後面。', '先找出前面是哪個動詞，它後面習慣接什麼？'],
    ex: 'She decided to tell the truth.',
  }),
  cell('C2', 'Gerunds', '動名詞', {
    q1: ['Professor Lin is good at fix the air system.', 'She enjoys reading books.', 'Thank you for helping me.', 'He finished cleaning the lab.'],
    q2: { s: 'Professor Lin is good at fix the air system.', o: ['fix → fixing', 'good → well', 'at → in', 'system → systems'] },
    q3: { from: 'fix', to: 'fixing', clue: ['介系詞 at', 'Professor Lin', 'the air system', 'good'], rule: ['動名詞 V-ing', '不定詞 to V', '原形動詞', '過去分詞 V-ed'] },
    note: '介系詞（at、in、of…）後面要接名詞或動名詞。',
    hints: ['介系詞後面可以直接接原形動詞嗎？', '錯誤在 at 後面。', '先看動詞前面是什麼詞性。'],
    ex: 'She is interested in learning English.',
  }),
  cell('D2', 'Conjunctions', '連接詞', {
    q1: ['Although it was late, but Qian kept working.', 'Although it was late, Qian kept working.', 'It was late, but Qian kept working.', 'Because it rained, we stayed home.'],
    q2: { s: 'Although it was late, but Qian kept working.', o: ['but Qian → Qian', 'Although → Because', 'late → lately', 'kept → keep'] },
    q3: { from: 'but Qian', to: 'Qian', clue: ['連接詞 Although', 'it', 'late', 'Qian'], rule: ['只用一個連接詞', '再加 but', '改成 because', '改成 so'] },
    note: 'although 和 but 不能同時出現，一句只需要一個連接詞。',
    hints: ['數數看一句話裡有幾個連接詞。', '錯誤在逗號後面。', '先找出句首的連接詞。'],
    ex: 'Although he was tired, he finished the work.',
  }),
  cell('E2', 'Subjunctive Mood', '假設語氣', {
    q1: ['If Yuqing has more time, she would check the data.', 'If I were you, I would tell the truth.', 'If Qian had known, he would have helped.', 'If it rains tomorrow, we will stay in the lab.'],
    q1Order: [1, 2, 0, 3],
    q2: { s: 'If Yuqing has more time, she would check the data.', o: ['has → had', 'more → much', 'check → checks', 'the data → a data'] },
    q3: { from: 'has', to: 'had', clue: ['主要子句的 would', '林子謙', 'the data'], rule: ['過去式 had', '現在完成式 has had', '現在式 has', '未來式 will'] },
    note: '與現在事實相反的假設：If + 過去式，主詞 + would + 原形動詞。',
    hints: ['注意 if 子句和主要子句的時態要互相搭配。', '錯誤出現在 if 子句裡。', '先找出句子裡決定時態的關鍵字。'],
    ex: 'If I had a key, I would open the door.',
  }),
  cell('A3', 'Grammar Judgment', '文法判斷', {
    q1: ['Every students has a notebook.', 'Each student has a pencil.', 'All the students are here.', 'Every teacher likes music.'],
    q2: { s: 'Every students has a notebook.', o: ['students → student', 'has → have', 'a → an', 'notebook → notebooks'] },
    q3: { from: 'students', to: 'student', clue: ['Every', 'a notebook', 'has', 'notebook'], rule: ['單數名詞', '複數名詞', '不可數名詞', '過去式'] },
    note: 'every 後面接單數名詞，動詞也要用單數。',
    hints: ['注意 every 後面的名詞。', '錯誤在句首兩個字。', '先找出決定名詞單複數的字。'],
    ex: 'Every child needs a friend.',
  }),
  cell('B3', 'Paraphrasing', '同義改寫', {
    q1: ['The box was too heavy that I couldn\'t lift it.', 'The box was too heavy for me to lift.', 'The box was so heavy that I couldn\'t lift it.', 'The box was heavy, so I couldn\'t lift it.'],
    q2: { s: 'The box was too heavy that I couldn\'t lift it.', o: ['too → so', 'heavy → heavier', 'couldn\'t → can\'t', 'lift → lifted'] },
    q3: { from: 'too', to: 'so', clue: ['that 子句', 'The box', 'heavy', 'I'], rule: ['so…that 句型', 'too…to 句型', '比較級', '被動語態'] },
    note: 'too…to V 可以改寫成 so…that 子句，但 too 不能直接接 that。',
    hints: ['too 和 so 後面各接什麼？', '錯誤在 heavy 前面。', '先找出句子後半段的結構。'],
    ex: 'It was so cold that we stayed home.',
  }),
  cell('C3', 'Adjectives & Adverbs', '形容詞與副詞', {
    q1: ['Yuqing sang the song beautiful.', 'Yuqing sang the song beautifully.', 'The music box looks beautiful.', 'Qian runs very fast.'],
    q2: { s: 'Yuqing sang the song beautiful.', o: ['beautiful → beautifully', 'sang → sung', 'the song → a song', 'Yuqing → She'] },
    q3: { from: 'beautiful', to: 'beautifully', clue: ['動詞 sang', 'the song', 'Yuqing', '名詞 song'], rule: ['副詞', '形容詞', '比較級', '名詞'] },
    note: '修飾動詞要用副詞（多半是形容詞 + ly），修飾名詞才用形容詞。',
    hints: ['想想 beautiful 在句子裡修飾的是誰。', '錯誤在句尾。', '先找出被修飾的是動作還是東西。'],
    ex: 'He spoke quietly in the library.',
  }),
  { id: 'D3', kind: 'event', event: 1 },
  { id: 'E3', kind: 'event', event: 2 },
  cell('A4', 'Mixed Tenses', '時態混合題', {
    q1: ['When I arrived, the meeting already started.', 'When I got home, my sister had already eaten.', 'I was reading when the phone rang.', 'She has lived here since 2010.'],
    q2: { s: 'When I arrived, the meeting already started.', o: ['already started → had already started', 'arrived → arrive', 'When → If', 'the meeting → a meeting'] },
    q3: { from: 'already started', to: 'had already started', clue: ['更早發生的動作', 'When', 'the meeting', 'I'], rule: ['過去完成式 had p.p.', '現在完成式 has p.p.', '現在式', '未來式 will'] },
    note: '兩個過去的動作中，比較早發生的要用過去完成式。',
    hints: ['兩件事哪一件先發生？', '錯誤在逗號後面。', '先排出兩個動作發生的先後順序。'],
    ex: 'By the time we arrived, the train had left.',
  }),
  cell('B4', 'Preposition Usage', '介系詞應用', {
    q1: ['Yuqing is good in math.', 'Qian is interested in music.', 'Mom is afraid of dogs.', 'Boyu is proud of his shop.'],
    q2: { s: 'Yuqing is good in math.', o: ['in → at', 'is → are', 'good → well', 'math → maths'] },
    q3: { from: 'in', to: 'at', clue: ['be good', 'Yuqing', 'math', 'is'], rule: ['介系詞 at', '介系詞 in', '介系詞 on', '介系詞 of'] },
    note: 'be good at 是固定搭配，表示擅長某件事。',
    hints: ['有些形容詞會搭配固定的介系詞。', '錯誤在 good 後面。', '先找出前面的固定搭配。'],
    ex: 'He is good at drawing.',
  }),
  cell('C4', 'Clause Structure', '子句結構', {
    q1: ['The man who he called me is Qian.', 'The man who called me is Qian.', 'The book that I bought is new.', 'The girl who lives next door is Yuqing.'],
    q2: { s: 'The man who he called me is Qian.', o: ['who he called → who called', 'The man → A man', 'is → was', 'me → I'] },
    q3: { from: 'who he called', to: 'who called', clue: ['關係代名詞 who', 'The man', 'me', 'is Qian'], rule: ['不再重複主詞', '再加一個主詞', '改用 which', '改成過去式'] },
    note: '關係代名詞 who 已經當子句的主詞，後面不能再加 he。',
    hints: ['數數看子句裡有幾個主詞。', '錯誤在 who 後面。', '先找出引導子句的那個字。'],
    ex: 'The boy who found the music box is my brother.',
  }),
  cell('D4', 'Passage Selection', '文章選擇', {
    q1: ['She has lived here since three years.', 'She has lived here for three years.', 'She has lived here since 2020.', 'He has known Qian since childhood.'],
    q2: { s: 'She has lived here since three years.', o: ['since → for', 'has → have', 'lived → live', 'three years → three year'] },
    q3: { from: 'since', to: 'for', clue: ['一段時間 three years', 'She', 'here', 'has lived'], rule: ['介系詞 for', '介系詞 since', '介系詞 in', '介系詞 at'] },
    note: 'for + 一段時間；since + 時間的起點。',
    hints: ['看看時間是「一段期間」還是「起點」。', '錯誤在 here 後面。', '先找出句尾的時間是哪一種。'],
    ex: 'We have waited for two hours.',
  }),
  cell('E4', 'Error Correction', '錯誤更正', {
    q1: ['Qian don\'t like coffee.', 'Qian doesn\'t like tea.', 'They don\'t like noise.', 'Yuqing doesn\'t drink coffee.'],
    q2: { s: 'Qian don\'t like coffee.', o: ['don\'t → doesn\'t', 'like → likes', 'coffee → coffees', 'Qian → Qian\'s'] },
    q3: { from: 'don\'t', to: 'doesn\'t', clue: ['第三人稱單數 Qian', 'coffee', 'like', '否定句'], rule: ['助動詞 doesn\'t', '助動詞 don\'t', '助動詞 didn\'t', '動詞加 s'] },
    note: '主詞是第三人稱單數時，否定要用 doesn\'t。',
    hints: ['注意主詞和助動詞的搭配。', '錯誤在主詞後面。', '先判斷主詞是單數還是複數。'],
    ex: 'He doesn\'t eat breakfast.',
  }),
  cell('A5', 'Word Usage', '單字用法', {
    q1: ['Professor Lin made a research on the air system.', 'Professor Lin did research on the air system.', 'She made a mistake in the report.', 'He did his homework after dinner.'],
    q2: { s: 'Professor Lin made a research on the air system.', o: ['made a research → did research', 'on → in', 'Professor → professor\'s', 'system → systems'] },
    q3: { from: 'made a research', to: 'did research', clue: ['不可數名詞 research', 'Professor Lin', 'air system', 'on'], rule: ['do research', 'make a research', 'does researches', 'made researches'] },
    note: 'research 是不可數名詞，不加 a，常用 do research。',
    hints: ['research 可以數嗎？', '錯誤在動詞和 research 這一段。', '先判斷 research 是可數還是不可數。'],
    ex: 'Scientists do research to find answers.',
  }),
  { id: 'B5', kind: 'event', event: 3 },
  cell('C5', 'Sentence Reordering', '句型重組', {
    q1: ['Yuqing left in the lab the report last night.', 'Yuqing left the report in the lab last night.', 'Qian met his friend at the station yesterday.', 'Mom read a story to us every night.'],
    q2: { s: 'Yuqing left in the lab the report last night.', o: ['in the lab the report → the report in the lab', 'left → leave', 'last night → last day', 'Yuqing → Yuqing\'s'] },
    q3: { from: 'in the lab the report', to: 'the report in the lab', clue: ['受詞 the report', 'last night', 'Yuqing', '動詞 left'], rule: ['主詞→動詞→受詞→地點→時間', '主詞→地點→動詞→受詞', '時間→受詞→動詞', '受詞→主詞→動詞'] },
    note: '英文句子的基本順序：主詞 → 動詞 → 受詞 → 地點 → 時間。',
    hints: ['注意受詞和地點的順序。', '錯誤在動詞 left 後面。', '先找出動詞後面應該先接什麼。'],
    ex: 'I put the box on the table this morning.',
  }),
  cell('D5', 'Reading Comprehension', '閱讀理解', {
    q1: ['Professor Lin will stay late because he want to check the data.', 'Professor Lin wants to check the data.', 'She stays late because she likes the lab.', 'They want to finish the report.'],
    q2: { s: 'Professor Lin will stay late because he want to check the data.', o: ['want → wants', 'will → would', 'late → lately', 'because → so'] },
    q3: { from: 'want', to: 'wants', clue: ['第三人稱單數 he', 'Professor Lin', 'the data', 'will'], rule: ['現在式動詞加 s', '原形動詞', '過去式', '未來式 will'] },
    note: '主詞是第三人稱單數（he、she、it）時，現在式動詞要加 s。',
    hints: ['注意 because 後面子句的主詞和動詞。', '錯誤在 because 後面。', '先找出子句的主詞是誰。'],
    ex: 'She wants to find her brother.',
  }),
  cell('E5', 'Paragraph Cloze', '段落填空', {
    q1: ['The night before the exhibition, Professor Lin stays alone in the lab.', 'The night before the exhibition, Professor Lin stayed alone in the lab.', 'Last summer, Yuqing visited her grandma.', 'Two days ago, Qian found an old ticket.'],
    q2: { s: 'The night before the exhibition, Professor Lin stays alone in the lab.', o: ['stays → stayed', 'alone → lonely', 'in → at', 'The night → A night'] },
    q3: { from: 'stays', to: 'stayed', clue: ['過去時間 The night before', 'Professor Lin', 'the lab', 'alone'], rule: ['過去式', '現在式', '現在進行式', '未來式 will'] },
    note: '描述過去已經發生的事，動詞要用過去式。',
    hints: ['這件事是什麼時候發生的？', '錯誤在主詞後面的動詞。', '先找出句首的時間。'],
    ex: 'The day before the trip, we packed our bags.',
  }),
];

// 盤面順序（列 1–5，欄 A–E）
// 提示分三階段（−2／−5／−8）。E1、E2 取自 Figma，其他格依題目資料產生，可直接改寫。
const FIGMA_HINTS = {
  E1: [
    ['這題考「分詞構句」：找出文法錯誤的句子。', '分詞構句的主詞若是主動做動作，要用現在分詞 V-ing。', '看看哪一句的分詞和主詞 Yuqing 的關係不對。'],
    ['這題考「分詞構句」：句子省略了連接詞和主詞。', '主動的動作用現在分詞 V-ing，被動的動作用過去分詞 p.p.。想想門是誰開的。', '錯誤在逗號前面的分詞。'],
    ['先找出決定分詞形式的關鍵：主詞是誰、是主動還是被動。', '句子的主詞是 Yuqing，門是 Yuqing 自己開的。', '主詞自己做這個動作是主動，所以要用現在分詞 Opening。'],
  ],
  E2: [
    ['注意 if 子句和主要子句的時態要互相搭配。', '主要子句用「would＋原形動詞」時，表示和現在事實相反，if 子句要用過去式。', '看看 Yuqing 那一句：if 子句的動詞時態不對。'],
    ['這題考假設語氣：和現在事實相反的假設。', '錯誤出現在 if 子句裡。', '主要子句是 would check，所以 if 子句的 has 要改成過去式。'],
    ['先找出句子裡決定時態的關鍵字。', '關鍵字是主要子句的 would check，表示和現在事實相反。', '和現在事實相反的假設，if 子句要用過去式，所以 has 要改成 had。'],
  ],
};
for (const c of CELLS) {
  if (c.kind !== 'normal') continue;
  c.hints3 = FIGMA_HINTS[c.id] || [
    [`這題考「${c.zh}」：找出文法錯誤的句子。`, c.note, c.hints[0]],
    [`這題考「${c.zh}」：找出錯誤的位置，選出正確的改法。`, c.hints[1], `「${c.q2.s}」錯在「${c.q3.from}」這裡。`],
    [c.hints[2], `第一格放句子裡的線索，關鍵是讓「${c.q3.from}」必須改成「${c.q3.to}」的那個字。`, c.note],
  ];
}

const BOARD = [
  ['A1', 'B1', 'C1', 'D1', 'E1'],
  ['A2', 'B2', 'C2', 'D2', 'E2'],
  ['A3', 'B3', 'C3', 'D3', 'E3'],
  ['A4', 'B4', 'C4', 'D4', 'E4'],
  ['A5', 'B5', 'C5', 'D5', 'E5'],
];

// ---------- 事件 ----------
// 單選題 a = 正確選項 index；多選題 a = 正確 index 陣列。alt = 時光車票換題用的備用題。
const EVENTS_S1 = {
  1: {
    no: 1, title: '機構老師的回憶', mode: 'timed', modeName: '限時挑戰',
    special: '限時挑戰（每題 60 秒）', seconds: 60,
    desc: '找到一張當年鄰居留下的回憶紙條，但字跡模糊。\n在時間內完成文法題，把紙條內容整理出來。',
    instruction: '紙條上的字跡有些模糊，選出正確的字補上',
    rule: '每題 60 秒，時間到仍未作答＝答錯。3 題全對才算成功；任一題答錯即挑戰失敗並扣 20 金幣。',
    note: '我記得子丹和語晴小時候經常在家門口玩耍。子丹雖然偶爾會嫌妹妹太吵，但每當語晴遇到困難，他總是第一個跑去幫忙。奶奶以前也常帶著他們坐在院子裡，一起聽音樂盒播放旋律。那時候，他們一家人的感情真的很好。',
    successTitle: '機構老師的回憶・整理完成', failText: '時間到或答錯了，\n紙條還是看不清楚。', okWord: '整理完成', ngWord: '整理失敗',
    questions: [
      { q: 'The equipment system _______ problems several times before the exhibition.', o: ['had', 'has', 'having', 'to have'], a: 0 },
      { q: 'Professor Lin _______ the report when the alarm rang.', o: ['writes', 'is writing', 'was writing', 'has written'], a: 2 },
      { q: 'The notes _______ by Professor Lin last week.', o: ['wrote', 'were written', 'have written', 'writing'], a: 1 },
    ],
    alt: { q: 'Yuqing _______ her brother\'s note many times since last week.', o: ['reads', 'has read', 'reading', 'to read'], a: 1 },
  },
  2: {
    no: 2, title: '車站的舊回憶', mode: 'six', modeName: '增加選項',
    special: '增加選項（選項從 4 個變成 6 個）',
    desc: '發現一份二十年前車站工作人員留下的生活紀錄。\n完成文法題，讀取這份紀錄。',
    instruction: '選出最適合填入空格的答案',
    rule: '選項增加為 6 個。3 題全對才算成功；任一題答錯即挑戰失敗並扣 20 金幣。',
    note: '當年車站經常有小朋友跟著家人搭車，也有不少孩子第一次獨自出遠門。值班時，我們總會提醒旅客確認月台和車次。那個年代的車站不像現在有這麼多電子資訊，許多旅客都需要詢問工作人員，才能找到正確的方向。',
    successTitle: '車站紀錄・讀取完成', failText: '檔案讀取到一半就中斷了，\n紀錄內容仍無法辨識。', okWord: '讀取完成', ngWord: '讀取失敗',
    questions: [
      { q: 'The research team _______ the lab twice on the day before the exhibition.', o: ['visits', 'visited', 'has visited', 'visiting', 'was visited', 'to visit'], a: 1 },
      { q: 'By the time Yuqing found the letter, her brother ______ missing for years.', o: ['has been', 'had been', 'was being', 'is', 'has', 'had'], a: 1 },
      { q: 'Nobody knew _______ turned on the ventilation system.', o: ['who', 'whom', 'whose', 'which', 'what', 'where'], a: 0 },
    ],
    alt: { q: 'The old ticket _______ in a drawer for twenty years.', o: ['keeps', 'kept', 'has been kept', 'was keeping', 'is keeping', 'to keep'], a: 2 },
  },
  3: {
    no: 3, title: '童年的小約定', mode: 'multi', modeName: '多選題',
    special: '多選題（答案不只一個）',
    desc: '找到語晴小時候的一張畫，旁邊的留言有些寫錯了。\n選出所有正確的句子，還原畫旁的留言。',
    instruction: '選出所有文法正確的句子',
    rule: '每題要選出所有正確答案。3 題全對才算成功；任一題答錯即挑戰失敗並扣 20 金幣。',
    note: '這是語晴小時候留下的一張畫。畫裡有她、子丹和奶奶，三個人坐在一起聽音樂盒。畫紙旁邊還寫著：『下次我們還要一起聽這首歌。』雖然只是孩子隨手畫下的圖畫，卻保存了他們一家人最平凡的回憶。',
    successTitle: '童年的畫・整理完成', failText: '有句子判斷錯了，\n紀錄還是不完整。', okWord: '整理完成', ngWord: '整理失敗',
    questions: [
      { o: ['Boyu helps with the English club activities.', 'Mom have organized the research data.', 'Qian is in charge of the lab equipment.', 'Yuqing assist her brother with his research.', 'The team has worked together for two years.'], a: [0, 2, 4] },
      { o: ['Yuqing has worked here since 2020.', 'Qian go to the gym yesterday.', 'Mom is good at writing reports.', 'Boyu was cleaned the room.', 'The professor don\'t like noise.'], a: [0, 2] },
      { o: ['Nobody entered the lab after nine.', 'The key was kept by Qian.', 'Yuqing didn\'t knew the password.', 'The system was turned on at 9:12.', 'Mom and Boyu was in the club room.'], a: [0, 1, 3] },
    ],
    alt: { o: ['The lab was locked at night.', 'Qian don\'t have the key.', 'Mom has worked here for a year.', 'Yuqing were in the equipment room.', 'The professor was working late.'], a: [0, 2, 4] },
  },
};

// 第二關事件：題目沿用第一關，故事內容換成哥哥失散後的經歷
const EVENTS_S2 = {
  1: { ...EVENTS_S1[1], title: '機構老師的回憶',
    desc: '找到一份當年安置機構老師留下的回憶紙條，但字跡模糊。\n在時間內完成文法題，把紙條內容整理出來。',
    note: '那個男孩剛被送來時很少說話，只會一直哼著同一段旋律。', successTitle: '機構老師的回憶・整理完成' },
  2: { ...EVENTS_S1[2], title: '養父母的信',
    desc: '找到一封收養家庭寫給機構的舊信，信紙有些破損。\n完成文法題，讀取這封信。',
    note: '我們替他取了新名字，可是他睡前總會說，他還有一個妹妹在等他。', successTitle: '養父母的信・讀取完成', failText: '信紙破損得太嚴重，\n內容仍無法辨識。' },
  3: { ...EVENTS_S1[3], title: '月台上的值班日誌',
    desc: '找到一本車站的值班日誌，有幾行紀錄寫錯了。\n選出所有正確的句子，還原日誌內容。',
    note: '新來的站務員休息時，常望著開往小鎮方向的列車出神。', successTitle: '值班日誌・整理完成' },
};
const EVENTS = { 1: EVENTS_S1, 2: EVENTS_S2 };

// ---------- 道具 ----------
const ITEMS = {
  magnifier: { id: 'magnifier', name: '舊照片放大鏡', short: '排除部分錯誤選項', price: 25, img: 'item-magnifier.png',
    effect: '作答時排除 2 個錯誤選項（每個事件限用一次）', desc: '在事件挑戰作答時使用，替你排除該題中部分錯誤選項。', events: [1, 2, 3], when: '事件挑戰作答時' },
  ticket: { id: 'ticket', name: '時光車票', short: '重新抽一題新的事件題', price: 40, img: 'item-ticket.png',
    effect: '把目前的事件題換成新的一題', desc: '事件題太難時，可以重新抽一題新的事件題。', events: [1, 2, 3], when: '事件挑戰作答時' },
  musicbox: { id: 'musicbox', name: '音樂盒', short: '延長限時挑戰作答時間', price: 15, img: 'item-musicbox.png',
    effect: '限時題作答時間 +20 秒（每個事件限用一次）', desc: '在限時事件作答時使用，延長本題的作答時間 20 秒。', events: [1], when: '限時事件挑戰時' },
};

// ---------- 劇情與線索 ----------
const STORY = {
  background: '二十年前，10 歲的陳子丹因為妹妹語晴摔壞了奶奶送的音樂盒，和她大吵一架後離家，從此沒有再回來。二十年後，28 歲的語晴整理舊物時，找到童年照片、破損的音樂盒和哥哥留下的紙條，決定重新調查哥哥失蹤的真相。',
  note: '「我現在不想說話，也不想待在家裡。我想一個人靜一靜，打算去外婆家住幾天。等我心情好一點，就會回來。」',
  respondents: [
    { name: '周柏宇', job: '書店老闆' }, { name: '黃奕辰', job: '咖啡店老闆' },
    { name: '許承恩', job: '音樂老師' }, { name: '林子謙', job: '車站管理員' },
  ],
};

const STAGES = {
  1: {
    no: 1, code: 'WHY', title: '還原失蹤真相', short: '失蹤真相', bingo: 'BINGO 1',
    teaser: '一場爭吵、一張紙條、一個沒再回家的男孩。他為什麼會失蹤？', clueLine: '線索：完成 Bingo 逐一解鎖',
    question: '二十年前，子丹與妹妹爭吵後離家，從此下落不明。當天究竟發生了什麼事？',
    task: '透過 Grammar Bingo 累積學習分數，逐步解鎖調查線索。當學習分數達到 1,500 分時，根據已取得的線索進行推理，找出子丹失蹤的真正原因。',
    clueTitle: '調查進度',
    clues: [
      { name: '破損的音樂盒', short: '破損的音樂盒：奶奶送的禮物被摔壞了', brief: '奶奶送的音樂盒，外殼裂了、發條壞了。', photo: '破損的木製音樂盒', img: 'clues/s1-1.jpg', text: '奶奶送的十歲生日禮物，外殼有明顯裂痕，發條也壞了。', src: '陳家舊物・木製音樂盒', label: '破損的音樂盒' },
      { name: '語晴的童年日記', short: '童年日記：兄妹為了音樂盒吵架', brief: '語晴摔壞音樂盒，兄妹大吵一架。', photo: '泛黃的童年日記', img: 'clues/s1-2.jpg', text: '我不小心把哥哥的音樂盒摔壞了，還跟他吵了一架。', src: '語晴的日記・二十年前', label: '童年日記' },
      { name: '哥哥留下的紙條', short: '哥哥的紙條：只是暫時離家', brief: '子丹留紙條：去外婆家住幾天就回來。', photo: '房間裡的手寫紙條', img: 'clues/s1-3.jpg', text: '我想一個人靜一靜，去外婆家住幾天，心情好了就回來。', src: '子丹的房間・手寫紙條', label: '哥哥的紙條' },
      { name: '二十年前的舊車票', short: '舊車票：轉乘時搭錯了車', brief: '轉乘時搭上了開往另一方向的列車。', photo: '附轉乘資訊的舊車票', img: 'clues/s1-4.jpg', text: '原本該轉車去外婆家，實際搭上的列車卻開往另一個方向。', src: '舊車票・轉乘資訊', label: '舊車票' },
      { name: '車站事件紀錄', short: '車站事件紀錄：迷路後被工作人員安置', brief: '自稱小丹的男孩在陌生車站迷路。', photo: '二十年前的車站事件紀錄', img: 'clues/s1-5.jpg', text: '自稱小丹的男孩獨自坐在長椅上，說不出家裡地址。', src: '二十年前・車站值班紀錄', label: '車站事件紀錄' },
    ],
    reasonTitle: '推理時間｜失蹤真相',
    reasonQ: '根據所有線索，子丹當年發生了什麼事？',
    options: [
      '和妹妹吵架後離家，在去外婆家的路上被陌生人帶走。',
      '和妹妹吵架後想去外婆家，轉乘時搭錯車，在陌生的車站迷路。',
      '和妹妹吵架後，又不想跟著家裡搬家，就躲在外婆家不肯回來。',
      '和妹妹吵架後，搭車去花蓮，打算一個人到很遠的地方生活。',
    ],
    answer: 1,
    wrongWhy: [
      'A 不成立：車站紀錄寫他是自己在月台徘徊、迷路，沒有被別人帶走。',
      '',
      'C 不成立：線索裡沒有搬家的事；舊車票顯示他在轉乘時搭錯車，根本沒有抵達外婆家。',
      'D 不成立：紙條寫他只想去外婆家住幾天就回來；他是轉乘時搭錯車，不是自己打算到遠方生活。',
    ],
    truthTitle: '真相揭曉｜一張搭錯的車票', truthLabel: '真相揭曉・一張搭錯的車票',
    truthHeadline: '子丹和妹妹吵架後暫時離家，\n卻在轉乘時搭錯車，在陌生城市迷路。',
    truthSummary: '二十年前，語晴摔壞了音樂盒，兄妹大吵一架，子丹留下紙條離家。他原本要去外婆家，卻在轉乘時搭上開往另一個方向的列車；到了陌生的車站，他說不出完整地址，被車站人員交給警方安置。',
    truthStory: '語晴不小心弄壞了子丹最珍惜的音樂盒，兩人因此發生激烈爭吵。子丹因為生氣，決定獨自前往外婆家住幾天，沒想到途中搭錯列車，最後在陌生城市迷路，與家人失去聯絡。',
    truthBeats: [
      { t: '二十年前・爭吵之後', d: '語晴摔壞了音樂盒，兄妹大吵一架，子丹留下紙條離家。' },
      { t: '轉乘的月台', d: '他原本要去外婆家，卻在轉乘時搭上開往另一個方向的列車。' },
      { t: '陌生的車站', d: '他說不出完整地址，被車站人員交給警方安置。' },
    ],
    teaserNext: '但是——二十年後，哥哥現在在哪裡？\n第二關，找出真正的哥哥。',
    video: 'truth1', poster: 'truth1.jpg', duration: 121, reviewBtn: '第一關結算 ›',
  },
  2: {
    no: 2, code: 'WHO', title: '找出真正的哥哥', short: '真正的哥哥', bingo: 'BINGO 2',
    teaser: '四位回覆者之中，誰才是失散二十年的哥哥？', clueLine: '線索：回覆者資料與收養紀錄',
    question: '失蹤原因已確認：子丹是搭錯車才走失的。\n尋人公告發出後有四個人回覆並提供資料，但只有一人是真正的哥哥。',
    task: '完成 Grammar Bingo 解鎖回覆者線索，在 1,500 分時推理出誰才是真正的哥哥。',
    clueTitle: '回覆者線索',
    clues: [
      { name: '尋人回覆', short: '尋人回覆：四人回覆尋人公告', brief: '四人回覆尋人公告並提供了資料。', photo: '四位回覆者提供的資料', img: 'clues/s2-1.jpg', text: '四位候選人回覆了尋人公告，並提供各自的童年經歷及相關資料。', src: '尋人協助單位・回覆資料', label: '尋人回覆' },
      { name: '戶籍資料比對', short: '戶籍資料比對：年齡比對', brief: '子丹 30 歲；周柏宇、黃奕辰年齡不符。', photo: '戶籍資料對比表', img: 'clues/s2-2.jpg', text: '根據原始戶籍資料，陳子丹目前應為30歲。周柏宇、林子謙及許承恩皆為30歲，黃奕辰則為29歲。', src: '戶籍資料・出生日期', label: '戶籍資料比對' },
      { name: '收養及姓名變更紀錄', short: '收養紀錄：兩人曾被收養改名', brief: '林子謙、許承恩都曾被收養並改名。', photo: '收養及姓名變更紀錄', img: 'clues/s2-3.jpg', text: '資料顯示，林子謙與許承恩童年時期皆曾接受安置，後來由其他家庭收養，且都曾辦理姓名變更。', src: '經當事人同意・收養資料', label: '收養及姓名變更紀錄' },
      { name: '車站安置紀錄', short: '車站安置紀錄：案件編號相同', brief: '「小丹」的案件編號與林子謙相同。', photo: '車站安置紀錄', img: 'clues/s2-4.jpg', text: '當年『小丹』的安置案件編號為 A-20417，與林子謙的童年安置紀錄相同。', src: '兒少安置機構・案件編號', label: '車站安置紀錄' },
      { name: '音樂盒的秘密', short: '音樂盒的秘密：底部的刻痕', brief: '林子謙記得音樂盒底部的星星刻痕。', photo: '音樂盒底部的刻痕', img: 'clues/s2-5.jpg', text: '林子謙記得音樂盒底部刻著星星和『丹、晴』兩字，與語晴保存的音樂盒完全相符。', src: '陳家舊物・音樂盒底部', label: '音樂盒的秘密' },
    ],

    reasonTitle: '推理時間｜真正的哥哥',
    reasonQ: '根據所有線索，你認為誰才是失散的哥哥陳子丹？',
    options: ['周柏宇（書店老闆）', '黃奕辰（咖啡店老闆）', '許承恩（音樂老師）', '林子謙（車站管理員）'],
    answer: 3,
    wrongWhy: [
      'A 不成立：年齡不符，周柏宇今年 31 歲。',
      'B 不成立：年齡不符，黃奕辰今年 29 歲。',
      'C 不成立：許承恩也有收養、改名經歷，但安置案件編號對不上。',
      '',
    ],
    truthTitle: '失散的哥哥是——車站管理員 林子謙', truthLabel: '真相揭曉・失散的哥哥',
    truthHeadline: '失散的哥哥就是車站管理員林子謙。\n二十年前的陳子丹，終於和妹妹語晴重逢。',
    truthSummary: '失散的哥哥，就是車站管理員林子謙。「小丹」的安置案件編號與他相同，他記得的音樂盒刻痕也和語晴的音樂盒完全吻合。周柏宇、黃奕辰年齡不符，許承恩的案件編號對不上，都被排除。',
    truthStory: '兄妹終於重逢。兩關的成績會一起計入最終結算。',
    suspects: [
      { name: '周柏宇', job: '書店老闆', why: '年齡不符：周柏宇今年 31 歲。' },
      { name: '黃奕辰', job: '咖啡店老闆', why: '年齡不符：黃奕辰今年 29 歲。' },
      { name: '許承恩', job: '音樂老師', why: '也有收養、改名經歷，但安置案件編號對不上。' },
      { name: '林子謙', job: '車站管理員', why: '「小丹」的安置案件編號與他相同，他記得的音樂盒刻痕也和語晴的音樂盒完全吻合。', brother: true },
    ],
    truthBeats: [
      { t: '尋人公告', d: '語晴發出尋人公告，四位回覆者提供了資料。' },
      { t: '比對紀錄', d: '年齡、收養紀錄與案件編號一一比對，只剩一個人吻合。' },
      { t: '車站的重逢', d: '語晴帶著兒時照片，在車站找到了哥哥——林子謙。' },
    ],
    video: 'truth2', poster: 'truth2.jpg', duration: 62, reviewBtn: '最終結算 ›',
  },
};

// ---------- 補救學習 ----------
const REMEDIAL = [
  { topic: '主被動', q: 'The lab door _______ from the inside when the staff arrived.', o: ['locked', 'had been locked', 'has locked', 'was locking'], a: 1,
    why: '門不會自己「鎖」，是被人鎖上，主詞 the lab door 是動作的接受者，要用被動語態。',
    point: '過去完成被動：had been + p.p.，表示在過去某時間點（員工抵達）之前就已完成的被動動作。',
    ex: 'The report had been finished before the meeting started.' },
  { topic: '時態', q: 'By the time the police arrived, her brother _______ for an hour.', o: ['waits', 'had been waiting', 'has waited', 'was waited'], a: 1,
    why: '事情發生在過去，而且是到過去某個時間點為止持續的一段時間，不能用現在式或被動。',
    point: '過去完成進行式：had been + V-ing，表示到過去某時間點為止，動作已持續一段時間。',
    ex: 'She had been studying for two hours before the exam started.' },
  { topic: '分詞構句', q: '_______ the email, Qian realized his account had been used.', o: ['Read', 'Reading', 'To read', 'Being read'], a: 1,
    why: 'Qian 是主動讀信，分詞構句要用 V-ing；原形動詞不能直接放在句首當分詞構句，Being read 是被動。',
    point: '分詞構句：兩子句主詞相同時，省略主詞和連接詞；主動用 V-ing，被動用 p.p.。',
    ex: 'Opening the door, Yuqing saw her brother.' },
];

const INTRO = {
  title: '二十年前・小鎮的家', poster: 'intro.jpg', video: 'intro', duration: 36,
  beats: [
    { t: '二十年前・小鎮的家', d: '子丹和妹妹語晴最喜歡一起聽奶奶送的音樂盒。' },
    { t: '摔壞的音樂盒', d: '某天，語晴不小心把音樂盒摔壞了，兄妹大吵一架。' },
    { t: '一張紙條', d: '子丹留下紙條離家：「打算去外婆家住幾天。」' },
    { t: '沒有回來的哥哥', d: '從那天起，子丹再也沒有回來。' },
    { t: '二十年後', d: '28 歲的語晴找到舊照片、破損的音樂盒和紙條，決定重新調查。' },
  ],
};

const RULES = {
  hintCost: [2, 5, 8], aiBlockMs: 180000, aiBlockCost: 5,
  learn: { cell: 100, event: 200, line: 150 },
  coins: { cell: 5, eventWin: 20, eventLose: 20 },
  assistStart: 1500, assistCost: 5,
  reasonAt: 1500, remedialBelow: 800,
  stars: [[4000, 5], [3200, 4], [2400, 3], [1600, 2], [0, 1]],
};

module.exports = { CELLS, BOARD, EVENTS, ITEMS, STORY, STAGES, REMEDIAL, INTRO, RULES };

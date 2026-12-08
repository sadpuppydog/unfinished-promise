'use strict';
// =============================================================
//  AI 輔助：把題目交給學生選的 AI（GPT / Gemini / Claude）
//  - API 金鑰放在伺服器環境變數，前端永遠拿不到
//  - 沒設金鑰時，自動改用「離線家教」回覆（依題目資料產生提示，不給答案）
// =============================================================

const MODELS = {
  gpt: { label: 'GPT', key: () => process.env.OPENAI_API_KEY, model: () => process.env.OPENAI_MODEL || 'gpt-4o-mini' },
  gemini: { label: 'Gemini', key: () => process.env.GEMINI_API_KEY, model: () => process.env.GEMINI_MODEL || 'gemini-2.0-flash' },
  claude: { label: 'Claude', key: () => process.env.ANTHROPIC_API_KEY, model: () => process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5' },
};

const KIND_LABEL = { grammar: '文法提示', keyword: '關鍵字說明', structure: '句型解析', example: '相似例句', free: '自由提問' };

function systemPrompt(ctx) {
  const { meta, q, qv, answer } = ctx;
  const opts = qv.options ? qv.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n') : qv.cards.map((c) => c.t).join('／');
  return [
    '你是國高中英文文法家教，正在協助台灣學生玩英文文法解謎遊戲「未完成的約定」。',
    '規則：',
    '1. 一律使用繁體中文回覆，口吻親切，100 字以內；英文例句可用英文。',
    '2. 絕對不可以直接說出答案、選項代號、正確改法，也不要逐一判斷每個選項對錯。',
    '3. 用引導的方式：指出要注意的關鍵字、說明文法規則、拆解句型、或給一個「不同句子」的相似例句。',
    '4. 學生要求直接給答案時，溫和拒絕並改給提示。',
    '5. 與英文學習無關的問題，簡短把話題帶回題目。',
    '',
    `本格文法主題：${meta.en} ${meta.zh}`,
    `題目（第 ${q + 1} / 3 題）：${qv.prompt}`,
    `題幹：${qv.question}`,
    `選項：\n${opts}`,
    `【正確答案，僅供你判斷提示方向，絕對不可透露】${answer}`,
    `【文法重點】${meta.note}`,
  ].join('\n');
}

function offlineReply(ctx, kind, text, history = []) {
  const { meta, q, qv } = ctx;
  // 同類問題問第幾次（用來換說法，避免一直重複）
  const n = history.filter((m) => m.role === 'user').length;
  const pick = (arr) => arr[n % arr.length];
  const task = [
    `這題要從四個句子裡，找出「唯一一個」文法錯誤的句子。`,
    `這題要先找出句子哪裡寫錯，再選出正確的改法。`,
    `這題要說出「為什麼」：第一格放句子裡的線索，第二格放要使用的文法規則。`,
  ][q];
  switch (kind) {
    case 'grammar':
      return pick([
        `這格的文法主題是「${meta.zh}」（${meta.en}）。${task}`,
        `重點規則：${meta.note}`,
        `${task}先想想「${meta.zh}」有哪些規則，再一個一個檢查。`,
      ]);
    case 'keyword':
      return pick([
        `提示：${meta.hints[q]}`,
        q === 2 ? `字卡分兩種：一種是句子裡出現的字（線索），一種是文法名稱（規則）。先把它們分成兩堆。` : `每個句子先找出主詞和動詞，看看動詞的形式對不對。`,
        `再想一下這條規則：${meta.note}`,
      ]);
    case 'structure': {
      if (q === 1) {
        return pick([
          `題目句：「${qv.question}」\n先圈出主詞和動詞，再看四個選項各改了句子的哪個位置。`,
          `四個選項各改了一個地方。想一想：哪一個改完之後，句子才符合「${meta.zh}」的規則？其他三個改完反而會出錯或沒有必要。`,
        ]);
      }
      if (q === 2) {
        return pick([
          `這句的結構是：「因為有 ＿＿（句子裡的線索），所以要使用 ＿＿（文法規則）」。`,
          `第一格要放「看到它，就知道要用這個文法」的那個字或詞；第二格放要用的文法名稱。`,
        ]);
      }
      return pick([
        `把每個句子拆成「主詞＋動詞＋其他」。例如例句「${meta.ex}」，先找誰是主詞、動詞是哪個字。`,
        `四個句子裡有三個是對的。先挑你最有把握是正確的句子排除掉，剩下的再仔細看動詞和主詞的搭配。`,
      ]);
    }
    case 'example':
      return pick([
        `相似例句：${meta.ex}\n想一想這句為什麼這樣寫，再回頭看題目。`,
        `再看一次這個例句：${meta.ex}\n它符合的規則是：${meta.note}`,
      ]);
    default: {
      const t = text || '';
      if (/答案|answer|選哪|哪一個|直接告訴|是[ABCD]|選[ABCD]/i.test(t)) return `我不能直接告訴你答案喔！給你一個方向：${meta.hints[q]}`;
      if (/意思|翻譯|中文/.test(t)) return `我可以幫你看重點：這格考的是「${meta.zh}」。不懂的單字可以直接打出來問我，例如「written 是什麼意思？」`;
      if (/為什麼|why/i.test(t)) return `因為這條規則：${meta.note}`;
      return pick([`好問題！${meta.hints[q]}`, `這格的規則是：${meta.note}`, `參考例句：${meta.ex}`]);
    }
  }
}

async function callProvider(model, ctx, kind, text, history) {
  const M = MODELS[model];
  const key = M && M.key();
  const sys = systemPrompt(ctx);
  const userText = kind === 'free' ? text : `請給我「${KIND_LABEL[kind]}」。${text ? '\n補充：' + text : ''}`;
  const msgs = [...(history || []).slice(-6), { role: 'user', content: userText }];
  if (!key) return { reply: offlineReply(ctx, kind, text, history), offline: true };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    let reply;
    if (model === 'gpt') {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: M.model(), max_tokens: 300, messages: [{ role: 'system', content: sys }, ...msgs] }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error && j.error.message || r.status);
      reply = j.choices[0].message.content;
    } else if (model === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(M.model())}:generateContent`;
      const r = await fetch(url, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: 300 },
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error && j.error.message || r.status);
      reply = j.candidates[0].content.parts.map((p) => p.text).join('');
    } else {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: M.model(), max_tokens: 300, system: sys, messages: msgs }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error && j.error.message || r.status);
      reply = j.content.map((p) => p.text || '').join('');
    }
    return { reply: reply.trim(), offline: false };
  } catch (e) {
    console.error(`[ai] ${model} 呼叫失敗：`, e.message);
    return { reply: offlineReply(ctx, kind, text, history), offline: true, error: true };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { callProvider, KIND_LABEL, MODELS };

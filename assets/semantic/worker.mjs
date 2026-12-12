import * as ort from "./ort.wasm.min.mjs";

// Single-threaded WASM works in Telegram without SharedArrayBuffer or COOP/COEP.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", import.meta.url).href;
const prompts = {
  fact: ["Цифры и результаты исследования", "Стоимость, проценты и сроки", "Сколько получилось в итоге?"],
  reaction: ["Смешная шутка, вот это поворот!", "Я был в шоке, никто такого не ожидал", "Ну и нелепая ошибка!"],
  question: ["В чём проблема и как её решить?", "Почему это происходит?", "Что вы об этом думаете?"],
  point: ["Главная мысль, важный вывод", "Самое важное, что нужно запомнить", "Мой совет, как получить результат"],
};

// Cased BERT BasicTokenizer + greedy WordPiece. Never pass transcript text
// into fetch: the only requests below are for static same-origin weights.
function tokenize(text, vocab) {
  const ids = [2];
  for (const word of text.normalize("NFC").match(/[\p{L}\p{M}\p{N}]+|[^\s]/gu) ?? []) {
    const pieces = [];
    let left = 0;
    while (left < word.length && word.length <= 100) {
      let right = word.length, id;
      while (right > left) {
        id = vocab.get((left ? "##" : "") + word.slice(left, right));
        if (id !== undefined) break;
        right--;
      }
      if (id === undefined) break;
      pieces.push(id);
      left = right;
    }
    ids.push(...(left === word.length ? pieces : [1]));
    if (ids.length >= 47) break;
  }
  return ids.slice(0, 47).concat(3);
}
const dot = (a,b) => a.reduce((sum,n,i) => sum + n*b[i], 0);
const normalize = a => {
  const norm = Math.sqrt(dot(a,a)) || 1;
  return a.map(x => x / norm);
};
async function rank(texts) {
  const [vocabResult, session] = await Promise.all([
    fetch("./vocab.txt"),
    ort.InferenceSession.create(new URL("./rubert-tiny2-int8.onnx", import.meta.url).href, { executionProviders: ["wasm"] }),
  ]);
  if (!vocabResult.ok) throw Error("vocab");
  const vocab = new Map((await vocabResult.text()).split(/\r?\n/).map((w,i) => [w,i]));
  const samples = Object.values(prompts).flat();
  const input = [...samples,...texts].map(text => tokenize(text,vocab));
  const vectors = [];
  for (let n=0; n<input.length; n+=8) {
    const batch = input.slice(n,n+8);
    const len = Math.max(...batch.map(v => v.length));
    const padded = batch.flatMap(v => v.concat(Array(len-v.length).fill(0)));
    const tensor = a => new ort.Tensor("int64", BigInt64Array.from(a,BigInt), [batch.length,len]);
    const result = await session.run({
      input_ids: tensor(padded), attention_mask: tensor(padded.map(v => +!!v)),
      token_type_ids: tensor(padded.map(() => 0)),
    });
    const output = result.last_hidden_state;
    const stride = output.dims[2];
    // This checkpoint was trained for cosine similarity of normalized CLS vectors.
    batch.forEach((_,i) => vectors.push(normalize(output.data.slice(i*len*stride,(i*len+1)*stride))));
    output.dispose();
    self.postMessage({ progress: Math.min(100, Math.round((n+batch.length)*100/input.length)) });
  }
  await session.release();
  const cues = vectors.slice(samples.length);
  const center = normalize(cues[0].map((_,i) => cues.reduce((s,v) => s+v[i],0)));
  return cues.map((v,index) => {
    const result = { relevance: dot(v,center), previous: index ? dot(v,cues[index-1]) : 0 };
    let i = 0;
    for (const [kind, phrases] of Object.entries(prompts)) {
      result[kind] = Math.max(...phrases.map(() => dot(v,vectors[i++])));
    }
    return result;
  });
}
self.onmessage = async e => {
  try { self.postMessage({ scores: await rank(e.data) }); }
  catch (error) { self.postMessage({ error: String(error) }); }
};

import {matchesPublicSubject} from './public-media.mjs';

// The planner proposes edits, never new facts or a URL. An extract must start
// in the indicated cue and may run through a few one-word subtitles.
const roles = ['series','term','step','question','fact','list'];
const normalize = s => s.toLowerCase().replaceAll('ё','е').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
// User instructions only. Never let a sentence in the video enable search.
// The latest explicit instruction wins. Older clients opt in per request.
function mediaRequest(text='',input={}) {
  if (input.autoMedia===false) return {mode:'off'};
  let mode=input.autoMedia===true && input.style!=='minimal' ? 'auto' : 'off';
  let request='';
  for (const part of text.toLowerCase().replaceAll('ё','е').split(/[.!?;,\n]+/u)) {
    const source=/интернет|из сети|в сети|онлайн|стоков|фотосток|commons|викимеди/u.test(part);
    const media=/фот[ок]|картин|изображ|иллюстрац|материал|встав[ок]|визуал|футаж|медиа|сток/u.test(part);
    if (/только (?:мо[ие]|сво[ие]|загруж|прилож|из библиотек|материал[а-я]* из библиотек)|только (?:субтитр|текст|склей|лицо|нарез|обреж|сократ)|минималис|минимализм|минимальн[а-я]* монтаж|(?:никаких|без) (?:лишних )?эффект/u.test(part) ||
        (source || media) && /(?:не (?:ищ|бери|встав|добав|использ|надо|нуж|хочу|подбира|брать|показыв)|без |никаких|убери|отключи|удали|запрет)/u.test(part)) {
      mode='off';
    } else if (media && (source && /найди|поищи|подбери|встав|добав|возьми|используй|верни|можно|нужны/u.test(part) ||
        mode!=='off' && /найди|поищи|подбери/u.test(part) && !/библиотек|мо[ие]|сво[ие]|загруж|прилож/u.test(part))) {
      mode='explicit';
      request=part;
    }
  }
  return {mode,request};
}

export function requestsMedia(text,input) {
  return mediaRequest(text,input).mode!=='off';
}

export function directorPrompt(input, properties, objectSchema, subjects) {
  let prompt=' Прочти все реплики как единый рассказ. Сначала определи законченную мысль и её развязку. '+
    'Сохрани чистый кадр для связок, пауз, жестов и незавершённых сравнений. Не заполняй интервалы ради частоты. '+
    'Указывай reaction только у самой развязки или явной шутки. Не подставляй реакцию на вводную часть. '+
    'Для вставок выбирай живую фразу автора с конкретной деталью. Убирай вводные слова, рекламные обещания, '+
    'дежурные выводы и клише вроде «важно отметить» и «выход на новый уровень». Если без них нет смысла, пропусти вставку. '+
    'Не дописывай точку в конце заголовка. Эти стилистические правила не применяй к расшифровке речи и corrections. '+
    'Не ставь акцент на каждом повторе одной мысли. Если нечего добавить к субтитрам, оставь пустые массивы.';
  if (input.director===true) {
    properties.scenes={type:'array',items:objectSchema({role:{type:'string',enum:roles},cue:{type:'integer'},text:{type:'string'}})};
    prompt+=' В scenes выбери до 12 отдельных смысловых вставок на весь ролик, обычно 2–5 в минуту. '+
      'series — произнесённое название рубрики в начале, term — введённый термин или название продукта, '+
      'step — законченная команда из инструкции, question — короткий вопрос. '+
      'fact — дословное число вместе с единицей или контекстом, например «74 отклика». Числа словами сохрани словами. Исключи даты, их части и годы. '+
      'list — 2–4 разных коротких однородных пункта одного перечисления в пределах 6 секунд. '+
      'Отдельный элемент scenes для каждого пункта, с cue на его первом слове. Вместе они составляют одну накапливающуюся композицию. '+
      'Каждое text — дословно 1–7 соседних слов из речи. cue всегда указывает НАЧАЛО фразы, даже когда в каждой реплике по одному слову. '+
      'Не отрывай отрицание, смысловую оговорку или единицу измерения. Не придумывай названия, исследования, статистику и источники. '+
      'Не дублируй подписи, числа и показ экрана. Отсутствие подходящей сцены обозначь [].';
  }
  if (requestsMedia(input.brief,input)) {
    properties.illustrations={type:'array',items:objectSchema({cue:{type:'integer'},subject:{type:'string',enum:subjects}})};
    prompt+=' В illustrations выбери до двух разных тем subject для дополнительных фото из открытой коллекции. '+
      'Привязывай к первому слову упоминания в cue. Например, на «собеседовании» уместна job interview. '+
      'Иллюстрация поясняет общую тему. Не подменяй интерфейс, конкретное устройство, личное портфолио, человека или доказательство. '+
      'Сначала расставь материалы автора. Оставь время для чтения каждой сцены. Если фото не помогает, верни [].';
  }
  return prompt;
}

export function readScenes(input, rows) {
  if (input.director!==true || !Array.isArray(rows)) return;
  const scenes=[];
  const seen=new Set();
  for (const row of rows.slice(0,24)) {
    const {role,cue,text}=row ?? {};
    if (!roles.includes(role) || !Number.isInteger(cue) || !input.cues[cue]?.trim() ||
        typeof text!=='string' || text.length>64 || /[^\p{L}\p{M}\d .?!«»’,“”'‑–—%₽$€+−-]/u.test(text)) continue;
    const tokens=normalize(text);
    if (!tokens.length || tokens.length>7 || seen.has(tokens.join(' '))) continue;
    const phrase=input.cues.slice(cue,cue+7).join(' ');
    const pool=normalize(phrase);
    if (!normalize(input.cues[cue]).some((_,i)=>tokens.every((t,k)=>pool[i+k]===t))) continue;
    if (role==='fact') {
      // Unlike an ordinary title, changing even one symbol may reverse the
      // claim. Do not lose a sign, detach a date, or invent a unit.
      const spoken=tokens.length>1 && /^(?:один|одна|одно|одну|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять|[а-я]+дцать|сорок|[а-я]+десят|девяносто|одного|двух|трех|четырех|пяти|шести|семи|восьми|девяти|десяти)$/u.test(tokens[0]);
      if ((!/\d/u.test(text) && !spoken) || !/[\p{L}%₽$€]/u.test(text) ||
          /(?:январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр)|(?:19|20)\d{2}\s*(?:год|г\.?$|$)/iu.test(text)) continue;
      const verbatim=phrase.toLowerCase().replace(/\s+/gu,' ');
      const pos=verbatim.indexOf(text.trim().toLowerCase());
      const before=(input.cues[cue-1]??'')+' '+verbatim.slice(0,pos);
      if (pos<0 || /(?:^|\s)(?:минус|плюс|не|ни|около|более|менее|почти)\s*$/iu.test(before) ||
          /(?:[+−-]|\d[.,]?)\s*$/u.test(before)) continue;
    } else if (/[%₽$€+−]/u.test(text)) continue;
    seen.add(tokens.join(' '));
    scenes.push({cue,role,text});
    if (scenes.length===12) break;
  }
  return scenes;
}

// Only a general request can fall back to any topic. "Find a photo of
// a cat" cannot silently turn into a meeting room because work is mentioned.
function genericRequest(request) {
  return (request.match(/[\p{L}\d]+/gu)??[]).every(word=>
    /^(?:подбери|поищи|найди|вставь|добавь|используй|возьми|верни|пожалуйста|сам|сама|мне|сюда|одну|одно|по|смыслу|теме|для|из|в|к|на|этому|этот|моему|моего|этого|видео|ролику|ролика|ролик|сети|онлайн|интернета|интернете|подходящ[а-я]+|уместн[а-я]+|дополнительн[а-я]+|фото|фотографи[а-я]+|картинк[а-я]+|иллюстраци[а-я]+|изображени[а-я]+|материал[а-я]+)$/u.test(word));
}

function subjectPhrase(subject,cue,input,used) {
  const {cues,clock}=input;
  if (!Number.isInteger(cue) || !cues[cue]?.trim() || used.has(cue)) return;
  let text=cues[cue];
  if (!matchesPublicSubject(subject,text)) {
    // Test a split like «ищу / работу», not a new object in the next cue.
    const next=cues[cue+1];
    if (!next || used.has(cue+1) || /[.!?…]$/u.test(text.trim()) ||
        matchesPublicSubject(subject,next) || !matchesPublicSubject(subject,text+' '+next) ||
        clock && clock[cue+1][0]-clock[cue][1]>500) return;
    text+=' '+next;
  }
  const context=(cues[cue-1]??'')+' '+text;
  if (/вот (?:мое?|наш)|покажу (?:вам )?(?:мое?|свое?|как)|на (?:этом )?скрин|по (?:ссылке|документу)/iu.test(context.replaceAll('ё','е'))) return;
  return text;
}

export async function illustrate(output, input, subjects, find) {
  const rows=output.illustrations;
  delete output.illustrations;
  const {mode,request}=mediaRequest(input.brief,input);
  if (mode==='off' || (mode==='auto' && !Array.isArray(rows))) return;
  const seen=new Set(), used=new Set([...(output.placements??[]),...(output.scenes??[])].map(p=>p.cue));
  const jobs=[];
  // «Отклик» can also mean response time, or a reaction to a post.
  const hiring=/ваканси|(?:поиск|ищу|найти|искал[аи]?) (?:нов[а-я]+ )?работ|резюме|рекрутер|собеседовани|отправ[а-я]* (?:[а-я\d]+ ){0,3}отклик|job applications/iu.test(input.cues.join(' '));
  const queue=(subject,cue)=>{
    if (!subjects.includes(subject) || seen.has(subject) || subject==='job applications' && !hiring) return;
    const text=subjectPhrase(subject,cue,input,used);
    if (!text) return;
    seen.add(subject); used.add(cue);
    jobs.push(Promise.resolve().then(()=>find(subject,text,{search:true})).then(image=>image && {cue,...image}).catch(()=>undefined));
  };
  for (const row of Array.isArray(rows) ? rows.slice(0,8) : []) {
    queue(row?.subject,row?.cue);
    if (jobs.length===2) break;
  }
  if (mode==='explicit' && !jobs.length) {
    // One conservative backup when the model omitted a requested picture.
    // A deliberate [] in automatic mode always remains an empty selection.
    const {clock,cues}=input;
    const topics=genericRequest(request) ? subjects : subjects.filter(s=>matchesPublicSubject(s,request));
    const busy=clock && [...used].map(i=>clock[i][0]);
    for (let cue=0;topics.length && cue<cues.length && !jobs.length;cue++) {
      if (used.has(cue) || busy?.some(t=>Math.abs(t-clock[cue][0])<2400)) continue;
      for (const subject of topics) {
        queue(subject,cue);
        if (jobs.length) break;
      }
    }
  }
  const pictures=(await Promise.all(jobs)).filter(Boolean);
  if (pictures.length || mode==='explicit') output.pictures=pictures;
}

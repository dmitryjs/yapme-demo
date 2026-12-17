import {matchesPublicSubject, publicSubjectsFor} from './public-media.mjs';

// The planner proposes edits, never new facts or a URL. An extract must start
// in the indicated cue and may run through a few one-word subtitles.
const roles = ['series','term','step','question','fact','list','thesis'];
const normalize = s => s.toLowerCase().replaceAll('ё','е').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
// User instructions only. Never let a sentence in the video enable search.
// The latest explicit instruction wins. Older clients opt in per request.
function mediaRequest(text='',input={}) {
  if (input.autoMedia===false) return {mode:'off'};
  let mode=input.autoMedia===true && input.style!=='minimal' ? 'auto' : 'off';
  let request='';
  for (const part of text.toLowerCase().replaceAll('ё','е').split(/[.!?;,\n]+/u)) {
    const source=/интернет|из сети|в сети|онлайн|стоков|фотосток|commons|викимеди/u.test(part);
    const media=/гиф|gif|фот[ок]|картин|изображ|иллюстрац|материал|встав[ок]|визуал|футаж|медиа|сток/u.test(part);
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
  const editing=input.cutPlan===true;
  const zone={type:'string',enum:['top','lower']};
  const cue={type:'integer'};
  if (editing && input.allowRetakes===true) {
    properties.retakes={type:'array',items:objectSchema({cue,through:cue,repeat:cue})};
    prompt+=' В retakes предложи убрать только случайные перезапуски одной фразы. '+
      'cue..through включительно — первый неполный дубль целыми репликами, от 3 слов. '+
      'repeat — следующая реплика, где говорящий заново произносит те же слова и заканчивает мысль. '+
      'Сохрани намеренные повторы, сомнения, отрицания и любые различия в фактах. Не сокращай рассказ ради хронометража.';
  }
  if (input.director===true) {
    if (editing) {
      properties.camera={type:'array',items:objectSchema({cue,through:cue,move:{type:'string',enum:['push','punch','release']},zoom:{type:'integer'}})};
      const label=objectSchema({cue,text:{type:'string'}});
      properties.pairs={type:'array',items:objectSchema({kind:{type:'string',enum:['contrast','progression']},first:label,second:label,zone})};
      prompt+=' Ты отвечаешь за монтаж каждого эпизода целиком. Даже если автор не дал подробностей, реши, '+
        'что показать на завязке, на повороте мысли и на выводе. Возвращай исполнимые решения. Одни номера point не создают сцену. '+
        'В camera выбери отдельные изменения крупности с cue до through ВКЛЮЧИТЕЛЬНО. '+
        'Объединяй соседние реплики до целой фразы на 1–5 секунд. Не приближай каждое слово. '+
        'punch — прямая склейка на крупный план перед поворотом мысли, push — плавный наезд на объяснении, release — плавно верни общий план на выводе. '+
        'zoom — приближение 3–20 процентов. Ориентир 3–6 разных движений в минуту с паузами между ними. '+
        'Выбирай по кадрам и речи. Не обрезай голову, экран или важные жесты. Для статичной просьбы оставь camera пустой. '+
        'Если автор сопоставляет два понятия или описывает переход, в pairs укажи contrast или progression. '+
        'Две надписи first и second появляются по очереди, вместе держатся на экране. Укажи cue начала каждой, интервал 0.6–6 с. '+
        'Каждая text — 1–4 соседних слова дословно из речи, до 22 символов, без оторванных чисел или отрицаний. '+
        'До четырёх таких пар, не повторяй их в scenes. Для pairs и scenes зона zone — свободная верхняя (top) или нижняя (lower) часть кадра вдали от глаз и субтитров. '+
        'Для рассказа с аргументами выбирай также роль thesis — самостоятельный короткий тезис, сомнение или поворот из слов автора, 2–7 слов. '+
        'Если запрещены вставки или эффекты, уважай это. Не добавляй декоративные фото к абстрактным мыслям.';
    }
    properties.scenes={type:'array',items:objectSchema({role:{type:'string',enum:editing ? roles : roles.slice(0,-1)},cue,text:{type:'string'},...(editing?{zone}:{})})};
    prompt+=' В scenes выбери до 12 отдельных смысловых вставок на весь ролик, обычно 2–5 в минуту. '+
      'series — произнесённое название рубрики в начале, term — введённый термин или название продукта, '+
      'step — законченная команда из инструкции, question — короткий вопрос. '+
      'fact — дословное число вместе с единицей или контекстом, например «74 отклика». Числа словами сохрани словами. Исключи даты, их части и годы. '+
      'list — 2–4 разных коротких однородных пункта одного перечисления в пределах 6 секунд. '+
      'Отдельный элемент scenes для каждого пункта, с cue на его первом слове. Вместе они составляют одну накапливающуюся композицию. '+
      'Каждое text — дословно 1–7 соседних слов из речи. cue всегда указывает НАЧАЛО фразы, даже когда в каждой реплике по одному слову. '+
      'Не отрывай отрицание, смысловую оговорку или единицу измерения. Не придумывай названия, исследования, статистику и источники. '+
      '«Сто процентов есть» выражает уверенность. Это не показатель. Если есть «минимум» или «максимум», сохраняй это слово вместе с числом. '+
      'Не дублируй подписи, числа и показ экрана. Отсутствие подходящей сцены обозначь [].';
  }
  if (requestsMedia(input.brief,input)) {
    properties.illustrations={type:'array',items:objectSchema({cue:{type:'integer'},subject:{type:'string',enum:subjects}})};
    prompt+=' В illustrations выбери до двух разных тем subject для фото или GIF из открытой коллекции. Для запроса на GIF выбирай только варианты с пометкой GIF. Выбирай наиболее точную тему, сохраняя цвет или материал предмета по речи. '+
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
      const qualified=input.cutPlan && /^(?:минимум|максимум)$/u.test(tokens[0]) && tokens.length>=3;
      const spoken=tokens.length>1 && /^(?:один|одна|одно|одну|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять|[а-я]+дцать|сорок|[а-я]+десят|девяносто|одного|двух|трех|четырех|пяти|шести|семи|восьми|девяти|десяти)$/u.test(tokens[0]);
      if ((!/\d/u.test(text) && !spoken && !qualified) || !/[\p{L}%₽$€]/u.test(text) ||
          /(?:январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр)|(?:19|20)\d{2}\s*(?:год|г\.?$|$)/iu.test(text)) continue;
      const verbatim=phrase.toLowerCase().replace(/\s+/gu,' ');
      const pos=verbatim.indexOf(text.trim().toLowerCase());
      const before=(input.cues[cue-1]??'')+' '+verbatim.slice(0,pos);
      if (pos<0 || /(?:^|\s)(?:минус|плюс|не|ни|около|более|менее|почти|минимум|максимум)\s*$/iu.test(before) ||
          /(?:[+−-]|\d[.,]?)\s*$/u.test(before)) continue;
    } else if (/[%₽$€+−]/u.test(text)) continue;
    seen.add(tokens.join(' '));
    if (role==='thesis' && (input.cutPlan!==true || tokens.length<2 || /\d/u.test(text))) continue;
    const treatment=input.artDirection===1 && input.sceneVersion===2 && row.zone==='top' &&
      !['fact','list'].includes(role) && ['auto','plain','cover','strip','mark','note','paper'].includes(row.treatment)
      ? {treatment:row.treatment} : {};
    scenes.push({cue,role,text,...treatment,...(input.cutPlan && ['top','lower'].includes(row.zone) ? {zone:row.zone} : {})});
    if (scenes.length===12) break;
  }
  return scenes;
}

// Only a general request can fall back to any topic. "Find a photo of
// a cat" cannot silently turn into a meeting room because work is mentioned.
function genericRequest(request) {
  return (request.match(/[\p{L}\d]+/gu)??[]).every(word=>
    /^(?:подбери|поищи|найди|вставь|добавь|используй|возьми|верни|пожалуйста|сам|сама|мне|сюда|одну|одно|по|смыслу|теме|для|из|в|к|на|этому|этот|моему|моего|этого|видео|ролику|ролика|ролик|сети|онлайн|интернета|интернете|подходящ[а-я]+|уместн[а-я]+|дополнительн[а-я]+|гиф[а-я]*|gif|фото|фотографи[а-я]+|картинк[а-я]+|иллюстраци[а-я]+|изображени[а-я]+|материал[а-я]+)$/u.test(word));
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
  // A profession, job cut or department name doesn't describe the object
  // in the stock photograph. Consider one-word caption chunks as well.
  const around=cues.slice(Math.max(0,cue-2),cue+3).join(' ').toLowerCase().replaceAll('ё','е');
  if (subject.endsWith(' GIF') && /без анимации|без гиф|только фото|без движения|статичн[а-я]+ (?:фото|изображ|картин)/iu.test(input.brief??'')) return;
  if (subject==='library' && /материал|контент|компонент|шрифт|эффект|файл|видео|изображ|скриншот|анимаци|футаж|звук/u.test(around)) return;
  if (subject==='design' && /дизайн[а-я]*[ -]+(?:команд|отдел|директор|лид|студи|продукт[а-я]* умира)|(?:команд|отдел)[а-я]* (?:по )?дизайн|сократили|уволили/u.test(around)) return;
  if (/вот (?:мое?|наш)|покажу (?:вам )?(?:мое?|свое?|как)|на (?:этом )?скрин|по (?:ссылке|документу)/iu.test(context.replaceAll('ё','е'))) return;
  return text;
}

// The author may explicitly ask for a different object at a quoted word.
// Match the anchor on the server, including across adjacent ASR chunks. A
// missing or occupied anchor must never become a substitution elsewhere.
function quotedPosition(input,phrase) {
  const tokens=normalize(phrase);
  if (!tokens.length || tokens.length>12) return;
  const track=input.cues.flatMap((cueText,cue)=>(cueText.match(/\S+/gu)??[])
    .flatMap((word,wordIndex)=>normalize(word).map(token=>({token,cue,wordIndex}))));
  return track.find((_,i)=>tokens.every((token,k)=>{
    const word=track[i+k],prior=track[i+k-1];
    if (word?.token!==token) return false;
    return k===0 || word.cue===prior.cue ||
      word.cue===prior.cue+1 && (!input.clock || input.clock[word.cue][0]-input.clock[prior.cue][1]<=500);
  }));
}

export async function illustrate(output, input, subjects, find) {
  const rows=output.illustrations;
  delete output.illustrations;
  const {mode,request=''}=mediaRequest(input.brief,input);
  if (mode==='off' || (mode==='auto' && !Array.isArray(rows))) return;
  const seen=new Set(), used=new Set([...(output.placements??[]),...(output.scenes??[])].map(p=>p.cue));
  for (const trim of output.omit??[]) {
    for(let i=trim.cue;i<=trim.through;i++) used.add(i);
  }
  for (const pair of output.pairs??[]) {
    for (let i=pair.first.cue;i<=pair.second.cue;i++) used.add(i);
  }
  for (const graphic of output.graphics??[]) {
    for (let i=graphic.cue;i<=graphic.through && i<input.cues.length;i++) used.add(i);
  }
  const wantsGif=/гиф|gif/u.test(request);
  const wantsPhoto=/фот[ок]|картин/u.test(request);
  const anchor=mode==='explicit' && /(?:на (?:слов[еа]х?|фразе|реплике)|когда (?:я )?(?:скажу|говорю|произнесу))\s*[«"“„']([^»"”“']{1,100})[»"”“']/u.exec(request);
  if (anchor) {
    output.pictures=[];
    const position=quotedPosition(input,anchor[1]);
    if (!position || used.has(position.cue) || !/интернет|из сети|в сети|онлайн|стоков|commons|викимеди/u.test(request)) return;
    const hint=request.replace(anchor[0],' ');
    const subject=publicSubjectsFor({cues:[hint]}).find(s=>
      s.endsWith(' GIF')===wantsGif && matchesPublicSubject(s,hint));
    if (!subject) return;
    const {cue,wordIndex}=position;
    const image=await Promise.resolve().then(()=>find(subject,hint,{search:true})).catch(()=>undefined);
    if (image) output.pictures.push({cue,wordIndex,...image});
    return;
  }
  const generic=mode!=='explicit' || genericRequest(request);
  const topics=subjects.filter(s=>{
    if (wantsGif!==wantsPhoto && s.endsWith(' GIF')!==wantsGif) return false;
    return generic || matchesPublicSubject(s,request);
  });
  const jobs=[];
  // «Отклик» can also mean response time, or a reaction to a post.
  const hiring=/ваканси|(?:поиск|ищу|найти|искал[аи]?) (?:нов[а-я]+ )?работ|резюме|рекрутер|собеседовани|отправ[а-я]* (?:[а-я\d]+ ){0,3}отклик|job applications/iu.test(input.cues.join(' '));
  const queue=(subject,cue)=>{
    if (input.engine===2 && used.has(cue)) return;
    if (mode==='auto' && input.cutPlan && input.clock?.[cue]?.[0]<2300) return;
    if (!topics.includes(subject) || seen.has(subject) || subject==='job applications' && !hiring) return;
    const text=subjectPhrase(subject,cue,input,used);
    if (!text) return;
    // The client maps this word index to the ASR onset after all cuts.
    // Keep only offsets, never send the phrase or its location to Commons.
    const words=text.match(/\S+/gu)??[];
    let wordIndex=0;
    const inCue=input.cues[cue].trim().split(/\s+/u).length;
    const prefix=words.slice(0,96).findIndex((_,i)=>matchesPublicSubject(subject,words.slice(0,i+1).join(' ')));
    if (prefix>=0) for (let i=Math.min(inCue-1,prefix);i>0;i--) {
      if (matchesPublicSubject(subject,words.slice(i,prefix+1).join(' '))) { wordIndex=i; break; }
    }
    seen.add(subject); used.add(cue);
    jobs.push(Promise.resolve().then(()=>find(subject,text,{search:true})).then(image=>image && {cue,...(wordIndex ? {wordIndex} : {}),...image}).catch(()=>undefined));
  };
  for (const row of Array.isArray(rows) ? rows.slice(0,8) : []) {
    queue(row?.subject,row?.cue);
    if (jobs.length===2) break;
  }
  if (mode==='explicit' && !jobs.length) {
    // One conservative backup when the model omitted a requested picture.
    // A deliberate [] in automatic mode always remains an empty selection.
    const {clock,cues}=input;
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

// The model can refer to speech, never to arbitrary source timestamps, files,
// URLs or executable filters. Re-check the transcript and actual cut in the UI.
export function readCutPlan(input,data) {
  const {clock,cues}=input;
  const valid=i=>Number.isInteger(i) && !!cues[i]?.trim();
  const output={};
  if (!input.cutPlan || !clock) return output;
  if (input.allowRetakes && Array.isArray(data.retakes)) {
    output.retakes=data.retakes.slice(0,40).flatMap(row=>{
      const {cue,through,repeat}=row??{};
      if (![cue,through,repeat].every(valid) || cue>through || repeat!==through+1 ||
          clock[through][1]-clock[cue][0]>6000) return [];
      return [{cue,through,repeat}];
    }).slice(0,12);
  }
  if (!input.director) return output;
  if (Array.isArray(data.camera)) {
    let end=-1;
    output.camera=data.camera.slice(0,100).flatMap(row=>{
      const {cue,through,move,zoom}=row??{};
      if (!valid(cue) || !valid(through) || through<cue || !['punch','push','release'].includes(move)
          || !Number.isInteger(zoom) || zoom<3 || zoom>20) return [];
      const start=clock[cue][0], finish=clock[through][1];
      if (finish-start<500 || finish-start>8000) return [];
      return [{cue,through,move,zoom}];
    }).sort((a,b)=>a.cue-b.cue).filter(b=>{
      if (clock[b.cue][0]<end) return false;
      end=clock[b.through][1];
      return true;
    }).slice(0,50);
  }
  if (Array.isArray(data.pairs)) {
    function label(value) {
      const {cue,text}=value??{};
      if (!valid(cue) || typeof text!=='string' || text.length>22 || /[^\p{L}\p{M}\d .?!«»’,“”'‑–—%₽$€+−-]/u.test(text)) return;
      const parts=normalize(text);
      if (!parts.length || parts.length>4) return;
      const spoken=normalize(cues.slice(cue,cue+4).join(' '));
      if (normalize(cues[cue]).some((_,i)=>parts.every((t,k)=>spoken[i+k]===t))) return {cue,text};
    }
    output.pairs=data.pairs.slice(0,16).flatMap(row=>{
      const {kind,zone}=row??{};
      if (!['contrast','progression'].includes(kind) || !['top','lower'].includes(zone)) return [];
      const first=label(row.first),second=label(row.second);
      if (!first || !second || second.cue<first.cue || clock[second.cue][0]-clock[first.cue][1]>6000) return [];
      return [{kind,first,second,zone}];
    }).slice(0,4);
  }
  return output;
}

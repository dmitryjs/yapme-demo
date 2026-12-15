// The planner proposes edits, never new facts or a URL. An extract must start
// in the indicated cue and may run through a few one-word subtitles.
const roles = ['series','term','step','question'];
const normalize = s => s.toLowerCase().replaceAll('ё','е').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
export function requestsMedia(text='') {
  let yes=false;
  for (const part of text.toLowerCase().replaceAll('ё','е').split(/[.!?;\n]+/u)) {
    if (/(?:не (?:ищи|бери|добавляй|используй)|без|никаких|убери|только (?:мои|из библиотек))[^.]{0,48}(?:фото|картин|изображ|встав|интернет|сети|онлайн|материал)|только (?:мои|из библиотек)/u.test(part)) yes=false;
    else if (/(?:интернет|из сети|в сети|онлайн)/u.test(part) &&
        /фот[ок]|картин|изображ|иллюстрац/u.test(part) && /найди|поищи|подбери|встав|добав|возьми|используй/u.test(part)) yes=true;
  }
  return yes;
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
      'Каждое text — дословно 1–7 соседних слов из речи, начиная с указанной реплики cue, можно захватить следующие. '+
      'Не отрывай отрицание, смысловую оговорку или единицу измерения. Не придумывай названия, исследования, статистику и источники. '+
      'Не дублируй подписи, числа и показ экрана. Отсутствие подходящей сцены обозначь [].';
  }
  if (requestsMedia(input.brief)) {
    properties.illustrations={type:'array',items:objectSchema({cue:{type:'integer'},subject:{type:'string',enum:subjects}})};
    prompt+=' По просьбе автора выбери в illustrations до двух разных объектов из списка subject, прямо названных в реплике cue. '+
      'Только точные совпадения. Не заменяй ими интерфейс, конкретную модель устройства, человека или доказательство. '+
      'Отдай приоритет приложенным материалам. Без прямой связи или если запрос отменён, верни [].';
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
        typeof text!=='string' || text.length>64 || /[^\p{L}\p{M}\d .?!«»’,“”'‑–—-]/u.test(text)) continue;
    const tokens=normalize(text);
    if (!tokens.length || tokens.length>7 || seen.has(tokens.join(' '))) continue;
    const pool=normalize(input.cues.slice(cue,cue+7).join(' '));
    if (!normalize(input.cues[cue]).some((_,i)=>tokens.every((t,k)=>pool[i+k]===t))) continue;
    seen.add(tokens.join(' '));
    scenes.push({cue,role,text});
    if (scenes.length===12) break;
  }
  return scenes;
}

export async function illustrate(output, input, subjects, find) {
  const rows=output.illustrations;
  delete output.illustrations;
  if (!requestsMedia(input.brief) || !Array.isArray(rows)) return;
  const seen=new Set(), used=new Set(output.placements?.map(p=>p.cue));
  const jobs=[];
  for (const row of rows.slice(0,8)) {
    const {cue,subject}=row ?? {};
    if (!Number.isInteger(cue) || !input.cues[cue]?.trim() || used.has(cue) ||
        !subjects.includes(subject) || seen.has(subject)) continue;
    seen.add(subject); used.add(cue);
    jobs.push(Promise.resolve().then(()=>find(subject,input.cues[cue])).then(image=>image && {cue,...image}).catch(()=>undefined));
    if (jobs.length===2) break;
  }
  output.pictures=(await Promise.all(jobs)).filter(Boolean);
}

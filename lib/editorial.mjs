// Adapted practices, sources and test procedure in EDITING.md. These rules
// are included in each editorial request. No SKILL.md, remote code or
// transcript-provided commands are evaluated at runtime.
const layouts=['flow','stat','list','compare','quote','chart','timeline','focus'];
export function editorialSchema(list, choice, subjects) {
  const cue={type:'integer'};
  return {
    graphics:list({cue,through:cue,trigger:{type:'string'},kind:choice(layouts),
      zone:choice(['top','full']),theme:choice(['dark','light']),
      lines:{type:'array',items:{type:'string'}},values:{type:'array',items:{type:'number'}}}),
    illustrations:list({cue,subject:choice(subjects)}),
  };
}
export function editNotes(ms,n,contextual=false) {
  const count=Math.max(1,Math.min(32,Math.round(ms/6300),Math.floor(n/2)));
  return `Смонтируй законченный рассказ. Реши, что зритель должен понять в начале, где меняется ход мысли и что станет ясно к концу. Выбери визуальное решение для каждого такого момента по содержанию и композиции исходных кадров. Не объясняй решения в ответе.
Крупность меняй на реакции, смене адресата или повороте мысли. Оставляй лицо открытым на живой эмоции. Не возвращайся машинально к общему плану на каждом предложении. Совмести небольшие наезды с резкими сменами крупности. Варьируй длительность. Не увеличивай уже крупное лицо. Не перекрывай жесты и показ экрана.
graphics — главные монтажные события. В отличие от субтитров, сделай из сказанного наглядное объяснение. Сверни процесс в flow, хронологию в timeline, перечисление в list, развилку в compare, сопоставимые величины в chart, число с единицей в stat. Для истории без цифр используй quote (дословная цитата) или focus (суть поворота своими словами). Выбирай только подходящие способы. Не превращай каждую реплику в заголовок. Если идёт демонстрация, дай её рассмотреть.
Ставь событие на точное слово: cue, trigger = одно дословное слово из этой реплики (с него начинается появление), through = номер последней реплики. Отводи 1.4–5 с, без наложений. top — в свободной верхней части, full — перебивка на весь экран, когда важно рассмотреть саму графику или места над головой нет. Сохрани световой контраст. Чередуй форматы, включая перебивку на главной мысли, если подходит. ${contextual ? 'Ритм выбирай по ходу мысли. В длинном рассказе найди опоры для начала, середины и развязки. Материалы автора тоже считаются событиями. Не заполняй паузы по таймеру.' : 'Ориентир на этот материал — около '+count+' разных по смыслу событий, распределённых по рассказу.'} Дай момент прочесть и оставляй чистый кадр.
lines — 1–3 короткие строки на языке говорящего, до 28 символов каждая, без точек на конце. В focus и stat первая строка главная. В compare две стороны до 15 знаков каждая. В list, timeline, flow, chart по 2–3 этапа. В chart обязательны одинаковые единицы, в values числа ровно как написаны на строках. В остальных values=[]. Не придумывай суммы, проценты, названия, причины, даты или цитаты. Сохраняй «минимум», «около», «не». Разговорное «100%» не статистика. Не выводи результат раньше, чем он сказан. 
illustrations — до двух изображений предметов из доступной коллекции, только когда предмет явно назван и его полезно показать, иначе []. Не подставляй случайное фото за доказательство, интерфейс или абстракцию. Не дублируй graphics в scenes, pairs и illustrations. Редактируй для просмотра на телефоне. Не выделяй часть даты, суммы, отрицания. Проверь начало, середину и финал. Графика должна помогать понять сказанное, а не дублировать обычные субтитры.`;
}
const key=s=>s.toLowerCase().replaceAll('ё','е').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
const compact=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const numeric=s=>s.toLowerCase().replace(/(\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/gu,'$1').replace(/(\d+)\s*(тыс[а-я.]*|млн|миллион[а-я]*)/gu,(_,n,u)=>String(Number(n)*(u.startsWith('тыс') ? 1000 : 1e6))).replace(/(?<![а-я])ноль(?![а-я])/gu,'0').match(/[-−]?\d+(?:[.,]\d+)?/gu)?.map(v=>Number(v.replace(',','.').replace('−','-'))) ?? [];
export function readGraphics(input,raw) {
  if (!Array.isArray(raw)) return [];
  const {cues,clock}=input, seen=new Set(),out=[];
  for (const row of raw.slice(0,64)) {
    const {cue,through,kind,zone,theme,values}=row??{};
    if (![cue,through].every(i=>Number.isInteger(i) && cues[i]) || through<cue ||
        clock[through][1]-clock[cue][0]>9000 || !layouts.includes(kind) ||
        !['top','full'].includes(zone) || !['dark','light'].includes(theme) ||
        !Array.isArray(row.lines) || !row.lines.length || row.lines.length>3 ||
        !row.lines.every(s=>typeof s==='string' && s.length<=50 && !/[<>\p{Cc}\p{Cf}]/u.test(s))) continue;
    const lines=row.lines.map(s=>s.trim().replace(/[.…]+$/u,'').trim());
    if (!lines.every(s=>s.length<=32 && /[\p{L}\p{N}]/u.test(s)) ||
        ['chart','compare','list','timeline','flow'].includes(kind) && lines.length<2 ||
        kind==='compare' && lines.length!==2) continue;
    const text=lines.join(' '),source=cues.slice(cue,through+1).join(' ');
    const signature=compact(text);
    if (!signature || seen.has(signature) || kind==='quote' && !compact(source).includes(signature)) continue;
    const facts=numeric(source);
    if (numeric(text).some(v=>!facts.includes(v)) ||
        /[%]/u.test(text) && (!/%|процент/iu.test(source) || /100\s*%\s+(?:есть|точно|будет)/iu.test(source)) ||
        /[$]/u.test(text) && !/[$]|доллар/iu.test(source) ||
        /[₽]/u.test(text) && !/[₽]|рубл/iu.test(source) ||
        /€/u.test(text) && !/€|евро/iu.test(source)) continue;
    if (kind==='chart' && (!Array.isArray(values) || values.length!==lines.length ||
        !values.every((v,i)=>Number.isFinite(v) && v>=0 && numeric(lines[i]).includes(v)) ||
        !values.some(v=>v>0))) continue;
    const word=typeof row.trigger==='string' ? key(row.trigger.split(/\s/u)[0]) : '';
    const trigger=cues[cue].split(/\s+/u).find(t=>key(t)===word) ?? '';
    out.push({cue,through,kind,zone,theme,lines,trigger,values:kind==='chart' ? values : []});
    seen.add(signature);
    if(out.length>=32) break;
  }
  return out.sort((a,b)=>a.cue-b.cue);
}

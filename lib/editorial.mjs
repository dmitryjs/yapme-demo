import {soundFor} from './assembly.mjs';
export {pressDirection,storyDirection} from "./typography.mjs";
import {typography,montage} from "./typography.mjs";
// Adapted practices, sources and test procedure in EDITING.md. These rules
// are included in each editorial request. No SKILL.md, remote code or
// transcript-provided commands are evaluated at runtime.
const zones=['top','full','split','inset'];
const layouts=['flow','stat','list','compare','quote','chart','timeline','focus'];
// The model selects a meaningful action. Only built-in vector renderers run.
// All labels, timestamps, amounts and quotes still use the normal validators.
export const storyProps=['applications','timeline','message','store','slices','search','growth','calendar','files','idea','people','audio','palette'];
export function editorialSchema(list, choice, subjects, treatment={}, story=false) {
  const cue={type:'integer'};
  return {
    graphics:list({cue,through:cue,trigger:{type:'string'},kind:choice(layouts),
      ...treatment,...(story ? {prop:choice(['none',...storyProps])} : {}),zone:choice(zones),theme:choice(['dark','light']),
      lines:{type:'array',items:{type:'string'}},values:{type:'array',items:{type:'number'}}}),
    illustrations:list({cue,subject:choice(subjects)}),
  };
}
export function editNotes(ms,n,contextual=false,art=false,story=false) {
  const count=Math.max(1,Math.min(32,Math.round(ms/6300),Math.floor(n/2)));
  const direction=story ?
    'Оцени, какие эпизоды выигрывают от самостоятельной картинки. На этом материале ориентир до '+count+' визуальных акцентов по содержанию, реже для спокойной истории. Зумы, субтитры и чисто текстовые заголовки не засчитывай. Свяжи близкие реплики одной сценой. Сначала спроектируй наглядное доказательство и поворот мысли. Проверь каждую главу, включая середину и финал. Не расставляй вставки через равный интервал.' :
    art && ms>=30000 ? 'Просмотри рассказ целиком. Ориентир для отбора — около '+count+' опорных моментов, включая материалы и смену плана. Не расставляй их по таймеру. Не оставляй целую главу без решения, если есть что показать.' : contextual ? 'Ритм выбирай по ходу мысли. В длинном рассказе найди опоры для начала, середины и развязки. Материалы автора тоже считаются событиями. Не заполняй паузы по таймеру.' : 'Ориентир на этот материал — около '+count+' разных по смыслу событий, распределённых по рассказу.';
  return `${typography}\n${montage}\nСмонтируй законченный рассказ. Реши, что зритель должен понять в начале, где меняется ход мысли и что станет ясно к концу. Выбери визуальное решение для каждого такого момента по содержанию и композиции исходных кадров. Не объясняй решения в ответе.
Крупность меняй на реакции, смене адресата или повороте мысли. Оставляй лицо открытым на живой эмоции. Не возвращайся машинально к общему плану на каждом предложении. Мягкий наезд может удержать внимание, резкая смена плана — подчеркнуть поворот. Если важна непрерывность действия, сохрани крупность. Не увеличивай уже крупное лицо. Не перекрывай жесты и показ экрана.
graphics — варианты наглядного объяснения. Для процесса доступен flow, для хронологии timeline, перечисления list, развилки compare, сопоставимых величин chart, числа с единицей stat. Возможны quote (дословная цитата) и focus (суть поворота своими словами). Выбирай только подходящие способы. Не превращай каждую реплику в заголовок. Если идёт демонстрация, дай её рассмотреть.
Ставь событие на точное слово: cue, trigger = одно дословное слово из этой реплики (с него начинается появление), through = номер последней реплики. Отводи 1.4–5 с, без наложений. top — в свободной верхней части, full — перебивка на весь экран, когда важно рассмотреть саму графику или места над головой нет. Сохрани световой контраст. Смена формата уместна, когда меняется задача кадра. ${direction} Дай момент прочесть и оставляй чистый кадр.
lines — 1–3 короткие строки на языке говорящего, до 28 символов каждая, без точек на конце. В focus и stat первая строка главная. В compare две стороны до 15 знаков каждая. В list, timeline, flow, chart по 2–3 этапа. В chart обязательны одинаковые единицы, в values числа ровно как написаны на строках. В остальных values=[]. Не придумывай суммы, проценты, названия, причины, даты или цитаты. Сохраняй «минимум», «около», «не». Разговорное «100%» не статистика. Не выводи результат раньше, чем он сказан. 
illustrations — до двух изображений предметов из доступной коллекции, только когда предмет явно назван и его полезно показать, иначе []. Не подставляй случайное фото за доказательство, интерфейс или абстракцию. Не дублируй graphics в scenes, pairs и illustrations. Редактируй для просмотра на телефоне. Не выделяй часть даты, суммы, отрицания. Проверь начало, середину и финал. Графика должна помогать понять сказанное, а не дублировать обычные субтитры.`;
}
const key=s=>s.toLowerCase().replaceAll('ё','е').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
const compact=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Spoken numbers often come as words from ASR and as figures from the
// director. Parse a complete quantity once. "Двадцать пять тысяч" must not
// authorize an unrelated graphic for either 20 or 5,000.
const small=new Map('ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать'.split(' ').map((s,i)=>[s,i]));
for (const [k,v] of [['нуль',0],['одна',1],['одну',1],['одно',1],['две',2]]) small.set(k,v);
const tens='двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто'.split(' ');
const hundreds='сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот'.split(' ');
const currency=t=>/^(?:доллар(?:а|ов)?|[$])$/u.test(t) ? '$' :
  /^(?:рубл(?:ь|я|ей)|руб|₽)$/u.test(t) ? '₽' : /^(?:евро|€)$/u.test(t) ? '€' :
  /^(?:процент(?:а|ов)?|%)$/u.test(t) ? '%' : '';
function quantities(text,next='') {
  const tokens=text.toLowerCase().replaceAll('ё','е')
    .replace(/(\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/gu,'$1')
    .replace(/\b(\d+)\s*тыс\./gu,'$1 тыс')
    .match(/\d+(?:[.,]\d+)?|\p{L}+|[$₽€%+−.,;:!?…-]/gu) ?? [];
  const out=[];
  for (let i=0;i<tokens.length;) {
    const start=i;
    let n=0;
    if (/^\d/u.test(tokens[i])) n=Number(tokens[i++].replace(',','.'));
    else {
      const h=hundreds.indexOf(tokens[i]);
      if (h>=0) { n=(h+1)*100; i++; }
      const d=tens.indexOf(tokens[i]);
      if (d>=0) { n+=(d+2)*10; i++; }
      const u=small.get(tokens[i]);
      if (u!==undefined && (!n || u>0 && (d<0 || u<10))) { n+=u; i++; }
      if (i===start) { i++; continue; }
    }
    const scale=tokens[i];
    if (/^(?:тыс|тысяч[аиу]?)$/u.test(scale)) { n*=1000; i++; }
    else if (/^(?:млн|миллион(?:а|ов)?)$/u.test(scale)) { n*=1e6; i++; }
    const suffix=currency(tokens[i]);
    if (suffix) i++;
    const prefix=currency(tokens[start-1]);
    let unit=suffix || prefix;
    const before=start-Number(!!prefix);
    const negative=/^(?:минус|−|-)$/u.test(tokens[before-1]);
    const negated=/^(?:не|ни|без)$/u.test(tokens[before-1-Number(negative)]);
    const prior=out.at(-1);
    // Only an immediate, standalone zero inherits a preceding currency.
    // "Теперь ноль клиентов", "не ноль" and a change of unit cannot.
    if (!n && !unit && !negated && prior?.unit && prior.value>0 && !prior.negated &&
        /^(?:[.,;:!?…] )?(?:(?:а|но) )?(?:теперь|сейчас|сегодня|стало|осталось)(?: [−-])?$/u.test(tokens.slice(prior.end,start).join(' ')) &&
        (i===tokens.length ? !next : /^[.!?…]$/u.test(tokens[i]))) unit=prior.unit;
    const beforeValue=tokens[before-1-Number(negative)];
    const bound=/^(?:около|примерно|минимум|максимум|свыше|более|меньше|почти|менее|от|до)$/u.test(beforeValue) ? beforeValue : '';
    out.push({value:negative ? -n : n,unit,negated,end:i,bound});
  }
  return out;
}
export function readGraphics(input,raw) {
  if (!Array.isArray(raw)) return [];
  const {cues,clock}=input, seen=new Set(),out=[];
  for (const row of raw.slice(0,64)) {
    const {cue,through,kind,zone,theme,values}=row??{};
    if (![cue,through].every(i=>Number.isInteger(i) && cues[i]) || through<cue ||
        clock[through][1]-clock[cue][0]>9000 || !layouts.includes(kind) ||
        !zones.includes(zone) || !['dark','light'].includes(theme) ||
        !Array.isArray(row.lines) || !row.lines.length || row.lines.length>3 ||
        !row.lines.every(s=>typeof s==='string' && s.length<=50 && !/[<>\p{Cc}\p{Cf}]/u.test(s))) continue;
    const lines=row.lines.map(s=>s.trim().replace(/[.…]+$/u,'').trim());
    if (!lines.every(s=>s.length<=32 && /[\p{L}\p{N}]/u.test(s)) ||
        ['chart','compare','list','timeline','flow'].includes(kind) && lines.length<2 ||
        kind==='compare' && lines.length!==2) continue;
    const text=lines.join(' '),source=cues.slice(cue,through+1).join(' ');
    const signature=compact(text);
    if (!signature || seen.has(signature)) continue;
    if (kind==='quote') {
      // Match whole words. «Получилось» cannot quote «не получилось».
      const transcript=' '+compact(source)+' ', phrase=' '+signature+' ';
      const start=transcript.indexOf(phrase);
      if (start<0) continue;
      const before=compact((cues[cue-1]??'')+' '+transcript.slice(0,start));
      if (/(?:^| )(?:не|ни|без)$/u.test(before)) continue;
    }
    const facts=quantities(source,cues[through+1]);
    const claims=lines.flatMap(line=>quantities(line));
    if (claims.some(c=>!facts.some(f=>f.value===c.value && c.negated===f.negated && (!c.unit || c.unit===f.unit))) ||
        /[%]/u.test(text) && (!/%|процент/iu.test(source) || /100\s*%\s+(?:есть|точно|будет)/iu.test(source)) ||
        /[$]/u.test(text) && !/[$]|доллар/iu.test(source) ||
        /[₽]/u.test(text) && !/[₽]|рубл/iu.test(source) ||
        /€/u.test(text) && !/€|евро/iu.test(source)) continue;
    if(input.engine===2) {
      // Preserve qualifiers (including the difference between a ceiling and
      // an exact result). Never graph euros against rubles or time against %.
      if (claims.some(c=>!facts.some(f=>f.value===c.value && f.unit===c.unit &&
          f.negated===c.negated && f.bound===c.bound))) continue;
      if (kind==='chart' && (new Set(claims.map(c=>c.unit)).size>1 ||
          claims.some(c=>c.negated || c.bound) || claims.length!==lines.length)) continue;
      if (/(?:^|\s)(?:не|ни|без)\s/iu.test(source) && !/(?:^|\s)(?:не|ни|без)\s/iu.test(text) &&
          lines.some(line=>(' '+compact(source)+' ').includes(' не '+compact(line)+' '))) continue;
    }
    if (kind==='chart' && (!Array.isArray(values) || values.length!==lines.length ||
        !values.every((v,i)=>Number.isFinite(v) && v>=0 && quantities(lines[i]).some(q=>q.value===v)) ||
        !values.some(v=>v>0))) continue;
    const word=typeof row.trigger==='string' ? key(row.trigger.split(/\s/u)[0]) : '';
    const trigger=cues[cue].split(/\s+/u).find(t=>key(t)===word) ?? '';
    if (input.engine===2 && !trigger) continue;
    const item={cue,through,kind,zone,theme,lines,trigger,values:kind==='chart' ? values : []};
    if (input.artDirection===1 && zone==='top' && ['focus','quote'].includes(kind) &&
        ['auto','plain','cover','strip','mark','note','paper'].includes(row.treatment) &&
        (row.treatment!=='paper' || kind==='quote')) item.treatment=row.treatment;
    if (input.storyVersion===1 && input.sceneVersion===2 && storyProps.includes(row.prop))
      item.prop=row.prop;
    if (input.engine===2) item.sound=soundFor(row.sound);
    out.push(item);
    seen.add(signature);
    if(out.length>=32) break;
  }
  return out.sort((a,b)=>a.cue-b.cue);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { directorPrompt, illustrate, readScenes, requestsMedia } from '../lib/director.mjs';
import { findPublicImage, publicImageSubjects } from '../lib/public-media.mjs';

const auto={autoMedia:true,style:'clean'};
const explicit='Подбери фото из интернета';
test('Only new chat clients or an explicit request enable media, latest refusal wins',()=>{
  assert.ok(requestsMedia('',auto));
  assert.ok(requestsMedia('Смонтируй на свой вкус',auto));
  assert.ok(requestsMedia(explicit));
  assert.ok(!requestsMedia('Смонтируй на свой вкус'));
  assert.ok(!requestsMedia('',{...auto,style:'minimal'}));
  assert.ok(!requestsMedia(explicit,{autoMedia:false}));
  for (const phrase of ['Только мои материалы','Только загруженные фото','Без вставок','Не используй фотографии',
    'Минималистичный монтаж','Только субтитры и склейки','Не ищи в интернете','Без внешних медиа',
    'Никаких иллюстраций','Фото из сети не нужны','Без фото из интернета']) {
    assert.equal(requestsMedia(explicit+'.\n'+phrase,auto),false,phrase);
    assert.equal(requestsMedia(phrase+'.\n'+explicit,auto),true,phrase);
  }
  const fields={};
  directorPrompt({...auto,director:true},fields,p=>({properties:p}),publicImageSubjects);
  assert.deepEqual(fields.illustrations.items.properties.subject.enum,publicImageSubjects);
  assert.ok(fields.scenes.items.properties.role.enum.includes('fact'));
  assert.ok(fields.scenes.items.properties.role.enum.includes('list'));
});

test('Numbers retain qualifiers, context and signs. One-word cues can build a list',()=>{
  const cues=['У меня','74','отклика','Портфолио','Резюме','Собеседование','6 декабря','минус 20 процентов',
    '2026 год','1200 рублей','Не','80 заявок','в 2026','мне 75 лет','6','декабря',
    'семьдесят','четыре отклика','восьми лет'];
  const keep=[{role:'fact',cue:1,text:'74 отклика'},
    ...[3,4,5].map(cue=>({role:'list',cue,text:cues[cue]})),
    {role:'fact',cue:9,text:'1200 рублей'},{role:'fact',cue:13,text:'75 лет'},
    {role:'fact',cue:16,text:'семьдесят четыре отклика'},{role:'fact',cue:18,text:'восьми лет'}];
  const reject=[[1,'74'],[0,'74 отклика'],[6,'6 декабря'],[7,'20 процентов'],[8,'2026 год'],
    [9,'+1200 рублей'],[11,'80 заявок'],[12,'в 2026'],[14,'6 декабря']];
  const rows=[...reject.map(([cue,text])=>({role:'fact',cue,text})),...keep];
  assert.deepEqual(readScenes({director:true,cues},rows),keep);
});

test('Personal uploads and text take priority. Stock is grounded to adjacent words',async()=>{
  const cues=['Ищу','работу','мой ноутбук','смартфон','собеседование','резюме','вот моё портфолио'];
  const clock=cues.map((_,i)=>[i*2500,i*2500+2300]);
  const output={placements:[{asset:0,cue:2}],scenes:[{cue:3}],illustrations:[
    {cue:2,subject:'laptop'},{cue:3,subject:'smartphone'},{cue:6,subject:'design portfolio'},
    {cue:0,subject:'job search'},{cue:4,subject:'job interview'},{cue:5,subject:'resume writing'}]};
  const find=async(subject,text,options)=>{
    assert.equal(options.search,true);
    return {subject,text};
  };
  await illustrate(output,{...auto,cues,clock},publicImageSubjects,find);
  assert.deepEqual(output.pictures,[{cue:0,subject:'job search',text:'Ищу работу'},
    {cue:4,subject:'job interview',text:'собеседование'}]);
  assert.ok(!Object.hasOwn(output,'illustrations'));
  const missed={illustrations:[{cue:0,subject:'job search'}]};
  clock[0][1]=100;
  await illustrate(missed,{...auto,cues,clock},publicImageSubjects,find);
  assert.equal(missed.pictures,undefined);
  const asked={illustrations:[]};
  await illustrate(asked,{...auto,cues,brief:explicit+' про собеседование'},publicImageSubjects,find);
  assert.equal(asked.pictures[0].cue,4);
});

test('A generic explicit request can recover one on-topic photo without overriding other instructions',async()=>{
  const calls=[];
  const find=async(subject,text)=>{calls.push(subject);return {subject,text};};
  async function run(brief,cues,extra={}) {
    const output={illustrations:[],...extra};
    const clock=cues.map((_,i)=>[i*1200,i*1200+1000]);
    await illustrate(output,{...auto,cues,brief,clock},publicImageSubjects,find);
    return output.pictures;
  }
  const ask='Подбери к ролику картинки';
  const cues=['Самостоятельный поиск','работы и отклики','Я прошёл собеседование'];
  assert.deepEqual((await run(ask,cues)).map(p=>p.subject),['job search']);
  const applied=['Отправил 74 отклика','Вакансии были интересные'];
  assert.deepEqual((await run(ask,applied)).map(p=>p.subject),['job applications']);
  const occupied={placements:[{asset:0,cue:0}]};
  assert.deepEqual((await run(ask,cues,occupied)).map(p=>p.subject),['job interview']);
  assert.deepEqual(await run(ask,['Время отклика монитора']),[]);
  assert.deepEqual(await run(ask,['Зрители прислали теплые отклики']),[]);
  assert.deepEqual(await run('Найди фото кота из интернета',cues),[]);
  assert.deepEqual(await run(ask,['Вот моё портфолио']),[]);
  assert.deepEqual(await run(ask,applied,occupied),[]);
  assert.equal(await run('Только мои материалы. '+ask,cues),undefined);
  assert.equal(await run('На твой вкус',cues),undefined);
  assert.deepEqual(calls,['job search','job applications','job interview']);
});

const name='Stylish meeting room (Unsplash).jpg';
const file=name.replaceAll(' ','_');
const path='https://thumb.wikimedia.org/wikipedia/commons/thumb/2/21/'+file+'/500px-'+file;
const page=()=>({pageid:61803903,ns:6,title:'File:'+name,imagerepository:'local',
  imageinfo:[{thumburl:path+'?remove=1',mime:'image/jpeg',thumbwidth:500,
    extmetadata:{Restrictions:{value:''},LicenseShortName:{value:'CC0'},
      LicenseUrl:{value:'https://creativecommons.org/publicdomain/zero/1.0/'}}}]});
const jpeg=()=>new Response(Buffer.from([255,216,255,219,0,1,255,217]),{headers:{'Content-Type':'image/jpeg'}});
test('Commons receives an allowlisted search theme, never any user text',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push(url);
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    return url===path ? jpeg() : Response.json({query:{pages:[page()]}});
  });
  const state={illustrations:[{subject:'job interview',cue:0}]};
  await illustrate(state,{...auto,cues:['Собеседование в PRIVATE'],brief:'PRIVATE'},publicImageSubjects,findPublicImage);
  assert.equal(state.pictures?.[0]?.credit,'Wikimedia Commons · CC0');
  assert.equal(calls.length,2);
  const params=new URL(calls[0]).searchParams;
  assert.equal(params.get('generator'),'search');
  assert.equal(params.get('gsrsearch'),'intitle:meeting incategory:Images_from_Unsplash');
  assert.equal(calls[1],path);
  assert.doesNotMatch(decodeURIComponent(calls.join()),/PRIVATE|Собеседование|remove=1/);
});

test('Invalid subject, search outages, unknown rights or untrusted URLs cannot introduce an external image',async t=>{
  const calls=[];
  let current;
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    const params=new URL(url).searchParams;
    if (params.get('pageids')==='58798558') return Response.json({query:{pages:[]}});
    return Response.json(current);
  });
  assert.equal(await findPublicImage('example.com','example.com',{search:true}),undefined);
  assert.equal(calls.length,0);
  for (const change of [p=>p.title='File:Random.jpg',p=>p.ns=2,
    (_,i)=>i.extmetadata.LicenseShortName.value='CC BY',
    (_,i)=>i.extmetadata.Restrictions.value='personality',
    (_,i)=>i.thumburl=path.replace('thumb.wikimedia.org','example.com'),
    (_,i)=>i.thumburl=path.replace('thumb/','thumb/../'),
    (_,i)=>i.thumburl=path.replace('500px-','500px-X'),
    (_,i)=>i.mime='image/gif',null]) {
    const p=page();
    change?.(p,p.imageinfo[0]);
    current=change ? {query:{pages:[p]}} : {error:{code:'cirrussearch-too-busy-error'}};
    calls.length=0;
    assert.equal(await findPublicImage('job interview','собеседование',{search:true}),undefined);
    assert.equal(calls.length,2);
    assert.equal(new URL(calls[1]).searchParams.get('pageids'),'58798558');
  }
});

test('No literal stock for a team name, occupied comparison, or unsolicited opening shot',async()=>{
  const cues=['Мой ноутбук','мы купили','мою дизайн','команду сократили','смартфон','резюме'];
  const output={pairs:[{first:{cue:4},second:{cue:5}}],illustrations:[
    {cue:0,subject:'laptop'},{cue:2,subject:'design'},{cue:4,subject:'smartphone'}]};
  const calls=[];
  await illustrate(output,{...auto,cutPlan:true,cues,clock:cues.map((_,i)=>[i*2000,i*2000+1900])},
    publicImageSubjects,async subject=>{calls.push(subject);return {subject}});
  assert.deepEqual(calls,[]);
});

test('A requested GIF is not replaced by a photo, consumes a free cue and respects off switches',async()=>{
  const {publicSubjectsFor}=await import('../lib/public-media.mjs');
  const input={...auto,cues:['Собеседование','Напомню про таймер','И наш котик','Тут шестерёнки'],brief:'Найди в интернете гифку кота'};
  const choices=publicSubjectsFor(input);
  const run=async(brief,extra={})=>{
    const state={illustrations:[{cue:0,subject:'job interview'},{cue:2,subject:'cat'},{cue:1,subject:'clock GIF'}],...extra};
    await illustrate(state,{...input,brief},choices,async subject=>({subject}));
    return state.pictures;
  };
  assert.deepEqual(await run(input.brief),[{cue:2,subject:'cat GIF',wordIndex:2}]);
  assert.deepEqual(await run(input.brief,{graphics:[{cue:1,through:3}]}),[]);
  assert.equal(await run(input.brief+'. Без GIF'),undefined);
  assert.equal(await run(input.brief+'. Только мои материалы'),undefined);
  assert.deepEqual(await run('Найди в интернете GIF'),[{cue:1,subject:'clock GIF',wordIndex:2}]);
  assert.deepEqual(await run('Найди в интернете фото кота'),[{cue:2,subject:'cat',wordIndex:2}]);
});

test('First mention of the exact subject supplies the word onset after a caption split',async()=>{
  const {publicSubjectsFor}=await import('../lib/public-media.mjs');
  const input={...auto,cues:['Дальше видна красная','машина у перекрёстка']};
  const state={illustrations:[{cue:0,subject:'red car'}]};
  await illustrate(state,input,publicSubjectsFor(input),async subject=>({subject}));
  assert.deepEqual(state.pictures,[{cue:0,wordIndex:2,subject:'red car'}]);
});

test('An explicit external-media anchor can illustrate a metaphor without camera, transcript or briefing leakage',async()=>{
  const {publicSubjectsFor}=await import('../lib/public-media.mjs');
  const input={...auto,cues:['Сейчас говорю про выходные','и отдых','Вот котик'],clock:[[0,2400],[2450,3000],[4200,5000]]};
  const calls=[];
  const run=async(brief,extra={})=>{
    const state={illustrations:[{cue:2,subject:'cat'}],...extra};
    await illustrate(state,{...input,brief},publicSubjectsFor(input),async subject=>{calls.push(subject);return {subject}});
    return state.pictures;
  };
  const brief='Найди в интернете гифку кота на фразе «выходные и отдых»';
  assert.deepEqual(await run(brief),[{cue:0,subject:'cat GIF',wordIndex:3}]);
  assert.deepEqual(await run('На слове «про» найди в интернете фото красной машины'),[{cue:0,subject:'red car',wordIndex:2}]);
  assert.deepEqual(await run(brief,{placements:[{asset:0,cue:0}]}),[]);
  assert.deepEqual(await run(brief.replace('выходные','новости')),[]);
  assert.deepEqual(await run(brief.replace('в интернете','')),[]);
  assert.equal(await run(brief+'. Не используй внешние материалы'),undefined);
  assert.deepEqual(calls,['cat GIF','red car']);
});

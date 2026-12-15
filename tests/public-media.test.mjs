import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {findPublicImage, publicImageSubjects, matchesPublicSubject} from '../lib/public-media.mjs';

// Pin synthetic fixture bytes in memory instead of shipping a third-party photograph.
const bytes=Buffer.from([255,216,255,219,0,1,255,217]);
const source=readFileSync(new URL('../lib/public-media.mjs',import.meta.url),'utf8')
  .replace('EBMbLlLdNDXaw7jKZXgeoztBb2/IEp5NpBno8mcm820=',createHash('sha256').update(bytes).digest('base64'));
const fixture=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const path='https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Home-office-336377.jpg/500px-Home-office-336377.jpg';
function metadata() {
  return {
    pageid:97131977,title:'File:Home-office-336377.jpg',imagerepository:'local',
    imageinfo:[{mime:'image/jpeg',thumbwidth:500,thumburl:path+'?tracking=unnecessary',
      extmetadata:{
        LicenseShortName:{value:'CC0'}, LicenseUrl:{value:'https://creativecommons.org/publicdomain/zero/1.0/'},
        Restrictions:{value:''}, Copyrighted:{value:'True'},
      }}],
  };
}
function asImage(body=bytes) {
  return new Response(body,{headers:{'Content-Type':'image/jpeg'}});
}
const info=page=>Response.json({query:{pages:[page]}});

test('Use only reviewed public topics with a plausible mention in the local cue',async t=>{
  for (const key of publicImageSubjects) assert.ok(matchesPublicSubject(key,'Test '+key+'!'));
  assert.ok(matchesPublicSubject('smartphone','Снимаю на смартфоне'));
  assert.ok(matchesPublicSubject('home office','Перешёл на удалёнку'));
  assert.ok(matchesPublicSubject('source code','Пишу код'));
  assert.ok(matchesPublicSubject('Eiffel Tower','на Эйфелевой башне'));
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled');});
  for (const [subject,phrase] of [
    ['__proto__'],['constructor'],['https://example.test/'],['secret prompt'],[{}],[' laptop '],
    ['microphone','На сцену вышел директор'],['camera lens','Объективно это дорого'],
    ['office desk','Папка на рабочем столе'],['source code','Пришлите код из СМС'],
    ['design','Я работал дизайнером'],['coffee','Пошли в кофейню'],
  ]) assert.equal(await findPublicImage(subject,phrase),undefined);
  assert.equal(mock.mock.callCount(),0);
});

test('Commons receives a public ID and reviewed thumbnail path only. Changed bytes are dropped.', async t=>{
  const page=metadata(), calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push({url,options});
    return url===path ? asImage() : info(page);
  });
  assert.deepEqual(await fixture.findPublicImage('laptop','PRIVATE: купил ноутбук'),{
    src:'data:image/jpeg;base64,'+bytes.toString('base64'),
    credit:'Wikimedia Commons · CC0',url:'https://commons.wikimedia.org/wiki/File:Home-office-336377.jpg',
  });
  assert.equal(calls.length,2);
  assert.ok(calls[0].url.startsWith('https://commons.wikimedia.org/w/api.php?'));
  assert.equal(new URL(calls[0].url).searchParams.get('pageids'),'97131977');
  assert.equal(calls[1].url,path);
  assert.doesNotMatch(JSON.stringify(calls),/PRIVATE|tracking|ноутбук/u);
  for (const {options} of calls) {
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.equal(options.signal,calls[0].options.signal);
    assert.ok(options.signal instanceof AbortSignal);
  }
  assert.equal(await findPublicImage('laptop'),undefined);
  page.imageinfo[0].extmetadata={LicenseShortName:{value:'Public domain'},Copyrighted:{value:'False'},Restrictions:{value:''}};
  assert.equal((await fixture.findPublicImage('laptop')).credit,'Wikimedia Commons · Public domain');
});

test('No fallback to an unrelated, restricted or caller-controlled URL',async t=>{
  let page;
  const mock=t.mock.method(globalThis,'fetch',async()=>info(page));
  for (const change of [
    p=>p.pageid++,p=>p.title='File:Another.jpg',
    (_,i)=>i.mime='image/gif',(_,i)=>i.thumbwidth=6000,
    (_,i)=>delete i.extmetadata,(_,i)=>i.extmetadata.LicenseShortName.value='CC BY-SA 4.0',
    (_,i)=>i.extmetadata.LicenseUrl.value='https://creativecommons.org.example.invalid/',
    (_,i)=>i.extmetadata.Restrictions.value='personality',
    (_,i)=>i.extmetadata.LicenseShortName.value='Public domain',
    (_,i)=>i.thumburl=path.replace('thumb.wikimedia.org','example.invalid'),
    (_,i)=>i.thumburl=path.replace('https://','https://user:pass@'),
    (_,i)=>i.thumburl=path.replace('https://','http://'),
    (_,i)=>i.thumburl=path.replace('500px-','500px-X'),
    (_,i)=>i.thumburl=path.replace('/thumb/','/thumb/%2F..%2F'),
  ]) {
    page=metadata();
    change(page,page.imageinfo[0]);
    const before=mock.mock.callCount();
    assert.equal(await fixture.findPublicImage('laptop'),undefined);
    assert.equal(mock.mock.callCount(),before+1);
  }
});

test('Wrong MIME, HTTP errors, interrupted and oversized streams leave the frame clean',async t=>{
  let reply;
  t.mock.method(globalThis,'fetch',async url=>url===path ? reply() : info(metadata()));
  for (reply of [
    ()=>new Response(bytes,{headers:{'Content-Type':'text/html'}}),
    ()=>new Response(bytes,{status:403}),
    ()=>new Response(bytes,{headers:{'Content-Type':'image/jpeg','Content-Length':'9999999'}}),
    ()=>asImage(new ReadableStream({start(c){c.enqueue(Buffer.alloc(181*1024));c.close();}})),
    ()=>{throw Error('Timeout');},
  ]) assert.equal(await fixture.findPublicImage('laptop'),undefined);
});

test('Search is grounded in spoken nouns and local modifiers, excluding names and private inputs',async t=>{
  const {publicSubjectsFor}=await import('../lib/public-media.mjs');
  const input={cues:['Он сел в красную','машину около частного адреса PRIVATE','Недавно синяя сумка','А потом синяя машина'],brief:'чёрный кот'};
  const choices=publicSubjectsFor(input);
  assert.ok(choices.includes('red car') && choices.includes('blue car'));
  assert.ok(!choices.includes('cat') && !choices.includes('black cat'));
  assert.doesNotMatch(choices.join(' '),/PRIVATE|около|red suitcase|blue suitcase/);
  const p=metadata();
  const file='Red_car_(Unsplash).jpg';
  Object.assign(p,{ns:6,pageid:333333,title:'File:'+file.replaceAll('_',' ')});
  p.imageinfo[0].thumburl=path.replaceAll('Home-office-336377.jpg',file);
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url);
    return url===p.imageinfo[0].thumburl ? asImage() : info(p);
  });
  for (const [subject,line] of [
    ['blue car','красная машина'],['red car','красный свет и машина'],['blue car','синяя стиральная машина'],
    ['car','машина времени'],['library','Моя библиотека материалов'],['red cat GIF','красный кот'],
    ['PRIVATE car','PRIVATE car'],['great','great'],['https://example.test/','https://example.test/']
  ]) assert.equal(await findPublicImage(subject,line,{search:true}),undefined);
  assert.deepEqual(urls,[]);
  const result=await findPublicImage('red car',input.cues.join(' '),{search:true});
  assert.equal(result?.url,'https://commons.wikimedia.org/wiki/File:'+file);
  assert.equal(new URL(urls[0]).searchParams.get('gsrsearch'),'intitle:"red car" incategory:Images_from_Unsplash');
  assert.doesNotMatch(decodeURIComponent(urls.join(' ')),/PRIVATE|около|синяя/u);
});

test('Commons animations require both the pinned original and a current commercial-use grant',async t=>{
  const data=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAAKAAAALAAAAAABAAEAAAICRAEAIfkEAAoAAAAsAAAAAAEAAQAAAgJMAQA7','base64');
  const pinned=source.replace('4kdpyLaeluWrBxT7IWuwRyJII1fT+8GCwM8DijJAMdQ=',createHash('sha256').update(data).digest('base64'));
  const api=await import('data:text/javascript;base64,'+Buffer.from(pinned).toString('base64'));
  const page=metadata();
  const original='https://upload.wikimedia.org/wikipedia/commons/1/14/Gears_animation.gif';
  Object.assign(page,{pageid:186772,title:'File:Gears animation.gif',ns:6});
  const image=page.imageinfo[0];
  Object.assign(image,{url:original+'?drop=1',mime:'image/gif'});
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    return url===original ? new Response(data,{headers:{'Content-Type':'image/gif'}}) : info(page);
  });
  const get=()=>api.findPublicImage('gears GIF','Шестерёнки проекта PRIVATE',{search:true});
  assert.equal((await get())?.src,'data:image/gif;base64,'+data.toString('base64'));
  assert.equal(calls[1],original);
  assert.equal(await findPublicImage('gears GIF','Шестерёнки'),undefined);
  image.url=original.replace('upload.wikimedia.org','example.invalid');
  assert.equal(await get(),undefined);
  image.url=original; image.extmetadata.Restrictions.value='personality';
  assert.equal(await get(),undefined);
  assert.equal(calls.length,6);
  assert.doesNotMatch(calls.join(' '),/PRIVATE|drop=1|example.invalid/);
});

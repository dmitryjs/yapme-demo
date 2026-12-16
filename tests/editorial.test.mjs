import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readGraphics} from '../lib/editorial.mjs';

const data={cues:['Примерно 12 тысяч долларов','на рекламу','Потом ноль','Успех 100% есть'],
  clock:[[0,1000],[1000,2500],[2500,3500],[3600,5200]]};
const row={cue:0,through:1,trigger:'примерно',zone:'full',theme:'dark',kind:'stat',values:[],lines:['Примерно 12 000 $']};
test('Reconcile graphic numerals with speech and reject invented facts, unsupported quotes, links and repeated graphics',()=>{
  const read=(...items)=>readGraphics(data,items.map(x=>({...row,...x})));
  assert.equal(read({},{}).length,1);
  assert.equal(read({lines:['Примерно 120 000 $']},{lines:['12000 €']},{kind:'quote',lines:['Выиграли тендер']},
    {cue:3,through:3,lines:['100%']},{cue:-1},{lines:['<b>Здесь</b>']}).length,0);
  assert.deepEqual(read({kind:'quote',lines:['на рекламу.']})[0].lines,['на рекламу']);
  assert.equal(read({kind:'chart',through:2,lines:['12 тыс. $','Ноль'],values:[12000,0]}).length,1);
});
test('Illustrated speech layout survives validation without authorizing unrelated content',()=>{
  for (const zone of ['split','inset']) {
    assert.equal(readGraphics(data,[{...row,zone}])[0].zone,zone);
    assert.deepEqual(readGraphics(data,[{...row,zone,lines:['За 100 000 $']}]),[]);
  }
  assert.deepEqual(readGraphics(data,[{...row,zone:'bad'}]),[]);
});

test('A paper quote preserves the complete spoken claim, including negation and word boundaries',()=>{
  const data={artDirection:1,clock:[[0,2200]],cues:['Это не получилось сегодня']};
  const read=text=>readGraphics(data,[{...row,through:0,zone:'top',kind:'quote',lines:[text],treatment:'paper'}]);
  assert.equal(read('получилось сегодня').length,0);
  assert.equal(read('лучилось сегодня').length,0);
  assert.equal(read('не получилось сегодня')[0].treatment,'paper');
});

test('Illustrated props are a closed vocabulary on a validated statement, opt-in per project',()=>{
  const read=(extra={},prop='applications')=>readGraphics({...data,sceneVersion:2,...extra},[{...row,prop}]);
  assert.equal(read()[0].prop,undefined);
  assert.equal(read({storyVersion:1})[0].prop,'applications');
  assert.equal(read({storyVersion:1},'https://example.org/a.png')[0].prop,undefined);
  assert.deepEqual(read({storyVersion:1,cues:['12 рублей','за месяц']}),[]);
});

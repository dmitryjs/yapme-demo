import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readGraphics} from '../lib/editorial.mjs';

function accepted(cues,lines,extra={}) {
  const clock=cues.map((_,i)=>[i*1800,i*1800+1500]);
  const row={cue:0,through:cues.length-1,kind:lines.length===1?'stat':'compare',
    zone:'top',theme:'dark',lines,values:[],...extra};
  return readGraphics({cues,clock},[row]).length===1;
}
test('Word-timed ASR may spell out chart quantities and split scales across multiple cues',()=>{
  const cues=['Минимум двадцать','пять тысяч долларов'];
  assert.ok(accepted(cues,['Минимум 25 000 $']));
  for(const row of ['20 $','5000 $','25 $','25 000 €','25 001 $','25 000 000 $'])
    assert.ok(!accepted(cues,[row]),row);
  assert.ok(accepted(['Было две работы'],['2 работы']));
  assert.ok(accepted(['Было сорок пять заявок','теперь девяносто семь заявок'],
    ['Было 45 заявок','97 заявок'],{kind:'chart',values:[45,97]}));
  assert.ok(accepted(['Двести восемьдесят три тысячи рублей'],['283 тыс. ₽']));
  assert.ok(accepted(['Три слайда'],['Три слайда']));
  assert.ok(!accepted(['За три дня'],['За четыре дня']));
});
test('Terminal zero requires an unambiguous change of the same quantity and never invents currency',()=>{
  const pair=['7 000 $','0 $'];
  const first='Вначале семь тысяч долларов';
  for(const phrase of ['а теперь ноль', 'а сейчас нуль.', 'сегодня 0 долларов'])
    assert.ok(accepted([first,phrase],pair),phrase);
  for(const phrase of ['а сейчас не ноль','а сейчас ноль рублей','потом ноль клиентов',
    'а теперь ноль процентов','а теперь ноль заказов','а сейчас ноль целых три десятых',
    'а теперь ноль или пять','а теперь ноль, но в рублях','а теперь ноль тысяч рублей'])
    assert.ok(!accepted([first,phrase],pair),phrase);
  assert.ok(!accepted([first,'а сейчас ноль','клиентов'],pair,{through:1}));
  assert.ok(!accepted(['Сначала семь тысяч евро','а теперь 0 евро'],pair));
  assert.ok(!accepted(['Семь тысяч за месяц','а сейчас ноль'],pair));
  assert.ok(!accepted(['Не семь тысяч долларов','а сейчас ноль'],pair));
  assert.ok(accepted(['Доход 7000 долларов','а сейчас ноль рублей'],['7 000 $','0 ₽']));
});

test('Assembly preserves a bound, an explicit negative and comparable units in motion graphics',()=>{
  const read=(cue,kind,lines,values=[],trigger=cue.split(' ')[0])=>readGraphics(
    {engine:2,cues:[cue],clock:[[0,2200]]},
    [{cue:0,through:0,trigger,kind,lines,values,zone:'full',theme:'light'}]);
  assert.equal(read('Почти 25% заказов','stat',['25%']).length,0);
  assert.equal(read('Почти 25% заказов','stat',['Почти 25%']).length,1);
  assert.equal(read('Стало 25% заказов','stat',['25']).length,0);
  assert.equal(read('Это не получилось','focus',['Получилось']).length,0);
  assert.equal(read('Было 25 ₽ теперь 7 $','chart',['25 ₽','7 $'],[25,7]).length,0);
  assert.equal(read('Было 25 ₽ теперь 7 ₽','chart',['25 ₽','7 ₽'],[25,7]).length,1);
  assert.equal(read('Было 25 ₽','stat',['25 ₽'],[],'завтра').length,0);
});

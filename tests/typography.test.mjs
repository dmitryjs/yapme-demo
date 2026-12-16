import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {typography} from '../lib/typography.mjs';
import {editNotes} from '../lib/editorial.mjs';
test('The published typography skill is included in the live Astra instructions',()=>{
  const text=readFileSync(new URL('../.agents/skills/yapme-typography/SKILL.md',import.meta.url),'utf8');
  assert.equal(typography,text.split("## Правила для монтажёра")[1].split("## Проверка")[0].trim());
  assert.ok(editNotes(28000,16,true).includes(typography));
});
test('The live director gets the montage lesson but not the reference footage, URL or clock',()=>{
  const text=readFileSync(new URL('../.agents/skills/yapme-montage/SKILL.md',import.meta.url),'utf8');
  const lesson=text.split("## Режиссура Astra")[1].split("## Композиция по реплике")[0].trim();
  for (const context of [false,true]) {
    const prompt=editNotes(40000,21,context);
    assert.ok(prompt.includes(lesson));
    assert.match(prompt,/zone=split/);
    assert.match(prompt,/zone=inset/);
    assert.match(prompt,/Обе композиции необязательны/);
    assert.doesNotMatch(prompt,/Выбери подходящий вариант, если есть минимум две секунды|Совмести небольшие наезды/);
    assert.doesNotMatch(prompt,/Dg-YG41u1st|00:21,2/);
  }
});

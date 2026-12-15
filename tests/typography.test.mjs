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

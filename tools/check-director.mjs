// Explicit, billable integration probe. Only synthetic data can enter this
// request. No API route, credentials, provider prose, or user content in logs.
import {prepare,invoke,decode} from '../api/ai.mjs';
const model='openai/gpt-6.3-astra';
const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xACEAAEBAQEBAAAAAAAAAAAAAAAABgQDBQEBAQEBAQAAAAAAAAAAAAAAAAMEAQIQAQAABAQDBQkBAQEAAAAAAAADBAIBdQc2BQYRtLODVDUx06MTEtKTIRUWVZRBEQEAAgADBwMFAQEAAAAAAAAAAQJRsgSCNIEyMwMRIXHRIrGhckIUE//AABEIAOAAgAMBIgACEQADEQD/2gAMAwEAAhEDEQA/APUARWAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAZt4mI0rt0eNBq+Sun4fy1crX5c4lNr/AIqte3pe/wD4TPiJnAiPMxGPo0ia/oN38T7qD7M/oN38T7qD7N4/71wn8fKn+e+Nfz8KUTX9Bu/ifdQfZn9Bu/ifdQfZn/euE/j5P898a/n4UozbPMRprboEaNV89dXxPmq5Wtz5RKrW/FNrW9LW/wDGl7ifMROKcx4mYw9AAAAAAAABj4g8ome67WhsY+IPKJnuu1ocvyW9pdpz1/aPumQEGkABTcP+US3e9rW2MfD/AJRLd72tbYvTkr7QzX57ftP3AHXAAAAAABj4g8ome67WhsY+IPKJnuu1ocvyW9pdpz1/aPumQEGkABTcP+US3e9rW2MfD/lEt3va1ti9OSvtDNfnt+0/cAdcAAAAAcpqdk5GHaJNzMCVovVai1ceLRCovVe172ptVEqptz5Wvfl68rXdiJtPiImZwj1kmYrHmZiIxn0dWPiDyiZ7rtaD+j4e/wBfa/8AtlvaMm+b9scXa5iiHum3RKr/AA+VNE3L1VX5RaL/AItaJe/oX7Xdilpml4+mf5nD2O33e3PcpEXpP1R/UYvEHH9jt/jJX70P6j9jt/jJX70P6mZqdhx/Y7f4yV+9D+o/Y7f4yV+9D+oFZw/5RLd72tbY8jY9+2OFtcvRE3TbodVvic6a5uXpqtzi13/NrxLX9Gv+j4e/19r/AO2W9o007XdmlZil5+mP5nD2Ze53e3HcvE3pH1T/AFGLYOUrOyc9DvElJmBNUWqvReuBFoi0Wqta1703qh1VW58r2vy9eV7OpMTWfExMThPpJExaPMTExjHqAOAAAms1NPSuIwunmFKms1NPSuIwunmFNJvFNrLKeq6F+GaEAA2sYAAAAAC/yr09NYjF6eXUqayr09NYjF6eXUrFq94vs5YbNL0Kcc0gCagAAms1NPSuIwunmFKms1NPSuIwunmFNJvFNrLKeq6F+GaEAA2sYAAAAAC/yr09NYjF6eXUqayr09NYjF6eXUrFq94vs5YbNL0Kcc0gCagAAms1NPSuIwunmFKms1NPSuIwunmFNJvFNrLKeq6F+GaEAA2sYAAAAAC/yr09NYjF6eXUqayr09NYjF6eXUrFq94vs5YbNL0Kcc0gCagAAms1NPSuIwunmFKms1NPSuIwunmFNJvFNrLKeq6F+GaEAA2sYAAAAAC/yr09NYjF6eXUqayr09NYjF6eXUrFq94vs5YbNL0Kcc0gCagAAms1NPSuIwunmFKms1NPSuIwunmFNJvFNrLKeq6F+GaEAA2sYAAAAAC/yr09NYjF6eXUqayr09NYjF6eXUrFq94vs5YbNL0Kcc0gCagAAms1NPSuIwunmFKms1NPSuIwunmFNJvFNrLKeq6F+GaEAA2sYAAAAAC/yr09NYjF6eXUqayr09NYjF6eXUrFq94vs5YbNL0Kcc0gCaj/2Q==';
const cues=[
  'Когда мы запускали сервис,','я собирал отчёты вручную.','Сначала у меня уходили','два часа','на одну таблицу.',
  'После настройки импорта','теперь хватает','пяти минут.','Мы перестали копировать строки','и начали обсуждать результат.',
  'Время уходит на решения','а не на отчёт.'
];
const input={cues,style:'clean',director:true,autoMedia:true,cutPlan:true,allowRetakes:true,
  brief:'Смонтируй разговорный ролик. Покажи, что изменилось, и выдели итог. Выбери смену плана по смыслу.',
  frames:[{cue:0,image},{cue:8,image}],clock:cues.map((_,i)=>[i*1450,(i+1)*1450-80])};
if (process.argv.includes('--live') && process.env.POLZA_API_KEY) {
  try {
    const {path,body}=prepare('plan',model,input);
    body.max_tokens=Math.min(body.max_tokens,3200);
    // Route the probe to the standard, non-expedited endpoint.
    body.provider={only:['openai'],allow_fallbacks:false};
    const result=await invoke(path,JSON.stringify(body),process.env.POLZA_API_KEY.trim(),'plan');
    const output=decode('plan',model,input,result);
    const marks=output.scores.flatMap((s,i)=>s.relevance ? [i] : []);
    const take=({cue,through,move,zoom})=>[cue,through,move,zoom];
    const label=({cue,text})=>[cue,cues.join(' ').toLowerCase().includes(text.toLowerCase()) ? text : null];
    const metric=n=>typeof n==='number' && Number.isFinite(n) ? n : null;
    console.log('YAPME_INTEGRATION',JSON.stringify({verified:output.modelVerified,frames:output.frameCount,
      camera:output.camera?.map(take),marks,titles:output.scenes?.map(s=>[s.role,...label(s),s.zone]),
      pairs:output.pairs?.map(s=>[s.kind,label(s.first),label(s.second),s.zone]),retakes:output.retakes?.length,
      input:metric(result.usage?.prompt_tokens),output:metric(result.usage?.completion_tokens),rub:metric(result.usage?.cost_rub)}));
  } catch(e) {
    console.log('YAPME_INTEGRATION',/^([a-z_]{1,28})$/.test(e?.code) ? e.code : 'probe_error');
  }
}

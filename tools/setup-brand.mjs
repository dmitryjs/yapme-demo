import {readFile} from 'node:fs/promises'
const env = process.env
if (env.VERCEL_ENV === 'production' && env.VERCEL_GIT_COMMIT_REF === 'main') {
  try {
    const res = await fetch('https://polza.ai/api/v1/balance',{headers:{Authorization:'Bearer '+env.POLZA_API_KEY?.trim()},redirect:'error',signal:AbortSignal.timeout(7000)})
    console.log('BrandCheck Polza',res.status, res.headers.get('content-type')?.includes('json'))
  } catch { console.log('BrandCheck Polza offline') }
  async function tg(method, body) {
    const res = await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN.trim()+'/'+method,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(9000)})
    const data = await res.json()
    console.log('BrandCheck',method,res.status)
    if (!data.ok) throw Error()
    return data.result
  }
  try {
    const me=await tg('getMe')
    if(me.id!==9211458283 || me.username.toLowerCase()!=='yappingapp_bot') throw Error()
    const photo=new FormData()
    photo.set('photo',JSON.stringify({type:'static',photo:'attach://avatar'}))
    photo.set('avatar',new Blob([await readFile('tools/bot.jpg')],{type:'image/jpeg'}),'avatar.jpg')
    await tg('setMyProfilePhoto',photo).catch(()=>console.log('BrandCheck photo failed'))
    for(const language_code of ['', 'ru']){
      for(const [suffix,field,value] of [
        ['ShortDescription','short_description','Монтаж видео в Telegram. Yapme уберёт паузы, добавит субтитры и выровняет свет в кадре'],
        ['Description','description','Открой студию, загрузи видео и выбери стиль монтажа\n\nYapme вырежет паузы и добавит субтитры. Перед экспортом можно поправить текст, подрезать кадры и настроить цвет']
      ]){
        await tg('setMy'+suffix,new URLSearchParams({language_code,[field]:value}))
        const result=await tg('getMy'+suffix,new URLSearchParams({language_code}))
        console.log('BrandCheck verified',suffix,language_code||'default',result[field]===value)
      }
    }
  } catch {console.log('BrandCheck Telegram incomplete')}
}

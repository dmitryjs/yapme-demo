import {createHash} from 'node:crypto';

// Closed vocabulary. Neither private content nor model-generated URLs are
// search parameters. Each topic has a visually reviewed fallback JPEG, pinned
// by SHA-256. A changed rendition cannot be accepted via the search path.
const catalogue = {
  'laptop': [97131977, 'Home-office-336377.jpg', 'EBMbLlLdNDXaw7jKZXgeoztBb2/IEp5NpBno8mcm820=',
    / (?:ноутбук|ноут(?:а|ом|ы)? |лэптоп)/u],
  'smartphone': [129470457, 'Smartphone display screen.jpg', 'rK4bBVOhgnpNi/V/E43j1vmBhmTFALlxKZamQxp8i74=',
    / (?:смартфон|мобильник|телефон(?:а|у|е|ом|ы|ов|ами|ах)? )/u],
  'headphones': [177264820, 'Headphones (56330).jpg', 'MFGTygT12VZ7j3B9Ur605GkK+MdEakOpw8Vkj9v7lNQ=',
    / (?:наушник|гарнитур(?:а|у|е|ой|ы) )/u],
  'computer keyboard': [72842598, 'Keyboard Close Up.jpg', 'gEMgQXFyh2ptJ/9QPxzyEZW/FaY0ETmUTIRADToB//s=',
    / (?:клавиатур|клавиш|keyboard )/u],
  'computer mouse': [184557675, 'Computer Mouse 123.jpg', 'EPYnBStpjUJ4LepHe1BgAXLbAry9Yp8qG9qbCmKO4Xg=',
    / (?:мыш(?:ь|ью|и|ей|к[а-я]*) )/u],
  'microphone': [61688654, 'Blue condenser microphone (Unsplash).jpg', 'JX4z47pOOpnhmwEvWneRpkk3YFdJp+gwCdf5mgn0v0w=',
    / микрофон/u],
  'source code': [61807001, 'Colorful lines of code (Unsplash).jpg', 'Ae7eSrm4AgHhgvnwY6ZwNWb8MkLKu79Z7Dn+I5h1wPs=',
    / (?:исходн[а-я]+ код|программн[а-я]+ код|строк[а-я]* кода|(?:писа[а-я]*|напис[а-я]+|пиш[а-я]+|прав[а-я]+|чита[а-я]+) код |программир|coding )/u],
  'server rack': [17445617, 'Front of server racks at NERSC.jpg', 'Kt83GXs0YkYWellwhe3BTJKLugM6+TDiA8y9UXbcM9c=',
    / (?:серверн[а-я]* (?:стой|шк)|дата ?центр|центр[а-я]* обработки данных|data center )/u],
  'circuit board': [57490306, 'Circuit board in Wii balance board.jpg', 'ZdHhIpO2oKiAYEx3aOpV1ZC2YcwTrYo16qGvC8nx6cw=',
    / (?:печатн[а-я]+ плат|материнск[а-я]+ плат|микросхем)/u],
  'smartwatch': [46644979, 'Smartwatch-828786.jpg', 'DCUUURPNBX9gfH8SxoKWz2CQwy7/pkCszzRrALHr2Ds=',
    / (?:умн[а-я]* час|смарт ?час)/u],
  'graphics tablet': [153750194, 'Minimalistic workspace with tablet.jpg', 'TY3wHMjx09qc8y4S32xDFFYgqKCpNiXcqIocqdU75tg=',
    / (?:графическ[а-я]+ планшет|планшет[а-я]* для рисован)/u],
  'color palette': [61803630, 'Color palette (Unsplash).jpg', 'DCFbTM10BsGoVlqy4cbwUm340tl48xoluxlPkJTj3n0=',
    / (?:палитр|цветов[а-я]+ схем)/u],
  'color wheel': [68888550, 'Color-wheel-art.jpg', 'tAmLo4UJMbKp9okh2kT+IRTVnE3mfCoIh/VD6yVIobM=',
    / (?:цветов[а-я]+ круг|круг[а-я]* иттен)/u],
  'design': [62190637, 'Design smartphone definition (Unsplash).jpg', 'NZxTN7Gkeg1KDnlT+B7u/UdtvpDB3NbtyAFnwXCeHkk=',
    / (?:дизайн(?:[ауе]|ом)? )/u],
  'sticky notes': [151526517, 'Off the wall ideas sticky notes SEI 2018 (41779807090).jpg', 'x8nHZsYdmXSBg3PEe5FVGAjoL/zlQfwUAWxPCloPx0k=',
    / (?:стикер[а-я]* на доск|липк[а-я]+ (?:замет|лист)|бумажн[а-я]+ стикер|post it )/u],
  'home office': [87568940, 'Home Office (2020) (49517006647).jpg', '4bS8YK0suGQDfz0l97CYkoxfGRJ4UzFaj6pom+AivNI=',
    / (?:домашн[а-я]* офис|работ[а-я]* из дома|удаленк|удаленн[а-я]* работ)/u],
  'office desk': [61681597, 'Ruler and laptop on a desk (Unsplash).jpg', 'gBQZC5RaXuhLasDTkak5pNMAbnev10ahl5xpXrIwJcM=',
    / (?:рабоч[а-я]+ стол|письменн[а-я]+ стол|рабоч[а-я]+ мест)/u],
  'office building': [193202166, 'Office building viewed from the former Museum of London.jpg', 'cuO+QI66TIx6A8vUPuv7BcYgQLFX6BA/URKAmti0ZLU=',
    / (?:бизнес центр|офисн[а-я]+ здани)/u],
  'open office': [110884520, 'LOOM office workspaces.jpg', '82wbv8j9Hd+OL1ugBk/+x3pwSKMrOU+FMa1sT+wc28I=',
    / (?:опен ?спейс|офис(?:[аеу]|ом)? |open space )/u],
  'coworking': [164339098, 'Coworking Space in Columbus Ohio.jpg', 'HyW7oNcB0+2Y7HkaS8oApkcvLvzRDXQ6dOZogUqscQI=',
    / коворкинг/u],
  'notebook': [61802131, 'Camera keys notebook coffee (Unsplash).jpg', 'VOrd1TM1FLMlTNPIF+b2x+2Cp7KRoK/7EjUREj2x92M=',
    / (?:блокнот|ежедневник)/u],
  'pencil': [90894479, 'Pencil Macro.jpg', 'OMt02Y6UQ3RcJHYidUQnKMeg0lzP1yjIPc2npcEI+Ps=',
    / карандаш/u],
  'typewriter': [200942110, 'Typewriter Typebars Macro.jpg', 'x6VVZQ5bS7++8B6SnZFrmLWa23atqNnIcYP7GYqqPHw=',
    / (?:пишущ[а-я]+ машинк|печатн[а-я]+ машинк)/u],
  'camera': [4628978, 'Chinon CP 9 AF BW 1.JPG', 'NbkwYtCkkjwGuFD6prY52a9wNKlI2JSm5dLTpyrdaE4=',
    / (?:фотоаппарат|фотокамер)/u],
  'camera lens': [131376721, 'Canon camera lens (42733971175).jpg', 'skHyQzVMwbycmJheGY4oBmn8BBRl2lG+I5CMukyZZd0=',
    / (?:объектив(?:[ауеы]|ом|ов)? )/u],
  'clapperboard': [9903685, 'A Traditional Wooden Slate Clapperboard.jpg', 'nvW3W9fk9MykG9dxebVFCzSaCUVD1yvQrFei8w5zV/I=',
    / (?:кинохлопушк|хлопушк[а-я]* для съем)/u],
  'video camera': [3686264, 'Video Camera.JPG', 'kAZmVZc/V8UeMe0q5Zw6n6WQPPjUKWIbR3RbKp9am5I=',
    / (?:видеокамер|кинокамер)/u],
  'video editing': [40353978, 'Video editing color keyboard with Yamaha AW4416 Recording Workstation (2014-03-01 by Ben2742) pixabay - 660070.jpg', 'DVRXgjDiJCz5RLW4kuF2U29n0MgIpDfumggQV7hzBZw=',
    / (?:видеомонтаж|монтаж[а-я]* видео|монтажн[а-я]* (?:стол|пульт))/u],
  'coffee': [187567751, 'Coffee cup and coffee bean.jpg', 'su/tbgZDa1FY9n/FogrWzscumwfFmqm26LuoRQzzrwA=',
    / кофе /u],
  'job search': [61683560, 'Work space (Unsplash).jpg', 'NRgFUoHNwYi/7PfRQh8v1eHuaYIeZoKLJYtVE7YxZZ8=',
    / (?:ваканси|(?:ищу|ищем|ищет|искал[аи]?|искать|найти|поиск[а-я]*) (?:нов[а-я]+ )?работ)/u],
  'job applications': [61739035, 'Reading mail at night (Unsplash).jpg', 'C2lIFo5kH/G3Apmu4wj2BE2eyuQuSCk6BhF+Xp1VfDI=',
    / (?:отклик(?:а|ов|и|ами|ам|нуться|нулся|нулась)? |заявк[а-я]* на ваканси)/u],
  'job interview': [58798558, 'Two people meeting with iphone and ipad (Unsplash).jpg', 'UCiziwFSjsucS5H/rtcOtWXYGVT0Et/xnuiWABY1lYQ=',
    / (?:собеседовани|интервью (?:с (?:рекрутер|эйчар|hr )|на (?:должность|ваканси)))/u],
  'job offer': [67537455, 'Business agreement handshake at coffee shop.jpg', 'gKRhObCdC2twGqhaoKpjbKRuQrzdREoNuGPhHc/pxS0=',
    / (?:офф?ер(?:а|ов|ы|ом)? |предложени[а-я]+ (?:о работе|работы)|трудоустро|взяли на работу)/u],
  'resume writing': [61740079, 'Businessman working and writing notes in office (Unsplash).jpg', 'bKP6It/MQ4JuMXvRmfHrdDAzgEiXoD9HzsSzPGuWvuE=',
    / (?:резюме |cv |сопроводительн[а-я]+ письм)/u],
  'design portfolio': [61806664, 'Design work (Unsplash).jpg', 'oFYESGPj3S/o/T+CmblquOAKCzAFtl+TCvMndHtbSOY=',
    / (?:портфолио |портфоль[а-я]+ проект|дизайн макет)/u],
  'meeting room': [61732421, 'Quiet meeting room (Unsplash).jpg', 'R6RiTbly6qb1bUpTCQDZJssygCX8BTBejlVInJLli7M=',
    / (?:переговорн[уао]|совещани|конференц зал|рабоч[а-я]+ встреч)/u],
  'software development': [61715796, 'Mobile developer at work (Unsplash).jpg', 'MghXVgPPAR0kZgc4ONFg09y9FQ63VIWBY/TnY3wPvE8=',
    / (?:разработчик|программист|разработк[а-я]* (?:приложени|сайт|сервис|программ|по ))/u],
  'taking notes': [61804277, 'Taking notes with a pencil (Unsplash).jpg', 'IZDIS2vDtV6PoOUNFUw1tIQYxFA8xTuwYvC3xXDbF/0=',
    / (?:конспект|запис[а-я]* (?:в )?(?:блокнот|тетрад)|дела[а-я]* заметк)/u],
  'calendar': [61833801, 'Calendar Year (Unsplash).jpg', 'mvLn0gPeTaBDf1cgkwO6AQSwWu4fQCimSLUkco3qrIs=',
    / календар/u],
  'Eiffel Tower': [3691175, 'Eiffel Tower 20051010.jpg', 'PJ0lRVvwmlazV8LNgypfou8SyRMAQfOKEy6R5tVAXeo=',
    / эйфелев[а-я]* башн/u],
  'New York City': [150237193, 'New York City skyline from ferry.jpg', 'hgHG3/+CpB2UvOdLulOskF1aHk3DYR+5+tbwjNy1jR8=',
    / (?:нью йорк |new york |nyc )/u],
};
export const publicImageSubjects = Object.freeze(Object.keys(catalogue));

// Search public-domain stock photography, not arbitrary press photos or
// biographies. Abstract activities are translated into neutral visual motifs.
// We still verify the licence of every individual file. Membership in this
// category is not a licence.
const motifs = {
  'job search':'laptop on a desk', 'job applications':'reading mail', 'job interview':'meeting room', 'job offer':'handshake',
  'resume writing':'writing notes', 'design portfolio':'design work', 'software development':'developer at work',
  'open office':'office space', 'office desk':'desk', 'computer keyboard':'keyboard',
  'computer mouse':'computer mouse', 'source code':'lines of code', 'coffee':'coffee cup',
  'design':'design work', 'camera':'camera lens', 'notebook':'notebook and pen',
};

export function matchesPublicSubject(subject, text) {
  if (!publicImageSubjects.includes(subject) || typeof text!=='string' || text.length>1000) return false;
  // Preserve word boundaries in both scripts. A stem can match Russian
  // inflections but must start on a token, not inside another word.
  const line=' '+text.toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9]+/gu,' ')+' ';
  if (subject==='office desk' && / windows | macos |ярлык|обои |файл|папк/u.test(line)) return false;
  if (subject==='source code' && / qr |смс|парол|скидк|подтвержден|доступа|промокод/u.test(line)) return false;
  if (subject==='design portfolio' && /инвестиц|ценн[а-я]+ бумаг|акци[яи]|крипт/u.test(line)) return false;
  if (subject==='job applications' && /время отклика|скорост[ьи] отклика|отклик[а-я]* (?:аудитори|зрител|на (?:ролик|звук|видео|пост))|эмоциональн[а-я]* отклик/u.test(line)) return false;
  if (subject==='resume writing' && / в резюме речи | резюме книги /u.test(line)) return false;
  return line.includes(' '+subject.toLowerCase()+' ') || catalogue[subject][3].test(line);
}

async function download(url, type, limit, signal) {
  const res=await fetch(url, {
    signal, redirect:'error', credentials:'omit',
    headers:{Accept:type,'User-Agent':'YAPme/1.0 (https://yapme-studio.vercel.app/)'},
  });
  if (res.status!==200 || res.headers.get('content-type')?.split(';')[0]!==type ||
      Number(res.headers.get('content-length'))>limit) {
    await res.body?.cancel();
    throw Error('Media unavailable');
  }
  const pieces=[];
  let bytes=0;
  for await (const chunk of res.body) {
    bytes+=chunk.byteLength;
    if (bytes>limit) throw Error('Media too large');
    pieces.push(chunk);
  }
  return Buffer.concat(pieces,bytes);
}

function permission(metadata) {
  if (metadata?.Restrictions?.value!=='') return;
  const license=metadata.LicenseShortName?.value;
  if (license==='CC0' && /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\//.test(metadata.LicenseUrl?.value))
    return license;
  if (license==='Public domain' && metadata.Copyrighted?.value==='False') return license;
}

const commons='https://commons.wikimedia.org/w/api.php?';
const metadata={
  action:'query',format:'json',formatversion:'2',prop:'imageinfo',
  iiprop:'url|mime|extmetadata',iiurlwidth:'500',
  iiextmetadatafilter:'LicenseShortName|LicenseUrl|Copyrighted|Restrictions',
};

function rendition(page) {
  const info=page?.imageinfo?.[0];
  const license=permission(info?.extmetadata);
  if (!license || !Number.isSafeInteger(page.pageid) || page.pageid<=0 ||
      typeof page.title!=='string' || !/^File:[^/\\%<>?#\u0000-\u001f]{1,220}\.jpe?g$/iu.test(page.title) ||
      page.imagerepository!=='local' || info.mime!=='image/jpeg' || info.thumbwidth!==500) return;
  const thumb=new URL(info.thumburl);
  const path=decodeURIComponent(thumb.pathname);
  const file=page.title.slice(5).replaceAll(' ','_');
  if (thumb.origin!=='https://thumb.wikimedia.org' || thumb.username || thumb.password ||
      !/^\/wikipedia\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+\/[^/]+$/.test(path) ||
      !path.endsWith('/'+file+'/500px-'+file)) return;
  return {file,license,url:thumb.origin+thumb.pathname};
}

async function picture({file,license,url}, signal, hash) {
  const jpeg=await download(url,'image/jpeg',180*1024,signal);
  if (hash && createHash('sha256').update(jpeg).digest('base64')!==hash) return;
  if (jpeg.length<4 || jpeg.readUInt16BE()!==0xffd8 || jpeg.readUInt16BE(jpeg.length-2)!==0xffd9) return;
  return {
    src:'data:image/jpeg;base64,'+jpeg.toString('base64'),
    credit:'Wikimedia Commons · '+license,
    url:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file),
  };
}

async function searchImage(subject,signal) {
  const motif=(motifs[subject] ?? subject).toLowerCase();
  const params=new URLSearchParams({...metadata,generator:'search',gsrnamespace:'6',gsrlimit:'12',
    gsrsearch:'intitle:'+motif.split(' ')[0]+' incategory:Images_from_Unsplash'});
  const data=await download(commons+params,'application/json',65536,signal);
  const pages=JSON.parse(data.toString('utf8')).query?.pages;
  if (!Array.isArray(pages)) return;
  const candidates=[];
  for (const page of pages.slice(0,12)) {
    if (page?.ns!==6 || typeof page.title!=='string' ||
        Object.values(catalogue).some(([id,title])=>page.pageid===id || page.title==='File:'+title)) continue;
    const name=page.title.match(/^File:([a-z0-9 ,'-]{2,75}) \(Unsplash\)\.jpe?g$/iu)?.[1]?.toLowerCase();
    if (!name || !(' '+name.replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+motif+' ') ||
        /\b(man|woman|men|women|child|boy|girl|people|portrait|passport|document|id|nude|naked|sex|war|blood|dead|gun|rifle)\b/u.test(name)) continue;
    const candidate=rendition(page);
    if (!candidate) continue;
    candidates.push({candidate,score:name.length});
  }
  // Prefer an unambiguous noun phrase over a longer tangential caption.
  const top=candidates.sort((a,b)=>a.score-b.score)[0];
  if (top) return picture(top.candidate,signal);
}

export async function findPublicImage(subject, text, {search=false}={}) {
  if (!publicImageSubjects.includes(subject) ||
      (text!==undefined && !matchesPublicSubject(subject,text))) return;
  const [id,title,hash]=catalogue[subject];
  const signal=AbortSignal.timeout(6000);
  try {
    if (search) {
      // CirrusSearch sometimes answers "busy" even with HTTP 200. Reserve
      // time for a verified direct lookup without retrying the search.
      const live=await searchImage(subject,AbortSignal.timeout(2800)).catch(()=>undefined);
      if (live) return live;
    }
    const params=new URLSearchParams({...metadata,pageids:String(id)});
    const data=await download(commons+params,'application/json',32768,signal);
    const page=JSON.parse(data.toString('utf8')).query?.pages?.[0];
    if (page?.pageid!==id || page.title!=='File:'+title) return;
    const candidate=rendition(page);
    if (candidate) return await picture(candidate,signal,hash);
  } catch {
    // Network, rights or integrity failure simply leaves the shot clean.
    return undefined;
  }
}

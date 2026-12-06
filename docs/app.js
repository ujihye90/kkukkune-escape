import {firebaseConfig,householdId} from './config.js';
import {SERIES,EMPTY_RECORD,EMPTY_STATE,gamesFor,stats,filterGames,patchRecord,putGame,makeBackup,parseBackup,mergeBackup,validateGame,validateState,normalize} from './core.js?v=5';
const $=id=>document.getElementById(id),recordForm=$('recordForm'),gameForm=$('gameForm');
let catalog=[],catalogInfo,cloud,user,state=structuredClone(EMPTY_STATE),ready=false,online=false,editing=null,editingGame=null,busy=false,saving=false,queue=Promise.resolve();
const pending=new Map();let timer;
function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
function authStatus(phase){$('login').hidden=phase!=='signed-out';$('login').disabled=phase!=='signed-out';$('reconnect').hidden=true;$('gateStatus').textContent=phase==='signed-out'?'이 기기에서 Google 계정으로 한 번 로그인해 주세요.':'자동 로그인 확인 중… 잠시만 기다려 주세요.';}
function error(e){$('error').hidden=false;$('error').textContent=e.message||'작업에 실패했습니다.';if(!$('gate').hidden){$('gateStatus').textContent=e.message;$('reconnect').hidden=false;}}
function message(text){$('saveStatus').textContent=text;$('recordSave').textContent=text;}
function allGames(){return gamesFor(catalog,state);}
function canWrite(){return !!user&&ready&&online&&navigator.onLine;}
function resetPrivate(){clearTimeout(timer);pending.clear();user=null;ready=false;online=false;state=structuredClone(EMPTY_STATE);$('private').hidden=true;$('gate').hidden=false;$('logout').hidden=true;$('list').replaceChildren();$('recent').replaceChildren();$('seriesStats').replaceChildren();$('account').textContent='';$('recordDialog').close();$('gameDialog').close();recordForm.reset();gameForm.reset();editing=null;message('로그인이 필요합니다.');}
function onUser(u){resetPrivate();if(u){user=u;$('account').textContent=u.name;$('gateStatus').textContent='공유 기록을 불러오고 있습니다.';$('logout').hidden=false;}}
function onState(s,server){state=s;online=server&&navigator.onLine;if(server)ready=true;if(user&&ready){$('gate').hidden=true;$('private').hidden=false;render();if(!pending.size)message(online?'● 실시간 연결 · 저장 완료':'연결이 끊겼습니다. 다시 연결한 후 저장하세요.');syncDialog();}}
function render(){
 const games=allGames(),summary=stats(games,state.records);for(const k of ['total','done','remaining'])$(k).textContent=summary[k];$('percent').textContent=summary.percent+'%';$('overall').value=summary.percent;$('progressText').textContent=`${summary.total}개 중 ${summary.done}개 완료`;
 $('seriesStats').replaceChildren();for(const series of SERIES){const arr=games.filter(g=>g.series===series),s=stats(arr,state.records),wrap=el('div'),p=el('p');p.append(el('b',series),el('span',`${s.done} / ${s.total} · ${s.percent}%`));const bar=el('progress');bar.max=100;bar.value=s.percent;bar.setAttribute('aria-label',series+' 달성률');wrap.append(p,bar);$('seriesStats').append(wrap);}
 const completed=games.filter(g=>state.records[g.id]?.done).sort((a,b)=>(state.records[b.id].completedAt||state.records[b.id].registeredAt).localeCompare(state.records[a.id].completedAt||state.records[a.id].registeredAt)).slice(0,3);$('recent').replaceChildren();for(const g of completed){const item=el('div',undefined,'recent-item'),body=el('div');body.append(el('b',g.title),el('span',`${g.series} · 플레이 날짜 ${state.records[g.id].playDate||'미확인'}`,'small'));item.append(el('span','✓','badge done'),body);$('recent').append(item);}if(!completed.length)$('recent').append(el('p','아직 완료한 게임이 없어요.','small'));
 const filtered=filterGames(games,state.records,Object.fromEntries(['search','series','status','difficulty'].map(k=>[k,$(k).value])));$('resultCount').textContent=`${filtered.length}개의 시나리오 · 박스와 시나리오는 중복 집계하지 않아요`;$('list').replaceChildren();
 for(const g of filtered){const r=state.records[g.id]||EMPTY_RECORD,card=el('article',undefined,'card'+(r.done?' completed':'')),cover=el('div',undefined,'cover');
  if(g.image){const im=el('img');im.src=g.image;im.alt=g.box||g.title;im.loading='lazy';im.referrerPolicy='no-referrer';im.onerror=()=>{im.remove();cover.prepend(el('span','이미지 준비 중','small'));};cover.append(im);}else cover.append(el('span','이미지 확인 중','small'));
  cover.append(el('span',r.done?'✓ 완료':'미완료','badge'+(r.done?' done':'')));const body=el('div',undefined,'card-body');body.append(el('p',g.series,'card-series'),el('h3',g.title));
  if(g.box){const siblings=games.filter(x=>x.series===g.series&&x.box===g.box),c=stats(siblings,state.records);body.append(el('p',`${g.box} · ${c.done}/${c.total} 완료`,'box'));}
  body.append(el('p',`난이도 ${g.difficulty===null?'미확인':g.difficulty+'/'+g.difficultyMax} · ${g.players||'인원 미확인'}\n${g.duration||'시간 미확인'}`,'facts'));const button=el('button','기록 열기');button.setAttribute('aria-label',g.title+' 기록 열기');button.onclick=()=>openRecord(g.id);body.append(button);card.append(cover,body);$('list').append(card);
 }
 if(!filtered.length)$('list').append(el('p','조건에 맞는 게임이 없어요. 검색어나 필터를 바꿔 보세요.','empty'));
 $('add').disabled=!canWrite()||busy;$('backup').disabled=!ready||busy;$('restore').disabled=!canWrite()||busy;
}
function currentRecord(){return {...EMPTY_RECORD,...state.records[editing],...(pending.get(editing)||{})};}
function syncDialog(){if(!editing||!$('recordDialog').open)return;const r=currentRecord();for(const k of Object.keys(EMPTY_RECORD)){const input=recordForm.elements.namedItem(k);if(!input||document.activeElement===input)continue;if(k==='done')input.checked=r[k];else input.value=r[k]??'';}$('registered').textContent=`기록 등록: ${r.registeredAt?(r.registeredAt.length===10?r.registeredAt+' (시각 미기록)':new Date(r.registeredAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})):'아직 없음'}`;}
function openRecord(id){editing=id;const g=allGames().find(g=>g.id===id);$('recordTitle').textContent=g.title;$('recordMeta').textContent=[g.series,g.box,g.verificationNote].filter(Boolean).join(' · ');$('source').hidden=!g.source;if(g.source)$('source').href=g.source;$('recordDialog').showModal();syncDialog();}
function remember(input){if(!editing||!input.name)return;if(!input.reportValidity())return;const key=input.name;const value=key==='done'?input.checked:['minutes','hints','rating'].includes(key)?(input.value===''?null:Number(input.value)):input.value;pending.set(editing,{...(pending.get(editing)||{}),[key]:value});message('저장 대기 중…');clearTimeout(timer);timer=setTimeout(flush,500);}
recordForm.addEventListener('input',e=>remember(e.target));recordForm.addEventListener('change',e=>remember(e.target));recordForm.onsubmit=e=>e.preventDefault();
async function flush(){
 clearTimeout(timer);if(saving||!pending.size)return queue;
 saving=true;let failed=false;
 const jobs=[...pending.entries()];pending.clear();const owner=user?.uid;
 queue=queue.then(async()=>{
  for(const [id,patch] of jobs){
   if(owner!==user?.uid)return;
   try{if(!canWrite())throw Error('인터넷 연결 후 저장을 다시 시도하세요.');await cloud.mutate(s=>patchRecord(s,catalog,id,patch));if(owner!==user?.uid)return;message(pending.size?'저장 대기 중…':'● 실시간 연결 · 저장 완료');$('retry').hidden=true;}
   catch(e){failed=true;if(owner!==user?.uid)return;pending.set(id,{...patch,...pending.get(id)});error(e);message('저장하지 못했습니다. 입력 내용은 이 화면에 남아 있습니다.');$('retry').hidden=false;}
  }
 }).finally(()=>{saving=false;if(pending.size&&!failed)timer=setTimeout(flush,0);});return queue;
}
$('retry').onclick=flush;
async function closeRecord(){await flush();if(pending.size){if(!confirm('저장되지 않은 입력이 있습니다. 이 화면을 닫아도 입력은 재시도할 수 있지만, 새로고침하면 사라집니다. 닫을까요?'))return;}$('recordDialog').close();editing=null;}
$('closeRecord').onclick=closeRecord;$('recordDialog').addEventListener('cancel',e=>{e.preventDefault();closeRecord();});
for(const k of ['search','series','status','difficulty'])$(k).oninput=render;
function openGame(g){editingGame=g||null;gameForm.reset();$('gameError').textContent='';$('gameHeading').textContent=g?'게임 정보 수정':'게임 추가';if(g)for(const input of gameForm.elements)if(input.name)input.value=g[input.name]??'';$('gameDialog').showModal();}
$('add').onclick=()=>openGame();$('editGame').onclick=async()=>{await flush();if(pending.size)return;$('recordDialog').close();openGame(allGames().find(g=>g.id===editing));};$('closeGame').onclick=()=>$('gameDialog').close();
gameForm.onsubmit=async e=>{
 e.preventDefault();if(!canWrite()||busy)return;const values=Object.fromEntries(new FormData(gameForm));
 try{busy=true;gameForm.querySelector('button[type=submit]').disabled=true;
  const g=validateGame({...values,id:editingGame?.id||'custom-'+crypto.randomUUID(),difficulty:values.difficulty===''?null:Number(values.difficulty),difficultyMax:Number(values.difficultyMax),verifiedAt:editingGame?.verifiedAt||'',verificationNote:'사용자가 입력·수정한 게임 정보'});
  if(g.difficulty!==null&&g.difficulty>g.difficultyMax)throw Error('난이도가 척도보다 높습니다.');
  await cloud.mutate(s=>putGame(s,catalog,g));$('gameDialog').close();
 }catch(e){$('gameError').textContent=e.message;}finally{busy=false;gameForm.querySelector('button[type=submit]').disabled=false;render();}
};
function download(data,name){const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
$('backup').onclick=async()=>{await flush();if(pending.size){error(Error('저장되지 않은 입력이 있습니다. 저장 후 백업하세요.'));return;}download(makeBackup(catalog,state),`kkukkune-backup-${stamp()}.json`);};
$('restore').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  if(file.size>1500000)throw Error('백업 파일은 1.5MB 이하여야 합니다.');await flush();if(pending.size)throw Error('저장되지 않은 입력을 먼저 저장하세요.');if(!canWrite())throw Error('인터넷 연결이 필요합니다.');
  const b=parseBackup(await file.text());mergeBackup(catalog,state,b);const revision=state.revision;
  if(!confirm(`${b.games.length}개 게임 정보와 ${Object.keys(b.records).length}개 기록을 병합합니다. 같은 게임은 백업 값으로 바뀝니다. 현재 백업을 내려받고 복원할까요?`))return;
  download(makeBackup(catalog,state),`kkukkune-before-restore-${stamp()}.json`);busy=true;render();await cloud.mutate(s=>mergeBackup(catalog,s,b),revision);message('백업 복원이 완료되었습니다.');
 }catch(err){error(err);}finally{busy=false;e.target.value='';if(ready)render();}
};
$('logout').onclick=async()=>{await flush();if(pending.size&&!confirm('저장하지 못한 입력을 버리고 로그아웃할까요?'))return;try{await cloud.logout();$('gateStatus').textContent='로그아웃했습니다.';}catch(e){error(e);}};
window.addEventListener('beforeunload',e=>{if(pending.size||saving){e.preventDefault();e.returnValue='';}});
window.addEventListener('offline',()=>{online=false;message('오프라인 · 저장하려면 인터넷에 연결하세요.');if(ready)render();});
window.addEventListener('online',()=>{message('서버 연결 확인 중… 새로고침 후 다시 시도할 수 있습니다.');});
async function start(){
 try{const response=await fetch('./catalog.json',{cache:'no-cache'});if(!response.ok)throw Error('게임 목록을 읽지 못했습니다.');catalogInfo=await response.json();catalog=catalogInfo.games.map(validateGame);validateState(structuredClone(EMPTY_STATE),catalog);
  const diffs=['1/3','2/3','3/3','1/5','1.5/5','2/5','2.5/5','3/5','3.5/5','4/5','4.5/5','5/5'];for(const d of diffs){const option=el('option',d);option.value=d;$('difficulty').append(option);}const unknown=el('option','미확인');unknown.value='unknown';$('difficulty').append(unknown);
  $('catalogNote').textContent=`목록 확인일 ${catalogInfo.checkedAt} · ${catalogInfo.note}`;
  if(!firebaseConfig){$('gateStatus').textContent='배포 준비 중입니다. 계정 연결 설정이 완료되면 로그인할 수 있어요.';return;}
  const {connect}=await import('./cloud.js?v=5');cloud=await connect(firebaseConfig,householdId,catalog,onUser,onState,error,authStatus);$('login').onclick=()=>cloud.login().catch(error);
 }catch(e){error(e);}
}
$('reconnect').onclick=()=>location.reload();
start();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

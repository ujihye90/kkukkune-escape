export const SERIES = ['EXIT','UNLOCK!','UNLOCK! 쇼츠','이스케이프 룸','이스케이프 룸 미니'];
export const EMPTY_RECORD = Object.freeze({done:false,playDate:'',minutes:null,hints:null,rating:null,note:'',registeredAt:'',completedAt:''});
export const EMPTY_STATE = Object.freeze({schemaVersion:2,games:{},records:{},revision:0});
const fail = message => { throw new Error(message); };
const plain = v => v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
export const validId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id);
export const normalize = s => s.normalize('NFKC').toLocaleLowerCase('ko').replace(/[\s\p{P}\p{S}]/gu,'');
export const identity = g => `${g.series}|${normalize(g.box)}|${normalize(g.title)}`;
function str(v,max,required=false) {if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail('텍스트 형식 또는 길이를 확인하세요.');return v.trim();}
function num(v,max,min=0){if(v!==null&&(!Number.isInteger(v)||v<min||v>max))fail('숫자 범위를 확인하세요.');return v;}
function date(v){str(v,10);if(v!==''&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v))fail('올바른 날짜를 입력하세요.');return v;}
function timestamp(v){str(v,40);if(v!==''&&!Number.isFinite(Date.parse(v)))fail('기록 시각이 올바르지 않습니다.');return v;}
export function safeUrl(v){str(v,1500);if(v==='')return '';let u;try{u=new URL(v);}catch{fail('https 주소를 입력하세요.');}if(u.protocol!=='https:'||u.username||u.password)fail('https 주소만 사용할 수 있습니다.');return u.href;}
function difficultyValue(v){if(v!==null&&(!Number.isFinite(v)||v<1||v>5||!Number.isInteger(v*2)))fail('난이도는 1~5 사이의 0.5 단위로 입력하세요.');return v;}
export function validateGame(g){
 if(!plain(g)||!validId(g.id)||!SERIES.includes(g.series))fail('게임 정보 형식이 올바르지 않습니다.');
 if(g.difficulty!==null&&(g.difficultyMax===null||g.difficulty>g.difficultyMax))fail('난이도 척도를 확인하세요.');
 return {id:g.id,series:g.series,title:str(g.title,140,true),box:str(g.box,140),difficulty:difficultyValue(g.difficulty),difficultyMax:num(g.difficultyMax,5,1),players:str(g.players,40),duration:str(g.duration,60),image:safeUrl(g.image),source:safeUrl(g.source),verifiedAt:date(g.verifiedAt),verificationNote:str(g.verificationNote,500)};
}
export function validateRecord(r){
 if(!plain(r)||typeof r.done!=='boolean')fail('플레이 기록 형식이 올바르지 않습니다.');
 return {done:r.done,playDate:date(r.playDate),minutes:num(r.minutes,100000),hints:num(r.hints,10000),rating:num(r.rating,5,1),note:str(r.note,5000),registeredAt:timestamp(r.registeredAt),completedAt:timestamp(r.completedAt)};
}
export function gamesFor(catalog,state){let m=new Map(catalog.map(g=>[g.id,g]));for(const g of Object.values(state.games||{}))m.set(g.id,validateGame(g));return [...m.values()];}
export function assertUnique(games){const ids=new Set(),names=new Set();for(const g of games){if(ids.has(g.id)||names.has(identity(g)))fail('동일한 시리즈·박스·제목의 게임이 이미 있습니다.');ids.add(g.id);names.add(identity(g));}if(games.length>300)fail('최대 300개 게임까지 지원합니다.');}
export function stats(games,records){let done=games.filter(g=>records[g.id]?.done).length;return {total:games.length,done,remaining:games.length-done,percent:games.length?Math.round(done/games.length*100):0};}
export function filterGames(games,records,{search='',series='',status='',difficulty=''}={}){const q=normalize(search);return games.filter(g=>(!q||normalize(g.title+' '+g.box).includes(q))&&(!series||g.series===series)&&(!status||Boolean(records[g.id]?.done)===(status==='done'))&&(!difficulty||(difficulty==='unknown'?g.difficulty===null:`${g.difficulty}/${g.difficultyMax}`===difficulty)));}
export function validateState(state,catalog){
 if(!plain(state)||state.schemaVersion!==2||!plain(state.games)||!plain(state.records))fail('지원하지 않는 데이터 형식입니다.');
 let clean={schemaVersion:2,games:{},records:{},revision:Number.isInteger(state.revision)?state.revision:0};
 for(const [id,g] of Object.entries(state.games)){if(id!==g.id||!validId(id))fail('게임 ID가 올바르지 않습니다.');clean.games[id]=validateGame(g);}
 const games=gamesFor(catalog,clean);assertUnique(games);const ids=new Set(games.map(g=>g.id));
 for(const [id,r] of Object.entries(state.records)){if(!validId(id)||!ids.has(id))fail('목록에 없는 게임의 기록입니다.');clean.records[id]=validateRecord(r);}
 if(new TextEncoder().encode(JSON.stringify(clean)).length>700000)fail('저장 용량이 너무 큽니다. 후기를 줄여 주세요.');
 return clean;
}
export function patchRecord(state,catalog,id,patch,now=new Date().toISOString()){
 if(!gamesFor(catalog,state).some(g=>g.id===id))fail('게임을 찾지 못했습니다.');
 const old=state.records[id]||{...EMPTY_RECORD};
 const next={...old,...patch,registeredAt:old.registeredAt||now};
 if('done' in patch&&patch.done!==old.done)next.completedAt=patch.done?now:'';
 const result=structuredClone(state);result.records[id]=validateRecord(next);return validateState(result,catalog);
}
export function putGame(state,catalog,game){let next=structuredClone(state);next.games[game.id]=validateGame(game);return validateState(next,catalog);}
export function makeBackup(catalog,state,now=new Date().toISOString()){return {format:'kkukkune-escape',schemaVersion:2,exportedAt:now,games:gamesFor(catalog,state),records:structuredClone(state.records)};}
export function parseBackup(text){
 if(new TextEncoder().encode(text).length>1500000)fail('백업 파일은 1.5MB 이하여야 합니다.');
 let b;try{b=JSON.parse(text);}catch{fail('JSON 파일을 읽을 수 없습니다.');}
 if(!plain(b)||b.format!=='kkukkune-escape'||b.schemaVersion!==2||!Array.isArray(b.games)||!plain(b.records))fail('이 기록장에서 내보낸 v2 백업을 선택하세요.');
 const games=b.games.map(validateGame);assertUnique(games);
 const validated=validateState({schemaVersion:2,games:Object.fromEntries(games.map(g=>[g.id,g])),records:b.records,revision:0},[]);
 return {...b,games,records:validated.records};
}
// Merge without deleting current games/records. Resolve the same game under a different ID.
export function mergeBackup(catalog,state,backup){
 const next=structuredClone(state), existing=gamesFor(catalog,state),byName=new Map(existing.map(g=>[identity(g),g.id])),byId=new Map(existing.map(g=>[g.id,g]));
 const idMap=new Map();
 for(const game of backup.games){
  const bySameName=byName.get(identity(game));let id=bySameName||game.id;
  if(byId.has(id)&&identity(byId.get(id))!==identity(game))fail('백업의 게임 ID가 현재 게임과 충돌합니다. 복원을 취소했습니다.');
  idMap.set(game.id,id);next.games[id]={...game,id};byId.set(id,next.games[id]);byName.set(identity(game),id);
 }
 for(const [id,r] of Object.entries(backup.records))next.records[idMap.get(id)]=validateRecord(r);
 return validateState(next,catalog);
}

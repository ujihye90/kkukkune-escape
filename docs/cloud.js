import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged,browserLocalPersistence,setPersistence} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {initializeFirestore,memoryLocalCache,doc,getDocFromServer,onSnapshot,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import {EMPTY_STATE,validateState} from './core.js?v=4';
export async function connect(config,household,catalog,onUser,onState,onError){
 const app=initializeApp(config),auth=getAuth(app),db=initializeFirestore(app,{localCache:memoryLocalCache()});
 await setPersistence(auth,browserLocalPersistence);
 const membership=doc(db,'households',household),ref=doc(db,'households',household,'private','state');
 let unsub=null,memberUnsub=null,epoch=0;
 const clear=()=>{unsub?.();memberUnsub?.();unsub=null;memberUnsub=null;};
 onAuthStateChanged(auth,async user=>{
  const token=++epoch;clear();onUser(null);
  if(!user)return;
  try{
   const m=await getDocFromServer(membership);if(token!==epoch)return;
   if(!m.exists()||!m.data().memberEmails.includes(user.email))throw Error('등록된 부부 계정이 아닙니다.');
   onUser({uid:user.uid,name:user.displayName||user.email});
   memberUnsub=onSnapshot(membership,s=>{if(!s.exists()||!s.data().memberEmails.includes(user.email)){clear();onUser(null);onError(Error('계정 접근 권한이 해제되었습니다.'));}},e=>{clear();onUser(null);onError(e);});
   unsub=onSnapshot(ref,{includeMetadataChanges:true},s=>{
    if(token!==epoch)return;
    try{onState(validateState(s.exists()?s.data():structuredClone(EMPTY_STATE),catalog),!s.metadata.fromCache);}catch(e){clear();onUser(null);onError(e);}
   },e=>{clear();onUser(null);onError(e);});
  }catch(e){if(token===epoch){onError(Error('접근 권한을 확인할 수 없습니다. 허용된 Google 계정인지 확인하고 다시 로그인하세요.'));}}
 });
 return {
  login:()=>{const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});return signInWithPopup(auth,p);},
  logout:async()=>{++epoch;clear();onUser(null);await signOut(auth);},
  mutate:async (transform,expectedRevision)=>{
   const uid=auth.currentUser?.uid;if(!uid)throw Error('로그인이 필요합니다.');
   return runTransaction(db,async tx=>{
    const s=await tx.get(ref);const state=validateState(s.exists()?s.data():structuredClone(EMPTY_STATE),catalog);
    if(expectedRevision!==undefined&&state.revision!==expectedRevision)throw Error('다른 기기에서 변경되었습니다. 최신 상태에서 다시 시도하세요.');
    const next=validateState(transform(state),catalog);next.revision=state.revision+1;
    tx.set(ref,{...next,updatedAt:serverTimestamp(),updatedBy:uid});return next;
   });
  }
 };
}

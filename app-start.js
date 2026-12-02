(function(){
"use strict";
try{const t=localStorage.getItem('av-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}
const $=id=>document.getElementById(id);
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const hex=buf=>Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
async function otkryt(login,parol,chast){
  const imya=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('archiwood:'+login.trim().toLowerCase()+(chast?'|'+chast:'')))).slice(0,24);
  const r=await fetch('data/'+imya+'.enc',{cache:'no-store'});
  if(!r.ok)throw new Error('net');
  const f=await r.json();
  if(f.v!==1||!(f.iter>=600000))throw new Error('format');
  const bazovyj=await crypto.subtle.importKey('raw',new TextEncoder().encode(parol),'PBKDF2',false,['deriveKey']);
  const kl=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b64(f.salt),iterations:f.iter},bazovyj,{name:'AES-GCM',length:256},false,['decrypt']);
  const szh=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(f.iv)},kl,b64(f.ct));
  const potok=new Blob([szh]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(potok).text());
}
// «Запомнить на этом устройстве» (18.11):
// в IndexedDB лежат неизвлекаемый ключ устройства и пароль, зашифрованный этим ключом. «Выйти» — стирает.
const BD=()=>new Promise((ok,ne)=>{const r=indexedDB.open('av-vhod',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>ok(r.result);r.onerror=()=>ne(r.error);});
async function bdGet(k){const db=await BD();return new Promise(ok=>{const r=db.transaction('k').objectStore('k').get(k);r.onsuccess=()=>ok(r.result);r.onerror=()=>ok(null);});}
async function bdPut(k,v){const db=await BD();return new Promise(ok=>{const t=db.transaction('k','readwrite');t.objectStore('k').put(v,k);t.oncomplete=()=>ok();t.onerror=()=>ok();});}
async function bdClear(){try{const db=await BD();await new Promise(ok=>{const t=db.transaction('k','readwrite');t.objectStore('k').clear();t.oncomplete=()=>ok();t.onerror=()=>ok();});}catch(e){}}
async function zapomnit(login,parol){
  try{
    const kl=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},kl,new TextEncoder().encode(parol));
    await bdPut('u',{kl,iv,ct,login});
  }catch(e){}
}
async function vspomnit(){
  try{const u=await bdGet('u');if(!u)return null;
    const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:u.iv},u.kl,u.ct);return {login:u.login,parol:new TextDecoder().decode(p)};
  }catch(e){return null;}
}
window.__vyjti=async()=>{await bdClear();window.__D=null;location.reload();};
// «Деньги» не слетают при перезагрузке (02.12: введённый PIN действует, пока человек работает).
// Телефон перезагружает страницу, когда переключаются в другое приложение, — PIN терялся. Теперь PIN хранится так же,
// как запомненный пароль: зашифрован неизвлекаемым ключом устройства. Действует, пока человек работает:
// 30 минут без действий — снова PIN. «Выйти» стирает.
const DMIN=30;
async function dengiZap(login,pin){
  try{const kl=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},kl,new TextEncoder().encode(pin));
    await bdPut('d',{kl,iv,ct,login,t:Date.now()});}catch(e){}
}
async function dengiVspomnit(login){
  try{const d=await bdGet('d');if(!d||d.login!==login)return null;
    if(Date.now()-d.t>DMIN*60000){await bdPut('d',null);return null;}
    return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:d.iv},d.kl,d.ct));
  }catch(e){return null;}
}
let dT=0;
async function dengiZhiv(sejchas){const n=Date.now();if(!sejchas&&n-dT<60000)return;dT=n;
  try{const d=await bdGet('d');if(d){d.t=n;await bdPut('d',d);}}catch(e){}}
// замок при бездействии: 30 минут без действий — данные стираются из памяти, снова вход
function zamok(){
  const MIN=30;let t;
  const sbros=()=>{clearTimeout(t);t=setTimeout(()=>{window.__D=null;location.reload();},MIN*60000);};
  ['pointerdown','keydown','scroll','touchstart'].forEach(e=>addEventListener(e,sbros,{passive:true}));
  sbros();
}
async function vojti(login,parol,zap){
    const P=await otkryt(login,parol);
    if(zap===true)await zapomnit(login.trim().toLowerCase(),parol);
    // «Деньги» (К14): отдельный файл, ключ = пароль + PIN. Пароль остаётся только в памяти этой вкладки до выхода/замка.
    let popytok=0;const lg=login.trim().toLowerCase();
    window.__dengi=async pin=>{
      if(popytok>=5)throw new Error('zamok');
      try{const F=await otkryt(login,parol+'|'+pin,'dengi');await dengiZap(lg,pin);return F;}
      catch(x){popytok++;if(popytok>=5){await bdPut('d',null);setTimeout(()=>{window.__D=null;location.reload();},1500);}throw new Error(popytok>=5?'zamok':'pin');}
    };
    window.__dengiAvto=async()=>{const pin=await dengiVspomnit(lg);if(!pin)return null;
      try{return await otkryt(login,parol+'|'+pin,'dengi');}catch(x){await bdPut('d',null);return null;}};
    ['pointerdown','keydown','scroll','touchstart'].forEach(e=>addEventListener(e,()=>dengiZhiv(),{passive:true}));
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')dengiZhiv(true);});
    window.__D=P.D;
    $('vhod').remove();$('prilozhenie').hidden=false;
    const u=URL.createObjectURL(new Blob([P.APP],{type:'text/javascript'}));
    const s=document.createElement('script');s.src=u;s.onload=()=>URL.revokeObjectURL(u);document.body.appendChild(s);
    if(!zap)zamok();
}
$('vh-forma').addEventListener('submit',async e=>{
  e.preventDefault();
  const kn=$('vh-knopka');kn.disabled=true;kn.textContent='Открываю…';$('vh-osh').textContent='';
  try{
    const login=$('vh-login').value,parol=$('vh-parol').value;
    await vojti(login,parol,$('vh-zapomnit').checked);
  }catch(x){
    $('vh-parol').value='';
    $('vh-osh').textContent='Неверный логин или пароль';
    kn.disabled=false;kn.textContent='Войти';
  }
});
// при открытии: если устройство запомнено — входим сразу
(async()=>{
  const u=await vspomnit();if(!u)return;
  $('vhod').classList.add('zhdu');
  try{await vojti(u.login,u.parol,'auto');}catch(x){await bdClear();$('vhod').classList.remove('zhdu');}
})();
})();

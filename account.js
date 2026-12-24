'use strict';
// Firebase web project identifier. Access is enforced by Auth and Firestore rules.
const firebaseWebKey='AIzaSyAjp1DW9DXH1ynpnN5czjHObpfXspMnhb0';

async function apiJSON(url,method,body,token){
  const headers={};
  if(token)headers.Authorization='Bearer '+token;
  const form=url.startsWith('https://securetoken.googleapis.com/');
  const encoded=body?(form?new URLSearchParams(body).toString():JSON.stringify(body)):undefined;
  if(body)headers['Content-Type']=form?'application/x-www-form-urlencoded':'application/json';
  let status,text;
  try{
    if(native)({status,text}=await callMac({op:'request',id:crypto.randomUUID(),method,url,headers,body:encoded||''}));
    else{
      const res=await fetch(url,{method,body:encoded,headers,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
      status=res.status;text=await res.text();
    }
  }catch{bad('Could not reach Firebase. Check your connection and retry.')}
  if(status===404&&method==='GET')return null;
  let json;try{json=JSON.parse(text)}catch{bad('Unexpected account response.')}
  if(status>=400){
    const key=json.error?.message?.split(' ')[0];
    const hints={EMAIL_EXISTS:'This email already has an Arco or KeyPoint account. Sign in instead.',INVALID_EMAIL:'Check the email address.',INVALID_LOGIN_CREDENTIALS:'Check your email address and password.',TOO_MANY_ATTEMPTS_TRY_LATER:'Too many attempts. Please try later.',EMAIL_NOT_FOUND:'Check your email address and password.',INVALID_PASSWORD:'Check your email address and password.',WEAK_PASSWORD:'Choose a stronger password.'};
    bad(hints[key]||([409,412].includes(status)||json.error?.status==='FAILED_PRECONDITION'?'A backup already exists or has changed. Open it before saving.':status===401?'Your session expired. Sign in again.':'Account request failed ('+status+'). Try again later.'));
  }
  return json;
}
const identity=(op,body)=>apiJSON('https://identitytoolkit.googleapis.com/v1/accounts:'+op+'?key='+firebaseWebKey,'POST',body);
function updateIdentity(){
  $('identity').textContent=member?'Account':'Sign in';
  $('identity').title=member?.email||'Sign in or create account';
}
function authForm(mode='login',email='',notice=''){
  const create=mode==='create',reset=mode==='reset';
  const label=create?'Create account':reset?'Reset password':'Sign in';
  show(label,'<form id="authForm"><p>' + esc(notice|| (reset?'Resetting your password changes it for both Arco and KeyPoint. Enter your email to request a reset link.':create?'Already use Arco? Sign in instead. New accounts work in both KeyPoint and Arco.':'Use your Arco email and password. One account works in both apps.'))+'</p><label for="loginEmail">Email</label><input required id="loginEmail" type="email" autocomplete="username" placeholder="you@example.com" value="'+esc(email)+'">'+(reset?'':'<label for="loginPassword">Password</label><input required id="loginPassword" type="password" autocomplete="'+(create?'new-password':'current-password')+'" minlength="'+(create?10:1)+'" placeholder="'+(create?'At least 10 characters':'Enter your password')+'">')+'<button class="primary" id="doLogin">'+(reset?'Send reset link':label)+'</button></form><div class="authlinks"><button id="switchMode">'+(create||reset?'Back to sign in':'Create account')+'</button>'+(!create&&!reset?'<button id="resetMode">Forgot password?</button>':'')+'</div>');
  const field=$('loginEmail'),form=$('authForm');
  $('switchMode').onclick=()=>authForm(create||reset?'login':'create',field.value);
  if($('resetMode'))$('resetMode').onclick=()=>authForm('reset',field.value);
  form.onsubmit=async event=>{
    event.preventDefault();
    const email=field.value.trim(),button=$('doLogin');
    if(button.disabled)return;
    button.disabled=true;$('error').textContent='';button.textContent='Please wait…';
    try{
      if(reset){
        try{await identity('sendOobCode',{requestType:'PASSWORD_RESET',email})}catch(e){if(!e.message.startsWith('Check your email address and password'))throw e}
        if(form.isConnected)authForm('login',email,'If the email is registered, check your inbox for a reset link.');
        return;
      }
      const result=await identity(create?'signUp':'signInWithPassword',{email,password:$('loginPassword').value,returnSecureToken:true});
      if(!form.isConnected)return;
      $('loginPassword').value='';
      if(create){
        try{await identity('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:result.idToken})}
        catch{if(form.isConnected)authForm('login',email,'Account created. Sign in to request another verification email.');return}
        if(form.isConnected)authForm('login',email,'Account created. Verify your email using the link in your inbox, then sign in.');
        return;
      }
      const user=(await identity('lookup',{idToken:result.idToken})).users[0];
      if(!form.isConnected)return;
      if(!user.emailVerified){
        show('Verify your email','<p>Open the verification link sent to '+esc(email)+', then sign in again.</p><div class="actions"><button id="resend">Resend email</button><button class="primary" id="retryLogin">Sign in</button></div>');
        $('retryLogin').onclick=()=>authForm('login',email);
        $('resend').onclick=run(async()=>{const b=$('resend');await identity('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:result.idToken});b.disabled=true;b.textContent='Email sent'});
        return;
      }
      member={uid:user.localId,email:user.email,token:result.idToken,refresh:result.refreshToken,until:Date.now()+3300000};
      remoteVersion=null;updateIdentity();render();accountView();
    }catch(e){if(form.isConnected)problem(e)}
    finally{button.disabled=false;button.textContent=label}
  };
}
async function cloud(user,method,body,query=''){
  if(Date.now()>user.until){
    const r=await apiJSON('https://securetoken.googleapis.com/v1/token?key='+firebaseWebKey,'POST',{grant_type:'refresh_token',refresh_token:user.refresh});
    user.token=r.id_token;user.refresh=r.refresh_token;user.until=Date.now()+3300000;
  }
  if(user!==member)bad('Sign in again.');
  return apiJSON('https://firestore.googleapis.com/v1/projects/arco-music-studio-7ee4f/databases/(default)/documents/keypointVaults/'+encodeURIComponent(user.uid)+query,method,body,user.token);
}
function syncLabel(){
  if(!member)return pass?(saved?'Saved on this device':'Local profile'):'Guest · Sign in for cloud sync';
  return member.sync?member.status:'Signed in · Unlock cloud sync';
}
function setSyncStatus(user,status){
  if(user!==member)return;
  user.status=status;$('foot').textContent=status;$('status').textContent=status;
}
async function saveCloud(user,pw,button,snapshot=state){
  const ciphertext=await seal(snapshot,pw);
  if(ciphertext.length>950000)bad('Encrypted history is full. Export a copy, then remove older chats.');
  if(user!==member||button&&!button.isConnected)return false;
  const query=remoteVersion?'?currentDocument.updateTime='+encodeURIComponent(remoteVersion):'?currentDocument.exists=false';
  const doc=await cloud(user,'PATCH',{fields:{ciphertext:{stringValue:ciphertext}}},query);
  if(member===user)remoteVersion=doc.updateTime;
  return true;
}
function queueSync(){
  const u=member;
  if(!u?.sync)return;
  u.dirty=true;
  const seq=++u.seq, snapshot=structuredClone(state);
  setSyncStatus(u,'Saving…');
  u.pending=u.pending.then(async()=>{
    if(u!==member||seq!==u.seq||!u.sync)return;
    try{
      await saveCloud(u,u.sync,null,snapshot);
      if(seq===u.seq){u.dirty=false;setSyncStatus(u,'Saved to cloud')}
    }catch(e){
      u.dirty=true;setSyncStatus(u,'Not synced · Open Account');u.failure=e.message;
      if(member===u)toast('Changes not synced. '+e.message)
    }
  });
  return u.pending;
}
function accountView(){
  if(busy)return;
  if(!member)return authForm();
  const u=member;
  show('Account','<p>'+esc(u.email)+' · Verified</p><div id="setup"></div><hr><div class="authlinks"><button id="localProfile">Local profiles</button><button id="logout">Sign out</button></div>');
  $('localProfile').onclick=()=>{if(u.sync)return toast('Sign out before switching to another profile.');profileDialog()};
  $('logout').onclick=run(async()=>{
    await u.pending;await writing;
    if((u.dirty||(!u.sync&&!pass&&(state.chats.length||state.plugins.length||Object.keys(state.keys).length))||$('draft').value||proposals.length)&&!confirm('Unsaved changes will be lost. Sign out anyway?'))return;
    u.sync=null;member=null;remoteVersion=null;pass=repo=account=sha='';saved=false;state=blank();version++;catalog.clear();closeModal();pick(null);updateIdentity();
  });
  const target=$('setup');
  if(u.sync){
    target.innerHTML='<h3>Encrypted sync</h3><p>'+esc(syncLabel())+'</p><p>Chats, model settings, skills and API keys save automatically. Reopen on another device to load the latest version.</p><div id="syncActions"></div>';
    const actions=$('syncActions');
    actions.append(btn('Export encrypted copy',run(async()=>{
      const payload=await seal(state,u.sync);
      if(native)await callMac({op:'export',payload});
      else{const link=el('a');link.href=URL.createObjectURL(new Blob([payload]));link.download='KeyPoint.keypoint';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),20000)}
    }),'outline'));
    if(u.dirty){
      actions.append(el('p',u.failure),btn('Retry save',run(async()=>{await queueSync();if(target.isConnected)accountView()}),'primary'));
    }
    return;
  }
  target.textContent='Checking encrypted history…';
  cloud(u,'GET').then(doc=>{
    if(!target.isConnected||u!==member)return;
    target.innerHTML='<h3>'+(doc?'Unlock your history':'Turn on cloud sync')+'</h3><p>'+(doc?'Use your existing backup passphrase.':'Choose a separate passphrase and keep it safe. Password resets cannot recover it.')+' Chats, API keys and skills will save automatically to your encrypted account after unlocking.</p>'+passwordField()+(doc?'':'<label for="again">Repeat passphrase</label><input type="password" id="again" autocomplete="off">')+'<div class="actions"><button class="primary" id="startSync">'+(doc?'Unlock & sync':'Start syncing')+'</button></div>';
    const b=$('startSync');
    $('password').focus();
    $(doc?'password':'again').onkeydown=e=>{if(e.key==='Enter')b.click()};
    b.onclick=run(async()=>{
      const pw=$('password').value;
      if(pw.length<12||!doc&&pw!==$('again').value)bad('Use a matching passphrase of at least 12 characters.');
      b.disabled=true;
      try{
        if(doc){
          const next=checkProfile(await unseal(doc.fields.ciphertext.stringValue,pw));
          if(!target.isConnected)return;
          if((state.chats.length||Object.keys(state.keys).length||state.plugins.length||$('draft').value||project.size)&&!confirm('Replace the current session with your cloud history? Save any guest work first.'))return;
          remoteVersion=doc.updateTime;state=next;
        }else if(!await saveCloud(u,pw,b))return;
        if(!target.isConnected||member!==u)return;
        version++;pass=repo=account=sha='';saved=false;
        Object.assign(u,{sync:pw,status:'Saved to cloud',dirty:false,seq:0,pending:Promise.resolve()});
        closeModal();if(doc)pick(state.chats[0]||null);else render();
      }finally{b.disabled=false}
    });
  }).catch(e=>{if(target.isConnected){target.textContent=e.message;target.append(btn('Retry',accountView))}});
}
$('identity').onclick=accountView;
updateIdentity();
if(typeof window!=='undefined'){
  startUI();
  window.addEventListener('online',()=>{if(member?.dirty&&!busy)queueSync()});
  window.addEventListener('beforeunload',e=>{if(member?.dirty||member?.status==='Saving…'){e.preventDefault();e.returnValue=''}});
}

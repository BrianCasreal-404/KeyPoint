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
    if(form&&['TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_REFRESH_TOKEN','INVALID_GRANT'].includes(key))throw Object.assign(Error('Sign in again.'),{invalidLogin:true});
    const hints={EMAIL_EXISTS:'This email already has an Arco or KeyPoint account. Sign in instead.',INVALID_EMAIL:'Check the email address.',INVALID_LOGIN_CREDENTIALS:'Check your email address and password.',TOO_MANY_ATTEMPTS_TRY_LATER:'Too many attempts. Please try later.',EMAIL_NOT_FOUND:'Check your email address and password.',INVALID_PASSWORD:'Check your email address and password.',WEAK_PASSWORD:'Choose a stronger password.'};
    bad(hints[key]||([409,412].includes(status)||json.error?.status==='FAILED_PRECONDITION'?'A backup already exists or has changed. Open it before saving.':status===401?'Your session expired. Sign in again.':'Account request failed ('+status+'). Try again later.'));
  }
  return json;
}
const identity=(op,body)=>apiJSON('https://identitytoolkit.googleapis.com/v1/accounts:'+op+'?key='+firebaseWebKey,'POST',body);
const emailSlot='keypoint-remember-email-v1';
let loginGeneration=0,restorePending=false;
function savedEmail(){
  if(native)return '';
  try{return localStorage.getItem(emailSlot)||''}catch{return ''}
}
function refreshLogin(refresh){
  return apiJSON('https://securetoken.googleapis.com/v1/token?key='+firebaseWebKey,'POST',{grant_type:'refresh_token',refresh_token:refresh});
}
function saveLogin(u){
  return callMac({op:'saveLogin',uid:u.uid,refresh:u.refresh});
}
async function rememberLogin(u,enabled,password){
  if(native){
    if(enabled)await saveLogin(u);
    else await callMac({op:'forgetLogin'});
  }else if(enabled){
    localStorage.setItem(emailSlot,u.email);
    if(password&&window.PasswordCredential&&navigator.credentials?.store){
      try{await navigator.credentials.store(new PasswordCredential({id:u.email,password}))}
      catch{toast('Email remembered. Use your browser password manager to save your password.')}
    }
  }else localStorage.removeItem(emailSlot);
  u.remember=enabled;
}
async function restoreLogin(){
  if(!native||member||restorePending)return;
  const turn=++loginGeneration;
  const valid=()=>turn===loginGeneration&&!member;
  restorePending=true;
  try{
    const stored=await callMac({op:'loadLogin'});
    if(!stored||!valid())return;
    const {uid,refresh}=JSON.parse(stored);
    if(!uid||!refresh)bad('Invalid sign-in.');
    const r=await refreshLogin(refresh);
    if(!valid())return;
    if(!r.id_token||r.user_id!==uid)bad('Sign in again.');
    const user=(await identity('lookup',{idToken:r.id_token})).users?.[0];
    if(!valid())return;
    if(user?.localId!==uid||!user.emailVerified||!user.email)bad('Sign in again.');
    const u={uid,email:user.email,token:r.id_token,refresh:r.refresh_token||refresh,until:Date.now()+3300000,remember:true};
    if(u.refresh!==refresh)await saveLogin(u);
    if(!valid())return;
    member=u;remoteVersion=null;updateIdentity();
    if(!busy)render();
    toast('Signed in. Open Account to unlock encrypted history.');
  }catch(e){
    if(!valid())return;
    if(e.invalidLogin){
      try{await callMac({op:'forgetLogin'})}catch{}
      toast('Saved sign-in expired. Sign in again.');
    }else toast('Could not restore sign-in. Check your connection or sign in again.');
  }finally{restorePending=false}
}
function updateIdentity(){
  $('identity').textContent=member?'Account':'Sign in';
  $('identity').title=member?.email||'Sign in or create account';
}
function authForm(mode='login',email='',notice=''){
  loginGeneration++;
  const remembered=savedEmail();
  if(!email&&mode==='login')email=remembered;
  const create=mode==='create',reset=mode==='reset';
  const label=create?'Create account':reset?'Reset password':'Sign in';
  show(label,'<form id="authForm"><p>' + esc(notice|| (reset?'Resetting your password changes it for both Arco and KeyPoint. Enter your email to request a reset link.':create?'Already use Arco? Sign in instead. New accounts work in both KeyPoint and Arco.':'Use your Arco email and password. One account works in both apps.'))+'</p><label for="loginEmail">Email</label><input required id="loginEmail" name="username" type="email" autocomplete="username" placeholder="you@example.com" value="'+esc(email)+'">'+(reset?'':'<label for="loginPassword">Password</label><input required id="loginPassword" name="password" type="password" autocomplete="'+(create?'new-password':'current-password')+'" minlength="'+(create?10:1)+'" placeholder="'+(create?'At least 10 characters':'Enter your password')+'">')+'<button class="primary" id="doLogin">'+(reset?'Send reset link':label)+'</button></form><div class="authlinks"><button id="switchMode">'+(create||reset?'Back to sign in':'Create account')+'</button>'+(!create&&!reset?'<button id="resetMode">Forgot password?</button>':'')+'</div>');
  const field=$('loginEmail'),form=$('authForm');
  if(!create&&!reset){
    $('doLogin').insertAdjacentHTML('beforebegin','<label class="vaultConsent"><input type="checkbox" id="rememberMe">Remember me on this '+(native?'Mac':'device')+'</label><small>'+(native?'Stay signed in with Apple Keychain until you sign out or the session expires. Your encrypted chats still need their passphrase.':'Save your email here. Use your browser’s password manager to save and autofill the password.')+' Only use this on a private device.</small>');
    $('rememberMe').checked=!!remembered&&remembered===email;
    if(native||remembered){
      const clear=btn('Forget saved sign-in',run(async()=>{
        if(native)await callMac({op:'forgetLogin'});else localStorage.removeItem(emailSlot);
        if(form.isConnected){field.value='';$('loginPassword').value='';$('rememberMe').checked=false;clear.remove();$('error').textContent=native?'Saved sign-in removed.':'Saved email removed. Manage saved passwords in your browser.'}
      }));
      clear.type='button';form.append(clear);
    }
  }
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
      const password=$('loginPassword').value,remember=!!$('rememberMe')?.checked;
      const result=await identity(create?'signUp':'signInWithPassword',{email,password,returnSecureToken:true});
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
      const u={uid:user.localId,email:user.email,token:result.idToken,refresh:result.refreshToken,until:Date.now()+3300000,remember:false};
      let warning='';
      try{await rememberLogin(u,remember,password)}
      catch{warning='Device storage unavailable. Check saved sign-ins on this device.'}
      if(!form.isConnected)return;
      member=u;remoteVersion=null;updateIdentity();render();accountView();
      if(warning)problem(warning);
    }catch(e){if(form.isConnected)problem(e)}
    finally{button.disabled=false;button.textContent=label}
  };
}
async function cloud(user,method,body,query=''){
  if(Date.now()>user.until){
    const r=await refreshLogin(user.refresh);
    if(user!==member||r.user_id!==user.uid||!r.id_token)bad('Sign in again.');
    const previous=user.refresh;
    user.token=r.id_token;user.refresh=r.refresh_token||previous;user.until=Date.now()+3300000;
    if(native&&user.remember&&previous!==user.refresh){
      try{await saveLogin(user)}catch{toast('Sign in again next time. Keychain could not update.')}
    }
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
async function saveCloud(user,pw,button,snapshot=state,revision=remoteVersion){
  const ciphertext=await seal(snapshot,pw);
  if(ciphertext.length>950000)bad('Encrypted history is full. Export a copy, then remove older chats.');
  if(user!==member||button&&!button.isConnected)return false;
  const query=revision?'?currentDocument.updateTime='+encodeURIComponent(revision):'?currentDocument.exists=false';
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
async function exportVault(payload){
  if(native)return callMac({op:'export',payload});
  const link=el('a');link.href=URL.createObjectURL(new Blob([payload]));link.download='KeyPoint.keypoint';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),20000);
}
async function replaceVault(u,doc,forgot,credential,next,button){
  await u.pending;
  if(member!==u||!button.isConnected)return false;
  if(u.dirty)bad('Resolve unsaved changes before changing your passphrase.');
  const revision=u.sync?remoteVersion:doc?.updateTime;
  if(!revision)bad('Reopen Account to check your cloud backup.');
  let snapshot;
  if(forgot){
    const auth=await identity('signInWithPassword',{email:u.email,password:credential,returnSecureToken:true});
    if(!auth.idToken||auth.localId!==u.uid)bad('Account verification failed.');
    snapshot=u.sync?state:blank();
  }else{
    if(credential===next)bad('Choose a different passphrase.');
    if(u.sync){
      if(credential!==u.sync)bad('Incorrect current passphrase.');
      snapshot=state;
    }else snapshot=checkProfile(await unseal(doc.fields.ciphertext.stringValue,credential));
  }
  if(!await saveCloud(u,next,button,snapshot,revision))return false;
  if(u.sync)u.sync=next;
  return true;
}
function securityButtons(target,u,doc){
  const group=el('div',null,'authlinks');
  group.append(btn('Change passphrase',()=>securityView(u,doc,false)),btn('Forgot passphrase?',()=>securityView(u,doc,true)));
  target.append(el('h3','Security'),group);
}
function securityView(u,doc,forgot){
  const fresh=forgot&&!u.sync;
  const title=forgot?'Forgot passphrase?':'Change passphrase';
  const action=fresh?'Replace cloud backup':forgot?'Reset passphrase':'Change passphrase';
  show(title,(fresh?'<p class="vaultWarning"><strong>Start with an empty cloud workspace?</strong> This replaces all KeyPoint chats, API keys, skills and settings in the cloud. Download a copy first. It can only be opened with the old passphrase. If another device is unlocked, reset there to keep your history.</p><button id="archiveVault" class="outline">Download encrypted backup</button>':'<p>Your cloud chats, keys and skills will be kept. Use the new passphrase on your other devices. Existing exported copies still need their old passphrase.</p>')+
    (forgot?'<p>Verify '+esc(u.email)+' with your account password. Your Arco password and scores will stay the same.</p><label for="proof">Arco account password</label>':'<label for="proof">Current passphrase</label>')+
    '<input type="password" id="proof" autocomplete="'+(forgot?'current-password':'off')+'">'+passphraseWarning()+
    '<label for="nextPass">New passphrase</label><input type="password" id="nextPass" autocomplete="new-password" placeholder="At least 12 characters"><label for="repeatPass">Repeat new passphrase</label><input type="password" id="repeatPass" autocomplete="new-password">'+
    (fresh?'<label class="vaultConsent"><input type="checkbox" id="replaceConsent">I understand my old cloud history will be replaced.</label>':'')+
    '<div class="actions"><button id="cancelChange">Cancel</button><button class="primary" id="applyChange">'+action+'</button></div>');
  if(fresh)$('archiveVault').onclick=run(()=>exportVault(doc.fields.ciphertext.stringValue));
  $('cancelChange').onclick=accountView;
  $('proof').focus();
  const b=$('applyChange');
  b.onclick=run(async()=>{
    const proof=$('proof').value,next=$('nextPass').value;
    if(!proof)bad('Enter your '+(forgot?'account password.':'current passphrase.'));
    if(next.length<12||next!==$('repeatPass').value)bad('Use a matching passphrase of at least 12 characters.');
    if(forgot&&next===proof)bad('Choose a passphrase different from your account password.');
    if(fresh&&!$('replaceConsent').checked)bad('Confirm that you understand the cloud backup will be replaced.');
    if(fresh&&!confirm('Replace the KeyPoint cloud backup for '+u.email+' with an empty workspace? This cannot be undone.'))return;
    const controls=[$('close'),...$('content').querySelectorAll('input,button')];
    const cancel=$('modal').oncancel;
    $('modal').oncancel=e=>e.preventDefault();
    controls.forEach(x=>x.disabled=true);b.textContent='Saving…';$('error').textContent='';
    u.replacing=true;
    try{
      if(await replaceVault(u,doc,forgot,proof,next,b)){
        accountView();
        $('setup').before(el('p',u.sync?'Passphrase updated.':'Saved. Unlock with your new passphrase to sync.','vaultWarning'));
      }
    }finally{
      u.replacing=false;$('modal').oncancel=cancel;controls.forEach(x=>x.disabled=false);b.textContent=action;
      if(b.isConnected)$('proof').value='';
    }
  });
}
function accountView(){
  if(busy)return;
  if(!member)return authForm();
  const u=member;
  show('Account','<p>'+esc(u.email)+' · Verified</p><div id="setup"></div><hr><div class="authlinks"><button id="localProfile">Local profiles</button><button id="logout">Sign out</button></div>');
  if(native){
    const toggle=btn(u.remember?'Forget this Mac':'Remember me on this Mac',run(async()=>{
      toggle.disabled=true;
      try{await rememberLogin(u,!u.remember);if(member===u&&toggle.isConnected)accountView()}
      finally{toggle.disabled=false}
    }),'outline');
    $('setup').before(toggle);
  }
  $('localProfile').onclick=()=>{if(u.sync)return toast('Sign out before switching to another profile.');profileDialog()};
  $('logout').onclick=run(async()=>{
    await u.pending;await writing;
    if((u.dirty||(!u.sync&&!pass&&(state.chats.length||state.plugins.length||Object.keys(state.keys).length))||$('draft').value||proposals.length)&&!confirm('Unsaved changes will be lost. Sign out anyway?'))return;
    if(native){
      u.remember=false;
      try{await callMac({op:'forgetLogin'})}catch{bad('Could not remove the saved sign-in. Unlock Keychain and retry sign out.')}
    }
    loginGeneration++;u.sync=null;member=null;remoteVersion=null;pass=repo=account=sha='';saved=false;state=blank();version++;catalog.clear();closeModal();pick(null);updateIdentity();
  });
  const target=$('setup');
  if(u.sync){
    target.innerHTML='<h3>Encrypted sync</h3><p>'+esc(syncLabel())+'</p><p>Chats, model settings, skills and API keys save automatically. Reopen on another device to load the latest version.</p><div id="syncActions"></div>';
    const actions=$('syncActions');
    actions.append(btn('Export encrypted copy',run(async()=>{
      await exportVault(await seal(state,u.sync));
    }),'outline'));
    securityButtons(target,u,null);
    if(u.dirty){
      actions.append(el('p',u.failure),btn('Retry save',run(async()=>{await queueSync();if(target.isConnected)accountView()}),'primary'));
    }
    return;
  }
  target.textContent='Checking encrypted history…';
  cloud(u,'GET').then(doc=>{
    if(!target.isConnected||u!==member)return;
    target.innerHTML='<h3>'+(doc?'Unlock your history':'Turn on cloud sync')+'</h3><p>'+(doc?'Use your existing backup passphrase.':'Choose a separate passphrase.')+' Chats, API keys and skills will save automatically to your encrypted account after unlocking.</p>'+(doc?'':passphraseWarning())+passwordField()+(doc?'':'<label for="again">Repeat passphrase</label><input type="password" id="again" autocomplete="off">')+'<div class="actions"><button class="primary" id="startSync">'+(doc?'Unlock & sync':'Start syncing')+'</button></div>';
    if(doc)securityButtons(target,u,doc);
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
  restoreLogin();
  window.addEventListener('online',()=>{if(member?.dirty&&!member.replacing&&!busy)queueSync()});
  window.addEventListener('beforeunload',e=>{if(member?.replacing||member?.dirty||member?.status==='Saving…'){e.preventDefault();e.returnValue=''}});
}

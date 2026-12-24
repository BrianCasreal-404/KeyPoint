'use strict';
// Firebase web project identifier. Access is enforced by Auth and Firestore rules.
const firebaseWebKey='AIzaSyAjp1DW9DXH1ynpnN5czjHObpfXspMnhb0';

async function apiJSON(url,method,body,token){
  const headers={};
  if(token)headers.Authorization='Bearer '+token;
  if(body)headers['Content-Type']='application/json';
  let status,text;
  try{
    if(native)({status,text}=await callMac({op:'request',id:crypto.randomUUID(),method,url,headers,body:body?JSON.stringify(body):''}));
    else{
      const res=await fetch(url,{method,body:body?JSON.stringify(body):undefined,headers,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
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
function accountView(){
  if(busy)return;
  if(!member)return authForm();
  const user=member;
  show('KeyPoint & Arco account','<p>'+esc(user.email)+' · Verified</p><h3>Encrypted backup</h3><p>Save your chats, skills and API keys to your account. Use a separate profile passphrase to protect them. Password resets cannot recover this passphrase.</p>'+(!pass?passwordField():'<p>Saving uses the unlocked profile’s passphrase. Opening another backup requires its own passphrase.</p><label for="password">Backup passphrase for opening</label><input id="password" type="password" autocomplete="off" placeholder="Leave blank to use current passphrase">')+'<div class="actions"><button class="outline" id="downloadVault">Open backup</button><button class="primary" id="uploadVault">Save backup</button></div><hr><div class="authlinks"><button id="localProfile">Local profile</button><button id="logout">Sign out</button></div>');
  $('localProfile').onclick=profileDialog;
  $('logout').onclick=run(async()=>{
    if(!pass&&(state.chats.length||state.plugins.length||Object.keys(state.keys).length||$('draft').value)&&!confirm('Sign out and clear this unsaved session?'))return;
    await writing;if(pass&&!saved)bad('Export your profile before signing out.');
    member=null;remoteVersion=null;pass=repo=account=sha='';saved=false;state=blank();version++;catalog.clear();closeModal();pick(null);updateIdentity();
  });
  const upload=$('uploadVault'),download=$('downloadVault');
  const action=async save=>{
    const pw=save&&pass?pass:$('password').value||pass;
    if(pw.length<12)bad('Use a separate profile passphrase of at least 12 characters.');
    upload.disabled=download.disabled=true;$('error').textContent='';
    try{
      if(save){
        if(!pass){
          show('Confirm backup','<p>This saves the current workspace, including API keys, as an encrypted account backup. Keep this passphrase safe.</p><label for="repeatPass">Repeat profile passphrase</label><input id="repeatPass" autocomplete="off" type="password"><div class="actions"><button id="cancelBackup">Back</button><button id="confirmBackup" class="primary">Save encrypted backup</button></div>');
          $('cancelBackup').onclick=accountView;
          $('confirmBackup').onclick=run(async e=>{
            if($('repeatPass').value!==pw)bad('Passphrases do not match.');
            const b=e.currentTarget;b.disabled=true;
            try{await saveCloud(user,pw,b)}finally{b.disabled=false}
          });
        }else if(confirm('Save the unlocked profile including API keys as an encrypted backup for '+user.email+'?'))await saveCloud(user,pw,upload);
      }else{
        const doc=await cloud(user,'GET');
        if(!download.isConnected)return;
        if(!doc)bad('No backup yet. Save a backup on your first device.');
        const next=checkProfile(await unseal(doc.fields.ciphertext.stringValue,pw));
        if(!download.isConnected||!confirm('Open this backup and replace your current session? Your existing local save will stay on disk until you explicitly create a local profile.'))return;
        version++;await writing;if(!download.isConnected)return;
        remoteVersion=doc.updateTime;state=next;pass=repo=account=sha='';saved=false;closeModal();pick(state.chats[0]||null);toast('Backup opened. Save changes from Account.');
      }
    }finally{upload.disabled=download.disabled=false}
  };
  upload.onclick=run(()=>action(true));download.onclick=run(()=>action(false));
}
async function saveCloud(user,pw,button){
  const ciphertext=await seal(state,pw);
  if(ciphertext.length>950000)bad('Backup too large. Export an encrypted file instead.');
  if(!button.isConnected)return;
  const query=remoteVersion?'?currentDocument.updateTime='+encodeURIComponent(remoteVersion):'?currentDocument.exists=false';
  const doc=await cloud(user,'PATCH',{fields:{ciphertext:{stringValue:ciphertext}}},query);
  if(member===user)remoteVersion=doc.updateTime;
  if(button.isConnected){closeModal();toast('Encrypted backup saved to your KeyPoint account.')}
}
$('identity').onclick=accountView;
updateIdentity();

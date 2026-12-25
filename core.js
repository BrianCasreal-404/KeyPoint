'use strict';
const kimiCodeModels=['kimi-for-coding','k3','k3-256k','k3.1-pro','k3.1-pro-highspeed','kimi-for-coding-highspeed'];
const isKimiCode=provider=>provider.startsWith('Kimi Code (');
const services = {
  OpenAI:['https://api.openai.com/v1','gpt-5.4-mini','gpt-5.4','gpt-6.3-astra'],
  Anthropic:['https://api.anthropic.com/v1','claude-haiku-4-5','claude-sonnet-4-6'],
  Gemini:['https://generativelanguage.googleapis.com/v1beta','gemini-3.5-flash-lite','gemini-3.8-flash'],
  DeepSeek:['https://api.deepseek.com','deepseek-flash','deepseek-pro'],
  OpenRouter:['https://openrouter.ai/api/v1','openai/gpt-5.4-mini','anthropic/claude-sonnet-4.6'],
  Groq:['https://api.groq.com/openai/v1','llama-3.3-70b-versatile'],
  Mistral:['https://api.mistral.ai/v1','mistral-small-latest'],
  'Kimi Code (China)':['https://api.kimi.com/coding/v1',...kimiCodeModels],
  'Kimi Code (International)':['https://api.kimi.ai/coding/v1',...kimiCodeModels],
  'Kimi (International)':['https://api.moonshot.ai/v1','kimi-k3.1-pro'],
  'Kimi (China)':['https://api.moonshot.cn/v1','kimi-k3.1-pro'],
  Custom:['','']
};
const utf = new TextEncoder(), decode=b=>new TextDecoder().decode(b);
const native = globalThis.webkit?.messageHandlers?.keypoint;
const callMac = data => native.postMessage(data);
const bad=message=>{throw Error(message)};
function baseFor(p,url=''){
  if(!Object.hasOwn(services,p))bad('Unknown provider.');
  if(p!=='Custom')return services[p][0];
  const u=new URL(url.trim());
  if(u.protocol!=='https:'||u.search||u.hash||u.username||u.password||u.port||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname))bad('Use a public HTTPS API base URL without credentials or parameters.');
  return u.href.replace(/\/chat\/completions\/?$/,'').replace(/\/+$/,'');
}
function connectionKey(provider,raw){
  const value=raw.trim();
  if(!provider.startsWith('Kimi (')&&!isKimiCode(provider))return value;
  const key=value.replace(/^(?:Authorization:\s*)?Bearer\s+/i,'').trim()
    .replace(/^(['"])(.+)\1$/,'$2').trim();
  if(/^(proj[-_]|key[-_]|https?:)/i.test(key))bad('Paste the secret key shown at creation. This appears to be an ID or link.');
  if(key.includes('...'))bad('Copy the full key shown at creation. This one is shortened.');
  if(/[•…*]/.test(key))bad('Paste the complete API key from your console. The masked preview cannot be used.');
  return key;
}
function auth(p,k){
  if(!/^[!-~]{6,4096}$/.test(k))bad('Paste a valid key without spaces or a Bearer prefix.');
  if(p==='Gemini')return {'x-goog-api-key':k};
  if(p==='Anthropic')return {'x-api-key':k,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'};
  return {Authorization:'Bearer '+k};
}
function httpError(n){
  const reason={400:'Check the model ID and request.',401:'Check your credentials.',402:'Check API credits.',403:'Access denied. Check permissions.',404:'Model, endpoint or file not found.',409:'A newer version exists. Load it before saving.',422:'Check the selected resource or saved version.',429:'Rate limit or quota reached.'};
  return 'HTTP '+n+' · '+(reason[n]||'The service could not complete this request.');
}
async function request(url,{method='GET',headers={},data,signal,allow404=false,plain=false}={}){
  let text,status;
  if(data!==undefined)headers={...headers,'Content-Type':'application/json'};
  const body=data===undefined?undefined:JSON.stringify(data);
  try{
    if(native){
      const id=crypto.randomUUID();
      signal?.addEventListener('abort',()=>callMac({op:'cancel',id}).catch(()=>{}),{once:true});
      ({text,status}=await callMac({op:'request',id,url,headers,method,body:body||''}));
    }else{
      const r=await fetch(url,{method,headers,body,signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
      status=r.status;
      text=await r.text();
    }
  }catch{
    bad(signal?.aborted?'Stopped.':native?'Could not reach the service. Check the endpoint and network.':'Connection blocked or unavailable. Some providers require the Mac app because of browser restrictions.');
  }
  if(status===404&&allow404)return null;
  if(status<200||status>=300)bad(httpError(status));
  if(text.length>20000000)bad('Response too large.');
  if(plain)return text;
  try{return JSON.parse(text)}catch{bad('Expected JSON from this service.')}
}
function modelList(p,obj){
  return (p==='Gemini' ? (obj.models||[]).filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name.replace(/^models\//,'')) :
    (obj.data||[]).map(m=>m.id)).filter(m=>typeof m==='string'&&/^[\w.\/:@-]{1,200}$/.test(m)&&!/(embedding|moderation|whisper|dall-e|tts-|image-gen|transcribe|realtime|^sora|text-to-speech)/i.test(m));
}
async function detect(p,base,key,signal){
  let page='',list=[];
  for(let i=0;i<8;i++){
    const url=base+'/models'+(p==='Gemini'?'?pageSize=1000'+(page?'&pageToken='+encodeURIComponent(page):''):p==='Anthropic'?'?limit=100'+(page?'&after_id='+encodeURIComponent(page):''):'');
    const result=await request(url,{headers:auth(p,key),signal});
    list.push(...modelList(p,result));
    page=p==='Gemini'?result.nextPageToken:p==='Anthropic'&&result.has_more?result.last_id:'';
    if(!page)break;
  }
  if(!list.length)bad('No chat models listed. Enter the exact model ID manually.');
  return [...new Set(list)].sort();
}
function chatBody(p,model,turns){
  if(!/^[\w.\/:@-]{1,200}$/.test(model)||model.includes('..')||/^sk-/i.test(model))bad('Check the model ID.');
  if(p==='OpenAI')return ['/responses',{model,input:turns,store:false}];
  if(p==='Anthropic')return ['/messages',{model,messages:turns,max_tokens:4096}];
  if(p==='Gemini'){
    if(!/^[\w.-]+$/.test(model))bad('Use just the Gemini model ID.');
    return ['/models/'+model+':generateContent',{contents:turns.map(t=>({role:t.role==='user'?'user':'model',parts:[{text:t.content}]}))}];
  }
  return ['/chat/completions',{model,messages:turns}];
}
function parseReply(p,a){
  let text,tokens=a.usage?.total_tokens;
  if(p==='OpenAI')text=a.output?.filter(x=>x.type==='message').flatMap(x=>x.content.map(c=>c.text||c.refusal)).join('\n');
  else if(p==='Anthropic'){text=a.content?.filter(x=>x.type==='text').map(x=>x.text).join('\n');tokens=(a.usage?.input_tokens||0)+(a.usage?.output_tokens||0)}
  else if(p==='Gemini'){text=a.candidates?.[0].content?.parts?.filter(x=>!x.thought).map(x=>x.text).join('\n');tokens=a.usageMetadata?.totalTokenCount}
  else text=a.choices?.[0]?.message?.content;
  if(typeof text!=='string'||!text.trim())bad('No text returned. Try a different chat model.');
  return {text,tokens};
}
function b64(bytes){
  let result='';for(let i=0;i<bytes.length;i+=8192)result+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(result);
}
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function derive(pass,salt){
  if(pass.length<12)bad('Use a passphrase of at least 12 characters.');
  const base=await crypto.subtle.importKey('raw',utf.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(value,pass){
  const salt=random(16),iv=random(12);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(pass,salt),utf.encode(JSON.stringify(value)));
  return JSON.stringify({format:'KeyPoint-1',iv:b64(iv),salt:b64(salt),data:b64(new Uint8Array(cipher))});
}
async function unseal(payload,pass){
  try{
    const a=JSON.parse(payload);
    if(a.format!=='KeyPoint-1')bad('format');
    return JSON.parse(decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(a.iv)},await derive(pass,un64(a.salt)),un64(a.data))));
  }catch{bad('Incorrect passphrase or damaged KeyPoint file.')}
}
function githubFile(input){
  const u=new URL(input);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)bad('Use the public GitHub file URL without parameters.');
  let parts=u.pathname.split('/').slice(1);
  if(u.hostname==='github.com'&&parts[2]==='blob')parts.splice(2,1);
  else if(u.hostname!=='raw.githubusercontent.com')bad('Use a GitHub file link, not a repository home page.');
  if(parts.length<4||parts.some(x=>!x||x==='..'||!/^[\w.%@+-]+$/.test(x))||!/\.(md|json)$/i.test(parts.at(-1)))bad('Choose SKILL.md or a JSON plugin file.');
  return 'https://raw.githubusercontent.com/'+parts.join('/');
}
function plugin(source,url){
  if(!source.trim()||source.length>40000)bad('Choose a nonempty file under 40,000 characters.');
  if(url.endsWith('.json')){
    const p=JSON.parse(source);
    if(typeof p.name!=='string'||typeof p.instructions!=='string'||!p.instructions.trim()||Object.keys(p).some(k=>!['name','description','instructions','starter'].includes(k)))bad('Expected a KeyPoint JSON prompt plugin. Executable plugins are unsupported.');
    return {name:p.name.slice(0,64),body:p.instructions,starter:String(p.starter||'').slice(0,500),url};
  }
  const name=source.match(/^name:\s*['"]?([^'"\n\r]+)/mi)?.[1]||source.match(/^#\s+(.+)$/m)?.[1]||url.split('/').at(-2);
  return {name:name.trim().slice(0,64),body:source,starter:'',url};
}
async function privateRepo(repo,token){
  if(!/^[\w-]+\/[\w.-]+$/.test(repo)||repo.endsWith('/..')||!/^github_pat_[\w]+$/.test(token))bad('Enter owner/repository and a fine-grained GitHub token.');
  const headers=auth('GitHub',token),root='https://api.github.com/repos/'+repo;
  const who=await request('https://api.github.com/user',{headers});
  if(repo.split('/')[0].toLowerCase()!==who.login.toLowerCase())bad('Choose your own private repository.');
  const meta=await request(root,{headers});
  if(meta.visibility!=='private'||meta.fork||meta.archived||meta.owner?.id!==who.id)bad('Use a dedicated private, non-fork repository that you own.');
  const url=root+'/contents/keypoint-vault.json';
  return {login:who.login,read:()=>request(url,{headers,allow404:true}),write:(encrypted,sha)=>{
    if(encrypted.length>900000)bad('Vault too large for GitHub sync. Export a file instead.');
    return request(url,{headers,method:'PUT',data:{message:'Save encrypted KeyPoint profile',content:b64(utf.encode(encrypted)),sha}});
  }};
}

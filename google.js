'use strict';
const params=new URLSearchParams(location.hash.slice(1)),nonce=params.get('nonce'),mail=params.get('service')==='gmail';
const note=document.getElementById('note'),button=document.getElementById('allow');
function finish(data){window.opener?.postMessage({...data,nonce},location.origin);window.close()}
async function receive(result){
  if(!result.access_token)return finish({error:'Google authorization was not granted.'});
  note.textContent='Retrieving items for review…';
  async function get(url){
    const r=await fetch(url,{headers:{Authorization:'Bearer '+result.access_token},redirect:'error',credentials:'omit',cache:'no-store'});
    if(!r.ok)throw Error('Google API request failed ('+r.status+'). Check permissions and the enabled API.');
    return r.json();
  }
  try{
    if(mail){
      const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
      const data=await get(base+'?labelIds=INBOX&maxResults=8&fields=messages(id)');
      const items=await Promise.all((data.messages||[]).map(async m=>{
        const a=await get(base+'/'+encodeURIComponent(m.id)+'?format=full&fields=snippet,payload(headers(name,value))');
        return (a.payload?.headers||[]).filter(h=>/^(From|Subject|Date)$/i.test(h.name)).map(h=>h.name+': '+h.value).join('\n')+'\n\n'+(a.snippet||'');
      }));
      finish({items});
    }else{
      const a=await get('https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10&singleEvents=true&orderBy=startTime&timeMin='+encodeURIComponent(new Date().toISOString())+'&fields=items(summary,start,end)');
      finish({items:(a.items||[]).map(x=>(x.summary||'Event')+'\n'+(x.start.dateTime||x.start.date)+' – '+(x.end.dateTime||x.end.date))});
    }
  }catch(e){finish({error:e.message})}
}
if(window.google?.accounts?.oauth2&&window.opener){
  const client=google.accounts.oauth2.initTokenClient({client_id:params.get('client'),scope:'https://www.googleapis.com/auth/'+(mail?'gmail.readonly':'calendar.events.readonly'),include_granted_scopes:false,callback:receive,error_callback:()=>finish({error:'Sign-in was closed or blocked.'})});
  note.textContent='Read-only access to '+(mail?'Gmail':'Google Calendar')+'. Review an item before adding it to a chat.';
  button.disabled=false;button.onclick=()=>client.requestAccessToken();
}else note.textContent='Unable to load Google sign-in. Open this page from Connections in KeyPoint.';

'use strict';
// Model text is never inserted as HTML. External links require a click.
function inlineText(node,line,depth=0){
  if(depth>2){node.append(line);return}
  const tokens=/\x60([^\x60]+)\x60|\*\*([^*]+)\*\*|~~([^~]+)~~|!?\[([^\]]*)\]\((https:\/\/[^\s)]+)\)|\*([^*]+)\*/g;
  let pos=0;
  for(const m of line.matchAll(tokens)){
    node.append(line.slice(pos,m.index));pos=m.index+m[0].length;
    if(m[1])node.append(el('code',m[1]));
    else if(m[5]){
      try{
        const url=new URL(m[5]);
        if(url.protocol!=='https:'||url.username||url.password)throw Error();
        const a=el('a',(m[0][0]==='!'?'View image · ':'')+(m[4]||url.host));
        a.href=url.href;a.title=url.href;a.rel='noopener noreferrer';if(!native)a.target='_blank';
        node.append(a);
      }catch{node.append(m[0])}
    }else{
      const tag=el(m[2]?'strong':m[3]?'del':'em');inlineText(tag,m[2]||m[3]||m[6],depth+1);node.append(tag);
    }
  }
  node.append(line.slice(pos));
}
function markdown(text){
  const root=el('div',null,'markdown'),lines=text.replace(/\r\n?/g,'\n').split('\n');
  let last=null;
  const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim());
  for(let i=0;i<lines.length;i++){
    const raw=lines[i],s=raw.trim();
    if(!s){last=null;continue}
    const fence=s.match(/^(\x60{3,}|~{3,})/);
    if(fence){
      const body=[];
      while(++i<lines.length&&lines[i].trim()!==fence[1])body.push(lines[i]);
      const pre=el('pre'),code=body.join('\n');pre.append(copyButton(code),el('code',code));root.append(pre);last=null;continue;
    }
    if(s.includes('|')&&lines[i+1]?.includes('|')&&cells(lines[i+1]).every(x=>/^:?-{3,}:?$/.test(x))){
      const scroll=el('div',null,'tableScroll'),table=el('table');
      function rowOf(line,type){const tr=el('tr');for(const c of cells(line)){const td=el(type);inlineText(td,c);tr.append(td)}table.append(tr)}
      rowOf(s,'th');i++;
      while(lines[i+1]?.includes('|'))rowOf(lines[++i],'td');
      scroll.append(table);root.append(scroll);last=null;continue;
    }
    const heading=s.match(/^(#{1,6})\s+(.+)$/),list=s.match(/^([-*+]|\d+[.)])\s+(.+)$/);
    if(heading){
      const h=el('h'+heading[1].length);inlineText(h,heading[2].replace(/\s+#+$/,''));root.append(h);last=null;
    }else if(/^(-{3,}|\*{3,}|_{3,})$/.test(s)){root.append(el('hr'));last=null}
    else if(list){
      const type=/^\d/.test(list[1])?'ol':'ul';
      if(last?.localName!==type){last=el(type);if(type==='ol')last.start=parseInt(list[1],10);root.append(last)}
      const li=el('li');inlineText(li,list[2]);last.append(li);
    }else{
      const type=s.startsWith('>')?'blockquote':'p';
      if(last?.localName!==type){last=el(type);root.append(last)}else last.append(el('br'));
      inlineText(last,s.replace(/^>\s?/,''));
    }
  }
  return root;
}

const imageDefaults={OpenAI:'gpt-image-2.6-flare',Gemini:'gemini-3.1-flash-image',OpenRouter:'openai/gpt-image-2.6-flare'};
const originals=new WeakMap();
function imageRequest(provider,model,prompt){
  if(!Object.hasOwn(imageDefaults,provider)||!/^[-\w.:/]{1,140}$/.test(model)||model.includes('..'))bad('Check the image model ID.');
  if(provider==='Gemini'){
    const [path,data]=chatBody(provider,model,[{role:'user',content:prompt}]);
    data.generationConfig={responseModalities:['TEXT','IMAGE']};
    return [path,data];
  }
  return ['/images/generations',{model,prompt,n:1}];
}
function imageBytes(a){
  const bytes=a.data?.[0]?.b64_json||a.output?.find(x=>x.type==='image_generation_call')?.result||
    a.candidates?.[0]?.content?.parts?.find(x=>!x.thought&&x.inlineData?.data)?.inlineData.data;
  const data=bytes||a.choices?.[0]?.message?.images?.[0]?.image_url?.url?.split(',')[1];
  if(typeof data!=='string'||data.length>20000000||/[^A-Za-z0-9+/=]/.test(data))return;
  const kind=data.startsWith('iVBORw0KGgo')?'png':data.startsWith('/9j/')?'jpeg':data.startsWith('UklGR')?'webp':'';
  if(kind)return 'data:image/'+kind+';base64,'+data;
}
async function attachPicture(turn,src){
  const img=new Image();img.src=src;await img.decode();
  originals.set(turn,src);
  const canvas=document.createElement('canvas'),scale=Math.min(1,240/Math.max(img.width,img.height));
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);turn.preview=canvas.toDataURL('image/jpeg',0.7);
}
function showPicture(a,turn){
  const full=originals.get(turn),src=full||turn.preview;
  if(typeof src!=='string'||!/^data:image\/(jpeg|png|webp);base64,/.test(src))return;
  const img=el('img',null,'generated');img.alt='Generated image';img.src=src;
  const save=btn(full?'Save image':'Save preview',run(async()=>{
    if(native)return callMac({op:'saveImage',data:src.split(',')[1]});
    const link=el('a');link.href=src;link.download='KeyPoint.'+src.split(';')[0].split('/')[1];link.click();
  }),'outline');
  a.append(img,save,el('small',full?'Only a preview goes into saved history. Save the original before leaving.':'Saved preview','imageNote'));
}
function imageDialog(){
  const model=imageDefaults[state.p],can=!!model&&!!keyFor();
  show('Images','<label for="imagePrompt">Subject or prompt</label><textarea id="imagePrompt" rows="3" placeholder="Kyoto at sunset"></textarea><h3>Find photos</h3><p>Search Wikimedia Commons with the text above. Open a result for the original, creator and license.</p><button class="outline" id="findPhoto">Search photos</button><div id="photos"></div><hr><h3>Create an image</h3>'+
    (can?'<label for="imageModel">'+esc(state.p)+' image model</label><input id="imageModel"><p>Only this prompt goes to your provider. Image generation may cost extra. Save the full image before leaving.</p><button class="primary" id="generate">Generate image</button>':'<p>Connect an OpenAI, Gemini or OpenRouter key with image access.</p><button id="imageConnect" class="outline">Connect a provider</button>'));
  const input=$('imagePrompt');input.value=$('draft').value;input.focus();
  function prompt(){
    const s=input.value.trim();
    if(!s||Object.values(state.keys).some(x=>x&&s.includes(x)))bad('Enter a prompt without any API keys.');
    return s;
  }
  $('findPhoto').onclick=run(async e=>{
    const q=prompt(),target=$('photos'),b=e.currentTarget;
    if(q.length>200)bad('Use a short search term under 200 characters.');
    const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:q+' filetype:bitmap',gsrnamespace:6,gsrlimit:6,prop:'imageinfo',iiprop:'url',iiurlwidth:500,format:'json',origin:'*'});
    b.disabled=true;target.textContent='Searching…';$('error').textContent='';
    try{
      const result=await request('https://commons.wikimedia.org/w/api.php?'+params);
      target.replaceChildren();
      for(const page of Object.values(result.query?.pages||{}).sort((a,b)=>a.index-b.index)){
        const info=page.imageinfo?.[0];
        if(!['https://upload.wikimedia.org/','https://thumb.wikimedia.org/'].some(host=>info?.thumburl?.startsWith(host))||!info.descriptionurl?.startsWith('https://commons.wikimedia.org/'))continue;
        const link=el('a'),img=el('img');img.alt=page.title.slice(5);img.referrerPolicy='no-referrer';img.src=info.thumburl;
        link.href=info.descriptionurl;link.rel='noopener noreferrer';if(!native)link.target='_blank';
        link.append(img,el('small',img.alt));target.append(link);
      }
      if(!target.children.length)target.textContent='No photos found. Try another search.';
    }finally{b.disabled=false;if(target.textContent==='Searching…')target.textContent=''}
  });
  if(!can){$('imageConnect').onclick=modelDialog;return}
  $('imageModel').value=model;
  $('generate').onclick=run(async()=>{
    const text=prompt(),id=$('imageModel').value.trim();
    if(Object.values(state.keys).some(x=>x&&id.includes(x)))bad('Remove keys from the model ID.');
    const [path,data]=imageRequest(state.p,id,text);
    if(agentEnabled)bad('Disconnect the code agent before generating an image.');
    closeModal();busy=new AbortController();stepLabel='Creating image…';render();
    try{
      const response=await request(state.base+path,{method:'POST',headers:auth(state.p,keyFor()),data,signal:busy.signal});
      const image=imageBytes(response);
      if(!image)bad('No image returned. Check your prompt and image model access.');
      const reply={role:'assistant',model:id,content:'Generated image'};
      await attachPicture(reply,image);busy.signal.throwIfAborted();
      if(!current){current={p:state.p,base:state.base,model:state.model,turns:[]};state.chats.unshift(current)}
      current.turns.push({role:'user',content:text},reply);
      if($('draft').value.trim()===text){$('draft').value='';fit()}
      persist();
    }catch(e){if(!$('draft').value)$('draft').value=text;fit();throw e}
    finally{busy=null;stepLabel='';render()}
  });
}

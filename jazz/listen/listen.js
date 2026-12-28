'use strict';
const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const icons = {
  books:'M3 4v16M8 4v16M13 5l5 15M16 4l5 15',
  settings:'M4 7h7m4 0h5M4 17h3m4 0h9M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  code:'M7 6l-6 6 6 6M17 6l6 6-6 6M14 4l-4 16',
  plus:'M5 12h14M12 5v14', close:'M6 6l12 12M18 6L6 18',
  play:'M7 4L20 12 7 20Z',pause:'M6 5h4v14H6zM14 5h4v14h-4z',
  share:'M12 15V2M7 7l5-5 5 5M5 10H3v11h18V10h-2',
  download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
  arrow:'M6 18 18 6M7 6h11v11', wave:'M2 10v4m5-9v14M12 2v20m5-16v12m5-9v6',
  back:'M7 1v5h5M7 6a9 9 0 1 1-3 4',skip:'M17 1v5h-5m5 0a9 9 0 1 0 3 4'
};
function icon(el,key){
  const jump = key==='back'||key==='skip';
  const size = jump||key==='play'||key==='pause'?29:el.closest('.actions')?22:19;
  const fill = key==='play'||key==='pause'?'currentColor':'none';
  el.innerHTML='<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+fill+'"><path stroke="currentColor" stroke-width="'+(jump?1.55:2)+'" stroke-linecap="round" stroke-linejoin="round" d="'+icons[key]+'"/>'+
    (jump?'<text x="12" y="16.7" text-anchor="middle" font-weight="bold" fill="currentColor" font-size="9">15</text>':'')+'</svg>';
}
all('[data-icon]').forEach(el=>icon(el,el.dataset.icon));
const api='/workbench/api/v1/workbench/episodes';
const audio=$('#audio'),seek=$('#seek'),canvas=$('canvas');
let library=[],current,tab='chapters',toastTimeout,poll,unavailable=false;
const params=new URLSearchParams(location.search);
let pending=params.get('episode');
const time = s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const create=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text)el.textContent=text;
  return el;
};
function toast(message){
  const el=$('dialog[open]')||document.body;
  el.append($('#toast'));
  $('#toast').hidden=false;
  $('#toast').textContent=message;
  clearTimeout(toastTimeout);
  toastTimeout=setTimeout(()=>$('#toast').hidden=true,3200);
}
function waveform(){
  if(!current)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,r=devicePixelRatio;
  canvas.width=w*r;canvas.height=h*r;
  const ctx=canvas.getContext('2d');
  ctx.scale(r,r);
  const peaks=current.episode.peaks,max=Math.max(1,...peaks),n=Math.floor(w/4.3);
  for(let i=0;i<n;i++){
    const height=Math.max(3,peaks[Math.floor(i*peaks.length/n)]/max*h);
    ctx.fillStyle=i/n<=audio.currentTime/current.episode.duration?'#244cf2':'#b4bac8';
    ctx.beginPath();
    ctx.roundRect(i*w/n,(h-height)/2,2.6,height,1.3);
    ctx.fill();
  }
}
new ResizeObserver(waveform).observe(canvas);
function update(){
  if(!current)return;
  const t=audio.currentTime;
  const index=current.episode.chapters.findLastIndex(c=>c.start<=t);
  all('#panel button').forEach((button,i)=>{
    button.classList.toggle('active',i===index);
    const tag=button.querySelector('.idx');
    if(i===index)icon(tag,'wave');
    else tag.textContent=String(i+1).padStart(2,'0');
  });
  seek.value=t;
  seek.setAttribute('aria-valuetext',time(t));
  $('#elapsed').textContent=time(t);
  waveform();
}
function save(){
  if(current&&audio.readyState>0)localStorage.setItem('frequency:'+current.id,audio.ended?0:audio.currentTime);
}
function play(){audio.play().catch(()=>toast('Unable to play audio. Check your connection or sign in again.'))}
function jump(t){audio.currentTime=Math.min(current.episode.duration,Math.max(t,0));update()}
function show(item){
  save();
  audio.pause();
  current=item;
  const e=item.episode,pilot=item.id==='pilot';
  $('#title').textContent=e.title;
  document.title=e.title+' · Frequency';
  $('#summary').textContent=e.summary;
  $('#number').textContent='Episode '+String(item.number).padStart(3,'0');
  $('#runtime').textContent=Math.round(e.duration/60)+' min';
  $('#end').textContent=time(e.duration);
  $('#cover').src=pilot?api+'/pilot/cover.jpg':'frequency.svg';
  $('#cover').alt=pilot?'A mechanical quadruped leaping over a wireframe landscape':'Frequency';
  $('#video').hidden=!pilot&&!e.video;
  $('#video').href=pilot?api+'/pilot/pilot.mp4':api+'/audio/'+item.id+'?video&download';
  $('#videoMessage').textContent=item.brief?.video&&!e.video?'Video export failed. Your audio is available.':'';
  seek.max=e.duration;
  audio.src=pilot?api+'/pilot/pilot.mp3':api+'/audio/'+item.id;
  $('#download').href=audio.src+(pilot?'':'?download');
  const saved=Number(localStorage.getItem('frequency:'+item.id));
  if(saved>0&&saved<e.duration-2)audio.currentTime=saved;
  audio.playbackRate=Number(localStorage.getItem('frequencySpeed'))||1;
  $('#speed').textContent=audio.playbackRate+'×';
  if('mediaSession' in navigator&&window.MediaMetadata){
    navigator.mediaSession.metadata=new MediaMetadata({title:e.title,artist:'Frequency',artwork:[{src:$('#cover').src}]});
    for(const [key,fn] of Object.entries({play,pause:()=>audio.pause(),seekbackward:()=>jump(audio.currentTime-15),seekforward:()=>jump(audio.currentTime+15),seekto:x=>jump(x.seekTime)})){
      try{navigator.mediaSession.setActionHandler(key,fn)}catch{}
    }
  }
  renderPanel();
}
function renderPanel(){
  const panel=$('#panel');
  panel.replaceChildren();
  all('[data-tab]').forEach(el=>{
    el.classList.toggle('active',el.dataset.tab===tab);
    el.setAttribute('aria-pressed',el.dataset.tab===tab);
  });
  if(tab==='sources'){
    current.episode.sources.forEach((s,i)=>{
      if(!/^https:\/\//i.test(s.url))return;
      const a=create('a',null,'row'),arrow=create('i');
      a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';
      icon(arrow,'arrow');
      a.append(create('span',String(i+1).padStart(2,'0'),'idx'),create('span',s.title),arrow);
      panel.append(a);
    });
  }else current.episode.chapters.forEach(c=>{
    const row=create('button',null,'row');
    row.append(create('span',null,'idx'),create('span',c.title),create('span',time(c.start),'stamp'));
    row.onclick=()=>{jump(c.start);play()};
    panel.append(row);
    if(tab==='transcript')panel.append(create('p',c.text));
  });
  update();
}
all('[data-tab]').forEach(el=>el.onclick=()=>{tab=el.dataset.tab;renderPanel()});
audio.ontimeupdate=()=>{update();save()};
audio.onpause=audio.onplay=()=>{
  $('#play').setAttribute('aria-label',audio.paused?'Play':'Pause');
  icon($('#play'),audio.paused?'play':'pause');
};
audio.onended=save;
window.addEventListener('pagehide',save);
$('#play').onclick=()=>audio.paused?play():audio.pause();
$('#back').onclick=()=>jump(audio.currentTime-15);
$('#skip').onclick=()=>jump(audio.currentTime+15);
seek.oninput=()=>jump(+seek.value);
$('#speed').onclick=()=>{
  const speeds=[1,1.25,1.5,1.75,2,.75];
  audio.playbackRate=speeds[(speeds.indexOf(audio.playbackRate)+1)%speeds.length];
  localStorage.setItem('frequencySpeed',audio.playbackRate);
  $('#speed').textContent=audio.playbackRate+'×';
};
async function copy(text){
  try{await navigator.clipboard.writeText(text);toast('Copied to clipboard')}
  catch{window.prompt('Copy this text',text)}
}
const link=()=>location.origin+location.pathname;
$('#share').onclick=async()=>{
  const url=link()+'?episode='+current.id;
  if(!navigator.share)return copy(url);
  try{await navigator.share({title:current.episode.title,url})}catch(err){if(err.name!=='AbortError')copy(url)}
};
function settings(){
  return JSON.parse(localStorage.getItem('frequencySettings')||'null')||{length:'10 minutes',style:'Tell a story through specific problems and discoveries. Connect the early history to what’s happening now.'};
}
function openDialog(id){
  if(id==='create'){
    $('#length').value=settings().length;
    $('#direction').value=settings().style;
  }
  if(id==='channel'){
    $('#defaultLength').value=settings().length;
    $('#style').value=settings().style;
  }
  if(id==='library')refresh();
  if(id==='agents')loadKeys();
  $('#'+id).showModal();
}
all('dialog').forEach(d=>{
  const x=create('button',null,'close');
  icon(x,'close');x.setAttribute('aria-label','Close');x.onclick=()=>d.close();d.append(x);
});
all('[data-open]').forEach(b=>b.onclick=()=>openDialog(b.dataset.open));
$('#channel form').onsubmit=event=>{
  event.preventDefault();
  localStorage.setItem('frequencySettings',JSON.stringify({length:$('#defaultLength').value,style:$('#style').value}));
  $('#channel').close();toast('Preferences saved');
};
$('#copy').onclick=()=>copy(link()+'?topic='+encodeURIComponent($('#seed').value||$('#seed').placeholder));
$('#example').textContent='curl "https://workbench-331771642948.us-central1.run.app/v1/workbench/episodes" -H "Authorization: Bearer $EPISODE_SUBMIT_TOKEN" -H "Content-Type: application/json" -d \'{"topic":"Erwin Coumans and Bullet Physics","minutes":10,"video":true}\'';
$('#copyCode').onclick=()=>copy($('#example').textContent);
function choose(item){
  pending=null;
  history.replaceState(null,'','?episode='+item.id);
  $('#library').close();
  $('#notice').hidden=true;
  show(item);window.scrollTo(0,0);
}
function renderLibrary(){
  $('#episodes').replaceChildren();
  // Hide failed duplicates once the same brief has been resubmitted.
  const newer=new Set();
  for(const item of library){
    const key=JSON.stringify(item.brief);
    if(item.status==='failed'&&newer.has(key))continue;
    newer.add(key);
    const ready=item.status==='ready';
    const row=create(ready?'button':'div',null,'row');
    row.append(create('span',item.episode?.title||item.brief.topic),create('small',ready?time(item.episode.duration):item.problem||item.status));
    if(ready)row.onclick=()=>choose(item);
    if(item.status==='failed'){
      const retry=create('button','Edit');
      retry.onclick=()=>{
        $('#library').close();openDialog('create');
        $('#includeVideo').checked=item.brief.video;$('#topic').value=item.brief.topic;$('#direction').value=item.brief.direction;
        $('#length').value=item.brief.minutes+' minutes';
      };
      row.append(retry);
    }
    $('#episodes').append(row);
  }
}
let fetching=false;
async function refresh(){
  if(fetching||!library.length)return;
  fetching=true;
  try{
    const res=await fetch(api,{cache:'no-store'});
    if(!res.ok)throw Error();
    const jobs=await res.json();
    library=[...jobs.map((job,i)=>({...job,number:jobs.length+1-i})),library.at(-1)];
    $('#status').textContent='';
    unavailable=false;
    const target=jobs.find(j=>j.id===pending)||jobs.find(j=>['researching','narrating'].includes(j.status));
    const notice=$('#notice');
    if(target){
      notice.hidden=false;
      notice.textContent=target.problem||({researching:'Researching',narrating:'Recording',ready:'Ready to play'})[target.status]+' · ';
      if(target.status==='ready'){
        const go=create('button',target.episode.title);
        go.onclick=()=>choose({...target,number:jobs.length+1-jobs.indexOf(target)});
        notice.append(go);
        if(params.get('episode')===target.id&&audio.paused)go.click();
      }else if(!target.problem){
        pending=target.id;
        notice.append(document.createTextNode(target.brief.topic));
      }
    }else if(pending&&pending!=='pilot'){
      notice.hidden=false;notice.textContent='Episode unavailable in this library.';
    }
  }catch{
    unavailable=true;
    $('#status').textContent='Workbench is offline or signed out. Refresh to try again.';
  }finally{
    fetching=false;renderLibrary();
    clearTimeout(poll);
    if((pending&&pending!=='pilot'&&!library.some(item=>item.id===pending&&['ready','failed'].includes(item.status)))||library.some(x=>['researching','narrating'].includes(x.status)))poll=setTimeout(refresh,unavailable?30000:6000);
  }
}
$('#create form').onsubmit=async event=>{
  event.preventDefault();
  const button=$('#create .primary'),alert=$('[role=alert]');
  button.disabled=true;alert.textContent='';
  const brief={video:$('#includeVideo').checked,topic:$('#topic').value.trim(),minutes:parseInt($('#length').value),direction:$('#direction').value};
  try{
    const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(brief)});
    const data=await res.json();
    if(!res.ok||!data.id){alert.textContent=data.error||'Could not start production.';return}
    pending=data.id;
    $('#topic').value='';$('#create').close();toast('Research started');
    await refresh();
  }catch{alert.textContent='Could not reach Workbench. Check sign-in and deployment, then check Library before retrying.'}
  finally{button.disabled=false}
};
async function init(){
  const pilot={episode:await (await fetch(api+'/pilot/pilot.json')).json(),number:1,id:'pilot',status:'ready'};
  library=[pilot];show(pilot);renderLibrary();
  if(params.has('topic')){
    $('#topic').value=params.get('topic').slice(0,1600);
    openDialog('create');
  }
  await refresh();
}
init().catch(()=>toast('Cannot load this episode. Refresh to try again.'));

async function keyApi(path='',method='GET',body){
  $('#keyError').textContent='';
  const res=await fetch(api+'/agents'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!res.ok)throw Error();
  if(res.status!==204)return res.json();
}
async function loadKeys(){
  try{
    const {agents}=await keyApi();
    $('#keys').replaceChildren();
    for(const key of agents){
      const row=create('div',null,'row'),remove=create('button','Revoke');
      remove.onclick=async()=>{
        if(!confirm('Revoke access for '+key.label+'?'))return;
        try{await keyApi('/'+key.id,'DELETE');clearKey();await loadKeys()}
        catch{$('#keyError').textContent='Could not revoke this key.'}
      };
      row.append(create('span',key.label),remove);
      $('#keys').append(row);
    }
  }catch{$('#keyError').textContent='Cannot load agent keys. Check sign-in.'}
}
function clearKey(){$('#secret').value='';$('#once').hidden=true}
$('#agents').onclose=clearKey;
$('#secret').onclick=event=>event.target.select();
$('#keyForm').onsubmit=async event=>{
  event.preventDefault();
  const button=$('#keyForm button');
  button.disabled=true;clearKey();
  try{
    const data=await keyApi('','POST',{label:$('#agentName').value.trim()});
    if($('#agents').open){
      $('#once').hidden=false;$('#secret').value=data.token;$('#secret').select();
      $('#agentName').value='';
    }
    await loadKeys();
  }catch{$('#keyError').textContent='Could not create a key. Check the agent list before retrying.'}
  finally{button.disabled=false}
};

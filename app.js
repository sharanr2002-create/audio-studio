const $=id=>document.getElementById(id);
let db, clips=[], activeId=null, activeBuffer=null, recorder=null, chunks=[], stream=null, startedAt=0, elapsed=0, timerInt=null, analyserCtx=null, analyser=null, meterFrame=null, audioEl=new Audio(), deferredInstall=null;
const DB_NAME='audio-studio-db', STORE='clips';
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function dbAll(){return new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function dbPut(v){return new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.objectStore(STORE).put(v);t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
function dbDelete(id){return new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.objectStore(STORE).delete(id);t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
function uid(){return crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random()}
function fmt(s){s=Math.max(0,Math.floor(s||0));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function say(id,msg){$(id).textContent=msg}
function tab(name){document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));['record','library','editor'].forEach(n=>$(n+'Tab').classList.toggle('hidden',n!==name));if(name==='library')renderLibrary();if(name==='editor')renderSelects()}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
async function refresh(){clips=(await dbAll()).sort((a,b)=>b.created-a);renderLibrary();renderSelects()}
function renderLibrary(){const box=$('libraryList');if(!clips.length){box.innerHTML='<p class="muted">No audio files yet. Record or import an audio file.</p>';return}box.innerHTML='';clips.forEach(c=>{const el=document.createElement('div');el.className='clip';const info=document.createElement('div');info.className='clipinfo';const strong=document.createElement('strong');strong.textContent=c.name;const small=document.createElement('small');small.textContent=fmt(c.duration)+' · '+(c.source||'Audio');info.append(strong,small);const use=document.createElement('button');use.textContent='Edit';use.onclick=()=>{tab('editor');$('activeClip').value=c.id;loadActive()};const del=document.createElement('button');del.textContent='Delete';del.className='danger';del.onclick=async()=>{if(confirm('Delete this audio from this device?')){await dbDelete(c.id);await refresh()}};el.append(info,use,del);box.append(el)})}
function renderSelects(){const s=$('activeClip'),old=s.value;s.innerHTML='<option value="">Choose a recording</option>';clips.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;s.append(o)});if(clips.some(c=>c.id===old))s.value=old;renderMergeChoices()}
function renderMergeChoices(){const box=$('mergeList');box.innerHTML='<p class="small">Select clips to merge, in the order shown below.</p>';clips.forEach(c=>{const l=document.createElement('label');l.className='clip';const cb=document.createElement('input');cb.type='checkbox';cb.className='merge-check';cb.value=c.id;const t=document.createElement('span');t.textContent=c.name+' · '+fmt(c.duration);l.append(cb,t);box.append(l)});$('mergeBtn').disabled=clips.length<2}
async function loadActive(){const c=clips.find(x=>x.id===$('activeClip').value);activeId=c?.id||null;activeBuffer=null;if(!c){drawWave(null);['playBtn','trimBtn','cleanBtn','exportBtn'].forEach(id=>$(id).disabled=true);return}try{activeBuffer=await decodeBlob(c.blob);$('trimStart').value=0;$('trimEnd').value=activeBuffer.duration.toFixed(1);drawWave(activeBuffer);['playBtn','trimBtn','cleanBtn','exportBtn'].forEach(id=>$(id).disabled=false);say('editStatus','Loaded '+c.name)}catch(e){say('editStatus','This audio format could not be decoded in this browser. Try importing WAV or M4A.');}}
$('activeClip').onchange=loadActive;
function decodeBlob(blob){return new Promise(async(resolve,reject)=>{try{const ctx=new (window.AudioContext||window.webkitAudioContext)();const a=await blob.arrayBuffer();const b=await ctx.decodeAudioData(a);await ctx.close();resolve(b)}catch(e){reject(e)}})}
function drawWave(buf){const c=$('wave'),x=c.getContext('2d'),w=c.width,h=c.height;x.clearRect(0,0,w,h);x.fillStyle='#17131d';x.fillRect(0,0,w,h);x.strokeStyle='#4c3b4c';x.beginPath();x.moveTo(0,h/2);x.lineTo(w,h/2);x.stroke();if(!buf)return;const data=buf.getChannelData(0),step=Math.ceil(data.length/w),amp=h*.42;x.strokeStyle='#e66c8c';x.lineWidth=2;x.beginPath();for(let i=0;i<w;i++){let min=1,max=-1;for(let j=0;j<step;j++){const v=data[i*step+j]||0;if(v<min)min=v;if(v>max)max=v}x.moveTo(i,h/2+min*amp);x.lineTo(i,h/2+max*amp)}x.stroke()}
async function startRecording(){try{
  const mode=$('micMode').value;
  const supported=navigator.mediaDevices.getSupportedConstraints?.()||{};
  const audio={};
  if(supported.echoCancellation)audio.echoCancellation=mode==='raw'?false:false;
  if(supported.noiseSuppression)audio.noiseSuppression=mode!=='raw';
  if(supported.autoGainControl)audio.autoGainControl=false;
  if(supported.channelCount)audio.channelCount={ideal:1};
  if(supported.sampleRate)audio.sampleRate={ideal:48000};
  stream=await navigator.mediaDevices.getUserMedia({audio});
  const track=stream.getAudioTracks()[0],settings=track?.getSettings?.()||{};
  const chosen=$('format').value;
  const candidates=[chosen,'audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm'];
  const mime=candidates.find(v=>v&&MediaRecorder.isTypeSupported(v))||'';
  const opts={audioBitsPerSecond:256000};if(mime)opts.mimeType=mime;
  recorder=new MediaRecorder(stream,opts);chunks=[];
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  recorder.onstop=saveRecording;recorder.start(500);
  startedAt=Date.now();elapsed=0;
  timerInt=setInterval(()=>$('timer').textContent=fmt(elapsed+(Date.now()-startedAt)/1000),200);
  $('recordBtn').classList.add('recording');$('recordBtn').disabled=true;
  $('pauseBtn').disabled=false;$('stopBtn').disabled=false;
  say('recState','Recording · '+(recorder.mimeType||'browser audio'));
  const details=[];
  if(settings.sampleRate)details.push((settings.sampleRate/1000).toFixed(1)+' kHz');
  if(settings.channelCount)details.push(settings.channelCount+' channel');
  say('recordStatus','Microphone active · '+(details.join(' · ')||'native microphone settings'));
  startMeter(stream)
}catch(e){say('recordStatus','Microphone access failed: '+e.message)}}
function startMeter(s){try{analyserCtx=new AudioContext();const src=analyserCtx.createMediaStreamSource(s);analyser=analyserCtx.createAnalyser();analyser.fftSize=256;src.connect(analyser);const arr=new Uint8Array(analyser.frequencyBinCount);const tick=()=>{if(!analyser)return;analyser.getByteTimeDomainData(arr);let sum=0;for(const v of arr)sum+=(v-128)**2;const rms=Math.sqrt(sum/arr.length)/128;$('levelBar').style.width=Math.min(100,rms*260)+'%';meterFrame=requestAnimationFrame(tick)};tick()}catch{}}
function stopMeter(){if(meterFrame)cancelAnimationFrame(meterFrame);analyser=null;if(analyserCtx)analyserCtx.close();analyserCtx=null;$('levelBar').style.width='0%'}
function stopRecording(){if(!recorder||recorder.state==='inactive')return;recorder.stop();stream?.getTracks().forEach(t=>t.stop());clearInterval(timerInt);stopMeter();$('recordBtn').classList.remove('recording');$('recordBtn').disabled=false;$('pauseBtn').disabled=true;$('stopBtn').disabled=true;say('recState','Saving recording…')}
async function saveRecording(){const type=recorder.mimeType||'audio/webm';const blob=new Blob(chunks,{type});if(!blob.size){say('recordStatus','No audio was captured.');return}const name='Recording '+new Date().toLocaleString();let duration=elapsed+(Date.now()-startedAt)/1000;if(recorder.state==='inactive')duration=Math.max(duration,0.5);await dbPut({id:uid(),name,blob,duration,created:Date.now(),source:type.split(';')[0]});await refresh();say('recState','Recording saved');say('recordStatus','Saved on this device · '+(blob.size/1024/1024).toFixed(2)+' MB');$('timer').textContent=fmt(duration);tab('library')}
$('recordBtn').onclick=()=>{if(!recorder||recorder.state==='inactive')startRecording()};
$('pauseBtn').onclick=()=>{if(!recorder)return;if(recorder.state==='recording'){recorder.pause();elapsed+=(Date.now()-startedAt)/1000;clearInterval(timerInt);$('pauseBtn').textContent='Resume';say('recState','Paused')}else if(recorder.state==='paused'){recorder.resume();startedAt=Date.now();timerInt=setInterval(()=>$('timer').textContent=fmt(elapsed+(Date.now()-startedAt)/1000),200);$('pauseBtn').textContent='Pause';say('recState','Recording…')}};
$('stopBtn').onclick=stopRecording;
$('importBtn').onclick=()=>$('fileInput').click();
$('fileInput').onchange=async e=>{for(const f of e.target.files){let duration=0;try{const b=await decodeBlob(f);duration=b.duration}catch{}await dbPut({id:uid(),name:f.name,blob:f,duration,created:Date.now(),source:'Imported'})}e.target.value='';await refresh();tab('library')};
$('playBtn').onclick=()=>{if(!activeBuffer)return;const blob=bufferToWav(activeBuffer);const url=URL.createObjectURL(blob);audioEl.src=url;audioEl.play();$('stopPlayBtn').disabled=false};
$('stopPlayBtn').onclick=()=>{audioEl.pause();audioEl.currentTime=0;$('stopPlayBtn').disabled=true};
function trimBuffer(buf,start,end){start=Math.max(0,Math.min(buf.duration,start));end=Math.max(start,Math.min(buf.duration,end));const rate=buf.sampleRate,from=Math.floor(start*rate),to=Math.floor(end*rate),len=to-from;if(len<1)throw Error('Trim range is empty');const out=new AudioBuffer({length:len,numberOfChannels:buf.numberOfChannels,sampleRate:rate});for(let ch=0;ch<buf.numberOfChannels;ch++)out.copyToChannel(buf.getChannelData(ch).slice(from,to),ch);return out}
$('trimBtn').onclick=async()=>{try{const end=Number($('trimEnd').value)||activeBuffer.duration;const out=trimBuffer(activeBuffer,Number($('trimStart').value)||0,end);activeBuffer=out;await saveBufferAsNew('Trimmed audio',out);drawWave(out);$('trimStart').value=0;$('trimEnd').value=out.duration.toFixed(1);say('editStatus','Trimmed copy saved. Original kept unchanged.')}catch(e){say('editStatus',e.message)}};
function fft(re,im,inverse=false){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
 for(let len=2;len<=n;len<<=1){const ang=2*Math.PI/len*(inverse?1:-1),wr0=Math.cos(ang),wi0=Math.sin(ang);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const u=i+j,v=i+j+len/2,tr=wr*re[v]-wi*im[v],ti=wr*im[v]+wi*re[v];re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti;const nw=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=nw}}}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n}
}
function noiseReduce(buf,strength,noiseStart,noiseEnd){
 const N=2048,hop=512,channels=buf.numberOfChannels,len=buf.length,rate=buf.sampleRate;
 const win=new Float32Array(N);for(let i=0;i<N;i++)win[i]=.5-.5*Math.cos(2*Math.PI*i/(N-1));
 const frames=[];for(let start=-N+hop;start<len;start+=hop)frames.push(start);
 const from=Math.max(0,Math.floor(noiseStart*rate)),to=Math.min(len,Math.floor(noiseEnd*rate));
 if(to-from<rate*.15)throw Error('Choose at least 0.15 seconds of noise-only audio for the noise sample.');
 const noiseProfiles=[];
 for(let ch=0;ch<channels;ch++){
  const src=buf.getChannelData(ch),profile=new Float64Array(N/2+1);let count=0;
  for(const start of frames){const center=start+N/2;if(center<from||center>=to)continue;const re=new Float64Array(N),im=new Float64Array(N);for(let i=0;i<N;i++){const p=start+i;re[i]=(p>=0&&p<len?src[p]:0)*win[i]}fft(re,im);for(let k=0;k<=N/2;k++)profile[k]+=Math.hypot(re[k],im[k]);count++}
  if(!count)throw Error('The selected noise sample is too short. Choose a longer section with no speech.');
  for(let k=0;k<profile.length;k++)profile[k]/=count;
  noiseProfiles.push(profile)
 }
 const out=new AudioBuffer({length:len,numberOfChannels:channels,sampleRate:rate});
 const amount=1.05+(strength-1)*.105, floor=.16-(strength-1)*.009;
 for(let ch=0;ch<channels;ch++){
  const src=buf.getChannelData(ch),dst=out.getChannelData(ch),profile=noiseProfiles[ch];
  const accum=new Float64Array(len),weight=new Float64Array(len);let previous=new Float64Array(N/2+1);
  for(const start of frames){
   const re=new Float64Array(N),im=new Float64Array(N);
   for(let i=0;i<N;i++){const p=start+i;re[i]=(p>=0&&p<len?src[p]:0)*win[i]}
   fft(re,im);
   const gains=new Float64Array(N/2+1);
   for(let k=0;k<=N/2;k++){const mag=Math.hypot(re[k],im[k]),noise=profile[k];let g=1-amount*noise/(mag+1e-8);g=Math.max(floor,Math.min(1,g));gains[k]=.72*g+.28*previous[k];}
   for(let k=1;k<N/2;k++){const g=(gains[k-1]+2*gains[k]+gains[k+1])/4;gains[k]=g}
   for(let k=0;k<=N/2;k++){const g=gains[k];re[k]*=g;im[k]*=g;if(k>0&&k<N/2){re[N-k]=re[k];im[N-k]=-im[k]}}
   previous.set(gains);fft(re,im,true);
   for(let i=0;i<N;i++){const p=start+i;if(p>=0&&p<len){accum[p]+=re[i]*win[i];weight[p]+=win[i]*win[i]}}
  }
  for(let i=0;i<len;i++)dst[i]=weight[i]>1e-8?accum[i]/weight[i]:src[i];
 }
 return out
}
$('noiseStrength').oninput=()=>say('strengthLabel',($('noiseStrength').value>=8?'Strong':$('noiseStrength').value>=5?'Medium':'Gentle')+' · '+$('noiseStrength').value+'/10');
$('cleanBtn').onclick=async()=>{try{say('editStatus','Reducing steady background noise…');await new Promise(r=>setTimeout(r,30));const out=noiseReduce(activeBuffer,Number($('noiseStrength').value),Number($('noiseSampleStart').value)||0,Number($('noiseSampleEnd').value)||1);activeBuffer=out;await saveBufferAsNew('Noise reduced',out);drawWave(out);$('trimStart').value=0;$('trimEnd').value=out.duration.toFixed(1);say('editStatus','Noise-reduced copy saved. Original kept unchanged.')}catch(e){say('editStatus','Could not process audio: '+e.message)}};
async function saveBufferAsNew(label,buf){const blob=bufferToWav(buf);await dbPut({id:uid(),name:label+' '+new Date().toLocaleTimeString(),blob,duration:buf.duration,created:Date.now(),source:'Edited WAV'});await refresh();$('activeClip').value=clips[0]?.id||'';activeId=$('activeClip').value}
function bufferToWav(buffer){const channels=buffer.numberOfChannels,rate=buffer.sampleRate,len=buffer.length,bytes=44+len*channels*2,ab=new ArrayBuffer(bytes),v=new DataView(ab);const write=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};write(0,'RIFF');v.setUint32(4,bytes-8,true);write(8,'WAVE');write(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);write(36,'data');v.setUint32(40,bytes-44,true);let offset=44;for(let i=0;i<len;i++)for(let ch=0;ch<channels;ch++){let s=Math.max(-1,Math.min(1,buffer.getChannelData(ch)[i]));v.setInt16(offset,s<0?s*32768:s*32767,true);offset+=2}return new Blob([ab],{type:'audio/wav'})}
$('exportBtn').onclick=()=>{if(!activeBuffer)return;downloadBlob(bufferToWav(activeBuffer),'audio-studio-export.wav')};
function downloadBlob(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
$('mergeBtn').onclick=async()=>{try{const ids=[...document.querySelectorAll('.merge-check:checked')].map(x=>x.value);if(ids.length<2){say('editStatus','Select at least two clips to merge.');return}say('editStatus','Preparing clips…');const buffers=[];for(const id of ids){const c=clips.find(x=>x.id===id);buffers.push(await decodeBlob(c.blob))}const rate=buffers[0].sampleRate,channels=Math.max(...buffers.map(b=>b.numberOfChannels)),total=buffers.reduce((n,b)=>n+Math.ceil(b.duration*rate),0),out=new AudioBuffer({length:total,numberOfChannels:channels,sampleRate:rate});let pos=0;for(const b of buffers){const frames=Math.ceil(b.duration*rate);for(let ch=0;ch<channels;ch++){const src=b.getChannelData(Math.min(ch,b.numberOfChannels-1));out.getChannelData(ch).set(src,pos)}pos+=frames}await saveBufferAsNew('Merged audio',out);$('activeClip').value=clips[0].id;await loadActive();say('editStatus','Merged '+ids.length+' clips in the selected order.')}catch(e){say('editStatus','Merge failed: '+e.message)}};
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('installBtn').hidden=false});
$('installBtn').onclick=async()=>{if(deferredInstall){deferredInstall.prompt();deferredInstall=null}else alert('On iPhone: tap Share, then Add to Home Screen. On Android: use the browser menu and choose Install app.');};
(async()=>{db=await openDB();await refresh();if(!navigator.mediaDevices?.getUserMedia){say('recordStatus','This browser does not support microphone recording. Open the app over HTTPS in a modern browser.')}})().catch(e=>say('recordStatus','Storage could not be initialized: '+e.message));

import {createSignal,For,Show,onMount} from 'solid-js'
import type {Context} from './creative.tsx'
import {inputs,isVideo,type Project,type Shot,type Story} from './model.ts'
export function Takes(c:Context&{shot:Shot,choose:(id:string)=>void}){
 const uri=(name:string)=>'/media/'+c.base().project+'/'+name
 function attach(data:string,source:'Import'|'Mock test card'){
 return c.run(async()=>c.accept(await c.request({op:'attach',...c.base(),story:c.story().id,shot:c.shot.id,data,source})))
 }
 function mock(){
 const canvas=document.createElement('canvas')
 canvas.width=540;canvas.height=960
 const g=canvas.getContext('2d')!
 const bars=['#ededdb','#e7cf56','#79cabb','#6fac71','#ae7bac','#dc6055','#445799']
 bars.forEach((color,i)=>{g.fillStyle=color;g.fillRect(i*78,0,78,960)})
 g.fillStyle='#15161a';g.fillRect(0,400,540,160);g.fillStyle='white';g.font='28px monospace'
 g.fillText('MOCK / TEST CARD',32,480)
 attach(canvas.toDataURL().split(',')[1],'Mock test card')
 }
 return <><h3>Takes · {c.shot.takes.length}</h3>
 <label>{c.dirty()?'Save before importing':'Import image or video · up to 65 MB'}
 <input disabled={c.dirty()} type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" onChange={e=>{
 const f=e.currentTarget.files?.[0];if(!f)return
 const base=c.base(),story=c.story().id,shot=c.shot.id
 c.run(async()=>{
 if(f.size>65000000)throw Error('Choose a file below 65 MB')
 const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(f)})
 c.accept(await c.request({op:'attach',...base,story,shot,data,source:'Import'}))
 })
 }}/></label>
 <button disabled={c.dirty()} onClick={mock}>Mock · add test card</button>
 <section><For each={c.shot.takes}>{take=><div>
 <Show when={isVideo(take.file)} fallback={<a target="_blank" rel="noreferrer" href={uri(take.file)}><img src={uri(take.file)} alt={take.source}/></a>}><video controls src={uri(take.file)}/></Show>
 <small>{take.source} · {take.file.slice(0,8)} {inputs(c.shot)!==take.input?'· Spec changed':''}</small>
 <button disabled={take.id===c.shot.approvedTake} onClick={()=>c.choose(take.id)}>{take.id===c.shot.approvedTake?'Approved':'Approve take'}</button>
 </div>}</For></section></>
}
export function Cut(c:Context){
 const [folder,path]=createSignal(''),[width,w]=createSignal(1080),[height,h]=createSignal(1920)
 return <article><h2>New editor cut</h2><p>Approved takes in shot order. Missing takes leave gaps. Each build creates a separate editable project, never overwriting a manual cut.</p>
 <section><label>Width<input type="number" value={width()} onInput={e=>w(+e.currentTarget.value)}/></label><label>Height<input type="number" value={height()} onInput={e=>h(+e.currentTarget.value)}/></label></section>
 <button disabled={c.dirty()} onClick={()=>c.run(async()=>{path(await c.request<string>({op:'compose',...c.base(),story:c.story().id,width:width(),height:height()}))})}>Build desktop composition</button>
 <Show when={folder()}><p>Open this folder in the upstream desktop editor to trim, preview and export:</p><code>{folder()}</code></Show></article>
}
export function History(c:Context){
 const [entries,list]=createSignal<string[]>([]),[old,inspect]=createSignal<Story>()
 onMount(()=>c.run(async()=>{list(await c.request({op:'history',...c.base()}))}))
 function restore(s:Shot){
 c.edit({shots:c.story().shots.map(now=>now.id===s.id?{...s,takes:now.takes}:now)})
 c.pick(s.id);c.setPage('Storyboard')
 }
 return <article><h2>Project revisions</h2>
 <select disabled={c.dirty()} onChange={e=>{
 const revision=e.currentTarget.value
 inspect(undefined)
 if(revision)c.run(async()=>{const p=await c.request<Project>({op:'inspect',...c.base(),revision})
 const s=p.stories.find(s=>s.id===c.story().id)
 if(!s)throw Error('Story did not exist yet')
 inspect(s)})
 }}><option value="">Compare a revision…</option><For each={entries()}>{line=><option value={line.split(' ')[0]}>{line.slice(0,7)} · {line.slice(line.indexOf(' ')+1)}</option>}</For></select>
 <Show when={old()}>{s=><><section><div><small>Current script</small><pre>{c.story().script}</pre></div><div><small>Earlier script</small><pre>{s().script}</pre></div></section>
 <button disabled={c.dirty()} onClick={()=>{c.edit({drafts:[...c.story().drafts,{id:crypto.randomUUID(),title:'Restored script',text:s().script}]});c.setPage('Writing')}}>Restore as alternative</button>
 <For each={s().shots}>{shot=><details><summary>{shot.scene} · {shot.id.slice(0,6)}</summary><pre>{JSON.stringify(shot,null,2)}</pre><button disabled={c.dirty()||!c.story().shots.some(x=>x.id===shot.id)} onClick={()=>restore(shot)}>Restore shot only</button></details>}</For></>}</Show>
 </article>
}

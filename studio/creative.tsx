import {createSignal,Index,For,Show} from 'solid-js'
import {Takes} from './review.tsx'
import type {Ask,Proposal,Story,Shot,Snapshot,Command} from './model.ts'

export type Context={
 story:()=>Story,selected:()=>string|null,pick:(id:string)=>void,
 edit:(patch:Partial<Story>)=>void,dirty:()=>boolean,base:()=>{project:string,head:string},
 request:<T>(c:Command)=>Promise<T>,run:(fn:()=>Promise<void>)=>Promise<void>,
 setPage:(page:string)=>void,accept:(s:Snapshot)=>void
}
function patchShot(c:Context,partial:Partial<Shot>){c.edit({shots:c.story().shots.map(s=>s.id===c.selected()?{...s,...partial}:s)})}
export function Assistant(c:Context){
 const [proposal,preview]=createSignal<{data:Proposal,head:string,story:string}>()
 const [instruction,say]=createSignal('')
 const [mode,setMode]=createSignal<Ask['mode']>('alternatives')
 function apply(p:Proposal){
 if(p.mode==='alternatives')c.edit({drafts:[...c.story().drafts,...p.drafts]})
 if(p.mode==='breakdown'){c.edit({shots:[...c.story().shots,...p.shots]});c.pick(p.shots[0].id)}
 if(p.mode==='shot')patchShot(c,p.shot)
 preview(undefined);c.setPage(p.mode==='alternatives'?'Writing':'Storyboard')
 }
 const current=()=>{const v=proposal();if(v&&v.story===c.story().id&&v.head===c.base().head&&(v.data.mode!=='shot'||v.data.shot.id===c.selected()))return v.data}
 return <article class="chat"><small>Codex · {c.story().title} · {c.story().shots.find(s=>s.id===c.selected())?.scene||'Script'}</small>
 <select value={mode()} onChange={e=>setMode(e.currentTarget.value as Ask['mode'])}><option value="alternatives">Three script alternatives</option><option value="breakdown">Append shot breakdown</option><option value="shot">Modify selected shot</option></select>
 <textarea placeholder="Describe the change…" value={instruction()} onInput={e=>say(e.currentTarget.value)}/>
 <button disabled={c.dirty()||!instruction().trim()} onClick={()=>c.run(async()=>{
 const story=c.story().id,base=c.base()
 const data=await c.request<Proposal>({op:'propose',...base,ask:{mode:mode(),instruction:instruction(),selected:c.selected(),story}})
 preview({data,story,head:base.head})
 })}>{c.dirty()?'Save before asking':'Request proposal'}</button>
 <Show when={current()}>{p=><><pre>{JSON.stringify(p(),null,2)}</pre><p>Review before saving. No generation will run.</p>
 <button disabled={c.dirty()} onClick={()=>apply(p())}>Apply to draft</button>
 <button onClick={()=>preview(undefined)}>Reject</button></>}</Show></article>
}
export function Versions(c:Context&{approve:(id:string)=>void}){
 return <><button onClick={()=>c.edit({drafts:[...c.story().drafts,{id:crypto.randomUUID(),title:'Version '+(c.story().drafts.length+1),text:c.story().script}]})}>Fork current script</button>
 <section><Index each={c.story().drafts}>{(d,i)=>{
 const update=(text:string)=>c.edit({drafts:c.story().drafts.map((x,j)=>i===j?{...x,text}:x)})
 return <div><h3>{d().title}</h3><textarea rows="10" aria-label={d().title} readOnly={c.story().approved===d().id} value={d().text} onInput={e=>update(e.currentTarget.value)}/>
 <button disabled={c.story().approved===d().id||!d().text.trim()} onClick={()=>c.approve(d().id)}>{c.story().approved===d().id?'Approved':'Approve version'}</button></div>
 }}</Index></section></>
}
export function Board(c:Context){
 return <><button onClick={()=>{const id=crypto.randomUUID();c.edit({shots:[...c.story().shots,{id,takes:[],approvedTake:null,sceneId:crypto.randomUUID(),scene:'Scene '+(c.story().shots.length+1),narration:'',duration:5,camera:'',action:'',lighting:'',location:'',characters:'',prompt:'',videoPrompt:''}]});c.pick(id)}}>＋ Add shot</button>
 <section><Index each={c.story().shots}>{(s,i)=><button class="card" classList={{active:c.selected()===s().id}} onClick={()=>c.pick(s().id)}><small>Shot {i+1} · {s().duration}s</small>{s().scene} · {s().action}</button>}</Index></section>
 <Show when={c.story().shots.find(s=>s.id===c.selected())}>{shot=>
 <article><h2>Shot details</h2><section>
 <For each={['scene','camera','lighting','location','characters','action','narration','prompt','videoPrompt'] as const}>{field=><label>{field}<input value={shot()[field]} onInput={e=>patchShot(c,{[field]:e.currentTarget.value})}/></label>}</For>
 <label>Seconds<input type="number" value={shot().duration} onInput={e=>patchShot(c,{duration:+e.currentTarget.value})}/></label></section>
 <Takes {...c} shot={shot()} choose={approvedTake=>patchShot(c,{approvedTake})}/></article>}</Show></>
}

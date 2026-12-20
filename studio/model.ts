import {z} from 'zod'
export const id=z.uuid(), title=z.string().trim().min(1).max(160)
export const draft=z.strictObject({id,title,text:z.string().max(200000)})
export const spec=z.strictObject({scene:title,narration:z.string(),duration:z.number().positive().max(86400),camera:z.string(),action:z.string(),lighting:z.string(),location:z.string(),characters:z.string(),prompt:z.string(),videoPrompt:z.string()})
export const shotSchema=spec.extend({id,sceneId:id})
export type Shot=z.infer<typeof shotSchema>
export const storySchema=z.strictObject({
 id,title,series:z.string().max(160),premise:z.string().max(30000),duration:z.int().min(1).max(86400),
 updated:z.string(),script:z.string().max(200000),drafts:z.array(draft),approved:id.nullable(),shots:z.array(shotSchema)
})
export const projectSchema=z.strictObject({schema:z.literal(2),id,title,stories:z.array(storySchema)})
export type Story=z.infer<typeof storySchema>
export type Project=z.infer<typeof projectSchema>
export type Snapshot={project:Project,head:string}
export function newStory(name:string):Story{
 return {id:crypto.randomUUID(),title:title.parse(name),series:'',premise:'',duration:30,updated:new Date().toISOString(),script:'',drafts:[],approved:null,shots:[]}
}
export function migrate(value:unknown):Project{
 const old=z.object({schema:z.literal(1),id,title,stories:z.array(storySchema.omit({drafts:true,approved:true,shots:true}))}).safeParse(value)
 if(old.success)return {...old.data,schema:2,stories:old.data.stories.map(s=>({...newStory(s.title),...s}))}
 return projectSchema.parse(value)
}
export const ask=z.strictObject({mode:z.enum(['alternatives','breakdown','shot']),instruction:z.string().trim().min(1).max(4000),story:id,selected:id.nullable()})
export type Ask=z.infer<typeof ask>
export type Proposal={mode:'alternatives',drafts:Story['drafts']}|{mode:'breakdown',shots:Shot[]}|{mode:'shot',shot:Shot}
export function validateStory(s:Story){
 const ids=[...s.shots,...s.drafts].map(d=>d.id)
 if(new Set(ids).size!==ids.length)throw Error('Duplicate identifier')
 if(s.approved&&s.drafts.find(d=>d.id===s.approved)?.text!==s.script)throw Error('Approved script mismatch')
}
export const base=z.object({project:id,head:z.string().regex(/^[0-9a-f]{40,64}$/)})
export const command=z.discriminatedUnion('op',[
 z.object({op:z.literal('list')}),
 z.object({op:z.literal('create'),title}),
 z.object({op:z.literal('open'),project:id}),
 base.extend({op:z.literal('add'),title}),
 base.extend({op:z.literal('save'),story:storySchema,approve:id.optional()}),
 base.extend({op:z.literal('propose'),ask}),
 base.extend({op:z.literal('history')}),
 base.extend({op:z.literal('inspect'),revision:base.shape.head})
])
export type Command=z.infer<typeof command>

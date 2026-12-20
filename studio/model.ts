import {z} from 'zod'
export const id=z.uuid(), title=z.string().trim().min(1).max(160)
export const storySchema=z.strictObject({
 id,title,series:z.string().max(160),premise:z.string().max(30000),duration:z.int().min(1).max(86400),
 updated:z.string(),script:z.string().max(200000)
})
export const projectSchema=z.strictObject({schema:z.literal(1),id,title,stories:z.array(storySchema)})
export type Story=z.infer<typeof storySchema>
export type Project=z.infer<typeof projectSchema>
export type Snapshot={project:Project,head:string}
export function newStory(name:string):Story{
 return {id:crypto.randomUUID(),title:title.parse(name),series:'',premise:'',duration:30,updated:new Date().toISOString(),script:''}
}
export const base=z.object({project:id,head:z.string().regex(/^[0-9a-f]{40,64}$/)})
export const command=z.discriminatedUnion('op',[
 z.object({op:z.literal('list')}),
 z.object({op:z.literal('create'),title}),
 z.object({op:z.literal('open'),project:id}),
 base.extend({op:z.literal('add'),title}),
 base.extend({op:z.literal('save'),story:storySchema})
])
export type Command=z.infer<typeof command>

import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {id,newStory,projectSchema,title,type Project,type Snapshot,type Command} from './model.ts'

export class Store{
 root:string
 constructor(root:string){this.root=root;mkdirSync(root,{recursive:true,mode:0o700})}
 dir(key:string){return join(this.root,id.parse(key))}
 git(key:string,...args:string[]){
 return execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgSign=false','-c','user.name=Whirlpool Studio','-c','user.email=studio@localhost',...args],{cwd:this.dir(key),encoding:'utf8',stdio:'pipe'}).trim()
 }
 open(key:string):Snapshot{
 const project=projectSchema.parse(JSON.parse(readFileSync(join(this.dir(key),'project.json'),'utf8')))
 if(project.id!==key)throw Error('Project identity mismatch')
 return {project,head:this.git(key,'rev-parse','HEAD')}
 }
 current(key:string,head:string){
 const s=this.open(key)
 if(s.head!==head)throw Error('Newer revision exists. Copy your edits and reload.')
 if(this.git(key,'status','--porcelain','--untracked-files=no'))throw Error('Uncommitted project edits. Review and commit them in Git first.')
 return s.project
 }
 commit(p:Project,message:string,initial=false){
 const key=p.id,file=join(this.dir(key),'project.json')
 const previous=initial?null:readFileSync(file)
 const write=(data:string|Buffer)=>{const tmp=file+'.'+crypto.randomUUID();writeFileSync(tmp,data,{flag:'wx'});renameSync(tmp,file)}
 write(JSON.stringify(projectSchema.parse(p),null,2)+'\n')
 try{
 if(initial)this.git(key,'add','project.json')
 this.git(key,'commit','--only','-m',message,'--','project.json')
 }catch(e){if(previous)write(previous);throw e}
 return this.open(key)
 }
 run(c:Command){
 if(c.op==='list')return readdirSync(this.root).filter(k=>id.safeParse(k).success&&existsSync(join(this.root,k,'project.json'))).map(k=>{const {id,title}=this.open(k).project;return {id,title}})
 if(c.op==='create'){
 const key=crypto.randomUUID()
 mkdirSync(this.dir(key))
 this.git(key,'init','-b','main')
 return this.commit({schema:1,id:key,title:title.parse(c.title),stories:[]},'Create '+c.title,true)
 }
 if(c.op==='open')return this.open(c.project)
 const p=this.current(c.project,c.head)
 if(c.op==='add'){p.stories.unshift(newStory(c.title));return this.commit(p,'Add story: '+c.title)}
 const i=p.stories.findIndex(s=>s.id===c.story.id)
 if(i<0)throw Error('Unknown story')
 p.stories[i]={...c.story,updated:new Date().toISOString()}
 return this.commit(p,'Edit story: '+c.story.title)
 }
}

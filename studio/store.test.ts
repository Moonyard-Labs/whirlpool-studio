import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Store} from './store.ts'
test('story editing survives reopening; stale writes fail',t=>{
 const root=mkdtempSync(join(tmpdir(),'studio-'));t.after(()=>rmSync(root,{recursive:true}))
 const db=new Store(root)
 db.run({op:'create',title:'Demo'})
 const project=(db.run({op:'list'}) as {id:string}[])[0].id
 for(const title of ['One','Two'])db.run({op:'add',project,title,head:db.open(project).head})
 const {head,project:p}=db.open(project)
 const save={op:'save' as const,project,head,story:{...p.stories[0],script:'New script'}}
 db.run(save);assert.throws(()=>db.run(save),/Newer/)
 const next=new Store(root).open(project).project
 assert.deepEqual(next.stories.map(s=>s.script),['New script',''])
})

import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME})
try{
const p=await browser.newPage();p.setDefaultTimeout(5000)
p.on('pageerror',e=>console.error(e));p.on('dialog',d=>d.accept(d.message().includes('Project')?'Sample':'Signal at dawn'))
await p.goto(process.env.STUDIO_URL||'http://127.0.0.1:4321')
const click=name=>p.getByRole('button',{name}).first().click()
await click('New project');await click('New story')
await p.getByLabel('Premise').fill('An unexpected message.')
await p.getByLabel('Script',{exact:true}).fill('Wake up.')
await click('Save revision');await p.getByText('Save revision',{exact:false}).waitFor({state:'hidden'})
await p.reload();await click('Signal at dawn');assert.equal(await p.getByLabel('Premise').inputValue(),'An unexpected message.')
console.log('Browser workflow passed')
}finally{await browser.close()}

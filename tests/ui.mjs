import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const base=process.env.BASE_URL||'http://127.0.0.1:5173'
const browser=await chromium.launch({channel:'chrome',headless:true})
const p=await browser.newPage()
const errors=[]
p.on('pageerror',e=>{console.error(e);errors.push(e)})
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,350))})
p.setDefaultTimeout(12000)
async function shot(name,w,h){
 await p.setViewportSize({width:w,height:h})
 await p.evaluate(()=>document.fonts.ready)
 await p.waitForTimeout(350)
 console.log(name,await p.evaluate(()=>[document.documentElement.scrollWidth,document.body.scrollHeight,...[...document.querySelectorAll('.metric .stat')].map(t=>t.innerText)]))
 await p.screenshot({path:'.tools/'+name+'.png',fullPage:name==='phone'})
}
try{
 await p.goto(base);await p.locator('.plot').waitFor()
 await shot('main',1440,1000);await shot('laptop',1280,840);await shot('phone',390,844)
 await p.getByText('Display mode').click()
 await shot('display',800,480);await shot('compact',480,320);await shot('wall',390,844)
 await p.getByLabel('Exit display mode').click()
 await p.setViewportSize({width:1280,height:840})
 await p.getByText('6h',{exact:true}).click();await p.getByText('1h',{exact:true}).click()
 await p.locator('.plot').hover();await p.locator('.tooltip').waitFor()
 await p.locator('.tops .bar').first().click();await p.getByText('Find related queries').click()
 await p.locator('.tablerow').first().click()
 await p.getByLabel('Close',{exact:true}).click()
 await p.locator('nav').getByText('Clients').click();await p.locator('.clientrow.tablerow').first().click()
 await p.getByText('View client queries').click();await p.locator('.queryrow.tablerow').first().waitFor()
 await p.getByText('Pause').click();await p.getByText('Resume').click()
 await p.getByLabel('Settings',{exact:true}).click();await p.getByLabel('Close',{exact:true}).click()
 await p.getByText('Ad inspector',{exact:true}).first().click()
 await shot('inspector',1280,800)
 await p.getByText('Import a HAR file').click()
 await p.locator('input[type=file]').setInputFiles({name:'example.har',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({log:{entries:[{request:{url:'https://doubleclick.net/test'},response:{status:200}}]}}))})
 await p.getByText('Block rule',{exact:true}).waitFor()
 if(process.env.COMPARE){await p.locator('input[placeholder="example.com/article"]').fill('example.com');await p.getByText('Compare page',{exact:true}).click();await p.locator('.shot').first().waitFor({timeout:85000});await shot('result',1280,900);assert.equal(await p.locator('.shot').count(),2)}
 assert.equal(errors.length,0);console.log('PASS')
} catch(e){console.log((await p.locator('body').innerText()).slice(0,700));throw e}finally{await browser.close()}

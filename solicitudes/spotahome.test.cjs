const {readFileSync}=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=readFileSync(__dirname+'/spotahome.html','utf8').split('<script>')[1].split('</script>')[0];
const elements={},el=id=>elements[id]??={value:'',reset(){},focus(){}};
const context={document:{getElementById:el},crypto:globalThis.crypto,TextEncoder,AbortSignal};
vm.runInNewContext(script,context);
const ids=[];
context.request=async(_,p)=>{ids.push(p.mensaje);return {clave:'a'.repeat(64),expira:new Date().toISOString(),orden:'AMJ-EJEMPLO'}};
async function submit(id){el('mensaje').value=id;await el('entrada').onsubmit({preventDefault(){}})}
(async()=>{
 await submit('https://mail.google.com/mail/u/0/#inbox/1234');
 assert.equal(ids.length,0);
 for(const id of ['caso@example.invalid','<caso@example.invalid>','Message-ID: <caso@example.invalid>'])await submit(id);
 assert.equal(ids.length,3);assert.equal(new Set(ids).size,1);assert.match(ids[0],/^[a-f0-9]{64}$/);
 assert.match(el('seguimiento').textContent,/AMJ-EJEMPLO/);
})().catch(err=>{console.error(err);process.exitCode=1});

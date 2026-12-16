const eur=n=>Number(n).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+,)/g,'.')+' €';
const date=d=>d?d.slice(0,10).split('-').reverse().join('/'):'';
export async function propuestaPDF(q,lib,logo64){
const {PDFDocument,StandardFonts,rgb}=lib, pdf=await PDFDocument.create(), F=await pdf.embedFont(StandardFonts.Helvetica), B=await pdf.embedFont(StandardFonts.HelveticaBold),logo=await pdf.embedJpg(logo64);
const color=h=>rgb(...h.match(/../g).map(x=>parseInt(x,16)/255)), navy=color('0A2342'),ink=color('102E4B'),blue=color('0062A4'),cyan=color('56D8E9'),light=color('EAF5FA'),gray=color('415C70'),line=color('C9DCE7'),white=color('FFFFFF');
const W=595,H=842,L=38,R=557,w=519,ref=q.numero||'BORRADOR',draft=!q.numero||q.estado==='borrador'||q.muestra;
pdf.setTitle('Presupuesto · '+ref+' · '+q.titulo);pdf.setAuthor('AMJ Maintenance');
let p,y;
const clean=v=>String(v??'').normalize('NFC').replace(/[^\x20-\xff€–—‘’“”…·]/gu,' ').replace(/\s+/g,' ').trim();
const measure=(s,t,f)=>f.widthOfTextAtSize(clean(s),t);
function put(s,x,a,t=10,f=F,c=ink,max=519,right=false){s=clean(s);if(!s)return;const l=measure(s,t,f);if(l>max)t*=max/l;p.drawText(s,{x:right?x-measure(s,t,f):x,y:H-a,font:f,size:t,color:c})}
const rule=(x,a,b,d,c=line,k=.65)=>p.drawLine({start:{x,y:H-a},end:{x:b,y:H-d},thickness:k,color:c});
const rect=(x,a,u,h,c)=>p.drawRectangle({x,y:H-a-h,width:u,height:h,color:c});
function flow(s,u,t=10,f=F){let l='',out=[];for(const word of clean(s).split(' ')){if(l&&measure(l+' '+word,t,f)>u){out.push(l);l=''}if(l)l+=' ';for(const ch of word){if(measure(l+ch,t,f)>u){out.push(l);l=''}l+=ch}}if(l)out.push(l);return out}
const tag=(s,x,a,c=blue)=>put(s,x,a,8,B,c);
function art(){
 const col=color('327096'),hi=color('64BED6');
 const pt=(i,j,z)=>[462+(i-j)*.76,175+(i+j)*.31-z];
 function seg(a,b,c=col,k=.8){rule(...pt(...a),...pt(...b),c,k)}
 function box(x,z,u,v,h,b=0,c=col){const vs=[[x,z],[x+u,z],[x+u,z+v],[x,z+v]];vs.forEach((a,i)=>{const t=vs[(i+1)%4];seg([...a,b],[...a,h+b],c);seg([...a,h+b],[...t,h+b],c);seg([...a,b],[...t,b],c)})}
 for(let i=0;i<=100;i+=20){seg([i,0,0],[i,100,0],col,.4);seg([0,i,0],[100,i,0],col,.4)}
 for(const a of [[100,0,0],[0,100,0],[0,0,0]]){seg(a,[a[0],a[1],84],hi);seg([0,0,84],[a[0],a[1],84],hi)}
 if(/mobilia|mueble|montaje/i.test(q.titulo)){box(4,5,21,54,72,0,hi);seg([25,32,0],[25,32,72],hi);box(36,8,55,72,10,3,hi);box(36,8,55,4,30,0,hi);box(39,14,22,12,4,13);box(65,14,22,12,4,13);box(5,69,20,20,19,0,hi)}
 else{box(0,34,8,53,54,0,hi);box(34,0,45,2,34,28,hi);seg([56,2,28],[56,2,62],hi);box(39,38,53,52,9,0,hi);box(39,38,5,52,24,0,hi)}
}
function page(first){
 p=pdf.addPage([W,H]);rect(0,0,W,4,blue);p.drawImage(logo,{x:L,y:H-60,width:130,height:41.44});
 put('PRESUPUESTO   /   '+ref,R,34,11,B,navy,290,true);put((draft?'VISTA PREVIA    ·    ':'')+date(q.fecha),R,50,9,F,gray,320,true);
 if(!first){rule(L,75,R,75);put(q.titulo,L,98,15,B,navy,360);put(q.inmueble,R,98,9,F,gray,145,true);y=124;return}
 rect(0,76,W,170,navy);rect(L,99,23,2,cyan);put('PROPUESTA DE SERVICIO',L+31,103,8,B,cyan);
 art();let size=26;while(flow(q.titulo,317,size,B).length>3&&size>15)size--;
 const a=flow(q.titulo,317,size,B);a.forEach((s,i)=>put(s,L,137+i*(size+3),size,B,white,317));
 put(q.inmueble,L,224,11,F,white,325);
 tag('PREPARADO PARA',L,270);put(q.nombre,L,287,11,B,navy,236);put('NIF '+q.nif,L,302,9,F,gray);
 tag('PLAZO PREVISTO',295,270);put(q.plazo,295,287,9.5,B,navy,150);
 tag('VÁLIDO HASTA',464,270);put(date(q.hasta),464,287,10,B,navy);
 rule(L,317,R,317);put('Resultado previsto',L,343,15,B,navy);y=362;
 for(const s of flow(q.resultado,w,10.5)){put(s,L,y,10.5,F,gray);y+=14}y+=8
}
function table(){rect(L,y,w,24,light);tag('ALCANCE DEL TRABAJO',L+9,y+15);for(const [v,x] of [['CANT.',381],['PRECIO / UD.',467],['IMPORTE',548]])put(v,x,y+15,8,B,blue,76,true);y+=44}
page(true);if(y>620)page(false);table();
for(const l of q.lineas){const a=flow(l.detalle,287,9),b=flow(l.nombre,287,10.5,B),h=b.length*13+a.length*11.7+16;
 if(y+h>779){page(false);table()}
 let yy=y;for(const s of b){put(s,L+9,yy,10.5,B,ink);yy+=13}
 for(const s of a){put(s,L+9,yy,9,F,gray);yy+=11.7}
 put(String(Number(l.cantidad)).replace('.',','),381,y,10,F,ink,39,true);put(eur(l.precio),467,y,10,F,ink,79,true);put(eur(l.base),548,y,10,B,navy,78,true);
 y+=h;rule(L,y-11,R,y-11)
}
const lines=flow(q.condiciones,263,9.3),pago=flow(q.pago,263,9.3),ht=Math.max(109,42+12*(lines.length+pago.length));
if(y+ht+57>787)page(false);y+=4;
tag('CONDICIONES DEL SERVICIO',L,y+10);let t=y+27;
for(const s of lines){put(s,L,t,9.3,F,gray);t+=12}
t+=5;for(const s of pago){put(s,L,t,9.3,B,ink);t+=12}
rect(320,y,237,106,navy);put('Base imponible',335,y+21,9.5,F,white);put(eur(q.base),542,y+21,10,F,white,104,true);
put('IVA ('+q.tipo+' %)',335,y+39,9.5,F,white);put(eur(q.iva),542,y+39,10,F,white,104,true);
rule(335,y+52,542,y+52,color('41617C'));put('TOTAL CON IVA',335,y+81,8,B,cyan);put(eur(q.total),542,y+84,19,B,white,134,true);
y+=ht+14;rect(L,y,3,36,blue);put('Para aceptar la propuesta',L+12,y+11,11,B,ink);
put('Responde al correo indicando tu conformidad y la referencia '+ref+'.',L+12,y+27,9.3,F,gray,490);
pdf.getPages().forEach((a,i,all)=>{p=a;rule(L,793,R,793);put('A.M.J. MAINTENANCE SERVICES CORP. SL   ·   B22635239',L,810,8,B,ink);
put('amjfacility@gmail.com    /    +34 656 458 826    /    www.amjmaintenance.es',L,824,8,F,gray);
put((q.muestra?'MUESTRA · SIN VALIDEZ COMERCIAL':draft?'BORRADOR · SIN VALIDEZ COMERCIAL':ref)+'    /    '+(i+1)+' de '+all.length,R,810,8,B,blue,237,true)});
return pdf.save()
}
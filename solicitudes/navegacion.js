'use strict';
(() => {
  const sections=Array.from(document.querySelectorAll('.nav[data-sec]'));
  const form=document.getElementById('seccion-movil');
  const inbox=document.getElementById('solicitudes-web');
  if(!form||!inbox) return;
  for(const button of sections){
    const label=button.textContent.trim().replace(/^[^\p{L}]+/u,'');
    form.add(new Option(label,button.dataset.sec));
    button.addEventListener('click',()=>{
      form.value=button.dataset.sec;
      for(const other of sections){
        if(other===button) other.setAttribute('aria-current','page');
        else other.removeAttribute('aria-current');
      }
    });
  }
  form.add(new Option(inbox.textContent.trim(),'solicitudes'),1);
  const accesosDinero={
    'saldo-bancario':document.getElementById('saldo-bancario'),
    gastos:document.getElementById('gastos-extra')
  };
  const pagos=Array.from(form.options).find(option=>option.value==='pagos');
  for(const [valor,enlace] of Object.entries(accesosDinero)){
    if(enlace) form.add(new Option(enlace.textContent.trim(),valor),pagos||null);
  }
  form.value='ordenes';
  form.addEventListener('change',()=>{
    const destino=accesosDinero[form.value];
    if(destino){location.assign(destino.href);return}
    if(form.value==='solicitudes'){location.assign(inbox.href);return}
    sections.find(button=>button.dataset.sec===form.value)?.click();
  });
})();

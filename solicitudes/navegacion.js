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
  const gastos=document.getElementById('gastos-extra');
  if(gastos){
    const pagos=Array.from(form.options).find(option=>option.value==='pagos');
    form.add(new Option(gastos.textContent.trim(),'gastos'),pagos||null);
  }
  form.value='ordenes';
  form.addEventListener('change',()=>{
    if(form.value==='gastos'&&gastos){location.assign(gastos.href);return}
    if(form.value==='solicitudes'){location.assign(inbox.href);return}
    sections.find(button=>button.dataset.sec===form.value)?.click();
  });
})();

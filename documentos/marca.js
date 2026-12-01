'use strict';

const documentosAMJ = (() => {
  const base = new URL('./', document.currentScript.src);

  function cabecera(titulo, destinatario, fecha) {
    const header = document.createElement('header');
    header.className = 'cabecera-amj';
    const logo = new Image(1200, 383);
    logo.src = new URL('amj-horizontal.png', base).href;
    logo.alt = 'A.M.J. Maintenance';
    const texto = document.createElement('div');
    const nombre = document.createElement('h2');
    nombre.textContent = titulo;
    texto.append(nombre);
    for (const valor of [destinatario, fecha].filter(Boolean)) {
      const dato = document.createElement('p');
      dato.textContent = valor;
      texto.append(dato);
    }
    header.append(logo, texto);
    return header;
  }

  function plantilla() {
    const enlace = document.createElement('a');
    enlace.className = 'rpmlk enlace-plantilla-amj';
    enlace.href = new URL('Plantilla_corporativa_AMJ.docx', base).href;
    enlace.download = 'Plantilla_corporativa_AMJ.docx';
    enlace.textContent = 'Plantilla corporativa (Word)';
    return enlace;
  }

  // El navegador repite el thead en cada hoja, también al cambiar de cliente.
  function prepararImpresion() {
    document.getElementById('impresion-amj')?.remove();
    const informes = [...document.querySelectorAll('.repdoc .rf')].filter(
      informe => informe.querySelector('.cabecera-amj') && informe.getClientRects().length
    );
    if (!informes.length) return;
    const salida = document.createElement('main');
    salida.id = 'impresion-amj';
    for (const informe of informes) {
      const tabla = document.createElement('table');
      tabla.className = 'rf documento-paginado-amj';
      const cab = tabla.createTHead().insertRow().insertCell();
      cab.append(informe.querySelector('.cabecera-amj').cloneNode(true));
      const contenido = tabla.createTBody();
      for (const bloque of informe.children) {
        if (bloque.classList.contains('cabecera-amj')) continue;
        contenido.insertRow().insertCell().append(bloque.cloneNode(true));
      }
      salida.append(tabla);
    }
    document.body.append(salida);
  }
  window.addEventListener('beforeprint', prepararImpresion);
  window.addEventListener('afterprint', () => document.getElementById('impresion-amj')?.remove());

  return { cabecera, plantilla };
})();

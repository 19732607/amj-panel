'use strict';

const pestanasClientes = (() => {
  const seleccion = new Map();

  function mostrar(seccion, clientes, contenido, opciones = {}) {
    const url = new URL(location.href);
    const solicitado = seleccion.get(seccion) ??
      (url.searchParams.get('seccion') === seccion ? url.searchParams.get('cliente') : null);
    let indice = Math.max(0, clientes.findIndex(cliente => cliente.codigo === solicitado));
    const lista = document.createElement('div');
    lista.className = 'pestanas-clientes';
    lista.setAttribute('role', 'tablist');
    lista.setAttribute('aria-label', 'Clientes');
    const ficha = document.createElement('section');
    ficha.id = seccion + '-ficha-cliente';
    ficha.setAttribute('role', 'tabpanel');
    ficha.tabIndex = 0;

    function dibujar() {
      const activa = lista.children[indice];
      for (const boton of lista.children) {
        boton.setAttribute('aria-selected', String(boton === activa));
        boton.tabIndex = boton === activa ? 0 : -1;
      }
      ficha.setAttribute('aria-labelledby', activa.id);
      ficha.replaceChildren(...contenido(clientes[indice].codigo));
      requestAnimationFrame(() => {
        if (!lista.isConnected) return;
        const marco = lista.getBoundingClientRect(), tab = activa.getBoundingClientRect();
        if (tab.left < marco.left) lista.scrollLeft += tab.left - marco.left;
        else if (tab.right > marco.right) lista.scrollLeft += tab.right - marco.right;
      });
    }

    function activar(nuevo) {
      if (nuevo === indice || opciones.bloqueado) return;
      opciones.alCambiar?.(clientes[indice].codigo, clientes[nuevo].codigo);
      indice = nuevo;
      const codigo = clientes[indice].codigo;
      seleccion.set(seccion, codigo);
      const destino = new URL(location.href);
      destino.searchParams.set('seccion', seccion);
      destino.searchParams.set('cliente', codigo);
      history.replaceState(history.state, '', destino);
      dibujar();
      lista.children[indice].focus({preventScroll:true});
    }

    clientes.forEach(({codigo, nombre}, i) => {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.id = seccion + '-cliente-' + i;
      boton.setAttribute('role', 'tab');
      boton.setAttribute('aria-controls', ficha.id);
      const etiqueta = nombre || codigo;
      const largo = document.createElement('span'), corto = document.createElement('span');
      largo.className = 'nombre-completo'; largo.textContent = etiqueta;
      corto.className = 'nombre-corto'; corto.textContent = codigo;
      boton.append(largo, corto);
      boton.title = etiqueta === codigo ? codigo : etiqueta + ' (' + codigo + ')';
      boton.setAttribute('aria-label', boton.title);
      boton.disabled = Boolean(opciones.bloqueado && i !== indice);
      boton.onclick = () => activar(i);
      boton.onkeydown = evento => {
        let siguiente;
        switch (evento.key) {
          case 'ArrowRight': siguiente = (i + 1) % clientes.length; break;
          case 'ArrowLeft': siguiente = (i + clientes.length - 1) % clientes.length; break;
          case 'Home': siguiente = 0; break;
          case 'End': siguiente = clientes.length - 1; break;
          default: return;
        }
        evento.preventDefault();
        activar(siguiente);
      };
      lista.append(boton);
    });
    dibujar();
    return [lista, ficha];
  }

  return {mostrar, elegir: (seccion, codigo) => { seleccion.set(seccion, codigo); }, limpiar: () => seleccion.clear()};
})();

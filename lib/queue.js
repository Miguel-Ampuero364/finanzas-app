export function crearCola(almacen, clave) {
  const leer = () => {
    try {
      const datos = JSON.parse(almacen.getItem(clave) ?? '[]');
      return Array.isArray(datos) ? datos : [];
    } catch {
      return [];
    }
  };
  const guardar = (lista) => almacen.setItem(clave, JSON.stringify(lista));
  return {
    agregar(entrada) {
      const lista = leer();
      lista.push(entrada);
      guardar(lista);
    },
    lista: leer,
    pendientes: () => leer().filter((e) => !e.rechazo),
    quitar: (id) => guardar(leer().filter((e) => e.id !== id)),
    marcarRechazada: (id, motivo) =>
      guardar(leer().map((e) => (e.id === id ? { ...e, rechazo: motivo } : e))),
    reintentar: (id, categoria) =>
      guardar(leer().map(({ rechazo, ...e }) => (e.id === id ? { ...e, categoria } : rechazo ? { ...e, rechazo } : e))),
  };
}

export function nuevoId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

// Lo que la hoja rechazó por una categoría que cambió de nombre vuelve a la cola con el nuevo.
// Lo que ya está en la hoja no se reenvía: quedaría dos veces.
export function recuperarRechazadas(cola, renombrar, yaEsta) {
  for (const e of cola.lista()) {
    const categoria = e.rechazo === 'categoria' && !yaEsta(e) ? renombrar(e) : null;
    if (categoria) cola.reintentar(e.id, categoria);
  }
}

// alEnviar(entrada, respuesta) se llama por cada registro que el puente aceptó.
// renombrar(entrada) devuelve el nombre nuevo de una categoría que la hoja ya no tiene, o null.
export async function enviarPendientes(cola, api, alEnviar = null, renombrar = () => null) {
  let enviados = 0;
  for (let entrada of cola.pendientes()) {
    let respuesta;
    try {
      respuesta = await api.agregar(entrada);
      const categoria = respuesta.error === 'categoria' ? renombrar(entrada) : null;
      if (categoria) {
        entrada = { ...entrada, categoria };
        respuesta = await api.agregar(entrada);
      }
    } catch {
      return { enviados, error: 'red' };
    }
    if (respuesta.ok) {
      cola.quitar(entrada.id);
      enviados++;
      if (alEnviar) alEnviar(entrada, respuesta);
    } else if (respuesta.error === 'clave') {
      return { enviados, error: 'clave' };
    } else if (respuesta.error === 'interno') {
      return { enviados, error: 'puente' };
    } else {
      cola.marcarRechazada(entrada.id, respuesta.error);
    }
  }
  return { enviados, error: null };
}

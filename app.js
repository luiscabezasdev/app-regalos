// app.js — Pantallas y conexión con Supabase.
{
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const fmt = n => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
  const di = (t, mal) => { $('#msg').textContent = t; $('#msg').className = mal ? 'bad' : 'good'; };
  const { pesos } = Logica;

  // persistSession: false → al cerrar la pestaña no queda ninguna sesión guardada.
  const db = supabase.createClient(CONFIG.url, CONFIG.clave, { auth: { persistSession: false } });
  // Toda llamada pasa por aquí: si Supabase responde con error, se convierte en excepción.
  const pedir = async q => { const { data, error } = await q; if (error) throw error; return data; };

  let familias = null, sesion = null, correo = '', huella = '', caja = null, abierta = null, reloj = 0;
  const nombre = id => familias.nuc.find(n => n.id === id)?.name;

  // El titular es el primer miembro del núcleo, con su nombre y número.
  const titular = id => familias.nuc.find(n => n.id === id)?.miembros[0].name;

  // ---------- Vista de todos: total, saldos y transferencias ----------
  async function pintarCuentas() {
    const r = await pedir(db.rpc('resumen')), listo = r.listos === 3;
    $('#total').textContent = listo ? fmt(r.total) : 'Oculto';
    $('#estado').textContent = listo ? 'Los tres cargadores publicaron las cuentas.' : `${r.listos} de 3 cargadores han publicado.`;
    $('#cuentas').hidden = !listo;
    if (!listo) return;
    const dif = Object.values(r.saldos).reduce((a, b) => a + b, 0);
    $('#pagos').innerHTML = (dif ? `<p class="nota">Las cuentas no cuadran: ${dif > 0 ? 'sobran' : 'faltan'} ${fmt(Math.abs(dif))} en los aportes.</p>` : '') +
      (Logica.transferencias(r.saldos).map(p => `<div class="fila"><span>${esc(nombre(p.de))} le transfiere a ${esc(nombre(p.a))}</span><b>${fmt(p.v)}</b></div>`).join('') || '<p>Nadie debe nada.</p>');
    $('#saldos').innerHTML = familias.nuc.map(n => { const s = r.saldos[n.id];
      return `<div class="fila"><span>${esc(n.name)}</span><b class="${s < 0 ? 'bad' : 'good'}">${s > 0 ? 'Le devuelven ' + fmt(s) : s < 0 ? 'Devuelve ' + fmt(-s) : 'Al día'}</b></div>`; }).join('');
  }

  // ---------- Entrar con correo y contraseña ----------
  $('#entrar').addEventListener('submit', async e => {
    e.preventDefault(); const b = $('#entrar button'); b.disabled = true; di('Entrando…');
    try {
      const pass = $('#pass').value; correo = $('#correo').value.trim();
      const { error } = await db.auth.signInWithPassword({ email: correo, password: pass });
      if (error) return di(error.status === 400 ? 'Correo o contraseña incorrectos.' : 'No se pudo entrar. Revisa config.js y la conexión.', 1);
      sesion = await pedir(db.rpc('mi_sesion'));
      if (!sesion) { await db.auth.signOut(); return di('Este usuario no tiene perfil. Falta ejecutar 3_usuarios.sql.', 1); }
      familias = (await pedir(db.from('familias').select('datos').single())).datos;
      huella = pass; $('#pass').value = '';
      $('#entrar').hidden = true; $('#salir').hidden = false; di('');
      await pintarCuentas();
      if (sesion.rol !== 'familia') {
        $('#hola').textContent = 'Hola, ' + titular(sesion.nucleo); $('#hola').hidden = $('#claves').hidden = false;
        caja = await pedir(db.from('cajas').select('sal,iv,ct').maybeSingle());
        $('#rep-l').hidden = !!caja; $('#abrir').hidden = false;
        $('#abrir-t').textContent = caja ? 'Escribe tu frase secreta para descifrar tus valores.'
          : 'Crea una frase secreta de 12 caracteres o más, distinta de tu contraseña. Supabase recibe la contraseña, pero nunca la frase. Si la pierdes, nadie puede recuperar tus valores.';
      }
      vivo();
    } catch { di('Algo falló al leer los datos. Revisa que hayas ejecutado los tres archivos SQL.', 1); }
    finally { b.disabled = false; }
  });

  // ---------- Abrir la caja con la frase secreta ----------
  $('#abrir').addEventListener('submit', async e => {
    e.preventDefault(); const frase = $('#frase').value, b = $('#abrir button');
    if (!caja) {
      if (frase.length < 12) return di('La frase debe tener al menos 12 caracteres.', 1);
      if (frase === huella) return di('La frase debe ser distinta de tu contraseña.', 1);
      if (frase !== $('#rep').value) return di('Las dos frases no coinciden.', 1);
    }
    b.disabled = true; di('Abriendo…');
    try {
      const sal = caja?.sal || Cifrado.nuevaSal(), k = await Cifrado.llave(frase, sal);
      let datos = { valores: {}, aportes: {} };
      if (caja) try { datos = await Cifrado.descifrar(k, caja); } catch { return di('Esa no es tu frase secreta.', 1); }
      abierta = { sal, k, datos }; $('#frase').value = $('#rep').value = ''; $('#abrir').hidden = true; di('');
      pintarCaja();
    } finally { b.disabled = false; }
  });

  function pintarCaja() {
    const { valores, aportes } = abierta.datos;
    const campo = (t, id, n, v) => `<label>${esc(n)}<input type="number" inputmode="numeric" min="0" step="1" data-${t}="${esc(id)}" value="${pesos(v) || ''}"></label>`;
    $('#caja').innerHTML = familias.nuc.filter(n => sesion.nucleos.includes(n.id)).map(n =>
      `<fieldset><legend>Regalos para ${esc(n.name)}</legend><div class="g">${n.miembros.map(m => campo('v', m.id, m.name, valores[m.id])).join('')}</div>
       <div class="puso">${campo('a', n.id, 'Cuánto puso ' + n.name + ' comprando regalos', aportes[n.id])}</div></fieldset>`).join('') +
      `<p class="soft">“Guardar” solo guarda el paquete cifrado. “Publicar” envía las sumas para que la familia vea cuánto devolver.</p>
       <div class="r"><button class="p">Guardar cifrado</button><button type="button" data-x="publicar">Publicar cuentas</button><button type="button" data-x="retirar">Retirar lo publicado</button></div>`;
    $('#caja').hidden = false;
  }
  function leer() {
    const d = { valores: {}, aportes: {} };
    document.querySelectorAll('#caja [data-v]').forEach(i => { if (pesos(i.value)) d.valores[i.dataset.v] = pesos(i.value); });
    document.querySelectorAll('#caja [data-a]').forEach(i => { if (pesos(i.value)) d.aportes[i.dataset.a] = pesos(i.value); });
    return d;
  }
  const cambio = () => abierta && JSON.stringify(leer()) !== JSON.stringify(abierta.datos);
  async function guardar() {
    const datos = leer(), paquete = await Cifrado.cifrar(abierta.k, datos);
    await pedir(db.from('cajas').upsert({ rol: sesion.rol, sal: abierta.sal, ...paquete }));
    caja = { sal: abierta.sal, ...paquete }; abierta.datos = datos; return datos;
  }
  $('#caja').addEventListener('submit', async e => { e.preventDefault(); try { await guardar(); di('Guardado y cifrado. Si ya habías publicado, publica otra vez para actualizar.'); } catch { di('No se pudo guardar.', 1); } });
  $('#caja').addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    try {
      if (b.dataset.x === 'retirar') { await pedir(db.from('publicado').delete().eq('rol', sesion.rol)); await pintarCuentas(); return di('Retirado. La familia ya no ve las cuentas.'); }
      const faltan = [...document.querySelectorAll('#caja [data-v]')].filter(i => !pesos(i.value)).length;
      if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = faltan ? `Publicar aunque faltan ${faltan} regalos` : 'Sí, publicar las sumas'; return; }
      delete b.dataset.ok; b.textContent = 'Publicar cuentas';
      const { cuotas, total, sinPagador } = Logica.cuotasParciales(familias, leer().valores);
      if (sinPagador.length) return di('Nadie paga el regalo de ' + sinPagador.join(', ') + '. Revisa las exenciones.', 1);
      const d = await guardar();
      await pedir(db.from('publicado').upsert({ rol: sesion.rol, total, cuotas, aportes: d.aportes }));
      await pintarCuentas(); di('Publicado.');
    } catch { di('No se pudo completar. Revisa la conexión.', 1); }
  });

  // ---------- Cambiar claves ----------
  // Son dos cambios distintos: la contraseña la guarda Supabase; la frase no la
  // conoce nadie, así que cambiarla significa volver a cifrar la caja.
  function alCambiar(sel, minimo, hacer) {
    $(sel).addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, b = f.querySelector('button');
      const [actual, nueva, rep] = ['actual', 'nueva', 'rep'].map(n => f.elements[n].value);
      if (nueva.length < minimo) return di(`La nueva debe tener al menos ${minimo} caracteres.`, 1);
      if (nueva !== rep) return di('Las dos nuevas no coinciden.', 1);
      if (nueva === actual) return di('La nueva es igual a la actual.', 1);
      b.disabled = true; di('Cambiando…');
      try { const mal = await hacer(actual, nueva); if (mal) return di(mal, 1); f.reset(); di('Cambio hecho. Úsala la próxima vez.'); }
      catch { di('No se pudo cambiar. Sigue valiendo la anterior.', 1); }
      finally { b.disabled = false; }
    });
  }
  alCambiar('#cambia-pass', 10, async (actual, nueva) => {
    if (actual !== huella) return 'La contraseña actual no es correcta.';
    // Si la nueva abre la caja, es igual a la frase, y Supabase no debe conocer la frase.
    if (caja && await Cifrado.descifrar(await Cifrado.llave(nueva, caja.sal), caja).then(() => true, () => false)) return 'La contraseña debe ser distinta de tu frase secreta.';
    const { error } = await db.auth.updateUser({ password: nueva, current_password: actual });
    if (error?.code === 'weak_password') return 'Supabase la considera débil. Prueba con una más larga.';
    if (error) throw error;
    huella = nueva;
  });
  alCambiar('#cambia-frase', 12, async (actual, nueva) => {
    if (!caja || !abierta) return 'Primero abre tu caja y guarda tus valores.';
    if (nueva === huella) return 'La frase debe ser distinta de tu contraseña.';
    try { await Cifrado.descifrar(await Cifrado.llave(actual, caja.sal), caja); } catch { return 'La frase actual no es correcta.'; }
    const antes = { sal: abierta.sal, k: abierta.k };
    abierta.sal = Cifrado.nuevaSal(); abierta.k = await Cifrado.llave(nueva, abierta.sal);
    try { await guardar(); } catch (e) { Object.assign(abierta, antes); throw e; }
  });

  // ---------- Salir (a mano, o sola tras 10 minutos sin uso) ----------
  async function salir(texto = '') {
    clearTimeout(reloj); sesion = familias = caja = abierta = null; correo = huella = '';
    $('#cambia-pass').reset(); $('#cambia-frase').reset(); $('#claves').open = false;
    $('#caja').innerHTML = ''; ['#caja', '#abrir', '#cuentas', '#salir', '#hola', '#claves'].forEach(s => { $(s).hidden = true; });
    $('#entrar').hidden = false; $('#total').textContent = 'Oculto'; $('#estado').textContent = 'Entra para ver las cuentas.'; di(texto);
    await db.auth.signOut({ scope: 'local' });   // "local": no saca a los demás que usan la cuenta familia
  }
  $('#salir').addEventListener('click', async () => {
    if (cambio() && !$('#salir').dataset.ok) { $('#salir').dataset.ok = 1; $('#salir').textContent = 'Salir sin guardar'; return; }
    delete $('#salir').dataset.ok; $('#salir').textContent = 'Cerrar sesión'; await salir();
  });
  function vivo() {
    clearTimeout(reloj);
    if (sesion) reloj = setTimeout(async () => { try { if (cambio()) await guardar(); await salir('Cerré la sesión por inactividad.'); } catch { await salir('Cerré la sesión sin poder guardar los últimos cambios.'); } }, 600000);
  }
  document.addEventListener('input', vivo); document.addEventListener('click', vivo);
}

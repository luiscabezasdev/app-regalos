// app.js — Pantallas y conexión con Supabase.
{
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const fmt = n => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
  const di = (t, mal) => { $('#msg').textContent = t; $('#msg').className = mal ? 'bad' : 'good'; };
  const { pesos } = Logica;
  const cajaVacia = () => ({ valores: {}, aportes: {}, exentos: familias.exentos || {} });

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
    const pagos = Logica.transferencias(r.saldos);
    Tablero.pintar({ nucleos: familias.nuc, saldos: r.saldos, pagos, nombre, esc, fmt, pesos });
    const dif = Object.values(r.saldos).reduce((a, b) => a + b, 0);
    $('#pagos').innerHTML = (dif ? `<p class="nota">Las cuentas no cuadran: ${dif > 0 ? 'sobran' : 'faltan'} ${fmt(Math.abs(dif))} en los aportes.</p>` : '') +
      (pagos.map(p => `<div class="fila"><span>${esc(nombre(p.de))} le transfiere a ${esc(nombre(p.a))}</span><b>${fmt(p.v)}</b></div>`).join('') || '<p>Nadie debe nada.</p>');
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
      let datos = cajaVacia();
      if (caja) try { datos = { ...datos, ...await Cifrado.descifrar(k, caja) }; } catch { return di('Esa no es tu frase secreta.', 1); }
      abierta = { sal, k, datos }; $('#frase').value = $('#rep').value = ''; $('#abrir').hidden = true; di('');
      pintarCaja(datos); abierta.datos = leer(); $('#copia').hidden = false;
    } finally { b.disabled = false; }
  });

  const misNucleos = () => familias.nuc.filter(n => sesion.nucleos.includes(n.id));

  // Un bloque por núcleo que paga, con las personas cuyos regalos cargo yo.
  function bloqueExentos(exentos) {
    return familias.nuc.map(n => {
      const personas = misNucleos().filter(x => x !== n).flatMap(x => x.miembros);
      if (!personas.length) return '';
      const parejas = personas.some(m => m.rol === 'pareja');
      return `<details class="quien" data-paga="${esc(n.id)}"><summary>${esc(n.name)}: <span></span></summary>` +
        (parejas ? '<label class="check"><input type="checkbox" data-parejas><b>No aporta a las parejas</b></label>' : '') +
        `<div class="g">${personas.map(m => `<label class="check"><input type="checkbox" data-e="${esc(m.id)}"${m.rol === 'pareja' ? ' data-par' : ''}${(exentos[m.id] || []).includes(n.id) ? ' checked' : ''}>${esc(m.name)}${m.rol === 'pareja' ? ' (pareja)' : ''}</label>`).join('')}</div></details>`;
    }).join('');
  }
  // Escribe los textos que dependen de las casillas y los valores.
  function refrescar() {
    document.querySelectorAll('#caja .quien').forEach(q => {
      const no = q.querySelectorAll('[data-e]:checked').length, par = [...q.querySelectorAll('[data-par]')], t = q.querySelector('[data-parejas]');
      q.querySelector('summary span').textContent = no ? `no aporta a ${no}` : 'aporta a todos';
      if (t) { const si = par.filter(x => x.checked).length; t.checked = si === par.length; t.indeterminate = si > 0 && si < par.length; }
    });
    const { exentos } = leer();
    document.querySelectorAll('#caja [data-v]').forEach(i => {
      const n = Logica.pagadores(familias, i.dataset.v, exentos).length, v = pesos(i.value);
      i.nextElementSibling.textContent = !n ? 'Nadie aporta para este regalo' : `Pagan ${n}` + (v ? `: ${fmt(v / n)} cada uno` : '');
      i.nextElementSibling.className = n ? '' : 'bad';
    });
  }
  $('#caja').addEventListener('input', e => {
    // Al marcar "parejas" se marcan todas; después se puede desmarcar alguna.
    if (e.target.matches('[data-parejas]')) e.target.closest('.quien').querySelectorAll('[data-par]').forEach(x => { x.checked = e.target.checked; });
    refrescar();
  });

  function pintarCaja({ valores, aportes, exentos }) {
    const campo = (t, id, n, v) => `<label>${esc(n)}<input type="number" inputmode="numeric" min="0" step="1" data-${t}="${esc(id)}" value="${pesos(v) || ''}">${t === 'v' ? '<small></small>' : ''}</label>`;
    $('#caja').innerHTML = misNucleos().map(n =>
      `<fieldset><legend>Regalos para ${esc(n.name)}</legend><div class="g">${n.miembros.map(m => campo('v', m.id, m.name, valores[m.id])).join('')}</div>
       <div class="puso">${campo('a', n.id, 'Cuánto puso ' + n.name + ' comprando regalos', aportes[n.id])}</div></fieldset>`).join('') +
      `<fieldset><legend>Quién no aporta</legend><p class="soft">Marca las personas a las que un núcleo no les aporta. Su parte se divide en partes iguales entre los demás.</p>${bloqueExentos(exentos)}</fieldset>` +
      `<p class="soft">“Guardar” solo guarda el paquete cifrado. “Publicar” envía las sumas para que la familia vea cuánto devolver.</p>
       <div class="r"><button class="p">Guardar cifrado</button><button type="button" data-x="publicar">Publicar cuentas</button><button type="button" data-x="retirar">Retirar lo publicado</button></div>`;
    $('#caja').hidden = false; refrescar();
  }
  function leer() {
    const d = { valores: {}, aportes: {}, exentos: {} };
    document.querySelectorAll('#caja [data-v]').forEach(i => { if (pesos(i.value)) d.valores[i.dataset.v] = pesos(i.value); });
    document.querySelectorAll('#caja [data-a]').forEach(i => { if (pesos(i.value)) d.aportes[i.dataset.a] = pesos(i.value); });
    document.querySelectorAll('#caja [data-e]:checked').forEach(i => { (d.exentos[i.dataset.e] ??= []).push(i.closest('.quien').dataset.paga); });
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
      const ahora = leer(), { cuotas, total, sinPagador } = Logica.cuotasParciales(familias, ahora.valores, ahora.exentos);
      if (sinPagador.length) return di('Nadie paga el regalo de ' + sinPagador.join(', ') + '. Revisa “Quién no aporta”.', 1);
      const d = await guardar();
      await pedir(db.from('publicado').upsert({ rol: sesion.rol, total, cuotas, aportes: d.aportes }));
      await pintarCuentas(); di('Publicado.');
    } catch { di('No se pudo completar. Revisa la conexión.', 1); }
  });

  // ---------- Exportar e importar ----------
  // El archivo es la caja cifrada: { app, sal, iv, ct }. Se puede guardar o
  // enviar sin revelar nada, porque la llave sale de la frase.
  $('#exportar').addEventListener('click', async () => {
    try {
      const paquete = await Cifrado.cifrar(abierta.k, leer());
      const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'regalos-en-secreto', sal: abierta.sal, ...paquete }, null, 1)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `regalos-${sesion.rol}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000); di('Archivo descargado. Para usarlo necesitas tu frase secreta.');
    } catch { di('No se pudo crear el archivo.', 1); }
  });
  $('#importar').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector('button');
    b.disabled = true; di('Leyendo…');
    try {
      let p; try { p = JSON.parse(await f.elements.archivo.files[0].text()); } catch { return di('Ese archivo no es un JSON.', 1); }
      if (p?.app !== 'regalos-en-secreto') return di('Ese JSON no salió de esta página.', 1);
      let d; try { d = await Cifrado.descifrar(await Cifrado.llave(f.elements.frase.value, p.sal), p); } catch { return di('Esa no es la frase con la que se exportó.', 1); }
      // Solo entra lo que me toca cargar a mí.
      const mias = misNucleos().flatMap(n => n.miembros.map(m => m.id)), hay = Object.keys(d.valores || {});
      if (hay.length && !hay.some(id => mias.includes(id))) return di('Ese archivo es de otro cargador.', 1);
      pintarCaja({ ...cajaVacia(), ...d }); f.reset(); di('Archivo cargado. Revísalo y pulsa “Guardar cifrado”.');
    } finally { b.disabled = false; }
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
    $('#cambia-pass').reset(); $('#cambia-frase').reset(); $('#importar').reset(); $('#claves').open = $('#copia').open = false; Tablero.borrar();
    $('#caja').innerHTML = ''; ['#caja', '#abrir', '#cuentas', '#salir', '#hola', '#claves', '#copia'].forEach(s => { $(s).hidden = true; });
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

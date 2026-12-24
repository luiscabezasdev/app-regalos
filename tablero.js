// tablero.js — Explica por qué da cada resultado, usando solo totales.
// Nunca muestra ni pide el valor de un regalo.
window.Tablero = (() => {
  const $ = s => document.querySelector(s);
  let d = null, elegido = '', paso = 0;   // d = lo que hay para explicar; elegido = núcleo; paso = transferencia

  // Saldos después de las primeras n transferencias.
  function saldosTras(n) {
    const s = { ...d.saldos };
    d.pagos.slice(0, n).forEach(p => { s[p.de] += p.v; s[p.a] -= p.v; });
    return s;
  }

  // 1. Por qué un núcleo paga o recibe.
  function pintarNucleo() {
    $('#t-nucleos').innerHTML = d.nucleos.map(n => `<button type="button" data-n="${d.esc(n.id)}" aria-pressed="${n.id === elegido}">${d.esc(n.name)}</button>`).join('');
    const nom = d.esc(d.nucleos.find(n => n.id === elegido).name), s = d.saldos[elegido], v = d.fmt(Math.abs(s));
    const suyas = d.pagos.filter(p => p.de === elegido || p.a === elegido);
    $('#t-porque').innerHTML = `<p>${s < 0 ? `${nom} puso <b>${v} menos</b> de lo que le toca, por eso devuelve esa diferencia.`
      : s > 0 ? `${nom} puso <b>${v} más</b> de lo que le toca, por eso se la devuelven.`
      : `${nom} puso justo lo que le toca. No paga ni recibe.`}</p>` +
      suyas.map(p => `<p class="soft">${p.de === elegido ? `Le transfiere ${d.fmt(p.v)} a ${d.esc(d.nombre(p.a))}.` : `Recibe ${d.fmt(p.v)} de ${d.esc(d.nombre(p.de))}.`}</p>`).join('');
    $('#t-puso').value = ''; pintarResta();
  }
  // Saldo = puso − le toca. Si conoces dos de los tres números, despejas el otro.
  function pintarResta() {
    const puso = d.pesos($('#t-puso').value), toca = puso - d.saldos[elegido];
    $('#t-resta').textContent = !$('#t-puso').value ? 'Saldo = lo que puso − lo que le toca'
      : toca < 0 ? 'Ese número no cuadra con el saldo: tuvo que poner más.'
      : `${d.fmt(puso)} que puso − ${d.fmt(toca)} que le toca = ${d.fmt(d.saldos[elegido])}`;
  }

  // 2. Las transferencias, una por una.
  function pintarPaso() {
    const s = saldosTras(paso), p = d.pagos[paso - 1], fin = paso === d.pagos.length;
    $('#t-paso').innerHTML = p ? `<p><b>Paso ${paso} de ${d.pagos.length}.</b> ${d.esc(d.nombre(p.de))} es quien más debe y ${d.esc(d.nombre(p.a))} a quien más le deben. Se transfieren ${d.fmt(p.v)}, la menor de las dos cantidades.</p>`
      : d.pagos.length ? '<p>Así empiezan los saldos. En cada paso, quien más debe le paga a quien más le deben.</p>' : '<p>Todos están al día. No hay transferencias.</p>';
    $('#t-saldos').innerHTML = d.nucleos.map(n => `<div class="fila${p && (n.id === p.de || n.id === p.a) ? ' toca' : ''}"><span>${d.esc(n.name)}</span><b class="${s[n.id] < 0 ? 'bad' : 'good'}">${d.fmt(s[n.id])}</b></div>`).join('');
    $('#t-atras').disabled = !paso; $('#t-sigue').disabled = fin;
  }

  // 3. Un regalo inventado, para ver cómo se parte.
  function pintarEjemplo() {
    const valor = d.pesos($('#t-valor').value), otros = d.nucleos.length - 1, no = Number($('#t-no').value);
    const partes = Logica.repartir(valor, otros - no), distintas = partes[0] !== partes.at(-1);
    $('#t-ejemplo').textContent = `Son ${d.nucleos.length} núcleos. El que recibe el regalo no paga, y ${no} ${no === 1 ? 'no aporta' : 'no aportan'}. Quedan ${otros - no}: ` +
      `${d.fmt(valor)} ÷ ${otros - no} = ${d.fmt(partes.at(-1))}${distintas ? `. Los pesos que sobran se reparten de a uno: ${partes.filter(x => x === partes[0]).length} pagan ${d.fmt(partes[0])}.` : ' cada uno.'}`;
  }

  $('#t-nucleos').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) { elegido = b.dataset.n; pintarNucleo(); $(`#t-nucleos [data-n="${elegido}"]`).focus(); } });
  $('#t-puso').addEventListener('input', pintarResta);
  $('#t-atras').addEventListener('click', () => { paso--; pintarPaso(); });
  $('#t-sigue').addEventListener('click', () => { paso++; pintarPaso(); });
  $('#t-valor').addEventListener('input', pintarEjemplo); $('#t-no').addEventListener('change', pintarEjemplo);

  function pintar(datos) {
    d = datos; paso = 0; elegido = d.nucleos.some(n => n.id === elegido) ? elegido : d.nucleos[0].id;
    $('#t-no').innerHTML = d.nucleos.slice(1).map((_, i) => `<option>${i}</option>`).join('');
    pintarNucleo(); pintarPaso(); pintarEjemplo();
  }
  function borrar() {
    d = null; elegido = ''; $('#tablero').open = false; $('#t-puso').value = '';
    ['#t-nucleos', '#t-porque', '#t-resta', '#t-paso', '#t-saldos'].forEach(s => { $(s).textContent = ''; });
  }
  return { pintar, borrar };
})();

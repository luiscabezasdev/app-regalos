// logica.js — Las cuentas del modo "cada núcleo no paga lo suyo".
(function (global) {
  const pesos = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };

  // 100 entre 3 = 34 + 33 + 33: nunca se pierde un peso.
  function repartir(total, n) {
    const base = Math.floor(total / n), sobra = total - base * n;
    return Array.from({ length: n }, (_, i) => base + (i < sobra ? 1 : 0));
  }

  // Quiénes pagan el regalo de una persona: todos los núcleos, menos el suyo y
  // los que no aportan para ella.
  function pagadores(familias, persona, exentos) {
    return familias.nuc.filter(n => !n.miembros.some(m => m.id === persona) && !(exentos[persona] || []).includes(n.id));
  }

  // LA IDEA CLAVE: la cuota de un núcleo es una SUMA de pedacitos de regalos.
  // Por eso cada cargador puede calcular las cuotas de su parte sin conocer la
  // otra, y la base solo suma las dos partes. Nadie junta todos los valores.
  // exentos = { persona: [núcleos que no aportan para su regalo] }
  function cuotasParciales(familias, valores, exentos = familias.exentos || {}) {
    const cuotas = Object.fromEntries(familias.nuc.map(n => [n.id, 0]));
    let total = 0, turno = 0;
    const sinPagador = [];
    for (const duena of familias.nuc) for (const m of duena.miembros) {
      const valor = pesos(valores[m.id]), k = turno++;   // k reparte el peso sobrante por turnos
      if (!valor) continue;
      const pagan = pagadores(familias, m.id, exentos);
      if (!pagan.length) { sinPagador.push(m.name); continue; }
      const partes = repartir(valor, pagan.length);
      pagan.forEach((n, i) => { cuotas[n.id] += partes[(i + k) % partes.length]; });
      total += valor;
    }
    return { cuotas, total, sinPagador };
  }

  // El que más debe le paga al que más le deben, hasta que alguno queda en cero.
  function transferencias(saldos) {
    const recibe = Object.entries(saldos).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
    const paga = Object.entries(saldos).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
    const pagos = [];
    while (recibe.length && paga.length) {
      const v = Math.min(recibe[0].v, paga[0].v);
      pagos.push({ de: paga[0].id, a: recibe[0].id, v });
      recibe[0].v -= v; paga[0].v -= v;
      if (!recibe[0].v) recibe.shift();
      if (!paga[0].v) paga.shift();
    }
    return pagos;
  }
  const api = { pesos, repartir, pagadores, cuotasParciales, transferencias };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else global.Logica = api;
})(this);

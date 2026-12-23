// cifrado.js — Convierte los valores en un texto ilegible, dentro del navegador.
//   1. PBKDF2 transforma la frase secreta en una llave. Es lento a propósito,
//      para que probar millones de frases cueste mucho.
//   2. AES-GCM cifra. Con otra llave, descifrar da error.
// La frase no se guarda ni se envía a ninguna parte.
window.Cifrado = (() => {
  const aTexto = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const aBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function llave(frase, sal) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(frase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: aBytes(sal), iterations: 600000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const nuevaSal = () => aTexto(crypto.getRandomValues(new Uint8Array(16)));

  async function cifrar(k, datos) {
    const iv = crypto.getRandomValues(new Uint8Array(12));   // distinto cada vez
    // Relleno: así el tamaño del paquete no da pistas de cuántos valores hay.
    const texto = new TextEncoder().encode(JSON.stringify(datos).padEnd(8192));
    return { iv: aTexto(iv), ct: aTexto(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, texto)) };
  }
  async function descifrar(k, caja) {
    const b = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: aBytes(caja.iv) }, k, aBytes(caja.ct));
    return JSON.parse(new TextDecoder().decode(b));
  }
  return { llave, nuevaSal, cifrar, descifrar };
})();

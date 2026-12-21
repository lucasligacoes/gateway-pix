// pix.js — Payload Pix (BR Code / EMV) — puro, sem DOM.
// Gera o "Pix copia e cola" e valida. Sem servidor, sem taxa, sem intermediário.
// Padrão: Manual de Padrões para Iniciação do Arranjo Pix (BCB).
(function (root) {
  'use strict';

  // Campo EMV: ID (2) + tamanho (2) + valor
  function tlv(id, value) {
    value = String(value);
    if (value.length > 99) value = value.slice(0, 99);
    return id + String(value.length).padStart(2, '0') + value;
  }

  // CRC16-CCITT-FALSE (polinômio 0x1021, início 0xFFFF) — o que o Pix usa.
  function crc16ccitt(str) {
    var crc = 0xFFFF;
    for (var i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) << 8);
      for (var j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
        crc &= 0xFFFF;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function removeAccents(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  // Nome do recebedor: maiúsculo, sem acento, só letras/números/espaço, máx 25.
  function sanitizeName(s) {
    s = removeAccents(s).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    return s.slice(0, 25) || 'RECEBEDOR';
  }

  // Cidade: maiúsculo, sem acento, máx 15.
  function sanitizeCity(s) {
    s = removeAccents(s).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    return s.slice(0, 15) || 'BRASIL';
  }

  // Normaliza a chave Pix. Telefone vira E.164 (+55...). CPF/CNPJ/e-mail ficam como estão.
  function normalizeKey(key) {
    key = String(key || '').trim();
    var digits = key.replace(/\D/g, '');
    // Telefone brasileiro: 10 ou 11 dígitos (DDD + número) -> +55...
    if (/^\+?55\d{10,11}$/.test(key.replace(/[\s()-]/g, ''))) {
      return '+55' + digits.slice(-11);
    }
    if (digits.length === 11 && /^[1-9]{2}9\d{8}$/.test(digits)) {
      return '+55' + digits;
    }
    if (digits.length === 10 && /^[1-9]{2}[2-5]\d{7}$/.test(digits)) {
      return '+55' + digits;
    }
    // CPF (11 dígitos) ou CNPJ (14) sem formatação, ou e-mail, ou aleatória: devolve como veio.
    return key;
  }

  function makeTxid(prefix) {
    var p = String(prefix || 'PIX').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'PIX';
    var t = Date.now().toString(36).toUpperCase();
    var r = Math.random().toString(36).slice(2, 6).toUpperCase();
    return (p + t + r).slice(0, 25);
  }

  // Monta o payload completo (com CRC16 no final).
  function buildPixPayload(o) {
    o = o || {};
    var key = normalizeKey(o.key);
    var name = sanitizeName(o.name);
    var city = sanitizeCity(o.city);
    var amount = Number(o.amount);
    if (!isFinite(amount) || amount <= 0) throw new Error('Valor inválido');
    var amountStr = amount.toFixed(2);
    var txid = String(o.txid || makeTxid('PIX')).replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
    if (!txid) txid = makeTxid('PIX');

    var gui = tlv('00', 'br.gov.bcb.pix') + tlv('01', key);

    var payload = '';
    payload += tlv('00', '01');          // Payload Format Indicator
    payload += tlv('01', '12');          // Point of Initiation Method (dinâmico)
    payload += tlv('26', gui);           // Merchant Account Information (Pix)
    payload += tlv('52', '0000');        // Merchant Category Code
    payload += tlv('53', '986');         // Moeda: BRL
    payload += tlv('54', amountStr);     // Valor
    payload += tlv('58', 'BR');          // País
    payload += tlv('59', name);          // Nome do recebedor
    payload += tlv('60', city);          // Cidade
    payload += tlv('62', tlv('05', txid)); // TxID
    payload += '6304';
    payload += crc16ccitt(payload);
    return payload;
  }

  // Decodifica um payload EMV de volta para objeto (para teste/validação).
  function parseTLV(str) {
    var out = {};
    var i = 0;
    while (i + 4 <= str.length) {
      var id = str.slice(i, i + 2);
      var len = parseInt(str.slice(i + 2, i + 4), 10);
      if (isNaN(len) || len < 0 || i + 4 + len > str.length) break;
      out[id] = str.slice(i + 4, i + 4 + len);
      i += 4 + len;
    }
    return out;
  }

  function parsePixPayload(payload) {
    var f = parseTLV(payload);
    var out = {
      format: f['00'] || null,
      initiation: f['01'] || null,
      category: f['52'] || null,
      currency: f['53'] || null,
      amount: f['54'] || null,
      country: f['58'] || null,
      name: f['59'] || null,
      city: f['60'] || null,
      crc: f['63'] || null,
      raw: payload
    };
    if (f['26']) {
      var g = parseTLV(f['26']);
      out.gui = g['00'] || null;
      out.key = g['01'] || null;
    }
    if (f['62']) {
      var a = parseTLV(f['62']);
      out.txid = a['05'] || null;
    }
    return out;
  }

  // Verifica se o payload é válido: CRC confere + campos obrigatórios presentes.
  function verifyPixPayload(payload) {
    var errors = [];
    if (typeof payload !== 'string' || payload.length < 20) errors.push('payload curto demais');
    var p = parsePixPayload(payload);
    if (p.gui !== 'br.gov.bcb.pix') errors.push('GUI não é br.gov.bcb.pix');
    if (!p.key) errors.push('sem chave Pix');
    if (p.currency !== '986') errors.push('moeda não é 986 (BRL)');
    if (p.country !== 'BR') errors.push('país não é BR');
    if (!p.amount || isNaN(parseFloat(p.amount))) errors.push('sem valor');
    if (!p.name) errors.push('sem nome do recebedor');
    if (!p.txid) errors.push('sem TxID');
    if (payload.length >= 8) {
      var body = payload.slice(0, -4);
      var expect = crc16ccitt(body);
      if (p.crc !== expect) errors.push('CRC inválido (esperado ' + expect + ', veio ' + p.crc + ')');
    } else {
      errors.push('sem CRC');
    }
    return { valid: errors.length === 0, errors: errors, parsed: p };
  }

  var PixBR = {
    tlv: tlv,
    crc16ccitt: crc16ccitt,
    sanitizeName: sanitizeName,
    sanitizeCity: sanitizeCity,
    normalizeKey: normalizeKey,
    makeTxid: makeTxid,
    buildPixPayload: buildPixPayload,
    parsePixPayload: parsePixPayload,
    parseTLV: parseTLV,
    verifyPixPayload: verifyPixPayload
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PixBR;
  root.PixBR = PixBR;
})(typeof window !== 'undefined' ? window : globalThis);

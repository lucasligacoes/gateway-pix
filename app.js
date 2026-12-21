// app.js — Gateway Pix (vendedor + pagador). Tudo local, sem servidor.
(function () {
  'use strict';

  var DEFAULTS = {
    name: 'Pedro Lucas Alves Pereira',
    key: '(21) 98125-2022',
    city: 'Rio de Janeiro',
    wa: '21920509490'
  };

  // Produtos da Heidi (preço pode ser editado no campo de valor).
  var PRODUCTS = [
    { name: 'Pack 15 posts', price: 50 },
    { name: 'Cardápio digital', price: 40 },
    { name: 'Cardápio refeito', price: 30 },
    { name: 'Site', price: 100 },
    { name: 'Perfil no Google', price: 40 },
    { name: 'Agente de IA', price: '' }
  ];

  function $(id) { return document.getElementById(id); }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function brl(v) {
    return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  function loadJSON(k, fallback) {
    try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function getSettings() {
    var s = loadJSON('gwpix_settings', {});
    return {
      name: s.name || DEFAULTS.name,
      key: s.key || DEFAULTS.key,
      city: s.city || DEFAULTS.city,
      wa: (s.wa || DEFAULTS.wa).replace(/\D/g, '')
    };
  }
  function saveSettings(s) { saveJSON('gwpix_settings', s); }
  function getCharges() { return loadJSON('gwpix_charges', []); }
  function saveCharges(c) { saveJSON('gwpix_charges', c); }

  function renderQR(imgEl, payload) {
    try {
      var qr = qrcode(0, 'M');
      qr.addData(payload);
      qr.make();
      imgEl.src = qr.createDataURL(8, 8);
      return true;
    } catch (e) {
      imgEl.alt = 'Não foi possível gerar o QR. Use o Pix copia e cola abaixo.';
      return false;
    }
  }

  function copyText(text, okMsg) {
    function done() { toast(okMsg || 'Copiado!'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  function paymentLink(p) {
    var base = location.origin + location.pathname;
    var q = new URLSearchParams({
      k: p.key, n: p.name, c: p.city,
      v: String(p.amount), d: p.desc || '', t: p.txid, w: p.wa || ''
    });
    return base + '?' + q.toString();
  }

  // ---------------- Visão do vendedor ----------------
  var selectedProduct = null;

  function buildChips() {
    var box = $('product-chips');
    box.innerHTML = '';
    PRODUCTS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = p.name + (p.price !== '' ? ' · ' + brl(p.price) : '');
      b.onclick = function () {
        selectedProduct = p;
        var chips = box.querySelectorAll('.chip');
        chips.forEach(function (c) { c.classList.remove('sel'); });
        b.classList.add('sel');
        $('f-desc').value = p.name === 'Agente de IA'
          ? 'Agente de IA no WhatsApp'
          : p.name + (p.name === 'Pack 15 posts' ? ' para 2027' : '');
        if (p.price !== '') $('f-amount').value = String(p.price).replace('.', ',');
        $('f-amount').focus();
      };
      box.appendChild(b);
    });
  }

  function renderCharges() {
    var list = $('charges-list');
    var charges = getCharges();
    $('charges-empty').classList.toggle('hidden', charges.length > 0);
    list.innerHTML = '';
    charges.slice().reverse().forEach(function (ch) {
      var div = document.createElement('div');
      div.className = 'charge';
      var tag = ch.status === 'confirmado'
        ? '<span class="tag tag-ok">RECEBIDO</span>'
        : '<span class="tag tag-wait">AGUARDANDO</span>';
      div.innerHTML =
        '<div class="row"><span>' + escapeHtml(ch.desc || 'Cobrança') + '</span><span class="amt">' + brl(ch.amount) + '</span></div>' +
        '<div class="row"><span>' + tag + '</span></div>' +
        '<div class="meta">TxID ' + escapeHtml(ch.txid) + ' · ' + new Date(ch.createdAt).toLocaleString('pt-BR') + '</div>' +
        '<div class="actions">' +
          (ch.status === 'confirmado'
            ? '<button class="btn-confirm" disabled>✓ Confirmado</button>'
            : '<button class="btn-confirm">Marcar como recebido</button>') +
          '<button class="btn-del">Excluir</button>' +
        '</div>';
      var btns = div.querySelectorAll('button');
      if (ch.status !== 'confirmado') {
        btns[0].onclick = function () {
          var all = getCharges();
          var it = all.find(function (x) { return x.txid === ch.txid; });
          if (it) { it.status = 'confirmado'; saveCharges(all); renderCharges(); toast('Marcado como recebido.'); }
        };
      }
      btns[btns.length - 1].onclick = function () {
        saveCharges(getCharges().filter(function (x) { return x.txid !== ch.txid; }));
        renderCharges();
      };
      list.appendChild(div);
    });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function generateCharge() {
    var desc = $('f-desc').value.trim();
    var rawAmt = $('f-amount').value.replace(',', '.');
    var amount = parseFloat(rawAmt);
    if (!desc) { toast('Escreva o que está vendendo.'); $('f-desc').focus(); return; }
    if (!isFinite(amount) || amount <= 0) { toast('Digite um valor maior que zero.'); $('f-amount').focus(); return; }
    var s = getSettings();
    var txid = PixBR.makeTxid('PIX');
    var payload;
    try {
      payload = PixBR.buildPixPayload({ key: s.key, name: s.name, city: s.city, amount: amount, txid: txid });
    } catch (e) {
      toast('Erro ao gerar o Pix: ' + e.message);
      return;
    }
    var charge = { desc: desc, amount: amount, txid: txid, payload: payload, status: 'aguardando', createdAt: Date.now() };
    var all = getCharges();
    all.push(charge);
    saveCharges(all);

    $('res-product').textContent = desc;
    $('res-amount').textContent = brl(amount);
    $('res-copia').textContent = payload;
    renderQR($('res-qr'), payload);
    $('result-card').classList.remove('hidden');
    $('result-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    renderCharges();

    var link = paymentLink({ key: s.key, name: s.name, city: s.city, amount: amount, desc: desc, txid: txid, wa: s.wa });
    $('btn-copy-link').onclick = function () { copyText(link, 'Link copiado!'); };
    $('btn-share-wa').onclick = function () {
      var msg = 'Olá! Segue o pagamento via Pix: ' + desc + ' — ' + brl(amount) + '. Pague aqui: ' + link;
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
    };
    $('btn-copy-copia-2').onclick = function () { copyText(payload, 'Código Pix copiado!'); };
    toast('QR Code Pix gerado!');
  }

  // ---------------- Visão de pagamento ----------------
  function showPayView() {
    var q = new URLSearchParams(location.search);
    if (!q.get('v')) return false;
    var amount = parseFloat(q.get('v'));
    if (!isFinite(amount) || amount <= 0) return false;
    var p = {
      key: q.get('k') || DEFAULTS.key,
      name: q.get('n') || DEFAULTS.name,
      city: q.get('c') || DEFAULTS.city,
      amount: amount,
      desc: q.get('d') || 'Pagamento via Pix',
      txid: (q.get('t') || PixBR.makeTxid('PIX')).replace(/[^A-Za-z0-9]/g, '').slice(0, 25),
      wa: (q.get('w') || '').replace(/\D/g, '')
    };
    var payload;
    try {
      payload = PixBR.buildPixPayload(p);
    } catch (e) {
      return false;
    }
    $('sell-view').classList.add('hidden');
    $('pay-view').classList.remove('hidden');
    $('pay-product').textContent = p.desc;
    $('pay-amount').textContent = brl(amount);
    $('pay-receiver').textContent = 'Para: ' + PixBR.sanitizeName(p.name) + ' · Pix: ' + p.key;
    $('pay-copia').textContent = payload;
    renderQR($('pay-qr'), payload);
    $('btn-copy-copia').onclick = function () { copyText(payload, 'Código Pix copiado!'); };
    $('btn-paid').onclick = function () {
      if (!p.wa) { toast('Sem WhatsApp do vendedor neste link.'); return; }
      var msg = 'Olá! Paguei ' + brl(amount) + ' (' + p.desc + ') via Pix. TxID: ' + p.txid + '. Segue o comprovante:';
      window.open('https://wa.me/' + p.wa + '?text=' + encodeURIComponent(msg), '_blank');
    };
    $('btn-back').onclick = function () { location.href = location.pathname; };
    return true;
  }

  // ---------------- Início ----------------
  function init() {
    var s = getSettings();
    $('s-name').value = s.name;
    $('s-key').value = s.key;
    $('s-city').value = s.city;
    $('s-wa').value = s.wa;
    buildChips();
    renderCharges();
    $('btn-generate').onclick = generateCharge;
    $('btn-save-settings').onclick = function () {
      var ns = {
        name: $('s-name').value.trim() || DEFAULTS.name,
        key: $('s-key').value.trim() || DEFAULTS.key,
        city: $('s-city').value.trim() || DEFAULTS.city,
        wa: $('s-wa').value.replace(/\D/g, '') || DEFAULTS.wa
      };
      saveSettings(ns);
      toast('Recebedor salvo.');
    };
    showPayView();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

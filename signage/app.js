(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const { PX, esc, installFonts, buildPages, fitAll, Speller } = VMM;
  let cfg = null, tpl = null, type = '', generated = false;
  const speller = new Speller();
  const toast = t => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => e.style.display = 'none', 2600); };

  /* ---------- load config (server first, device cache as fallback) ---------- */
  async function loadConfig() {
    try { const r = await fetch('config.json?v=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; cfg = await r.json(); try { localStorage.setItem('vmm_cfg', JSON.stringify(cfg)); } catch (e) {} }
    catch (e) { try { cfg = JSON.parse(localStorage.getItem('vmm_cfg')); } catch (e2) {} }
    if (!cfg) { document.body.innerHTML = '<p style="padding:30px">Cannot reach the server and no saved templates on this device.</p>'; throw new Error('no config'); }
  }
  async function init() {
    await loadConfig();
    $('#region').textContent = (cfg.settings && cfg.settings.region) || '';
    $('#division').innerHTML = '<option value="">— Select division —</option>' + cfg.divisions.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
    drawSeg();
    await installFonts(cfg);
    speller.load('words.txt', cfg.dictionary).then(() => { checkSpelling(); if (generated) render(); }).catch(() => $('#okline').textContent = 'Spell checker dictionary not loaded.');
  }

  /* ---------- team PIN ---------- */

  /* ---------- step 1-2: segment, then only that segment's divisions ---------- */
  let seg = '', divSel = '';
  function drawSeg() {
    $('#segSel').innerHTML = '<option value="">— Select segment —</option>' + (cfg.segments || []).map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    $('#segSel').onchange = () => { seg = $('#segSel').value; divSel = ''; drawDiv(); setDiv(); };
    $('#divSel').onchange = () => { divSel = $('#divSel').value; setDiv(); };
  }
  function drawDiv() {
    const s = (cfg.segments || []).find(x => x.id === seg);
    $('#c1b').classList.toggle('off', !s);
    $('#divSel').innerHTML = '<option value="">— Select division —</option>' + (s ? s.divisions.map(d => `<option value="${esc(d[0])}">${esc(d[1])}</option>`).join('') : '');
  }
  function setDiv() {
    const s = (cfg.segments || []).find(x => x.id === seg), d = s && s.divisions.find(x => x[0] === divSel), g = d && cfg.groups[d[2]];
    $('#grpInfo').innerHTML = g ? `<span class="gtag" style="background:${esc(g.color)}">Format: ${esc(g.name)}</span>` + 'Same signage format for every division in this group.' : '';
    $('#division').value = g ? g.tplDiv : ''; $('#division').onchange();
  }

  /* ---------- steps ---------- */
  $('#division').onchange = () => { const on = !!$('#division').value; $('#c2').classList.toggle('off', !on); pickTpl(); };
  $$('#typeSeg button').forEach(b => b.onclick = () => { type = b.dataset.t; $$('#typeSeg button').forEach(x => x.classList.toggle('on', x === b)); pickTpl(); });
  function findTpl(div, t) {
    return cfg.templates.find(x => x.division === div && x.type === t) || cfg.templates.find(x => x.division === '*' && x.type === t) || null;
  }
  function pickTpl() {
    const div = $('#division').value; tpl = null; generated = false; $('#print').disabled = true;
    const info = $('#tplInfo');
    if (!div || !type) { info.textContent = ''; $('#c3').classList.add('off'); $('#c4').classList.add('off'); return; }
    tpl = findTpl(div, type);
    if (!tpl) { info.innerHTML = '<span class="badge draft">No template</span> No template saved for this division and type yet. Please ask the admin.'; $('#c3').classList.add('off'); $('#c4').classList.add('off'); return; }
    info.innerHTML = (tpl.approved ? '<span class="badge ok">Approved template</span> ' : '<span class="badge draft">Draft template – not yet approved</span> ');
    // offer types (e.g. Group 2: SEL = Buy X Get Y Free / Value Off / % Off; A5, A4 = Flat Price / Value Off)
    const vs = tpl.variants || null; $('#offWrap').style.display = vs && vs.length > 1 ? '' : 'none';
    const ex = !!tpl.extra; $('#cditWrap').style.display = ex ? '' : 'none'; $('#pnLbl').textContent = ex ? 'Product Description' : 'Product Name';
    ta.placeholder = tpl.noPh ? '' : tpl.ph ? tpl.ph : ex ? 'e.g. PRESTIGE COOKWARESET' : 'e.g. ROUND NECK T-SHIRT';
    if (vs) {
      if (vs.length === 1) variant = vs[0].id;   // only one offer type (e.g. CDIT SEL = Value Off)
      if (!vs.some(v => v.id === variant)) variant = '';
      $('#offSeg').style.gridTemplateColumns = `repeat(${vs.length},1fr)`;
      $('#offSeg').innerHTML = vs.map(v => `<button data-v="${esc(v.id)}" class="${v.id === variant ? 'on' : ''}">${esc(v.label)}</button>`).join('');
      $$('#offSeg button').forEach(b => b.onclick = () => { variant = b.dataset.v; pickTpl(); });
      const v = vs.find(x => x.id === variant);
      if (!v) { setFields(''); $('#c3').classList.add('off'); $('#c4').classList.add('off'); clearPreview(); return; }
      tpl = Object.assign({}, tpl, { slots: v.slots, elements: v.elements, variants: null, extra: tpl.extra });
    }
    setFields(vs ? variant : '');
    $('#c3').classList.remove('off'); $('#c4').classList.remove('off');
    clearPreview();
  }
  let variant = '';
  function setFields(v) {
    const show = (id, on) => { $(id).style.display = on ? '' : 'none'; };
    show('#offRow', v === 'vo' || v === 'bxgx' || v === 'pct'); show('#fPrice', v === 'vo'); show('#fBx', v === 'bxgx' || v === 'pct'); show('#fGy', v === 'bxgx'); show('#fPct', v === 'pct');
    show('#p2wrap', !v); $('#mrpLbl').textContent = v === 'flat' ? 'Price' : 'MRP';
  }
  function clearPreview() { $('#pvWrap').innerHTML = '<div class="empty">Click <b>Generate Signage</b> to see the print preview.</div>'; $('#pvInfo').textContent = ''; }

  /* ---------- spell-checked product name ---------- */
  const ta = $('#pname'), mirror = $('#mirror');
  function mirrorHTML(txt) {
    let out = '', last = 0;
    txt.replace(/[A-Za-z][A-Za-z']*/g, (w, i) => { out += esc(txt.slice(last, i)) + (speller.isWrong(w) ? `<span class="miss">${esc(w)}</span>` : esc(w)); last = i + w.length; return w; });
    return out + esc(txt.slice(last)) + '\n';
  }
  function checkSpelling() {
    mirror.innerHTML = mirrorHTML(ta.value); mirror.scrollTop = ta.scrollTop;
    const wrong = speller.wrongWords(ta.value), box = $('#sugg');
    box.innerHTML = wrong.map(w => `<div class="w"><b>${esc(w)}</b> — did you mean:<br>${speller.suggest(w).map(s => `<button data-w="${esc(w)}" data-s="${esc(s)}">${esc(s)}</button>`).join('') || '<i>no suggestion</i>'}<button class="ig" data-ig="${esc(w)}">Ignore</button></div>`).join('');
    $('#okline').textContent = speller.ready && ta.value.trim() && !wrong.length ? '✓ Spelling looks good' : '';
    return wrong;
  }
  ta.addEventListener('input', () => { const u = ta.value.toUpperCase(); if (u !== ta.value) { const p = ta.selectionStart; ta.value = u; ta.setSelectionRange(p, p); } checkSpelling(); live(); });
  ta.addEventListener('scroll', () => mirror.scrollTop = ta.scrollTop);
  $('#sugg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ig) { speller.ignored.add(b.dataset.ig.toLowerCase()); }
    else { const re = new RegExp('\\b' + b.dataset.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi'); ta.value = ta.value.replace(re, b.dataset.s); }
    checkSpelling(); live();
  });
  ['mrp', 'mrp2', 'qty', 'oprice', 'bx', 'gy', 'pct'].forEach(id => $('#' + id).addEventListener('input', () => live()));
  ['spec', 'warr'].forEach(id => $('#' + id).addEventListener('input', () => { const e = $('#' + id), u = e.value.toUpperCase(); if (u !== e.value) { const p = e.selectionStart; e.value = u; e.setSelectionRange(p, p); } live(); }));

  /* ---------- generate / preview ---------- */
  function item() { const m = $('#mrp').value;
    return { name: ta.value.trim(), mrp: m, price: variant === 'vo' ? $('#oprice').value : m, price2: variant ? '' : $('#mrp2').value, bx: $('#bx').value, gy: $('#gy').value, pct: $('#pct').value, spec: $('#spec').value, warr: $('#warr').value }; }
  function validate() {
    if (!tpl) return 'Select division and signage type first.';
    if (!ta.value.trim()) return tpl.extra ? 'Enter the product description.' : 'Enter the product name.';
    if (tpl.extra && !$('#spec').value.trim()) return 'Enter the product specification.';
    const p = VMM.cleanNum($('#mrp').value); if (!p || isNaN(+p) || +p <= 0) return variant === 'flat' ? 'Enter a valid price.' : 'Enter a valid MRP.';
    const p2 = VMM.cleanNum($('#mrp2').value); if (!variant && p2 && (isNaN(+p2) || +p2 <= 0)) return 'Second price is not a number.';
    const num = id => { const v = VMM.cleanNum($('#' + id).value); return v && !isNaN(+v) && +v > 0; };
    if (variant === 'vo') { if (!num('oprice')) return 'Enter the offer price.'; if (+VMM.cleanNum($('#oprice').value) >= +VMM.cleanNum($('#mrp').value)) return 'Offer price must be less than MRP.'; }
    if ((variant === 'bxgx' || variant === 'pct') && !num('bx')) return 'Enter the Buy quantity.';
    if (variant === 'bxgx' && !num('gy')) return 'Enter the Get (free) quantity.';
    if (variant === 'pct' && (!num('pct') || +VMM.cleanNum($('#pct').value) >= 100)) return 'Enter the % off (1–99).';
    const q = parseInt($('#qty').value); if (!q || q < 1) return 'Number of signages must be 1 or more.';
    return '';
  }
  function render() {
    const err = validate(); $('#msg').textContent = err; if (err) { $('#print').disabled = true; return false; }
    const qty = parseInt($('#qty').value), pages = buildPages(tpl, item(), qty, { spell: speller }, cfg);
    const wrap = $('#pvWrap'); wrap.innerHTML = '';
    const showN = Math.min(pages.length, 4);
    const avail = Math.max(240, wrap.clientWidth - 30), pw = tpl.page.w * PX, ph = tpl.page.h * PX;
    const s = Math.min(avail / pw, 1, 720 / ph * (tpl.type === 'SEL' ? 1 : 1.25));
    for (let i = 0; i < showN; i++) {
      const outer = document.createElement('div'); outer.className = 'pvPage'; outer.style.width = pw * s + 'px'; outer.style.height = ph * s + 'px';
      const inner = document.createElement('div'); inner.className = 'pvScale'; inner.style.transform = `scale(${s})`; inner.style.width = pw + 'px'; inner.style.height = ph + 'px';
      inner.appendChild(pages[i]); outer.appendChild(inner); wrap.appendChild(outer);
    }
    fitAll(wrap);
    const per = tpl.grid ? tpl.grid.cols * tpl.grid.rows : 1;
    $('#pvInfo').textContent = `${tpl.type} · ${qty} signage${qty > 1 ? 's' : ''} · ${pages.length} page${pages.length > 1 ? 's' : ''}` + (pages.length > showN ? ` (showing first ${showN})` : '') + (tpl.grid ? ` · ${per} per sheet` : tpl.slots ? ` · ${tpl.slots.length} per sheet` : '') + ' · red underline = spelling';
    $('#print').disabled = false; return true;
  }
  const live = () => { if (generated) render(); };
  $('#gen').onclick = async () => { await installFonts(cfg); generated = true; if (render()) toast('Signage generated'); };

  /* ---------- print ---------- */
  $('#print').onclick = () => {
    if (!render()) return;
    const wrong = speller.wrongWords(ta.value);
    if (wrong.length) {
      $('#spellList').innerHTML = '<p>These words may be misspelled:</p>' + wrong.map(w => `<p><b style="color:var(--bad)">${esc(w)}</b> → ${esc(speller.suggest(w, 3).join(', ') || '—')}</p>`).join('');
      $('#spellOv').classList.add('on'); return;
    }
    doPrint();
  };
  $('#spFix').onclick = () => { $('#spellOv').classList.remove('on'); ta.focus(); };
  $('#spGo').onclick = () => { $('#spellOv').classList.remove('on'); doPrint(); };
  async function doPrint() {
    await installFonts(cfg);
    const area = $('#printArea'); area.innerHTML = '';
    const pages = buildPages(tpl, item(), parseInt($('#qty').value), { noGuides: false }, cfg);
    pages.forEach(p => area.appendChild(p)); fitAll(area);
    let st = $('#pageStyle'); if (!st) { st = document.createElement('style'); st.id = 'pageStyle'; document.head.appendChild(st); }
    st.textContent = `@page{size:${tpl.page.w}pt ${tpl.page.h}pt;margin:0}`;
    setTimeout(() => window.print(), 80);
  }

  window.addEventListener('resize', () => { if (generated) render(); });
  window.addEventListener('online', () => $('#offline').style.display = 'none');
  window.addEventListener('offline', () => $('#offline').style.display = 'block');
  if (!navigator.onLine) $('#offline').style.display = 'block';
  // (inside VMM Jharkhand Trackers: no separate service worker)
  init();
})();

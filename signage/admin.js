(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const { esc, PX, installFonts, buildPages, fitAll } = VMM;
  let cfg = null, cur = null, dirty = false;
  const sample = { name: 'ROUND NECK T-SHIRT', price: '199', price2: '' };
    const mark = () => { dirty = true; $('#saveMsg').textContent = 'Unsaved changes'; };

  async function open() {
    try { cfg = await (await fetch('config.json?v=' + Date.now(), { cache: 'no-store' })).json(); } catch (e) { alert('config.json not found'); return; }
    $('#login').style.display = 'none'; $('#app').style.display = 'block';
    await installFonts(cfg); cur = cfg.templates[0] ? cfg.templates[0].id : null; renderAll();
  }
  open();
  $$('#tabs button').forEach(b => b.onclick = () => { $$('#tabs button').forEach(x => x.classList.toggle('on', x === b)); $$('.sec').forEach(s => s.classList.toggle('on', s.id === 's-' + b.dataset.s)); });

  $('#save').onclick = () => {   // GitHub Pages has no server: download config.json, then upload it to the repo (replace the old one)
    cfg.dictionary = $('#dict').value.split(/[\s,]+/).filter(Boolean);
    cfg.settings = cfg.settings || {}; cfg.settings.region = $('#region').value;
    cfg.version = (cfg.version || 0) + 1; cfg.updated = new Date().toISOString();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 1)], { type: 'application/json' })); a.download = 'config.json'; a.click();
    dirty = false; $('#saveMsg').textContent = '✓ config.json downloaded (version ' + cfg.version + '). Upload it to your GitHub repo to replace the old config.json – then everyone gets it.';
  };
  $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 1)], { type: 'application/json' })); a.download = 'signage-master-config.json'; a.click(); };
  $('#imp').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { cfg = JSON.parse(t); mark(); renderAll(); }); };
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  function renderAll() { renderList(); renderEditor(); renderDiv(); renderFonts(); $('#dict').value = (cfg.dictionary || []).join('\n'); $('#dictN').textContent = (cfg.dictionary || []).length + ' approved words'; $('#region').value = (cfg.settings || {}).region || ''; }
  $('#dict').oninput = () => { mark(); $('#dictN').textContent = $('#dict').value.split(/[\s,]+/).filter(Boolean).length + ' approved words'; };
  ['region'].forEach(i => $('#' + i).oninput = mark);

  /* ---------- divisions ---------- */
  function renderDiv() {
    $('#divTbl').innerHTML = '<tr><th>ID</th><th>Division name</th><th>Templates</th><th></th></tr>' + cfg.divisions.map((d, i) =>
      `<tr><td><input value="${esc(d.id)}" data-i="${i}" data-k="id"></td><td><input value="${esc(d.name)}" data-i="${i}" data-k="name"></td><td>${cfg.templates.filter(t => t.division === d.id).length}</td><td><button class="x" data-del="${i}">×</button></td></tr>`).join('');
  }
  $('#divTbl').addEventListener('input', e => { const i = e.target.dataset.i; if (i == null) return; const d = cfg.divisions[i], k = e.target.dataset.k, old = d[k]; d[k] = e.target.value.trim();
    if (k === 'id') cfg.templates.forEach(t => { if (t.division === old) t.division = d.id; }); mark(); });
  $('#divTbl').addEventListener('click', e => { const i = e.target.dataset.del; if (i != null && confirm('Remove this division?')) { cfg.divisions.splice(i, 1); mark(); renderDiv(); renderEditor(); } });
  $('#divAdd').onclick = () => { const n = prompt('Division name'); if (!n) return; cfg.divisions.push({ id: n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name: n }); mark(); renderDiv(); };

  /* ---------- fonts ---------- */
  function renderFonts() {
    $('#fontTbl').innerHTML = '<tr><th>ID</th><th>Name</th><th>CSS family</th><th>File</th><th></th></tr>' + cfg.fonts.map((f, i) => `<tr><td>${esc(f.id)}</td><td>${esc(f.name)}</td><td>${esc(f.family)}</td><td>${esc(f.url)}</td><td>${f.builtin ? '' : `<button class="x" data-fd="${i}">×</button>`}</td></tr>`).join('');
  }
  $('#fontTbl').addEventListener('click', e => { const i = e.target.dataset.fd; if (i != null) { cfg.fonts.splice(i, 1); mark(); renderFonts(); } });
  $('#fontUp').onchange = async e => { const f = e.target.files[0]; if (!f) return;
    const j = { url: await toData(f) }; const base = f.name.replace(/\.[^.]+$/, '');
    cfg.fonts.push({ id: base.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: base, family: 'F-' + base.replace(/[^A-Za-z0-9]/g, ''), url: j.url }); mark(); await installFonts(cfg); renderFonts(); renderEditor(); };

  /* ---------- templates ---------- */
  const find = id => cfg.templates.find(t => t.id === id);
  function renderList() {
    const dn = id => (cfg.divisions.find(d => d.id === id) || { name: id }).name;
    $('#tList').innerHTML = cfg.templates.map(t => `<div data-id="${esc(t.id)}" class="${t.id === cur ? 'on' : ''}"><b>${esc(dn(t.division))} · ${esc(t.type)}</b>${t.approved ? ' <span class="badge ok">approved</span>' : ' <span class="badge draft">draft</span>'}<small>${esc(t.name)}</small></div>`).join('');
  }
  $('#tList').addEventListener('click', e => { const d = e.target.closest('[data-id]'); if (d) { cur = d.dataset.id; renderList(); renderEditor(); } });
  $('#tNew').onclick = () => { const t = { id: 't' + Date.now(), name: 'New template', division: cfg.divisions[0] ? cfg.divisions[0].id : '*', type: 'A4', approved: false, note: '', page: { w: 595, h: 842 }, background: null,
    elements: [{ t: 'price', x: 0, w: 595, baseline: 300, size: 150, align: 'center', minSize: 40 }, { t: 'name', x: 40, w: 515, baseline: 380, size: 30, align: 'center', lines: 2, lineHeight: 1.1, minSize: 12, case: 'asis' }] };
    cfg.templates.push(t); cur = t.id; mark(); renderList(); renderEditor(); };
  $('#tDup').onclick = () => { const t = find(cur); if (!t) return; const c = JSON.parse(JSON.stringify(t)); c.id = 't' + Date.now(); c.name = t.name + ' (copy)'; c.approved = false; cfg.templates.push(c); cur = c.id; mark(); renderList(); renderEditor(); };

  const toData = f => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
  const num = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
  function renderEditor() {
    const t = find(cur), ed = $('#tEd'); if (!t) { ed.innerHTML = '<div class="card empty">Select or create a template.</div>'; return; }
    const fopts = sel => cfg.fonts.map(f => `<option value="${esc(f.id)}" ${f.id === (sel || 'hn-cn') ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
    const divOpts = '<option value="*">All divisions (default)</option>' + cfg.divisions.map(d => `<option value="${esc(d.id)}" ${d.id === t.division ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const F = (k, v, w = 70, step = 'any') => `<input type="number" step="${step}" value="${v == null ? '' : v}" data-k="${k}" style="width:${w}px">`;
    ed.innerHTML = `<div class="card"><div class="row"><div><label>Template name</label><input id="e_name" value="${esc(t.name)}"></div>
      <div><label>Division</label><select id="e_div">${divOpts}</select></div></div>
      <div class="row"><div><label>Signage type</label><select id="e_type">${['SEL', 'A5', 'A4'].map(x => `<option ${x === t.type ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div><label>Paper size (pt) &nbsp; W × H</label><div style="display:flex;gap:6px"><input id="e_w" type="number" value="${t.page.w}"><input id="e_h" type="number" value="${t.page.h}"></div></div></div>
      <label>Note</label><input id="e_note" value="${esc(t.note || '')}">
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="e_ok" style="width:auto" ${t.approved ? 'checked' : ''}> Approved (final – used by the whole team)</label>
      <label>Stationery / background image (PNG or JPG, full page – optional)</label>
      <div style="display:flex;gap:8px;align-items:center"><input type="file" id="e_bg" accept="image/png,image/jpeg">${t.background ? '<button class="b alt sm" id="e_bgx">Remove</button><span class="hint">'+esc(t.background)+'</span>' : ''}</div>
      ${t.type === 'SEL' ? gridHTML(t) : ''}
      <label>Elements (positions in points, from the top-left of the paper. <b>baseline</b> = where the text sits)</label>
      <table id="elTbl"><tr><th>Type</th><th>x</th><th>width</th><th>baseline</th><th>size pt</th><th>align</th><th>extra</th><th></th></tr>${t.elements.map((e, i) => elRow(e, i, F, fopts)).join('')}</table>
      <div class="btns" style="margin-top:8px;max-width:420px"><button class="b alt sm" data-add="price">+ Price</button><button class="b alt sm" data-add="name">+ Name</button><button class="b alt sm" data-add="rule">+ Line</button><button class="b alt sm" data-add="text">+ Fixed text</button></div>
      <button class="b alt sm" id="e_del" style="margin-top:12px;color:var(--bad);border-color:var(--bad)">Delete template</button></div>
      <div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><div><label>Preview product</label><input id="p_name" value="${esc(sample.name)}" style="width:230px"></div><div><label>MRP</label><input id="p_price" value="${esc(sample.price)}" style="width:80px"></div><div><label>2nd price</label><input id="p_price2" value="${esc(sample.price2)}" style="width:80px"></div></div>
      <div class="pv" id="pv" style="margin-top:10px"></div></div>`;
    preview();
  }
  function gridHTML(t) { const g = t.grid || (t.grid = { cols: 2, rows: 7, cellW: 280.9, cellH: 108, offX: 13.3, offY: 42.8, gapX: 7.1, gapY: 0, cutGuide: true });
    return `<label>SEL sheet grid (pt)</label><div style="display:flex;gap:6px;flex-wrap:wrap">${['cols', 'rows', 'cellW', 'cellH', 'offX', 'offY', 'gapX', 'gapY'].map(k => `<span style="font-size:11px">${k}<br><input type="number" step="any" value="${g[k]}" data-g="${k}" style="width:70px"></span>`).join('')}<span style="font-size:11px">cut guide<br><input type="checkbox" data-g="cutGuide" style="width:auto" ${g.cutGuide ? 'checked' : ''}></span></div>`; }
  function elRow(e, i, F, fopts) {
    const a = `<select data-k="align" style="width:78px">${['left', 'center', 'right'].map(x => `<option ${x === (e.align || 'center') ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
    let cells;
    if (e.t === 'rule') cells = `<td>${F('x1', e.x1)}</td><td>${F('x2', e.x2)}</td><td>${F('y1', e.y1)}</td><td>${F('th', e.th, 60)}</td><td></td><td class="hint">x1 · x2 · y · thickness</td>`;
    else cells = `<td>${F('x', e.x)}</td><td>${F('w', e.w)}</td><td>${F('baseline', e.baseline)}</td><td>${F('size', e.size)}</td><td>${a}</td><td>` +
      (e.t === 'name' ? `lines ${F('lines', e.lines || 1, 46)} min ${F('minSize', e.minSize || 8, 46)} <select data-k="case">${['asis', 'upper', 'lower'].map(x => `<option ${x === (e.case || 'asis') ? 'selected' : ''}>${x}</option>`).join('')}</select> <select data-k="font">${fopts(e.font)}</select>` :
       e.t === 'price' ? `min ${F('minSize', e.minSize || 10, 46)}` : `<input data-k="text" value="${esc(e.text || '')}" style="width:150px"> <select data-k="font">${fopts(e.font)}</select>`) + '</td>';
    return `<tr data-i="${i}"><td><b>${e.t}</b></td>${cells}<td><button class="x" data-rm="${i}">×</button></td></tr>`;
  }
  let pvT = 0;
  function preview() {
    const t = find(cur); if (!t) return; clearTimeout(pvT); pvT = setTimeout(() => {
      const box = $('#pv'); if (!box) return; box.innerHTML = '';
      const pw = t.page.w * PX, ph = t.page.h * PX, s = Math.min(Math.max(280, box.clientWidth - 24) / pw, 560 / ph * 1.2);
      const pages = buildPages(t, { name: $('#p_name').value, price: $('#p_price').value, price2: $('#p_price2').value }, t.grid ? t.grid.cols * t.grid.rows : 1, {}, cfg);
      const outer = document.createElement('div'); outer.className = 'pvPage'; outer.style.cssText = `width:${pw * s}px;height:${ph * s}px`;
      const inner = document.createElement('div'); inner.className = 'pvScale'; inner.style.cssText = `transform:scale(${s});width:${pw}px;height:${ph}px`; inner.appendChild(pages[0]); outer.appendChild(inner); box.appendChild(outer); fitAll(box);
    }, 60);
  }
  const ed = $('#tEd');
  ed.addEventListener('input', e => {
    const t = find(cur), id = e.target.id, tr = e.target.closest('tr[data-i]');
    if (id && id.startsWith('p_')) { sample.name = $('#p_name').value; sample.price = $('#p_price').value; sample.price2 = $('#p_price2').value; return preview(); }
    if (tr && e.target.dataset.k) { const el = t.elements[tr.dataset.i], k = e.target.dataset.k; el[k] = ['align', 'case', 'font', 'text'].includes(k) ? e.target.value : num(e.target.value); }
    else if (e.target.dataset.g) { const k = e.target.dataset.g; t.grid[k] = k === 'cutGuide' ? e.target.checked : num(e.target.value); }
    else if (id === 'e_name') { t.name = e.target.value; renderList(); } else if (id === 'e_note') t.note = e.target.value;
    else if (id === 'e_w') t.page.w = num(e.target.value); else if (id === 'e_h') t.page.h = num(e.target.value);
    mark(); preview();
  });
  ed.addEventListener('change', async e => {
    const t = find(cur), id = e.target.id;
    if (id === 'e_div') t.division = e.target.value; else if (id === 'e_ok') t.approved = e.target.checked;
    else if (id === 'e_type') { t.type = e.target.value; if (t.type !== 'SEL') delete t.grid; renderEditor(); }
    else if (id === 'e_bg') { const f = e.target.files[0]; if (!f) return; t.background = await toData(f); renderEditor(); }
    else if (e.target.tagName === 'SELECT' && e.target.closest('tr[data-i]')) { const el = t.elements[e.target.closest('tr').dataset.i]; el[e.target.dataset.k] = e.target.value; }
    mark(); renderList(); preview();
  });
  ed.addEventListener('click', e => {
    const t = find(cur), b = e.target;
    if (b.dataset.rm != null) { t.elements.splice(b.dataset.rm, 1); mark(); renderEditor(); }
    else if (b.dataset.add) { const k = b.dataset.add; t.elements.push(k === 'rule' ? { t: 'rule', x1: 44, x2: t.page.w - 44, y1: 200, th: 1 } : k === 'price' ? { t: 'price', x: 0, w: t.page.w, baseline: 300, size: 150, align: 'center', minSize: 40 } : k === 'name' ? { t: 'name', x: 40, w: t.page.w - 80, baseline: 380, size: 30, align: 'center', lines: 2, lineHeight: 1.1, minSize: 12, case: 'asis' } : { t: 'text', x: 40, w: t.page.w - 80, baseline: 800, size: 9, align: 'right', text: '*नियम एवं शर्तें लागू' }); mark(); renderEditor(); }
    else if (b.id === 'e_bgx') { t.background = null; mark(); renderEditor(); }
    else if (b.id === 'e_del' && confirm('Delete this template?')) { cfg.templates = cfg.templates.filter(x => x.id !== cur); cur = cfg.templates[0] && cfg.templates[0].id; mark(); renderList(); renderEditor(); }
  });
})();

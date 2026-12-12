/* engine.js – shared by the team app and the admin panel:
   template renderer (positions in points, exactly as in the approved samples) + English spell checker */
(function (g) {
  'use strict';
  const PX = 96 / 72;                 // 1 pt in CSS px
  const ASC = 0.714;                  // Helvetica Neue LT Pro Cn ascent (em) – baseline = top + ASC*size at line-height 1
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- fonts ---------------- */
  function installFonts(cfg) {
    let st = document.getElementById('vmm-fonts');
    if (!st) { st = document.createElement('style'); st.id = 'vmm-fonts'; document.head.appendChild(st); }
    st.textContent = (cfg.fonts || []).map(f =>
      `@font-face{font-family:'${f.family}';src:url('${f.url}');font-display:block;` +
      (f.id === 'rupee' ? 'ascent-override:71.4%;descent-override:28.6%;line-gap-override:0%;' : '') + '}').join('\n');
    return Promise.all((cfg.fonts || []).map(f => document.fonts.load(`40px '${f.family}'`, '0123456789`ABC').catch(() => 0))).then(() => document.fonts.ready);
  }

  /* ---------------- price text ---------------- */
  function cleanNum(v) { return String(v == null ? '' : v).replace(/[₹,\s]/g, '').replace(/^`/, ''); }
  function priceHTML(item, fam) {
    const a = cleanNum(item.price), b = cleanNum(item.price2);
    const one = n => `<span class="rs">\`</span>${esc(n)}`;
    return one(a) + (b ? '<span class="sl">/</span>' + one(b) : '');
  }

  /* ---------------- element rendering ---------------- */
  function mk(cls, css) { const d = document.createElement('div'); d.className = 'sg-el ' + cls; Object.assign(d.style, css); return d; }

  function buildElement(el, item, opts, cfg) {
    const fam = (cfg && (cfg.fonts || []).find(f => f.id === el.font))?.family || 'HN Cn';
    if (el.t === 'rule') {
      const th = el.th || 1;
      if (el.x1 === el.x2) return mk('rule', { left: (el.x1 - th / 2) + 'pt', top: el.y1 + 'pt', width: th + 'pt', height: (el.y2 - el.y1) + 'pt', background: '#000' });   // vertical line
      return mk('rule', { left: el.x1 + 'pt', top: (el.y1 - th / 2) + 'pt', width: (el.x2 - el.x1) + 'pt', height: th + 'pt', background: '#000' });
    }
    if (el.t === 'text') {
      const d = mk('text', { left: el.x + 'pt', width: (el.w || 200) + 'pt', fontSize: el.size + 'pt', textAlign: el.align || 'left', lineHeight: 1, fontFamily: `'${fam}','Noto Sans Devanagari','Mangal','Nirmala UI',Arial,sans-serif`, top: (el.baseline - ASC * el.size) + 'pt', whiteSpace: 'nowrap' });
      d.textContent = el.text || ''; return d;
    }
    if (el.t === 'line') {   // one text line built from parts: {k:'lit',v} {k:'rs'} {k:'f',f:'mrp'} {k:'strk',parts:[…],l,r,t,h}; part s = size, r = rise, mr = gap after (pt)
      const base = Math.max(el.size, ...(el.parts || []).map(p => p.s || 0));
      const d = mk('line', { left: el.x + 'pt', width: el.w + 'pt', textAlign: el.align || 'center', whiteSpace: 'nowrap', lineHeight: 1, fontFamily: `'${fam}'` });
      const val = f => { if (f === 'price.i' || f === 'price.d') { const p = cleanNum(item.price).split('.'); return f === 'price.i' ? p[0] : (p[1] ? '.' + (p[1] + '00').slice(0, 2) : ''); }   // price split: rupees / paise (paise printed smaller)
        const v = item[f]; return /^(mrp|price|price2|bx|gy|pct)$/.test(f) ? cleanNum(v) : String(v || '').trim().toUpperCase(); };
      const part = p => { const sz = p.s || el.size, st = `position:relative;${p.mr ? 'margin-right:' + p.mr + 'pt;' : ''}`, at = `data-s="${sz}"${p.r ? ` data-r="${p.r}"` : ''}${(p.b || (el.bold && p.b !== 0)) ? ' data-b="1"' : ''} style="${st}"`;
        if (p.k === 'rs') return `<span class="rs" ${at}>\`</span>`;
        if (p.k === 'f') return `<span ${at}>${esc(val(p.f))}</span>`;
        if (p.k === 'strk') return `<span ${at}><span style="position:relative;display:inline-block">${(p.parts || []).map(part).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;overflow:visible;left:${p.l || 0}em;width:calc(100% - ${(p.l || 0) + (p.r2 || 0)}em);top:${p.t || 0}em;height:${p.h || 0.6}em"><line x1="0" y1="100" x2="100" y2="0" stroke="#000" stroke-width="1.33" vector-effect="non-scaling-stroke"/></svg></span></span>`;
        return `<span ${at}>${esc(p.v || '')}</span>`; };
      d.innerHTML = (el.parts || []).map(part).join('');
      d._fit = () => { let k = 1; const set = () => { d.style.fontSize = base * k + 'pt'; d.style.top = (el.baseline - ASC * base * k) + 'pt';
          d.querySelectorAll('[data-s]').forEach(s => { s.style.fontSize = (+s.dataset.s * k) + 'pt'; if (s.dataset.r) s.style.top = (-s.dataset.r * k) + 'pt'; if (s.dataset.b) s.style.webkitTextStroke = (+s.dataset.s * k / 30) + 'pt #000'; }); };   // bold = outline stroke of size/30, as in the artwork
        set(); while (d.scrollWidth > el.w * PX + 0.5 && k > 0.4) { k -= 0.03; set(); } };
      return d;
    }
    if (el.t === 'price') {
      const d = mk('price', { left: el.x + 'pt', width: el.w + 'pt', textAlign: el.align || 'center', whiteSpace: 'nowrap', lineHeight: 1, fontFamily: `'${fam}'` });
      d.innerHTML = priceHTML(item, fam); d._el = el;
      d._fit = () => { let s = el.size; const min = el.minSize || 10; d.style.fontSize = s + 'pt'; d.style.top = (el.baseline - ASC * s) + 'pt';
        while (d.scrollWidth > el.w * PX + 0.5 && s > min) { s -= Math.max(0.5, s * 0.02); d.style.fontSize = s + 'pt'; d.style.top = (el.baseline - ASC * s) + 'pt'; } d.dataset.size = s.toFixed(1); };
      return d;
    }
    // name
    const d = mk('name', { left: el.x + 'pt', width: el.w + 'pt', textAlign: el.align || 'center', fontFamily: `'${fam}',Arial,sans-serif`, wordBreak: 'normal', overflowWrap: 'anywhere' });
    let txt = String(item.name || '').trim().replace(/[ \t]+/g, ' ');
    if (el.case === 'upper') txt = txt.toUpperCase(); else if (el.case === 'lower') txt = txt.toLowerCase();
    if (opts.spell) {
      d.innerHTML = txt.split('\n').map(line => { let out = '', last = 0; line.replace(/[A-Za-z][A-Za-z']*/g, (w, i) => { out += esc(line.slice(last, i)) + (opts.spell.isWrong(w) ? `<span class="miss">${esc(w)}</span>` : esc(w)); last = i + w.length; return w; }); return out + esc(line.slice(last)); }).join('<br>');
    } else d.innerHTML = txt.split('\n').map(esc).join('<br>');
    const lh = el.lineHeight || 1.1, maxLines = el.lines || 1;
    d._fit = () => { let s = el.size; const min = el.minSize || 8;
      const place = () => { d.style.fontSize = s + 'pt'; d.style.lineHeight = lh; d.style.top = (el.baseline - ((lh - 1) / 2 + ASC) * s) + 'pt'; };
      place();
      while (s > min && (d.scrollHeight > maxLines * lh * s * PX + 1 || d.scrollWidth > el.w * PX + 1)) { s -= Math.max(0.25, s * 0.03); place(); }
      if (el.upAfter) { const n = Math.round(d.scrollHeight / (lh * s * PX)); if (n > el.upAfter) d.style.top = (parseFloat(d.style.top) - (n - el.upAfter) * (el.upBy || lh * s)) + 'pt'; }   // 3-line names move up, as in the artwork
      d.dataset.size = s.toFixed(1); };
    return d;
  }

  function buildBox(tpl, item, w, h, opts, cfg) {
    const box = document.createElement('div');
    box.className = 'sg-box'; Object.assign(box.style, { position: 'relative', width: w + 'pt', height: h + 'pt', background: '#fff', overflow: 'hidden', color: '#000' });
    if (tpl.background) { const im = document.createElement('img'); im.src = tpl.background; im.className = 'sg-bg'; Object.assign(im.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }); box.appendChild(im); }
    (tpl.elements || []).forEach(el => box.appendChild(buildElement(el, item, opts, cfg)));
    return box;
  }

  /* One print job → array of page elements (each exactly the template's paper size). */
  function buildPages(tpl, item, copies, opts = {}, cfg = null) {
    copies = Math.max(1, Math.min(1000, parseInt(copies) || 1));
    const pages = [];
    if (tpl.slots) {   // fixed positions on the sheet, exactly as in the artwork (e.g. SEL strips): fill slot 1, 2, 3 … then next sheet
      const per = tpl.slots.length;
      for (let i = 0; i < copies; i += per) {
        const n = Math.min(per, copies - i), els = [];
        for (let k = 0; k < n; k++) els.push.apply(els, tpl.slots[k]);
        const pg = buildBox({ elements: els, background: tpl.background }, item, tpl.page.w, tpl.page.h, opts, cfg); pg.classList.add('sg-page'); pages.push(pg);
      }
    } else if (tpl.grid) {
      const G = tpl.grid, per = G.cols * G.rows;
      for (let i = 0; i < copies; i += per) {
        const pg = document.createElement('div'); pg.className = 'sg-page';
        Object.assign(pg.style, { position: 'relative', width: tpl.page.w + 'pt', height: tpl.page.h + 'pt', background: '#fff', overflow: 'hidden' });
        for (let k = 0; k < Math.min(per, copies - i); k++) {
          const c = k % G.cols, r = Math.floor(k / G.cols);
          const cell = buildBox(tpl, item, G.cellW, G.cellH, opts, cfg);
          Object.assign(cell.style, { position: 'absolute', left: (G.offX + c * (G.cellW + G.gapX)) + 'pt', top: (G.offY + r * (G.cellH + G.gapY)) + 'pt' });
          if (G.cutGuide && !opts.noGuides) cell.style.outline = '0.4pt dashed #999';
          pg.appendChild(cell);
        }
        pages.push(pg);
      }
    } else {
      for (let i = 0; i < copies; i++) { const pg = buildBox(tpl, item, tpl.page.w, tpl.page.h, opts, cfg); pg.classList.add('sg-page'); pages.push(pg); }
    }
    return pages;
  }
  function fitAll(root) { root.querySelectorAll('.sg-el').forEach(e => e._fit && e._fit()); }

  /* ---------------- English spell checker ---------------- */
  function Speller() { this.words = new Set(); this.byLen = {}; this.custom = new Set(); this.ignored = new Set(); this.ready = false; }
  Speller.prototype.load = async function (url, custom) {
    const txt = await (await fetch(url)).text();
    for (const w of txt.split('\n')) { if (!w) continue; this.words.add(w); (this.byLen[w.length] = this.byLen[w.length] || []).push(w); }
    this.setCustom(custom || []); this.ready = true;
  };
  Speller.prototype.setCustom = function (list) {
    this.custom = new Set((list || []).map(w => String(w).toLowerCase().trim()).filter(Boolean));
    this.custom.forEach(w => { if (!this.words.has(w)) (this.byLen[w.length] = this.byLen[w.length] || []).push(w); });
  };
  Speller.prototype.known = function (lw) {
    if (this.words.has(lw) || this.custom.has(lw) || this.ignored.has(lw)) return true;
    if (lw.endsWith("'s") && this.known(lw.slice(0, -2))) return true;
    if (lw.endsWith('s') && lw.length > 3 && this.words.has(lw.slice(0, -1))) return true;      // plurals missing from list
    if (lw.endsWith('es') && lw.length > 4 && this.words.has(lw.slice(0, -2))) return true;
    return false;
  };
  Speller.prototype.isWrong = function (w) {
    if (!this.ready) return false;
    const lw = w.toLowerCase().replace(/'/g, '').replace(/^'+|'+$/g, '');
    if (lw.length <= 1) return false;
    return !this.known(lw);
  };
  Speller.prototype.wrongWords = function (text) {
    const out = [], seen = new Set(); String(text || '').replace(/[A-Za-z][A-Za-z']*/g, (w, i) => { if (this.isWrong(w) && !seen.has(w.toLowerCase())) { seen.add(w.toLowerCase()); out.push(w); } return w; }); return out;
  };
  function dl(a, b) { // Damerau-Levenshtein (optimal string alignment) with early exit at 3
    const n = a.length, m = b.length; if (Math.abs(n - m) > 2) return 9;
    let p2 = null, p1 = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) { const cur = [i]; let min = i;
      for (let j = 1; j <= m; j++) { let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        cur[j] = v; if (v < min) min = v; }
      if (min > 2) return 9; p2 = p1; p1 = cur; }
    return p1[m];
  }
  Speller.prototype.suggest = function (w, max = 5) {
    const lw = w.toLowerCase(), res = [];
    for (let L = lw.length - 2; L <= lw.length + 2; L++) for (const c of (this.byLen[L] || [])) {
      const d = dl(lw, c); if (d <= 2) res.push([d * 2 + (c[0] !== lw[0] ? 1.5 : 0) + Math.abs(c.length - lw.length) * 0.1, c]);
    }
    res.sort((a, b) => a[0] - b[0]);
    const out = []; for (const [, c] of res) { if (!out.includes(c)) out.push(c); if (out.length >= max) break; }
    const up = w === w.toUpperCase(), cap = w[0] === w[0].toUpperCase();
    return out.map(s => up && w.length > 1 ? s.toUpperCase() : cap ? s[0].toUpperCase() + s.slice(1) : s);
  };

  g.VMM = { PX, esc, installFonts, buildPages, buildBox, fitAll, Speller, cleanNum };
})(window);

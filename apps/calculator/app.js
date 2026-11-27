const $ = id => document.getElementById(id);
        const ml = $('ml'), pl = $('pl'), cb = document.querySelector('[data-a="clear"]');
        const menuBtn = $('menuBtn'), popover = $('popover'), magicToggle = $('magicToggle'), magicCheck = $('magicCheck'), magicDot = $('magicDot');
        const overlay = $('overlay'), modeSelect = $('modeSelect'), customNum = $('customNum'), modeHint = $('modeHint');
        const eqBtn = document.querySelector('[data-a="eq"]');

        const OPS = '÷×−+';
        const isOp = c => OPS.includes(c);
        let resMode = true, rawText = '0';
        let magicOn = false, magicMode = 'date', magicCustom = '';
        let trickPhase = 0, trickBase = 0, trickDigits = [], trickIdx = 0;

        // ========== DISPLAY ==========

        function fmtNum(s) {
            let neg = s.startsWith('-'); if (neg) s = s.slice(1);
            let p = s.split('.');
            p[0] = (p[0] || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
            return (neg ? '−' : '') + p[0] + (p.length > 1 ? ',' + p[1] : '');
        }

        function toDisplay(raw) {
            let out = '', i = 0;
            while (i < raw.length) {
                if (isOp(raw[i])) {
                    if (raw[i] === '−' && (i === 0 || isOp(raw[i - 1]))) { out += '−'; i++; continue; }
                    out += ' ' + raw[i] + ' '; i++;
                } else {
                    let n = ''; while (i < raw.length && !isOp(raw[i])) { n += raw[i]; i++; }
                    out += fmtNum(n);
                }
            }
            return out || '0';
        }

        function rawToDisp(raw, disp, rp) {
            let ri = 0, di = 0;
            while (ri < rp && di < disp.length) {
                if (disp[di] === ' ' || disp[di] === ',' && raw[ri] === '.') {
                    if (disp[di] === ' ') { di++; continue; }
                    ri++; di++; continue;
                }
                ri++; di++;
            }
            return di;
        }

        function dispToRaw(raw, disp, dp) {
            let ri = 0, di = 0;
            while (di < dp && ri <= raw.length) {
                if (di < disp.length && disp[di] === ' ') { di++; continue; }
                ri++; di++;
            }
            return Math.min(ri, raw.length);
        }

        function render(raw, cp) {
            rawText = raw;
            let disp = toDisplay(raw);
            let dp = rawToDisp(raw, disp, cp);
            let nd = ml.firstChild;
            if (!nd || nd.nodeType !== 3) { ml.textContent = disp; nd = ml.firstChild; } else nd.textContent = disp;
            if (nd) { dp = Math.max(0, Math.min(dp, nd.textContent.length)); let r = document.createRange(); r.setStart(nd, dp); r.collapse(true); let s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
            let l = disp.length; ml.className = ''; ml.id = 'ml';
            ml.classList.add(l <= 10 ? 's1' : l <= 16 ? 's2' : l <= 22 ? 's3' : l <= 30 ? 's4' : 's5');
            cb.textContent = (raw === '0' || !raw) ? 'AC' : 'C';
            // preview
            let hasOp = false;
            for (let i = 0; i < raw.length; i++) { if (isOp(raw[i])) { if (raw[i] === '−' && (i === 0 || isOp(raw[i - 1]))) continue; hasOp = true; break; } }
            if (!hasOp) { pl.textContent = ''; return; }
            let rv = calc(raw);
            pl.textContent = (rv !== null && isFinite(rv)) ? fmtPrev(rv) : '';
        }

        function getCur() {
            let s = window.getSelection(); if (!s.rangeCount) return -1;
            let r = s.getRangeAt(0); if (!ml.contains(r.startContainer)) return -1;
            let p = document.createRange(); p.selectNodeContents(ml); p.setEnd(r.startContainer, r.startOffset);
            return dispToRaw(rawText, toDisplay(rawText), p.toString().length);
        }

        function ins(ch) { let r = rawText, p = getCur(); if (p < 0) p = r.length; render(r.slice(0, p) + ch + r.slice(p), p + ch.length); }

        // ========== TRICK ==========

        function trickChar() {
            if (trickPhase < 2 || trickIdx >= trickDigits.length) return null;
            return trickDigits[trickIdx++];
        }

        function trickAny() {
            // phase 1: ожидание оператора — но любая кнопка (кроме оператора) тоже trick
            if (trickPhase === 1) { return true; }
            if (trickPhase === 2) { let c = trickChar(); if (c !== null) { ins(c); return true; } return true; }
            return false;
        }

        function setupTrick(op) {
            let target = getTarget();
            if (target === null) { trickPhase = 0; magicDot.classList.remove('show'); return; }
            let base = trickBase, needed;
            switch (op) {
                case '+': needed = target - base; break;
                case '−': needed = base - target; break;
                case '×': needed = base === 0 ? target : target / base; break;
                case '÷': needed = target === 0 ? base : base / target; break;
                default: trickPhase = 0; return;
            }
            // Для +/- с целым target — округляем
            if (Number.isInteger(target) && (op === '+' || op === '−')) needed = Math.round(needed);
            let s = String(needed < 0 ? -needed : needed);
            if (needed < 0) {
                // Нужно вставить минус
                let raw = rawText; render(raw + '−', (raw + '−').length);
            }
            trickDigits = s.split('');
            trickIdx = 0;
            trickPhase = 2;
        }

        function getTarget() {
            if (magicMode === 'custom') { let v = parseFloat(magicCustom); return isNaN(v) ? null : v; }
            let d = new Date();
            return parseInt(
                String(d.getDate()).padStart(2, '0') +
                String(d.getMonth() + 1).padStart(2, '0') +
                String(d.getHours()).padStart(2, '0') +
                String(d.getMinutes() + 1).padStart(2, '0'), 10);
        }

        // ========== ACTIONS ==========

        function doDigit(ch) {
            if (trickPhase === 1) { return; } // ждём оператор, игнорим цифры тихо? нет — trick
            if (trickAny()) return;
            if (resMode) { let c = ch === '00' ? '0' : ch; rawText = c; render(c, c.length); resMode = false; return; }
            let r = rawText, p = getCur(); if (p < 0) p = r.length;
            render(r.slice(0, p) + ch + r.slice(p), p + ch.length);
        }

        function doOp(op) {
            if (trickPhase === 1) {
                // Пользователь выбрал оператор — вставляем и вычисляем trick
                let r = rawText, nw = r + op;
                render(nw, nw.length); resMode = false;
                setupTrick(op);
                return;
            }
            if (trickPhase === 2) { let c = trickChar(); if (c !== null) { ins(c); } return; }
            if (resMode) {
                let t = rawText; if (t === 'Ошибка') t = '0';
                if ((t === '0' || !t) && op === '−') { rawText = '−'; render('−', 1); resMode = false; return; }
                if (t === '0' || !t) return;
                let nw = t + op; render(nw, nw.length); resMode = false; return;
            }
            let r = rawText, p = getCur(); if (p < 0) p = r.length;
            if (p === 0) { if (op !== '−' || r[0] === '−') return; render('−' + r, 1); return; }
            let pv = r[p - 1], nx = r[p] || '';
            if (isOp(pv)) {
                if (op === '−' && pv !== '−' && nx !== '−') { render(r.slice(0, p) + '−' + r.slice(p), p + 1); return; }
                let s = p - 1; while (s > 0 && isOp(r[s - 1])) s--;
                if (s === 0 && op !== '−') s = 1;
                let nw = r.slice(0, s) + op + r.slice(p);
                if (nw[0] && isOp(nw[0]) && nw[0] !== '−') nw = nw.slice(1);
                render(nw, Math.min(s + 1, nw.length)); return;
            }
            if (isOp(nx)) { if (p === 0 && op !== '−') return; render(r.slice(0, p) + op + r.slice(p + 1), p + 1); return; }
            render(r.slice(0, p) + op + r.slice(p), p + 1);
        }

        function doDot() {
            if (trickAny()) return;
            if (resMode) { rawText = '0.'; render('0.', 2); resMode = false; return; }
            let r = rawText, p = getCur(); if (p < 0) p = r.length;
            let l = p - 1; while (l >= 0 && !isOp(r[l])) l--;
            let ri = p; while (ri < r.length && !isOp(r[ri])) ri++;
            if (r.slice(l + 1, ri).includes('.')) return;
            render(r.slice(0, p) + '.' + r.slice(p), p + 1);
        }

        function doBack() {
            if (trickAny()) return;
            if (resMode) { let r = rawText; if (r === '0' || r === 'Ошибка' || !r) return; let nw = r.slice(0, -1); if (!nw || nw === '−') { nw = '0'; resMode = true; } render(nw, nw.length); return; }
            let r = rawText, p = getCur(); if (p < 0) p = r.length; if (!p) return;
            let nw = r.slice(0, p - 1) + r.slice(p), np = p - 1;
            if (!nw || nw === '−') { nw = '0'; np = 1; resMode = true; }
            render(nw, np);
        }

        function doClear() {
            if (trickAny()) return;
            trickPhase = 0; trickDigits = []; trickIdx = 0; magicDot.classList.remove('show');
            rawText = '0'; render('0', 1); resMode = true; pl.textContent = '';
        }

        function doPct() {
            if (trickAny()) return;
            let r = rawText, m = r.match(/([0-9.]+)$/); if (!m) return;
            let ns = m[1], si = r.length - ns.length, v = parseFloat(ns); if (isNaN(v)) return;
            let le = r.slice(0, si);
            if (le.length && isOp(le[le.length - 1])) { let b = calc(le.slice(0, -1)); v = (b !== null && isFinite(b)) ? b * (v / 100) : v / 100; } else v /= 100;
            v = parseFloat(v.toPrecision(10));
            let nw = r.slice(0, si) + v; render(nw, nw.length);
        }

        // ========== EQUALS ==========

        let eqTimer = null, eqLong = false;
        function eqDown(e) { e.preventDefault(); eqLong = false; eqTimer = setTimeout(() => { eqLong = true }, 500); }
        function eqUp() { clearTimeout(eqTimer); eqLong ? doEqLong() : doEqShort(); }

        function doEqShort() {
            if (trickPhase === 2) { let c = trickChar(); if (c !== null) { ins(c); } return; }
            if (trickPhase === 1) return;
            if (resMode) return;
            let r = calc(rawText); if (r === null) return;
            if (!isFinite(r)) { rawText = 'Ошибка'; ml.textContent = 'Ошибка'; pl.textContent = ''; resMode = true; cb.textContent = 'C'; return; }
            let s = fmtRes(r); rawText = s; render(s, s.length); pl.textContent = ''; resMode = true;
        }

        function doEqLong() {
            if (!magicOn) { doEqShort(); return; }
            if (trickPhase === 2) {
                // Финал — считаем
                trickPhase = 0; trickDigits = []; trickIdx = 0; magicDot.classList.remove('show');
                let r = rawText;
                // Если resMode — просто число, нечего считать
                if (resMode) { return; }
                let rv = calc(r);
                if (rv === null || !isFinite(rv)) {
                    if (rv !== null) ml.textContent = 'Ошибка';
                    pl.textContent = ''; resMode = true; cb.textContent = 'C'; return;
                }
                let s = fmtRes(rv); rawText = s; render(s, s.length); pl.textContent = ''; resMode = true; return;
            }
            // Активация trick
            let cur;
            if (resMode) {
                cur = parseFloat(rawText); if (isNaN(cur)) { doEqShort(); return; }
            } else {
                cur = calc(rawText); if (cur === null || !isFinite(cur)) { doEqShort(); return; }
            }
            let target = getTarget(); if (target === null) { doEqShort(); return; }
            if (target === cur) { let s = fmtRes(cur); rawText = s; render(s, s.length); pl.textContent = ''; resMode = true; return; }
            // Показываем результат
            let s = fmtRes(cur); rawText = s; render(s, s.length); pl.textContent = ''; resMode = true;
            trickBase = cur; trickPhase = 1; trickIdx = 0;
            magicDot.classList.add('show');
        }

        // ========== CALC ==========

        function calc(e) {
            if (!e || e === '−') return null;
            let tk = tokenize(e); if (!tk.length) return null;
            while (tk.length && tk[tk.length - 1].o) tk.pop();
            if (!tk.length) return null;
            let ns = [], os = [];
            for (let x of tk) { if (x.o) os.push(x.v); else { let v = parseFloat(x.v); if (isNaN(v)) return null; ns.push(v); } }
            if (!ns.length) return null; if (ns.length === 1) return ns[0];
            let n = [...ns], o = [...os], i = 0;
            while (i < o.length) { if (o[i] === '×' || o[i] === '÷') { let r = o[i] === '×' ? n[i] * n[i + 1] : (n[i + 1] === 0 ? Infinity : n[i] / n[i + 1]); n.splice(i, 2, r); o.splice(i, 1); } else i++; }
            let r = n[0]; for (let j = 0; j < o.length; j++)r = o[j] === '+' ? r + n[j + 1] : r - n[j + 1];
            return parseFloat(r.toPrecision(12));
        }

        function tokenize(e) {
            let tk = [], i = 0;
            while (i < e.length) {
                if (e[i] === '−' && (i === 0 || isOp(e[i - 1]))) { let s = '-'; i++; while (i < e.length && !isOp(e[i])) { s += e[i]; i++; } if (s !== '-') tk.push({ o: 0, v: s }); }
                else if (isOp(e[i])) { tk.push({ o: 1, v: e[i] }); i++; }
                else { let s = ''; while (i < e.length && !isOp(e[i])) { s += e[i]; i++; } tk.push({ o: 0, v: s }); }
            } return tk;
        }

        function fmtRes(n) { let r = parseFloat(n.toPrecision(10)); return String(Object.is(r, -0) ? 0 : r); }
        function fmtPrev(n) {
            let r = parseFloat(n.toPrecision(10)); if (Object.is(r, -0)) r = 0;
            let s = String(r), p = s.split('.'), ip = p[0], neg = ip[0] === '-';
            if (neg) ip = ip.slice(1); ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
            return (neg ? '−' : '') + ip + (p[1] !== undefined ? ',' + p[1] : '');
        }

        // ========== EVENTS ==========

        const acts = { d: e => doDigit(e.dataset.v), op: e => doOp(e.dataset.v), dot: doDot, back: doBack, clear: doClear, pct: doPct };
        const btns = $('btns');

        btns.addEventListener('pointerdown', e => { let b = e.target.closest('.b'); if (!b) return; e.preventDefault(); if (b.dataset.a === 'eq') eqDown(e); });
        btns.addEventListener('pointerup', e => { let b = e.target.closest('.b'); if (!b) return; if (b.dataset.a === 'eq') { eqUp(); return; } let a = b.dataset.a; if (acts[a]) acts[a](b); });
        eqBtn.addEventListener('pointerleave', () => { if (eqTimer) { clearTimeout(eqTimer); eqTimer = null; } });
        eqBtn.addEventListener('pointercancel', () => { if (eqTimer) { clearTimeout(eqTimer); eqTimer = null; } });

        ml.addEventListener('keydown', function (e) {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            if (e.key >= '0' && e.key <= '9') doDigit(e.key);
            else if (e.key === '.') doDot();
            else if ('+-*/'.includes(e.key)) doOp({ '+': '+', '-': '−', '*': '×', '/': '÷' }[e.key]);
            else if (e.key === 'Enter' || e.key === '=') doEqShort();
            else if (e.key === 'Escape') doClear();
            else if (e.key === 'Backspace') doBack();
            else if (e.key === '%') doPct();
        });
        ['beforeinput', 'paste', 'drop', 'contextmenu'].forEach(e => ml.addEventListener(e, ev => ev.preventDefault()));

        let tsx = 0;
        ml.addEventListener('touchstart', e => { tsx = e.changedTouches[0].screenX }, { passive: true });
        ml.addEventListener('touchend', e => { if (Math.abs(tsx - e.changedTouches[0].screenX) > 50) doBack(); });

        // ========== MENU ==========

        menuBtn.addEventListener('click', e => { e.stopPropagation(); popover.classList.toggle('show'); });
        document.addEventListener('click', e => {
            if (!popover.contains(e.target) && e.target !== menuBtn && !menuBtn.contains(e.target))
                popover.classList.remove('show');
        });

        magicToggle.addEventListener('click', () => {
            if (magicOn) {
                magicOn = false; trickPhase = 0; trickDigits = []; trickIdx = 0;
                magicCheck.classList.remove('on'); magicDot.classList.remove('show');
                popover.classList.remove('show');
            } else {
                popover.classList.remove('show');
                overlay.classList.add('show');
                modeSelect.value = magicMode; customNum.value = magicCustom; toggleCustom();
            }
        });

        // ========== MODAL ==========

        function toggleCustom() {
            if (modeSelect.value === 'custom') {
                customNum.classList.add('show');
                modeHint.textContent = 'Результат = ваше число';
                setTimeout(() => customNum.focus(), 100);
            } else {
                customNum.classList.remove('show');
                modeHint.textContent = 'Результат = дата+время (напр. 21031245)';
            }
        }

        modeSelect.addEventListener('change', toggleCustom);
        $('mCancel').addEventListener('click', () => overlay.classList.remove('show'));
        $('mOk').addEventListener('click', () => {
            magicMode = modeSelect.value;
            if (magicMode === 'custom') {
                let v = customNum.value.trim();
                if (!v || isNaN(parseFloat(v))) { customNum.focus(); return; }
                magicCustom = v;
            }
            magicOn = true;
            magicCheck.classList.add('on');
            overlay.classList.remove('show');
        });
        overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.remove('show'); });

        // ========== INIT ==========
        render('0', 1);

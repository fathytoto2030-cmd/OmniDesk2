/* ==========================================================================
   OMNIDESK — MODULAR APPLICATION LOGIC
   To add a new feature:
   1. Add its HTML card in index.html
   2. Write an initYourFeature() function below
   3. Call it inside the DOMContentLoaded block at the bottom
   ========================================================================== */

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

// ==========================================================================
// 0. SHARED UTILITIES
// ==========================================================================
const Storage = {
    get(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw !== null ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    },
    set(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }
};

function showToast(message, type = 'info') {
    const container = $('#toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('is-visible'));
    setTimeout(() => {
        toast.classList.remove('is-visible');
        setTimeout(() => toast.remove(), 220);
    }, 2200);
}

async function copyToClipboard(text, label = 'Copied to clipboard') {
    try {
        await navigator.clipboard.writeText(text);
        showToast(label, 'success');
    } catch {
        const temp = document.createElement('textarea');
        temp.value = text;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        temp.remove();
        showToast(label, 'success');
    }
}

function downloadTextFile(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function refreshIcons() {
    if (window.lucide) lucide.createIcons();
}



let soundEnabled = Storage.get('omnidesk_sound', true);
let audioContext = null;

function initSound() {
    const soundButton = $('#sound-toggle-btn');

    function updateSoundIcon() {
        const iconName = soundEnabled ? 'volume-2' : 'volume-x';

        soundButton.innerHTML = `<i id="sound-icon" data-lucide="${iconName}"></i>`;

        refreshIcons();
    }

    updateSoundIcon();

    soundButton.addEventListener('click', async () => {
        soundEnabled = !soundEnabled;

        Storage.set('omnidesk_sound', soundEnabled);
        updateSoundIcon();

        if (soundEnabled) {
            await playChime();
        }

        showToast(
            soundEnabled
                ? 'Sound is back on'
                : 'Sound has been muted'
        );
    });
}

async function playChime() {
    if (!soundEnabled) return;

    try {
        if (!audioContext) {
            audioContext = new (
                window.AudioContext || window.webkitAudioContext
            )();
        }

        if (audioContext.state !== 'running') {
            await audioContext.resume();
        }

        const notes = [523.25, 659.25, 783.99, 1046.5];
        const startTime = audioContext.currentTime;

        notes.forEach((frequency, index) => {
            const noteStart = startTime + index * 0.12;
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();

            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(frequency, noteStart);

            gain.gain.setValueAtTime(0.001, noteStart);
            gain.gain.exponentialRampToValueAtTime(0.14, noteStart + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.5);

            oscillator.connect(gain);
            gain.connect(audioContext.destination);

            oscillator.start(noteStart);
            oscillator.stop(noteStart + 0.55);
        });
    } catch (error) {
        console.error('Sound playback failed:', error);
        showToast('Could not play the sound');
    }
}


// ==========================================================================
// 2. THEME & LIVE CLOCK
// ==========================================================================
function initThemeAndClock() {
    const root = document.documentElement;
    const themeIcon = $('#theme-icon');
    const saved = localStorage.getItem('omnidesk_theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    const applyTheme = (theme) => {
        root.setAttribute('data-theme', theme);
        themeIcon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
        refreshIcons();
    };

    applyTheme(saved || (prefersDark ? 'dark' : 'light'));

    $('#theme-toggle-btn').addEventListener('click', () => {
        const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        localStorage.setItem('omnidesk_theme', next);
        applyTheme(next);
    });

    const updateClock = () => {
        const now = new Date();
        const hour = now.getHours();
        const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const dateStr = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
        $('#live-date-greeting').textContent = `${greeting} • ${dateStr}`;
        $('#live-clock').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    updateClock();
    setInterval(updateClock, 1000);
}

// ==========================================================================
// 3. FOCUS TIMER
// ==========================================================================
function initTimer() {
    let settings = Storage.get('omnidesk_timer_settings', { focus: 50, short: 10, long: 20 });
    let sessions = Storage.get('omnidesk_sessions', 0);
    let mode = 'focus';
    let totalSeconds = settings.focus * 60;
    let remainingSeconds = totalSeconds;
    let intervalId = null;
    let isRunning = false;

    const CIRCUMFERENCE = 2 * Math.PI * 52;
    const displayEl = $('#timer-display');
    const modeLabelEl = $('#timer-mode-label');
    const ringEl = $('#timer-progress-ring');
    const statusDot = $('#timer-status-dot');
    const startText = $('#timer-start-text');
    const startIcon = $('#timer-start-icon');
    const sessionEl = $('#session-count');
    const settingsPanel = $('#timer-settings-panel');

    const MODE_META = {
        focus: { label: 'Deep Work', color: 'var(--accent)' },
        short: { label: 'Short Break', color: 'var(--success)' },
        long:  { label: 'Long Break', color: 'var(--warning)' }
    };

    sessionEl.textContent = sessions;
    $('#custom-focus-min').value = settings.focus;
    $('#custom-short-min').value = settings.short;
    $('#custom-long-min').value = settings.long;

    function render() {
        const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
        const secs = String(remainingSeconds % 60).padStart(2, '0');
        const formatted = `${mins}:${secs}`;
        displayEl.textContent = formatted;
      document.title = isRunning ? `${formatted} — FocusHub` : 'FocusHub — Daily Workspace';

        const progress = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
        ringEl.style.strokeDashoffset = CIRCUMFERENCE * progress;
    }

    function pause() {
        isRunning = false;
        clearInterval(intervalId);
        statusDot.classList.remove('is-running');
        startText.textContent = mode === 'focus' ? 'Resume Focus' : 'Resume Break';
        startIcon.setAttribute('data-lucide', 'play');
        refreshIcons();
        document.title = 'OmniDesk — Daily Workspace';
    }

    function switchMode(nextMode) {
        if (isRunning) pause();
        mode = nextMode;
        totalSeconds = settings[mode] * 60;
        remainingSeconds = totalSeconds;

        $$('#widget-timer .segment-btn').forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.mode === mode);
        });

        modeLabelEl.textContent = MODE_META[mode].label;
        ringEl.style.stroke = MODE_META[mode].color;
        startText.textContent = mode === 'focus' ? 'Start Focus' : 'Start Break';
        render();
    }

    function start() {
        if (isRunning) return;
        isRunning = true;
        statusDot.classList.add('is-running');
        startText.textContent = 'Pause';
        startIcon.setAttribute('data-lucide', 'pause');
        refreshIcons();

        intervalId = setInterval(() => {
            if (remainingSeconds > 0) {
                remainingSeconds--;
                render();
                return;
            }
            pause();
            playChime();
            if (mode === 'focus') {
                sessions++;
                Storage.set('omnidesk_sessions', sessions);
                sessionEl.textContent = sessions;
                showToast('Focus session complete!', 'success');
                switchMode(sessions % 4 === 0 ? 'long' : 'short');
            } else {
                showToast('Break finished. Ready to focus?');
                switchMode('focus');
            }
        }, 1000);
    }

    $('#timer-start-btn').addEventListener('click', () => (isRunning ? pause() : start()));
    $('#timer-reset-btn').addEventListener('click', () => switchMode(mode));
    $('#timer-add-5-btn').addEventListener('click', () => {
    totalSeconds += 300;
    remainingSeconds += 300;
    render();
    showToast('Added 5 minutes');
});

    $$('#widget-timer .segment-btn').forEach(btn => {
        btn.addEventListener('click', () => switchMode(btn.dataset.mode));
    });

    $('#toggle-timer-settings').addEventListener('click', () => {
        settingsPanel.classList.toggle('is-hidden');
    });

    $('#save-timer-settings').addEventListener('click', () => {
        const clamp = (val, min, max, fallback) => Math.max(min, Math.min(max, parseInt(val, 10) || fallback));
        settings = {
            focus: clamp($('#custom-focus-min').value, 1, 120, 25),
            short: clamp($('#custom-short-min').value, 1, 60, 5),
            long:  clamp($('#custom-long-min').value, 1, 60, 15)
        };
        Storage.set('omnidesk_timer_settings', settings);
        settingsPanel.classList.add('is-hidden');
        switchMode(mode);
        showToast('Timer durations updated', 'success');
    });

    $('#reset-sessions-btn').addEventListener('click', () => {
        sessions = 0;
        Storage.set('omnidesk_sessions', 0);
        sessionEl.textContent = '0';
        showToast('Session counter reset');
    });

    render();
}

// ==========================================================================
// 4. QUICK TASKS
// ==========================================================================
function initTasks() {
    let tasks = Storage.get('omnidesk_tasks', [
        { id: 1, text: 'Review top 3 priorities for today', priority: 'high', completed: false },
        { id: 2, text: 'Complete one 25-minute deep work block', priority: 'medium', completed: false },
        { id: 3, text: 'Drink 2L of water & stretch', priority: 'low', completed: true }
    ]);
    let filter = 'all';
    let searchQuery = '';

    const listEl = $('#task-list');
    const badgeEl = $('#tasks-counter-badge');
    const progressLabel = $('#task-progress-label');
    const progressBar = $('#task-progress-bar');

    const save = () => Storage.set('omnidesk_tasks', tasks);

    function render() {
        const doneCount = tasks.filter(t => t.completed).length;
        const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

        badgeEl.textContent = `${doneCount}/${tasks.length} Done`;
        progressLabel.textContent = `${pct}%`;
        progressBar.style.width = `${pct}%`;

        const visible = tasks.filter(t => {
            const matchesFilter =
                filter === 'all' ||
                (filter === 'active' && !t.completed) ||
                (filter === 'completed' && t.completed);
            const matchesSearch = t.text.toLowerCase().includes(searchQuery);
            return matchesFilter && matchesSearch;
        });

        if (visible.length === 0) {
            listEl.innerHTML = `<li class="empty-state">No tasks in this view.</li>`;
            return;
        }

        listEl.innerHTML = visible.map(task => `
            <li class="task-item ${task.completed ? 'is-done' : ''}">
                <label class="task-label">
                    <input type="checkbox" class="task-checkbox" data-id="${task.id}" ${task.completed ? 'checked' : ''}>
                    <span class="task-text">${escapeHTML(task.text)}</span>
                </label>
                <div class="task-meta">
                    <span class="priority-tag priority-${task.priority}">${task.priority}</span>
                    <button class="delete-task-btn icon-btn icon-btn-sm icon-danger" data-id="${task.id}" title="Delete Task">
                        <i data-lucide="x"></i>
                    </button>
                </div>
            </li>
        `).join('');

        refreshIcons();
    }

    $('#add-task-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = $('#new-task-input');
        const text = input.value.trim();
        if (!text) return;

        tasks.unshift({
            id: Date.now(),
            text,
            priority: $('#new-task-priority').value,
            completed: false
        });
        input.value = '';
        save();
        render();
    });

    listEl.addEventListener('change', (e) => {
        if (!e.target.classList.contains('task-checkbox')) return;
        const task = tasks.find(t => t.id === Number(e.target.dataset.id));
        if (task) {
            task.completed = e.target.checked;
            save();
            render();
        }
    });

    listEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.delete-task-btn');
        if (!btn) return;
        tasks = tasks.filter(t => t.id !== Number(btn.dataset.id));
        save();
        render();
    });

    $('#task-search').addEventListener('input', (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        render();
    });

    $$('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            filter = btn.dataset.filter;
            $$('.filter-btn').forEach(b => b.classList.toggle('is-active', b === btn));
            render();
        });
    });

    $('#clear-completed-tasks').addEventListener('click', () => {
        const before = tasks.length;
        tasks = tasks.filter(t => !t.completed);
        if (tasks.length < before) {
            save();
            render();
            showToast('Cleared completed tasks');
        }
    });

    $('#export-tasks-btn').addEventListener('click', () => {
        if (!tasks.length) return showToast('No tasks to export', 'warning');
        const content = tasks.map(t => `${t.completed ? '[x]' : '[ ]'} ${t.text} (${t.priority})`).join('\n');
        downloadTextFile(`omnidesk-tasks-${new Date().toISOString().slice(0, 10)}.txt`, content);
        showToast('Tasks exported', 'success');
    });

    render();
}

// ==========================================================================
// 5. SMART SCRATCHPAD
// ==========================================================================
function initScratchpad() {
    const textarea = $('#scratchpad-textarea');
    const statusEl = $('#scratchpad-save-status');
    let saveTimer = null;

    textarea.value = localStorage.getItem('omnidesk_scratchpad') || '';

    const updateStats = () => {
        const text = textarea.value;
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        $('#word-count').textContent = words;
        $('#char-count').textContent = text.length;
        $('#read-time').textContent = Math.ceil(words / 200);
    };

    const insertAtCursor = (snippet, needsNewline = false) => {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const val = textarea.value;
        const prefix = needsNewline && start > 0 && val[start - 1] !== '\n' ? '\n' : '';
        textarea.value = val.slice(0, start) + prefix + snippet + val.slice(end);
        textarea.focus();
        textarea.selectionStart = textarea.selectionEnd = start + prefix.length + snippet.length;
        textarea.dispatchEvent(new Event('input'));
    };

    textarea.addEventListener('input', () => {
        updateStats();
        statusEl.textContent = 'Saving...';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            localStorage.setItem('omnidesk_scratchpad', textarea.value);
            statusEl.textContent = 'Saved';
        }, 300);
    });

    $$('[data-snippet]').forEach(btn => {
        btn.addEventListener('click', () => insertAtCursor(btn.dataset.snippet, true));
    });

    $('#insert-timestamp-btn').addEventListener('click', () => {
        const stamp = `[${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] `;
        insertAtCursor(stamp);
    });

    $('#copy-notes-btn').addEventListener('click', () => {
        if (!textarea.value.trim()) return showToast('Scratchpad is empty', 'warning');
        copyToClipboard(textarea.value, 'Notes copied');
    });

    $('#export-notes-btn').addEventListener('click', () => {
        if (!textarea.value.trim()) return showToast('Nothing to export', 'warning');
        downloadTextFile(`omnidesk-notes-${new Date().toISOString().slice(0, 10)}.txt`, textarea.value);
        showToast('Downloaded .txt file', 'success');
    });

    $('#clear-notes-btn').addEventListener('click', () => {
        if (!textarea.value) return;
        textarea.value = '';
        localStorage.setItem('omnidesk_scratchpad', '');
        updateStats();
        showToast('Scratchpad cleared');
    });

    updateStats();
}

// ==========================================================================
// 6. EVERYDAY TOOLKIT
// ==========================================================================
function initToolkit() {
    // Tab switching
    $$('.tool-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.dataset.tool;
            $$('.tool-tab-btn').forEach(b => b.classList.toggle('is-active', b === btn));
            $$('.tool-panel').forEach(panel => {
                panel.classList.toggle('is-hidden', panel.id !== `tool-panel-${target}`);
            });
        });
    });

    initUnitConverter();
    initPasswordGenerator();
    initColorConverter();
    initTextCaseTool();
}

function initUnitConverter() {
    const UNITS = {
        length: {
            meters: { name: 'Meters (m)', factor: 1 },
            kilometers: { name: 'Kilometers (km)', factor: 1000 },
            centimeters: { name: 'Centimeters (cm)', factor: 0.01 },
            feet: { name: 'Feet (ft)', factor: 0.3048 },
            inches: { name: 'Inches (in)', factor: 0.0254 },
            miles: { name: 'Miles (mi)', factor: 1609.344 }
        },
        weight: {
            kilograms: { name: 'Kilograms (kg)', factor: 1 },
            grams: { name: 'Grams (g)', factor: 0.001 },
            pounds: { name: 'Pounds (lb)', factor: 0.45359237 },
            ounces: { name: 'Ounces (oz)', factor: 0.02834952 }
        },
        temperature: {
            celsius: { name: 'Celsius (°C)' },
            fahrenheit: { name: 'Fahrenheit (°F)' },
            kelvin: { name: 'Kelvin (K)' }
        }
    };

    const catEl = $('#unit-category');
    const fromSel = $('#unit-select-from');
    const toSel = $('#unit-select-to');
    const fromIn = $('#unit-input-from');
    const toIn = $('#unit-input-to');

    const convert = () => {
        const cat = catEl.value;
        const val = parseFloat(fromIn.value);
        if (Number.isNaN(val)) {
            toIn.value = '';
            return;
        }
        const from = fromSel.value;
        const to = toSel.value;
        let result = val;

        if (cat === 'temperature') {
            let c = from === 'fahrenheit' ? (val - 32) * 5 / 9 : from === 'kelvin' ? val - 273.15 : val;
            result = to === 'fahrenheit' ? (c * 9 / 5) + 32 : to === 'kelvin' ? c + 273.15 : c;
        } else {
            result = (val * UNITS[cat][from].factor) / UNITS[cat][to].factor;
        }
        toIn.value = Number(result.toPrecision(7)).toString();
    };

    const populate = () => {
        const units = UNITS[catEl.value];
        const html = Object.entries(units).map(([k, u]) => `<option value="${k}">${u.name}</option>`).join('');
        fromSel.innerHTML = html;
        toSel.innerHTML = html;
        if (toSel.options.length > 1) toSel.selectedIndex = 1;
        convert();
    };

    catEl.addEventListener('change', populate);
    fromIn.addEventListener('input', convert);
    fromSel.addEventListener('change', convert);
    toSel.addEventListener('change', convert);

    $('#swap-units-btn').addEventListener('click', () => {
        [fromSel.value, toSel.value] = [toSel.value, fromSel.value];
        convert();
    });

    $('#copy-unit-result').addEventListener('click', () => {
        if (toIn.value) copyToClipboard(toIn.value, 'Result copied');
    });

    populate();
}

function initPasswordGenerator() {
    const outEl = $('#generated-password');
    const lenEl = $('#password-length');
    const lenValEl = $('#password-length-val');
    const labelEl = $('#password-strength-label');
    const barEl = $('#password-strength-bar');

    const CHARSETS = {
        'pw-upper': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        'pw-lower': 'abcdefghijklmnopqrstuvwxyz',
        'pw-numbers': '0123456789',
        'pw-symbols': '!@#$%^&*()-_=+[]{}|;:,.<>?'
    };

    const generate = () => {
        const len = parseInt(lenEl.value, 10);
        lenValEl.textContent = len;

        let pool = Object.entries(CHARSETS)
            .filter(([id]) => $(`#${id}`).checked)
            .map(([, chars]) => chars)
            .join('');

        if (!pool) {
            $('#pw-lower').checked = true;
            pool = CHARSETS['pw-lower'];
        }

        const rand = new Uint32Array(len);
        crypto.getRandomValues(rand);
        outEl.value = Array.from(rand, n => pool[n % pool.length]).join('');

        const entropy = Math.round(len * Math.log2(pool.length));
        if (entropy < 50) {
            labelEl.textContent = `Weak (${entropy} bits)`;
            barEl.style.width = '33%';
            barEl.style.background = 'var(--danger)';
        } else if (entropy < 80) {
            labelEl.textContent = `Good (${entropy} bits)`;
            barEl.style.width = '66%';
            barEl.style.background = 'var(--warning)';
        } else {
            labelEl.textContent = `Strong (${entropy} bits)`;
            barEl.style.width = '100%';
            barEl.style.background = 'var(--success)';
        }
    };

    lenEl.addEventListener('input', generate);
    Object.keys(CHARSETS).forEach(id => $(`#${id}`).addEventListener('change', generate));
    $('#refresh-password-btn').addEventListener('click', generate);
    $('#copy-password-btn').addEventListener('click', () => copyToClipboard(outEl.value, 'Password copied'));

    generate();
}

function initColorConverter() {
    const picker = $('#color-picker-input');
    const hexIn = $('#color-hex-val');
    const rgbIn = $('#color-rgb-val');
    const hslIn = $('#color-hsl-val');

    const update = (rawHex) => {
        let clean = rawHex.replace('#', '').trim();
        if (clean.length === 3) clean = clean.split('').map(c => c + c).join('');
        if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return;

        const fullHex = `#${clean.toUpperCase()}`;
        picker.value = fullHex;
        hexIn.value = fullHex;

        const r = parseInt(clean.slice(0, 2), 16);
        const g = parseInt(clean.slice(2, 4), 16);
        const b = parseInt(clean.slice(4, 6), 16);
        rgbIn.value = `rgb(${r}, ${g}, ${b})`;

        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        let h = 0, s = 0, l = (max + min) / 2;

        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
            else if (max === gn) h = (bn - rn) / d + 2;
            else h = (rn - gn) / d + 4;
            h /= 6;
        }
        hslIn.value = `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
    };

    picker.addEventListener('input', (e) => update(e.target.value));
    hexIn.addEventListener('input', (e) => update(e.target.value));
    $$('.preset-dot').forEach(btn => btn.addEventListener('click', () => update(btn.dataset.preset)));
    $$('.copy-color-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = $(`#${btn.dataset.copyTarget}`);
            if (target) copyToClipboard(target.value, `Copied ${target.value}`);
        });
    });

    update(picker.value);
}
function initQuickLinks() {
    let links = Storage.get('omnidesk_links', [
        { id: 1, name: 'GitHub', url: 'https://github.com' }
    ]);
    const listEl = $('#links-list');

    const render = () => {
        listEl.innerHTML = links.map(l => `
            <span class="badge" style="display:inline-flex;align-items:center;gap:6px;">
                <a href="${escapeHTML(l.url)}" target="_blank" rel="noopener">${escapeHTML(l.name)}</a>
                <button data-id="${l.id}" class="del-link text-danger" title="Remove">&times;</button>
            </span>
        `).join('');
    };

    $('#add-link-form').addEventListener('submit', (e) => {
        e.preventDefault();
        links.push({ id: Date.now(), name: $('#link-name').value.trim(), url: $('#link-url').value.trim() });
        Storage.set('omnidesk_links', links);
        e.target.reset();
        render();
    });

    listEl.addEventListener('click', (e) => {
        if (!e.target.classList.contains('del-link')) return;
        links = links.filter(l => l.id !== Number(e.target.dataset.id));
        Storage.set('omnidesk_links', links);
        render();
    });

    render();
}
    function initTextCaseTool() {
    const input = $('#case-input');
    $$('.case-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = input.value;
            if (btn.dataset.case === 'upper') input.value = val.toUpperCase();
            if (btn.dataset.case === 'lower') input.value = val.toLowerCase();
            if (btn.dataset.case === 'title') {
                input.value = val.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
            }
        });
    });
    $('#copy-case-btn').addEventListener('click', () => {
        if (input.value) copyToClipboard(input.value, 'Text copied');
    });
}

function initShortcuts() {
    document.addEventListener('keydown', (e) => {
        const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (e.key === 'Escape' && typing) return document.activeElement.blur();
        if (typing) return;
        if (e.code === 'Space') {
            e.preventDefault();
            $('#timer-start-btn').click();
        } else if (e.key === '/') {
            e.preventDefault();
            $('#task-search').focus();
        } else if (e.altKey && e.key.toLowerCase() === 'd') {
            $('#theme-toggle-btn').click();
            e.preventDefault()
        }
    });
}

// ==========================================================================
// 7. BOOTSTRAP
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    refreshIcons();
    initSound();
    initThemeAndClock();
    initTimer();
    initTasks();
    initScratchpad();
    initToolkit();
    initQuickLinks();
    initShortcuts();
});



function saveGoal() {
    localStorage.setItem("yourgoal", document.getElementById("yourgoal").value);
}

document.getElementById("yourgoal").value = localStorage.getItem("yourgoal") || "";


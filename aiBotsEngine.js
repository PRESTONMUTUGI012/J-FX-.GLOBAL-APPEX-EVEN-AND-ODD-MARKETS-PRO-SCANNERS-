class TerminalAudioEngine {
    constructor() { this.ctx = null; this.enabled = true; }
    init() {
        if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC(); }
        if (this.ctx.state === 'suspended') this.ctx.resume();
    }
    playChime() {
        if (!this.enabled) return;
        this.init();
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.frequency.setValueAtTime(523.25, t);
        osc.frequency.exponentialRampToValueAtTime(1046.50, t + 0.3);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(0.2, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
        osc.connect(g); g.connect(this.ctx.destination);
        osc.start(t); osc.stop(t + 0.4);
    }
}

const terminalAudio = new TerminalAudioEngine();

function toggleTerminalAudio() {
    terminalAudio.enabled = !terminalAudio.enabled;
    const icon = document.getElementById('audio-status-icon');
    const txt = document.getElementById('audio-status-text');
    if (icon && txt) {
        icon.innerText = terminalAudio.enabled ? 'SFX' : 'MUTED';
        txt.innerText = terminalAudio.enabled ? 'ON' : 'OFF';
    }
}

function triggerProfitAlert(boatName, amt) {
    terminalAudio.playChime();
    const banner = document.getElementById('profit-toast-banner');
    const details = document.getElementById('profit-toast-details');
    if (banner && details) {
        details.innerText = `Even/Odd Pro update (${boatName}) — ELHADARTGLOBALFX`;
        banner.classList.remove('translate-x-full', 'opacity-0');
        banner.classList.add('translate-x-0', 'opacity-100');
        setTimeout(() => {
            banner.classList.remove('translate-x-0', 'opacity-100');
            banner.classList.add('translate-x-full', 'opacity-0');
        }, 4500);
    }
}

const aiBoatsDirectory = {
    1: { name: "Boat 1: Even Reversion (4+ Odd)",   mode: "reversion", side: "EVEN", defaultTicks: 1, recommendedRuns: 3 },
    2: { name: "Boat 2: Odd Reversion (4+ Even)",   mode: "reversion", side: "ODD",  defaultTicks: 1, recommendedRuns: 3 },
    3: { name: "Boat 3: 4+ Streak Exhaustion",      mode: "reversion", side: "AUTO", defaultTicks: 1, recommendedRuns: 3 },
    4: { name: "Boat 4: Even Dominant Trend Ride",  mode: "trend",     side: "EVEN", defaultTicks: 2, recommendedRuns: 3 },
    5: { name: "Boat 5: Odd Dominant Trend Ride",   mode: "trend",     side: "ODD",  defaultTicks: 2, recommendedRuns: 3 },
    6: { name: "Boat 6: BB Active + 58% Imb",       mode: "reversion", side: "AUTO", defaultTicks: 1, recommendedRuns: 3 },
    7: { name: "Boat 7: RSI Neutral Mean-Rev",      mode: "reversion", side: "AUTO", defaultTicks: 2, recommendedRuns: 2 },
    8: { name: "Boat 8: Anti-Single-Digit Spike",   mode: "reversion", side: "AUTO", defaultTicks: 1, recommendedRuns: 3 },
    9: { name: "Boat 9: 3-Layer Auto Pro",          mode: "hybrid",    side: "AUTO", defaultTicks: 1, recommendedRuns: 3 }
};

let currentActiveBoat = 1;

function highlightActiveBoat(id) {
    currentActiveBoat = Number(id);
    for (let i = 1; i <= 9; i++) {
        const btn = document.getElementById(`boat-${i}`);
        if (btn) {
            btn.className = i === currentActiveBoat
                ? "p-2 rounded-xl border bg-emerald-950 border-fxgreen text-left shadow-[0_0_12px_rgba(0,255,136,0.4)] transition animate-pulse"
                : "p-2 rounded-xl border bg-slate-900 border-slate-800 text-left hover:border-fxgreen transition";
        }
    }
    const badge = document.getElementById('active-boat-badge');
    if (badge) badge.innerText = `BOAT ${currentActiveBoat} ARMED`;
}

function selectBoat(id) {
    highlightActiveBoat(id);
    const badge = document.getElementById('active-boat-badge');
    if (badge) badge.innerText = `BOAT ${id} RUNNING`;
    if (typeof startBoatAutomation === 'function') {
        startBoatAutomation(id);
    }
}

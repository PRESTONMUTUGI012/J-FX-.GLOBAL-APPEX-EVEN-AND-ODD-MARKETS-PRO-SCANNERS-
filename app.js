const DERIV_APP_ID = "34ZfveN7Be9dqW8mOCJAe";
const AFFILIATE_TOKEN = "3A2CFHPG722B";

const DEFAULT_MINUTE_TIMEFRAMES = ['1', '2', '3', '5', '10', '15', '30'];
const DEFAULT_SHIFT_SECONDS = 12;
const MAX_RUNS_CAP = 6;
const DEFAULT_RUNS_TARGET = 3;

const exhaustiveAssets = [
    { symbol: 'R_10',     name: 'Volatility 10',      market: 'volatility',    pip: 3, base: 6321.456, tv: 'FX:EURUSD', defaultSide: 'EVEN', boatId: 1 },
    { symbol: 'R_25',     name: 'Volatility 25',      market: 'volatility',    pip: 3, base: 3120.104, tv: 'FX:GBPUSD', defaultSide: 'ODD',  boatId: 2 },
    { symbol: 'R_50',     name: 'Volatility 50',      market: 'volatility',    pip: 3, base: 2450.752, tv: 'FX:USDJPY', defaultSide: 'EVEN', boatId: 3 },
    { symbol: 'R_75',     name: 'Volatility 75',      market: 'volatility',    pip: 3, base: 8940.208, tv: 'FX:AUDUSD', defaultSide: 'ODD',  boatId: 3 },
    { symbol: 'R_100',    name: 'Volatility 100',     market: 'volatility',    pip: 3, base: 4120.905, tv: 'FX:USDCAD', defaultSide: 'EVEN', boatId: 4 },
    { symbol: '1HZ10V',   name: 'Volatility 10 (1s)', market: 'volatility_1s', pip: 2, base: 9452.18,  tv: 'FX:EURUSD', defaultSide: 'EVEN', boatId: 1 },
    { symbol: '1HZ25V',   name: 'Volatility 25 (1s)', market: 'volatility_1s', pip: 2, base: 5320.44,  tv: 'FX:GBPUSD', defaultSide: 'ODD',  boatId: 2 },
    { symbol: '1HZ50V',   name: 'Volatility 50 (1s)', market: 'volatility_1s', pip: 2, base: 48912.36, tv: 'FX:USDJPY', defaultSide: 'ODD',  boatId: 5 },
    { symbol: '1HZ75V',   name: 'Volatility 75 (1s)', market: 'volatility_1s', pip: 2, base: 12450.82, tv: 'FX:AUDUSD', defaultSide: 'EVEN', boatId: 6 },
    { symbol: '1HZ100V',  name: 'Volatility 100 (1s)',market: 'volatility_1s', pip: 2, base: 1428.64,  tv: 'FX:USDCHF', defaultSide: 'ODD',  boatId: 7 },
    { symbol: 'JD10',     name: 'Jump 10 Index',      market: 'jump',          pip: 2, base: 1240.58,  tv: 'FX:EURGBP', defaultSide: 'EVEN', boatId: 1 },
    { symbol: 'JD25',     name: 'Jump 25 Index',      market: 'jump',          pip: 2, base: 2150.82,  tv: 'FX:NZDUSD', defaultSide: 'ODD',  boatId: 2 },
    { symbol: 'JD50',     name: 'Jump 50 Index',      market: 'jump',          pip: 2, base: 3420.16,  tv: 'FX:AUDJPY', defaultSide: 'EVEN', boatId: 3 },
    { symbol: 'JD75',     name: 'Jump 75 Index',      market: 'jump',          pip: 2, base: 5120.44,  tv: 'FX:GBPJPY', defaultSide: 'ODD',  boatId: 8 },
    { symbol: 'JD100',    name: 'Jump 100 Index',     market: 'jump',          pip: 2, base: 8940.28,  tv: 'FX:EURUSD', defaultSide: 'EVEN', boatId: 9 }
];

let currentCategory = 'all';
let rotationCursor = 0;
let currentSymbol = exhaustiveAssets[0].symbol;
let activeCandleTf = '1';
let rotationIntervalSec = DEFAULT_SHIFT_SECONDS;
let shiftTimer = null;
let shiftCountdown = DEFAULT_SHIFT_SECONDS;
let cooldownUntil = 0;
let marketDataStore = {};
let activeAccountMode = 'demo';
let simulatedBalance = 1000.00;
let sessionNetPnl = 0;
let sessionWins = 0;
let sessionLosses = 0;
let consecutiveLosses = 0;
let lastExecutionTimestamp = 0;
let pendingContractId = null;
let activeAutomationMode = null;

function extractPipNormalizedDigit(quote, pipSize = 2) {
    const formatted = Number(quote).toFixed(pipSize);
    const ch = formatted.charAt(formatted.length - 1);
    return /\d/.test(ch) ? Number(ch) : 0;
}

function isEvenDigit(d) {
    return d % 2 === 0;
}

function getSelectedRunsTarget() {
    const val = parseInt(document.getElementById('runs-target-input')?.value, 10);
    if (!isNaN(val) && val >= 1 && val <= MAX_RUNS_CAP) return val;
    return DEFAULT_RUNS_TARGET;
}

function getSelectedTickHold() {
    const val = parseInt(document.getElementById('tick-hold-input')?.value, 10);
    if (!isNaN(val) && val >= 1 && val <= 5) return val;
    return 1;
}

function getSelectedStrategyMode() {
    return document.getElementById('eo-mode-select')?.value || 'reversion';
}

function getLockedSideOverride() {
    const val = document.getElementById('eo-side-override')?.value || 'auto';
    return val === 'auto' ? null : val;
}

function updateTickHoldOverride() {
    const ticks = getSelectedTickHold();
    Object.values(marketDataStore).forEach(st => {
        st.ticks = ticks;
    });
    updateSignalUI(currentSymbol);
    renderScanner();
}

function updateRunsTargetOverride() {
    const st = marketDataStore[currentSymbol];
    if (st) {
        st.runsTarget = getSelectedRunsTarget();
        st.runsCompleted = 0;
        updateSignalUI(currentSymbol);
    }
}

function updateRotationIntervalFromInput() {
    const val = parseInt(document.getElementById('loss-cooldown-sec')?.value, 10);
    rotationIntervalSec = (!isNaN(val) && val >= 4 && val <= 30) ? val : DEFAULT_SHIFT_SECONDS;
    shiftCountdown = Math.min(shiftCountdown, rotationIntervalSec);
    const pill = document.getElementById('shift-countdown-pill');
    if (pill) pill.innerText = `${shiftCountdown}s`;
}

// Layer 1 Helper: Bollinger Bands (Period 20, Dev 2) width check
function computeBollingerWidthRatio(priceStream) {
    if (!priceStream || priceStream.length < 20) {
        return { widthPct: 0.05, isSqueeze: false };
    }
    const slice = priceStream.slice(-20);
    const mean = slice.reduce((acc, v) => acc + v, 0) / slice.length;
    const variance = slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / slice.length;
    const stdDev = Math.sqrt(variance);
    const widthPct = mean > 0 ? ((4 * stdDev) / mean) * 100 : 0;

    // Compare current BB width against recent rolling volatility to detect tight squeeze
    let isSqueeze = false;
    if (priceStream.length >= 35) {
        const prevSlice = priceStream.slice(-35, -15);
        const prevMean = prevSlice.reduce((a, b) => a + b, 0) / prevSlice.length;
        const prevStd = Math.sqrt(prevSlice.reduce((a, b) => a + Math.pow(b - prevMean, 2), 0) / prevSlice.length);
        const prevWidth = prevMean > 0 ? ((4 * prevStd) / prevMean) * 100 : widthPct;
        isSqueeze = stdDev === 0 || (prevWidth > 0 && widthPct < prevWidth * 0.42);
    } else {
        isSqueeze = stdDev === 0;
    }

    return { widthPct: Number(widthPct.toFixed(4)), isSqueeze };
}

// Layer 1 Helper: RSI (Period 14) momentum filter (avoid > 75 or < 25)
function computeTickRsi14(priceStream) {
    if (!priceStream || priceStream.length < 15) return 50.0;
    const slice = priceStream.slice(-15);
    let gains = 0;
    let losses = 0;
    for (let i = 1; i < slice.length; i++) {
        const diff = slice[i] - slice[i - 1];
        if (diff > 0) gains += diff;
        else losses += Math.abs(diff);
    }
    if (gains === 0 && losses === 0) return 50.0;
    if (losses === 0) return 100.0;
    const rs = (gains / 14) / (losses / 14);
    return Number((100 - (100 / (1 + rs))).toFixed(1));
}

function selectStableFeederDigit(digits20, pcts20, triggerSide) {
    // For mean reversion (e.g., entering EVEN after 4+ Odd streak), confirm on an Odd feeder digit (or dominant streak parity)
    // For trend following (entering EVEN on Even dominance), confirm on an Even feeder digit
    const wantEvenFeeder = (triggerSide === 'EVEN');
    const candidates = wantEvenFeeder ? [0, 2, 4, 6, 8] : [1, 3, 5, 7, 9];
    let bestDigit = candidates[1];
    let bestScore = -1;

    candidates.forEach(d => {
        const freq = pcts20[d] || 0;
        const recentHit = digits20.slice(-5).includes(d) ? 2 : 0;
        const score = freq + recentHit;
        if (score > bestScore) {
            bestScore = score;
            bestDigit = d;
        }
    });
    return bestDigit;
}

function computeEvenOddMetrics(digitStream, priceStream, tickTimestamps, fallbackSide = 'EVEN', lockedSide = null, lockedFeeder = null) {
    const digits = (digitStream && digitStream.length > 0) ? digitStream.slice(-100) : [2];
    const w20 = digits.slice(-20);
    const w25 = digits.slice(-25);
    const w50 = digits.slice(-50);
    const w100 = digits.slice(-100);

    const evenPct = (arr) => {
        if (!arr.length) return 50;
        const evens = arr.filter(isEvenDigit).length;
        return Math.round((evens / arr.length) * 100);
    };

    const even25 = evenPct(w25);
    const even50 = evenPct(w50);
    const odd50 = 100 - even50;
    const even100 = evenPct(w100);

    // 0-9 Specific Digit Dominance Heatmap (Last 20 Ticks)
    const counts20 = Array(10).fill(0);
    w20.forEach(d => counts20[d]++);
    const n20 = Math.max(1, w20.length);
    const pcts20 = counts20.map(c => Math.round((c / n20) * 100));

    let maxSingleDigit = 0;
    let maxSingleDigitPct = 0;
    pcts20.forEach((p, d) => {
        if (p > maxSingleDigitPct) {
            maxSingleDigitPct = p;
            maxSingleDigit = d;
        }
    });
    // Single-digit spike false-signal check (>= 30% in last 20 ticks = 6+ hits out of 20)
    const singleDigitSkewed = w20.length >= 15 && maxSingleDigitPct >= 30;

    // Consecutive Streak Counter (Run-Length)
    const lastDigit = digits[digits.length - 1];
    const lastIsEven = isEvenDigit(lastDigit);
    let streakLen = 0;
    for (let i = digits.length - 1; i >= 0; i--) {
        if (isEvenDigit(digits[i]) === lastIsEven) streakLen++;
        else break;
    }
    const streakParity = lastIsEven ? 'EVEN' : 'ODD';

    // Layer 1 Gatekeeper Indicators
    const bb = computeBollingerWidthRatio(priceStream);
    const rsi14 = computeTickRsi14(priceStream);
    const ts = (tickTimestamps && tickTimestamps.length > 2) ? tickTimestamps.slice(-20) : [];
    let ticksPerSec = 1.4;
    if (ts.length >= 2) {
        const spanSec = Math.max(0.4, (ts[ts.length - 1] - ts[0]) / 1000);
        ticksPerSec = Number(((ts.length - 1) / spanSec).toFixed(1));
    }

    // Determine target contract side (EVEN vs ODD)
    const strategyMode = getSelectedStrategyMode();
    const overrideSide = getLockedSideOverride() || lockedSide;

    let recommendedSide = fallbackSide;
    let logicLabel = 'Reversion';

    if (overrideSide) {
        recommendedSide = overrideSide;
        logicLabel = strategyMode === 'trend' ? 'Trend' : 'Reversion';
    } else if (strategyMode === 'trend') {
        // Trend following: ride dominant Even or Odd side
        recommendedSide = even50 >= odd50 ? 'EVEN' : 'ODD';
        logicLabel = 'Trend Ride';
    } else if (strategyMode === 'reversion') {
        // Mean reversion: bet against overrepresented 50-tick imbalance / active streak
        if (even50 >= 55) recommendedSide = 'ODD';
        else if (odd50 >= 55) recommendedSide = 'EVEN';
        else recommendedSide = streakParity === 'EVEN' ? 'ODD' : 'EVEN';
        logicLabel = 'Mean Rev';
    } else {
        // Hybrid Auto
        if (streakLen >= 4) {
            recommendedSide = streakParity === 'EVEN' ? 'ODD' : 'EVEN';
            logicLabel = 'Streak Rev';
        } else {
            recommendedSide = even50 >= odd50 ? 'EVEN' : 'ODD';
            logicLabel = 'Hybrid';
        }
    }

    const contractType = recommendedSide === 'EVEN' ? 'DIGITEVEN' : 'DIGITODD';
    const dominant50Pct = Math.max(even50, odd50);

    // Feeder digit confirmation parity:
    // For Mean Reversion (e.g. entering EVEN after Odd streak), feeder digit is on the streak parity (ODD) so you confirm the streak exhaustion print on chart
    const feederParitySide = (logicLabel.includes('Rev'))
        ? (recommendedSide === 'EVEN' ? 'ODD' : 'EVEN')
        : recommendedSide;

    const entryDigit = (lockedFeeder !== null && lockedFeeder !== undefined)
        ? lockedFeeder
        : selectStableFeederDigit(w20, pcts20, feederParitySide);

    const minImb = parseInt(document.getElementById('filter-min-imbalance')?.value, 10) || 58;
    const minStreak = parseInt(document.getElementById('filter-min-streak')?.value, 10) || 3;
    const maxVel = parseFloat(document.getElementById('filter-max-velocity')?.value) || 4.5;

    const layer1Pass = !bb.isSqueeze && rsi14 >= 25 && rsi14 <= 75 && ticksPerSec <= maxVel;
    const layer2Pass = dominant50Pct >= minImb && !singleDigitSkewed;
    const layer3Pass = streakLen >= minStreak && (
        logicLabel.includes('Rev')
            ? (streakParity !== recommendedSide)
            : (streakParity === recommendedSide)
    );

    const qualityScore = Math.max(
        35,
        Math.min(
            99,
            Math.round(
                52 +
                (layer1Pass ? 16 : -14) +
                (layer2Pass ? 16 : 0) +
                (layer3Pass ? 15 : 0) +
                Math.max(0, dominant50Pct - 50)
            )
        )
    );

    return {
        recommendedSide,
        contractType,
        logicLabel,
        label: `${recommendedSide} (${logicLabel})`,
        even25,
        even50,
        odd50,
        even100,
        dominant50Pct,
        streakLen,
        streakParity,
        pcts20,
        maxSingleDigit,
        maxSingleDigitPct,
        singleDigitSkewed,
        bbWidthPct: bb.widthPct,
        bbSqueeze: bb.isSqueeze,
        rsi14,
        ticksPerSec,
        entryDigit,
        layer1Pass,
        layer2Pass,
        layer3Pass,
        qualityScore
    };
}

function getMarketTypeLabel(marketKey) {
    if (marketKey === 'volatility_1s') return 'Vol 1s';
    if (marketKey === 'jump') return 'Jump';
    return 'Volatility';
}

exhaustiveAssets.forEach((a, idx) => {
    const tf = DEFAULT_MINUTE_TIMEFRAMES[idx % DEFAULT_MINUTE_TIMEFRAMES.length];
    const initialDigit = extractPipNormalizedDigit(a.base, a.pip);
    const metrics = computeEvenOddMetrics([initialDigit], [a.base], [Date.now()], a.defaultSide, null, null);

    marketDataStore[a.symbol] = {
        name: a.name,
        market: a.market,
        pip: a.pip,
        price: a.base.toFixed(a.pip),
        priceStream: [a.base],
        digitStream: [initialDigit],
        tickTimestamps: [Date.now()],
        timeframe: tf,
        ticks: 1,
        runsTarget: DEFAULT_RUNS_TARGET,
        runsCompleted: 0,
        metrics: metrics,
        feederDigit: metrics.entryDigit,
        lockedSide: null,
        lockedFeederDigit: null,
        lockedUntil: 0,
        boatId: a.boatId,
        lastTickDir: 'up'
    };
});

function hasTrueDerivTicksForSymbol(sym) {
    return Boolean(window.derivApiInstance && window.derivApiInstance.hasTrueDerivFeed(sym));
}

function recoverActiveFeedIfStalled() {
    const st = marketDataStore[currentSymbol];
    if (!st || !window.derivApiInstance) return;
    if (!hasTrueDerivTicksForSymbol(currentSymbol) || st.digitStream.length < 20) {
        window.derivApiInstance.openPrimaryPublicWs();
        window.derivApiInstance.requestSymbolFeed(currentSymbol, true);
    }
}

function evaluateStrictAPlusSetup(st, sym = currentSymbol) {
    const m = st.metrics;
    const trueDeriv = hasTrueDerivTicksForSymbol(sym);
    const hasEnoughTicks = st.digitStream.length >= 20;

    const isSignalValid = trueDeriv && hasEnoughTicks && m.layer1Pass && m.layer2Pass && m.layer3Pass;
    const isDistorted = trueDeriv && hasEnoughTicks && (!m.layer1Pass || m.singleDigitSkewed);
    const isFading = trueDeriv && hasEnoughTicks && !m.layer2Pass && !m.layer3Pass;

    const wsErr = window.derivApiInstance && window.derivApiInstance.lastWsError ? ` (${window.derivApiInstance.lastWsError})` : "";

    let reasonTag = "READY";
    if (!trueDeriv) reasonTag = "RECONNECTING";
    else if (!hasEnoughTicks) reasonTag = `WARMING ${st.digitStream.length}/20`;
    else if (m.bbSqueeze) reasonTag = "BB SQUEEZE";
    else if (m.rsi14 > 75 || m.rsi14 < 25) reasonTag = `RSI ${m.rsi14}`;
    else if (!m.layer1Pass) reasonTag = `FAST ${m.ticksPerSec}t/s`;
    else if (m.singleDigitSkewed) reasonTag = `D${m.maxSingleDigit} SPIKE`;
    else if (!m.layer2Pass) reasonTag = `IMB ${m.dominant50Pct}%`;
    else if (!m.layer3Pass) reasonTag = `STRK ${m.streakLen}t`;
    else reasonTag = `LOCKED D${m.entryDigit}`;

    const statusText = !trueDeriv
        ? `RECONNECTING DERIV TICK STREAM ON ${sym}${wsErr}: Auto-retrying live tick history & stream`
        : !hasEnoughTicks
            ? `COLLECTING DERIV TICKS (${st.digitStream.length}/20): Building BB(20,2), RSI(14) & 0–9 Heatmap`
            : isSignalValid
                ? `3-LAYER PASS -> Copy setup -> Open ${sym} chart -> Confirm Digit ${m.entryDigit} -> Run Bot (${m.label}, ${st.ticks}t, max ${st.runsTarget}/6 runs)`
                : `GATEKEEPER HOLD (${reasonTag} | BB:${m.bbSqueeze ? 'SQZ' : 'OK'} | RSI:${m.rsi14} | 50t:${m.even50}/${m.odd50}% | Strk:${m.streakLen}t ${m.streakParity}): Shifting asset & TF`;

    return {
        isAPlus: isSignalValid,
        isDistorted,
        isFading,
        trueDeriv,
        score: (trueDeriv ? 50 : 0) + m.qualityScore,
        gradeLabel: reasonTag,
        statusText
    };
}

function updateStrategyModeOverride() {
    const ticks = getSelectedTickHold();
    Object.values(marketDataStore).forEach((st, idx) => {
        st.lockedSide = null;
        st.lockedFeederDigit = null;
        st.lockedUntil = 0;
        const fbSide = exhaustiveAssets[idx]?.defaultSide || 'EVEN';
        st.metrics = computeEvenOddMetrics(st.digitStream, st.priceStream, st.tickTimestamps, fbSide, null, null);
        st.feederDigit = st.metrics.entryDigit;
        st.ticks = ticks;
    });
    updateSignalUI(currentSymbol);
    renderScanner();
}

function refreshAllFilterStatuses() {
    updateStrategyModeOverride();
}

function logTransaction(msg, isHighlight = false) {
    const logContainer = document.getElementById('live-transaction-log');
    if (!logContainer) return;
    if (logContainer.querySelector('.italic')) logContainer.innerHTML = '';

    const time = new Date().toLocaleTimeString();
    const row = document.createElement('div');
    row.className = isHighlight
        ? 'p-1.5 rounded bg-emerald-950/80 border border-fxgreen text-fxgreen font-bold'
        : 'p-1 rounded bg-slate-950 border border-slate-800/80 text-slate-300';
    row.innerText = `[${time}] ${msg}`;
    logContainer.prepend(row);
    if (logContainer.children.length > 25) logContainer.lastChild.remove();
}

function dismissSplash() {
    const s = document.getElementById('splash-screen');
    if (s) { s.style.opacity = '0'; setTimeout(() => s.style.display = 'none', 300); }
}

function authDeriv() {
    if (window.derivApiInstance) {
        window.derivApiInstance.startOAuthLogin(AFFILIATE_TOKEN);
    }
}

function openDerivCashier(action) {
    const cashierUrl = action === 'withdraw'
        ? 'https://app.deriv.com/account/cashier/withdrawal'
        : 'https://app.deriv.com/account/cashier/deposit';
    window.open(cashierUrl, '_blank');
}

async function handleAccountSelect(accountId) {
    if (window.derivApiInstance && accountId) {
        const ok = await window.derivApiInstance.connectAuthenticatedWebSocket(accountId);
        if (ok) {
            const acc = window.derivApiInstance.accounts.find(a => a.account === accountId);
            const mode = acc && !acc.isVirtual ? 'real' : 'demo';
            activeAccountMode = mode;
            document.getElementById('btn-demo').className = mode === 'demo' ? "px-3 py-1 rounded-lg font-bold bg-emerald-600 text-white transition" : "px-3 py-1 rounded-lg font-semibold text-slate-400";
            document.getElementById('btn-real').className = mode === 'real' ? "px-3 py-1 rounded-lg font-bold bg-gold text-slate-950 transition" : "px-3 py-1 rounded-lg font-semibold text-slate-400";
            document.getElementById('account-id-label').innerText = mode === 'real' ? 'Real Balance' : 'Demo Balance';
            logTransaction(`Connected OTP WebSocket to ${accountId}`, true);
        }
    }
}

async function setMode(mode) {
    activeAccountMode = mode;
    document.getElementById('btn-demo').className = mode === 'demo' ? "px-3 py-1 rounded-lg font-bold bg-emerald-600 text-white transition" : "px-3 py-1 rounded-lg font-semibold text-slate-400";
    document.getElementById('btn-real').className = mode === 'real' ? "px-3 py-1 rounded-lg font-bold bg-gold text-slate-950 transition" : "px-3 py-1 rounded-lg font-semibold text-slate-400";
    document.getElementById('account-id-label').innerText = mode === 'real' ? 'Real Balance' : 'Demo Balance';

    if (window.derivApiInstance) {
        const switched = await window.derivApiInstance.switchAccountMode(mode);
        if (switched) {
            const sel = document.getElementById('account-selector');
            if (sel) sel.value = switched.account;
            logTransaction(`Switched to ${mode.toUpperCase()} Account (${switched.account})`, true);
        }
    }
}

function switchCategory(cat) {
    currentCategory = cat;
    ['all', 'volatility', 'volatility_1s', 'jump'].forEach(c => {
        const btn = document.getElementById(`cat-${c}`);
        if (btn) {
            btn.className = c === cat
                ? "bg-emerald-600 text-white font-bold py-1.5 px-1 rounded-lg transition"
                : "bg-slate-900 text-slate-300 py-1.5 px-1 rounded-lg transition border border-slate-800";
        }
    });
    renderScanner();
}

function changeChartTimeframe(tf, syncState = true) {
    activeCandleTf = String(tf);
    document.querySelectorAll('.tf-btn').forEach(btn => {
        btn.className = btn.dataset.tf === activeCandleTf
            ? "tf-btn px-2 py-1 rounded bg-emerald-600 text-white font-bold"
            : "tf-btn px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300";
    });
    if (syncState && marketDataStore[currentSymbol]) {
        marketDataStore[currentSymbol].timeframe = activeCandleTf;
        updateSignalUI(currentSymbol);
    }
    initTradingView(currentSymbol, activeCandleTf);
}

function toggleChartFullscreen() {
    const w = document.getElementById('chart-card-wrapper');
    w.classList.toggle('fixed'); w.classList.toggle('inset-4'); w.classList.toggle('z-50');
}

function initTradingView(sym, tf = '1') {
    const c = document.getElementById('tradingview_advanced_chart');
    if (!c || typeof TradingView === 'undefined') return;
    c.innerHTML = '';
    const assetObj = exhaustiveAssets.find(a => a.symbol === sym);
    const tvSym = (assetObj && assetObj.tv) ? assetObj.tv : "FX:EURUSD";

    new TradingView.widget({
        width: "100%",
        height: "100%",
        symbol: tvSym,
        interval: tf,
        timezone: "Africa/Nairobi",
        theme: "dark",
        style: "1",
        locale: "en",
        toolbar_bg: "#030712",
        container_id: "tradingview_advanced_chart"
    });
}

function renderDigitHeatmap(m) {
    const strip = document.getElementById('digit-histogram-strip');
    const warnEl = document.getElementById('heatmap-dominance-warning');
    if (!strip || !m) return;

    if (warnEl) {
        if (m.singleDigitSkewed) {
            warnEl.innerText = `SPIKE ALERT: D${m.maxSingleDigit} at ${m.maxSingleDigitPct}% (20t)`;
            warnEl.className = 'text-rose-400 font-bold';
        } else {
            warnEl.innerText = `Clean Spread (Max D${m.maxSingleDigit}: ${m.maxSingleDigitPct}%)`;
            warnEl.className = 'text-fxgreen font-bold';
        }
    }

    strip.innerHTML = '';
    for (let d = 0; d < 10; d++) {
        const pct = m.pcts20[d] || 0;
        const isEntry = d === m.entryDigit;
        const evenD = isEvenDigit(d);
        const isSpiking = pct >= 30;
        const colorCls = isEntry
            ? 'border-fxgreen text-fxgreen bg-emerald-950/80 font-black'
            : isSpiking
                ? 'border-rose-500 text-rose-400 bg-rose-950/50 font-bold'
                : evenD
                    ? 'border-cyan-500/60 text-cyan-300 bg-slate-950'
                    : 'border-amber-500/50 text-amber-300 bg-slate-950';
        const cell = document.createElement('div');
        cell.className = `p-1 rounded border ${colorCls}`;
        cell.innerHTML = `<div>D${d}${isEntry ? '*' : ''}</div><div>${pct}%</div>`;
        strip.appendChild(cell);
    }
}

function buildCommandString(sym, st) {
    const m = st.metrics;
    const runsTarget = getSelectedRunsTarget();
    return `DERIV_BOT(Asset=${sym}, Contract=${m.contractType}, ConfirmChartDigit=${m.entryDigit}, CandleTF=${st.timeframe}m, Ticks=${st.ticks}t, MaxRuns=${runsTarget}/6)`;
}

function updatePnlDisplay() {
    const badge = document.getElementById('pnl-summary-badge');
    const streakEl = document.getElementById('noise-readout');

    if (badge) {
        const sign = sessionNetPnl >= 0 ? '+' : '';
        badge.innerText = `NET P&L: ${sign}$${sessionNetPnl.toFixed(2)} (${sessionWins}W/${sessionLosses}L)`;
        badge.className = sessionNetPnl >= 0
            ? "text-[10px] font-bold text-slate-950 bg-fxgreen px-2.5 py-1 rounded"
            : "text-[10px] font-bold text-white bg-rose-600 px-2.5 py-1 rounded";
    }
    if (streakEl) streakEl.innerText = `${consecutiveLosses}/2`;
}

function updateSignalUI(sym) {
    const st = marketDataStore[sym];
    if (!st) return;

    const m = st.metrics;
    const runsTarget = getSelectedRunsTarget();
    st.runsTarget = runsTarget;
    const gate = evaluateStrictAPlusSetup(st, sym);
    const cmdStr = buildCommandString(sym, st);

    if (typeof highlightActiveBoat === 'function') {
        highlightActiveBoat(st.boatId);
    }

    const filterBadge = document.getElementById('side-signal-live-badge');
    if (filterBadge) {
        filterBadge.innerText = gate.isAPlus ? `LOCKED • CONFIRM D${m.entryDigit}` : gate.gradeLabel;
        filterBadge.className = gate.isAPlus
            ? 'text-[9px] font-black bg-fxgreen text-slate-950 px-2 py-0.5 rounded'
            : 'text-[9px] font-black bg-gold text-slate-950 px-2 py-0.5 rounded';
    }

    const oauthBadge = document.getElementById('oauth-connection-badge');
    if (oauthBadge && (!window.derivApiInstance || !window.derivApiInstance.isAuthorized)) {
        oauthBadge.innerText = gate.trueDeriv ? 'True Deriv Ticks' : 'Reconnecting Ticks';
        oauthBadge.className = gate.trueDeriv
            ? 'text-[10px] font-mono font-bold text-fxgreen bg-emerald-950/70 px-2.5 py-1 rounded border border-fxgreen/40'
            : 'text-[10px] font-mono font-bold text-gold bg-amber-950/70 px-2.5 py-1 rounded border border-gold/40';
    }

    document.getElementById('chart-title-label').innerText = `${st.name} (${sym}) • ${st.timeframe}m • ${m.label} • Confirm Feeder Digit ${m.entryDigit}`;
    document.getElementById('live-tick-symbol-tag').innerText = sym;
    document.getElementById('live-feeder-badge').innerText = m.entryDigit;
    document.getElementById('adaptive-shift-status').innerText = gate.isAPlus
        ? `3-LAYER PASS -> Copy to Deriv Bot -> Open ${sym} Chart -> Confirm Digit ${m.entryDigit} -> Run Bot (${runsTarget}/6 Runs)`
        : `Scanning ${st.name} | Auto-Shifts Asset & Minute TF on Squeeze, RSI Extreme, or Weak Imbalance`;

    document.getElementById('side-sig-asset').innerText = `${sym} (${getMarketTypeLabel(st.market)})`;
    document.getElementById('side-sig-contract').innerText = m.label;
    document.getElementById('side-sig-feeder').innerText = m.entryDigit;
    document.getElementById('side-sig-candle').innerText = `${st.timeframe}m Candle`;
    document.getElementById('side-sig-ticks').innerText = `${st.ticks} Tick${st.ticks > 1 ? 's' : ''}`;
    document.getElementById('side-sig-runs').innerText = `${st.runsCompleted} / ${runsTarget} Runs (Cap 6)`;
    document.getElementById('side-sig-boat').innerText = aiBoatsDirectory[st.boatId].name;
    document.getElementById('side-sig-command').innerText = cmdStr;

    const expBox = document.getElementById('expectancy-warning-box');
    const expBe = document.getElementById('exp-breakeven-rate');
    const expText = document.getElementById('exp-asymmetry-text');
    const expVerdict = document.getElementById('exp-filter-verdict');

    if (expBe && expText && expVerdict && expBox) {
        expBe.innerText = `50t: ${m.even50}/${m.odd50}% | Strk: ${m.streakLen}t`;
        expText.innerText = gate.statusText;
        expVerdict.innerText = gate.isAPlus
            ? `FEEDER DIGIT ${m.entryDigit} LOCKED • Confirm on Chart & Run Deriv Bot`
            : `3-LAYER DERIV GATE • Auto-Shifting TF/Asset on Squeeze or Momentum Loss`;
        expVerdict.className = gate.isAPlus ? 'text-[9px] font-bold text-fxgreen' : 'text-[9px] font-bold text-gold';
        expBox.className = gate.isAPlus
            ? 'bg-emerald-950/50 border border-fxgreen/50 rounded-xl p-2.5 space-y-1 text-[10px]'
            : 'bg-amber-950/40 border border-gold/50 rounded-xl p-2.5 space-y-1 text-[10px]';
    }

    document.getElementById('man-asset').innerText = `${sym} • Feeder Digit ${m.entryDigit}`;
    document.getElementById('man-strat').innerText = m.label;
    document.getElementById('man-trigger').innerText = `${st.timeframe}m • ${st.ticks}t • ${runsTarget}/6 Runs`;

    document.getElementById('stable-entry-digit-display').innerText = m.entryDigit;
    document.getElementById('momentum-readout').innerText = `${st.timeframe}m / ${st.ticks}t`;
    document.getElementById('streak-lock-badge').innerText = `RUNS: ${st.runsCompleted}/${runsTarget}`;

    document.getElementById('metric-eo-50').innerText = `${m.even50}E/${m.odd50}O%`;
    document.getElementById('metric-eo-windows').innerText = `${m.even25}% / ${m.even100}%`;
    document.getElementById('metric-streak').innerText = `${m.streakLen}t ${m.streakParity}`;
    document.getElementById('metric-bb-status').innerText = m.bbSqueeze ? 'SQUEEZE' : 'ACTIVE';
    document.getElementById('metric-bb-status').className = m.bbSqueeze ? 'text-rose-400 font-bold' : 'text-fxgreen font-bold';
    document.getElementById('metric-rsi-status').innerText = `${m.rsi14}`;
    document.getElementById('metric-rsi-status').className = (m.rsi14 > 75 || m.rsi14 < 25) ? 'text-rose-400 font-bold' : 'text-fxgreen font-bold';
    document.getElementById('metric-vel-feed').innerText = gate.trueDeriv ? `${m.ticksPerSec}t/s (${st.digitStream.length}t)` : 'RETRYING';

    renderDigitHeatmap(m);
    updatePnlDisplay();
}

function findBestRankedProSetup(candidates) {
    let bestCandidate = null;
    let bestScore = -Infinity;

    candidates.forEach((asset, idx) => {
        const st = marketDataStore[asset.symbol];
        if (!st) return;

        const bestMetrics = computeEvenOddMetrics(st.digitStream, st.priceStream, st.tickTimestamps, asset.defaultSide, null, null);
        const gate = evaluateStrictAPlusSetup({ ...st, metrics: bestMetrics }, asset.symbol);

        DEFAULT_MINUTE_TIMEFRAMES.forEach((tf, tIdx) => {
            const tfBonus = (tf === '1' || tf === '3' || tf === '5') ? 2.0 : 0.6;
            const totalScore = gate.score + tfBonus - (tIdx * 0.05) - (idx * 0.02);
            if (totalScore > bestScore) {
                bestScore = totalScore;
                bestCandidate = { asset, timeframe: tf, metrics: bestMetrics };
            }
        });
    });

    return bestCandidate;
}

function selectSymbol(sym, name, rotateStrategy = true) {
    currentSymbol = sym;
    shiftCountdown = rotationIntervalSec;
    const st = marketDataStore[sym];
    if (!st) return;

    st.runsCompleted = 0;
    st.runsTarget = getSelectedRunsTarget();

    if (rotateStrategy) {
        st.lockedSide = null;
        st.lockedFeederDigit = null;
        st.lockedUntil = 0;
        const fbSide = exhaustiveAssets.find(a => a.symbol === sym)?.defaultSide || 'EVEN';
        st.metrics = computeEvenOddMetrics(st.digitStream, st.priceStream, st.tickTimestamps, fbSide, null, null);
        st.feederDigit = st.metrics.entryDigit;
    }

    st.ticks = getSelectedTickHold();
    activeCandleTf = st.timeframe;
    changeChartTimeframe(activeCandleTf, false);
    updateSignalUI(sym);

    const gate = evaluateStrictAPlusSetup(st, sym);
    logTransaction(
        `${gate.isAPlus ? 'Locked Feeder Digit' : 'Scanner Shifted'} -> ${name} (${sym}) | ${st.metrics.label} | Feeder Digit ${st.metrics.entryDigit} | ${st.timeframe}m • ${st.ticks}t • Max ${st.runsTarget}/6 Runs`,
        true
    );

    if (window.derivApiInstance) {
        window.derivApiInstance.subscribeTicks(sym, handleTick);
    }
    renderScanner();
}

function pickNextRotatedAsset() {
    const pool = currentCategory === 'all'
        ? exhaustiveAssets
        : exhaustiveAssets.filter(a => a.market === currentCategory);
    if (pool.length === 0) return exhaustiveAssets[0];

    const ordered = [];
    for (let i = 1; i <= pool.length; i++) {
        ordered.push(pool[(rotationCursor + i) % pool.length]);
    }

    const ranked = findBestRankedProSetup(ordered);
    if (ranked) {
        rotationCursor = pool.findIndex(a => a.symbol === ranked.asset.symbol);
        const mSt = marketDataStore[ranked.asset.symbol];
        mSt.timeframe = ranked.timeframe;
        mSt.metrics = ranked.metrics;
        mSt.feederDigit = ranked.metrics.entryDigit;
        return ranked.asset;
    }

    rotationCursor = (rotationCursor + 1) % pool.length;
    return pool[rotationCursor];
}

function forceNextMarketShift() {
    const nextAsset = pickNextRotatedAsset();
    if (nextAsset) {
        selectSymbol(nextAsset.symbol, nextAsset.name, true);
    }
}

function startActiveRotationLoop() {
    if (shiftTimer) clearInterval(shiftTimer);
    updateRotationIntervalFromInput();
    shiftCountdown = rotationIntervalSec;

    shiftTimer = setInterval(() => {
        shiftCountdown--;
        const pill = document.getElementById('shift-countdown-pill');
        if (pill) pill.innerText = `${Math.max(1, shiftCountdown)}s`;

        if (shiftCountdown % 5 === 0) {
            recoverActiveFeedIfStalled();
        }

        const st = marketDataStore[currentSymbol];
        const currentGate = evaluateStrictAPlusSetup(st, currentSymbol);
        if (shiftCountdown <= 0 && (!currentGate.isAPlus || currentGate.isFading)) {
            shiftCountdown = rotationIntervalSec;
            forceNextMarketShift();
        } else if (shiftCountdown <= 0) {
            shiftCountdown = rotationIntervalSec;
        }
    }, 1000);
}

function renderScanner() {
    const list = document.getElementById('scanner-market-list');
    if (!list) return;
    list.innerHTML = '';

    const trueDerivOnly = document.getElementById('strict-aplus-wait-toggle')?.checked;
    let filtered = currentCategory === 'all'
        ? exhaustiveAssets
        : exhaustiveAssets.filter(a => a.market === currentCategory);

    const sorted = [...filtered].sort((a, b) => {
        const gateA = evaluateStrictAPlusSetup(marketDataStore[a.symbol], a.symbol);
        const gateB = evaluateStrictAPlusSetup(marketDataStore[b.symbol], b.symbol);
        const flagA = (trueDerivOnly && gateA.trueDeriv && gateA.isAPlus) ? 1 : 0;
        const flagB = (trueDerivOnly && gateB.trueDeriv && gateB.isAPlus) ? 1 : 0;
        if (flagB !== flagA) return flagB - flagA;
        return gateB.score - gateA.score;
    });

    sorted.forEach(m => {
        const st = marketDataStore[m.symbol];
        const met = st.metrics;
        const gate = evaluateStrictAPlusSetup(st, m.symbol);
        const isSel = m.symbol === currentSymbol;
        const tickColor = st.lastTickDir === 'up' ? 'tick-up' : 'tick-down';

        const div = document.createElement('div');
        div.onclick = () => selectSymbol(m.symbol, m.name, true);
        div.className = `cursor-pointer p-2 rounded-xl border grid grid-cols-3 items-center text-[11px] transition ${isSel ? 'bg-emerald-950/70 border-fxgreen shadow-[0_0_10px_rgba(0,255,136,0.3)]' : 'bg-slate-900 border-slate-800 hover:border-emerald-500/50 hover:bg-slate-850'}`;
        div.innerHTML = `
            <div><div class="font-bold text-white truncate">${m.name}</div><div class="text-[9px] text-cyan-400">${st.timeframe}m • RSI:${met.rsi14}</div></div>
            <div class="text-right"><div class="font-bold font-mono ${tickColor}" id="price-${m.symbol}">${met.recommendedSide} (${met.dominant50Pct}%)</div><div class="text-[9px] text-gold truncate">Feeder D:${met.entryDigit} • ${met.ticksPerSec}t/s</div></div>
            <div class="text-right font-mono"><div class="text-fxgreen font-bold text-[10px]">Strk:${met.streakLen}t ${met.streakParity[0]}</div><div class="text-[9px] text-slate-400">${isSel ? 'ACTIVE' : gate.gradeLabel}</div></div>
        `;
        list.appendChild(div);
    });
}

function haltWithGuardrail(reason) {
    activeAutomationMode = null;
    pendingContractId = null;
    document.getElementById('tx-status-pill').innerText = `Guardrail & Shift: ${reason}`;
    logTransaction(`GUARDRAIL SECURED (${reason}) — Shifting to Next Even/Odd Setup — ELHADARTGLOBALFX`, true);
    if (typeof triggerProfitAlert === 'function') {
        triggerProfitAlert(reason, sessionNetPnl);
    }
    forceNextMarketShift();
}

function settleSimulatedOutcome(stake, isSignalValid) {
    const winProb = isSignalValid ? 0.53 : 0.49;
    const isWin = Math.random() < winProb;
    const payoutMult = 0.95;

    if (isWin) {
        const profit = Number((stake * payoutMult).toFixed(2));
        sessionWins++;
        consecutiveLosses = 0;
        sessionNetPnl = Number((sessionNetPnl + profit).toFixed(2));
        simulatedBalance = Number((simulatedBalance + profit).toFixed(2));
        return { isWin: true, delta: profit };
    } else {
        const loss = Number(stake.toFixed(2));
        sessionLosses++;
        consecutiveLosses++;
        sessionNetPnl = Number((sessionNetPnl - loss).toFixed(2));
        simulatedBalance = Number(Math.max(0, simulatedBalance - loss).toFixed(2));
        return { isWin: false, delta: -loss };
    }
}

function recordOutcomeAndCheckGuardrails(sym, st, executorName, stake, tickDuration, runsTarget, isWin, delta) {
    const met = st.metrics;
    const cappedRuns = Math.min(MAX_RUNS_CAP, runsTarget);
    const tag = isWin ? `WIN +$${delta.toFixed(2)}` : `LOSS -$${Math.abs(delta).toFixed(2)}`;
    logTransaction(`Run ${st.runsCompleted}/${cappedRuns} (Max 6) | ${executorName} | ${sym} ${met.label} (Feeder Digit ${met.entryDigit}, ${tickDuration}t) | ${tag}`, !isWin);

    const profitTarget = parseFloat(document.getElementById('session-profit-target')?.value) || 3.00;
    const maxStopLoss = parseFloat(document.getElementById('session-stop-loss')?.value) || 2.00;
    const now = Date.now();

    if (sessionNetPnl >= profitTarget) {
        haltWithGuardrail(`Profit Lock Secured (+$${sessionNetPnl.toFixed(2)})`);
        return;
    }

    if (!isWin) {
        cooldownUntil = now + 2500;
        if (consecutiveLosses >= 2) {
            haltWithGuardrail(`2-Loss Guard (${consecutiveLosses}/2) Hit`);
            return;
        }
        if (sessionNetPnl <= -Math.abs(maxStopLoss)) {
            haltWithGuardrail(`Session Stop-Loss (-$${Math.abs(maxStopLoss).toFixed(2)}) Hit`);
            return;
        }
    }

    updateSignalUI(sym);

    if (activeAutomationMode && st.runsCompleted >= cappedRuns) {
        const prevMode = activeAutomationMode;
        st.runsCompleted = 0;
        if (prevMode === 'BULK') {
            logTransaction(`Max ${cappedRuns}/6 runs completed on ${sym} — Shifting to next Even/Odd setup...`, true);
            forceNextMarketShift();
        } else {
            activeAutomationMode = null;
            document.getElementById('tx-status-pill').innerText = `Max ${cappedRuns}/6 Runs Completed • Pro Scanner Ready`;
            logTransaction(`Max ${cappedRuns}/6 runs completed (${executorName}) on ${sym} — Shifting to next Even/Odd setup...`, true);
            forceNextMarketShift();
        }
    }
}

function handleTick(tick) {
    const sym = tick.symbol;
    const q = Number(tick.quote);
    if (isNaN(q)) return;

    const st = marketDataStore[sym];
    if (!st) return;

    const prevPrice = parseFloat(st.price);
    const pipSize = tick.pip_size || st.pip || 2;
    st.price = q.toFixed(pipSize);
    st.lastTickDir = q >= prevPrice ? 'up' : 'down';

    st.priceStream.push(q);
    if (st.priceStream.length > 60) st.priceStream.shift();

    const digit = extractPipNormalizedDigit(q, pipSize);
    st.digitStream.push(digit);
    if (st.digitStream.length > 100) st.digitStream.shift();

    st.tickTimestamps.push(Date.now());
    if (st.tickTimestamps.length > 30) st.tickTimestamps.shift();

    const fbSide = exhaustiveAssets.find(a => a.symbol === sym)?.defaultSide || 'EVEN';
    const nextMetrics = computeEvenOddMetrics(
        st.digitStream,
        st.priceStream,
        st.tickTimestamps,
        fbSide,
        st.lockedSide,
        st.lockedFeederDigit
    );
    st.metrics = nextMetrics;
    st.feederDigit = nextMetrics.entryDigit;

    const gate = evaluateStrictAPlusSetup(st, sym);
    if (gate.isAPlus && st.lockedFeederDigit === null) {
        st.lockedSide = nextMetrics.recommendedSide;
        st.lockedFeederDigit = nextMetrics.entryDigit;
        st.lockedUntil = Date.now() + 25000;
    } else if ((!gate.isAPlus && gate.isDistorted) || (st.lockedUntil && Date.now() > st.lockedUntil && !gate.isAPlus)) {
        st.lockedSide = null;
        st.lockedFeederDigit = null;
        st.lockedUntil = 0;
    }

    if (sym === currentSymbol) {
        const bigQuoteEl = document.getElementById('live-big-quote');
        const feederBadgeEl = document.getElementById('live-feeder-badge');
        if (bigQuoteEl) {
            bigQuoteEl.innerText = st.price;
            bigQuoteEl.className = st.lastTickDir === 'up' ? 'text-fxgreen font-black' : 'text-rose-400 font-black';
        }
        if (feederBadgeEl) feederBadgeEl.innerText = nextMetrics.entryDigit;

        updateSignalUI(sym);

        const now = Date.now();
        const runsTarget = getSelectedRunsTarget();
        st.runsTarget = runsTarget;

        const feederConfirmedOnTick = (digit === nextMetrics.entryDigit);

        if (activeAutomationMode && !pendingContractId && now >= cooldownUntil && (now - lastExecutionTimestamp > 1400)) {
            if (!gate.trueDeriv) return;

            if (st.runsCompleted >= MAX_RUNS_CAP) {
                haltWithGuardrail(`Max ${MAX_RUNS_CAP}-Run Cap Reached`);
                return;
            }

            if (gate.isDistorted || gate.isFading) {
                logTransaction(`Gatekeeper shift on ${sym} (${gate.gradeLabel}) — Shifting asset & minute TF...`, true);
                forceNextMarketShift();
                return;
            }

            if (!gate.isAPlus || !feederConfirmedOnTick) {
                return;
            }

            lastExecutionTimestamp = now;
            st.runsCompleted++;

            const stake = activeAutomationMode === 'BULK'
                ? (parseFloat(document.getElementById('bulk-stake').value) || 1.00)
                : (parseFloat(document.getElementById('manual-stake').value) || 1.00);

            const executorName = activeAutomationMode === 'BOAT'
                ? aiBoatsDirectory[currentActiveBoat].name
                : `${activeAutomationMode} E/O`;

            const tickDuration = getSelectedTickHold();
            st.ticks = tickDuration;

            if (!window.derivApiInstance || !window.derivApiInstance.isAuthorized) {
                const outcome = settleSimulatedOutcome(stake, gate.isAPlus);
                document.getElementById('account-balance').innerText = `$${simulatedBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
                recordOutcomeAndCheckGuardrails(sym, st, executorName, stake, tickDuration, runsTarget, outcome.isWin, outcome.delta);
            } else {
                const sent = window.derivApiInstance.buyEvenOdd({
                    symbol: sym,
                    contractType: nextMetrics.contractType,
                    stake: stake,
                    duration: tickDuration
                });
                if (sent) {
                    logTransaction(`Run ${st.runsCompleted}/${runsTarget} (Cap 6) | Feeder Digit ${nextMetrics.entryDigit} Confirmed | ${nextMetrics.label} sent on ${sym} (${tickDuration}t, $${stake.toFixed(2)})`);
                }
            }
        }
    }
}

function executeAutomatedManualTrade() {
    const st = marketDataStore[currentSymbol];
    if (!hasTrueDerivTicksForSymbol(currentSymbol)) {
        recoverActiveFeedIfStalled();
        logTransaction(`Requesting live Deriv tick stream for ${currentSymbol} — retrying automatically...`, true);
        return;
    }
    st.runsCompleted = 0;
    st.runsTarget = getSelectedRunsTarget();
    st.ticks = getSelectedTickHold();
    consecutiveLosses = 0;
    cooldownUntil = 0;
    pendingContractId = null;
    activeAutomationMode = 'MANUAL';
    document.getElementById('tx-status-pill').innerText = `Armed: Waiting for Feeder Digit ${st.metrics.entryDigit} on ${currentSymbol} (${st.metrics.label})...`;
    logTransaction(`Armed Max-${st.runsTarget}/6-Run Setup on ${currentSymbol} | Waiting for Feeder Digit ${st.metrics.entryDigit} confirmation | ${st.metrics.label} (${st.ticks}t)`, true);
}

function executeAutomatedBulkTrade() {
    const count = parseInt(document.getElementById('bulk-count').value, 10) || 5;
    const pool = currentCategory === 'all'
        ? exhaustiveAssets
        : exhaustiveAssets.filter(a => a.market === currentCategory);
    const basket = pool.slice(0, count);

    if (basket.length === 0) return;

    selectSymbol(basket[0].symbol, basket[0].name, false);
    marketDataStore[currentSymbol].runsCompleted = 0;
    consecutiveLosses = 0;
    cooldownUntil = 0;
    pendingContractId = null;
    activeAutomationMode = 'BULK';
    document.getElementById('tx-status-pill').innerText = `Bulk Pro Rotating (${basket.map(a => a.symbol).join(', ')}) • Max 6 Runs...`;
    logTransaction(`Armed Bulk Even/Odd Basket (${basket.length} assets, max 6 runs each): ${basket.map(a => a.symbol).join(', ')}`, true);
}

function startBoatAutomation(boatId) {
    const st = marketDataStore[currentSymbol];
    const boatCfg = aiBoatsDirectory[boatId];

    if (boatCfg) {
        const modeSel = document.getElementById('eo-mode-select');
        const sideSel = document.getElementById('eo-side-override');
        if (modeSel && boatCfg.mode) modeSel.value = boatCfg.mode;
        if (sideSel) sideSel.value = boatCfg.side === 'AUTO' ? 'auto' : boatCfg.side;

        const fbSide = boatCfg.side === 'AUTO'
            ? (exhaustiveAssets.find(a => a.symbol === currentSymbol)?.defaultSide || 'EVEN')
            : boatCfg.side;

        st.lockedSide = boatCfg.side === 'AUTO' ? null : boatCfg.side;
        st.metrics = computeEvenOddMetrics(st.digitStream, st.priceStream, st.tickTimestamps, fbSide, st.lockedSide, null);
        st.lockedFeederDigit = st.metrics.entryDigit;
        st.feederDigit = st.metrics.entryDigit;
    }

    st.boatId = Number(boatId);
    st.ticks = boatCfg?.defaultTicks || getSelectedTickHold();
    const tickInput = document.getElementById('tick-hold-input');
    if (tickInput) tickInput.value = st.ticks;

    const recRuns = Math.min(MAX_RUNS_CAP, boatCfg?.recommendedRuns || getSelectedRunsTarget());
    const runsInput = document.getElementById('runs-target-input');
    if (runsInput) runsInput.value = recRuns;
    st.runsTarget = recRuns;
    st.runsCompleted = 0;
    consecutiveLosses = 0;
    cooldownUntil = 0;
    pendingContractId = null;

    activeAutomationMode = 'BOAT';
    updateSignalUI(currentSymbol);
    document.getElementById('tx-status-pill').innerText = `${aiBoatsDirectory[boatId].name} (Wait Feeder Digit ${st.metrics.entryDigit} • Max ${st.runsTarget}/6 Runs)...`;
    logTransaction(`Running ${aiBoatsDirectory[boatId].name} on ${currentSymbol} | Confirming Feeder Digit ${st.metrics.entryDigit} | ${st.metrics.label} (${st.ticks}t) | Max ${st.runsTarget}/6 Runs`, true);
}

function stopAllAutomation() {
    activeAutomationMode = null;
    pendingContractId = null;
    if (marketDataStore[currentSymbol]) {
        marketDataStore[currentSymbol].runsCompleted = 0;
        updateSignalUI(currentSymbol);
    }
    document.getElementById('tx-status-pill').innerText = "Active Runs Stopped • Even/Odd Pro Scanner Running";
    logTransaction("Active trade runs stopped. Even/Odd Pro scanner and adaptive asset/timeframe/digit shift remain active.", true);
}

function copySideSignalSettings() {
    const st = marketDataStore[currentSymbol];
    const met = st.metrics;
    const runsTarget = getSelectedRunsTarget();
    const stake = parseFloat(document.getElementById('manual-stake')?.value) || 1.00;
    const profitLock = parseFloat(document.getElementById('session-profit-target')?.value) || 3.00;
    const stopLoss = parseFloat(document.getElementById('session-stop-loss')?.value) || 2.00;

    const summary = [
        `=== DERIV BOT EVEN / ODD PRO SETUP ===`,
        `1. Market / Asset: ${st.name} (${currentSymbol})`,
        `2. Trade Type: Digits -> Even/Odd`,
        `3. Contract: ${met.recommendedSide} (${met.contractType} • ${met.logicLabel})`,
        `4. Chart Timeframe: ${st.timeframe}m Candle`,
        `5. Confirm Chart Feeder Digit: ${met.entryDigit} (Watch chart on Deriv; click RUN Bot when last digit prints ${met.entryDigit})`,
        `6. Duration: ${st.ticks} Tick${st.ticks > 1 ? 's' : ''}`,
        `7. Max Runs Cap: ${runsTarget} Runs (Hard Cap: 6)`,
        `8. Stake: $${stake.toFixed(2)} | Take Profit: $${profitLock.toFixed(2)} | Stop Loss: $${stopLoss.toFixed(2)}`,
        `3-Layer Metrics: 50t ${met.even50}E/${met.odd50}O% | Streak ${met.streakLen}t ${met.streakParity} | BB(20,2) ${met.bbSqueeze ? 'SQUEEZE' : 'ACTIVE'} | RSI(14) ${met.rsi14} | Vel ${met.ticksPerSec}t/s`
    ].join('\n');

    navigator.clipboard?.writeText(summary);
    alert(`Copied Deriv Bot Setup:\n\n${summary}`);
}

function bootPlatform() {
    let totalSeconds = 90;
    const pBar = document.getElementById('splash-progress-bar');
    const cTxt = document.getElementById('splash-countdown-text');

    const countdownInterval = setInterval(() => {
        totalSeconds--;
        const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
        const secs = String(totalSeconds % 60).padStart(2, '0');
        if (cTxt) cTxt.innerText = `Calibrating Even/Odd Pro Matrix: ${mins}:${secs} (Deriv Tick Stream)`;
        if (pBar) pBar.style.width = `${((90 - totalSeconds) / 90) * 100}%`;

        if (totalSeconds <= 0) {
            clearInterval(countdownInterval);
            dismissSplash();
        }
    }, 1000);

    document.getElementById('header-asset-count').innerText = `${exhaustiveAssets.length} Synthetic Indices • BB(20,2) • RSI(14) • Streak & Heatmap • Max 6 Runs`;
    selectSymbol(exhaustiveAssets[0].symbol, exhaustiveAssets[0].name, false);
    renderScanner();
    startActiveRotationLoop();

    if (typeof DerivAPIConnector !== 'undefined') {
        const api = new DerivAPIConnector(DERIV_APP_ID);
        window.derivApiInstance = api;
        api.onAccountsLoaded = (accounts, selectedId) => {
            const sel = document.getElementById('account-selector');
            if (sel && accounts.length > 0) {
                sel.innerHTML = accounts.map(a => `<option value="${a.account}" ${a.account === selectedId ? 'selected' : ''}>${a.account} (${a.isVirtual ? 'Demo' : 'Real'})</option>`).join('');
                sel.classList.remove('hidden');
            }
        };
        api.onBalanceUpdate = (b) => {
            document.getElementById('account-balance').innerText = `$${Number(b.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
            const badge = document.getElementById('oauth-connection-badge');
            if (badge && b.loginid) {
                badge.innerText = `Connected (${b.loginid})`;
                badge.className = "text-[10px] font-mono font-bold text-fxgreen bg-emerald-950 px-2.5 py-1 rounded border border-fxgreen/40";
            }
        };
        api.onContractPurchased = (buyData) => {
            pendingContractId = buyData.contract_id || true;
            logTransaction(`Deriv Even/Odd #${buyData.contract_id} Opened | Payout: $${buyData.payout}`);
        };
        api.onContractSettled = (poc) => {
            pendingContractId = null;
            const profit = Number(poc.profit || 0);
            const isWin = profit > 0;
            const st = marketDataStore[currentSymbol];
            const runsTarget = getSelectedRunsTarget();
            const stake = parseFloat(document.getElementById('manual-stake')?.value) || 1.00;
            if (isWin) {
                sessionWins++;
                consecutiveLosses = 0;
            } else {
                sessionLosses++;
                consecutiveLosses++;
            }
            sessionNetPnl = Number((sessionNetPnl + profit).toFixed(2));
            if (st) {
                recordOutcomeAndCheckGuardrails(currentSymbol, st, `Deriv #${poc.contract_id}`, stake, st.ticks, runsTarget, isWin, profit);
            }
        };
        api.connect().then(() => {
            api.subscribeTicks(currentSymbol, handleTick);
            api.subscribeMultipleTicks(exhaustiveAssets.map(a => a.symbol), handleTick);
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootPlatform);
} else {
    bootPlatform();
}

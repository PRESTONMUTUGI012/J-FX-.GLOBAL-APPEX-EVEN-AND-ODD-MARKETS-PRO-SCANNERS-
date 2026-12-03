class DerivAPIConnector {
    constructor(clientId = "34ZfveN7Be9dqW8mOCJAe") {
        this.clientId = clientId;
        this.publicAppId = "1089";
        this.ws = null;
        this.publicWs = null;
        this.backupPublicWs = null;
        this.isConnected = false;
        this.isAuthorized = false;
        this.liveWsReceiving = {};
        this.lastTickEpoch = 0;
        this.lastWsError = "";
        this.accessToken = localStorage.getItem("elhadart_oauth_token") || null;
        this.accounts = [];
        this.selectedAccountId = localStorage.getItem("elhadart_selected_acct") || null;
        this.subscribers = {};
        this.multiSubscribers = {};
        this.onBalanceUpdate = null;
        this.onAccountsLoaded = null;
        this.onContractPurchased = null;
        this.onContractSettled = null;
    }

    hasTrueDerivFeed(symbol = null) {
        const now = Date.now();
        if (symbol && this.liveWsReceiving[symbol] && (now - this.liveWsReceiving[symbol] < 25000)) {
            return true;
        }
        if (this.lastTickEpoch && (now - this.lastTickEpoch < 25000)) {
            return true;
        }
        return Object.values(this.liveWsReceiving).some(ts => (now - ts) < 25000);
    }

    getActivePublicSocket() {
        if (this.publicWs && this.publicWs.readyState === WebSocket.OPEN) return this.publicWs;
        if (this.backupPublicWs && this.backupPublicWs.readyState === WebSocket.OPEN) return this.backupPublicWs;
        return null;
    }

    sendToPublicSocket(payload) {
        const sock = this.getActivePublicSocket();
        if (!sock) return false;
        try {
            sock.send(JSON.stringify(payload));
            return true;
        } catch (e) {
            return false;
        }
    }

    requestSymbolFeed(symbol, includeHistory = true) {
        const payload = includeHistory
            ? { ticks_history: symbol, style: "ticks", count: 65, end: "latest", subscribe: 1 }
            : { ticks: symbol, subscribe: 1 };
        return this.sendToPublicSocket(payload);
    }

    generateCodeVerifier() {
        const array = new Uint8Array(32);
        window.crypto.getRandomValues(array);
        return btoa(String.fromCharCode(...array))
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    async generateCodeChallenge(verifier) {
        const encoder = new TextEncoder();
        const data = encoder.encode(verifier);
        const digest = await window.crypto.subtle.digest('SHA-256', data);
        return btoa(String.fromCharCode(...new Uint8Array(digest)))
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    getCleanRedirectUri() {
        return window.location.origin + window.location.pathname;
    }

    async startOAuthLogin(affiliateToken = "3A2CFHPG722B") {
        const verifier = this.generateCodeVerifier();
        const challenge = await this.generateCodeChallenge(verifier);
        sessionStorage.setItem("deriv_pkce_verifier", verifier);

        const redirectUri = this.getCleanRedirectUri();
        const authUrl = new URL("https://auth.deriv.com/oauth2/auth");
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("client_id", this.clientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("scope", "read trade");
        authUrl.searchParams.set("code_challenge", challenge);
        authUrl.searchParams.set("code_challenge_method", "S256");
        if (affiliateToken) {
            authUrl.searchParams.set("affiliate_token", affiliateToken);
        }
        window.location.href = authUrl.toString();
    }

    async handleOAuthCallback() {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");
        const verifier = sessionStorage.getItem("deriv_pkce_verifier");

        if (code && verifier) {
            const redirectUri = this.getCleanRedirectUri();
            try {
                const body = new URLSearchParams({
                    grant_type: "authorization_code",
                    client_id: this.clientId,
                    code: code,
                    redirect_uri: redirectUri,
                    code_verifier: verifier
                });

                const res = await fetch("https://auth.deriv.com/oauth2/token", {
                    method: "POST",
                    headers: { "Content-Type": "application/x-www-form-urlencoded" },
                    body: body.toString()
                });

                const tokenData = await res.json();
                if (tokenData.access_token) {
                    this.accessToken = tokenData.access_token;
                    localStorage.setItem("elhadart_oauth_token", this.accessToken);
                    sessionStorage.removeItem("deriv_pkce_verifier");
                    window.history.replaceState({}, document.title, window.location.pathname);
                }
            } catch (e) {
                this.lastWsError = "OAuth token exchange failed";
            }
        }

        if (this.accessToken) {
            await this.fetchUserAccounts();
        }
    }

    async fetchUserAccounts() {
        if (!this.accessToken) return [];
        try {
            const res = await fetch("https://api.derivws.com/trading/v1/options/accounts", {
                method: "GET",
                headers: { "Authorization": `Bearer ${this.accessToken}` }
            });
            if (res.status === 401) {
                this.accessToken = null;
                localStorage.removeItem("elhadart_oauth_token");
                return [];
            }
            const data = await res.json();
            const rawList = Array.isArray(data) ? data : (data.accounts || data.data || []);
            this.accounts = rawList.map(acc => {
                const id = acc.account_id || acc.id || acc.loginid || String(acc);
                const isVirtual = acc.account_type === "demo" || acc.is_virtual === true || String(id).startsWith("VRTC");
                return {
                    account: id,
                    currency: acc.currency || "USD",
                    balance: acc.balance ?? null,
                    isVirtual: isVirtual
                };
            });

            if (this.accounts.length > 0 && (!this.selectedAccountId || !this.accounts.some(a => a.account === this.selectedAccountId))) {
                const demo = this.accounts.find(a => a.isVirtual) || this.accounts[0];
                this.selectedAccountId = demo.account;
                localStorage.setItem("elhadart_selected_acct", this.selectedAccountId);
            }
            if (this.onAccountsLoaded) {
                this.onAccountsLoaded(this.accounts, this.selectedAccountId);
            }
            return this.accounts;
        } catch (e) {
            return [];
        }
    }

    async connectAuthenticatedWebSocket(accountId) {
        if (!this.accessToken || !accountId) return false;
        this.selectedAccountId = accountId;
        localStorage.setItem("elhadart_selected_acct", accountId);

        try {
            const res = await fetch(`https://api.derivws.com/trading/v1/options/accounts/${encodeURIComponent(accountId)}/otp`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${this.accessToken}`,
                    "Content-Type": "application/json"
                }
            });
            const otpData = await res.json();
            const otpWsUrl = otpData.url || otpData.websocket_url || otpData.ws_url || otpData.otp_url || (otpData.data && otpData.data.url);
            if (!otpWsUrl) return false;

            if (this.ws) {
                try { this.ws.close(); } catch (e) {}
            }

            this.ws = new WebSocket(otpWsUrl);
            this.ws.onopen = () => {
                this.isConnected = true;
                this.isAuthorized = true;
                this.ws.send(JSON.stringify({ balance: 1, subscribe: 1 }));
                if (this.onBalanceUpdate) {
                    const matched = this.accounts.find(a => a.account === accountId);
                    this.onBalanceUpdate({
                        balance: matched && matched.balance !== null ? matched.balance : 1000,
                        loginid: accountId
                    });
                }
            };

            this.ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.msg_type === 'balance' && data.balance && this.onBalanceUpdate) {
                        this.onBalanceUpdate({ balance: data.balance.balance, loginid: accountId });
                    } else if (data.msg_type === 'buy' && data.buy) {
                        if (this.onContractPurchased) this.onContractPurchased(data.buy);
                        if (data.buy.contract_id && this.ws.readyState === WebSocket.OPEN) {
                            this.ws.send(JSON.stringify({
                                proposal_open_contract: 1,
                                contract_id: data.buy.contract_id,
                                subscribe: 1
                            }));
                        }
                    } else if (data.msg_type === 'proposal_open_contract' && data.proposal_open_contract) {
                        const poc = data.proposal_open_contract;
                        if (poc.is_sold && this.onContractSettled) {
                            this.onContractSettled(poc);
                        }
                    }
                } catch (err) {}
            };

            this.ws.onclose = () => {
                this.isAuthorized = false;
            };
            return true;
        } catch (e) {
            return false;
        }
    }

    handlePublicMessage(event) {
        try {
            const data = JSON.parse(event.data);
            if (data.error && data.error.message) {
                this.lastWsError = data.error.message;
            }
            if (data.msg_type === 'tick' && data.tick) {
                const now = Date.now();
                this.liveWsReceiving[data.tick.symbol] = now;
                this.lastTickEpoch = now;
                this.lastWsError = "";
                this.processTick(data.tick);
            } else if (data.msg_type === 'history' && data.history && data.echo_req && data.echo_req.ticks_history) {
                const sym = data.echo_req.ticks_history;
                const prices = data.history.prices || [];
                const times = data.history.times || [];
                const pipSize = data.pip_size || 2;
                const now = Date.now();
                const startIdx = Math.max(0, prices.length - 55);
                for (let i = startIdx; i < prices.length; i++) {
                    this.liveWsReceiving[sym] = now;
                    this.lastTickEpoch = now;
                    this.processTick({
                        symbol: sym,
                        quote: Number(prices[i]),
                        epoch: times[i] || Math.floor(now / 1000),
                        pip_size: pipSize
                    });
                }
            }
        } catch (err) {}
    }

    subscribeQueuedSymbols(socket) {
        const syms = Object.keys(this.multiSubscribers);
        syms.forEach((sym, i) => {
            setTimeout(() => {
                if (socket && socket.readyState === WebSocket.OPEN) {
                    socket.send(JSON.stringify({
                        ticks_history: sym,
                        style: "ticks",
                        count: 65,
                        end: "latest",
                        subscribe: 1
                    }));
                }
            }, i * 35);
        });
    }

    openPrimaryPublicWs() {
        try {
            if (this.publicWs && (this.publicWs.readyState === WebSocket.OPEN || this.publicWs.readyState === WebSocket.CONNECTING)) {
                return;
            }
            this.publicWs = new WebSocket(`wss://ws.derivws.com/websockets/v3?app_id=${this.publicAppId}`);
            this.publicWs.onopen = () => {
                this.isConnected = true;
                this.lastWsError = "";
                this.subscribeQueuedSymbols(this.publicWs);
            };
            this.publicWs.onmessage = (ev) => this.handlePublicMessage(ev);
            this.publicWs.onerror = () => {
                this.lastWsError = "Primary WS error";
                this.openBackupPublicWs();
            };
            this.publicWs.onclose = () => {
                this.isConnected = Boolean(this.backupPublicWs && this.backupPublicWs.readyState === WebSocket.OPEN);
                if (!this.getActivePublicSocket()) {
                    this.openBackupPublicWs();
                }
                setTimeout(() => this.openPrimaryPublicWs(), 3000);
            };
        } catch (e) {
            this.lastWsError = "Primary WS blocked";
            this.openBackupPublicWs();
        }
    }

    openBackupPublicWs() {
        if (this.backupPublicWs && (this.backupPublicWs.readyState === WebSocket.OPEN || this.backupPublicWs.readyState === WebSocket.CONNECTING)) {
            return;
        }
        try {
            this.backupPublicWs = new WebSocket("wss://api.derivws.com/trading/v1/options/ws/public");
            this.backupPublicWs.onopen = () => {
                this.isConnected = true;
                this.lastWsError = "";
                this.subscribeQueuedSymbols(this.backupPublicWs);
            };
            this.backupPublicWs.onmessage = (ev) => this.handlePublicMessage(ev);
            this.backupPublicWs.onerror = () => {
                this.lastWsError = "Backup WS error";
            };
            this.backupPublicWs.onclose = () => {
                setTimeout(() => this.openBackupPublicWs(), 4000);
            };
        } catch (e) {
            this.lastWsError = "Backup WS blocked";
        }
    }

    async connect() {
        await this.handleOAuthCallback();

        if (this.accessToken && this.selectedAccountId) {
            await this.connectAuthenticatedWebSocket(this.selectedAccountId);
        }

        this.openPrimaryPublicWs();
        setTimeout(() => {
            if (!this.getActivePublicSocket()) {
                this.openBackupPublicWs();
            }
        }, 2000);

        return true;
    }

    async switchAccountMode(mode) {
        if (this.accounts.length === 0) return null;
        const target = mode === 'real'
            ? this.accounts.find(a => !a.isVirtual)
            : this.accounts.find(a => a.isVirtual);
        if (target) {
            await this.connectAuthenticatedWebSocket(target.account);
            return target;
        }
        return null;
    }

    buyEvenOdd({ symbol, contractType, stake, duration = 1, currency = "USD" }) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isAuthorized) return false;
        const parameters = {
            amount: Number(stake),
            basis: "stake",
            contract_type: contractType,
            currency: currency,
            duration: Number(duration),
            duration_unit: "t",
            symbol: symbol
        };
        this.ws.send(JSON.stringify({ buy: 1, price: Number(stake), parameters: parameters }));
        return true;
    }

    processTick(tick) {
        if (this.subscribers[tick.symbol]) this.subscribers[tick.symbol](tick);
        if (this.multiSubscribers[tick.symbol]) this.multiSubscribers[tick.symbol](tick);
    }

    subscribeTicks(symbol, cb) {
        this.subscribers[symbol] = cb;
        const sent = this.requestSymbolFeed(symbol, true);
        if (!sent) {
            this.openPrimaryPublicWs();
            setTimeout(() => this.requestSymbolFeed(symbol, true), 1200);
        }
    }

    subscribeMultipleTicks(arr, cb) {
        arr.forEach((sym, i) => {
            this.multiSubscribers[sym] = cb;
            setTimeout(() => {
                this.requestSymbolFeed(sym, true);
            }, i * 35);
        });
    }
}

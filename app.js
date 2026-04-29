// ============================================
//  CURRENCY CONVERTER — LIVE MARKET RATES
//  Auto-refreshes every 60s · Multiple API fallbacks
// ============================================

// ---------- API Sources (fallback chain) ----------
// Tries each API in order. If one fails, the next one kicks in.
const API_SOURCES = [
    {
        name: "Currency API (Latest)",
        buildUrl: (from) => `https://latest.currency-api.pages.dev/v1/currencies/${from}.json`,
        parseRate: (data, from, to) => data[from]?.[to]
    },
    {
        name: "CDN Currency API",
        buildUrl: (from) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${from}.json`,
        parseRate: (data, from, to) => data[from]?.[to]
    },
    {
        name: "ExchangeRate API",
        buildUrl: (from) => `https://open.er-api.com/v6/latest/${from.toUpperCase()}`,
        parseRate: (data, from, to) => data.rates?.[to.toUpperCase()]
    }
];

// ---------- DOM Elements ----------
const dropdowns = document.querySelectorAll(".dropdown select");
const btn = document.querySelector("#convert-btn");
const fromCurr = document.querySelector("#from-currency");
const toCurr = document.querySelector("#to-currency");
const msg = document.querySelector(".msg");
const msgText = document.querySelector(".msg-text");
const swapBtn = document.querySelector("#swap-btn");
const amountInput = document.querySelector("#amount-input");
const lastUpdatedEl = document.querySelector("#last-updated");
const rateSourceEl = document.querySelector("#rate-source");
const refreshBtn = document.querySelector("#refresh-btn");

// ---------- State ----------
let cachedRate = null;
let cachedFrom = null;
let cachedTo = null;
let lastFetchTime = null;
let autoRefreshInterval = null;

const AUTO_REFRESH_MS = 60_000; // 60 seconds

// ---------- Populate Dropdowns ----------
for (let select of dropdowns) {
    for (let currCode in countryList) {
        let newOption = document.createElement("option");
        newOption.innerText = currCode;
        newOption.value = currCode;

        if (select.name === "from" && currCode === "USD") {
            newOption.selected = true;
        }
        if (select.name === "to" && currCode === "INR") {
            newOption.selected = true;
        }

        select.append(newOption);
    }

    // When a currency changes → update flag + fetch new rate
    select.addEventListener("change", (evt) => {
        updateFlag(evt.target);
        fetchRateAndConvert();
    });
}

// ---------- Swap Currencies ----------
swapBtn.addEventListener("click", () => {
    const tempVal = fromCurr.value;
    fromCurr.value = toCurr.value;
    toCurr.value = tempVal;

    updateFlag(fromCurr);
    updateFlag(toCurr);

    // Instant swap using inverted cached rate
    if (cachedRate) {
        cachedRate = 1 / cachedRate;
        cachedFrom = fromCurr.value;
        cachedTo = toCurr.value;
        convertWithCachedRate();
    } else {
        fetchRateAndConvert();
    }
});

// ---------- Fetch Rate With Fallback ----------
// Tries each API source in order. Returns { rate, sourceName } or throws.
const fetchRateFromAPIs = async (from, to) => {
    for (const source of API_SOURCES) {
        try {
            const url = source.buildUrl(from.toLowerCase());
            const response = await fetch(url, { signal: AbortSignal.timeout(8000) });

            if (!response.ok) continue;

            const data = await response.json();
            const rate = source.parseRate(data, from.toLowerCase(), to.toLowerCase());

            if (rate && rate > 0) {
                return { rate, sourceName: source.name };
            }
        } catch (err) {
            console.warn(`[${source.name}] failed:`, err.message);
            continue;
        }
    }
    throw new Error("All API sources failed");
};

// ---------- Fetch Rate & Convert ----------
const fetchRateAndConvert = async () => {
    let amtVal = parseFloat(amountInput.value);

    if (isNaN(amtVal) || amtVal < 0.01) {
        amtVal = 1;
        amountInput.value = "1";
    }

    // Show loading state
    btn.classList.add("loading");
    refreshBtn.classList.add("spinning");
    msg.classList.remove("error");

    try {
        const { rate, sourceName } = await fetchRateFromAPIs(fromCurr.value, toCurr.value);

        // Cache rate
        cachedRate = rate;
        cachedFrom = fromCurr.value;
        cachedTo = toCurr.value;
        lastFetchTime = new Date();

        // Update status indicators
        updateTimestamp();
        rateSourceEl.innerText = "Live Market Rate";
        rateSourceEl.title = `Source: ${sourceName}`;

        displayConversion(amtVal, rate);

    } catch (error) {
        console.error("Conversion error:", error);
        cachedRate = null;
        msg.classList.add("error");
        msgText.innerText = "⚠ Unable to fetch rate. Check your connection.";
        if (lastUpdatedEl) lastUpdatedEl.innerText = "Offline";
    } finally {
        btn.classList.remove("loading");
        refreshBtn.classList.remove("spinning");
    }
};

// ---------- Convert With Cached Rate ----------
const convertWithCachedRate = () => {
    let amtVal = parseFloat(amountInput.value);

    if (isNaN(amtVal) || amtVal < 0) {
        msgText.innerText = `0 ${cachedFrom} = 0.00 ${cachedTo}`;
        return;
    }

    if (cachedFrom !== fromCurr.value || cachedTo !== toCurr.value) {
        fetchRateAndConvert();
        return;
    }

    displayConversion(amtVal, cachedRate);
};

// ---------- Display Conversion ----------
const displayConversion = (amtVal, rate) => {
    let finalAmount = (amtVal * rate).toFixed(2);

    const formattedAmount = parseFloat(amtVal).toLocaleString("en-US", {
        minimumFractionDigits: amtVal % 1 !== 0 ? 2 : 0,
        maximumFractionDigits: 2
    });
    const formattedResult = parseFloat(finalAmount).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    msgText.innerText = `${formattedAmount} ${fromCurr.value} = ${formattedResult} ${toCurr.value}`;

    // Subtle animation
    msg.style.transform = "scale(0.97)";
    msg.style.opacity = "0.7";
    setTimeout(() => {
        msg.style.transform = "scale(1)";
        msg.style.opacity = "1";
    }, 150);
};

// ---------- Update Timestamp ----------
const updateTimestamp = () => {
    if (!lastFetchTime || !lastUpdatedEl) return;

    const now = new Date();
    const diffSec = Math.floor((now - lastFetchTime) / 1000);

    if (diffSec < 5) {
        lastUpdatedEl.innerText = "Just now";
    } else if (diffSec < 60) {
        lastUpdatedEl.innerText = `${diffSec}s ago`;
    } else {
        const mins = Math.floor(diffSec / 60);
        lastUpdatedEl.innerText = `${mins}m ago`;
    }
};

// Update the "X seconds ago" text every 5 seconds
setInterval(updateTimestamp, 5000);

// ---------- Update Country Flag ----------
const updateFlag = (element) => {
    let currCode = element.value;
    let countryCode = countryList[currCode];
    if (!countryCode) return;

    let newSrc = `https://flagsapi.com/${countryCode}/flat/64.png`;

    let container = element.closest(".select-container");
    if (container) {
        let img = container.querySelector("img");
        if (img) {
            img.src = newSrc;
            img.style.transform = "scale(0.8)";
            setTimeout(() => {
                img.style.transform = "scale(1)";
            }, 200);
        }
    }
};

// ---------- Live Typing → Instant Recalculation ----------
let debounceTimer = null;

amountInput.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        if (cachedRate) {
            convertWithCachedRate();
        } else {
            fetchRateAndConvert();
        }
    }, 150);
});

// ---------- Manual Refresh Button ----------
refreshBtn.addEventListener("click", () => {
    fetchRateAndConvert();
});

// ---------- Form Submit ----------
btn.addEventListener("click", (evt) => {
    evt.preventDefault();
    fetchRateAndConvert();
});

// ---------- Enter Key ----------
amountInput.addEventListener("keydown", (evt) => {
    if (evt.key === "Enter") {
        evt.preventDefault();
        fetchRateAndConvert();
    }
});

// ---------- Auto-Refresh Every 60s ----------
const startAutoRefresh = () => {
    if (autoRefreshInterval) clearInterval(autoRefreshInterval);
    autoRefreshInterval = setInterval(() => {
        console.log("[Auto-Refresh] Fetching latest rates...");
        fetchRateAndConvert();
    }, AUTO_REFRESH_MS);
};

// ---------- Boot ----------
window.addEventListener("load", () => {
    fetchRateAndConvert();
    startAutoRefresh();
});

// Pause auto-refresh when tab is hidden, resume when visible
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        clearInterval(autoRefreshInterval);
    } else {
        // Fetch immediately when user comes back
        fetchRateAndConvert();
        startAutoRefresh();
    }
});

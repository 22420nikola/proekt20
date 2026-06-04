// Application State
let livePrices = {};
let userHoldings = {};
let cashBalance = 100000;
let allocationChartInstance = null;

// DOM Elements
const totalValueEl = document.getElementById('total-value');
const totalPnlEl = document.getElementById('total-pnl');
const totalPnlPercentEl = document.getElementById('total-pnl-percent');
const pnlContainer = document.getElementById('pnl-container');
const pnlIcon = document.getElementById('pnl-icon');
const cashBalanceEl = document.getElementById('cash-balance');
const assetsValueEl = document.getElementById('assets-value');

const marketTbody = document.getElementById('market-tbody');
const holdingsTbody = document.getElementById('holdings-tbody');
const transactionsTbody = document.getElementById('transactions-tbody');

const tradeForm = document.getElementById('trade-form');
const tradeSymbolSelect = document.getElementById('trade-symbol');
const tradeAmountInput = document.getElementById('trade-amount');
const estimatedTotalEl = document.getElementById('estimated-total');
const holdingInfoEl = document.getElementById('holding-info');
const alertBox = document.getElementById('alert-box');

const emptyChartMsg = document.getElementById('empty-chart-msg');

// Get selected operation type (BUY or SELL)
function getSelectedTradeType() {
    return document.querySelector('input[name="trade-type"]:checked').value;
}

// Format numbers as currency
function formatCurrency(num) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(num).replace('$', '$');
}

// Format numbers with commas
function formatNumber(num, decimals = 2) {
    return Number(num).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

// Show alert message
function showAlert(message, type = 'success') {
    alertBox.textContent = message;
    alertBox.className = `alert alert-${type === 'success' ? 'success' : 'danger'}`;
    alertBox.classList.remove('hidden');
    
    // Auto hide after 5 seconds
    setTimeout(() => {
        alertBox.classList.add('hidden');
    }, 5000);
}

// Fetch current market prices
async function fetchPrices() {
    try {
        const response = await fetch('/api/prices');
        if (!response.ok) throw new Error('Failed to fetch prices');
        const prices = await response.json();
        
        // Cache prices
        prices.forEach(coin => {
            livePrices[coin.symbol] = coin;
        });

        renderMarketTable(prices);
        updateEstimatedTotal();
    } catch (err) {
        console.error('Error fetching prices:', err);
    }
}

// Fetch user portfolio metrics
async function fetchPortfolio() {
    try {
        const response = await fetch('/api/portfolio');
        if (!response.ok) throw new Error('Failed to fetch portfolio data');
        const data = await response.json();

        // Update state
        cashBalance = data.balance.cash;
        
        // Update holdings cache
        userHoldings = {};
        data.assets.forEach(asset => {
            userHoldings[asset.symbol] = asset.quantity;
        });

        // Render summary values
        totalValueEl.textContent = formatNumber(data.balance.totalValue);
        cashBalanceEl.textContent = formatCurrency(data.balance.cash);
        assetsValueEl.textContent = formatCurrency(data.balance.holdingsValue);

        // Render P&L indicators
        const pnl = data.balance.pnl;
        const pnlPercent = data.balance.pnlPercent;
        
        totalPnlEl.textContent = `${pnl >= 0 ? '+' : ''}${formatCurrency(pnl)}`;
        totalPnlPercentEl.textContent = `(${pnl >= 0 ? '+' : ''}${formatNumber(pnlPercent)}%)`;
        
        if (pnl >= 0) {
            pnlContainer.className = 'pnl-badge positive';
            pnlIcon.className = 'fa-solid fa-caret-up';
        } else {
            pnlContainer.className = 'pnl-badge negative';
            pnlIcon.className = 'fa-solid fa-caret-down';
        }

        renderHoldingsTable(data.assets);
        renderAllocationChart(data.assets);
        updateHoldingInfo();
    } catch (err) {
        console.error('Error fetching portfolio:', err);
    }
}

// Fetch transaction log
async function fetchTransactions() {
    try {
        const response = await fetch('/api/transactions');
        if (!response.ok) throw new Error('Failed to fetch transactions');
        const transactions = await response.json();
        renderTransactionsTable(transactions);
    } catch (err) {
        console.error('Error fetching transactions:', err);
    }
}

// Render market prices table
function renderMarketTable(prices) {
    if (!prices || prices.length === 0) return;
    
    marketTbody.innerHTML = '';
    prices.forEach(coin => {
        const tr = document.createElement('tr');
        const changeClass = coin.change24h >= 0 ? 'val-up' : 'val-down';
        const changeSign = coin.change24h >= 0 ? '+' : '';
        
        tr.innerHTML = `
            <td>
                <div class="coin-info">
                    <span class="coin-icon">${coin.symbol.substring(0,2)}</span>
                    <span class="coin-name">${coin.name}</span>
                </div>
            </td>
            <td><span class="coin-symbol">${coin.symbol}</span></td>
            <td class="text-right font-semibold">$${formatNumber(coin.price, coin.symbol === 'ADA' || coin.symbol === 'XRP' ? 4 : 2)}</td>
            <td class="text-right ${changeClass}">${changeSign}${coin.change24h.toFixed(2)}%</td>
            <td class="text-center">
                <button class="action-btn" onclick="populateTradeForm('${coin.symbol}')">Търгувай</button>
            </td>
        `;
        marketTbody.appendChild(tr);
    });
}

// Render holdings table
function renderHoldingsTable(assets) {
    holdingsTbody.innerHTML = '';
    
    if (!assets || assets.length === 0) {
        holdingsTbody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table-cell">Все още нямате активи в портфолиото.</td>
            </tr>
        `;
        return;
    }

    assets.forEach(asset => {
        const tr = document.createElement('tr');
        const pnlClass = asset.pnl >= 0 ? 'val-up' : 'val-down';
        const pnlSign = asset.pnl >= 0 ? '+' : '';
        
        tr.innerHTML = `
            <td>
                <div class="coin-info">
                    <span class="coin-icon" style="border-color: var(--neon-purple);">${asset.symbol.substring(0,2)}</span>
                    <span class="coin-name">${asset.name}</span>
                    <span class="coin-symbol">${asset.symbol}</span>
                </div>
            </td>
            <td>${formatNumber(asset.quantity, 4)}</td>
            <td class="text-right">$${formatNumber(asset.avgBuyPrice, 2)}</td>
            <td class="text-right">$${formatNumber(asset.totalCost, 2)}</td>
            <td class="text-right">$${formatNumber(asset.currentPrice, asset.symbol === 'ADA' || asset.symbol === 'XRP' ? 4 : 2)}</td>
            <td class="text-right font-semibold">$${formatNumber(asset.currentValue, 2)}</td>
            <td class="text-right ${pnlClass}">${pnlSign}$${formatNumber(asset.pnl, 2)} (${pnlSign}${asset.pnlPercent.toFixed(2)}%)</td>
        `;
        holdingsTbody.appendChild(tr);
    });
}

// Render transaction logs table
function renderTransactionsTable(transactions) {
    transactionsTbody.innerHTML = '';
    
    if (!transactions || transactions.length === 0) {
        transactionsTbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-table-cell">Няма регистрирани транзакции.</td>
            </tr>
        `;
        return;
    }

    transactions.forEach(tx => {
        const tr = document.createElement('tr');
        const date = new Date(tx.timestamp).toLocaleString('bg-BG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            day: '2-digit',
            month: '2-digit'
        });
        
        const badgeClass = tx.type === 'BUY' ? 'buy' : 'sell';
        const badgeLabel = tx.type === 'BUY' ? 'КУПУВА' : 'ПРОДАВА';
        const total = parseFloat(tx.amount) * parseFloat(tx.price);

        tr.innerHTML = `
            <td>${date}</td>
            <td><span class="tx-badge ${badgeClass}">${badgeLabel}</span></td>
            <td><strong>${tx.symbol}</strong></td>
            <td class="text-right">${formatNumber(tx.amount, 4)}</td>
            <td class="text-right">$${formatNumber(tx.price, 2)}</td>
            <td class="text-right font-semibold">$${formatNumber(total, 2)}</td>
        `;
        transactionsTbody.appendChild(tr);
    });
}

// Populate crypto symbol from click in table
window.populateTradeForm = function(symbol) {
    tradeSymbolSelect.value = symbol;
    tradeAmountInput.focus();
    updateHoldingInfo();
    updateEstimatedTotal();
};

// Update Estimated Total in Form
function updateEstimatedTotal() {
    const symbol = tradeSymbolSelect.value;
    const amount = parseFloat(tradeAmountInput.value);
    
    if (!symbol || isNaN(amount) || amount <= 0 || !livePrices[symbol]) {
        estimatedTotalEl.textContent = '$0.00';
        return;
    }
    
    const price = livePrices[symbol].price;
    estimatedTotalEl.textContent = formatCurrency(amount * price);
}

// Update helper text about current asset holdings
function updateHoldingInfo() {
    const symbol = tradeSymbolSelect.value;
    const type = getSelectedTradeType();
    
    if (!symbol) {
        holdingInfoEl.textContent = '';
        return;
    }
    
    const owned = userHoldings[symbol] || 0;
    
    if (type === 'BUY') {
        holdingInfoEl.textContent = `Разполагаемо салдо: ${formatCurrency(cashBalance)} (Собствени: ${formatNumber(owned, 4)} ${symbol})`;
    } else {
        holdingInfoEl.textContent = `Налични за продажба: ${formatNumber(owned, 4)} ${symbol}`;
    }
}

// Render Chart.js allocation distribution
function renderAllocationChart(assets) {
    const activeAssets = assets.filter(a => a.quantity > 0);
    
    if (activeAssets.length === 0) {
        emptyChartMsg.classList.remove('hidden');
        if (allocationChartInstance) {
            allocationChartInstance.destroy();
            allocationChartInstance = null;
        }
        return;
    }
    
    emptyChartMsg.classList.add('hidden');
    
    const labels = activeAssets.map(a => a.symbol);
    const data = activeAssets.map(a => a.currentValue);
    
    const colors = [
        '#9d4edd', // purple
        '#00b4d8', // blue
        '#00e676', // green
        '#ff1744', // red
        '#ff9100', // orange
        '#ffd60a'  // yellow
    ];
    
    const ctx = document.getElementById('allocationChart').getContext('2d');
    
    if (allocationChartInstance) {
        allocationChartInstance.data.labels = labels;
        allocationChartInstance.data.datasets[0].data = data;
        allocationChartInstance.update();
    } else {
        allocationChartInstance = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors.slice(0, labels.length),
                    borderWidth: 0,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'right',
                        labels: {
                            color: '#f5f4f8',
                            font: {
                                family: 'Plus Jakarta Sans',
                                size: 12
                            },
                            padding: 15
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const val = context.raw;
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const percentage = ((val / total) * 100).toFixed(1);
                                return ` ${context.label}: $${formatNumber(val)} (${percentage}%)`;
                            }
                        }
                    }
                },
                cutout: '65%'
            }
        });
    }
}

// Event Listeners

// Trigger calculation when amount or symbol changes
tradeAmountInput.addEventListener('input', updateEstimatedTotal);
tradeSymbolSelect.addEventListener('change', () => {
    updateHoldingInfo();
    updateEstimatedTotal();
});

// Toggle BUY/SELL radio labels and update helper label
document.querySelectorAll('input[name="trade-type"]').forEach(radio => {
    radio.addEventListener('change', () => {
        updateHoldingInfo();
        updateEstimatedTotal();
    });
});

// Form Submission
tradeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const symbol = tradeSymbolSelect.value;
    const amount = parseFloat(tradeAmountInput.value);
    const type = getSelectedTradeType();
    
    if (!symbol || isNaN(amount) || amount <= 0) {
        showAlert('Моля, попълнете всички полета с валидни данни.', 'danger');
        return;
    }

    try {
        const response = await fetch('/api/transactions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ symbol, amount, type })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Проблем при изпращане на транзакцията.');
        }

        // Show Success
        const successMsg = type === 'BUY' 
            ? `Успешно закупихте ${formatNumber(amount, 4)} ${symbol}!`
            : `Успешно продадохте ${formatNumber(amount, 4)} ${symbol}!`;
        
        showAlert(successMsg, 'success');
        
        // Reset form input
        tradeAmountInput.value = '';
        estimatedTotalEl.textContent = '$0.00';
        
        // Refresh states
        await fetchPortfolio();
        await fetchTransactions();

    } catch (err) {
        showAlert(err.message, 'danger');
    }
});

// Initialization
async function initApp() {
    await fetchPrices();
    await fetchPortfolio();
    await fetchTransactions();
    
    // Auto-update prices every 3 seconds
    setInterval(fetchPrices, 3000);
    // Auto-update portfolio metrics every 6 seconds to capture price changes
    setInterval(fetchPortfolio, 6000);
}

// Start
document.addEventListener('DOMContentLoaded', initApp);

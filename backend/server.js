const express = require('express');
const cors = require('cors');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Simulated market prices initialized with baseline prices
const marketCoins = {
  BTC: { name: 'Bitcoin', price: 67250.00, change24h: 1.42 },
  ETH: { name: 'Ethereum', price: 3480.00, change24h: -0.65 },
  SOL: { name: 'Solana', price: 148.50, change24h: 5.12 },
  ADA: { name: 'Cardano', price: 0.46, change24h: -1.20 },
  DOT: { name: 'Polkadot', price: 6.15, change24h: 0.85 },
  XRP: { name: 'Ripple', price: 0.49, change24h: 2.34 }
};

// Periodically fluctuate prices slightly to simulate live market activity
setInterval(() => {
  for (const symbol in marketCoins) {
    const coin = marketCoins[symbol];
    // Fluctuate price by up to +/- 0.8%
    const percentChange = (Math.random() * 1.6 - 0.8) / 100;
    coin.price = parseFloat((coin.price * (1 + percentChange)).toFixed(symbol === 'ADA' || symbol === 'XRP' ? 4 : 2));
    
    // Adjust 24h change dynamically
    coin.change24h = parseFloat((coin.change24h + percentChange * 100).toFixed(2));
    // Keep change24h within reasonable bounds (-15% to +15%)
    if (coin.change24h > 15) coin.change24h = 15;
    if (coin.change24h < -15) coin.change24h = -15;
  }
}, 3000);

// API Routes

// 1. Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', database: 'connected', timestamp: new Date() });
});

// 2. Get list of current simulated prices
app.get('/api/prices', (req, res) => {
  const pricesList = Object.keys(marketCoins).map(symbol => ({
    symbol,
    name: marketCoins[symbol].name,
    price: marketCoins[symbol].price,
    change24h: marketCoins[symbol].change24h
  }));
  res.json(pricesList);
});

// 3. Get transactions log
app.get('/api/transactions', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM transactions ORDER BY timestamp DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching transactions:', err.message);
    res.status(500).json({ error: 'Database error fetching transactions' });
  }
});

// Helper: Calculate holdings and cash
async function calculatePortfolioDetails() {
  const INITIAL_CASH = 100000.00;
  let cash = INITIAL_CASH;
  const holdings = {}; // key: symbol, value: { quantity, totalCost }

  const result = await db.query('SELECT * FROM transactions ORDER BY timestamp ASC');
  const transactions = result.rows;

  for (const tx of transactions) {
    const amount = parseFloat(tx.amount);
    const price = parseFloat(tx.price);
    const cost = amount * price;

    if (!holdings[tx.symbol]) {
      holdings[tx.symbol] = { quantity: 0, totalCost: 0 };
    }

    if (tx.type === 'BUY') {
      cash -= cost;
      holdings[tx.symbol].quantity += amount;
      holdings[tx.symbol].totalCost += cost;
    } else if (tx.type === 'SELL') {
      cash += cost;
      holdings[tx.symbol].quantity -= amount;
      // Reduce total cost proportionally for average buy price calculation
      if (holdings[tx.symbol].quantity <= 0) {
        holdings[tx.symbol].totalCost = 0;
        holdings[tx.symbol].quantity = 0;
      } else {
        const avgBuyPrice = holdings[tx.symbol].totalCost / (holdings[tx.symbol].quantity + amount);
        holdings[tx.symbol].totalCost = holdings[tx.symbol].quantity * avgBuyPrice;
      }
    }
  }

  return { cash, holdings };
}

// 4. Submit a new Buy/Sell transaction
app.post('/api/transactions', async (req, res) => {
  const { symbol, amount, type } = req.body;

  // Validation
  if (!symbol || !amount || !type) {
    return res.status(400).json({ error: 'Missing symbol, amount, or type' });
  }

  const numAmount = parseFloat(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    return res.status(400).json({ error: 'Amount must be a positive number' });
  }

  const upperType = type.toUpperCase();
  if (upperType !== 'BUY' && upperType !== 'SELL') {
    return res.status(400).json({ error: 'Type must be either BUY or SELL' });
  }

  const coin = marketCoins[symbol.toUpperCase()];
  if (!coin) {
    return res.status(404).json({ error: `Cryptocurrency ${symbol} is not supported` });
  }

  const currentPrice = coin.price;
  const totalCost = numAmount * currentPrice;

  try {
    const { cash, holdings } = await calculatePortfolioDetails();
    const symbolHoldings = holdings[symbol] ? holdings[symbol].quantity : 0;

    if (upperType === 'BUY') {
      if (totalCost > cash) {
        return res.status(400).json({ 
          error: `Insufficient cash balance. Required: $${totalCost.toFixed(2)}, Available: $${cash.toFixed(2)}` 
        });
      }
    } else if (upperType === 'SELL') {
      if (numAmount > symbolHoldings) {
        return res.status(400).json({ 
          error: `Insufficient holdings. Trying to sell: ${numAmount} ${symbol}, Owned: ${symbolHoldings} ${symbol}` 
        });
      }
    }

    // Insert into DB
    const insertQuery = `
      INSERT INTO transactions (symbol, amount, price, type) 
      VALUES ($1, $2, $3, $4) 
      RETURNING *
    `;
    const result = await db.query(insertQuery, [symbol.toUpperCase(), numAmount, currentPrice, upperType]);
    res.status(201).json(result.rows[0]);

  } catch (err) {
    console.error('Error adding transaction:', err.message);
    res.status(500).json({ error: 'Database error processing transaction' });
  }
});

// 5. Get portfolio metrics
app.get('/api/portfolio', async (req, res) => {
  try {
    const { cash, holdings } = await calculatePortfolioDetails();
    let holdingsValue = 0;
    const assets = [];

    for (const symbol in holdings) {
      const quantity = holdings[symbol].quantity;
      if (quantity > 0) {
        const coin = marketCoins[symbol];
        const currentPrice = coin ? coin.price : 0;
        const totalCost = holdings[symbol].totalCost;
        const avgBuyPrice = totalCost / quantity;
        const currentValue = quantity * currentPrice;
        const pnl = currentValue - totalCost;
        const pnlPercent = totalCost > 0 ? (pnl / totalCost) * 100 : 0;

        holdingsValue += currentValue;
        assets.push({
          symbol,
          name: coin ? coin.name : symbol,
          quantity,
          avgBuyPrice: parseFloat(avgBuyPrice.toFixed(4)),
          totalCost: parseFloat(totalCost.toFixed(2)),
          currentPrice,
          currentValue: parseFloat(currentValue.toFixed(2)),
          pnl: parseFloat(pnl.toFixed(2)),
          pnlPercent: parseFloat(pnlPercent.toFixed(2))
        });
      }
    }

    const totalValue = cash + holdingsValue;
    const initialCapital = 100000.00;
    const totalPnl = totalValue - initialCapital;
    const totalPnlPercent = (totalPnl / initialCapital) * 100;

    // Generate mock historical timeline data for line charts (7 points ending with current total value)
    const historyData = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      const formattedDate = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      
      // Calculate a mock portfolio value for past days based on starting point ($100k) towards current value
      let val = initialCapital;
      if (i > 0) {
        const progress = (7 - i) / 7;
        const diff = totalValue - initialCapital;
        // Add some noise to make the chart look nice
        const noise = (Math.random() * 4000 - 2000);
        val = initialCapital + diff * progress + noise;
        // Make sure it doesn't go below $90,000 for visuals
        if (val < 90000) val = 90000;
      } else {
        val = totalValue; // ensure the last point is exact
      }

      historyData.push({
        date: formattedDate,
        value: parseFloat(val.toFixed(2))
      });
    }

    res.json({
      balance: {
        cash: parseFloat(cash.toFixed(2)),
        holdingsValue: parseFloat(holdingsValue.toFixed(2)),
        totalValue: parseFloat(totalValue.toFixed(2)),
        pnl: parseFloat(totalPnl.toFixed(2)),
        pnlPercent: parseFloat(totalPnlPercent.toFixed(2)),
      },
      assets,
      history: historyData
    });

  } catch (err) {
    console.error('Error getting portfolio details:', err.message);
    res.status(500).json({ error: 'Database error fetching portfolio metrics' });
  }
});

// Initialize database and start Server
db.initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`Backend server is running on port ${PORT}`);
  });
});

const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'cryptowatch_db',
  port: parseInt(process.env.DB_PORT || '5432'),
});

// Sleep helper
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Connection and migration function
async function initDb() {
  let retries = 5;
  while (retries > 0) {
    try {
      console.log('Attempting to connect to PostgreSQL database...');
      // Test connection
      await pool.query('SELECT NOW()');
      console.log('Successfully connected to PostgreSQL.');
      break;
    } catch (err) {
      console.error(`Database connection failed. Retries remaining: ${retries - 1}. Error:`, err.message);
      retries -= 1;
      if (retries === 0) {
        console.error('Could not connect to database after multiple retries. Exiting.');
        process.exit(1);
      }
      await sleep(3000);
    }
  }

  // Create transactions table if not exists
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      symbol VARCHAR(10) NOT NULL,
      amount NUMERIC(16, 8) NOT NULL,
      price NUMERIC(16, 2) NOT NULL,
      type VARCHAR(10) NOT NULL CHECK (type IN ('BUY', 'SELL')),
      timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  try {
    await pool.query(createTableQuery);
    console.log('Database tables verified/created successfully.');
  } catch (err) {
    console.error('Error migrating database tables:', err.message);
    process.exit(1);
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  initDb,
};

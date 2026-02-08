/**
 * Example: x402-sui Server
 * API that requires Sui payment for access
 */

import express from 'express';
import { paymentMiddleware, getPayment, suiToMist, SUI_COIN_TYPE } from '../src';

const app = express();

// Your receiving wallet address
const payTo = process.env.SUI_ADDRESS || '0x0000000000000000000000000000000000000000000000000000000000000000';

// Protected endpoint requiring 0.01 SUI payment
app.get(
  '/weather',
  paymentMiddleware({
    amount: suiToMist(0.01),
    asset: SUI_COIN_TYPE,
    payTo,
    network: 'sui:testnet',
    facilitatorUrl: process.env.FACILITATOR_URL || 'http://localhost:8085',
    description: 'Get current weather data',
    mimeType: 'application/json',
  }),
  (req, res) => {
    const payment = getPayment(req);
    res.json({
      report: { weather: 'sunny', temperature: 70 },
      paidBy: payment?.payer,
      txDigest: payment?.transaction,
    });
  }
);

// Health check (free)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(4021, () => {
  console.log('x402-sui server listening at http://localhost:4021');
});

/**
 * Example: x402-sui Client
 * Automatically pays for API access on Sui
 */

import axios from 'axios';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import {
  wrapAxiosWithPayment,
  keypairToAccount,
  getPaymentResponseFromHeaders,
} from '../src';

async function main() {
  // Create keypair from private key (Bech32 format: suiprivkey1q...)
  const keypair = Ed25519Keypair.fromSecretKey(process.env.SUI_PRIVATE_KEY!);
  const account = keypairToAccount(keypair, 'testnet');

  console.log(`Using account: ${account.address}`);
  console.log(`Network: ${account.network}`);

  // Create axios instance with automatic payment handling
  const api = wrapAxiosWithPayment(
    axios.create({ baseURL: 'http://localhost:4021' }),
    keypair,
    account
  );

  // Make request — 402 handling is automatic
  const response = await api.get('/weather');
  console.log('Response:', response.data);

  // Check payment receipt from response headers
  const paymentResponse = getPaymentResponseFromHeaders(response);
  if (paymentResponse) {
    console.log('Payment settled:', {
      txDigest: paymentResponse.transaction,
      payer: paymentResponse.payer,
      network: paymentResponse.network,
    });
  }
}

main().catch(console.error);

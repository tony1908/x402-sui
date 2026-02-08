/**
 * x402-sui - Axios Payment Interceptor
 * Automatic x402 payment handling for axios instances
 */

import { AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { Transaction } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { SuiClient, getFullnodeUrl } from '@mysten/sui/client';
import { toBase64 } from '@mysten/sui/utils';
import {
  SuiAccount,
  NetworkType,
  PaymentRequiredV2,
  PaymentPayloadV2,
  PaymentRequirementsV2,
  SettlementResponseV2,
  X402_HEADERS,
} from './types';
import { networkFromCAIP2, isNativeSui, normalizeAsset } from './utils';

/**
 * Create a SuiAccount from an Ed25519Keypair
 */
export function keypairToAccount(
  keypair: Ed25519Keypair,
  network: NetworkType = 'testnet'
): SuiAccount {
  return {
    address: keypair.toSuiAddress(),
    network,
  };
}

// ===== Header Encoding/Decoding =====

/**
 * Decode the payment-response header from base64 JSON
 */
export function decodePaymentResponse(header: string | null | undefined): SettlementResponseV2 | null {
  if (!header) return null;
  try {
    return JSON.parse(Buffer.from(header, 'base64').toString('utf-8'));
  } catch {
    return null;
  }
}

/**
 * Decode the payment-required header from base64 JSON
 */
export function decodePaymentRequired(header: string | null | undefined): PaymentRequiredV2 | null {
  if (!header) return null;
  try {
    return JSON.parse(Buffer.from(header, 'base64').toString('utf-8'));
  } catch {
    return null;
  }
}

/**
 * Encode a payment payload to base64 JSON for the payment-signature header
 */
export function encodePaymentPayload(payload: PaymentPayloadV2): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64');
}

// ===== Transaction Building & Signing =====

/**
 * Get a SuiClient for the given network
 */
function getClient(network: NetworkType): SuiClient {
  return new SuiClient({ url: getFullnodeUrl(network) });
}

/**
 * Sign a payment transaction based on x402 v2 payment requirements.
 * Builds and signs the transaction but does NOT execute it.
 * Returns base64-encoded tx bytes and signature for the facilitator to broadcast.
 */
async function signPayment(
  paymentRequirements: PaymentRequirementsV2,
  keypair: Ed25519Keypair,
  network: NetworkType
): Promise<{ transaction: string; signature: string }> {
  const client = getClient(network);
  const sender = keypair.toSuiAddress();
  const amount = BigInt(paymentRequirements.amount);
  const recipient = paymentRequirements.payTo;
  const asset = normalizeAsset(paymentRequirements.asset, network);

  console.log('[x402] Signing payment:', {
    sender,
    recipient,
    amount: amount.toString(),
    asset,
    network,
  });

  const tx = new Transaction();
  tx.setSender(sender);

  if (isNativeSui(asset)) {
    // SUI native transfer: split from gas coin
    console.log('[x402] Building SUI native transfer');
    const [coin] = tx.splitCoins(tx.gas, [amount]);
    tx.transferObjects([coin], recipient);
  } else {
    // Coin<T> transfer: fetch user's coins, merge if needed, split exact amount, transfer
    console.log(`[x402] Fetching ${asset} coins for ${sender}`);
    const { data: coins } = await client.getCoins({
      owner: sender,
      coinType: asset,
    });

    if (coins.length === 0) {
      throw new Error(`No coins of type ${asset} found for ${sender}`);
    }

    console.log(`[x402] Found ${coins.length} coin object(s), merging and splitting`);
    const primaryCoinId = coins[0].coinObjectId;

    if (coins.length > 1) {
      tx.mergeCoins(
        tx.object(primaryCoinId),
        coins.slice(1).map((c) => tx.object(c.coinObjectId))
      );
    }

    const [splitCoin] = tx.splitCoins(tx.object(primaryCoinId), [amount]);
    tx.transferObjects([splitCoin], recipient);
  }

  // Build transaction bytes (resolves gas, object versions via RPC)
  console.log('[x402] Building transaction bytes...');
  const bytes = await tx.build({ client });

  // Sign without executing
  console.log('[x402] Signing transaction (not broadcasting)...');
  const { signature } = await keypair.signTransaction(bytes);

  return {
    transaction: toBase64(bytes),
    signature,
  };
}

// ===== Validation =====

/**
 * Validate that a response body is a valid x402 v2 payment request
 */
function isValidPaymentRequest(data: unknown): data is PaymentRequiredV2 {
  if (!data || typeof data !== 'object') return false;
  const request = data as Record<string, unknown>;
  return (
    request.x402Version === 2 &&
    typeof request.resource === 'object' &&
    Array.isArray(request.accepts) &&
    request.accepts.length > 0
  );
}

/**
 * Select a compatible Sui payment option from the accepts array
 */
function selectPaymentOption(
  accepts: PaymentRequirementsV2[],
  account: SuiAccount
): PaymentRequirementsV2 | null {
  return accepts.find((opt) => {
    if (!opt.network.startsWith('sui:')) return false;
    try {
      const optNetwork = networkFromCAIP2(opt.network);
      return optNetwork === account.network;
    } catch {
      return false;
    }
  }) || null;
}

// Track which requests have already had payment attempted (prevent infinite loops)
const paymentAttempted = new WeakSet<InternalAxiosRequestConfig>();

/**
 * Wrap an axios instance with automatic x402 payment handling.
 *
 * On a 402 response, the interceptor:
 * 1. Parses payment requirements from header/body
 * 2. Selects a compatible Sui payment option
 * 3. Builds and signs a Sui transaction (does NOT execute)
 * 4. Retries the request with the signed tx in the payment-signature header
 *
 * @example
 * ```typescript
 * import axios from 'axios';
 * import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
 * import { wrapAxiosWithPayment, keypairToAccount } from 'x402-sui';
 *
 * const keypair = Ed25519Keypair.fromSecretKey('suiprivkey1q...');
 * const account = keypairToAccount(keypair, 'testnet');
 *
 * const api = wrapAxiosWithPayment(axios.create(), keypair, account);
 * const response = await api.get('https://api.example.com/premium-data');
 * ```
 */
export function wrapAxiosWithPayment(
  axiosInstance: AxiosInstance,
  keypair: Ed25519Keypair,
  account: SuiAccount
): AxiosInstance {
  axiosInstance.interceptors.response.use(
    // Pass through successful responses
    (response: AxiosResponse) => response,

    // Handle errors (including 402)
    async (error) => {
      const originalRequest = error.config as InternalAxiosRequestConfig;

      // Only handle 402 responses
      if (error.response?.status !== 402) {
        return Promise.reject(error);
      }

      // Prevent infinite retry loops
      if (paymentAttempted.has(originalRequest)) {
        return Promise.reject(new Error('Payment already attempted for this request'));
      }
      paymentAttempted.add(originalRequest);

      // Get payment requirements from header first, then body
      let paymentRequired: PaymentRequiredV2 | null = null;

      const headerValue = error.response.headers[X402_HEADERS.PAYMENT_REQUIRED];
      if (headerValue) {
        paymentRequired = decodePaymentRequired(headerValue);
      }

      if (!paymentRequired && isValidPaymentRequest(error.response.data)) {
        paymentRequired = error.response.data;
      }

      if (!paymentRequired) {
        return Promise.reject(new Error('Invalid x402 v2 payment request from server'));
      }

      console.log('[x402] Received 402 Payment Required:', {
        resource: paymentRequired.resource?.url,
        acceptsCount: paymentRequired.accepts.length,
        networks: paymentRequired.accepts.map((a) => a.network),
      });

      // Select a compatible Sui payment option
      const selectedOption = selectPaymentOption(paymentRequired.accepts, account);

      if (!selectedOption) {
        return Promise.reject(
          new Error(
            `No compatible Sui payment option found. Available networks: ${paymentRequired.accepts.map((a) => a.network).join(', ')}`
          )
        );
      }

      try {
        // Sign the payment transaction (does not broadcast)
        const { transaction, signature } = await signPayment(
          selectedOption,
          keypair,
          account.network
        );

        // Create V2 payment payload
        const paymentPayload: PaymentPayloadV2 = {
          x402Version: 2,
          resource: paymentRequired.resource,
          accepted: selectedOption,
          payload: { transaction, signature },
        };

        // Encode payload as base64 for header
        const encodedPayload = encodePaymentPayload(paymentPayload);

        // Retry the request with the payment
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers[X402_HEADERS.PAYMENT_SIGNATURE] = encodedPayload;

        return axiosInstance.request(originalRequest);
      } catch (paymentError) {
        return Promise.reject(
          new Error(
            `Payment signing failed: ${paymentError instanceof Error ? paymentError.message : 'Unknown error'}`
          )
        );
      }
    }
  );

  return axiosInstance;
}

/**
 * Create a pre-configured axios instance with payment handling
 */
export function createPaymentClient(
  keypair: Ed25519Keypair,
  account: SuiAccount,
  config?: Parameters<typeof import('axios').default.create>[0]
): AxiosInstance {
  const axios = require('axios');
  const instance = axios.create(config);
  return wrapAxiosWithPayment(instance, keypair, account);
}

/**
 * Extract payment response from successful response headers
 */
export function getPaymentResponseFromHeaders(
  response: AxiosResponse
): SettlementResponseV2 | null {
  const header = response.headers[X402_HEADERS.PAYMENT_RESPONSE];
  return decodePaymentResponse(header);
}

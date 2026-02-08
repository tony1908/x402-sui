/**
 * x402-sui - Utility Functions
 */

import { NetworkType, NetworkV2, SUI_NETWORKS } from './types';

// ===== Well-Known Coin Types =====

/** Native SUI coin type */
export const SUI_COIN_TYPE = '0x2::sui::SUI';

/** USDC on Sui (Circle native) */
export const USDC_COIN_TYPES = {
  mainnet: '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC',
  testnet: '0xa1ec7fc00a6f40db9693ad1415d0c193ad3906494428cf252621037bd7117e29::usdc::USDC',
} as const;

// ===== Currency Conversion =====

/** 1 SUI = 1_000_000_000 MIST */
export const MIST_PER_SUI = 1_000_000_000n;

/** USDC has 6 decimals */
export const USDC_DECIMALS = 6;

/**
 * Convert SUI to MIST (atomic units)
 */
export function suiToMist(sui: number | string): bigint {
  const amount = typeof sui === 'string' ? parseFloat(sui) : sui;
  return BigInt(Math.floor(amount * 1_000_000_000));
}

/**
 * Convert MIST to SUI
 */
export function mistToSui(mist: bigint | string): string {
  const amount = typeof mist === 'string' ? BigInt(mist) : mist;
  return (Number(amount) / 1_000_000_000).toFixed(9);
}

/**
 * Convert USDC to smallest unit (6 decimals)
 */
export function usdcToSmallestUnit(usdc: number | string): bigint {
  const amount = typeof usdc === 'string' ? parseFloat(usdc) : usdc;
  return BigInt(Math.floor(amount * 1_000_000));
}

/**
 * Convert smallest unit to USDC
 */
export function smallestUnitToUsdc(units: bigint | string): string {
  const amount = typeof units === 'string' ? BigInt(units) : units;
  return (Number(amount) / 1_000_000).toFixed(6);
}

// ===== Network Utilities =====

/**
 * Convert simple network type to CAIP-2 format
 */
export function networkToCAIP2(network: NetworkType): NetworkV2 {
  switch (network) {
    case 'mainnet': return SUI_NETWORKS.MAINNET;
    case 'testnet': return SUI_NETWORKS.TESTNET;
    case 'devnet': return SUI_NETWORKS.DEVNET;
  }
}

/**
 * Convert CAIP-2 network identifier to simple network type
 */
export function networkFromCAIP2(caip2: string): NetworkType {
  switch (caip2) {
    case SUI_NETWORKS.MAINNET: return 'mainnet';
    case SUI_NETWORKS.TESTNET: return 'testnet';
    case SUI_NETWORKS.DEVNET: return 'devnet';
    default:
      if (caip2.startsWith('sui:')) {
        throw new Error(`Unsupported Sui network: ${caip2}`);
      }
      throw new Error(`Invalid CAIP-2 format: ${caip2}`);
  }
}

/**
 * Check if a string is a valid Sui CAIP-2 network identifier
 */
export function isValidSuiCAIP2(caip2: string): caip2 is NetworkV2 {
  return caip2 === SUI_NETWORKS.MAINNET ||
         caip2 === SUI_NETWORKS.TESTNET ||
         caip2 === SUI_NETWORKS.DEVNET;
}

/**
 * Get RPC URL for a network
 */
export function getRpcUrl(network: NetworkType): string {
  switch (network) {
    case 'mainnet': return 'https://fullnode.mainnet.sui.io:443';
    case 'testnet': return 'https://fullnode.testnet.sui.io:443';
    case 'devnet': return 'https://fullnode.devnet.sui.io:443';
  }
}

// ===== Address Utilities =====

/**
 * Validate Sui address format (0x-prefixed, 64 hex characters)
 */
export function isValidSuiAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{64}$/.test(address);
}

/**
 * Truncate address for display
 */
export function truncateAddress(address: string, chars: number = 6): string {
  if (address.length <= chars * 2) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

// ===== Asset Utilities =====

/**
 * Check if the asset is native SUI
 */
export function isNativeSui(asset: string): boolean {
  return asset === SUI_COIN_TYPE || asset.toUpperCase() === 'SUI';
}

/**
 * Normalize an asset string to a full coin type.
 * "SUI" -> "0x2::sui::SUI"
 * "USDC" -> network-specific USDC type
 * Already-full type -> pass through
 */
export function normalizeAsset(asset: string, network: NetworkType): string {
  if (asset.toUpperCase() === 'SUI') return SUI_COIN_TYPE;
  if (asset.toUpperCase() === 'USDC') {
    if (network === 'mainnet') return USDC_COIN_TYPES.mainnet;
    return USDC_COIN_TYPES.testnet;
  }
  return asset;
}

// ===== Explorer =====

/**
 * Get Suiscan explorer URL for a transaction
 */
export function getExplorerURL(txDigest: string, network: NetworkType = 'mainnet'): string {
  const base = 'https://suiscan.xyz';
  return `${base}/${network}/tx/${txDigest}`;
}

// ===== Timing =====

/**
 * Wait with exponential backoff
 */
export async function waitWithBackoff(
  attempt: number,
  baseDelayMs: number = 1000,
  maxDelayMs: number = 30000
): Promise<void> {
  const delay = Math.min(baseDelayMs * Math.pow(2, attempt), maxDelayMs);
  return new Promise(resolve => setTimeout(resolve, delay));
}

/**
 * Retry function with exponential backoff
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3,
  baseDelayMs: number = 1000
): Promise<T> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Unknown error');
      if (attempt < maxAttempts - 1) {
        await waitWithBackoff(attempt, baseDelayMs);
      }
    }
  }
  throw lastError || new Error('Max retry attempts exceeded');
}

/**
 * Check if a payment request has expired
 */
export function isPaymentRequestExpired(expiresAt: string): boolean {
  return new Date(expiresAt) < new Date();
}

/**
 * Create an expiration timestamp
 */
export function createExpirationTimestamp(secondsFromNow: number): string {
  return new Date(Date.now() + secondsFromNow * 1000).toISOString();
}

// ===== Display =====

/**
 * Format a payment amount for display
 */
export function formatPaymentAmount(
  amount: bigint | string,
  asset: string
): string {
  const value = typeof amount === 'string' ? BigInt(amount) : amount;
  if (isNativeSui(asset)) {
    return `${mistToSui(value)} SUI`;
  }
  // Default to 6 decimals for tokens (USDC, etc.)
  const tokenName = asset.split('::').pop() || 'TOKEN';
  return `${(Number(value) / 1_000_000).toFixed(6)} ${tokenName}`;
}

/**
 * x402-sui - x402 Payment Protocol (V2) for Sui Blockchain
 *
 * Standalone SDK for implementing HTTP 402 payments on Sui.
 * Supports SUI native, USDC, and arbitrary Coin<T> tokens.
 */

// ===== Client =====

export {
  wrapAxiosWithPayment,
  createPaymentClient,
  keypairToAccount,
  decodePaymentResponse,
  decodePaymentRequired,
  encodePaymentPayload,
  getPaymentResponseFromHeaders,
} from './interceptor';

// ===== Server: Verifier =====

export {
  X402PaymentVerifier,
  createVerifier,
} from './verifier';
export type { VerifyOptions, SettleOptions } from './verifier';

// ===== Server: Middleware =====

export {
  paymentMiddleware,
  getPayment,
  createPaymentGate,
  conditionalPayment,
  tieredPayment,
  paymentRateLimit,
  parsePaymentRequiredHeader,
  parsePaymentResponseHeader,
} from './middleware';
export type { PaymentMiddlewareConfig } from './middleware';

// ===== Types =====

export type {
  NetworkV2,
  NetworkType,
  ResourceInfo,
  PaymentRequirementsV2,
  PaymentRequiredV2,
  SuiPayloadV2,
  PaymentPayloadV2,
  VerifyResponseV2,
  SettlementResponseV2,
  FacilitatorVerifyRequestV2,
  FacilitatorSettleRequestV2,
  SupportedKind,
  SupportedResponse,
  X402ErrorCode,
  SuiAccount,
} from './types';

// ===== Constants =====

export {
  SUI_NETWORKS,
  X402_HEADERS,
  X402_ERROR_CODES,
} from './types';

// ===== Utilities =====

export {
  // Coin types
  SUI_COIN_TYPE,
  USDC_COIN_TYPES,
  MIST_PER_SUI,

  // Currency conversion
  suiToMist,
  mistToSui,
  usdcToSmallestUnit,
  smallestUnitToUsdc,

  // Network utilities
  networkToCAIP2,
  networkFromCAIP2,
  isValidSuiCAIP2,
  getRpcUrl,

  // Address utilities
  isValidSuiAddress,
  truncateAddress,

  // Asset utilities
  isNativeSui,
  normalizeAsset,

  // Explorer
  getExplorerURL,

  // Display
  formatPaymentAmount,

  // Timing
  waitWithBackoff,
  retryWithBackoff,
  isPaymentRequestExpired,
  createExpirationTimestamp,
} from './utils';

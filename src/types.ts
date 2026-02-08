/**
 * x402-sui - V2 Type definitions for x402 payment protocol on Sui
 */

// ===== Network Types =====

/**
 * CAIP-2 Network identifier for Sui
 */
export type NetworkV2 = 'sui:mainnet' | 'sui:testnet' | 'sui:devnet';

/**
 * Sui network CAIP-2 identifiers
 */
export const SUI_NETWORKS = {
  MAINNET: 'sui:mainnet' as NetworkV2,
  TESTNET: 'sui:testnet' as NetworkV2,
  DEVNET: 'sui:devnet' as NetworkV2,
} as const;

/**
 * Simple network type for internal use
 */
export type NetworkType = 'mainnet' | 'testnet' | 'devnet';

// ===== Resource Info =====

/**
 * Information about the protected resource
 */
export interface ResourceInfo {
  /** URL of the protected resource */
  url: string;
  /** Human-readable description of the resource */
  description?: string;
  /** MIME type of the expected response */
  mimeType?: string;
}

// ===== Payment Requirements V2 =====

/**
 * Payment requirements for x402 v2 protocol
 */
export interface PaymentRequirementsV2 {
  /** Payment scheme identifier (e.g., "exact") */
  scheme: string;
  /** Network identifier in CAIP-2 format (e.g., "sui:mainnet") */
  network: NetworkV2;
  /** Required payment amount in atomic units (MIST for SUI, smallest unit for tokens) */
  amount: string;
  /** Asset identifier — coin type (e.g., "0x2::sui::SUI" or full USDC type address) */
  asset: string;
  /** Recipient Sui address */
  payTo: string;
  /** Maximum time allowed for payment completion */
  maxTimeoutSeconds: number;
  /** Scheme-specific additional information */
  extra?: Record<string, unknown>;
}

// ===== Payment Required V2 =====

/**
 * 402 response body for x402 v2 protocol
 */
export interface PaymentRequiredV2 {
  /** Protocol version (must be 2) */
  x402Version: 2;
  /** Human-readable error message */
  error?: string;
  /** Information about the protected resource */
  resource: ResourceInfo;
  /** Array of acceptable payment methods */
  accepts: PaymentRequirementsV2[];
  /** Protocol extensions data */
  extensions?: Record<string, unknown>;
}

// ===== Payment Payload V2 =====

/**
 * Sui-specific payment payload.
 * Unlike EVM (signature + authorization), Sui needs BCS tx bytes + Ed25519 signature.
 * The facilitator calls executeTransactionBlock({ transactionBlock, signature }).
 */
export interface SuiPayloadV2 {
  /** Base64-encoded BCS-serialized transaction bytes */
  transaction: string;
  /** Base64-encoded Ed25519 signature */
  signature: string;
}

/**
 * Payment payload sent by client in payment-signature header
 */
export interface PaymentPayloadV2 {
  /** Protocol version (must be 2) */
  x402Version: 2;
  /** Information about the resource being accessed */
  resource?: ResourceInfo;
  /** The payment method chosen by the client */
  accepted: PaymentRequirementsV2;
  /** Scheme-specific payment data (signed Sui transaction) */
  payload: SuiPayloadV2;
  /** Protocol extensions data */
  extensions?: Record<string, unknown>;
}

// ===== Verify Response V2 =====

/**
 * Verification response from facilitator
 */
export interface VerifyResponseV2 {
  /** Whether the payment authorization is valid */
  isValid: boolean;
  /** Reason for invalidity (omitted if valid) */
  invalidReason?: string;
  /** Address of the payer's wallet */
  payer?: string;
}

// ===== Settlement Response V2 =====

/**
 * Settlement response from facilitator
 */
export interface SettlementResponseV2 {
  /** Whether the payment settlement was successful */
  success: boolean;
  /** Error reason if settlement failed */
  errorReason?: string;
  /** Address of the payer's wallet */
  payer?: string;
  /** Blockchain transaction digest */
  transaction: string;
  /** Network identifier in CAIP-2 format */
  network: NetworkV2;
  /** Protocol extensions data */
  extensions?: Record<string, unknown>;
}

// ===== Facilitator API Types =====

/**
 * Request body for POST /verify endpoint
 */
export interface FacilitatorVerifyRequestV2 {
  x402Version: 2;
  paymentPayload: PaymentPayloadV2;
  paymentRequirements: PaymentRequirementsV2;
}

/**
 * Request body for POST /settle endpoint
 */
export interface FacilitatorSettleRequestV2 {
  x402Version: 2;
  paymentPayload: PaymentPayloadV2;
  paymentRequirements: PaymentRequirementsV2;
}

// ===== Supported Response =====

/**
 * A supported payment kind
 */
export interface SupportedKind {
  /** Protocol version supported */
  x402Version: number;
  /** Payment scheme identifier */
  scheme: string;
  /** Network identifier in CAIP-2 format */
  network: string;
  /** Additional scheme-specific configuration */
  extra?: Record<string, unknown>;
}

/**
 * Response from GET /supported endpoint
 */
export interface SupportedResponse {
  /** Array of supported payment kinds */
  kinds: SupportedKind[];
  /** Array of supported extension identifiers */
  extensions: string[];
  /** Map of CAIP-2 patterns to public signer addresses */
  signers: Record<string, string[]>;
}

// ===== HTTP Headers =====

/**
 * x402 HTTP header names (V2 protocol)
 */
export const X402_HEADERS = {
  /** Header containing payment required info (base64 encoded) */
  PAYMENT_REQUIRED: 'payment-required',
  /** Header containing payment signature/payload (base64 encoded) */
  PAYMENT_SIGNATURE: 'payment-signature',
  /** Header containing settlement response (base64 encoded) */
  PAYMENT_RESPONSE: 'payment-response',
} as const;

// ===== Error Codes =====

/**
 * Standard x402 error codes
 */
export const X402_ERROR_CODES = {
  INSUFFICIENT_FUNDS: 'insufficient_funds',
  INVALID_NETWORK: 'invalid_network',
  INVALID_PAYLOAD: 'invalid_payload',
  INVALID_PAYMENT_REQUIREMENTS: 'invalid_payment_requirements',
  INVALID_SCHEME: 'invalid_scheme',
  UNSUPPORTED_SCHEME: 'unsupported_scheme',
  INVALID_X402_VERSION: 'invalid_x402_version',
  INVALID_TRANSACTION_STATE: 'invalid_transaction_state',
  UNEXPECTED_VERIFY_ERROR: 'unexpected_verify_error',
  UNEXPECTED_SETTLE_ERROR: 'unexpected_settle_error',
  RECIPIENT_MISMATCH: 'recipient_mismatch',
  AMOUNT_INSUFFICIENT: 'amount_insufficient',
  SENDER_MISMATCH: 'sender_mismatch',
  TRANSACTION_NOT_FOUND: 'transaction_not_found',
  TRANSACTION_PENDING: 'transaction_pending',
  TRANSACTION_FAILED: 'transaction_failed',
  BROADCAST_FAILED: 'broadcast_failed',
} as const;

export type X402ErrorCode = typeof X402_ERROR_CODES[keyof typeof X402_ERROR_CODES];

// ===== Account Type =====

/**
 * Sui account info for client-side payment signing
 */
export interface SuiAccount {
  /** Sui address (0x-prefixed, 64 hex chars) */
  address: string;
  /** Network this account operates on */
  network: NetworkType;
}

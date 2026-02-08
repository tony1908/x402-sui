/**
 * x402-sui - Express Middleware
 * Middleware for handling x402 payment requirements
 */

import { Request, Response, NextFunction } from 'express';
import { X402PaymentVerifier } from './verifier';
import {
  NetworkV2,
  PaymentRequirementsV2,
  PaymentRequiredV2,
  PaymentPayloadV2,
  SettlementResponseV2,
  ResourceInfo,
  X402_HEADERS,
  X402_ERROR_CODES,
  NetworkType,
} from './types';
import { networkToCAIP2, normalizeAsset } from './utils';

/**
 * Configuration for x402 payment middleware
 */
export interface PaymentMiddlewareConfig {
  /** Payment scheme (default: "exact") */
  scheme?: string;
  /** Network in CAIP-2 format or simple format (e.g., "sui:testnet" or "testnet") */
  network: NetworkV2 | NetworkType;
  /** Required payment amount in atomic units (MIST for SUI, smallest unit for tokens) */
  amount: string | bigint;
  /** Asset identifier — coin type or shorthand ("SUI", "USDC", or full type like "0x2::sui::SUI") */
  asset?: string;
  /** Recipient Sui address */
  payTo: string;
  /** Maximum time allowed for payment completion (default: 300) */
  maxTimeoutSeconds?: number;
  /** Facilitator API URL */
  facilitatorUrl?: string;
  /** Resource description */
  description?: string;
  /** Resource MIME type */
  mimeType?: string;
  /** Custom payment validator */
  paymentValidator?: (payment: SettlementResponseV2) => boolean | Promise<boolean>;
  /** Additional scheme-specific data */
  extra?: Record<string, unknown>;
}

/**
 * Resolve network to CAIP-2 format
 */
function resolveNetwork(network: NetworkV2 | NetworkType): NetworkV2 {
  if (network.includes(':')) return network as NetworkV2;
  return networkToCAIP2(network as NetworkType);
}

/**
 * Extract simple network type from config value
 */
function networkTypeFromConfig(network: NetworkV2 | NetworkType): NetworkType {
  if (network.includes(':')) {
    const parts = network.split(':');
    return parts[1] as NetworkType;
  }
  return network as NetworkType;
}

/**
 * Resolve asset to full coin type
 */
function resolveAsset(asset: string | undefined, network: NetworkType): string {
  return normalizeAsset(asset || 'SUI', network);
}

/**
 * Create a PaymentRequired response object
 */
function createPaymentRequiredResponse(
  req: Request,
  config: PaymentMiddlewareConfig,
  network: NetworkV2,
  asset: string
): PaymentRequiredV2 {
  const resource: ResourceInfo = {
    url: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    description: config.description,
    mimeType: config.mimeType,
  };

  const paymentRequirements: PaymentRequirementsV2 = {
    scheme: config.scheme || 'exact',
    network,
    amount: config.amount.toString(),
    asset,
    payTo: config.payTo,
    maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
    extra: config.extra,
  };

  return {
    x402Version: 2,
    resource,
    accepts: [paymentRequirements],
  };
}

/**
 * Send 402 Payment Required response with header + JSON body
 */
function sendPaymentRequired(
  req: Request,
  res: Response,
  config: PaymentMiddlewareConfig,
  network: NetworkV2,
  asset: string
): void {
  const paymentRequired = createPaymentRequiredResponse(req, config, network, asset);
  const paymentRequiredHeader = Buffer.from(JSON.stringify(paymentRequired)).toString('base64');
  res.setHeader(X402_HEADERS.PAYMENT_REQUIRED, paymentRequiredHeader);
  res.status(402).json(paymentRequired);
}

/**
 * Express middleware for x402 payment requirements on Sui.
 *
 * When no payment-signature header is present, returns 402 with payment requirements.
 * When a signed payment is present, forwards it to the facilitator for settlement.
 *
 * @example
 * ```typescript
 * app.get(
 *   '/api/data',
 *   paymentMiddleware({
 *     amount: suiToMist(0.01),
 *     asset: '0x2::sui::SUI',
 *     payTo: '0xYourAddress...',
 *     network: 'sui:testnet',
 *     facilitatorUrl: 'http://localhost:8085',
 *   }),
 *   (req, res) => {
 *     const payment = getPayment(req);
 *     res.json({ data: 'premium content', paidBy: payment?.payer });
 *   }
 * );
 * ```
 */
export function paymentMiddleware(config: PaymentMiddlewareConfig) {
  const facilitatorUrl = config.facilitatorUrl || 'http://localhost:8085';
  const verifier = new X402PaymentVerifier(facilitatorUrl);

  const network = resolveNetwork(config.network);
  const netType = networkTypeFromConfig(config.network);
  const asset = resolveAsset(config.asset, netType);

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Check for payment in payment-signature header
      const paymentSignatureHeader = req.headers[X402_HEADERS.PAYMENT_SIGNATURE] as string;

      // If no payment provided, return 402
      if (!paymentSignatureHeader) {
        return sendPaymentRequired(req, res, config, network, asset);
      }

      // Decode the payment payload from base64
      let paymentPayload: PaymentPayloadV2;
      try {
        const decoded = Buffer.from(paymentSignatureHeader, 'base64').toString('utf-8');
        paymentPayload = JSON.parse(decoded);
      } catch {
        return res.status(400).json({
          error: X402_ERROR_CODES.INVALID_PAYLOAD,
          message: 'Invalid payment-signature header: failed to decode',
        });
      }

      // Validate x402 version
      if (paymentPayload.x402Version !== 2) {
        return res.status(400).json({
          error: X402_ERROR_CODES.INVALID_X402_VERSION,
          message: 'Only x402 v2 is supported',
        });
      }

      // Build payment requirements for facilitator
      const paymentRequirements: PaymentRequirementsV2 = {
        scheme: config.scheme || 'exact',
        network,
        amount: config.amount.toString(),
        asset,
        payTo: config.payTo,
        maxTimeoutSeconds: config.maxTimeoutSeconds || 300,
        extra: config.extra,
      };

      // Settle the payment via facilitator
      const settlementResult = await verifier.settle(paymentPayload, { paymentRequirements });

      // Check if settlement was successful
      if (!settlementResult.success) {
        const paymentRequired = createPaymentRequiredResponse(req, config, network, asset);
        const paymentRequiredHeader = Buffer.from(JSON.stringify(paymentRequired)).toString('base64');
        res.setHeader(X402_HEADERS.PAYMENT_REQUIRED, paymentRequiredHeader);

        return res.status(402).json({
          error: settlementResult.errorReason || X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
          payer: settlementResult.payer,
          transaction: settlementResult.transaction,
        });
      }

      // Custom validator if provided
      if (config.paymentValidator) {
        const customValid = await config.paymentValidator(settlementResult);
        if (!customValid) {
          return res.status(402).json({
            error: 'custom_validation_failed',
            message: 'Custom validation rejected the payment',
          });
        }
      }

      // Payment is valid — attach payment info to request
      (req as any).payment = settlementResult;

      // Add payment-response header with settlement info
      const paymentResponse = {
        success: settlementResult.success,
        payer: settlementResult.payer,
        transaction: settlementResult.transaction,
        network: settlementResult.network,
      };
      res.setHeader(
        X402_HEADERS.PAYMENT_RESPONSE,
        Buffer.from(JSON.stringify(paymentResponse)).toString('base64')
      );

      next();
    } catch (error) {
      console.error('x402 middleware error:', error);
      return res.status(500).json({
        error: X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  };
}

/**
 * Get payment info attached to request by middleware
 */
export function getPayment(req: Request): SettlementResponseV2 | undefined {
  return (req as any).payment;
}

/**
 * Simple payment gate wrapper
 */
export function createPaymentGate(config: PaymentMiddlewareConfig) {
  return paymentMiddleware(config);
}

/**
 * Conditional payment — only require payment if condition is met
 */
export function conditionalPayment(
  condition: (req: Request) => boolean | Promise<boolean>,
  config: PaymentMiddlewareConfig
) {
  const middleware = paymentMiddleware(config);
  return async (req: Request, res: Response, next: NextFunction) => {
    if (await condition(req)) {
      return middleware(req, res, next);
    }
    next();
  };
}

/**
 * Tiered payment — different amounts based on request
 */
export function tieredPayment(
  getTier: (req: Request) => { amount: string | bigint; description?: string } | Promise<{ amount: string | bigint; description?: string }>,
  baseConfig: Omit<PaymentMiddlewareConfig, 'amount' | 'description'>
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const tier = await getTier(req);
    const config: PaymentMiddlewareConfig = {
      ...baseConfig,
      amount: tier.amount,
      description: tier.description,
    };
    const middleware = paymentMiddleware(config);
    return middleware(req, res, next);
  };
}

/**
 * Rate limiting with payment — require payment after free tier exhausted
 */
export function paymentRateLimit(config: {
  freeRequests: number;
  windowMs: number;
  paymentConfig: PaymentMiddlewareConfig;
  keyGenerator?: (req: Request) => string;
}) {
  const requestCounts = new Map<string, { count: number; resetAt: number }>();
  const middleware = paymentMiddleware(config.paymentConfig);

  return async (req: Request, res: Response, next: NextFunction) => {
    const key = config.keyGenerator ? config.keyGenerator(req) : req.ip || 'unknown';
    const now = Date.now();

    let record = requestCounts.get(key);
    if (record && record.resetAt < now) record = undefined;
    if (!record) {
      record = { count: 0, resetAt: now + config.windowMs };
      requestCounts.set(key, record);
    }

    if (record.count >= config.freeRequests) {
      return middleware(req, res, next);
    }

    record.count++;
    next();
  };
}

/**
 * Parse payment-required header from a 402 response
 */
export function parsePaymentRequiredHeader(header: string): PaymentRequiredV2 | null {
  try {
    return JSON.parse(Buffer.from(header, 'base64').toString('utf-8'));
  } catch {
    return null;
  }
}

/**
 * Parse payment-response header from a successful response
 */
export function parsePaymentResponseHeader(header: string): SettlementResponseV2 | null {
  try {
    return JSON.parse(Buffer.from(header, 'base64').toString('utf-8'));
  } catch {
    return null;
  }
}

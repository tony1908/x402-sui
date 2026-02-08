/**
 * x402-sui - Payment Verifier
 * Handles verification and settlement of payments via facilitator
 */

import axios, { AxiosInstance } from 'axios';
import {
  PaymentRequirementsV2,
  PaymentPayloadV2,
  VerifyResponseV2,
  SettlementResponseV2,
  FacilitatorVerifyRequestV2,
  FacilitatorSettleRequestV2,
  SupportedResponse,
  NetworkV2,
  X402_ERROR_CODES,
} from './types';

/**
 * Options for verifying a payment
 */
export interface VerifyOptions {
  paymentRequirements: PaymentRequirementsV2;
}

/**
 * Options for settling a payment
 */
export interface SettleOptions {
  paymentRequirements: PaymentRequirementsV2;
}

/**
 * Payment verifier for validating x402 payments on Sui.
 * Communicates with a facilitator service for verification and settlement.
 */
export class X402PaymentVerifier {
  private facilitatorUrl: string;
  private httpClient: AxiosInstance;

  constructor(facilitatorUrl: string = 'http://localhost:8085') {
    this.facilitatorUrl = facilitatorUrl.replace(/\/$/, '');
    this.httpClient = axios.create({
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  /**
   * Verify a payment without executing the transaction on-chain
   */
  async verify(
    paymentPayload: PaymentPayloadV2,
    options: VerifyOptions
  ): Promise<VerifyResponseV2> {
    try {
      const request: FacilitatorVerifyRequestV2 = {
        x402Version: 2,
        paymentPayload,
        paymentRequirements: options.paymentRequirements,
      };
      const response = await this.httpClient.post<VerifyResponseV2>(
        `${this.facilitatorUrl}/verify`,
        request
      );
      return response.data;
    } catch (error: unknown) {
      if (axios.isAxiosError(error) && error.response?.data) {
        const errorData = error.response.data as VerifyResponseV2;
        return {
          isValid: false,
          invalidReason: errorData.invalidReason || X402_ERROR_CODES.UNEXPECTED_VERIFY_ERROR,
          payer: errorData.payer,
        };
      }
      return { isValid: false, invalidReason: X402_ERROR_CODES.UNEXPECTED_VERIFY_ERROR };
    }
  }

  /**
   * Settle a payment by broadcasting the transaction to the Sui blockchain
   */
  async settle(
    paymentPayload: PaymentPayloadV2,
    options: SettleOptions
  ): Promise<SettlementResponseV2> {
    try {
      const request: FacilitatorSettleRequestV2 = {
        x402Version: 2,
        paymentPayload,
        paymentRequirements: options.paymentRequirements,
      };
      const response = await this.httpClient.post<SettlementResponseV2>(
        `${this.facilitatorUrl}/settle`,
        request
      );
      return response.data;
    } catch (error: unknown) {
      if (axios.isAxiosError(error) && error.response?.data) {
        const errorData = error.response.data as SettlementResponseV2;
        return {
          success: false,
          errorReason: errorData.errorReason || X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
          payer: errorData.payer,
          transaction: errorData.transaction || '',
          network: errorData.network || options.paymentRequirements.network,
        };
      }
      return {
        success: false,
        errorReason: X402_ERROR_CODES.UNEXPECTED_SETTLE_ERROR,
        transaction: '',
        network: options.paymentRequirements.network,
      };
    }
  }

  /**
   * Get supported payment kinds from the facilitator
   */
  async getSupported(): Promise<SupportedResponse> {
    try {
      const response = await this.httpClient.get<SupportedResponse>(
        `${this.facilitatorUrl}/supported`
      );
      return response.data;
    } catch {
      return { kinds: [], extensions: [], signers: {} };
    }
  }

  /**
   * Check if a specific payment kind is supported
   */
  async isKindSupported(
    network: NetworkV2,
    scheme: string = 'exact',
    x402Version: number = 2
  ): Promise<boolean> {
    const supported = await this.getSupported();
    return supported.kinds.some(
      (kind) =>
        kind.x402Version === x402Version &&
        kind.scheme === scheme &&
        kind.network === network
    );
  }

  /**
   * Verify and settle in one operation
   */
  async verifyAndSettle(
    paymentPayload: PaymentPayloadV2,
    options: VerifyOptions & SettleOptions
  ): Promise<SettlementResponseV2> {
    const verifyResult = await this.verify(paymentPayload, options);
    if (!verifyResult.isValid) {
      return {
        success: false,
        errorReason: verifyResult.invalidReason || X402_ERROR_CODES.UNEXPECTED_VERIFY_ERROR,
        payer: verifyResult.payer,
        transaction: '',
        network: options.paymentRequirements.network,
      };
    }
    return this.settle(paymentPayload, options);
  }

  /**
   * Create a payment payload from signed transaction data
   */
  static createPaymentPayload(
    transaction: string,
    signature: string,
    paymentRequirements: PaymentRequirementsV2
  ): PaymentPayloadV2 {
    return {
      x402Version: 2,
      accepted: paymentRequirements,
      payload: { transaction, signature },
    };
  }

  /**
   * Quick boolean check if a payment is valid
   */
  async isPaymentValid(
    paymentPayload: PaymentPayloadV2,
    options: VerifyOptions
  ): Promise<boolean> {
    const result = await this.verify(paymentPayload, options);
    return result.isValid;
  }
}

/**
 * Create a verifier instance
 */
export function createVerifier(facilitatorUrl?: string): X402PaymentVerifier {
  return new X402PaymentVerifier(facilitatorUrl);
}

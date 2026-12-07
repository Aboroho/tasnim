import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../config/env';
import { Errors } from '../../common/errors/business.exception';

export interface SteadfastCreateOrderInput {
  invoice: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number;
  note?: string;
  alternative_phone?: string;
}

export interface SteadfastConsignment {
  consignment_id: number | string;
  invoice: string;
  tracking_code: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number | string;
  status: string;
  note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SteadfastResponse<T> {
  status: number | string;
  message?: string;
  consignment?: T;
  data?: T;
  [key: string]: unknown;
}

export interface CourierStatusPayload {
  status: string;
  delivery_status?: string;
  tracking_code?: string;
  consignment_id?: string | number;
  [key: string]: unknown;
}

/**
 * Steadfast courier adapter.
 *
 * Endpoint paths and payloads are configuration so that a provider revision can
 * be handled without a code change. Writes are never retried automatically:
 * Steadfast has no idempotency key, so duplicate creation is prevented by our
 * own booking record (`invoiceRef` is unique and immutable per attempt).
 */
@Injectable()
export class SteadfastProvider {
  private readonly logger = new Logger(SteadfastProvider.name);

  get configured(): boolean {
    return Boolean(env.STEADFAST_API_KEY && env.STEADFAST_SECRET_KEY);
  }

  private headers(): Record<string, string> {
    if (!this.configured) {
      throw Errors.conflict(
        'Steadfast API credentials are not configured. Set STEADFAST_API_KEY and STEADFAST_SECRET_KEY.',
        'COURIER_NOT_CONFIGURED',
      );
    }
    return {
      'Api-Key': env.STEADFAST_API_KEY as string,
      'Secret-Key': env.STEADFAST_SECRET_KEY as string,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<{ status: number; payload: SteadfastResponse<T> | null; text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.STEADFAST_TIMEOUT_MS);
    const url = `${env.STEADFAST_BASE_URL.replace(/\/$/, '')}${path}`;
    try {
      const response = await fetch(url, {
        method,
        headers: this.headers(),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();
      let payload: SteadfastResponse<T> | null = null;
      try {
        payload = text ? (JSON.parse(text) as SteadfastResponse<T>) : null;
      } catch {
        payload = null;
      }
      return { status: response.status, payload, text };
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw Errors.conflict('Steadfast request timed out. The provider may still have accepted it.', 'COURIER_TIMEOUT');
      }
      this.logger.error(`Steadfast ${method} ${path} failed: ${(error as Error).message}`);
      throw Errors.conflict(
        `Could not reach Steadfast: ${(error as Error).message}`,
        'COURIER_UNAVAILABLE',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async ping() {
    return this.request<unknown>('GET', '/ping');
  }

  async createOrder(input: SteadfastCreateOrderInput) {
    const result = await this.request<SteadfastConsignment>('POST', env.STEADFAST_CREATE_ORDER_PATH, input);
    if (result.status >= 400 || !result.payload?.consignment) {
      const message =
        result.payload?.message ??
        `Steadfast rejected the booking (HTTP ${result.status})`;
      throw Errors.conflict(String(message), 'COURIER_BOOKING_FAILED');
    }
    return { consignment: result.payload.consignment, raw: result.payload };
  }

  async getStatusByConsignment(consignmentId: string, withReturnStatus = true) {
    const template = withReturnStatus
      ? env.STEADFAST_STATUS_RETURN_PATH
      : env.STEADFAST_STATUS_PATH;
    const path = template.replace('{consignmentId}', encodeURIComponent(consignmentId));
    const result = await this.request<CourierStatusPayload>('GET', path);
    if (result.status >= 400) {
      throw Errors.conflict(
        result.payload?.message ?? `Steadfast status lookup failed (HTTP ${result.status})`,
        'COURIER_STATUS_FAILED',
      );
    }
    return { payload: (result.payload ?? {}) as CourierStatusPayload, raw: result.payload };
  }

  async getPayment(paymentId: string) {
    const path = env.STEADFAST_PAYMENT_PATH.replace('{paymentId}', encodeURIComponent(paymentId));
    const result = await this.request<Record<string, unknown>>('GET', path);
    if (result.status >= 400) {
      throw Errors.conflict(
        result.payload?.message ?? `Steadfast payment lookup failed (HTTP ${result.status})`,
        'COURIER_PAYMENT_FAILED',
      );
    }
    return { payload: result.payload ?? {}, raw: result.payload ?? { rawText: result.text } };
  }

  async getPayments(page = 1) {
    const result = await this.request<Record<string, unknown>>('GET', `/payments?page=${page}`);
    if (result.status >= 400) {
      throw Errors.conflict(
        result.payload?.message ?? `Steadfast payments lookup failed (HTTP ${result.status})`,
        'COURIER_PAYMENT_FAILED',
      );
    }
    return { payload: result.payload ?? {}, raw: result.payload ?? { rawText: result.text } };
  }
}

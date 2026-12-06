import { Injectable, Logger } from '@nestjs/common';
import { CourierBookingStatus, Prisma } from '@prisma/client';
import { isValidBdPhone, normalizeInvoiceReference, normalizePhone } from '@tasnim/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { Errors } from '../../common/errors/business.exception';
import { AuditService } from '../../common/services/audit.service';
import { StoreContextService } from '../../common/services/store-context.service';
import { SteadfastProvider } from './steadfast.provider';
import { pageArgs, paginate, orderBy } from '../../common/dto/pagination.dto';
import type { AuthContext } from '../../common/auth/auth.types';
import type { BookCourierDto, CourierBookingQueryDto } from './dto/courier.dto';

const BOOKING_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      customerName: true,
      customerPhone: true,
      customerAddress: true,
      codAmount: true,
      totalAmount: true,
    },
  },
  provider: { select: { id: true, code: true, name: true } },
  trackingEvents: { orderBy: { occurredAt: 'desc' as const }, take: 20 },
} satisfies Prisma.CourierBookingInclude;

/** Steadfast statuses are advisory only; money/stock change through our own flows. */
const COURIER_STATUS_TO_BOOKING: Record<string, CourierBookingStatus> = {
  in_review: 'BOOKED',
  pending: 'BOOKED',
  hold: 'BOOKED',
  delivered: 'DELIVERED',
  partial_delivered: 'DELIVERED',
  delivered_approval_pending: 'IN_TRANSIT',
  partial_delivered_approval_pending: 'IN_TRANSIT',
  cancelled: 'CANCELLED',
  cancelled_approval_pending: 'IN_TRANSIT',
  unknown: 'IN_TRANSIT',
  unknown_approval_pending: 'IN_TRANSIT',
  partial_delivered_return_processing: 'RETURNED',
  partial_delivered_return_rider_assigned: 'RETURNED',
  partial_delivered_return_received: 'RETURNED',
  cancelled_return_processing: 'RETURNED',
  cancelled_return_rider_assigned: 'RETURNED',
  cancelled_return_received: 'RETURNED',
};

export function mapCourierStatus(status: string | null | undefined): CourierBookingStatus | null {
  if (!status) return null;
  const normalized = status.trim().toLowerCase();
  if (COURIER_STATUS_TO_BOOKING[normalized]) return COURIER_STATUS_TO_BOOKING[normalized];
  if (normalized.includes('return')) return 'RETURNED';
  if (normalized.includes('deliver')) return 'IN_TRANSIT';
  if (normalized.includes('cancel')) return 'CANCELLED';
  return 'IN_TRANSIT';
}

@Injectable()
export class CouriersService {
  private readonly logger = new Logger(CouriersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: SteadfastProvider,
    private readonly storeContext: StoreContextService,
    private readonly audit: AuditService,
  ) {}

  async providers() {
    const rows = await this.prisma.courierProvider.findMany({ orderBy: { name: 'asc' } });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      isActive: row.isActive,
      configured: row.code === 'steadfast' ? this.provider.configured : false,
    }));
  }

  async listBookings(query: CourierBookingQueryDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const where: Prisma.CourierBookingWhereInput = {
      storeId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.orderId ? { orderId: query.orderId } : {}),
    };
    if (query.search) {
      where.OR = [
        { invoiceRef: { contains: query.search } },
        { consignmentId: { contains: query.search } },
        { trackingCode: { contains: query.search } },
        { order: { orderNumber: { contains: query.search } } },
        { recipientPhone: { contains: query.search } },
      ];
    }
    const { skip, take } = pageArgs(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.courierBooking.findMany({
        where,
        include: {
          order: { select: { id: true, orderNumber: true, status: true, customerName: true } },
          provider: { select: { code: true, name: true } },
        },
        orderBy: orderBy(query.sortBy, query.sortDir, ['createdAt', 'bookedAt', 'status'] as const, 'createdAt'),
        skip,
        take,
      }),
      this.prisma.courierBooking.count({ where }),
    ]);
    return paginate(items, total, query.page, query.pageSize);
  }

  async bookingDetail(id: string, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const booking = await this.prisma.courierBooking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
    if (!booking) throw Errors.notFound('Courier booking');
    if (booking.storeId !== storeId && !auth.businessWide) throw Errors.storeForbidden();
    return booking;
  }

  private async steadfastProviderId(): Promise<string> {
    const existing = await this.prisma.courierProvider.findUnique({ where: { code: 'steadfast' } });
    if (existing) return existing.id;
    const created = await this.prisma.courierProvider.create({
      data: { code: 'steadfast', name: 'Steadfast Courier', isActive: true },
    });
    return created.id;
  }

  private buildPayload(order: {
    orderNumber: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    codAmount: Prisma.Decimal;
    notes?: string | null;
  }, note?: string) {
    const phone = normalizePhone(order.customerPhone);
    if (!isValidBdPhone(phone)) {
      throw Errors.validation('Customer phone is not a valid Bangladeshi number required by Steadfast');
    }
    const address = order.customerAddress.trim();
    if (!address || address.length > 250) {
      throw Errors.validation('Recipient address must be between 1 and 250 characters');
    }
    const invoice = normalizeInvoiceReference(order.orderNumber);
    if (!invoice) throw Errors.validation('Order number cannot be used as a courier invoice reference');
    const codAmount = order.codAmount;
    if (codAmount.lessThan(0)) throw Errors.validation('COD amount cannot be negative');
    return {
      invoice,
      recipient_name: order.customerName.slice(0, 100),
      recipient_phone: phone,
      recipient_address: address,
      cod_amount: Number(codAmount.toFixed(2)),
      ...(note ?? order.notes ? { note: (note ?? order.notes)!.slice(0, 480) } : {}),
    };
  }

  async book(orderId: string, dto: BookCourierDto, auth: AuthContext) {
    const storeId = this.storeContext.requireActiveStore(auth);
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw Errors.notFound('Order');
    if (order.storeId !== storeId) throw Errors.storeForbidden();
    if (!['CONFIRMED', 'PENDING'].includes(order.status)) {
      throw Errors.conflict(
        'Only pending or confirmed orders can be booked with a courier',
        'ORDER_NOT_BOOKABLE',
      );
    }

    const providerId = await this.steadfastProviderId();
    const payload = this.buildPayload(order, dto.note);

    if (dto.idempotencyKey) {
      const byKey = await this.prisma.courierBooking.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
      if (byKey) {
        if (byKey.orderId !== orderId) throw Errors.conflict('Idempotency key belongs to another order', 'IDEMPOTENCY_CONFLICT');
        if (['BOOKED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED'].includes(byKey.status)) {
          return this.bookingDetail(byKey.id, auth);
        }
      }
    }

    const existing = await this.prisma.courierBooking.findFirst({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
    });
    if (existing && ['BOOKED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED'].includes(existing.status)) {
      return this.bookingDetail(existing.id, auth);
    }
    if (existing?.status === 'PENDING' && Date.now() - existing.updatedAt.getTime() < 120_000) {
      throw Errors.conflict('A courier booking for this order is already in progress', 'COURIER_BOOKING_IN_PROGRESS');
    }

    let bookingId: string;
    if (existing) {
      const claimed = await this.prisma.courierBooking.updateMany({
        where: { id: existing.id, status: { in: ['FAILED', 'PENDING', 'CANCELLED'] } },
        data: {
          status: 'PENDING',
          providerId,
          requestPayload: payload as unknown as Prisma.InputJsonValue,
          errorMessage: null,
          recipientName: payload.recipient_name,
          recipientPhone: payload.recipient_phone,
          recipientAddress: payload.recipient_address,
          codAmount: order.codAmount,
          note: payload.note ?? null,
        },
      });
      if (claimed.count === 0) {
        throw Errors.conflict('Courier booking could not be claimed for retry', 'COURIER_BOOKING_IN_PROGRESS');
      }
      bookingId = existing.id;
    } else {
      const created = await this.prisma.courierBooking.create({
        data: {
          orderId,
          providerId,
          storeId,
          status: 'PENDING',
          invoiceRef: payload.invoice,
          recipientName: payload.recipient_name,
          recipientPhone: payload.recipient_phone,
          recipientAddress: payload.recipient_address,
          codAmount: order.codAmount,
          note: payload.note ?? null,
          requestPayload: payload as unknown as Prisma.InputJsonValue,
          idempotencyKey: dto.idempotencyKey ?? `order-${orderId}`,
          createdById: auth.userId,
        },
      });
      bookingId = created.id;
    }

    try {
      const result = await this.provider.createOrder(payload);
      const consignment = result.consignment;
      await this.prisma.courierBooking.update({
        where: { id: bookingId },
        data: {
          status: 'BOOKED',
          consignmentId: String(consignment.consignment_id),
          trackingCode: consignment.tracking_code,
          courierStatus: consignment.status ?? 'in_review',
          rawResponse: result.raw as unknown as Prisma.InputJsonValue,
          bookedAt: new Date(),
          lastSyncedAt: new Date(),
          errorMessage: null,
        },
      });
      await this.prisma.courierTrackingEvent.create({
        data: {
          bookingId,
          status: consignment.status ?? 'in_review',
          message: 'Booking accepted by Steadfast',
          raw: result.raw as unknown as Prisma.InputJsonValue,
        },
      });
      await this.audit.recordAuth(auth, {
        action: 'CREATE',
        entityType: 'CourierBooking',
        entityId: bookingId,
        storeId,
        after: {
          orderId,
          invoice: payload.invoice,
          consignmentId: consignment.consignment_id,
          trackingCode: consignment.tracking_code,
        },
      });
      return this.bookingDetail(bookingId, auth);
    } catch (error) {
      await this.prisma.courierBooking.update({
        where: { id: bookingId },
        data: {
          status: 'FAILED',
          errorMessage: (error as Error).message.slice(0, 1000),
        },
      });
      await this.audit.recordAuth(auth, {
        action: 'FAIL',
        entityType: 'CourierBooking',
        entityId: bookingId,
        storeId,
        after: { orderId, error: (error as Error).message },
      });
      if (error instanceof Error && 'code' in error && 'statusCode' in error) throw error;
      throw Errors.conflict(
        `Courier booking failed: ${(error as Error).message}`,
        'COURIER_BOOKING_FAILED',
      );
    }
  }

  /** Sequential per-order calls: Steadfast bulk payloads are not assumed. */
  async bulkBook(orderIds: string[], auth: AuthContext) {
    if (orderIds.length === 0) throw Errors.validation('Select at least one order');
    if (orderIds.length > 50) throw Errors.validation('Book at most 50 orders per request');
    if (new Set(orderIds).size !== orderIds.length) throw Errors.validation('Duplicate orders in the selection');
    const results: Array<{
      orderId: string;
      status: 'BOOKED' | 'FAILED';
      bookingId?: string;
      consignmentId?: string | null;
      error?: { code: string; message: string };
    }> = [];
    for (const orderId of orderIds) {
      try {
        const booking = await this.book(orderId, { idempotencyKey: `bulk-${orderId}` }, auth);
        results.push({
          orderId,
          status: 'BOOKED',
          bookingId: booking.id,
          consignmentId: booking.consignmentId,
        });
      } catch (error) {
        results.push({
          orderId,
          status: 'FAILED',
          error: {
            code: (error as { code?: string }).code ?? 'COURIER_BOOKING_FAILED',
            message: (error as Error).message,
          },
        });
      }
    }
    return {
      total: orderIds.length,
      booked: results.filter((row) => row.status === 'BOOKED').length,
      failed: results.filter((row) => row.status === 'FAILED').length,
      results,
    };
  }

  async syncTracking(bookingId: string, auth: AuthContext) {
    const booking = await this.bookingDetail(bookingId, auth);
    if (!booking.consignmentId) throw Errors.validation('This booking has no consignment id yet');
    const { payload, raw } = await this.provider.getStatusByConsignment(booking.consignmentId, true);
    const courierStatus = String(payload.delivery_status ?? payload.status ?? 'unknown');
    const mapped = mapCourierStatus(courierStatus);
    await this.prisma.courierBooking.update({
      where: { id: booking.id },
      data: {
        courierStatus,
        ...(mapped ? { status: mapped } : {}),
        rawResponse: raw as unknown as Prisma.InputJsonValue,
        lastSyncedAt: new Date(),
      },
    });
    await this.prisma.courierTrackingEvent.create({
      data: {
        bookingId: booking.id,
        status: courierStatus,
        message: 'Status pulled from Steadfast',
        raw: raw as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.recordAuth(auth, {
      action: 'SYNC',
      entityType: 'CourierBooking',
      entityId: booking.id,
      storeId: booking.storeId,
      after: { courierStatus, mappedStatus: mapped },
    });
    return this.bookingDetail(booking.id, auth);
  }

  async syncByOrder(orderId: string, auth: AuthContext) {
    const booking = await this.prisma.courierBooking.findFirst({ where: { orderId }, orderBy: { createdAt: 'desc' } });
    if (!booking) throw Errors.notFound('Courier booking');
    return this.syncTracking(booking.id, auth);
  }

  async ping() {
    const result = await this.provider.ping();
    return { reachable: result.status < 400, status: result.status, payload: result.payload };
  }
}

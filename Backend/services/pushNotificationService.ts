import crypto from 'crypto';
import type { MulticastMessage, BatchResponse } from 'firebase-admin/messaging';
import { prisma } from '../config/prisma.js';
import { getFirebaseMessaging, isFirebaseAdminConfigured } from '../config/firebaseAdmin.js';
import { invalidateRouteCache } from '../middleware/cacheMiddleware.js';

export type CustomerNotificationCategory = 'ride' | 'payout' | 'promo' | 'claim' | 'system';

export type CustomerPushEventType =
  | 'ride_created'
  | 'ride_accepted'
  | 'driver_approaching'
  | 'driver_arrived'
  | 'ride_started'
  | 'drop_arrived'
  | 'ride_completed'
  | 'ride_cancelled'
  | 'wallet_topup'
  | 'payment_success'
  | 'payment_failed'
  | 'refund_credited'
  | 'promo'
  | 'system';

export interface NotifyCustomerOptions {
  customerId: string;
  title: string;
  body: string;
  eventType: CustomerPushEventType;
  category?: CustomerNotificationCategory;
  rideId?: string | null;
  screen?: 'LiveTracking' | 'RideHistoryDetails' | 'Wallet' | 'Notifications';
  data?: Record<string, string | number | boolean | null | undefined>;
  io?: any;
}

export interface RegisterDeviceTokenInput {
  userId: string;
  userModel?: 'Customer' | 'Rider';
  token: string;
  platform?: string;
  tokenType?: 'fcm' | 'apns' | 'expo';
  deviceId?: string;
  deviceName?: string;
  appVersion?: string;
}

const INVALID_FCM_TOKEN_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

type SendMulticastFn = (message: MulticastMessage) => Promise<BatchResponse>;
let customSendMulticast: SendMulticastFn | null = null;

/**
 * Allows deterministic mocking of FCM dispatch inside automated integration tests.
 */
export function setPushMessagingSenderForTests(sender: SendMulticastFn | null): void {
  customSendMulticast = sender;
}

export function isValidDeviceTokenFormat(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (trimmed.length < 20 || trimmed.length > 4096) return false;
  if (/\s/.test(trimmed)) return false;
  return true;
}

function inferCategory(eventType: CustomerPushEventType): CustomerNotificationCategory {
  if (
    eventType === 'wallet_topup' ||
    eventType === 'payment_success' ||
    eventType === 'payment_failed' ||
    eventType === 'refund_credited'
  ) {
    return 'payout';
  }
  if (eventType === 'promo') return 'promo';
  if (eventType === 'system') return 'system';
  return 'ride';
}

function inferTargetScreen(
  eventType: CustomerPushEventType,
  explicitScreen?: NotifyCustomerOptions['screen']
): 'LiveTracking' | 'RideHistoryDetails' | 'Wallet' | 'Notifications' {
  if (explicitScreen) return explicitScreen;
  switch (eventType) {
    case 'ride_created':
    case 'ride_accepted':
    case 'driver_approaching':
    case 'driver_arrived':
    case 'ride_started':
    case 'drop_arrived':
      return 'LiveTracking';
    case 'ride_completed':
    case 'ride_cancelled':
      return 'RideHistoryDetails';
    case 'wallet_topup':
    case 'payment_success':
    case 'payment_failed':
    case 'refund_credited':
      return 'Wallet';
    default:
      return 'Notifications';
  }
}

function toFcmStringMap(payload: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && value !== null) {
      result[key] = typeof value === 'string' ? value : String(value);
    }
  }
  return result;
}

export async function registerCustomerDeviceToken(input: RegisterDeviceTokenInput) {
  const cleanToken = String(input.token || '').trim();
  if (!isValidDeviceTokenFormat(cleanToken)) {
    throw new Error('Invalid push notification device token format');
  }

  const userModel = input.userModel || 'Customer';
  const platform = ['android', 'ios', 'web'].includes(String(input.platform || '').toLowerCase())
    ? String(input.platform).toLowerCase()
    : 'android';
  const tokenType = ['fcm', 'apns', 'expo'].includes(String(input.tokenType || '').toLowerCase())
    ? (String(input.tokenType).toLowerCase() as 'fcm' | 'apns' | 'expo')
    : 'fcm';

  // If the same physical device generated a rotated token for this user, remove stale sibling tokens.
  if (input.deviceId) {
    await prisma.deviceToken
      .deleteMany({
        where: {
          userId: input.userId,
          userModel,
          deviceId: input.deviceId,
          NOT: { token: cleanToken },
        },
      })
      .catch(() => null);
  }

  const recordId = crypto.randomBytes(12).toString('hex');
  const saved = await prisma.deviceToken.upsert({
    where: { token: cleanToken },
    update: {
      userId: input.userId,
      userModel,
      customerId: userModel === 'Customer' ? input.userId : null,
      platform,
      tokenType,
      deviceId: input.deviceId || null,
      deviceName: input.deviceName || null,
      appVersion: input.appVersion || null,
      isActive: true,
      lastUsedAt: new Date(),
    },
    create: {
      id: recordId,
      userId: input.userId,
      userModel,
      customerId: userModel === 'Customer' ? input.userId : null,
      token: cleanToken,
      platform,
      tokenType,
      deviceId: input.deviceId || null,
      deviceName: input.deviceName || null,
      appVersion: input.appVersion || null,
      isActive: true,
      lastUsedAt: new Date(),
    },
  });

  return saved;
}

export async function unregisterCustomerDeviceToken(params: {
  userId: string;
  token?: string | null;
  deviceId?: string | null;
}) {
  const { userId, token, deviceId } = params;
  if (!userId) return { removedCount: 0 };

  const where: any = { userId };
  if (token && String(token).trim()) {
    where.token = String(token).trim();
  } else if (deviceId && String(deviceId).trim()) {
    where.deviceId = String(deviceId).trim();
  }

  const result = await prisma.deviceToken.deleteMany({ where });
  return { removedCount: result?.count ?? 0 };
}

/**
 * Persists an in-app notification record, emits a Socket.IO notification event,
 * and sends a Firebase Cloud Messaging push to all active customer FCM tokens.
 * Non-blocking: push errors are captured and recorded without failing business transactions.
 */
export async function notifyCustomer(options: NotifyCustomerOptions): Promise<{
  notification: any;
  sentCount: number;
  failedCount: number;
  cleanedInvalidTokens: string[];
  deliveryStatus: string;
}> {
  const { customerId, title, body, eventType, rideId, io } = options;
  if (!customerId) {
    return {
      notification: null,
      sentCount: 0,
      failedCount: 0,
      cleanedInvalidTokens: [],
      deliveryStatus: 'skipped',
    };
  }

  const category = options.category || inferCategory(eventType);
  const screen = inferTargetScreen(eventType, options.screen);
  const notificationId = crypto.randomBytes(12).toString('hex');

  const structuredData = {
    notificationId,
    event: eventType,
    type: eventType,
    category,
    rideId: rideId || null,
    screen,
    ...(options.data || {}),
  };

  let created: any = null;
  try {
    created = await prisma.notification.create({
      data: {
        id: notificationId,
        userId: String(customerId),
        userModel: 'Customer',
        rideId: rideId || null,
        title,
        body,
        type: category,
        data: structuredData,
        deliveryStatus: 'stored',
        isRead: false,
      },
    });
  } catch (dbErr: any) {
    console.warn('[PushNotificationService] Failed to persist notification record:', dbErr?.message || dbErr);
  }

  const clientNotification = created
    ? {
        ...created,
        _id: created.id,
        user: created.userId,
      }
    : {
        id: notificationId,
        _id: notificationId,
        userId: String(customerId),
        rideId: rideId || null,
        title,
        body,
        type: category,
        data: structuredData,
        isRead: false,
        createdAt: new Date().toISOString(),
      };

  // Emit real-time in-app Socket.IO notification & invalidate cached feed
  try {
    if (io) {
      io.to(String(customerId)).emit('notification', clientNotification);
    }
    await invalidateRouteCache('/api/profile/notifications*');
  } catch (_) {}

  // Respect explicit push opt-out if configured on customer record
  let pushEnabled = true;
  try {
    const customer = await prisma.customer.findUnique({
      where: { id: String(customerId) },
      select: { pushEnabled: true },
    });
    if (customer && customer.pushEnabled === false) {
      pushEnabled = false;
    }
  } catch (_) {}

  if (!pushEnabled) {
    if (created) {
      await prisma.notification
        .update({ where: { id: created.id }, data: { deliveryStatus: 'skipped' } })
        .catch(() => null);
    }
    return {
      notification: clientNotification,
      sentCount: 0,
      failedCount: 0,
      cleanedInvalidTokens: [],
      deliveryStatus: 'skipped',
    };
  }

  let deviceRecords: Array<{ token: string; tokenType?: string; platform?: string }> = [];
  try {
    deviceRecords = await prisma.deviceToken.findMany({
      where: {
        userId: String(customerId),
        userModel: 'Customer',
        isActive: true,
      },
      select: {
        token: true,
        tokenType: true,
        platform: true,
      },
    });
  } catch (tokenErr: any) {
    console.warn('[PushNotificationService] Failed reading device tokens:', tokenErr?.message || tokenErr);
  }

  const fcmTokens = Array.from(
    new Set(
      (deviceRecords || [])
        .filter((d) => d.token && (!d.tokenType || d.tokenType === 'fcm'))
        .map((d) => d.token.trim())
    )
  );

  if (fcmTokens.length === 0) {
    if (created) {
      await prisma.notification
        .update({ where: { id: created.id }, data: { deliveryStatus: 'no_tokens' } })
        .catch(() => null);
    }
    return {
      notification: clientNotification,
      sentCount: 0,
      failedCount: 0,
      cleanedInvalidTokens: [],
      deliveryStatus: 'no_tokens',
    };
  }

  const canSendLive = Boolean(customSendMulticast) || isFirebaseAdminConfigured();
  if (!canSendLive) {
    console.warn('[PushNotificationService] Firebase Admin service account keys incomplete; skipping remote FCM send.');
    if (created) {
      await prisma.notification
        .update({ where: { id: created.id }, data: { deliveryStatus: 'skipped' } })
        .catch(() => null);
    }
    return {
      notification: clientNotification,
      sentCount: 0,
      failedCount: 0,
      cleanedInvalidTokens: [],
      deliveryStatus: 'skipped',
    };
  }

  const message: MulticastMessage = {
    tokens: fcmTokens,
    notification: {
      title,
      body,
    },
    data: toFcmStringMap({
      ...structuredData,
      timestamp: new Date().toISOString(),
    }),
    android: {
      priority: 'high',
      notification: {
        channelId: category === 'ride' ? 'drivemate_rides' : 'drivemate_general',
        sound: 'default',
      },
    },
    apns: {
      payload: {
        aps: {
          sound: 'default',
          badge: 1,
        },
      },
    },
  };

  let sentCount = 0;
  let failedCount = 0;
  const cleanedInvalidTokens: string[] = [];

  try {
    const sender: SendMulticastFn = customSendMulticast
      ? customSendMulticast
      : (msg) => getFirebaseMessaging().sendEachForMulticast(msg);

    const response = await sender(message);
    sentCount = response.successCount || 0;
    failedCount = response.failureCount || 0;

    if (Array.isArray(response.responses)) {
      response.responses.forEach((resp, idx) => {
        if (!resp.success && resp.error?.code && INVALID_FCM_TOKEN_ERROR_CODES.has(resp.error.code)) {
          cleanedInvalidTokens.push(fcmTokens[idx]);
        }
      });
    }

    if (cleanedInvalidTokens.length > 0) {
      await prisma.deviceToken
        .deleteMany({
          where: {
            token: { in: cleanedInvalidTokens },
          },
        })
        .catch(() => null);
    }

    const deliveryStatus =
      sentCount > 0 && failedCount === 0
        ? 'sent'
        : sentCount > 0 && failedCount > 0
          ? 'partial'
          : 'failed';

    if (created) {
      await prisma.notification
        .update({ where: { id: created.id }, data: { deliveryStatus } })
        .catch(() => null);
    }

    return {
      notification: clientNotification,
      sentCount,
      failedCount,
      cleanedInvalidTokens,
      deliveryStatus,
    };
  } catch (err: any) {
    console.warn('[PushNotificationService] FCM dispatch error (non-fatal):', err?.message || err);
    if (created) {
      await prisma.notification
        .update({ where: { id: created.id }, data: { deliveryStatus: 'failed' } })
        .catch(() => null);
    }
    return {
      notification: clientNotification,
      sentCount: 0,
      failedCount: fcmTokens.length,
      cleanedInvalidTokens: [],
      deliveryStatus: 'failed',
    };
  }
}

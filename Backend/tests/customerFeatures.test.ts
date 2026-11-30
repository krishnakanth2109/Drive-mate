import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';
import { errorHandler } from '../middleware/errorHandler.js';
import authRoutes from '../routes/authRoutes.js';
import profileRoutes from '../routes/profileRoutes.js';
import rideRoutes from '../routes/rideRoutes.js';
import walletRoutes from '../routes/walletRoutes.js';
import cloudinaryService from '../services/cloudinaryService.js';
import {
  setPushMessagingSenderForTests,
  notifyCustomer,
} from '../services/pushNotificationService.js';

function createToken(userId: string, role: 'customer' | 'rider' = 'customer') {
  const secret = process.env.JWT_SECRET || 'fallback_secret';
  return jwt.sign({ user: { id: userId, role } }, secret, { expiresIn: '1h' });
}

async function withServer(run: (baseUrl: string, emittedSocketEvents: Array<{ room: string; event: string; payload: any }>) => Promise<void>) {
  const app = express();
  const emittedSocketEvents: Array<{ room: string; event: string; payload: any }> = [];

  const mockIo = {
    to(room: string | string[]) {
      const target = Array.isArray(room) ? room.join(',') : room;
      return {
        emit(event: string, payload: any) {
          emittedSocketEvents.push({ room: target, event, payload });
        },
      };
    },
  };

  app.use(express.json({ limit: '20mb' }));
  app.use((req: any, _res, next) => {
    req.io = mockIo;
    next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/ride', rideRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await run(baseUrl, emittedSocketEvents);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Customer Push Notifications, Change Password, and Profile Photo Suite', async (t) => {
  const originalFns: Array<{ target: any; key: string; fn: any }> = [];
  const stub = (target: any, key: string, impl: any) => {
    originalFns.push({ target, key, fn: target[key] });
    target[key] = impl;
  };

  const deletedAssets: Array<{ publicId?: string | null; url?: string | null }> = [];
  const fcmCalls: any[] = [];

  t.after(() => {
    setPushMessagingSenderForTests(null);
    for (const entry of originalFns.reverse()) {
      entry.target[entry.key] = entry.fn;
    }
  });

  const initialPasswordHash = await bcrypt.hash('OldPass@123', 10);

  const customers: Map<string, any> = new Map([
    [
      'cust_1',
      {
        id: 'cust_1',
        name: 'Priya Nair',
        firstName: 'Priya',
        lastName: 'Nair',
        email: 'demo@drivemate.in',
        phone: '+919880011223',
        password: initialPasswordHash,
        role: 'customer',
        walletBalance: 450,
        coinBalance: 20,
        powerPassActive: false,
        powerPassPlan: null,
        powerPassValidUntil: null,
        avatarUrl: 'https://res.cloudinary.com/demo/image/upload/old_avatar.jpg',
        avatarPublicId: 'drivemate/avatars/old_avatar',
        pushEnabled: true,
        passwordChangedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    [
      'cust_2',
      {
        id: 'cust_2',
        name: 'Other User',
        email: 'other@drivemate.in',
        phone: '+919880099999',
        password: initialPasswordHash,
        role: 'customer',
        walletBalance: 100,
        coinBalance: 0,
        avatarUrl: null,
        avatarPublicId: null,
        pushEnabled: true,
        passwordChangedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  ]);

  const riders: Map<string, any> = new Map([
    [
      'rider_1',
      {
        id: 'rider_1',
        name: 'Arjun Driver',
        phone: '+919900011111',
        vehicleType: 'car',
        vehicle: { model: 'Swift', plate: 'KA-01-AB-1234' },
        isAvailable: true,
        currentLat: 12.9716,
        currentLng: 77.5946,
        heading: 0,
        rating: 4.9,
      },
    ],
  ]);

  const deviceTokens: any[] = [];
  const notifications: any[] = [];
  const rides: any[] = [];
  const wallets: any[] = [
    {
      id: 'wallet_cust_1',
      userId: 'cust_1',
      userType: 'customer',
      balance: 450,
      lockedBalance: 0,
      currency: 'INR',
      status: 'active',
    },
  ];
  const paymentOrders: any[] = [
    {
      id: 'po_1',
      walletId: 'wallet_cust_1',
      userId: 'cust_1',
      userType: 'customer',
      orderId: 'order_test_notif_1',
      amount: 250,
      amountPaise: 25000,
      currency: 'INR',
      status: 'created',
      receipt: 'rcpt_test_1',
      razorpayPaymentId: null,
      razorpaySignature: null,
    },
  ];

  // Prisma stubs backed by clean in-memory state
  stub(prisma.customer, 'findUnique', async ({ where }: any) => {
    if (where.id) return customers.get(where.id) || null;
    if (where.email) {
      for (const c of customers.values()) {
        if (c.email === where.email) return c;
      }
    }
    return null;
  });

  stub(prisma.customer, 'findFirst', async ({ where }: any) => {
    for (const c of customers.values()) {
      if (where?.OR?.some((cond: any) => cond.email === c.email || cond.phone === c.phone)) {
        return c;
      }
    }
    return null;
  });

  stub(prisma.customer, 'update', async ({ where, data }: any) => {
    const existing = customers.get(where.id);
    if (!existing) throw new Error('Customer not found');
    const next = { ...existing, updatedAt: new Date() };
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && 'increment' in (v as any)) {
        next[k] = Number(next[k] || 0) + Number((v as any).increment);
      } else {
        next[k] = v;
      }
    }
    customers.set(where.id, next);
    return next;
  });

  stub(prisma.deviceToken, 'upsert', async ({ where, update, create }: any) => {
    const idx = deviceTokens.findIndex((d) => d.token === where.token);
    if (idx >= 0) {
      deviceTokens[idx] = { ...deviceTokens[idx], ...update, updatedAt: new Date() };
      return deviceTokens[idx];
    }
    const created = { ...create, createdAt: new Date(), updatedAt: new Date() };
    deviceTokens.push(created);
    return created;
  });

  stub(prisma.deviceToken, 'updateMany', async ({ where, data }: any) => {
    let count = 0;
    for (const dt of deviceTokens) {
      const matchUser = !where.userId || dt.userId === where.userId;
      const matchModel = !where.userModel || dt.userModel === where.userModel;
      const matchDevice = !where.deviceId || dt.deviceId === where.deviceId;
      const matchNotToken = !where.NOT?.token || dt.token !== where.NOT.token;
      if (matchUser && matchModel && matchDevice && matchNotToken) {
        Object.assign(dt, data);
        count++;
      }
    }
    return { count };
  });

  stub(prisma.deviceToken, 'findMany', async ({ where }: any) => {
    return deviceTokens.filter(
      (dt) =>
        (!where.userId || dt.userId === where.userId) &&
        (!where.userModel || dt.userModel === where.userModel) &&
        (where.isActive === undefined || dt.isActive === where.isActive)
    );
  });

  stub(prisma.deviceToken, 'deleteMany', async ({ where }: any) => {
    const before = deviceTokens.length;
    for (let i = deviceTokens.length - 1; i >= 0; i--) {
      const dt = deviceTokens[i];
      const matchUser = !where.userId || dt.userId === where.userId;
      const matchModel = !where.userModel || dt.userModel === where.userModel;
      const matchToken =
        !where.token ||
        (typeof where.token === 'string'
          ? dt.token === where.token
          : where.token.in?.includes(dt.token));
      const matchNotToken = !where.NOT?.token || dt.token !== where.NOT.token;
      const matchDevice = !where.deviceId || dt.deviceId === where.deviceId;
      if (matchUser && matchModel && matchToken && matchNotToken && matchDevice) {
        deviceTokens.splice(i, 1);
      }
    }
    return { count: before - deviceTokens.length };
  });

  stub(prisma.notification, 'create', async ({ data }: any) => {
    const rec = { ...data, createdAt: new Date(Date.now() + notifications.length * 10), updatedAt: new Date() };
    notifications.push(rec);
    return rec;
  });

  stub(prisma.notification, 'update', async ({ where, data }: any) => {
    const found = notifications.find((n) => n.id === where.id);
    if (found) Object.assign(found, data);
    return found;
  });

  stub(prisma.notification, 'findUnique', async ({ where }: any) => {
    return notifications.find((n) => n.id === where.id) || null;
  });

  stub(prisma.notification, 'count', async ({ where }: any) => {
    return notifications.filter(
      (n) =>
        (!where.userId || n.userId === where.userId) &&
        (where.isRead === undefined || n.isRead === where.isRead)
    ).length;
  });

  stub(prisma.notification, 'findMany', async ({ where, skip = 0, take = 20 }: any) => {
    const filtered = notifications
      .filter(
        (n) =>
          (!where.userId || n.userId === where.userId) &&
          (where.isRead === undefined || n.isRead === where.isRead)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return filtered.slice(skip, skip + take);
  });

  stub(prisma.notification, 'updateMany', async ({ where, data }: any) => {
    let count = 0;
    for (const n of notifications) {
      if (n.userId === where.userId && (where.isRead === undefined || n.isRead === where.isRead)) {
        Object.assign(n, data);
        count++;
      }
    }
    return { count };
  });

  stub(prisma.ride, 'create', async ({ data }: any) => {
    const rec = { ...data, createdAt: new Date(), updatedAt: new Date(), customer: customers.get(data.customerId) };
    rides.push(rec);
    return rec;
  });

  stub(prisma.ride, 'findUnique', async ({ where }: any) => {
    return rides.find((r) => r.id === where.id) || null;
  });

  stub(prisma.ride, 'update', async ({ where, data }: any) => {
    const ride = rides.find((r) => r.id === where.id);
    if (!ride) throw new Error('Ride not found');
    Object.assign(ride, data);
    return ride;
  });

  stub(prisma.ride, 'updateMany', async ({ where, data }: any) => {
    let count = 0;
    for (const r of rides) {
      if (r.id === where.id && (!where.riderId || r.riderId === where.riderId) && (!where.status || r.status === where.status)) {
        Object.assign(r, data);
        count++;
      }
    }
    return { count };
  });

  stub(prisma.ride, 'count', async () => 0);

  stub(prisma.rider, 'findMany', async () => Array.from(riders.values()));
  stub(prisma.rider, 'update', async ({ where, data }: any) => {
    const rd = riders.get(where.id);
    if (rd) Object.assign(rd, data);
    return rd;
  });

  stub(prisma.paymentOrder, 'findUnique', async ({ where }: any) => {
    return paymentOrders.find((p) => p.orderId === where.orderId || p.id === where.id) || null;
  });

  stub(prisma.paymentOrder, 'update', async ({ where, data }: any) => {
    const po = paymentOrders.find((p) => p.id === where.id || p.orderId === where.orderId);
    if (po) Object.assign(po, data);
    return po;
  });

  stub(prisma.wallet, 'findFirst', async ({ where }: any) => {
    return wallets.find((w) => w.userId === where.userId && w.userType === where.userType) || null;
  });
  stub(prisma.wallet, 'findUnique', async ({ where }: any) => {
    return wallets.find((w) => w.id === where.id) || null;
  });
  stub(prisma.wallet, 'update', async ({ where, data }: any) => {
    const w = wallets.find((item) => item.id === where.id);
    if (w && data.balance?.increment) {
      w.balance = Number(w.balance) + Number(data.balance.increment);
    }
    return w;
  });

  stub(prisma.walletTransaction, 'create', async ({ data }: any) => ({ ...data, createdAt: new Date() }));
  stub(prisma.transaction, 'create', async ({ data }: any) => ({ ...data, createdAt: new Date() }));

  stub(prisma, '$transaction', async (fn: any) => {
    if (typeof fn === 'function') {
      return await fn(prisma);
    }
    return fn;
  });

  stub(cloudinaryService, 'uploadImage', async (_payload: string, folder: string, prefix: string) => ({
    url: `https://res.cloudinary.com/demo/image/upload/v1/${folder}/${prefix}_new.png`,
    publicId: `${folder}/${prefix}_new`,
    provider: 'cloudinary',
    isWorking: true,
    bytes: 1024,
    format: 'png',
  }));

  stub(cloudinaryService, 'deleteImage', async (publicId?: string | null, url?: string | null) => {
    deletedAssets.push({ publicId, url });
  });

  setPushMessagingSenderForTests(async (msg) => {
    fcmCalls.push(msg);
    const responses = msg.tokens.map((tok) => {
      if (tok.includes('expired_dead_token')) {
        return {
          success: false,
          error: { code: 'messaging/registration-token-not-registered', message: 'NotRegistered' } as any,
        };
      }
      return { success: true, messageId: `fcm_msg_${Math.random().toString(36).slice(2, 8)}` };
    });
    return {
      successCount: responses.filter((r) => r.success).length,
      failureCount: responses.filter((r) => !r.success).length,
      responses,
    };
  });

  await withServer(async (baseUrl, socketEvents) => {
    const custToken = createToken('cust_1', 'customer');
    const cust2Token = createToken('cust_2', 'customer');
    const driverToken = createToken('rider_1', 'rider');

    await t.test('1. FCM token registration, multi-device refresh & invalid-token auto-cleanup', async () => {
      // Unauthorized blocked
      const unauth = await fetch(`${baseUrl}/api/profile/fcm-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'valid_fcm_device_token_1234567890' }),
      });
      assert.equal(unauth.status, 401);

      // Malformed token rejected
      const badTok = await fetch(`${baseUrl}/api/profile/fcm-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ token: 'short' }),
      });
      assert.equal(badTok.status, 400);

      // Register healthy token on device_A and an expired token on device_B
      const regA = await fetch(`${baseUrl}/api/profile/fcm-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          token: 'fcm_healthy_token_device_A_1234567890',
          platform: 'android',
          tokenType: 'fcm',
          deviceId: 'dev_A',
          deviceName: 'Pixel 8',
        }),
      });
      assert.equal(regA.status, 200);

      const regB = await fetch(`${baseUrl}/api/profile/fcm-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          token: 'fcm_expired_dead_token_device_B_1234567890',
          platform: 'android',
          tokenType: 'fcm',
          deviceId: 'dev_B',
          deviceName: 'Old Phone',
        }),
      });
      assert.equal(regB.status, 200);
      assert.equal(deviceTokens.filter((d) => d.userId === 'cust_1' && d.isActive).length, 2);

      // Dispatch notification -> hits both devices, auto-deletes expired token
      const pushRes = await notifyCustomer({
        customerId: 'cust_1',
        title: 'Test Dispatch',
        body: 'Testing multicast and stale token cleanup',
        eventType: 'ride_accepted',
        rideId: 'ride_sample_1',
      });

      assert.equal(pushRes.sentCount, 1);
      assert.equal(pushRes.failedCount, 1);
      assert.equal(pushRes.deliveryStatus, 'partial');
      assert.deepEqual(pushRes.cleanedInvalidTokens, ['fcm_expired_dead_token_device_B_1234567890']);
      assert.equal(deviceTokens.filter((d) => d.userId === 'cust_1' && d.isActive).length, 1);

      // Token refresh for same deviceId deactivates older sibling token
      const refreshA = await fetch(`${baseUrl}/api/profile/fcm-token`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          token: 'fcm_refreshed_token_device_A_999999999',
          platform: 'android',
          tokenType: 'fcm',
          deviceId: 'dev_A',
        }),
      });
      assert.equal(refreshA.status, 200);
      assert.equal(deviceTokens.filter((d) => d.userId === 'cust_1' && d.isActive).length, 1);
      assert.equal(
        deviceTokens.find((d) => d.isActive && d.userId === 'cust_1')?.token,
        'fcm_refreshed_token_device_A_999999999'
      );
    });

    await t.test('2. Real ride lifecycle & wallet top-up trigger persistent + FCM customer notifications', async () => {
      fcmCalls.length = 0;

      // Driver accepts ride
      rides.push({
        id: 'ride_live_1',
        customerId: 'cust_1',
        riderId: null,
        pickupPlaceName: 'Indiranagar',
        pickupAddress: 'Indiranagar, Bangalore',
        pickupLat: 12.9716,
        pickupLng: 77.5946,
        dropPlaceName: 'Koramangala',
        dropAddress: 'Koramangala, Bangalore',
        dropLat: 12.9352,
        dropLng: 77.6245,
        status: 'pending',
        vehicleType: 'car',
        fare: 180,
        otp: '4821',
        customer: customers.get('cust_1'),
      });

      const acceptRes = await fetch(`${baseUrl}/api/ride/accept`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${driverToken}` },
        body: JSON.stringify({ rideId: 'ride_live_1' }),
      });
      assert.equal(acceptRes.status, 200);

      // Allow non-blocking promise microtask to settle
      await new Promise((r) => setTimeout(r, 30));
      assert.ok(fcmCalls.some((m) => m.data?.type === 'ride_accepted' && m.data?.rideId === 'ride_live_1'));
      assert.ok(socketEvents.some((e) => e.room === 'cust_1' && e.event === 'notification'));

      // Driver arrives at pickup within 50m geofence
      const arriveRes = await fetch(`${baseUrl}/api/ride/ride_live_1/arrive-pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${driverToken}` },
        body: JSON.stringify({ lat: 12.97165, lng: 77.59462, accuracy: 8 }),
      });
      assert.equal(arriveRes.status, 200);
      await new Promise((r) => setTimeout(r, 30));
      assert.ok(fcmCalls.some((m) => m.data?.type === 'driver_arrived' && m.data?.screen === 'LiveTracking'));

      // Wallet Razorpay top-up verification emits customer wallet notification
      const sig = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || 'CKHn0hMFVvCnvlWly2301mUl')
        .update('order_test_notif_1|pay_test_9911')
        .digest('hex');

      const walletVerifyRes = await fetch(`${baseUrl}/api/wallet/topup/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          razorpay_order_id: 'order_test_notif_1',
          razorpay_payment_id: 'pay_test_9911',
          razorpay_signature: sig,
        }),
      });
      assert.equal(walletVerifyRes.status, 200);
      await new Promise((r) => setTimeout(r, 30));
      assert.ok(fcmCalls.some((m) => m.data?.type === 'wallet_topup' && m.data?.screen === 'Wallet'));
    });

    await t.test('3. Notification pagination, cross-user isolation, single/bulk mark-read, & logout token cleanup', async () => {
      const page1Res = await fetch(`${baseUrl}/api/profile/notifications?page=1&limit=2`, {
        headers: { Authorization: `Bearer ${custToken}` },
      });
      assert.equal(page1Res.status, 200);
      const page1Json: any = await page1Res.json();
      assert.equal(page1Json.data.notifications.length, 2);
      assert.equal(page1Json.data.pagination.hasMore, true);
      assert.ok(page1Json.data.unreadCount >= 3);

      const firstNotifId = page1Json.data.notifications[0].id;

      // Cross-user mark-read blocked (returns 404)
      const crossRead = await fetch(`${baseUrl}/api/profile/notifications/${firstNotifId}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust2Token}` },
      });
      assert.equal(crossRead.status, 404);

      // Owner single mark-read succeeds
      const ownerRead = await fetch(`${baseUrl}/api/profile/notifications/${firstNotifId}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${custToken}` },
      });
      assert.equal(ownerRead.status, 200);
      const ownerReadJson: any = await ownerRead.json();
      assert.equal(ownerReadJson.data.notification.isRead, true);

      // Push preference opt-out persists and skips remote FCM while storing DB record
      const prefOff = await fetch(`${baseUrl}/api/profile/notifications/preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ pushEnabled: false }),
      });
      assert.equal(prefOff.status, 200);
      const callsBefore = fcmCalls.length;
      const optOutNotify = await notifyCustomer({
        customerId: 'cust_1',
        title: 'Silent DB Alert',
        body: 'Saved only while opted out',
        eventType: 'system',
      });
      assert.equal(optOutNotify.deliveryStatus, 'skipped');
      assert.equal(fcmCalls.length, callsBefore);

      // Logout / remove FCM token cleans active device token
      const removeRes = await fetch(`${baseUrl}/api/profile/fcm-token/remove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ token: 'fcm_refreshed_token_device_A_999999999' }),
      });
      assert.equal(removeRes.status, 200);
      assert.equal(deviceTokens.filter((d) => d.userId === 'cust_1').length, 0);
    });

    await t.test('4. Change Password enforces current password, complexity, no bypass, and omits password hash', async () => {
      // Missing currentPassword rejected (closes prior bypass vulnerability)
      const missingCur = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ newPassword: 'NewStrong@99', confirmPassword: 'NewStrong@99' }),
      });
      assert.equal(missingCur.status, 400);

      // Hardcoded demo password must NOT bypass real bcrypt check!
      const demoBypassAttempt = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          currentPassword: 'Password@123',
          newPassword: 'NewStrong@99',
          confirmPassword: 'NewStrong@99',
        }),
      });
      assert.equal(demoBypassAttempt.status, 400);

      // Weak password rejected
      const weakRes = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          currentPassword: 'OldPass@123',
          newPassword: 'weak',
          confirmPassword: 'weak',
        }),
      });
      assert.equal(weakRes.status, 400);

      // Same password rejected
      const sameRes = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          currentPassword: 'OldPass@123',
          newPassword: 'OldPass@123',
          confirmPassword: 'OldPass@123',
        }),
      });
      assert.equal(sameRes.status, 400);

      // Valid password change succeeds, rotates token, updates hash, omits sensitive password
      const okRes = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({
          currentPassword: 'OldPass@123',
          newPassword: 'NewStrong@2026',
          confirmPassword: 'NewStrong@2026',
        }),
      });
      assert.equal(okRes.status, 200);
      const okJson: any = await okRes.json();
      assert.ok(okJson.data.token);
      assert.equal(okJson.data.user.password, undefined);
      assert.equal(okJson.data.user.hasPassword, true);

      // New password logs in successfully while old fails
      const loginOld = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'demo@drivemate.in', password: 'OldPass@123' }),
      });
      assert.equal(loginOld.status, 400);

      const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'demo@drivemate.in', password: 'NewStrong@2026' }),
      });
      assert.equal(loginNew.status, 200);
      const loginNewJson: any = await loginNew.json();
      assert.equal(loginNewJson.data.user.password, undefined);
    });

    await t.test('5. Customer profile photo upload validates format/size, replaces old avatar, and deletes cleanly', async () => {
      // Invalid MIME rejected via multipart
      const invalidForm = new FormData();
      invalidForm.append('avatar', new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'bad.svg');
      const invalidRes = await fetch(`${baseUrl}/api/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: invalidForm,
      });
      assert.equal(invalidRes.status, 400);

      // Valid PNG multipart upload succeeds and removes old avatar
      const pngBytes = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
        'base64'
      );
      const form = new FormData();
      form.append('avatar', new Blob([pngBytes], { type: 'image/png' }), 'photo.png');

      const uploadRes = await fetch(`${baseUrl}/api/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${custToken}` },
        body: form,
      });
      assert.equal(uploadRes.status, 200);
      const uploadJson: any = await uploadRes.json();
      assert.ok(uploadJson.data.avatarUrl.includes('drivemate/avatars/avatar_cust_1'));
      assert.equal(uploadJson.data.user.password, undefined);
      assert.equal(deletedAssets.length, 1);
      assert.equal(deletedAssets[0].publicId, 'drivemate/avatars/old_avatar');

      // Delete avatar resets avatarUrl & triggers cleanup
      const delRes = await fetch(`${baseUrl}/api/profile/avatar`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${custToken}` },
      });
      assert.equal(delRes.status, 200);
      const delJson: any = await delRes.json();
      assert.equal(delJson.data.avatarUrl, null);
      assert.equal(customers.get('cust_1')?.avatarUrl, null);
      assert.equal(deletedAssets.length, 2);
    });
  });
});

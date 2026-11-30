import { Response } from 'express';
import crypto from 'crypto';
import { prisma } from '../config/prisma.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { getAuthoritativeWallet } from '../services/walletService.js';
import cloudinaryService from '../services/cloudinaryService.js';
import {
  registerCustomerDeviceToken,
  unregisterCustomerDeviceToken,
  isValidDeviceTokenFormat,
} from '../services/pushNotificationService.js';
import { sanitizeCustomer } from './communityAuthController.js';
import { ALLOWED_AVATAR_MIME_TYPES, MAX_AVATAR_BYTES } from '../middleware/avatarUpload.js';
import { invalidateRouteCache } from '../middleware/cacheMiddleware.js';

export const getPaymentMethods = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const methods = await prisma.paymentMethod.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });

  const formattedMethods = methods.map((m) => ({
    ...m,
    _id: m.id,
    user: m.userId,
  }));

  res.status(200).json(new ApiResponse(200, formattedMethods, 'Payment methods fetched successfully'));
});

export const addPaymentMethod = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const { type, provider, last4, accountNumber, ifscOrRouting } = req.body;
  if (!type || !provider) {
    throw new ApiError(400, 'Type and provider are required');
  }

  const id = crypto.randomBytes(12).toString('hex');
  const method = await prisma.paymentMethod.create({
    data: {
      id,
      userId,
      userModel: 'Customer',
      type,
      provider,
      last4: last4 || null,
      accountNumber: accountNumber || null,
      ifscOrRouting: ifscOrRouting || null,
    },
  });

  res.status(201).json(
    new ApiResponse(
      201,
      {
        ...method,
        _id: method.id,
        user: method.userId,
      },
      'Payment method added successfully'
    )
  );
});

export const getBalances = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const [customer, authWallet] = await Promise.all([
    prisma.customer.findUnique({
      where: { id: userId },
      select: {
        id: true,
        walletBalance: true,
        coinBalance: true,
        powerPassActive: true,
        powerPassPlan: true,
        powerPassValidUntil: true,
      },
    }),
    getAuthoritativeWallet(userId, 'customer').catch(() => null),
  ]);

  if (!customer) throw new ApiError(404, 'Customer not found');

  const responseData = {
    _id: customer.id,
    walletBalance: authWallet ? Number(authWallet.balance) : Number(customer.walletBalance),
    coinBalance: customer.coinBalance,
    powerPass: {
      isActive: customer.powerPassActive,
      planName: customer.powerPassPlan,
      validUntil: customer.powerPassValidUntil,
    },
  };

  res.status(200).json(new ApiResponse(200, responseData, 'Balances fetched successfully'));
});

export const addWalletBalance = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const { amount } = req.body;
  const numAmount = Number(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new ApiError(400, 'Valid positive amount is required');
  }

  const customer = await prisma.customer.findUnique({
    where: { id: userId },
  });
  if (!customer) throw new ApiError(404, 'Customer not found');

  const transactionId = crypto.randomBytes(12).toString('hex');

  const [updatedCustomer] = await prisma.$transaction([
    prisma.customer.update({
      where: { id: userId },
      data: {
        walletBalance: {
          increment: numAmount,
        },
      },
    }),
    prisma.transaction.create({
      data: {
        id: transactionId,
        userId,
        userModel: 'Customer',
        type: 'credit',
        amount: numAmount,
        currency: 'INR',
        description: 'Wallet top-up',
      },
    }),
  ]);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        balance: Number(updatedCustomer.walletBalance),
      },
      'Added successfully'
    )
  );
});

export const getTransactions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const { currency } = req.query;
  const where: any = { userId };
  if (currency && typeof currency === 'string') {
    where.currency = currency;
  }

  const transactions = await prisma.transaction.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });

  const formatted = transactions.map((t) => ({
    ...t,
    _id: t.id,
    user: t.userId,
    amount: Number(t.amount),
  }));

  res.status(200).json(new ApiResponse(200, formatted, 'Transactions fetched successfully'));
});

export const getRewards = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const rewards = await prisma.reward.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });

  const formatted = rewards.map((r) => ({
    ...r,
    _id: r.id,
    user: r.userId,
    discountValue: Number(r.discountValue),
    progress: Number(r.progress),
    target: Number(r.target),
    rewardAmount: Number(r.rewardAmount),
  }));

  res.status(200).json(new ApiResponse(200, formatted, 'Rewards fetched successfully'));
});

export const getNotifications = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const page = Math.max(parseInt(String(req.query.page || '1'), 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(String(req.query.limit || '20'), 10) || 20, 1), 100);
  const unreadOnly = String(req.query.unreadOnly || 'false').toLowerCase() === 'true';

  const whereClause: any = { userId: String(userId) };
  if (unreadOnly) {
    whereClause.isRead = false;
  }

  const [total, unreadCount, notifications] = await Promise.all([
    prisma.notification.count({ where: whereClause }),
    prisma.notification.count({ where: { userId: String(userId), isRead: false } }),
    prisma.notification.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const formatted = notifications.map((n) => ({
    ...n,
    _id: n.id,
    user: n.userId,
  }));

  res.status(200).json(
    new ApiResponse(
      200,
      {
        notifications: formatted,
        unreadCount,
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasMore: page < totalPages,
        },
      },
      'Notifications fetched successfully'
    )
  );
});

export const markNotificationsRead = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const result = await prisma.notification.updateMany({
    where: { userId: String(userId), isRead: false },
    data: { isRead: true },
  });

  await invalidateRouteCache('/api/profile/notifications*').catch(() => null);

  res.status(200).json(
    new ApiResponse(200, { modifiedCount: result?.count ?? 0, unreadCount: 0 }, 'All marked as read')
  );
});

export const markNotificationReadById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const notificationId = String(req.params.id || '');
  if (!notificationId) throw new ApiError(400, 'Notification ID is required');

  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!existing || existing.userId !== String(userId)) {
    throw new ApiError(404, 'Notification not found');
  }

  const updated = existing.isRead
    ? existing
    : await prisma.notification.update({
        where: { id: notificationId },
        data: { isRead: true },
      });

  const unreadCount = await prisma.notification.count({
    where: { userId: String(userId), isRead: false },
  });

  await invalidateRouteCache('/api/profile/notifications*').catch(() => null);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        notification: { ...updated, _id: updated.id, user: updated.userId },
        unreadCount,
      },
      'Notification marked as read'
    )
  );
});

export const updateNotificationPreferences = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const { pushEnabled } = req.body || {};
  if (typeof pushEnabled !== 'boolean') {
    throw new ApiError(400, 'pushEnabled boolean value is required');
  }

  const updated = await prisma.customer.update({
    where: { id: String(userId) },
    data: { pushEnabled },
  });

  res.status(200).json(
    new ApiResponse(
      200,
      { pushEnabled: updated.pushEnabled, user: sanitizeCustomer(updated) },
      `Push notifications ${updated.pushEnabled ? 'enabled' : 'disabled'}`
    )
  );
});

export const registerFcmToken = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const { token, platform, tokenType, deviceId, deviceName, appVersion } = req.body || {};
  if (!isValidDeviceTokenFormat(token)) {
    throw new ApiError(400, 'A valid non-empty device push token is required');
  }

  const saved = await registerCustomerDeviceToken({
    userId: String(userId),
    userModel: req.user?.role === 'rider' ? 'Rider' : 'Customer',
    token: String(token).trim(),
    platform,
    tokenType,
    deviceId,
    deviceName,
    appVersion,
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        id: saved.id,
        platform: saved.platform,
        tokenType: saved.tokenType,
        deviceId: saved.deviceId,
        deviceName: saved.deviceName,
        isActive: saved.isActive,
        lastUsedAt: saved.lastUsedAt,
      },
      'Push notification device token registered'
    )
  );
});

export const removeFcmToken = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const token = (req.body?.token || req.query?.token || '') as string;
  const deviceId = (req.body?.deviceId || req.query?.deviceId || '') as string;

  const result = await unregisterCustomerDeviceToken({
    userId: String(userId),
    token: token || undefined,
    deviceId: deviceId || undefined,
  });

  res.status(200).json(
    new ApiResponse(200, result, 'Push notification device token removed')
  );
});

export const uploadProfileAvatar = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const customer = await prisma.customer.findUnique({
    where: { id: String(userId) },
  });
  if (!customer) throw new ApiError(404, 'Customer account not found');

  let uploadPayload = '';

  if (req.file && req.file.buffer) {
    const mime = (req.file.mimetype || 'image/jpeg').toLowerCase();
    if (!ALLOWED_AVATAR_MIME_TYPES.includes(mime)) {
      throw new ApiError(400, 'Invalid image format. Allowed formats: JPG, JPEG, PNG, WEBP, HEIC.');
    }
    if (req.file.size > MAX_AVATAR_BYTES) {
      throw new ApiError(400, 'Profile photo must be 5 MB or smaller.');
    }
    uploadPayload = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
  } else {
    const rawBase64 = req.body?.base64Image || req.body?.image;
    if (!rawBase64 || typeof rawBase64 !== 'string') {
      throw new ApiError(400, 'Profile photo file or valid image data is required.');
    }
    const match = rawBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s);
    if (!match) {
      throw new ApiError(400, 'Image must be a valid JPEG, PNG, WEBP, or HEIC base64 data URI.');
    }
    const mime = match[1].toLowerCase();
    if (!ALLOWED_AVATAR_MIME_TYPES.includes(mime)) {
      throw new ApiError(400, 'Invalid image format. Allowed formats: JPG, JPEG, PNG, WEBP, HEIC.');
    }
    const estimatedBytes = Buffer.byteLength(match[2], 'base64');
    if (estimatedBytes > MAX_AVATAR_BYTES) {
      throw new ApiError(400, 'Profile photo must be 5 MB or smaller.');
    }
    uploadPayload = rawBase64;
  }

  const uploaded = await cloudinaryService.uploadImage(
    uploadPayload,
    'drivemate/avatars',
    `avatar_${String(userId)}`
  );

  // Clean up previous avatar asset if one existed and is distinct from the newly created path
  if (customer.avatarUrl && customer.avatarUrl !== uploaded.url) {
    await cloudinaryService.deleteImage(customer.avatarPublicId, customer.avatarUrl);
  }

  const updated = await prisma.customer.update({
    where: { id: String(userId) },
    data: {
      avatarUrl: uploaded.url,
      avatarPublicId: uploaded.publicId,
    },
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        avatarUrl: updated.avatarUrl,
        provider: uploaded.provider,
        user: sanitizeCustomer(updated),
      },
      'Profile photo updated successfully.'
    )
  );
});

export const deleteProfileAvatar = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const customer = await prisma.customer.findUnique({
    where: { id: String(userId) },
  });
  if (!customer) throw new ApiError(404, 'Customer account not found');

  if (customer.avatarUrl || customer.avatarPublicId) {
    await cloudinaryService.deleteImage(customer.avatarPublicId, customer.avatarUrl);
  }

  const updated = await prisma.customer.update({
    where: { id: String(userId) },
    data: {
      avatarUrl: null,
      avatarPublicId: null,
    },
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        avatarUrl: null,
        user: sanitizeCustomer(updated),
      },
      'Profile photo removed successfully.'
    )
  );
});

export const getClaims = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const claims = await prisma.claim.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });

  const formatted = claims.map((c) => ({
    ...c,
    _id: c.id,
    user: c.userId,
  }));

  res.status(200).json(new ApiResponse(200, formatted, 'Claims fetched successfully'));
});

export const addClaim = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const { type, description, rideId } = req.body;
  if (!type || !description) {
    throw new ApiError(400, 'Type and description are required');
  }

  const id = crypto.randomBytes(12).toString('hex');
  const claim = await prisma.claim.create({
    data: {
      id,
      userId,
      userModel: 'Customer',
      type,
      description,
      rideId: rideId || null,
      status: 'open',
    },
  });

  res.status(201).json(
    new ApiResponse(
      201,
      {
        ...claim,
        _id: claim.id,
        user: claim.userId,
      },
      'Claim added successfully'
    )
  );
});

export const subscribePowerPass = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id || req.user?._id;
  if (!userId) throw new ApiError(401, 'Unauthorized');

  const customer = await prisma.customer.findUnique({
    where: { id: userId },
  });
  if (!customer) throw new ApiError(404, 'Customer not found');

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + 30);

  const updatedCustomer = await prisma.customer.update({
    where: { id: userId },
    data: {
      powerPassActive: true,
      powerPassPlan: 'Monthly Power Pass',
      powerPassValidUntil: validUntil,
    },
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        powerPass: {
          isActive: updatedCustomer.powerPassActive,
          planName: updatedCustomer.powerPassPlan,
          validUntil: updatedCustomer.powerPassValidUntil,
        },
      },
      'Subscribed to Power Pass'
    )
  );
});

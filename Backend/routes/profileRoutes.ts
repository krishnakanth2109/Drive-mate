import express, { Router } from 'express';
import authMiddleware from '../middleware/auth.js';
import {
  getPaymentMethods,
  addPaymentMethod,
  getBalances,
  addWalletBalance,
  getTransactions,
  getRewards,
  getNotifications,
  markNotificationsRead,
  markNotificationReadById,
  updateNotificationPreferences,
  registerFcmToken,
  removeFcmToken,
  uploadProfileAvatar,
  deleteProfileAvatar,
  getClaims,
  addClaim,
  subscribePowerPass,
} from '../controllers/profileController.js';
import { cacheMiddleware } from '../middleware/cacheMiddleware.js';
import { avatarUploadMiddleware } from '../middleware/avatarUpload.js';
import { standardApiLimiter } from '../middleware/rateLimitMiddleware.js';

const router: Router = express.Router();

router.use(authMiddleware);

// Wallet & Payment Methods
router.get('/payment-methods', cacheMiddleware(120), getPaymentMethods);
router.post('/payment-methods', addPaymentMethod);
router.get('/balances', cacheMiddleware(60), getBalances);
router.post('/wallet/add', addWalletBalance);

// Transactions
router.get('/transactions', cacheMiddleware(120), getTransactions);

// Rewards
router.get('/rewards', cacheMiddleware(300), getRewards);

// Notifications (live paginated feed + single & bulk read state + preferences)
router.get('/notifications', getNotifications);
router.put('/notifications/mark-read', markNotificationsRead);
router.put('/notifications/preferences', updateNotificationPreferences);
router.put('/notifications/:id/read', markNotificationReadById);

// Firebase Cloud Messaging (FCM) Device Token Management
router.post('/fcm-token', standardApiLimiter, registerFcmToken);
router.put('/fcm-token', standardApiLimiter, registerFcmToken);
router.delete('/fcm-token', removeFcmToken);
router.post('/fcm-token/remove', removeFcmToken);

// Customer Profile Photo Upload / Removal
router.post('/avatar', avatarUploadMiddleware, uploadProfileAvatar);
router.delete('/avatar', deleteProfileAvatar);

// Claims
router.get('/claims', cacheMiddleware(300), getClaims);
router.post('/claims', addClaim);

// Power Pass
router.post('/power-pass/subscribe', subscribePowerPass);

export default router;

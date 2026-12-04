import React, { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCustomer } from '../../../context/CustomerContext';
import { useToast } from '../../../context/ToastContext';
import { socket } from '../../../services/api';
import { flushPendingNavigation } from '../../../app/navigation/navigationRef';
import {
  getNotificationsModule,
  registerForCustomerPushNotifications,
  syncRefreshedPushToken,
  handleNotificationResponse,
  markPushNotificationSeen,
} from '../services/pushNotificationService';

export const PushNotificationBridge: React.FC = () => {
  const { isLoggedIn, currentUser, checkAndRestoreSession } = useCustomer();
  const { showToast } = useToast();

  // Ensure session state in CustomerContext catches existing AsyncStorage login on cold start
  useEffect(() => {
    (async () => {
      if (!isLoggedIn) {
        const token = await AsyncStorage.getItem('token');
        if (token) {
          await checkAndRestoreSession();
        }
      }
    })();
  }, [isLoggedIn, checkAndRestoreSession]);

  // Register device FCM token & check cold-start (terminated state) notification tap once authenticated
  useEffect(() => {
    if (!isLoggedIn) return;

    let cancelled = false;
    (async () => {
      const Notifications = getNotificationsModule();
      if (!Notifications) return;

      if (currentUser?.pushEnabled !== false) {
        await registerForCustomerPushNotifications({ promptPermission: true });
      }
      if (cancelled) return;

      const lastResponse = await Notifications.getLastNotificationResponseAsync().catch(() => null);
      if (lastResponse && !cancelled) {
        await handleNotificationResponse(lastResponse);
        flushPendingNavigation();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn, currentUser?.pushEnabled]);

  // Subscribe to foreground, tap, token-refresh, and deduplicated realtime notification events
  useEffect(() => {
    const Notifications = getNotificationsModule();

    const receivedSub = Notifications
      ? Notifications.addNotificationReceivedListener((notification) => {
          const content = notification?.request?.content;
          const data = (content?.data || {}) as Record<string, any>;
          const dedupId = String(data?.notificationId || notification?.request?.identifier || '');
          if (dedupId && markPushNotificationSeen(dedupId)) {
            return;
          }

          if (content?.title || content?.body) {
            const category = String(data?.category || data?.type || '');
            const toastType =
              category === 'payment_failed'
                ? 'error'
                : category === 'ride_completed' || category === 'wallet_topup' || category === 'payment_success'
                  ? 'success'
                  : 'info';

            showToast({
              title: content.title || 'DriveMate Update',
              message: content.body || '',
              type: toastType,
            });
          }
        })
      : null;

    const responseSub = Notifications
      ? Notifications.addNotificationResponseReceivedListener((response) => {
          handleNotificationResponse(response).catch(() => null);
        })
      : null;

    let tokenRefreshSub: { remove: () => void } | null = null;
    if (Notifications) {
      try {
        tokenRefreshSub = Notifications.addPushTokenListener((pushToken) => {
          const nextToken =
            typeof pushToken?.data === 'string'
              ? pushToken.data
              : JSON.stringify(pushToken?.data || '');
          syncRefreshedPushToken(nextToken).catch(() => null);
        });
      } catch (err: any) {
        console.warn('[PushNotifications] Token listener unavailable:', err?.message || err);
      }
    }

    const onSocketNotification = (payload: any) => {
      const notifId = payload?._id || payload?.id || payload?.data?.notificationId;
      if (notifId && markPushNotificationSeen(String(notifId))) {
        return;
      }
      if (payload?.title) {
        showToast({
          title: payload.title,
          message: payload.body || '',
          type: payload.type === 'payout' ? 'success' : 'info',
        });
      }
    };

    socket.on('notification', onSocketNotification);

    return () => {
      receivedSub?.remove();
      responseSub?.remove();
      tokenRefreshSub?.remove();
      socket.off('notification', onSocketNotification);
    };
  }, [showToast]);

  return null;
};

export default PushNotificationBridge;

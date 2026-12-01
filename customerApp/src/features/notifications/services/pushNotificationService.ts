import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import type * as NotificationsType from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from '../../../services/api';
import { notificationService } from './notificationService';
import { navigateSafely } from '../../../app/navigation/navigationRef';

const PUSH_TOKEN_STORAGE_KEY = 'push_device_token';
const DEVICE_ID_STORAGE_KEY = 'push_device_id';
const ACTIVE_RIDE_STATUSES = new Set([
  'pending',
  'accepted',
  'arrived',
  'ongoing',
  'in_progress',
  'drop_arrived',
]);

// Bounded in-memory deduplication sets prevent duplicate foreground/tap handling
const seenNotificationKeys = new Set<string>();
const handledTapKeys = new Set<string>();

let cachedNotificationsModule: typeof NotificationsType | null = null;
let handlerConfigured = false;
let loggedExpoGoNotice = false;

export function isRemotePushSupportedRuntime(): boolean {
  if (Platform.OS === 'web') return false;
  // Remote push notifications (FCM) were removed from Expo Go Android in SDK 53+;
  // avoid importing expo-notifications at runtime inside Expo Go to prevent fatal errors/warnings.
  if (isRunningInExpoGo()) return false;
  return true;
}

export function getNotificationsModule(): typeof NotificationsType | null {
  if (!isRemotePushSupportedRuntime()) {
    if (!loggedExpoGoNotice && __DEV__) {
      loggedExpoGoNotice = true;
      console.info(
        '[PushNotifications] Running in Expo Go; native FCM requires a development build. Live Socket.IO notifications remain active.'
      );
    }
    return null;
  }

  if (cachedNotificationsModule) {
    return cachedNotificationsModule;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-notifications') as typeof NotificationsType;
    cachedNotificationsModule = mod;

    if (!handlerConfigured && mod?.setNotificationHandler) {
      handlerConfigured = true;
      mod.setNotificationHandler({
        handleNotification: async (notification) => {
          const data = (notification?.request?.content?.data || {}) as Record<string, any>;
          const dedupKey = String(
            data?.notificationId || notification?.request?.identifier || ''
          );
          const alreadyHandled = dedupKey ? seenNotificationKeys.has(`fg:${dedupKey}`) : false;
          return {
            shouldShowBanner: !alreadyHandled,
            shouldShowList: !alreadyHandled,
            shouldPlaySound: !alreadyHandled,
            shouldSetBadge: true,
          };
        },
      });
    }

    return cachedNotificationsModule;
  } catch (err: any) {
    console.warn('[PushNotifications] Unable to load native notifications module:', err?.message || err);
    return null;
  }
}

function addBoundedKey(set: Set<string>, key: string, maxSize = 200): boolean {
  if (!key) return false;
  if (set.has(key)) return true; // already seen
  set.add(key);
  if (set.size > maxSize) {
    const oldest = set.values().next().value;
    if (oldest) set.delete(oldest);
  }
  return false;
}

export function markPushNotificationSeen(notificationId?: string | null): boolean {
  if (!notificationId) return false;
  return addBoundedKey(seenNotificationKeys, `fg:${notificationId}`);
}

export async function configureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const Notifications = getNotificationsModule();
  if (!Notifications) return;

  await Notifications.setNotificationChannelAsync('drivemate_rides', {
    name: 'Ride Updates',
    description: 'Real-time notifications for driver assignment, arrival, ride start, and completion',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#F97316',
    sound: 'default',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });

  await Notifications.setNotificationChannelAsync('drivemate_general', {
    name: 'Wallet & Alerts',
    description: 'Payments, wallet top-ups, refunds, and account alerts',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200],
    lightColor: '#EA580C',
    sound: 'default',
  });
}

async function getOrCreateStableDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (existing) return existing;
  const generated = `${Platform.OS}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  await AsyncStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
  return generated;
}

export async function requestPushPermissions(): Promise<{ granted: boolean; status: string }> {
  const Notifications = getNotificationsModule();
  if (!Notifications) {
    return {
      granted: false,
      status: Platform.OS === 'web' ? 'unsupported_web' : 'expo_go_unsupported',
    };
  }

  await configureAndroidNotificationChannels().catch(() => null);

  const current = await Notifications.getPermissionsAsync();
  let finalStatus = current.status;

  if (finalStatus !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    finalStatus = requested.status;
  }

  return {
    granted: finalStatus === 'granted',
    status: String(finalStatus),
  };
}

export async function obtainFcmOrDeviceToken(): Promise<{
  token: string;
  tokenType: 'fcm' | 'apns' | 'expo';
  platform: string;
  deviceId: string;
  deviceName: string;
  appVersion: string;
} | null> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return null;

  const deviceId = await getOrCreateStableDeviceId();
  const deviceName = Device.modelName || Device.deviceName || `${Platform.OS} Device`;
  const appVersion = String(Constants.expoConfig?.version || '1.0.0');

  if (!Device.isDevice) {
    console.info('[PushNotifications] Running on simulator/emulator; native push token may be unavailable.');
  }

  try {
    // Obtain native device push token (raw FCM registration token on Android dev/release builds)
    const deviceTokenRes = await Notifications.getDevicePushTokenAsync();
    const rawToken =
      typeof deviceTokenRes?.data === 'string'
        ? deviceTokenRes.data.trim()
        : JSON.stringify(deviceTokenRes?.data || '');

    if (rawToken && rawToken.length >= 20) {
      const tokenType: 'fcm' | 'apns' =
        Platform.OS === 'ios' && deviceTokenRes.type === 'ios' ? 'apns' : 'fcm';
      return {
        token: rawToken,
        tokenType,
        platform: Platform.OS,
        deviceId,
        deviceName,
        appVersion,
      };
    }
  } catch (err: any) {
    console.warn(
      `[PushNotifications] Could not retrieve native FCM device token: ${err?.message || err}`
    );
  }

  return null;
}

export async function registerForCustomerPushNotifications(
  options: { promptPermission?: boolean } = {}
): Promise<string | null> {
  try {
    const Notifications = getNotificationsModule();
    if (!Notifications) return null;

    const authToken = await AsyncStorage.getItem('token');
    if (!authToken) return null;

    if (options.promptPermission !== false) {
      const perm = await requestPushPermissions();
      if (!perm.granted) {
        return null;
      }
    } else {
      await configureAndroidNotificationChannels().catch(() => null);
      const current = await Notifications.getPermissionsAsync();
      if (current.status !== 'granted') return null;
    }

    const tokenPayload = await obtainFcmOrDeviceToken();
    if (!tokenPayload) return null;

    await notificationService.registerPushToken(tokenPayload);
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, tokenPayload.token);
    return tokenPayload.token;
  } catch (err: any) {
    console.warn('[PushNotifications] Registration skipped:', err?.message || err);
    return null;
  }
}

export async function syncRefreshedPushToken(newTokenData: string | null | undefined): Promise<void> {
  try {
    const clean = typeof newTokenData === 'string' ? newTokenData.trim() : '';
    if (!clean || clean.length < 20) return;

    const authToken = await AsyncStorage.getItem('token');
    if (!authToken) return;

    const deviceId = await getOrCreateStableDeviceId();
    await notificationService.registerPushToken({
      token: clean,
      platform: Platform.OS,
      tokenType: Platform.OS === 'ios' ? 'apns' : 'fcm',
      deviceId,
      deviceName: Device.modelName || Device.deviceName || `${Platform.OS} Device`,
      appVersion: String(Constants.expoConfig?.version || '1.0.0'),
    });
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, clean);
  } catch (err: any) {
    console.warn('[PushNotifications] Token refresh sync failed:', err?.message || err);
  }
}

export async function unregisterCustomerPushNotifications(): Promise<void> {
  try {
    const authToken = await AsyncStorage.getItem('token');
    const savedPushToken = await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
    const deviceId = await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY);

    if (authToken && (savedPushToken || deviceId)) {
      await notificationService
        .removePushToken({
          token: savedPushToken || undefined,
          deviceId: deviceId || undefined,
        })
        .catch(() => null);
    }

    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
    seenNotificationKeys.clear();
    handledTapKeys.clear();
  } catch (err: any) {
    console.warn('[PushNotifications] Unregister cleanup error:', err?.message || err);
  }
}

export async function handleNotificationNavigation(data: Record<string, any>): Promise<void> {
  const authToken = await AsyncStorage.getItem('token');
  if (!authToken) return;

  const notificationId = data?.notificationId || data?._id || data?.id;
  if (notificationId) {
    notificationService.markRead(String(notificationId)).catch(() => null);
  }

  const targetScreen = String(data?.screen || '');
  const eventType = String(data?.type || data?.event || '');
  const rideId = data?.rideId ? String(data.rideId) : '';

  if (
    targetScreen === 'Wallet' ||
    eventType === 'wallet_topup' ||
    eventType === 'payment_success' ||
    eventType === 'payment_failed' ||
    eventType === 'refund_credited'
  ) {
    navigateSafely('Wallet');
    return;
  }

  if (rideId) {
    // Check live ride status so completed/cancelled notifications don't drop user onto an inactive LiveTracking screen
    if (
      targetScreen === 'LiveTracking' ||
      eventType === 'ride_created' ||
      eventType === 'ride_accepted' ||
      eventType === 'driver_approaching' ||
      eventType === 'driver_arrived' ||
      eventType === 'ride_started' ||
      eventType === 'drop_arrived'
    ) {
      try {
        const res = await api.get(`/ride/${encodeURIComponent(rideId)}`);
        const rideObj = res.data;
        const status = String(rideObj?.status || '').toLowerCase();
        if (ACTIVE_RIDE_STATUSES.has(status)) {
          navigateSafely('LiveTracking', { ride: rideObj, rideId });
          return;
        }
        if (rideObj) {
          navigateSafely('RideHistoryDetails', { rideId, ride: rideObj });
          return;
        }
      } catch {
        // Ride may no longer exist or be inaccessible; gracefully fall back to Notifications
        navigateSafely('Notifications');
        return;
      }
    }

    navigateSafely('RideHistoryDetails', { rideId });
    return;
  }

  navigateSafely('Notifications');
}

export async function handleNotificationResponse(
  response: NotificationsType.NotificationResponse | null | undefined
): Promise<void> {
  if (!response) return;
  const reqId = response.notification?.request?.identifier || '';
  const data = (response.notification?.request?.content?.data || {}) as Record<string, any>;
  const dedupKey = `${response.actionIdentifier}:${data?.notificationId || reqId}`;

  if (addBoundedKey(handledTapKeys, dedupKey)) {
    return; // Ignore duplicate tap handling
  }

  await handleNotificationNavigation(data);
}

import { api, safeGet } from '../../../services/api';

export interface NotificationItem {
  _id: string;
  id?: string;
  title: string;
  body: string;
  type: 'promo' | 'ride' | 'system' | 'claim' | 'payout' | 'bonus';
  rideId?: string | null;
  data?: Record<string, any> | null;
  isRead: boolean;
  createdAt: string;
}

export interface PaginatedNotificationsResponse {
  notifications: NotificationItem[];
  unreadCount: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

export const notificationService = {
  getNotifications: async (
    params: { page?: number; limit?: number; unreadOnly?: boolean } = {}
  ): Promise<PaginatedNotificationsResponse> => {
    const query = new URLSearchParams();
    query.set('page', String(params.page ?? 1));
    query.set('limit', String(params.limit ?? 20));
    if (params.unreadOnly) query.set('unreadOnly', 'true');

    const payload = await safeGet<any>(`/profile/notifications?${query.toString()}`);

    // Support both paginated object and legacy array responses defensively
    if (Array.isArray(payload)) {
      const unreadCount = payload.filter((n) => !n.isRead).length;
      return {
        notifications: payload,
        unreadCount,
        pagination: {
          page: 1,
          limit: payload.length || 20,
          total: payload.length,
          totalPages: 1,
          hasMore: false,
        },
      };
    }

    return {
      notifications: Array.isArray(payload?.notifications) ? payload.notifications : [],
      unreadCount: Number(payload?.unreadCount ?? 0),
      pagination: payload?.pagination || {
        page: params.page ?? 1,
        limit: params.limit ?? 20,
        total: 0,
        totalPages: 1,
        hasMore: false,
      },
    };
  },

  markRead: async (notificationId: string): Promise<{ notification: NotificationItem; unreadCount: number }> => {
    const res = await api.put(`/profile/notifications/${encodeURIComponent(notificationId)}/read`);
    return res.data;
  },

  markAllRead: async (): Promise<{ modifiedCount: number; unreadCount: number }> => {
    const res = await api.put('/profile/notifications/mark-read');
    return res.data;
  },

  updatePreferences: async (pushEnabled: boolean): Promise<{ pushEnabled: boolean; user: any }> => {
    const res = await api.put('/profile/notifications/preferences', { pushEnabled });
    return res.data;
  },

  registerPushToken: async (payload: {
    token: string;
    platform: string;
    tokenType?: 'fcm' | 'apns' | 'expo';
    deviceId?: string;
    deviceName?: string;
    appVersion?: string;
  }) => {
    const res = await api.post('/profile/fcm-token', payload);
    return res.data;
  },

  removePushToken: async (payload: { token?: string; deviceId?: string }) => {
    const res = await api.post('/profile/fcm-token/remove', payload);
    return res.data;
  },
};

import { api, safeGet } from '../../../services/api';

export interface CustomerProfileData {
  id: string;
  _id?: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email: string;
  phone?: string;
  profession?: string;
  company?: string;
  industry?: string;
  city?: string;
  purpose?: string;
  avatarUrl?: string | null;
  pushEnabled?: boolean;
  hasPassword?: boolean;
  walletBalance?: number;
  coinBalance?: number;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface UploadAvatarInput {
  uri?: string;
  mimeType?: string;
  fileName?: string;
  base64DataUri?: string;
  onProgress?: (percent: number) => void;
}

export const profileService = {
  getMe: () => safeGet<CustomerProfileData>('/auth/me'),

  updateProfile: async (payload: Partial<CustomerProfileData>) => {
    const res = await api.put('/auth/profile', payload);
    return res.data;
  },

  changePassword: async (
    payload: ChangePasswordPayload
  ): Promise<{ token?: string; user: CustomerProfileData; passwordChangedAt?: string }> => {
    const res = await api.post('/auth/change-password', payload);
    return res.data;
  },

  uploadAvatar: async (
    input: UploadAvatarInput
  ): Promise<{ avatarUrl: string | null; provider: string; user: CustomerProfileData }> => {
    // Prefer multipart upload when file URI is available on native; fallback to base64 data URI when provided.
    if (input.uri && typeof FormData !== 'undefined') {
      try {
        const formData = new FormData();
        const ext = (input.mimeType || 'image/jpeg').split('/')[1] || 'jpg';
        formData.append('avatar', {
          uri: input.uri,
          type: input.mimeType || 'image/jpeg',
          name: input.fileName || `avatar_${Date.now()}.${ext}`,
        } as any);

        const res = await api.post('/profile/avatar', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
          timeout: 30000,
          onUploadProgress: (progressEvent: any) => {
            if (input.onProgress && progressEvent?.total) {
              const pct = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total));
              input.onProgress(pct);
            }
          },
        });
        return res.data;
      } catch (multipartErr: any) {
        if (!input.base64DataUri || multipartErr?.response) {
          throw multipartErr;
        }
        // Only fall back to base64 JSON when FormData transport itself fails on RN/Web bridges
      }
    }

    if (!input.base64DataUri) {
      throw new Error('No valid photo selected for upload.');
    }

    const res = await api.post(
      '/profile/avatar',
      { base64Image: input.base64DataUri },
      {
        timeout: 30000,
        onUploadProgress: (progressEvent: any) => {
          if (input.onProgress && progressEvent?.total) {
            const pct = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total));
            input.onProgress(pct);
          }
        },
      }
    );
    return res.data;
  },

  removeAvatar: async (): Promise<{ avatarUrl: null; user: CustomerProfileData }> => {
    const res = await api.delete('/profile/avatar');
    return res.data;
  },

  getBalances: () => safeGet<{ walletBalance: number; coinBalance: number; powerPass: any }>('/profile/balances'),
  getRewards: () => safeGet<any[]>('/profile/rewards'),
  getTransactions: () => safeGet<any[]>('/profile/transactions'),
  getPaymentMethods: () => safeGet<any[]>('/profile/payment-methods'),
  addPaymentMethod: async (payload: any) => {
    const res = await api.post('/profile/payment-methods', payload);
    return res.data;
  },
  subscribePowerPass: async () => {
    const res = await api.post('/profile/powerpass/subscribe');
    return res.data;
  },
};

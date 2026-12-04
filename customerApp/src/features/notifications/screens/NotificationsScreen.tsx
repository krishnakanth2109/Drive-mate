import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { notificationService, NotificationItem as ApiNotificationItem } from '../services/notificationService';
import { handleNotificationNavigation } from '../services/pushNotificationService';
import { extractApiErrorMessage, socket } from '../../../services/api';
import {
  AnimatedScreen,
  FloatingView,
  PulseBadge,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

const getNotificationMeta = (type: string) => {
  switch (type) {
    case 'ride':
      return { icon: 'car-sport', color: '#F97316' };
    case 'promo':
    case 'bonus':
      return { icon: 'pricetag', color: '#EA580C' };
    case 'payout':
      return { icon: 'wallet', color: '#C2410C' };
    case 'claim':
      return { icon: 'shield-checkmark', color: '#FB923C' };
    default:
      return { icon: 'notifications', color: '#F97316' };
  }
};

export default function NotificationsScreen() {
  const navigation = useNavigation<any>();
  const [notifications, setNotifications] = useState<ApiNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async (targetPage = 1, append = false) => {
    try {
      setError(null);
      const res = await notificationService.getNotifications({ page: targetPage, limit: 20 });
      const items = Array.isArray(res?.notifications) ? res.notifications : [];
      setNotifications((prev) => {
        if (!append) return items;
        const existingIds = new Set(prev.map((n) => n._id || n.id));
        const merged = [...prev];
        for (const item of items) {
          const itemId = item._id || item.id;
          if (!itemId || !existingIds.has(itemId)) {
            merged.push(item);
          }
        }
        return merged;
      });
      setUnreadCount(Number(res?.unreadCount ?? 0));
      setPage(res?.pagination?.page ?? targetPage);
      setHasMore(Boolean(res?.pagination?.hasMore));
    } catch (err: any) {
      if (!append) {
        setError(extractApiErrorMessage(err, 'Unable to load notifications.'));
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications(1, false);
    const handleIncoming = () => fetchNotifications(1, false);
    socket.on('notification', handleIncoming);
    socket.on('ride_status_update', handleIncoming);
    return () => {
      socket.off('notification', handleIncoming);
      socket.off('ride_status_update', handleIncoming);
    };
  }, [fetchNotifications]);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await notificationService.markAllRead();
    } catch {
      fetchNotifications(1, false);
    }
  };

  const handlePressNotification = async (item: ApiNotificationItem) => {
    const id = item._id || item.id;
    if (id && !item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => ((n._id || n.id) === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      notificationService.markRead(id).catch(() => null);
    }

    const payload: Record<string, any> = {
      ...(item.data || {}),
      notificationId: id,
      rideId: item.rideId || item.data?.rideId,
      type: item.data?.event || item.data?.type || item.type,
    };

    if (payload.rideId || payload.screen || item.type === 'payout') {
      await handleNotificationNavigation(payload);
    }
  };

  const handleLoadMore = () => {
    if (loadingMore || loading || !hasMore) return;
    setLoadingMore(true);
    fetchNotifications(page + 1, true);
  };

  const renderItem = ({ item, index }: { item: ApiNotificationItem; index: number }) => {
    const meta = getNotificationMeta(item.type);
    const timeText = item.createdAt
      ? new Date(item.createdAt).toLocaleString('en-IN', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

    return (
      <StaggerItem index={index} delayStep={40}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => handlePressNotification(item)}
          style={[styles.notificationCard, !item.isRead && styles.unreadCard]}
        >
          <View style={[styles.iconBox, { backgroundColor: `${meta.color}15` }]}>
            <Ionicons name={meta.icon as any} size={22} color={meta.color} />
          </View>
          <View style={styles.contentBox}>
            <View style={styles.cardHeader}>
              <Text style={styles.notificationTitle}>{item.title}</Text>
              {!item.isRead && (
                <PulseBadge maxScale={1.25} duration={950}>
                  <View style={styles.unreadDot} />
                </PulseBadge>
              )}
            </View>
            <Text style={styles.notificationMessage}>{item.body}</Text>
            {timeText ? <Text style={styles.timeText}>{timeText}</Text> : null}
          </View>
        </TouchableOpacity>
      </StaggerItem>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1a1a2e" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}
        </Text>
        <TouchableOpacity onPress={markAllRead} disabled={unreadCount === 0}>
          <Text style={[styles.markReadText, unreadCount === 0 && { opacity: 0.4 }]}>Read All</Text>
        </TouchableOpacity>
      </View>

      <AnimatedScreen style={{ flex: 1 }}>
      {loading && !refreshing ? (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color="#F97316" />
          <Text style={styles.emptySub}>Loading notifications...</Text>
        </View>
      ) : error ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="cloud-offline-outline" size={54} color="#ef4444" />
          <Text style={styles.emptyTitle}>Connection Error</Text>
          <Text style={styles.emptySub}>{error}</Text>
          <TouchableOpacity
            style={{ marginTop: 14, backgroundColor: '#F97316', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 }}
            onPress={() => {
              setLoading(true);
              fetchNotifications(1, false);
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item._id || item.id || String(item.createdAt)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={{ marginVertical: 16 }} size="small" color="#F97316" />
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchNotifications(1, false);
              }}
              colors={['#F97316']}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <FloatingView distance={5}>
                <Ionicons name="notifications-off-outline" size={60} color="#ccc" />
              </FloatingView>
              <Text style={styles.emptyTitle}>No Notifications</Text>
              <Text style={styles.emptySub}>You are all caught up!</Text>
            </View>
          }
        />
      )}
      </AnimatedScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
    paddingTop: Platform.OS === 'android' ? 36 : 0,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1a1a2e',
  },
  markReadText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F97316',
  },
  listContent: {
    padding: 16,
  },
  notificationCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#f0f0f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  unreadCard: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  contentBox: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  notificationTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F97316',
  },
  notificationMessage: {
    fontSize: 13,
    color: '#555',
    lineHeight: 18,
    marginBottom: 8,
  },
  timeText: {
    fontSize: 11,
    color: '#999',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
    marginTop: 16,
  },
  emptySub: {
    fontSize: 13,
    color: '#888',
    marginTop: 6,
  },
});

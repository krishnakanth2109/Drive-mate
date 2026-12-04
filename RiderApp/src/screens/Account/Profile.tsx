import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, Clipboard, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRider } from '../../context/RiderContext';
import { riderService } from '../../services/riderService';
import { RiderProfile } from '../../services/types';
import { AnimatedPressable, AnimatedScreen, FloatingView, StaggerItem } from '../../components/animations/MotionPrimitives';

export default function ProfileScreen({ navigation }: any) {
  const { logout } = useRider();
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    try {
      setError(null);
      const data = await riderService.getProfile();
      setProfile(data);
      await AsyncStorage.setItem('rider', JSON.stringify(data));
    } catch (err: any) {
      console.log('Failed to fetch profile from server, trying cache:', err);
      const cached = await AsyncStorage.getItem('rider');
      if (cached) {
        setProfile(JSON.parse(cached));
      } else {
        setError(err?.response?.data?.message || 'Unable to load driver profile.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchProfile();
  };

  const menuItems = [
    { title: 'My Earnings', icon: 'cash-outline', screen: 'Earnings' },
    { title: 'My Wallet', icon: 'wallet-outline', screen: 'Wallet' },
    { title: 'Documents & Verification', icon: 'document-text-outline', screen: 'Documents' },
    { title: 'Vehicle Information', icon: 'car-outline', screen: 'Vehicle' },
    { title: 'Support & Help', icon: 'help-circle-outline', screen: 'Support' },
    { title: 'Settings', icon: 'settings-outline', screen: 'Settings' },
  ];

  return (
    <AnimatedScreen style={{ flex: 1, backgroundColor: '#f8f8f8' }}>
      <ScrollView
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#f72585']} />}
      >
        <View style={styles.header}>
          <FloatingView distance={5} duration={2600}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={40} color="#fff" />
            </View>
          </FloatingView>
          <Text style={styles.name}>{loading && !profile ? 'Loading...' : profile?.name || 'Driver Account'}</Text>
          <Text style={styles.phone}>{profile?.phone || profile?.email || 'No phone on file'}</Text>

          {(() => {
            const driverIdCode =
              profile?.driverCode ||
              (profile?._id || profile?.id
                ? `DRV-${String(profile._id || profile.id).slice(-6).toUpperCase()}`
                : null);
            if (!driverIdCode) return null;
            return (
              <AnimatedPressable
                style={styles.driverIdBadge}
                onPress={() => {
                  Clipboard.setString(driverIdCode);
                  Alert.alert('Driver ID Copied', `Your Driver ID (${driverIdCode}) has been copied to clipboard.`);
                }}
              >
                <Ionicons name="id-card-outline" size={14} color="#f72585" />
                <Text style={styles.driverIdText}>DRIVER ID: {driverIdCode}</Text>
                <Ionicons name="copy-outline" size={13} color="#94a3b8" />
              </AnimatedPressable>
            );
          })()}

          <View style={styles.ratingBadge}>
            <Text style={styles.ratingText}>
              {profile?.rating !== undefined ? `${Number(profile.rating).toFixed(1)} ⭐` : '— ⭐'}
            </Text>
          </View>
        </View>

        {error ? (
          <View style={{ margin: 16, padding: 14, backgroundColor: '#fef2f2', borderRadius: 12, alignItems: 'center' }}>
            <Text style={{ color: '#b91c1c', marginBottom: 8 }}>{error}</Text>
            <TouchableOpacity onPress={fetchProfile}>
              <Text style={{ color: '#f72585', fontWeight: '700' }}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <StaggerItem index={0}>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Total Rides</Text>
              <Text style={styles.statValue}>{profile?.totalRides ?? 0}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Today's Earnings</Text>
              <Text style={styles.statValue}>₹{profile?.todayEarnings ?? 0}</Text>
            </View>
          </View>
        </StaggerItem>

        <View style={styles.menuList}>
          {menuItems.map((item, index) => (
            <StaggerItem key={index} index={index + 1} delayStep={40}>
              <AnimatedPressable 
                style={styles.menuItem}
                onPress={() => navigation.navigate(item.screen as any)}
              >
                <View style={styles.menuLeft}>
                  <Ionicons name={item.icon as any} size={24} color="#555" style={styles.menuIcon} />
                  <Text style={styles.menuText}>{item.title}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#ccc" />
              </AnimatedPressable>
            </StaggerItem>
          ))}
        </View>

        <StaggerItem index={6}>
          <AnimatedPressable style={styles.logoutBtn} onPress={() => logout(navigation)}>
            <Text style={styles.logoutText}>Log Out</Text>
          </AnimatedPressable>
        </StaggerItem>
      </ScrollView>
    </AnimatedScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f8f8' },
  header: { backgroundColor: '#1a1a2e', alignItems: 'center', paddingVertical: 40, paddingBottom: 60, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#3b5998', justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#fff', marginBottom: 16 },
  name: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  phone: { fontSize: 16, color: '#a0a0b0', marginTop: 4 },
  driverIdBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(247, 37, 133, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(247, 37, 133, 0.45)',
  },
  driverIdText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  ratingBadge: { backgroundColor: '#f7bc00', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginTop: 12 },
  ratingText: { color: '#000', fontWeight: 'bold', fontSize: 14 },
  statsRow: { flexDirection: 'row', backgroundColor: '#fff', marginHorizontal: 20, borderRadius: 16, padding: 20, marginTop: -30, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, elevation: 5 },
  statBox: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, backgroundColor: '#eee' },
  statLabel: { fontSize: 13, color: '#888', marginBottom: 6 },
  statValue: { fontSize: 22, fontWeight: '800', color: '#1a1a2e' },
  menuList: { marginTop: 20, backgroundColor: '#fff', paddingHorizontal: 20 },
  menuItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  menuLeft: { flexDirection: 'row', alignItems: 'center' },
  menuIcon: { marginRight: 16 },
  menuText: { fontSize: 16, fontWeight: '600', color: '#333' },
  logoutBtn: { margin: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e0e0e0', paddingVertical: 16, borderRadius: 12, alignItems: 'center' },
  logoutText: { color: '#e74c3c', fontSize: 16, fontWeight: 'bold' }
});

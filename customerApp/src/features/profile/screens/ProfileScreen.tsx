import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Platform,
  Alert,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCustomer } from '../../../context/CustomerContext';
import { profileService } from '../services/profileService';
import { resolveAssetUrl } from '../../../services/api';
import {
  AnimatedPressable,
  AnimatedScreen,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

export default function MyAccountScreen({ navigation }: any) {
  const { logout, currentUser, setCurrentUser } = useCustomer();
  const [userData, setUserData] = useState<any>(currentUser);
  const [balances, setBalances] = useState<{ walletBalance: number; coinBalance: number; powerPass: any } | null>(null);
  const [rewards, setRewards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const [meRes, balRes, rewardsRes] = await Promise.allSettled([
        profileService.getMe(),
        profileService.getBalances(),
        profileService.getRewards(),
      ]);

      if (meRes.status === 'fulfilled' && meRes.value) {
        setUserData(meRes.value);
        setAvatarLoadFailed(false);
        setCurrentUser({ ...currentUser, ...meRes.value });
        await AsyncStorage.setItem('user', JSON.stringify(meRes.value));
      } else {
        const userStr = await AsyncStorage.getItem('user');
        if (userStr) setUserData(JSON.parse(userStr));
      }

      if (balRes.status === 'fulfilled' && balRes.value) {
        setBalances(balRes.value);
      }
      if (rewardsRes.status === 'fulfilled' && Array.isArray(rewardsRes.value)) {
        setRewards(rewardsRes.value);
      }
    } catch (err) {
      console.error('Failed to load profile data', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out of your DriveMate account?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log Out', style: 'destructive', onPress: () => logout(navigation) },
      ]
    );
  };

  const menuItems = [
    { id: '1', title: 'My Wallet', icon: 'wallet-outline', screen: 'Wallet' },
    { id: '2', title: 'My Rides', icon: 'time-outline', screen: 'MyRides' },
    { id: '3', title: 'Payment Methods', icon: 'card-outline', screen: 'Payment' },
    { id: '4', title: 'Notifications', icon: 'notifications-outline', screen: 'Notifications' },
    { id: '5', title: 'Change Password', icon: 'key-outline', screen: 'ChangePassword' },
    { id: '6', title: 'Refer and Earn', icon: 'gift-outline', screen: 'ReferAndEarn' },
    { id: '7', title: 'My Rewards', icon: 'medal-outline', screen: 'MyRewards' },
    { id: '8', title: 'Settings', icon: 'settings-outline', screen: 'Settings' },
    { id: '9', title: 'Help & Support', icon: 'help-circle-outline', screen: 'Help' },
  ];

  const displayName = userData?.name || currentUser?.name || 'DriveMate Passenger';
  const displayPhone = userData?.phone || currentUser?.phone || userData?.email || 'No contact on file';
  const displayInitial = (displayName || 'P')[0].toUpperCase();
  const coinBalance = balances?.coinBalance ?? userData?.coinBalance ?? 0;
  const resolvedAvatarUrl = resolveAssetUrl(userData?.avatarUrl || currentUser?.avatarUrl);

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]}>
      <AnimatedScreen style={{ flex: 1 }}>
      <ScrollView
        style={[styles.container, isDark && styles.containerDark]}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadProfile();
            }}
            colors={['#F97316']}
          />
        }
      >
        <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>Profile</Text>

        <StaggerItem index={0}>
        <AnimatedPressable
          style={[styles.profileCard, isDark && styles.profileCardDark]}
          onPress={() => navigation.navigate('EditProfile')}
        >
          <View style={styles.profileLeft}>
            <View style={styles.avatarWrapper}>
              <View style={styles.avatarContainer}>
                {resolvedAvatarUrl && !avatarLoadFailed ? (
                  <Image
                    source={{ uri: resolvedAvatarUrl }}
                    style={styles.avatarImage}
                    onError={() => setAvatarLoadFailed(true)}
                  />
                ) : (
                  <Text style={{ fontSize: 20, fontWeight: '800', color: '#F97316' }}>{displayInitial}</Text>
                )}
              </View>
              <View style={styles.avatarEditBadge}>
                <Ionicons name="camera" size={11} color="#fff" />
              </View>
            </View>
            <View style={styles.profileInfo}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.profileName, isDark && styles.textDark]}>{displayName}</Text>
                {userData?.isEmailVerified ? <Ionicons name="checkmark-circle" size={16} color="#16A34A" /> : null}
              </View>
              <Text style={styles.profilePhone}>{loading ? 'Loading profile...' : displayPhone}</Text>
              <Text style={{ fontSize: 11, color: '#EA580C', fontWeight: '700', marginTop: 2 }}>
                {balances?.powerPass?.isActive ? `${balances.powerPass.planName} • ` : ''}
                Wallet: ₹{Number(balances?.walletBalance ?? userData?.walletBalance ?? 0).toFixed(0)}
              </Text>
            </View>
          </View>
          {loading ? (
            <ActivityIndicator size="small" color="#F97316" />
          ) : (
            <Ionicons name="chevron-forward" size={20} color={isDark ? '#fff' : '#333'} />
          )}
        </AnimatedPressable>
        </StaggerItem>

        <StaggerItem index={1}>
        <View style={[styles.themeCard, isDark && styles.themeCardDark]}>
          <Text style={[styles.themeTitle, isDark && styles.textDark]}>App Theme</Text>
          <View style={styles.themeOptions}>
            <TouchableOpacity
              style={[styles.themeBtn, !isDark && styles.themeBtnActive]}
              onPress={() => setIsDark(false)}
            >
              <Ionicons name="sunny-outline" size={20} color={!isDark ? '#fff' : '#666'} />
              <Text style={[styles.themeBtnText, !isDark && styles.themeBtnTextActive]}>Light</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.themeBtn, isDark && styles.themeBtnActiveDark]}
              onPress={() => setIsDark(true)}
            >
              <Ionicons name="moon-outline" size={20} color={isDark ? '#fff' : '#666'} />
              <Text style={[styles.themeBtnText, isDark && styles.themeBtnTextActive]}>Dark</Text>
            </TouchableOpacity>
          </View>
        </View>
        </StaggerItem>

        <View style={styles.menuContainer}>
          {menuItems.map((item, index) => (
            <StaggerItem key={item.id} index={index + 2} delayStep={35}>
            <TouchableOpacity
              style={[
                styles.menuItem,
                isDark && styles.menuItemDark,
                index === menuItems.length - 1 ? styles.menuItemLast : null,
              ]}
              onPress={() => {
                if (item.screen === 'MyRides') {
                  navigation.navigate('My Rides');
                } else if (item.screen === 'ReferAndEarn') {
                  const refId = userData?.id ? String(userData.id).slice(-6).toUpperCase() : '';
                  Alert.alert(
                    'Refer & Earn',
                    refId
                      ? `Share your personal account code DM-${refId} with friends when they join DriveMate.`
                      : 'Sign in to view your referral code.'
                  );
                } else if (item.screen === 'MyRewards') {
                  const activeTitles = rewards.map((r) => `• ${r.title}`).join('\n');
                  Alert.alert(
                    'DriveMate Rewards',
                    `Coin Balance: ${coinBalance} coins\nActive Rewards: ${rewards.length}${activeTitles ? `\n\n${activeTitles}` : ''}`
                  );
                } else {
                  navigation.navigate(item.screen);
                }
              }}
            >
              <View style={styles.menuItemLeft}>
                <View style={styles.iconContainer}>
                  <Ionicons name={item.icon as any} size={22} color="#F97316" />
                </View>
                <Text style={[styles.menuItemText, isDark && styles.textDark]}>{item.title}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={isDark ? '#666' : '#999'} />
            </TouchableOpacity>
            </StaggerItem>
          ))}
        </View>

        <AnimatedPressable style={[styles.logoutBtn, isDark && styles.logoutBtnDark]} onPress={handleLogout}>
          <Text style={styles.logoutText}>Log Out</Text>
        </AnimatedPressable>
      </ScrollView>
      </AnimatedScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'android' ? 30 : 0,
  },
  safeAreaDark: {
    backgroundColor: '#111',
  },
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  containerDark: {
    backgroundColor: '#111',
  },
  scrollContent: {
    paddingBottom: 40,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#000',
    paddingHorizontal: 20,
    marginTop: 15,
    marginBottom: 20,
  },
  headerTitleDark: {
    color: '#fff',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#eee',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 3,
    marginBottom: 25,
  },
  profileCardDark: {
    backgroundColor: '#1c1c1e',
    borderColor: '#333',
  },
  textDark: {
    color: '#fff',
  },
  themeCard: {
    marginHorizontal: 16,
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#eee',
    marginBottom: 25,
  },
  themeCardDark: {
    backgroundColor: '#1c1c1e',
    borderColor: '#333',
  },
  themeTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 12,
  },
  themeOptions: {
    flexDirection: 'row',
    backgroundColor: '#FFF7ED',
    borderRadius: 8,
    padding: 4,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  themeOptionsDark: {
    backgroundColor: '#000',
  },
  themeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 6,
  },
  themeBtnActive: {
    backgroundColor: '#F97316',
  },
  themeBtnActiveDark: {
    backgroundColor: '#2c2c2e',
  },
  themeBtnText: {
    marginLeft: 6,
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  themeBtnTextActive: {
    color: '#fff',
  },
  profileLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 16,
  },
  avatarContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFF7ED',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#F97316',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F97316',
    borderWidth: 2,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInfo: {
    justifyContent: 'center',
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
    marginBottom: 4,
  },
  profilePhone: {
    fontSize: 14,
    color: '#666',
  },
  menuContainer: {
    paddingHorizontal: 20,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
  },
  menuItemDark: {
    borderBottomColor: '#333',
  },
  menuItemLast: {
    borderBottomWidth: 0,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconContainer: {
    width: 32,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  menuItemText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  logoutBtn: {
    marginHorizontal: 20,
    marginTop: 30,
    backgroundColor: '#f8f8f8',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  logoutBtnDark: {
    backgroundColor: '#1c1c1e',
    borderColor: '#333',
  },
  logoutText: {
    color: '#EA580C',
    fontWeight: '700',
    fontSize: 16,
  },
});

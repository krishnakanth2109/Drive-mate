import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  TouchableOpacity,
  Alert,
  SafeAreaView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useCustomer } from '../../../context/CustomerContext';
import { notificationService } from '../../notifications/services/notificationService';
import {
  registerForCustomerPushNotifications,
  unregisterCustomerPushNotifications,
} from '../../notifications/services/pushNotificationService';
import { extractApiErrorMessage } from '../../../services/api';
import {
  AnimatedScreen,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

export default function SettingsScreen() {
  const navigation = useNavigation<any>();
  const { currentUser, setCurrentUser } = useCustomer();

  const [notifications, setNotifications] = useState(currentUser?.pushEnabled !== false);
  const [updatingPush, setUpdatingPush] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    setNotifications(currentUser?.pushEnabled !== false);
  }, [currentUser?.pushEnabled]);

  const handleTogglePush = async (nextValue: boolean) => {
    const previousValue = notifications;
    setNotifications(nextValue);
    setUpdatingPush(true);

    try {
      if (nextValue) {
        await registerForCustomerPushNotifications({ promptPermission: true });
      } else {
        await unregisterCustomerPushNotifications();
      }
      const res = await notificationService.updatePreferences(nextValue);
      const updatedUser = res?.user
        ? { ...currentUser, ...res.user }
        : currentUser
          ? { ...currentUser, pushEnabled: nextValue }
          : null;
      if (updatedUser) {
        setCurrentUser(updatedUser);
        await AsyncStorage.setItem('user', JSON.stringify(updatedUser));
      }
    } catch (err: any) {
      setNotifications(previousValue);
      Alert.alert(
        'Preferences Error',
        extractApiErrorMessage(err, 'Could not update push notification settings.')
      );
    } finally {
      setUpdatingPush(false);
    }
  };

  const handlePrivacyPolicy = () => {
    Alert.alert(
      'DriveMate Privacy Policy',
      'Your location, ride history, and payment records are encrypted in transit and used strictly to fulfill trips and receipts.'
    );
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Account',
      'To permanently close your DriveMate account, please contact support from Help & Support so active rides and wallet balances can be settled safely.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Help', onPress: () => navigation.navigate('Help') },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1a1a2e" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 32 }} />
      </View>

      <AnimatedScreen style={{ flex: 1 }}>
      <ScrollView style={styles.container}>
        <StaggerItem index={0}>
          <Text style={styles.sectionTitle}>App Settings</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={styles.rowLabel}>Push Notifications</Text>
                <Text style={styles.rowSub}>Ride arrivals, trip status & wallet alerts</Text>
              </View>
              {updatingPush ? (
                <ActivityIndicator size="small" color="#F97316" />
              ) : (
                <Switch
                  value={notifications}
                  onValueChange={handleTogglePush}
                  trackColor={{ true: '#F97316', false: '#E5E7EB' }}
                />
              )}
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Dark Mode</Text>
              <Switch
                value={darkMode}
                onValueChange={setDarkMode}
              trackColor={{ true: '#F97316', false: '#E5E7EB' }}
            />
          </View>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => Alert.alert('Language', 'English (India) is currently active.')}
          >
            <Text style={styles.rowLabel}>Language</Text>
            <View style={styles.rowRight}>
              <Text style={styles.valueText}>English</Text>
              <Ionicons name="chevron-forward" size={20} color="#ccc" />
            </View>
          </TouchableOpacity>
        </View>
        </StaggerItem>

        <StaggerItem index={1}>
          <Text style={styles.sectionTitle}>Account & Security</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.row}
              onPress={() => navigation.navigate('EditProfile')}
            >
              <Text style={styles.rowLabel}>Edit Profile & Photo</Text>
              <Ionicons name="chevron-forward" size={20} color="#ccc" />
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              onPress={() => navigation.navigate('ChangePassword')}
            >
              <Text style={styles.rowLabel}>Change Password</Text>
              <Ionicons name="chevron-forward" size={20} color="#ccc" />
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity style={styles.row} onPress={handlePrivacyPolicy}>
              <Text style={styles.rowLabel}>Privacy Policy</Text>
              <Ionicons name="chevron-forward" size={20} color="#ccc" />
            </TouchableOpacity>
          </View>
        </StaggerItem>

        <StaggerItem index={2}>
          <Text style={[styles.sectionTitle, { color: '#e74c3c' }]}>Danger Zone</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.row} onPress={handleDelete}>
              <Text style={[styles.rowLabel, { color: '#e74c3c', fontWeight: '600' }]}>
                Delete Account
              </Text>
              <Ionicons name="trash-outline" size={20} color="#e74c3c" />
            </TouchableOpacity>
          </View>
        </StaggerItem>
      </ScrollView>
      </AnimatedScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFDF9',
    paddingTop: Platform.OS === 'android' ? 36 : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#FFEDD5',
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#1C1917' },
  container: { flex: 1, backgroundColor: '#FFFDF9', padding: 16 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#EA580C',
    textTransform: 'uppercase',
    marginBottom: 10,
    marginTop: 10,
    marginLeft: 8,
  },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#FFEDD5', paddingHorizontal: 16, marginBottom: 20 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
  },
  rowLabel: { fontSize: 16, color: '#1C1917' },
  rowSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  rowRight: { flexDirection: 'row', alignItems: 'center' },
  valueText: { fontSize: 16, color: '#888', marginRight: 8 },
  divider: { height: 1, backgroundColor: '#f0f0f0' },
});

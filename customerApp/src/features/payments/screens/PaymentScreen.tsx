import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { paymentService } from '../services/paymentService';
import { profileService } from '../../profile/services/profileService';
import { extractApiErrorMessage } from '../../../services/api';
import {
  AnimatedPressable,
  AnimatedScreen,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

export default function PaymentScreen() {
  const navigation = useNavigation<any>();
  const [selectedMethod, setSelectedMethod] = useState('wallet');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [savedMethods, setSavedMethods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPaymentData = useCallback(async () => {
    try {
      setError(null);
      const [walletData, methodsData] = await Promise.all([
        paymentService.getWallet(),
        profileService.getPaymentMethods().catch(() => []),
      ]);
      if (walletData?.balance !== undefined) {
        setWalletBalance(Number(walletData.balance));
      }
      setSavedMethods(Array.isArray(methodsData) ? methodsData : []);
    } catch (err: any) {
      setError(extractApiErrorMessage(err, 'Unable to load payment details.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPaymentData();
  }, [loadPaymentData]);

  const paymentMethods = [
    {
      id: 'wallet',
      title: 'DriveMate Wallet',
      subtitle: walletBalance !== null ? `Balance: ₹${walletBalance.toFixed(2)}` : 'Loading wallet balance...',
      icon: 'wallet',
      color: '#F97316',
      badge: 'Fastest',
    },
    {
      id: 'upi',
      title: 'Google Pay / PhonePe / UPI',
      subtitle: 'Instant UPI Intent Payment',
      icon: 'phone-portrait-outline',
      color: '#EA580C',
    },
    {
      id: 'card',
      title: 'Credit / Debit Card',
      subtitle: 'Visa, Mastercard, RuPay',
      icon: 'card-outline',
      color: '#FB923C',
    },
    {
      id: 'cash',
      title: 'Cash Payment',
      subtitle: 'Pay directly to your driver after ride',
      icon: 'cash-outline',
      color: '#16A34A',
    },
  ];

  const handleAddPaymentMethod = () => {
    Alert.alert(
      'Add Payment Method',
      'UPI and Card linking is available in the DriveMate standalone app. Wallet is currently active.',
      [{ text: 'OK' }]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1a1a2e" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Payment Methods</Text>
        <TouchableOpacity onPress={() => navigation.navigate('Wallet')}>
          <Text style={styles.walletLink}>Wallet</Text>
        </TouchableOpacity>
      </View>

      <AnimatedScreen style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {loading ? (
          <ActivityIndicator size="large" color="#F97316" style={{ marginVertical: 24 }} />
        ) : error ? (
          <View style={{ padding: 16, backgroundColor: '#fef2f2', borderRadius: 12, marginBottom: 16 }}>
            <Text style={{ color: '#b91c1c', marginBottom: 8 }}>{error}</Text>
            <TouchableOpacity onPress={loadPaymentData}>
              <Text style={{ color: '#F97316', fontWeight: '700' }}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <Text style={styles.sectionHeader}>
          Saved Payment Options {savedMethods.length > 0 ? `(${savedMethods.length})` : ''}
        </Text>

        <View style={styles.methodsList}>
          {paymentMethods.map((method, idx) => {
            const isSelected = selectedMethod === method.id;
            return (
              <StaggerItem key={method.id} index={idx} delayStep={45}>
              <AnimatedPressable
                style={[styles.methodCard, isSelected && styles.selectedMethodCard]}
                activeOpacity={0.7}
                onPress={() => setSelectedMethod(method.id)}
              >
                <View style={[styles.iconCircle, { backgroundColor: `${method.color}15` }]}>
                  <Ionicons name={method.icon as any} size={22} color={method.color} />
                </View>

                <View style={styles.details}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.methodTitle}>{method.title}</Text>
                    {method.badge && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{method.badge}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.methodSub}>{method.subtitle}</Text>
                </View>

                <Ionicons
                  name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={isSelected ? '#F97316' : '#ccc'}
                />
              </AnimatedPressable>
              </StaggerItem>
            );
          })}
        </View>

        {/* Add New Method Button */}
        <StaggerItem index={3}>
          <AnimatedPressable style={styles.addBtn} onPress={handleAddPaymentMethod}>
            <Ionicons name="add-circle-outline" size={20} color="#F97316" />
            <Text style={styles.addBtnText}>Link New UPI ID or Card</Text>
          </AnimatedPressable>
        </StaggerItem>

        {/* Manage Wallet Promo Card */}
        <StaggerItem index={4}>
          <View style={styles.walletPromoCard}>
            <View style={styles.promoLeft}>
              <Text style={styles.promoTitle}>Auto-Pay with Wallet</Text>
              <Text style={styles.promoDesc}>
                Never wait to scan QR codes. Rides are paid automatically upon trip completion.
              </Text>
              <AnimatedPressable
                style={styles.topUpBtn}
                onPress={() => navigation.navigate('Wallet')}
              >
                <Text style={styles.topUpText}>Manage Wallet →</Text>
              </AnimatedPressable>
            </View>
            <Ionicons name="shield-checkmark-outline" size={48} color="#F97316" />
          </View>
        </StaggerItem>
      </ScrollView>
      </AnimatedScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFDF9',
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
    borderBottomColor: '#FFEDD5',
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1C1917',
  },
  walletLink: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F97316',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1a1a2e',
    marginBottom: 12,
  },
  methodsList: {
    gap: 12,
    marginBottom: 20,
  },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#f0f0f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  selectedMethodCard: {
    borderColor: '#F97316',
    backgroundColor: '#FFF7ED',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  details: {
    flex: 1,
  },
  methodTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1C1917',
  },
  methodSub: {
    fontSize: 12,
    color: '#57534E',
    marginTop: 2,
  },
  badge: {
    backgroundColor: '#FFF7ED',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#EA580C',
  },
  addBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderColor: '#FED7AA',
    borderStyle: 'dashed',
    marginBottom: 24,
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F97316',
  },
  walletPromoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FFEDD5',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  promoLeft: {
    flex: 1,
    marginRight: 12,
  },
  promoTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1C1917',
  },
  promoDesc: {
    fontSize: 12,
    color: '#57534E',
    marginTop: 4,
    lineHeight: 16,
  },
  topUpBtn: {
    marginTop: 10,
  },
  topUpText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F97316',
  },
});

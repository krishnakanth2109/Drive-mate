import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Linking, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useCustomer } from '../../../context/CustomerContext';
import { rideService } from '../services/rideService';
import {
  AnimatedPressable,
  AnimatedScreen,
  FloatingView,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

export default function DriverArrivingScreen() {
  const navigation = useNavigation<any>();
  const { activeRide: contextRide, driver: contextDriver } = useCustomer();
  const [ride, setRide] = useState<any>(contextRide);
  const [loading, setLoading] = useState(!contextRide);

  useEffect(() => {
    if (contextRide) {
      setRide(contextRide);
      setLoading(false);
    } else {
      rideService
        .getActiveRide()
        .then((res) => setRide(res))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [contextRide]);

  const driver = ride?.rider || contextDriver;
  const driverPhone = driver?.phone;
  const vehicleLabel =
    [driver?.vehicle?.model, driver?.vehicle?.plate || driver?.vehicle?.plateNumber].filter(Boolean).join(' • ') ||
    (ride?.vehicleType ? String(ride.vehicleType).toUpperCase() : 'Vehicle details pending');

  const handleCall = () => {
    if (!driverPhone) {
      Alert.alert('Unavailable', 'Driver phone number is not available yet.');
      return;
    }
    Linking.openURL(`tel:${driverPhone}`);
  };

  const handleChat = () => {
    navigation.navigate('Chat', { rideId: ride?._id || ride?.id });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Driver Arrived</Text>
        <View style={{ width: 24 }} />
      </View>

      <AnimatedScreen style={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color="#F97316" />
        ) : !ride ? (
          <Text style={styles.statusText}>No active ride found.</Text>
        ) : (
          <>
            <StaggerItem index={0} style={styles.driverInfoCard}>
              <FloatingView distance={4}>
                <View style={[styles.avatarContainer, { justifyContent: 'center', alignItems: 'center', backgroundColor: '#F97316' }]}>
                  <Ionicons name="person" size={44} color="#fff" />
                </View>
              </FloatingView>
              <Text style={styles.driverName}>{driver?.name || 'Driver Assigned'}</Text>
              {(driver?.driverCode || driver?._id || driver?.id) ? (
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#EA580C', backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8, marginTop: 4, marginBottom: 4 }}>
                  Driver ID: {driver.driverCode || `DRV-${String(driver._id || driver.id).slice(-6).toUpperCase()}`}
                </Text>
              ) : null}
              <Text style={styles.carInfo}>{vehicleLabel}</Text>
              {driver?.rating !== undefined && driver?.rating !== null ? (
                <View style={styles.ratingContainer}>
                  <Ionicons name="star" size={16} color="#F97316" />
                  <Text style={styles.ratingText}>{Number(driver.rating).toFixed(1)}</Text>
                </View>
              ) : null}
              {ride?.otp ? (
                <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: '#EA580C' }}>
                  Start OTP: {ride.otp}
                </Text>
              ) : null}
            </StaggerItem>

            <StaggerItem index={1}>
              <Text style={styles.statusText}>
                {ride.status === 'arrived'
                  ? 'Your driver has reached the pickup location.'
                  : 'Your driver is on the way to your pickup point.'}
              </Text>
            </StaggerItem>

            <StaggerItem index={2} style={styles.actionsContainer}>
              <AnimatedPressable style={[styles.actionBtn, styles.callBtn]} onPress={handleCall}>
                <Ionicons name="call" size={24} color="#fff" />
                <Text style={styles.btnText}>Call</Text>
              </AnimatedPressable>

              <AnimatedPressable style={[styles.actionBtn, styles.chatBtn]} onPress={handleChat}>
                <Ionicons name="chatbubble-ellipses" size={24} color="#fff" />
                <Text style={styles.btnText}>Chat</Text>
              </AnimatedPressable>
            </StaggerItem>
          </>
        )}
      </AnimatedScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFDF9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#FFEDD5',
  },
  backBtn: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1C1917',
  },
  content: {
    flex: 1,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInfoCard: {
    alignItems: 'center',
    marginBottom: 40,
    padding: 24,
    backgroundColor: '#fff',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#FFEDD5',
    width: '100%',
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  avatarContainer: {
    padding: 4,
    backgroundColor: '#FFF7ED',
    borderRadius: 60,
    borderWidth: 3,
    borderColor: '#F97316',
    marginBottom: 16,
    width: 96,
    height: 96,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  driverName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1C1917',
    marginBottom: 4,
  },
  carInfo: {
    fontSize: 16,
    color: '#57534E',
    marginBottom: 12,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  ratingText: {
    marginLeft: 4,
    fontSize: 14,
    fontWeight: '600',
    color: '#1C1917',
  },
  statusText: {
    fontSize: 16,
    color: '#57534E',
    textAlign: 'center',
    marginBottom: 40,
    paddingHorizontal: 20,
    lineHeight: 24,
  },
  actionsContainer: {
    flexDirection: 'row',
    gap: 16,
    width: '100%',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 16,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  callBtn: {
    backgroundColor: '#F97316',
  },
  chatBtn: {
    backgroundColor: '#EA580C',
  },
  btnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  }
});

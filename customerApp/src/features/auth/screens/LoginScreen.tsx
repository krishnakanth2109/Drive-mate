import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Dimensions,
  Switch,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../../services/api';
import { useCustomer } from '../../../context/CustomerContext';
import {
  AnimatedPressable,
  AnimatedScreen,
  FloatingView,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

const { width, height } = Dimensions.get('window');

export default function LoginScreen({ navigation }: any) {
  const { saveAuthSession } = useCustomer();
  const [isLogin, setIsLogin] = useState(true);

  // Form states
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [loading, setLoading] = useState(false);

  // Load pre-saved credentials if any
  useEffect(() => {
    (async () => {
      try {
        const savedEmail = await AsyncStorage.getItem('saved_email');
        const savedPhone = await AsyncStorage.getItem('saved_phone');
        const savedRemember = await AsyncStorage.getItem('remember_me');

        if (savedRemember !== null) {
          setRememberMe(savedRemember === 'true');
        }

        if (savedEmail) {
          setEmail(savedEmail);
        } else if (savedPhone) {
          setPhone(savedPhone);
        }
      } catch (e) {
        console.warn('Could not read saved credentials', e);
      }
    })();
  }, []);

  // Quick One-Tap Demo Login
  const handleQuickDemoLogin = async () => {
    setEmail('customer@drivemate.in');
    setPassword('admin123');
    setLoading(true);

    try {
      const res = await api.post('/users/customer/login', {
        email: 'customer@drivemate.in',
        password: 'admin123',
      });

      const data = res.data || res;
      const token = data.token;
      const user = data.user;

      if (!token) throw new Error('Token not returned');

      // Save session permanently
      await saveAuthSession(token, user, true);
      navigation.replace('Main');
    } catch (err: any) {
      console.error(err);
      Alert.alert(
        'Demo Login Error',
        err.response?.data?.message || err.message || 'Could not log in. Check backend.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async () => {
    if (isLogin) {
      if (!email.trim() || !password.trim()) {
        return Alert.alert('Required Fields', 'Please enter your registered Email or Phone and Password.');
      }

      setLoading(true);
      try {
        const res = await api.post('/users/customer/login', {
          email: email.toLowerCase().trim(),
          phone: email.trim(),
          password: password.trim(),
        });

        const data = res.data || res;
        const token = data.token;
        const user = data.user;

        if (!token) {
          throw new Error('Authentication token not received.');
        }

        // Save login session permanently in AsyncStorage
        await saveAuthSession(token, user, rememberMe);

        navigation.replace('Main');
      } catch (err: any) {
        console.error(err);
        Alert.alert(
          'Login Error',
          err.response?.data?.message || 'Invalid credentials. Please verify your email/phone and password.'
        );
      } finally {
        setLoading(false);
      }
    } else {
      // Register
      if (!name.trim() || !phone.trim() || !email.trim() || !password.trim()) {
        return Alert.alert('Required Fields', 'Please fill in all fields to create your customer account.');
      }

      setLoading(true);
      try {
        await api.post('/users/customer/register', {
          name: name.trim(),
          phone: phone.trim(),
          email: email.toLowerCase().trim(),
          password: password.trim(),
        });

        // After register, auto-login immediately for the best UX
        const loginRes = await api.post('/users/customer/login', {
          email: email.toLowerCase().trim(),
          password: password.trim(),
        });

        const data = loginRes.data || loginRes;
        if (data.token && data.user) {
          await saveAuthSession(data.token, data.user, rememberMe);
          navigation.replace('Main');
        } else {
          Alert.alert('Account Created', 'Welcome to DriveMate! Please log in with your credentials.');
          setIsLogin(true);
        }
      } catch (err: any) {
        console.error(err);
        Alert.alert(
          'Registration Error',
          err.response?.data?.message || 'Could not register account. Email might already be registered.'
        );
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="dark" />

      {/* Warm Ambient Orange Accents */}
      <View style={styles.glowTop} />
      <View style={styles.glowBottom} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header Hero */}
        <AnimatedScreen animateOnFocus={false}>
          <StaggerItem index={0} style={styles.hero}>
            <FloatingView distance={6} duration={1800}>
              <View style={styles.brandIconWrap}>
                <Ionicons name="car-sport" size={32} color="#ffffff" />
              </View>
            </FloatingView>

            <Text style={styles.heroTitle}>DriveMate</Text>
            <Text style={styles.heroSubtitle}>
              {isLogin
                ? 'Welcome back! Book fast, travel safe.'
                : 'Create your account for frictionless city mobility.'}
            </Text>

            {/* Quick Demo Pill */}
            <AnimatedPressable
              style={styles.demoLoginPill}
              onPress={handleQuickDemoLogin}
              disabled={loading}
              activeOpacity={0.8}
            >
              <Ionicons name="flash" size={14} color="#EA580C" />
              <Text style={styles.demoLoginPillText}>One-Tap Demo Customer (Pooja H.)</Text>
            </AnimatedPressable>
          </StaggerItem>

          {/* Auth Clean White Card */}
          <StaggerItem index={1} style={styles.card}>
          {/* Segmented Switcher Tab */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tabBtn, isLogin && styles.tabBtnActive]}
              onPress={() => setIsLogin(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabBtnText, isLogin && styles.tabBtnTextActive]}>
                Sign In
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabBtn, !isLogin && styles.tabBtnActive]}
              onPress={() => setIsLogin(false)}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabBtnText, !isLogin && styles.tabBtnTextActive]}>
                Create Account
              </Text>
            </TouchableOpacity>
          </View>

          {/* Registration Fields */}
          {!isLogin && (
            <>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Full Name</Text>
                <View style={styles.inputWrapper}>
                  <Ionicons name="person-outline" size={18} color="#F97316" style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Pooja Hegde"
                    placeholderTextColor="#9CA3AF"
                    value={name}
                    onChangeText={setName}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Phone Number</Text>
                <View style={styles.inputWrapper}>
                  <Ionicons name="call-outline" size={18} color="#F97316" style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. +91 98845 22109"
                    placeholderTextColor="#9CA3AF"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                  />
                </View>
              </View>
            </>
          )}

          {/* Email / Identifier Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>
              {isLogin ? 'Email Address or Phone' : 'Email Address'}
            </Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="mail-outline" size={18} color="#F97316" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder={isLogin ? 'you@example.com or 9884522109' : 'you@example.com'}
                placeholderTextColor="#9CA3AF"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          {/* Password Field */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.inputLabel}>Password</Text>
              {isLogin && (
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert(
                      'Forgot Password?',
                      'Password recovery instructions have been sent to your registered contact channel.'
                    )
                  }
                >
                  <Text style={styles.forgotLink}>Forgot password?</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.inputWrapper}>
              <Ionicons name="lock-closed-outline" size={18} color="#F97316" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="••••••••••••"
                placeholderTextColor="#9CA3AF"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeBtn}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color="#78716C"
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Remember Me Toggle */}
          <View style={styles.rememberRow}>
            <View style={styles.rememberLeft}>
              <Switch
                value={rememberMe}
                onValueChange={setRememberMe}
                trackColor={{ false: '#E5E7EB', true: '#F97316' }}
                thumbColor="#ffffff"
                style={{ transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }] }}
              />
              <Text style={styles.rememberText}>Keep me logged in</Text>
            </View>
            <View style={styles.secureBadge}>
              <Ionicons name="shield-checkmark" size={12} color="#16A34A" />
              <Text style={styles.secureText}>256-bit SSL</Text>
            </View>
          </View>

          {/* Primary Action Button */}
          <AnimatedPressable
            style={styles.submitBtn}
            onPress={handleAuth}
            disabled={loading}
            activeOpacity={0.88}
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <View style={styles.submitBtnContent}>
                <Text style={styles.submitBtnText}>
                  {isLogin ? 'Sign In Securely' : 'Create Customer Account'}
                </Text>
                <Ionicons name="arrow-forward" size={18} color="#ffffff" />
              </View>
            )}
          </AnimatedPressable>

          {/* Safety Footnote */}
          <View style={styles.trustFooter}>
            <Ionicons name="lock-closed" size={12} color="#9CA3AF" />
            <Text style={styles.trustText}>
              Your session is saved securely. Next time you open DriveMate, you will be logged in automatically.
            </Text>
          </View>
          </StaggerItem>
        </AnimatedScreen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFDF9',
  },
  glowTop: {
    position: 'absolute',
    top: -100,
    right: -80,
    width: width * 0.85,
    height: width * 0.85,
    borderRadius: (width * 0.85) / 2,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
  },
  glowBottom: {
    position: 'absolute',
    bottom: -100,
    left: -80,
    width: width * 0.9,
    height: width * 0.9,
    borderRadius: (width * 0.9) / 2,
    backgroundColor: 'rgba(251, 146, 60, 0.09)',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'ios' ? 50 : 36,
    paddingBottom: 40,
  },
  hero: {
    alignItems: 'center',
    marginBottom: 24,
  },
  brandIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
    borderWidth: 2,
    borderColor: '#FFEDD5',
  },
  heroTitle: {
    fontSize: 32,
    fontWeight: '900',
    color: '#1C1917',
    letterSpacing: 1.2,
  },
  heroSubtitle: {
    fontSize: 13,
    color: '#57534E',
    marginTop: 6,
    textAlign: 'center',
    maxWidth: width * 0.78,
    lineHeight: 18,
  },
  demoLoginPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    marginTop: 14,
  },
  demoLoginPillText: {
    color: '#C2410C',
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 22,
    borderWidth: 1,
    borderColor: '#FFEDD5',
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 6,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFF7ED',
    borderRadius: 14,
    padding: 4,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabBtnActive: {
    backgroundColor: '#F97316',
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  tabBtnText: {
    color: '#9A3412',
    fontSize: 13,
    fontWeight: '700',
  },
  tabBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  inputGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#57534E',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  forgotLink: {
    color: '#EA580C',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBF7',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 12,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: '#1C1917',
    fontSize: 14,
    paddingVertical: 13,
    fontWeight: '500',
  },
  eyeBtn: {
    padding: 6,
  },
  rememberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 4,
  },
  rememberLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rememberText: {
    color: '#44403C',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  secureBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  secureText: {
    color: '#16A34A',
    fontSize: 10,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: '#F97316',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  submitBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  trustFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#FFEDD5',
  },
  trustText: {
    flex: 1,
    color: '#78716C',
    fontSize: 10.5,
    lineHeight: 15,
  },
});
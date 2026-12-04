import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { profileService } from '../services/profileService';
import { useCustomer } from '../../../context/CustomerContext';
import { extractApiErrorMessage } from '../../../services/api';
import {
  AnimatedPressable,
  AnimatedScreen,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

interface PasswordRule {
  label: string;
  passed: boolean;
}

export default function ChangePasswordScreen() {
  const navigation = useNavigation<any>();
  const { currentUser, setCurrentUser } = useCustomer();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const requiresCurrentPassword = currentUser?.hasPassword !== false;

  const rules: PasswordRule[] = [
    { label: 'At least 8 characters long', passed: newPassword.length >= 8 },
    { label: 'Includes at least 1 uppercase letter (A-Z)', passed: /[A-Z]/.test(newPassword) },
    { label: 'Includes at least 1 lowercase letter (a-z)', passed: /[a-z]/.test(newPassword) },
    { label: 'Includes at least 1 number (0-9)', passed: /[0-9]/.test(newPassword) },
    {
      label: 'Different from your current password',
      passed:
        newPassword.length > 0 &&
        (!requiresCurrentPassword || newPassword !== currentPassword),
    },
    {
      label: 'Matches confirmation password',
      passed: newPassword.length > 0 && newPassword === confirmPassword,
    },
  ];

  const allRulesSatisfied = rules.every((r) => r.passed);
  const canSubmit =
    !submitting &&
    allRulesSatisfied &&
    (!requiresCurrentPassword || currentPassword.trim().length > 0);

  const handleSubmit = async () => {
    if (submitLockRef.current || submitting) return;

    setErrorMessage(null);

    if (requiresCurrentPassword && !currentPassword) {
      setErrorMessage('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setErrorMessage('Password must include uppercase, lowercase, and at least one number.');
      return;
    }
    if (requiresCurrentPassword && newPassword === currentPassword) {
      setErrorMessage('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirm password do not match.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const result = await profileService.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (result?.token) {
        await AsyncStorage.setItem('token', result.token);
      }
      if (result?.user) {
        await AsyncStorage.setItem('user', JSON.stringify(result.user));
        setCurrentUser({ ...currentUser, ...result.user });
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      Alert.alert(
        'Password Updated',
        'Your DriveMate account password has been changed securely.',
        [{ text: 'Done', onPress: () => navigation.goBack() }]
      );
    } catch (err: any) {
      const msg = extractApiErrorMessage(err, 'Could not change password. Please try again.');
      setErrorMessage(msg);
      Alert.alert('Change Password Failed', msg);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1a1a2e" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Change Password</Text>
        <View style={{ width: 32 }} />
      </View>

      <AnimatedScreen style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <StaggerItem index={0} style={styles.banner}>
            <View style={styles.bannerIcon}>
              <Ionicons name="shield-checkmark" size={24} color="#F97316" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>Keep Your Account Secure</Text>
              <Text style={styles.bannerSub}>
                Update your password regularly to protect your rides, wallet balance, and personal details.
              </Text>
            </View>
          </StaggerItem>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color="#dc2626" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {requiresCurrentPassword ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Current Password</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={currentPassword}
                  onChangeText={(text) => {
                    setCurrentPassword(text);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Enter your current password"
                  placeholderTextColor="#94a3b8"
                  secureTextEntry={!showCurrent}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowCurrent((prev) => !prev)}
                  accessibilityLabel="Toggle current password visibility"
                >
                  <Ionicons
                    name={showCurrent ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#64748b"
                  />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>New Password</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={(text) => {
                  setNewPassword(text);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Enter a strong new password"
                placeholderTextColor="#94a3b8"
                secureTextEntry={!showNew}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowNew((prev) => !prev)}
                accessibilityLabel="Toggle new password visibility"
              >
                <Ionicons
                  name={showNew ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#64748b"
                />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Confirm New Password</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Re-enter your new password"
                placeholderTextColor="#94a3b8"
                secureTextEntry={!showConfirm}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.eyeBtn}
                onPress={() => setShowConfirm((prev) => !prev)}
                accessibilityLabel="Toggle confirm password visibility"
              >
                <Ionicons
                  name={showConfirm ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#64748b"
                />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.rulesCard}>
            <Text style={styles.rulesHeader}>Password Requirements</Text>
            {rules.map((rule) => (
              <View key={rule.label} style={styles.ruleRow}>
                <Ionicons
                  name={rule.passed ? 'checkmark-circle' : 'ellipse-outline'}
                  size={17}
                  color={rule.passed ? '#10b981' : '#94a3b8'}
                />
                <Text style={[styles.ruleText, rule.passed && styles.ruleTextPassed]}>
                  {rule.label}
                </Text>
              </View>
            ))}
          </View>

          <StaggerItem index={2}>
          <AnimatedPressable
            style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitBtnText}>Update Password</Text>
            )}
          </AnimatedPressable>
          </StaggerItem>
        </ScrollView>
      </KeyboardAvoidingView>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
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
    fontWeight: '700',
    color: '#1C1917',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
    gap: 12,
  },
  bannerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 2,
  },
  bannerSub: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 17,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    flex: 1,
    color: '#b91c1c',
    fontSize: 13,
    fontWeight: '600',
  },
  fieldGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    paddingVertical: 13,
    fontSize: 15,
    color: '#0f172a',
  },
  eyeBtn: {
    padding: 6,
  },
  rulesCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 14,
    marginTop: 6,
    marginBottom: 24,
  },
  rulesHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 10,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 7,
  },
  ruleText: {
    fontSize: 13,
    color: '#64748b',
  },
  ruleTextPassed: {
    color: '#047857',
    fontWeight: '600',
  },
  submitBtn: {
    backgroundColor: '#F97316',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    backgroundColor: '#FDBA74',
  },
  submitBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
});

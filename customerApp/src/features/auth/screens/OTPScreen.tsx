import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StackNavigationProp } from '@react-navigation/stack';
import {
  AnimatedPressable,
  AnimatedScreen,
  FloatingView,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

type Props = {
  navigation: StackNavigationProp<any, 'OTPVerification'>;
};

export default function OTPVerificationScreen({ navigation }: Props) {
  const [otp, setOtp] = useState(['', '', '', '']);
  const inputs = useRef<Array<any>>([]);

  const handleOtpChange = (value: string, index: number) => {
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    if (value && index < 3) {
      inputs.current[index + 1]?.focus();
    }
  };

  const handleVerify = () => {
    navigation.replace('Main');
  };

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
        <Ionicons name="arrow-back" size={24} color="#333" />
      </TouchableOpacity>

      <AnimatedScreen style={styles.content}>
        <StaggerItem index={0}>
          <FloatingView distance={6}>
            <View style={styles.iconContainer}>
              <Ionicons name="lock-closed-outline" size={60} color="#F97316" />
            </View>
          </FloatingView>
        </StaggerItem>
        
        <StaggerItem index={1} style={{ alignItems: 'center' }}>
          <Text style={styles.title}>Verification</Text>
          <Text style={styles.subtitle}>
            Enter the 4-digit code sent to your registered phone number.
          </Text>
        </StaggerItem>

        <StaggerItem index={2} style={{ width: '100%' }}>
          <View style={styles.otpContainer}>
            {otp.map((digit, index) => (
              <TextInput
                key={index}
                ref={(ref) => { inputs.current[index] = ref; }}
                style={styles.otpInput}
                keyboardType="number-pad"
                maxLength={1}
                value={digit}
                onChangeText={(value) => handleOtpChange(value, index)}
                onKeyPress={({ nativeEvent }) => {
                  if (nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
                    inputs.current[index - 1]?.focus();
                  }
                }}
              />
            ))}
          </View>
        </StaggerItem>

        <StaggerItem index={3} style={{ width: '100%' }}>
          <AnimatedPressable style={styles.verifyButton} onPress={handleVerify}>
            <Text style={styles.verifyButtonText}>Verify Now</Text>
          </AnimatedPressable>
        </StaggerItem>

        <StaggerItem index={4}>
          <View style={styles.resendContainer}>
            <Text style={styles.resendText}>Didn't receive the code? </Text>
            <TouchableOpacity>
              <Text style={styles.resendLink}>Resend</Text>
            </TouchableOpacity>
          </View>
        </StaggerItem>
      </AnimatedScreen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  backButton: {
    marginTop: 50,
    marginLeft: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 20,
    backgroundColor: '#f5f5f5',
  },
  content: {
    flex: 1,
    padding: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -50,
  },
  iconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1C1917',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 16,
    color: '#57534E',
    textAlign: 'center',
    marginBottom: 40,
    lineHeight: 24,
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 40,
  },
  otpInput: {
    width: 65,
    height: 65,
    backgroundColor: '#FFFBF7',
    borderRadius: 15,
    color: '#1C1917',
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  verifyButton: {
    backgroundColor: '#F97316',
    width: '100%',
    padding: 18,
    borderRadius: 15,
    alignItems: 'center',
    marginBottom: 30,
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  verifyButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  resendContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  resendText: {
    color: '#57534E',
    fontSize: 15,
  },
  resendLink: {
    color: '#F97316',
    fontSize: 15,
    fontWeight: 'bold',
  },
});

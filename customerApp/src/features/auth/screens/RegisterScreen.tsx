import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { api } from '../../../services/api';
import {
  AnimatedPressable,
  AnimatedScreen,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

export default function RegisterScreen({ navigation }: any) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if(!name || !email || !phone) return Alert.alert("Missing Fields");
    setLoading(true);
    
    try {
      // In this backend, /login acts as Register too if user doesn't exist
      // So we just redirect to login logic or call login directly
      await api.post('/users/login', { name, email, phone, role: 'customer' });
      Alert.alert("Success", "Account created!");
      navigation.navigate('Login');
    } catch (err: any) {
      Alert.alert("Error", "Registration Failed");
    } finally {
        setLoading(false);
    }
  };

  return (
    <AnimatedScreen style={styles.container}>
      <StaggerItem index={0}>
        <Text style={styles.title}>Create Account</Text>
      </StaggerItem>
      
      <StaggerItem index={1}>
        <TextInput style={styles.input} placeholder="Full Name" value={name} onChangeText={setName} />
        <TextInput style={styles.input} placeholder="Email" value={email} autoCapitalize="none" onChangeText={setEmail} />
        <TextInput style={styles.input} placeholder="Phone Number" value={phone} keyboardType="phone-pad" onChangeText={setPhone} />
      </StaggerItem>
      
      <StaggerItem index={2}>
        <AnimatedPressable style={styles.btn} onPress={handleRegister}>
          {loading ? <ActivityIndicator color="#fff"/> : <Text style={styles.btnText}>Sign Up</Text>}
        </AnimatedPressable>
      </StaggerItem>
      
      <StaggerItem index={3}>
        <TouchableOpacity onPress={() => navigation.navigate('Login')}>
          <Text style={styles.link}>Already have an account? Login</Text>
        </TouchableOpacity>
      </StaggerItem>
    </AnimatedScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 30, justifyContent: 'center', backgroundColor: '#FFFFFF' },
  title: { fontSize: 28, fontWeight: 'bold', color: '#1C1917', marginBottom: 30 },
  input: { backgroundColor: '#FFFBF7', borderWidth: 1, borderColor: '#FED7AA', color: '#1C1917', padding: 18, borderRadius: 12, marginBottom: 15, fontSize: 16 },
  btn: { backgroundColor: '#F97316', padding: 18, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  btnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 },
  link: { marginTop: 20, textAlign: 'center', color: '#EA580C', fontWeight: '600' }
});
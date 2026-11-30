import 'react-native-gesture-handler';
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import RootNavigator from './navigation/RootNavigator';
import { navigationRef, flushPendingNavigation } from './navigation/navigationRef';
import { CustomerProvider } from '../context/CustomerContext';
import { ToastProvider } from '../context/ToastContext';
import PushNotificationBridge from '../features/notifications/components/PushNotificationBridge';

export default function App() {
  return (
    <ToastProvider>
      <CustomerProvider>
        <NavigationContainer
          ref={navigationRef}
          onReady={flushPendingNavigation}
          onStateChange={flushPendingNavigation}
        >
          <PushNotificationBridge />
          <RootNavigator />
        </NavigationContainer>
      </CustomerProvider>
    </ToastProvider>
  );
}

import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Platform } from 'react-native';

import RiderDashboard from '../screens/MainDashboard/Dashboard';
import RidesScreen from '../screens/Orders/AvailableOrders';
import TravelScreen from '../screens/Navigation/RouteDetails';
import OffersScreen from '../screens/MainDashboard/Offers';
import ProfileScreen from '../screens/Account/Profile';
import { AnimatedTabIcon } from '../components/animations/MotionPrimitives';

const Tab = createBottomTabNavigator();

export default function MainTabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color, size }) => {
          let iconName = 'ellipse';
          if (route.name === 'Home') iconName = focused ? 'home' : 'home-outline';
          else if (route.name === 'Rides') iconName = focused ? 'time' : 'time-outline';
          else if (route.name === 'Travel') iconName = focused ? 'map' : 'map-outline';
          else if (route.name === 'Offers') iconName = focused ? 'gift' : 'gift-outline';
          else if (route.name === 'My Profile') iconName = focused ? 'person' : 'person-outline';

          return (
            <AnimatedTabIcon
              name={iconName}
              focused={focused}
              size={size}
              color={color}
              accentColor="#f72585"
            />
          );
        },
        tabBarActiveTintColor: '#f72585',
        tabBarInactiveTintColor: 'gray',
        tabBarStyle: {
          backgroundColor: '#ffffff',
          borderTopWidth: 0,
          elevation: 10,
          shadowColor: '#000',
          shadowOpacity: 0.1,
          shadowRadius: 10,
          paddingBottom: Platform.OS === 'ios' ? 20 : 10,
          paddingTop: 10,
          height: Platform.OS === 'ios' ? 85 : 65,
        }
      })}
    >
      <Tab.Screen name="Home" component={RiderDashboard} />
      <Tab.Screen name="Rides" component={RidesScreen} />
      <Tab.Screen name="Travel" component={TravelScreen} />
      <Tab.Screen name="Offers" component={OffersScreen} />
      <Tab.Screen name="My Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

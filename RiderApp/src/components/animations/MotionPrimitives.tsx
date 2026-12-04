import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleProp,
  TouchableOpacity,
  TouchableOpacityProps,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import {
  CardStyleInterpolators,
  StackNavigationOptions,
  TransitionSpecs,
} from '@react-navigation/stack';

export const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Smooth horizontal push transition preset for React Navigation Stack screens.
 */
export const smoothStackScreenOptions: StackNavigationOptions = {
  gestureEnabled: true,
  cardStyleInterpolator: CardStyleInterpolators.forHorizontalIOS,
  transitionSpec: {
    open: {
      animation: 'timing',
      config: {
        duration: 280,
        easing: Easing.out(Easing.cubic),
      },
    },
    close: {
      animation: 'timing',
      config: {
        duration: 240,
        easing: Easing.inOut(Easing.cubic),
      },
    },
  },
};

/**
 * Smooth vertical lift + fade transition preset for modal/support/ride-action screens.
 */
export const liftFadeScreenOptions: StackNavigationOptions = {
  gestureEnabled: true,
  cardStyleInterpolator: CardStyleInterpolators.forFadeFromBottomAndroid,
  transitionSpec: {
    open: TransitionSpecs.FadeInFromBottomAndroidSpec,
    close: TransitionSpecs.FadeOutToBottomAndroidSpec,
  },
};

interface AnimatedScreenProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  offsetY?: number;
  duration?: number;
  animateOnFocus?: boolean;
}

/**
 * Wraps screen content with a crisp entrance animation (fade + upward slide).
 */
export const AnimatedScreen: React.FC<AnimatedScreenProps> = ({
  children,
  style,
  offsetY = 14,
  duration = 320,
  animateOnFocus = true,
}) => {
  const isFocused = useIsFocused();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offsetY)).current;

  useEffect(() => {
    if (animateOnFocus && !isFocused) return;
    opacity.setValue(0.15);
    translateY.setValue(offsetY);

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [animateOnFocus, isFocused, duration, offsetY, opacity, translateY]);

  return (
    <Animated.View style={[{ flex: 1, opacity, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
};

interface StaggerItemProps {
  children: React.ReactNode;
  index?: number;
  delayStep?: number;
  offsetY?: number;
  slideDistance?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Staggers cards, sections, and list items on mount with capped delay.
 */
export const StaggerItem: React.FC<StaggerItemProps> = ({
  children,
  index = 0,
  delayStep = 55,
  offsetY = 18,
  slideDistance,
  style,
}) => {
  const initialOffsetY = slideDistance ?? offsetY;
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(initialOffsetY)).current;
  const scale = useRef(new Animated.Value(0.975)).current;

  useEffect(() => {
    const delay = Math.min(index * delayStep, 360);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 320,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 340,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(scale, {
        toValue: 1,
        delay,
        friction: 8,
        tension: 75,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [index, delayStep, initialOffsetY, opacity, translateY, scale]);

  return (
    <Animated.View style={[{ opacity, transform: [{ translateY }, { scale }] }, style]}>
      {children}
    </Animated.View>
  );
};

interface AnimatedPressableProps extends TouchableOpacityProps {
  children: React.ReactNode;
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Spring-scaled pressable wrapper for tactile button & card interactions.
 */
export const AnimatedPressable: React.FC<AnimatedPressableProps> = ({
  children,
  scaleTo = 0.965,
  style,
  onPressIn,
  onPressOut,
  activeOpacity = 0.9,
  ...rest
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = (e: any) => {
    Animated.spring(scale, {
      toValue: scaleTo,
      friction: 7,
      tension: 180,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
    onPressIn?.(e);
  };

  const handlePressOut = (e: any) => {
    Animated.spring(scale, {
      toValue: 1,
      friction: 6,
      tension: 140,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
    onPressOut?.(e);
  };

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <TouchableOpacity
        {...rest}
        activeOpacity={activeOpacity}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
};

interface PulseBadgeProps {
  children: React.ReactNode;
  active?: boolean;
  maxScale?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Ambient pulse wrapper for live duty dots, surge tags, and active indicators.
 */
export const PulseBadge: React.FC<PulseBadgeProps> = ({
  children,
  active = true,
  maxScale = 1.07,
  duration = 1150,
  style,
}) => {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!active) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: maxScale,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, maxScale, duration, pulse]);

  return <Animated.View style={[{ transform: [{ scale: pulse }] }, style]}>{children}</Animated.View>;
};

interface FloatingViewProps {
  children: React.ReactNode;
  distance?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Gentle floating levitation animation for hero emblems and empty states.
 */
export const FloatingView: React.FC<FloatingViewProps> = ({
  children,
  distance = 5,
  duration = 1600,
  style,
}) => {
  const translateY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(translateY, {
          toValue: -distance,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [distance, duration, translateY]);

  return <Animated.View style={[{ transform: [{ translateY }] }, style]}>{children}</Animated.View>;
};

interface AnimatedTabIconProps {
  name: any;
  focused: boolean;
  color: string;
  size: number;
  accentColor?: string;
}

/**
 * Crisp bottom-tab icon with spring bounce and active underline indicator dot.
 */
export const AnimatedTabIcon: React.FC<AnimatedTabIconProps> = ({
  name,
  focused,
  color,
  size,
  accentColor = '#f72585',
}) => {
  const scale = useRef(new Animated.Value(focused ? 1.12 : 1)).current;
  const dotScale = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: focused ? 1.15 : 1,
        friction: 5,
        tension: 160,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(dotScale, {
        toValue: focused ? 1 : 0,
        friction: 6,
        tension: 150,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [focused, scale, dotScale]);

  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={name} size={size} color={color} />
      </Animated.View>
      <Animated.View
        style={{
          marginTop: 2,
          width: 14,
          height: 3,
          borderRadius: 2,
          backgroundColor: accentColor,
          opacity: dotScale,
          transform: [{ scaleX: dotScale }],
        }}
      />
    </View>
  );
};

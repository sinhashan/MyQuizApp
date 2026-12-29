import { Ionicons } from '@expo/vector-icons';
import { Tabs, useSegments } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import type { BottomTabBarButtonProps } from 'expo-router/build/react-navigation/bottom-tabs/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../../src/theme';

function TabBarButton({
  children,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
}: BottomTabBarButtonProps) {
  const [hovered, setHovered] = useState(false);
  const selected = accessibilityState?.selected === true;

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      onPress={onPress}
      onLongPress={onLongPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.tabItem,
        selected && styles.activeTabItem,
        (hovered || pressed) && styles.tabHover,
      ]}
    >
      {children}
    </Pressable>
  );
}

export default function TabsLayout() {
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const isTabHome = segments.length <= 2;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarActiveBackgroundColor: colors.primaryTint,
        tabBarInactiveBackgroundColor: colors.surface,
        tabBarStyle: [
          styles.tabBar,
          { height: 68 + insets.bottom, paddingBottom: Math.max(8, insets.bottom) },
          !isTabHome && styles.hiddenTabBar,
        ],
        tabBarItemStyle: {
          flex: 1,
          marginHorizontal: 2,
          marginVertical: 2,
          borderRadius: 14,
          overflow: 'hidden',
        },
        tabBarButton: (props) => <TabBarButton {...props} />,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              size={24}
              color={focused ? colors.primary : colors.textSecondary}
            />
          ),
          tabBarLabel: ({ focused }) => (
            <Text style={[styles.label, focused && styles.activeLabel]}>
              Home
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="formulas"
        options={{
          title: 'Library',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'library' : 'library-outline'}
              size={24}
              color={focused ? colors.primary : colors.textSecondary}
            />
          ),
          tabBarLabel: ({ focused }) => (
            <Text style={[styles.label, focused && styles.activeLabel]}>
              Library
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="books"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="ncert"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="colleges"
        options={{
          title: 'Colleges',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'business' : 'business-outline'}
              size={24}
              color={focused ? colors.primary : colors.textSecondary}
            />
          ),
          tabBarLabel: ({ focused }) => (
            <Text style={[styles.label, focused && styles.activeLabel]}>
              Colleges
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="study"
        options={{
          title: 'Study',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'trail-sign' : 'trail-sign-outline'}
              size={24}
              color={focused ? colors.primary : colors.textSecondary}
            />
          ),
          tabBarLabel: ({ focused }) => (
            <Text style={[styles.label, focused && styles.activeLabel]}>
              Study
            </Text>
          ),
        }}
      />
      <Tabs.Screen
        name="social"
        options={{
          title: 'Social',
          tabBarIcon: ({ focused }) => (
            <Ionicons
              name={focused ? 'people' : 'people-outline'}
              size={24}
              color={focused ? colors.primary : colors.textSecondary}
            />
          ),
          tabBarLabel: ({ focused }) => (
            <Text style={[styles.label, focused && styles.activeLabel]}>
              Social
            </Text>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    height: 72,
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 7,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    elevation: 2,
  },
  hiddenTabBar: {
    display: 'none',
  },
  tabItem: {
    flex: 1,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 14,
  },
  activeTabItem: {
    backgroundColor: colors.primaryTint,
  },
  tabHover: {
    backgroundColor: colors.neutralTint,
  },
  label: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  activeLabel: {
    fontWeight: '700',
    color: colors.primary,
  },
});
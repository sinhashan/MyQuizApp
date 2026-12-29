import { Stack } from 'expo-router';

// Notifications tab: a nested Stack holding 2 screens (index + 2).
export default function NotificationsTabLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="2" />
      <Stack.Screen name="3" />
    </Stack>
  );
}

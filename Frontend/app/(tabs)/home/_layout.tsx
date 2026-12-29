import { Stack } from 'expo-router';

// Home tab: exam selection and index list screens.
export default function HomeTabLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="2" />
      <Stack.Screen name="3" />
      <Stack.Screen name="4" />
      <Stack.Screen name="5" />
      <Stack.Screen name="6" />
      <Stack.Screen name="7" />
      <Stack.Screen name="8" />
      <Stack.Screen name="9" />
      <Stack.Screen name="10" />
      <Stack.Screen name="profile" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="backup" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="notification-inbox" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}

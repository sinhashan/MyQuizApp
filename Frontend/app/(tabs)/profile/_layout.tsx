import { Stack } from 'expo-router';

// Profile tab: a nested Stack holding 2 screens (index + 2).
export default function ProfileTabLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="2" />
    </Stack>
  );
}

import { Stack } from 'expo-router';

export default function StudyTabLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="chapter" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="test" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}

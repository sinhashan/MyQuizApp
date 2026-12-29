import { Stack } from 'expo-router';

export default function CollegesLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="syllabus" />
      <Stack.Screen name="syllabus-pdf" />
      <Stack.Screen name="cutoff" />
      <Stack.Screen name="rank" />
      <Stack.Screen name="[id]" />
    </Stack>
  );
}

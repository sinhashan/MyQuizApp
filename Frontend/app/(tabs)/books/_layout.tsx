import { Stack } from 'expo-router';

export default function BooksLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="exampler" />
      <Stack.Screen name="syllabus" />
      <Stack.Screen name="syllabus-pdf" />
    </Stack>
  );
}

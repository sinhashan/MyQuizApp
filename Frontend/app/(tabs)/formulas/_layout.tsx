import { Stack } from 'expo-router';

// Notes tab: library landing, formulas, and chapter PDF routes.
export default function FormulasTabLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="1" />
      <Stack.Screen name="exampler" />
      <Stack.Screen name="ncert-books" />
      <Stack.Screen name="ncert-books-pdf" />
      <Stack.Screen name="ncert-exercise" />
      <Stack.Screen name="2" />
      <Stack.Screen name="3" />
      <Stack.Screen name="5" />
      <Stack.Screen name="6" />
    </Stack>
  );
}

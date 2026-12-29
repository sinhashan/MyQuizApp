import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import { colors } from '../../theme';

export function SocialAvatar({
  uri,
  name,
  size,
  style,
  textStyle,
}: {
  uri: string | null;
  name: string;
  size: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [uri]);

  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }, style]}>
      {uri && !failed ? (
        <Image
          accessibilityLabel={`${name} profile photo`}
          onError={() => setFailed(true)}
          resizeMode="cover"
          source={{ uri }}
          style={[styles.image, { borderRadius: size / 2 }]}
        />
      ) : (
        <Text style={[styles.initial, textStyle]}>{name.replace(/^@/, '').slice(0, 1).toUpperCase()}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.primaryTint },
  image: { position: 'absolute', width: '100%', height: '100%' },
  initial: { color: colors.primary, fontSize: 14, fontWeight: '900' },
});

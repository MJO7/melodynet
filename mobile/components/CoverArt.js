import React, { useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { colors } from '../theme';

// Album cover or artist photo. Falls back to a plain tile when there is no
// image or it fails to load.
export function CoverArt({ uri, size = 96, round = false, label = '♪' }) {
  const [failed, setFailed] = useState(false);
  const shape = { width: size, height: size, borderRadius: round ? size / 2 : 14 };

  if (uri && !failed) {
    return <Image source={{ uri }} style={shape} onError={() => setFailed(true)} />;
  }
  return (
    <View style={[styles.fallback, shape]}>
      <Text style={[styles.label, { fontSize: size / 2.4 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontWeight: '700' },
});

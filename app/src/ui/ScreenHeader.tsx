import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { IconButton } from './Icon';
import { useTheme } from '../theme';

/** Header for screens pushed from the sidebar: back chevron + centered title. */
export default function ScreenHeader({
  title,
  right,
}: {
  title: string;
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  const navigation = useNavigation();
  return (
    <View style={styles.header}>
      <IconButton
        name="chevron-back"
        size={24}
        label="Back"
        onPress={() => navigation.goBack()}
      />
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    height: 52,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  right: { width: 40, alignItems: 'center' },
});

import { View, StyleSheet } from 'react-native';
import { Slot, usePathname } from 'expo-router';
import { TVSidebar } from '../../src/components/tv/TVSidebar';

export default function TVLayout() {
  const pathname = usePathname();
  const isLive = pathname?.includes('/live');

  return (
    <View style={styles.container}>
      <View style={[styles.mainContent, !isLive && styles.mainContentWithSidebar]}>
        <Slot />
      </View>
      {!isLive && <TVSidebar />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  mainContent: {
    flex: 1,
    height: '100%',
  },
  mainContentWithSidebar: {
    paddingLeft: 72,
  },
});

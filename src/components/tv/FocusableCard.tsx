import React, { useState } from 'react';
import {
  Pressable,
  View,
  Text,
  StyleSheet,
  ViewStyle,
  StyleProp,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../../theme/colors';
import { EnrichedPosterImage } from '../common/EnrichedPosterImage';

interface FocusableCardProps {
  title: string;
  imageUrl?: string;
  subtitle?: string;
  badge?: string;
  rating?: number | string;
  onPress: () => void;
  onFocus?: () => void;
  aspectRatio?: number; // default 2/3 for posters, 16/9 for banners
  width?: number;
  style?: StyleProp<ViewStyle>;
  hasTVPreferredFocus?: boolean;
  type?: 'movie' | 'series';
}

export const FocusableCard: React.FC<FocusableCardProps> = ({
  title,
  imageUrl,
  subtitle,
  badge,
  rating,
  onPress,
  onFocus,
  aspectRatio = 2 / 3,
  width = 160,
  style,
  hasTVPreferredFocus = false,
  type = 'movie',
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus = () => {
    setIsFocused(true);
    onFocus?.();
  };

  const handleBlur = () => {
    setIsFocused(false);
  };

  const height = width / aspectRatio;

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onPress={onPress}
      style={[
        styles.cardContainer,
        { width, height },
        isFocused && styles.focused,
        style,
      ]}
    >
      <EnrichedPosterImage
        sourceUri={imageUrl}
        title={title}
        type={type}
        containerStyle={StyleSheet.absoluteFill}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        fallbackIcon={type === 'series' ? 'albums-outline' : 'film-outline'}
      />

      {/* Dark gradient at bottom for legible titles */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.85)']}
        style={styles.gradient}
      />

      {/* Badges on Top */}
      <View style={styles.topRow}>
        {badge ? (
          <View style={styles.badgeContainer}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : (
          <View />
        )}
        {rating && Number(rating) > 0 ? (
          <View style={styles.ratingBadge}>
            <Text style={styles.ratingText}>★ {rating}</Text>
          </View>
        ) : null}
      </View>

      {/* Content Info at Bottom */}
      <View style={styles.infoContainer}>
        <Text style={[styles.title, isFocused && styles.titleFocused]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#16181E',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    marginRight: 14,
  },
  focused: {
    borderColor: '#FFFFFF',
    transform: [{ scale: Platform.isTV ? 1.06 : 1.04 }],
    elevation: 12,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    zIndex: 10,
  },
  placeholder: {
    backgroundColor: '#262629',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  placeholderText: {
    color: '#8E8E93',
    fontSize: 13,
    textAlign: 'center',
    fontWeight: 'bold',
  },
  gradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  topRow: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeContainer: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  badgeText: {
    color: '#000000',
    fontSize: 10.5,
    fontWeight: '800',
  },
  ratingBadge: {
    backgroundColor: 'rgba(10, 12, 16, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  ratingText: {
    color: '#FBBF24',
    fontSize: 10.5,
    fontWeight: '800',
  },
  infoContainer: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  titleFocused: {
    color: colors.focusRing,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
  },
});

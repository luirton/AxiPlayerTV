import { useState } from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  View,
  StyleProp,
  ViewStyle,
  TextStyle,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { tvColors } from '../../theme/tvTheme';

interface FocusablePillProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  badge?: string | number;
  isSelected?: boolean;
  onPress: () => void;
  onFocus?: () => void;
  hasTVPreferredFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  variant?: 'category' | 'sort' | 'tab' | 'action';
  activeColor?: string;
}

export const FocusablePill: React.FC<FocusablePillProps> = ({
  label,
  icon,
  iconColor,
  badge,
  isSelected = false,
  onPress,
  onFocus,
  hasTVPreferredFocus = false,
  style,
  textStyle,
  variant = 'category',
  activeColor,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus = () => {
    setIsFocused(true);
    onFocus?.();
  };

  const handleBlur = () => {
    setIsFocused(false);
  };

  // Cores de fundo e texto seguindo o padrão unificado:
  // Focado pelo D-Pad: Cinza Claro (#E0E0E0) com texto/ícone Preto (#000000)
  // Selecionado: Branco (#FFFFFF) com texto/ícone Preto (#000000)
  // Inativo: Fundo escuro (#181818) com borda discreta
  const getBackgroundColor = () => {
    if (isFocused) {
      return tvColors.focusGray; // #E0E0E0
    }
    if (isSelected) {
      if (activeColor) return activeColor;
      return '#FFFFFF';
    }
    return '#181818';
  };

  const getBorderColor = () => {
    if (isFocused || isSelected) {
      return '#FFFFFF';
    }
    return '#262626';
  };

  const getTextColor = () => {
    if (isFocused || isSelected) {
      return '#000000';
    }
    return '#CBD5E1';
  };

  const currentTextColor = getTextColor();

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onPress={onPress}
      style={[
        styles.pill,
        variant === 'tab' && styles.tabPill,
        {
          backgroundColor: getBackgroundColor(),
          borderColor: getBorderColor(),
        },
        isFocused && styles.pillFocused,
        isSelected && styles.pillSelected,
        style,
      ]}
    >
      <View style={styles.contentRow}>
        {icon && (
          <Ionicons
            name={icon}
            size={14}
            color={iconColor || currentTextColor}
            style={styles.icon}
          />
        )}
        <Text
          style={[
            styles.label,
            { color: currentTextColor },
            (isSelected || isFocused) && styles.labelActive,
            textStyle,
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {badge !== undefined && (
          <View
            style={[
              styles.badge,
              (isFocused || isSelected) && styles.badgeActive,
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                (isFocused || isSelected) && styles.badgeTextActive,
              ]}
            >
              {badge}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  tabPill: {
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  pillFocused: {
    borderWidth: 2,
    transform: [{ scale: Platform.isTV ? 1.06 : 1.03 }],
    elevation: 10,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    zIndex: 10,
  },
  pillSelected: {
    borderWidth: 1.5,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    marginRight: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  labelActive: {
    fontWeight: '900',
  },
  badge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  badgeActive: {
    backgroundColor: '#000000',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  badgeTextActive: {
    color: '#FFFFFF',
  },
});

import React, { useState } from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  StyleProp,
  Platform,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { tvColors, tvRadius } from '../../theme/tvTheme';

interface FocusableButtonProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  variant?: 'primary' | 'secondary' | 'danger';
  hasTVPreferredFocus?: boolean;
}

export const FocusableButton: React.FC<FocusableButtonProps> = ({
  label,
  icon,
  onPress,
  style,
  textStyle,
  variant = 'primary',
  hasTVPreferredFocus = false,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const getBackgroundColor = () => {
    if (variant === 'danger') {
      return isFocused ? '#FF3B30' : '#2A1215';
    }
    if (variant === 'secondary') {
      return isFocused ? tvColors.focusGray : '#1C1C1E'; // #E0E0E0 quando focado
    }
    // primary: Branco puro quando não focado, Cinza Claro quando focado/selecionado
    return isFocused ? tvColors.focusGray : '#FFFFFF';
  };

  const getBorderColor = () => {
    if (isFocused) {
      return '#FFFFFF';
    }
    if (variant === 'secondary') {
      return 'rgba(255, 255, 255, 0.15)';
    }
    if (variant === 'danger') {
      return 'rgba(255, 69, 58, 0.3)';
    }
    return '#FFFFFF';
  };

  const getTextColor = () => {
    if (variant === 'danger') {
      return isFocused ? '#FFFFFF' : '#FF453A';
    }
    if (variant === 'secondary') {
      return isFocused ? '#000000' : '#FFFFFF';
    }
    // primary: Sempre preto para contraste com fundo branco/cinza claro
    return '#000000';
  };

  const textColor = getTextColor();

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.container,
        {
          backgroundColor: getBackgroundColor(),
          borderColor: getBorderColor(),
        },
        isFocused && styles.focused,
        style,
      ]}
    >
      <View style={styles.contentRow}>
        {icon && (
          <Ionicons
            name={icon}
            size={18}
            color={textColor}
            style={styles.icon}
          />
        )}
        <Text style={[styles.label, { color: textColor }, textStyle]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: tvRadius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  focused: {
    transform: [{ scale: Platform.isTV ? 1.06 : 1.03 }],
    elevation: 12,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    marginRight: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
});

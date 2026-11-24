import React, { useState } from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  StyleProp,
  ViewStyle,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { tvColors } from '../../theme/tvTheme';

interface TVBackButtonProps {
  onPress: () => void;
  label?: string;
  hasTVPreferredFocus?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const TVBackButton: React.FC<TVBackButtonProps> = ({
  onPress,
  label = 'Voltar',
  hasTVPreferredFocus = false,
  style,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.button,
        isFocused && styles.focused,
        style,
      ]}
    >
      <Ionicons
        name="arrow-back"
        size={18}
        color={isFocused ? '#000000' : '#FFFFFF'}
        style={styles.icon}
      />
      {label ? (
        <Text style={[styles.label, isFocused && styles.labelFocused]}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#181818',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#2A2A2A',
    alignSelf: 'flex-start',
  },
  focused: {
    borderColor: '#FFFFFF',
    backgroundColor: tvColors.focusGray, // #E0E0E0 (Cinza Claro Selecionado)
    transform: [{ scale: Platform.isTV ? 1.06 : 1.03 }],
    elevation: 10,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    zIndex: 10,
  },
  icon: {
    marginRight: 6,
  },
  label: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
    letterSpacing: 0.3,
  },
  labelFocused: {
    color: '#000000',
    fontWeight: '900',
  },
});

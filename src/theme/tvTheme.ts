import { StyleSheet, Platform } from 'react-native';

/**
 * Axi Player TV - Sistema de Design e Estilo Unificado Oficial
 * Novo padrão de cores:
 * - Fundos: Preto Puro OLED (#000000, #0D0D0D, #121212)
 * - Botão Assistir / Ações Primárias: Branco (#FFFFFF) com texto/ícone preto (#000000)
 * - Seleção e Foco D-Pad: Cinza Claro (#E0E0E0) com texto preto (#000000)
 * - Botões Secundários: Cinza Escuro (#1C1C1E), focando em Cinza Claro (#E0E0E0)
 */

export const tvColors = {
  // Backgrounds (Preto Puro OLED)
  background: '#000000',
  surface: '#0D0D0D',
  surfaceLight: '#181818',
  surfaceHighlight: '#262626',
  card: '#121212',
  cardHover: '#202020',
  overlayDark: 'rgba(0, 0, 0, 0.95)',
  overlayBackdrop: 'rgba(0, 0, 0, 0.85)',

  // Botões de Ação Primária ("Assistir", "Continuar", "Sintonizar")
  buttonPrimary: '#FFFFFF',
  buttonPrimaryText: '#000000',
  buttonPrimaryBorder: '#FFFFFF',

  // Seleção e Foco do Sistema (Cinza Claro / Alto Contraste)
  focusGray: '#E0E0E0',
  focusGrayLight: '#EEEEEE',
  focusGrayDark: '#2C2C2C',
  focusRing: '#FFFFFF',
  focusBackground: '#E0E0E0',
  focusSurface: '#1F1F1F',

  // Estado Selecionado (Categorias ativas, abas ativas, canal sintonizado)
  selectionBg: '#FFFFFF',
  selectionText: '#000000',
  selectionBorder: '#FFFFFF',

  // Ações Secundárias ("Detalhes", "Minha lista", "Assistir depois", "Salvar e Sair")
  buttonSecondary: '#1C1C1E',
  buttonSecondaryBorder: 'rgba(255, 255, 255, 0.15)',
  buttonSecondaryText: '#FFFFFF',
  buttonSecondaryFocused: '#E0E0E0',
  buttonSecondaryFocusedText: '#000000',

  // Cores de compatibilidade
  primary: '#FFFFFF',
  secondary: '#E0E0E0',
  neonCyan: '#00E5FF',
  neonPurple: '#A855F7',
  neonMagenta: '#D946EF',

  // Hierarquia de Texto
  text: '#FFFFFF',
  textPrimary: '#FFFFFF',
  textSecondary: '#A0A0A5',
  textMuted: '#707075',
  textSubtle: '#4A4A50',
  textInverse: '#000000',

  // Bordas e Divisores
  border: '#242424',
  borderLight: 'rgba(255, 255, 255, 0.15)',
  borderHighlight: '#FFFFFF',

  // Badges & Status do Sistema
  badgeDestaque: '#FFFFFF',
  badgeDestaqueText: '#000000',
  badgeLive: '#FF1744',
  badge4KBackground: 'rgba(255, 255, 255, 0.12)',
  badge4KBorder: 'rgba(255, 255, 255, 0.22)',
  ratingStar: '#FFD700',
  success: '#00E676',
  warning: '#FFB300',
  error: '#FF3B30',
  info: '#FFFFFF',
};

export const tvTypography = {
  heroTitle: {
    fontSize: 28,
    fontWeight: '900' as const,
    color: tvColors.textPrimary,
    letterSpacing: 0.5,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800' as const,
    color: tvColors.textPrimary,
    letterSpacing: 0.3,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700' as const,
    color: tvColors.textPrimary,
  },
  body: {
    fontSize: 13,
    fontWeight: '500' as const,
    color: tvColors.textSecondary,
    lineHeight: 19,
  },
  synopsis: {
    fontSize: 13,
    fontWeight: '500' as const,
    color: tvColors.textSecondary,
    lineHeight: 19,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800' as const,
    color: tvColors.textPrimary,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '900' as const,
  },
};

export const tvSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  hero: 32,
};

export const tvRadius = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 999,
};

/**
 * Estilos oficiais unificados para todos os botões e componentes do sistema.
 */
export const tvStyles = StyleSheet.create({
  // Container de Tela Dark Black OLED
  screenContainer: {
    flex: 1,
    backgroundColor: tvColors.background,
  },

  // Barra Superior (Top Bar)
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: tvColors.background,
    zIndex: 20,
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: tvColors.border,
  },

  // =========================================================================
  // BOTÕES PRIMÁRIOS ("Assistir", "Continuar", "Assistir Agora")
  // Não focado: BRANCO (#FFFFFF) com texto e ícone PRETO (#000000)
  // Focado / Selecionado: CINZA CLARO (#E0E0E0) com texto PRETO (#000000)
  // =========================================================================
  watchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tvColors.buttonPrimary, // #FFFFFF (Branco)
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: tvRadius.md,
    borderWidth: 2,
    borderColor: tvColors.buttonPrimaryBorder,
  },
  watchButtonFocused: {
    backgroundColor: tvColors.focusGray, // #E0E0E0 (Cinza Claro Selecionado)
    borderColor: '#FFFFFF',
    transform: [{ scale: Platform.isTV ? 1.06 : 1.03 }],
    elevation: 14,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  watchButtonText: {
    color: tvColors.buttonPrimaryText, // #000000 (Preto de alto contraste)
    fontWeight: '900',
    fontSize: 14,
    marginLeft: 6,
  },

  // Botão Dialog "Continuar Assistindo" (Branco Sólido -> Cinza Claro no foco)
  dialogBtnContinueWhite: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: tvRadius.md,
  },
  dialogBtnContinueWhiteFocused: {
    backgroundColor: tvColors.focusGray, // #E0E0E0 (Cinza Claro Selecionado)
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.06 }],
  },
  dialogBtnContinueWhiteText: {
    color: '#000000',
    fontWeight: '900',
    fontSize: 14,
  },

  // =========================================================================
  // BOTÕES SECUNDÁRIOS ("Detalhes", "Minha lista", "Assistir depois", "Salvar e Sair")
  // Não focado: Cinza escuro (#1C1C1E) com texto BRANCO (#FFFFFF)
  // Focado: Cinza claro (#E0E0E0) com texto PRETO (#000000)
  // =========================================================================
  actionIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tvColors.buttonSecondary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: tvRadius.md,
    borderWidth: 1.5,
    borderColor: tvColors.buttonSecondaryBorder,
  },
  actionIconBtnFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: tvColors.focusGray, // #E0E0E0
    transform: [{ scale: 1.06 }],
  },
  actionBtnText: {
    color: tvColors.buttonSecondaryText,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },
  actionBtnTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },

  // Botão de Trailer
  trailerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1C1C1E',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: tvRadius.md,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  trailerButtonText: {
    color: tvColors.textPrimary,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },

  // =========================================================================
  // PILLS E ABAS (Categorias, Ordenação, Abas de Modais)
  // Ativo/Selecionado: BRANCO (#FFFFFF) com texto PRETO (#000000)
  // Focado pelo D-Pad: CINZA CLARO (#E0E0E0) com texto PRETO (#000000)
  // Inativo: Fundo escuro (#181818) com borda discreta (#262626)
  // =========================================================================
  pillBase: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#181818',
    borderColor: '#262626',
    marginRight: 8,
  },
  pillSelected: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  pillFocused: {
    backgroundColor: tvColors.focusGray, // #E0E0E0
    borderColor: '#FFFFFF',
    transform: [{ scale: Platform.isTV ? 1.06 : 1.03 }],
    elevation: 10,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  pillTextActive: {
    color: '#000000',
    fontWeight: '900',
  },

  // Badge 4K UHD
  badge4K: {
    backgroundColor: tvColors.badge4KBackground,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: tvRadius.xs,
    borderWidth: 1,
    borderColor: tvColors.badge4KBorder,
  },
  badge4KText: {
    color: tvColors.textPrimary,
    fontSize: 10,
    fontWeight: '800',
  },

  // Badge DESTAQUE (Branco com Texto Preto - Padrão Alto Contraste Oficial)
  badgeDestaque: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: tvRadius.xs,
    zIndex: 10,
  },
  badgeDestaqueText: {
    color: '#000000',
    fontWeight: '900',
    fontSize: 9,
    letterSpacing: 0.5,
  },

  // Rating Box
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 4,
    gap: 6,
  },
  ratingNumber: {
    color: '#FFD700',
    fontWeight: '900',
    fontSize: 15,
  },
  ratingDivider: {
    color: tvColors.textSubtle,
    fontWeight: '600',
  },
  ratingYear: {
    color: tvColors.textSecondary,
    fontWeight: '700',
    fontSize: 14,
  },

  // Tag / Chip de Gênero
  genreChip: {
    backgroundColor: '#181818',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: tvRadius.sm,
    borderWidth: 1,
    borderColor: '#262626',
  },
  genreChipText: {
    color: '#E0E7FF',
    fontSize: 12,
    fontWeight: '600',
  },
});

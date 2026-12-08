import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Modal,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TVBackButton } from './TVBackButton';
import { cleanCategoryName } from '../../utils/categoryFormatter';
import { Category } from '../../types/iptv';

export type VodSortMode = 'default' | 'year_desc' | 'asc' | 'desc';
export type VodCatalogViewMode = 'smart' | 'raw';

interface YearOption {
  value: string;
  label: string;
}

interface TVVodFilterHeaderProps {
  screenTitle: 'Filmes' | 'Séries';
  mediaType: 'movie' | 'series';
  allLabel: string;
  onBack: () => void;
  viewMode: VodCatalogViewMode;
  hasSmartCategories: boolean;
  onChangeViewMode: (mode: VodCatalogViewMode) => void;
  sortMode: VodSortMode;
  onChangeSortMode: (sort: VodSortMode) => void;
  categories: Category[];
  /** IDs selecionados: vazio ou ['all'] = Todos; no modo 'smart' permite múltiplos chips simultâneos (ex: ✓ Lançamentos + ✓ Animes) */
  selectedCategoryIds: string[];
  onSelectAllCategories: () => void;
  onToggleCategory: (cat: Category) => void;
  availableGenres: { name: string; count: number }[];
  selectedGenres: string[];
  onToggleGenre: (genreName: string) => void;
  onClearGenres: () => void;
  yearOptions: YearOption[];
  selectedYear: string;
  onSelectYear: (yearValue: string) => void;
}

const SORT_LABELS: Record<VodSortMode, string> = {
  default: 'Padrão',
  year_desc: 'Mais Recentes',
  asc: 'Ordem A–Z',
  desc: 'Ordem Z–A',
};

const SORT_SHORT_LABELS: Record<VodSortMode, string> = {
  default: 'Padrão',
  year_desc: 'Ano',
  asc: 'A–Z',
  desc: 'Z–A',
};

/**
 * Botão focável discreto e clean para TV D-Pad
 */
const CleanFocusableButton: React.FC<{
  onPress: () => void;
  hasTVPreferredFocus?: boolean;
  style?: any;
  focusedStyle?: any;
  children: (isFocused: boolean) => React.ReactNode;
}> = ({ onPress, hasTVPreferredFocus, style, focusedStyle, children }) => {
  const [isFocused, setIsFocused] = useState(false);
  return (
    <Pressable
      focusable={true}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[style, isFocused && styles.genericFocusRing, isFocused && focusedStyle]}
    >
      {children(isFocused)}
    </Pressable>
  );
};

export const TVVodFilterHeader: React.FC<TVVodFilterHeaderProps> = ({
  screenTitle,
  mediaType,
  allLabel,
  onBack,
  viewMode,
  hasSmartCategories,
  onChangeViewMode,
  sortMode,
  onChangeSortMode,
  categories,
  selectedCategoryIds,
  onSelectAllCategories,
  onToggleCategory,
  availableGenres,
  selectedGenres,
  onToggleGenre,
  onClearGenres,
  yearOptions,
  selectedYear,
  onSelectYear,
}) => {
  const [openMenu, setOpenMenu] = useState<'none' | 'sort' | 'genres' | 'year'>('none');

  const isAllSelected =
    selectedCategoryIds.length === 0 ||
    (selectedCategoryIds.length === 1 && selectedCategoryIds[0] === 'all');

  const yearButtonText =
    selectedYear === 'all'
      ? 'Ano: Todos'
      : selectedYear === 'classic'
      ? 'Ano: Clássicos'
      : `Ano: ${selectedYear}`;

  const filtersButtonText =
    selectedGenres.length === 0
      ? 'Filtros'
      : selectedGenres.length === 1
      ? selectedGenres[0]
      : `Filtros (${selectedGenres.length})`;

  const hasExtraFilters = selectedGenres.length > 0 || selectedYear !== 'all';

  return (
    <View style={styles.headerContainer}>
      {/* ===================================================================== */}
      {/* LINHA 1: Voltar + Título à esquerda | Cápsula Inteligente/Pastas + Ordenação à direita */}
      {/* ===================================================================== */}
      <View style={styles.topRow}>
        <View style={styles.leftTitleRow}>
          <TVBackButton onPress={onBack} label="Voltar" />
          <Text style={styles.screenTitleText}>{screenTitle}</Text>
        </View>

        <View style={styles.rightControlsRow}>
          {hasSmartCategories && (
            <View style={styles.segmentedCapsule}>
              <CleanFocusableButton
                onPress={() => onChangeViewMode('smart')}
                style={[
                  styles.segmentBtn,
                  viewMode === 'smart' && styles.segmentBtnActive,
                ]}
                focusedStyle={styles.segmentBtnFocused}
              >
                {(isFocused) => {
                  const darkText = viewMode === 'smart' || isFocused;
                  return (
                    <View style={styles.btnInnerRow}>
                      <Ionicons
                        name="sparkles"
                        size={13}
                        color={darkText ? '#000000' : '#94A3B8'}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.segmentText,
                          darkText && styles.segmentTextActive,
                        ]}
                      >
                        Inteligente
                      </Text>
                    </View>
                  );
                }}
              </CleanFocusableButton>

              <CleanFocusableButton
                onPress={() => onChangeViewMode('raw')}
                style={[
                  styles.segmentBtn,
                  viewMode === 'raw' && styles.segmentBtnActive,
                ]}
                focusedStyle={styles.segmentBtnFocused}
              >
                {(isFocused) => {
                  const darkText = viewMode === 'raw' || isFocused;
                  return (
                    <View style={styles.btnInnerRow}>
                      <Ionicons
                        name="folder-outline"
                        size={14}
                        color={darkText ? '#000000' : '#94A3B8'}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={[
                          styles.segmentText,
                          darkText && styles.segmentTextActive,
                        ]}
                      >
                        Pastas da Lista
                      </Text>
                    </View>
                  );
                }}
              </CleanFocusableButton>
            </View>
          )}

          {/* Dropdown Único de Ordenação: ↑↓ Padrão ▾ */}
          <CleanFocusableButton
            onPress={() => setOpenMenu('sort')}
            style={[
              styles.dropdownTriggerBtn,
              sortMode !== 'default' && styles.dropdownTriggerBtnHighlighted,
            ]}
            focusedStyle={styles.dropdownTriggerBtnFocused}
          >
            {(isFocused) => (
              <View style={styles.btnInnerRow}>
                <Ionicons
                  name="swap-vertical-outline"
                  size={14}
                  color={isFocused ? '#000000' : '#CBD5E1'}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.dropdownTriggerText,
                    isFocused && styles.dropdownTriggerTextFocused,
                  ]}
                >
                  {SORT_SHORT_LABELS[sortMode]}
                </Text>
                <Ionicons
                  name="chevron-down"
                  size={13}
                  color={isFocused ? '#000000' : '#94A3B8'}
                  style={{ marginLeft: 6 }}
                />
              </View>
            )}
          </CleanFocusableButton>
        </View>
      </View>

      {/* ===================================================================== */}
      {/* LINHA 2: Chips Clean (Todos | ✓ Selecionados | + Disponíveis)         */}
      {/* ===================================================================== */}
      <View style={styles.chipsRowWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScrollContent}
        >
          {/* Pílula Principal: Todos os Filmes / Todas as Séries */}
          <CleanFocusableButton
            onPress={onSelectAllCategories}
            style={[styles.chipBase, isAllSelected && styles.chipPrimaryAllActive]}
            focusedStyle={styles.chipFocused}
          >
            {(isFocused) => {
              const darkText = isAllSelected || isFocused;
              return (
                <Text
                  style={[
                    styles.chipText,
                    darkText ? styles.chipTextDark : styles.chipTextMuted,
                  ]}
                >
                  {allLabel}
                </Text>
              );
            }}
          </CleanFocusableButton>

          {/* Demais Chips (Categorias Inteligentes ou Pastas da Lista) */}
          {categories
            .filter((c) => c.category_id !== 'all')
            .map((cat) => {
              const isSelected = selectedCategoryIds.includes(cat.category_id);
              const isSmart = cat.category_id.startsWith('smart:');
              const isFav = cat.category_id === 'favorites';
              const displayLabel =
                isFav || isSmart
                  ? cat.category_name.replace(/^⭐\s*/, '')
                  : cleanCategoryName(cat.category_name, mediaType);

              return (
                <CleanFocusableButton
                  key={cat.category_id}
                  onPress={() => onToggleCategory(cat)}
                  style={[
                    styles.chipBase,
                    isSelected ? styles.chipToggledOn : styles.chipToggledOff,
                  ]}
                  focusedStyle={styles.chipFocused}
                >
                  {(isFocused) => {
                    const iconName = isFav
                      ? 'star'
                      : isSelected
                      ? 'checkmark'
                      : 'add';
                    const iconColor = isFocused
                      ? '#000000'
                      : isSelected
                      ? '#FFFFFF'
                      : '#94A3B8';
                    return (
                      <View style={styles.btnInnerRow}>
                        <Ionicons
                          name={iconName}
                          size={13}
                          color={iconColor}
                          style={{ marginRight: 5 }}
                        />
                        <Text
                          style={[
                            styles.chipText,
                            isFocused
                              ? styles.chipTextDark
                              : isSelected
                              ? styles.chipTextChecked
                              : styles.chipTextMuted,
                          ]}
                          numberOfLines={1}
                        >
                          {displayLabel}
                        </Text>
                      </View>
                    );
                  }}
                </CleanFocusableButton>
              );
            })}
        </ScrollView>
      </View>

      {/* ===================================================================== */}
      {/* LINHA 3: Botões Compactos à Direita (⚙️ Filtros ▾ | Ano: Todos ▾)     */}
      {/* ===================================================================== */}
      {(availableGenres.length > 0 || yearOptions.length > 1) && (
        <View style={styles.subFiltersRow}>
          <View style={styles.activeTagsLeft}>
            {hasExtraFilters && (
              <CleanFocusableButton
                onPress={() => {
                  onClearGenres();
                  onSelectYear('all');
                }}
                style={styles.clearFiltersBtn}
                focusedStyle={styles.dropdownTriggerBtnFocused}
              >
                {(isFocused) => (
                  <View style={styles.btnInnerRow}>
                    <Ionicons
                      name="close-circle-outline"
                      size={13}
                      color={isFocused ? '#000000' : '#94A3B8'}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[
                        styles.clearFiltersText,
                        isFocused && { color: '#000000' },
                      ]}
                    >
                      Limpar filtros
                    </Text>
                  </View>
                )}
              </CleanFocusableButton>
            )}
          </View>

          <View style={styles.rightSubFiltersGroup}>
            {availableGenres.length > 0 && (
              <CleanFocusableButton
                onPress={() => setOpenMenu('genres')}
                style={[
                  styles.subDropdownBtn,
                  selectedGenres.length > 0 && styles.subDropdownBtnActive,
                ]}
                focusedStyle={styles.dropdownTriggerBtnFocused}
              >
                {(isFocused) => (
                  <View style={styles.btnInnerRow}>
                    <Ionicons
                      name="settings-outline"
                      size={13}
                      color={
                        isFocused
                          ? '#000000'
                          : selectedGenres.length > 0
                          ? '#FFFFFF'
                          : '#94A3B8'
                      }
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.subDropdownText,
                        selectedGenres.length > 0 && styles.subDropdownTextActive,
                        isFocused && styles.dropdownTriggerTextFocused,
                      ]}
                    >
                      {filtersButtonText}
                    </Text>
                    <Ionicons
                      name="chevron-down"
                      size={12}
                      color={isFocused ? '#000000' : '#94A3B8'}
                      style={{ marginLeft: 6 }}
                    />
                  </View>
                )}
              </CleanFocusableButton>
            )}

            {yearOptions.length > 1 && (
              <CleanFocusableButton
                onPress={() => setOpenMenu('year')}
                style={[
                  styles.subDropdownBtn,
                  selectedYear !== 'all' && styles.subDropdownBtnActive,
                ]}
                focusedStyle={styles.dropdownTriggerBtnFocused}
              >
                {(isFocused) => (
                  <View style={styles.btnInnerRow}>
                    <Text
                      style={[
                        styles.subDropdownText,
                        selectedYear !== 'all' && styles.subDropdownTextActive,
                        isFocused && styles.dropdownTriggerTextFocused,
                      ]}
                    >
                      {yearButtonText}
                    </Text>
                    <Ionicons
                      name="chevron-down"
                      size={12}
                      color={isFocused ? '#000000' : '#94A3B8'}
                      style={{ marginLeft: 6 }}
                    />
                  </View>
                )}
              </CleanFocusableButton>
            )}
          </View>
        </View>
      )}

      {/* ===================================================================== */}
      {/* POPOVER 1: MENU DE ORDENAÇÃO (Ancorado no Canto Superior Direito)     */}
      {/* ===================================================================== */}
      <Modal
        visible={openMenu === 'sort'}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenMenu('none')}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setOpenMenu('none')}>
          <Pressable style={styles.sortPopoverCard} onPress={() => {}}>
            <Text style={styles.popoverHeaderTitle}>Ordenar por</Text>
            {(['default', 'year_desc', 'asc', 'desc'] as VodSortMode[]).map((mode) => {
              const active = sortMode === mode;
              return (
                <CleanFocusableButton
                  key={mode}
                  hasTVPreferredFocus={active}
                  onPress={() => {
                    onChangeSortMode(mode);
                    setOpenMenu('none');
                  }}
                  style={[styles.menuOptionRow, active && styles.menuOptionRowActive]}
                  focusedStyle={styles.menuOptionRowFocused}
                >
                  {(isFocused) => (
                    <View style={styles.menuOptionInner}>
                      <Text
                        style={[
                          styles.menuOptionText,
                          active && styles.menuOptionTextActive,
                          isFocused && { color: '#000000', fontWeight: '800' },
                        ]}
                      >
                        {SORT_LABELS[mode]}
                      </Text>
                      {active && (
                        <Ionicons
                          name="checkmark"
                          size={16}
                          color={isFocused ? '#000000' : '#FFFFFF'}
                        />
                      )}
                    </View>
                  )}
                </CleanFocusableButton>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* ===================================================================== */}
      {/* POPOVER 2: FILTROS DE GÊNEROS (Multi-seleção Clean Translúcida)       */}
      {/* ===================================================================== */}
      <Modal
        visible={openMenu === 'genres'}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenMenu('none')}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setOpenMenu('none')}>
          <Pressable style={styles.genresPopoverCard} onPress={() => {}}>
            <View style={styles.popoverTopBar}>
              <View>
                <Text style={styles.popoverHeaderTitle}>Filtrar por Gêneros</Text>
                <Text style={styles.popoverHeaderSub}>
                  Selecione um ou mais gêneros para combinar
                </Text>
              </View>

              <View style={styles.btnInnerRow}>
                {selectedGenres.length > 0 && (
                  <CleanFocusableButton
                    onPress={onClearGenres}
                    style={[styles.popoverActionBtn, { marginRight: 8 }]}
                    focusedStyle={styles.dropdownTriggerBtnFocused}
                  >
                    {(isFocused) => (
                      <Text
                        style={[
                          styles.popoverActionText,
                          isFocused && { color: '#000000' },
                        ]}
                      >
                        Limpar
                      </Text>
                    )}
                  </CleanFocusableButton>
                )}

                <CleanFocusableButton
                  hasTVPreferredFocus={selectedGenres.length === 0}
                  onPress={() => setOpenMenu('none')}
                  style={[styles.popoverActionBtn, styles.popoverDoneBtn]}
                  focusedStyle={styles.dropdownTriggerBtnFocused}
                >
                  {(isFocused) => (
                    <Text
                      style={[
                        styles.popoverDoneText,
                        isFocused && { color: '#000000' },
                      ]}
                    >
                      Concluir
                    </Text>
                  )}
                </CleanFocusableButton>
              </View>
            </View>

            <View style={styles.genresWrapGrid}>
              {availableGenres.map((g, idx) => {
                const active = selectedGenres.includes(g.name);
                return (
                  <CleanFocusableButton
                    key={g.name}
                    hasTVPreferredFocus={selectedGenres.length > 0 && idx === 0}
                    onPress={() => onToggleGenre(g.name)}
                    style={[
                      styles.genreGridChip,
                      active ? styles.chipToggledOn : styles.chipToggledOff,
                    ]}
                    focusedStyle={styles.chipFocused}
                  >
                    {(isFocused) => (
                      <View style={styles.btnInnerRow}>
                        <Ionicons
                          name={active ? 'checkmark' : 'add'}
                          size={13}
                          color={
                            isFocused ? '#000000' : active ? '#FFFFFF' : '#94A3B8'
                          }
                          style={{ marginRight: 5 }}
                        />
                        <Text
                          style={[
                            styles.chipText,
                            isFocused
                              ? styles.chipTextDark
                              : active
                              ? styles.chipTextChecked
                              : styles.chipTextMuted,
                          ]}
                        >
                          {g.name}
                        </Text>
                      </View>
                    )}
                  </CleanFocusableButton>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ===================================================================== */}
      {/* POPOVER 3: SELETOR DE ANO / EXERCÍCIO                                 */}
      {/* ===================================================================== */}
      <Modal
        visible={openMenu === 'year'}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenMenu('none')}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setOpenMenu('none')}>
          <Pressable style={styles.yearPopoverCard} onPress={() => {}}>
            <Text style={styles.popoverHeaderTitle}>Ano de Lançamento</Text>
            <ScrollView
              style={{ maxHeight: 340 }}
              showsVerticalScrollIndicator={false}
            >
              {yearOptions.map((opt) => {
                const active = selectedYear === opt.value;
                return (
                  <CleanFocusableButton
                    key={opt.value}
                    hasTVPreferredFocus={active}
                    onPress={() => {
                      onSelectYear(opt.value);
                      setOpenMenu('none');
                    }}
                    style={[styles.menuOptionRow, active && styles.menuOptionRowActive]}
                    focusedStyle={styles.menuOptionRowFocused}
                  >
                    {(isFocused) => (
                      <View style={styles.menuOptionInner}>
                        <Text
                          style={[
                            styles.menuOptionText,
                            active && styles.menuOptionTextActive,
                            isFocused && { color: '#000000', fontWeight: '800' },
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {active && (
                          <Ionicons
                            name="checkmark"
                            size={16}
                            color={isFocused ? '#000000' : '#FFFFFF'}
                          />
                        )}
                      </View>
                    )}
                  </CleanFocusableButton>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    paddingTop: 14,
    paddingBottom: 10,
    paddingHorizontal: 24,
    backgroundColor: '#0B0D11',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  leftTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  screenTitleText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    marginLeft: 14,
    letterSpacing: 0.2,
  },
  rightControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  genericFocusRing: {
    transform: [{ scale: Platform.isTV ? 1.04 : 1.02 }],
    zIndex: 10,
  },

  /* Segmented Capsule: ✨ Inteligente | 📁 Pastas da Lista */
  segmentedCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#151820',
    borderRadius: 24,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  segmentBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  segmentBtnFocused: {
    backgroundColor: '#E2E8F0',
  },
  segmentText: {
    color: '#94A3B8',
    fontSize: 12.5,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#000000',
    fontWeight: '800',
  },

  /* Sort Dropdown Trigger: ↑↓ Padrão ▾ */
  dropdownTriggerBtn: {
    marginLeft: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#151820',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  dropdownTriggerBtnHighlighted: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  dropdownTriggerBtnFocused: {
    backgroundColor: '#E2E8F0',
    borderColor: '#FFFFFF',
  },
  dropdownTriggerText: {
    color: '#E2E8F0',
    fontSize: 12.5,
    fontWeight: '600',
  },
  dropdownTriggerTextFocused: {
    color: '#000000',
    fontWeight: '800',
  },

  /* Row 2: Horizontal Category Chips */
  chipsRowWrapper: {
    marginBottom: 8,
  },
  chipsScrollContent: {
    alignItems: 'center',
    paddingRight: 16,
  },
  chipBase: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    backgroundColor: '#151820',
    marginRight: 8,
  },
  chipPrimaryAllActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  chipToggledOn: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  chipToggledOff: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  chipFocused: {
    backgroundColor: '#E2E8F0',
    borderColor: '#FFFFFF',
  },
  chipText: {
    fontSize: 12.5,
    letterSpacing: 0.2,
  },
  chipTextDark: {
    color: '#000000',
    fontWeight: '800',
  },
  chipTextChecked: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  chipTextMuted: {
    color: '#94A3B8',
    fontWeight: '600',
  },

  /* Row 3: Compact Right-Aligned Filters & Year */
  subFiltersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  activeTagsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearFiltersBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  clearFiltersText: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '600',
  },
  rightSubFiltersGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subDropdownBtn: {
    paddingHorizontal: 13,
    paddingVertical: 5.5,
    borderRadius: 16,
    backgroundColor: '#151820',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  subDropdownBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    borderColor: 'rgba(255, 255, 255, 0.42)',
  },
  subDropdownText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  subDropdownTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  /* Translucent Dropdown Popovers */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  sortPopoverCard: {
    position: 'absolute',
    top: 62,
    right: 28,
    width: 220,
    backgroundColor: 'rgba(18, 21, 28, 0.96)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  yearPopoverCard: {
    position: 'absolute',
    top: 132,
    right: 28,
    width: 230,
    backgroundColor: 'rgba(18, 21, 28, 0.96)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  genresPopoverCard: {
    position: 'absolute',
    top: 110,
    right: 28,
    width: 540,
    maxWidth: '88%',
    backgroundColor: 'rgba(18, 21, 28, 0.96)',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  popoverTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  popoverHeaderTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 4,
  },
  popoverHeaderSub: {
    color: '#94A3B8',
    fontSize: 11.5,
  },
  popoverActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  popoverActionText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  popoverDoneBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  popoverDoneText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '800',
  },
  genresWrapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  genreGridChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  menuOptionRow: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 4,
  },
  menuOptionRowActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  menuOptionRowFocused: {
    backgroundColor: '#E2E8F0',
  },
  menuOptionInner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  menuOptionText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  menuOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
});

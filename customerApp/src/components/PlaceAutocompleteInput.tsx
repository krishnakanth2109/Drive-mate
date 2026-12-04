import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Platform,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCustomer, AutocompleteItem } from '../context/CustomerContext';

export interface SelectedPlacePayload {
  placeId?: string;
  name?: string;
  address: string;
  formattedAddress?: string;
  area?: string;
  city?: string;
  lat: number;
  lng: number;
}

interface Props {
  placeholder: string;
  value: string;
  dotColor: string;
  onChangeText: (text: string) => void;
  onSelect: (place: SelectedPlacePayload) => void;
  onClear?: () => void;
  rightAction?: React.ReactNode;
  userLocationBias?: { lat: number; lng: number };
  autoFocus?: boolean;
  dropdownDirection?: 'up' | 'down';
  inputRowStyle?: any;
  isSelected?: boolean;
  minLength?: number;
  debounceMs?: number;
  onDropdownOpenChange?: (isOpen: boolean) => void;
}

const createSessionToken = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });

const isAbortError = (err: any): boolean =>
  err?.name === 'AbortError' ||
  err?.name === 'CanceledError' ||
  err?.code === 'ERR_CANCELED' ||
  err?.message === 'canceled';

export default function PlaceAutocompleteInput({
  placeholder,
  value,
  dotColor,
  onChangeText,
  onSelect,
  onClear,
  rightAction,
  userLocationBias,
  autoFocus = false,
  dropdownDirection = 'down',
  inputRowStyle,
  isSelected = false,
  minLength = 3,
  debounceMs = 350,
  onDropdownOpenChange,
}: Props) {
  const { searchPlaces, getPlaceDetails } = useCustomer();

  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState<boolean>(false);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interactingWithDropdownRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const latestRequestIdRef = useRef<number>(0);
  const sessionTokenRef = useRef<string | null>(null);
  const lastCompletedQueryRef = useRef<string>('');

  const ensureSessionToken = useCallback((): string => {
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = createSessionToken();
    }
    return sessionTokenRef.current;
  }, []);

  const resetSessionToken = useCallback(() => {
    sessionTokenRef.current = null;
  }, []);

  const cancelPendingSearch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingSearch();
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, [cancelPendingSearch]);

  const executeSearch = useCallback(
    async (rawText: string, forceRetry = false) => {
      const trimmed = rawText.trim();
      if (trimmed.length < minLength) {
        setSuggestions([]);
        setIsLoading(false);
        setHasSearched(false);
        setErrorMsg(null);
        return;
      }

      if (!forceRetry && trimmed === lastCompletedQueryRef.current && hasSearched && !errorMsg) {
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const requestId = ++latestRequestIdRef.current;
      const sessionToken = ensureSessionToken();
      setIsLoading(true);
      setErrorMsg(null);

      try {
        const results = await searchPlaces(trimmed, userLocationBias, {
          sessionToken,
          signal: controller.signal,
        });

        if (requestId === latestRequestIdRef.current) {
          lastCompletedQueryRef.current = trimmed;
          setSuggestions(Array.isArray(results) ? results : []);
          setHasSearched(true);
          setErrorMsg(null);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (isAbortError(err)) {
          return;
        }
        if (requestId === latestRequestIdRef.current) {
          const msg =
            err?.response?.data?.message ||
            err?.message ||
            'Unable to fetch location suggestions. Check your connection.';
          setSuggestions([]);
          setHasSearched(true);
          setErrorMsg(msg);
          setIsLoading(false);
        }
      }
    },
    [ensureSessionToken, errorMsg, hasSearched, minLength, searchPlaces, userLocationBias]
  );

  // Debounced search on text change
  const handleTextChange = (text: string) => {
    onChangeText(text);
    setErrorMsg(null);

    cancelPendingSearch();

    const trimmed = text.trim();
    if (!trimmed) {
      lastCompletedQueryRef.current = '';
      setSuggestions([]);
      setIsLoading(false);
      setHasSearched(false);
      resetSessionToken();
      return;
    }

    if (trimmed.length < minLength) {
      lastCompletedQueryRef.current = '';
      setSuggestions([]);
      setIsLoading(false);
      setHasSearched(false);
      return;
    }

    if (trimmed === lastCompletedQueryRef.current && hasSearched && !errorMsg) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    debounceTimerRef.current = setTimeout(() => {
      executeSearch(trimmed);
    }, debounceMs);
  };

  const handleSelectSuggestion = async (item: AutocompleteItem) => {
    cancelPendingSearch();
    const activeToken = sessionTokenRef.current || undefined;
    setIsResolving(true);
    setErrorMsg(null);

    try {
      const details = await getPlaceDetails(item.placeId, activeToken);
      if (details && Number.isFinite(details.lat) && Number.isFinite(details.lng)) {
        resetSessionToken();
        lastCompletedQueryRef.current = (details.address || item.fullText).trim();
        setSuggestions([]);
        setHasSearched(false);
        setIsFocused(false);
        Keyboard.dismiss();

        onSelect({
          placeId: details.placeId || item.placeId,
          name: details.name || item.name || item.mainText,
          address: details.address || item.formattedAddress || item.fullText,
          formattedAddress: details.formattedAddress || details.address || item.formattedAddress || item.fullText,
          area: details.area || item.area,
          city: details.city || item.city,
          lat: details.lat,
          lng: details.lng,
        });
      } else {
        setErrorMsg('Selected place has no valid coordinates. Please pick another location.');
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to fetch coordinates for selected location. Tap to retry.';
      setErrorMsg(msg);
    } finally {
      setIsResolving(false);
    }
  };

  const handleClear = () => {
    cancelPendingSearch();
    lastCompletedQueryRef.current = '';
    resetSessionToken();
    onChangeText('');
    setSuggestions([]);
    setHasSearched(false);
    setErrorMsg(null);
    setIsLoading(false);
    if (onClear) onClear();
  };

  const handleCloseDropdown = () => {
    setIsFocused(false);
    Keyboard.dismiss();
  };

  const trimmedLen = value.trim().length;
  const showDropdown =
    isFocused &&
    trimmedLen >= minLength &&
    (isLoading || isResolving || !!errorMsg || suggestions.length > 0 || hasSearched);

  useEffect(() => {
    onDropdownOpenChange?.(showDropdown);
  }, [showDropdown, onDropdownOpenChange]);

  return (
    <View style={[styles.container, isFocused && { zIndex: 999 }]}>
      <View style={[styles.inputRow, inputRowStyle, isFocused && styles.inputRowFocused]}>
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor="#94a3b8"
          value={value}
          onChangeText={handleTextChange}
          onFocus={() => {
            if (blurTimerRef.current) {
              clearTimeout(blurTimerRef.current);
              blurTimerRef.current = null;
            }
            setIsFocused(true);
          }}
          onBlur={() => {
            if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
            blurTimerRef.current = setTimeout(() => {
              if (!interactingWithDropdownRef.current && !isResolving) {
                setIsFocused(false);
              }
            }, 220);
          }}
          autoFocus={autoFocus}
          autoCorrect={false}
          clearButtonMode="never"
        />

        {/* Loading or Resolving spinner */}
        {(isLoading || isResolving) && (
          <ActivityIndicator size="small" color="#F97316" style={styles.actionIcon} />
        )}

        {/* Valid Coordinates Selected Indicator */}
        {isSelected && !!value && !isLoading && !isResolving && (
          <Ionicons name="checkmark-circle" size={16} color="#16A34A" style={{ marginLeft: 4 }} />
        )}

        {/* Clear button */}
        {!!value && !isLoading && !isResolving && (
          <TouchableOpacity onPress={handleClear} style={styles.actionIcon} accessibilityLabel="Clear location input">
            <Ionicons name="close-circle" size={18} color="#94a3b8" />
          </TouchableOpacity>
        )}

        {/* Right action custom slot (e.g. Map Pin or GPS) */}
        {rightAction}
      </View>

      {/* Live Autocomplete Dropdown */}
      {showDropdown && (
        <View
          style={[styles.dropdown, dropdownDirection === 'up' ? styles.dropdownUp : styles.dropdownDown]}
          onTouchStart={() => {
            interactingWithDropdownRef.current = true;
            if (blurTimerRef.current) {
              clearTimeout(blurTimerRef.current);
              blurTimerRef.current = null;
            }
          }}
          onTouchEnd={() => {
            setTimeout(() => {
              interactingWithDropdownRef.current = false;
            }, 250);
          }}
        >
          <View style={styles.dropdownHeader}>
            <Text style={styles.dropdownHeaderText}>
              {isResolving
                ? 'Fetching coordinates...'
                : isLoading
                ? 'Searching locations...'
                : errorMsg
                ? 'Search error'
                : `${suggestions.length} location${suggestions.length === 1 ? '' : 's'} found`}
            </Text>
            <TouchableOpacity onPress={handleCloseDropdown} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={16} color="#64748b" />
            </TouchableOpacity>
          </View>

          {errorMsg ? (
            <View style={styles.stateBox}>
              <Ionicons name="alert-circle-outline" size={24} color="#ef4444" />
              <Text style={styles.errorText}>{errorMsg}</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => executeSearch(value, true)}
                activeOpacity={0.8}
              >
                <Ionicons name="refresh" size={14} color="#ffffff" />
                <Text style={styles.retryBtnText}>Retry Search</Text>
              </TouchableOpacity>
            </View>
          ) : isLoading && suggestions.length === 0 ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="small" color="#F97316" />
              <Text style={styles.loadingHint}>Finding matching places...</Text>
            </View>
          ) : suggestions.length > 0 ? (
            <ScrollView
              style={styles.suggestionsScroll}
              nestedScrollEnabled
              keyboardShouldPersistTaps="always"
              showsVerticalScrollIndicator
            >
              {suggestions.map((item) => {
                const areaCity = [item.area, item.city].filter(Boolean).join(' • ');
                const formattedAddr = item.formattedAddress || item.fullText || item.secondaryText;

                return (
                  <TouchableOpacity
                    key={item.placeId}
                    style={styles.suggestionItem}
                    onPressIn={() => {
                      interactingWithDropdownRef.current = true;
                      if (blurTimerRef.current) {
                        clearTimeout(blurTimerRef.current);
                        blurTimerRef.current = null;
                      }
                    }}
                    onPress={() => {
                      interactingWithDropdownRef.current = false;
                      handleSelectSuggestion(item);
                    }}
                    disabled={isResolving}
                    activeOpacity={0.75}
                  >
                    <View style={styles.iconCircle}>
                      <Ionicons name="location-sharp" size={16} color="#F97316" />
                    </View>
                    <View style={styles.textContainer}>
                      <View style={styles.titleLine}>
                        <Text style={styles.mainText} numberOfLines={1}>
                          {item.name || item.mainText}
                        </Text>
                        {!!areaCity && (
                          <View style={styles.areaChip}>
                            <Text style={styles.areaChipText} numberOfLines={1}>
                              {areaCity}
                            </Text>
                          </View>
                        )}
                      </View>
                      {!!formattedAddr && (
                        <Text style={styles.subText} numberOfLines={2}>
                          {formattedAddr}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : (
            <View style={styles.stateBox}>
              <Ionicons name="search-outline" size={24} color="#94a3b8" />
              <Text style={styles.emptyText}>No matching locations found</Text>
              <Text style={styles.emptySubText}>Try checking the spelling or searching a nearby landmark</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    width: '100%',
    zIndex: 10,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFDF9',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#FED7AA',
    paddingHorizontal: 12,
    height: 50,
  },
  inputRowFocused: {
    borderColor: '#F97316',
    backgroundColor: '#FFFFFF',
    ...Platform.select({
      ios: {
        shadowColor: '#F97316',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 6,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: '#0f172a',
    fontWeight: '500',
    paddingVertical: 0,
  },
  actionIcon: {
    padding: 4,
    marginLeft: 4,
  },
  dropdown: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FED7AA',
    zIndex: 9999,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
        shadowRadius: 12,
      },
      android: {
        elevation: 10,
      },
    }),
    overflow: 'hidden',
  },
  dropdownDown: {
    position: 'relative',
    marginTop: 6,
    width: '100%',
  },
  dropdownUp: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 54,
    maxHeight: 240,
  },
  suggestionsScroll: {
    maxHeight: 205,
  },
  dropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#FFF7ED',
    borderBottomWidth: 1,
    borderBottomColor: '#FFEDD5',
  },
  dropdownHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C2410C',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFF7ED',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  textContainer: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  mainText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    flexShrink: 1,
  },
  areaChip: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FFEDD5',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    maxWidth: '65%',
  },
  areaChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#EA580C',
  },
  subText: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 3,
    lineHeight: 16,
  },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  loadingHint: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 8,
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    marginTop: 6,
  },
  emptySubText: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 3,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 12.5,
    color: '#b91c1c',
    marginTop: 6,
    textAlign: 'center',
    fontWeight: '600',
  },
  retryBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F97316',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryBtnText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
});

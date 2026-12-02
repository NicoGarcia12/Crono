import { useEffect, useMemo } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';

import { useAppSelector } from '@/store';
import { resolveTheme, THEMES, type ThemeColors, type ThemeName, type ThemePreference } from '@/theme/theme';

/**
 * Colores del tema activo. Depende de dos cosas: la preferencia guardada
 * (Automático / Claro / Oscuro) y, si es automática, el tema del sistema
 * (`useColorScheme` se actualiza solo cuando el usuario lo cambia en Ajustes).
 */
export function useTheme(): { name: ThemeName; colors: ThemeColors } {
  const preference = useAppSelector((state) => state.settings.themePreference);
  const systemScheme = useColorScheme();

  return useMemo(() => {
    const name = resolveTheme(preference, systemScheme);
    return { name, colors: THEMES[name] };
  }, [preference, systemScheme]);
}

/** Atajo cuando solo hacen falta los colores. */
export function useThemeColors(): ThemeColors {
  return useTheme().colors;
}

/** Esquema nativo por preferencia: Automático deja de forzar y vuelve a seguir al sistema. */
const NATIVE_SCHEME: Record<ThemePreference, 'light' | 'dark' | 'unspecified'> = {
  sistema: 'unspecified',
  claro: 'light',
  oscuro: 'dark',
};

/**
 * Lleva la preferencia de tema a la capa nativa, para que lo que dibuja el
 * sistema (diálogos de fecha y hora, alertas) use el mismo modo que la app y no
 * el del celular. Se monta una sola vez, en el layout raíz.
 *
 * Con Claro/Oscuro `useColorScheme` devuelve el modo forzado, pero `useTheme`
 * ya lo ignora; al volver a Automático, 'unspecified' restablece el del sistema.
 * En web no existe `Appearance.setColorScheme` (ni diálogos nativos).
 */
export function useNativeColorScheme(): void {
  const preference = useAppSelector((state) => state.settings.themePreference);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    Appearance.setColorScheme(NATIVE_SCHEME[preference]);
  }, [preference]);
}

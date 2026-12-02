import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Appearance, Platform } from 'react-native';
import { Provider } from 'react-redux';

import { saveThemePreference } from '@/store/settings-slice';
import { createTestStore, type TestStore } from '@/test-utils';
import type { ThemePreference } from '@/theme/theme';
import { useNativeColorScheme } from '@/theme/use-theme';

/**
 * La preferencia de tema de Perfil se aplica también a lo que dibuja el sistema
 * (diálogos de fecha y hora): Claro/Oscuro lo fuerzan y Automático lo libera.
 */

const renderSync = async (themePreference: ThemePreference) => {
  const store = createTestStore({ settings: { themePreference } });
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
  await renderHook(() => useNativeColorScheme(), { wrapper });
  return store;
};

const choose = (store: TestStore, preference: ThemePreference) =>
  act(() => {
    store.dispatch(saveThemePreference.fulfilled(preference, 'test', preference));
  });

describe('useNativeColorScheme', () => {
  let setColorScheme: jest.SpyInstance;

  beforeEach(() => {
    setColorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['claro', 'light'],
    ['oscuro', 'dark'],
    ['sistema', 'unspecified'],
  ] as const)('con la preferencia "%s" fija el esquema nativo en "%s"', async (preference, scheme) => {
    await renderSync(preference);

    expect(setColorScheme).toHaveBeenCalledTimes(1);
    expect(setColorScheme).toHaveBeenLastCalledWith(scheme);
  });

  it('al pasar de Oscuro a Automático deja de forzar el modo y vuelve al del sistema', async () => {
    const store = await renderSync('oscuro');
    expect(setColorScheme).toHaveBeenLastCalledWith('dark');

    await choose(store, 'sistema');

    expect(setColorScheme).toHaveBeenCalledTimes(2);
    expect(setColorScheme).toHaveBeenLastCalledWith('unspecified');
  });

  it('en web no toca Appearance (react-native-web no implementa setColorScheme)', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');

    await renderSync('oscuro');

    expect(setColorScheme).not.toHaveBeenCalled();
  });
});

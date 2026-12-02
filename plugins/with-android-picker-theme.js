const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} = require('@expo/config-plugins');

/**
 * Tematiza los diálogos nativos de fecha y hora de Android
 * (`@react-native-community/datetimepicker`, diseño por defecto) con la paleta
 * de la app. Sin esto, en modo oscuro salen con el gris de Material.
 *
 * Define un overlay de diálogo y lo asigna a `android:datePickerDialogTheme` y
 * `android:timePickerDialogTheme` del tema de la app. Los colores van a
 * `values/colors.xml` (claro) y `values-night/colors.xml` (oscuro), así que
 * siguen el modo noche de Android.
 *
 * Detalles del framework (AOSP, `themes_material.xml` / `styles_material.xml`):
 * - El overlay hereda de `ThemeOverlay.Material.Dialog`, como los temas de picker
 *   por defecto: la variante `.Alert` fuerza un ancho mínimo del 95 % y el
 *   DatePicker, de ancho fijo, deja una franja de fondo al costado del encabezado.
 * - `Widget.Material.DatePicker`/`TimePicker` (los oscuros) pintan encabezado y
 *   esfera con un gris fijo (#555555). Las variantes `Light` usan `colorAccent` y
 *   texto inverso en el encabezado, así que se parte de ellas en ambos modos; los
 *   demás colores salen del overlay.
 *
 * Opciones: `{ light: Palette, dark: Palette }` con todas las claves de `PALETTE_KEYS`.
 */

const COLOR_PREFIX = 'pickerDialog_';
const PALETTE_KEYS = ['accent', 'background', 'text', 'textSecondary', 'onAccent', 'onAccentSecondary', 'dial'];

const color = (key) => `@color/${COLOR_PREFIX}${key}`;

const DIALOG_THEME = 'PickerDialogTheme';
const DATE_PICKER_STYLE = 'PickerDialogDatePicker';
const TIME_PICKER_STYLE = 'PickerDialogTimePicker';

/** Estilos a crear: nombre, padre y atributos → valor. */
const STYLES = [
  {
    name: DIALOG_THEME,
    parent: 'android:ThemeOverlay.Material.Dialog',
    items: {
      // Encabezado, día/hora elegidos, aguja del reloj y botones.
      'android:colorAccent': color('accent'),
      'android:colorControlActivated': color('accent'),
      // Fondo del diálogo: lo usa su drawable, así conserva bordes y márgenes.
      'android:colorBackgroundFloating': color('background'),
      'android:textColorPrimary': color('text'),
      'android:textColorSecondary': color('textSecondary'),
      // Texto sobre el acento: encabezado y día elegido.
      'android:textColorPrimaryInverse': color('onAccent'),
      'android:textColorSecondaryInverse': color('onAccentSecondary'),
      'android:datePickerStyle': `@style/${DATE_PICKER_STYLE}`,
      'android:timePickerStyle': `@style/${TIME_PICKER_STYLE}`,
    },
  },
  {
    name: DATE_PICKER_STYLE,
    parent: 'android:Widget.Material.Light.DatePicker',
    items: { 'android:headerBackground': color('accent') },
  },
  {
    name: TIME_PICKER_STYLE,
    parent: 'android:Widget.Material.Light.TimePicker',
    items: {
      'android:headerBackground': color('accent'),
      'android:numbersBackgroundColor': color('dial'),
      'android:numbersSelectorColor': color('accent'),
    },
  },
];

function assertPalette(palette, mode) {
  const missing = PALETTE_KEYS.filter((key) => typeof palette?.[key] !== 'string');
  if (missing.length > 0) {
    throw new Error(`with-android-picker-theme: falta "${mode}.${missing.join(`", "${mode}.`)}".`);
  }
}

function assignColors(colors, palette) {
  return PALETTE_KEYS.reduce(
    (acc, key) => AndroidConfig.Colors.assignColorValue(acc, { name: `${COLOR_PREFIX}${key}`, value: palette[key] }),
    colors,
  );
}

const withAndroidPickerTheme = (config, options) => {
  assertPalette(options?.light, 'light');
  assertPalette(options?.dark, 'dark');

  config = withAndroidColors(config, (cfg) => {
    cfg.modResults = assignColors(cfg.modResults, options.light);
    return cfg;
  });
  config = withAndroidColorsNight(config, (cfg) => {
    cfg.modResults = assignColors(cfg.modResults, options.dark);
    return cfg;
  });
  return withAndroidStyles(config, (cfg) => {
    const { assignStylesValue, getAppThemeGroup } = AndroidConfig.Styles;
    let styles = cfg.modResults;
    for (const { name: styleName, parent, items } of STYLES) {
      for (const [name, value] of Object.entries(items)) {
        styles = assignStylesValue(styles, { add: true, parent: { name: styleName, parent }, name, value });
      }
    }
    for (const name of ['android:datePickerDialogTheme', 'android:timePickerDialogTheme']) {
      styles = assignStylesValue(styles, { add: true, parent: getAppThemeGroup(), name, value: `@style/${DIALOG_THEME}` });
    }
    cfg.modResults = styles;
    return cfg;
  });
};

module.exports = withAndroidPickerTheme;

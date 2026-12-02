import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { DEFAULT_EVENT_BASES } from '@/constants/event-bases';
import { DEFAULT_EVENT_TYPES, MY_BIRTHDAY_TYPE } from '@/constants/event-types';
import { MY_BIRTHDAY_TYPE_KEY, type Capability } from '@/types';

/**
 * Capa de base de datos local (SQLite).
 *
 * 💡 Aprendizaje: expo-sqlite crea un archivo .db DENTRO del sandbox de la app
 * en el celular. Nadie más puede leerlo (cada app Android/iOS tiene su propio
 * espacio aislado). No hay servidor: la BD vive en el dispositivo, como pediste.
 *
 * Patrón usado: un singleton (una única conexión abierta para toda la app),
 * parecido a un service inyectable de Angular pero a nivel módulo.
 */

let db: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<void> | null = null;

/** Versión actual del esquema. Al agregar tablas/columnas, subir el número y agregar una migración. */
const DATABASE_VERSION = 17;

export function initDatabase(): Promise<void> {
  if (db) return Promise.resolve(); // ya inicializada
  // React StrictMode (y el doble-mount del root layout en web) puede llamar
  // initDatabase() dos veces en paralelo; sin esta memoización ambas abren
  // 'crono.db' a la vez y la segunda falla (OPFS solo permite un writer).
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const database = await SQLite.openDatabaseAsync('crono.db');
        // SQLite trae las foreign keys APAGADAS por compatibilidad histórica;
        // se activan por conexión para que funcione el ON DELETE CASCADE de reminders.
        await database.execAsync('PRAGMA foreign_keys = ON');
        await migrate(database);
        // El singleton se publica únicamente después de una migración confirmada.
        db = database;
      } catch (error) {
        // Sin este reset, un fallo deja una conexión a medio migrar cacheada y el
        // siguiente initDatabase() retorna temprano en vez de reintentar.
        db = null;
        throw error;
      } finally {
        initPromise = null;
      }
    })();
  }
  return initPromise;
}

/** Acceso a la conexión. Falla rápido si alguien la usa antes de initDatabase(). */
export function getDb(): SQLite.SQLiteDatabase {
  if (!db) throw new Error('La base de datos no está inicializada. Llamá a initDatabase() primero.');
  return db;
}

/**
 * Migraciones incrementales usando PRAGMA user_version (patrón oficial de Expo):
 * SQLite guarda un número de versión dentro del propio archivo .db, y acá
 * se aplican solo las migraciones que falten.
 */
async function migrate(database: SQLite.SQLiteDatabase): Promise<void> {
  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentVersion = row?.user_version ?? 0;

  if (currentVersion >= DATABASE_VERSION) return;

  // WAL no se puede cambiar dentro de una transacción. La conexión todavía
  // no se publica: ninguna operación de repositorios participa de la migración.
  if (currentVersion === 0 && Platform.OS !== 'web') {
    await database.execAsync(`PRAGMA journal_mode = 'wal'`);
  }

  if (currentVersion === 0) {
      await database.withTransactionAsync(async () => {
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            type TEXT NOT NULL,
            date TEXT NOT NULL,
            time TEXT,
            description TEXT,
            reminder_minutes INTEGER,
            yearly INTEGER NOT NULL DEFAULT 0,
            notification_id TEXT
          );
    
          CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            content TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
    
          -- Tabla clave-valor para preferencias (nombre del usuario, etc.).
          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
          );
        `);
        await database.execAsync('PRAGMA user_version = 1');
      });
      currentVersion = 1;
    }

  if (currentVersion === 1) {
    // v2: recordatorios múltiples. El aviso único (columnas reminder_minutes /
    // notification_id en events) pasa a una tabla propia: 1 evento → N avisos.
    // `withTransactionAsync` ejecuta BEGIN/COMMIT/ROLLBACK del lado nativo.
    // Si cualquiera de estas sentencias rechaza en el hilo JS, Expo hace
    // rollback antes de propagar el error; el próximo arranque puede reintentar
    // desde v1 sin un BEGIN abierto ni un esquema a medio transformar.
    await database.withTransactionAsync(async () => {
      await database.execAsync(`
        CREATE TABLE IF NOT EXISTS reminders (
          id INTEGER PRIMARY KEY NOT NULL,
          event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
          minutes INTEGER NOT NULL,
          notification_id TEXT
        );
      `);
      // Backfill: cada evento que tenía UN aviso pasa a tener UNA fila acá.
      await database.execAsync(`
        INSERT INTO reminders (event_id, minutes, notification_id)
          SELECT id, reminder_minutes, notification_id
          FROM events
          WHERE reminder_minutes IS NOT NULL;
      `);
      await database.execAsync('ALTER TABLE events DROP COLUMN reminder_minutes');
      await database.execAsync('ALTER TABLE events DROP COLUMN notification_id');
      await database.execAsync('PRAGMA user_version = 2');
    });
    currentVersion = 2;
  }

  if (currentVersion === 2) {
      await database.withTransactionAsync(async () => {
        // v3: avisos personalizados. En vez de guardar minutos, se guarda la
        // anticipación tal como la eligió el usuario (cantidad + unidad), porque
        // "1 mes" no equivale a una cantidad fija de minutos.
        await addColumnIfMissing(database, 'reminders', 'amount', 'INTEGER NOT NULL DEFAULT 0');
        await addColumnIfMissing(database, 'reminders', 'unit', "TEXT NOT NULL DEFAULT 'minutos'");
        // Una versión vieja pudo cortar después de cualquiera de los ALTER o del
        // backfill. Mientras exista la fuente, recalcular ambas columnas es seguro;
        // si ya se eliminó, conservar los valores convertidos, no volverlos a cero.
        if (await hasColumn(database, 'reminders', 'minutes')) {
          await database.execAsync(`
            UPDATE reminders SET
              amount = CASE
                WHEN minutes > 0 AND minutes % 10080 = 0 THEN minutes / 10080
                WHEN minutes > 0 AND minutes % 1440 = 0 THEN minutes / 1440
                WHEN minutes > 0 AND minutes % 60 = 0 THEN minutes / 60
                ELSE minutes
              END,
              unit = CASE
                WHEN minutes > 0 AND minutes % 10080 = 0 THEN 'semanas'
                WHEN minutes > 0 AND minutes % 1440 = 0 THEN 'dias'
                WHEN minutes > 0 AND minutes % 60 = 0 THEN 'horas'
                ELSE 'minutos'
              END;
            ALTER TABLE reminders DROP COLUMN minutes;
          `);
        }
        await database.execAsync('PRAGMA user_version = 3');
      });
      currentVersion = 3;
    }

  if (currentVersion === 3) {
      await database.withTransactionAsync(async () => {
        // v4: los eventos creados desde la agenda de contactos recuerdan de qué
        // contacto salieron (para no cargarlo dos veces) y su teléfono (para
        // saludarlo por WhatsApp sin tener que buscarlo).
        await addColumnIfMissing(database, 'events', 'contact_id', 'TEXT');
        await addColumnIfMissing(database, 'events', 'phone', 'TEXT');
        await database.execAsync('PRAGMA user_version = 4');
      });
      currentVersion = 4;
    }

  if (currentVersion === 4) {
      await database.withTransactionAsync(async () => {
        // v5: "mi cumpleaños" y la lista de quién me saludó cada año.
        await addColumnIfMissing(database, 'events', 'is_mine', 'INTEGER NOT NULL DEFAULT 0');
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS greetings (
            id INTEGER PRIMARY KEY NOT NULL,
            year INTEGER NOT NULL,
            -- Si la persona está en mi agenda apunta a su cumpleaños; si la anoté
            -- a mano, queda en NULL y solo guardo su nombre.
            event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            phone TEXT,
            greeted INTEGER NOT NULL DEFAULT 0
          );
    
          -- Una sola fila por persona y año (índice parcial: solo aplica a los de la agenda).
          CREATE UNIQUE INDEX IF NOT EXISTS greetings_event_year
            ON greetings(year, event_id) WHERE event_id IS NOT NULL;
        `);
        await database.execAsync('PRAGMA user_version = 5');
      });
      currentVersion = 5;
    }

  if (currentVersion === 5) {
      await database.withTransactionAsync(async () => {
        // v6: antes de crear el índice, se normalizan instalaciones viejas que
        // pudieran tener duplicados. Se conserva el evento más viejo y ningún
        // evento se borra: los demás solo pierden la marca de "propio".
        await database.execAsync(`
          UPDATE events
          SET is_mine = 0
          WHERE is_mine = 1
            AND id NOT IN (SELECT MIN(id) FROM events WHERE is_mine = 1);
    
          CREATE UNIQUE INDEX IF NOT EXISTS events_single_mine
            ON events(is_mine) WHERE is_mine = 1;
        `);
        await database.execAsync('PRAGMA user_version = 6');
      });
      currentVersion = 6;
    }

  if (currentVersion === 6) {
      await database.withTransactionAsync(async () => {
        // v7: ideas de regalo por persona. Lista libre de texto ligada al evento
        // que representa a esa persona (cumpleaños, aniversario, etc.); al
        // regalarse algo la fila se borra, no se archiva.
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS gift_ideas (
            id INTEGER PRIMARY KEY NOT NULL,
            event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            text TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
        `);
        await database.execAsync('PRAGMA user_version = 7');
      });
      currentVersion = 7;
    }

  if (currentVersion === 7) {
      await database.withTransactionAsync(async () => {
        // v8: marca de "ya lo saludé" para cumpleaños/aniversarios ajenos, año
        // por año — mismo patrón no destructivo que `greetings` (clave año +
        // evento), pero en tabla propia porque es la dirección opuesta: acá
        // registro que YO saludé, no que me saludaron a mí.
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS greetings_sent (
            id INTEGER PRIMARY KEY NOT NULL,
            year INTEGER NOT NULL,
            event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            greeted INTEGER NOT NULL DEFAULT 0,
            UNIQUE(year, event_id)
          );
        `);
        await database.execAsync('PRAGMA user_version = 8');
      });
      currentVersion = 8;
    }

  if (currentVersion === 8) {
      await database.withTransactionAsync(async () => {
        // v9: etiquetas libres (familia, amigos, trabajo...), muchos a muchos con
        // eventos. `tags.name` es única para no duplicar "familia"/"Familia" con
        // mayúsculas distintas por typo; se normaliza antes de insertar.
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS tags (
            id INTEGER PRIMARY KEY NOT NULL,
            name TEXT NOT NULL UNIQUE
          );
    
          CREATE TABLE IF NOT EXISTS event_tags (
            event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            PRIMARY KEY (event_id, tag_id)
          );
        `);
        await database.execAsync('PRAGMA user_version = 9');
      });
      currentVersion = 9;
    }

  if (currentVersion === 9) {
      await database.withTransactionAsync(async () => {
        // v10: foto opcional por evento (sobre todo cumpleaños/aniversarios). Se
        // guarda la ruta ya copiada al sandbox de la app (ver src/media/photos.ts),
        // nunca la URI temporal que devuelve el selector de imágenes.
        await addColumnIfMissing(database, 'events', 'photo_uri', 'TEXT');
        await database.execAsync('PRAGMA user_version = 10');
      });
      currentVersion = 10;
    }

  if (currentVersion === 10) {
      await database.withTransactionAsync(async () => {
        // v11: tipos de evento personalizables. Los 5 originales pasan de un enum
        // fijo a filas sembradas acá (is_builtin = 1): se puede editar su label/
        // ícono/color desde Perfil, pero no borrarlos ni cambiar su `key`, porque
        // hay lógica de negocio atada a esas claves literales (cumpleanos propio,
        // ideas de regalo, etc.). `events.type` sigue siendo TEXT: ahora referencia
        // `event_types.key` en vez de un valor de un enum cerrado.
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS event_types (
            id INTEGER PRIMARY KEY NOT NULL,
            key TEXT NOT NULL UNIQUE,
            label TEXT NOT NULL,
            icon TEXT NOT NULL,
            color TEXT NOT NULL,
            default_yearly INTEGER NOT NULL DEFAULT 0,
            is_builtin INTEGER NOT NULL DEFAULT 0
          );
        `);
        for (const [key, meta] of Object.entries(DEFAULT_EVENT_TYPES)) {
          // Todos los valores son constantes propias (no hay input de usuario acá),
          // así que van embebidos como el resto de las migraciones de este archivo.
          await database.execAsync(`
            INSERT INTO event_types (key, label, icon, color, default_yearly, is_builtin)
            SELECT '${key}', '${sqlEscape(meta.label)}', '${meta.icon}', '${meta.color}', ${meta.defaultYearly ? 1 : 0}, 1
            WHERE NOT EXISTS (SELECT 1 FROM event_types WHERE key = '${key}');
          `);
        }
        await database.execAsync('PRAGMA user_version = 11');
      });
      currentVersion = 11;
    }

  if (currentVersion === 11) {
    // v12: tipos componibles. Cada tipo pasa a salir de una BASE (repetición,
    // capacidades y campos obligatorios, bloqueados) y puede sumar extras
    // opcionales. Los 5 tipos de fábrica apuntan a la base de su misma clave.
    // Es una sola transacción: si algo falla, el próximo arranque reintenta
    // desde v11 sin un esquema a medio crear.
    await database.withTransactionAsync(async () => {
      await database.execAsync(`
        CREATE TABLE IF NOT EXISTS event_bases (
          id INTEGER PRIMARY KEY NOT NULL,
          key TEXT NOT NULL UNIQUE,
          label TEXT NOT NULL,
          yearly INTEGER NOT NULL DEFAULT 0,
          requires_time INTEGER NOT NULL DEFAULT 0,
          -- Lista JSON de capacidades (ver CAPABILITIES en src/types.ts).
          capabilities TEXT NOT NULL DEFAULT '[]',
          is_builtin INTEGER NOT NULL DEFAULT 0
        );
      `);
      for (const [key, base] of Object.entries(DEFAULT_EVENT_BASES)) {
        await database.execAsync(`
          INSERT INTO event_bases (key, label, yearly, requires_time, capabilities, is_builtin)
          SELECT '${key}', '${sqlEscape(base.label)}', ${base.yearly ? 1 : 0}, ${base.requiresTime ? 1 : 0},
                 '${JSON.stringify(base.capabilities)}', 1
          WHERE NOT EXISTS (SELECT 1 FROM event_bases WHERE key = '${key}');
        `);
      }
      await database.execAsync(`
        ALTER TABLE event_types ADD COLUMN base_key TEXT NOT NULL DEFAULT 'evento';
        ALTER TABLE event_types ADD COLUMN extra_capabilities TEXT NOT NULL DEFAULT '[]';

        -- Los de fábrica salen de la base homónima.
        UPDATE event_types SET base_key = key WHERE is_builtin = 1;

        -- Los tipos que el usuario ya había creado conservan lo que hacían:
        -- repetición según su default y las ideas de regalo, que antes tenían todos.
        UPDATE event_types
        SET base_key = CASE WHEN default_yearly = 1 THEN 'festivo' ELSE 'evento' END,
            extra_capabilities = '["regalos"]'
        WHERE is_builtin = 0;

        -- Un campo es de una base o de un tipo, nunca de los dos.
        CREATE TABLE IF NOT EXISTS custom_fields (
          id INTEGER PRIMARY KEY NOT NULL,
          base_id INTEGER REFERENCES event_bases(id) ON DELETE CASCADE,
          type_id INTEGER REFERENCES event_types(id) ON DELETE CASCADE,
          label TEXT NOT NULL,
          kind TEXT NOT NULL,
          -- Lista JSON de opciones para 'select' y 'multi'.
          options TEXT NOT NULL DEFAULT '[]',
          position INTEGER NOT NULL DEFAULT 0,
          CHECK ((base_id IS NULL) <> (type_id IS NULL))
        );

        -- Valor de cada campo en cada evento ('multi' guarda una lista JSON).
        CREATE TABLE IF NOT EXISTS event_field_values (
          event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
          field_id INTEGER NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
          value TEXT NOT NULL,
          PRIMARY KEY (event_id, field_id)
        );
      `);
      await database.execAsync('PRAGMA user_version = 12');
    });
    currentVersion = 12;
  }

  if (currentVersion === 12) {
    // v13: la lógica pasa a depender de las capacidades del tipo. Los datos de
    // una capacidad que el tipo ya no tiene se borran (ej. el teléfono y los
    // "ya lo saludé" de los aniversarios, que ahora son conmemoraciones, o las
    // ideas de regalo del tipo Evento). También se agrega "año desconocido".
    await database.withTransactionAsync(async () => {
      await addColumnIfMissing(database, 'events', 'year_unknown', 'INTEGER NOT NULL DEFAULT 0');
      await database.execAsync(`
        DELETE FROM gift_ideas WHERE event_id IN (${eventsWithoutCapability('regalos')});
        DELETE FROM greetings_sent WHERE event_id IN (${eventsWithoutCapability('saludado')});
        UPDATE events SET phone = NULL WHERE id IN (${eventsWithoutCapability('whatsapp')});
      `);
      await database.execAsync('PRAGMA user_version = 13');
    });
    currentVersion = 13;
  }

  if (currentVersion === 13) {
    // v14: la obligatoriedad pasa a ser de cada campo. Los existentes conservan
    // lo que hacían: los de una base eran obligatorios y los de un tipo, opcionales.
    await database.withTransactionAsync(async () => {
      await database.execAsync(`
        ALTER TABLE custom_fields ADD COLUMN required INTEGER NOT NULL DEFAULT 0;
        UPDATE custom_fields SET required = 1 WHERE base_id IS NOT NULL;
      `);
      await database.execAsync('PRAGMA user_version = 14');
    });
    currentVersion = 14;
  }

  if (currentVersion === 14) {
    // v15: mi cumpleaños sale del tipo "Cumpleaños" a un tipo propio, oculto
    // y fijo (tiene cosas que los demás no, como "¿Quién me saludó?"). Así
    // "Cumpleaños" se puede borrar sin arrastrar mi cumpleaños.
    await database.withTransactionAsync(async () => {
      await addColumnIfMissing(database, 'event_types', 'hidden', 'INTEGER NOT NULL DEFAULT 0');
      await database.execAsync(`
        INSERT INTO event_types (key, label, icon, color, default_yearly, is_builtin, base_key, extra_capabilities, hidden)
        SELECT '${MY_BIRTHDAY_TYPE_KEY}', '${sqlEscape(MY_BIRTHDAY_TYPE.label)}', '${MY_BIRTHDAY_TYPE.icon}',
               '${MY_BIRTHDAY_TYPE.color}', 1, 1, 'cumpleanos', '[]', 1
        WHERE NOT EXISTS (SELECT 1 FROM event_types WHERE key = '${MY_BIRTHDAY_TYPE_KEY}');

        UPDATE events SET type = '${MY_BIRTHDAY_TYPE_KEY}' WHERE is_mine = 1;
      `);
      await database.execAsync('PRAGMA user_version = 15');
    });
    currentVersion = 15;
  }

  if (currentVersion === 15) {
    // v16: una nota puede pertenecer a un día ('YYYY-MM-DD'). La columna nace
    // en NULL para todas las filas: las notas que ya existían quedan como
    // generales, sin tocar ni perder ninguna.
    await database.withTransactionAsync(async () => {
      await addColumnIfMissing(database, 'notes', 'date', 'TEXT');
      await database.execAsync('PRAGMA user_version = 16');
    });
    currentVersion = 16;
  }

  if (currentVersion === 16) {
    // v17: el tipo y la base de fábrica "Aniversario" pasan a llamarse "Fecha
    // especial". La etiqueta está guardada en la DB (se sembró en v11/v12), así
    // que se actualiza solo si sigue con el nombre por defecto: si el usuario
    // la personalizó, se respeta. La clave interna 'aniversario' no cambia y
    // los eventos no se tocan.
    await database.withTransactionAsync(async () => {
      // Builds previos de esta rama usaron v16 para el renombre y quedaron sin notes.date: se repara acá.
      await addColumnIfMissing(database, 'notes', 'date', 'TEXT');
      await database.execAsync(`
        UPDATE event_types SET label = 'Fecha especial' WHERE key = 'aniversario' AND is_builtin = 1 AND label = 'Aniversario';
        UPDATE event_bases SET label = 'Fecha especial' WHERE key = 'aniversario' AND is_builtin = 1 AND label = 'Aniversario';
      `);
      await database.execAsync('PRAGMA user_version = 17');
    });
    currentVersion = 17;
  }

}

/**
 * Subconsulta con los ids de eventos cuyo tipo NO tiene la capacidad, ni por
 * su base ni como extra. Las capacidades se guardan como lista JSON, así que
 * alcanza con buscar la clave entre comillas.
 */
function eventsWithoutCapability(capability: Capability): string {
  const needle = `'"${capability}"'`;
  return `
    SELECT e.id FROM events e
    JOIN event_types t ON t.key = e.type
    JOIN event_bases b ON b.key = t.base_key
    WHERE instr(b.capabilities, ${needle}) = 0 AND instr(t.extra_capabilities, ${needle}) = 0
  `;
}

type MigrationTable = 'events' | 'reminders' | 'event_types' | 'notes';

async function hasColumn(
  database: SQLite.SQLiteDatabase,
  table: MigrationTable,
  column: string,
): Promise<boolean> {
  const columns = await database.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return columns.some(({ name }) => name === column);
}

/** Escapa comillas simples para embeber texto en SQL crudo (sql = ''valor''). */
function sqlEscape(value: string): string {
  return value.replace(/'/g, "''");
}

async function addColumnIfMissing(
  database: SQLite.SQLiteDatabase,
  table: MigrationTable,
  columnName: 'contact_id' | 'phone' | 'photo_uri' | 'year_unknown' | 'is_mine' | 'amount' | 'unit' | 'hidden' | 'date',
  definition: 'TEXT' | 'INTEGER NOT NULL DEFAULT 0' | "TEXT NOT NULL DEFAULT 'minutos'",
): Promise<void> {
  // Inspección del esquema, no del mensaje de error del puente nativo. Permite
  // retomar ALTER confirmados por builds anteriores sin ocultar fallos de disco.
  // Los identificadores y definiciones son literales internos, nunca input.
  if (!(await hasColumn(database, table, columnName))) {
    await database.execAsync(`ALTER TABLE ${table} ADD COLUMN ${columnName} ${definition}`);
  }
}

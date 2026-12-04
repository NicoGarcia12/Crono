import { useLocalSearchParams, useRouter } from 'expo-router';

import { NoteForm } from '@/components/note-form';
import { useAppDispatch } from '@/store';
import { addNote } from '@/store/notes-slice';
import type { NewNote } from '@/types';
import { isIsoDay } from '@/utils/dates';

/**
 * Ruta /nota/nueva — crea una nota personal. Desde el Calendario llega con
 * `?fecha=YYYY-MM-DD` para que la nota quede en ese día; desde Notas llega sin
 * fecha y la nota arranca general.
 */
export default function NuevaNotaScreen() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  // Los parámetros de la URL son texto libre (también se pueden tipear en web):
  // solo se acepta un día con forma 'YYYY-MM-DD'; cualquier otra cosa = nota general.
  const { fecha } = useLocalSearchParams<{ fecha?: string }>();
  const initialDate = isIsoDay(fecha) ? fecha : null;

  const handleSubmit = async (data: NewNote): Promise<void> => {
    await dispatch(addNote(data)).unwrap();
    router.back();
  };

  return <NoteForm initialDate={initialDate} submitLabel="Guardar nota" onSubmit={handleSubmit} />;
}

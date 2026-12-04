import { useRouter } from 'expo-router';

import { EventForm } from '@/components/event-form';
import { offerRemindersAfterFirstEvent } from '@/notifications/permission-prompt';
import { useAppDispatch } from '@/store';
import { addEvent } from '@/store/events-slice';
import type { NewEvent } from '@/types';

/**
 * Ruta /evento/nuevo — crea un evento y vuelve a la agenda. Si es el primer
 * evento, ahí mismo se ofrecen los avisos (ver `offerRemindersAfterFirstEvent`).
 */
export default function NuevoEventoScreen() {
  const dispatch = useAppDispatch();
  const router = useRouter();

  const handleSubmit = async (data: NewEvent) => {
    // unwrap() lanza si falla cualquier escritura, incluidos los campos extra.
    await dispatch(addEvent(data)).unwrap();
    router.back();
    // Sin await: el diálogo aparece sobre la agenda y el formulario no queda
    // "guardando" mientras tanto. El helper nunca rechaza.
    void offerRemindersAfterFirstEvent();
  };

  return <EventForm submitLabel="Crear evento" onSubmit={handleSubmit} />;
}

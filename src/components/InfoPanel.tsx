import MetaPanel from "./MetaPanel";
import { useMetadata } from "../hooks/useMetadata";
import { useLibrary } from "../store/library";
import { useSelection } from "../store/selection";

/* El panel derecho del chasis, ya conectado.
 *
 * `MetaPanel` es presentación pura y recibe cadenas hechas; esto es lo
 * que las consigue. Vive como componente propio, y no dentro de `App`,
 * para que App no tenga que saber de selección ni de EXIF — que es
 * exactamente lo que la regla de las 80 líneas protege.
 *
 * Es parte de la CARCASA, no de la vista: en la referencia el panel está
 * siempre ahí, con `CARD INFO` impreso en el chasis. Antes vivía dentro
 * de `LibraryView`, así que desaparecía al cambiar de vista y el
 * escenario se estiraba hasta ocupar el hueco.
 */
export default function InfoPanel() {
  const items = useLibrary((s) => s.items);
  const selectedId = useSelection((s) => s.selectedId);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const { meta, labels } = useMetadata(selected);

  return <MetaPanel meta={meta} labels={labels} />;
}

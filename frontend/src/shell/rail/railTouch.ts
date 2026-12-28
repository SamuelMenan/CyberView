/* Qué fila del riel se está tocando. El icono y su pestaña están en huecos
 * distintos de la carcasa, y se tienen que sentir como una sola pieza. */
import { create } from "zustand";

interface RailTouch { over: string | null; down: string | null }

const useTouch = create<RailTouch>(() => ({ over: null, down: null }));

/** Lo que lleva cada mitad de la fila `id`. */
export function useRailRow(id: string) {
  const over = useTouch((s) => s.over === id);
  const down = useTouch((s) => s.down === id);
  return {
    "data-over": over || undefined,
    "data-down": down || undefined,
    onPointerEnter: () => useTouch.setState({ over: id }),
    onPointerLeave: () => useTouch.setState({ over: null, down: null }),
    onPointerDown: () => useTouch.setState({ down: id }),
    onPointerUp: () => useTouch.setState({ down: null }),
    onPointerCancel: () => useTouch.setState({ down: null }),
  };
}

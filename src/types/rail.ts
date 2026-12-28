/** Una entrada del riel y del desplegable de vista. */
export interface RailTab<T extends string> {
  id: T;
  label: string;
  /** Apagada cuando todavía no puede hacer nada. Se ve, no se pulsa. */
  disabled?: boolean;
}

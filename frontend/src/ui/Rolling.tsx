/** Un número que rueda: al cambiar, solo entran las cifras que cambian.
 * Contadas desde la derecha, para que al pasar de 99 a 100 no salten todas. */
export default function Rolling({ value }: { value: string | number }) {
  const digits = [...String(value)];
  return (
    <span className="cv-rolling">
      {digits.map((digit, index) => <span key={`${digits.length - index}${digit}`}>{digit}</span>)}
    </span>
  );
}

// Die Pistendaten sind mehrere MB groß. TypeScript soll ihren Typ nicht herleiten.
declare module '*.json' {
  const value: any;
  export default value;
}
declare module '*.css';

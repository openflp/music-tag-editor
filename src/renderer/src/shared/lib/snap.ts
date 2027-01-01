// Значение в CSS-пикселях, кратное физическому пикселю: при дробном масштабе (90%, 125%) целые CSS-пиксели
// попадают между физическими, и элементы смещаются или размываются.
export function snapPx(value: number, round: (value: number) => number = Math.round): number {
  const ratio = window.devicePixelRatio || 1
  return round(value * ratio) / ratio
}

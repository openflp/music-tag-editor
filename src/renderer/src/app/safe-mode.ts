// Безопасный режим: окно перезагружается и один раз стартует с настройками по умолчанию. localStorage на этот запуск
// подменяется пустым хранилищем в памяти, поэтому сохранённое не читается, не меняется и не удаляется.
// Модуль обязан импортироваться в main.tsx первым: настройки читаются уже при импорте остальных модулей.

const FLAG = 'mte.safe'
const LOCALE_KEY = 'mte.locale'

function takeFlag(): boolean {
  try {
    const on = sessionStorage.getItem(FLAG) === '1'
    // флаг одноразовый: следующая перезагрузка или запуск — обычные
    sessionStorage.removeItem(FLAG)
    return on
  } catch {
    return false
  }
}

function memoryStorage(seed: [string, string][]): Storage {
  const data = new Map(seed)
  return {
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear()
  }
}

function isolateSettings(): void {
  // встроенный язык безопасен и остаётся, свой языковой пакет не загружается
  let seed: [string, string][] = []
  try {
    const locale = localStorage.getItem(LOCALE_KEY)
    if (locale === 'ru' || locale === 'en') seed = [[LOCALE_KEY, locale]]
  } catch {
    /* storage can be unavailable */
  }
  Object.defineProperty(window, 'localStorage', { configurable: true, value: memoryStorage(seed) })
}

export const safeMode = takeFlag()
if (safeMode) isolateSettings()

export function restartInSafeMode(): void {
  try {
    sessionStorage.setItem(FLAG, '1')
  } catch {
    /* без хранилища сессии это будет обычная перезагрузка */
  }
  if (window.musicTagEditor) void window.musicTagEditor.reloadWindow()
  else window.location.reload()
}

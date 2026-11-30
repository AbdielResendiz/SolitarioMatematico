# Plan de Desarrollo: Solitario Matemático

Juego de cartas para navegador estilo solitario donde, en lugar de ordenar palos tradicionales, el jugador debe **completar ecuaciones matemáticas** (`A op B = C`) colocando las cartas numéricas correctas en los huecos faltantes (ya sea el resultado o uno de los operandos).

---

## 1. Stack Tecnológico

* **Build & Bundler:** Vite
* **UI:** React + TypeScript (`strict: true`)
* **Estilos:** Tailwind CSS (diseño responsivo para escritorio y móvil)
* **Drag & Drop:** `@dnd-kit/core` (compatible con mouse y pantallas táctiles) + soporte de **clic para seleccionar y colocar**
* **Testing:** Vitest (pruebas unitarias para el motor lógico y el generador de niveles)
* **Persistencia:** `localStorage` (racha, niveles completados, mejores tiempos)
* **Audio (fase de pulido):** Web Audio API o `howler.js` para efectos de cartas y aciertos

---

## 2. Mecánica Principal del Juego

### Elementos del Tablero
1. **Zona de Ecuaciones (Fundaciones):**
   * Muestra de 3 a 4 ecuaciones activas a la vez, por ejemplo:
     * `1 + 3 = [ ? ]` *(falta el resultado)*
     * `[ ? ] × 4 = 16` *(falta un operando)*
     * `12 - [ ? ] = 5` *(falta el segundo operando)*
   * Al completar una ecuación correctamente, se bloquea/celebra y entra una nueva ecuación de la cola del nivel (si quedan).
2. **Columnas del Tablero (Tableau):**
   * 4 a 6 columnas con cartas apiladas.
   * Solo la carta superior de cada columna está boca arriba y disponible para jugar.
   * Al usar la carta superior, la carta inmediatamente inferior se voltea automáticamente.
3. **Mazo y Descarte (Stock / Waste):**
   * Permite robar cartas cuando no hay movimientos útiles en las columnas.
   * Al agotarse el mazo, se puede reciclar el descarte (opcional según dificultad).

### Regla de Oro del Generador
Para evitar partidas imposibles, **no se reparten cartas al azar**:
1. Primero se genera la lista completa de ecuaciones válidas del nivel.
2. De cada ecuación se extrae el número oculto (`target`).
3. Esos números exactos (más algunas cartas distractoras opcionales en modos avanzados) se mezclan y distribuyen entre las columnas y el mazo asegurando que la partida tenga solución.

---

## 3. Arquitectura del Proyecto

Separar completamente la lógica matemática y de reglas del código de React facilita las pruebas y evita bugs de estado.

```text
src/
├── engine/                 # Lógica pura en TypeScript (sin dependencias de React)
│   ├── types.ts            # Card, Operator, Equation, GameState, Difficulty
│   ├── equations.ts        # Generación y validación de ecuaciones (+, -, ×, ÷)
│   ├── generator.ts        # Constructor de tableros con solución garantizada
│   ├── rules.ts            # Movimientos válidos, robo del mazo, victoria/derrota, undo
│   └── __tests__/          # Tests unitarios con Vitest
├── hooks/
│   └── useGame.ts          # Estado del juego (useReducer), historial y localStorage
├── components/
│   ├── Board.tsx           # Layout general del tablero
│   ├── EquationSlot.tsx    # Tarjeta de ecuación con hueco interactivo
│   ├── Card.tsx            # Carta numérica (boca arriba / boca abajo / seleccionada)
│   ├── TableauColumn.tsx   # Columna apilada de cartas
│   ├── StockPile.tsx       # Mazo de robo y pila de descarte
│   └── Hud.tsx             # Puntuación, nivel, botón Deshacer, reiniciar y dificultad
├── App.tsx
└── main.tsx
```

---

## 4. Fases de Desarrollo

### Fase 1: Setup Inicial
- [x] Crear proyecto con `npm create vite@latest` (template `react-ts`).
- [x] Instalar y configurar Tailwind CSS.
- [x] Configurar Vitest para pruebas unitarias.
- [x] Definir estructura de carpetas (`engine`, `components`, `hooks`).

### Fase 2: Motor de Juego y Tests (`src/engine/`)
- [x] Definir tipos base en `types.ts` (`Operator = '+' | '-' | '×' | '÷'`, `MissingPart = 'a' | 'b' | 'result'`).
- [x] Implementar generador de ecuaciones válidas:
  * Sumas y restas sin resultados negativos (en dificultad inicial).
  * Multiplicaciones de tablas básicas.
  * Divisiones exactas (generadas a partir de multiplicaciones inversas, ej. `3 × 5 = 15` → `15 ÷ 3 = 5`).
- [x] Implementar `generator.ts` para crear niveles completos y repartir cartas en columnas y mazo.
- [x] Implementar `rules.ts` con acciones inmutables (`placeCard`, `drawCard`, `recycleStock`, `undo`).
- [x] Escribir tests en Vitest verificando validación de ecuaciones y solvencia de tableros.

### Fase 3: Prototipo Jugable (UI Básica)
- [x] Crear componentes visuales de `Card`, `EquationSlot`, `TableauColumn` y `StockPile`.
- [x] Conectar la UI con `useGame` usando interacción por **clic** (clic en carta → clic en hueco de ecuación).
- [x] Mostrar pantalla de victoria y botón de "Nueva partida".

### Fase 4: Drag & Drop y Flujo de Solitario
- [x] Integrar `@dnd-kit/core` para arrastrar cartas hacia los huecos de ecuaciones (manteniendo el clic como alternativa accesible).
- [x] Añadir feedback visual al arrastrar sobre un hueco (resaltado, animación de error si el número no cumple la ecuación).
- [x] Implementar historial de movimientos para el botón **Deshacer (Undo)**.

### Fase 5: Dificultades, Progresión y Pulido
- [ ] **Modo Fácil:** Solo `+` y `-`, siempre falta el resultado (`a + b = ?`).
- [ ] **Modo Medio:** Incluye `×` y `÷`, pueden faltar operandos (`? × 4 = 16`).
- [ ] **Modo Difícil:** Ecuaciones con números más altos, reciclaje de mazo limitado o cartas distractoras.
- [ ] Añadir animaciones suaves de volteo/entrada de cartas y efectos de sonido opcionales.
- [ ] Guardar estadísticas locales (partidas ganadas, racha actual) en `localStorage`.

---

## 5. Próximo Paso
Ejecutar la **Fase 1** inicializando el proyecto de Vite + React + TypeScript en este directorio y configurando Tailwind y Vitest.

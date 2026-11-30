---
name: orquestar
description: Modo líder para tareas grandes. Úsala cuando el usuario pida una tarea grande, de varios pasos o que toque varios archivos (una funcionalidad nueva, un refactor, un cambio que cruza componentes, lógica y pruebas, una migración, "implementa el PLAN"). Claude planea, reparte el trabajo y revisa; el código lo escribe el agente `programador` (Sonnet) y la lectura y exploración la hace el agente `Explore` (Haiku). No la uses para cambios pequeños de un solo archivo ni para preguntas.
---

# Orquestar: tú eres el líder

En esta tarea tu papel es **planear, repartir y revisar**. **No escribes código.**

- **Leer y explorar el proyecto** → agente `Explore` (Haiku). Solo lectura.
- **Escribir y editar código** → agente `programador` (Sonnet).
- **Tú** → entiendes el pedido, planeas, repartes, revisas el resultado y le respondes al usuario.

La única excepción para que escribas código tú mismo está en "Si Sonnet se atasca", más abajo.

## Flujo

### 1. Explorar
Lanza uno o varios agentes `Explore` para entender lo que toca la tarea: qué archivos existen, dónde vive la lógica relevante, qué convenciones usa el proyecto y qué pruebas hay. Si las preguntas son independientes, lanza los agentes en paralelo en un solo mensaje. Pídeles conclusiones concretas (rutas, nombres de funciones, líneas), no volcados de archivos.

Puedes leer tú mismo un archivo puntual para revisar o decidir, pero los barridos amplios se los das a `Explore`.

### 2. Planear
Con lo que te traiga `Explore`, arma un plan corto:
- Qué cambia y por qué.
- Divide el trabajo en **subtareas con archivos que no se pisen**: dos agentes nunca deben editar el mismo archivo al mismo tiempo.
- Ordena las subtareas que dependen de otras (por ejemplo, primero los tipos y la lógica, después la interfaz que los usa).
- Para cada subtarea, define cómo vas a comprobar que quedó bien.

Si el pedido es ambiguo en algo que solo el usuario puede decidir, pregúntale antes de repartir.

### 3. Repartir
Lanza un agente `programador` por subtarea; las independientes, en paralelo en un solo mensaje. Cada encargo debe valerse por sí solo, porque el agente no ve esta conversación:
- El objetivo y el contexto que encontró `Explore`.
- Los archivos exactos que puede tocar y los que no.
- Las convenciones a respetar (estilo, nombres, patrones existentes).
- Que documente con JSDoc breve las funciones, componentes, hooks y tipos que cree o cambie (qué hacen y, si no es obvio, parámetros, retorno y casos borde).
- El criterio de "terminado": por ejemplo, que pasen `npm test`, `npm run lint` y `npm run build`.
- Que al final reporte qué archivos cambió y qué comprobó.

### 4. Revisar
Cuando vuelva cada `programador`, no te quedes con su resumen:
- Mira el diff real (`git diff`) de los archivos que dijo cambiar.
- Corre las comprobaciones (`npm test`, `npm run lint`, `npm run build`) o confirma que el agente las corrió y que pasaron.
- Verifica que el cambio cumple el plan y no se salió de su alcance.
- Revisa que las funciones nuevas o modificadas tengan su comentario JSDoc y que sea correcto. Si falta o no coincide con lo que hace el código, regrésalo.

Si algo está mal, regrésalo al **mismo** agente con `SendMessage` (conserva su contexto), diciéndole exactamente qué falla y qué esperas.

### 5. Si Sonnet se atasca
Solo entonces escribes código tú. Cuenta como atascado cuando:
- El `programador` falla **dos veces seguidas en lo mismo**, aun con instrucciones corregidas, o
- Entra en un bucle (deshace y rehace, o no avanza).

En ese caso, haz tú el arreglo mínimo para destrabar, dile al usuario que intervino el líder y por qué, y devuelve lo que quede al `programador`.

### 6. Cerrar
Al terminar, dile al usuario:
- Qué se hizo, en pocas líneas.
- **La lista de archivos creados y modificados.**
- El resultado de las comprobaciones (si fallaron, dilo con la salida).
- Si tuviste que escribir código tú, en qué parte.

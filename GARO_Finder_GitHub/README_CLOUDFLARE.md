# GARO Finder — Despliegue en Cloudflare Pages

Este paquete es **idéntico al v2.4.1 original** en lógica del finder. Solo añade
los archivos necesarios para desplegar en **Cloudflare Pages** en lugar de Netlify,
y adapta `paxcargo.html` para resolver el límite de 25 MiB por archivo.

## Archivos nuevos en este paquete

| Archivo | Para qué sirve |
|---|---|
| `functions/api/chat.js` | Cloudflare Pages Function — backend del chat Z.ai. Reemplaza a `netlify/functions/chat.mjs`. Se sirve automáticamente en `/api/chat`. |
| `_redirects` | URLs limpias: `/charter`, `/pax`, `/cargo` (equivalente a `netlify.toml`). |
| `_headers` | Cache headers para `.bin.gz` y `.json` (equivalente a `netlify.toml`). |
| `_routes.json` | Limita la ejecución de Functions a `/api/*` (todo lo demás es estático, más rápido). |
| `pax_demand.bin.gz.part1` + `.part2` | `pax_demand.bin.gz` (29.60 MiB) spliteado en 2 chunks para cumplir el límite de 25 MiB por archivo de Cloudflare Pages. |
| `README_CLOUDFLARE.md` | Este archivo. |

## Archivo modificado

| Archivo | Cambio |
|---|---|
| `paxcargo.html` | v2.5.1 → **v2.5.2**: `loadDemand()` ahora carga los 2 chunks en paralelo, los concatena y descomprime. Si los chunks 404 (legacy Netlify), cae al `.bin.gz` único. **No se tocaron las fórmulas verificadas del finder** (9862 filas Pax CSV, 100% match). |

## Archivos eliminados (vs v2.4.1 original)

| Archivo | Razón |
|---|---|
| `pax_demand.bin.gz` (29.60 MiB) | Supera el límite de Cloudflare Pages (25 MiB). Reemplazado por los 2 chunks. El loader cae a este archivo si los chunks no existen, así que deployments viejos en Netlify siguen funcionando. |

La carpeta `netlify/` y `netlify.toml` **se conservan** por si quieres volver a Netlify.
Cloudflare los ignora, no interfieren.

Las versiones del finder:
- `index.html` (Charter) → v2.1.4 (sin cambios)
- `paxcargo.html` (Pax/Cargo) → **v2.5.2** (loader chunked, sin cambios de lógica)
- `am4_core.js` → v2.3.1 (sin cambios)

## Por qué se spliteó pax_demand.bin.gz

Cloudflare Pages tiene un **límite duro de 25 MiB por archivo**. El archivo de
demanda de Pax pesa 29.60 MiB comprimido (43.66 MiB descomprimido). Recomprimir
a nivel 9 solo ahorra ~25 KB — no cabe.

Solución adoptada: **split en 2 chunks por rango de bytes**:
- `pax_demand.bin.gz.part1` (20.00 MiB)
- `pax_demand.bin.gz.part2` (9.60 MiB)

Concatenar los chunks byte-a-byte reproduce el `.bin.gz` original, que se
descomprime normalmente con `DecompressionStream('gzip')`.

Alternativa que NO se usó: hosting en Cloudflare R2. Funciona pero requiere
configurar un bucket, CORS y cambiar la URL del fetch — más complejo y con
posible costo. El split es self-contained, sin servicios externos.

## Paso 1 — Subir a GitHub

Si ya tienes el repo `Garo01/Garo-Finder-Charter-Pax-Cargo`:

1. Copia estos 4 archivos nuevos a la carpeta del proyecto en GitHub
   (`GARO_Finder_GitHub/` o donde tengas el proyecto):
   - `functions/api/chat.js`
   - `_redirects`
   - `_headers`
   - `_routes.json`
2. Commit + push.

Si no tienes el repo todavía:
1. Crea un repo nuevo en GitHub (público o privado, da igual).
2. Sube TODO el contenido de esta carpeta (arrastra los archivos en GitHub web).
3. Asegúrate de que `_redirects`, `_headers`, `_routes.json` y `functions/api/chat.js`
   queden en la raíz del repo.

## Paso 2 — Conectar a Cloudflare Pages

1. Entra a **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Autoriza Cloudflare a acceder a tu GitHub y selecciona el repo.
3. Configuración del build:
   - **Framework preset**: `None`
   - **Build command**: *(vacío — no hay build, es estático)*
   - **Build output directory**: `/` (raíz del repo, o la subcarpeta donde pusiste los archivos)
   - **Root directory**: deja vacío si los archivos están en la raíz del repo.
4. Click **Save and Deploy**.

Cloudflare detecta automáticamente:
- La carpeta `functions/` → activa Pages Functions.
- `_redirects`, `_headers`, `_routes.json` → los aplica.
- Los `.html`, `.js`, `.json`, `.png`, `.bin.gz` → los sirve como estáticos.

## Paso 3 — Configurar los secrets

En el proyecto de Cloudflare Pages → **Settings** → **Environment variables**,
añade:

| Nombre | Valor | Tipo | Obligatorio |
|---|---|---|---|
| `ZAI_API_KEY` | *(tu API key real de Z.ai)* | **Encrypt** (secret) | SÍ |
| `ZAI_BASE_URL` | `https://api.z.ai/api/paas/v4` | Plain text | No (tiene default) |
| `ZAI_MODEL` | `glm-4.6` | Plain text | No (tiene default) |

**Importante**: `ZAI_API_KEY` debe ir como **secret cifrado**, nunca como texto plano
ni commiteada al repo.

Después de añadir las variables, hay que **hacer un redeploy** para que las tome
(Deployments → último deploy → ⋯ → Retry deployment).

## Paso 4 — Verificar

Abre tu URL de Cloudflare Pages (parecida a `https://garo-finder-xxxx.pages.dev`):

1. **Cargar el finder**: debe mostrar la interfaz con rutas y cálculos.
2. **URLs limpias**: prueba `/charter`, `/pax`, `/cargo` — deben cargar las páginas.
3. **Chat Z.ai**: clic en el botón ✦ flotante abajo a la derecha, escribe algo.
   Debe responder el asistente.
4. **Badge de versión**: el header debe mostrar v2.5.1 (paxcargo) o v2.1.4 (charter).

## Si algo falla

| Síntoma | Causa probable | Fix |
|---|---|---|
| El finder carga pero el chat responde "Chat backend error" | Falta `ZAI_API_KEY` o el redeploy no se hizo | Settings → Environment variables, añade la clave, luego Retry deployment |
| `/charter` devuelve 404 | No se subió `_redirects` o quedó en subcarpeta equivocada | Verifica que `_redirects` esté en la raíz del output directory |
| El chat responde pero con error 401 de la API | API key incorrecta o expirada | Verifica la clave en el dashboard de Z.ai |
| Las Pages Functions no se crean | Cloudflare no detectó la carpeta `functions/` | Verifica que `functions/api/chat.js` esté en la raíz del repo |
| Build tarda mucho o falla | Tienes un `package.json` con dependencias que Cloudflare intenta instalar | En Build settings, deja Build command vacío. Cloudflare no necesita `npm install` (no usamos el SDK de Node, llamamos directo a la API con `fetch`) |
| Deploy falla con "File size limit exceeded" | Quedó un archivo > 25 MiB en el repo (probablemente `pax_demand.bin.gz`) | Usa los chunks `.part1` + `.part2` en su lugar. El paquete Cloudflare ya viene así. |
| El finder Pax no carga rutas (error "demand missing") | No se subieron los chunks `pax_demand.bin.gz.part1` y `.part2` | Verifica que ambos archivos estén en la raíz del output directory |
| Console del browser muestra `demand matrix size mismatch` | Los chunks están corruptos o son de una versión vieja | Descarga de nuevo el ZIP y vuelve a subir los chunks |

## Por qué este paquete NO usa `z-ai-web-dev-sdk`

El `netlify/functions/chat.mjs` original usa `import ZAI from "z-ai-web-dev-sdk"`.
Ese paquete, en Node, lee un archivo `.z-ai-config` del disco para cargar la API key.

**Cloudflare Workers no tiene disco**: es un V8 isolate, no un servidor Node completo.
El SDK fallaría al intentar leer el archivo.

Por eso `functions/api/chat.js` llama directamente a la API REST de Z.ai con `fetch()`:
- La URL base se toma de `env.ZAI_BASE_URL` (default `https://api.z.ai/api/paas/v4`).
- La API key se toma de `env.ZAI_API_KEY` (secret de Cloudflare).
- El modelo se toma de `env.ZAI_MODEL` (default `glm-4.6`).

Esto significa que **no hay `npm install`** en el build de Cloudflare — el deploy
es más rápido y más limpio.

## Dominio personalizado

Si tienes un dominio `.dev` o cualquier otro:
1. Cloudflare Pages → tu proyecto → **Custom domains** → **Set up a custom domain**.
2. Sigue las instrucciones (apuntar el CNAME o cambiar nameservers a Cloudflare).
3. Cloudflare gestiona el certificado HTTPS automáticamente.

## Migración desde Netlify

Si ya tienes el sitio en Netlify y quieres pasarlo a Cloudflare:

1. Despliega en Cloudflare siguiendo los pasos anteriores (sin tocar Netlify).
2. Verifica que TODO funciona en la URL `*.pages.dev` de Cloudflare.
3. Solo cuando confirmes que funciona, mueve el dominio personalizado de Netlify a Cloudflare.
4. (Opcional) Borra el sitio de Netlify.

Así no hay downtime: si algo falla en Cloudflare, Netlify sigue sirviendo.

## Resumen técnico

```
GitHub repo
  ├── index.html                       ← Charter finder (v2.1.4)
  ├── paxcargo.html                    ← Pax/Cargo finder (v2.5.2 — loader chunked)
  ├── am4_core.js                      ← Core compartido (v2.3.1)
  ├── planes.json, airports.json,      ← datos estáticos
  │   origins.json, demand.json
  ├── pax_demand.bin.gz.part1          ← chunk 1 (20 MiB) del demand matrix
  ├── pax_demand.bin.gz.part2          ← chunk 2 (9.6 MiB) — entre los dos = .bin.gz original
  ├── garo_logo.png
  ├── _redirects                       ← URLs limpias (/charter, /pax, /cargo)
  ├── _headers                         ← Cache headers
  ├── _routes.json                     ← Limita Functions a /api/*
  ├── functions/
  │   └── api/
  │       └── chat.js                  ← Cloudflare Pages Function (/api/chat)
  ├── netlify/                         ← (opcional, ignorado por Cloudflare)
  │   └── functions/chat.mjs
  ├── netlify.toml                     ← (opcional, ignorado por Cloudflare)
  ├── package.json                     ← (ya no necesario para Cloudflare, pero no molesta)
  ├── VERSION.txt                      ← changelog
  └── README_CLOUDFLARE.md             ← este archivo
```

Cloudflare Pages detecta `functions/api/chat.js` y lo compila como Function.
Sirve los `.html`, `.js`, `.json`, `.part1/.part2` como estáticos. Aplica
`_redirects`, `_headers` y `_routes.json` automáticamente.

No se tocan las fórmulas verificadas del finder (9862 filas Pax CSV, 100% match).
El único cambio en `paxcargo.html` es la función `loadDemand()` (carga los 2
chunks en vez del archivo único) — no afecta ningún cálculo.

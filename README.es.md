<div align="center">

# OpenCode Go Force

**Límites de OpenCode Go en vivo, ritmo de cuota y analítica de tokens dentro de OpenCode Desktop.**

*Que la cuota te acompañe.*

[![CI](https://github.com/anak1n-twelf/opencode-go-force/actions/workflows/ci.yml/badge.svg)](https://github.com/anak1n-twelf/opencode-go-force/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-2.4.1-6f42c1)](https://opencode.ai)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-2ea44f)](#compatibilidad)

[English](README.md) · [Español](README.es.md) · [Web](https://anak1n-twelf.github.io/opencode-go-force/)

</div>

![Informe de OpenCode Go Force](docs/images/usage-report.svg)

OpenCode Go Force es un plugin GUI nativo para **OpenCode Desktop 2.4.1**. Pone las tres ventanas de uso de
OpenCode Go en la cabecera de la sesión, muestra a qué ritmo las consumes y convierte el uso que OpenCode ya
registra en un informe con gráficas, desgloses, tipos de token, coste por modelo y fiabilidad de herramientas.

- **Sin dashboard aparte.** Todo lo dibuja OpenCode Desktop en su cabecera, su panel lateral y su página de
  ajustes.
- **Sin proxy ni telemetría.** El plugin lee el servidor local de OpenCode y, solo si se lo pides, la
  exportación oficial de la Console.
- **Privado por diseño.** El uso local no sale de la máquina. La clave opcional de la Console se cifra con
  el llavero del sistema y se queda en el proceso principal de Electron.

## Tour de funciones

### Cabecera de sesión

![Chips de la cabecera](docs/images/session-header.svg)

Dos chips junto al anillo de contexto de OpenCode:

- **Estadísticas de sesión** — turnos, pasos y tokens por segundo en vivo. Al pulsarlo: tiempo del modelo,
  tiempo de herramientas, TTFT medio y TPS de la última respuesta y de toda la sesión.
- **Cuota Go** — anillo compacto y porcentaje. El anillo es la ventana más ajustada entre la de 5 horas y la
  semanal, y un pequeño sector en su centro es la mensual; el porcentaje es el de la mensual por defecto. El
  color pasa de normal a aviso y a peligro conforme se llena cada ventana. En **Ajustes → Uso → Opciones de
  visualización** eliges de qué ventana es el número y si muestra lo usado o lo restante.

En cabeceras estrechas solo quedan el icono y el anillo.

### Popover de cuota

![Popover de cuota](docs/images/go-popover.svg)

Muestra las tres ventanas — **5 horas**, **semanal** y **mensual** — con porcentaje usado, cuenta atrás
hasta el reinicio y nivel de aviso. El botón **Abrir panel de uso** lleva al panel sin salir de la sesión.

### Panel lateral de uso

<p align="center">
  <img src="docs/images/panel-limits.svg" alt="Panel: límites y presupuestos" width="420">
  <img src="docs/images/panel-usage.svg" alt="Panel: actividad, tokens, modelos y herramientas" width="420">
</p>

El panel **Uso** es una pestaña lateral real, no un overlay. Se puede arrastrar al panel inferior y reabrir
desde el menú **+**.

- **Límites** — medidores de 5 horas, semana y mes con porcentaje usado, reinicio, marca de ritmo y
  proyecciones como «a este ritmo se agota en 2 h 10 m». Hay banner cuando una ventana está casi llena o
  limitada.
- **Presupuestos** — presupuestos opcionales que reporta OpenCode, con cobertura de modelos y reinicio.
- **Tu uso** — hoy, 7 días o 30 días: prompts, pasos, tokens, sesiones, subagentes y coste.
- **Actividad** — una barra por día, días activos y racha.
- **Tokens** — entrada, salida y razonamiento, más caché leída.
- **Modelos** — una fila por modelo con pasos, proveedor, variantes y coste.
- **Herramientas** — las más usadas con llamadas, fallos y tasa de éxito.

### Cuota en la barra lateral

![Cuota en la barra lateral](docs/images/sidebar-quota.svg)

Bloque compacto sobre el pie de la barra lateral con el porcentaje restante (o usado, si lo prefieres) de las tres ventanas. La ventana
más cercana al límite muestra también cuándo se reinicia. Se activa o desactiva, y se elige usado o
restante, en **Ajustes → Uso → Opciones de visualización**.

### Informe completo

**Ajustes → Uso** es el informe largo:

- **Orígenes** — *Este equipo* lee el historial local; *Console* lee la exportación oficial del workspace.
- **Periodos** — 24 horas, 7, 30 o 90 días.
- **Medidas** — tokens, valor a precio de lista o los límites de Go.
- **Gráfica** — diaria o por hora, por proveedor, con cruz y tooltip.
- **Totales** — tokens procesados, entrada cacheada y sin caché, salida, valor a precio de lista y ahorro
  por caché.
- **Tokens por tipo** — entrada, caché leída, caché escrita, salida y razonamiento.
- **Desglose** — por modelo, día u hora, ordenado por tokens o valor.
- **Herramientas** — llamadas, éxito, fallos y mediana por herramienta.
- **Límites** — las tres ventanas y presupuestos con más espacio que en el panel.

![Límites del informe](docs/images/report-limits.svg)

### Exportación de Console (opcional)

![Conexión con Console](docs/images/console-connect.svg)

Con una clave de la Console que tenga **Usage → Read**, el informe incluye todos los dispositivos del
workspace y lo que la Console cobró de verdad. La clave se valida una vez, se cifra con
DPAPI/Keychain/libsecret y nunca llega a las ventanas. No hace falta clave para el uso local.

### Comandos y navegación

| Dónde | Entrada |
| --- | --- |
| Paleta de comandos | **Abrir uso de Go**, **Actualizar uso de Go**, **Abrir informe de uso de Go** |
| Menú **+** del panel | **Uso de Go** |
| Barra de título | **Uso**, atajo al informe |
| Ajustes | Página **Uso** con entradas **Uso**, **Límites** y **Opciones de visualización** |
| Opciones de visualización | Qué muestra el chip, de qué ventana es su número, el interruptor de la cuota lateral y qué muestra |

Los ids de comando llevan el nombre del paquete, por ejemplo `@anak1n/opencode-go-force.open`. No hay atajo
por defecto; puedes asignarlo en **Ajustes → Atajos**.

## Instalación

### Requisitos

- **OpenCode Desktop 2.4.1** (la API GUI es experimental y va ligada a la versión de Desktop).
- Una suscripción **OpenCode Go** conectada para las vistas de límites. El informe local funciona sin Go.
- **Node.js 22.18 o superior** solo para compilar. El repo incluye `dist/gui-experimental.cjs`, así que una
  instalación normal no necesita Node.

### Windows (PowerShell)

```powershell
git clone --branch v0.3.0 https://github.com/anak1n-twelf/opencode-go-force.git "$env:USERPROFILE\opencode-go-force"
```

Añade la carpeta a `%USERPROFILE%\.config\opencode\opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "C:/Users/<you>/opencode-go-force"
  ]
}
```

Usa barras inclinadas. Conserva las entradas que ya tengas.

### Linux

```bash
git clone --branch v0.3.0 https://github.com/anak1n-twelf/opencode-go-force.git ~/opencode-go-force
```

Edita `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "plugins": [
    "/home/<you>/opencode-go-force"
  ]
}
```

### Verificar

1. Guarda la configuración. OpenCode recarga los plugins solo.
2. Abre **Ajustes → Extensiones → Plugins**; **@anak1n/opencode-go-force** debe aparecer activo.
3. Abre una sesión. Los chips de estadísticas y de Go aparecen en la cabecera.

Los comandos de clonado fijan la release `v0.3.0`; quita `--branch v0.3.0` para seguir `main`.

### Actualizar y desinstalar

```bash
cd ~/opencode-go-force   # o %USERPROFILE%\opencode-go-force
git pull
```

Si cambiaste el código, reconstruye con `npm ci && npm run build`. Para desinstalar, quita la carpeta de
`plugins` y bórrala. Antes de borrar, desconecta la Console si guardaste una clave.

Guía completa: [docs/installation.md](docs/installation.md).

## Privacidad y seguridad

- **Local primero.** Límites y estadísticas vienen del servidor de OpenCode en tu máquina. El plugin no
  tiene servidor remoto, analítica ni pings de actualización.
- **Sin credenciales en el repo.** Código, tests, CI y capturas no contienen claves, tokens, ids de cuenta,
  títulos de sesión ni rutas personales. Las capturas de funciones usan datos ficticios; la imagen inicial
  del informe es una captura real agregada del workspace del autor, sin claves, prompts ni nombres.
- **Clave de Console.** Opcional. Se cifra con `safeStorage` (DPAPI, Keychain o libsecret), vive en el
  proceso principal y solo se envía a `opencode.ai`. Sin llavero, el plugin no la guarda.
- **Exportaciones** en memoria por periodo; se limpian al desconectar o cambiar la clave.

Inventario completo en [docs/privacy.md](docs/privacy.md).

## Compatibilidad

| | Estado |
| --- | --- |
| OpenCode Desktop 2.4.1 | Soportado |
| Windows 10/11 (x64, ARM64) | Soportado; probado en Windows 11 |
| Linux (x64, ARM64; deb, rpm, AppImage) | Soportado; build y tests en Ubuntu 24.04 |
| macOS | CI de build/tests; runtime no probado a fondo |
| Temas claro y oscuro | Sigue el tema de la app |
| Inglés, español | Incluidos; el resto cae a inglés |

La API GUI es experimental. Fija la versión del plugin que coincida con tu Desktop y revisa las notas antes
de actualizar.

## Cómo funciona

```text
Ventana de OpenCode Desktop              Proceso principal de Electron
┌──────────────────────────────┐         ┌──────────────────────────────┐
│ chips / panel / informe      │         │ cliente opcional de Console  │
│            │                 │         │  clave en el llavero         │
│            ▼                 │         │  solo exporta CSV            │
│ cliente del servidor local   │         └──────────────▲───────────────┘
│  usage.limits                │                        │ IPC tipado
│  session.stats               │────────────────────────┘
│  mensajes de sesión          │
└──────────────────────────────┘
```

La mayor parte del bundle se ejecuta en las ventanas; una pequeña mitad en el proceso principal existe solo
para la exportación opcional de Console. Ver [docs/architecture.md](docs/architecture.md).

## Desarrollo

```bash
npm ci
npm run typecheck
npm test
npm run build
```

`npm run watch` reconstruye `dist/gui-experimental.cjs` en cada cambio; OpenCode recarga el plugin en todas
las ventanas y en el proceso principal. El build es reproducible entre Windows, Linux y macOS.

Más detalle en [docs/development.md](docs/development.md).

## Documentación

| Documento | Contenido |
| --- | --- |
| [Features](docs/features.md) | Cada sección, estado y número de la UI |
| [Installation](docs/installation.md) | Windows, Linux, actualización, desinstalación |
| [Privacy](docs/privacy.md) | Inventario de datos, red, llavero |
| [Architecture](docs/architecture.md) | Procesos, archivos, flujo de datos, algoritmos |
| [Development](docs/development.md) | Build, tests, depuración, release |
| [Troubleshooting](docs/troubleshooting.md) | Problemas comunes |
| [Screenshots](docs/screenshots.md) | Cómo se generaron las capturas |
| [Contributing](CONTRIBUTING.md) | Issues, PRs, estilo |
| [Security](SECURITY.md) | Reportar vulnerabilidades |
| [Changelog](CHANGELOG.md) | Historial de versiones |

## Licencia

[MIT](LICENSE) © 2026 Anak1n (TWELF Tech and Design)

OpenCode es un producto de Anomaly Innovations. Este plugin es un proyecto comunitario independiente y no
está afiliado ni respaldado por OpenCode. «OpenCode Go» se refiere al plan de suscripción que expone la API
local de OpenCode.

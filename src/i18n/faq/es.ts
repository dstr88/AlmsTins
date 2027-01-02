// FAQ — Spanish items. First-pass translation; review by a fluent speaker before authoritative.
import type { FaqItem } from '../faq';

export const items: FaqItem[] = [
  {
    id: "faq-project",
    q: "Conoce el proyecto",
    a: `<p>
          Almstins existe porque los portafolios de cripto son genuinamente difíciles de entender. Las monedas se mueven entre wallets y exchanges, se intercambian, se hace staking, se regalan o se pierden — y la mayoría de la gente no tiene un único lugar que muestre el panorama completo con claridad.
        </p>

        <p>
          El objetivo es simple: abrir tu portafolio y saber exactamente qué tienes, de dónde vino, cuánto tiempo lo has tenido y cuánto vale. Esa información se muestra a lo largo de tres páginas:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Vault</strong>: valores de mercado en vivo para todos tus wallets y cuentas de exchange conectados. Cada moneda muestra su ticker, cantidad, valor actual en dólares, ganancia/pérdida y el número de días que ha estado en tu ecosistema. El Vault también muestra posiciones DeFi de Aave (salud del préstamo, desglose de colateral).</li>
          <li><strong>Bookkeeping</strong>: todo tu historial de transacciones en un solo lugar, con lo que pagaste por cada moneda (cost basis), cuándo la obtuviste y el seguimiento de lots FIFO. Tus registros, organizados para ti y tu profesional de impuestos.</li>
          <li><strong>Research</strong>: una herramienta de investigación dedicada para encontrar de dónde vinieron las monedas, a dónde fueron y resolver cualquier hueco en tu historial. El motor de coincidencia de transferencias enlaza automáticamente los retiros con los depósitos a través de las fuentes, y todo lo que no pueda resolver automáticamente aparece en el panel Needs Attention para que lo revises.</li>
        </ul>

        <p>
          Puedes eliminar cualquier tin que ya no necesites en cualquier momento. Tus datos de transacciones en bruto nunca se modifican — todo se almacena tal como se importó.
        </p>`,
  },
  {
    id: "faq-getting-started",
    q: "Acabo de registrarme. ¿Por dónde empiezo?",
    a: `<p>
          Cuando tu cuenta todavía no tiene nada, la bóveda se abre con una breve bienvenida. Muestra las dos formas de empezar: pega la dirección pública de una wallet que controlas tú mismo en el campo Agregar activo, y Almstins detecta en qué cadena está; o sube el archivo CSV que tu exchange te permite descargar, de Coinbase, Kraken o cualquiera de los otros exchanges que aparecen en la página.
        </p>

        <p>
          La bienvenida también ofrece un recorrido de cuatro pasos por la página: el campo Agregar activo, la zona donde sueltas un CSV, las tarjetas de los exchanges y el mosaico Portafolio. El recorrido termina con el cursor en el campo de la dirección. Elijas lo que elijas, la bienvenida queda cerrada en ese navegador, y solo tu navegador guarda esa elección. Deja de aparecer del todo en cuanto agregas tu primera wallet o tu primer CSV.
        </p>

        <p>
          También puedes pulsar el botón de la cámara junto al campo de la dirección y apuntar la cámara al código QR que aparece en Recibir en tu wallet, o subir una imagen del código. La dirección pasa al campo y no se guarda nada hasta que pulsas Agregar wallet, así que compárala antes con tu wallet. El código se lee en tu dispositivo, y no se guarda ni se envía ninguna imagen. Nunca escanees una frase de recuperación ni una clave privada: Almstins nunca las necesita. Si un código parece serlo, no se pone en el campo y un mensaje te lo dice.
        </p>

        <p>
          Cuando agregas una wallet, la página se recarga, dice qué wallet se agregó y se desplaza hasta ella. Mientras no le cambies el nombre, una wallet aparece con los últimos cinco caracteres de su dirección.
        </p>`,
  },
  {
    id: "faq-exchanges",
    q: "Qué hay de los exchanges",
    a: `<p>
          Puedes agregar exchanges. Los wallets de self-custody obtienen los datos de APIs,
          los exchanges usan archivos CSV. Solo tienes que subir el archivo al
          proyecto. No existe un formato estándar en la industria para los archivos CSV, así que un
          archivo puede tener una tabla con cinco columnas empezando por las comisiones de gas, mientras
          que otro puede tener diez columnas empezando por un ID de usuario único que
          nadie entiende excepto la gente que trabaja con bases de datos. Por eso, cada
          exchange tiene una carga única. Estos tins mostrarán los tokens de
          tu cuenta y enviarán tus transacciones a la página de bookkeeping para
          su almacenamiento.
        </p>`,
  },
  {
    id: "faq-transactions",
    q: "Qué hay de las transacciones",
    a: `<p>
          Cada moneda tiene una historia de vida. Fue comprada, intercambiada, sometida a staking, regalada o enviada a ti desde algún lugar — y eventualmente fue vendida, movida o sigue en un wallet. Almstins rastrea todo ese recorrido.
        </p>

        <p>
          Las transacciones se importan desde tus exchanges mediante carga de CSV y desde los wallets de self-custody mediante el API de la blockchain. Una vez importada, cada transacción se almacena exactamente como se recibió y nunca se modifica. Las notas y etiquetas de disposición que agregues se almacenan por separado, junto a los datos en bruto.
        </p>

        <p>
          La página de Bookkeeping agrupa las transacciones por moneda y calcula el cost basis usando FIFO (first-in, first-out). Cuando vendes o intercambias una moneda, el lot más antiguo se consume primero. Cada lot conserva la fecha en que lo obtuviste y lo que pagaste, para que tú y tu profesional de impuestos puedan ver cuánto tiempo tuviste cada moneda.
        </p>

        <p>
          La página de Research se encarga de la pregunta más difícil: ¿qué pasa con las transacciones que no tienen una contraparte obvia? Cuando retiras de Coinbase y depositas en Kraken, cada plataforma registra solo su mitad. El motor de coincidencia de transferencias encuentra automáticamente esos pares en todas tus fuentes. Todo lo que no pueda coincidir con confianza aparece en el panel Needs Attention, donde puedes investigarlo, confirmarlo o anotarlo tú mismo.
        </p>`,
  },
  {
    id: "faq-bookkeeping",
    q: "Página de Bookkeeping",
    a: `<p>
          La página de Bookkeeping es donde todo se junta. Cada transacción importada de cada exchange y wallet aparece en un historial unificado — ordenado, buscable y organizado por activo.
        </p>

        <p>
          Para cada moneda que tienes, la página muestra tu historial completo de lots: cuándo la adquiriste, cuánto pagaste (cost basis) y si se ha dispuesto de alguna parte. Las ventas se emparejan con las compras por orden FIFO (first-in, first-out), agrupando los lots de cada moneda de todos tus wallets y cuentas. Para las ventas a partir del 1 de enero de 2025, las reglas de EE. UU. aplican FIFO dentro de cada wallet o cuenta, algo que Almstins todavía no calcula, así que revisa las cifras de 2025 en adelante con tu profesional de impuestos. Cada lot conserva sus propias fechas, para que tú y tu profesional de impuestos puedan ver cuánto tiempo lo tuviste.
        </p>

        <p>
          En todos los planes puedes descargar tus transacciones como archivo CSV. En el plan Free, el botón <strong>Descargar mis transacciones (CSV)</strong> de la página Wallets o Bookkeeping te da un CSV simple con tus transacciones. En cualquier plan de pago, el botón <strong>Descargar historial por billetera</strong> de las mismas páginas te da tu historial, organizado por billetera: un ZIP con un CSV por cada billetera y cuenta de exchange, un CSV combinado y un índice de tus billeteras. También puedes agregar notas a transacciones individuales, algo útil para anotar regalos, donaciones, monedas perdidas o cualquier cosa sobre la que tu contador necesite contexto.
        </p>

        <p>
          Al final de la página, la <strong>vista de Reconciliation</strong> compara los saldos que calculó el pipeline contra lo que tus wallets y exchanges en vivo realmente muestran — para que puedas detectar datos faltantes antes de que se conviertan en un problema en época de impuestos.
        </p>

        <p>
          Cerca del inicio, una barra muestra hasta dónde ha leído Almstins tus billeteras. Llega al 100% solo cuando todas están leídas hasta hoy; una billetera sincronizada por última vez hace seis meses aparece con seis meses de retraso, con un botón Sincronizar ahora al lado. Lo que solo tú puedes decidir, lo que está en Requiere atención, se cuenta junto a la barra y nunca la baja. Los <strong>Detalles</strong> de cada billetera, en la página Direcciones, muestran hasta qué fecha se leyó. Cuando una billetera de Bitcoin, Litecoin, Tron o XPR está leída hasta hoy, sus Detalles comprueban además que el historial suma el saldo en la cadena, o dicen cuánto queda sin explicar. En Tron, la comisión de red que quemó cada envío se lee como un registro propio, así que el TRX de una billetera de Tron también cuadra, salvo que haya recibido TRX de un contrato inteligente o reclamado recompensas de staking, que aún no se leen. Las transferencias de TRX que valen menos de un centavo se tratan como polvo y no aparecen en Requiere atención. Debajo de la barra, un bloque pequeño por mes muestra dónde tienes registros: los meses rellenos los tienen, un mes en ámbar es un mes vacío dentro de tu historial, y los meses anteriores a tu primer registro o que aún no llegan quedan sin color. Pasa el cursor sobre un mes para ver cuántos registros tiene. Un año que termina antes de tu primer registro no cuenta como un hueco. La página abre en el año pasado si tienes registros en él, y en este año si no.
        </p>`,
  },
  {
    id: "faq-share-file",
    q: "¿Cómo envío un archivo a alguien desde Almstins?",
    a: `<p>
          En cualquier plan de pago, abre la página <a href="/dashboard/shares">Shared files</a>, elige un archivo y pulsa <strong>Create link</strong>. Acepta archivos CSV, PDF, JSON, de texto sin formato y Markdown de hasta 5 MB. Mostramos el enlace una sola vez, así que cópialo enseguida. Si escribes una dirección de correo, también lo enviamos allí.
        </p>

        <p>
          La otra persona no necesita una cuenta. Cualquiera que tenga el enlace puede descargar el archivo, así que envíalo solo a alguien a quien se lo confiarías. El enlace deja de funcionar después de 7 días o 3 descargas, lo que ocurra primero, y puedes tener hasta 20 enlaces activos a la vez.
        </p>

        <p>
          <strong>Turn off</strong> desactiva un enlace antes de tiempo y borra nuestra copia del archivo. Si el enlace deja de funcionar por sí solo, nuestra copia permanece en tu cuenta, así que desactívalo en cuanto la otra persona tenga el archivo.
        </p>`,
  },
  {
    id: "faq-privacy",
    q: "¿Es privado?",
    a: `<p>
          En general, sí. Lo que guardas en Almstins se queda en tu cuenta y no
          se muestra a otros usuarios, salvo lo que decidas compartir, como una
          dirección de wallet que demuestras con Verify o una cuenta por cobrar
          cuyo ID entregas. Los datos de la blockchain en sí son públicos:
          cualquiera puede consultar el historial de una dirección.
        </p>

        <p>
          Medimos el uso del sitio con Google Analytics, y contamos las
          comprobaciones de seguridad con hashes unidireccionales en lugar de
          las direcciones y las direcciones IP. La Política de Privacidad,
          enlazada en el pie de página, detalla exactamente qué recopilamos,
          quién lo recibe y cómo borrarlo.
        </p>`,
  },
  {
    id: "faq-support",
    q: "¿Qué soporta el proyecto actualmente?",
    a: `<p><strong>Wallets de self-custody (datos de blockchain en vivo)</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Cadenas EVM: Ethereum, Polygon, Avalanche y otras</li>
          <li>Arbitrum: solo saldos, sin historial de transacciones ni cost basis</li>
          <li>Sui (SUI) — saldos de wallet nativos y sincronización de transacciones</li>
          <li>Solana (SOL) — saldos de wallet nativos</li>
          <li>Bitcoin (BTC) y Litecoin (LTC) — seguimiento de direcciones</li>
          <li>XPR Network (XPR) — saldos de la cuenta (la moneda y cada token) e historial de transferencias; una cuenta se añade por su nombre</li>
          <li>Tron (TRX): saldos de TRX (incluidos los TRX en stake), del USDT de Tether y de cualquier otro token TRC-20, e historial de sus transferencias. Solo el contrato de Tether cuenta como USDT; cualquier otro token aparece con su nombre y su contrato, sin precio, así que un USDT falso nunca se cuenta como USDT. Las transferencias de valor cero se guardan en el historial para que los avisos de envenenamiento de direcciones las vean. La comisión de red que quemó cada transacción enviada por la billetera se lee como un registro propio. Los tokens TRC-10, el TRX que un contrato inteligente envía a la billetera y las recompensas de staking reclamadas todavía no se leen</li>
          <li>Saldos de monedas, antigüedad de las tenencias, ticker, cantidad, valor actual, ganancia/pérdida</li>
          <li>Posiciones DeFi de Aave — salud del préstamo, desglose de colateral, seguimiento de deuda</li>
        </ul>

        <p><strong>Importaciones de CSV de exchanges</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Coinbase</li>
          <li>Crypto.com</li>
          <li>Gemini (filas de Buy, Debit y Credit, incluyendo staking, airdrops y recompensas de aprendizaje)</li>
          <li>Kraken (exportación de Ledgers)</li>
          <li>Exodus</li>
          <li>Cash App</li>
          <li>Robinhood</li>
          <li>Venmo</li>
        </ul>

        <p><strong>Bookkeeping</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Historial completo de transacciones de todas las fuentes en una sola vista</li>
          <li>Historial de compras de cada moneda: cuándo la obtuviste y cuánto pagaste (cost basis)</li>
          <li>PDF de resumen anual en el plan Unlimited, para tus registros y tu profesional de impuestos</li>
          <li>Vista de Reconciliation — compara los saldos calculados contra los datos de wallet en vivo</li>
          <li>Lista de transacciones descargable como CSV simple (todos los planes)</li>
          <li>Historial descargable, organizado por billetera (planes de pago)</li>
        </ul>

        <p><strong>Página de Research</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Motor de coincidencia de transferencias — enlaza automáticamente los retiros con los depósitos a través de las fuentes usando hash de transacción, dirección, monto y señales de tiempo</li>
          <li>Panel Needs Attention — muestra las transacciones sin resolver y las coincidencias sugeridas</li>
          <li>Búsqueda de texto completo en todas las transacciones por hash, símbolo, rango de fechas o palabra clave</li>
          <li>Chips de símbolo para una auditoría por activo con un solo clic</li>
          <li>Anotaciones de disposición — etiqueta cualquier transacción como venta, intercambio, regalo, donación o pérdida directamente desde la página de Research</li>
          <li>Etiquetas de dirección — direcciones de wallet conocidas etiquetadas automáticamente; etiquetas personalizadas almacenables por hash de transacción o ID</li>
          <li>Tin de resueltas — coincidencias confirmadas archivadas al final del panel</li>
        </ul>`,
  },
  {
    id: "faq-now",
    q: "¿En qué estás trabajando ahora?",
    a: `<p>El rastreador de portafolio principal, el motor de bookkeeping y la página de Research están en vivo. Esto es lo que se está desarrollando activamente o planeando a continuación:</p>

        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Más importadores de exchanges.</strong> Los ocho exchanges que se soportan actualmente cubren a la mayoría de los usuarios de EE. UU., pero hay más por agregar. Bybit, OKX y Kraken Pro están en la lista. Si tu exchange no está soportado, usa la opción Flag for Support y se le dará prioridad.
          </li>
          <li>
            <strong>Relleno de precios históricos para transacciones más antiguas.</strong> El API gratuito de CoinGecko solo llega 365 días hacia atrás. Una API key de pago desbloquea el historial completo para transacciones de 2021 y anteriores. Esto se agregará como una mejora opcional para los usuarios con datos históricos profundos.
          </li>
          <li>
            <strong>Página de Research — anotación en lote.</strong> Actualmente anotas una transacción a la vez. El plan es permitir seleccionar varias transacciones y aplicar un tipo de disposición o nota a todas ellas en un solo paso.
          </li>
          <li>
            <strong>Resumen anual.</strong> El pipeline clasifica cada transacción usando coincidencia de lots FIFO y organiza tus ganancias, pérdidas e ingresos por año. Con el plan Unlimited puedes descargar un PDF de resumen anual firmado para tus registros y tu profesional de impuestos. No es un formulario fiscal, y Almstins no prepara ni presenta declaraciones.
          </li>
          <li>
            <strong>Soporte de cadenas adicionales.</strong> Los wallets de Solana y Sui ya están en vivo. Cardano es el siguiente en la lista. La sincronización del historial de transacciones de Solana (más allá del saldo) está en progreso.
          </li>
          <li>
            <strong>Página de Events.</strong> Una vista de calendario de eventos significativos del portafolio — depósitos grandes, disposiciones, hitos de recompensas de staking. Actualmente desactivada en la navegación; próximamente.
          </li>
        </ol>`,
  },
  {
    id: "faq-tax",
    q: "¿Es este software para presentar declaraciones?",
    a: `<p>
          Almstins no es un servicio de preparación de impuestos y no presenta declaraciones en tu nombre. Lo que sí hace es organizar los datos subyacentes que tu contador o software de impuestos necesita — y para cripto, esos datos son genuinamente difíciles de reunir por cuenta propia.
        </p>

        <p>
          El pipeline clasifica cada transacción en todos tus exchanges y wallets conectados, ejecuta la coincidencia de lots FIFO (agrupando los lots de todos tus wallets y cuentas) para calcular el cost basis y marca todo lo que necesita tu atención (precios faltantes, transferencias sin coincidencia, activos prestados). Con el plan Unlimited puedes descargar un <strong>PDF de resumen anual</strong> firmado, un registro organizado para ti y tu profesional de impuestos. No es un formulario fiscal; tu profesional de impuestos decide qué va en tu declaración.
        </p>

        <p>
          Cuanto más completos sean tus datos importados, más preciso será el resultado. Cada CSV que subes y cada wallet que conectas mejora el panorama. El pipeline se vuelve más inteligente con el tiempo a medida que resuelves los elementos marcados.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>⚠️ Esto no es asesoría fiscal.</strong> Siempre verifica el resultado con un profesional de impuestos calificado antes de presentar. El tratamiento fiscal de las cripto varía según la jurisdicción y las circunstancias individuales.
        </p>`,
  },
  {
    id: "faq-wallet-vs-bookkeeping",
    q: "¿Por qué \"Still in Wallet\" es diferente de mi saldo en el Vault?",
    a: `<p>
          Estos dos números miden los mismos activos de maneras completamente distintas — y ambos son correctos. Esta es la diferencia:
        </p>

        <p>
          <strong>Vault — Valor de Mercado</strong><br />
          El Vault obtiene datos en vivo directamente de la blockchain en este momento. El valor en dólares que se muestra es lo que valen tus monedas <em>hoy</em> a los precios actuales del mercado. Si compraste Bitcoin en 2018 por $6,000 y ahora vale $90,000, el Vault muestra $90,000.
        </p>

        <p>
          <strong>Bookkeeping — Cost Basis</strong><br />
          "Still in Wallet" en la página de Bookkeeping muestra lo que <em>originalmente pagaste</em> por las monedas que aún no has vendido — tu cost basis. Usando el mismo ejemplo, mostraría $6,000 por ese Bitcoin. Este número importa para los impuestos: cuando finalmente vendas, tu ganancia gravable es la diferencia entre lo que la vendes y lo que pagaste (el cost basis).
        </p>

        <p>
          <strong>En resumen:</strong> Vault = valor de mercado actual de tu portafolio. Bookkeeping = lo que pagaste para construirlo. La brecha entre ambos es tu ganancia (o pérdida) no realizada.
        </p>`,
  },
  {
    id: "faq-erc20-zero",
    q: "Una transacción muestra $0 en el block explorer — ¿pero mi rastreador muestra $1,000?",
    a: `<p>
          No te estás volviendo loco, y el rastreador tampoco. Este es uno de los puntos de confusión más
          comunes en el bookkeeping de cripto, y se reduce a cómo
          los block explorers muestran las transferencias de tokens.
        </p>

        <p>
          <strong>¿Por qué Polyscan (o Etherscan) muestra $0?</strong><br />
          Cada transacción en una blockchain tiene un campo "Value" — pero ese campo solo
          rastrea la <em>moneda nativa</em> (MATIC, ETH, etc.). Cuando envías un token como
          USDC o USDT, el valor de la moneda nativa es literalmente cero porque no estás moviendo
          MATIC ni ETH. La transferencia real del token se registra por separado en los logs
          de la transacción. Para verla, haz clic en la pestaña <strong>"ERC-20 Token Txns"</strong> en la
          página de la transacción — ahí es donde aparecerán tus 1,000 USDC.
        </p>

        <p>
          <strong>¿Entonces el rastreador tiene razón?</strong><br />
          Sí. El rastreador lee los logs de transferencia del token directamente, así que registra correctamente
          la cantidad de USDC y su valor en dólares al momento de la transferencia. Los $1,000 que
          ves son reales — el block explorer simplemente te está mostrando el campo equivocado.
        </p>

        <p>
          <strong>¿Cómo lo quito de "Needs Attention"?</strong><br />
          Haz clic en <strong>Details →</strong> en el elemento. Verás un
          botón rápido <strong>💵 Stablecoin · $1.00</strong> — tócalo y presiona Save.
          Como pagaste $1.00 por USDC y recibiste $1.00 por USDC, la ganancia
          es efectivamente $0. El elemento desaparece de la lista y nada cambia en
          tu Year Summary.
        </p>

        <p>
          <strong>¿Qué pasa si el wallet de destino está marcado como estafa?</strong><br />
          Ese es un problema aparte — significa que tu USDC pudo haber sido enviado a un estafador
          (un truco común llamado "address poisoning"). La transferencia igual ocurrió y
          el rastreador sigue estando correcto. Lamentablemente, los tokens probablemente se perdieron. Para
          fines fiscales, establece el cost basis en $1.00 como arriba — la pérdida de los fondos
          puede ser deducible como pérdida por robo según tu jurisdicción, así que toma
          nota de ello y habla con tu contador.
        </p>`,
  },
  {
    id: "faq-borrowed-money",
    q: "Pedí dinero prestado a través de Aave — ¿cómo funciona eso en el bookkeeping?",
    a: `<p>
          Gran pregunta, y confunde a la gente todo el tiempo. La respuesta corta:
          <strong>el dinero prestado no es ingreso</strong>, y el rastreador ya lo sabe.
        </p>

        <p>
          <strong>Cuando pides prestado a Aave:</strong><br />
          Depositas colateral (digamos, ETH) y el protocolo te presta USDC contra él.
          Ese USDC llega a tu wallet como una transferencia entrante — pero es un
          <em>préstamo</em>, no una compra ni un regalo. El rastreador clasifica esto como un
          <strong>aumento de pasivo</strong> y lo omite por completo al construir tu
          cost basis. Nunca aparecerá como un lot de compra en "Still in Wallet" porque
          no lo compraste — lo debes devolver.
        </p>

        <p>
          <strong>¿Dónde aparece?</strong><br />
          En la página de Bookkeeping, desplázate hacia abajo a la sección <strong>🔷 DeFi Positions</strong>.
          Tu colateral (el ETH o USDC que depositaste) aparece en color teal marcado
          <em>AAVE</em>. Tu préstamo pendiente aparece en rojo marcado <em>DEBT</em>. Estos
          están separados de tus tenencias regulares de wallet a propósito — siguen
          reglas contables diferentes.
        </p>

        <p>
          <strong>Cuando pagas el préstamo:</strong><br />
          El USDC que envías de vuelta a Aave también se maneja automáticamente — se clasifica
          como un <strong>pago de pasivo</strong>. El rastreador consume el lot de costo de
          ese USDC (estás devolviendo algo que pediste prestado) pero no registra ninguna ganancia
          ni pérdida gravable, porque pagar un préstamo no es una venta.
        </p>

        <p>
          <strong>¿Qué hay del interés que estoy pagando?</strong><br />
          Aave cobra interés aumentando lentamente la cantidad que debes — el saldo de tu debt token
          crece con el tiempo. El rastreador rastrea esto, y el interés acumulado aparece
          en tu tin de DeFi Positions. Si el interés de Aave es deducible de impuestos depende de
          cómo usaste el préstamo (inversión vs. uso personal) y de tu ley fiscal local — habla
          con tu contador sobre eso.
        </p>

        <p>
          <strong>¿Qué pasa si me liquidan?</strong><br />
          Si el valor de tu colateral cae demasiado y Aave liquida tu posición, una
          parte de tu colateral se incauta para pagar parte de la deuda. Almstins añade cada
          liquidación a tus registros, con el colateral incautado y su valor en ese
          momento, para ti y tu profesional de impuestos. Revisa una vez al día y, si el
          interruptor de correo de liquidación bajo la lata de Aave está activado, recibes un
          correo el mismo día con la cadena, el colateral incautado, su valor, la deuda pagada
          y la penalización. El correo va a tu correo de alertas si configuraste uno; si no, al
          correo con el que inicias sesión. Bajo la liquidación en el Vault puedes ver cuándo se
          envió el correo y a qué dirección, y si no se pudo enviar, lo intentamos de nuevo al
          día siguiente.
        </p>`,
  },
  {
    id: "faq-messages",
    q: "¿Dónde puedo ver los correos que Almstins me envió?",
    a: `<p>
          En <strong>Mensajes</strong>, la píldora de la esquina inferior derecha de cada página
          con sesión iniciada, junto a Ayuda. Guarda una copia de cada correo que Almstins te
          envía por su cuenta: alertas de precio, advertencias de health factor de Aave, avisos
          de liquidación y los demás avisos de tu cuenta. Cada uno muestra el
          asunto, la dirección a la que fue y la hora en tu propia zona horaria, y se abre en su
          propia ventana con el texto tal como se envió. Un círculo rojo en la píldora cuenta los
          mensajes que aún no has abierto.
        </p>

        <p>
          "Enviado" significa que el servidor de correo aceptó el correo de Almstins. No
          significa que llegó a tu bandeja de entrada: un proveedor todavía puede descartarlo o
          archivarlo como spam, y por eso la copia está aquí. Si un correo no se pudo enviar, el
          mensaje lo dice y se muestra aquí en su lugar, así conservas lo que decía. Los enlaces
          de inicio de sesión y los códigos de verificación nunca se guardan.
        </p>`,
  },
  {
    id: "faq-reconciliation",
    q: "¿Qué es la vista de Reconciliation?",
    a: `<p>
          La vista de Reconciliation es una herramienta de auditoría integrada que se ubica al final de tu
          página de Bookkeeping. Compara dos vistas independientes de tu portafolio lado a lado:
        </p>

        <ul>
          <li><strong>Lo que el tin cree que tienes</strong> — las monedas que quedan en tus lots FIFO de "Still in Wallet", calculadas a partir de cada transacción que hayas importado.</li>
          <li><strong>Lo que tus wallets y exchanges realmente muestran</strong> — saldos en vivo obtenidos directamente de tus wallets conectados y de las cargas de CSV de exchanges.</li>
        </ul>

        <p>
          Para cada moneda, muestra la diferencia tanto en cantidad como en valor estimado en dólares,
          y marca la gravedad con un color:
        </p>

        <ul>
          <li>✅ <strong>Balanced</strong> — dentro del 1%. Estás bien.</li>
          <li>⚠️ <strong>Over</strong> — tu saldo en vivo es mayor de lo que el tin espera. Usualmente significa que hay una entrada que el rastreador aún no conoce.</li>
          <li>🔴 <strong>Under</strong> — tu saldo en vivo es menor de lo esperado. Usualmente significa que no se subió un CSV, o que las monedas se movieron a algún lugar aún no conectado.</li>
          <li>🔴 <strong>Missing</strong> — el tin muestra monedas que deberías tener, pero el wallet muestra cero. Vale la pena investigar.</li>
          <li>⬜ <strong>Untracked</strong> — monedas que aparecen en tu wallet pero que no tienen ningún historial de transacciones en el sistema.</li>
        </ul>

        <p>
          <strong>¿Qué pasa si no puedo explicar una discrepancia?</strong><br />
          Haz clic en cualquier fila para expandirla. Verás la última fecha de transacción conocida, un desglose
          de qué wallets y exchanges están contribuyendo al saldo en vivo, y dos opciones:
        </p>

        <ul>
          <li><strong>Add a note</strong> — anota lo que crees que pasó para que lo recuerdes después.</li>
          <li><strong>Flag for support</strong> — marca esta casilla y a Donnie se le notificará directamente. Revisará tus datos y te dará seguimiento personalmente.</li>
        </ul>

        <p>
          Las causas más comunes de una discrepancia son un archivo CSV faltante, un exchange que
          aún no se ha conectado, o un hardware wallet que no se está rastreando. En la mayoría
          de los casos, subir los datos faltantes lo resuelve de inmediato.
        </p>

        <p>
          <em>Nota: la columna estimada Δ USD usa tu cost basis promedio como estimación de
          precio, no el precio actual de mercado. Es una guía aproximada, no una valoración en vivo.</em>
        </p>`,
  },
  {
    id: "faq-kraken-export",
    q: "¿Cómo exporto mi historial de Kraken?",
    a: `<p>
          Kraken ofrece dos exportaciones de CSV — asegúrate de tomar la correcta:
        </p>
        <ol style="margin: 0.75rem 0 0.75rem 1.25rem; line-height: 1.8;">
          <li>Inicia sesión en tu cuenta de Kraken</li>
          <li>Ve a <strong>Account</strong> → <strong>History</strong></li>
          <li>Haz clic en <strong>Ledgers</strong> (no Trades)</li>
          <li>Establece tu rango de fechas y haz clic en <strong>Export</strong></li>
          <li>Sube el CSV descargado a tu tin de Kraken aquí</li>
        </ol>
        <p>
          La exportación de <em>Ledgers</em> contiene cada depósito, retiro, intercambio y recompensa de
          staking en un solo archivo. La exportación de <em>Trades</em> solo cubre operaciones spot y no
          se importará correctamente.
        </p>
        <p>
          Una operación pagada en euros, libras u otra moneda conserva esa moneda y ese importe.
          Almstins la valora en dólares estadounidenses al tipo de referencia del Banco Central
          Europeo del día de la operación; un fin de semana o un festivo bancario usa el tipo del
          último día hábil. Hasta diciembre de 2026 la importación guardaba esas operaciones con
          el importe extranjero como si fueran dólares. Si su archivo de Kraken tiene operaciones
          pagadas en otra moneda y lo importó por primera vez en 2026 o antes, suba el mismo
          archivo otra vez. Las filas ya guardadas se omiten y esas operaciones se corrigen. Un
          valor que usted cambió se deja como está.
        </p>
        <p>
          Kraken escribe una comisión en muchas filas del archivo. Almstins guarda cada comisión
          como un registro propio, en la moneda o criptomoneda en que Kraken la cobró, y deja el
          importe y el valor del movimiento como los escribió el archivo. Una comisión en dólares
          u otra moneda se suma a lo que costó una compra y se resta de lo que dio una venta. Una
          comisión en una criptomoneda cuenta como esa criptomoneda saliendo de su cuenta de
          Kraken, así que el saldo del tin baja en esa cantidad. Las descargas de sus
          transacciones muestran cada comisión en las columnas Comisión y Activo de la comisión, y
          una comisión que no pertenece a ningún movimiento guardado (un rollover de margen, por
          ejemplo) tiene su propia fila. Una comisión en una criptomoneda tiene valor en dólares
          solo cuando la operación misma se pagó en dinero; en los demás casos el archivo no le da
          precio y Almstins la guarda sin valor. Hasta diciembre de 2026 la importación leía la
          columna de comisiones y la descartaba. Si importó su archivo de Kraken antes, suba el
          mismo archivo otra vez: las comisiones se añaden y nada se guarda dos veces.
        </p>`,
  },
  {
    id: "faq-coinbase-currency",
    q: "Mi cuenta de Coinbase no está en dólares estadounidenses. ¿Cómo se valoran mis transacciones?",
    a: `<p>
          Un archivo de Coinbase da cada valor en la moneda de su cuenta: euros, libras, etc.
          Almstins conserva esa moneda y ese importe en cada fila y lo valora en dólares
          estadounidenses al tipo de referencia del Banco Central Europeo del día; un fin de
          semana o un festivo bancario usa el tipo del último día hábil. Cuando el banco no
          publica un tipo para la moneda, o el importe no se puede leer con certeza, la fila se
          guarda sin valor en dólares y aparece como un precio que falta.
        </p>
        <p>
          Hasta diciembre de 2026 la importación leía todos los archivos de Coinbase como si
          estuvieran en dólares estadounidenses. Un importe escrito como un número simple se
          guardaba como esa cantidad de dólares, y un importe escrito con el signo de una moneda
          se guardaba sin valor. Si importó un archivo de Coinbase de una cuenta en otra moneda
          en 2026 o antes, suba el mismo archivo otra vez. Las filas ya guardadas se omiten y sus
          valores se corrigen. Un valor que usted cambió se deja como está.
        </p>`,
  },
  {
    id: "faq-pnl",
    q: "¿Qué es el número de P&L junto a Market Value?",
    a: `<p>
          El número que se muestra en verde o rojo junto a tu Market Value en el tile de Portfolio es tu <strong>ganancia o pérdida no realizada</strong> — cuánto estás arriba o abajo en las monedas que tienes actualmente.
        </p>

        <p>
          <strong>Cómo se calcula:</strong><br />
          Es la diferencia entre dos números:
        </p>

        <ul>
          <li><strong>Market Value</strong> — lo que valen tus monedas en este momento a los precios actuales (obtenido en vivo de la blockchain y de los saldos de exchange).</li>
          <li><strong>Cost Basis</strong> — lo que originalmente pagaste por las monedas que aún tienes, calculado usando coincidencia FIFO (first in, first out), agrupando los lots de cada moneda de todos tus wallets y cuentas. Desde 2025, las reglas fiscales de EE. UU. siguen el cost basis wallet por wallet, así que esta cifra puede diferir de los registros por wallet.</li>
        </ul>

        <p>
          <strong>P&amp;L = Market Value − Cost Basis</strong>
        </p>

        <p>
          Si está en <span style="color: #86efac; font-weight: 600;">verde</span>, tu portafolio vale más de lo que pagaste — estás sentado sobre ganancias no realizadas. Si está en <span style="color: #fca5a5; font-weight: 600;">rojo</span>, tu valor de mercado actual está por debajo de lo que pagaste — lo tienes con una pérdida.
        </p>

        <p>
          <strong>"No realizada" significa que aún no has vendido.</strong> No ha ocurrido ningún evento fiscal. La ganancia o pérdida solo se vuelve real (y potencialmente gravable) cuando vendes, intercambias o dispones de las monedas de algún otro modo.
        </p>

        <p>
          Esta es la misma metodología de cost basis que se usa en la página de Bookkeeping bajo "Still in Wallet". Cuanto más completo sea tu historial de transacciones (cargas de CSV, wallets conectados), más preciso será este número.
        </p>`,
  },
  {
    id: "faq-sync",
    q: "¿Con qué frecuencia debo sincronizar mi portafolio?",
    a: `<p>
          Depende de qué tan actuales quieras que sean tus números. Esta es una guía práctica:
        </p>

        <ul>
          <li>
            <strong>Después de cada carga de CSV</strong> — cada vez que importes un nuevo archivo de exchange, presiona Sync justo después. Esto asegura que el tile de Portfolio refleje tus últimos saldos calculados de inmediato.
          </li>
          <li>
            <strong>Antes de tomar decisiones</strong> — si estás por intercambiar, rebalancear, o simplemente quieres ver dónde estás parado, sincroniza primero para que los números estén frescos.
          </li>
          <li>
            <strong>Semanalmente está bien para la mayoría de la gente</strong> — el tile de portfolio busca darte un panorama general, no un seguimiento tick por tick. Una vez por semana mantiene las cosas razonablemente al día sin ningún esfuerzo extra.
          </li>
        </ul>

        <p>
          <strong>Lo que realmente hace el botón Sync:</strong><br />
          Ejecuta tres cosas en secuencia:
        </p>
        <ol style="line-height: 1.9; margin: 0.5rem 0 1rem 1.25rem;">
          <li><strong>Recalcula los saldos de exchange</strong> — escribe un snapshot fresco a partir de todas tus transacciones de CSV importadas para que el tile de Portfolio muestre números actuales.</li>
          <li><strong>Actualiza los valores de wallets on-chain</strong> — obtiene los últimos saldos de tus wallets EVM conectados (Ethereum, Polygon, Avalanche, Arbitrum) y de tus wallets de Sui, Solana, Bitcoin, Litecoin, Tron y XPR Network.</li>
          <li><strong>Reconstruye el motor de bookkeeping</strong> — vuelve a ejecutar el cálculo de cost basis FIFO en cada transacción que hayas importado, de cada fuente. Esto es lo que mantiene precisa la página de Bookkeeping después de una nueva carga de CSV. Si una moneda aparecía en "Needs Attention" porque faltaba un registro de compra, sincronizar después de subir el CSV correcto lo resolverá.</li>
        </ol>

        <p>
          <strong>Lo que no hace:</strong><br />
          Sincronizar no obtiene datos nuevos de tu exchange. Solo recalcula con base en lo que ya importaste. Si hiciste nuevas operaciones o depósitos, sube un CSV fresco primero, y luego sincroniza.
        </p>

        <p>
          <strong>Sincronizar ahora, en la página Bookkeeping:</strong><br />
          Trae el historial de transacciones de cada wallet con la sincronización propia de su cadena: Ethereum, Polygon, Avalanche, Bitcoin, Litecoin, Solana, Tron y XPR Network. Después recalcula tu cost basis. Si tienes muchos wallets, puede quedarse sin tiempo antes de los últimos; te dice cuántos quedan, y al pulsar Sincronizar ahora otra vez se sincronizan.
        </p>

        <p>
          <strong>Sincronizar direcciones ahora, en la página Direcciones:</strong><br />
          Hace la misma lectura y el mismo recálculo, y después te dice si apareció una imitación nueva. La respuesta sobre el Address Book, más abajo, explica qué dice.
        </p>

        <p>
          <strong>Lo que Almstins actualiza por su cuenta:</strong><br />
          Si has usado Almstins en los últimos 30 días, lee las transacciones nuevas de cada uno de esos wallets más o menos una vez al día y después pone al día tu cost basis. Si llevas más tiempo sin entrar, las lee más o menos una vez por semana y se pone al día cuando vuelves: una línea en la parte superior de las páginas Bóveda, Direcciones y Contabilidad muestra cuánto ha avanzado. Los <strong>Detalles</strong> de cada wallet, en la página Direcciones, muestran hasta qué fecha se leyó. Si un wallet no se pudo leer, esa fecha se queda como estaba y Almstins lo intenta de nuevo unas horas después. Los wallets de Sui y Rootstock, y las transacciones en Arbitrum, no forman parte de esto. Los registros de exchanges siguen viniendo de los archivos que subes.
        </p>`,
  },
  {
    id: "faq-unauthorized",
    q: "¿Por qué mi importación de CSV dice \"Unauthorized\"?",
    a: `<p>
          Este error significa que la app no pudo verificar tu identidad cuando intentaste subir el archivo. Casi nunca es un problema con el CSV en sí. Estas son todas las causas conocidas:
        </p>

        <ol style="line-height: 2; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Tu sesión expiró.</strong> La causa más común. Si dejaste la pestaña abierta un rato sin actividad, tu sesión de login expiró. Cierra sesión, vuelve a iniciar sesión e intenta la carga de nuevo.
          </li>
          <li>
            <strong>Iniciaste sesión en la cuenta equivocada.</strong> Si tienes varias cuentas (una personal y una de negocios, por ejemplo), asegúrate de haber iniciado sesión en la correcta antes de subir.
          </li>
          <li>
            <strong>Interferencia del modo demo.</strong> Si estabas navegando el demo y luego iniciaste sesión, la sesión a veces se puede confundir. Cierra sesión por completo, borra las cookies de tu navegador para este sitio, y vuelve a iniciar sesión desde cero.
          </li>
          <li>
            <strong>El navegador bloqueó la cookie.</strong> Algunos navegadores en modo de privacidad estricto o con ciertas extensiones bloquean las cookies de sesión. Prueba con un navegador diferente o desactiva la protección contra rastreo para este sitio.
          </li>
          <li>
            <strong>Abriste la página de carga en una pestaña nueva.</strong> Las cookies de sesión pueden comportarse de manera diferente entre pestañas si abriste una pestaña nueva en lugar de navegar dentro de la app. Regresa a la app principal y navega hasta la carga desde ahí.
          </li>
          <li>
            <strong>El servidor se reinició a mitad de la sesión.</strong> Ocasionalmente, un despliegue o reinicio del servidor invalidará las sesiones activas. Cierra sesión y vuelve a iniciar sesión para obtener una sesión fresca.
          </li>
        </ol>

        <p>
          <strong>La solución en casi todos los casos:</strong> cierra sesión, vuelve a iniciar sesión e intenta de nuevo. Si el error persiste después de eso, usa la opción Flag for Support en la página de Reconciliation y Donnie lo investigará directamente.
        </p>`,
  },
  {
    id: "faq-earned-symbols",
    q: "¿Qué significan los símbolos ⚡ 🪂 🎓 ∞ junto a la antigüedad de mi moneda?",
    a: `<p>
          La columna <strong>Days</strong> en tu tin de exchange muestra hace cuánto adquiriste por última vez una moneda — lo que importa para determinar si una venta futura se gravaría como una ganancia de capital a corto o a largo plazo.
        </p>

        <p>
          Cuando una moneda fue <em>ganada o recibida</em> en lugar de comprada directamente, aparece un símbolo junto a la antigüedad (o en su lugar) para hacerte saber cómo ingresó:
        </p>

        <ul style="line-height: 2; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>⚡ Recompensa de staking</strong> — la moneda se ganó mediante staking, no se compró. La antigüedad que se muestra es la fecha de tu última compra real; el ingreso por staking no reinicia el reloj.</li>
          <li><strong>🪂 Airdrop</strong> — la moneda se recibió como un airdrop. La antigüedad refleja cuándo se recibió el airdrop.</li>
          <li><strong>🎓 Recompensa de aprendizaje</strong> — ganada a través de un programa de aprende y gana, como Coinbase Earn.</li>
          <li><strong>∞ Origen desconocido</strong> — no se encontró ningún registro de compra. La moneda probablemente se ganó, se regaló o se transfirió desde una fuente que el rastreador aún no ha visto.</li>
        </ul>

        <p>
          <strong>¿Por qué el staking no reinicia el reloj?</strong><br />
          El ingreso por staking llega como diminutos microdepósitos de manera regular. Si cada uno reiniciara tu temporizador del periodo de tenencia, una moneda que compraste hace años podría parecer tener solo unos días de antigüedad solo porque ganó una fracción de centavo de la noche a la mañana. Eso la descalificaría injustamente del tratamiento de ganancias de capital a largo plazo. El rastreador ignora intencionalmente el ingreso por staking al calcular el valor de Days para que se conserve la fecha original de tu compra.
        </p>

        <p>
          <strong>¿Ganar una moneda cambia mi situación fiscal?</strong><br />
          Sí — las monedas recibidas mediante staking, airdrops o programas de aprende y gana generalmente se tratan como <em>ingreso ordinario</em> al momento de la recepción (según su valor justo de mercado de ese día), no como una compra. Habla con tu contador sobre cómo reportarlas correctamente.
        </p>`,
  },
  {
    id: "faq-staked-coins",
    q: "¿Por qué mi tin de exchange muestra más monedas que mi saldo disponible?",
    a: `<p>
          La columna <strong>Coins</strong> en tu tin de exchange muestra tus tenencias <em>totales</em> — el saldo líquido más cualquier moneda que tengas bloqueada en staking. Tu exchange puede mostrar solo tu saldo "disponible", que excluye las monedas en staking.
        </p>

        <p>
          Por ejemplo: si tienes 0.11 ETH disponibles y 0.208 ETH en staking, el rastreador muestra 0.318 ETH porque todo es tuyo — solo está temporalmente bloqueado ganando recompensas.
        </p>

        <p>
          La línea <strong>🔒 Staked</strong> directamente debajo de la cantidad de monedas muestra la porción bloqueada por separado para que puedas ver exactamente cuánto es líquido frente a cuánto está en staking de un vistazo.
        </p>

        <p>
          <strong>¿Por qué importa esto para los impuestos?</strong><br />
          Las monedas en staking siguen siendo tu propiedad — solo que no puedes gastarlas hasta que termine el periodo de desbloqueo. Su cost basis y periodo de tenencia se mantienen desde cuando las compraste originalmente, así que el rastreador las mantiene en tu total en lugar de tratarlas como si ya no existieran.
        </p>`,
  },
  {
    id: "faq-account-identity",
    q: "¿Cómo está vinculada mi cuenta a mi dirección de correo electrónico?",
    a: `<p>
          Tu cuenta de Almstins tiene una única identidad verdadera: un ID permanente y único que nunca cambia. Tu dirección de correo electrónico es la llave que la desbloquea. No importa cómo inicies sesión — correo y contraseña, Google o GitHub — mientras el método de inicio de sesión pueda confirmar la misma dirección de correo, aterrizas en la misma cuenta cada vez.
        </p>

        <p>
          <strong>Cómo funciona paso a paso:</strong>
        </p>

        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>El primer inicio de sesión crea tu cuenta.</strong> En el momento en que inicias sesión por primera vez, el sistema crea un ID permanente vinculado a tu dirección de correo y aprovisiona una bóveda de datos privada (tu "tenant") solo para ti.
          </li>
          <li>
            <strong>Capa 1 — coincidencia de correo.</strong> Cada inicio de sesión posterior verifica si ese correo ya existe. Si te registraste con Google y luego intentas con GitHub, y ambos proveedores confirman el mismo correo, el sistema te reconoce y te lleva directo a tu bóveda existente. No se crea ninguna cuenta duplicada.
          </li>
          <li>
            <strong>Capa 2 — respaldo por ID del proveedor.</strong> En casos raros, un proveedor no devuelve ningún correo (por ejemplo, un usuario de GitHub con un correo privado antes de configurar los scopes adecuados). Cuando eso pasa, el sistema recurre a comparar el ID numérico de cuenta de tu proveedor contra nuestros registros. Si ya hemos visto ese ID de GitHub antes, te reunimos con tu cuenta automáticamente. Este es el respaldo — es seguro porque tu ID numérico de GitHub es único y solo tú puedes iniciar sesión con él.
          </li>
        </ol>

        <p>
          <strong>Qué significa esto en la práctica:</strong> puedes iniciar sesión desde un navegador nuevo, un dispositivo nuevo o un proveedor de OAuth nuevo y tus wallets, transacciones e historial fiscal estarán todos esperándote — porque tu dirección de correo es lo que une todo.
        </p>`,
  },
  {
    id: "faq-password-signin-failed",
    q: "Mi inicio de sesión con contraseña falló. ¿Qué hago?",
    a: `<p>
          El formulario de contraseña solo funciona con una cuenta creada con contraseña en la página de registro. Si sueles iniciar sesión con Google, GitHub o un enlace por email, puede que tu cuenta no tenga contraseña, y el formulario rechazará cualquiera que escribas. Inicia sesión como lo haces siempre.
        </p>

        <p>
          El mensaje es el mismo si el email no tiene cuenta, si la cuenta no tiene contraseña o si la contraseña es incorrecta. Es a propósito: así nadie puede averiguar cómo inicia sesión una dirección concreta.
        </p>

        <p>
          ¿Nuevo en Almstins y quieres usar una contraseña? <a href="/signup/es">Crea una cuenta</a> y abre el enlace de verificación que te enviamos por email antes de iniciar sesión.
        </p>`,
  },
  {
    id: "faq-research-page",
    q: "¿Qué es la página de Research?",
    a: `<p>
          La página de Research es una herramienta de investigación dedicada para entender todo tu historial de transacciones en cada exchange y wallet que tengas conectado. Piensa en ella como un centro de mando — puedes buscar, identificar y resolver dudas sobre de dónde vinieron tus monedas y a dónde fueron.
        </p>

        <p>
          <strong>La página tiene dos paneles:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Needs Attention (izquierda).</strong> Este panel muestra automáticamente las transacciones que están sin resolver — transferencias salientes sin ningún depósito coincidente en tu historial, y depósitos entrantes cuyo origen es desconocido. También muestra cualquier par de transferencias que el motor de coincidencia haya marcado para tu revisión. Nada aquí requiere que actúes de inmediato, pero trabajar a través de ello te da un panorama más limpio y completo de tus tenencias.
          </li>
          <li>
            <strong>Search Results (derecha).</strong> Un panel de búsqueda flexible te permite buscar transacciones por palabra clave, símbolo de moneda, rango de fechas o nota. También puedes hacer clic en cualquier fila del panel Needs Attention y el sistema rellena la búsqueda por ti — así investigar un depósito misterioso está a un clic de distancia.
          </li>
        </ul>

        <p>
          Los <strong>chips de símbolo</strong> corren a lo largo de la parte superior de la tarjeta de búsqueda. Hacer clic en una moneda carga al instante cada transacción de ese símbolo — una forma rápida de auditar un solo activo en todas tus fuentes a la vez.
        </p>

        <p>
          El botón <strong>Re-run Matching</strong> en la parte superior te permite activar el motor de coincidencia de transferencias manualmente en cualquier momento. Esto es útil después de importar nuevos archivos CSV para que cualquier transacción recién subida se compare de inmediato con tu historial existente.
        </p>

        <p>
          <strong>Búsqueda de direcciones.</strong> Pega cualquier dirección de blockchain en el campo de búsqueda y la página la identificará — mostrando si pertenece a uno de tus wallets rastreados, a un exchange conocido o a una dirección que tú mismo etiquetaste. Si aún no está en tu cuenta, puedes agregarla como un wallet rastreado y darle una etiqueta ahí mismo. También puedes marcar una dirección como perteneciente a un exchange específico, para que cada vez que aparezca en futuras transacciones se reconozca de inmediato en lugar de mostrarse como desconocida.
        </p>

        <p>
          La página de Research no cambia ninguno de tus datos de transacciones en bruto — solo muestra información y te permite etiquetar o confirmar relaciones entre los registros.
        </p>`,
  },
  {
    id: "faq-transfer-matching",
    q: "¿Cómo funciona la coincidencia de transferencias?",
    a: `<p>
          Cuando mueves monedas entre dos cuentas que te pertenecen — por ejemplo, retirando de Coinbase y depositando en Kraken — cada plataforma registra solo su mitad del movimiento. Tus importaciones de CSV mostrarán una transacción saliente en un lado y una transacción entrante en el otro, sin ningún enlace obvio entre ellas.
        </p>

        <p>
          El motor de coincidencia de transferencias encuentra automáticamente estos pares y los enlaza, para que tu portafolio no se cuente doble y tu historial cuente una historia coherente.
        </p>

        <p>
          <strong>Cómo califica una posible coincidencia:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Hash de transacción (100 pts) —</strong> si el retiro y el depósito comparten el mismo hash on-chain, es una coincidencia segura. No se necesitan más señales.</li>
          <li><strong>Dirección conocida (50 pts) —</strong> si la dirección de destino del retiro ya está registrada como perteneciente al exchange receptor, el motor otorga un crédito fuerte.</li>
          <li><strong>Coincidencia de monto (hasta 40 pts) —</strong> el monto recibido se compara con el monto enviado menos una comisión de red razonable. Los montos dentro del 1% entre sí obtienen el máximo. Los montos dentro del 2% aún obtienen crédito parcial.</li>
          <li><strong>Tiempo (hasta 30 pts) —</strong> el depósito debe llegar después del retiro. Los pares dentro de una hora obtienen el máximo; los pares dentro de 72 horas obtienen crédito parcial. Un depósito que llega antes del retiro se descalifica automáticamente.</li>
          <li><strong>Bono de monto exacto (10 pts) —</strong> se otorga cuando los montos enviado y recibido son idénticos hasta la moneda, común en transferencias en la misma red sin comisión.</li>
        </ul>

        <p>
          <strong>Qué pasa con el puntaje:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>90 pts o más —</strong> el par se empareja automática y silenciosamente. No se requiere acción.</li>
          <li><strong>60–89 pts —</strong> el par se empareja automáticamente pero se marca para que puedas revisarlo en la página de Research.</li>
          <li><strong>35–59 pts —</strong> el par aparece como una sugerencia en el panel Needs Attention. Puedes confirmarlo o rechazarlo con un clic.</li>
          <li><strong>Por debajo de 35 pts —</strong> el par no se registra. Ambas transacciones permanecen en el grupo de no resueltas.</li>
        </ul>

        <p>
          <strong>Tus datos en bruto nunca se modifican.</strong> Cada fila de CSV que subes se almacena exactamente como se importó y nunca cambia. Las coincidencias se almacenan por separado como anotaciones que enlazan dos IDs de transacción. Si rechazas una coincidencia o si el motor cometió un error, puedes descartarla y los registros originales quedan intactos.
        </p>

        <p>
          <strong>Las etiquetas de dirección se construyen automáticamente.</strong> Cuando se hace una coincidencia de confianza media o superior, el motor registra la conexión entre las dos cuentas. Las futuras importaciones de esas mismas fuentes se benefician de inmediato — la dirección ya es conocida, así que las coincidencias obtienen mayor puntaje y se resuelven más rápido.
        </p>

        <p>
          El motor se ejecuta automáticamente cada vez que importas un nuevo CSV, y también puedes activarlo manualmente desde la página de Research usando el botón Re-run Matching.
        </p>`,
  },
  {
    id: "faq-cost-basis-history",
    q: "¿Por qué el cost basis solo llega un año hacia atrás?",
    a: `<p>
          Para mostrarte cuánto valía una transacción en dólares estadounidenses el día en que ocurrió, Almstins busca el precio histórico de ese activo en CoinGecko — una de las fuentes de datos de precios más confiables de la industria. Esa búsqueda es lo que llena las cifras en dólares que ves junto a tus transacciones.
        </p>

        <p>
          <strong>El nivel gratuito tiene un límite de 365 días.</strong> El API público de CoinGecko solo permite consultas de precios históricos de hasta un año atrás. Pide un precio de hace dos años en el plan gratuito y la solicitud se rechaza. Esta es una restricción deliberada — CoinGecko cobra por un acceso más profundo porque mantener años de datos de precios limpios y con marca de tiempo en miles de activos es genuinamente costoso.
        </p>

        <p>
          <strong>Qué significa esto en la práctica:</strong> si importaste transacciones de 2021 o 2022, Almstins aún puede rastrear los montos y movimientos correctamente — solo que puede no ser capaz de adjuntar un valor histórico en dólares a esas filas más antiguas automáticamente. Cualquier exchange que haya incluido un valor en USD en su exportación de CSV (Crypto.com y Coinbase ambos lo hacen) ya tendrá la cifra correcta almacenada sin importar la antigüedad.
        </p>

        <p>
          <strong>Cómo desbloquear el historial completo:</strong> actualizar a una API key de CoinGecko Pro elimina la restricción de 365 días por completo y permite que Almstins ponga precio a cada transacción hasta el inicio del historial de operaciones de cada activo. Si manejas un portafolio grande con actividad significativa anterior a 2024, este es el camino recomendado. Contacta al administrador de tu cuenta o agrega <code>COINGECKO_API_KEY</code> a tu entorno para habilitarlo.
        </p>

        <p>
          <strong>¿Qué hay de la lista Needs Attention?</strong> Para los depósitos que son más antiguos que 2024 y que vinieron de exchanges que desde entonces han abandonado el mercado de EE. UU. — como Binance.US o Bittrex — puede que no haya ninguna transacción de contraparte coincidente disponible. Para esos casos, Almstins te permite etiquetar la transacción manualmente para explicar su origen. Una vez etiquetada, se elimina de la lista Needs Attention automáticamente. El límite de 2024 es intencional: cubre el periodo en que ocurrió la mayoría de las salidas de exchanges impulsadas por la regulación, mientras mantiene visibles los depósitos recientes sin explicar para que nada pase desapercibido.
        </p>`,
  },
  {
    id: "faq-annotate",
    q: "¿Cómo etiqueto una disposición — regalo, venta o moneda perdida?",
    a: `<p>
          No toda transacción saliente es una venta. La cripto puede salir de tu wallet como un regalo, una donación caritativa, un intercambio o una pérdida — y cada uno de esos se trata de manera diferente para fines fiscales. Almstins te permite etiquetar cualquier transacción con su tipo de disposición para que tus registros sean precisos y tu preparador de impuestos tenga todo lo que necesita.
        </p>

        <p><strong>Cómo anotar una transacción:</strong></p>
        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Ve a la página de <strong>Research</strong>.</li>
          <li>Encuentra la transacción en el panel <strong>Needs Attention</strong> o búscala en el panel derecho.</li>
          <li>Haz clic en el botón <strong>📝 Add note</strong> al final de la tarjeta de la transacción.</li>
          <li>Elige un tipo de disposición del menú desplegable y, opcionalmente, agrega una nota de texto libre.</li>
          <li>Haz clic en <strong>Save</strong>.</li>
        </ol>

        <p>La nota y la categoría se escriben directamente sobre el registro de la transacción, así que la siguen a todas partes donde aparezca — Bookkeeping, Research y cualquier exportación futura.</p>

        <p><strong>Tipos de disposición disponibles:</strong></p>
        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Sell</strong> — una venta directa por fiat o stablecoin. Aplica ganancia o pérdida de capital.</li>
          <li><strong>Trade (crypto → crypto)</strong> — intercambiar una criptomoneda por otra. También es una disposición gravable en EE. UU. — la ganancia o pérdida se calcula al momento del intercambio.</li>
          <li><strong>Gift out</strong> — cripto enviada a otra persona como regalo. No es un evento gravable para el remitente al momento del regalo, pero el destinatario hereda tu cost basis. Los regalos por encima del límite de exclusión anual ($18,000 en 2024) pueden requerir una declaración de impuesto sobre donaciones.</li>
          <li><strong>Gift in</strong> — cripto recibida como regalo. No es ingreso gravable. Tu cost basis es el cost basis original del donante.</li>
          <li><strong>Lost / stolen</strong> — monedas que son permanentemente inaccesibles. Que esto sea deducible como pérdida depende de tu jurisdicción y de cuándo ocurrió. Consulta a un profesional de impuestos.</li>
          <li><strong>Donation</strong> — cripto enviada a una organización benéfica registrada. Si se tuvo por más de un año, puedes deducir el valor justo de mercado al momento de la donación sin reconocer una ganancia de capital. Si se tuvo por menos de un año, la deducción se limita a tu cost basis.</li>
          <li><strong>Other / explained</strong> — para cualquier cosa que no encaje en las categorías anteriores. Usa la nota de texto libre para describirlo.</li>
        </ul>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>⚠️ Esto no es asesoría fiscal.</strong> Almstins te ayuda a organizar y etiquetar tu historial de transacciones — no presenta declaraciones ni proporciona orientación legal o fiscal. El tratamiento fiscal de las cripto varía según la jurisdicción y las circunstancias individuales. Siempre consulta a un profesional de impuestos calificado antes de tomar decisiones con base en estos datos.
        </p>`,
  },
  {
    id: "faq-custodial-address",
    q: "Si un exchange envía cripto desde una dirección, ¿esa dirección me pertenece?",
    a: `<p>
          No necesariamente. Cuando un exchange como Venmo, Coinbase o Kraken te envía cripto, la transacción se origina desde <em>su</em> wallet — no el tuyo. Los exchanges juntan los fondos de miles de usuarios en hot wallets compartidos. La dirección en el campo "From" pertenece a la infraestructura del exchange, no a tu cuenta personal.
        </p>

        <p>
          Hay dos formas fundamentalmente diferentes de tener cripto:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Custodial (cuentas de exchange)</strong> — el exchange tiene tus private keys. Tienes un saldo en su sistema y ellos mueven los fondos en tu nombre. Las direcciones on-chain les pertenecen a ellos. Venmo, Coinbase, Kraken y Gemini funcionan todos de esta manera.</li>
          <li><strong>Self-custody (tu propio wallet)</strong> — tú tienes las private keys. La dirección es tuya y solo tuya. Nadie más puede enviar desde ella. MetaMask, los hardware wallets (Ledger, Trezor) y herramientas similares funcionan de esta manera.</li>
        </ul>

        <p>
          Esto importa al usar la búsqueda de direcciones de la página de Research. Si pegas una dirección de una transacción de exchange, verás la actividad de <em>ese exchange</em> — todas las transferencias dentro y fuera de su grupo compartido — no solo tu historial personal. Para rastrear tus propios fondos con precisión, usa las direcciones de los wallets que controlas personalmente.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Tip:</strong> Si recibiste cripto a través de Venmo y luego la vendiste, tu transacción se registra en el ledger interno de Venmo. La dirección on-chain es solo su backend — rastrearla no mostrará tu saldo personal.
        </p>`,
  },
  {
    id: "faq-address-labels",
    q: "¿Cómo funciona el Address Book?",
    a: `<p>
          Cuando el dinero se mueve en una blockchain, se mueve entre direcciones — largas cadenas de letras y números como <code style="font-size: 0.82em; background: rgba(255,255,255,0.08); padding: 0.1rem 0.35rem; border-radius: 4px;">0x794a61…</code>. Por sí solas, esas direcciones no significan nada. El Address Book es cómo las conviertes en nombres como <strong>"Aave V3 Pool · Ethereum"</strong> o <strong>"Crypto.com Deposit"</strong> — para que en todas partes donde aparezca una dirección en tu historial, veas un nombre en su lugar.
        </p>

        <p>
          El Address Book es la página <strong>Direcciones</strong>. Reúne tus propias billeteras y a todos con quienes tratas: personas, exchanges, aplicaciones y bridges. Ponerle nombre allí a una dirección no la añade a tu Bóveda.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Cómo está ordenada la página</h2>

        <p>
          Aparecen todas las direcciones de tu historial, con las que más usas primero en cada sección. Desde arriba:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Tus billeteras:</strong> tus propias billeteras, cada una con su nombre, su dirección corta, cuándo se usó por última vez y tres botones: <strong>Copiar</strong>, <strong>QR</strong> y <strong>Detalles</strong>. En el teléfono aparecen primero, así que puedes copiar una dirección o mostrar su código QR enseguida. <strong>Añadir una billetera</strong> está arriba; pega ahí la dirección o pulsa el botón de la cámara para escanear su código QR.</li>
          <li><strong>Exchanges y cuentas importadas:</strong> junto a tus billeteras en la computadora, debajo de ellas en el teléfono. Las direcciones que pertenecen a un exchange aparecen bajo su nombre con un borde rojo, porque lo que envíes allí queda en manos del exchange. Una dirección que solo te pagó dice <em>Nunca envíes aquí</em>. Los exchanges cambian las direcciones de depósito, así que pide la actual al exchange antes de enviar. Cada exchange muestra la dirección usada más recientemente; el botón <em>Mostrar más</em> abre las demás, con las que Almstins te pide confirmar.</li>
          <li><strong>Personas y billeteras con nombre:</strong> todas las demás a las que pusiste nombre, con Copiar y QR. Cada tarjeta muestra cuántas transferencias tienes con la dirección y con qué billeteras tuyas y direcciones con nombre se relaciona.</li>
          <li><strong>Sin nombre todavía</strong> (cerrada hasta que la abras): direcciones a las que enviaste o que te pagaron y que nunca guardaste. Pulsa <strong>Ponerle nombre</strong> en las que conozcas y pasan a la sección de las que tienen nombre.</li>
          <li><strong>Aplicaciones y contratos</strong> (cerrada hasta que la abras): no son para enviarles monedas directamente. Usa la propia aplicación.</li>
          <li><strong>Zona de peligro:</strong> siempre al final de la página, con un borde rojo. Direcciones hechas para parecerse a las que guardaste o a las que enviaste dinero, las que pusiste en cuarentena y las que marcaste No enviar. Una imitación se muestra completa, con los caracteres que copió de la dirección verdadera en rojo. Aquí nada tiene Copiar ni código QR.</li>
        </ul>

        <p>
          <strong>Detalles</strong>, o un clic en el nombre de una billetera, abre todo lo que hay sobre ella: de quién es la cuenta, cualquier aviso de seguridad, hasta dónde se leyó su historial, sus aprobaciones o sus otras direcciones, su cuarentena y los botones para cambiarle el nombre o eliminarla. Una billetera con un aviso rojo de seguridad solo tiene el botón Detalles, para que leas el aviso antes de copiar la dirección.
        </p>

        <p>
          Para cualquier otra dirección, haz clic en su nombre, en la dirección o en <strong>QR</strong> para abrir su ventana. El código QR, la dirección completa y <strong>Copiar</strong> están arriba; debajo puedes cambiar su nombre y sus notas, marcarla No enviar, ponerla en cuarentena o eliminarla. Las direcciones que pertenecen a un exchange, las aplicaciones y los contratos, y todo lo que está en la Zona de peligro no tienen código QR.
        </p>

        <p>
          Las direcciones de otras páginas también llevan aquí. Haz clic en una en tus Transacciones, en el detalle de una transacción en la página de contabilidad (Bookkeeping) o al buscar una dirección en Research, y se abre su ventana, donde puedes ponerle nombre. En Bookkeeping, la flecha pequeña junto a una dirección sigue llevando al explorador de bloques. Una dirección de la Zona de peligro se abre allí, con el aviso y sin código QR.
        </p>

        <p>
          Almstins encuentra la dirección de un exchange cuando tu billetera y el archivo del exchange incluyen la misma transacción. Cuando solo coinciden la moneda, la cantidad y la hora, pregunta <em>¿Es esta tu dirección de Coinbase?</em> y no guarda nada hasta que digas que sí. Todo sale de tus propios registros. Almstins nunca averigua quién está detrás de una dirección; los nombres son los que tú pones. Si tu historial tiene más de 20.000 filas, las direcciones guardadas aparecen sin fechas, cantidades ni conexiones, y la página lo dice.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Sincronizar direcciones ahora</h2>

        <p>
          El botón de la parte superior de la página lee enseguida las transacciones nuevas de tus billeteras, sin esperar a la actualización diaria, y después vuelve a cargar la página con el resultado. Puede tardar hasta un minuto.
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Todo al día. No hay imitaciones nuevas:</strong> se leyeron todas las billeteras, y nada en el historial se parece a una dirección que guardaste o a la que enviaste dinero, aparte de las imitaciones que la página ya te mostraba.</li>
          <li><strong>Se encontró 1 imitación nueva:</strong> el enlace de al lado te lleva a la Zona de peligro, donde la dirección aparece completa.</li>
          <li><strong>Cualquier otra cosa:</strong> dice qué falta, como una billetera que no se pudo leer, una que no dio tiempo a terminar o una red que no lee. Pulsa el botón otra vez para seguir con las billeteras sin terminar.</li>
        </ul>

        <p>
          Solo puede encontrar lo que ya está en tu historial: una imitación que llega después de pulsarlo aparece en la siguiente actualización. No lee billeteras de Sui ni de Rootstock, ni las transacciones en Arbitrum. Si tu historial tiene más de 20.000 filas, no puede buscar imitaciones, y lo dice.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Cómo recibe nombre una dirección</h2>

        <p>Hay cuatro formas en que una dirección termina etiquetada:</p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Contratos pre-cargados</strong> — direcciones de protocolos DeFi bien conocidos (Aave V3 en Ethereum, Polygon y Avalanche) vienen pre-etiquetadas. No necesitas agregarlas tú mismo.</li>
          <li><strong>Desde tu historial</strong> — pulsa <strong>Ponerle nombre</strong> en una dirección de <em>Sin nombre todavía</em>.</li>
          <li><strong>Entrada manual</strong> — pulsa <strong>Añadir una dirección</strong>, escribe o pega una dirección, dale un nombre, elige una categoría (Exchange, DeFi Protocol, Personal Wallet, Bridge, etc.) y opcionalmente una cadena. Presiona Save.</li>
          <li><strong>📷 Scan Screenshot</strong> — algunos exchanges (como Crypto.com) no te dejan copiar las direcciones de wallet. Toma una captura de pantalla de la dirección en tu teléfono o computadora, súbela con el botón Scan Screenshot, y Claude Vision lee la dirección de la imagen y rellena el formulario por ti automáticamente.</li>
        </ul>

        <p>Almstins también puede etiquetar una dirección automáticamente cuando coincide con una transferencia entre tus propias cuentas.</p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Cómo se conecta con las transacciones misteriosas</h2>

        <p>
          Cada transacción en tu historial tiene una <strong>dirección de origen</strong> y una <strong>dirección de destino</strong>. Cuando una de esas direcciones está en tu Address Book, Almstins muestra el nombre en lugar del hex en bruto — en el cajón de la transacción, en el panel Needs Attention y en cualquier lugar donde aparezcan direcciones en tu historial.
        </p>

        <p>
          Esto es especialmente útil para los elementos de <strong>Needs Attention</strong> — transacciones que no se pudieron clasificar automáticamente. Si la dirección de la contraparte está etiquetada como "Aave V3 Pool · Polygon", sabes de inmediato que esto fue un depósito o retiro de DeFi en lugar de una transferencia desconocida misteriosa. Ese contexto te ayuda a decidir la clasificación correcta rápidamente.
        </p>

        <p style="background: rgba(167,139,250,0.08); border: 1px solid rgba(167,139,250,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 0.5rem;">
          <strong>Tip:</strong> Cuantas más direcciones etiquetes, menos transacciones misteriosas tendrás. Empieza con las direcciones de depósito de tus exchanges — esas son la fuente más común de transferencias sin resolver.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Avisos de posible envenenamiento de direcciones</h2>

        <p>
          El envenenamiento de direcciones es un truco: alguien te envía una cantidad mínima desde una dirección que empieza y termina como una que usas de verdad, con la esperanza de que la copies de tu historial la próxima vez. En el panel de la transacción y en la página de Transacciones, Almstins marca dos patrones:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Ámbar:</strong> una dirección que solo te ha enviado cantidades mínimas (menos de 1 $, una transferencia de valor cero, un token de spam o un token sin precio) y a la que nunca has pagado. Un pago solo cuenta cuando la moneda es la auténtica o cuando tu propia billetera envió la transacción: cualquiera puede crear un token llamado «USDC» y hacer que escriba en tu historial un pago tuyo, y esa línea no quita el aviso. No cuentan los contratos de tokens conocidos ni los protocolos que Almstins etiqueta (como el pool de Aave), porque los airdrops de estafa los falsifican como remitente.</li>
          <li><strong>Rojo:</strong> una dirección cuyos primeros 4 y últimos 4 caracteres coinciden con una dirección que guardaste en tu Address Book, o con una a la que has enviado dinero, pero que es una dirección distinta. Si además solo te ha enviado cantidades mínimas, el panel no ofrece añadirla a tu Address Book.</li>
        </ul>

        <p>
          Cuando guardas una dirección nueva que empieza y termina como una que ya está en tu Address Book, Almstins pregunta primero <em>¿Querías decir …?</em> y muestra las dos direcciones una encima de otra, con los caracteres distintos resaltados. Puedes guardarla igualmente.
        </p>

        <p>
          En Almstins Agentics, cuando un agente pregunta por una dirección que no está en su lista pero se parece a una de las listas de tus agentes, la respuesta es flagged y recibes un correo.
        </p>

        <p>
          Con la sesión iniciada, el comprobador gratuito también avisa si la dirección que compruebas se parece a una de tu Address Book. La comparación se hace en tu navegador; la comprobación sigue enviando solo la dirección, nunca quién eres.
        </p>

        <p>
          Las direcciones marcadas también se guardan aparte de tu Address Book, en <strong>Cuarentena</strong>. La ventana <strong>Detalles</strong> de cada billetera, en la página Direcciones, tiene un botón discreto de <strong>Cuarentena</strong>: queda gris cuando no hay nada, y muestra un número en rojo solo cuando una dirección se parece a una que guardaste o a la que enviaste dinero. Abre la lista de esa billetera, las imitaciones primero y con los caracteres que copiaron en rojo, con el motivo y la fecha en que apareció cada dirección, y un enlace a la lista de todas tus billeteras. Para devolver una a tu Address Book, usa <strong>Devolver al Address Book</strong>: se te preguntará si estás seguro, verás las diferencias y tendrás que ponerle un nombre, y la entrada queda marcada como salida de cuarentena. También puedes poner tú una dirección en cuarentena con <strong>A cuarentena</strong>, en su ventana del Address Book, en la página de Transacciones o en los detalles de una transacción en la página de Bookkeeping. Una ventana pequeña te pregunta por qué: elige un motivo, añade una nota o sáltate ambas cosas. Tu respuesta se queda en tu cuenta. Esas direcciones llevan ☠ allí donde aparezcan en tu historial, y Cuarentena muestra tu motivo, tu nota, la fecha y el nombre que la dirección tenía en tu Address Book. Si devuelves una, ese nombre ya aparece escrito, y sus notas y la marca <em>No enviar</em>, si la tenía, vuelven con ella. Tus propias billeteras no se pueden poner en cuarentena. En la página de Bookkeeping, «Requiere atención» aparta lo que envió nada, o menos de 1 $, a una dirección en cuarentena, tras una línea <em>Mostrar</em> donde cada elemento sigue marcado; un pago real a una dirección en cuarentena siempre aparece en la lista.
        </p>

        <p>
          Cuando aparece una imitación nueva en el historial de una billetera, recibes un correo. Dice a cuál de tus contactos imita la dirección, en qué billetera y cuándo llegó, y dice primero si le enviaste dinero. La dirección nunca está en el correo, para que nadie la copie de ahí; la ves en la Zona de peligro. Las billeteras se leen una vez al día más o menos, así que puede tardar eso; <strong>Sincronizar direcciones ahora</strong>, en la página Direcciones, busca enseguida. Cada imitación recibe un solo correo, y las que ya están en el historial cuando añades una billetera no reciben ninguno. Puedes desactivar estos correos en la <a href="/dashboard/alerts">página Alertas</a>. Cada cambio de ese interruptor aparece allí con el inicio de sesión que lo hizo, y se te envía por correo. En Almstins Agentics el correo tiene su propio interruptor, junto a los correos de informes.
        </p>

        <p>
          Son avisos, no veredictos: un airdrop normal puede verse igual, y nada se oculta, se bloquea ni se borra. Se comparan con las direcciones que guardaste tú mismo y con aquellas a las que de verdad enviaste dinero, y una dirección que guardaste nunca se marca. El hábito más seguro es copiar una dirección de tu Address Book, no de tu historial.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Marcar una dirección como No enviar</h2>

        <p>
          Si una dirección nunca debe recibir tu dinero, como la billetera de pagos de un exchange que te envió monedas pero no es tu cuenta, marca <strong>No enviar aquí</strong> al guardarla, o ábrela y pulsa <strong>Marcar no enviar</strong>. Pasa a la Zona de peligro con una etiqueta No enviar, su ventana se abre con un aviso rojo y sin código QR, y con la sesión iniciada el Verificador de billeteras y sitios muestra un recordatorio rojo si compruebas esa misma dirección. La categoría se mantiene como la pusiste, así que un exchange sigue siendo un exchange. <strong>Quitar marca</strong> la elimina.
        </p>

        <p>
          La marca es solo un recordatorio para ti. Almstins nunca envía dinero, así que no puede detener un envío desde tu billetera o exchange: revisa la dirección allí antes de enviar.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Tus etiquetas son privadas</h2>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Una etiqueta que guardas se queda solo en tu cuenta. Otros usuarios nunca la ven, y nunca se combina con las etiquetas de nadie más.</li>
          <li>Los nombres que Almstins muestra para contratos y exchanges conocidos vienen de su propia lista, no de las etiquetas de otros usuarios.</li>
        </ul>`,
  },
  {
    id: "faq-find-my-addresses",
    q: "Mi billetera de Bitcoin usa muchas direcciones. ¿Cómo encuentro el resto?",
    a: `<p>
          La mayoría de las billeteras de Bitcoin y Litecoin (Exodus, billeteras de hardware, casi todas las de teléfono) crean una dirección nueva para cada recepción y para el cambio de cada pago. Si agregaste solo la dirección que compartiste primero, Almstins ve esa dirección sola: el cambio de un pago se lee como dinero que salió, y cuando una dirección de cambio gasta después, eso se lee como dinero de la nada. De ahí suelen venir un ingreso huérfano en Needs Attention o una tenencia sin historial de adquisición en el Dataset Health Check.
        </p>

        <p>
          <strong>Encontrarlas:</strong> en la página Direcciones, abre los <strong>Detalles</strong> de una billetera. Cada una de Bitcoin o Litecoin tiene una sección <strong>Otras direcciones</strong>. Pulsa <strong>Buscar mis otras direcciones</strong>. Almstins lee del explorador público, por dirección y sin conectar la billetera, las transacciones que esa billetera firmó, y aplica dos reglas:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Gastadas juntas (segura)</strong>: cuando tu billetera fue una entrada de una transacción, las mismas claves firmaron todas las entradas, así que las otras direcciones de entrada también son tuyas. Un CoinJoin, que mezcla desconocidos a propósito, se omite.</li>
          <li><strong>Parece cambio (probable)</strong>: una salida de un pago tuyo que va a una dirección nueva del mismo tipo que tus entradas, y que no es el monto redondo, probablemente es tu cambio.</li>
        </ul>

        <p>
          Cada dirección encontrada se lee de la misma forma, hasta cuatro pasos, 60 direcciones y 150 llamadas al explorador por búsqueda; un historial largo puede necesitar Seguir buscando. La lista muestra cada dirección con la regla y la transacción que la encontró, para que la revises en un explorador. <strong>No se agrega nada hasta que pulses Agregar como mi billetera.</strong> Una dirección agregada se convierte en un tin del Vault, con su propio historial, y el emparejamiento de transferencias y Needs Attention la recogen. No es mía evita que una sugerencia vuelva.
        </p>

        <p>
          <strong>El límite de tins se mantiene.</strong> Buscar es gratis en todos los planes. Agregar pasa por el mismo límite que la caja Add Asset del Vault: en el límite de tu plan la dirección no se agrega, una ventana lo dice, y el Vault conserva un recordatorio hasta que la agregues tras actualizar, la descartes o cierres el recordatorio.
        </p>

        <p>
          <strong>Qué no puede encontrar:</strong> una dirección de recepción que nunca gastó ni recibió cambio. Agrégalas a mano. Una dirección etiquetada como exchange detiene la búsqueda. La búsqueda solo lee transacciones que tus propias billeteras firmaron, y solo te lo dice a ti.
        </p>`,
  },
  {
    id: "faq-recognized-tokens",
    q: "¿Qué tokens reciben precio y se reconocen automáticamente?",
    a: `<p>
          Almstins mantiene una lista de tokens conocidos y verificados. Los tokens en esta lista obtienen un precio en vivo, aparecen correctamente en tus páginas de Vault y Bookkeeping, y nunca se marcan como posible spam — sin importar en qué wallet aparezcan.
        </p>

        <p><strong>Tokens reconocidos actualmente:</strong></p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem; columns: 2;">
          <li><strong>BTC</strong> — Bitcoin</li>
          <li><strong>ETH</strong> — Ethereum</li>
          <li><strong>WETH</strong> — Wrapped Ether</li>
          <li><strong>WBTC</strong> — Wrapped Bitcoin</li>
          <li><strong>USDC</strong> — USD Coin</li>
          <li><strong>USDT</strong> — Tether</li>
          <li><strong>SOL</strong> — Solana</li>
          <li><strong>BNB</strong> — BNB</li>
          <li><strong>XRP</strong> — XRP</li>
          <li><strong>ADA</strong> — Cardano</li>
          <li><strong>LINK</strong> — Chainlink</li>
          <li><strong>XLM</strong> — Stellar</li>
          <li><strong>ZEC</strong> — Zcash</li>
          <li><strong>SUI</strong> — Sui</li>
          <li><strong>AVAX</strong> — Avalanche</li>
          <li><strong>WAVAX</strong> — Wrapped AVAX</li>
          <li><strong>SAVAX</strong> — Staked AVAX</li>
          <li><strong>POL / MATIC</strong> — Polygon</li>
          <li><strong>AAVE</strong> — Aave</li>
          <li><strong>ARB</strong> — Arbitrum</li>
          <li><strong>STETH</strong> — Lido Staked ETH</li>
          <li><strong>WSTETH</strong> — Wrapped stETH</li>
          <li><strong>QUICK</strong> — QuickSwap</li>
        </ul>

        <p>
          Las variantes wrapped y bridged (WETH, WBTC, WAVAX, etc.) se mapean automáticamente a su activo subyacente para el precio — así que tus tokens wrapped muestran el valor de mercado correcto sin ninguna configuración manual.
        </p>

        <p style="background: rgba(167,139,250,0.08); border: 1px solid rgba(167,139,250,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 0.5rem;">
          <strong>¿No ves tu token?</strong> Cualquier token que no esté en esta lista aparecerá sin precio en tu Vault. Esto es intencional — los contratos no verificados son un vector común de airdrops de spam. Si tienes un token legítimo que falta, usa la opción <em>Flag for Support</em> y se revisará para agregarlo.
        </p>`,
  },
  {
    id: "faq-wallet-total-aave",
    q: "¿Por qué mi app de wallet muestra un total distinto al de la bóveda?",
    a: `<p>
          Muchas veces es dinero en Aave. Cuando depositas una moneda en Aave, tu wallet recibe un token que representa ese depósito, y muchas apps de wallet lo cuentan como si fuera la moneda. Si además pediste un préstamo contra ese depósito, es posible que la app no reste la deuda, así que su total parece mayor que lo que te quedaría después de pagarla.
        </p>

        <p>
          La bóveda separa las dos cosas. El tin de la wallet cuenta las monedas que la dirección tiene directamente. El tin de al lado muestra tus depósitos en Aave, tu préstamo y tu health factor. Si la wallet tiene dinero en Aave, una línea encima de los dos hace la suma: las monedas de la wallet, más los depósitos en Aave, menos el préstamo.
        </p>

        <p>
          Si algún importe de Aave no tiene precio, la línea avisa de que el total está incompleto. Ese total es de una sola wallet; el mosaico Portafolio las suma todas.
        </p>`,
  },
  {
    id: "faq-health-alerts",
    q: "¿Cómo funcionan las alertas de health factor de Aave?",
    a: `<p>
          Si tienes un préstamo activo de Aave, tu <strong>health factor</strong> es el número más importante que debes vigilar. Mide qué tan seguramente tu colateral cubre tu deuda. Cuando cae demasiado cerca de 1.0, Aave puede liquidar tu colateral para pagar el préstamo — lo que usualmente sucede a un mal precio para ti.
        </p>

        <p>
          Almstins revisa tu health factor cada 15 minutos, cada minuto cuando está a 0,2 o menos del umbral que tú estableces, y cada 30 minutos mientras está en 2,0 o más. Te envía un correo cuando cruza ese umbral, como máximo uno cada 4 horas por billetera. Tú eliges:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Dirección</strong> — alerta cuando el health factor cae <em>por debajo</em> de tu umbral (lo más común) o sube <em>por encima</em> de él.</li>
          <li><strong>Umbral</strong> — el número que activa la alerta. Un valor de 1.5 es un nivel razonable de advertencia temprana; mucha gente establece una segunda alerta en 1.2 como advertencia final.</li>
        </ul>

        <p>
          Para establecer una alerta, abre cualquier posición DeFi de Aave en tu página de Vault y haz clic en la píldora <strong>🔔 Set Alert</strong> junto a tu health factor. Una vez activa, la píldora se pone amarilla y muestra tu configuración actual — por ejemplo, <strong>🔔 HF &lt; 1.5</strong>.
        </p>

        <p>
          Las alertas se envían a tu <strong>correo de alertas</strong>, que puede ser diferente del correo de login de tu cuenta. Puedes establecerlo o cambiarlo en el menú <strong>Account</strong> en la parte superior de cualquier página. Si no se ha establecido un correo de alertas, la píldora te pedirá que agregues uno antes de que la alerta pueda activarse.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Límite de frecuencia:</strong> Para evitar saturar la bandeja de entrada, las alertas se envían como máximo una vez cada 4 horas por wallet, incluso si tu health factor permanece por debajo del umbral todo el tiempo. Una vez que la situación se resuelve y el health factor se recupera, el reloj se reinicia.
        </p>`,
  },
  {
    id: "faq-reconciliation-delta",
    q: "¿Por qué mi reconciliación mensual muestra un delta incluso cuando nada salió mal?",
    a: `<p>
          La chequera mensual trabaja en <strong>montos en dólares</strong> — el saldo inicial, las entradas, las salidas y el saldo final están todos en USD. Eso significa que incluso un mes perfectamente limpio con cero transacciones faltantes mostrará un delta, porque el valor en dólares de tus monedas cambia con el mercado cada día.
        </p>

        <p>
          <strong>Ejemplo:</strong> Abres enero con $10,000 en Bitcoin. No compras nada, no vendes nada y no mueves nada. Pero Bitcoin sube 20% durante el mes. Tu saldo final es $12,000. La fórmula de la chequera dice:
        </p>

        <blockquote style="background: rgba(255,255,255,0.05); border-left: 3px solid #e8a020; padding: 0.75rem 1rem; margin: 0.75rem 0; border-radius: 0 8px 8px 0;">
          Cierre esperado = $10,000 + $0 − $0 = $10,000<br />
          Cierre real = $12,000<br />
          Delta = +$2,000
        </blockquote>

        <p>
          Ese delta de $2,000 no es un problema. Es apreciación no realizada — exactamente lo que quieres ver. La chequera basada en dólares no puede distinguir entre "las monedas aparecieron de la nada" y "las monedas que ya tenías se volvieron más valiosas".
        </p>

        <p>
          <strong>La forma correcta de verificar si faltan datos es contar monedas, no dólares.</strong>
        </p>

        <p>
          Si tenías 0.10 BTC al inicio del mes, no compraste nada, no vendiste nada y sigues teniendo 0.10 BTC al final — los libros cuadran perfectamente sin importar el precio. Una reconciliación por cantidad de monedas es inmune a los movimientos del mercado porque el precio no afecta cuántas monedas posees.
        </p>

        <p>
          <strong>Cómo usar esto en la práctica:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Un <strong>delta en dólares</strong> en un mes tranquilo es casi siempre apreciación o depreciación de precio. Normal.</li>
          <li>Una <strong>discrepancia en el conteo de monedas</strong> — donde tu cantidad esperada y tu cantidad real no coinciden — siempre significa que algo falta: una transacción no se importó, una transferencia perdió un lado, o un exchange aún no está conectado.</li>
          <li>La <strong>vista de Reconciliation</strong> en la página de Bookkeeping trabaja en cantidades de monedas exactamente por esta razón. Úsala para encontrar huecos en los datos. Usa la chequera mensual para ver las tendencias de flujo de efectivo a lo largo del tiempo.</li>
          <li>Si tu delta en dólares es grande y <em>negativo</em> en un mes en que los precios estuvieron estables o al alza, eso vale la pena investigar — sugiere que salieron monedas de tu portafolio sin un registro de transacción coincidente.</li>
        </ul>

        <p>
          La chequera mensual también rastrea por separado las <strong>mitades de transferencias sin coincidencia</strong> — transacciones clasificadas como transferencias que no tienen contraparte coincidente en tus datos. Esas se marcan con una advertencia y se desglosan por activo para que puedas rastrear exactamente qué transacción desapareció.
        </p>`,
  },
  {
    id: "faq-wallet-error",
    q: "Un tin de wallet muestra un error y un ref code — ¿qué significa eso?",
    a: `<p>
          La app no pudo recuperar los datos de saldo de este wallet — usualmente un problema temporal de red o de servicio. No podemos confirmar tu saldo actual hasta que se restablezca la conexión. Usa Try again, o revisa un block explorer directamente para una confirmación en tiempo real.
        </p>

        <p>
          <strong>Qué es el ref code:</strong><br />
          El código corto que ves (por ejemplo <code style="font-size: 0.85em; background: rgba(255,255,255,0.08); padding: 0.1rem 0.4rem; border-radius: 4px;">FA5B-1K2M9</code>) es un ID de incidente único generado en el momento en que ocurrió el error. Codifica qué wallet falló y cuándo, de modo que si contactas a soporte, podemos encontrar la falla exacta en los logs sin necesidad de hacerte una docena de preguntas.
        </p>

        <p>
          <strong>Qué hacer primero — intenta de nuevo:</strong><br />
          Haz clic en el botón <strong>Try again</strong> directamente en el tin. La mayoría de los errores son transitorios (el API ascendente estuvo brevemente inaccesible) y se resuelven en el siguiente intento. Si el saldo carga correctamente, ya está.
        </p>

        <p>
          <strong>Si el error sigue volviendo:</strong><br />
          Ya se ha enviado una alerta automáticamente — no necesitas reportarlo manualmente. Si quieres dar seguimiento, escribe a <a href="mailto:hello@almstins.com">hello@almstins.com</a> e incluye el ref code. Ese código es la forma más rápida de rastrear exactamente qué falló.
        </p>

        <p style="background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Nota:</strong> El ref code es de seleccionar con un clic — tócalo o haz clic en él una vez para resaltar todo el código, luego cópialo antes de contactarnos.
        </p>`,
  },
  {
    id: "faq-standing-approvals",
    q: "¿Qué son las aprobaciones vigentes y cómo las reviso?",
    a: `<p>
          Una aprobación es un permiso que le diste a un contrato para mover tus tokens o NFTs, normalmente la primera vez que usaste un sitio: un swap, una venta en un marketplace, una app de préstamos. La mayoría de las aprobaciones no tienen fecha de fin. Siguen funcionando cuando dejas de usar el sitio, y si ese contrato es hackeado más adelante, el atacante puede usar tu aprobación para llevarse lo que cubre sin una nueva firma tuya.
        </p>

        <p>
          <strong>Cómo revisarlas:</strong> en la página Direcciones, abre los <strong>Detalles</strong> de una billetera. Cada una de Ethereum, Polygon, Avalanche o Arbitrum tiene una sección <strong>Aprobaciones</strong>. Pulsa <strong>Revisar aprobaciones</strong>. Almstins lee las aprobaciones escritas en la cadena para esa dirección y luego pregunta a cada contrato de token si la aprobación sigue en vigor. No hay conexión de billetera ni nada que firmar. Una billetera con mucha actividad puede tardar; la lista se completa a medida que termina cada red.
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Revocar primero</strong>: una cantidad ilimitada o una colección de NFTs completa, un contrato sin transacciones en 12 meses o más, o un contrato que las fuentes del verificador de billeteras marcan.</li>
          <li><strong>Siguen siendo un riesgo</strong>: no aplica ninguna de esas marcas. Cada una sigue permitiendo que el contrato se lleve lo que cubre hasta que la canceles.</li>
          <li><strong>No se pudo revisar</strong>: una aprobación que Almstins encontró pero cuyo estado actual no pudo leer. Búscala en revoke.cash.</li>
        </ul>

        <p>Ninguna aprobación se muestra nunca como segura.</p>

        <p>
          <strong>Cómo cancelarlas:</strong> cada aprobación enlaza a revoke.cash para esa billetera en esa red, y al Token Approval Checker del explorador. Cancelar requiere una firma en tu propia billetera allí y una pequeña comisión de red. Almstins nunca te pide firmar nada.
        </p>

        <p>
          <strong>Lo que ninguna herramienta puede ver:</strong> un permit, una firma de Permit2 o una venta de NFT que firmaste y que nadie ha usado todavía. No está en la cadena hasta que se usa, así que ni Almstins ni revoke.cash pueden listarla. La lista corresponde a la hora que aparece arriba; la pestaña <strong>Cómo funciona</strong> tiene los detalles.
        </p>`,
  },
  {
    id: "faq-delegation",
    q: "¿Qué es una delegación (EIP-7702) y cómo reviso si tengo una?",
    a: `<p>
          Una delegación hace que una billetera ejecute el código de un contrato. Desde la actualización de Ethereum de 2025, una billetera puede firmar una sola autorización que apunta su dirección a un contrato; a partir de ahí, una llamada o un pago a la billetera ejecuta el código de ese contrato. Las apps de billetera la usan para convertir una billetera común en una cuenta inteligente. Los drainers también la usan: una billetera delegada a un contrato barredor pierde todo lo que le llega. Una aprobación cubre un token, mientras que una delegación alcanza todo lo que la billetera tiene en esa red.
        </p>

        <p>
          <strong>En tus propias billeteras:</strong> la sección <strong>Aprobaciones</strong> de cada billetera de Ethereum, Polygon, Avalanche o Arbitrum la lee en la misma revisión. Una delegación que encuentra aparece encima de las aprobaciones, con el contrato al que apunta. Va en <strong>Revocar primero</strong> cuando las fuentes del verificador de billeteras marcan ese contrato, y en cualquier caso se muestra como un riesgo. Ninguna delegación se muestra nunca como segura.
        </p>

        <p>
          <strong>En cualquier dirección:</strong> el Verificador de billeteras y sitios muestra un aviso cuando la dirección que compruebas tiene una delegación. El aviso nombra el contrato y dice si las fuentes del verificador lo marcan, y la pestaña Actividad lista las redes que se leyeron. Es un dato sobre la dirección, no forma parte del resultado.
        </p>

        <p>
          <strong>Cómo quitarla:</strong> usa la app de billetera que la configuró y vuelve a una cuenta estándar. Eso requiere una firma en tu propia billetera; Almstins nunca te pide firmar nada. Si tú no la configuraste, considera expuesta la clave de la billetera. Quitar la delegación no lo arregla, así que mueve lo que puedas a una billetera nueva creada por ti y deja de usar la anterior.
        </p>

        <p>
          <strong>Lo que ninguna herramienta puede ver:</strong> una autorización que firmaste y que nadie ha enviado todavía. No está en la cadena hasta que se usa. La delegación se fija por red, y Almstins lee Ethereum, Polygon, Arbitrum y Avalanche. Cuando una red no se puede leer, la página lo dice y nunca la muestra como "ninguna".
        </p>`,
  },
  {
    id: "faq-wallet-warnings",
    q: "¿Por qué una de mis billeteras dice que no envíe monedas todavía?",
    a: `<p>
          Porque Almstins encontró un riesgo de seguridad en esa billetera, y las monedas que envíes ahí podrían perderse. El aviso dice cuál es el riesgo y qué hacer. En la página Direcciones la billetera tiene un borde rojo, y su ventana <strong>Detalles</strong> se abre con el aviso, encima de la dirección. Con la sesión iniciada, también lo ves en el verificador de wallets y sitios cuando revisas una de tus propias billeteras. Si la billetera tiene monedas ahora, el aviso está además arriba en tu Vault, con el monto, hasta que el riesgo desaparezca.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Rojo: corrígelo primero</h2>

        <p>
          <strong>La billetera ejecuta el código de un contrato marcado.</strong> Las monedas que envíes ahí podrían ser tomadas al llegar. Primero quita la delegación en tu propia app de wallet, o usa otra billetera. <strong>Un contrato marcado tiene una aprobación.</strong> Todavía puede tomar los tokens que aprobaste. Cancélala en revoke.cash. <strong>Nos dijiste que una billetera antigua de Bitcoin o Litecoin se creó en un sitio web o en un navegador.</strong> Parte de ese software creaba claves que se pueden adivinar. Crea una billetera nueva y mueve las monedas allí.
        </p>

        <p>
          Mientras una billetera tenga un aviso rojo, su código QR y el botón Copiar quedan ocultos en el Address Book hasta que pulses <strong>Mostrar de todos modos</strong>.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Ámbar: corrígelo cuando te convenga</h2>

        <p>
          Las aprobaciones que conviene cancelar primero y cuyo contrato nadie ha marcado, y las direcciones de Bitcoin o Litecoin cuya clave pública ya está en la cadena mientras todavía tienen monedas. La clave pública se ve después de gastar desde una dirección, y desde el principio en las que empiezan por bc1p o ltc1p. Ningún método público permite usarla para quitar monedas. Si algún día se encuentra uno, las direcciones como estas serían las primeras expuestas. El ámbar nunca oculta el código QR: cuando pulsas <strong>QR</strong>, el código aparece primero y el aviso queda debajo, con su lista cerrada hasta que pulsas <strong>Mostrar la lista</strong>. La etiqueta ámbar de la tarjeta de la wallet dice cuál es, por ejemplo <strong>3 aprobaciones por cancelar</strong> o <strong>Clave pública visible</strong>. Pasa el puntero por encima para ver quién tiene cada aprobación, o abre los <strong>Detalles</strong> para ver la lista completa: el nombre público del contrato (o su dirección si no tiene nombre), qué puede tomar y en qué red, por qué conviene cancelarla primero y cuándo se otorgó. El nombre es el del contrato, nunca el de una persona.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">La pregunta sobre billeteras antiguas</h2>

        <p>
          Si una billetera de Bitcoin o Litecoin se usó por primera vez antes de 2016, Almstins pregunta si se creó en un sitio web o en un navegador. La dirección no muestra cómo se creó, así que solo tú puedes decirlo. Hasta que respondas, la billetera dice que nadie lo ha comprobado. Puedes cambiar tu respuesta después.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Cada cuánto se revisa</h2>

        <p>
          En Ethereum, Polygon, Arbitrum y Avalanche, Almstins busca una delegación más o menos una vez al día y lee tus aprobaciones más o menos una vez por semana. Si llevas 30 días sin usar Almstins, ambas son semanales. El botón de revisar aprobaciones sigue siendo inmediato. Los avisos de Bitcoin y Litecoin salen del saldo y del historial que Almstins ya lee. Solana, Sui, Tron y XPR Network no tienen una revisión así, y la billetera lo dice. Si una red no responde, la billetera dice cuál, y un aviso anterior se queda hasta que una revisión completa lo quite.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">El correo</h2>

        <p>
          Recibes un correo por cada contrato marcado en una billetera que tiene monedas. Tu propia respuesta sobre una billetera antigua no envía ninguno. Los correos se desactivan en la página <strong>Alertas</strong>, en <em>Avisos de seguridad de tus wallets</em>. Los avisos en las páginas se quedan.
        </p>

        <p>
          Que no haya aviso no significa que no haya riesgos: estas revisiones buscan unos pocos riesgos conocidos. Almstins solo lee datos públicos y lo que tú le dices. No puede detener una transferencia, y nunca te pide tus claves, tus palabras de recuperación ni una firma.
        </p>`,
  },
  {
    id: "faq-bitcoin-address-format",
    q: "¿Almstins detecta una dirección de Bitcoin mal escrita?",
    a: `<p>
          Las direcciones de Bitcoin y Litecoin que empiezan por bc1 o ltc1 llevan una suma de verificación, así que casi cualquier error de escritura hace que la dirección no la cumpla. Dondequiera que escribas una de estas direcciones, Almstins lee su suma de verificación, su versión y su longitud.
        </p>

        <p>
          <strong>En el Verificador de billeteras y sitios y en Escanea antes de pagar:</strong> aparece un aviso rojo encima del resultado cuando la dirección tiene un error de escritura, cuando no es una dirección válida aunque empiece como una, o cuando su formato permite a cualquiera tomar las monedas enviadas sin clave. Este último caso es una dirección bc1p cuyos datos no son los 32 bytes que necesita Taproot; las reglas de Bitcoin dejan esa salida abierta a cualquiera. Una versión que Bitcoin todavía no usa recibe en cambio un aviso ámbar. El aviso sale solo de la dirección y no cambia la puntuación de estafa.
        </p>

        <p>
          <strong>En Verify:</strong> una empresa no puede registrar una dirección con ninguno de esos tres problemas, y el formulario muestra el aviso mientras pegas. La comprobación «Verifica un letrero» del panel muestra el mismo aviso cuando escaneas o pegas una dirección de uno de tus propios letreros. Un agente de pagos que llama a la API de comprobación recibe el resultado en un campo <code>addressFormat</code>.
        </p>

        <p>
          <strong>Al agregar una billetera:</strong> se rechazan los mismos tres casos, y también una versión que Bitcoin todavía no usa, porque hoy ninguna billetera crea esas direcciones.
        </p>

        <p>
          Una dirección válida que pertenece a otra persona sigue pasando: la suma de verificación muestra que la dirección está bien formada, no que sea la correcta. Compárala con el origen antes de enviar. Las direcciones que empiezan por 1 o 3 tienen su propia suma de verificación, que Almstins ya comprobaba.
        </p>`,
  },
  {
    id: "faq-agent-list-changes",
    q: "¿Cómo cambio una dirección a la que mi agente de IA puede pagar, y qué queda registrado?",
    a: `<p>
          En Almstins Agentics, abre la página del agente, busca la dirección en su lista y pulsa <strong>Change address</strong> (Agentics está en inglés). Pega la dirección nueva, di cómo la confirmaste y escribe un motivo breve. La dirección anterior sale de la lista y la nueva entra en un solo paso. La red y la etiqueta se mantienen, y el cambio no ocupa otro lugar de tu plan. Comprobamos la dirección nueva igual que una que añades. Si una comprobación la marca, el cambio se hace igual y la dirección nueva queda marcada como flagged, para que una persona la revise antes de enviar nada allí.
        </p>

        <p>
          <strong>Confírmala primero.</strong> Un mensaje que dice "tenemos una billetera nueva" es una forma común de robar un pago. Llama a un número que ya tenías o pregunta en persona. No uses los datos de contacto del mensaje. Si no la has confirmado, elige <strong>Not confirmed</strong> y el registro lo dirá.
        </p>

        <p>
          <strong>Qué queda registrado.</strong> El registro del agente recibe una línea con las dos direcciones, la hora en UTC, el correo del inicio de sesión que hizo el cambio, cómo se confirmó la dirección nueva, el motivo y qué dijeron nuestras comprobaciones. Añadir y quitar una dirección también deja una línea, igual que una dirección que nuestras comprobaciones marcan. Nadie puede editar ni quitar una línea mientras exista la cuenta, así que no pongas datos privados en el motivo. Si te equivocas, corrígelo con otro cambio.
        </p>

        <p>
          <strong>Qué no muestra.</strong> Una línea nombra el inicio de sesión, no a la persona que lo usó, y no prueba que el cambio fuera correcto. Las direcciones añadidas o quitadas antes de que empezara este registro, en diciembre de 2026, muestran solo sus fechas. Estas líneas están en la página del agente y todavía no están en el archivo firmado, el CSV ni los informes.
        </p>`,
  },
  {
    id: "faq-tron-checks",
    q: "¿Qué revisan en una dirección de Tron, y puede mi agente de IA pagar a una?",
    a: `<p>
          <strong>En el Verificador de billeteras y sitios</strong>, una dirección de Tron se compara con la lista de sanciones y con la lista de direcciones congeladas de Tether, la empresa que emite USDT. Si Tether congeló una dirección, los USDT que hay ahí no se pueden mover, y eso incluiría cualquier USDT que envíes. El contrato de Tether no dice por qué la congeló.
        </p>

        <p>
          <strong>En Almstins Agentics</strong>, una dirección de Tron puede estar en la lista aprobada de un agente. Recibe esas dos comprobaciones y se busca en Almstins Verify si un sitio web responde por ella. Si una de las tres no se puede hacer, el resultado es <strong>Limited</strong>. Si las tres se hicieron y no encontraron nada, dice <strong>Pass, fewer checks</strong> (pasa, con menos comprobaciones), porque ningún servicio de estafas que usamos revisa Tron. La consulta de tu agente dice lo mismo. Agentics está en inglés.
        </p>

        <p>
          <strong>Qué se le escapa.</strong> La lista de Tether solo tiene direcciones sobre las que ya actuó. Una dirección de estafa nueva no estará ahí, y no la detectaremos a menos que se parezca a una dirección de las listas de tus agentes. Confirma la dirección con la persona a la que pagas, por un contacto que ya tenías.
        </p>

        <p>
          <strong>Cópiala tal cual.</strong> Una dirección de Tron empieza con T y sus mayúsculas son parte de ella. Si tiene un error o se pasó a minúsculas, se rechaza. No se puede añadir la billetera de Tron propia de un agente, porque Agentics todavía no vigila billeteras de Tron.
        </p>`,
  },
  {
    id: "faq-website-check-colors",
    q: "¿Qué significan el rojo, el amarillo y el verde cuando compruebo un sitio web?",
    a: `<p>
          <strong>Rojo</strong> significa que al menos una de las fuentes que consultamos ha señalado el sitio. <strong>Verde</strong> significa que ninguna lo ha hecho todavía. No significa que el sitio sea seguro: las listas cubren sobre todo el phishing, las copias falsas de sitios reales, y una estafa de inversión con nombre y sitio web propios a menudo no aparece en ellas.
        </p>

        <p>
          <strong>Amarillo</strong> significa que no podemos dar por bueno el sitio, y el título dice por qué. Una fuente emitió una advertencia, el sitio tiene menos de seis meses, una fuente no respondió o nadie lo ha analizado antes. Si solo lo señalaron una o dos empresas de seguridad, puede ser un error, pero tómalo como una advertencia. No conectes una billetera ni envíes dinero hasta comprobar el sitio por otra vía.
        </p>

        <p>
          <strong>La antigüedad.</strong> Cada respuesta muestra cuándo se registró el nombre del sitio, si su registro publica la fecha. Un nombre más antiguo no descarta nada, porque los nombres se venden y se reutilizan.
        </p>

        <p>
          <strong>Los reguladores.</strong> Cada respuesta tiene un enlace a I-SCAN, la lista pública donde los reguladores financieros comparten sus advertencias, con el nombre del sitio ya escrito. Nosotros no leemos esa lista, así que ábrela antes de invertir. Una advertencia allí puede significar una estafa, o solo que una empresa no tiene licencia en ese país.
        </p>`,
  },
];

import express, {Request, Response} from "express";
import {randomUUID} from "node:crypto";
import {Worker} from "node:worker_threads";
import path from "node:path"
import { llamarConReintentos, aHttp } from "./inventario-grpc";

const PORT= Number(process.env.PORT?? 3000);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 2000);
const SISTEMA = "MariscosCrucita";
const REPORTE_N = Number(process.env.REPORTE_N ?? 25_000_000);

const TURNOS_TARJETA = [
  { id: "ALMUERZO-SAB", cupo: 80 },
  { id: "CENA-SAB", cupo: 12 },
  { id: "ALMUERZO-DOM", cupo: 0 },

];
interface Reserva {
  id: string;
  clave: string;
  turno: string;
  personas: number;
  cliente: string;
  creadoEn: string;
}

const reservas: Reserva[] = [];
const reservaPorClave = new Map<string, Reserva>();
const enProceso = new Set<string>();
const app= express();
app.use(express.json());

app.get ("/health",(_req: Request, res: Response) =>{

    res.json({ status: "ok", servicio: "reservas", sistema: SISTEMA, rev: "TGA-7" });
});

app.get("/turnos/:id", async (req: Request<{ id: string }>, res: Response) => {
  try {
    const s = await llamarConReintentos<{ sku: string; disponible: number }>("ConsultarStock", { sku: req.params.id });
    res.json({ id: s.sku, disponible: s.disponible });
  } catch (error) {
    const { status, cuerpo } = aHttp(error);
    res.status(status).json(cuerpo);
  }
});

app.get("/reservas",(_req: Request, res: Response) =>{

    res.json(reservas);

});

app.post("/reservas", async (req: Request, res: Response) => {
  const { turno, personas, cliente } = req.body ?? {};
  if (typeof turno !== "string" || !turno.trim() || typeof cliente !== "string" || !cliente.trim() || !Number.isInteger(personas) || personas <= 0) {
    res.status(400).json({ error: "DATOS_INVALIDOS", motivo: "turno y cliente son texto, personas un entero mayor que 0" });
    return;
  }

  const clave = req.get("Idempotency-Key")?.trim() || randomUUID();

  const previa = reservaPorClave.get(clave);
  if (previa) {
    if (previa.turno === turno && previa.personas === personas && previa.cliente === cliente) {
      res.set("Idempotent-Replayed", "true").status(201).json(previa);
      return;
    }
    res.status(422).json({ error: "CLAVE_REUTILIZADA", motivo: "la clave " + clave + " ya se uso con otros datos" });
    return;
  }

  if (enProceso.has(clave)) {
    res.status(409).json({ error: "CLAVE_EN_CURSO", motivo: "la reserva con la clave " + clave + " sigue en proceso" });
    return;
  }

  if (turno === "CENA-SAB" && personas < 4) {
    res.status(422).json({ error: "REGLA_NEGOCIO", motivo: "para CENA-SAB cada reserva debe ser de al menos 4 personas" });
    return;
  }

  enProceso.add(clave);
  try {
    await llamarConReintentos("Reservar", { sku: turno, cantidad: personas, clave, solicitante: cliente });
    const reserva: Reserva = { id: randomUUID(), clave, turno, personas, cliente, creadoEn: new Date().toISOString() };
    reservas.push(reserva);
    reservaPorClave.set(clave, reserva);
    console.log("[reservas] creada " + reserva.id + " clave " + clave);
    res.status(201).json(reserva);
  } catch (error) {
    const { status, cuerpo } = aHttp(error);
    console.error("[reservas] " + cuerpo.error + ": " + cuerpo.motivo);
    res.status(status).json(cuerpo);
  } finally {
    enProceso.delete(clave);
  }
});


function reporteEnWorker(n: number): Promise<object> {
  return new Promise((resolve, reject) => {
    const archivo = path.join(__dirname, "worker-reporte" + path.extname(__filename));
    const w = new Worker(archivo, { workerData: { sistema: SISTEMA, n, recursos: TURNOS_TARJETA } });
    w.once("message", resolve);
    w.once("error", reject);
  });
}

app.get("/reporte", async (req: Request, res: Response) => {
  const n = req.query.n === undefined ? REPORTE_N : Number(req.query.n);
  if (!Number.isInteger(n) || n <= 0) {
    res.status(400).json({ error: "DATOS_INVALIDOS", motivo: "n debe ser un entero mayor que 0" });
    return;
  }
  const inicio = performance.now();
  const resultado = await reporteEnWorker(n);
  res.json({ ...resultado, duracionMs: Math.round(performance.now() - inicio) });
});

app.listen(PORT, () => {
  console.log("servicio de reservas de " + SISTEMA + " escuchando en el puerto: " + PORT + " timeout: " + TIMEOUT_MS + "ms");
});

import { parentPort, workerData } from "node:worker_threads";

function crearAleatorio(nombreSistema: string): () => number {
  let s = 2166136261;
  for (const c of nombreSistema) {
    s ^= c.codePointAt(0)!;
    s = Math.imul(s, 16777619);
  }
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const { sistema, n, recursos } = workerData as { sistema: string; n: number; recursos: { id: string; cupo: number }[] };
const r = crearAleatorio(sistema);
const totales = recursos.map((rec) => ({ id: rec.id, solicitadas: 0, atendidas: 0, rechazadas: 0, diasSobredemanda: 0 }));

for (let dia = 1; dia <= n; dia++) {
  for (let i = 0; i < recursos.length; i++) {
    const k = Math.floor(r() * 8);
    let demanda = 0;
    for (let j = 0; j < k; j++) demanda += 1 + Math.floor(r() * 6);
    const cupo = recursos[i].cupo;
    const atendidas = Math.min(demanda, cupo);
    totales[i].solicitadas += demanda;
    totales[i].atendidas += atendidas;
    totales[i].rechazadas += demanda - atendidas;
    if (demanda > cupo) totales[i].diasSobredemanda++;
  }
}

parentPort?.postMessage({ registros: n, recursos: totales });
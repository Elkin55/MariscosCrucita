import express,{Request, Response} from "express";
import { iniciarGrpc, caos } from "./grpc";

const PORT= Number(process.env.PORT??3001);

const RETARDO_MS=Number(process.env.RETARDO_MS??0);
const stock = new Map<string, number>([
  ["ALMUERZO-SAB", 80],
  ["CENA-SAB", 12],
  ["ALMUERZO-DOM", 0],
  ["DESAYUNO-SAB", 30],
  ["CENA-VIE", 20],
  ["ALMUERZO-VIE", 40],
  ["CENA-DOM", 15],
  ["DESAYUNO-DOM", 25],
]);
const stockInicial = new Map(stock);
const esperar = (ms:number)=> new Promise <void>((r)=> setTimeout(r,ms));
const app= express();

app.get("/health",(_req: Request, res: Response) =>{

    res.json({status:"ok",servicio: "turnos"});
});

app.post("/caos",(req:Request, res: Response)=>{
    caos.lentas=Number(req.query.lentas??1);
    res.json({lentas: caos.lentas});
})


app.get("/stock/:sku", async (req: Request<{sku: string}>,res: Response) =>{

    if(RETARDO_MS>0) await esperar ( RETARDO_MS);
    
    const disponible= stock.get(req.params.sku);

    if(disponible===undefined){
        res.status(404).json({error: "sku no encontrado "+req.params.sku});
        return;
    }
    res.json({sku: req.params.sku, disponible, inicial: stockInicial.get(req.params.sku)});

    });


app.listen(PORT,()=>{

    console.log("servicios de inventario escuchando en el puerto: "+PORT+ " retraso: "+RETARDO_MS+"ms");
});

iniciarGrpc(stock, RETARDO_MS);

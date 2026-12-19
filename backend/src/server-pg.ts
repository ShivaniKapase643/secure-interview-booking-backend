import app,{pool} from './app-pg.js';
const port=Number(process.env.PORT||3000);
const server=app.listen(port,()=>console.log(`PrasuNova API listening on ${port}`));
async function shutdown(){server.close(async()=>{await pool.end();process.exit(0)});}process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);

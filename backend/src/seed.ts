import 'dotenv/config'; import pg from 'pg'; import bcrypt from 'bcryptjs';
const {Pool}=pg;
const pool=new Pool({connectionString:process.env.DATABASE_URL});
async function main(){const email=(process.env.ADMIN_EMAIL||'admin@localhost').toLowerCase();const password=process.env.ADMIN_PASSWORD||'ChangeMe123!';const hash=await bcrypt.hash(password,12);await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES('PrasuNova Admin',$1,$2,'ADMIN') ON CONFLICT(email) DO NOTHING",[email,hash]);console.log(`Seeded admin ${email}`)}main().finally(()=>pool.end());

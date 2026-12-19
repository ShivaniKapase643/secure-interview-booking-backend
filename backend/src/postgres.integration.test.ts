import {Pool} from 'pg';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app,{pool as apiPool} from './app-pg.js';
const url=process.env.TEST_DATABASE_URL||process.env.DATABASE_URL;
const describePg=url?describe:describe.skip;

describePg('real PostgreSQL critical scenarios',()=>{let pool:Pool;
beforeAll(()=>{pool=new Pool({connectionString:url})});afterAll(async()=>{await pool?.end()});

it('allows exactly one concurrent booking for the final slot',async()=>{
 const candidates=await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES('Concurrency A','concurrency-a@example.com','hash','CANDIDATE'),('Concurrency B','concurrency-b@example.com','hash','CANDIDATE') ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name RETURNING id,email");
 const interviewer=await pool.query("INSERT INTO interviewers(name,email) VALUES('Concurrency Interviewer','concurrency-interviewer@example.com') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name RETURNING id");
 const slot=await pool.query("INSERT INTO interview_slots(interviewer_id,start_at,end_at,status) VALUES($1,NOW()+INTERVAL '2 day',NOW()+INTERVAL '2 day 30 minutes','AVAILABLE') RETURNING id",[interviewer.rows[0].id]);
 const candidateIds=candidates.rows.map((r:any)=>r.id);
 const secret=process.env.JWT_SECRET||'development-secret-change-in-production';
 const results=await Promise.all(candidateIds.map((candidateId:string,index:number)=>{
  const token=jwt.sign({role:'CANDIDATE',jti:`concurrency-${index}`},secret,{subject:candidateId,expiresIn:'5m'});
  return request(app).post('/api/bookings').set('Authorization',`Bearer ${token}`).send({slotId:slot.rows[0].id});
 }));
 const count=await pool.query("SELECT COUNT(*)::int count FROM bookings WHERE slot_id=$1 AND status='CONFIRMED'",[slot.rows[0].id]);
 expect(results.filter(r=>r.status===201)).toHaveLength(1);expect(results.filter(r=>r.status===409)).toHaveLength(1);expect(count.rows[0].count).toBe(1);
 await pool.query('DELETE FROM bookings WHERE slot_id=$1',[slot.rows[0].id]);await pool.query('DELETE FROM interview_slots WHERE id=$1',[slot.rows[0].id]);await pool.query("DELETE FROM users WHERE email IN ('concurrency-a@example.com','concurrency-b@example.com')");await pool.query("DELETE FROM interviewers WHERE email='concurrency-interviewer@example.com'");
});

it('prevents candidate A from reading candidate B booking through the API',async()=>{
 const users=await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES('Owner A','ownership-a@example.com','unused','CANDIDATE'),('Owner B','ownership-b@example.com','unused','CANDIDATE') ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name RETURNING id,email");
 const a=users.rows.find((u:any)=>u.email==='ownership-a@example.com');const b=users.rows.find((u:any)=>u.email==='ownership-b@example.com');
 const interviewer=await pool.query("INSERT INTO interviewers(name,email) VALUES('Ownership interviewer','ownership-interviewer@example.com') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name RETURNING id");
 const slot=await pool.query("INSERT INTO interview_slots(interviewer_id,start_at,end_at,status) VALUES($1,NOW()+INTERVAL '3 day',NOW()+INTERVAL '3 day 30 minutes','CLOSED') RETURNING id",[interviewer.rows[0].id]);
 const booking=await pool.query("INSERT INTO bookings(slot_id,candidate_id,status) VALUES($1,$2,'CONFIRMED') RETURNING id",[slot.rows[0].id,b.id]);
 const secret=process.env.JWT_SECRET||'development-secret-change-in-production';const token=jwt.sign({role:'CANDIDATE',jti:'ownership-test'},secret,{subject:a.id,expiresIn:'5m'});
 const response=await request(app).get(`/api/bookings/${booking.rows[0].id}`).set('Authorization',`Bearer ${token}`);
 expect(response.status).toBe(403);
 const reschedule=await request(app).post(`/api/bookings/${booking.rows[0].id}/reschedule`).set('Authorization',`Bearer ${token}`).send({slotId:slot.rows[0].id});expect(reschedule.status).toBe(403);
 const cancel=await request(app).post(`/api/bookings/${booking.rows[0].id}/cancel`).set('Authorization',`Bearer ${token}`);expect(cancel.status).toBe(403);
 const unchanged=await pool.query("SELECT status FROM bookings WHERE id=$1",[booking.rows[0].id]);expect(unchanged.rows[0].status).toBe('CONFIRMED');
 await pool.query('DELETE FROM bookings WHERE id=$1',[booking.rows[0].id]);await pool.query('DELETE FROM interview_slots WHERE id=$1',[slot.rows[0].id]);await pool.query("DELETE FROM users WHERE email IN ('ownership-a@example.com','ownership-b@example.com')");await pool.query("DELETE FROM interviewers WHERE email='ownership-interviewer@example.com'");
});

it('rejects overlapping slots for the same interviewer',async()=>{
 const suffix=Date.now();const adminEmail=`overlap-admin-${suffix}@example.com`;const interviewerEmail=`overlap-interviewer-${suffix}@example.com`;const admin=await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES('Overlap admin',$1,'unused','ADMIN') RETURNING id",[adminEmail]);const interviewer=await pool.query("INSERT INTO interviewers(name,email) VALUES('Overlap interviewer',$1) RETURNING id",[interviewerEmail]);const secret=process.env.JWT_SECRET||'development-secret-change-in-production';const token=jwt.sign({role:'ADMIN',jti:`overlap-${suffix}`},secret,{subject:admin.rows[0].id,expiresIn:'5m'});const start=new Date(Date.now()+5*86400000);try{const first=await request(app).post('/api/admin/slots').set('Authorization',`Bearer ${token}`).send({interviewerId:interviewer.rows[0].id,startAt:start.toISOString(),endAt:new Date(start.getTime()+3600000).toISOString()});expect(first.status).toBe(201);const second=await request(app).post('/api/admin/slots').set('Authorization',`Bearer ${token}`).send({interviewerId:interviewer.rows[0].id,startAt:new Date(start.getTime()+1800000).toISOString(),endAt:new Date(start.getTime()+5400000).toISOString()});expect(second.status).toBe(409);const saved=await pool.query('SELECT COUNT(*)::int count FROM interview_slots WHERE interviewer_id=$1',[interviewer.rows[0].id]);expect(saved.rows[0].count).toBe(1)}finally{await pool.query('DELETE FROM interview_slots WHERE interviewer_id=$1',[interviewer.rows[0].id]);await pool.query('DELETE FROM interviewers WHERE id=$1',[interviewer.rows[0].id]);await pool.query('DELETE FROM users WHERE id=$1',[admin.rows[0].id])}
});

it('creates slots and completes candidate booking, reschedule, and cancellation',async()=>{
 const suffix=Date.now();const adminEmail=`flow-admin-${suffix}@example.com`;const candidateEmail=`flow-candidate-${suffix}@example.com`;
 const adminRow=await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES('Flow admin',$1,'unused','ADMIN') RETURNING id",[adminEmail]);
 const candidateRow=await pool.query("INSERT INTO users(full_name,email,password_hash,role) VALUES('Flow candidate',$1,'unused','CANDIDATE') RETURNING id",[candidateEmail]);
 const secret=process.env.JWT_SECRET||'development-secret-change-in-production';const adminToken=jwt.sign({role:'ADMIN',jti:`flow-admin-${suffix}`},secret,{subject:adminRow.rows[0].id,expiresIn:'5m'});const candidateToken=jwt.sign({role:'CANDIDATE',jti:`flow-candidate-${suffix}`},secret,{subject:candidateRow.rows[0].id,expiresIn:'5m'});
 try{
  const interviewer=await request(app).post('/api/admin/interviewers').set('Authorization',`Bearer ${adminToken}`).send({name:'Flow interviewer',email:`flow-interviewer-${suffix}@example.com`});expect(interviewer.status).toBe(201);const interviewerId=interviewer.body.data.id;
  const start1=new Date(Date.now()+4*86400000);const start2=new Date(Date.now()+4*86400000+3600000);
  const slot1=await request(app).post('/api/admin/slots').set('Authorization',`Bearer ${adminToken}`).send({interviewerId,startAt:start1.toISOString(),endAt:new Date(start1.getTime()+1800000).toISOString()});expect(slot1.status).toBe(201);
  const slot2=await request(app).post('/api/admin/slots').set('Authorization',`Bearer ${adminToken}`).send({interviewerId,startAt:start2.toISOString(),endAt:new Date(start2.getTime()+1800000).toISOString()});expect(slot2.status).toBe(201);
  const booked=await request(app).post('/api/bookings').set('Authorization',`Bearer ${candidateToken}`).send({slotId:slot1.body.data.id});expect(booked.status).toBe(201);
  const mine=await request(app).get('/api/bookings/me').set('Authorization',`Bearer ${candidateToken}`);expect(mine.status).toBe(200);expect(mine.body.data).toHaveLength(1);
  const moved=await request(app).post(`/api/bookings/${booked.body.data.id}/reschedule`).set('Authorization',`Bearer ${candidateToken}`).send({slotId:slot2.body.data.id});expect(moved.status).toBe(200);
  const active=await pool.query("SELECT id,slot_id FROM bookings WHERE candidate_id=$1 AND status='CONFIRMED'",[candidateRow.rows[0].id]);expect(active.rows).toHaveLength(1);expect(active.rows[0].slot_id).toBe(slot2.body.data.id);
  const cancelled=await request(app).post(`/api/bookings/${active.rows[0].id}/cancel`).set('Authorization',`Bearer ${candidateToken}`);expect(cancelled.status).toBe(200);
  const after=await pool.query("SELECT COUNT(*)::int count FROM bookings WHERE candidate_id=$1 AND status='CONFIRMED'",[candidateRow.rows[0].id]);expect(after.rows[0].count).toBe(0);
 }finally{await pool.query('DELETE FROM bookings WHERE candidate_id=$1',[candidateRow.rows[0].id]);await pool.query('DELETE FROM interview_slots WHERE interviewer_id IN (SELECT id FROM interviewers WHERE email=$1)',[`flow-interviewer-${suffix}@example.com`]);await pool.query("DELETE FROM users WHERE email IN ($1,$2)",[adminEmail,candidateEmail]);await pool.query('DELETE FROM interviewers WHERE email=$1',[`flow-interviewer-${suffix}@example.com`]);}
});

afterAll(async()=>{await apiPool.end()});
});

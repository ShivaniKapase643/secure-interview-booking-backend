import React, { FormEvent, useEffect, useState } from 'react';
import axios from 'axios';
import './styles.css';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000/api' });
let accessToken = sessionStorage.getItem('prasunova_access_token') || '';
api.interceptors.request.use(config => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});
api.interceptors.response.use(response => response, error => {
  if (error.response?.status === 401) {
    accessToken = '';
    sessionStorage.removeItem('prasunova_access_token');
    sessionStorage.removeItem('prasunova_user');
    if (!['/', '/login', '/register'].includes(location.pathname)) location.replace('/login');
  }
  return Promise.reject(error);
});
const errorMessage = (error: any) => error.response?.data?.error?.message || 'Unable to reach the server. Please try again.';
const currentUser = () => JSON.parse(sessionStorage.getItem('prasunova_user') || '{}');

function Brand() {
  return <div className="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><rect x="3" y="4" width="34" height="32" rx="8"/><path d="M11 14h18M11 21h10m1 6 4 4 7-9"/></svg><span>PrasuNova</span></div>;
}

function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '', resetToken: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setMessage('');
    if (['register', 'reset'].includes(mode) && values.password.length < 10) return setMessage('Password must be at least 10 characters.');
    if (mode === 'register' && values.password !== values.confirm) return setMessage('Passwords do not match.');
    setBusy(true);
    try {
      if (mode === 'register') {
        await api.post('/auth/register', { fullName: values.name, email: values.email, password: values.password });
        setMode('login'); setMessage('Registration complete. Please log in.');
      } else if (mode === 'login') {
        const response = await api.post('/auth/login', { email: values.email, password: values.password });
        accessToken = response.data.data.accessToken;
        sessionStorage.setItem('prasunova_access_token', accessToken);
        sessionStorage.setItem('prasunova_user', JSON.stringify(response.data.data.user));
        location.replace(response.data.data.user.role === 'ADMIN' ? '/admin' : '/candidate');
      } else if (mode === 'forgot') {
        const response = await api.post('/auth/forgot-password', { email: values.email });
        setMessage(response.data.data.message);
      } else {
        await api.post('/auth/reset-password', { token: values.resetToken, password: values.password });
        setMode('login'); setMessage('Password reset. Please log in.');
      }
    } catch (error) { setMessage(errorMessage(error)); } finally { setBusy(false); }
  };
  return <main className="auth-page"><section className="auth-card"><Brand/><div className="auth-heading"><h1>{mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Set a new password'}</h1><p>Sign in to manage your interview schedule.</p></div><form onSubmit={submit}>
    {mode === 'register' && <label>Full name<input value={values.name} onChange={e => setValues({ ...values, name: e.target.value })} required/></label>}
    {mode === 'reset' && <label>Reset token<input value={values.resetToken} onChange={e => setValues({ ...values, resetToken: e.target.value })} required/></label>}
    {mode !== 'reset' && <label>Email address<input type="email" value={values.email} onChange={e => setValues({ ...values, email: e.target.value })} required/></label>}
    {mode !== 'forgot' && <label>Password<div className="password-field"><input type={showPassword ? 'text' : 'password'} value={values.password} onChange={e => setValues({ ...values, password: e.target.value })} required/><button type="button" className="text-button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>}
    {mode === 'register' && <label>Confirm password<input type="password" value={values.confirm} onChange={e => setValues({ ...values, confirm: e.target.value })} required/></label>}
    <button className="primary full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : mode === 'forgot' ? 'Request reset' : 'Reset password'}</button>
    {message && <p className="notice">{message}</p>}
  </form><nav className="auth-links">{mode === 'login' ? <><button onClick={() => setMode('register')}>Create an account</button><button onClick={() => setMode('forgot')}>Forgot password?</button></> : <button onClick={() => setMode('login')}>Back to login</button>}{mode === 'login' && <button onClick={() => setMode('reset')}>Use reset token</button>}</nav></section></main>;
}

function Shell({ children, title }: { children: React.ReactNode; title: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const user = currentUser();
  const logout = async () => { try { await api.post('/auth/logout'); } catch { /* clear local session regardless */ } accessToken = ''; sessionStorage.clear(); location.replace('/login'); };
  const links = title === 'Candidate' ? [['Overview', 'overview'], ['Available interviews', 'slots'], ['My booking', 'booking'], ['Waitlist', 'waitlist']] : [['Overview', 'overview'], ['Interviewers', 'interviewers'], ['Manage slots', 'slots'], ['All bookings', 'bookings'], ['Waitlist', 'waitlist']];
  return <div className="app-shell"><aside className={`sidebar ${menuOpen ? 'open' : ''}`}><Brand/><nav>{links.map(([label, id]) => <button key={id} onClick={() => { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); setMenuOpen(false); }}>{label}</button>)}</nav><button className="sidebar-logout" onClick={logout}>Log out</button></aside>{menuOpen && <button className="backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)}/>}<div className="main-area"><header className="topbar"><button className="menu-button" onClick={() => setMenuOpen(true)}>Menu</button><div><b>{user.fullName || title}</b><span>{title} account</span></div></header><main className="dashboard">{children}</main></div></div>;
}

function CandidateDashboard() {
  const [slots, setSlots] = useState<any[]>([]); const [bookings, setBookings] = useState<any[]>([]); const [waitlist, setWaitlist] = useState<any>(null);
  const [date, setDate] = useState(''); const [message, setMessage] = useState(''); const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState('');
  const load = async () => { setLoading(true); try { const [s,b,w] = await Promise.all([api.get('/slots/available' + (date ? `?date=${date}` : '')), api.get('/bookings/me'), api.get('/waitlist/me')]); setSlots(s.data.data || []); setBookings(b.data.data || []); setWaitlist(w.data.data); } catch (e) { setMessage(errorMessage(e)); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, [date]);
  const action = async (key: string, fn: () => Promise<any>, success: string) => { setBusyId(key); setMessage(''); try { await fn(); setMessage(success); await load(); } catch (e) { setMessage(errorMessage(e)); } finally { setBusyId(''); } };
  const user = currentUser();
  return <Shell title="Candidate"><section id="overview" className="welcome"><p className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric' })}</p><h1>Welcome back, {user.fullName?.split(' ')[0] || 'Candidate'}</h1><p>Find and manage your interview schedule.</p></section>{message && <p className="notice">{message}</p>}
    <section id="slots" className="panel"><div className="panel-heading"><div><p className="eyebrow">Schedule</p><h2>Available interviews</h2></div><label className="date-filter">Filter by date<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label></div>{loading ? <p className="empty">Loading available slots…</p> : slots.length === 0 ? <p className="empty">No available slots for this date.</p> : <div className="slot-grid">{slots.map(s => <article className="slot-card" key={s.id}><span className="pill">Available</span><h3>{new Date(s.start_at).toLocaleDateString()}</h3><p>{new Date(s.start_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {new Date(s.end_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</p><p className="muted">{s.interviewer_name}</p><button className="primary full" disabled={Boolean(busyId)} onClick={() => action(s.id, () => api.post('/bookings', { slotId:s.id }), 'Interview booked.')}>{busyId === s.id ? 'Booking…' : 'Book interview'}</button></article>)}</div>}</section>
    <div className="two-columns"><section id="booking" className="panel"><p className="eyebrow">Your schedule</p><h2>My booking</h2>{loading ? <p className="empty">Loading booking…</p> : bookings.length === 0 ? <p className="empty">You do not have an active booking.</p> : bookings.map(b => { const slot = b.slot || {}; return <article className="booking-card" key={b.id}><span className="pill">Confirmed</span><h3>{new Date(slot.start_at || b.booked_at).toLocaleDateString()}</h3><p>{slot.interviewer_name || 'Interview'}</p><p>{new Date(slot.start_at || b.booked_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} – {new Date(slot.end_at || b.booked_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</p><label>Reschedule to<select defaultValue="" onChange={e => { if (e.target.value) void action(`reschedule-${b.id}`, () => api.post(`/bookings/${b.id}/reschedule`, { slotId:e.target.value }), 'Booking rescheduled.'); }}><option value="">Choose available slot</option>{slots.map(s => <option key={s.id} value={s.id}>{new Date(s.start_at).toLocaleString()} — {s.interviewer_name}</option>)}</select></label><button className="danger" disabled={Boolean(busyId)} onClick={() => action(`cancel-${b.id}`, () => api.post(`/bookings/${b.id}/cancel`), 'Booking cancelled.')}>Cancel booking</button></article>; })}</section>
    <section id="waitlist" className="panel"><p className="eyebrow">Queue</p><h2>Waitlist status</h2>{waitlist ? <><span className="pill">{waitlist.status}</span>{waitlist.position && <p className="queue-position">Position {waitlist.position}</p>}{waitlist.status === 'WAITING' && <button className="secondary" onClick={() => action('leave-waitlist', () => api.delete('/waitlist/me'), 'You left the waitlist.')}>Leave waitlist</button>}</> : <><p className="empty">You are not on the waitlist.</p><button className="primary" disabled={slots.length > 0} onClick={() => action('join-waitlist', () => api.post('/waitlist/join'), 'You joined the waitlist.')}>{slots.length > 0 ? 'Waitlist opens when no slots are available' : 'Join waitlist'}</button></>}</section></div>
  </Shell>;
}

function AdminDashboard() {
  const [summary,setSummary]=useState<any>(null); const [interviewers,setInterviewers]=useState<any[]>([]); const [slots,setSlots]=useState<any[]>([]); const [bookings,setBookings]=useState<any[]>([]); const [waitlist,setWaitlist]=useState<any[]>([]);
  const [form,setForm]=useState({name:'',email:'',interviewerId:'',start:'',end:''}); const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false);
  const load=async()=>{setBusy(true);try{const [d,i,s,b,w]=await Promise.all([api.get('/admin/dashboard'),api.get('/admin/interviewers'),api.get('/admin/slots'),api.get('/admin/bookings'),api.get('/admin/waitlist')]);setSummary(d.data.data);setInterviewers(i.data.data||[]);setSlots(s.data.data||[]);setBookings(b.data.data||[]);setWaitlist(w.data.data||[])}catch(e){setMessage(errorMessage(e))}finally{setBusy(false)}};
  useEffect(()=>{void load()},[]);
  const addInterviewer=async(e:FormEvent)=>{e.preventDefault();setMessage('');setBusy(true);try{await api.post('/admin/interviewers',{name:form.name,email:form.email});setMessage('Interviewer added.');setForm({...form,name:'',email:''});await load()}catch(e){setMessage(errorMessage(e));setBusy(false)}};
  const addSlot=async(e:FormEvent)=>{e.preventDefault();setMessage('');setBusy(true);try{await api.post('/admin/slots',{interviewerId:form.interviewerId,startAt:new Date(form.start).toISOString(),endAt:new Date(form.end).toISOString()});setMessage('Interview slot created.');setForm({...form,start:'',end:''});await load()}catch(e){setMessage(errorMessage(e));setBusy(false)}};
  return <Shell title="Admin"><section id="overview" className="welcome"><p className="eyebrow">Administration</p><h1>Interview operations</h1><p>Manage interviewers, slots, bookings and waitlist activity.</p></section>{message&&<p className="notice">{message}</p>}<section className="stats-grid">{[['Interviewers',summary?.interviewers],['Available slots',summary?.available_slots],['Confirmed bookings',summary?.confirmed_bookings],['Waiting candidates',summary?.waiting_candidates]].map(([label,value])=><article className="stat-card" key={String(label)}><span>{label}</span><strong>{value ?? '—'}</strong></article>)}</section>
    <div className="two-columns"><section id="interviewers" className="panel"><p className="eyebrow">Team</p><h2>Add interviewer</h2><form onSubmit={addInterviewer}><label>Name<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required minLength={2}/></label><label>Email<input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} required/></label><button className="primary full" disabled={busy}>Add interviewer</button></form><div className="simple-list">{interviewers.map(i=><p key={i.id}><b>{i.name}</b><span>{i.email}</span></p>)}</div></section>
    <section id="slots" className="panel"><p className="eyebrow">Schedule</p><h2>Create interview slot</h2><form onSubmit={addSlot}><label>Interviewer<select value={form.interviewerId} onChange={e=>setForm({...form,interviewerId:e.target.value})} required><option value="">Select interviewer</option>{interviewers.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label><label>Start time<input type="datetime-local" value={form.start} onChange={e=>setForm({...form,start:e.target.value})} required/></label><label>End time<input type="datetime-local" value={form.end} onChange={e=>setForm({...form,end:e.target.value})} required/></label><button className="primary full" disabled={busy}>Create slot</button></form></section></div>
    <section className="panel"><h2>Interview slots</h2><div className="table-wrap"><table><thead><tr><th>Interviewer</th><th>Start</th><th>End</th><th>Status</th></tr></thead><tbody>{slots.map(s=><tr key={s.id}><td>{s.interviewer_name}</td><td>{new Date(s.start_at).toLocaleString()}</td><td>{new Date(s.end_at).toLocaleTimeString()}</td><td>{s.status}</td></tr>)}</tbody></table>{slots.length===0&&<p className="empty">No interview slots created yet.</p>}</div></section>
    <section id="bookings" className="panel"><h2>All bookings</h2><div className="table-wrap"><table><thead><tr><th>Candidate</th><th>Email</th><th>Interview time</th><th>Status</th></tr></thead><tbody>{bookings.map(b=><tr key={b.id}><td>{b.full_name}</td><td>{b.email}</td><td>{new Date(b.start_at).toLocaleString()}</td><td>{b.status}</td></tr>)}</tbody></table>{bookings.length===0&&<p className="empty">No bookings yet.</p>}</div></section>
    <section id="waitlist" className="panel"><h2>Waitlist</h2><div className="table-wrap"><table><thead><tr><th>Position</th><th>Candidate</th><th>Email</th><th>Status</th><th>Joined</th></tr></thead><tbody>{waitlist.map((w,i)=><tr key={w.id}><td>{w.status==='WAITING'?i+1:'—'}</td><td>{w.full_name}</td><td>{w.email}</td><td>{w.status}</td><td>{new Date(w.created_at).toLocaleString()}</td></tr>)}</tbody></table>{waitlist.length===0&&<p className="empty">Waitlist is empty.</p>}</div></section>
  </Shell>;
}

export default function App(){
 const path=location.pathname; const user=currentUser();
 if(path==='/'||path==='/login'||path==='/register')return <LoginPage/>;
 if(!accessToken||!user.id){location.replace('/login');return null;}
 if(path==='/candidate')return user.role==='CANDIDATE'?<CandidateDashboard/>:<main className="auth-page"><section className="auth-card"><h1>Access denied</h1><p>This page is for candidate accounts.</p><button className="primary" onClick={()=>location.replace('/login')}>Return to login</button></section></main>;
 if(path==='/admin')return user.role==='ADMIN'?<AdminDashboard/>:<main className="auth-page"><section className="auth-card"><h1>Access denied</h1><p>Administrator access is required.</p><button className="primary" onClick={()=>location.replace('/login')}>Return to login</button></section></main>;
 location.replace(user.role==='ADMIN'?'/admin':'/candidate');return null;
}

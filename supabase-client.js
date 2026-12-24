const SUPABASE_URL = 'https://klipfgvgysxlbfariigw.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tHs1478nUT8gNYgs3pNbow_3J5T65oP';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let currentUser = null, currentProfile = null, cloudBusy = false;

async function sendPasswordReset() {
  const email = document.getElementById('authEmail').value.trim();
  if (!email) return toast('Enter your staff email first.');
  const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname});
  toast(error ? error.message : 'Password setup email sent. Check your inbox.');
}
async function authLogin() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  if (!email || !password) return toast('Enter your email and password.');
  const button = document.getElementById('loginButton');
  button.disabled = true; button.textContent = 'Signing in…';
  const {data,error} = await sb.auth.signInWithPassword({email,password});
  button.disabled = false; button.textContent = 'Log in securely';
  if (error) return toast(error.message);
  await openAuthenticatedWorkspace(data.user);
}
async function openAuthenticatedWorkspace(user) {
  currentUser = user;
  const {data:p,error} = await sb.from('profiles').select('id,email,display_name,role,approved').eq('id',user.id).single();
  if (error || !p) { await sb.auth.signOut(); return toast('Staff profile not found. Contact the NOVA Owner.'); }
  if (!p.approved) { await sb.auth.signOut(); return toast('Your NOVA staff account is awaiting approval.'); }
  currentProfile = p; role = p.role;
  document.getElementById('login').style.display='none';
  document.getElementById('app').style.display='flex';
  const name = p.display_name || p.email;
  ['userName','staffName'].forEach(id=>document.getElementById(id).textContent=name);
  ['userRole','staffRole'].forEach(id=>document.getElementById(id).textContent=role);
  ['userAvatar','staffAvatar'].forEach(id=>document.getElementById(id).textContent=initials(name));
  document.getElementById('workspacePill').textContent='● Cloud connected · '+role;
  document.getElementById('demoNotice').style.display='none';
  applyRoleVisibility();
  await loadCloudData(); renderAll();
}
function applyRoleVisibility() {
  const manager=['Owner','Team Management'].includes(role);
  document.querySelectorAll('#page-drivers .toolbar .btn.primary').forEach(x=>x.style.display=manager?'':'none');
  document.querySelectorAll('#page-recruitment .toolbar .btn.primary').forEach(x=>x.style.display=manager?'':'none');
  document.querySelectorAll('[data-page="recruitment"]').forEach(x=>x.style.display=manager?'':'none');
  document.querySelectorAll('#page-settings .btn.danger').forEach(x=>x.style.display='none');
}
async function logout() {
  await sb.auth.signOut(); currentUser=null; currentProfile=null;
  document.getElementById('app').style.display='none'; document.getElementById('login').style.display='grid';
  document.getElementById('authPassword').value='';
}
async function loadCloudData() {
  cloudBusy=true;
  try {
    const [d,r,z]=await Promise.all([sb.from('drivers').select('*').order('created_at'),sb.from('races').select('*').order('created_at'),sb.from('results').select('*').order('created_at')]);
    if(d.error)throw d.error; if(r.error)throw r.error; if(z.error)throw z.error;
    db.drivers=d.data||[]; db.races=r.data||[];
    db.results=(z.data||[]).map(x=>({...x,classResult:x.class_result}));
    if(['Owner','Team Management'].includes(role)) {
      const a=await sb.from('applications').select('*').order('created_at');
      if(a.error)throw a.error; db.applications=a.data||[];
    } else db.applications=[];
    localStorage.setItem(KEY,JSON.stringify(db));
  } catch(e) { toast('Could not load cloud data: '+(e.message||e)); }
  finally { cloudBusy=false; }
}
async function syncTable(table,rows,mapper=x=>x) {
  const payload=rows.map(mapper);
  if(payload.length) { const {error}=await sb.from(table).upsert(payload); if(error)throw error; }
  const {data:existing,error:readError}=await sb.from(table).select('id');
  if(readError)throw readError;
  const keep=new Set(rows.map(x=>x.id));
  const remove=(existing||[]).map(x=>x.id).filter(id=>!keep.has(id));
  if(remove.length) { const {error}=await sb.from(table).delete().in('id',remove); if(error)throw error; }
}
async function persist() {
  localStorage.setItem(KEY,JSON.stringify(db)); renderAll();
  if(!currentUser||cloudBusy)return;
  try {
    await syncTable('drivers',db.drivers);
    await syncTable('races',db.races);
    await syncTable('results',db.results,x=>{const {classResult,...rest}=x;return {...rest,class_result:classResult};});
    if(['Owner','Team Management'].includes(role)) await syncTable('applications',db.applications);
    toast('Saved to NOVA cloud database');
  } catch(e) { toast('Cloud save failed: '+(e.message||e)); await loadCloudData(); renderAll(); }
}
async function saveModal(e) {
  e.preventDefault(); const data={};
  document.querySelectorAll('#modalFields input,#modalFields select,#modalFields textarea').forEach(x=>data[x.id.slice(2)]=x.value);
  const list=db[kind];
  if(editing) { const i=list.findIndex(x=>x.id===editing); if(i>=0)list[i]={...list[i],...data}; }
  else list.push({id:crypto.randomUUID(),...data});
  closeModal(); await persist();
}
async function deleteItem(k,id) {
  if(k==='drivers'&&!['Owner','Team Management'].includes(role))return toast('You cannot manage drivers.');
  if(k==='applications'&&!['Owner','Team Management'].includes(role))return toast('You cannot manage recruitment.');
  if(!confirm('Delete this item? This cannot be undone.'))return;
  db[k]=db[k].filter(x=>x.id!==id); await persist();
}
async function changeApp(id,status) {
  if(!['Owner','Team Management'].includes(role))return toast('You cannot manage recruitment.');
  const a=db.applications.find(x=>x.id===id); if(a){a.status=status;await persist();}
}
function openDriver(d={}) {
  if(!['Owner','Team Management'].includes(role))return toast('You cannot manage drivers.');
  const f=field('name','Driver name','text',d.name)+field('irating','iRating','number',d.irating)+field('sr','Safety rating','text',d.sr)+field('category','Main category','select',d.category||'GT3',['GT3','GT4','Porsche Cup','LMP2','GTP','Formula','Other'])+field('status','Team status','select',d.status||'Active',['Active','Inactive'])+field('notes','Notes','textarea',d.notes);
  openModal(d.id?'Edit driver':'Add driver',f,'drivers',d.id);
}
async function importData(e) {
  const f=e.target.files[0]; if(!f)return; const reader=new FileReader();
  reader.onload=async()=>{try{const d=JSON.parse(reader.result);if(!d.drivers||!d.races||!d.results||!d.applications)throw Error();db={...seed,...d};await persist();toast('Backup restored');}catch(x){toast('Invalid backup or cloud restore failed');}e.target.value='';};
  reader.readAsText(f);
}
sb.auth.onAuthStateChange(async(event,session)=>{
  if(event==='PASSWORD_RECOVERY') {
    const password=prompt('Choose a new password (at least 8 characters):');
    if(password&&password.length>=8){const {error}=await sb.auth.updateUser({password});toast(error?error.message:'Password updated. Log in with your new password.');await sb.auth.signOut();}
    else if(password)toast('Password must be at least 8 characters.');
  } else if(event==='SIGNED_IN'&&session&&!currentUser) await openAuthenticatedWorkspace(session.user);
});
(async()=>{const {data:{session}}=await sb.auth.getSession();if(session)await openAuthenticatedWorkspace(session.user);})();

// Show the complete Google Forms application answers in the recruitment table.
function renderApplications() {
  const table = document.getElementById('applicationsTable');
  if (!table) return;
  table.innerHTML = db.applications.length ? [...db.applications].reverse().map(a => {
    const answers = a.raw_answers && typeof a.raw_answers === 'object'
      ? Object.entries(a.raw_answers).filter(([question, answer]) =>
          question && answer !== null && String(answer).trim() !== '')
      : [];
    const details = answers.length
      ? '<details style="margin-top:7px;max-width:440px"><summary style="cursor:pointer;color:#b78aff;font-size:12px">View full application (' + answers.length + ' answers)</summary><div style="padding:10px 0;display:grid;gap:9px">' +
        answers.map(([question, answer]) =>
          '<div><div style="font-size:11px;color:#a99ab9;margin-bottom:3px">' + esc(question) +
          '</div><div style="font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere">' + esc(String(answer)) + '</div></div>'
        ).join('') + '</div></details>'
      : (a.source === 'google_sheets'
          ? '<div class="muted small" style="margin-top:5px">No form answers attached</div>'
          : '');
    return '<tr><td><strong>' + esc(a.name) + '</strong>' + details + '</td><td>' +
      esc(a.irating || '—') + '</td><td>' + esc(a.category || '—') + '</td><td>' +
      esc(a.date || '—') + '</td><td>' + statusTag(a.status) + '</td><td>' +
      '<select class="search" style="min-width:110px;padding:6px" onchange="changeApp(\'' +
      a.id + '\',this.value)"><option ' + (a.status === 'Pending' ? 'selected' : '') +
      '>Pending</option><option ' + (a.status === 'Approved' ? 'selected' : '') +
      '>Approved</option><option ' + (a.status === 'Rejected' ? 'selected' : '') +
      '>Rejected</option></select></td></tr>';
  }).join('') : '<tr><td colspan="6" class="empty">No applications yet.</td></tr>';
}
